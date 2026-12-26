/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { reducer } from '../app/reducer'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import type { Section, Service, Week } from '../data/types'
import { dict } from '../i18n/ui'
import { zahlBinden } from '../i18n/zahl-binden'
import { AutomatischBlatt } from './AutomatischBlatt'

/**
 * **Automatisch zuteilen** (T121, Phase 5c, Entwurf `GAutomatisch`) — das Blatt
 * hinter „Automatisch" in der Aktionsleiste: welche Bereiche, wie weit sie
 * besetzt sind, und ob nur der gezeigte Tag oder die ganze Woche (Entscheid
 * vom 13.10.2026). Was die Aktionen in den Wochen bewirken, prüfen
 * `reducer.test.ts` und `planning.test.ts`; hier, was das Blatt zählt und
 * welche Aktion es schickt.
 */

const t = dict('de')

// Das Blatt lässt sich nach unten wegwischen; die Geste fragt zuerst, ob wir am
// Schreibtisch sitzen. jsdom kennt matchMedia nicht — hier: kein Schreibtisch.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia

const DIENSTE: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 2, groups: false }]

/** Zwei Programmplätze, einer besetzt — und ein Gastredner, den „Automatisch" nie anfasst. */
const programm = (besetzt: boolean): Section[] => [
  {
    label: 'SCHÄTZE AUS GOTTES WORT', farbe: 'petrol',
    items: [
      { iid: 'i1', num: 1, title: 'Schätze', meta: '10 Min.', names: [{ name: besetzt ? 'Anton Abel' : '' }] },
      { iid: 'i2', num: 2, title: 'Perlen', meta: '10 Min.', names: [{ name: '' }] },
      { iid: 'i3', num: 3, title: 'Vortrag', meta: '30 Min.', names: [{ name: '', rolle: 'Gastredner' }] },
    ],
  },
]

// „Ganze Woche" meint, was noch kommt — die Uhr steht vor der Woche der Probe.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
})
afterEach(() => {
  vi.useRealTimers()
})

function woche(over: Partial<Week> = {}): Week {
  return {
    range: '7.–13. September', book: 'JEREMIA 32', start: '2026-09-07',
    mid: { date: '', end: '20:45', sections: programm(true), helpers: { mik: [] } },
    we: { date: '', end: '11:45', sections: programm(false), helpers: { mik: [{ name: 'Bruno Berg' }] } },
    ...over,
  }
}

function zeige(over: Partial<AppState> = {}) {
  const dispatch = vi.fn()
  const onClose = vi.fn()
  const state: AppState = {
    ...demoZustand(),
    screen: 'planen', tab: 'mid', dataStatus: 'ready', admin: true,
    services: DIENSTE, weeks: [woche()], week: 0,
    congregation: { name: 'Nordheim', hall: 'Saal', times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
    ...over,
  }
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>
            <AutomatischBlatt onClose={onClose} />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  render(<Buehne />)
  return { dispatch, onClose }
}

const blatt = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const bereiche = () => [...blatt().querySelectorAll<HTMLElement>('.auto-bereich')]
const stand = () => bereiche().map((b) => b.querySelector('.klein-text')?.textContent)
const kaestchen = () => bereiche().map((b) => b.querySelector<HTMLInputElement>('input')!)
const knopf = (text: string) => [...blatt().querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text)!
const zuteilen = () => knopf(t.spurZuteilen)

afterEach(cleanup)

describe('Was das Blatt zählt', () => {
  it('die Bereiche mit ihrer Besetzung am gezeigten Tag — ohne den Gastredner', () => {
    zeige()
    expect(blatt().getAttribute('aria-label')).toBe(t.autoTitel)
    expect(bereiche().map((b) => b.querySelector('.auto-bereich-name')?.textContent)).toEqual([t.autoAufgaben, t.hilfsdienste])
    expect(stand()).toEqual([`${t.saalBesetzung}: 1/2`, `${t.saalBesetzung}: 0/2`].map(zahlBinden))
  })

  it('der Tag heißt, wie er heißt — „Nur Dienstag"', () => {
    zeige()
    expect(knopf(t.autoNurTag.replace('{tag}', 'Dienstag'))).toBeDefined()
  })

  it('„Ganze Woche" zählt beide Zusammenkünfte', () => {
    zeige()
    fireEvent.click(knopf(t.ganzeWoche))
    expect(stand()).toEqual([`${t.saalBesetzung}: 1/4`, `${t.saalBesetzung}: 1/4`].map(zahlBinden))
  })

  it('eine ausgefallene Zusammenkunft zählt in der ganzen Woche nicht mit (T30)', () => {
    zeige({ weeks: [woche({ dev: { we: { cancelled: true } } })] })
    fireEvent.click(knopf(t.ganzeWoche))
    expect(stand()).toEqual([`${t.saalBesetzung}: 1/2`, `${t.saalBesetzung}: 0/2`].map(zahlBinden))
  })
})

describe('Was das Blatt schickt', () => {
  it('vorgewählt ist, wo am Tag etwas offen ist — „Zuteilen" schickt beides und schließt', () => {
    const { dispatch, onClose } = zeige()
    expect(kaestchen().map((k) => k.checked)).toEqual([true, true])
    fireEvent.click(zuteilen())
    expect(dispatch).toHaveBeenCalledWith({ type: 'autoAssign', scope: 'all', umfang: 'tag' })
    expect(onClose).toHaveBeenCalled()
  })

  it('ein Bereich allein, für die ganze Woche', () => {
    const { dispatch } = zeige()
    fireEvent.click(kaestchen()[0]!)
    fireEvent.click(knopf(t.ganzeWoche))
    fireEvent.click(zuteilen())
    expect(dispatch).toHaveBeenCalledWith({ type: 'autoAssign', scope: 'helpers', umfang: 'woche' })
  })

  /** Die Aufgaben am Dienstag voll besetzt: nur noch der besetzte Punkt. */
  const aufgabenVoll = (): Week => {
    const w = woche()
    const abschnitt = w.mid.sections[0]
    if (!abschnitt) throw new Error('Testaufbau: Abschnitt fehlt')
    abschnitt.items = abschnitt.items.slice(0, 1)
    return w
  }

  it('ist ein Bereich am Tag voll, ist er nicht vorgewählt', () => {
    zeige({ weeks: [aufgabenVoll()] })
    expect(kaestchen().map((k) => k.checked)).toEqual([false, true])
  })

  it('„Ganze Woche" wählt mit vor, was nur am anderen Tag offen ist — sonst bliebe es liegen, ohne dass es jemand merkt', () => {
    const { dispatch } = zeige({ weeks: [aufgabenVoll()] })
    fireEvent.click(knopf(t.ganzeWoche))
    expect(kaestchen().map((k) => k.checked)).toEqual([true, true])
    fireEvent.click(zuteilen())
    expect(dispatch).toHaveBeenCalledWith({ type: 'autoAssign', scope: 'all', umfang: 'woche' })
  })

  it('zurück auf den Tag, gilt wieder dessen Vorwahl; was der Planer selbst abwählt, bleibt in jedem Umfang ab', () => {
    zeige({ weeks: [aufgabenVoll()] })
    fireEvent.click(knopf(t.ganzeWoche))
    fireEvent.click(knopf(t.autoNurTag.replace('{tag}', 'Dienstag')))
    expect(kaestchen().map((k) => k.checked)).toEqual([false, true])
    fireEvent.click(kaestchen()[1]!)
    fireEvent.click(knopf(t.ganzeWoche))
    expect(kaestchen().map((k) => k.checked)).toEqual([false, false])
  })

  it('ist im gewählten Bereich nichts offen, ist „Zuteilen" gesperrt', () => {
    zeige({ weeks: [aufgabenVoll()] })
    fireEvent.click(kaestchen()[0]!)
    fireEvent.click(kaestchen()[1]!)
    expect(kaestchen().map((k) => k.checked)).toEqual([true, false])
    expect(zuteilen().disabled).toBe(true)
  })

  it('ohne Wahl gibt es nichts zu tun', () => {
    const { dispatch } = zeige()
    for (const k of kaestchen()) fireEvent.click(k)
    expect(zuteilen().disabled).toBe(true)
    fireEvent.click(zuteilen())
    expect(dispatch).not.toHaveBeenCalled()
  })
})

/**
 * **Beim Zuteilen nicht auch noch leeren** (Betreiber: „muss man beim zuteilen
 * unbedingt gleichzeitig vorher noch leeren können - nein"). Neben „Zuteilen"
 * stand „Leeren: Hilfsdienste · Sonntag" — am Handy dreizeilig, eine zweite,
 * zerstörende Handlung im selben Blatt. Zurück geht es jetzt über
 * „Rückgängig" in der Meldung danach (`reducer.test.ts`).
 */
describe('Das Blatt hat eine Handlung', () => {
  it('unten stehen nur „Zuteilen" und „Abbrechen" — „Abbrechen" schließt, ohne etwas zu schicken', () => {
    const { dispatch, onClose } = zeige()
    const fuss = [...blatt().querySelectorAll('.sheet-fuss button')]
    expect(fuss.map((b) => b.textContent)).toEqual([t.spurZuteilen, t.abbrechen])
    fireEvent.click(knopf(t.abbrechen))
    expect(onClose).toHaveBeenCalled()
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('kein Knopf im Blatt leert etwas', () => {
    zeige()
    const woerter = [...blatt().querySelectorAll('button')].map((b) => b.textContent ?? '')
    expect(woerter.some((w) => /leer/i.test(w))).toBe(false)
  })
})

describe('Gewesene Tage der laufenden Woche', () => {
  // Donnerstag: Der Dienstag ist vorbei, der Sonntag kommt noch.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-10T10:00:00') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const helfer = (w: Week, tab: 'mid' | 'we') => (w[tab].helpers.mik ?? []).filter((p) => p.name).length
  const zuteilen = (umfang: 'tag' | 'woche') => {
    const state: AppState = { ...demoZustand(), dataStatus: 'ready', admin: true, services: DIENSTE, weeks: [woche()], week: 0, tab: 'mid' }
    return reducer(state, { type: 'autoAssign', scope: 'helpers', umfang }).weeks[0]!
  }

  it('lässt „Ganze Woche" sie aus — der kommende Tag wird besetzt', () => {
    const nachher = zuteilen('woche')
    expect(helfer(nachher, 'mid')).toBe(0)
    expect(helfer(nachher, 'we')).toBe(2)
  })

  it('wer den gewesenen Tag selbst wählt, trägt ihn nach', () => {
    expect(helfer(zuteilen('tag'), 'mid')).toBe(2)
  })

  it('zählt das Blatt für die ganze Woche nur, was der Knopf tut', () => {
    zeige()
    fireEvent.click(knopf(t.ganzeWoche))
    expect(stand()).toEqual([zahlBinden('Besetzung: 0/2'), zahlBinden('Besetzung: 1/2')])
  })
})
