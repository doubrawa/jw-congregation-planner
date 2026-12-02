import type { VersandBereich } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import type { AppAction, AppState } from '../app/context'
import { darfPlanen, geplantesThema, rechteVon, type Rechte } from '../data/rechte'
import type { MeetingTab, SlotSelection } from '../data/types'
import { aktiverFsBereich } from './fs-bereiche'

/**
 * Welche Aktionsleiste ein Plan trägt: die der Zusammenkünfte oder die der
 * Treffpunkte einer Woche (T121, Phase 5e).
 */
export type PlanArt = 'zusammenkuenfte' | 'treffpunkte'

/** Was „Plan senden" bei dieser Art Plan verschickt: nur ihre eigenen Plätze. */
export function versandBereichVon(art: PlanArt): VersandBereich {
  return art === 'treffpunkte' ? 'predigtdienst' : 'zusammenkuenfte'
}

/**
 * Aus einer Unteransicht des Plans — „Woche einrichten", die Zusagen der Woche
 * — zurück in den Plan, zur Zusammenkunft unter der Woche.
 */
export const zumPlanDerWoche: AppAction = { type: 'setTab', tab: 'mid' }

/**
 * **Steht eine Unteransicht des Plans offen** — „Woche einrichten" oder die
 * Zusagen, bei dem, der plant? Eine Regel für die Zurück-Taste (`PlanenScreen`)
 * und den Kopf am Handy (`AppShell`), der dann ihren Titel trägt: Sagten beide
 * etwas anderes, führte der Pfeil im Kopf woandershin als die Taste.
 */
export function unteransichtDesPlans(tab: MeetingTab, rechte: Rechte): boolean {
  return (tab === 'edit' || tab === 'zusagen') && rechte.zuteilen
}

/**
 * **Gehört zum Plan die Aktionsleiste — und welche?** Sobald es eine Woche
 * gibt:
 *
 * - zum Plan der **Zusammenkünfte** für den, der zuteilt — nicht zu „Woche
 *   einrichten" und nicht zu den Zusagen der Woche: Beide sind Unteransichten
 *   des Plans, kein Plan einer Zusammenkunft;
 * - zu den **Treffpunkten der Woche** für den, der zuteilt, und für den
 *   Gruppenaufseher, der die Treffpunkte seiner Gruppe besetzt. Die übrigen
 *   Reiter des Predigtdienstes beim Planen (Besuche, Grundplan) haben keine
 *   Woche und keine Leiste.
 */
export function planArt(state: AppState): PlanArt | null {
  if (state.weeks[state.week] === undefined) return null
  const rechte = rechteVon(state)
  const thema = geplantesThema(rechte, state.tab)
  if (!darfPlanen(rechte, thema)) return null
  if (thema === 'zusammenkuenfte') return state.tab === 'mid' || state.tab === 'we' ? 'zusammenkuenfte' : null
  return thema === 'predigtdienst' && aktiverFsBereich(state) === 'treffpunkte' ? 'treffpunkte' : null
}

/**
 * **Steht das Zuteilen in der Spalte rechts statt im Blatt?** (T121, Entwurf
 * `GDesktopPlanen`) — am Desktop bei einem Plan mit Leiste. Dort zeigt
 * `ZuteilenSpalte` die Auswahl, und AppShell öffnet kein Blatt dafür.
 */
export function zuteilenInSpalte(state: AppState, desktop: boolean): boolean {
  return desktop && state.screen === 'planen' && planArt(state) !== null
}

/**
 * **Gehört die Auswahl zum Plan, der gerade zu sehen ist?** Dieselbe Woche,
 * dieselbe Zusammenkunft, oder ein Treffpunkt beim Plan der Treffpunkte. Nach
 * einem Wechsel stünde in der Spalte sonst ein Platz, den man nirgends sieht.
 */
export function auswahlImPlan(state: AppState, sel: SlotSelection | null): boolean {
  if (!sel || sel.wi !== state.week) return false
  const art = planArt(state)
  return sel.kind === 'fs' ? art === 'treffpunkte' : art === 'zusammenkuenfte' && sel.tab === state.tab
}

/** Was eine Auswahl über ihren Platz nur sagt, nicht wo er steht. */
type Beschriftung = 'label' | 'labelRolle' | 'priv' | 'groups' | 'guest'

/**
 * Ein Platz ohne seine Beschriftung — so fragt der Plan, welcher gerade
 * gewählt ist. Aus `SlotSelection` abgeleitet, je Bauform für sich: Bekommt
 * eine Auswahl ein Feld für den Ort dazu, steht es hier mit.
 */
export type PlatzOrt = OhneBeschriftung<SlotSelection>

/** Je Bauform für sich (verteilt über die Vereinigung) — ein `Omit` über alle verlöre `si`, `svc` und `instId`. */
type OhneBeschriftung<S> = S extends SlotSelection ? Omit<S, Beschriftung> : never

/**
 * **Ist dieser Platz gerade gewählt?** Am Desktop hebt der Plan ihn hervor —
 * die Spalte daneben teilt genau ihn zu.
 */
export function istGewaehlt(sel: SlotSelection | null, ort: PlatzOrt): boolean {
  if (!sel || sel.kind !== ort.kind || sel.wi !== ort.wi) return false
  if (sel.kind === 'fs' || ort.kind === 'fs') return sel.kind === 'fs' && ort.kind === 'fs' && sel.instId === ort.instId
  if (sel.tab !== ort.tab) return false
  switch (ort.kind) {
    case 'part':
      return (
        sel.kind === 'part' &&
        sel.si === ort.si &&
        sel.ii === ort.ii &&
        sel.ni === ort.ni &&
        (sel.aux === true) === (ort.aux === true)
      )
    case 'helper':
      return sel.kind === 'helper' && sel.svc === ort.svc && sel.pos === ort.pos
    case 'ratgeber':
      return true
  }
}
