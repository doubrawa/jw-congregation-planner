import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildImportWeek } from '../../tests/testdaten/testdaten'
import { KEINE_ABWESENHEIT } from './absence'
import { KEINE_EINSCHRAENKUNGEN, personenPaar } from './einschraenkungen'
import { fsAutoAssign } from './fs'
import { emptyQualifications, isSong, istArt, privSetzen } from './helpers'
import { neueWocheEinordnen } from './neue-woche'
import { platzAuswahl } from './offene-plaetze'
import { autoAssignMeeting, festenWtLeiterEintragen, platzRang } from './planung/automatik'
import { slotValue } from './planung/zuteilen'
import type { Einschraenkungen, FsInstance, MeetingKey, MeetingSlotSelection, PartItem, Person, Service, Week } from './types'
import { STANDARD_ZEITEN } from './vorgaben'

/**
 * **„Automatisch" hält sich an die Einschränkungen** — was der Planer sonst
 * hinterher von Hand richtet: Der Schichtarbeiter steht in der falschen Woche
 * im Plan, der Bruder mit Sonntagsdienst am Sonntag, und von Eltern kleiner
 * Kinder sind beide zugleich dran.
 *
 * Verteidigt wird auch, was *nicht* passiert: Kann niemand sonst, bleibt der
 * Platz offen und wird als offen gemeldet — die Einschränkung weicht nicht, weil
 * es eng wird. Und was der Planer von Hand gesetzt hat, bleibt stehen.
 */

const KW37 = '2026-09-07'
const KW38 = '2026-09-14'

const person = (id: string, fn: string, ...bereiche: string[]): Person => {
  const priv = emptyQualifications()
  for (const b of bereiche) privSetzen(priv, b, true)
  return { id, fn, ln: 'Probe', role: 'verkuendiger', female: false, priv, grp: null }
}
const ANTON = person('p-anton', 'Anton', 'svc:ton')
const BERND = person('p-bernd', 'Bernd', 'svc:mik', 'bibellesung')

const DIENSTE: Service[] = [
  { key: 'ton', name: 'Ton / Video', count: 1, groups: false },
  { key: 'mik', name: 'Mikrofone', count: 1, groups: false },
]

/** Dienstag mit Bibellesung, Sonntag mit Leser — dazu je ein Platz am Ton und am Mikrofon. */
function woche(start: string): Week {
  const punkt = (iid: string, title: string, bereichsKey: string): PartItem => ({ iid, title, names: [{ name: '', bereichsKey }] })
  return {
    range: '', book: '', start,
    mid: {
      date: '', end: '', helpers: { ton: [], mik: [] },
      sections: [{ label: 'SCHÄTZE AUS GOTTES WORT', farbe: 'petrol', items: [punkt('i-bibel', 'Bibellesung', 'bibellesung')] }],
    },
    we: {
      date: '', end: '', helpers: { ton: [], mik: [] },
      sections: [{ label: 'WACHTTURM-STUDIUM', farbe: 'wein', items: [punkt('i-leser', 'Studium', 'leser')] }],
    },
  }
}

const auto = (weeks: Week[], wi: number, tab: MeetingKey, persons: Person[], e: Einschraenkungen) =>
  autoAssignMeeting(weeks, wi, tab, persons, DIENSTE, [], 'all', KEINE_ABWESENHEIT, e)
/** Wer an einem Hilfsdienst steht. */
const amDienst = (w: Week | undefined, tab: MeetingKey, dienst: string) => w?.[tab].helpers[dienst]?.[0]?.name || null
const bibellesung = (w: Week | undefined) => (w?.mid.sections[0]?.items[0] as PartItem | undefined)?.names[0]?.name || null
const offenePlaetze = (weeks: Week[], keys: readonly string[]) =>
  keys.map((key) => {
    const sel = platzAuswahl(weeks, DIENSTE, key)
    return sel && { kind: sel.kind, tab: sel.tab, was: sel.kind === 'helper' ? sel.svc : sel.priv, leer: slotValue(weeks, sel) === '' }
  })

describe('Nur alle drei Wochen', () => {
  // Er kann in KW 38, dann erst wieder in KW 41.
  const dritte: Einschraenkungen = { ...KEINE_EINSCHRAENKUNGEN, wann: { [ANTON.id]: { wochen: { alle: 3, ab: KW38 } } } }

  it('in einer anderen Woche bleibt sein Platz offen und wird gemeldet, in seiner bekommt er ihn', () => {
    const weeks = [KW37, KW38, '2026-09-21', '2026-09-28', '2026-10-05'].map(woche)
    const amTon = weeks.map((_, wi) => amDienst(auto(weeks, wi, 'mid', [ANTON, BERND], dritte).weeks[wi], 'mid', 'ton'))
    expect(amTon).toEqual([null, 'Anton Probe', null, null, 'Anton Probe'])
    const davor = auto(weeks, 0, 'mid', [ANTON, BERND], dritte)
    expect(offenePlaetze(davor.weeks, davor.offen)).toContainEqual({ kind: 'helper', tab: 'mid', was: 'ton', leer: true })
    // Gegenprobe: Ohne die Einschränkung steht er auch in der ersten da.
    expect(amDienst(auto(weeks, 0, 'mid', [ANTON, BERND], KEINE_EINSCHRAENKUNGEN).weeks[0], 'mid', 'ton')).toBe('Anton Probe')
  })

  it('gibt es jemanden, der kann, bekommt der den Platz', () => {
    const vertretung = person('p-carl', 'Carl', 'svc:ton')
    expect(amDienst(auto([woche(KW37)], 0, 'mid', [ANTON, vertretung], dritte).weeks[0], 'mid', 'ton')).toBe('Carl Probe')
  })

  it('wen der Planer trotzdem eingeteilt hat, der bleibt stehen', () => {
    const w = woche(KW37)
    w.mid.helpers.ton = [{ name: 'Anton Probe', pid: ANTON.id }]
    const r = auto([w], 0, 'mid', [ANTON, BERND], dritte)
    expect(amDienst(r.weeks[0], 'mid', 'ton')).toBe('Anton Probe')
  })
})

describe('Nur an einem Tag der Woche', () => {
  it('unter der Woche ja, am Wochenende bleibt der Platz offen', () => {
    const nurDienstags: Einschraenkungen = { ...KEINE_EINSCHRAENKUNGEN, wann: { [ANTON.id]: { tab: 'mid' } } }
    const weeks = [woche(KW37)]
    expect(amDienst(auto(weeks, 0, 'mid', [ANTON], nurDienstags).weeks[0], 'mid', 'ton')).toBe('Anton Probe')
    const sonntag = auto(weeks, 0, 'we', [ANTON], nurDienstags)
    expect(amDienst(sonntag.weeks[0], 'we', 'ton')).toBeNull()
    // In der Folge des Plans: erst der Leser, dann Mikrofone und Ton — die beiden hat ohnehin niemand.
    expect(offenePlaetze(sonntag.weeks, sonntag.offen).map((p) => p?.was).sort()).toEqual(['leser', 'mik', 'ton'])
  })
})

describe('Nie zusammen in derselben Zusammenkunft', () => {
  const getrennt: Einschraenkungen = { wann: {}, nichtZusammen: [personenPaar(ANTON.id, BERND.id)] }

  it('nur einer von beiden kommt in den Abend — auch wenn der andere Platz dadurch offen bleibt', () => {
    const r = auto([woche(KW37)], 0, 'mid', [ANTON, BERND], getrennt)
    // Bernd liest; der Ton, den nur Anton kann, bleibt offen.
    expect(bibellesung(r.weeks[0])).toBe('Bernd Probe')
    expect(amDienst(r.weeks[0], 'mid', 'ton')).toBeNull()
    expect(offenePlaetze(r.weeks, r.offen)).toContainEqual({ kind: 'helper', tab: 'mid', was: 'ton', leer: true })
    // Gegenprobe: Ohne das Paar bekommt jeder seinen Platz.
    const ohne = auto([woche(KW37)], 0, 'mid', [ANTON, BERND], KEINE_EINSCHRAENKUNGEN)
    expect([bibellesung(ohne.weeks[0]), amDienst(ohne.weeks[0], 'mid', 'ton')]).toEqual(['Bernd Probe', 'Anton Probe'])
  })

  it('am anderen Tag derselben Woche ist der andere dran — getrennt wird je Zusammenkunft', () => {
    const mid = auto([woche(KW37)], 0, 'mid', [ANTON, BERND], getrennt)
    const we = auto(mid.weeks, 0, 'we', [ANTON], getrennt)
    expect(amDienst(we.weeks[0], 'we', 'ton')).toBe('Anton Probe')
  })

  it('zählt auch, wen der Planer vorher von Hand gesetzt hat', () => {
    const w = woche(KW37)
    w.mid.helpers.ton = [{ name: 'Anton Probe', pid: ANTON.id }]
    const r = auto([w], 0, 'mid', [ANTON, BERND], getrennt)
    expect(bibellesung(r.weeks[0])).toBeNull()
    expect(offenePlaetze(r.weeks, r.offen).map((p) => p?.was)).toContain('bibellesung')
  })
})

describe('Der Vorschlag im Zuteilen-Blatt', () => {
  const TON: MeetingSlotSelection = { kind: 'helper', wi: 0, tab: 'mid', svc: 'ton', pos: 0, label: '', priv: 'svc:ton', groups: false }
  const rang = (weeks: Week[], persons: Person[], e: Einschraenkungen) =>
    platzRang(weeks, TON, persons, DIENSTE, [], KEINE_ABWESENHEIT, e).rangfolge.map((p) => p.fn)

  it('nennt niemanden, den „Automatisch" hier überginge', () => {
    const carl = person('p-carl', 'Carl', 'svc:ton')
    const ab38: Einschraenkungen = { ...KEINE_EINSCHRAENKUNGEN, wann: { [ANTON.id]: { wochen: { alle: 2, ab: KW38 } } } }
    expect(rang([woche(KW37)], [ANTON, carl], ab38)).toEqual(['Carl'])
    expect(rang([woche(KW38)], [ANTON, carl], ab38).sort()).toEqual(['Anton', 'Carl'])
  })

  it('wer auf dem Platz steht, trennt niemanden davon — er würde abgelöst', () => {
    // Clara sitzt am Ton. Anton darf nicht mit ihr zusammen — an ihrer Stelle aber schon.
    const clara = person('p-clara', 'Clara', 'svc:ton', 'bibellesung')
    const getrennt: Einschraenkungen = { wann: {}, nichtZusammen: [personenPaar(ANTON.id, clara.id)] }
    const amTon = woche(KW37)
    amTon.mid.helpers.ton = [{ name: 'Clara Probe', pid: clara.id }]
    expect(rang([amTon], [ANTON, clara], getrennt)).toContain('Anton')
    // Liest sie dagegen die Bibellesung, stehen beide im selben Abend.
    const amPult = woche(KW37)
    Object.assign((amPult.mid.sections[0]!.items[0] as PartItem).names[0]!, { name: 'Clara Probe', pid: clara.id })
    expect(rang([amPult], [ANTON, clara], getrennt)).not.toContain('Anton')
  })
})

describe('Der feste Leiter des Wachtturm-Studiums', () => {
  // Die Testwoche beginnt am 5.10.2026; er kann in der davor und in der danach.
  const leiter: Person = { ...person('p-leiter', 'Lars', 'studium', 'wtLeiter'), role: 'aeltester' }
  const vertreter: Person = { ...person('p-vertreter', 'Volker', 'studium', 'wtVertreter'), role: 'aeltester' }
  const nichtJetzt: Einschraenkungen = { ...KEINE_EINSCHRAENKUNGEN, wann: { [leiter.id]: { wochen: { alle: 2, ab: '2026-09-28' } } } }
  const leiterPlatz = (w: Week) =>
    w.we.sections.find((s) => istArt(s, 'wtStudium'))?.items.flatMap((i) => (isSong(i) ? [] : i.names)).find((s) => s.rolle === 'Leiter')?.name

  it('kann er in dieser Woche nicht, leitet sein Vertreter — beim Holen wie bei „Automatisch"', () => {
    const geholt = festenWtLeiterEintragen(buildImportWeek(), [leiter, vertreter], [], STANDARD_ZEITEN, nichtJetzt)
    expect(leiterPlatz(geholt.week)).toBe('Volker Probe')
    const automatisch = autoAssignMeeting([buildImportWeek()], 0, 'we', [leiter, vertreter], [], [], 'all', KEINE_ABWESENHEIT, nichtJetzt)
    expect(leiterPlatz(automatisch.weeks[0]!)).toBe('Volker Probe')
    // Gegenprobe: Ohne die Einschränkung ist es der Leiter.
    expect(leiterPlatz(festenWtLeiterEintragen(buildImportWeek(), [leiter, vertreter], [], STANDARD_ZEITEN).week)).toBe('Lars Probe')
  })

  it('ist sein Tag nicht der Sonntag, ebenso', () => {
    const nurDienstags: Einschraenkungen = { ...KEINE_EINSCHRAENKUNGEN, wann: { [leiter.id]: { tab: 'mid' } } }
    expect(leiterPlatz(festenWtLeiterEintragen(buildImportWeek(), [leiter, vertreter], [], STANDARD_ZEITEN, nurDienstags).week)).toBe('Volker Probe')
  })

  it('die geholte Woche richtet sich nach den Einschränkungen des Bestands', () => {
    const { week } = neueWocheEinordnen(buildImportWeek(), {
      zeiten: STANDARD_ZEITEN, auxClass: false, fsRules: [], gruppenbesuche: [], vorgemerkteAnlaesse: [], vortraege: [],
      persons: [leiter, vertreter], absences: [], einschraenkungen: nichtJetzt,
    })
    expect(leiterPlatz(week)).toBe('Volker Probe')
  })
})

describe('Bei den Treffpunkten', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  const LEITER = person('p-anton', 'Anton', 'treffpunkt')
  const treffpunkt = (id: string, wd: number): FsInstance => ({ id, grp: null, wd, time: '09:30', place: 'Saal', leader: '' }) as FsInstance
  const leiten = (montag: string, e: Einschraenkungen, persons = [LEITER]) =>
    fsAutoAssign([[treffpunkt('t-sa', 6)]], 0, persons, null, [], montag, [], [montag], e)

  it('gilt die Woche: In einer anderen bleibt der Treffpunkt offen und wird genannt, in seiner leitet er', () => {
    const ab38: Einschraenkungen = { ...KEINE_EINSCHRAENKUNGEN, wann: { [LEITER.id]: { wochen: { alle: 2, ab: KW38 } } } }
    const davor = leiten(KW37, ab38)
    expect([davor.fsWeeks[0]![0]!.leader, davor.offen]).toEqual(['', ['t-sa']])
    const seine = leiten(KW38, ab38)
    expect([seine.fsWeeks[0]![0]!.leader, seine.offen]).toEqual(['Anton Probe', []])
  })

  it('gelten der Tag und „nicht zusammen mit" nicht — sie meinen die Zusammenkünfte', () => {
    const nurSonntags: Einschraenkungen = { wann: { [LEITER.id]: { tab: 'we' } }, nichtZusammen: [personenPaar(LEITER.id, BERND.id)] }
    expect(leiten(KW37, nurSonntags, [LEITER, BERND]).fsWeeks[0]![0]!.leader).toBe('Anton Probe')
  })
})
