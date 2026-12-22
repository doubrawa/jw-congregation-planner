// =============================================================================
// Supabase Edge Function: send-reminders (Web-Push)
// =============================================================================
// Erinnert Mitglieder mit unbestätigten Zuteilungen per Web-Push (Browser-
// Benachrichtigung, Ende-zu-Ende verschlüsselt — kein E-Mail-Versand) und legt
// In-App-Mitteilungen (Glocke) an. Läuft serverseitig mit Service-Role,
// ausgelöst täglich per Cron (supabase/cron-reminders.sql).
//
// Logik (Einstellungen → ERINNERUNGEN, Spalten reminder_first/_last/_repeat):
//  - `first` Tage vor der Zusammenkunft: erste Erinnerung (Push + Glocke)
//  - `last` Tage vorher: letzte Erinnerung (Push + Glocke; 0 = am Tag selbst)
//  - `repeat`: an allen Tagen dazwischen zusätzlich täglich per Push
//  - erinnert wird nur an Plätze, die „Plan senden" gemeldet hat (Versand-
//    Tagebuch `assignment_log`); bestätigte und verhinderte lösen nichts aus,
//    ebenso externe Slots (Gastredner/Kreisaufseher) und Gruppen-Rotationen
//    (Reinigung).
//  - Zusammenkunftstag und -zeit stehen als Werte in der Versammlung
//    (mid_wd/mid_time/we_wd/we_time); eine Abweichung der Woche schlägt sie.
//  - Personen mit fälliger letzter Erinnerung, die nicht per Push erreichbar
//    sind (kein App-Konto ODER kein aktiviertes Push-Abo), werden den Planern
//    als Sammel-Push gemeldet, damit sie persönlich erinnern können.
//  - Trolley-Termine (T121): am Vortag eine Erinnerung an beide, die sich
//    verabredet haben — ohne Zusage, ohne Wiederholung, ohne Planer-Meldung.
//  - Empfangen kann nur, wer in der App (Profil) Push aktiviert hat
//    (Tabelle push_subscriptions). Abgelaufene Abos (404/410)
//    werden automatisch gelöscht.
//  - Wartung: Glocken-Mitteilungen älter als 30 Tage werden im selben Lauf
//    gelöscht (nur im Scharfbetrieb — der Dry-Run schreibt/löscht nichts).
//  - Doppel-Versand-Sperre: pro Empfänger, Art und Tag höchstens eine Sendung
//    (Tabelle reminder_log). Ein zweiter Cron-Lauf am selben Tag
//    schickt nichts erneut; ein Neulauf nach Teilfehler holt nur Ausstehende.
//
// SICHERHEIT / STATUS:
//  - **Dry-Run standardmäßig**: ohne Secret `SEND_PUSH=true` wird nichts
//    versendet und nichts geschrieben — die Antwort listet die Vorschau.
//  - Zugriff nur mit korrektem `CRON_SECRET` (Authorization: Bearer <secret>).
//    Fehlt das Secret, antwortet die Function mit 500 statt jeden durchzulassen.
//
// Benötigte Secrets (npx supabase secrets set NAME=wert --project-ref …):
//  - CRON_SECRET        eigenes Geheimnis; Cron schickt es im Authorization-Header
//  - VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY   Web-Push-Schlüsselpaar (public =
//                       Konstante in src/lib/push.ts)
//  - VAPID_SUBJECT      Kontakt-URI, z. B. "mailto:…"
//  - SEND_PUSH          "true" schaltet echten Versand + Glocken-Mitteilungen frei
//  - APP_URL            optional; Link, den die Benachrichtigung öffnet
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase automatisch bereit.
//
// Ausgerollt wird über die CI, mit dem Push (.github/workflows/ausrollen.yml);
// verify_jwt = false steht in supabase/config.toml — der Cron hat kein Login.
// =============================================================================

import { json, restKlient, wert, zeilenJePraefix } from '../_shared/rest.ts'
import { wochenPraefixe } from '../_shared/aufgaben-schluessel.ts'
import { appZahlenLaden } from '../_shared/app-zahl.ts'
import { abbestellerFuer, vapidSetzen, type Zustellung, zustellen } from '../_shared/push.ts'
import {
  istAusgefallenFuer,
  ortDerZusammenkunft,
  kurzeZeit,
  personDisplayName,
  tageBisTermin,
  terminDerWoche,
  terminText,
  ZEITEN_SPALTEN,
  zeitenAus,
  type ZeitenRow,
} from '../_shared/planung.ts'
import { abosJeKonto, kontoAufloeser } from '../_shared/konten.ts'
import { dueKind, type Rhythmus } from '../_shared/erinnerung.ts'
import {
  type Eintrag,
  eintragVon,
  type FsInstance,
  inDienstFolge,
  kanonisch,
  nachSprache,
  pendingOfFsWeek,
  pendingOfMeeting,
  type Pending,
  rumpfVon,
  type ServiceRow,
  type SubscriptionRow,
  tagebuchSchluessel,
  uebersetzerFuer,
  uebersetzt,
  type Week,
} from '../_shared/zuteilungen.ts'
import { alsFreitext } from '../_shared/i18n/freitext.ts'
import { bibelbuecherLaden } from '../_shared/i18n/translate.ts'
import { trolleyRumpf } from '../_shared/trolley.ts'
import { pushTexte, TITEL_ERINNERUNG, TITEL_TROLLEY, TITEL_UNERREICHBAR } from './texte.ts'

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void
  env: { get: (key: string) => string | undefined }
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? ''
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:noreply@example.org'
const APP_URL = Deno.env.get('APP_URL') ?? 'https://versammlung.app/'
const SEND_PUSH = Deno.env.get('SEND_PUSH') === 'true'
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? ''

const klient = restKlient(SUPABASE_URL, SERVICE_KEY)

/**
 * Heutige Versand-Einträge der Versammlung als Menge "userId|kind"
 * (Doppel-Versand-Sperre).
 *
 * Je Versammlung, nicht für alle zusammen: Bis zum 16.10.2026 kam der ganze
 * Tag aller Versammlungen in einer Abfrage, und ab der Zeilengrenze von
 * PostgREST (`max-rows`, gehostet 1000) fehlten still Einträge — wer schon
 * erinnert war, bekam es am selben Tag noch einmal.
 */
async function loadSentToday(todayISO: string, cong: string): Promise<Set<string>> {
  try {
    const rows = await klient.get<{ user_id: string; kind: string }[]>(
      `reminder_log?select=user_id,kind&congregation_id=eq.${wert(cong)}&sent_on=eq.${wert(todayISO)}`,
    )
    return new Set(rows.map((r) => `${r.user_id}|${r.kind}`))
  } catch (err) {
    // Fehlt die Tabelle (Migration nicht eingespielt), lieber senden als crashen.
    console.error(`reminder_log nicht lesbar: ${(err as Error).message}`)
    return new Set()
  }
}

/** Eine Zeile des Versand-Tagebuchs, wie „Plan senden" sie schreibt. */
interface TagebuchZeile {
  task_key: string
  name: string
  person_id: string | null
  persoenlich_at: string | null
}

/**
 * **Die Zeilen des Tagebuchs zu einem Platz und seiner Person** — Id zuerst,
 * wie überall (`kontoAufloeser`). Trägt der Platz eine Id, entscheidet sie;
 * der Name nur bei Zeilen, die keine Id tragen. Nach einer Umbenennung steht
 * im Platz der neue Name, im Tagebuch der, unter dem gemeldet wurde: Über den
 * Namen allein gälte der Platz als nie gemeldet, und die Erinnerungen blieben
 * bis zum nächsten „Plan senden" aus.
 */
function tagebuchAufloeser(zeilen: readonly TagebuchZeile[]): (taskKey: string, p: Pending) => TagebuchZeile[] {
  const jeSchluessel = (wer: (z: TagebuchZeile) => string | null) => {
    const m = new Map<string, TagebuchZeile[]>()
    for (const z of zeilen) {
      const w = wer(z)
      if (!w) continue
      const k = tagebuchSchluessel(z.task_key, w)
      m.set(k, [...(m.get(k) ?? []), z])
    }
    return m
  }
  const nachId = jeSchluessel((z) => z.person_id)
  const nachName = jeSchluessel((z) => z.name)
  return (taskKey, { name, pid }) => {
    const ueberName = nachName.get(tagebuchSchluessel(taskKey, name)) ?? []
    if (!pid) return ueberName
    return [...(nachId.get(tagebuchSchluessel(taskKey, pid)) ?? []), ...ueberName.filter((z) => !z.person_id)]
  }
}

/** Aufbewahrungsfrist der Glocken-Mitteilungen (Tage). */
const NOTIFICATION_RETENTION_DAYS = 30

/**
 * Mitteilungen älter als die Frist löschen — läuft im täglichen Cron mit,
 * damit die Tabelle (und die Glocken-Liste) nicht unbegrenzt wächst.
 */
async function pruneNotifications(): Promise<void> {
  const cutoff = new Date(Date.now() - NOTIFICATION_RETENTION_DAYS * 864e5).toISOString()
  await klient.send('DELETE', `notifications?created_at=lt.${wert(cutoff)}`)
}

/*
 * Das Datenmodell der Woche, die Ermittlung der offenen Plätze und die
 * Textbausteine stehen in `_shared/zuteilungen.ts` — dieselbe Datei, aus der
 * `send-plan` liest. Der Rhythmus selbst (`dueKind`) steht in
 * `_shared/erinnerung.ts`: Die App fragt ihn auch, für „Die nächste Erinnerung
 * geht … von selbst raus" in den Zusagen der Woche.
 */

/* ---- Terminberechnung ---------------------------------------------------- */

/*
 * Der Wochentag-Versatz stand hier als eigene Fassung. Er wohnt jetzt in
 * `_shared/planung.ts` (`versatzMitAbweichung`) — dieselbe Rangfolge wie
 * `meetingOffset` im Client, und seit T30 mit der Abweichung davor. Zwei
 * Fassungen einer Terminregel waren schon einmal die Ursache von B8.
 *
 * Ebenso die Tage bis zur Zusammenkunft (hier stand `daysUntil`): Seit „Plan
 * senden" Vergangenes überspringt, fragt es dasselbe — die Rechnung heißt jetzt
 * `tageBisTermin` und steht neben dem Versatz.
 */

/**
 * **Welche Wochen dieser Lauf überhaupt ansehen muss.**
 *
 * `dueKind` schweigt für alles, was vorbei ist (`days < 0`), und für alles,
 * was weiter weg liegt als die frühere der beiden Grenzen. Geholt wurde
 * trotzdem **jede Woche der Versammlung** — `order=start.asc`, ohne Grenze,
 * täglich, für jede Versammlung, mitsamt dem vollen JSONB-Blob. Nach ein paar
 * Jahren sind das Hunderte Zeilen, um in dreien nachzusehen. Genau diese
 * Rechnung steht schon bei `jePraefix` in `send-plan` — dort wurde sie
 * gezogen, hier nicht.
 *
 * **Und es ist nicht nur Verschwendung.** Greift je eine Zeilengrenze
 * (PostgREST kennt `max-rows`), schneidet `asc` die **jüngsten** Zeilen ab —
 * also genau die, um die es geht. Die Erinnerungen blieben aus, und im
 * Protokoll stünde ein erfolgreicher Lauf. Der Client begrenzt seine Abfrage
 * ebenso nach dem Datum — ab einem Jahr zurück (`aufbewahrtAb` in
 * `lib/daten/laden.ts`, T125).
 *
 * Die Grenzen kommen aus derselben Arithmetik wie `tageBisTermin`: Der Termin
 * liegt bei `start + offset` mit `offset` zwischen 0 und 6. Nach unten deshalb
 * eine Woche Luft, nach oben die spätere der beiden Erinnerungsgrenzen.
 */
function wochenFenster(todayUTC: number, rem: Rhythmus): [string, string] {
  const tag = (versatz: number): string =>
    new Date(todayUTC + versatz * 864e5).toISOString().slice(0, 10)
  return [tag(-7), tag(Math.max(rem.first, rem.last))]
}

/** Zeilen je Versammlung — für Einfügungen, die je Versammlung für sich gelingen sollen. */
function jeVersammlung<Z extends { congregation_id: string }>(zeilen: readonly Z[]): Z[][] {
  const gruppen = new Map<string, Z[]>()
  for (const z of zeilen) gruppen.set(z.congregation_id, [...(gruppen.get(z.congregation_id) ?? []), z])
  return [...gruppen.values()]
}

/* ---- Versand ------------------------------------------------------------- */

interface Push {
  userId: string
  title: string
  body: string
  url?: string // Deep-Link-Ziel (#go=…); Klick öffnet den passenden Screen
  /** Die Zahl am App-Symbol (T184) — offene Zusagen des Empfängers (`appZahlenLaden`). */
  zahl?: number
}

/** Ein Trolley-Termin, wie die Erinnerung ihn liest. */
interface TrolleyTerminRow {
  trolley_id: string
  datum: string
  von: string
  bis: string
  person_id: string
  partner_id: string | null
}

Deno.serve(async (req: Request) => {
  // Ohne Secret gar nicht erst arbeiten. Die Function ist mit --no-verify-jwt
  // deployt, die Plattform prüft also nichts — `if (CRON_SECRET && …)` hätte
  // bei fehlendem Secret jeden durchgelassen, und der Dry-Run gibt die
  // Vorschau ALLER Versammlungen zurück. Fehlt die Konfiguration, ist das ein
  // Fehler des Betreibers und keine Erlaubnis.
  if (!CRON_SECRET) {
    console.error('[send-reminders] CRON_SECRET ist nicht gesetzt — Abbruch')
    return new Response('Server misconfigured', { status: 500 })
  }
  if (req.headers.get('Authorization') !== `Bearer ${CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  try {
    // Die VAPID-Schlüssel setzt `vapidSetzen` erst unmittelbar vor dem Versand
    // — hier stand der Aufruf ungeprüft und flog bei leerem Schlüssel, obwohl
    // ein Lauf ohne Push (`SEND_PUSH` aus) völlig in Ordnung ist.
    const now = new Date()
    const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    const todayISO = new Date(todayUTC).toISOString().slice(0, 10)

    const congs = await klient.get<
      (ZeitenRow & {
        id: string
        reminder_first: number
        reminder_last: number
        reminder_repeat: boolean
      })[]
    >(`congregations?select=id,${ZEITEN_SPALTEN},reminder_first,reminder_last,reminder_repeat`)

    let sent = 0
    let expired = 0
    /**
     * Zustellungen, die der Push-Dienst abgewiesen hat.
     *
     * Die Zahl entstand schon immer (`PushErgebnis.fehlgeschlagen`) und wurde
     * weggeworfen. Damit antwortete ein Lauf, in dem **keine einzige**
     * Nachricht ankam, mit `ok: true, pushes: 0` — nicht zu unterscheiden von
     * einem Tag, an dem nichts anstand. Wer den Cron beobachtet, sah Erfolg.
     */
    let failed = 0
    let skipped = 0 // heute bereits benachrichtigt (Doppel-Versand-Sperre)
    const preview: Push[] = []
    const notifRows: Array<{ congregation_id: string } & Record<string, unknown>> = []
    const sendQueue: Array<{ push: Push; subs: SubscriptionRow[] }> = []
    // Was in diesem Lauf gesendet wird → nach echtem Versand ins reminder_log.
    const logRows: { congregation_id: string; user_id: string; kind: string }[] = []
    const uebersetzer = uebersetzerFuer()
    /*
     * Die Bibelbuch-Tabellen nachladen, bevor irgendein Rumpf entsteht.
     *
     * Im Client sind sie ein eigener, spät geholter Brocken — wer die App auf
     * Deutsch benutzt, braucht sie nie. Hier gilt das nicht: Ein Lauf erinnert
     * an die Bibellesung, und deren Bezeichnung ist eine Schriftstelle
     * („Bibellesung · Jer 44:24-30"). Ohne die Tabellen bliebe der Buchname als
     * einziges Stück deutsch stehen — mitten in einem sonst übersetzten Satz.
     */
    await bibelbuecherLaden()

    /**
     * **Eine Versammlung** — lesen, vormerken, in die gemeinsamen Listen
     * schreiben. Eine eigene Funktion, damit der Lauf eine Versammlung, deren
     * Abfrage scheitert, auslassen kann, statt ganz abzubrechen (unten).
     */
    const versammlungBearbeiten = async (cong: (typeof congs)[number]): Promise<void> => {
      const rem: Rhythmus = {
        first: cong.reminder_first,
        last: cong.reminder_last,
        // Ohne eigene Einstellung: **keine** Wiederholung (T99). Der Rückfall
        // muss derselbe sein wie `STANDARD_ERINNERUNGEN` im Client — sonst
        // zeigt die App „aus" und der Versand erinnert trotzdem täglich.
        repeat: cong.reminder_repeat,
      }
      // Die Regeltermine stehen als Werte in der Versammlung — dieselbe
      // Umrechnung wie in `substitute`, `send-plan` und im Client.
      const zeiten = zeitenAus(cong)
      const [vonWoche, bisWoche] = wochenFenster(todayUTC, rem)
      // Ab hier stehen die Pushes dieser Versammlung in der Schlange (siehe unten: die Zahl am App-Symbol).
      const ersterPush = sendQueue.length

      const [sentToday, weeks, fsWeeks, members, persons, services, subs] = await Promise.all([
        // Wer heute schon benachrichtigt wurde ("userId|kind") → nicht erneut senden.
        loadSentToday(todayISO, cong.id),
        // Die Kennung kommt aus der Spalte, nicht aus dem Blob: Sie ist der
        // Primärschlüssel der Woche, der Blob trägt nur das Programm.
        klient.get<{ start: string; data: Week }[]>(
          `weeks?select=start,data&congregation_id=eq.${wert(cong.id)}` +
            `&start=gte.${wert(vonWoche)}&start=lte.${wert(bisWoche)}&order=start.asc`,
        ),
        // Treffpunkte: eigene Tabelle, dieselbe Kennung wie `weeks`.
        klient.get<{ start: string; data: FsInstance[] }[]>(
          `fs_weeks?select=start,data&congregation_id=eq.${wert(cong.id)}` +
            `&start=gte.${wert(vonWoche)}&start=lte.${wert(bisWoche)}&order=start.asc`,
        ).catch((err) => {
          // Fehlt die Tabelle (Migration nicht eingespielt), lieber die
          // Zusammenkünfte erinnern als den ganzen Lauf verlieren.
          console.error(`fs_weeks nicht lesbar: ${(err as Error).message}`)
          return [] as { start: string; data: FsInstance[] }[]
        }),
        klient.get<{ user_id: string; person_id: string | null; admin: boolean; zuteiler?: boolean }[]>(
          `members?select=user_id,person_id,admin,zuteiler&congregation_id=eq.${wert(cong.id)}`,
        ),
        klient.get<{ id: string; fn: string; ln: string }[]>(
          `persons?select=id,fn,ln&congregation_id=eq.${wert(cong.id)}`,
        ),
        klient.get<ServiceRow[]>(
          `services?select=key,name,count,groups&congregation_id=eq.${wert(cong.id)}&order=position.asc`,
        ),
        klient.get<SubscriptionRow[]>(
          `push_subscriptions?select=id,user_id,endpoint,p256dh,auth,lang&congregation_id=eq.${wert(cong.id)}`,
        ),
      ])
      /*
       * **Die Zusagen nur der Wochen im Fenster** — je Woche ihr Präfix, eine
       * Zusammenkunfts-Woche `<Montag>|`, eine Treffpunkt-Woche `fs|<Montag>|`.
       *
       * Hier stand die ganze Tabelle der Versammlung. Sie wächst mit jeder
       * Woche um gut 35 Zeilen und wird nie aufgeräumt; nach gut einem halben
       * Jahr lag sie über der Zeilengrenze von PostgREST (`max-rows`,
       * gehostet 1000), und was dahinter lag, fehlte still — erinnert wurde,
       * wer längst zugesagt hatte.
       */
      const praefixe = [...weeks.map((w) => wochenPraefixe(w.start)[0]), ...fsWeeks.map((w) => wochenPraefixe(w.start)[1])]
      const confs = await zeilenJePraefix<{ task_key: string; status: string }>(
        klient,
        cong.id,
        'confirmations',
        'task_key,status',
        praefixe,
      )

      // Trolley-Termine von morgen (T121). Fehlen die Tabellen (Schema nicht
      // eingespielt), erinnert der Lauf trotzdem an alles andere.
      const morgen = new Date(todayUTC + 864e5).toISOString().slice(0, 10)
      const [trolleyTermine, trolleys] = await Promise.all([
        klient.get<TrolleyTerminRow[]>(
          `trolley_termine?select=trolley_id,datum,von,bis,person_id,partner_id` +
            `&congregation_id=eq.${wert(cong.id)}&datum=eq.${wert(morgen)}`,
        ),
        klient.get<{ id: string; name: string }[]>(`trolleys?select=id,name&congregation_id=eq.${wert(cong.id)}`),
      ]).catch((err): [TrolleyTerminRow[], { id: string; name: string }[]] => {
        console.error(`trolley_termine/trolleys nicht lesbar: ${(err as Error).message}`)
        return [[], []]
      })
      /*
       * **Das Versand-Tagebuch der Wochen im Fenster**: was „Plan senden"
       * gemeldet hat, und wem der Planer persönlich Bescheid gegeben hat.
       *
       * Erinnert wird nur an Gemeldetes: Wer von einem Platz nichts erfahren
       * hat, soll ihn auch nicht bestätigen müssen. Ein Platz, den der Planer
       * nach dem Senden neu besetzt hat, wartet so auf das nächste „Plan
       * senden".
       *
       * Den Haken „weiß Bescheid" (`persoenlich_at`, T121) setzt der Planer
       * bei dem, der ohne Konto im Tagebuch steht. Er zählt wie eine Zusage —
       * wer abgehakt ist, gehört nicht in die Meldung „nicht erreichbar".
       *
       * Wie die Zusagen nur die Wochen im Fenster: Ganz gelesen lägen die
       * Zeilen nach ein, zwei Jahren über der Zeilengrenze von PostgREST, und
       * was dahinter steht, fehlte still. Scheitert das Lesen, fällt die
       * Versammlung heute aus (unten) — ohne Tagebuch ist nicht zu sagen,
       * woran erinnert werden darf.
       */
      const tagebuch = await zeilenJePraefix<TagebuchZeile>(
        klient,
        cong.id,
        'assignment_log',
        'task_key,name,person_id,persoenlich_at',
        praefixe,
      )
      const imTagebuch = tagebuchAufloeser(tagebuch)
      const conf = new Map(confs.map((c) => [c.task_key, c.status]))
      // Konto einer eingeteilten Person — Id zuerst, Name nur ohne Id (siehe
      // `_shared/konten.ts`).
      const kontoFuer = kontoAufloeser(members, persons)
      const userOf = (pend: Pending): string | undefined => kontoFuer(pend.pid, pend.name)
      const subsByUser = abosJeKonto(subs)

      /*
       * Der Aufgaben-Schlüssel reist mit. Er wird für die Glocke gebraucht:
       * `notifications.task_key` macht aus der Mitteilung eine, auf der man
       * gleich bestätigen kann (`notif.taskId` → Knopf im Panel). Ausgerechnet
       * die Erinnerung „Zuteilung bestätigen" hatte ihn bisher nicht — der
       * Knopf war im Betrieb also nie zu sehen.
       */
      type MitKey = Eintrag & { key: string }
      const entriesByUser = new Map<string, MitKey[]>()
      const mainByUser = new Map<string, MitKey[]>() // Glocke nur an first/last-Tagen
      const unreachable: Array<{ name: string; eintrag: Eintrag }> = []

      /**
       * Einen fälligen Platz vormerken — für seine Person und, wo sie nicht
       * erreichbar ist, für die Planer. Beide Quellen (Zusammenkünfte und
       * Treffpunkte) enden hier.
       *
       * „Wirklich erreichbar" = App-Konto UND mindestens ein aktives Push-Abo.
       * Wer ein Konto hat, bekommt trotzdem die persönliche Erinnerung (Push an
       * evtl. Abos + Glocke); ohne Abo bleibt das aber faktisch ungesehen —
       * daher zusätzlich am letzten Erinnerungstag die Planer-Meldung, damit sie
       * persönlich erinnern.
       */
      const vormerken = (pend: Pending, kind: 'main' | 'repeat', days: number, entry: MitKey): void => {
        const zeilen = imTagebuch(entry.key, pend)
        if (zeilen.length === 0) return
        const userId = userOf(pend)
        const reachable = userId != null && (subsByUser.get(userId)?.length ?? 0) > 0
        if (userId) {
          entriesByUser.set(userId, [...(entriesByUser.get(userId) ?? []), entry])
          if (kind === 'main') {
            mainByUser.set(userId, [...(mainByUser.get(userId) ?? []), entry])
          }
        }
        if (!reachable && days === rem.last && !zeilen.some((z) => z.persoenlich_at)) {
          unreachable.push({ name: pend.name, eintrag: entry })
        }
      }

      weeks.forEach((row) => {
        const week = row.data
        const start = row.start
        if (!week || !start) return
        for (const tab of ['mid', 'we'] as const) {
          const meeting = week[tab]
          if (!meeting) continue
          // Entfällt die Zusammenkunft, gibt es nichts zu erinnern (T30). Ein
          // Ausfall ohne diese Zeile schickte Erinnerungen an einen Abend, an
          // dem niemand kommt — und die Planer-Meldung „nicht erreichbar"
          // gleich hinterher.
          if (istAusgefallenFuer(week.dev, tab)) continue
          // Verlegter Tag/Uhrzeit schlagen den Rhythmus aus den Einstellungen:
          // sonst erinnert der Versand am regulären Abend, während Anzeige und
          // Abwesenheitsprüfung den echten nennen. Der Rhythmus selbst ist der
          // dieser Woche: Nach einem Wechsel der Zusammenkunftszeit gilt ab
          // seinem Montag der neue Tag (`terminDerWoche`).
          const { versatz: offset, zeit } = terminDerWoche(zeiten, tab, start, week.dev)
          const days = tageBisTermin(start, offset, todayUTC)
          if (days === null) continue
          const kind = dueKind(rem, days)
          if (!kind) continue
          for (const pend of pendingOfMeeting(start, tab, meeting, services, conf)) {
            vormerken(pend, kind, days, {
              ...eintragVon(pend, terminText(start, offset, meeting.date, zeit, ortDerZusammenkunft(week, tab))),
              key: pend.key,
            })
          }
        }
      })

      // Treffpunkte: eigene Tabelle, eigener Wochentag je Eintrag. Das Datum
      // steht seit T66 an der Zeile selbst — bis dahin musste es über die
      // gleiche Positionsnummer aus `weeks` geholt werden.
      for (const row of fsWeeks) {
        const start = row.start
        if (!start) continue
        for (const pend of pendingOfFsWeek(start, row.data ?? [], conf)) {
          const days = tageBisTermin(start, pend.offset, todayUTC)
          if (days === null) continue
          const kind = dueKind(rem, days)
          if (!kind) continue
          vormerken(pend, kind, days, { datum: pend.datum, label: pend.label, key: pend.key })
        }
      }

      for (const [userId, entries] of entriesByUser) {
        // Doppel-Versand-Sperre: heute schon persönlich erinnert → überspringen
        // (gilt auch für die Glocke, die untrennbar zur selben Erinnerung gehört).
        if (sentToday.has(`${userId}|self`)) {
          skipped++
          continue
        }
        // Je Sprache ein eigener Versand: der Text steht fest, sobald die
        // Nachricht das Gerät erreicht. Wer Geräte in zwei Sprachen hat,
        // bekommt auf jedem die passende.
        for (const [lang, subs] of nachSprache(subsByUser.get(userId) ?? [])) {
          const tr = uebersetzer(lang)
          const push: Push = {
            userId,
            title: pushTexte(lang).erinnerung,
            body: rumpfVon(entries, tr, lang),
            url: `${APP_URL}#go=aufgaben`,
          }
          preview.push(push)
          sendQueue.push({ push, subs })
        }
        // Glocke nur an first/last-Tagen (mainByUser ⊆ entriesByUser). Sie wird
        // bewusst NICHT hier übersetzt: Mitteilungen stehen kanonisch deutsch
        // in der Datenbank und werden beim Anzeigen in die Sprache des Lesers
        // gebracht (NOTIF_TITLE_KEY in i18n/ui.ts).
        const mainEntries = mainByUser.get(userId)
        if (mainEntries) {
          notifRows.push({
            congregation_id: cong.id,
            user_id: userId,
            type: 'erinnerung',
            title: TITEL_ERINNERUNG,
            body: rumpfVon(mainEntries),
            // Nur bei **einer** offenen Aufgabe: dann trägt die Glocke den
            // Bestätigen-Knopf, und die Erinnerung lässt sich an Ort und Stelle
            // erledigen. Bei mehreren zeigte ein einzelner Knopf auf eine
            // willkürliche davon — dafür gibt es das Bestätigungsblatt.
            ...(mainEntries.length === 1 ? { task_key: mainEntries[0]!.key } : {}),
          })
        }
        logRows.push({ congregation_id: cong.id, user_id: userId, kind: 'self' })
      }

      /*
       * **Trolley morgen** (T121, Phase 7): Am Vortag erinnert die App beide,
       * die sich verabredet haben (Entwurf `GErinnerungen`). Kein Rhythmus,
       * keine Zusage und keine Meldung an die Planer — einen Trolley-Termin
       * plant niemand; vergessen soll ihn trotzdem keiner. Der Rumpf nennt den
       * anderen, damit man weiß, mit wem; wer allein steht, liest nur Trolley,
       * Tag und Zeit. Eine eigene Sperre (`trolley`) neben der der Aufgaben:
       * Beide Erinnerungen an einem Morgen sind zwei verschiedene Auskünfte.
       */
      const namen = new Map(persons.map((p) => [p.id, personDisplayName(p.fn, p.ln)]))
      const trolleyName = new Map(trolleys.map((t) => [t.id, t.name]))
      const trolleyJeKonto = new Map<string, string[]>()
      for (const t of trolleyTermine) {
        for (const [ich, anderer] of [
          [t.person_id, t.partner_id],
          [t.partner_id, t.person_id],
        ] as const) {
          const userId = ich ? kontoFuer(ich, '') : undefined
          if (!userId) continue
          const rumpf = trolleyRumpf({
            trolley: trolleyName.get(t.trolley_id) ?? '',
            datum: t.datum,
            von: kurzeZeit(t.von, t.von),
            bis: kurzeZeit(t.bis, t.bis),
            person: anderer ? namen.get(anderer) : undefined,
          })
          trolleyJeKonto.set(userId, [...(trolleyJeKonto.get(userId) ?? []), rumpf])
        }
      }
      for (const [userId, ruempfe] of trolleyJeKonto) {
        if (sentToday.has(`${userId}|trolley`)) {
          skipped++
          continue
        }
        const rumpf = ruempfe.join(' · ')
        for (const [lang, subs] of nachSprache(subsByUser.get(userId) ?? [])) {
          const push: Push = {
            userId,
            title: pushTexte(lang).trolley,
            body: uebersetzer(lang)(rumpf),
            url: `${APP_URL}#go=aufgaben`,
          }
          preview.push(push)
          sendQueue.push({ push, subs })
        }
        notifRows.push({ congregation_id: cong.id, user_id: userId, type: 'erinnerung', title: TITEL_TROLLEY, body: rumpf })
        logRows.push({ congregation_id: cong.id, user_id: userId, kind: 'trolley' })
      }

      if (unreachable.length > 0) {
        // Der Rumpf ist für **alle** Planer derselbe und hängt nur an der
        // Sprache. Beides stand bis hierher in der Planer-Schleife und wurde
        // je Planer (und je Sprache) neu zusammengesetzt.
        // Der Name als gekennzeichneter Freitext — die Glocke übersetzt beim
        // Anzeigen jedes Atom, und ein Bruder namens „Markus 2" stünde dort
        // sonst als „Mark 2" (`_shared/i18n/freitext.ts`). Für den Push gilt
        // dasselbe eine Zeile tiefer, wo der Kommentar es seit je fordert.
        // Dienste desselben Termins alphabetisch, wie in jeder Nachricht (`inDienstFolge`).
        const nachDienst = (tr: (s: string) => string, lang: string) => inDienstFolge(unreachable, (u) => u.eintrag, tr, lang)
        const rumpfDeutsch = nachDienst((s) => s, 'de')
          .map((u) => `${alsFreitext(u.name)} — ${kanonisch(u.eintrag)}`)
          .join(' · ')
        const rumpfJeSprache = new Map<string, string>()
        const rumpfFuer = (lang: string): string => {
          const fertig = rumpfJeSprache.get(lang)
          if (fertig !== undefined) return fertig
          const tr = uebersetzer(lang)
          // Der Name bleibt, was er ist — Eigennamen werden nicht übersetzt.
          const gebaut = nachDienst(tr, lang)
            .map((u) => `${alsFreitext(u.name)} — ${uebersetzt(u.eintrag, tr)}`)
            .join(' · ')
          rumpfJeSprache.set(lang, gebaut)
          return gebaut
        }
        for (const m of members) {
          // Admins und Planer: Wer zuteilt, spricht den Unerreichbaren an (4.10.2026).
          // Die Art im Tagebuch heißt weiter `planner` — die Meldung an die Planer.
          if (!m.admin && !m.zuteiler) continue
          if (sentToday.has(`${m.user_id}|planner`)) {
            skipped++
            continue
          }
          for (const [lang, subs] of nachSprache(subsByUser.get(m.user_id) ?? [])) {
            const p: Push = {
              userId: m.user_id,
              title: pushTexte(lang).unerreichbar,
              body: rumpfFuer(lang),
              url: `${APP_URL}#go=planen`,
            }
            preview.push(p)
            sendQueue.push({ push: p, subs })
          }
          /*
           * **Auch in die Glocke, nicht nur als Push.**
           *
           * Diese Meldung ging bis dahin ausschließlich per Push hinaus — und
           * die Schleife darüber läuft je Push-Abo. Ein Planer ohne Abo bekam
           * also gar nichts, wurde aber unten trotzdem als benachrichtigt
           * verbucht. Genau die Auskunft, die er braucht, um jemanden
           * persönlich zu erinnern, erreichte ihn damit nie.
           *
           * Kanonisch deutsch wie jede Glocken-Zeile; übersetzt wird beim
           * Anzeigen. Kein `task_key`: die Aufgabe gehört einem anderen, der
           * Planer hat hier nichts zu bestätigen.
           */
          notifRows.push({
            congregation_id: cong.id,
            user_id: m.user_id,
            type: 'erinnerung',
            title: TITEL_UNERREICHBAR,
            body: rumpfDeutsch,
          })
          logRows.push({ congregation_id: cong.id, user_id: m.user_id, kind: 'planner' })
        }
      }

      /*
       * **Die Zahl am App-Symbol** (T184): Jeder Push dieses Laufs bringt sie
       * mit — die offenen Zusagen des Empfängers über alle künftigen Wochen,
       * nicht nur die im Fenster der Erinnerung. Der tägliche Lauf hält sie
       * so auch bei geschlossener App ungefähr auf dem Stand.
       */
      // Ohne VAPID-Schlüssel geht ohnehin kein Push hinaus (unten) — dann nicht erst zählen.
      const pushes = sendQueue.slice(ersterPush)
      if (SEND_PUSH && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && pushes.length > 0) {
        const zahlen = await appZahlenLaden(klient, cong.id, pushes.map((q) => q.push.userId), todayUTC)
        for (const { push } of pushes) push.zahl = zahlen.get(push.userId)
      }
    }

    /*
     * **Je Versammlung für sich.** Bis zum 16.10.2026 stand der ganze Lauf in
     * einem einzigen `try`: Scheiterte eine Abfrage einer Versammlung — ein
     * kurzer 5xx von PostgREST genügt —, brach er ab, bevor irgendetwas
     * hinausging, und keine Versammlung bekam an diesem Tag eine Erinnerung.
     * Der Cron läuft einmal täglich und wiederholt nicht. Jetzt fällt nur die
     * eine aus; die Antwort sagt es mit Status 500, damit es im Protokoll
     * steht.
     *
     * Ihre Abfragen stehen am Anfang von `versammlungBearbeiten` — scheitert
     * eine, hat die Versammlung noch nichts in die gemeinsamen Listen
     * geschrieben.
     */
    let fehlerVersammlungen = 0
    for (const cong of congs) {
      try {
        await versammlungBearbeiten(cong)
      } catch (err) {
        fehlerVersammlungen++
        console.error(`send-reminders (Versammlung ${cong.id}):`, err instanceof Error ? err.message : String(err))
      }
    }

    if (SEND_PUSH) {
      // Jede Zustellung ist eine eigene HTTPS-Fahrt zu FCM/Mozilla/Apple und
      // hängt an keiner anderen — gebündelt wird deshalb über den **ganzen**
      // Lauf, nicht je Empfänger (`_shared/push.ts`).
      //
      // **Ohne VAPID-Schlüssel gar nicht erst antreten.** `vapidSetzen` sagt
      // es; sein Rückgabewert wurde hier als einziger der drei Functions
      // weggeworfen (`send-plan` und `substitute` fragen ihn seit je). Ohne
      // Schlüssel scheiterte danach jede einzelne Zustellung — laut, aber nur
      // in den Logs. Die Glocke geht so oder so hinaus; sie ist der Teil, der
      // bleibt.
      const kannSenden = vapidSetzen(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
      const zustellungen: Zustellung[] = sendQueue.flatMap(({ push, subs }) =>
        subs.map((abo) => ({
          abo,
          titel: push.title,
          body: push.body,
          url: push.url ?? APP_URL,
          zahl: push.zahl,
        })),
      )
      const erg = kannSenden
        ? await zustellen(zustellungen, abbestellerFuer(klient))
        : { gesendet: 0, abgelaufen: 0, fehlgeschlagen: zustellungen.length }
      sent += erg.gesendet
      expired += erg.abgelaufen
      failed += erg.fehlgeschlagen
      // Je Versammlung eine Anfrage, nebeneinander: Ein INSERT ist ganz oder
      // gar nicht, und eine abgewiesene Zeile (ein eben gelöschtes Konto) nähme
      // sonst jeder anderen Versammlung ihre Glocken und ihre Einträge.
      await Promise.all(jeVersammlung(notifRows).map((zeilen) => klient.insert('notifications', zeilen)))
      // Versand-Tagebuch schreiben, damit ein zweiter Lauf heute nicht doppelt
      // sendet. Nach dem eigentlichen Versand — scheitert das Schreiben, wurde
      // immerhin gesendet (schlimmstenfalls eine Wiederholung, nie Verlust).
      // Was ein Lauf daneben schon eingetragen hat, bleibt stehen
      // (`ignoreDuplicates`); sonst verwürfe eine Dublette den ganzen Stapel.
      await Promise.all(jeVersammlung(logRows).map((zeilen) => klient.insert('reminder_log', zeilen, { ignoreDuplicates: true })))
      // Wartung im selben Lauf: alte Mitteilungen nach Aufbewahrungsfrist löschen
      await pruneNotifications()
    }

    return json(
      {
        ok: fehlerVersammlungen === 0,
        dryRun: !SEND_PUSH,
        pushes: SEND_PUSH ? sent : preview.length,
        skipped, // heute bereits benachrichtigt (Doppel-Versand-Sperre)
        expired,
        failed, // vom Push-Dienst abgewiesen — sonst sieht ein Totalausfall aus wie Ruhe
        // Versammlungen, die dieser Lauf auslassen musste (siehe oben) — die Gründe stehen im Protokoll.
        fehlerVersammlungen,
        notifications: notifRows.length,
        // Vorschau nur im Dry-Run — zum gefahrlosen Testen per curl
        preview: SEND_PUSH ? undefined : preview,
      },
      fehlerVersammlungen > 0 ? 500 : 200,
    )
  } catch (err) {
    // Nur in die Logs, nicht in die Antwort — dieselbe Linie wie in
    // `substitute`, `send-plan`, `import-week` und `send-invite`: Die
    // REST-Fehler tragen Pfad und rohen PostgREST-Rumpf, verraten also
    // Tabellen, Spalten und die Bedingung, an der ein Versuch scheiterte.
    //
    // Hier hinter dem `CRON_SECRET` zwar nur für den Betreiber sichtbar — aber
    // eine Ausnahme, die man begründen muss, ist eine Ausnahme zu viel: Wer
    // die fünf Functions nebeneinander liest, soll überall dieselbe Antwort
    // finden. Der Cron wertet ohnehin nur den Status aus.
    console.error('send-reminders:', err instanceof Error ? err.message : String(err))
    return json({ error: 'server-error' }, 500)
  }
})
