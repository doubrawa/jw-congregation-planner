/**
 * Zusätzliche Klasse (jw.org, „Anweisungen für die Leben-und-Dienst-
 * Zusammenkunft", Absatz 27).
 *
 * Hat eine Versammlung viele Verkündiger, kann sie die Schulungsaufgaben
 * parallel in einem zweiten Raum durchführen, damit jeder öfter drankommt.
 * Die Teilnehmer gehen im Anschluss an „Nach geistigen Schätzen graben"
 * hinüber und kehren nach der letzten Schulungsaufgabe in den Hauptsaal
 * zurück. Betroffen sind damit genau die Schülerteile: die Bibellesung und
 * alles unter „Uns im Dienst verbessern".
 *
 * Für jede Zusätzliche Klasse soll ein befähigter Ratgeber zur Verfügung stehen
 * (Aufgabenbereich `ratgeber`) — einer je Zusammenkunft, nicht je Punkt.
 */

import { istMahlProgramm } from '../../supabase/functions/_shared/planung.ts'
import type { Meeting, PartItem, ProgramItem, SlotAssignment, Week } from './types'
import { auchBeiseite, hatAuxKlasse, isSong, programmPlaetze, raeume, slotsOf } from './helpers'
import { wocheDavor } from './meeting-dates'

/**
 * Bereiche der **Schulungsaufgaben** — dieselbe Menge macht einen Punkt zum
 * Schülerteil (S-89, Zusätzliche Klasse). Vom 4. bis 25.10.2026 stand sie im
 * geteilten Edge-Ordner, weil „Freie Plätze" Schulungsaufgaben aussparte; seit
 * dort nur noch Hilfsdienste angeboten werden, fragt sie nur der Client.
 */
const SCHUELER_BEREICHE: ReadonlySet<string> = new Set([
  'bibellesung',
  'schulung',
  'schulungPartner',
  'schulungVortrag',
])

/**
 * Ist das der Bereich eines Schülerteils (S-89-Zettel, Zusätzliche Klasse)?
 *
 * Über die Slot-Bereiche und nicht über den Titel: Titel kommen in der Sprache
 * der Versammlung aus dem Arbeitsheft, die Bereiche sind kanonisch. Der Vortrag
 * eines Schülers (`schulungVortrag`) hat seit dem 4.10.2026 einen eigenen.
 */
export function istSchuelerBereich(bereichsKey: string | null | undefined): boolean {
  return bereichsKey != null && SCHUELER_BEREICHE.has(bereichsKey)
}

/** Wird dieser Punkt in der Zusätzlichen Klasse wiederholt? */
export function istSchuelerteil(item: ProgramItem): boolean {
  if (isSong(item)) return false
  return item.names.some((s) => istSchuelerBereich(s.bereichsKey))
}

// Diese vier stehen in helpers.ts — `partWorkload` braucht sie dort, und
// helpers.ts darf dieses Modul nicht importieren (Zyklus). Hier weiter
// exportiert, weil sie fachlich zur Zusätzlichen Klasse gehören und alle
// Aufrufer sie von hier holen.
//
// `programmPlaetze` ging denselben Weg wie `hatAuxKlasse` vor ihm, und aus
// demselben Grund: `partWorkload` ist eine der Funktionen, die
// `alle-plaetze.test.ts` namentlich als Wiederholungstäter führt. Sie musste
// den Durchlauf erreichen können.
export { hatAuxKlasse, programmPlaetze, raeume, slotsOf }
export type { ProgrammPlatz } from './helpers'

/** Leerer Platz mit denselben Regeln wie sein Gegenstück im Hauptsaal. */
function leererPlatz(vorlage: SlotAssignment): SlotAssignment {
  const platz: SlotAssignment = { name: '' }
  if (vorlage.rolle !== undefined) platz.rolle = vorlage.rolle
  if (vorlage.bereichsKey !== undefined) platz.bereichsKey = vorlage.bereichsKey
  if (vorlage.male !== undefined) platz.male = vorlage.male
  return platz
}

/**
 * Plätze der Zusätzlichen Klasse an die des Hauptsaals angleichen.
 *
 * Nötig, weil sich die Zahl der Plätze eines Schülerteils ändern kann (ein
 * Gesprächspartner kommt dazu oder fällt weg). Bereits vergebene Namen bleiben
 * dabei stehen — es wird nur ergänzt und gekürzt, nie geleert.
 */
export function angleichen(item: PartItem): SlotAssignment[] {
  const vorhanden = item.aux ?? []
  return item.names.map((vorlage, i) => {
    const alt = vorhanden[i]
    if (!alt) return leererPlatz(vorlage)
    // Regeln folgen immer dem Hauptsaal; nur die Besetzung bleibt.
    const platz = leererPlatz(vorlage)
    platz.name = alt.name
    if (alt.pid !== undefined) platz.pid = alt.pid
    return platz
  })
}

/**
 * Wochen an den Versammlungsschalter angleichen: eingeschaltet bekommt jeder
 * Schülerteil der Zusammenkunft unter der Woche seine zweite Platzreihe und
 * jede Zusammenkunft ihren Ratgeber-Platz; ausgeschaltet fällt die Marke
 * wieder weg (siehe `hatAuxKlasse`).
 *
 * Die eingeteilten Namen der Klasse (`item.aux`) bleiben beim Ausschalten
 * stehen und sind beim Wiedereinschalten wieder da — wer versehentlich
 * abschaltet, verliert sonst die Planung mehrerer Wochen. Neu einzuteilen ist
 * dann nur der Ratgeber.
 */
export function syncAuxSlots(
  weeks: Week[],
  an: boolean,
  /** Erste Woche, für die der Schalter gilt (`wirktAb`) — die davor bleiben, wie sie stattfanden. */
  ab = '',
): Week[] {
  return auchBeiseite(weeks, (wochen) => (an ? einschalten(wochen, ab) : ausschalten(wochen, ab)))
}

/** Marke entfernen — ohne die Besetzung der Klasse anzutasten. */
function ausschalten(weeks: Week[], ab: string): Week[] {
  const betroffen = (w: Week) => hatAuxKlasse(w.mid) && !wocheDavor(w.start, ab)
  if (!weeks.some(betroffen)) return weeks
  return weeks.map((week) => {
    if (!betroffen(week)) return week
    const mid = { ...week.mid }
    delete mid.auxRatgeber
    return { ...week, mid }
  })
}

function einschalten(weeks: Week[], ab: string): Week[] {
  let geaendert = false
  const naechste = weeks.map((week) => {
    if (wocheDavor(week.start, ab)) return week
    const mid = week.mid
    // Das Gedächtnismahl an der Stelle der Zusammenkunft hat keine Klasse.
    if (istMahlProgramm(mid.sections)) return week
    let midGeaendert = false
    const sections = mid.sections.map((section) => {
      let sectionGeaendert = false
      const items = section.items.map((item) => {
        if (!istSchuelerteil(item)) return item
        const part = item as PartItem
        const neu = angleichen(part)
        if (gleich(part.aux, neu)) return item
        sectionGeaendert = true
        return { ...part, aux: neu }
      })
      if (!sectionGeaendert) return section
      midGeaendert = true
      return { ...section, items }
    })
    // Der Ratgeber-Platz muss ebenfalls in den Daten stehen, nicht nur beim
    // Anzeigen entstehen: sonst zählt ihn niemand als offen, die automatische
    // Zuteilung übergeht ihn und es geht keine Erinnerung hinaus.
    const brauchtRatgeber = !mid.auxRatgeber
    if (!midGeaendert && !brauchtRatgeber) return week
    geaendert = true
    const neuesMid = { ...mid, sections }
    if (brauchtRatgeber) neuesMid.auxRatgeber = ratgeberSlot(mid)
    return { ...week, mid: neuesMid }
  })
  return geaendert ? naechste : weeks
}

/** Zwei Platzreihen inhaltlich gleich? (Vermeidet unnötige Neuschreibungen.) */
function gleich(a: SlotAssignment[] | undefined, b: SlotAssignment[]): boolean {
  if (!a || a.length !== b.length) return false
  return a.every((s, i) => gleicherPlatz(s, b[i]))
}

/**
 * Feld für Feld, ohne die leeren — nicht über `JSON.stringify`: Das hängt an
 * der Reihenfolge der Schlüssel, und jsonb liefert `pid, male, name, …`,
 * während `angleichen` `name, …, pid` baut. Bis zum 16.10.2026 galt so eine
 * unveränderte geladene Woche als geändert (Review, Daten B7).
 */
function gleicherPlatz(x: SlotAssignment, y: SlotAssignment | undefined): boolean {
  if (!y) return false
  const felder = (s: SlotAssignment) => (Object.keys(s) as (keyof SlotAssignment)[]).filter((k) => s[k] !== undefined)
  const fx = felder(x)
  return fx.length === felder(y).length && fx.every((k) => x[k] === y[k])
}

/**
 * Rollenbezeichnung des Ratgebers — kanonisch deutsch wie alle Rollen in den
 * Wochendaten (Vorsitz, Gebet, Leser …); übersetzt wird erst bei der Anzeige.
 */
export const RATGEBER_ROLLE = 'Ratgeber'

/** Ratgeber-Platz einer Zusammenkunft (immer vorhanden, ggf. offen). */
export function ratgeberSlot(meeting: Meeting): SlotAssignment {
  return (
    meeting.auxRatgeber ?? { name: '', rolle: RATGEBER_ROLLE, bereichsKey: 'ratgeber', male: true }
  )
}
