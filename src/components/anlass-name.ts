import { istMahlAbend } from '../data/gedaechtnismahl'
import type { AnlassArt, MeetingKey, Week } from '../data/types'
import type { Dict } from '../i18n/ui'

/**
 * Je Anlass sein Name und was er für die Woche bedeutet, in der Reihenfolge der
 * Wahl unter „Woche einrichten". Der Kongress nennt dieselbe Folge wie seine
 * Karte beim Ansehen (`kongressAusfall`).
 *
 * Gegen `AnlassArt` geprüft: Ein neuer Anlass fehlt hier nicht still, sondern
 * beim Übersetzen.
 */
export const ANLASS_TEXTE = {
  co: ['coWoche', 'anlassCoText'],
  kongress: ['kongress', 'kongressAusfall'],
  mem: ['memWoche', 'anlassMemText'],
} as const satisfies Record<AnlassArt, readonly [keyof Dict, keyof Dict]>

/**
 * Wie eine besondere Woche heißt — Kreisaufseher, Gedächtnismahl, Kongress —,
 * oder `null` für eine gewöhnliche. Für die Wochenwahl und die Druckbögen:
 * dieselbe Woche soll an beiden Stellen gleich heißen.
 */
export function anlassName(
  art: AnlassArt | undefined,
  t: Pick<Dict, 'coWoche' | 'memWoche' | 'kongress'>,
): string | null {
  return art ? t[ANLASS_TEXTE[art][0]] : null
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
