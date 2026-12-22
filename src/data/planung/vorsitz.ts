/**
 * Der Vorsitz und was ihm folgt: sein Platz in der Eröffnung, die Plätze, die
 * an ihn gekoppelt sind, und der Leiter des Wachtturm-Studiums samt Vertreter.
 */

import { slotsOf } from '../aux-class'
import { dieselbePerson, gehoertZu, istArt, isSong } from '../helpers'
import { folgtDemVorsitz } from '../../../supabase/functions/_shared/planung.ts'
import type { Meeting, Person, Section, SlotAssignment, SlotSelection } from '../types'

/** Der Leiter des Wachtturm-Studiums — ihn besetzt Schritt 1 (`wtLeiterZuerst`). */
export function istWtLeiter(section: Section, slot: SlotAssignment): boolean {
  return istArt(section, 'wtStudium') && slot.rolle === 'Leiter'
}

/** Die Leiter-Plätze des Wachtturm-Studiums. Nur das Wochenende hat den Abschnitt. */
export function* wtLeiterPlaetze(meeting: Meeting): Generator<SlotAssignment> {
  for (const section of meeting.sections) {
    for (const item of section.items) {
      if (isSong(item)) continue
      for (const slot of item.names) if (istWtLeiter(section, slot)) yield slot
    }
  }
}

/**
 * **Folgt dieser Platz dem Vorsitz — in dieser Zusammenkunft?** Wie
 * `folgtDemVorsitz`, nur liest der Vorsitzende nicht, wenn er das
 * Wachtturm-Studium selbst leitet (von Hand so eingetragen, oder er ist der
 * feste Leiter) — niemand leitet und liest zugleich. Dann ist der Leser ein
 * Platz wie jeder andere: Schritt 2 besetzt ihn, der Bedarf zählt ihn, das
 * Zuteilen-Blatt schlägt vor wie sonst.
 *
 * Die eine Stelle für alle, die die Zusammenkunft kennen — Automatik, Blatt,
 * `bedarf`, Auswertung. Stünde der Sonderfall nur bei Automatik und
 * Vorschlag, kennten Bedarf und „heute schon dran" ihn nicht.
 */
export function folgtDemVorsitzIn(meeting: Meeting, section: Section, slot: SlotAssignment | undefined): boolean {
  if (!folgtDemVorsitz(section, slot)) return false
  if (!istArt(section, 'wtStudium')) return true
  const vorsitz = vorsitzPlatz(meeting)
  return !vorsitz?.name || ![...wtLeiterPlaetze(meeting)].some((leiter) => dieselbePerson(leiter, vorsitz))
}

/**
 * **Wer das Wachtturm-Studium leitet, wenn es nach den festen Rollen geht**
 * (Personen › Aufgabenbereiche › Feste Rollen): der feste Leiter, sonst sein
 * Vertreter — jeder nur, wenn `frei` ihn lässt. Niemand, wenn es keiner von
 * beiden sein kann; dann wählt die Automatik unter allen, die das Studium
 * leiten dürfen.
 *
 * Die eine Stelle für die Automatik (`rangfolgeLeiter`, damit auch für den
 * Vorschlag im Zuteilen-Blatt) und für die frisch geholte Woche
 * (`festenWtLeiterEintragen`). Stünde die Regel zweimal da, käme beim Holen
 * ein anderer in die Woche, als „Automatisch" nähme.
 */
export function festerWtLeiter(persons: readonly Person[], frei: (p: Person) => boolean): Person | undefined {
  const mit = (rolle: 'wtLeiter' | 'wtVertreter'): Person | undefined => persons.find((p) => p.priv[rolle] && frei(p))
  return mit('wtLeiter') ?? mit('wtVertreter')
}

/** Der Programmplatz, den eine Auswahl meint, mit seinem Abschnitt — `undefined` bei jeder anderen Auswahl. */
function programmplatzDerAuswahl(
  meeting: Meeting,
  sel: SlotSelection | undefined,
): { section: Section; slot: SlotAssignment | undefined } | undefined {
  if (sel?.kind !== 'part') return undefined
  const section = meeting.sections[sel.si]
  const item = section?.items[sel.ii]
  if (!section || !item || isSong(item)) return undefined
  return { section, slot: slotsOf(item, sel.aux === true)[sel.ni] }
}

/**
 * **Wer nach fester Regel auf den ausgewählten Platz kommt**, gleich welche
 * Aufgabenbereiche er hat: der feste Leiter des Wachtturm-Studiums und sein
 * Vertreter (`festerWtLeiter`), und der Vorsitzende dort, wo der Platz ihm folgt
 * — Anfangsgebet, am Wochenende das Lesen, Vortrag des Vorsitzenden. So setzt
 * sie die Automatik; für `passtAufPlatz` passen sie dort deshalb wie jemand mit
 * dem Bereich.
 */
export function nachFesterRegel(meeting: Meeting, sel: SlotSelection): (p: Person) => boolean {
  const auswahl = programmplatzDerAuswahl(meeting, sel)
  if (!auswahl?.slot) return () => false
  const { section, slot } = auswahl
  if (istWtLeiter(section, slot)) return (p) => Boolean(p.priv.wtLeiter || p.priv.wtVertreter)
  const vorsitz = folgtDemVorsitzIn(meeting, section, slot) ? vorsitzPlatz(meeting) : undefined
  return (p) => gehoertZu(vorsitz, p)
}

/** Folgt der ausgewählte Platz dem Vorsitz (`folgtDemVorsitzIn`)? */
export function folgtAuswahlDemVorsitz(meeting: Meeting, sel: SlotSelection | undefined): boolean {
  const auswahl = programmplatzDerAuswahl(meeting, sel)
  return Boolean(auswahl && folgtDemVorsitzIn(meeting, auswahl.section, auswahl.slot))
}

/** Ist der ausgewählte Platz der Vorsitz selbst (`vorsitzPlatz`)? */
export function istAuswahlDerVorsitz(meeting: Meeting, sel: SlotSelection | undefined): boolean {
  const vorsitz = vorsitzPlatz(meeting)
  return Boolean(vorsitz && programmplatzDerAuswahl(meeting, sel)?.slot === vorsitz)
}

/** Der Platz des Vorsitzes in der Eröffnung — `undefined`, wo es keinen gibt. */
export function vorsitzPlatz(meeting: Meeting): SlotAssignment | undefined {
  const opening = meeting.sections.find((s) => istArt(s, 'eroeffnung'))
  return opening?.items.flatMap((i) => (isSong(i) ? [] : i.names)).find((s) => s.rolle === 'Vorsitz')
}
