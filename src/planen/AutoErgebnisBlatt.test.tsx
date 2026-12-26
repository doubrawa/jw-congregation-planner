/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useReducer, type ReactNode } from 'react'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { AppDispatchContext, AppStateContext, AppStoreContext, useStaticStore, type AppAction, type AppState } from '../app/context'
import { reducer } from '../app/reducer'
import { emptyQualifications, privSetzen } from '../data/helpers'
import type { FsInstance, Group, PartItem, Person, Service, Week } from '../data/types'
import { dict, loadOverlay } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import { AssignSheet } from './AssignSheet'
import { AutoErgebnisBlatt } from './AutoErgebnisBlatt'

/**
 * **Das Blatt nach „Automatisch"** — was offen blieb und warum, und wer von den
 * Eingeteilten eine Planer-Notiz trägt.
 *
 * Bleibt ein Platz leer, fragt sich der Planer: Habe ich niemanden, oder darf
 * nur niemand? Das Blatt nennt je Platz, wen „Automatisch" übergangen hat —
 * eingeschränkt, abwesend, an dem Tag schon dran —, und führt gleich zum
 * Zuteilen. Hier laufen Reducer und Blätter zusammen, damit auffiele, wenn das
 * eine anders entschiede, als das andere begründet.
 */

vi.mock('../lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))

const t = dict('de')

const person = (id: string, fn: string, ln: string, ...bereiche: string[]): Person => {
  const priv = emptyQualifications()
  for (const b of bereiche) privSetzen(priv, b, true)
  return { id, fn, ln, role: 'verkuendiger', female: false, priv, grp: null }
}
const ANTON = person('p-a', 'Anton', 'Alt', 'svc:ton')
const BERND = person('p-b', 'Bernd', 'Brand', 'svc:ton', 'bibellesung')
const CARL = person('p-c', 'Carl', 'Cohn', 'svc:ton')

const DIENSTE: Service[] = [
  { key: 'ton', name: 'Ton / Video', count: 1, groups: false },
  { key: 'mik', name: 'Mikrofone', count: 2, groups: false },
  { key: 'rein', name: 'Reinigung', count: 1, groups: true },
]

/** Die Woche vom 7.9.2026: am Dienstag die Bibellesung, dazu die Dienste. */
function woche(): Week {
  const lesung: PartItem = { iid: 'i-lesung', num: 3, title: 'Bibellesung', names: [{ name: '', bereichsKey: 'bibellesung' }] }
  return {
    range: '7.–13. September', book: '', start: '2026-09-07',
    mid: { date: '', end: '', sections: [{ label: 'SCHÄTZE AUS GOTTES WORT', farbe: 'petrol', items: [lesung] }], helpers: { ton: [], mik: [], rein: [] } },
    we: { date: '', end: '', sections: [], helpers: { ton: [], mik: [], rein: [] } },
  }
}

function zustand(over: Partial<AppState> = {}): AppState {
  return {
    ...demoZustand(),
    dataStatus: 'ready', congregationId: 'c1', userId: 'u1', admin: true,
    screen: 'planen', tab: 'mid', week: 0,
    weeks: [woche()], fsWeeks: [[]], persons: [ANTON, BERND, CARL], services: DIENSTE, groups: [],
    absences: [], confirmations: {}, planerNotizen: {},
    congregation: { name: 'Test', hall: 'Saal', times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
    ...over,
  }
}

function Rahmen({ state, dispatch, children }: { state: AppState; dispatch: (a: AppAction) => void; children: ReactNode }) {
  const store = useStaticStore(state)
  return (
    <AppDispatchContext.Provider value={dispatch}>
      <AppStoreContext.Provider value={store}>
        <AppStateContext.Provider value={state}>{children}</AppStateContext.Provider>
      </AppStoreContext.Provider>
    </AppDispatchContext.Provider>
  )
}

/** Die beiden Blätter mit dem echten Reducer — wie `AppShell` sie übereinanderlegt. */
function starte(start: AppState, aktion: AppAction = { type: 'autoAssign', scope: 'all' }) {
  let jetzt = reducer(start, aktion)
  const dispatch = vi.fn()
  function App() {
    const [state, tue] = useReducer(reducer, jetzt)
    jetzt = state
    dispatch.mockImplementation(tue)
    return (
      <Rahmen state={state} dispatch={dispatch}>
        {state.autoErgebnis && <AutoErgebnisBlatt ergebnis={state.autoErgebnis} />}
        {state.slotSel && <AssignSheet sel={state.slotSel} oben />}
      </Rahmen>
    )
  }
  return { ...render(<App />), dispatch, zustand: () => jetzt }
}

const blatt = () => document.querySelector<HTMLElement>('.sheet:not(.sheet--oben)')
const plaetze = () =>
  [...document.querySelectorAll('.auto-platz')].map((p) => ({
    name: p.querySelector('.auto-platz-name')?.textContent,
    wann: p.querySelector('.klein-text')?.textContent,
    gruende: [...p.querySelectorAll('.auto-gruende > li')].map((li) => li.textContent),
  }))
const knopf = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
/** Wer in dieser Woche nicht kann: alle zwei, und erst ab der nächsten. */
const NICHT_JETZT = { wochen: { alle: 2, ab: '2026-09-14' } }

/** Ohne die Dienste, für die hier niemand den Bereich hat: Sie stünden in jedem Fall mit da. */
const nurTon = (over: Partial<AppState> = {}) => zustand({ services: DIENSTE.slice(0, 1), ...over })

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
  // „Ganze Woche" meint, was noch kommt — die Uhr steht vor der Woche der Probe.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Was offen blieb, und warum', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  it('je Platz erst die Eingeschränkten, dann die Abwesenden, dann wie viele schon dran sind', () => {
    starte(
      nurTon({
        einschraenkungen: { wann: { 'p-a': NICHT_JETZT }, nichtZusammen: [] },
        absences: [{ id: 'x', personId: 'p-c', userId: null, from: '2026-09-07', to: '2026-09-09', reason: 'Reha' }],
      }),
    )
    // Bernd liest die Bibel vor; Ton könnten nur Anton (falsche Woche) und Carl (abwesend).
    expect(blatt()?.querySelector('.sheet-title')?.textContent).toBe(zahlBinden('Offen geblieben: 1'))
    expect(blatt()?.querySelector('.sheet-sub')?.textContent).toBe(zahlBinden('Besetzt: 1 · 7.–13. September'))
    expect(plaetze()).toEqual([
      {
        name: 'Ton / Video',
        wann: zahlBinden('Dienstag, 8. September'),
        gruende: [
          zahlBinden('Anton Alt: nur alle 2 Wochen'),
          zahlBinden('Carl Cohn: abwesend 7.–9. September'),
          zahlBinden('An diesem Tag schon eingeteilt: 1'),
        ],
      },
    ])
    // Den Grund der Abwesenheit nennt es nicht — er ist vertraulich.
    expect(blatt()?.textContent).not.toContain('Reha')
  })

  it('nennt den Tag, an dem jemand kann, und mit wem er nicht zusammen darf', () => {
    starte(
      nurTon({
        persons: [ANTON, BERND, CARL],
        einschraenkungen: { wann: { 'p-a': { tab: 'we' } }, nichtZusammen: [['p-b', 'p-c']] },
      }),
    )
    expect(plaetze()[0]?.gruende).toEqual([
      'Anton Alt: nur sonntags',
      'Carl Cohn: nicht zusammen mit Bernd Brand',
      zahlBinden('An diesem Tag schon eingeteilt: 1'),
    ])
  })

  it('hat niemand den Bereich, sagt es das — mehrere gleiche Plätze stehen einmal da, die Dienste nach dem Namen', () => {
    // Die einzige Gruppe reinigt nicht — so bleibt auch die Reinigung offen.
    const groups: Group[] = [{ id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null, ohneReinigung: true }]
    starte(zustand({ persons: [BERND], groups }))
    expect(plaetze().map((p) => [p.name, p.gruende])).toEqual([
      ['Mikrofone ×2', [t.autoNiemand]],
      // Reinigung übernehmen Gruppen: Der Grund ist ihre Zahl — hier reinigt keine.
      ['Reinigung', [zahlBinden('Gruppen: 0')]],
      ['Ton / Video', [zahlBinden('An diesem Tag schon eingeteilt: 1')]],
    ])
    // Die Überschrift zählt Plätze, nicht Zeilen.
    expect(blatt()?.querySelector('.sheet-title')?.textContent).toBe(zahlBinden('Offen geblieben: 4'))
  })

  it('zählt in den Ziffern der Sprache', async () => {
    await loadOverlay('fa')
    starte(zustand({ lang: 'fa', persons: [BERND], services: DIENSTE.slice(1, 2) }), { type: 'autoAssign', scope: 'helpers' })
    expect(plaetze()[0]?.name).toMatch(/×۲$/)
  })

  it('kann der feste Leiter des Wachtturm-Studiums nicht, steht seine Einschränkung da — auch wenn ihm der Bereich fehlt', () => {
    // Er kommt über die feste Rolle auf den Platz, nicht über „Studium leiten".
    const lars: Person = { ...person('p-l', 'Lars', 'Lang'), role: 'aeltester', priv: { ...emptyQualifications(), wtLeiter: true } }
    const w = woche()
    w.we.sections = [
      { label: 'WACHTTURM-STUDIUM', kind: 'wtStudium', farbe: 'wein', items: [{ iid: 'i-wt', title: 'Studium', names: [{ name: '', rolle: 'Leiter', bereichsKey: 'studium' }] }] },
    ]
    starte(
      zustand({ tab: 'we', weeks: [w], persons: [lars], einschraenkungen: { wann: { 'p-l': NICHT_JETZT }, nichtZusammen: [] } }),
      { type: 'autoAssign', scope: 'parts' },
    )
    expect(plaetze().map((p) => p.gruende)).toEqual([[zahlBinden('Lars Lang: nur alle 2 Wochen')]])
  })

  it('für die ganze Woche: je Tag erst das Programm, dann die Dienste', () => {
    const [dienstag, sonntag] = [zahlBinden('Dienstag, 8. September'), zahlBinden('Sonntag, 13. September')]
    starte(zustand({ persons: [], services: DIENSTE.slice(0, 2) }), { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    expect(plaetze().map((p) => `${p.name} · ${p.wann}`)).toEqual([
      `3 Bibellesung · ${dienstag}`,
      `Mikrofone ×2 · ${dienstag}`,
      `Ton / Video · ${dienstag}`,
      `Mikrofone ×2 · ${sonntag}`,
      `Ton / Video · ${sonntag}`,
    ])
  })

  it('bei den Treffpunkten mit Tag, Zeit und Ort', () => {
    const treffpunkt: FsInstance = { id: 't1', grp: null, wd: 6, time: '09:30', place: 'Stadtpark', leader: '' } as FsInstance
    const leiter = person('p-l', 'Lars', 'Lang', 'treffpunkt')
    starte(
      zustand({ tab: 'fs', persons: [leiter], fsWeeks: [[treffpunkt]], einschraenkungen: { wann: { 'p-l': NICHT_JETZT }, nichtZusammen: [] } }),
      { type: 'fsAutoAssign', onlyGroup: null },
    )
    expect(plaetze()).toEqual([
      { name: t.fsVers, wann: zahlBinden('Samstag, 12. September · 09:30 · Stadtpark'), gruende: [zahlBinden('Lars Lang: nur alle 2 Wochen')] },
    ])
  })
})

describe('Von hier aus zuteilen', () => {
  const start = () => nurTon({ einschraenkungen: { wann: { 'p-a': NICHT_JETZT, 'p-c': { tab: 'we' } }, nichtZusammen: [] } })
  const zeileMit = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.zuteilen-zeile')].find((z) => z.textContent?.startsWith(name))!

  it('„Zuteilen" öffnet das Zuteilen darüber; ist der Platz besetzt, ist die Liste leer und das Blatt zu', () => {
    const { zustand: jetzt } = starte(start())
    fireEvent.click(knopf(`Ton / Video: ${t.spurZuteilen}`))
    expect(document.querySelector('.sheet--oben .sheet-title')?.textContent).toBe('Ton / Video')
    expect(blatt(), 'die Liste darunter bleibt stehen').not.toBeNull()
    fireEvent.click(zeileMit('Anton Alt'))
    expect(jetzt().weeks[0]!.mid.helpers.ton?.[0]?.pid).toBe('p-a')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    // Aufgeräumt, nicht nur ausgeblendet: Sonst spränge es wieder auf, sobald der Platz frei wird.
    expect(jetzt().autoErgebnis).toBeNull()
  })

  it('wer das Zuteilen nur schließt, steht wieder vor der Liste', () => {
    const { zustand: jetzt } = starte(start())
    fireEvent.click(knopf(`Ton / Video: ${t.spurZuteilen}`))
    fireEvent.click(document.querySelector<HTMLButtonElement>(`.sheet--oben [aria-label="${t.a11yClose}"]`)!)
    expect(plaetze().map((p) => p.name)).toEqual(['Ton / Video'])
    expect(jetzt().slotSel).toBeNull()
  })

  it('sind zwei gleiche Plätze offen, bleibt die Zeile nach dem ersten stehen — mit dem Fokus an ihrem Knopf', () => {
    const [eins, zwei] = [person('p-a', 'Anton', 'Alt', 'svc:mik'), person('p-c', 'Carl', 'Cohn', 'svc:mik')]
    starte(
      zustand({
        persons: [eins, zwei], services: DIENSTE.slice(1, 2),
        einschraenkungen: { wann: { 'p-a': NICHT_JETZT, 'p-c': NICHT_JETZT }, nichtZusammen: [] },
      }),
      { type: 'autoAssign', scope: 'helpers' },
    )
    expect(plaetze().map((p) => p.name)).toEqual(['Mikrofone ×2'])
    const zuteilen = knopf(`Mikrofone: ${t.spurZuteilen}`)
    act(() => zuteilen.focus())
    fireEvent.click(zuteilen)
    fireEvent.click(zeileMit('Anton Alt'))
    expect(plaetze()).toMatchObject([{ name: 'Mikrofone', gruende: [zahlBinden('Carl Cohn: nur alle 2 Wochen'), zahlBinden('An diesem Tag schon eingeteilt: 1')] }])
    // Wer mit der Tastatur zuteilt, ist wieder an der Zeile und nicht am Anfang des Blatts.
    expect(document.activeElement).toBe(knopf(`Mikrofone: ${t.spurZuteilen}`))
  })

  it('mit der Spalte daneben macht das Blatt Platz und zeigt den richtigen Tag', () => {
    const s = reducer({ ...start(), persons: [ANTON, CARL] }, { type: 'autoAssign', scope: 'helpers', umfang: 'woche' })
    // Am Sonntag kann Carl; offen ist nur der Dienstag. Der Plan steht auf Sonntag.
    const dispatch = vi.fn()
    render(
      <Rahmen state={{ ...s, tab: 'we' }} dispatch={dispatch}>
        <AutoErgebnisBlatt ergebnis={s.autoErgebnis!} inSpalte />
      </Rahmen>,
    )
    fireEvent.click(knopf(`Ton / Video: ${t.spurZuteilen}`))
    expect(dispatch.mock.calls.map(([a]) => a)).toMatchObject([
      { type: 'autoErgebnisWeg' },
      { type: 'setTab', tab: 'mid' },
      { type: 'openSlot', sel: { kind: 'helper', tab: 'mid', svc: 'ton' } },
    ])
  })

  it('besetzt ein anderer Planer den Platz inzwischen, fällt er heraus', () => {
    const { dispatch } = starte(start())
    act(() => dispatch({ type: 'openSlot', sel: { kind: 'helper', wi: 0, tab: 'mid', svc: 'ton', pos: 0, label: '', priv: 'svc:ton', groups: false } }))
    act(() => dispatch({ type: 'assign', name: 'Carl Cohn', pid: 'p-c' }))
    expect(plaetze()).toEqual([])
  })
})

describe('Planer-Notizen der Eingeteilten', () => {
  it('stehen unter den offenen Plätzen, ohne noch einmal zu erklären, wozu', () => {
    starte(nurTon({ persons: [BERND], planerNotizen: { 'p-b': 'liest nicht gern vor' } }))
    expect(blatt()?.querySelector('.auto-abschnitt')?.textContent).toBe(t.notizHinweisTitel)
    expect(blatt()?.textContent).not.toContain(t.notizHinweisText)
    expect(document.querySelector('.notiz-hinweis-zeile')?.textContent).toBe(`Bernd Brand${t.planerNotiz}: liest nicht gern vor`)
  })

  it('ist alles besetzt, sind sie das Blatt: Titel, Erklärung, je Person die ganze Notiz — „Fertig" schließt es', () => {
    const ergebnis = { woche: '2026-09-07', besetzt: 2, offen: [], mitNotiz: ['p-b', 'p-a'] }
    const dispatch = vi.fn()
    render(
      <Rahmen state={zustand({ planerNotizen: { 'p-a': 'fährt nur mit dem Bus', 'p-b': 'nicht vor 10 Uhr' } })} dispatch={dispatch}>
        <AutoErgebnisBlatt ergebnis={ergebnis} />
      </Rahmen>,
    )
    expect(blatt()?.getAttribute('aria-label')).toBe(t.notizHinweisTitel)
    expect(blatt()?.querySelector('.sheet-sub')).toBeNull()
    expect(blatt()?.textContent).toContain(t.notizHinweisText)
    expect([...document.querySelectorAll('.notiz-hinweis-zeile')].map((z) => z.textContent)).toEqual([
      `Bernd Brand${t.planerNotiz}: nicht vor 10 Uhr`,
      `Anton Alt${t.planerNotiz}: fährt nur mit dem Bus`,
    ])
    // Hier ganz — gekürzt wird nur im Zuteilen-Blatt.
    expect(blatt()?.querySelectorAll('.is-gekuerzt')).toHaveLength(0)
    fireEvent.click([...blatt()!.querySelectorAll('button')].find((b) => b.textContent === t.fertig)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'autoErgebnisWeg' })
  })

  it('wer inzwischen keine Notiz mehr hat oder fort ist, fällt heraus — bleibt niemand, räumt es sich ab', () => {
    const ergebnis = { woche: '2026-09-07', besetzt: 1, offen: [], mitNotiz: ['p-fort', 'p-b', 'p-a'] }
    const dispatch = vi.fn()
    const zeige = (planerNotizen: AppState['planerNotizen']) =>
      render(
        <Rahmen state={zustand({ planerNotizen })} dispatch={dispatch}>
          <AutoErgebnisBlatt ergebnis={ergebnis} />
        </Rahmen>,
      )
    zeige({ 'p-a': 'fährt nur mit dem Bus' })
    expect([...document.querySelectorAll('.notiz-hinweis-name')].map((n) => n.textContent)).toEqual(['Anton Alt'])
    expect(dispatch).not.toHaveBeenCalled()
    cleanup()
    zeige({})
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'autoErgebnisWeg' })
  })
})

describe('Beim Gruppenaufseher', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  it('stehen weder Einschränkungen noch Notizen — er liest beides nicht', () => {
    const aufseher = person('p-ov', 'Otto', 'Ober', 'treffpunkt')
    const groups: Group[] = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-ov', assistantId: null }]
    const treffpunkt: FsInstance = { id: 't1', grp: 'g1', wd: 6, time: '09:30', place: 'Stadtpark', leader: '' } as FsInstance
    const s = zustand({
      tab: 'fs', admin: false, zuteiler: false, personId: 'p-ov', persons: [aufseher], groups, fsWeeks: [[treffpunkt]],
      einschraenkungen: { wann: { 'p-ov': NICHT_JETZT }, nichtZusammen: [] }, planerNotizen: { 'p-ov': 'geheim' },
    })
    // Seine Automatik kennt die Einschränkung nicht: Er steht als Leiter da, und nichts wird vorgelegt.
    const nach = reducer(s, { type: 'fsAutoAssign', onlyGroup: 'g1' })
    expect(nach.fsWeeks[0]![0]!.lpid).toBe('p-ov')
    expect(nach.autoErgebnis).toBeNull()
    expect(nach.toast?.text).toBe(fill(t.toastAutoN, { n: 1 }))
  })
})

/** Eröffnung (Vorsitz, Gebet) und ein „Vortrag des Vorsitzenden"; am Wochenende dazu das Lesen. */
function mitVorsitz(vorsitz: string, gebet = ''): Week {
  const punkt = (iid: string, ...names: PartItem['names']): PartItem => ({ iid, title: 'Punkt ' + iid, meta: '', names })
  const sections = (tab: 'mid' | 'we'): Week['mid']['sections'] => [
    {
      label: 'ERÖFFNUNG', farbe: 'neutral',
      items: [punkt(tab + '-a', { name: vorsitz, rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' }, { name: gebet, rolle: 'Gebet', bereichsKey: 'gebet' })],
    },
    { label: 'UNSER LEBEN ALS CHRIST', farbe: 'wein', items: [punkt(tab + '-v', { name: '', rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' })] },
    ...(tab === 'we'
      ? [{ label: 'WACHTTURM-STUDIUM', farbe: 'petrol' as const, items: [punkt('we-w', { name: '', rolle: 'Leser', bereichsKey: 'leser' })] }]
      : []),
  ]
  const w = woche()
  return { ...w, mid: { ...w.mid, sections: sections('mid') }, we: { ...w.we, sections: sections('we') } }
}

describe('Der Vorsitzende ist abwesend', () => {
  const FEHLT = { id: 'x', personId: 'p-c', userId: null, from: '2026-09-07', to: '2026-09-13', reason: '' }
  const stand = (over: Partial<AppState> = {}) =>
    zustand({ weeks: [mitVorsitz('Carl Cohn')], services: [], absences: [FEHLT], ...over })
  const folgeplaetze = (w: Week, tab: 'mid' | 'we') =>
    w[tab].sections.flatMap((s) => s.items.flatMap((i) => ('names' in i ? i.names : []))).slice(1).map((p) => p.name)

  it('was dem Vorsitz folgt, bleibt offen und steht mit dem Grund da — auch Lesen und Vortrag', () => {
    const app = starte(stand(), { type: 'autoAssign', scope: 'parts', umfang: 'tag' })
    expect(folgeplaetze(app.zustand().weeks[0]!, 'mid')).toEqual(['', ''])
    expect(plaetze().map((p) => p.gruende)).toEqual([
      [zahlBinden('Carl Cohn: abwesend 7.–13. September')],
      [zahlBinden('Carl Cohn: abwesend 7.–13. September')],
    ])
    cleanup()
    const we = reducer({ ...stand(), tab: 'we' }, { type: 'autoAssign', scope: 'parts' })
    expect(folgeplaetze(we.weeks[0]!, 'we')).toEqual(['', '', ''])
    expect(we.autoErgebnis?.offen).toHaveLength(3)
  })

  /** Den Vorsitz unter der Woche von Hand vergeben. */
  const vorsitzAn = (s: AppState, name: string, pid: string) => {
    const slotSel = { kind: 'part' as const, wi: 0, tab: 'mid' as const, si: 0, ii: 0, ni: 0, priv: 'vorsitzMid', groups: false, label: '' }
    return reducer({ ...s, slotSel }, { type: 'assign', name, pid }).weeks[0]!
  }

  it('ein neuer Vorsitz zieht sie mit — gleich beim Eintragen', () => {
    const offen = reducer(stand(), { type: 'autoAssign', scope: 'parts' })
    expect(folgeplaetze(vorsitzAn(offen, 'Bernd Brand', 'p-b'), 'mid')).toEqual(['Bernd Brand', 'Bernd Brand'])
  })

  it('wer das Gebet schon hat, behält es', () => {
    const s = stand({ weeks: [mitVorsitz('Carl Cohn', 'Anton Alt')] })
    expect(folgeplaetze(vorsitzAn(s, 'Bernd Brand', 'p-b'), 'mid')).toEqual(['Anton Alt', 'Bernd Brand'])
  })

  it('löst er jemanden ab, der da ist, oder fehlt er selbst, bleiben sie offen', () => {
    expect(folgeplaetze(vorsitzAn(stand({ absences: [] }), 'Bernd Brand', 'p-b'), 'mid')).toEqual(['', ''])
    const beideFehlen = stand({ absences: [FEHLT, { ...FEHLT, id: 'y', personId: 'p-b' }] })
    expect(folgeplaetze(vorsitzAn(beideFehlen, 'Bernd Brand', 'p-b'), 'mid')).toEqual(['', ''])
  })

  it('wer da ist, bekommt sie wie gewohnt', () => {
    const nachher = reducer(stand({ absences: [] }), { type: 'autoAssign', scope: 'parts' })
    expect(folgeplaetze(nachher.weeks[0]!, 'mid')).toEqual(['Carl Cohn', 'Carl Cohn'])
  })
})

describe('Der einzige mögliche Vorsitzende steht schon beim Anfangsgebet', () => {
  it('nennt die Zeile des Vorsitzes den Grund', () => {
    const vorsitzender = person('p-v', 'Volker', 'Vogt', 'vorsitzMid')
    const w = mitVorsitz('', 'Volker Vogt')
    w.mid.sections = w.mid.sections.slice(0, 1)
    starte(zustand({ weeks: [w], services: [], persons: [vorsitzender] }), { type: 'autoAssign', scope: 'parts' })
    expect(plaetze().map((p) => p.gruende)).toEqual([[zahlBinden('An diesem Tag schon eingeteilt: 1')]])
  })
})

describe('Die Reinigung hat mehr Plätze als Gruppen', () => {
  it('nennt die Zeile, wie viele Gruppen reinigen', () => {
    const groups = [{ id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null }]
    starte(zustand({ services: [{ key: 'rein', name: 'Reinigung', count: 2, groups: true }], groups }), {
      type: 'autoAssign', scope: 'helpers',
    })
    expect(plaetze().map((p) => p.gruende)).toEqual([[zahlBinden('Gruppen: 1')]])
  })
})
