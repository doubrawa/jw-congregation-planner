/**
 * **Woran sich „Automatisch" bei einer Person hält** (`Einschraenkungen`): nur
 * alle so viele Wochen, nur an einem der beiden Tage, nie zusammen mit einer
 * bestimmten anderen Person.
 *
 * Gefragt wird hier von jeder Stelle, die von selbst jemanden einteilt — der
 * Automatik der Zusammenkünfte und der Treffpunkte, dem festen Studienleiter
 * einer neuen Woche —, und von den Blättern, die sagen, warum jemand übergangen
 * wird. Zwei Fassungen der Regel nennten einen anderen Grund, als galt.
 *
 * Eine Einschränkung verbietet nichts: Von Hand teilt der Planer ein, wen er
 * will, und wer sich selbst für einen freien Platz meldet, bekommt ihn.
 */

import { montagNach, wochenZwischen } from './meeting-dates'
import { rechteVon, type RechteQuelle } from './rechte'
import type { Einschraenkungen, MeetingKey, PersonenPaar, WannRegel, WochenRhythmus } from './types'

/** So weit reicht der Rhythmus in der App: höchstens alle acht Wochen. Die Datenbank nähme mehr. */
export const RHYTHMUS_MAX = 8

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

/** Steht in beiden dasselbe? Ein Tipp, der nichts ändert, soll nichts speichern. */
export function gleicheRegel(a: WannRegel | undefined, b: WannRegel): boolean {
  return a?.tab === b.tab && a?.wochen?.alle === b.wochen?.alle && a?.wochen?.ab === b.wochen?.ab
}

/**
 * Trifft der Rhythmus die Woche mit diesem Montag? Vor seiner ersten Woche
 * keine. Eine Woche ohne lesbares Datum lässt sich nicht zählen; dort gilt
 * keine Regel.
 */
export function wochePasst(rhythmus: WochenRhythmus | undefined, montag: string): boolean {
  if (!rhythmus) return true
  const her = wochenZwischen(rhythmus.ab, montag)
  return Number.isNaN(her) || (her >= 0 && her % rhythmus.alle === 0)
}

/** Die nächsten `anzahl` Wochen (ihre Montage), die der Rhythmus trifft — ab der mit dem Montag `ab`, sie eingeschlossen. */
export function naechsteWochen(rhythmus: WochenRhythmus, anzahl: number, ab: string): string[] {
  const erste = Math.max(0, Math.ceil(wochenZwischen(rhythmus.ab, ab) / rhythmus.alle))
  return Array.from({ length: anzahl }, (_, i) => montagNach(rhythmus.ab, (erste + i) * rhythmus.alle))
}

/**
 * **Rückblickend gefragt** (Auswertung): Ließen ihre Einschränkungen die Person in
 * dieser Zusammenkunft zu? Vor der ersten Woche ihres Rhythmus galt er noch nicht.
 * Seit wann sie nur an einem Tag kann, weiß die App nicht; dort gilt, was heute
 * dasteht — wer nur dienstags kann, wartet nicht auf einen Sonntag.
 */
export function warZugelassen(e: Einschraenkungen, personId: string, montag: string, tab: MeetingKey): boolean {
  const { wochen, tab: nurAm } = e.wann[personId] ?? {}
  return (!wochen || montag < wochen.ab || wochePasst(wochen, montag)) && (nurAm === undefined || nurAm === tab)
}

/** Eine einzelne Einschränkung einer Person. */
export type Einschraenkung =
  | { art: 'wochen'; wochen: WochenRhythmus }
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
