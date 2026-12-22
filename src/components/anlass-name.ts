import { istMahlAbend } from '../data/gedaechtnismahl'
import type { AnlassArt, MeetingKey, Week } from '../data/types'
import type { Dict } from '../i18n/ui'

/**
 * Wie eine besondere Woche heißt — Kreisaufseher, Gedächtnismahl, Kongress —,
 * oder `null` für eine gewöhnliche. Für die Wochenwahl und die Druckbögen:
 * dieselbe Woche soll an beiden Stellen gleich heißen.
 */
export function anlassName(
  art: AnlassArt | undefined,
  t: Pick<Dict, 'coWoche' | 'memWoche' | 'kongress'>,
): string | null {
  return art === 'co' ? t.coWoche : art === 'mem' ? t.memWoche : art === 'kongress' ? t.kongress : null
}

/**
 * Wie eine Zusammenkunft heißt — unter der Woche oder am Wochenende, und wo
 * der Abend des Gedächtnismahls an ihrer Stelle steht, nach ihm. Dafür braucht
 * es die Woche.
 */
export function zusammenkunftName(
  week: Week | undefined,
  tab: MeetingKey,
  t: Pick<Dict, 'tabMid' | 'tabWe' | 'memWoche'>,
): string {
  if (istMahlAbend(week?.[tab])) return t.memWoche
  return tab === 'we' ? t.tabWe : t.tabMid
}
