/**
 * **Alle Plätze einer Zusammenkunft — ein Durchlauf für alle, die ihn brauchen.**
 *
 * Eine Zuteilung kann an vier Orten stehen:
 *
 *   1. `item.names`          — Hauptsaal
 *   2. `item.aux`            — Zusätzliche Klasse (S-38, Absatz 27)
 *   3. `meeting.auxRatgeber` — Ratgeber der Klasse, einer je Zusammenkunft
 *   4. `meeting.helpers`     — Hilfsdienste
 *
 * Der Hauptsaal war zuerst da; die drei anderen kamen später dazu, und seither
 * ist derselbe Fehler immer wieder passiert: eine Funktion wurde erweitert, die
 * nächste nicht. `partWorkload` zählte die halbe Klasse nicht mit,
 * `mapPersonSlots` benannte sie nicht um (T38), die `used`-Menge der
 * Auto-Zuteilung übersah sie, `pidsNachtragen` gab ihr die Person-Id nie
 * zurück. Jedes Mal war die Wirkung still: Der Platz zählte nirgends, und
 * niemand sah es — die Klasse steht in der Ansicht **neben** dem Hauptsaal,
 * nicht darin.
 *
 * `programmPlaetze` (helpers.ts) hat davon die ersten beiden Sorten
 * zusammengefasst. Die Aufzählung blieb trotzdem an vierzehn Stellen stehen,
 * weil jede den Ratgeber und die Hilfsdienste selbst dazuschrieb —
 * `alle-plaetze.test.ts` war das Gegenmittel, nicht die Lösung: Die Probe
 * **entdeckt** eine vergessene Sorte, sie **verhindert** sie nicht.
 *
 * Hier steht der ganze Durchlauf. Eine fünfte Platzsorte ist damit eine
 * Änderung an einer Funktion statt an vierzehn.
 *
 * **Zwei Fragen, zwei Durchläufe.** `allePlaetze` beantwortet „welche Plätze
 * gibt es laut Einrichtung?" — Hilfsdienste bis `svc.count`. Wer statt dessen
 * wissen will, was in den Daten **steht** (auch über die eingestellte Platzzahl
 * hinaus, etwa weil der Planer sie später verkleinert hat), nimmt
 * `gespeicherteHelfer`. Das ist ein echter Unterschied und kein Versehen:
 * Namen hinter der Grenze bleiben absichtlich stehen.
 */

import {
  isGuestRole,
  isSong,
  isSpeakerRole,
  programmPlaetze,
  raeume,
  rolleMitHerkunft,
  serviceQualKey,
  slotsOf,
  type ProgrammPlatz,
} from './helpers'
import {
  helferKey,
  punktKey,
  ratgeberKey,
} from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { istMahlProgramm, schlussgebetVorOrt } from '../../supabase/functions/_shared/planung.ts'
import type { Meeting, MeetingKey, MeetingSlotSelection, Service, SlotAssignment } from './types'

export { isSong, programmPlaetze, raeume, slotsOf }
export type { ProgrammPlatz }

/**
 * Ein besetzbarer Platz mit allem, was ihn adressiert.
 *
 * `art` unterscheidet die drei Bauformen; bei `'programm'` sagt `aux`, in
 * welchem der beiden Räume der Platz liegt.
 */
export type Platz =
  | ({ art: 'programm' } & ProgrammPlatz)
  | { art: 'ratgeber'; slot: SlotAssignment }
  | {
      art: 'helper'
      /** Leer, solange niemand eingeteilt ist — der Platz gibt es trotzdem. */
      slot: SlotAssignment | undefined
      svc: Service
      pos: number
    }

/**
 * Die Plätze der **Programmseite** — Hauptsaal, Zusätzliche Klasse, Ratgeber.
 *
 * Was `allePlaetze` ohne `services` herausgibt. Eigener Name, weil der
 * Unterschied fachlich ist und nicht bloß ein weggelassenes Argument:
 * `partWorkload` zählt genau diese Plätze und ausdrücklich nicht die
 * Hilfsdienste.
 */
export type ProgrammseitigerPlatz = Exclude<Platz, { art: 'helper' }>

/**
 * Jeder Platz dieser Zusammenkunft, in fester Reihenfolge: erst das Programm
 * (Hauptsaal und Klasse, Punkt für Punkt), dann der Ratgeber, dann die
 * Hilfsdienste.
 *
 * Ohne `services` bleiben die Hilfsdienste weg — für Aufrufer, die nur die
 * Programm-Seite meinen (`partWorkload`).
 *
 * Den Ratgeber gibt es nur, solange die Zusätzliche Klasse besteht: Beim
 * Abschalten fällt die Marke `auxRatgeber` weg, die Namen der Klasse bleiben
 * aber stehen (damit ein Wiedereinschalten sie wiederfindet). Genau diese
 * Grenze zieht `raeume()` für die zweite Platzreihe.
 *
 * Am Abend des Gedächtnismahls gibt es die eingestellten Hilfsdienste nicht
 * (`diensteAm`): Er hat eigene, und die stehen im Programm.
 */
export function allePlaetze(meeting: Meeting): Generator<ProgrammseitigerPlatz>
export function allePlaetze(meeting: Meeting, services: readonly Service[]): Generator<Platz>
export function* allePlaetze(
  meeting: Meeting,
  services: readonly Service[] = [],
): Generator<Platz> {
  for (const platz of programmPlaetze(meeting)) yield { art: 'programm', ...platz }
  if (meeting.auxRatgeber) yield { art: 'ratgeber', slot: meeting.auxRatgeber }
  for (const svc of diensteAm(meeting, services)) {
    const arr = meeting.helpers[svc.key] ?? []
    for (let pos = 0; pos < svc.count; pos++) {
      yield { art: 'helper', slot: arr[pos], svc, pos }
    }
  }
}

/**
 * **Welche der eingestellten Hilfsdienste es in dieser Zusammenkunft gibt** —
 * alle, nur am Abend des Gedächtnismahls keinen: Welche Dienste er braucht,
 * legt der Planer für ihn eigens fest (`gedaechtnismahl.ts`).
 */
export function diensteAm<T extends readonly Service[]>(meeting: Meeting, services: T): T | readonly [] {
  return istMahlProgramm(meeting.sections) ? [] : services
}

/**
 * **Hat dieser Platz etwas zu bestätigen?** — besetzt, und mit einer Person
 * der Versammlung: Gastredner und Kreisaufseher kommen von außen, die
 * Reinigungs-Rotation ist eine Gruppe. Nach dieser Regel entstehen die
 * Aufgaben (`eachAssignedSlot`), und nach ihr zählen Besetzung und Zusagen.
 *
 * Ob die Zusammenkunft überhaupt stattfindet (T30), fragt der Aufrufer — der
 * Platz weiß es nicht.
 */
export function platzMitZusage(platz: Platz): boolean {
  const slot = platz.slot
  if (!slot?.name || isGuestRole(slot.rolle)) return false
  return !(platz.art === 'helper' && platz.svc.groups)
}

/**
 * **Ein leerer Platz, den niemand planen muss** — das Schlussgebet am
 * Wochenende (`schlussgebetVorOrt`, T133). Er zählt nicht als offen; ist er
 * besetzt, ist er ein Platz wie jeder.
 */
export function leerVorOrt(meeting: Meeting, platz: Platz): boolean {
  return platz.art === 'programm' && !platz.slot.name && schlussgebetVorOrt(meeting.sections, platz.section, platz.slot)
}

/**
 * Jeder Hilfsdienst-Platz, der in den Daten **steht** — auch jenseits der
 * eingestellten Platzzahl und auch zu Diensten, die es nicht mehr gibt.
 *
 * Verkleinert der Planer einen Dienst, bleiben die Namen dahinter erhalten.
 * Für „was ist zu besetzen?" zählen sie nicht mehr (dafür ist `allePlaetze`
 * da), für „wer ist hier eingetragen?" sehr wohl: Wer dort steht, soll nicht
 * zusätzlich eine Aufgabe bekommen.
 */
export function* gespeicherteHelfer(
  meeting: Meeting,
): Generator<{ slot: SlotAssignment; svcKey: string; pos: number }> {
  for (const [svcKey, arr] of Object.entries(meeting.helpers)) {
    for (const [pos, slot] of arr.entries()) yield { slot, svcKey, pos }
  }
}

/**
 * Der `task_key` eines Platzes — die Brücke zwischen dem Durchlauf und dem
 * Schlüssel-Modul (`_shared/aufgaben-schluessel.ts`).
 *
 * Ohne sie schrieb jeder Aufrufer dieselbe Dreier-Fallunterscheidung: welcher
 * Erzeuger zu welcher Platzsorte gehört. Der Treffpunkt fehlt hier, weil er
 * keine Zusammenkunft ist — er kommt aus einer eigenen Datenquelle (`fs.ts`).
 */
export function platzKey(platz: Platz, woche: string, tab: MeetingKey): string {
  switch (platz.art) {
    case 'programm':
      return punktKey(woche, tab, platz.item.iid, platz.ni, platz.aux)
    case 'ratgeber':
      return ratgeberKey(woche, tab)
    case 'helper':
      return helferKey(woche, tab, platz.svc.key, platz.pos)
  }
}

/** Steht die Auswahl für diesen Platz? Verglichen wird, wo er steht, nicht wie er heißt. */
function istPlatz(platz: Platz, sel: MeetingSlotSelection): boolean {
  switch (platz.art) {
    case 'ratgeber':
      return sel.kind === 'ratgeber'
    case 'helper':
      return sel.kind === 'helper' && sel.svc === platz.svc.key && sel.pos === platz.pos
    case 'programm':
      return sel.kind === 'part' && sel.si === platz.si && sel.ii === platz.ii && sel.ni === platz.ni && Boolean(sel.aux) === Boolean(platz.aux)
  }
}

/**
 * **Der nächste offene Platz derselben Zusammenkunft** (T190) — in der
 * Reihenfolge des Plans nach dem eben zugeteilten, sonst `null`. Offen heißt:
 * niemand steht dort, und es ist kein Platz, der vor Ort leer bleibt (das
 * Schlussgebet am Wochenende, `leerVorOrt`). Vor dem zugeteilten wird nicht
 * gesucht: Was oben offen blieb, hat man dort gesehen und gelassen.
 */
export function naechsterOffenerPlatz(
  meeting: Meeting,
  services: readonly Service[],
  wi: number,
  tab: MeetingKey,
  nach: MeetingSlotSelection,
): MeetingSlotSelection | null {
  let gefunden = false
  for (const platz of allePlaetze(meeting, services)) {
    if (!gefunden) {
      gefunden = istPlatz(platz, nach)
      continue
    }
    if (!platz.slot?.name && !leerVorOrt(meeting, platz)) return auswahlFuer(platz, wi, tab)
  }
  return null
}

/**
 * **Die Auswahl zu einem Platz** — wie das Zuteilen-Blatt sie braucht: die
 * Stelle, die nötige Qualifikation, die Gruppen-Rotation, das Freitext-Feld
 * für Redner und die Beschriftung, kanonisch (übersetzt wird beim Anzeigen).
 *
 * Eine Stelle für jede Fläche, die das Blatt öffnet — das Programm, die
 * Hilfsdienste, den Ratgeber und „Zuteilen" in den Zusagen der Woche. Fünf
 * Abschriften liefen auseinander: Die aus den Zusagen öffnete das Blatt ohne
 * Qualifikation, und angeboten wurde jeder.
 */
export function auswahlFuer(platz: Platz, wi: number, tab: MeetingKey): MeetingSlotSelection {
  switch (platz.art) {
    case 'ratgeber':
      // Die Beschriftung setzt das Blatt — Raum und Rolle in der Sprache des Lesers.
      return { kind: 'ratgeber', wi, tab, label: '', priv: 'ratgeber', groups: false }
    case 'helper': {
      const gruppe = Boolean(platz.svc.groups)
      return {
        kind: 'helper', wi, tab, svc: platz.svc.key, pos: platz.pos,
        label: platz.svc.name, priv: gruppe ? null : serviceQualKey(platz.svc.key), groups: gruppe,
      }
    }
    case 'programm':
      return {
        kind: 'part', wi, tab, si: platz.si, ii: platz.ii, ni: platz.ni,
        ...(platz.aux ? { aux: true } : {}),
        label: platz.item.title,
        labelRolle: rolleMitHerkunft(platz.slot),
        priv: platz.slot.bereichsKey ?? null,
        groups: false,
        // `isSpeakerRole`, nicht `isGuestRole`: Das Flag öffnet die
        // Freitext-Felder und muss deshalb auch beim **eigenen** Redner gesetzt
        // sein — sonst gäbe es keinen Weg zurück zum Gastredner (T29).
        guest: isSpeakerRole(platz.slot.rolle),
      }
  }
}

/**
 * **Der Platz, den eine Auswahl meint** — oder keiner, wenn es ihn in dieser
 * Zusammenkunft nicht (mehr) gibt. Über den Durchlauf, damit die Auswahl jede
 * der drei Bauformen so trifft wie alle anderen Stellen auch.
 */
export function platzDerAuswahl(
  meeting: Meeting,
  services: readonly Service[],
  sel: MeetingSlotSelection,
): Platz | undefined {
  for (const platz of allePlaetze(meeting, services)) {
    if (trifft(platz, sel)) return platz
  }
  return undefined
}

function trifft(platz: Platz, sel: MeetingSlotSelection): boolean {
  switch (sel.kind) {
    case 'ratgeber':
      return platz.art === 'ratgeber'
    case 'helper':
      return platz.art === 'helper' && platz.svc.key === sel.svc && platz.pos === sel.pos
    case 'part':
      return (
        platz.art === 'programm' &&
        platz.si === sel.si &&
        platz.ii === sel.ii &&
        platz.ni === sel.ni &&
        platz.aux === (sel.aux === true)
      )
  }
}
