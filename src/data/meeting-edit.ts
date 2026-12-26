/**
 * Bearbeitung der Programme im Planen-Screen: „Unser Leben als Christ"
 * (Titel, Minuten, Reihenfolge, eigene Punkte) und die Wochenend-Zusammenkunft
 * (Vortragsthema, Anfangslied).
 *
 * Alle Funktionen sind pur (Eingaben bleiben unverändert). Jede Änderung wird
 * in die Sprachvarianten der Woche (Week.alt) gespiegelt — sonst fiele die
 * Anzeige der Variante nach einem Edit auf die kanonische Sprache zurück
 * (localizedWeek prüft die Struktur).
 */

import { istMahlProgramm, ZUSAMMENKUNFT_MINUTEN } from '../../supabase/functions/_shared/planung.ts'
import { angleichen, hatAuxKlasse } from './aux-class'
import type { SectionKind } from './constants'
import {
  isSong,
  istArt,
  istCoPunkt,
  klonWoche,
  MEETING_TABS,
  neueItemId,
  ROLE_CIRCUIT,
  LABEL_DIENSTVORTRAG,
  TITEL_DIENSTVORTRAG,
  TITEL_SCHLUSSVORTRAG,
} from './helpers'
import { abweichung, auchBeiseite } from './helpers'
import { meetingTime, regelzeit } from './meeting-dates'
import type { Abweichung, Dienstwoche, Meeting, MeetingKey, MeetingTimes, PartItem, Week } from './types'
import { nurZiffern, zahl, zahlErsetzen } from './ziffern'

/**
 * Minuten eines Programmpunkts — `null`, wo keine angegeben sind (Lieder,
 * Gebete, Eröffnung ohne Zeitklammer).
 *
 * Maßgeblich ist allein `item.mins`: die Zahl, unabhängig davon, wie die
 * Wochenseite sie schreibt. Der Import legt sie dort ab (T32/T59).
 *
 * Hier stand ein Rückfall auf die erste Zahl der Meta-Zeile — für Wochen aus
 * der Zeit davor. Die Meta-Zeile ist Anzeigetext in der Sprache der
 * Wochenseite („3 Min.", „3 分", „٣ دق"); aus ihr zurückzurechnen war schon
 * einmal der Fehler, und die Vorgängerfassung `/(\d+) Min\./` traf in keiner
 * der 19 gemessenen Sprachen außer Deutsch.
 */
export function itemMinutes(item: PartItem): number | null {
  return typeof item.mins === 'number' ? item.mins : null
}

/**
 * Regeldauer einer Zusammenkunft in Minuten (1 Stunde 45).
 *
 * Bewusst eine Konstante und keine Summe der `X Min.`-Angaben: das Arbeitsheft
 * beziffert nur die Programmpunkte. Lieder, Gebete und Übergänge stehen dort
 * ohne Minuten, ihre rund 17 Minuten fehlten also in jeder Summe. Beide
 * Zusammenkünfte dauern regulär 1:45 — genau das kodierten auch die früher
 * fest eingetragenen Endzeiten (19:00 → 20:45, 10:00 → 11:45).
 *
 * Weicht das Programm ab, verschiebt `shiftEnd` die Endzeit mit: der Planer
 * ändert LAC-Minuten, das Ende folgt. Dieselbe Zahl nimmt das Kalender-Abo für
 * das Ende eines Termins — deshalb steht sie in `_shared`.
 */
export const MEETING_MINUTES = ZUSAMMENKUNFT_MINUTEN

/**
 * Endzeit-Zeile aus der Startzeit: „19:00" → „Ende ca. 20:45".
 *
 * Der Import trug hier feste Werte ein, unabhängig von den gepflegten
 * Zusammenkunftszeiten — beginnt die Versammlung um 18:30, stand auf jedem
 * Programmblatt eine falsche Endzeit. Ohne hinterlegte Startzeit gibt es
 * nichts zu rechnen; dann bleibt, was der Import mitgebracht hat.
 */
export function endeAusStartzeit(startZeit: string, fallback: string, dauer = MEETING_MINUTES): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(startZeit)
  if (!m) return fallback
  return shiftEnd(`Ende ca. ${startZeit}`, dauer)
}

/** Minuten seit Mitternacht aus „19:00" — `null`, wenn da keine Uhrzeit steht. */
function minuten(zeit: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(zeit)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/**
 * Zieht die Endzeiten nach, wenn die Versammlung ihre Zusammenkunftszeit
 * ändert — in jeder Woche, deren Uhrzeit sich dadurch bewegt: bei einem
 * Wechsel ab einem Montag die Wochen ab dort, sonst alle.
 *
 * `end` steht in den Wochendaten und wurde bisher nur beim Import gerechnet.
 * Die **Start**zeit dagegen holt `meetingTime()` bei jeder Anzeige frisch aus
 * den Einstellungen. Stellte die Versammlung von 19:00 auf 18:30 um, zeigte der
 * Programmkopf sofort 18:30 und die Fußzeile weiter „Ende ca. 20:45" — eine
 * Zusammenkunft von 2:15 auf dem Blatt.
 *
 * Verschoben statt neu gerechnet: `lacMinuten` hat die Endzeit womöglich schon
 * um geänderte Programmminuten versetzt (`shiftEnd`), und diese Anpassung des
 * Planers darf eine Zeitumstellung nicht verwerfen.
 *
 * Übersprungen werden Zusammenkünfte mit eigener Uhrzeit (`Abweichung.time`) —
 * und zwar nach derselben Regel, nach der `meetingTime()` die **Start**zeit
 * bestimmt: steht dort eine, gilt sie und der Rhythmus bleibt außen vor. Deren
 * Anfang bewegt sich also nicht, folglich auch ihr Ende nicht. Übrig bleiben
 * die Wochen, die dem Rhythmus folgen — und genau dort klaffte es. Die eigene
 * Uhrzeit zieht ihr Ende schon beim Setzen mit (`setAbweichung`).
 */
export function endenNachziehen(weeks: Week[], alt: MeetingTimes, neu: MeetingTimes): Week[] {
  return auchBeiseite(weeks, (wochen) => endenVerschieben(wochen, alt, neu))
}

function endenVerschieben(weeks: Week[], alt: MeetingTimes, neu: MeetingTimes): Week[] {
  // **Je Woche gefragt** (`regelzeit`): Ein Wechsel ab einem Montag verschiebt
  // die Wochen ab dort — die davor behalten Anfang und Ende. Eine unlesbare
  // Uhrzeit lässt die Woche, wie sie ist.
  const delta = (week: Week, tab: MeetingKey): number => {
    const a = minuten(regelzeit(alt, tab, week.start).time)
    const n = minuten(regelzeit(neu, tab, week.start).time)
    return a === null || n === null ? 0 : n - a
  }

  let geaendert = false
  const next = weeks.map((week) => {
    // **Unveränderte Wochen behalten ihre Referenz.** Hier stand `{ ...week }`
    // vor der Schleife — also bekam jede Woche eine neue Hülle, auch die, an
    // der nichts zu verschieben war. Daran entscheidet `persist.ts` aber, was
    // zu schreiben ist: Eine Woche mit eigenem Termin (Gedächtnismahl) wird
    // von dieser Umstellung ausdrücklich nicht berührt — und ging trotzdem an
    // die Datenbank. Hat dort inzwischen ein anderer Planer geschrieben,
    // meldet `schreibeWoche` einen Konflikt für eine Woche, die niemand
    // angefasst hat, und lädt dem Nutzer die Ansicht neu.
    let kopie: Week | null = null
    for (const tab of MEETING_TABS) {
      if (abweichung(week, tab)?.time) continue
      const um = delta(week, tab)
      if (um === 0) continue
      const ende = shiftEnd(week[tab].end, um)
      if (ende === week[tab].end) continue
      kopie = { ...(kopie ?? week), [tab]: { ...week[tab], end: ende } }
      geaendert = true
    }
    return kopie ?? week
  })
  return geaendert ? next : weeks
}

/** Verschiebt "Ende ca. 20:45" um `delta` Minuten (mod 24 h). */
export function shiftEnd(endStr: string, delta: number): string {
  const match = /(\d+):(\d+)/.exec(endStr)
  if (!match) return endStr
  let t = Number(match[1]) * 60 + Number(match[2]) + delta
  t = ((t % 1440) + 1440) % 1440
  const hh = Math.floor(t / 60)
  const mm = String(t % 60).padStart(2, '0')
  return endStr.replace(/\d+:\d+/, `${hh}:${mm}`)
}

/** Indizes der verschiebbaren (Nicht-Lied-)Items einer Sektion. */
export function movableIndices(items: Meeting['sections'][number]['items']): number[] {
  return items.map((x, i) => (isSong(x) ? -1 : i)).filter((i) => i >= 0)
}

/** Spiegelt Änderungen in die Sprachvarianten der Woche (Week.alt). */
function forEachAltMeeting(week: Week, tab: MeetingKey, fn: (meeting: Meeting) => void): void {
  for (const variant of Object.values(week.alt ?? {})) {
    const meeting = variant[tab]
    if (meeting) fn(meeting)
  }
}

/**
 * **Vermerken, dass der Ablauf nicht mehr der von jw.org ist** — auf der
 * Zusammenkunft und auf jeder Sprachvariante, die sie hat (siehe
 * `Meeting.umgebaut`).
 *
 * Zu setzen bei jeder Änderung, die den Ablauf selbst betrifft: ein eigener
 * Punkt, ein gelöschter, ein verschobener, ein ausgetauschter Titel. **Nicht**
 * bei Zuteilungen, Minuten oder Liedern — die stehen an derselben Stelle wie
 * vorher, und eine später nachgeholte Variante passt dort weiterhin.
 *
 * Wer hier eine Zeile vergisst, merkt nichts: Die Woche sieht richtig aus, und
 * erst eine Sprache, die Monate später dazukommt, legt fremde Titel darüber.
 *
 * **Die Marke bekommt nur eine Variante, die den bisherigen Ablauf mitgetragen
 * hat.** War die Zusammenkunft schon umgebaut und die Variante nicht, kam sie
 * erst danach dazu (nachgeholt) und kennt den Umbau nicht. Bis zum 31.10.2026
 * bekam sie die Marke beim nächsten Umbau trotzdem — und galt damit wieder:
 * Ihre Titel lagen über einem anderen Ablauf, in der Kreisaufseher-Woche nach
 * dem Zurücknehmen sogar das Thema des Schlussvortrags über dem Abschluss
 * (Befund A1).
 */
function umbauMerken(week: Week, tab: MeetingKey): void {
  const schonUmgebaut = week[tab].umgebaut === true
  week[tab].umgebaut = true
  forEachAltMeeting(week, tab, (m) => {
    if (!schonUmgebaut || m.umgebaut) m.umgebaut = true
  })
}

/* ---- „Unser Leben als Christ" -------------------------------------------- */

/**
 * Die Kette `weeks[wi][tab].sections[si]` in einem Griff — Woche, Zusammenkunft
 * und Punkte des Abschnitts, oder `undefined`, sobald ein Glied fehlt.
 *
 * Jede Bearbeitungsfunktion hier läuft diese Kette ab, und jedes Glied kann
 * fehlen: die Woche ist aus dem geladenen Fenster gerutscht (T35), den
 * Abschnitt gibt es in dieser Woche nicht (die Kreisaufseher-Woche baut sie
 * um, T62), der Punkt wurde nebenher gelöscht. Ungeprüft warf der Zugriff —
 * und weil diese Funktionen aus dem Reducer laufen, riss das die ganze Ansicht
 * mit. Fehlt etwas, heißt die Antwort durchweg: nichts ändern (T42).
 */
function stelle(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  si: number,
): { week: Week; meeting: Meeting; items: Meeting['sections'][number]['items'] } | undefined {
  const week = weeks[wi]
  const meeting = week?.[tab]
  const items = meeting?.sections[si]?.items
  return week && meeting && items ? { week, meeting, items } : undefined
}

/**
 * Grenzen der Punkt-Dauer.
 *
 * **Exportiert, weil die Knöpfe sie brauchen**: − und + sperren an den Grenzen
 * (`PlusMinus`) — hier wird ohnehin geklemmt, aber ein Knopf, der sich drücken
 * lässt und nichts bewirkt, sieht aus wie ein Fehler. Zwei Zahlen an zwei
 * Stellen wären genau die Sorte Abschrift, die hier schon mehrfach
 * auseinandergelaufen ist.
 */
export const LAC_MIN_MINUTEN = 5
export const LAC_MAX_MINUTEN = 45

/**
 * Minuten eines LAC-Punkts **setzen** (auf 5..45 geklemmt) und das Ende der
 * Zusammenkunft nachziehen.
 *
 * Bis zum 18. September 2026 nahm diese Funktion einen **Versatz** (`delta`),
 * weil daneben zwei Knöpfe standen — und die sprangen in Fünferschritten. Für
 * „19 Minuten" gab es damit keinen Weg. Danach stand die Zahl in einem Feld;
 * seit dem 13. Oktober 2026 sind es wieder − und +, in Einerschritten
 * (Entscheid des Betreibers). Sie nennen den neuen Wert, nicht die Änderung.
 */
export function lacMinuten(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  si: number,
  ii: number,
  minuten: number,
): Week[] {
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const an = stelle(next, wi, tab, si)
  if (!an) return weeks
  const { week, meeting, items } = an
  const item = items[ii]
  if (!item || isSong(item)) return weeks
  const cur = itemMinutes(item)
  if (cur == null) return weeks
  if (!Number.isFinite(minuten)) return weeks
  const target = Math.max(LAC_MIN_MINUTEN, Math.min(LAC_MAX_MINUTEN, Math.round(minuten)))
  if (target === cur) return weeks
  // Die Zahl ist die Wahrheit, die Meta-Zeile nur ihre Anzeige — beide müssen
  // mit, sonst widersprechen sich Knopf und Text. Ersetzt wird die alte Dauer
  // selbst, nicht die erste Zahl (wie `weStudiumKuerzen`), und in der Schrift,
  // die dort steht: aus „٣ دق“ wird „١٥ دق“, nicht „15 دق“.
  item.mins = target
  item.meta = zahlErsetzen(item.meta ?? '', cur, target)
  // Das Ende nur hier: Es gehört der Versammlung, die Varianten tragen keins (`mergeMeeting`).
  meeting.end = shiftEnd(meeting.end, target - cur)
  forEachAltMeeting(week, tab, (m) => {
    const vi = m.sections[si]?.items[ii]
    if (vi && !isSong(vi)) {
      vi.mins = target
      vi.meta = zahlErsetzen(vi.meta ?? '', cur, target)
    }
  })
  return next
}

/** LAC-Punkt entfernen und Meeting-Ende um dessen Minuten kürzen. */
export function lacRemove(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  si: number,
  ii: number,
): Week[] {
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const an = stelle(next, wi, tab, si)
  if (!an) return weeks
  const { week, meeting, items } = an
  const item = items[ii]
  if (!item) return weeks
  const mins = isSong(item) ? null : itemMinutes(item)
  items.splice(ii, 1)
  if (mins != null) meeting.end = shiftEnd(meeting.end, -mins)
  forEachAltMeeting(week, tab, (m) => {
    m.sections[si]?.items.splice(ii, 1)
  })
  umbauMerken(week, tab)
  return next
}

/**
 * Item-Index, mit dem der LAC-Punkt `ii` beim Verschieben in Richtung `dir`
 * tauscht — oder null, wenn kein Tausch möglich ist (Rand).
 */
export function lacMoveTarget(
  items: Meeting['sections'][number]['items'],
  ii: number,
  dir: -1 | 1,
): number | null {
  const movables = movableIndices(items)
  const pos = movables.indexOf(ii)
  const tpos = pos + dir
  if (pos < 0 || tpos < 0 || tpos >= movables.length) return null
  return movables[tpos] ?? null
}

/** Zahl der Namens-Slots eines Items (0 für Lieder). */
export function itemNameCount(item: Meeting['sections'][number]['items'][number]): number {
  return isSong(item) ? 0 : item.names.length
}

/**
 * LAC-Punkt um eine Position verschieben (nur Nicht-Lied-Items tauschen).
 * Die laufenden Nummern bleiben positionsfest.
 */
export function lacMove(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  si: number,
  ii: number,
  dir: -1 | 1,
): Week[] {
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const an = stelle(next, wi, tab, si)
  if (!an) return weeks
  const { week, items } = an
  // Welcher Tausch zulässig ist, steht in `lacMoveTarget` — dieselbe Auskunft,
  // die Reducer und `persist.ts` nutzen, um die Bestätigungen mitzutauschen.
  // Eine zweite Rechnung hier wäre eine zweite Antwort auf dieselbe Frage.
  const b = lacMoveTarget(items, ii, dir)
  if (b == null) return weeks
  swapKeepNums(items, ii, b)
  forEachAltMeeting(week, tab, (m) => {
    const arr = m.sections[si]?.items
    if (arr) swapKeepNums(arr, ii, b)
  })
  umbauMerken(week, tab)
  return next
}

/** Zwei Items tauschen; die laufenden Nummern bleiben positionsfest. */
function swapKeepNums(items: Meeting['sections'][number]['items'], a: number, b: number): void {
  const ia = items[a]
  const ib = items[b]
  if (!ia || !ib) return
  const movables = movableIndices(items)
  const nums = movables.map((i) => {
    const it = items[i]
    return !it || isSong(it) ? undefined : it.num
  })
  items[a] = ib
  items[b] = ia
  movables.forEach((i, k) => {
    const it = items[i]
    if (it && !isSong(it)) it.num = nums[k]
  })
}

/**
 * Position, an der ein neuer LAC-Punkt landet: vor dem
 * Versammlungsbibelstudium, sonst am Ende.
 *
 * **Erkannt wird das Bibelstudium an seinem Leser-Slot, nicht am Titel** (T61):
 * `startsWith('Versammlungsbibelstudium')` traf bei fremdsprachiger
 * Versammlung nie, und der neue Punkt landete dann dahinter statt davor.
 * Derselbe Fehlertyp wie T32 — eine deutsche Annahme in einer Sprachdatei.
 *
 * Der Leser-Slot ist die verlässliche Marke: der Import vergibt ihn genau
 * einmal je Zusammenkunft (`parse.ts` — letzter Unser-Leben-Punkt bekommt
 * Leiter + Leser), und die von `lacAdd` erzeugten Punkte tragen nur
 * `besprechung`.
 * Ein zweiter eigener Punkt reiht sich damit hinter dem ersten ein, nicht
 * davor.
 */
export function lacAddIndex(items: Meeting['sections'][number]['items']): number {
  // In der Kreisaufseher-Woche steht an der Stelle des Bibelstudiums der
  // Dienstvortrag, ohne Leser (`midDienstvortrag`). Ohne ihn als Marke kam der
  // neue Punkt dahinter — und nach dem Zurücknehmen hinter das Bibelstudium
  // (16.10.2026).
  const vbsIdx = items.findIndex(
    (x) => !isSong(x) && (x.names.some((n) => n.bereichsKey === 'leser') || istCoPunkt(x)),
  )
  return vbsIdx >= 0 ? vbsIdx : items.length
}

/**
 * Neuen LAC-Punkt (10 Min.) vor dem Versammlungsbibelstudium einfügen und
 * Meeting-Ende um 10 Min. verlängern. Leerer Titel → keine Änderung.
 */
export function lacAdd(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  si: number,
  title: string,
): Week[] {
  const trimmed = title.trim()
  if (!trimmed) return weeks
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const an = stelle(next, wi, tab, si)
  if (!an) return weeks
  const { week, meeting, items } = an
  // Ein eigener Punkt unter „Unser Leben als Christ" bekommt denselben Bereich
  // wie die importierten dort: `besprechung` (parse.ts, `besprechungsPlatz`). Hier
  // stand bis zum 4.10.2026 'studium' — der Ausweg aus F6, als es nur
  // 'vortrag' gab, und der hieß damals noch öffentlicher Vortrag.
  // Die stabile Kennung (T37) macht die Bestätigungen unabhängig von der
  // Position: der neue Punkt schiebt die folgenden weiter, ihre Bestätigungen
  // bleiben trotzdem bei ihnen — es gibt nichts umzubenennen.
  const newItem: PartItem = { iid: neueItemId(), title: trimmed, meta: '10 Min.', mins: 10, names: [{ name: '', bereichsKey: 'besprechung' }] }
  const at = lacAddIndex(items)
  items.splice(at, 0, newItem)
  meeting.end = shiftEnd(meeting.end, 10)
  // Eigener Punkt ist lokaler Text — in allen Varianten identisch einfügen
  forEachAltMeeting(week, tab, (m) => {
    const arr = m.sections[si]?.items
    // Die Variante trägt dieselbe Kennung wie die kanonische Woche: Sie ist
    // derselbe Punkt, nur in einer anderen Sprache.
    if (arr) arr.splice(Math.min(at, arr.length), 0, { iid: newItem.iid, title: trimmed, meta: '10 Min.', mins: 10, names: [] })
  })
  umbauMerken(week, tab)
  return next
}

/**
 * **Einen LAC-Punkt umbenennen** (T121) — auch einen aus dem Arbeitsheft, etwa
 * „Örtliche Bedürfnisse" in das eigentliche Thema.
 *
 * Der neue Titel ist Text des Planers und gilt in allen Sprachvarianten
 * gleich, wie bei `lacAdd`; ein ausgetauschter Titel ist ein Umbau
 * (`umbauMerken`). Leerer Titel → keine Änderung. Die Punkte des
 * Kreisaufsehers haben ihr eigenes Themenfeld (`setPartThema`) und bleiben
 * unberührt (Entscheid vom 13.10.2026).
 */
export function lacTitel(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  si: number,
  ii: number,
  title: string,
): Week[] {
  const trimmed = title.trim()
  if (!trimmed) return weeks
  const item = weeks[wi]?.[tab].sections[si]?.items[ii]
  if (!item || isSong(item) || istCoPunkt(item) || item.title === trimmed) return weeks
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const an = stelle(next, wi, tab, si)
  const ziel = an?.items[ii]
  if (!an || !ziel || isSong(ziel)) return weeks
  ziel.title = trimmed
  forEachAltMeeting(an.week, tab, (m) => {
    const vi = m.sections[si]?.items[ii]
    if (vi && !isSong(vi)) vi.title = trimmed
  })
  umbauMerken(an.week, tab)
  return next
}

/**
 * Gesprächspartner-Slot eines Schülerteils an-/abschalten. Ist bereits ein
 * schulungPartner-Slot vorhanden, wird er entfernt, sonst hinzugefügt. Nur am
 * Primär-Meeting — die Sprachvarianten tragen keine Zuteilungen.
 */
export function togglePartner(weeks: Week[], wi: number, tab: MeetingKey, si: number, ii: number): Week[] {
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const meeting = next[wi]?.[tab]
  const item = meeting?.sections[si]?.items[ii]
  if (!meeting || !item || isSong(item)) return weeks
  const idx = item.names.findIndex((n) => n.bereichsKey === 'schulungPartner')
  // Die Beschriftung „Schüler" trägt nur, solange ihr jemand gegenübersteht:
  // sie kommt mit dem Partner und geht mit ihm. Bliebe sie allein stehen,
  // benennte sie eine Unterscheidung, die es auf dem Programm nicht gibt.
  const schueler = item.names.find((n) => n.bereichsKey === 'schulung')
  if (idx >= 0) {
    item.names.splice(idx, 1)
    if (schueler) delete schueler.rolle
  } else {
    item.names.push({ name: '', rolle: 'Partner', bereichsKey: 'schulungPartner' })
    if (schueler) schueler.rolle = 'Schüler'
  }
  // Die Zusätzliche Klasse mitziehen: sonst hat der Hauptsaal zwei Plätze und
  // die Klasse einen — bis irgendwann setAuxClass erneut läuft. Bereits
  // vergebene Namen bleiben dabei stehen (angleichen ergänzt und kürzt nur).
  if (hatAuxKlasse(meeting)) item.aux = angleichen(item)
  return next
}

/* ---- Sonderwoche: Verlegung, Ausfall, Grund (T30) ------------------------- */

/** Trägt diese Abweichung überhaupt noch etwas? */
function abweichungLeer(a: Abweichung): boolean {
  // `wd == null`, nicht `!a.wd`: der Sonntag ist die 0, und ein auf Sonntag
  // verlegter Termin ist eine Abweichung wie jede andere.
  return a.wd == null && !a.time && !a.cancelled && !a.reason
}

/**
 * Abweichung einer Zusammenkunft setzen — verlegter Tag, andere Uhrzeit,
 * Ausfall, Grund. `patch` überschreibt nur die genannten Felder; ein Feld auf
 * `undefined` (bzw. `''`/`false`) nimmt es zurück.
 *
 * **Leere Abweichungen werden entfernt, nicht gespeichert.** Bliebe ein
 * `{ day: undefined }` stehen, gälte die Woche als abweichend, obwohl sie der
 * Regel folgt — Chips und Banner erschienen ohne Anlass, und `weichtAb` sagte
 * die Unwahrheit. Aus demselben Grund verschwindet `dev` ganz, sobald keine
 * der beiden Zusammenkünfte mehr abweicht: eine reguläre Woche soll auch in
 * den Daten aussehen wie eine reguläre Woche.
 *
 * **Das Ende geht mit dem Anfang.** Mit `zeiten` verschiebt sich `end` um
 * dieselben Minuten wie die wirksame Uhrzeit — beim Verlegen wie beim
 * Zurücknehmen. Ohne `zeiten` bleibt es stehen; das genügt, wo nur Ausfall
 * oder Grund gesetzt werden.
 */
export function setAbweichung(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  patch: Partial<Abweichung>,
  zeiten?: MeetingTimes,
): Week[] {
  const week = weeks[wi]
  if (!week) return weeks
  const zusammen: Abweichung = { ...week.dev?.[tab], ...patch }
  // Leerwerte gar nicht erst behalten — sonst entstünde `{ time: '' }`.
  const bereinigt: Abweichung = {}
  if (zusammen.wd != null) bereinigt.wd = zusammen.wd
  if (zusammen.time) bereinigt.time = zusammen.time
  if (zusammen.cancelled) bereinigt.cancelled = true
  if (zusammen.reason?.trim()) bereinigt.reason = zusammen.reason.trim()

  const dev = { ...week.dev }
  if (abweichungLeer(bereinigt)) delete dev[tab]
  else dev[tab] = bereinigt

  const next = [...weeks]
  const neu: Week = { ...week, dev: Object.keys(dev).length ? dev : undefined }
  next[wi] = zeiten ? endeMitAnfang(week, neu, tab, zeiten) : neu
  return next
}

/** Das Ende um so viel verschieben, wie sich die wirksame Uhrzeit von `davor` zu `danach` bewegt hat. */
function endeMitAnfang(davor: Week, danach: Week, tab: MeetingKey, zeiten: MeetingTimes): Week {
  const alt = minuten(meetingTime(davor, tab, zeiten))
  const neu = minuten(meetingTime(danach, tab, zeiten))
  if (alt === null || neu === null || alt === neu) return danach
  return { ...danach, [tab]: { ...danach[tab], end: shiftEnd(danach[tab].end, neu - alt) } }
}

/* ---- Kreisaufseher-Woche (T62) ------------------------------------------- */

/** Der Punkt mit dem Leser-Slot — Bibelstudium bzw. Wachtturm-Studium (wie T61). */
function mitLeser(items: Meeting['sections'][number]['items']): number {
  return items.findIndex((x) => !isSong(x) && x.names.some((n) => n.bereichsKey === 'leser'))
}

/** Abschnitt an seinem kanonischen Label finden; −1, wenn es ihn nicht gibt. */
function abschnitt(meeting: Meeting, art: SectionKind): number {
  return meeting.sections.findIndex((s) => istArt(s, art))
}

/** Titel aus festem Begriff und optionalem Thema: „Dienstvortrag · <Thema>". */
function mitThema(begriff: string, thema: string | undefined): string {
  const t = (thema ?? '').trim()
  return t ? `${begriff} · ${t}` : begriff
}

/** Thema eines solchen Titels zurücklesen ("" = keins). */
export function themaVon(titel: string, begriff: string): string {
  return titel.startsWith(`${begriff} · `) ? titel.slice(begriff.length + 3) : ''
}

/** Dauer des Dienstvortrags. Er tritt an die Stelle des Bibelstudiums, das gewöhnlich ebenso lang ist. */
const DIENSTVORTRAG_MINUTEN = 30

/**
 * Einschalten, unter der Woche: Das Versammlungsbibelstudium wird zum
 * Dienstvortrag — 30 Minuten, ein Platz als Freitext, kein Leser.
 */
function midDienstvortrag(w: Week): Pick<Dienstwoche, 'midOrig' | 'midOrigAlt' | 'midOrigAltDauer'> {
  const lacIdx = abschnitt(w.mid, 'lac')
  const lacItems = lacIdx >= 0 ? w.mid.sections[lacIdx]?.items : undefined
  const vbsIdx = lacItems ? mitLeser(lacItems) : -1
  if (!lacItems || vbsIdx < 0) return {}
  const vbs = lacItems[vbsIdx]
  if (!vbs || isSong(vbs)) return {}
  const midOrig = structuredClone(vbs)
  // War das Studium gekürzt oder verlängert, verschiebt der Vortrag das Ende.
  w.mid.end = shiftEnd(w.mid.end, DIENSTVORTRAG_MINUTEN - (itemMinutes(vbs) ?? DIENSTVORTRAG_MINUTEN))
  lacItems[vbsIdx] = {
    ...vbs,
    title: TITEL_DIENSTVORTRAG,
    meta: `${DIENSTVORTRAG_MINUTEN} Min.`,
    mins: DIENSTVORTRAG_MINUTEN,
    names: [{ name: '', rolle: ROLE_CIRCUIT, bereichsKey: 'vortrag' }],
  }
  // Die Varianten tragen ihre eigenen Titel und Meta-Zeilen; `localizedWeek` übernimmt
  // sie bei der Anzeige. Bliebe dort „Congregation Bible Study" stehen,
  // stünde das über dem Dienstvortrag, mit der Quelle des Studiums darunter.
  // Beides wird gemerkt, sonst käme es beim Zurücknehmen nur
  // kanonisch-deutsch wieder.
  const midOrigAlt: Record<string, string> = {}
  const midOrigAltDauer: NonNullable<Dienstwoche['midOrigAltDauer']> = {}
  for (const [code, variant] of Object.entries(w.alt ?? {})) {
    const it = variant.mid?.sections[lacIdx]?.items[vbsIdx]
    if (!it || isSong(it)) continue
    midOrigAlt[code] = it.title
    midOrigAltDauer[code] = { meta: it.meta, mins: it.mins }
    it.title = TITEL_DIENSTVORTRAG
    it.meta = `${DIENSTVORTRAG_MINUTEN} Min.`
    it.mins = DIENSTVORTRAG_MINUTEN
  }
  return { midOrig, midOrigAlt, midOrigAltDauer }
}

/**
 * Einschalten, Wochenende (1 von 2): Das Wachtturm-Studium wird auf 30 Minuten
 * verkürzt und verliert seinen Leser — die Absätze werden dann nicht gelesen,
 * es werden nur die Fragen des Artikels besprochen.
 */
function weStudiumKuerzen(w: Week, wtIdx: number): Pick<Dienstwoche, 'weOrig' | 'weOrigAlt'> {
  const wtItems = wtIdx >= 0 ? w.we.sections[wtIdx]?.items : undefined
  const studIdx = wtItems ? mitLeser(wtItems) : -1
  if (!wtItems || studIdx < 0) return {}
  const stud = wtItems[studIdx]
  if (!stud || isSong(stud)) return {}
  const weOrig = structuredClone(stud)
  // **Nicht** die erste Zahl ersetzen: die Meta-Zeile des
  // Wachtturm-Studiums beginnt mit der Nummer des Studienartikels
  // („Studienartikel 28 · 60 Min."). Ersetzt wird die alte Dauer selbst —
  // die steht in `mins` (T32) und muss nicht aus dem Text gelesen werden.
  // **Nur `mins`, nicht `itemMinutes`.** Dessen Rückfall nimmt die erste
  // Zahl der Meta-Zeile — bei einem LAC-Punkt ist das die Dauer, beim
  // Wachtturm-Studium aber die Nummer des Studienartikels. Mit dem Rückfall
  // wurde aus 28 eine 30 und die Dauer blieb stehen; im Browser sofort zu
  // sehen. Fehlt `mins`, wissen wir die Dauer nicht — dann bleibt der
  // Anzeigetext, wie er ist, statt geraten zu werden.
  const alt = typeof stud.mins === 'number' ? stud.mins : null
  if (alt != null) stud.meta = zahlErsetzen(stud.meta ?? '', alt, 30)
  stud.mins = 30
  // Der Leser fällt weg; der Leiter bleibt.
  stud.names = stud.names.filter((n) => n.bereichsKey !== 'leser')
  // Auch die Varianten zeigen ihre eigene Meta-Zeile — dort stünde sonst
  // weiter „60 Min." über einem Studium, das 30 dauert.
  const weOrigAlt: Record<string, string> = {}
  for (const [code, variant] of Object.entries(w.alt ?? {})) {
    const it = variant.we?.sections[wtIdx]?.items[studIdx]
    if (!it || isSong(it) || it.meta === undefined) continue
    weOrigAlt[code] = it.meta
    if (alt != null) it.meta = zahlErsetzen(it.meta, alt, 30)
  }
  return { weOrig, weOrigAlt }
}

/**
 * Einschalten, Wochenende (2 von 2): Der Schlussvortrag kommt hinter das
 * Studium — 30 Minuten, Freitext.
 *
 * **Eine eigene Sektion, kein Anhängsel des Studiums** (T64). Vorher stand der
 * Vortrag unter der Überschrift WACHTTURM-STUDIUM — ein zweiter Punkt dort, der
 * keiner ist. Sie kommt direkt hinter das Studium und vor den ABSCHLUSS, in
 * Gold (siehe LABEL_DIENSTVORTRAG).
 */
function weSchlussvortragEinsetzen(w: Week, wtIdx: number): Pick<Dienstwoche, 'weVortragIid'> {
  if (wtIdx < 0) return {}
  const iid = neueItemId()
  const vortrag: PartItem = {
    iid,
    title: TITEL_SCHLUSSVORTRAG,
    meta: '30 Min.',
    mins: 30,
    names: [{ name: '', rolle: ROLE_CIRCUIT, bereichsKey: 'vortrag' }],
  }
  w.we.sections.splice(wtIdx + 1, 0, {
    label: LABEL_DIENSTVORTRAG,
    kind: 'dienstvortrag',
    farbe: 'gold',
    items: [vortrag],
  })
  // Die Varianten brauchen dieselbe Sektion an derselben Stelle: fehlt sie,
  // ist die Woche nicht mehr strukturgleich und `localizedWeek` fällt stumm
  // aufs Deutsche zurück — die ganze Woche, nicht nur dieser Punkt.
  forEachAltMeeting(w, 'we', (m) => {
    m.sections.splice(wtIdx + 1, 0, {
      label: LABEL_DIENSTVORTRAG,
      kind: 'dienstvortrag',
      farbe: 'gold',
      items: [{ iid, title: TITEL_SCHLUSSVORTRAG, meta: '30 Min.', mins: 30, names: [] }],
    })
  })
  return { weVortragIid: iid }
}

/**
 * Zurücknehmen, unter der Woche: das Versammlungsbibelstudium wieder an seine Stelle.
 *
 * Das Ende rückt um den Unterschied der beiden Dauern — auch, wenn der
 * Dienstvortrag gekürzt, verlängert oder gelöscht wurde. Die Nummer gehört der Stelle
 * (`swapKeepNums`): Wurde der Dienstvortrag verschoben, bekommt das Studium die,
 * die dort steht.
 */
function midBibelstudiumZurueck(w: Week, coData: Dienstwoche): void {
  const lacIdx = abschnitt(w.mid, 'lac')
  const lacItems = lacIdx >= 0 ? w.mid.sections[lacIdx]?.items : undefined
  const orig = coData.midOrig
  if (!lacItems || !orig) return
  const gefunden = lacItems.findIndex((x) => !isSong(x) && x.iid === orig.iid)
  const vortrag = lacItems[gefunden]
  const jetzt = vortrag && !isSong(vortrag) ? vortrag : undefined
  const dauer = jetzt ? (itemMinutes(jetzt) ?? 0) : 0
  w.mid.end = shiftEnd(w.mid.end, (itemMinutes(orig) ?? DIENSTVORTRAG_MINUTEN) - dauer)

  // Der Planer hat den Dienstvortrag zwischendurch gelöscht. Das Bibelstudium
  // deshalb zu verlieren wäre die böseste Überraschung von allen — es kommt ans
  // Ende des Abschnitts zurück.
  const idx = jetzt ? gefunden : lacItems.length
  const zurueck = structuredClone(orig)
  if (jetzt) zurueck.num = jetzt.num
  else nummerFreimachen(lacItems, orig.num)
  lacItems[idx] = zurueck

  // Jede Variante bekommt ihren eigenen Titel zurück — den gemerkten. Ohne
  // gemerkten Titel war sie beim Einschalten nicht da: Sie wurde nachgeholt,
  // während die Woche umgebaut war, und trägt noch ihren Titel von jw.org. Den
  // darf der kanonische nicht überschreiben.
  for (const [code, variant] of Object.entries(w.alt ?? {})) {
    const items = variant.mid?.sections[lacIdx]?.items
    const titel = coData.midOrigAlt?.[code]
    if (!items || titel === undefined) continue
    const dauerDort = coData.midOrigAltDauer?.[code]
    if (!jetzt) {
      nummerFreimachen(items, orig.num)
      items.splice(idx, 0, { ...structuredClone(orig), ...dauerDort, title: titel, names: [] })
      continue
    }
    const it = items[idx]
    if (!it || isSong(it)) continue
    Object.assign(it, dauerDort, { title: titel, num: zurueck.num })
  }
}

/** Trägt ein Punkt schon die Nummer `num`, rücken er und die davor um eins auf. */
function nummerFreimachen(items: Meeting['sections'][number]['items'], num: number | undefined): void {
  if (num === undefined || !items.some((x) => !isSong(x) && x.num === num)) return
  for (const x of items) {
    if (!isSong(x) && x.num !== undefined && x.num <= num) x.num -= 1
  }
}

/**
 * Zurücknehmen, Wochenende (1 von 2): das Wachtturm-Studium in voller Länge.
 *
 * Der Leiter blieb in der Kreisaufseher-Woche stehen — wer ihn dort eingeteilt
 * oder ausgetauscht hat, behält das (16.10.2026). Bis dahin kam der Stand vom
 * Einschalten zurück, und der Leiter war wieder leer oder der alte. Nur der
 * Leser kommt aus dem Gemerkten: Ihn gab es in der Woche nicht.
 */
function weStudiumZurueck(w: Week, coData: Dienstwoche): void {
  const wtIdx = abschnitt(w.we, 'wtStudium')
  const wtSection = wtIdx >= 0 ? w.we.sections[wtIdx] : undefined
  const orig = coData.weOrig
  if (!wtSection || !orig) return
  const idx = wtSection.items.findIndex((x) => !isSong(x) && x.iid === orig.iid)
  const jetzt = wtSection.items[idx]
  if (!jetzt || isSong(jetzt)) return
  const zurueck = structuredClone(orig)
  zurueck.names = zurueck.names.map(
    (n) => jetzt.names.find((j) => j.rolle === n.rolle && j.bereichsKey === n.bereichsKey) ?? n,
  )
  wtSection.items[idx] = zurueck
  // Und die Meta-Zeile jeder Variante ebenso — sonst zeigte die
  // englische Fassung weiter 30 Minuten für ein Studium mit 60.
  for (const [code, variant] of Object.entries(w.alt ?? {})) {
    const it = variant.we?.sections[wtIdx]?.items[idx]
    const alt = coData.weOrigAlt?.[code]
    if (it && !isSong(it) && alt !== undefined) it.meta = alt
  }
}

/**
 * Zurücknehmen, Wochenende (2 von 2): der Schlussvortrag verschwindet.
 *
 * Er ist eine **eigene Sektion** (T64) — zurückgenommen wird sie als Ganzes.
 * Gefunden wird sie über die Kennung des Punktes, die das Einschalten gemerkt
 * hat (`weVortragIid`), nicht über die Überschrift.
 */
function weSchlussvortragEntfernen(w: Week, coData: Dienstwoche): void {
  const iid = coData.weVortragIid
  if (!iid) return
  const weg = (m: Meeting): void => {
    const si = m.sections.findIndex((s) => s.items.some((x) => !isSong(x) && x.iid === iid))
    if (si >= 0) m.sections.splice(si, 1)
  }
  weg(w.we)
  forEachAltMeeting(w, 'we', weg)
}

/**
 * Besuch des Kreisaufsehers ein- oder ausschalten (T62).
 *
 * **Unter der Woche** wird das Versammlungsbibelstudium zum Dienstvortrag:
 * 30 Minuten, ein Platz als Freitext, kein Leser.
 *
 * **Am Wochenende** wird das Wachtturm-Studium auf 30 Minuten verkürzt und
 * verliert seinen Leser, und dahinter kommt der Schlussvortrag, ebenfalls 30
 * Minuten und Freitext.
 *
 * **Die Endzeiten bleiben, wie sie sind**: unter der Woche 30 gegen 30, am
 * Wochenende −30 (Studium) +30 (Schlussvortrag). `shiftEnd` bleibt außen vor.
 *
 * **Was ersetzt wurde, bleibt erhalten** (`week.coData`) — mitsamt seinen
 * Zuteilungen. Ausschalten stellt es wieder her; niemand verliert seine
 * Einteilung, weil der Kreisaufseher angekündigt und wieder abgesagt wurde.
 *
 * Die Sprachvarianten (`Week.alt`) werden mitgeführt: `localizedWeek` gleicht
 * die Struktur ab und ließe die Woche sonst stumm auf die kanonische Sprache
 * zurückfallen.
 *
 * Ein- und Zurücknehmen stehen in je drei benannten Schritten darüber. Sie
 * teilen sich nichts außer der geklonten Woche — hier standen sie als zwei
 * Hälften einer Funktion von 199 Zeilen untereinander, und dieselben drei Orte
 * kamen darin sechsmal vor.
 */
export function setDienstwoche(weeks: Week[], wi: number, on: boolean): Week[] {
  const week = weeks[wi]
  if (!week || Boolean(week.co) === on) return weeks
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const w = next[wi]
  if (!w) return weeks
  w.co = on

  if (on) {
    const wtIdx = abschnitt(w.we, 'wtStudium')
    w.coData = {
      ...midDienstvortrag(w),
      ...weStudiumKuerzen(w, wtIdx),
      ...weSchlussvortragEinsetzen(w, wtIdx),
    }
  } else {
    const coData = w.coData ?? {}
    midBibelstudiumZurueck(w, coData)
    weStudiumZurueck(w, coData)
    weSchlussvortragEntfernen(w, coData)
    delete w.coData
  }

  /*
   * Beide Wege sind ein Umbau.
   *
   * Einschalten trägt in beide Zusammenkünfte einen Ablauf ein, den es auf
   * jw.org nicht gibt: unter der Woche steht der Dienstvortrag an der Stelle
   * des Bibelstudiums (gleiche Anzahl, anderer Punkt!), am Wochenende kommt
   * eine ganze Sektion hinzu.
   *
   * Und das Zurücknehmen ebenso: Es stellt zwar den ursprünglichen Ablauf
   * wieder her, aber nur so weit, wie `coData` reicht — und was eine
   * nachgeholte Variante angeht, ist eine zweimal umgebaute Woche keinen Deut
   * sicherer als eine einmal umgebaute (siehe `Meeting.umgebaut`).
   */
  umbauMerken(w, 'mid')
  umbauMerken(w, 'we')
  return next
}

/**
 * Thema eines Vortragspunkts setzen — Dienstvortrag oder Schlussvortrag.
 *
 * Geschrieben wird der ganze Titel („Dienstvortrag · <Thema>"), damit die
 * Anzeige den Begriff weiterhin übersetzen kann; leeres Thema lässt nur den
 * Begriff stehen. Lokaler Freitext, also in alle Sprachvarianten gespiegelt —
 * wie beim Vortragsthema am Wochenende.
 */
export function setPartThema(
  weeks: Week[],
  wi: number,
  tab: MeetingKey,
  si: number,
  ii: number,
  begriff: string,
  thema: string,
): Week[] {
  const item = weeks[wi]?.[tab].sections[si]?.items[ii]
  if (!item || isSong(item)) return weeks
  const titel = mitThema(begriff, thema)
  if (item.title === titel) return weeks
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const ziel = next[wi]?.[tab].sections[si]?.items[ii]
  if (!ziel || isSong(ziel)) return weeks
  ziel.title = titel
  const w = next[wi]
  if (w) {
    forEachAltMeeting(w, tab, (m) => {
      const vi = m.sections[si]?.items[ii]
      if (vi && !isSong(vi)) vi.title = titel
    })
    // Ein ausgetauschter Titel ist ein Umbau — genau der Fall, den der Kopf von
    // `umbauMerken` nennt. Das Thema ist Text des Planers; eine Woche später
    // nachgeholte Variante brächte den jw.org-Titel mit, und der legte sich
    // darüber (`Meeting.umgebaut`).
    umbauMerken(w, tab)
  }
  return next
}

/* ---- Öffentlicher Vortrag (Wochenende) ----------------------------------- */

/** Platzhalter-Titel der Wochenend-Vorlage, solange kein Thema eingetragen ist. */
export const TALK_PLACEHOLDER = '(Vortragsthema eintragen)'

/**
 * Vortragsthema frei bearbeiten (nur Wochenende). Leerer Text stellt den
 * Platzhalter wieder her (der wird bei der Anzeige übersetzt). Lokaler
 * Freitext → identisch in alle Sprachvarianten spiegeln (wie lacAdd).
 */
export function editTalkTheme(weeks: Week[], wi: number, si: number, ii: number, title: string): Week[] {
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const week = next[wi]
  const item = week?.we.sections[si]?.items[ii]
  if (!week || !item || isSong(item)) return weeks
  const value = title.trim() || TALK_PLACEHOLDER
  if (item.title === value) return weeks
  item.title = value
  forEachAltMeeting(week, 'we', (m) => {
    const vi = m.sections[si]?.items[ii]
    if (vi && !isSong(vi)) vi.title = value
  })
  // Wie bei `setPartThema`: ein ausgetauschter Titel ist ein Umbau. Der
  // Vortragstitel ist sogar der Freitext schlechthin — eine nachgeholte
  // Variante trägt dort nur den Platzhalter.
  umbauMerken(week, 'we')
  return next
}

/**
 * Stelle des Lied-Atoms in einem zusammengesetzten Titel — −1, wenn keins da ist.
 *
 * Bei der Eröffnung steht es vorn („Lied · Gebet"), beim Abschluss in der Mitte
 * („Schlussworte · Lied · Gebet"). Früher wurde stur Atom 0 genommen; genau
 * deshalb ließ sich nur das Anfangslied setzen und das Schlusslied nicht (F11).
 *
 * Der Vergleich ist deutsch, und das ist hier ausnahmsweise richtig: die
 * Wochenend-Vorlage steht kanonisch auf Deutsch im Datenmodell und wird erst
 * bei der Anzeige übersetzt (`weekendTemplate` im Import).
 */
function songAtomIndex(title: string): number {
  return title.split(' · ').findIndex((a) => a === 'Lied' || a.startsWith('Lied '))
}

/** Lied-Atom komplett ersetzen — räumt auch Altlasten ("Lied 44 fff") ab. */
function replaceSongAtom(title: string, value: string): string {
  const atoms = title.split(' · ')
  const i = songAtomIndex(title)
  if (i < 0) return title
  atoms[i] = value
  return atoms.join(' · ')
}

/**
 * **Gibt es in diesem Abschnitt überhaupt einen Platz für eine Liednummer?**
 *
 * Das Lied steht in Eröffnung und Abschluss als Atom im Sammeltitel („Lied ·
 * Gebet"). Fehlt es, hat `setSong` nichts, wohin es die Zahl schreiben könnte
 * — und gab dann stumm dieselbe Woche zurück: Der Planer tippte eine Nummer
 * ein und sah nichts (V7).
 *
 * Deshalb dieselbe Auskunft für beide Seiten: `setSong` unten steigt daran aus,
 * und das Eingabefeld erscheint erst gar nicht. Was nicht wirken kann, wird
 * nicht angeboten.
 *
 * **Ohne Zusammenkunft kein Platz**, deshalb `undefined` erlaubt: Der Aufrufer
 * baute sonst eine leere Attrappe (`{ date: '', end: '', sections: [], … }`),
 * nur damit der Typ stimmt — ein zweiter, stiller Vertrag, der bei jedem neuen
 * Pflichtfeld an `Meeting` mitwandern müsste.
 */
export function hatLiedPlatz(meeting: Meeting | undefined, art: SectionKind): boolean {
  const section = meeting?.sections.find((s) => istArt(s, art))
  return (section?.items ?? []).some((it) => !isSong(it) && songAtomIndex(it.title) >= 0)
}

/**
 * Lied der Eröffnung oder des Abschlusses setzen: „Lied · Gebet" → „Lied 78 ·
 * Gebet" (leere Nummer entfernt sie wieder). Kanonisch deutsch — die Anzeige
 * übersetzt „Lied 78" atomweise in die Versammlungssprache.
 *
 * `tab`: am Wochenende — oder dort, wo der Abend des Gedächtnismahls steht.
 * Die Lieder unter der Woche nennt das Arbeitsheft. Am Wochenende tragen die
 * Sprachvarianten denselben deutschen Vorlagen-Titel und ziehen mit; über dem
 * Gedächtnismahl tragen sie die Zusammenkunft, die es verdrängt, und bleiben.
 */
function setSong(weeks: Week[], wi: number, tab: MeetingKey, art: SectionKind, song: string): Week[] {
  // Nur Ziffern — zweite Verteidigungslinie zum Eingabefeld. Gespeichert wird
  // westlich („Lied 25"), wie der ganze kanonische Titel; auch „٢٥" von einer
  // arabischen Tastatur ist das Lied 25.
  const ziffern = nurZiffern(song)
  const nr = ziffern ? String(zahl(ziffern)) : ''
  const next = klonWoche(weeks, wi)
  if (!next) return weeks
  const week = next[wi]
  const si = week?.[tab].sections.findIndex((s) => istArt(s, art)) ?? -1
  const items = week?.[tab].sections[si]?.items
  if (!week || !items) return weeks
  const value = nr ? `Lied ${nr}` : 'Lied'

  const ii = items.findIndex((x) => !isSong(x) && songAtomIndex(x.title) >= 0)
  const item = items[ii]
  if (!item || isSong(item)) return weeks
  const title = replaceSongAtom(item.title, value)
  if (title === item.title) return weeks
  item.title = title
  if (istMahlProgramm(week[tab].sections)) return next
  forEachAltMeeting(week, tab, (m) => {
    const vi = m.sections[si]?.items[ii]
    if (vi && !isSong(vi) && songAtomIndex(vi.title) >= 0) vi.title = replaceSongAtom(vi.title, value)
  })
  return next
}

/** Anfangslied setzen — am Wochenende oder am Abend des Gedächtnismahls (`tab`). */
export function setOpeningSong(weeks: Week[], wi: number, song: string, tab: MeetingKey = 'we'): Week[] {
  return setSong(weeks, wi, tab, 'eroeffnung', song)
}

/** Schlusslied setzen — `tab` wie beim Anfangslied. */
export function setClosingSong(weeks: Week[], wi: number, song: string, tab: MeetingKey = 'we'): Week[] {
  return setSong(weeks, wi, tab, 'abschluss', song)
}

/** Lied-Nummer eines Abschnitts ("" = keine) — aus dem Atom im Titel. */
function songNr(meeting: Meeting, art: SectionKind): string {
  const section = meeting.sections.find((s) => istArt(s, art))
  for (const item of section?.items ?? []) {
    if (isSong(item)) continue
    const i = songAtomIndex(item.title)
    if (i < 0) continue
    return /(\d+)/.exec(item.title.split(' · ')[i] ?? '')?.[1] ?? ''
  }
  return ''
}

/** Aktuelle Anfangslied-Nummer der Eröffnung ("" = keine). */
export function openingSongNr(meeting: Meeting): string {
  return songNr(meeting, 'eroeffnung')
}

/** Aktuelle Schlusslied-Nummer des Abschlusses ("" = keine). */
export function closingSongNr(meeting: Meeting): string {
  return songNr(meeting, 'abschluss')
}
