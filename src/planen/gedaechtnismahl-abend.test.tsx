/** @vitest-environment happy-dom */
import { useReducer, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AppDispatchContext, AppStateContext, AppStoreContext, type AppState, useStaticStore } from '../app/context'
import { reducer } from '../app/reducer'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { DashboardScreen } from '../dashboard/DashboardScreen'
import { mahlDienste, mahlSymbole } from '../data/gedaechtnismahl'
import { isSong } from '../data/helpers'
import { platzDerAuswahl } from '../data/plaetze'
import type { MeetingSlotSelection } from '../data/types'
import { WochenBogen } from '../druck/ZusammenkunftBogen'
import { dict, loadOverlay } from '../i18n/ui'
import { ProgrammScreen } from '../programm/ProgrammScreen'
import { AssignSheet } from './AssignSheet'
import { PlanenScreen } from './PlanenScreen'

/**
 * **Der Abend des Gedächtnismahls auf den Bildschirmen** (T243): Er steht an der
 * Stelle des Wochenendes, heißt überall so, und seine Dienste sind die, die der
 * Planer angelegt hat. Seine Regeln prüft `data/gedaechtnismahl.test.ts`.
 *
 * Demo-Woche 28. September – 4. Oktober 2026, das Mahl am Samstag.
 */

const t = dict('de')
const MAHL_WOCHE = 3

// happy-dom kennt kein matchMedia; Blätter und Spalten fragen danach.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s/g, ' ').trim()

let stand: AppState
function Buehne({ start, children }: { start: AppState; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, start)
  stand = state
  const store = useStaticStore(state)
  return (
    <AppDispatchContext.Provider value={dispatch}>
      <AppStoreContext.Provider value={store}>
        <AppStateContext.Provider value={state}>{children}</AppStateContext.Provider>
      </AppStoreContext.Provider>
    </AppDispatchContext.Provider>
  )
}

const zeige = (inhalt: ReactNode, over: Partial<AppState> = {}) =>
  render(
    <Buehne start={{ ...demoZustand(), dataStatus: 'ready', congregationId: 'c1', admin: true, week: MAHL_WOCHE, tab: 'we', terminGewaehlt: true, ...over }}>
      {inhalt}
    </Buehne>,
  )

/** Die gezeigte Woche — der Streifen zeichnet ihre Nachbarn als Vorschau mit. */
const mitte = () => [...document.querySelector('.week-strip')!.children].find((k): k is HTMLElement => !k.hasAttribute('aria-hidden'))!

/** Der Abschnitt mit dieser Überschrift — ohne Rücksicht auf Groß und Klein. */
const abschnitt = (root: ParentNode, name: string) =>
  [...root.querySelectorAll('.prog-abschnitt')].find((a) => text(a.querySelector('.prog-abschnitt-name')).toLowerCase() === name.toLowerCase())

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 28, 9, 0)) // der Montag der Woche
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Planen', () => {
  it('der Reiter trägt Tag und Uhrzeit des Abends; „Automatisch" gibt es dort nicht, unter der Woche schon', () => {
    zeige(<PlanenScreen />)
    expect(text(mitte().querySelector('.meeting-tab.is-active'))).toBe('Samstag 3.10. · 19:30')
    expect(screen.queryByRole('button', { name: t.autoKnopf })).toBeNull()
    cleanup()
    zeige(<PlanenScreen />, { tab: 'mid' })
    expect(screen.getAllByRole('button', { name: t.autoKnopf }).length).toBeGreaterThan(0)
  })

  it('die Dienste des Abends stehen alphabetisch da — keine Mikrofone', () => {
    zeige(<PlanenScreen />)
    const dienste = abschnitt(mitte(), t.hilfsdienste)!
    const zeilen = [...dienste.querySelectorAll('.plan-plaetze > *')].map(text)
    expect(zeilen.map((z) => (z.includes('Garderobe') ? 'Garderobe' : z.includes('Türordner') ? 'Türordner' : z))).toEqual(['Garderobe', 'Türordner', 'Türordner'])
    expect(text(mitte())).not.toContain('Mikrofone')
  })

  it('ein Tipp öffnet genau diesen Platz — auch wenn die Liste anders sortiert ist als gespeichert', () => {
    zeige(<PlanenScreen />)
    const { we } = stand.weeks[MAHL_WOCHE]!
    // Gespeichert steht der Türordner vor der Garderobe, gezeigt dahinter.
    expect(mahlDienste(we).map((d) => d.title)).toEqual(['Türordner', 'Garderobe'])
    const ersteZeile = abschnitt(mitte(), t.hilfsdienste)!.querySelector<HTMLElement>('.plan-plaetze > *')!
    fireEvent.click(ersteZeile.matches('button') ? ersteZeile : ersteZeile.querySelector('button')!)
    const platz = platzDerAuswahl(we, stand.services, stand.slotSel as MeetingSlotSelection)
    expect(platz?.art === 'programm' && platz.item.title).toBe('Garderobe')
  })

  it('das Zuteilen-Blatt nennt den Dienst in der Sprache des Lesers, wie seine Zeile im Plan', async () => {
    await loadOverlay('en')
    const en = dict('en')
    zeige(<PlanenScreen />, { lang: 'en' })
    fireEvent.click([...abschnitt(mitte(), en.hilfsdienste)!.querySelectorAll('button')].find((z) => text(z).includes('Cloakroom'))!)
    const { slotSel } = stand
    cleanup()
    zeige(<AssignSheet sel={slotSel!} />, { lang: 'en' })
    const blatt = screen.getByRole('dialog', { name: 'Cloakroom' })
    expect(text(blatt.querySelector('.sheet-title'))).toBe('Cloakroom')
    expect(text(blatt.querySelector('.zuteilen-abschnitt'))).toBe(en.hilfsdienste)
  })

  it('fehlt Uhrzeit, Ort oder jeder Dienst, führt ein Hinweis in „Woche einrichten"', () => {
    zeige(<PlanenScreen />)
    expect(mitte().querySelector('.mahl-hinweis')).toBeNull()
    cleanup()
    const ohneOrt = reducer({ ...demoZustand(), week: MAHL_WOCHE }, { type: 'setAnlassTermin', patch: { ort: '' } })
    zeige(<PlanenScreen />, { weeks: ohneOrt.weeks })
    const hinweis = mitte().querySelector('.mahl-hinweis')!
    expect(text(hinweis)).toContain(t.mahlFehltNoch)
    fireEvent.click(hinweis.querySelector('button')!)
    expect(stand.tab).toBe('edit')
  })

  it('das Lied lässt sich eintragen und steht dann am Abend, nicht am verdrängten Wochenende', () => {
    zeige(<PlanenScreen />)
    const verdraengt = stand.weeks[MAHL_WOCHE]!.memData?.verdraengt
    const felder = [...mitte().querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')]
    expect(felder).toHaveLength(2)
    fireEvent.change(felder[0]!, { target: { value: '25' } })
    fireEvent.blur(felder[0]!)
    const titel = stand.weeks[MAHL_WOCHE]!.we.sections[0]!.items.map((it) => (isSong(it) ? it.song : it.title)).join(' ')
    expect(titel).toContain('Lied 25')
    expect(stand.weeks[MAHL_WOCHE]!.memData?.verdraengt).toEqual(verdraengt)
  })
})

describe('Programm, Start und Aushang', () => {
  it('das Programm zeigt den Abend mit Ort, seine Dienste darunter und die Gebete einzeln', () => {
    zeige(<ProgrammScreen />, { admin: false })
    expect(text(mitte())).toContain('Stadthalle Musterstadt')
    expect(text(abschnitt(mitte(), 'Gedächtnismahl'))).toMatch(/Ansprache.*Gebet für das Brot.*Gebet für den Wein.*Symbole herumreichen/)
    const dienste = abschnitt(mitte(), t.hilfsdienste)!
    expect([...dienste.querySelectorAll('.prog-dienst-name')].map(text)).toEqual(['Garderobe', 'Türordner'])
    // Der eigene Abschnitt der Dienste steht nicht noch einmal im Programm.
    expect([...mitte().querySelectorAll('.prog-abschnitt-name')].filter((n) => text(n).toLowerCase() === t.hilfsdienste.toLowerCase())).toHaveLength(1)
  })

  it('ohne Dienste gibt es keine leere Karte', () => {
    let s: AppState = { ...demoZustand(), week: MAHL_WOCHE, tab: 'we' }
    for (const dienst of mahlDienste(s.weeks[MAHL_WOCHE]!.we)) s = reducer(s, { type: 'mahlDienstWeg', iid: dienst.iid })
    zeige(<ProgrammScreen />, { weeks: s.weeks })
    expect(abschnitt(mitte(), 'Gedächtnismahl')).toBeDefined()
    expect(abschnitt(mitte(), t.hilfsdienste)).toBeUndefined()
    expect(mahlSymbole(s.weeks[MAHL_WOCHE]!.we)?.names).toHaveLength(4)
  })

  it('„Diese Woche" auf dem Start nennt Abend, Uhrzeit und Ort', () => {
    const { container } = zeige(<DashboardScreen />, { screen: 'start', admin: false, personId: null })
    const woche = text([...container.querySelectorAll('.start-woche')].find((s) => text(s).includes(t.memWoche)))
    expect(woche).toContain('19:30')
    expect(woche).toContain('Stadthalle Musterstadt')
  })

  it('auf dem Aushang steht der Abend — ohne seine Dienste', () => {
    const { container } = zeige(<WochenBogen wi={MAHL_WOCHE} />)
    const blatt = text(container)
    expect(blatt).toContain('Gebet für das Brot')
    expect(blatt).toContain('Stadthalle Musterstadt')
    expect(blatt).not.toContain('Türordner')
    expect(blatt).not.toContain('Garderobe')
  })
})
