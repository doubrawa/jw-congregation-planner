/**
 * **Auslastung: wer war in letzter Zeit wie oft dran?**
 *
 * Die Auslastung hinter jedem Namen im Zuteilungs-Blatt (je Zusammenkunft des
 * Fensters die Aufgaben, für Vorleseprogramme „Aufgaben in 5 Wochen: 2") und
 * die Reihenfolge, in der die Auto-Zuteilung wählt — alles dasselbe Fenster,
 * alles hier.
 *
 * **Warum nicht mehr in `helpers.ts`:** Dort stand ein Vermerk, dieses Modul
 * dürfe `aux-class.ts` nicht importieren, weil `partWorkload` sonst einen Zyklus
 * baue — und deshalb standen der Platz-Durchlauf und seine Nachbarn in der
 * untersten Schicht, wo sie fachlich nicht hingehören. Der Zyklus verschwindet,
 * sobald die Auslastung eine Schicht höher wohnt: Sie darf dann aus `plaetze.ts`
 * lesen, und `helpers.ts` muss von ihr nichts wissen.
 */

import { mahlDienste } from './gedaechtnismahl'
import { gehoertZu, istArt, istAusgefallen, MEETING_TABS } from './helpers'
import { montagNach, wochenZwischen } from './meeting-dates'
import { allePlaetze } from './plaetze'
import { folgtDemVorsitzIn, vorsitzPlatz } from './planung/vorsitz'
import type { Meeting, Person, Service, Week } from './types'

/**
 * Auslastung nur aus **Programmpunkten** (Aufgaben) über die gegebenen Wochen.
 *
 * Der Gesprächspartner eines Schülerteils zählt als eigene Aufgabe — er hat
 * einen eigenen Platz (`schulungPartner`) und wird darüber mitgezählt. Er stand
 * einmal als Beschriftung („mit A. Hoffmann") in der Rolle des Schülers, und
 * die Auslastung suchte den Namen darin; das war die eine Stelle, an der die
 * Zuordnung zwangsläufig über den Namen ging.
 *
 * Beide Räume zählen: ein Schülerteil in der Zusätzlichen Klasse (`item.aux`)
 * ist dieselbe Aufgabe wie im Hauptsaal, und der Ratgeber der Klasse ist
 * ebenfalls eingeteilt. Wurden sie nicht mitgezählt, galt genau die Hälfte
 * aller Schulungsaufgaben als „frei" — wer in der Klasse dran war, stand in der
 * Strichliste weiter bei null und wurde gleich wieder gewählt.
 *
 * Beides aber nur, **solange die Klasse besteht**: beim Abschalten bleiben die
 * Namen absichtlich stehen, damit ein Wiedereinschalten sie wiederfindet.
 */
export function partWorkload(weeks: Week[], person: Person): number {
  let count = 0
  for (const week of weeks) {
    for (const tab of MEETING_TABS) {
      // Eine entfallene Zusammenkunft zählt nicht (T30). Die Zuteilungen
      // bleiben stehen, damit die Planung beim Zurücknehmen wieder da ist —
      // aber wer nicht drankommt, ist auch nicht ausgelastet. Sonst gälte er
      // wochenlang als beschäftigt und die Auto-Zuteilung überginge ihn.
      if (istAusgefallen(week, tab)) continue
      count += aufgabenIn(week[tab], person)
    }
  }
  return count
}

/**
 * Die Programmpunkte einer Person in **einer** Zusammenkunft: beide Räume
 * **und** der Ratgeber in einem Durchlauf (ohne `services`: die Hilfsdienste
 * zählt `diensteIn`). Dass die Klasse nur zählt, solange sie besteht,
 * entscheidet der Durchlauf — beim Abschalten bleiben die Namen bewusst stehen
 * (damit ein Wiedereinschalten sie hat), und ohne diese Grenze schleppte die
 * Auto-Zuteilung eine Last mit, die es gar nicht mehr gibt.
 *
 * **Was dem Vorsitz folgt, ist mit ihm eine Aufgabe** (`folgtDemVorsitzIn`:
 * das Anfangsgebet, am Wochenende das Lesen, der Vortrag des Vorsitzenden),
 * solange der Vorsitzende es selbst hat — wie in der Auswertung. Einzeln
 * gezählt, trüge jeder Vorsitz zwei oder drei Aufgaben, und die Automatik
 * schonte Vorsitzende bei allem anderen. Hat ein anderer den Platz, ist er
 * dessen Aufgabe wie jede.
 */
function aufgabenIn(meeting: Meeting, person: Person): number {
  const hatVorsitz = gehoertZu(vorsitzPlatz(meeting), person)
  let count = 0
  for (const platz of allePlaetze(meeting)) {
    if (!gehoertZu(platz.slot, person)) continue
    if (hatVorsitz && platz.art === 'programm' && folgtDemVorsitzIn(meeting, platz.section, platz.slot)) continue
    // Ein Dienst am Gedächtnismahl steht im Programm, ist aber ein Hilfsdienst (`diensteIn`).
    if (platz.art === 'programm' && istArt(platz.section, 'mahldienste')) continue
    count++
  }
  return count
}

/**
 * Auslastung nur aus **Hilfsdiensten** über die gegebenen Wochen.
 *
 * Gezählt wird nur bis zur eingestellten Platzzahl (`svc.count`) — genau wie
 * `deriveMyTasks` Aufgaben ableitet. Reduziert der Planer die Plätze, bleiben
 * die Namen dahinter in den Wochendaten stehen; sie verschwanden dann aus
 * „Meine Aufgaben", zählten hier aber weiter als Last. Ohne `services` (nicht
 * jeder Aufrufer hat sie) zählt wie bisher alles.
 */
export function helperWorkload(weeks: Week[], person: Person, services?: Service[]): number {
  const grenze = dienstGrenze(services)
  let count = 0
  for (const week of weeks) {
    for (const tab of MEETING_TABS) {
      if (istAusgefallen(week, tab)) continue // entfällt → kein Hilfsdienst (T30)
      count += diensteIn(week[tab], person, grenze)
    }
  }
  return count
}

/** Die eingestellte Platzzahl je Hilfsdienst; `null` ohne `services` — dann zählt alles. */
function dienstGrenze(services: Service[] | undefined): Map<string, number> | null {
  return services ? new Map(services.map((s) => [s.key, s.count])) : null
}

/**
 * Die Hilfsdienste einer Person in **einer** Zusammenkunft, je Dienst bis zur
 * Platzzahl — am Gedächtnismahl die Dienste, die der Abend selbst hat.
 */
function diensteIn(meeting: Meeting, person: Person, grenze: Map<string, number> | null): number {
  let count = 0
  for (const dienst of mahlDienste(meeting)) for (const slot of dienst.names) if (gehoertZu(slot, person)) count++
  for (const [key, assigned] of Object.entries(meeting.helpers)) {
    const bis = grenze ? (grenze.get(key) ?? 0) : assigned.length
    for (let pos = 0; pos < Math.min(bis, assigned.length); pos++) {
      if (gehoertZu(assigned[pos], person)) count++
    }
  }
  return count
}

/** Gesamt-Auslastung (Programmpunkte + Hilfsdienste) über die gegebenen Wochen. */
export function workloadOf(weeks: Week[], person: Person, services?: Service[]): number {
  return partWorkload(weeks, person) + helperWorkload(weeks, person, services)
}

/**
 * Radius des Auslastungs-Fensters: so viele Wochen vor und nach der geplanten
 * zählen mit.
 *
 * Einzige Quelle dieser Zahl — für die **Anzeige** (die Wochen der Auslastung
 * und „Aufgaben in 5 Wochen" im Zuteilungs-Blatt) und für die **Entscheidung**
 * der automatischen Zuteilung. Mit zwei verschiedenen Zahlen läse der Planer
 * unter dem Namen eine Last, nach der gar nicht sortiert wurde. Gemessen macht
 * die Weite kaum einen Unterschied, seit die Wartezeit die Fairness trägt (30
 * Schwestern über ein Jahr: 9–10 Aufgaben bei ±2, 10–11 bei ±3, ein 4er-Ton-Pool
 * jeweils exakt 26/26/26/26) — also gilt die Zahl, die man auch sieht.
 *
 * In den Übersetzungen steht sie nicht ausgeschrieben, sondern wird eingesetzt
 * (`{w}`): Ausgeschrieben bliebe bei einem Wechsel leicht eine Sprache bei der
 * alten Zahl stehen.
 */
export const LOAD_RADIUS = 2

/** Wie viele Wochen das Auslastungs-Fenster umfasst (aktuelle + beide Seiten). */
export const LOAD_WEEKS = LOAD_RADIUS * 2 + 1


/**
 * Abstand zweier Wochen in **Wochen** — nicht in Einträgen.
 *
 * `LOAD_RADIUS = 2` hieß bisher „±2 Einträge". Das ist dasselbe, solange die
 * Wochen lückenlos aufeinanderfolgen. Fehlt eine (Kongress, Urlaub, eine
 * Woche, die nie importiert wurde), rechnet die Fairness-Logik über einen
 * anderen Zeitraum als den, den das Sheet daneben behauptet („2 Aufgaben in
 * 5 Wochen").
 *
 * Grundlage ist `week.start`, der Montag der Woche (T66).
 */
export function wochenAbstand(a: Week, b: Week): number {
  return Math.abs(wochenZwischen(a.start, b.start))
}

/**
 * Wie viele Wochen liegt Position `i` von Position `wi` entfernt — **mit
 * Vorzeichen** (davor negativ) und nach den Kennungen (`week.start`), nicht
 * nach Einträgen. Für Listen, die neben den Wochen herlaufen (`fsWeeks`). Ohne
 * brauchbare Kennung der Abstand der Positionen.
 */
export function wochenVersatz(kennungen: readonly string[], i: number, wi: number): number {
  const versatz = wochenZwischen(kennungen[wi] ?? '', kennungen[i] ?? '')
  return Number.isNaN(versatz) ? i - wi : versatz
}

/**
 * Wie viele Wochen von der geplanten entfernt jemand dran ist: das letzte Mal
 * davor, das nächste danach. Die geplante Woche selbst zählt hier nicht.
 */
export interface Abstaende {
  davor?: number
  danach?: number
}

/** Eine Einteilung `versatz` Wochen neben der geplanten (davor negativ) — gemerkt wird je Seite die nächste. */
export function abstandMerken(liste: Map<string, Abstaende>, id: string | undefined, versatz: number): void {
  // 0 ist die Woche selbst, NaN eine ohne lesbares Datum.
  if (!id || !versatz) return
  const seite = versatz < 0 ? 'davor' : 'danach'
  const bisher = liste.get(id) ?? {}
  const wochen = Math.abs(versatz)
  if ((bisher[seite] ?? Infinity) > wochen) liste.set(id, { ...bisher, [seite]: wochen })
}

/**
 * **Wie lange jemand wartet:** der Abstand zur nächstgelegenen Einteilung, in
 * beide Richtungen — Wochen lassen sich in beliebiger Reihenfolge planen, und wer
 * in drei Wochen schon eingeteilt ist, soll jetzt nicht auch noch drankommen. Wer
 * nirgends vorkommt, wartet unendlich lange.
 */
function wartezeit(abstaende: Abstaende | undefined): number {
  return Math.min(abstaende?.davor ?? Infinity, abstaende?.danach ?? Infinity)
}

/** Für `sort`: Wer länger wartet, kommt zuerst; zweimal unendlich ist gleich. */
export function nachWartezeit(a: Abstaende | undefined, b: Abstaende | undefined): number {
  const [warteA, warteB] = [wartezeit(a), wartezeit(b)]
  return warteA === warteB ? 0 : warteB - warteA
}

/**
 * Laufende Nummer der Woche `weeks[wi]` im Kalender: ganze Wochen seit Montag,
 * dem 5. Januar 1970, gerechnet aus `week.start`. Ohne brauchbares Datum
 * (Vorlagen) die Position `wi`.
 *
 * Für alles, was Woche für Woche weiterrücken soll — die Reinigung, den
 * Gleichstand-Hash. Die Position im Ladefenster taugt dafür nicht: Das Fenster
 * hält die jüngsten 52 Wochen und rutscht mit jedem Import. Ab dem 53. lag jede
 * neue Woche an derselben Stelle, und Woche für Woche reinigte dieselbe Gruppe.
 */
export function laufendeWoche(weeks: readonly Week[], wi: number): number {
  const nummer = wochenZwischen('1970-01-05', weeks[wi]?.start ?? '')
  return Number.isNaN(nummer) ? wi : nummer
}

/**
 * Die Woche, die `versatz` Wochen von `weeks[wi]` entfernt liegt — nach Datum,
 * nicht nach Index (fehlt sie im Bestand, gibt es keine).
 */
function wocheBeiVersatz(weeks: Week[], wi: number, versatz: number): Week | undefined {
  const hier = weeks[wi]
  if (!hier) return undefined
  const ziel = montagNach(hier.start, versatz)
  return weeks.find((w) => w?.start === ziel)
}

/**
 * Die Wochen des Auslastungs-Fensters um `wi`, eine je Versatz von `-radius`
 * bis `+radius` — **nach Datum**, nicht nach Position (T36); die geplante steht
 * in der Mitte. Fehlt eine Woche im Bestand (nie geholt), steht an ihrer Stelle
 * `undefined`.
 *
 * Die Anzeige je Zusammenkunft (`lastJeZusammenkunft`) und die Last, nach der
 * „Automatisch" wählt (`lastFenster`), kommen beide hieraus. Nach Position
 * geschnitten, beschrieben sie bei einer fehlenden Woche verschiedene
 * Zeiträume.
 */
export function fensterJeWoche(weeks: Week[], wi: number, radius = LOAD_RADIUS): (Week | undefined)[] {
  return Array.from({ length: radius * 2 + 1 }, (_, i) => wocheBeiVersatz(weeks, wi, i - radius))
}

/**
 * Die Wochen des Auslastungs-Fensters, über die „Automatisch" die Last zählt.
 *
 * Fehlende Wochen fallen weg; das Fenster ist dann kleiner als `LOAD_WEEKS`.
 * Das ist die richtige Auskunft: eine Woche, die es nicht gibt, trägt nichts
 * bei — weder Last noch Gelegenheit.
 */
export function lastFenster(weeks: Week[], wi: number, radius = LOAD_RADIUS): Week[] {
  return fensterJeWoche(weeks, wi, radius).filter((week): week is Week => week !== undefined)
}

/**
 * Welche Last zählt: alle Aufgaben samt Hilfsdiensten (`workloadOf`) oder nur
 * die Programmpunkte (`partWorkload`). Für welchen Platz welche gilt, sagt die
 * Wahl (`lastArt` in `planung/waehler.ts`).
 */
export type LastArt = 'gesamt' | 'aufgaben'

/**
 * Die Last in einer Zusammenkunft des Fensters: die Zahl der Aufgaben — oder
 * `'aus'`, wenn die Zusammenkunft ausfällt. Dann zählt sie nicht, auch wenn
 * ihre Zuteilungen stehen geblieben sind (`partWorkload`).
 */
export type LastInZusammenkunft = number | 'aus'

/**
 * Die Last einer Person **je Zusammenkunft** des Fensters (`fensterJeWoche`):
 * je Woche, von der ältesten zur jüngsten, die Zusammenkünfte in der
 * Reihenfolge von `MEETING_TABS` (unter der Woche, Wochenende); die geplante
 * Woche steht in der Mitte. `null` heißt: Die Woche gibt es im Bestand nicht —
 * das Zuteilungs-Blatt zeigt sie anders als eine Woche ohne Aufgabe.
 *
 * Das Fenster kommt herein, statt hier gesucht zu werden: Es ist für alle
 * Kandidaten eines Platzes dasselbe, die Liste sucht es so nur einmal.
 * Zusammengezählt ist das die Last derselben Art über `lastFenster` — mit der
 * Art des Platzes also die Zahl, nach der „Automatisch" wählt.
 */
export function lastJeZusammenkunft(
  fenster: readonly (Week | undefined)[],
  person: Person,
  art: LastArt,
  services?: Service[],
): (readonly LastInZusammenkunft[] | null)[] {
  const grenze = dienstGrenze(services)
  return fenster.map((week) => {
    if (!week) return null
    return MEETING_TABS.map((tab): LastInZusammenkunft => {
      if (istAusgefallen(week, tab)) return 'aus'
      const meeting = week[tab]
      return aufgabenIn(meeting, person) + (art === 'gesamt' ? diensteIn(meeting, person, grenze) : 0)
    })
  })
}

/**
 * Kleiner, stabiler String-Hash für faire, deterministische Tie-Breaks.
 *
 * Die Nachmischung (Avalanche) ist entscheidend, nicht Zierrat: `h*31 + zeichen`
 * allein schreibt die zuletzt angehängten Zeichen nur in die niedrigsten Stellen.
 * Der Schlüssel „Name|Woche|Zusammenkunft" ergab damit Werte, die sich von Woche
 * zu Woche um 0,02 % des Wertebereichs unterschieden, während der Name die hohen
 * Bits bestimmte — die Reihenfolge bei Gleichstand war also in JEDER Woche
 * dieselbe feste Rangliste nach Namen. Wer darin hinten stand, kam nie dran,
 * solange irgendjemand anders dieselbe (meist: null) Last hatte. Der Mixer sorgt
 * dafür, dass jedes Eingabe-Bit alle Ausgabe-Bits erreicht, die Reihenfolge also
 * pro Woche wirklich wechselt.
 *
 * Steht hier und nicht in `planung/waehler.ts`, weil die Treffpunkt-Zuteilung
 * (`fs.ts`) dieselbe Fairness braucht und lange eine eigene, ungemischte Kopie
 * mitschleppte — also genau den Fehler, den dieser Kommentar beschreibt.
 */
export function tieHash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return h >>> 0
}
