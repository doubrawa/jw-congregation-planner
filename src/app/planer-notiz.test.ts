/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { buildDemoWeeks } from '../../tests/testdaten/testdaten'
import { isGuestRole } from '../data/helpers'
import { eingeteiltMitNotiz } from '../data/planer-notizen'
import { allePlaetze } from '../data/plaetze'
import { PLANER_NOTIZ_MAX, type Week } from '../data/types'
import type { AppState } from './context'
import { notizText } from './aktionen/personen'
import { isViewAction } from './readonly'
import { reducer } from './reducer'

/**
 * **Die Planer-Notiz im Zustand** — und was „Automatisch" davon vorlegt.
 *
 * Eine Notiz ist freier Text („Kommt unter der Woche erst kurz nach Beginn").
 * Die Automatik kann sie nicht lesen und teilt ein, als stünde sie nicht da;
 * die App legt deshalb danach vor, wen sie eben eingeteilt hat, der eine trägt.
 * Ohne das Vorlegen sähe der Planer die Notiz erst, wenn er den Platz zufällig
 * öffnet — oder gar nicht, und wer erst nach Beginn kommt, stünde als
 * Eingangsordner im Plan.
 */

// Ohne die Notizen der Entwicklerseite: Jeder Fall setzt seine eigenen.
const zustand = (over: Partial<AppState> = {}): AppState => ({ ...demoZustand(), admin: true, planerNotizen: {}, ...over })

/** Die erste Demo-Woche ohne Zuteilungen — nur die Gastredner bleiben: Platz für „Automatisch". */
function ohneZuteilungen(): Week[] {
  const weeks = buildDemoWeeks()
  for (const tab of ['mid', 'we'] as const) {
    const meeting = weeks[0]![tab]
    for (const platz of allePlaetze(meeting)) {
      if (isGuestRole(platz.slot.rolle)) continue
      platz.slot.name = ''
      delete platz.slot.pid
    }
    meeting.helpers = Object.fromEntries(Object.keys(meeting.helpers).map((key) => [key, []]))
  }
  return weeks
}

/** Die Demo mit Treffpunkten ohne Leiter — Platz für die Treffpunkt-Automatik. */
function ohneLeiter(): AppState {
  const s = zustand()
  return { ...s, fsWeeks: s.fsWeeks.map((woche) => woche.map(({ lpid: _id, lext: _frei, ...inst }) => ({ ...inst, leader: '' }))) }
}

/** Die Leiter-Personen der laufenden Treffpunkt-Woche. */
const leiterDerWoche = (s: AppState): string[] => (s.fsWeeks[s.week] ?? []).map((i) => i.lpid).filter((id): id is string => Boolean(id))

/** Die Personen, die nach „Automatisch" in Woche 0 eine Zuteilung tragen. */
function eingeteilte(s: AppState): string[] {
  const ids = new Set<string>()
  for (const tab of ['mid', 'we'] as const) {
    for (const platz of allePlaetze(s.weeks[0]![tab], s.services)) if (platz.slot?.pid) ids.add(platz.slot.pid)
  }
  return [...ids]
}

// „Ganze Woche" meint, was noch kommt — die Uhr steht vor den Demo-Wochen.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Die Notiz setzen', () => {
  const s = zustand({ planerNotizen: { 'p-x': 'alt' } })

  it('setzt sie ohne Rand und lässt die übrigen stehen', () => {
    const neu = reducer(s, { type: 'planerNotizSetzen', personId: 'p-y', notiz: '  nur in geraden Wochen \n' })
    expect(neu.planerNotizen).toEqual({ 'p-x': 'alt', 'p-y': 'nur in geraden Wochen' })
  })

  it('ändert eine bestehende', () => {
    expect(reducer(s, { type: 'planerNotizSetzen', personId: 'p-x', notiz: 'neu' }).planerNotizen).toEqual({ 'p-x': 'neu' })
  })

  it('leer — auch nur Leerzeichen — entfernt sie: Eine leere Notiz ist keine', () => {
    for (const leer of ['', '   ', '\n\t']) {
      const neu = reducer(s, { type: 'planerNotizSetzen', personId: 'p-x', notiz: leer })
      expect(neu.planerNotizen, JSON.stringify(leer)).toEqual({})
    }
  })

  it('unverändert bleibt der Zustand derselbe — dann geht auch nichts hinaus', () => {
    expect(reducer(s, { type: 'planerNotizSetzen', personId: 'p-x', notiz: ' alt ' })).toBe(s)
    expect(reducer(s, { type: 'planerNotizSetzen', personId: 'p-y', notiz: '' })).toBe(s)
  })

  it('kürzt auf die Grenze der Datenbank — sonst stünde lokal, was dort abprallt', () => {
    const lang = 'x'.repeat(PLANER_NOTIZ_MAX + 20)
    expect(notizText(lang)).toHaveLength(PLANER_NOTIZ_MAX)
    // Genau an der Grenze bleibt sie ganz.
    expect(notizText('y'.repeat(PLANER_NOTIZ_MAX))).toHaveLength(PLANER_NOTIZ_MAX)
  })

  it('offline ist das Setzen gesperrt, das Schließen des Blatts nach „Automatisch" nicht', () => {
    expect(isViewAction('planerNotizSetzen')).toBe(false)
    expect(isViewAction('autoErgebnisWeg')).toBe(true)
  })
})

describe('Mit der Person geht ihre Notiz', () => {
  it('removePerson nimmt den Eintrag mit — wie die Datenbank (`on delete cascade`)', () => {
    const s = zustand()
    const person = s.persons[0]!.id
    const andere = s.persons[1]!.id
    const vorher = { ...s, planerNotizen: { [person]: 'geht mit', [andere]: 'bleibt' } }
    expect(reducer(vorher, { type: 'removePerson', id: person }).planerNotizen).toEqual({ [andere]: 'bleibt' })
  })
})

describe('Nach „Automatisch": wer eine Notiz trägt, kommt vor den Planer', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  const leer = () => zustand({ weeks: ohneZuteilungen(), week: 0, tab: 'mid' })

  it('nennt jede eingeteilte Person mit Notiz — einmal, auch mit mehreren Plätzen', () => {
    const probe = reducer(leer(), { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    const [a, b] = eingeteilte(probe)
    expect(a && b, 'die Automatik hat niemanden eingeteilt').toBeTruthy()
    // Dieselbe Automatik noch einmal, jetzt mit Notizen an zwei Eingeteilten
    // und einer an jemandem, der nichts bekommt.
    const niemand = leer().persons.find((p) => !eingeteilte(probe).includes(p.id))!.id
    const s = { ...leer(), planerNotizen: { [a!]: 'A', [b!]: 'B', [niemand]: 'nicht eingeteilt' } }
    const nach = reducer(s, { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    expect([...(nach.autoErgebnis?.mitNotiz ?? [])].sort()).toEqual([a, b].sort())
  })

  it('Gegenprobe: ohne Notiz unter den Eingeteilten nennt es niemanden', () => {
    const nach = reducer(leer(), { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    expect(eingeteilte(nach).length).toBeGreaterThan(0)
    expect(nach.autoErgebnis?.mitNotiz ?? []).toEqual([])
  })

  it('„Rückgängig" räumt es ab — die Einteilung, von der es handelt, ist fort', () => {
    const probe = reducer(leer(), { type: 'autoAssign', scope: 'parts' })
    const [a] = eingeteilte(probe)
    const nach = reducer({ ...leer(), planerNotizen: { [a!]: 'A' } }, { type: 'autoAssign', scope: 'parts' })
    expect(nach.autoErgebnis?.mitNotiz).toEqual([a])
    const aktion = nach.toast?.handlung?.aktion
    expect(aktion?.type).toBe('autoZurueck')
    expect(reducer(nach, aktion!).autoErgebnis).toBeNull()
  })

  it('Schließen und jeder Wechsel des Bildschirms räumen es ab', () => {
    const s = { ...leer(), autoErgebnis: { woche: '2026-09-07', besetzt: 1, offen: [], mitNotiz: ['p-x'] } }
    expect(reducer(s, { type: 'autoErgebnisWeg' }).autoErgebnis).toBeNull()
    expect(reducer(s, { type: 'navigate', screen: 'start' }).autoErgebnis).toBeNull()
    // Ist nichts vorgelegt, ändert Schließen nichts.
    const ohne = leer()
    expect(reducer(ohne, { type: 'autoErgebnisWeg' })).toBe(ohne)
  })

  it('auch die Treffpunkt-Automatik legt vor', () => {
    const leer = ohneLeiter()
    const leiter = leiterDerWoche(reducer(leer, { type: 'fsAutoAssign', onlyGroup: null }))
    expect(leiter.length, 'die Treffpunkt-Automatik hat niemanden eingeteilt').toBeGreaterThan(0)
    const nach = reducer({ ...leer, planerNotizen: { [leiter[0]!]: 'Leitet nur samstags' } }, { type: 'fsAutoAssign', onlyGroup: null })
    expect(nach.autoErgebnis?.mitNotiz).toEqual([leiter[0]])
  })

  it('in der Ansicht als Gruppenaufseher nicht — er liest keine Notizen', () => {
    const leer = ohneLeiter()
    const notizen = Object.fromEntries(leiterDerWoche(reducer(leer, { type: 'fsAutoAssign', onlyGroup: null })).map((id) => [id, 'Notiz']))
    const gruppe = leer.groups[0]!.id
    const nach = reducer(
      { ...leer, planerNotizen: notizen, ansicht: { stufe: 'gruppenaufseher', gruppe } },
      { type: 'fsAutoAssign', onlyGroup: gruppe },
    )
    // Eingeteilt hat sie jemanden mit Notiz — sonst fehlte er aus dem falschen Grund.
    expect(leiterDerWoche(nach).filter((id) => notizen[id]).length).toBeGreaterThan(0)
    expect(nach.autoErgebnis?.mitNotiz ?? []).toEqual([])
  })
})

describe('eingeteiltMitNotiz', () => {
  it('folgt den Plätzen, nimmt jede Person einmal und überspringt Plätze ohne Person', () => {
    const gesetzt = [
      { key: 'k1', name: 'Gruppe 1' },
      { key: 'k2', name: 'B', pid: 'p-b' },
      { key: 'k3', name: 'A', pid: 'p-a' },
      { key: 'k4', name: 'B', pid: 'p-b' },
      { key: 'k5', name: 'C', pid: 'p-c' },
    ]
    expect(eingeteiltMitNotiz(gesetzt, { 'p-a': 'a', 'p-b': 'b' })).toEqual(['p-b', 'p-a'])
    expect(eingeteiltMitNotiz(gesetzt, { 'p-z': 'z' })).toEqual([])
    expect(eingeteiltMitNotiz([], { 'p-a': 'a' })).toEqual([])
  })
})
