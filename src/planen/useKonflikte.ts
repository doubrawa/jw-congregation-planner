import { useMemo } from 'react'
import { type AppState, useApp } from '../app/context'
import { useAbwesend } from '../app/useAbwesend'
import type { AbsenceSet } from '../data/absence'
import { type Conflict, type KonfliktVon, machKonfliktVon, weekConflicts } from '../data/planung/konflikte'
import type { MeetingKey, Person } from '../data/types'
import type { KonfliktJeZusammenkunft } from './plan-spur'

export interface Konflikte {
  /** Die Konflikte der Zusammenkunft — „Zu klären" nennt sie (`BesetzungKarte`). */
  liste: Conflict[]
  /** Der Konflikt, in dem diese Zuteilung steht — die Abwesenheit vor einer Doppelbelegung. */
  von: KonfliktVon<Conflict | undefined>
  /** Steht diese Zuteilung in einem der Konflikte? */
  betrifft: KonfliktVon<boolean>
}

/** Der Zustand, für den `speicher` gilt — an den Referenzen erkannt. */
let speicherFuer: {
  weeks: AppState['weeks']
  persons: Person[]
  services: AppState['services']
  abwesend: AbsenceSet
} | null = null
/** Die schon gerechneten Konflikte dieses Zustands, je Woche und Zusammenkunft. */
let speicher = new Map<string, Konflikte>()

/**
 * Die Konflikte einer Zusammenkunft — **einmal je Zustand gerechnet**, für alle
 * Bausteine, die danach fragen. Jede Instanz rechnete bis zum 16.10.2026 selbst:
 * gemessen 24 Mal `weekConflicts` je Änderung (Review, Planen #1). Die
 * Abwesenheiten müssen dafür dasselbe Objekt sein (`abwesenheitenVon`).
 */
export function konflikteVon(
  weeks: AppState['weeks'],
  wi: number,
  persons: Person[],
  services: AppState['services'],
  tab: MeetingKey,
  abwesend: AbsenceSet,
): Konflikte {
  const gleich =
    speicherFuer?.weeks === weeks &&
    speicherFuer.persons === persons &&
    speicherFuer.services === services &&
    speicherFuer.abwesend === abwesend
  if (!gleich) {
    speicherFuer = { weeks, persons, services, abwesend }
    speicher = new Map()
  }
  const schluessel = `${wi}|${tab}`
  const fertig = speicher.get(schluessel)
  if (fertig) return fertig
  const liste = weekConflicts(weeks, wi, persons, services, tab, abwesend)
  const von = machKonfliktVon(persons, liste)
  const neu: Konflikte = { liste, von, betrifft: (z, platz) => von(z, platz) !== undefined }
  speicher.set(schluessel, neu)
  return neu
}

/**
 * Die Prüfung „im Konflikt?" je Zusammenkunft einer Woche — für die Zahlen der
 * Woche (`zahlenDerWoche`), aus demselben Speicher wie der Plan.
 */
export function konfliktJeZusammenkunft(
  weeks: AppState['weeks'],
  wi: number,
  persons: Person[],
  services: AppState['services'],
  abwesend: AbsenceSet,
): KonfliktJeZusammenkunft {
  return (tab) => konflikteVon(weeks, wi, persons, services, tab, abwesend).betrifft
}

/**
 * Die Konflikte der angezeigten Zusammenkunft — einmal gerechnet, zweimal
 * gebraucht: „Zu klären" zählt sie auf, und die Plätze darunter werden danach
 * markiert.
 *
 * Bewusst **eine** Quelle für beides. Rechnete der Plan seine Markierung selbst
 * aus, nennte „Zu klären" über kurz oder lang einen Konflikt, den im Programm
 * nichts hervorhebt — und der Planer sucht die Stelle, statt sie zu sehen.
 */
export function useKonflikte(
  tab: MeetingKey,
  /** Die Woche, in der gefragt wird — sonst die gezeigte (wie `useZusage`). */
  wi?: number,
): Konflikte {
  const { state } = useApp()
  const abwesend = useAbwesend()
  const { weeks, persons, services } = state
  const week = wi ?? state.week
  return useMemo(
    () => konflikteVon(weeks, week, persons, services, tab, abwesend),
    [weeks, week, persons, services, tab, abwesend],
  )
}
