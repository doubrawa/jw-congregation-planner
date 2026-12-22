import type { ReactNode } from 'react'
import { fill } from '../i18n/useT'

/** Eine Vorlage aus dem Wörterbuch und was in ihre Platzhalter kommt — noch nicht zusammengesetzt. */
export interface Satz {
  vorlage: string
  werte: Record<string, string | number>
}

/**
 * **`fill`, bei dem manche Platzhalter ein eigenes Element bekommen**
 * (`SatzMitNamen`, `SatzMitWochen`). `stelle` nennt sie, als Ganzes in einer
 * Gruppe („({name})"). Zerlegt wird nur dort, und jedes Stück geht durch `fill` —
 * die übrigen Platzhalter und die Regeln für Zahlen bleiben also dieselben wie im
 * ganzen Satz.
 */
export function satzMit(
  { vorlage, werte }: Satz,
  stelle: RegExp,
  element: (text: string, key: number) => ReactNode,
): ReactNode[] {
  // `split` mit Gruppe liefert abwechselnd den Text dazwischen und die Stelle selbst.
  return vorlage.split(stelle).map((teil, i) => (i % 2 === 0 ? fill(teil, werte) : element(fill(teil, werte), i)))
}
