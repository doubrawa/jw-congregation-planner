/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import type { MyTask, SubstituteReq } from '../data/types'
import { dict } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import { OeffnenBlatt } from './OeffnenBlatt'

/**
 * **Das Blatt beim Öffnen der App** (T121): offene Zuteilungen zum Bestätigen
 * und — seit T69 — offene Ersatzgesuche. Ein Gesuch erreichte bis dahin nur,
 * wer von selbst unter „Aufgaben" nachsah oder über einen Push hereinkam.
 *
 * Bis zum 12.10.2026 hielt das Blatt, bis alles bestätigt war. Seither legt
 * „Später" es weg; beim nächsten Öffnen liegt es wieder da (das prüft
 * `reducer.test.ts`).
 */

const t = dict('de')

const aufgabe = (id: string, over: Partial<MyTask> = {}): MyTask => ({
  id, title: 'Bibellesung', rolle: '', date: 'Di, 8. September',
  status: 'offen', s89: null, ...over,
})

const gesuch = (key: string, title = 'Mikrofone'): SubstituteReq => ({
  key, svc: 'mik', title, date: 'Di, 8. September', declinedBy: 'Jonas Berger', schonHeute: [],
})

function zeige(over: Partial<AppState>) {
  const dispatch = vi.fn()
  const state: AppState = { ...demoZustand(), ...over }
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>
            <OeffnenBlatt />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  return { dispatch, ...render(<Buehne />) }
}

// Das Herunterwischen der Hülle fragt nach der Bildschirmbreite; jsdom kennt keine.
beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

const karten = (c: HTMLElement) => [...c.querySelectorAll('.oeffnen-aufgabe')]
const text = (root: Element | null, beschriftung: string) =>
  [...(root?.querySelectorAll('button') ?? [])].filter((b) => b.textContent === beschriftung)

describe('Offene Zuteilungen', () => {
  it('jede offene Aufgabe bekommt eine eigene Karte — die bestätigten nicht', () => {
    const { container } = zeige({
      myTasks: [aufgabe('t1'), aufgabe('t2'), aufgabe('t3', { status: 'bestätigt' })],
      substituteReqs: [],
    })
    expect(karten(container)).toHaveLength(2)
    expect(container.querySelector('.sheet-sub')?.textContent).toBe(zahlBinden(`${t.dashZuBest}: 2`))
  })

  it('„Bestätigen" trifft genau die Aufgabe seiner Karte', () => {
    const { container, dispatch } = zeige({ myTasks: [aufgabe('t1'), aufgabe('t2')], substituteReqs: [] })
    fireEvent.click(text(karten(container)[1]!, t.bestaetigen)[0]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'confirmTask', id: 't2' })
  })

  it('„Ich kann nicht" öffnet das Absage-Blatt — ebenso für genau diese Aufgabe', () => {
    const { container, dispatch } = zeige({ myTasks: [aufgabe('t1'), aufgabe('t2')], substituteReqs: [] })
    fireEvent.click(text(karten(container)[0]!, t.kannNicht)[0]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'openAbsage', id: 't1' })
    expect(dispatch.mock.calls.some((c) => c[0].type === 'declineTask')).toBe(false)
  })

  it('„Alle 2 bestätigen" sagt alles auf einmal zu — bei nur einer Aufgabe steht es nicht da', () => {
    const { container, dispatch } = zeige({ myTasks: [aufgabe('t1'), aufgabe('t2')], substituteReqs: [] })
    fireEvent.click(text(container, fill(t.alleNBestaetigen, { n: 2 }))[0]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'confirmAll' })
    cleanup()
    expect(text(zeige({ myTasks: [aufgabe('t1')], substituteReqs: [] }).container, fill(t.alleNBestaetigen, { n: 1 }))).toHaveLength(0)
  })

  it('„Später", Hintergrund und Escape legen es weg — auch mit offenen Zuteilungen', () => {
    const { container, dispatch } = zeige({ myTasks: [aufgabe('t1')], substituteReqs: [] })
    fireEvent.click(text(container, t.spaeter)[0]!)
    fireEvent.click(container.querySelector('.sheet-backdrop')!)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(dispatch.mock.calls.filter((c) => c[0].type === 'closeConfirm')).toHaveLength(3)
  })

  it('ein ✕ hat es nicht — den Ausgang bietet „Später" unten an', () => {
    const { container } = zeige({ myTasks: [aufgabe('t1')], substituteReqs: [] })
    expect(container.querySelector(`[aria-label="${t.a11yClose}"]`)).toBeNull()
  })
})

describe('T69 — das Blatt beim Öffnen zeigt auch Ersatzgesuche', () => {
  it('zeigt ein Gesuch, obwohl nichts zu bestätigen ist — und nennt, wer nicht kann', () => {
    const { container } = zeige({ myTasks: [], substituteReqs: [gesuch('k1')] })
    expect(container.querySelector('.sheet-title')?.textContent).toBe(t.einspringenTitle)
    expect(karten(container)).toHaveLength(1)
    expect(karten(container)[0]?.textContent).toContain('Mikrofone')
    expect(karten(container)[0]?.textContent).toContain('Jonas Berger')
  })

  /*
   * **Eine Aufgabe je Blatt.** Mit fünf Aufgaben und vier Gesuchen standen 20
   * Knöpfe im Blatt, und „Alle bestätigen" erst unter den Gesuchen.
   */
  it('stehen eigene Aufgaben offen, sind die Gesuche eine Zeile darunter — ohne eigene Knöpfe', () => {
    const { container } = zeige({ myTasks: [aufgabe('t1'), aufgabe('t2')], substituteReqs: [gesuch('k1'), gesuch('k2', 'Ton')] })
    expect(karten(container)).toHaveLength(2)
    expect(text(container, t.uebernehmen)).toHaveLength(0)
    expect(text(container, t.neinDanke)).toHaveLength(0)
    const zeile = container.querySelector<HTMLButtonElement>('.oeffnen-einspringen')!
    expect(zeile.querySelector('.oeffnen-titel')?.textContent).toBe(zahlBinden(`${t.einspringenTitle}: 2`))
    // Alle Knöpfe des Blatts: je Aufgabe zwei, die Zeile, „Alle 2 bestätigen", „Später".
    expect(container.querySelectorAll('button')).toHaveLength(7)
  })

  it('die Zeile führt zu „Freie Plätze", gleich zum Einspringen — und legt das Blatt weg', () => {
    const { container, dispatch } = zeige({ myTasks: [aufgabe('t1')], substituteReqs: [gesuch('k1')] })
    fireEvent.click(container.querySelector('.oeffnen-einspringen')!)
    expect(dispatch.mock.calls.map(([a]) => a)).toEqual([
      { type: 'closeConfirm' },
      { type: 'navigate', screen: 'freie', abschnitt: 'einspringen' },
    ])
  })

  it('Gegenprobe: ohne eigene offene Aufgabe keine Zeile — das Blatt legt die Gesuche selbst vor', () => {
    const { container } = zeige({ myTasks: [], substituteReqs: [gesuch('k1')] })
    expect(container.querySelector('.oeffnen-einspringen')).toBeNull()
    expect(text(container, t.uebernehmen)).toHaveLength(1)
  })

  it('„Übernehmen" legt das Gesuch erst im Blatt vor — eingetragen wird dort (T185)', () => {
    const { container, dispatch } = zeige({ myTasks: [], substituteReqs: [gesuch('k1')] })
    fireEvent.click(text(container, t.uebernehmen)[0]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'openUebernehmen', auswahl: { art: 'gesuch', key: 'k1' } })
    expect(dispatch.mock.calls.some((c) => c[0].type === 'takeSubstitute')).toBe(false)
  })

  it('„Nein, danke" lehnt genau das Gesuch seiner Karte ab (1.11.2026)', () => {
    // Bis dahin gab es nur „Später", und das Blatt fragte bei jedem Öffnen neu.
    const { container, dispatch } = zeige({ myTasks: [], substituteReqs: [gesuch('k1'), gesuch('k2', 'Ton')] })
    fireEvent.click(text(karten(container)[1]!, t.neinDanke)[0]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'gesuchAblehnen', key: 'k2' })
    expect(dispatch.mock.calls.some((c) => c[0].type === 'takeSubstitute' || c[0].type === 'closeConfirm')).toBe(false)
  })

  it('ein abgelehntes Gesuch steht nicht mehr im Blatt — die übrigen schon', () => {
    const { container } = zeige({
      myTasks: [],
      substituteReqs: [{ ...gesuch('k1'), abgelehnt: true }, gesuch('k2', 'Ton')],
    })
    expect(karten(container)).toHaveLength(1)
    expect(container.textContent).not.toContain('Mikrofone')
    expect(container.textContent).toContain('Ton')
    cleanup()
    // Alle abgelehnt: keine Zeile „Einspringen" unter den Zuteilungen.
    const nurAbgelehnt = zeige({ myTasks: [aufgabe('t1')], substituteReqs: [{ ...gesuch('k1'), abgelehnt: true }] })
    expect(nurAbgelehnt.container.querySelector('.oeffnen-einspringen')).toBeNull()
  })

  it('was ich an dem Tag schon habe, steht vor dem Zusagen da', () => {
    const { container } = zeige({
      myTasks: [],
      substituteReqs: [{ ...gesuch('k1'), schonHeute: [{ text: 'Vorsitz', lang: 'u' }] }],
    })
    expect(container.querySelector('.hinweis-schon')?.textContent).toContain('Vorsitz')
  })
})
