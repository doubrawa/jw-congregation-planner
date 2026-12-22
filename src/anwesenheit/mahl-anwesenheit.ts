import { useMemo } from 'react'
import { useApp } from '../app/context'
import { useKalendertag } from '../app/useKalendertag'
import { gebundenesDatum } from '../components/datum-anzeige'
import { mahlAnwesenheit, type MahlAnwesenheit } from '../data/anwesenheit'
import { fromIso } from '../data/meeting-dates'
import type { Lang } from '../data/types'
import type { Dict } from '../i18n/ui'

/** Ein Gedächtnismahl, dessen Anwesende eingetragen sind. */
export type MahlMitZahl = MahlAnwesenheit & { gesamt: number }

/** Das Gedächtnismahl des geladenen Jahres mit seinen Anwesenden (`mahlAnwesenheit`). */
export function useMahlAnwesenheit(): MahlAnwesenheit[] {
  const { state } = useApp()
  const heute = useKalendertag()
  const { anwesenheit, weeks, congregation } = state
  return useMemo(
    () => mahlAnwesenheit(anwesenheit, weeks, congregation.times, fromIso(heute)),
    [anwesenheit, weeks, congregation.times, heute],
  )
}

/** „Gedächtnismahl · 22. März 2027" — in der Übersicht und auf dem Bericht gleich. */
export function mahlZeile(tag: string, t: Pick<Dict, 'memWoche'>, lang: Lang): string {
  return `${t.memWoche} · ${gebundenesDatum(fromIso(tag), lang, 'tagMonatJahr')}`
}
