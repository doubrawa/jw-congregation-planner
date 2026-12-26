/**
 * Die Auto-Zuteilung: „Automatisch" für eine Zusammenkunft in fünf Schritten,
 * die Rangfolge für das Zuteilen-Blatt und der feste Studienleiter einer neu
 * geholten Woche. Zurücknehmen: `auto-zurueck.ts`.
 */

import { buildAbsences, istAbwesend, KEINE_ABWESENHEIT, type AbsenceSet } from '../absence'
import { hindernisse, KEINE_EINSCHRAENKUNGEN } from '../einschraenkungen'
import { allePlaetze, leerVorOrt, platzDerAuswahl, platzKey } from '../plaetze'
import { programmPlaetze, ratgeberSlot, slotsOf } from '../aux-class'
import {
  displayName,
  gehoertZu,
  isGuestRole,
  klonWoche,
  isSong,
  istArt,
  istAusgefallen,
  MEETING_TABS,
  idAufloeser,
  serviceQualKey,
} from '../helpers'
import { istVorbei, meetingDateMs } from '../meeting-dates'
import { schlussgebetVorOrt } from '../../../supabase/functions/_shared/planung.ts'
import { reihumGeplant } from '../gedaechtnismahl'
import { festerWtLeiter, folgtDemVorsitzIn, istWtLeiter, vorsitzPlatz, wtLeiterPlaetze } from './vorsitz'
import { belegtePlaetze, eingeteilte, lastArt, ratgeberOpts, schuelerteilOpts, waehler, type ReinigungsDienst, type Waehler, type WahlOptionen } from './waehler'
import type { Abstaende, LastArt } from '../auslastung'
import type {
  Absence,
  Einschraenkungen,
  Group,
  Meeting,
  MeetingKey,
  MeetingTimes,
  MeetingSlotSelection,
  Person,
  Section,
  Service,
  SlotAssignment,
  Week,
} from '../types'

/*
 * Zuteilungslogik — Kernregeln aus dem Design-Handoff ("Interaktionen &
 * Verhalten"): nur Qualifizierte, Abwesende blockiert, Einschränkungen
 * eingehalten (`einschraenkungen.ts`), Auslastung über alle geladenen Wochen,
 * Auto-Zuteilung wählt geringste Auslastung, Reinigung
 * rotiert über die Predigtdienstgruppen, die reinigen (`reinigungsBesetzung`),
 * Gastredner-Slots werden übersprungen.
 *
 * Alle Funktionen sind pur (Eingaben bleiben unverändert) — geeignet für
 * den Reducer und später direkt testbar.
 */

/*
 * Rollen, die die Auto-Zuteilung nicht besetzt (kommen von außen).
 *
 * Das Vokabular selbst steht in `helpers.ts` — dort, wo `gehoertZu` entscheidet,
 * wem eine Zuteilung gehört, und wo es deshalb gebraucht wird (`helpers.ts` ist
 * die untere Schicht und darf nicht auf `planung/` zugreifen). Gefragt wird
 * über `isGuestRole` — eine zweite Abschrift des Ausdrucks wäre eine zweite
 * Gelegenheit, das Vokabular zu ändern und hier zu vergessen.
 */

export interface AutoAssignResult {
  weeks: Week[]
  count: number // Anzahl vergebener Zuteilungen
  newly: string[] // neu vergebene Personennamen (Mitteilungstexte, Tests)
  /**
   * Die Plätze, für die sich niemand fand (`task_key`), in der Folge des Plans.
   * Ohne die, die sie gar nicht besetzt: Gastredner, das Schlussgebet am
   * Wochenende, was dem noch offenen Vorsitz folgt. Was einem abwesenden
   * Vorsitz folgt, steht darin.
   */
  offen: string[]
}

/** Umfang der Auto-Zuteilung: nur Programmpunkte, nur Hilfsdienste, oder beides. */
export type AssignScope = 'all' | 'parts' | 'helpers'

/**
 * Worauf „Automatisch" wirkt (Entwurf `GAutomatisch`):
 * auf die gezeigte Zusammenkunft (`tag`) oder auf beide der Woche (`woche`).
 */
export type Umfang = 'tag' | 'woche'

/**
 * **Die Zusammenkünfte eines Umfangs** — die gezeigte oder beide der Woche,
 * soweit dort reihum zugeteilt wird (`reihumGeplant`). Von der ganzen Woche
 * zählt nur, was noch nicht vorbei ist: Eine Zuteilung im Nachhinein zählte in
 * Last und Auswertung, als hätte sie stattgefunden. Wer den gewesenen Tag
 * selbst wählt, trägt ihn nach.
 * Das Blatt zählt und der Reducer wirkt über dieselbe Liste — sonst versprächen
 * die Zahlen etwas, das der Knopf nicht tut.
 */
export function tabsImUmfang(
  week: Week | undefined,
  gezeigt: MeetingKey,
  umfang: Umfang,
  zeiten: MeetingTimes,
  heute = new Date(),
): MeetingKey[] {
  if (!week) return []
  const tabs = umfang === 'tag' ? [gezeigt] : MEETING_TABS.filter((tab) => !istVorbei(meetingDateMs(week, tab, zeiten), heute))
  return tabs.filter((tab) => reihumGeplant(week, tab))
}

/**
 * 1) Den Wachtturm-Studium-Leiter zuerst reservieren, damit ihn kein anderer
 *    Platz wegnimmt.
 *
 * Für jeden der fünf Schritte gilt: Findet sich niemand, bleibt der Platz offen
 * und wird gemeldet (`offenLassen`).
 */
function wtLeiterZuerst(meeting: Meeting, w: Waehler): void {
  for (const slot of wtLeiterPlaetze(meeting)) {
    if (slot.name) continue
    const person = w.pickConductor()
    if (person) w.vergeben('part', person, slot)
    else w.offenLassen(slot)
  }
}

/**
 * 2) Die übrigen Programmpunkte — beide Räume in derselben Schleife: Ihre
 *    Plätze sind gleichwertige Aufgaben und teilen sich die Sperrliste mit dem
 *    Hauptsaal; niemand kann zur selben Zeit in beiden Räumen sein.
 *
 * Was dem Vorsitz folgt, bleibt aus und wird in Schritt 4 an ihn gekoppelt.
 * Den Leiter des Wachtturm-Studiums hat Schritt 1 schon versucht, mit
 * denselben Bewerbern; fände er niemanden, zählte er hier sonst ein zweites
 * Mal als offen.
 */
function programmpunkteBesetzen(meeting: Meeting, w: Waehler, persons: Person[]): void {
  for (const { slot, section, item, aux } of programmPlaetze(meeting)) {
    if (slot.name || isGuestRole(slot.rolle)) continue
    if (folgtDemVorsitzIn(meeting, section, slot) || istWtLeiter(section, slot)) continue
    if (schlussgebetVorOrt(meeting.sections, section, slot)) continue
    // Schülerteile (gold): Geschlecht/Partner/Verteilung berücksichtigen.
    const person = w.pick('part', slot.bereichsKey, schuelerteilOpts(item, slot, aux, persons))
    if (person) w.vergeben('part', person, slot)
    else w.offenLassen(slot)
  }
}

/**
 * 3) Der Ratgeber der Zusätzlichen Klasse — eigener Bereich, eine Person je
 *    Zusammenkunft, und nur, wenn die Woche überhaupt eine Klasse hat.
 */
function ratgeberBesetzen(meeting: Meeting, w: Waehler): void {
  const ratgeber = meeting.auxRatgeber
  if (!ratgeber || ratgeber.name) return
  const person = w.pick('part', 'ratgeber', ratgeberOpts(ratgeber))
  if (person) w.vergeben('part', person, ratgeber)
  else w.offenLassen(ratgeber)
}

/**
 * 4) Der Vorsitz betet zu Beginn (Standard, von Hand änderbar), liest am
 *    Wochenende den Wachtturm und hält, wo das Arbeitsheft es so nennt,
 *    den „Vortrag des Vorsitzenden" — die einzigen erlaubten Doppel-Aufgaben.
 *    Gekoppelt wird nur, was noch offen ist. Seine Last wächst damit nicht:
 *    Was dem Vorsitz folgt, ist mit ihm eine Aufgabe (`aufgabenIn`).
 *    Ist der Vorsitzende abwesend, bleiben diese Plätze offen und werden
 *    gemeldet — ein anderer Vorsitz bekommt sie dann.
 *
 * Welche Plätze das sind, sagt `folgtDemVorsitzIn` — geteilt mit `bedarf`, dem
 * Angebot freier Plätze und `assignmentsInMeeting`. Schritt 2 wählt für sie
 * niemanden: Die gemeinsame Sperrliste setzte dort sonst einen **anderen**
 * Bruder hin, als hielte ein zweiter Vorsitzender den Vortrag (Arbeitsheft ab
 * Januar 2027, `ministryNames` im Import) — und mit nur einem, der den Vorsitz
 * kann, bliebe er offen.
 */
function anVorsitzKoppeln(meeting: Meeting, w: Waehler, persons: Person[]): void {
  const vorsitzSlot = vorsitzPlatz(meeting)
  if (!vorsitzSlot?.name) return
  const vorsitz = persons.find((p) => p.id === w.werIst(vorsitzSlot))
  // Id vor Name: Trägt der Vorsitz nur einen Namen (Altbestand), bekommt der
  // gekoppelte Platz trotzdem die Id der Person dahinter.
  const pid = vorsitzSlot.pid ?? vorsitz?.id
  const fehlt = pid !== undefined && w.abwesend(pid)
  for (const { slot, section } of programmPlaetze(meeting)) {
    if (slot === vorsitzSlot || slot.name || !folgtDemVorsitzIn(meeting, section, slot)) continue
    if (fehlt) {
      w.offenLassen(slot)
      continue
    }
    slot.name = vorsitzSlot.name
    if (pid) slot.pid = pid // dieselbe Person
    w.mitzaehlen()
  }
}

/**
 * 5) Die Hilfsdienste — zuletzt, damit Helfer und Aufgaben sich über die
 *    Sperrliste gegenseitig ausschließen; ausgewählt wird nach Gesamtlast.
 */
function hilfsdiensteBesetzen(meeting: Meeting, services: Service[], w: Waehler): void {
  for (const svc of services) {
    const arr = meeting.helpers[svc.key] ?? []
    const gruppen = svc.groups ? w.reinigung(belegtePlaetze(meeting, svc)) : []
    for (let pos = 0; pos < svc.count; pos++) {
      if (arr[pos]?.name) continue
      while (arr.length <= pos) arr.push({ name: '' })
      // Auch eine Lücke in der Reihe bekommt einen Platz — sonst bliebe sie
      // `undefined` und die Zuteilung liefe ins Leere.
      const platz = arr[pos] ?? { name: '' }
      arr[pos] = platz
      if (svc.groups) {
        // Die Reinigung geht an eine Gruppe, an keine Person — daher keine pid.
        // Bleibt für den Platz keine Gruppe (alle aus der Reinigung genommen
        // oder weniger Gruppen als Plätze), bleibt er offen.
        const gruppe = gruppen[pos]
        if (!gruppe) {
          w.offenLassen(platz)
          continue
        }
        platz.name = gruppe
        delete platz.pid
        w.mitzaehlen()
        continue
      }
      const person = w.pick('helper', serviceQualKey(svc.key))
      if (person) w.vergeben('helper', person, platz)
      else w.offenLassen(platz)
    }
    meeting.helpers[svc.key] = arr
  }
}

/**
 * Auto-Zuteilung für eine Woche+Meeting. Regeln (siehe README/Design):
 *  - Kandidaten: qualifiziert, in dieser Woche anwesend, ohne Einschränkung,
 *    die dagegen spricht, noch nicht in diesem Meeting eingeteilt. Niemand
 *    bekommt Hilfsdienst UND Programmpunkt am selben Tag (gemeinsame
 *    Sperrliste; Ausnahme: was dem Vorsitz folgt).
 *  - Ausgeglichene Verteilung über zwei mitlaufende „Strichlisten“ innerhalb
 *    eines gleitenden Fensters (±LOAD_RADIUS Wochen um die geplante Woche):
 *      • Aufgaben (Programmpunkte) werden nach der reinen **Aufgaben**-Last
 *        verteilt — unabhängig von Hilfsdiensten, damit sie regelmäßig bleiben.
 *      • Hilfsdienste nach der **Gesamt**-Last — wer viele Aufgaben hat, bekommt
 *        weniger Hilfsdienste (aber nicht umgekehrt).
 *    Bei Gleichstand fairer, deterministischer Tie-Break.
 *  - Vorsitz betet zu Beginn: Anfangsgebet wird als Standard an die
 *    Vorsitz-Person gekoppelt, ebenso, was ihm sonst folgt (Schritt 4 — die
 *    einzigen erlaubten Doppel-Aufgaben).
 *  - Fester Wachtturm-Studium-Leiter (bzw. Vertreter bei Abwesenheit) wird
 *    zuerst reserviert, damit ihn kein anderer Slot „wegnimmt“.
 *  - Nicht besetzbare Slots bleiben offen (kein Kandidat verfügbar).
 *
 * Die Reihenfolge der fünf Schritte ist bedeutungstragend: Jeder verkleinert
 * das Feld für den nächsten.
 */
export function autoAssignMeeting(
  weeks: Week[],
  weekIndex: number,
  tab: MeetingKey,
  persons: Person[],
  services: Service[],
  groups: Group[] = [],
  scope: AssignScope = 'all',
  abwesend: AbsenceSet = KEINE_ABWESENHEIT,
  einschraenkungen: Einschraenkungen = KEINE_EINSCHRAENKUNGEN,
): AutoAssignResult {
  const next = klonWoche(weeks, weekIndex)
  const week = next?.[weekIndex]
  // Entfällt die Zusammenkunft, gibt es nichts zu besetzen. Ohne diese
  // Zeile verteilte „Automatisch zuteilen" Aufgaben für einen Abend, an dem
  // niemand zusammenkommt — und benachteiligte die Gewählten anschließend bei
  // der nächsten echten Zusammenkunft, weil sie als ausgelastet gälten.
  // Ebenso wenig am Gedächtnismahl: Es wird von Hand geplant.
  if (!next || !week || !reihumGeplant(week, tab)) return { weeks, count: 0, newly: [], offen: [] }
  const meeting = week[tab]

  const w = waehler(weeks, weekIndex, tab, meeting, persons, services, groups, abwesend, einschraenkungen)

  // Umfang: Programmpunkte (Aufgaben) und/oder Hilfsdienste getrennt zuteilbar.
  if (scope !== 'helpers') {
    wtLeiterZuerst(meeting, w)
    programmpunkteBesetzen(meeting, w, persons)
    ratgeberBesetzen(meeting, w)
    anVorsitzKoppeln(meeting, w, persons)
  }
  if (scope !== 'parts') hilfsdiensteBesetzen(meeting, services, w)

  const offen = [...allePlaetze(meeting, services)]
    .filter((platz) => platz.slot && w.ergebnis.offen.has(platz.slot))
    .map((platz) => platzKey(platz, week.start, tab))
  const { count, newly } = w.ergebnis
  // Nichts besetzt: dieselben Wochen — sonst schriebe `persist.ts` sie, ohne
  // dass sich etwas geändert hat.
  return { weeks: count > 0 ? next : weeks, count, newly, offen }
}

/** Nach welchen Regeln ein Platz besetzt wird: als Programmpunkt oder Hilfsdienst, in welchem Bereich, mit welchen Zusätzen. */
interface PlatzWahl {
  kind: 'part' | 'helper'
  priv: string | null | undefined
  opts: WahlOptionen
  /** Bei einem Programmpunkt der Platz selbst, mit seinem Abschnitt — wenn es ihn (noch) gibt. */
  programm?: { section: Section; slot: SlotAssignment }
}

/**
 * Die Regeln für den ausgewählten Platz — dieselben, mit denen die fünf Schritte
 * oben ihn besetzen. Auch für Plätze, die sie auslassen: Dort ordnet das
 * Zuteilen-Blatt danach. Die Dienste am Gedächtnismahl stehen im Programm, sind
 * aber Hilfsdienste.
 */
function wahlFuer(meeting: Meeting, sel: MeetingSlotSelection, persons: Person[]): PlatzWahl {
  if (sel.kind === 'ratgeber') return { kind: 'part', priv: 'ratgeber', opts: ratgeberOpts(ratgeberSlot(meeting)) }
  if (sel.kind === 'helper') return { kind: 'helper', priv: serviceQualKey(sel.svc), opts: {} }
  const section = meeting.sections[sel.si]
  const item = section?.items[sel.ii]
  const slot = item && !isSong(item) ? slotsOf(item, sel.aux === true)[sel.ni] : undefined
  if (!section || !item || isSong(item) || !slot) return { kind: 'part', priv: sel.priv, opts: {} }
  const programm = { section, slot }
  if (istArt(section, 'mahldienste')) return { kind: 'helper', priv: slot.bereichsKey, opts: {}, programm }
  return { kind: 'part', priv: slot.bereichsKey, opts: schuelerteilOpts(item, slot, sel.aux === true, persons), programm }
}

/** Wie gut die Personen auf einen Platz passen — die Ordnung im Zuteilen-Blatt. */
export interface PlatzRang {
  /** Wen „Automatisch" hier nähme, die Beste zuerst — leer, wo sie nicht wählt (`wieAutomatisch`). */
  rangfolge: Person[]
  /**
   * Dasselbe Maß für alle anderen, die zur Wahl stehen (`Waehler.vergleich`). Beim
   * Leiter des Wachtturm-Studiums gehen der feste Leiter und sein Vertreter vor,
   * in dieser Folge — so nähme die Automatik einen nach dem anderen.
   */
  vergleich: (a: Person, b: Person) => number
  /** Wann jede Person rund um diese Woche dran ist, in dem, was an diesem Platz zählt (`Waehler.abstaende`). */
  abstaende: ReadonlyMap<string, Abstaende>
  /** Wer hier nur letzte Wahl ist, weil seine Gruppe an dem Tag reinigt — an einem Hilfsdienst. */
  reinigungsAufseher: ReadonlyMap<string, ReinigungsDienst>
}

/**
 * **Die Ordnung an einem Platz** — für jeden, auch wo die Automatik nicht wählt:
 * Dort ist `rangfolge` leer, und der Vergleich ordnet alle. Alphabetisch stünde
 * am Redner-Platz jemand mit vier Aufgaben über einem ohne.
 */
export function platzRang(
  weeks: Week[],
  sel: MeetingSlotSelection,
  persons: Person[],
  services: Service[],
  groups: Group[],
  abwesend: AbsenceSet,
  einschraenkungen: Einschraenkungen,
): PlatzRang {
  const week = weeks[sel.wi]
  const meeting = week?.[sel.tab]
  if (!meeting) return { rangfolge: [], vergleich: () => 0, abstaende: new Map(), reinigungsAufseher: new Map() }
  const hier = platzDerAuswahl(meeting, services, sel)?.slot
  const w = waehler(weeks, sel.wi, sel.tab, meeting, persons, services, groups, abwesend, einschraenkungen, hier)
  const wahl = wahlFuer(meeting, sel, persons)
  const { kind, priv, opts, programm } = wahl
  const vergleich = w.vergleich(kind, priv, opts)
  const festeRolle = (p: Person): number => (p.priv.wtLeiter ? 0 : p.priv.wtVertreter ? 1 : 2)
  return {
    // Fällt die Zusammenkunft aus oder ist es das Gedächtnismahl, wählt die Automatik nicht.
    rangfolge: reihumGeplant(week, sel.tab) ? wieAutomatisch(w, meeting, sel, wahl, persons, services) : [],
    vergleich: programm && istWtLeiter(programm.section, programm.slot)
      ? (a, b) => festeRolle(a) - festeRolle(b) || vergleich(a, b)
      : vergleich,
    abstaende: w.abstaende(kind, priv, opts),
    reinigungsAufseher: kind === 'helper' ? w.reinigungsAufseher : new Map(),
  }
}

/**
 * **In welcher Reihenfolge „Automatisch" für diesen einen Platz wählen würde**
 * — die erste Person ist der „Vorschlag" im Zuteilen-Blatt, die übrigen
 * stehen in derselben Ordnung darunter. Derselbe Wähler und
 * dieselben Regeln je Platz wie in `autoAssignMeeting` (fester Studienleiter,
 * Schülerteile, Ratgeber, Hilfsdienste nach Gesamtlast, Einschränkungen) —
 * sonst schlüge das Blatt jemand anderen vor, als der Knopf „Automatisch" nähme.
 *
 * Leer, wo die Automatik nicht wählt — Gastredner und Kreisaufseher, die
 * Reinigung (sie rotiert über die Gruppen), das Schlussgebet am Wochenende.
 * Was dem Vorsitz folgt (Anfangsgebet, am Wochenende das Lesen, Vortrag des
 * Vorsitzenden, `folgtDemVorsitzIn`), bekommt der Vorsitzende, wie in
 * Schritt 4 — leer, solange der Vorsitz leer oder der Vorsitzende abwesend ist. Wer in dieser
 * Zusammenkunft schon eingeteilt ist, auch auf diesem Platz, steht nicht
 * darin: Gefragt ist, wer käme.
 */
function wieAutomatisch(
  w: Waehler,
  meeting: Meeting,
  sel: MeetingSlotSelection,
  { kind, priv, opts, programm }: PlatzWahl,
  persons: Person[],
  services: Service[],
): Person[] {
  if (sel.kind === 'ratgeber') return w.rangfolge(kind, priv, opts)
  if (sel.kind === 'helper') {
    const svc = services.find((s) => s.key === sel.svc)
    return svc && !svc.groups ? w.rangfolge(kind, priv, opts) : []
  }
  if (!programm) return []
  const { section, slot } = programm
  if (isGuestRole(slot.rolle)) return []
  // Das Schlussgebet am Wochenende besetzt die Automatik nicht, also schlägt das Blatt niemanden vor.
  if (schlussgebetVorOrt(meeting.sections, section, slot)) return []
  if (folgtDemVorsitzIn(meeting, section, slot)) {
    // Was dem Vorsitz folgt, schlägt die App dem Vorsitzenden vor — sonst
    // schlüge sie niemanden vor und listete ihn als „heute schon dran".
    const vorsitz = vorsitzPlatz(meeting)
    const er = vorsitz?.name ? persons.find((p) => gehoertZu(vorsitz, p)) : undefined
    return er && !w.abwesend(er.id) ? [er] : []
  }
  if (istWtLeiter(section, slot)) return w.rangfolgeLeiter()
  return w.rangfolge(kind, priv, opts)
}

/**
 * **Welche Last für diesen Platz zählt** — die, nach der `platzRang` ihn
 * besetzt (`lastArt`): bei Hilfsdiensten und Gesprächsteilen alle Aufgaben,
 * bei allen übrigen Programmpunkten nur die Programmpunkte. Die Dienste am
 * Gedächtnismahl zählen wie die Hilfsdienste, die sie sind. Danach zählt das
 * Zuteilungs-Blatt seine Punkte, damit sie die Reihenfolge erklären. Plätze,
 * die die Automatik nicht wählt (Gastredner, was dem Vorsitz folgt), sind
 * Programmpunkte wie andere und zählen ebenso.
 */
export function lastArtFuer(weeks: Week[], sel: MeetingSlotSelection, persons: Person[]): LastArt {
  const meeting = weeks[sel.wi]?.[sel.tab]
  if (!meeting) return lastArt(sel.kind === 'helper' ? 'helper' : 'part')
  const { kind, opts } = wahlFuer(meeting, sel, persons)
  return lastArt(kind, opts)
}

/**
 * **Der feste Studienleiter in einer neuen Woche** (Wunsch des Betreibers):
 * Den Leiter-Platz des Wachtturm-Studiums bekommt schon beim Holen der feste
 * Leiter — ist er an dem Tag abwesend, in der Zusammenkunft schon eingeteilt
 * (hält er etwa den öffentlichen Vortrag) oder steht eine Einschränkung
 * dagegen, sein Vertreter. Danach ist es eine Zuteilung wie jede andere.
 *
 * Besetzt wird nur ein leerer Platz und nicht in einer gestrichenen
 * Zusammenkunft. Kann keiner von beiden, bleibt der Platz offen: Wer ihn dann
 * bekommt, entscheidet die Auslastung, und die gehört der Automatik.
 *
 * Eine Abwesenheit, die erst nach dem Holen hinzukommt, ändert den Plan nicht
 * von selbst: Die Planung zeigt den Konflikt, und der Vorschlag im
 * Zuteilen-Blatt nennt den Vertreter.
 *
 * Aufgerufen über `neueWocheEinordnen` (der Knopf in der App, das Skript
 * `wochen-importieren.mjs`) und vom Wochenplan-Import aus New World Scheduler:
 * NWS führt den Studienleiter als Einstellung der Versammlung, nicht je Woche.
 * Dieser Import nennt keine `einschraenkungen` — er holt nach, wer dort leitet.
 *
 * `eingetragen` nennt, wer einen Platz bekam; ist es leer, ist `week` die
 * Eingabe selbst.
 */
export function festenWtLeiterEintragen(
  week: Week,
  persons: readonly Person[],
  absences: readonly Absence[],
  zeiten: MeetingTimes,
  einschraenkungen: Einschraenkungen = KEINE_EINSCHRAENKUNGEN,
): { week: Week; eingetragen: Person[] } {
  const kopie = klonWoche([week], 0)?.[0]
  if (!kopie) return { week, eingetragen: [] }
  const abwesend = buildAbsences(absences, [kopie], zeiten)
  const werIst = idAufloeser(persons)
  const eingetragen: Person[] = []
  for (const tab of MEETING_TABS) {
    if (istAusgefallen(kopie, tab)) continue
    const meeting = kopie[tab]
    const eingeteilt = eingeteilte(meeting, werIst)
    for (const slot of wtLeiterPlaetze(meeting)) {
      if (slot.name) continue
      const leiter = festerWtLeiter(
        persons,
        (p) =>
          !istAbwesend(abwesend, p.id, 0, tab) &&
          !eingeteilt.has(p.id) &&
          hindernisse(einschraenkungen, p.id, kopie.start, { tab, eingeteilt }).length === 0,
      )
      if (!leiter) continue
      slot.name = displayName(leiter)
      slot.pid = leiter.id
      eingeteilt.add(leiter.id)
      eingetragen.push(leiter)
    }
  }
  return eingetragen.length ? { week: kopie, eingetragen } : { week, eingetragen }
}

/**
 * **Was „Automatisch" vorfindet** (Entwurf `GAutomatisch`): die besetzten
 * und alle Plätze eines Bereichs, gezählt, wie die Auto-Zuteilung sie sieht —
 * ohne die Plätze externer Redner (Gastredner, Kreisaufseher), die sie nicht
 * besetzt.
 */
export function zuteilbarePlaetze(
  meeting: Meeting,
  services: readonly Service[],
  bereich: Exclude<AssignScope, 'all'>,
): { besetzt: number; gesamt: number } {
  let besetzt = 0
  let gesamt = 0
  for (const platz of allePlaetze(meeting, services)) {
    if ((platz.art === 'helper') !== (bereich === 'helpers')) continue
    if (platz.art !== 'helper' && isGuestRole(platz.slot.rolle)) continue
    if (leerVorOrt(meeting, platz)) continue
    gesamt++
    if (platz.slot?.name) besetzt++
  }
  return { besetzt, gesamt }
}
