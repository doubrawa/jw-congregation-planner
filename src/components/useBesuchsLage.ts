import { useMemo } from 'react'
import { useApp } from '../app/context'
import { useKalendertag } from '../app/useKalendertag'
import { besuchHatKonflikt, besuchsLage, besuchStand, type BesuchsLage } from '../data/gruppenbesuche'
import { fromIso } from '../data/meeting-dates'

/**
 * Die Lage der Gruppenbesuche (`besuchsLage`) — gemerkt, solange sich ihre vier
 * Felder nicht ändern. Planen, Ansehen und die Planungs-Karte rechnen damit;
 * mit dem ganzen Zustand als Eingabe hätte jede Zeile davon einen anderen
 * Abhängigkeitsvermerk gebraucht als das, was sie wirklich liest.
 */
export function useBesuchsLage(): BesuchsLage {
  const { state } = useApp()
  const { weeks, fsWeeks, fsRules, absences } = state
  return useMemo(() => besuchsLage({ weeks, fsWeeks, fsRules, absences }), [weeks, fsWeeks, fsRules, absences])
}

/**
 * Wie viele Gruppenbesuche einen Konflikt haben — dieselbe Zahl auf Start und
 * auf der Karte Predigtdienst unter „Planung".
 */
export function useBesuchsKonflikte(): number {
  const { state } = useApp()
  const lage = useBesuchsLage()
  const tag = useKalendertag()
  return useMemo(
    () => state.gruppenbesuche.filter((b) => besuchHatKonflikt(b, besuchStand(b, lage, fromIso(tag)))).length,
    [lage, state.gruppenbesuche, tag],
  )
}
