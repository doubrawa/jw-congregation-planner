import { useMemo } from 'react'
import { useApp } from '../app/context'
import { sichtbareEinschraenkungen } from '../data/einschraenkungen'
import type { UmstandsDaten } from './umstaende'

/**
 * **Was die Rechnungen über Personen und Plätze aus dem Zustand lesen**
 * (`kandidaten`, `offenGeblieben`) — dieselbe Referenz, solange sich davon
 * nichts ändert.
 *
 * Beide gehen je Person über die geladenen Wochen; bei 300 Personen sind das
 * weit über hunderttausend Schritte. Hingen sie am ganzen Zustand, liefe das bei
 * jedem Toast und jedem Farbschema-Wechsel. Fehlt hier ein Feld, das dazukommt,
 * meldet es der Typ.
 */
export function useUmstandsDaten(): UmstandsDaten {
  const { state } = useApp()
  const { weeks, persons, groups, services, fsWeeks, absences, lang, congregation } = state
  const einschraenkungen = sichtbareEinschraenkungen(state)
  return useMemo(
    () => ({ weeks, persons, groups, services, fsWeeks, absences, einschraenkungen, lang, congregation }),
    [weeks, persons, groups, services, fsWeeks, absences, einschraenkungen, lang, congregation],
  )
}
