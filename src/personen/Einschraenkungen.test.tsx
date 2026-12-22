/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useReducer } from 'react'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { bestaetigen } from '../../tests/zwei-tipps'
import { AppDispatchContext, AppStateContext, AppStoreContext, useStaticStore, type AppState } from '../app/context'
import { reducer } from '../app/reducer'
import { emptyQualifications } from '../data/helpers'
import type { Einschraenkungen, Person } from '../data/types'
import { APP_LANGS } from '../i18n/langs'
import { dict, loadOverlay } from '../i18n/ui'
import { zahlBinden } from '../i18n/zahl-binden'
import { PersonDetail } from './PersonDetail'

/**
 * **Einschränkungen bei der Person** — Karte und Blatt.
 *
 * Der Planer stellt ein, was er sonst im Kopf hätte: nur in geraden Wochen, nur
 * sonntags, nie zusammen mit jemand Bestimmtem. Jeder Tipp gilt sofort; das
 * Paar steht danach bei beiden. Lesen dürfen es nur Admin und Planer — die
 * Karte steht deshalb bei niemandem sonst, auch nicht als leere.
 *
 * Gemessen wird am Montag, dem 7. September 2026 — KW 37, ungerade.
 */

vi.mock('../lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))

const t = dict('de')

const person = (id: string, fn: string, ln: string): Person => ({
  id, fn, ln, role: 'verkuendiger', female: false, priv: emptyQualifications(), grp: null,
})
const ANNA = person('p-a', 'Anna', 'Alt')
const BERND = person('p-b', 'Bernd', 'Brand')
const CLARA = person('p-c', 'Clara', 'Cohn')

function zustand(over: Partial<AppState> = {}): AppState {
  return {
    ...demoZustand(),
    screen: 'personen', dataStatus: 'ready', congregationId: 'c1', userId: 'u1',
    admin: false, zuteiler: true,
    persons: [CLARA, ANNA, BERND], groups: [], members: [], anmeldeLinks: [],
    weeks: [], fsWeeks: [], absences: [], planerNotizen: {}, selectedPersonId: BERND.id,
    ...over,
  }
}

/** Die Person mit dem echten Reducer. */
function starte(over: Partial<AppState> = {}, wer = BERND) {
  let jetzt = zustand(over)
  function App() {
    const [state, dispatch] = useReducer(reducer, jetzt)
    jetzt = state
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>
            <PersonDetail person={wer} />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  return { ...render(<App />), regeln: (): Einschraenkungen => jetzt.einschraenkungen }
}

const karte = () => [...document.querySelectorAll<HTMLElement>('.karte')].find((k) => k.querySelector('.karte-titel')?.textContent === t.einschraenkungen)
const zeilen = () =>
  [...(karte()?.querySelectorAll('.einschr-zeile') ?? [])].map((z) => [...z.children].map((s) => s.textContent))
const blatt = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${t.einschraenkungen}"]`)
const oeffne = () => {
  fireEvent.click(karte()!.querySelector('button')!)
  return blatt()!
}
/** Ein Feld des Blatts, erkannt an seiner Beschriftung. */
const wahl = (feld: string) => blatt()!.querySelector<HTMLElement>(`[role="group"][aria-label="${feld}"]`)!
const tippe = (feld: string, text: string) =>
  fireEvent.click([...wahl(feld).querySelectorAll('button')].find((b) => b.textContent === text)!)
const gewaehlt = (feld: string) => wahl(feld).querySelector('[aria-pressed="true"]')?.textContent
const dazu = () => blatt()!.querySelector<HTMLSelectElement>('select')!

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 7, 9))
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Die Karte', () => {
  it('zeigt jede Einschränkung mit dem, was der Planer dazu wissen will', () => {
    starte({ einschraenkungen: { wann: { 'p-b': { wochen: 'gerade', tab: 'we' } }, nichtZusammen: [['p-b', 'p-c'], ['p-a', 'p-b']] } })
    expect(zeilen()).toEqual([
      ['Nur in geraden Wochen', zahlBinden('als Nächstes 14.–20. September')],
      ['Nur sonntags'],
      // Nach dem Namen geordnet, nicht in der Folge des Eintragens.
      ['Nicht zusammen mit Anna Alt', t.einschrNieBeide],
      ['Nicht zusammen mit Clara Cohn', t.einschrNieBeide],
    ])
    expect(karte()?.textContent).toContain(t.einschrGilt)
    expect(karte()?.querySelector('button')?.textContent).toBe(t.aendern)
  })

  it('ohne Einschränkung sagt sie, wozu es sie gibt', () => {
    starte()
    expect(zeilen()).toEqual([])
    expect(karte()?.textContent).toContain(t.einschrHint)
    expect(karte()?.querySelector('button')?.textContent).toBe(t.hinzufuegenKnopf)
  })

  it('steht nur bei Admin und Planer, und nicht mit einem alten Stand — dort hieße „keine" bloß „nicht geladen"', () => {
    starte({ admin: true, zuteiler: false })
    expect(karte()).toBeDefined()
    cleanup()
    starte({ zuteiler: false })
    expect(karte()).toBeUndefined()
    cleanup()
    starte({ staleAt: Date.now() })
    expect(karte()).toBeUndefined()
  })

  it('richtet sich nach der Zeit der Versammlung: Wechselt sie auf Mittwoch, steht Mittwoch da', () => {
    const congregation = { name: 'Test', hall: 'Saal', times: { mid: { wd: 3, time: '19:00' }, we: { wd: 6, time: '10:00' } } }
    starte({ congregation, einschraenkungen: { wann: { 'p-b': { tab: 'mid' } }, nichtZusammen: [] } })
    expect(zeilen()).toEqual([['Nur mittwochs']])
  })
})

describe('Das Blatt', () => {
  it('die Wochen: ein Tipp gilt sofort und nennt die nächsten — „Jede" hebt ihn auf', () => {
    const { regeln } = starte()
    oeffne()
    expect(gewaehlt(t.wochenLbl)).toBe('Jede')
    tippe(t.wochenLbl, 'Gerade')
    expect(regeln().wann).toEqual({ 'p-b': { wochen: 'gerade' } })
    expect(blatt()?.textContent).toContain(zahlBinden('KW 38, 40, 42 · als Nächstes 14.–20. September'))
    // Die laufende Woche ist ungerade: Dann fängt es mit ihr an.
    tippe(t.wochenLbl, 'Ungerade')
    expect(blatt()?.textContent).toContain(zahlBinden('KW 37, 39, 41 · als Nächstes 7.–13. September'))
    tippe(t.wochenLbl, 'Jede')
    expect(regeln().wann).toEqual({})
    expect(blatt()?.textContent).not.toContain('KW')
  })

  it('die Tage heißen wie die der Versammlung und lassen die Wochen in Ruhe', () => {
    const { regeln } = starte({ einschraenkungen: { wann: { 'p-b': { wochen: 'gerade' } }, nichtZusammen: [] } })
    oeffne()
    expect([...wahl(t.einschrTage).querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Beide', 'Dienstag', 'Sonntag'])
    tippe(t.einschrTage, 'Dienstag')
    expect(regeln().wann).toEqual({ 'p-b': { wochen: 'gerade', tab: 'mid' } })
    tippe(t.einschrTage, 'Beide')
    expect(regeln().wann).toEqual({ 'p-b': { wochen: 'gerade' } })
  })

  it('„+ Person" bietet alle anderen an, alphabetisch — wer schon getrennt ist, fehlt', () => {
    const { regeln } = starte()
    oeffne()
    const zurWahl = () => [...dazu().options].slice(1).map((o) => o.textContent)
    expect(zurWahl()).toEqual(['Anna Alt', 'Clara Cohn'])
    fireEvent.change(dazu(), { target: { value: 'p-c' } })
    expect(regeln().nichtZusammen).toEqual([['p-b', 'p-c']])
    expect(zurWahl()).toEqual(['Anna Alt'])
    expect(dazu().value, 'der Knopf steht wieder auf „Person"').toBe('')
  })

  it('die Auswahl heißt, wie sie aussieht: Wer „Person" sagt, trifft sie, und das Vorleseprogramm nennt, wofür', () => {
    starte()
    oeffne()
    const name = dazu().getAttribute('aria-labelledby')!.split(' ').map((id) => document.getElementById(id)?.textContent)
    expect(name).toEqual([t.einschrNichtMitTitel, t.person])
  })

  it('das Paar steht auch bei der anderen Person und lässt sich dort lösen — mit Rückfrage', () => {
    const { regeln } = starte({ einschraenkungen: { wann: {}, nichtZusammen: [['p-b', 'p-c']] } }, CLARA)
    expect(zeilen()).toEqual([['Nicht zusammen mit Bernd Brand', t.einschrNieBeide]])
    oeffne()
    const weg = blatt()!.querySelector<HTMLButtonElement>('.person-familie-weg')!
    expect(weg.getAttribute('aria-label')).toBe(`Bernd Brand: ${t.a11yRemove}`)
    act(() => weg.click())
    expect(regeln().nichtZusammen, 'der erste Tipp fragt nur').toHaveLength(1)
    bestaetigen(weg)
    expect(regeln().nichtZusammen).toEqual([])
  })

  it('„Fertig" schließt es — gespeichert ist da schon alles', () => {
    starte()
    oeffne()
    fireEvent.click([...blatt()!.querySelectorAll('button')].find((b) => b.textContent === t.fertig)!)
    expect(blatt()).toBeNull()
  })
})

describe('In jeder Sprache', () => {
  it.each(APP_LANGS.map((l) => l.code))('%s: Karte und Blatt sind ganze Sätze — ohne Platzhalter, ohne deutsche Reste', async (lang) => {
    await loadOverlay(lang)
    const d = dict(lang)
    starte({ lang, einschraenkungen: { wann: { 'p-b': { wochen: 'gerade', tab: 'mid' } }, nichtZusammen: [['p-b', 'p-c']] } })
    const k = [...document.querySelectorAll<HTMLElement>('.karte')].find((x) => x.querySelector('.karte-titel')?.textContent === d.einschraenkungen)!
    fireEvent.click(k.querySelector('button')!)
    const text = `${k.textContent} ${document.querySelector('[role="dialog"]')!.textContent}`
    expect(text).not.toMatch(/[{}]|undefined|NaN/)
    expect(k.querySelectorAll('.einschr-zeile')).toHaveLength(3)
    if (lang !== 'de') expect(text).not.toMatch(/Wochen|dienstag|zusammen/i)
    // Am Zeilenanfang groß, wo die Schrift das kennt.
    const erste = k.querySelector('.einschr-regel')!.textContent!.charAt(0)
    expect(erste).toBe(erste.toLocaleUpperCase(lang))
  })
})
