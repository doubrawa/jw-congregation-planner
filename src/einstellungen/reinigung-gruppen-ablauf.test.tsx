/** @vitest-environment happy-dom */
import { useReducer } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { reducer } from '../app/reducer'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { KEINE_ABWESENHEIT } from '../data/absence'
import type { SlotSelection, Week } from '../data/types'
import { neuerPlan } from '../data/weitere-plaene'
import { DE } from '../i18n/de'
import { fill } from '../i18n/useT'
import { kandidaten } from '../planen/kandidaten'
import { HilfsdienstBlatt } from './HilfsdienstBlatt'

/**
 * **Anwendungsfall (18.10.2026):** Der Admin tippt in den Einstellungen auf
 * die Reinigung, und es stehen alle Gruppen da, je mit Schalter — wie bei den
 * übrigen Hilfsdiensten die Personen. Er schaltet Gruppe 2 ab. Von da an
 * reinigt sie nicht mehr: „Automatisch" überspringt sie Woche für Woche, beim
 * Zuteilen steht sie nicht zur Wahl, und in den Weiteren Plänen verteilt
 * „Beginnen mit" die Wochen des Königreichssaals ohne sie. Schaltet er sie
 * wieder an, ist sie wieder dabei.
 *
 * Durch das echte Blatt und den echten Reducer — der Schalter muss bis in die
 * Rotation wirken, nicht nur im Blatt umspringen.
 */

vi.mock('../lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))

// Das Blatt lässt sich nach unten wegwischen; die Geste fragt zuerst, ob wir am
// Schreibtisch sitzen. jsdom kennt matchMedia nicht — hier: kein Schreibtisch.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia

// „Ganze Woche" meint, was noch kommt — die Uhr steht vor den Demo-Wochen.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** Die Demo-Versammlung (vier Gruppen) mit leerer Reinigung in allen Wochen — zu verteilen ist alles. */
function ohneReinigung(): AppState {
  const demo = demoZustand()
  const leer = (w: Week): Week => ({
    ...w,
    mid: { ...w.mid, helpers: { ...w.mid.helpers, rein: [] } },
    we: { ...w.we, helpers: { ...w.we.helpers, rein: [] } },
  })
  return { ...demo, dataStatus: 'ready', admin: true, weeks: demo.weeks.map(leer) }
}

/** Das Blatt der Reinigung über dem echten Reducer — `zustand()` liest, was die Schalter angerichtet haben. */
function blattDerReinigung(start: AppState) {
  let aktuell = start
  function Buehne() {
    const [state, dispatch] = useReducer(reducer, start)
    aktuell = state
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>
            <HilfsdienstBlatt svcKey="rein" />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  const { container } = render(<Buehne />)
  const schalter = (name: string) => container.querySelector<HTMLElement>(`[role="switch"][aria-label="${name}"]`)!
  return { container, schalter, zustand: () => aktuell }
}

/** Wen „Automatisch" in jeder Woche zur Reinigung einteilt (Hilfsdienste, ganze Woche). */
function automatisch(state: AppState): string[] {
  return state.weeks.map((_w, wi) => {
    const nachher = reducer({ ...state, week: wi }, { type: 'autoAssign', scope: 'helpers', umfang: 'woche' })
    return nachher.weeks[wi]?.mid.helpers.rein?.[0]?.name ?? ''
  })
}

/** Was das Zuteilen-Blatt am Platz der Reinigung zur Wahl stellt — ab der Gruppe, die in dieser Woche dran ist. */
function zurWahl(state: AppState): string[] {
  const sel: SlotSelection = {
    kind: 'helper', wi: 0, tab: 'mid', svc: 'rein', pos: 0, priv: null, groups: true, label: 'Reinigung',
  }
  return kandidaten(state, sel, KEINE_ABWESENHEIT, DE, (s) => s).map((c) => c.name)
}

/** Wen „Beginnen mit Gruppe 1" in einem Plan des Königreichssaals einteilt — ein Vierteljahr ab dieser Woche. */
function imKoenigreichssaal(state: AppState): string[] {
  const plan = neuerPlan('pl-saal', new Date())
  const vorher: AppState = { ...state, plaene: [plan], planEintraege: [] }
  const nachher = reducer(vorher, { type: 'wpGruppenVerteilen', planId: plan.id, abGruppe: state.groups[0]!.id })
  return nachher.planEintraege.map((e) => state.groups.find((g) => g.id === e.grp)?.name ?? '')
}

describe('Gruppe 2 aus der Reinigung nehmen — und wieder hinein', () => {
  it('vorher reinigen alle vier reihum, und alle stehen zur Wahl', () => {
    const vorher = ohneReinigung()
    expect(new Set(automatisch(vorher))).toEqual(new Set(['Gruppe 1', 'Gruppe 2', 'Gruppe 3', 'Gruppe 4']))
    expect(zurWahl(vorher)).toEqual(['Gruppe 2', 'Gruppe 3', 'Gruppe 4', 'Gruppe 1'])
    // In derselben Folge, in der „Automatisch" sie Woche für Woche einteilt.
    expect(zurWahl(vorher)).toEqual(automatisch(vorher))
    expect(imKoenigreichssaal(vorher).slice(0, 4)).toEqual(['Gruppe 1', 'Gruppe 2', 'Gruppe 3', 'Gruppe 4'])
  })

  it('abgeschaltet reinigt sie in keiner Woche mehr und steht beim Zuteilen nicht zur Wahl', () => {
    const { container, schalter, zustand } = blattDerReinigung(ohneReinigung())
    expect(container.querySelector('.sheet-sub')?.textContent).toBe(`${DE.gruppenRotation} · ${fill(DE.gruppenN, { n: 4 })}`)

    fireEvent.click(schalter('Gruppe 2'))

    expect(schalter('Gruppe 2').getAttribute('aria-checked')).toBe('false')
    expect(container.querySelector('.sheet-sub')?.textContent).toBe(`${DE.gruppenRotation} · ${fill(DE.gruppenN, { n: 3 })}`)
    const folge = automatisch(zustand())
    expect(folge).not.toContain('Gruppe 2')
    expect(new Set(folge)).toEqual(new Set(['Gruppe 1', 'Gruppe 3', 'Gruppe 4']))
    expect(zurWahl(zustand())).toEqual(folge.slice(0, 3))
    expect(imKoenigreichssaal(zustand()).slice(0, 4)).toEqual(['Gruppe 1', 'Gruppe 3', 'Gruppe 4', 'Gruppe 1'])
  })

  it('wieder angeschaltet ist sie wieder dabei — in der Rotation wie in der Wahl', () => {
    const { schalter, zustand } = blattDerReinigung(ohneReinigung())
    fireEvent.click(schalter('Gruppe 2'))
    fireEvent.click(schalter('Gruppe 2'))

    expect(schalter('Gruppe 2').getAttribute('aria-checked')).toBe('true')
    expect(automatisch(zustand())).toContain('Gruppe 2')
    expect(zurWahl(zustand())).toEqual(['Gruppe 2', 'Gruppe 3', 'Gruppe 4', 'Gruppe 1'])
    expect(imKoenigreichssaal(zustand()).slice(0, 2)).toEqual(['Gruppe 1', 'Gruppe 2'])
  })

  it('die übrigen Gruppen behalten ihren Schalter — einer schaltet genau seine Gruppe', () => {
    const { schalter, zustand } = blattDerReinigung(ohneReinigung())
    fireEvent.click(schalter('Gruppe 3'))
    expect(zustand().groups.map((g) => Boolean(g.ohneReinigung))).toEqual([false, false, true, false])
  })
})

/** Die Reinigung mit `plaetze` Plätzen, ab `gruppen` Gruppen der Demo-Versammlung. */
function mitPlaetzen(plaetze: number, gruppen = 4): AppState {
  const state = ohneReinigung()
  return {
    ...state,
    services: state.services.map((s) => (s.key === 'rein' ? { ...s, count: plaetze } : s)),
    groups: state.groups.slice(0, gruppen),
  }
}

/** Was nach „Automatisch" (ganze Woche) an den Reinigungs-Plätzen beider Tage steht. */
function plaetzeNachAutomatik(state: AppState, wi: number): { mid: string[]; we: string[] } {
  const nachher = reducer({ ...state, week: wi }, { type: 'autoAssign', scope: 'helpers', umfang: 'woche' })
  const namen = (tab: 'mid' | 'we') => (nachher.weeks[wi]?.[tab].helpers.rein ?? []).map((p) => p.name)
  return { mid: namen('mid'), we: namen('we') }
}

/** Was das Zuteilen-Blatt am Platz `pos` vorschlägt. */
function vorschlag(state: AppState, pos: number): string | undefined {
  const sel: SlotSelection = { kind: 'helper', wi: 0, tab: 'mid', svc: 'rein', pos, priv: null, groups: true, label: 'Reinigung' }
  return kandidaten(state, sel, KEINE_ABWESENHEIT, DE, (s) => s).find((c) => c.vorschlag)?.name
}

/** Der Stand, in dem an Platz `pos` der ersten Woche schon `name` steht. */
function vonHand(state: AppState, pos: number, name: string): AppState {
  const sel: SlotSelection = { kind: 'helper', wi: 0, tab: 'mid', svc: 'rein', pos, priv: null, groups: true, label: 'Reinigung' }
  return reducer({ ...state, slotSel: sel }, { type: 'assign', name })
}

describe('Reinigung mit zwei Plätzen: die Gruppen wechseln fortlaufend', () => {
  it('eine Woche 3 und 4, die nächste 1 und 2, dann wieder von vorn — beide Tage gleich', () => {
    const state = mitPlaetzen(2)
    const wochen = [0, 1, 2].map((wi) => plaetzeNachAutomatik(state, wi))
    expect(wochen.map((w) => w.mid)).toEqual([
      ['Gruppe 3', 'Gruppe 4'],
      ['Gruppe 1', 'Gruppe 2'],
      ['Gruppe 3', 'Gruppe 4'],
    ])
    for (const w of wochen) expect(w.we).toEqual(w.mid)
  })

  it('der Vorschlag nennt je Platz dieselbe Gruppe wie „Automatisch"', () => {
    const state = mitPlaetzen(2)
    expect([vorschlag(state, 0), vorschlag(state, 1)]).toEqual(plaetzeNachAutomatik(state, 0).mid)
  })

  it('steht die Gruppe des anderen Platzes schon dort, kommt sie nicht ein zweites Mal', () => {
    const state = vonHand(mitPlaetzen(2), 0, 'Gruppe 4')
    expect(vorschlag(state, 1)).toBe('Gruppe 3')
    expect(plaetzeNachAutomatik(state, 0).mid).toEqual(['Gruppe 4', 'Gruppe 3'])
  })

  it('weniger Gruppen als Plätze: der Rest bleibt offen, mit der Zahl der Gruppen als Grund', () => {
    const state = mitPlaetzen(2, 1)
    expect(plaetzeNachAutomatik(state, 0).mid).toEqual(['Gruppe 1', ''])
    expect(vorschlag(state, 1)).toBeUndefined()
    const nachher = reducer(state, { type: 'autoAssign', scope: 'helpers' })
    expect(nachher.autoErgebnis?.offen.some((key) => key.endsWith('|helper|rein|1'))).toBe(true)
  })

  it('ohne angelegte Gruppen über „Gruppe 1–3", ebenfalls nie doppelt', () => {
    const [a, b] = plaetzeNachAutomatik(mitPlaetzen(2, 0), 0).mid
    expect(a).not.toBe(b)
    expect(plaetzeNachAutomatik(mitPlaetzen(4, 0), 0).mid[3]).toBe('')
  })
})
