/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useReducer } from 'react'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { bestaetigen } from '../../tests/zwei-tipps'
import { AppDispatchContext, AppStateContext, AppStoreContext, useStaticStore, type AppState } from '../app/context'
import { reducer } from '../app/reducer'
import { emptyQualifications } from '../data/helpers'
import type { Einschraenkungen, Lang, Person } from '../data/types'
import { APP_LANGS } from '../i18n/langs'
import { dict, loadOverlay } from '../i18n/ui'
import { zahlBinden } from '../i18n/zahl-binden'
import { PersonDetail } from './PersonDetail'

/**
 * **Einschränkungen bei der Person** — Karte und Blatt.
 *
 * Der Planer stellt ein, was er sonst im Kopf hätte: nur alle drei Wochen, nur
 * sonntags, nie zusammen mit jemand Bestimmtem. Jeder Tipp gilt sofort; das
 * Paar steht danach bei beiden. Lesen dürfen es nur Admin und Planer — die
 * Karte steht deshalb bei niemandem sonst, auch nicht als leere.
 *
 * Gemessen wird am Montag, dem 7. September 2026.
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
const dazu = () => blatt()!.querySelector<HTMLSelectElement>('.einschr-dazu-wahl')!
/** Die Wochen: was zwischen − und + steht, die beiden Knöpfe und die erste Woche. */
const takt = () => wahl(t.wochenLbl).querySelector('.plus-minus-wert')?.textContent
const mehr = () => wahl(t.wochenLbl).querySelector<HTMLButtonElement>(`[aria-label="${t.a11yIncrease}"]`)!
const weniger = () => wahl(t.wochenLbl).querySelector<HTMLButtonElement>(`[aria-label="${t.a11yDecrease}"]`)!
const abWoche = () => blatt()!.querySelector<HTMLSelectElement>('.einschr-takt:not([inert]) select')
/** Die Zeile darunter, mit gewöhnlichen Leerzeichen: `Intl` setzt um den Bis-Strich schmale. */
const naechste = () => blatt()!.querySelector('.einschr-takt:not([inert]) > .klein-text')?.textContent?.replace(/\s/g, ' ')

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
    starte({ einschraenkungen: { wann: { 'p-b': { wochen: { alle: 3, ab: '2026-09-14' }, tab: 'we' } }, nichtZusammen: [['p-b', 'p-c'], ['p-a', 'p-b']] } })
    expect(zeilen()).toEqual([
      [zahlBinden('Nur alle 3 Wochen'), zahlBinden('als Nächstes 14.–20. September, dann 5.–11. Oktober')],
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
  it('die Wochen: + macht aus „Jede Woche" „Alle 2 Wochen" ab der laufenden — jeder Tipp gilt sofort, − führt zurück', () => {
    const { regeln } = starte()
    oeffne()
    expect([takt(), abWoche()]).toEqual(['Jede Woche', null])
    fireEvent.click(mehr())
    expect(regeln().wann).toEqual({ 'p-b': { wochen: { alle: 2, ab: '2026-09-07' } } })
    expect(takt()).toBe(zahlBinden('Alle 2 Wochen'))
    expect(naechste()).toBe('als Nächstes 7.–13. September, dann 21.–27. September')
    fireEvent.click(mehr())
    expect(takt()).toBe(zahlBinden('Alle 3 Wochen'))
    expect(naechste()).toBe('als Nächstes 7.–13. September, dann 28. September – 4. Oktober')
    fireEvent.click(weniger())
    fireEvent.click(weniger())
    expect(regeln().wann).toEqual({})
    expect([takt(), abWoche()]).toEqual(['Jede Woche', null])
  })

  it('„Ab der Woche" sagt, wann es anfängt — und bleibt gemerkt, wenn jemand einmal zu oft auf − tippt', () => {
    const { regeln } = starte()
    oeffne()
    fireEvent.click(mehr())
    fireEvent.change(abWoche()!, { target: { value: '2026-09-21' } })
    expect(regeln().wann).toEqual({ 'p-b': { wochen: { alle: 2, ab: '2026-09-21' } } })
    expect(naechste()).toBe('als Nächstes 21.–27. September, dann 5.–11. Oktober')
    fireEvent.click(weniger())
    expect(regeln().wann).toEqual({})
    fireEvent.click(mehr())
    expect(regeln().wann).toEqual({ 'p-b': { wochen: { alle: 2, ab: '2026-09-21' } } })
  })

  it('eine erste Woche, die zurückliegt, steht trotzdem da, mit dem Jahr: Der Rhythmus läuft ja weiter', () => {
    const { regeln } = starte({ einschraenkungen: { wann: { 'p-b': { wochen: { alle: 3, ab: '2026-07-06' } } }, nichtZusammen: [] } })
    oeffne()
    expect(abWoche()!.selectedOptions[0]?.textContent).toBe(zahlBinden('6.–12. Juli 2026'))
    // Die kommenden brauchen keins: „5.–11. Juli" am Ende der Liste ist der nächste.
    expect([...abWoche()!.options].slice(1).filter((o) => o.textContent?.includes('Juli')).map((o) => o.textContent)).toContain(zahlBinden('5.–11. Juli'))
    // Neun Wochen später ist er wieder dran.
    expect(naechste()).toBe('als Nächstes 7.–13. September, dann 28. September – 4. Oktober')
    fireEvent.click(mehr())
    expect(regeln().wann, 'die erste Woche bleibt').toEqual({ 'p-b': { wochen: { alle: 4, ab: '2026-07-06' } } })
  })

  it('bleibt das Blatt über Sonntag Mitternacht offen, beginnt ein neuer Rhythmus mit der neuen Woche', () => {
    vi.setSystemTime(new Date(2026, 8, 13, 23, 50))
    const { regeln } = starte()
    oeffne()
    vi.setSystemTime(new Date(2026, 8, 14, 0, 5))
    fireEvent(document, new Event('visibilitychange'))
    fireEvent.click(mehr())
    expect(regeln().wann).toEqual({ 'p-b': { wochen: { alle: 2, ab: '2026-09-14' } } })
  })

  it('das Blatt hält den Platz für „Ab der Woche" frei: Wüchse es mit dem ersten Tipp, ginge der zweite auf + daneben', () => {
    starte()
    oeffne()
    // Unsichtbar da ist schon, was der erste Tipp zeigt — nicht zu bedienen und nicht vorzulesen.
    const zeile = () => blatt()!.querySelector<HTMLElement>('.einschr-takt')!
    const vorher = zeile().textContent
    expect(zeile().hasAttribute('inert')).toBe(true)
    fireEvent.click(mehr())
    expect(zeile().hasAttribute('inert')).toBe(false)
    expect(zeile().textContent).toBe(vorher)
  })

  it('unter „Jede Woche" und über acht geht es nicht', () => {
    const { regeln } = starte()
    oeffne()
    expect(weniger().getAttribute('aria-disabled')).toBe('true')
    for (let i = 0; i < 12; i++) fireEvent.click(mehr())
    expect(regeln().wann['p-b']?.wochen?.alle).toBe(8)
    expect(mehr().getAttribute('aria-disabled')).toBe('true')
  })

  it('die Tage heißen wie die der Versammlung und lassen die Wochen in Ruhe', () => {
    const wochen = { alle: 2, ab: '2026-09-14' }
    const { regeln } = starte({ einschraenkungen: { wann: { 'p-b': { wochen } }, nichtZusammen: [] } })
    oeffne()
    expect([...wahl(t.einschrTage).querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Beide', 'Dienstag', 'Sonntag'])
    tippe(t.einschrTage, 'Dienstag')
    expect(regeln().wann).toEqual({ 'p-b': { wochen, tab: 'mid' } })
    // Umgekehrt genauso.
    fireEvent.click(mehr())
    expect(regeln().wann).toEqual({ 'p-b': { wochen: { ...wochen, alle: 3 }, tab: 'mid' } })
    fireEvent.click(weniger())
    tippe(t.einschrTage, 'Beide')
    expect(regeln().wann).toEqual({ 'p-b': { wochen } })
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
    starte({ lang, einschraenkungen: { wann: { 'p-b': { wochen: { alle: 2, ab: '2026-09-14' }, tab: 'mid' } }, nichtZusammen: [['p-b', 'p-c']] } })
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

  // „2 недели", aber „5 недель"; Arabisch hat für zwei Wochen ein eigenes Wort und beugt es hier.
  it.each<[Lang, number, string]>([
    ['ru', 2, 'Раз в 2 недели'], ['ru', 5, 'Раз в 5 недель'],
    ['uk', 3, 'Раз на 3 тижні'], ['uk', 8, 'Раз на 8 тижнів'],
    ['pl', 4, 'Co 4 tygodnie'], ['pl', 5, 'Co 5 tygodni'],
    ['ar', 2, 'كل أسبوعين'], ['ar', 3, 'كل 3 أسابيع'],
    ['tr', 3, '3 haftada bir'], ['fr', 2, 'Toutes les 2 semaines'],
  ])('%s, alle %i Wochen: die Mehrzahl stimmt', async (lang, alle, erwartet) => {
    await loadOverlay(lang)
    const d = dict(lang)
    starte({ lang, einschraenkungen: { wann: { 'p-b': { wochen: { alle, ab: '2026-09-07' } } }, nichtZusammen: [] } })
    fireEvent.click([...document.querySelectorAll<HTMLElement>('.karte')].find((x) => x.querySelector('.karte-titel')?.textContent === d.einschraenkungen)!.querySelector('button')!)
    expect(document.querySelector('[role="dialog"] .plus-minus-wert')?.textContent).toBe(zahlBinden(erwartet))
  })
})
