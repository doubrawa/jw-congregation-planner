/**
 * **Was nach „Automatisch" anzusehen ist** — bei den Zusammenkünften wie bei den
 * Treffpunkten: welche Plätze offen geblieben sind, und wer von den Eingeteilten
 * eine Planer-Notiz trägt. Vorgelegt im Blatt `AutoErgebnisBlatt`.
 */

import { eingeteiltMitNotiz } from '../planer-notizen'
import type { PlanerNotizen } from '../types'
import type { AutoGesetzt } from './auto-zurueck'

export interface AutoErgebnis {
  /** Der Montag der Woche, für die es lief. */
  woche: string
  /** So viele Plätze hat es besetzt. */
  besetzt: number
  /** Die Plätze, für die sich niemand fand (`task_key`), in der Folge des Plans. */
  offen: readonly string[]
  /** Eingeteilte mit Planer-Notiz (`Person.id`), in der Folge ihrer ersten Plätze. */
  mitNotiz: readonly string[]
}

/** `null`, wenn alles besetzt ist und niemand eine Notiz trägt: Dann gibt es nichts vorzulegen. */
export function autoErgebnis(
  woche: string,
  gesetzt: readonly AutoGesetzt[],
  offen: readonly string[],
  notizen: PlanerNotizen,
): AutoErgebnis | null {
  const mitNotiz = eingeteiltMitNotiz(gesetzt, notizen)
  return offen.length > 0 || mitNotiz.length > 0 ? { woche, besetzt: gesetzt.length, offen, mitNotiz } : null
}
