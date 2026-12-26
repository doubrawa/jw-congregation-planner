/**
 * **Das Versand-Tagebuch** (`assignment_log`): wem sein Platz mitgeteilt ist.
 *
 * Eine Zeile je Platz und Name. Gelesen und eingetragen wird hier für alle
 * Functions, die einen Platz mitteilen (`send-plan`, `substitute`, `tauschen`)
 * oder danach fragen — mit denselben Spalten, die die Zeile eindeutig machen,
 * und derselben Antwort auf die Frage, wem sie gilt.
 */

import { type Rest, wert, zeilenJePraefix } from './rest.ts'
import { tagebuchSchluessel } from './zuteilungen.ts'

/** Eine gelesene Zeile. */
export interface TagebuchZeile {
  task_key: string
  name: string
  person_id: string | null
}

/** Wer auf einem Platz steht. */
interface Inhaber {
  name: string
  pid?: string
}

/**
 * **Die Zeilen zu einem Platz und seiner Person** — Id zuerst, wie überall
 * (`kontoAufloeser`). Trägt der Platz eine Id, entscheidet sie; der Name nur bei
 * Zeilen, die keine Id tragen. Nach einer Umbenennung können sich die Namen
 * unterscheiden: im Platz der eine, im Tagebuch der andere. Über den Namen allein
 * gälte der Platz als nie gemeldet.
 */
export function tagebuchAufloeser<Z extends TagebuchZeile>(zeilen: readonly Z[]): (taskKey: string, wer: Inhaber) => Z[] {
  const jeSchluessel = (wer: (z: Z) => string | null) => {
    const m = new Map<string, Z[]>()
    for (const z of zeilen) {
      const w = wer(z)
      if (!w) continue
      const k = tagebuchSchluessel(z.task_key, w)
      m.set(k, [...(m.get(k) ?? []), z])
    }
    return m
  }
  const nachId = jeSchluessel((z) => z.person_id)
  const nachName = jeSchluessel((z) => z.name)
  return (taskKey, { name, pid }) => {
    const ueberName = nachName.get(tagebuchSchluessel(taskKey, name)) ?? []
    if (!pid) return ueberName
    return [...(nachId.get(tagebuchSchluessel(taskKey, pid)) ?? []), ...ueberName.filter((z) => !z.person_id)]
  }
}

/** Ist dieser Platz dieser Person mitgeteilt? */
export type Mitgeteilt = (taskKey: string, wer: Inhaber) => boolean

export function mitgeteiltAus(zeilen: readonly TagebuchZeile[]): Mitgeteilt {
  const zu = tagebuchAufloeser(zeilen)
  return (taskKey, wer) => zu(taskKey, wer).length > 0
}

/** Das Tagebuch dieser Wochen als Frage — `praefixe` wie bei `zeilenJePraefix`. */
export async function mitgeteiltLesen(rest: Rest, cong: string, praefixe: readonly string[]): Promise<Mitgeteilt> {
  return mitgeteiltAus(await zeilenJePraefix<TagebuchZeile>(rest, cong, 'assignment_log', 'task_key,name,person_id', praefixe))
}

/** Eine Zeile zum Eintragen; ohne Konto ist `user_id` leer. */
export interface TagebuchEintrag extends TagebuchZeile {
  congregation_id: string
  user_id: string | null
  /** Schon mündlich abgesprochen — in den Zusagen der Woche gilt er als „weiß Bescheid". */
  persoenlich_at?: string | null
}

/** Eintragen, was noch nicht dasteht — eine schon stehende Zeile behält ihren Zeitpunkt. */
export function mitteilungEintragen(rest: Rest, zeilen: readonly TagebuchEintrag[]): Promise<void> {
  return rest.insert('assignment_log', zeilen, { nurNeueJe: 'congregation_id,task_key,name' })
}

/** Eine ausgetragene Zeile, mit dem Konto, an das die Mitteilung ging. */
export type Ausgetragen = TagebuchZeile & Pick<TagebuchEintrag, 'user_id'>

/**
 * **Eine Person zu einem Platz austragen** und die Zeilen zurückgeben: Er ist ihr
 * genommen. Unter ihrem Namen, sonst über ihre Id — was `tagebuchAufloeser` ihr
 * zurechnet, muss auch hier gehen. Bliebe es stehen, bekäme sie bei einer
 * erneuten Zuteilung keine Nachricht mehr.
 */
export async function austragen(rest: Rest, cong: string, taskKey: string, { name, pid }: Inhaber): Promise<Ausgetragen[]> {
  const loeschen = async (wer: string): Promise<Ausgetragen[]> =>
    (await rest.zeilenSchreiben<Ausgetragen>(
      'DELETE',
      `assignment_log?congregation_id=eq.${wert(cong)}&task_key=eq.${wert(taskKey)}&${wer}&select=task_key,name,person_id,user_id`,
    )) ?? []
  const unterName = await loeschen(`name=eq.${wert(name)}`)
  return unterName.length > 0 || !pid ? unterName : loeschen(`person_id=eq.${wert(pid)}`)
}

/**
 * **Der Platz gehört jetzt `inhaber`**: Wer vorher dort stand, gilt nicht mehr
 * als benachrichtigt — teilt der Planer ihn zurück, meldet „Plan senden" ihn
 * wieder. Alle anderen Zeilen gehen, nicht die unter dem Namen aus der Woche: Dort
 * kann nach einer Umbenennung noch der alte stehen.
 *
 * Erst nach `mitteilungEintragen`: Ohne eine Zeile im Tagebuch gälte die Woche
 * als ungesendet.
 */
export function fruehereAustragen(rest: Rest, cong: string, taskKey: string, inhaber: string): Promise<void> {
  return rest.send(
    'DELETE',
    `assignment_log?congregation_id=eq.${wert(cong)}&task_key=eq.${wert(taskKey)}&name=neq.${wert(inhaber)}`,
  )
}
