// =============================================================================
// Supabase Edge Function: send-plan — „Plan senden"
// =============================================================================
// Drei Aktionen (Aufruf mit Nutzer-JWT, supabase.functions.invoke):
//
//   { action: 'plan', weekStart, bereich?, heute? }
//     Der Planer hat einen Bereich der Woche fertig und gibt ihn frei:
//     `bereich` 'zusammenkuenfte' (Programm und Hilfsdienste) oder
//     'predigtdienst' (Treffpunkte), wie `imVersandBereich` sie trennt. Ohne
//     `bereich` geht die ganze Woche — so ruft ein Gerät, das die neue App
//     noch nicht geladen hat. Jede eingeteilte
//     Person bekommt **eine** Nachricht mit allen ihren Aufgaben dieser Woche
//     (Glocke + Web-Push). Verschickt wird nur, was noch nicht verschickt war —
//     das Versand-Tagebuch `assignment_log` merkt sich das —,
//     und nur, was noch **ansteht**: Über eine Zusammenkunft, die gewesen ist,
//     geht keine Nachricht mehr hinaus. `heute` ist der Kalendertag des
//     Planers („YYYY-MM-DD"), damit Knopf und Versand denselben Tag meinen
//     (`heuteUtc`, _shared/planung.ts).
//
//   { action: 'entzug', entzuege: [{ taskKey, name, pid?, label?, datum?, still? }, …] }
//     Eine oder mehrere Zuteilungen, von denen die Person **wusste** (zugesagt
//     oder schon gemeldet, seit 15.10.2026), wurden zurückgezogen oder
//     verlegt. Die Betroffenen erfahren es sofort. Ohne diesen Weg bereitete
//     jemand weiter etwas vor, das ihm längst genommen war. `still`: Die Person
//     hat den Platz selbst abgegeben — nur ihre Tagebuchzeile geht.
//
//   { action: 'erinnern', weekStart, heute? }
//     „Jetzt erinnern" in den Zusagen der Woche (T121, Phase 5g): Wer von
//     einem Platz der Zusammenkünfte schon weiß (Tagebuch) und noch nicht
//     zugesagt hat, bekommt die Erinnerung sofort — dieselbe Nachricht wie vom
//     täglichen Lauf (`send-reminders`), und dieselbe Sperre: je Person und
//     Tag höchstens eine (`reminder_log`).
//
//     **Eine Liste, kein Einzelfall.** Der Client schickte je Entzug einen
//     eigenen Aufruf, und jeder wiederholte davor dieselben fünf REST-Runden
//     über alle Mitglieder, Personen und Push-Abos. Wer eine ganze
//     Zusammenkunft neu besetzt, löste damit ein Dutzend voller Aufrufe aus.
//     Die alte Einzelform (taskKey/name/… im Rumpf) wird weiter angenommen —
//     ein Browser-Tab, der seit Tagen offen liegt, schickt noch sie.
//
//     **Vergangenes kommt hier gar nicht erst an.** Welche Plätze vorbei sind,
//     weiß der Client, der den alten Stand der Woche in der Hand hat
//     (`entzogeneZuteilungen`); die Function bekommt nur Schlüssel und fertige
//     Texte. Sie prüft das deshalb nicht noch einmal — dieselbe Arbeitsteilung
//     wie bei Bezeichnung und Termin, die ebenfalls vom Client kommen. Dem
//     Gruppenaufseher glaubt sie beides nicht (`aufseherMeldung`).
//
// WARUM ES DIESE FUNCTION GIBT. Bis hierher erfuhr die eingeteilte Person von
// ihrer Zuteilung überhaupt nichts: die Mitteilung „Zuteilung gesendet" ging an
// die **Planer**, nicht an sie (in T74 gemessen und vertagt). Sie erfuhr es
// frühestens über die zeitliche Erinnerung, also `first` Tage vor der
// Zusammenkunft. Wer drei Wochen im Voraus plante, dessen Leute wussten zwei
// Wochen lang nichts — außer sie öffneten die App von sich aus.
//
// WARUM AUF KNOPFDRUCK und nicht bei jedem Klick: Planen ist eine Sitzung, kein
// Einzelakt. Eine Woche hat gut 35 Plätze; bei sofortigem Versand ginge für
// jedes Umsortieren eine Nachricht hinaus. Der Planer entscheidet, wann der
// Plan steht.
//
// Sicherheit: Aufrufer muss per JWT eingeloggt sein und zuteilen dürfen — Admin
// oder Planer (`members.admin`/`zuteiler`, 4.10.2026). Der Gruppenaufseher
// sendet nur, was seine Gruppe betrifft: den Plan der Woche für ihre
// Treffpunkte und den Entzug einer Leitung dort. Die Versammlung kommt aus
// seiner Mitgliedszeile, nie aus dem Rumpf; jeder Wert geht durch `wert()` in
// den Pfad (sonst beendet ein `#` die Abfrage still).
//
// Secrets: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (wie
//   send-reminders), APP_URL optional. SUPABASE_URL / SERVICE_ROLE_KEY automatisch.
//
// Ausgerollt wird über die CI, mit dem Push (.github/workflows/ausrollen.yml);
// verify_jwt steht in supabase/config.toml.
// =============================================================================

import { CORS, json, restKlient, wert, zeilenJePraefix } from '../_shared/rest.ts'
import { imVersandBereich, istVersandBereich, schluesselTeile, wochenPraefixe } from '../_shared/aufgaben-schluessel.ts'
import { appZahlenLaden } from '../_shared/app-zahl.ts'
import { abbestellerFuer, vapidSetzen, type Zustellung, zustellen } from '../_shared/push.ts'
import { heuteUtc, type MeetingTimes, personDisplayName, terminText, ZEITEN_SPALTEN, zeitenAus, type ZeitenRow } from '../_shared/planung.ts'
import { abosJeKonto, kontoAufloeser } from '../_shared/konten.ts'
import { austragen, type Ausgetragen, type Mitgeteilt, mitgeteiltLesen, mitteilungEintragen } from '../_shared/tagebuch.ts'
import {
  type Eintrag,
  FS_LEITER,
  type FsInstance,
  nachSprache,
  offeneDerWoche,
  type Pending,
  rumpfVon,
  type ServiceRow,
  type SubscriptionRow,
  uebersetzerFuer,
  type Week,
} from '../_shared/zuteilungen.ts'
import { bibelbuecherLaden } from '../_shared/i18n/translate.ts'
import { pushTexte } from '../send-reminders/texte.ts'
import { type PlanTexte, planTexte } from './texte.ts'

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

interface MemberRow {
  user_id: string
  person_id: string | null
  admin: boolean
}
interface PersonRow {
  id: string
  fn: string
  ln: string
}

/**
 * Ein zurückgezogener Platz, wie der Client ihn meldet.
 *
 * Bezeichnung und Termin kommen von dort und nicht aus der Datenbank: Der
 * Client hat den Platz gerade in der Hand, die Function könnte ihn nach dem
 * Überschreiben nicht mehr nachschlagen. Beides kanonisch deutsch, wie jeder
 * Mitteilungsrumpf; übersetzt wird beim Anzeigen bzw. je Gerät.
 */
interface EntzugRumpf {
  taskKey?: string
  name?: string
  /** Person-Id des Betroffenen, wo der Platz eine trug. */
  pid?: string
  label?: string
  datum?: string
  /** Die Person hat den Platz selbst abgegeben: Tagebuchzeile löschen, nichts melden. */
  still?: boolean
}

/** Was `jePersonMelden` zustellt; `uid` nur, wo das Tagebuch das Konto selbst nennt. */
type Meldung = EntzugRumpf & { name: string; art: keyof PlanTexte; uid?: string }

/* ---- Versand ------------------------------------------------------------- */

interface Empfaenger {
  userId: string
  subs: SubscriptionRow[]
}

/** Wohin ein Tipp auf die Nachricht führt — jede Art meint dieselbe Liste. */
const ZIEL = `${APP_URL}#go=aufgaben`

/** Konto einer eingeteilten Person — Id zuerst, Name nur ohne Id (`_shared/konten.ts`). */
type KontoFuer = (pid: string | undefined, name: string) => string | undefined

/** Ein offener Platz mit seiner fertigen Zeile (`offeneDerWoche`). */
type OffenerPlatz = Pending & { eintrag: Eintrag }

/**
 * Die Arten einer Nachricht: die des Plans und die Erinnerung, die sonst der
 * tägliche Lauf schickt (`send-reminders`).
 */
type Art = keyof PlanTexte | 'erinnerung'

/**
 * Der Titel einer Art in einer Sprache. Die Erinnerung trägt **denselben** wie
 * die von `send-reminders` — es ist dieselbe Nachricht, nur früher; ihre Texte
 * stehen dort und nicht ein zweites Mal hier.
 */
function titelVon(art: Art, lang: string): string {
  return art === 'erinnerung' ? pushTexte(lang).erinnerung : planTexte(lang)[art]
}

/**
 * Eine Nachricht an einen Empfänger: Glocke (kanonisch deutsch) und Push (je
 * Gerätesprache eigens gebaut).
 *
 * **Die Art bestimmt den Titel, nicht der Aufrufer.** Hier standen einmal drei
 * Felder nebeneinander — der deutsche Titel, eine Funktion für den übersetzten
 * und das Ziel —, die an beiden Bauplätzen fest zusammengehörten. Der deutsche
 * Titel ist per Konstruktion `planTexte('de')[art]`; ihn getrennt mitzugeben
 * hieß, denselben Text zweimal zu führen und beim Hinzufügen einer dritten Art
 * an drei Stellen daran zu denken.
 *
 * `taskKey` wird nur gesetzt, wenn die Nachricht **genau eine** Aufgabe
 * betrifft — dann macht die Glocke daraus eine, auf der man gleich bestätigen
 * kann (`notif.taskId` in NotificationsPanel). Bei mehreren Aufgaben zeigte ein
 * einzelner Knopf auf eine willkürliche davon.
 */
interface Nachricht {
  empfaenger: Empfaenger
  art: Art
  eintraege: Eintrag[]
  taskKey?: string
}

/**
 * Glocken-Zeilen und Push-Nachrichten hinausschicken.
 *
 * Die Glocke geht **gesammelt** in einem Insert hinaus, der Push je Empfänger
 * und Sprache. Reihenfolge mit Absicht: erst die Glocke, dann der Push. Wer auf
 * die Benachrichtigung tippt, landet in einer App, in der die Zeile schon
 * steht — andersherum käme er auf einen leeren Stand.
 */
async function verschicken(
  cong: string,
  nachrichten: Nachricht[],
  /** Der Kalendertag des Planers (`heuteUtc`) — mit ihm zählt auch die App die Zahl am Symbol. */
  heuteUTC: number,
  /**
   * Schreibt das Versand-Tagebuch — nach der Glocke und vor dem Push. Die App
   * zeigt nur eingetragene Plätze, und auch die Zahl am Symbol zählt nur sie:
   * Wer auf den Push tippt, findet seine Aufgabe.
   */
  vermerken: () => Promise<void> = async () => {},
): Promise<{ personen: number; push: number }> {
  const notifRows = nachrichten.map((n) => ({
    congregation_id: cong,
    user_id: n.empfaenger.userId,
    // Eine Erinnerung steht in der Glocke wie die des täglichen Laufs.
    type: n.art === 'erinnerung' ? 'erinnerung' : 'zuteilung',
    title: titelVon(n.art, 'de'),
    body: rumpfVon(n.eintraege),
    ...(n.taskKey ? { task_key: n.taskKey } : {}),
  }))
  // Ohne Glocke kein Erfolg: Wer hier weiterliefe, trüge die Leute als
  // benachrichtigt ins Tagebuch ein, und ein zweiter Druck sendete nichts mehr.
  if (notifRows.length > 0 && (await rest.zeilenSchreiben('POST', 'notifications', notifRows)) === null) {
    throw new Error('Mitteilungen nicht geschrieben')
  }
  await vermerken()

  const kannSenden = vapidSetzen(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
  const uebersetzer = uebersetzerFuer()
  // Die Zahl am App-Symbol (T184): Neue Zuteilungen heben sie, ein Entzug
  // senkt sie — der Push bringt sie mit, auch wenn die App zu ist. Gezählt
  // wird nur für Empfänger mit Push-Abo; die übrigen erreicht keine Zahl.
  const mitAbo = nachrichten.filter((n) => n.empfaenger.subs.length > 0).map((n) => n.empfaenger.userId)
  const zahlen = kannSenden ? await appZahlenLaden(rest, cong, mitAbo, heuteUTC) : new Map<string, number>()
  // Erst alle Texte bilden, dann in einem Zug zustellen.
  const zustellungen: Zustellung[] = []
  for (const n of nachrichten) {
    const zahl = zahlen.get(n.empfaenger.userId)
    // Je Sprache ein eigener Text: Er steht fest, sobald die Nachricht das Gerät
    // erreicht. Wer Geräte in zwei Sprachen hat, bekommt auf jedem die passende.
    for (const [lang, subs] of nachSprache(n.empfaenger.subs)) {
      if (subs.length === 0) continue
      const tr = uebersetzer(lang)
      const titel = titelVon(n.art, lang)
      const body = rumpfVon(n.eintraege, tr, lang)
      for (const abo of subs) zustellungen.push({ abo, titel, body, url: ZIEL, zahl })
    }
  }
  // Ohne VAPID-Schlüssel bleibt es bei der Glocke — kein Grund abzubrechen.
  const { gesendet } = kannSenden
    ? await zustellen(zustellungen, abbestellerFuer(rest))
    : { gesendet: 0 }
  return { personen: notifRows.length, push: gesendet }
}

/**
 * **Versenden, was neu ist** — je Person eine Nachricht, danach das Tagebuch.
 *
 * Hier stecken die Regeln, an die man sich nicht zweimal erinnern will: eine
 * Nachricht je Person, die ohne Konto ins Tagebuch, das Tagebuch erst nach der
 * Glocke.
 */
async function versenden(
  cong: string,
  neu: OffenerPlatz[],
  kontoFuer: KontoFuer,
  empfaengerFuer: (uid: string) => Empfaenger,
  personFuer: (pid: string | undefined, name: string) => { id: string | null; name: string },
  heuteUTC: number,
): Promise<Response> {
  if (neu.length === 0) return json({ ok: true, personen: 0, aufgaben: 0, ohneKonto: [] })

  await bibelbuecherLaden()
  const { nachrichten, ohneKonto } = nachrichtenJePerson(neu, 'zuteilung', kontoFuer, empfaengerFuer)
  // Tagebuch **nach** der Glocke — scheitert das Schreiben, sendet der nächste
  // Druck noch einmal (schlimmstenfalls eine Wiederholung, nie ein Ausfall).
  // Auch die ohne Konto werden eingetragen: sonst zeigte der Knopf für sie auf
  // ewig „noch nicht benachrichtigt", obwohl niemand sie erreichen kann.
  const vermerken = () =>
    // Auch, wer schon dasteht, darf im Stapel sein: Er behält seine Zeile.
    mitteilungEintragen(
      rest,
      neu.map((p) => {
        const person = personFuer(p.pid, p.name)
        return {
          congregation_id: cong,
          task_key: p.key,
          name: person.name,
          person_id: person.id,
          user_id: kontoFuer(p.pid, p.name) ?? null,
        }
      }),
    )
  const { push } = await verschicken(cong, nachrichten, heuteUTC, vermerken)

  return json({
    ok: true,
    personen: nachrichten.length,
    aufgaben: neu.length,
    push,
    ohneKonto,
  })
}

/**
 * **Je Person eine Nachricht** mit allen ihren Aufgaben — nicht je Aufgabe
 * eine. Wer an einem Wochenende drei Plätze hat, soll einmal hinsehen. Für
 * „Plan senden" und „Jetzt erinnern" dieselbe Bündelung.
 *
 * Zwei getrennte Behälter statt eines mit Kennzeichen: Wer kein Konto hat,
 * gehört gar nicht in die Zustell-Liste. Hier stand einmal ein Schlüssel der
 * Form „ ohne:<Name>", der unten wieder zerlegt wurde — und ein Name, der
 * zufällig so begann, wäre still aus dem Versand gefallen, während das
 * Tagebuch ihn als gemeldet führte.
 */
function nachrichtenJePerson(
  plaetze: readonly OffenerPlatz[],
  art: Art,
  kontoFuer: KontoFuer,
  empfaengerFuer: (uid: string) => Empfaenger,
): { nachrichten: Nachricht[]; ohneKonto: string[] } {
  const jePerson = new Map<string, OffenerPlatz[]>()
  const ohneKonto = new Set<string>()
  for (const p of plaetze) {
    const uid = kontoFuer(p.pid, p.name)
    // Ohne Konto ist niemand zu erreichen — gemerkt wird der Name, damit der
    // Planer erfährt, wen er persönlich ansprechen muss.
    if (!uid) {
      ohneKonto.add(p.name)
      continue
    }
    jePerson.set(uid, [...(jePerson.get(uid) ?? []), p])
  }
  const nachrichten = [...jePerson].map(
    ([uid, eintraege]): Nachricht => ({
      empfaenger: empfaengerFuer(uid),
      art,
      eintraege: eintraege.map((e) => e.eintrag),
      // Nur bei genau einer Aufgabe: dann trägt die Glocke den
      // Bestätigen-Knopf. Bei mehreren zeigte er auf eine willkürliche davon.
      ...(eintraege.length === 1 ? { taskKey: eintraege[0]!.key } : {}),
    }),
  )
  return { nachrichten, ohneKonto: [...ohneKonto] }
}

/**
 * **Jetzt erinnern** (T121, Phase 5g): Wer von einem Platz der Zusammenkünfte
 * schon weiß und noch nicht zugesagt hat, bekommt die Erinnerung sofort — nicht
 * erst mit dem nächsten Lauf von `send-reminders`.
 *
 * - Nur, was das Tagebuch führt: Wer von seinem Platz noch nichts weiß, bekommt
 *   zuerst die Nachricht von „Plan senden" und keine Erinnerung an etwas, das
 *   ihm nie gesagt wurde.
 * - Nur die Zusammenkünfte, keine Treffpunkte — die Zusagen der Woche, in denen
 *   der Knopf steht, zeigen nur sie.
 * - Je Person und Tag höchstens eine Erinnerung, von selbst oder von Hand:
 *   dieselbe Sperre wie im täglichen Lauf (`reminder_log`, Art `self`). Wer
 *   heute schon eine hatte, bleibt aus, und die Antwort zählt ihn unter
 *   `schonHeute`; wer hier eine bekommt, dem schickt der Lauf heute keine
 *   zweite — auch keine für einen Platz einer anderen Woche, der heute fällig
 *   wäre. Zwei Nachrichten an einem Morgen wiegen schwerer als eine
 *   ausgelassene, nach der die nächste fällige ohnehin kommt. Der Tag ist der
 *   UTC-Tag des Servers wie im Lauf — `sent_on`.
 */
async function erinnern(
  cong: string,
  weekStart: string,
  woche: GeleseneWoche,
  clientTag: string | undefined,
  kontoFuer: KontoFuer,
  empfaengerFuer: (uid: string) => Empfaenger,
): Promise<Response> {
  const heute = new Date().toISOString().slice(0, 10)
  const heuteErinnert = await rest.get<{ user_id: string }[]>(
    `reminder_log?select=user_id&congregation_id=eq.${wert(cong)}&kind=eq.self&sent_on=eq.${wert(heute)}`,
  )
  const schonErinnert = new Set(heuteErinnert.map((r) => r.user_id))
  const ausgelassen = new Set<string>()
  const tagDesPlaners = heuteUtc(clientTag)
  const offen = offeneDerWoche(weekStart, woche.week, [], woche.services, woche.conf, woche.zeiten, tagDesPlaners)
  const zuErinnern = offen.filter((p) => {
    if (!woche.schonGemeldet(p.key, p)) return false
    const uid = kontoFuer(p.pid, p.name)
    if (uid && schonErinnert.has(uid)) {
      ausgelassen.add(uid)
      return false
    }
    return true
  })
  const { nachrichten } = nachrichtenJePerson(zuErinnern, 'erinnerung', kontoFuer, empfaengerFuer)
  if (nachrichten.length === 0) return json({ ok: true, personen: 0, push: 0, schonHeute: ausgelassen.size })

  await bibelbuecherLaden()
  const { push } = await verschicken(cong, nachrichten, tagDesPlaners)
  // Die Sperre **nach** dem Versand, wie beim Tagebuch: Scheitert das
  // Schreiben, wurde immerhin erinnert — schlimmstenfalls heute ein zweites Mal.
  await rest.insert(
    'reminder_log',
    nachrichten.map((n) => ({ congregation_id: cong, user_id: n.empfaenger.userId, kind: 'self', sent_on: heute })),
    { nurNeueJe: 'user_id,kind,sent_on' },
  )
  return json({ ok: true, personen: nachrichten.length, push, schonHeute: ausgelassen.size })
}

/**
 * **Je Person und Art eine Nachricht** — für den Entzug. Bezeichnung und Termin
 * stehen in der Meldung, kanonisch deutsch: beim Planer vom Client, der den
 * Platz gerade in der Hand hat und den die Function nach dem Überschreiben
 * nicht mehr nachschlagen könnte; beim Gruppenaufseher aus `aufseherMeldung`.
 *
 * Getrennt nach Art, weil jede Art ihren Titel trägt — nie zwei Nachrichten
 * derselben Art an eine Person.
 */
async function jePersonMelden(
  cong: string,
  meldungen: readonly Meldung[],
  kontoFuer: KontoFuer,
  empfaengerFuer: (uid: string) => Empfaenger,
  heuteUTC: number,
): Promise<Response> {
  const jePerson = new Map<string, Nachricht>()
  const ohneKonto = new Set<string>()
  for (const m of meldungen) {
    const uid = m.uid ?? kontoFuer(m.pid, m.name)
    // Kein Konto → nichts zuzustellen. Kein Fehler: der Planer sagt es
    // persönlich, und die Antwort nennt ihm den Namen.
    if (!uid) {
      ohneKonto.add(m.name)
      continue
    }
    const eintrag: Eintrag = { datum: m.datum ?? '', label: m.label ?? '' }
    const schluessel = `${uid}|${m.art}`
    const da = jePerson.get(schluessel)
    if (da) da.eintraege.push(eintrag)
    else jePerson.set(schluessel, { empfaenger: empfaengerFuer(uid), art: m.art, eintraege: [eintrag] })
  }
  if (jePerson.size === 0) return json({ ok: true, personen: 0, push: 0, ohneKonto: [...ohneKonto] })

  await bibelbuecherLaden()
  const { personen, push } = await verschicken(cong, [...jePerson.values()], heuteUTC)
  return json({ ok: true, personen, push, ohneKonto: [...ohneKonto] })
}

/* ---- Wer einen Entzug melden darf --------------------------------------- */

/**
 * Die Gruppen, die diese Person leitet — als Aufseher oder Gehilfe, dieselbe
 * Regel wie `is_group_overseer` in `schema.sql`.
 */
async function geleiteteGruppen(cong: string, personId: string | null): Promise<Set<string>> {
  if (!personId) return new Set()
  const gruppen = await rest.get<{ id: string; overseer_id: string | null; assistant_id: string | null }[]>(
    `groups?select=id,overseer_id,assistant_id&congregation_id=eq.${wert(cong)}`,
  )
  return new Set(
    gruppen.filter((g) => g.overseer_id === personId || g.assistant_id === personId).map((g) => g.id),
  )
}

/**
 * Die Entzüge, die ein Gruppenaufseher melden darf: Treffpunkt-Leitungen
 * **seiner** Gruppe. Umbesetzen darf er sie (RLS, `FsPlan` mit `onlyGroup`),
 * und ohne die Meldung erfuhr der verdrängte Leiter nichts.
 *
 * Die Gruppe steht am Treffpunkt der Woche, und ist er gestrichen, an seiner
 * Regel im Grundplan. Was es an beiden Stellen nicht mehr gibt, ist in jedem
 * Fall zurückgezogen — das darf er melden: Hinaus geht nur, was das Tagebuch
 * führt, an die Person der Zeile und mit selbst gebildetem Text
 * (`aufseherMeldung`). Er darf den Treffpunkt ja erst speichern und dann
 * melden. Was sich sonst keiner seiner Gruppen zuordnen lässt, fällt heraus.
 */
async function nurEigeneTreffpunkte<T extends { taskKey: string }>(
  cong: string,
  entzuege: T[],
  gruppen: ReadonlySet<string>,
): Promise<T[]> {
  const treffpunkte = entzuege.flatMap((e) => {
    const teile = schluesselTeile(e.taskKey)
    return teile?.art === 'fs' ? [{ e, woche: teile.woche, instId: teile.instId }] : []
  })
  if (treffpunkte.length === 0) return []
  const wochen = [...new Set(treffpunkte.map((x) => x.woche))]
  const [fsRows, regeln] = await Promise.all([
    Promise.all(
      wochen.map((w) =>
        rest.get<{ start: string; data: FsInstance[] }[]>(
          `fs_weeks?select=start,data&congregation_id=eq.${wert(cong)}&start=eq.${wert(w)}`,
        ),
      ),
    ).then((r) => r.flat()),
    rest.get<{ id: string; grp: string | null }[]>(`fs_rules?select=id,grp&congregation_id=eq.${wert(cong)}`),
  ])
  return treffpunkte
    .filter(({ woche, instId }) => {
      const treffpunkt =
        fsRows.find((r) => r.start === woche)?.data?.find((i) => i.id === instId) ??
        regeln.find((r) => r.id === instId)
      return !treffpunkt || (treffpunkt.grp != null && gruppen.has(treffpunkt.grp))
    })
    .map((x) => x.e)
}

/**
 * Der Termin aus dem Rumpf, soweit er nichts Freies enthält: ein Tag **dieser**
 * Woche, wie `terminText` ihn schreibt, und höchstens eine Uhrzeit. Der Ort
 * fällt weg.
 */
function gepruefterTermin(woche: string, datum: string | undefined): string {
  const [tag, zeit] = String(datum ?? '').split(' · ')
  const tage = Array.from({ length: 7 }, (_, i) => terminText(woche, i, undefined, ''))
  if (!tag || !tage.includes(tag)) return ''
  return zeit && /^([01]\d|2[0-3]):[0-5]\d$/.test(zeit) ? `${tag} · ${zeit}` : tag
}

/**
 * Die Meldung eines Gruppenaufsehers: Empfänger aus der gelöschten
 * Tagebuchzeile, Bezeichnung und Termin selbst gebildet. Aus seinem Rumpf
 * bestimmte sonst er allein, wer welchen Text bekommt.
 */
function aufseherMeldung(zeile: Ausgetragen, e: EntzugRumpf, konten: ReadonlySet<string>): Meldung {
  const teile = schluesselTeile(zeile.task_key)
  const uid = !zeile.person_id && zeile.user_id && konten.has(zeile.user_id) ? zeile.user_id : undefined
  return {
    name: zeile.name,
    ...(zeile.person_id ? { pid: zeile.person_id } : {}),
    ...(uid ? { uid } : {}),
    label: FS_LEITER,
    datum: teile ? gepruefterTermin(teile.woche, e.datum) : '',
    art: 'entzug',
  }
}

/** Eine Woche, wie „Plan senden" und „Jetzt erinnern" sie lesen (`wocheLesen`). */
interface GeleseneWoche {
  week: Week
  /** Die Treffpunkte der Woche (`fs_weeks`). */
  fsInsts: FsInstance[]
  services: ServiceRow[]
  /** Zusagen der Woche: Aufgaben-Schlüssel → Status. */
  conf: Map<string, string>
  zeiten: MeetingTimes
  /** Ist der Platz dieser Person schon gemeldet? */
  schonGemeldet: Mitgeteilt
}

/**
 * **Eine Woche lesen** — Programm, Treffpunkte, Zusagen und Tagebuch; für
 * „Plan senden" und „Jetzt erinnern" dieselben Abfragen. `null`: Die Woche
 * gibt es nicht.
 *
 * Die Woche steht im Schlüssel selbst, in genau zwei Formen: `<Montag>|…`
 * für die Zusammenkünfte und `fs|<Montag>|…` für die Treffpunkte (T66).
 * Fehlt die zweite, gilt jede Treffpunkt-Leitung als noch nicht gemeldet
 * und der Leiter bekommt bei jedem Druck dieselbe Nachricht erneut.
 * `weekStart` ist vorher auf `YYYY-MM-DD` geprüft.
 */
async function wocheLesen(cong: string, weekStart: string): Promise<GeleseneWoche | null> {
  const praefixe = wochenPraefixe(weekStart)
  const [congRows, weekRows, fsRows, confs, services, schonGemeldet] = await Promise.all([
    rest.get<ZeitenRow[]>(`congregations?select=${ZEITEN_SPALTEN}&id=eq.${wert(cong)}`),
    rest.get<{ start: string; data: Week }[]>(
      `weeks?select=start,data&congregation_id=eq.${wert(cong)}&start=eq.${wert(weekStart)}`,
    ),
    rest.get<{ start: string; data: FsInstance[] }[]>(
      `fs_weeks?select=start,data&congregation_id=eq.${wert(cong)}&start=eq.${wert(weekStart)}`,
    ).catch((err) => {
      // Fehlt die Tabelle, lieber die Zusammenkünfte melden als gar nichts.
      console.error(`fs_weeks nicht lesbar: ${(err as Error).message}`)
      return [] as { start: string; data: FsInstance[] }[]
    }),
    // Beide `task_key`-Tabellen nur für diese Woche (`zeilenJePraefix`).
    zeilenJePraefix<{ task_key: string; status: string }>(rest, cong, 'confirmations', 'task_key,status', praefixe),
    rest.get<ServiceRow[]>(
      `services?select=key,name,count,groups&congregation_id=eq.${wert(cong)}&order=position.asc`,
    ),
    // Ohne Fang: Ist das Tagebuch nicht lesbar, scheitert der Aufruf, und der
    // Planer versucht es noch einmal. Mit leerem Tagebuch schickte „Plan
    // senden" allen dieselbe Nachricht erneut, und „Jetzt erinnern" fände
    // niemanden, der von seinem Platz weiß — und meldete Erfolg.
    mitgeteiltLesen(rest, cong, praefixe),
  ])
  const week = weekRows[0]?.data
  if (!week) return null
  return {
    week,
    fsInsts: fsRows[0]?.data ?? [],
    services,
    conf: new Map(confs.map((c) => [c.task_key, c.status])),
    zeiten: zeitenAus(congRows[0]),
    schonGemeldet,
  }
}

/* ---- Handler ------------------------------------------------------------- */

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const userId = await rest.userId(req)
    if (!userId) return json({ error: 'unauthorized' }, 401)

    const payload = (await req.json().catch(() => null)) as
      | ({
          action?: string
          weekStart?: string
          bereich?: string
          heute?: string
          entzuege?: EntzugRumpf[]
        } & EntzugRumpf)
      | null
    const aktionen = ['plan', 'entzug', 'erinnern']
    if (!payload?.action || !aktionen.includes(payload.action)) {
      return json({ error: 'bad-request' }, 400)
    }
    const { bereich } = payload
    if (bereich !== undefined && !istVersandBereich(bereich)) return json({ error: 'bad-request' }, 400)

    // Die Versammlung stammt aus der Mitgliedszeile des Aufrufers, nie aus dem
    // Rumpf — sonst schickte ein beliebiges Konto Nachrichten in fremde
    // Versammlungen. Senden darf, wer zuteilt: Admin und Planer (4.10.2026).
    // Der Gruppenaufseher sendet die Treffpunkte **seiner** Gruppe — den Plan
    // der Woche nur für sie und den Entzug einer Leitung dort
    // (`nurEigeneTreffpunkte`) — und keine Erinnerung aus den Zusagen der
    // Woche, die nur sieht, wer zuteilt.
    const eigene = await rest.get<(MemberRow & { zuteiler?: boolean })[]>(
      `members?select=user_id,person_id,admin,zuteiler,congregation_id&user_id=eq.${wert(userId)}`,
    )
    const mich = eigene[0] as (MemberRow & { zuteiler?: boolean; congregation_id?: string }) | undefined
    const cong = mich?.congregation_id
    if (!cong) return json({ error: 'no-congregation' }, 403)
    const darfZuteilen = Boolean(mich?.admin || mich?.zuteiler)
    const aufseherVon = darfZuteilen ? null : await geleiteteGruppen(cong, mich?.person_id ?? null)
    if (aufseherVon && (payload.action === 'erinnern' || aufseherVon.size === 0)) {
      return json({ error: 'forbidden' }, 403)
    }

    const [members, persons, subs] = await Promise.all([
      rest.get<MemberRow[]>(`members?select=user_id,person_id,admin&congregation_id=eq.${wert(cong)}`),
      rest.get<PersonRow[]>(`persons?select=id,fn,ln&congregation_id=eq.${wert(cong)}`),
      rest.get<SubscriptionRow[]>(
        `push_subscriptions?select=id,user_id,endpoint,p256dh,auth,lang&congregation_id=eq.${wert(cong)}`,
      ),
    ])

    // Konto einer eingeteilten Person — Id zuerst, Name nur ohne Id (siehe
    // `_shared/konten.ts`).
    const kontoFuer = kontoAufloeser(members, persons)
    const nameById = new Map(persons.map((p) => [p.id, personDisplayName(p.fn, p.ln)]))
    const personByName = new Map(persons.map((p) => [personDisplayName(p.fn, p.ln), p.id]))
    /*
     * Die Person eines Platzes für das Tagebuch — Id vor Name, und eine Id, die
     * es nicht mehr gibt, ist keine: `assignment_log.person_id` ist ein
     * Fremdschlüssel. Eine gelöschte Person, deren Id noch in der Woche steht,
     * wiese sonst den ganzen Stapel ab; das Tagebuch bliebe leer, der nächste
     * Druck schickte allen dieselbe Nachricht noch einmal, und erinnert würde
     * an nichts. Der Name allein entscheidet nur ohne Id — sonst träfe er einen
     * Namensvetter.
     *
     * Eingetragen wird ihr heutiger Name: Unter ihm sucht die App. In der Woche
     * kann noch der frühere stehen, wenn das Umbenennen an ihr scheiterte.
     */
    const personFuer = (pid: string | undefined, name: string): { id: string | null; name: string } => {
      const id = pid ? (nameById.has(pid) ? pid : null) : (personByName.get(name) ?? null)
      return { id, name: (id && nameById.get(id)) || name }
    }
    const subsByUser = abosJeKonto(subs)
    const empfaengerFuer = (uid: string): Empfaenger => ({
      userId: uid,
      subs: subsByUser.get(uid) ?? [],
    })

    /* ---- Aktion: Zuteilungen, von denen man wusste, wurden zurückgezogen ---- */
    if (payload.action === 'entzug') {
      /*
       * **Liste oder Einzelfall.** Neue Clients schicken `entzuege`; die alte
       * Form (taskKey/name/… unmittelbar im Rumpf) bleibt gültig, solange ein
       * Browser-Tab sie noch schickt. Beides mündet in dieselbe Liste — eine
       * zweite Bearbeitung daneben wäre die zweite Buchführung.
       */
      const roh = Array.isArray(payload.entzuege) ? payload.entzuege : [payload]
      const gueltig = roh.filter(
        (e): e is EntzugRumpf & { taskKey: string; name: string } => Boolean(e?.taskKey && e?.name),
      )
      if (gueltig.length === 0) return json({ error: 'bad-request' }, 400)
      const entzuege = aufseherVon ? await nurEigeneTreffpunkte(cong, gueltig, aufseherVon) : gueltig
      if (entzuege.length === 0) return json({ error: 'forbidden' }, 403)

      /*
       * Die Einträge im Tagebuch müssen weg, **bevor** irgendetwas anderes
       * passiert. Sie sagen „diese Person weiß von diesem Platz"; das gilt
       * nicht mehr. Blieben sie stehen, bekäme sie bei einer erneuten
       * Zuteilung auf denselben Platz keine Nachricht mehr — der Platz zählte
       * als gemeldet. **Jeder** der Liste, nicht nur der erste.
       */
      const ausgetragen = await Promise.all(entzuege.map((e) => austragen(rest, cong, e.taskKey, e)))
      /*
       * **Der Gruppenaufseher meldet nur, was im Tagebuch stand**, je gelöschter
       * Zeile höchstens einmal. Admin und Planer schreiben die Woche ohnehin; ihr
       * Rumpf gilt und nennt auch, wer zugesagt hatte, ohne gemeldet zu sein.
       * Still Abgegebenes (`still`) meldet niemand.
       */
      const konten = new Set(members.map((m) => m.user_id))
      const melden: Meldung[] = aufseherVon
        ? ausgetragen.flatMap((zeilen, i) =>
            entzuege[i]!.still ? [] : zeilen.map((z) => aufseherMeldung(z, entzuege[i]!, konten)),
          )
        : entzuege.filter((e) => !e.still).map((e) => ({ ...e, art: 'entzug' as const }))

      // Je Person **eine** Nachricht, wie beim „Plan senden": Wer beim
      // Umbesetzen einer Zusammenkunft zwei Plätze verliert, soll einmal
      // hinsehen müssen und nicht zweimal erschrecken.
      return await jePersonMelden(
        cong,
        melden,
        kontoFuer,
        empfaengerFuer,
        heuteUtc(payload.heute),
      )
    }

    /* ---- Die Aktionen einer Woche: Plan senden und Jetzt erinnern ---- */
    const weekStart = payload.weekStart ?? ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return json({ error: 'bad-request' }, 400)
    const woche = await wocheLesen(cong, weekStart)
    if (!woche) return json({ error: 'no-week' }, 404)

    /* ---- Aktion: an die offenen Plätze der Woche erinnern (T121, Phase 5g) ---- */
    if (payload.action === 'erinnern') {
      return await erinnern(cong, weekStart, woche, payload.heute, kontoFuer, empfaengerFuer)
    }

    /* ---- Aktion: Plan einer Woche senden ---- */
    const { week, fsInsts, services, conf, zeiten, schonGemeldet } = woche

    // Alle offenen, noch anstehenden Plätze der Woche — dieselbe Aufzählung, die
    // auch die Erinnerungen benutzt, samt der Ausschlüsse (`offeneDerWoche`).
    const tagDesPlaners = heuteUtc(payload.heute)
    const offen: OffenerPlatz[] = offeneDerWoche(weekStart, week, fsInsts, services, conf, zeiten, tagDesPlaners)

    // Der Gruppenaufseher sendet nur die Treffpunkte seiner Gruppe — erkannt
    // an der Gruppe des Treffpunkts in dieser Woche.
    const eigeneTreffpunkte = aufseherVon
      ? new Set(fsInsts.filter((i) => i.grp != null && aufseherVon.has(i.grp)).map((i) => i.id))
      : null
    const erlaubt = eigeneTreffpunkte
      ? offen.filter((p) => {
          const teile = schluesselTeile(p.key)
          return teile?.art === 'fs' && eigeneTreffpunkte.has(teile.instId)
        })
      : offen
    // Gesendet wird der Bereich, den der Planer vor sich hat (`imVersandBereich`).
    const zuSenden = bereich ? erlaubt.filter((p) => imVersandBereich(p.key, bereich)) : erlaubt

    // Was schon gemeldet wurde, bleibt liegen. Sonst schickte ein zweiter Druck
    // nach einer kleinen Nachbesserung allen dieselbe Nachricht erneut.
    const neu = zuSenden.filter((p) => !schonGemeldet(p.key, p))
    return await versenden(cong, neu, kontoFuer, empfaengerFuer, personFuer, tagDesPlaners)
  } catch (err) {
    // Nur in die Logs, nicht in die Antwort: die REST-Fehler tragen Pfad und
    // rohen PostgREST-Rumpf — beim Suchen nützlich und beim Angreifen genauso.
    console.error('send-plan:', err instanceof Error ? err.message : String(err))
    return json({ error: 'server-error' }, 500)
  }
})
