import type { ZeichenName } from '../bausteine/Zeichen'
import { darfPlanen, type Rechte } from '../data/rechte'
import type { Screen, Thema } from '../data/types'
import type { Dict } from '../i18n/ui'
import { fill } from '../i18n/useT'
import type { AppAction, AppState } from './context'

/** Der Name eines Bereichs — im Menü, über dem Bereich und auf der Wahl von „Planung". */
export function bereichsTitel(t: Dict, thema: Thema): string {
  if (thema === 'predigtdienst') return t.tabFs
  return thema === 'weitere' ? t.navWeiterePlaene : t.navZusammenkuenfte
}

/**
 * **Der Titel beim Planen** (T201): „Zusammenkünfte planen" statt nur
 * „Zusammenkünfte". Im Menü ist dann „Planung" markiert, und ein Titel, der nur
 * den Bereich nennt, sah aus wie die Ansicht darüber im Menü.
 */
export function planenTitel(t: Dict, thema: Thema): string {
  return fill(t.planenBereich, { bereich: bereichsTitel(t, thema) })
}

/** Das Zeichen eines Bereichs — im Menü und auf der Wahl von „Planung" (T135, T144). */
export const BEREICHS_ZEICHEN: Record<Thema, ZeichenName> = {
  zusammenkuenfte: 'zusammenkuenfte',
  predigtdienst: 'predigtdienst',
  weitere: 'plaene',
}

/** Die Bereiche in der Reihenfolge des Menüs. */
const BEREICHE: readonly Thema[] = ['zusammenkuenfte', 'predigtdienst', 'weitere']

/** Was jemand planen darf — die Karten der Wahl auf „Planung". */
export const planbareBereiche = (r: Rechte): Thema[] => BEREICHE.filter((thema) => darfPlanen(r, thema))

/**
 * **Gibt es die Wahl auf „Planung"?** Nur, wer mehr als einen Bereich plant.
 * Der Gruppenaufseher plant allein die Treffpunkte seiner Gruppe und kommt
 * gleich hinein.
 */
export const hatPlanungsWahl = (r: Rechte): boolean => planbareBereiche(r).length > 1

/** Einen Bereich ansehen — aus dem Menü, mit „Fertig" und dem Kreuz beim Planen. */
export const zumAnsehen = (thema: Thema): AppAction => ({ type: 'navigate', screen: 'programm', thema })

/**
 * Einen Bereich planen. `von` sagt, woher (T144, `planenVon`): „Planen" neben
 * dem Titel gibt `'ansicht'`, die Wahl auf „Planung" `'planung'` (die Seite
 * der Wochen gibt `'wochen'`, `WochenListe`).
 */
export const zumPlanen = (thema: Thema, von?: NonNullable<AppState['planenVon']>): AppAction => ({
  type: 'navigate',
  screen: 'planen',
  thema,
  ...(von ? { von } : {}),
})

/**
 * **Die Wochen der Zusammenkünfte** — von der Wahl auf „Planung" und mit
 * „Alle Wochen" auf dem Start: Wo neben dem Plan Platz für die Wochen ist
 * (`WOCHEN_SPALTE_BREITE`), gleich in den Plan mit der Spalte daneben, sonst
 * auf die Seite der Wochen. `von`: Start, wenn sie von dort kamen — dann führt
 * Zurück auch wieder dorthin, nicht zur Wahl, die man nie gesehen hat.
 */
export const zuDenWochen = (mitSpalte: boolean, von: 'planung' | 'start' = 'planung'): AppAction =>
  mitSpalte
    ? zumPlanen('zusammenkuenfte', von)
    : { type: 'navigate', screen: 'wochen', ...(von === 'start' ? { von } : {}) }

/**
 * **Woher ein Sprung in den Plan kommt** (`planenVon`) — von der Seite der
 * Wochen von dort; aus dem Plan selbst bleibt, woher er kam. Als Zusatz zu
 * `navigate`: ohne Herkunft fehlt das Feld.
 */
export function vonHier({ screen, planenVon }: Pick<AppState, 'screen' | 'planenVon'>): { von?: NonNullable<AppState['planenVon']> } {
  const von = screen === 'wochen' ? 'wochen' : screen === 'planen' ? planenVon : null
  return von ? { von } : {}
}

/** Wohin Zurück beim Planen führt — `null`: Es führt aus dem Planen hinaus (`zumAnsehen`). */
export type ZurueckZiel = 'planung' | 'wochen' | 'start'

/**
 * **Wohin Zurück beim Planen führt** — eine Ebene hinauf, dorthin, woher man
 * kam: die Seite der Wochen zur Wahl oder, wenn sie von Start kam, nach Start;
 * ein Plan von dort zu den Wochen, einer von der Wahl zur Wahl, einer von der
 * Planungs-Karte auf Start nach Start. Am breiten Bildschirm stehen die Wochen
 * neben dem Plan; dann geht es gleich dorthin, woher die Wochen kamen.
 *
 * `null`: kein Bildschirm des Planens, oder das Planen kam aus der Ansicht oder
 * aus einer Mitteilung, oder es gibt keine Wahl — dann beendet „Fertig" es und
 * führt in die Ansicht.
 */
export function zurueckInDerPlanung(
  screen: Screen,
  von: AppState['planenVon'],
  wochenVon: AppState['wochenVon'],
  r: Rechte,
  mitSpalte: boolean,
): ZurueckZiel | null {
  // Die Wochen sehen nur Planer — und die haben immer die Wahl.
  if (screen === 'wochen') return wochenVon === 'start' ? 'start' : 'planung'
  if (screen !== 'planen') return null
  if (von === 'start') return 'start'
  if ((von !== 'planung' && von !== 'wochen') || !hatPlanungsWahl(r)) return null
  if (von === 'planung' || mitSpalte) return 'planung'
  return 'wochen'
}
