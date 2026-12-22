/**
 * **Woran sich „Automatisch" bei einer Person hält** (`Einschraenkungen`): nur
 * in geraden oder ungeraden Kalenderwochen, nur an einem der beiden Tage, nie
 * zusammen mit einer bestimmten anderen Person.
 *
 * Gefragt wird hier von jeder Stelle, die von selbst jemanden einteilt — der
 * Automatik der Zusammenkünfte und der Treffpunkte, dem festen Studienleiter
 * einer neuen Woche —, und von den Blättern, die sagen, warum jemand übergangen
 * wird. Zwei Fassungen der Regel nennten einen anderen Grund, als galt.
 *
 * Eine Einschränkung verbietet nichts: Von Hand teilt der Planer ein, wen er
 * will, und wer sich selbst für einen freien Platz meldet, bekommt ihn.
 */

import { kalenderwoche, montagNach } from './meeting-dates'
import { rechteVon, type RechteQuelle } from './rechte'
import type { Einschraenkungen, MeetingKey, PersonenPaar, WannRegel, WochenRegel } from './types'

/** Niemand ist eingeschränkt — und was sieht, wer sie nicht sehen darf. */
export const KEINE_EINSCHRAENKUNGEN: Einschraenkungen = { wann: {}, nichtZusammen: [] }

/**
 * Die Einschränkungen, die dieses Konto zu sehen bekommt: Admin und Planer alle,
 * sonst keine — wie die Planer-Notizen (`sichtbareNotizen`), auch in der Ansicht
 * einer anderen Stufe.
 */
export function sichtbareEinschraenkungen(s: RechteQuelle & { einschraenkungen: Einschraenkungen }): Einschraenkungen {
  return rechteVon(s).zuteilen ? s.einschraenkungen : KEINE_EINSCHRAENKUNGEN
}

/** Zwei Personen als Paar, die kleinere Id zuerst: So steht dieselbe Regel nie zweimal da. */
export function personenPaar(a: string, b: string): PersonenPaar {
  return a < b ? [a, b] : [b, a]
}

/** Mit wem diese Person nie zusammen eingeteilt wird. */
export function nichtZusammenMit(e: Einschraenkungen, personId: string): string[] {
  return e.nichtZusammen.flatMap(([a, b]) => (a === personId ? [b] : b === personId ? [a] : []))
}

/** Ohne alles, was diese Person betrifft — dieselbe Referenz, wenn es nichts gab. */
export function ohneEinschraenkungenVon(e: Einschraenkungen, personId: string): Einschraenkungen {
  const { [personId]: regel, ...wann } = e.wann
  const nichtZusammen = e.nichtZusammen.filter((paar) => !paar.includes(personId))
  return regel === undefined && nichtZusammen.length === e.nichtZusammen.length ? e : { wann, nichtZusammen }
}

/** Begrenzt diese Regel überhaupt etwas? Eine leere wird nicht gespeichert. */
export function begrenzt(regel: WannRegel): boolean {
  return regel.wochen !== undefined || regel.tab !== undefined
}

/**
 * Passt die Woche mit diesem Montag zur Regel? Eine Woche ohne lesbares Datum
 * hat keine Nummer; dort gilt keine Regel.
 */
export function wochePasst(regel: WochenRegel | undefined, montag: string): boolean {
  const kw = kalenderwoche(montag)
  if (!regel || Number.isNaN(kw)) return true
  return (kw % 2 === 0) === (regel === 'gerade')
}

/** Die nächsten `anzahl` Wochen (ihre Montage), die zur Regel passen — ab der mit dem Montag `ab`, sie eingeschlossen. */
export function naechsteWochen(regel: WochenRegel, anzahl: number, ab: string): string[] {
  const out: string[] = []
  for (let montag = ab; out.length < anzahl; montag = montagNach(montag, 1)) {
    if (wochePasst(regel, montag)) out.push(montag)
  }
  return out
}

/** Eine einzelne Einschränkung einer Person. */
export type Einschraenkung =
  | { art: 'wochen'; wochen: WochenRegel }
  /** Sie wird nur an diesem Tag der Woche eingeteilt. */
  | { art: 'tag'; tab: MeetingKey }
  /** Nie in derselben Zusammenkunft wie diese andere Person. */
  | { art: 'nichtZusammen'; personId: string }

/** Alle Einschränkungen einer Person, in fester Folge: Wochen, Tag, mit wem nicht. */
export function einschraenkungenVon(e: Einschraenkungen, personId: string): Einschraenkung[] {
  const { wochen, tab } = e.wann[personId] ?? {}
  return [
    ...(wochen ? [{ art: 'wochen', wochen } as const] : []),
    ...(tab ? [{ art: 'tag', tab } as const] : []),
    ...nichtZusammenMit(e, personId).map((andere) => ({ art: 'nichtZusammen', personId: andere }) as const),
  ]
}

/** Die Zusammenkunft, in der ein Platz liegt. */
export interface ImSaal {
  tab: MeetingKey
  /** Wer dort schon eingeteilt ist, ohne den Platz, um den es geht: Wen man ablöst, der ist danach nicht mehr da. */
  eingeteilt: ReadonlySet<string>
}

/**
 * **Was „Automatisch" davon abhält, diese Person hier einzuteilen** — ihre
 * Einschränkungen, die an diesem Platz dagegen sprechen; leer, wenn keine.
 * `woche` ist der Montag. `imSaal` fehlt beim Treffpunkt: Er hat seinen eigenen
 * Tag und nur einen Leiter, dort zählt allein die Woche.
 *
 * Wer in der Zusammenkunft schon einen Platz hat, ist da — ihn hält nichts mehr
 * ab: Hat der Planer einen Eingeschränkten zum Vorsitzenden gemacht, spricht er
 * auch das Anfangsgebet.
 */
export function hindernisse(e: Einschraenkungen, personId: string, woche: string, imSaal?: ImSaal): Einschraenkung[] {
  if (imSaal?.eingeteilt.has(personId)) return []
  return einschraenkungenVon(e, personId).filter((r) => {
    if (r.art === 'wochen') return !wochePasst(r.wochen, woche)
    if (!imSaal) return false
    return r.art === 'tag' ? r.tab !== imSaal.tab : imSaal.eingeteilt.has(r.personId)
  })
}
