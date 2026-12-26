// =============================================================================
// Supabase Edge Function: substitute — Ersatz für Hilfsdienste, Absagen melden
// =============================================================================
// Fünf Aktionen (Aufruf mit Nutzer-JWT, supabase.functions.invoke):
//
//   { action: 'seek', congregationId, taskKey }
//     Nach „Ich kann nicht" bei einem Hilfsdienst: benachrichtigt alle
//     qualifizierten Personen (gleicher Dienst, am Tag nicht abwesend) per
//     In-App-Mitteilung + Web-Push, dass ein Ersatz gesucht wird.
//     Auslösen darf nur, wer in dem Slot steht. Je offenem Gesuch geht es
//     einmal hinaus, für Vergangenes nicht.
//
//   { action: 'take', congregationId, taskKey }
//     Jemand springt ein: trägt den Aufrufer in den Hilfsdienst-Slot ein
//     (Woche wird aktualisiert), setzt seine Bestätigung, entfernt die alte
//     Bestätigung und informiert Ursprungsperson + Planer (In-App + Push).
//     Nur, wenn der jetzige Inhaber abgesagt hat.
//     Läuft mit Service-Role, weil Wochen/Bestätigungen nur der Planer schreibt.
//     Die Woche wird bedingt geschrieben (409, wenn jemand schneller war).
//
//   { action: 'withdraw', taskKey }
//     „Doch bestätigen" nach einer Absage: Das Gesuch ist erledigt, bevor
//     jemand eingesprungen ist. Entfernt die Zeilen „Ersatz gesucht" aus den
//     Glocken aller Angepingten. Auslösen darf, wer auch suchen darf.
//
//   { action: 'fill', taskKey, heute? }  (seit 4.10.2026, `fuellen.ts`)
//     Einen freien Hilfsdienst-Platz selbst übernehmen, in einer Woche, deren
//     Plan gesendet ist — Programmpunkte und den Ratgeber teilt seit dem
//     25.10.2026 nur der Planer zu (Betreiber). Trägt den Aufrufer ein und
//     setzt seine Zusage; keine Mitteilung (Betreiber). `heute` ist der
//     Kalendertag des Geräts — was davor liegt, ist vorbei.
//
//   { action: 'absage', taskKeys, nachricht?, heute? }  (seit 13.11.2026, `absage.ts`)
//     Absagen denen melden, die planen: je Platz eine Zeile in der Glocke von
//     Admin und Planern — bei einem Gruppentreffpunkt auch von Aufseher und
//     Gehilfe —, dazu je Empfänger ein Push mit allen Plätzen, bei denen er neu
//     zuteilen muss (nicht bei Hilfsdiensten). Melden darf nur, wer an dem
//     Platz steht — und jede Absage geht einmal hinaus.
//
// Plätze hinter der eingestellten Platzzahl gibt es für 'seek' und 'take'
// nicht (404 'slot-not-found').
//
// Alle fünf Aktionen weisen eine **ausgefallene** Zusammenkunft ab (T30, 409
// 'meeting-cancelled'): dort ist nichts zu vertreten. Die App zeigt solche
// Aufgaben gar nicht erst an — hier landet nur, wer den Ausfall noch nicht
// gesehen hat.
//
// Sicherheit: Aufrufer muss per JWT eingeloggtes Mitglied sein; für 'take'
// zusätzlich für den Dienst qualifiziert, und es muss überhaupt ein Ersatz
// gesucht sein. Die **Versammlung kommt aus der eigenen Mitgliedszeile**, nie
// aus dem Rumpf (siehe `congregationId` unten) — alle DB-Zugriffe sind darauf
// gescoped, und jeder Wert geht durch `wert()` in den Pfad.
//
// Secrets: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (wie
//   send-reminders), APP_URL optional. SUPABASE_URL / SERVICE_ROLE_KEY automatisch.
//
// Ausgerollt wird über die CI, mit dem Push (.github/workflows/ausrollen.yml);
// verify_jwt steht in supabase/config.toml.
// =============================================================================

import { CORS, json, restKlient, wert } from '../_shared/rest.ts'
import { wocheSchreiben } from '../_shared/woche-schreiben.ts'
import { schluesselTeile } from '../_shared/aufgaben-schluessel.ts'
import { abbestellerFuer, vapidSetzen, type Zustellung, zustellen } from '../_shared/push.ts'
import {
  type Abweichungen,
  heuteUtc,
  istAusgefallenFuer,
  personDisplayName,
  terminDerWoche,
  terminTag,
  terminText,
  ZEITEN_SPALTEN,
  zeitenAus,
  type ZeitenRow,
} from '../_shared/planung.ts'
import { abosJeKonto, kontoAufloeser } from '../_shared/konten.ts'
import { alsFreitext } from '../_shared/i18n/freitext.ts'
import { type SubscriptionRow, uebersetzerFuer } from '../_shared/zuteilungen.ts'
import { bibelbuecherLaden } from '../_shared/i18n/translate.ts'
import { substituteTexte, TITEL_GEFUNDEN, TITEL_GESUCHT } from './texte.ts'
import { platzFuellen } from './fuellen.ts'
import { uebernahmeVermerken } from './uebernommen.ts'
import { absageMelden, absageSchluessel, type Sendung } from './absage.ts'
import { HINDERNIS_STATUS, stehtImDienst, uebernahmeHindernis } from '../_shared/freie-plaetze.ts'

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
const rest = restKlient(SUPABASE_URL, SERVICE_KEY)

/* ---- Datenmodell (Teilmengen) ---- */
interface Slot {
  name?: string
  pid?: string
}
interface Meeting {
  date?: string
  helpers?: Record<string, Slot[]>
}
interface Week {
  start?: string
  mid?: Meeting
  we?: Meeting
  /**
   * Abweichungen dieser Woche — verlegter Tag, andere Uhrzeit, Ausfall (T30).
   * Ohne sie rechnete die Ersatzsuche am regulären Wochentag und prüfte die
   * Abwesenheit am falschen Datum; `send-reminders` liest sie längst.
   */
  dev?: Abweichungen
}
interface Person {
  id: string
  fn: string
  ln: string
  priv: Record<string, boolean>
}
/* `meetingDayOffsets`, `WEEKDAY_OFFSET` und `displayName` stehen jetzt in
   `_shared/planung.ts` — dieselbe Rechnung wie in send-reminders und im
   Client. Getrennte Kopien hatten schon einmal auseinandergefunden (B8/T40). */

/*
 * Der Wochentag-Versatz stand hier als eigene Fassung — und kannte als einzige
 * der drei die Abweichungen nicht (T30). Verlegte der Planer eine
 * Zusammenkunft, prüfte die Ersatzsuche die Abwesenheit am regulären Tag und
 * bot jemanden an, der am echten fehlt. Jetzt gilt `versatzMitAbweichung` aus
 * `_shared/planung.ts`, dieselbe Rangfolge wie im Client und in
 * send-reminders: Abweichung vor Rhythmus. Den Kalendertag daraus rechnet
 * `terminTag`, wie beim Übernehmen eines freien Platzes und beim Tauschen.
 */

/**
 * Wer an diesem Tag fehlt — gelesen werden nur die Abwesenheiten, die ihn
 * einschließen. Ohne Tag (Vorlagenwoche) fehlt niemand.
 *
 * Bis zum 16.10.2026 kamen alle der Versammlung, für jede Aktion. Die Tabelle
 * wird nie aufgeräumt, und PostgREST liefert je Abfrage höchstens `max-rows`
 * Zeilen (gehostet 1000) — ohne Fehler, ohne Hinweis. Ab der tausendsten
 * fehlten beliebige, und wer an dem Tag weg ist, bekam trotzdem „Ersatz
 * gesucht".
 */
async function abwesendeAm(cong: string, tagISO: string | null): Promise<ReadonlySet<string>> {
  if (!tagISO) return new Set()
  const zeilen = await rest.get<{ person_id: string | null }[]>(
    `absences?select=person_id&congregation_id=eq.${wert(cong)}` +
      `&from_date=lte.${wert(tagISO)}&to_date=gte.${wert(tagISO)}`,
  )
  // Ohne Person gehört die Abwesenheit niemandem: Sie kam von einem Konto
  // ohne verknüpfte Person, oder die Person wurde gelöscht (`on delete set
  // null`). Der Client zieht dieselbe Grenze (`absence.ts`); hier landete
  // stattdessen ein `null` in einer Menge von Kennungen — wirkungslos, weil
  // keine Id darauf passt, aber eben auch nur zufällig.
  return new Set(zeilen.flatMap((a) => (a.person_id ? [a.person_id] : [])))
}

interface Member {
  user_id: string
  person_id: string | null
  admin: boolean
  /** Planer-Recht (4.10.2026): Er sucht Ersatz wie der Admin, also erfährt er „Ersatz gefunden". */
  zuteiler?: boolean
}
const displayName = (p: Person): string => personDisplayName(p.fn, p.ln)

/**
 * Zerlegt einen Hilfsdienst-Schluessel — null bei allem anderen.
 *
 * Vorn steht seit T66 der **Montag der Woche** ("2026-09-07"). Die frueheren
 * Positions-Schluessel wurden eine Zeit lang mitgelesen; seit Stufe 3 nicht
 * mehr -- es gibt die Spalte `weeks.position` nicht mehr, ueber die sie
 * ueberhaupt zu finden waren. Ein Schluessel ohne Kennung bezeichnet damit
 * keine Woche und wird abgewiesen.
 *
 * Hier stand dafuer ein eigener Zerleger; er ist der gemeinsamen Fassung
 * gewichen (`_shared/aufgaben-schluessel.ts`), damit ein Formatwechsel nicht
 * wieder an sechs Stellen nachgezogen werden muss.
 */
function parseKey(
  key: string,
): { woche: string; tab: 'mid' | 'we'; svc: string; pos: number } | null {
  const teile = schluesselTeile(key)
  return teile?.art === 'helper' ? teile : null
}

/**
 * Push an Mengen von Abos — Titel **und Rumpf** je **Gerätesprache**, nicht je
 * Nutzer: Die Sprache hängt am Abo. Der Anfragende wartet auf diesen Versand,
 * deshalb alle Sendungen in einem Zug (das Bündeln übernimmt `zustellen`).
 *
 * **Der Rumpf ging bis zum 26.9.2026 kanonisch deutsch hinaus** — in jeder
 * Sprache „Mikrofone · Dienstag, 8. September · 19:00 · Name" unter einem
 * übersetzten Titel. Gebaut war er längst für den Fragment-Übersetzer (Atome,
 * Name als Freitext markiert); nur übersetzte ihn hier niemand, anders als in
 * `send-reminders` und `send-plan`. Die Glocke fiel nicht auf: Sie übersetzt
 * beim Anzeigen.
 */
async function pushen(sendungen: readonly Sendung[]): Promise<void> {
  if (!vapidSetzen(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)) return
  // Ohne die Tabellen blieben Buchnamen in den Rümpfen deutsch.
  await bibelbuecherLaden()
  const trFuer = uebersetzerFuer()
  const zustellungen: Zustellung[] = sendungen.flatMap(({ subs, titel, rumpf, url, tag }) =>
    subs.map((s) => ({
      abo: s,
      titel: titel(s.lang),
      body: rumpf(trFuer(s.lang), s.lang ?? 'de'),
      url,
      ...(tag ? { tag } : {}),
    })),
  )
  await zustellen(zustellungen, abbestellerFuer(rest))
}

/** In-App-Mitteilung + Push (mit Deep-Link-Ziel) an eine Menge von Nutzern. */
async function notifyUsers(
  cong: string,
  userIds: string[],
  subsByUser: Map<string, SubscriptionRow[]>,
  /** Kanonisch deutscher Titel — Schluessel, unter dem die Glocke uebersetzt. */
  titel: string,
  /** Titel je Geraetesprache fuer den Push. */
  pushTitel: (lang: string | null) => string,
  body: string,
  url: string,
  /**
   * Aufgabe, um die es geht. Damit laesst sich die Zeile
   * spaeter wiederfinden — „Ersatz gesucht" blieb sonst in der Glocke aller
   * Qualifizierten stehen, auch wenn laengst jemand eingesprungen war (T86).
   */
  taskKey?: string,
  /**
   * Bündelung auf dem Sperrbildschirm (`Zustellung.tag`).
   *
   * Ohne Angabe bündelt der Service Worker nach dem **Titel** — und der ist bei
   * beiden Meldungen dieser Function für jede Aufgabe derselbe. Zwei offene
   * Ersatzgesuche verdrängten sich dadurch gegenseitig: Wer beide betreuen
   * könnte, sah nur das jüngere. Deshalb je Aufgabe ein eigener Schlüssel.
   */
  pushTag?: string,
): Promise<void> {
  const ids = [...new Set(userIds)]
  if (ids.length === 0) return
  // In der Glocke steht der kanonisch deutsche Titel; NOTIF_TITLE_KEY bringt
  // ihn beim Anzeigen in die Sprache des Lesers. Der Rumpf besteht aus
  // ' · '-Atomen (Dienst, Termin, Name), die der Fragment-Uebersetzer erledigt.
  await rest.send(
    'POST',
    'notifications',
    ids.map((user_id) => ({
      congregation_id: cong,
      user_id,
      type: 'zuteilung',
      title: titel,
      body,
      ...(taskKey ? { task_key: taskKey } : {}),
    })),
  )
  await pushen([
    { subs: ids.flatMap((u) => subsByUser.get(u) ?? []), titel: pushTitel, rumpf: (tr) => tr(body), url, tag: pushTag },
  ])
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const userId = await rest.userId(req)
    if (!userId) return json({ error: 'unauthorized' }, 401)

    const payload = (await req.json().catch(() => null)) as {
      action?: string
      /**
       * Wird **nicht ausgewertet** — die Versammlung stammt aus der
       * Mitgliedszeile des Aufrufers (unten).
       *
       * Vorher hing daran alles: Der Rumpfwert ging ungeprüft in jeden
       * REST-Pfad, und ein angehängtes `#` schnitt die nachfolgenden Filter ab
       * (siehe `wert()`). Ein einfaches Mitglied konnte damit die Wochen der
       * ganzen Versammlung überschreiben und sämtliche Bestätigungen und
       * Mitteilungen löschen — alles mit Service-Role, also an RLS vorbei.
       * Ein zweiter Weg zur selben Auskunft ist immer der schwächere: Der
       * Aufrufer hat ohnehin genau eine Versammlung, also wird sie gelesen,
       * nicht geglaubt. So macht es `send-invite` seit jeher.
       *
       * Das Feld steht hier nur noch als **Duldung**: Der Client schickt es
       * seit dem 24.8.2026 nicht mehr, aber eine App, die als PWA installiert
       * ist, kann eine ältere Fassung im Cache haben. Ihr Aufruf soll
       * funktionieren, nicht an einem überzähligen Feld scheitern.
       */
      congregationId?: string
      taskKey?: string
      /** Bei 'absage': die abgesagten Plätze (`absageSchluessel`). */
      taskKeys?: unknown
      /** Bei 'fill', 'take' und 'absage': der Kalendertag des Geräts („YYYY-MM-DD"), siehe `heuteUtc`. */
      heute?: string
      /** Bei 'absage': was der Absagende dem Planer dazuschreibt, frei und freiwillig. */
      nachricht?: unknown
    } | null
    // „Heute" ist der Tag des Geräts, soweit glaubhaft (für 'fill' und 'take'):
    // In UTC wäre zwischen Mitternacht und 02:00 noch der Vortag, und eine
    // Zusammenkunft vom Abend ließe sich noch übernehmen.
    const heute = new Date(heuteUtc(payload?.heute)).toISOString().slice(0, 10)
    // Einen freien Platz selbst übernehmen — ein eigener Weg mit eigenen Regeln
    // (`fuellen.ts`): kein Ersatzgesuch, aber ein gesendeter Plan.
    if (payload?.action === 'fill') return await platzFuellen(rest, userId, String(payload.taskKey ?? ''), heute)
    // Absagen melden — für jeden Platz, nicht nur Hilfsdienste (`absage.ts`).
    if (payload?.action === 'absage') {
      const anfrage = {
        taskKeys: absageSchluessel(payload),
        nachricht: typeof payload.nachricht === 'string' ? payload.nachricht : '',
        heute,
        appUrl: APP_URL,
      }
      return await absageMelden(rest, userId, anfrage, pushen)
    }
    const parts = parseKey(payload?.taskKey ?? '')
    if (
      !parts ||
      (payload?.action !== 'seek' && payload?.action !== 'take' && payload?.action !== 'withdraw')
    ) {
      return json({ error: 'bad-request' }, 400)
    }

    const eigene = await rest.get<(Member & { congregation_id: string })[]>(
      `members?select=user_id,person_id,admin,congregation_id&user_id=eq.${wert(userId)}`,
    )
    const caller = eigene[0]
    if (!caller) return json({ error: 'forbidden' }, 403)
    const cong = caller.congregation_id

    const [members, weekRows, services, persons, subsRows, congRows] = await Promise.all([
      rest.get<Member[]>(
        `members?select=user_id,person_id,admin,zuteiler&congregation_id=eq.${wert(cong)}`,
      ),
      // `start` aus der **Spalte**, nicht aus dem Blob (T66): die Kennung steht
      // dort, `data.start` ist nur noch Beifang und könnte jederzeit wegfallen.
      rest.get<{ start: string; data: Week; updated_at: string }[]>(
        `weeks?select=start,data,updated_at&congregation_id=eq.${wert(cong)}&start=eq.${wert(parts.woche)}`,
      ),
      rest.get<{ key: string; name: string; count?: number; groups?: boolean }[]>(
        `services?select=key,name,count,groups&congregation_id=eq.${wert(cong)}`,
      ),
      rest.get<Person[]>(`persons?select=id,fn,ln,priv&congregation_id=eq.${wert(cong)}`),
      rest.get<SubscriptionRow[]>(
        `push_subscriptions?select=id,user_id,endpoint,p256dh,auth,lang&congregation_id=eq.${wert(cong)}`,
      ),
      rest.get<ZeitenRow[]>(`congregations?select=${ZEITEN_SPALTEN}&id=eq.${wert(cong)}`),
    ])
    const week = weekRows[0]?.data
    const meeting = week?.[parts.tab]
    const slot = meeting?.helpers?.[parts.svc]?.[parts.pos]
    if (!week || !meeting || !slot) return json({ error: 'slot-not-found' }, 404)
    // Entfällt die Zusammenkunft, gibt es nichts zu vertreten (T30): weder
    // jemanden zu suchen noch einzutragen. Die App zeigt solche Aufgaben gar
    // nicht erst an (`istAusgefallen` in deriveMyTasks) — hier landet also nur,
    // wer den Ausfall noch nicht gesehen hat. Genau dafür ist der Server da.
    if (istAusgefallenFuer(week.dev, parts.tab)) {
      return json({ error: 'meeting-cancelled' }, 409)
    }

    const svc: { key: string; name: string; count?: number; groups?: boolean } =
      services.find((s) => s.key === parts.svc) ?? { key: parts.svc, name: parts.svc }
    // Wird ein Dienst verkleinert, bleiben die Namen hinter der Grenze in der
    // Woche stehen, stehen aber in keinem Plan: Dort ist nichts zu suchen und
    // nichts zu übernehmen. Aufräumen ('withdraw') geht weiter.
    if (payload.action !== 'withdraw' && svc.count !== undefined && parts.pos >= svc.count) {
      return json({ error: 'slot-not-found' }, 404)
    }
    const svcName = svc.name
    // Wochentag und Uhrzeit dieser einen Zusammenkunft — einmal gerechnet und
    // zweimal gebraucht: für die Abwesenheitsprüfung (welcher Kalendertag?)
    // und für den Termin im Nachrichtentext (welcher Tag steht da?).
    const { versatz, zeit } = terminDerWoche(zeitenAus(congRows[0]), parts.tab, parts.woche, week.dev)
    /*
     * **Der Termin, nicht die Wochenspanne.**
     *
     * Hier stand `taskDateText(meeting.date)` — das rohe `date`-Feld. Bei einer
     * importierten Woche trägt das aber nur „7.–13. September": Die
     * jw.org-Überschrift nennt weder Wochentag noch Uhrzeit (B4). „Ersatz
     * gesucht" nannte damit eine ganze Woche, und wer die Meldung bekam, wusste
     * nicht, ob es um die Zusammenkunft unter der Woche oder die am Wochenende
     * geht. Die App daneben zeigte längst den Tag (`meetingDateText` über
     * `deriveSubstituteReqs`) — dieselbe Auskunft in zwei Fassungen, je nachdem,
     * ob sie aus dem Push oder aus dem Aufgaben-Blatt kam.
     *
     * `terminText` ist die Regel, nach der auch `send-reminders` und
     * `send-plan` rechnen: der Tag aus Wochenstart und Versatz, eine
     * Abweichung vor dem Rhythmus.
     */
    const date = terminText(weekRows[0]?.start ?? '', versatz, meeting.date, zeit)
    // Kalendertag dieser Zusammenkunft — Grundlage der Abwesenheitsprüfung.
    // Ohne ISO-Startdatum (Vorlagenwochen) bleibt sie aus, statt zu raten.
    const tagISO = terminTag(weekRows[0]?.start ?? '', versatz)
    const personById = new Map(persons.map((p) => [p.id, p]))
    /**
     * Darf diese Person den Platz übernehmen? — dieselbe Regel wie die App
     * (`uebernahmeHindernis`): Bereich, noch kein Platz dieses Dienstes (auch
     * nicht dieser: Dort steht noch, wer abgesagt hat), nicht vorbei, an dem
     * Tag da.
     */
    const reihe = meeting.helpers?.[parts.svc] ?? []
    const hindernisFuer = (p: Person, lage: { abwesend: boolean; vorbei: boolean }) =>
      uebernahmeHindernis({
        svc,
        hatBereich: (bereich) => Boolean(p.priv?.[bereich]),
        imDienst: stehtImDienst(reihe, { id: p.id, name: displayName(p) }),
        ...lage,
      })
    const kontoFuer = kontoAufloeser(members, persons)
    const subsByUser = abosJeKonto(subsRows)

    const callerPerson = caller.person_id ? personById.get(caller.person_id) : undefined
    const taskKeyEnc = wert(payload.taskKey!)

    /**
     * **Gehört der Platz dieser Person?** Id vor Name, wie in `gehoertZu` der
     * App: Trägt der Platz eine Id, ist entschieden, wem er gehört; der Name ist
     * nur dort ein Anhalt, wo es keine Id gibt (Altbestand). Mit einem Oder
     * käme der Namensvetter durch.
     */
    const haelt = (p: Person | undefined): boolean =>
      p !== undefined && (slot.pid ? slot.pid === p.id : slot.name === displayName(p))
    // Ein Gesuch verschickt an alle Qualifizierten „<Name> kann nicht", und wer
    // es zurückzieht, räumt deren Glocken. Beides darf nur, wer in dem Platz
    // steht: Wer früher darin stand, spricht nicht für den jetzigen Inhaber,
    // auch wenn seine Absage noch dasteht.
    const darfGesuchFuehren = haelt(callerPerson)
    /**
     * Die Zeilen „Ersatz gesucht" zu genau diesem Platz aus den Glocken ALLER
     * Qualifizierten (T86) — beim Einspringen wie beim Zurückziehen. Nur die
     * Mitteilungen zu diesem Platz; „Ersatz gefunden" entsteht erst danach und
     * bleibt.
     */
    const gesuchZeilenLoeschen = async (): Promise<void> => {
      await rest.send(
        'DELETE',
        `notifications?congregation_id=eq.${wert(cong)}&task_key=eq.${taskKeyEnc}` +
          `&title=eq.${wert(TITEL_GESUCHT)}`,
      )
    }

    if (payload.action === 'withdraw') {
      /*
       * „Doch bestätigen" nach einer Absage: Das Gesuch ist erledigt, bevor
       * jemand eingesprungen ist. Bis zum 25.9.2026 räumte nur `take` die
       * Zeilen — wer abgesagt hatte und doch konnte, ließ „Ersatz gesucht" bei
       * allen Angepingten stehen, und wer darauf tippte, fand einen Platz, der
       * längst wieder besetzt war (T118). Den Push auf dem Sperrbildschirm
       * holt das nicht zurück; die App zeigt beim nächsten Öffnen nichts mehr.
       * Die eigene Bestätigung schreibt der Client selbst (RLS erlaubt ihm die
       * eigene Zeile); hier geht es nur um die fremden Glocken.
       */
      if (!darfGesuchFuehren) return json({ error: 'forbidden' }, 403)
      await gesuchZeilenLoeschen()
      return json({ ok: true, withdrawn: true })
    }

    if (payload.action === 'seek') {
      if (!darfGesuchFuehren) return json({ error: 'forbidden' }, 403)

      const declinedBy = slot.name ?? ''
      /*
       * **Jedes Gesuch einmal**: Solange „Ersatz gesucht" zu diesem Platz mit
       * diesem Namen in einer Glocke steht, ist er gesucht — sonst schickte
       * jeder weitere Aufruf allen dieselbe Nachricht noch einmal. Die Zeilen
       * gehen, sobald die Absage geht ('withdraw', Einspringen, Umteilen); eine
       * neue Absage sucht also wieder. Zeilen zum Vorgänger zählen nicht.
       */
      const offen = await rest.get<{ body: string }[]>(
        `notifications?select=body&congregation_id=eq.${wert(cong)}&task_key=eq.${taskKeyEnc}` +
          `&title=eq.${wert(TITEL_GESUCHT)}`,
      )
      if (offen.some((z) => z.body.includes(alsFreitext(declinedBy)))) return json({ ok: true, notified: 0 })
      const abwesende = await abwesendeAm(cong, tagISO)
      /*
       * Das Gesuch erreicht, wer den Platz übernehmen dürfte — dieselbe Regel,
       * nach der die App es ihm zeigt (`deriveSubstituteReqs`); sonst sähe er
       * in der App etwas, wovon er nie erfahren hat, oder bekäme eine
       * Nachricht zu einem Platz, den er nicht nehmen darf. Der Absagende steht
       * noch auf dem Platz und fällt damit heraus — über die Id, wo der Platz
       * eine trägt: Über den Namen fiele sein Namensvetter mit heraus,
       * ausgerechnet der, der ihn am ehesten vertreten könnte.
       */
      const peers = persons
        .filter(
          (p) =>
            hindernisFuer(p, { abwesend: abwesende.has(p.id), vorbei: tagISO !== null && tagISO < heute }) === null,
        )
        .map((p) => kontoFuer(p.id, displayName(p)))
        .filter((u): u is string => Boolean(u) && u !== userId)
      await notifyUsers(
        cong,
        peers,
        subsByUser,
        TITEL_GESUCHT,
        (lang) => substituteTexte(lang).gesucht,
        // Nur Atome: Dienst, Termin, Name. Der feste Satz („… kann nicht. Wer
        // springt ein?") steckte früher im Rumpf und stand deshalb in allen
        // 33 Sprachen deutsch da — dynamischer Text kommt durch keinen
        // Wörterbuch-Schlüssel.
        //
        // Der Name geht als gekennzeichneter Freitext hinaus: Er ist das eine
        // Atom, das kein Übersetzer anfassen darf (`_shared/i18n/freitext.ts`).
        [svcName, date, alsFreitext(declinedBy)].filter(Boolean).join(' · '),
        // Direkt zum Bereich Einspringen (T109). Er steht seit T134 auf „Freie
        // Plätze"; der Link nennt trotzdem „aufgaben": Eine ältere App kennt
        // `freie` nicht und öffnete nur den Start. Die neue führt ihn weiter
        // (`FRUEHER_AUF` in `src/app/deeplink.ts`).
        `${APP_URL}#go=aufgaben&abschnitt=einspringen`,
        payload.taskKey,
        payload.taskKey, // je Gesuch eine eigene Meldung, siehe `pushTag`
      )
      return json({ ok: true, notified: [...new Set(peers)].length })
    }

    // action === 'take'
    if (!callerPerson) return json({ error: 'not-qualified' }, 403)
    const callerName = displayName(callerPerson)
    const originalName = slot.name ?? ''
    /*
     * **Die Id des Eingeteilten festhalten, bevor der Slot umgeschrieben wird.**
     * Ein paar Zeilen tiefer steht dort der Aufrufer — und ganz unten soll der
     * Verdrängte erfahren, dass sein Platz weg ist.
     */
    const originalPid = slot.pid
    // Schon seiner — ein zweiter Aufruf nach einem Aussetzer: nichts zu tun. Id vor Name.
    if (stehtImDienst([slot], { id: callerPerson.id, name: callerName })) return json({ ok: true, already: true })
    // Dieselbe Regel wie in der App (`deriveSubstituteReqs`): Ein Knopf ist
    // keine Rechteprüfung.
    const hindernis = hindernisFuer(callerPerson, {
      abwesend: (await abwesendeAm(cong, tagISO)).has(callerPerson.id),
      vorbei: tagISO !== null && tagISO < heute,
    })
    if (hindernis) return json({ error: hindernis }, HINDERNIS_STATUS[hindernis])

    // Einspringen setzt voraus, dass jemand da war und abgesagt hat.
    //
    // Bisher genügten Mitgliedschaft und Qualifikation. Damit konnte sich jeder,
    // der einen Hilfsdienst kann, in JEDEN Platz dieses Dienstes schreiben — den
    // Eingeteilten verdrängen, dessen Bestätigung löschen und ihm und allen
    // Planern „Ersatz gefunden" schicken, ohne dass je ein Ersatz gesucht war.
    // Der Knopf dafür steht in der App zwar nur bei offenen Gesuchen
    // (`deriveSubstituteReqs`), aber ein Knopf ist keine Rechteprüfung.
    //
    // Es zählt **allein die Absage dessen, der jetzt im Platz steht** (Konto →
    // Person → Platz): Die eines Vorgängers, den der Planer inzwischen ersetzt
    // hat, nähme sonst dem neu Eingeteilten den Platz weg. Der leere Platz
    // fällt damit von selbst weg — für ihn gibt es keine.
    if (!originalName) return json({ error: 'not-sought' }, 409)
    const absagen = await rest.get<{ user_id: string }[]>(
      `confirmations?select=user_id&congregation_id=eq.${wert(cong)}` +
        `&task_key=eq.${taskKeyEnc}&status=eq.verhindert`,
    )
    const inhaberSagteAb = absagen.some((a) => {
      const personId = members.find((m) => m.user_id === a.user_id)?.person_id
      return haelt(personId ? personById.get(personId) : undefined)
    })
    if (!inhaberSagteAb) return json({ error: 'not-sought' }, 409)

    /*
     * Slot auf den Aufrufer umschreiben — aber nur, solange die Woche auf dem
     * Stand ist, den wir gelesen haben (`_shared/woche-schreiben.ts`, wie beim
     * Füllen eines freien Platzes und beim Zuteilen). Sonst war jemand
     * schneller; ohne Bedingung überschrieben sich zwei Übernahmen gegenseitig,
     * und der Zweite löschte danach die Bestätigung des Ersten.
     *
     * **Der Stand der ganzen Woche, nicht nur der Name im Platz.** Geschrieben
     * wird die ganze gelesene Woche. Bis zum 14.10.2026 hing die Bedingung nur
     * am Namen in diesem einen Platz: Zwei Übernahmen schlossen sich aus, aber
     * was der Admin zwischen Lesen und Schreiben an derselben Woche änderte,
     * schrieb die Übernahme mit dem gelesenen Stand still wieder zurück.
     */
    slot.name = callerName
    slot.pid = callerPerson.id
    const stand = weekRows[0]?.updated_at
    const neuerStand = stand ? await wocheSchreiben(rest, cong, parts.woche, stand, week) : null
    if (!stand || !neuerStand) return json({ error: 'slot-taken' }, 409)

    // Die Suche ist beendet: Die Zeilen „Ersatz gesucht" in den Glocken ALLER
    // Qualifizierten weg (T86). Sie standen dort sonst weiter, obwohl es nichts
    // mehr zu übernehmen gab — und wer darauf tippte, fand nichts.
    await gesuchZeilenLoeschen()

    await uebernahmeVermerken(rest, cong, payload.taskKey!, { userId, personId: callerPerson.id, name: callerName })

    /*
     * Ursprungsperson + Planer informieren — die Ursprungsperson **über ihre
     * Id**, wo der Platz eine trägt.
     *
     * Hier stand allein `persons.find((p) => displayName(p) === originalName)`.
     * Bei zwei Gleichnamigen entschied damit die Reihenfolge der Personenliste,
     * wer die Nachricht bekommt; hatte der zuerst gefundene kein Konto, bekam
     * sie **niemand** — der Eingeteilte verlor seinen Platz, ohne es zu
     * erfahren, und im Planen stand er als abgesagt.
     *
     * Dieselbe Grenze wie in `send-plan`, `send-reminders` und `idAufloeser`:
     * Trägt die Zuteilung eine Id, gilt sie. Der Name bleibt der Weg für
     * Altdaten und Hilfsdienste ohne Id.
     */
    const originalPerson = originalPid
      ? personById.get(originalPid)
      : persons.find((p) => displayName(p) === originalName)
    const recipients = [
      ...(originalPerson ? [kontoFuer(originalPerson.id, displayName(originalPerson))].filter(Boolean) as string[] : []),
      // Admins und Planer — wer zuteilt, sucht auch den Ersatz (4.10.2026).
      ...members.filter((m) => m.admin || m.zuteiler).map((m) => m.user_id),
    ]
    await notifyUsers(
      cong,
      recipients,
      subsByUser,
      TITEL_GEFUNDEN,
      (lang) => substituteTexte(lang).gefunden,
      [svcName, date, alsFreitext(callerName)].filter(Boolean).join(' · '),
      `${APP_URL}#go=aufgaben`,
      undefined, // die Glocken-Zeile trägt hier keinen Aufgabenschlüssel …
      payload.taskKey, // … der Push bündelt trotzdem je Aufgabe
    )
    // Der Stand vorher und nachher: Der Client übernimmt den neuen, wenn der
    // alte seiner war (`standDerFunctionUebernehmen`) — sonst meldete seine
    // nächste Änderung derselben Woche einen Konflikt, den es nicht gab.
    return json({ ok: true, taken: true, woche: parts.woche, vorher: stand, stand: neuerStand })
  } catch (err) {
    // Nur in die Logs, nicht in die Antwort: `restGet` hängt bei einem Fehler
    // Pfad und rohen PostgREST-Rumpf an die Meldung. Das ist beim Suchen
    // nützlich und beim Angreifen genauso — es verriet Tabellen, Spalten und
    // die Bedingung, an der ein Versuch scheiterte.
    console.error('substitute:', err instanceof Error ? err.message : String(err))
    return json({ error: 'server-error' }, 500)
  }
})
