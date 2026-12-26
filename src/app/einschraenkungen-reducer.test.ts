/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { serviceQualKey } from '../data/helpers'
import { platzAuswahl } from '../data/offene-plaetze'
import type { AppAction, AppState } from './context'
import { isViewAction } from './readonly'
import { reducer } from './reducer'

/**
 * **Die Einschränkungen im Zustand** — eingestellt bei der Person, befolgt von
 * „Automatisch".
 *
 * Eingestellt wird in einem Blatt, in dem jeder Tipp sofort gilt; deshalb darf
 * eine Wiederholung nichts ändern (sonst ginge sie als Schreibvorgang hinaus),
 * und ein Paar ist bei beiden Personen dasselbe. Nach „Automatisch" sagt die
 * App, was offen blieb: Ohne das sähe der Planer nur, dass ein Platz leer ist,
 * und nicht, dass eine Einschränkung dahintersteckt.
 */

const zustand = (over: Partial<AppState> = {}): AppState => ({ ...demoZustand(), admin: true, planerNotizen: {}, ...over })
const nacheinander = (s: AppState, ...aktionen: AppAction[]): AppState => aktionen.reduce(reducer, s)
/** Alle zwei Wochen, erst ab der nächsten: In der ersten Woche (7.9.2026) hält das „Automatisch" ab. */
const AB_NAECHSTER = { alle: 2, ab: '2026-09-14' }

// „Ganze Woche" meint, was noch kommt — die Uhr steht vor den Demo-Wochen.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Einstellen', () => {
  it('Woche und Tag stehen nebeneinander; sind beide wieder offen, ist die Person nicht mehr eingeschränkt', () => {
    let s = reducer(zustand(), { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: AB_NAECHSTER } })
    s = reducer(s, { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: AB_NAECHSTER, tab: 'mid' } })
    expect(s.einschraenkungen.wann).toEqual({ p1: { wochen: AB_NAECHSTER, tab: 'mid' } })
    // „Jede Woche" und „Beide" schreiben `undefined` — ein leerer Eintrag bliebe als Karteileiche liegen.
    s = reducer(s, { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: undefined, tab: undefined } })
    expect(s.einschraenkungen.wann).toEqual({})
  })

  it('dieselbe Wahl noch einmal ändert nichts — dann geht auch nichts hinaus', () => {
    const s = reducer(zustand(), { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: AB_NAECHSTER } })
    expect(reducer(s, { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: { ...AB_NAECHSTER } } })).toBe(s)
    const leer = zustand()
    expect(reducer(leer, { type: 'wannRegelSetzen', personId: 'p1', regel: {} })).toBe(leer)
  })

  it('ein Paar ist eines — bei beiden eingetragen und bei beiden wieder zu lösen', () => {
    const s = nacheinander(
      zustand(),
      { type: 'nichtZusammen', personId: 'p2', mit: 'p1', an: true },
      { type: 'nichtZusammen', personId: 'p1', mit: 'p2', an: true },
    )
    expect(s.einschraenkungen.nichtZusammen).toEqual([['p1', 'p2']])
    expect(reducer(s, { type: 'nichtZusammen', personId: 'p1', mit: 'p2', an: false }).einschraenkungen.nichtZusammen).toEqual([])
  })

  it('mehrere Paare stören sich nicht; mit sich selbst bildet niemand eines', () => {
    const s = nacheinander(
      zustand(),
      { type: 'nichtZusammen', personId: 'p1', mit: 'p2', an: true },
      { type: 'nichtZusammen', personId: 'p1', mit: 'p3', an: true },
      { type: 'nichtZusammen', personId: 'p1', mit: 'p2', an: false },
    )
    expect(s.einschraenkungen.nichtZusammen).toEqual([['p1', 'p3']])
    expect(reducer(s, { type: 'nichtZusammen', personId: 'p1', mit: 'p1', an: true })).toBe(s)
  })

  it('geht eine Person, gehen ihre Einschränkungen und ihre Paare — die der anderen bleiben', () => {
    const s = nacheinander(
      zustand(),
      { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: AB_NAECHSTER } },
      { type: 'wannRegelSetzen', personId: 'p2', regel: { tab: 'we' } },
      { type: 'nichtZusammen', personId: 'p3', mit: 'p1', an: true },
      { type: 'nichtZusammen', personId: 'p3', mit: 'p2', an: true },
      { type: 'removePerson', id: 'p1' },
    )
    expect(s.einschraenkungen).toEqual({ wann: { p2: { tab: 'we' } }, nichtZusammen: [['p2', 'p3']] })
  })

  it('offline ist beides gesperrt', () => {
    expect(isViewAction('wannRegelSetzen')).toBe(false)
    expect(isViewAction('nichtZusammen')).toBe(false)
  })
})

/** Der Zoom hat nur noch diese Bedienung, und in der ersten Woche (KW 37) ist er an beiden Tagen offen. */
const nurAmZoom = (...ids: string[]): AppState => {
  const s = zustand({ week: 0, tab: 'mid' })
  return { ...s, persons: s.persons.map((p) => ({ ...p, priv: { ...p.priv, [serviceQualKey('zoom')]: ids.includes(p.id) } })) }
}
const amZoom = (s: AppState, tab: 'mid' | 'we') => s.weeks[0]![tab].helpers.zoom?.[0]?.pid ?? null
const AUTO = { type: 'autoAssign', scope: 'helpers', umfang: 'woche' } as const

describe('„Automatisch" befolgt sie und sagt, was offen blieb', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  it('der Platz bleibt offen, das Ergebnis nennt ihn mit der Woche und dem, was besetzt wurde', () => {
    const s = reducer(nurAmZoom('p20'), { type: 'wannRegelSetzen', personId: 'p20', regel: { tab: 'mid' } })
    const nach = reducer(s, AUTO)
    expect([amZoom(nach, 'mid'), amZoom(nach, 'we')]).toEqual(['p20', null])
    expect(nach.autoErgebnis).toMatchObject({ woche: '2026-09-07', mitNotiz: [] })
    const offen = nach.autoErgebnis!.offen.map((key) => platzAuswahl(nach.weeks, nach.services, key))
    expect(offen).toMatchObject([{ kind: 'helper', tab: 'we', svc: 'zoom' }])
    // Die Meldung mit „Rückgängig" zählt dieselben Plätze wie das Blatt darunter.
    expect(nach.toast?.handlung?.aktion).toMatchObject({ type: 'autoZurueck', gesetzt: { length: nach.autoErgebnis!.besetzt } })
    // Gegenprobe: Ohne die Einschränkung geht alles auf, und nichts wird vorgelegt.
    const ohne = reducer(nurAmZoom('p20'), AUTO)
    expect([amZoom(ohne, 'mid'), amZoom(ohne, 'we')]).toEqual(['p20', 'p20'])
    expect(ohne.autoErgebnis).toBeNull()
  })

  it('„Rückgängig" nimmt die Zuteilungen zurück und das Blatt mit', () => {
    const s = reducer(nurAmZoom('p20'), { type: 'wannRegelSetzen', personId: 'p20', regel: { tab: 'mid' } })
    const nach = reducer(s, AUTO)
    const zurueck = reducer(nach, nach.toast!.handlung!.aktion)
    expect(amZoom(zurueck, 'mid')).toBeNull()
    expect(zurueck.autoErgebnis).toBeNull()
  })

  it('das Ergebnis des nächsten Laufs ersetzt das vorige', () => {
    const s = reducer(nurAmZoom('p20'), { type: 'wannRegelSetzen', personId: 'p20', regel: { tab: 'mid' } })
    const eins = reducer(s, AUTO)
    // Die Einschränkung aufgehoben, noch einmal: Jetzt geht es auf.
    const zwei = nacheinander(eins, { type: 'wannRegelSetzen', personId: 'p20', regel: {} }, AUTO)
    expect(amZoom(zwei, 'we')).toBe('p20')
    expect(zwei.autoErgebnis).toBeNull()
  })

  it('wer die Einschränkungen nicht sehen darf, dessen Automatik kennt sie nicht — wie bei den Notizen', () => {
    // Der Gruppenaufseher teilt nur seine Treffpunkte zu. In seiner Ansicht
    // stünde sonst ein Grund da, den er nicht lesen darf.
    const s = zustand({ week: 0, tab: 'fs' })
    const ohneLeiter = s.fsWeeks.map((w) => w.map(({ lpid: _id, lext: _frei, ...inst }) => ({ ...inst, leader: '' })))
    const alleEingeschraenkt = { wann: Object.fromEntries(s.persons.map((p) => [p.id, { wochen: AB_NAECHSTER }])), nichtZusammen: [] }
    const gruppe = s.fsWeeks[0]!.find((i) => i.grp !== null)!.grp!
    const start: AppState = { ...s, fsWeeks: ohneLeiter, einschraenkungen: alleEingeschraenkt }
    const leiter = (z: AppState) => z.fsWeeks[0]!.filter((i) => i.grp === gruppe && i.leader).length
    expect(leiter(reducer(start, { type: 'fsAutoAssign', onlyGroup: gruppe }))).toBe(0)
    const alsAufseher = { ...start, ansicht: { stufe: 'gruppenaufseher' as const, gruppe } }
    expect(leiter(reducer(alsAufseher, { type: 'fsAutoAssign', onlyGroup: gruppe }))).toBeGreaterThan(0)
  })
})
