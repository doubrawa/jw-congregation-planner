import { describe, expect, it } from 'vitest'
import { buildImportWeek, DEMO_SERVICES } from '../../tests/testdaten/testdaten'
import { displayName, isSong, serviceQualKey } from './helpers'
import { partWorkload, workloadOf } from './auslastung'
import type { AbsenceSet } from './absence'
import { autoAssignMeeting } from './planung/automatik'
import { autoZuruecknehmen, neuBesetztePlaetze } from './planung/auto-zurueck'
import type { Group, Meeting, PartItem, Person, Qualifications, Service, Week } from './types'

/** Person, die nur über ihren Namen zugeordnet wird (Slots ohne pid). */
import { emptyQualifications } from './helpers'
import { privSetzen } from './helpers'

function alsPerson(name: string): Person {
  return {
    id: `test-${name}`, fn: name, ln: '', role: 'verkuendiger', female: false,
    priv: emptyQualifications(),
  }
}


/**
 * Simulation der Auto-Zuteilung mit einer großen Versammlung (~100 Personen)
 * über mehrere Wochen. Prüft die Kernregeln (kein Helfer+Aufgabe am selben
 * Tag, Vorsitz betet, fixer WT-Leiter/Vertreter, offen bleibende Slots) und
 * die Ausgewogenheit der Verteilung.
 */

/** Bereiche der Demo-Hilfsdienste (je Dienst einer). */
const TON = serviceQualKey('ton')
const MIK = serviceQualKey('mik')
const ZOOM = serviceQualKey('zoom')
/** Die drei Ordner-Dienste sind eigene Bereiche — „Ordner“ heißt hier: alle drei. */
const ORDNER = [serviceQualKey('eingang'), serviceQualKey('saal'), serviceQualKey('rund')]

let counter = 0
function priv(on: string[]): Qualifications {
  const base: Qualifications = {
    vorsitzMid: false, vorsitzWe: false, vortrag: false, gebet: false, bibellesung: false, leser: false,
    schulung: false, schulungPartner: false, studium: false, treffpunkt: false,
  }
  for (const key of on) privSetzen(base, key, true)
  return base
}
function mk(
  quals: string[],
  opts: { wtLeiter?: boolean; wtVertreter?: boolean; female?: boolean } = {},
): Person {
  counter += 1
  const pv = priv(quals)
  if (opts.wtLeiter) pv.wtLeiter = true
  if (opts.wtVertreter) pv.wtVertreter = true
  return {
    id: `s${counter}`,
    fn: 'Test',
    ln: `P${counter}`, // eindeutiger Anzeigename "T. P<n>"
    role: 'verkuendiger',
    priv: pv,
    ...(opts.female ? { female: true } : {}),
  }
}
function many(n: number, quals: string[]): Person[] {
  return Array.from({ length: n }, () => mk(quals))
}

/** Belegte Programmpunkt-Namen einer Zusammenkunft (ohne Lieder/Externe). */
function partNames(meeting: Meeting): string[] {
  const names: string[] = []
  for (const section of meeting.sections) {
    for (const item of section.items) {
      if (isSong(item)) continue
      for (const slot of item.names) {
        if (slot.name && !/Gastredner|Kreisaufseher/.test(slot.rolle ?? '')) names.push(slot.name)
      }
    }
  }
  return names
}
/** Belegte Hilfsdienst-Namen (ohne Gruppen-Rotation). */
function helperNames(meeting: Meeting, services: Service[]): string[] {
  const names: string[] = []
  for (const svc of services) {
    if (svc.groups) continue
    for (const slot of meeting.helpers[svc.key] ?? []) if (slot.name) names.push(slot.name)
  }
  return names
}
function openingSlot(meeting: Meeting, rolle: string): string {
  const opening = meeting.sections.find((s) => s.label === 'ERÖFFNUNG')
  const slots = (opening?.items ?? []).flatMap((i) => (isSong(i) ? [] : i.names))
  return slots.find((s) => s.rolle === rolle)?.name ?? ''
}
function wtLeiterName(meeting: Meeting): string {
  const sec = meeting.sections.find((s) => s.label === 'WACHTTURM-STUDIUM')
  const slots = (sec?.items ?? []).flatMap((i) => (isSong(i) ? [] : i.names))
  return slots.find((s) => s.rolle === 'Leiter')?.name ?? ''
}

/**
 * Abwesenheits-Menge von Hand: „Person fehlt in diesen Wochen" (beide
 * Zusammenkünfte). Die Übersetzung von Datum zu Woche prüft absence.test.ts —
 * hier geht es nur um das Verhalten der Zuteilung.
 */
function abwesendIn(pid: string, ...wochen: number[]): AbsenceSet {
  return new Set(wochen.flatMap((wi) => [`${pid}|${wi}|mid`, `${pid}|${wi}|we`]))
}

function simulate(
  persons: Person[],
  services: Service[],
  nWeeks: number,
  abwesend: AbsenceSet = new Set(),
): Week[] {
  let weeks: Week[] = Array.from({ length: nWeeks }, (_, i) => ({
    ...buildImportWeek(),
    // Eigener Montag je Woche (T66): der Abstand steckt seit T36 im Datum,
    // nicht im Index — zwoelf gleiche Startdaten waeren zwoelfmal dieselbe Woche.
    start: new Date(Date.UTC(2026, 8, 7 + i * 7)).toISOString().slice(0, 10),
  }))
  for (let wi = 0; wi < nWeeks; wi++) {
    weeks = autoAssignMeeting(weeks, wi, 'mid', persons, services, [], 'all', abwesend).weeks
    weeks = autoAssignMeeting(weeks, wi, 'we', persons, services, [], 'all', abwesend).weeks
  }
  return weeks
}

describe('Auto-Zuteilung — getrennter Umfang (Aufgaben / Hilfsdienste)', () => {
  const people: Person[] = [
    mk(['vorsitzMid', 'vorsitzWe', 'vortrag', 'gebet', 'studium', 'bibellesung', 'leser', 'schulung']),
    ...many(6, ['vortrag', 'gebet', 'bibellesung', 'leser', 'schulung']),
    ...many(6, [TON, MIK, ...ORDNER]),
  ]
  const week = () => [buildImportWeek()]

  it("scope 'parts' besetzt Programmpunkte, lässt Hilfsdienste offen", () => {
    const m = autoAssignMeeting(week(), 0, 'mid', people, DEMO_SERVICES, [], 'parts').weeks[0]!.mid
    expect(partNames(m).length).toBeGreaterThan(0)
    expect(helperNames(m, DEMO_SERVICES)).toEqual([])
  })

  it("scope 'helpers' besetzt Hilfsdienste, lässt Programmpunkte offen", () => {
    const m = autoAssignMeeting(week(), 0, 'mid', people, DEMO_SERVICES, [], 'helpers').weeks[0]!.mid
    expect(helperNames(m, DEMO_SERVICES).length).toBeGreaterThan(0)
    expect(partNames(m)).toEqual([])
  })
})

/**
 * **„Rückgängig" nach Automatisch** an einer ganzen geholten Woche: zurück
 * geht genau, was die Automatik gesetzt hat — Programmpunkte wie Hilfsdienste,
 * nur in der Zusammenkunft, für die sie lief.
 */
describe('Automatisch zurücknehmen (autoZuruecknehmen)', () => {
  const people: Person[] = [
    mk(['vorsitzMid', 'vorsitzWe', 'vortrag', 'gebet', 'studium', 'bibellesung', 'leser', 'schulung']),
    ...many(6, ['vortrag', 'gebet', 'bibellesung', 'leser', 'schulung']),
    ...many(6, [TON, MIK, ...ORDNER]),
  ]
  /** Vorher und nachher einer automatisch geplanten Zusammenkunft. */
  const geplant = (vorher: Week[], tab: 'mid' | 'we') => {
    const nachher = autoAssignMeeting(vorher, 0, tab, people, DEMO_SERVICES).weeks
    return { nachher, gesetzt: neuBesetztePlaetze(vorher, nachher, 0, [tab], DEMO_SERVICES) }
  }

  it('leert Programmpunkte und Hilfsdienste, die eben gesetzt wurden', () => {
    const { nachher, gesetzt } = geplant([buildImportWeek()], 'mid')
    expect(partNames(nachher[0]!.mid).length).toBeGreaterThan(0)
    expect(helperNames(nachher[0]!.mid, DEMO_SERVICES).length).toBeGreaterThan(0)
    const { weeks, frei } = autoZuruecknehmen({ weeks: nachher, fsWeeks: [[]], services: DEMO_SERVICES }, gesetzt)
    expect(frei).toHaveLength(gesetzt.length)
    expect(partNames(weeks[0]!.mid)).toEqual([])
    expect(helperNames(weeks[0]!.mid, DEMO_SERVICES)).toEqual([])
  })

  it('lässt einen externen Redner unangetastet — ihn hat die Automatik nicht gesetzt', () => {
    const w = [buildImportWeek()]
    const talk = w[0]!.we.sections.find((s) => s.label === 'ÖFFENTLICHER VORTRAG')
    const slot = talk && !isSong(talk.items[0]!) ? (talk.items[0] as PartItem).names[0] : undefined
    if (!slot) throw new Error('Testaufbau: kein Vortrag')
    slot.name = 'M. Extern'
    const { nachher, gesetzt } = geplant(w, 'we')
    const { weeks } = autoZuruecknehmen({ weeks: nachher, fsWeeks: [[]], services: DEMO_SERVICES }, gesetzt)
    const after = weeks[0]!.we.sections.find((s) => s.label === 'ÖFFENTLICHER VORTRAG')
    const nameAfter = after && !isSong(after.items[0]!) ? (after.items[0] as PartItem).names[0]!.name : ''
    expect(nameAfter).toBe('M. Extern')
  })

  it('nimmt nur die Zusammenkunft zurück, für die es lief — die andere bleibt geplant', () => {
    const mitWe = autoAssignMeeting([buildImportWeek()], 0, 'we', people, DEMO_SERVICES).weeks
    const { nachher, gesetzt } = geplant(mitWe, 'mid')
    const { weeks } = autoZuruecknehmen({ weeks: nachher, fsWeeks: [[]], services: DEMO_SERVICES }, gesetzt)
    expect(partNames(weeks[0]!.mid)).toEqual([])
    expect(partNames(weeks[0]!.we)).toEqual(partNames(mitWe[0]!.we))
  })

  it('lässt die Eingabe unverändert (pur)', () => {
    const { nachher, gesetzt } = geplant([buildImportWeek()], 'mid')
    const snapshot = JSON.stringify(nachher)
    autoZuruecknehmen({ weeks: nachher, fsWeeks: [[]], services: DEMO_SERVICES }, gesetzt)
    expect(JSON.stringify(nachher)).toBe(snapshot)
  })
})

describe('Auto-Zuteilung — Simulation (~100 Personen, 12 Wochen)', () => {
  // Konduktor Woche 3 abwesend → Vertreter muss übernehmen.
  const conductor = mk(['studium', 'vorsitzMid', 'vorsitzWe', 'vortrag', 'gebet', 'bibellesung', 'leser', 'schulung'], { wtLeiter: true })
  const deputy = mk(['studium', 'vorsitzMid', 'vorsitzWe', 'vortrag', 'gebet', 'bibellesung', 'leser', 'schulung'], { wtVertreter: true })
  const elders = many(10, ['vorsitzMid', 'vorsitzWe', 'vortrag', 'gebet', 'studium', 'bibellesung', 'leser', 'schulung'])
  const servants = many(20, ['vortrag', 'gebet', 'bibellesung', 'leser', 'schulung', MIK, ...ORDNER])
  const tonPool = many(4, [TON]) // nur Ton → für den Balance-Test
  const mikPool = many(12, [MIK])
  const ordPool = many(16, ORDNER)
  const sisters = Array.from({ length: 24 }, () => mk(['schulung'], { female: true }))
  const readers = many(10, ['bibellesung', 'leser'])
  const speakers = many(6, ['vortrag', 'gebet'])

  const persons: Person[] = [
    conductor, deputy, ...elders, ...servants, ...tonPool, ...mikPool,
    ...ordPool, ...sisters, ...readers, ...speakers,
  ]
  const weeks = simulate(persons, DEMO_SERVICES, 12, abwesendIn(conductor.id, 3))

  it('stellt ~100 Personen bereit', () => {
    expect(persons.length).toBeGreaterThanOrEqual(100)
    // eindeutige Anzeigenamen (sonst wären Auslastung/Konflikte falsch)
    const names = persons.map(displayName)
    expect(new Set(names).size).toBe(names.length)
  })

  it('niemand hat Hilfsdienst UND Programmpunkt am selben Tag', () => {
    for (const week of weeks) {
      for (const meeting of [week.mid, week.we]) {
        const parts = new Set(partNames(meeting))
        for (const helper of helperNames(meeting, DEMO_SERVICES)) {
          expect(parts.has(helper)).toBe(false)
        }
      }
    }
  })

  it('mehrfach dran ist nur der Vorsitz — mit Anfangsgebet, am Wochenende auch als Leser (T131)', () => {
    for (const week of weeks) {
      for (const [meeting, plaetze] of [[week.mid, 2], [week.we, 3]] as const) {
        const counts = new Map<string, number>()
        for (const name of partNames(meeting)) counts.set(name, (counts.get(name) ?? 0) + 1)
        const vorsitz = openingSlot(meeting, 'Vorsitz')
        for (const [name, count] of counts) {
          if (count > 1) {
            expect(name).toBe(vorsitz) // nur die Vorsitz-Person darf mehrfach dran sein
            expect(count).toBe(plaetze)
          }
        }
      }
    }
  })

  it('am Wochenende liest der Vorsitzende den Wachtturm (T131)', () => {
    for (const week of weeks) {
      const vorsitz = openingSlot(week.we, 'Vorsitz')
      const sec = week.we.sections.find((s) => s.label === 'WACHTTURM-STUDIUM')
      const leser = (sec?.items ?? []).flatMap((i) => (isSong(i) ? [] : i.names)).find((s) => s.rolle === 'Leser')
      if (vorsitz && leser) expect(leser.name).toBe(vorsitz)
    }
  })

  it('Vorsitz betet zu Beginn (Anfangsgebet = Vorsitz-Person)', () => {
    for (const week of weeks) {
      for (const meeting of [week.mid, week.we]) {
        const vorsitz = openingSlot(meeting, 'Vorsitz')
        if (vorsitz) expect(openingSlot(meeting, 'Gebet')).toBe(vorsitz)
      }
    }
  })

  it('fester WT-Studium-Leiter, Vertreter nur bei dessen Abwesenheit', () => {
    weeks.forEach((week, wi) => {
      const expected = wi === 3 ? displayName(deputy) : displayName(conductor)
      expect(wtLeiterName(week.we)).toBe(expected)
    })
  })

  it('verteilt die Ton-Aufgaben gleichmäßig (Strichliste)', () => {
    const tonNames = new Set(tonPool.map(displayName))
    const counts = new Map<string, number>()
    for (const name of tonNames) counts.set(name, 0)
    for (const week of weeks) {
      for (const meeting of [week.mid, week.we]) {
        const t = meeting.helpers.ton?.[0]?.name
        if (t && counts.has(t)) counts.set(t, (counts.get(t) ?? 0) + 1)
      }
    }
    const values = [...counts.values()]
    expect(Math.min(...values)).toBeGreaterThan(0)
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1)
  })

  it('lässt nicht besetzbare Slots offen (statt zu erzwingen)', () => {
    // Nur ein einziger Zoom-Ordner-fähiger Mensch, der obendrein abwesend ist
    const solo = mk([ZOOM])
    const zoomOnly: Service[] = [{ key: 'zoom', name: 'Zoom-Ordner', count: 1, groups: false }]
    const w = simulate([solo], zoomOnly, 1, abwesendIn(solo.id, 0))
    expect(w[0]!.mid.helpers.zoom?.[0]?.name ?? '').toBe('') // bleibt offen
  })
})

/* ---- Hilfsbauten für Fenster-/Asymmetrie-Tests -------------------------- */

function named(fn: string, ln: string, quals: string[]): Person {
  return { id: `n-${ln}`, fn, ln, role: 'verkuendiger', priv: priv(quals) }
}
function emptyMeeting(): Meeting {
  return { date: '', end: '', sections: [], helpers: {} }
}
/** Meeting mit `n` Programmpunkten, die alle `name` zugeteilt sind (Historie). */
function partHistoryMeeting(name: string, n: number): Meeting {
  const names = Array.from({ length: n }, () => ({ name, bereichsKey: 'vortrag' }))
  return { date: '', end: '', sections: [{ label: 'X', farbe: 'neutral', items: [{ iid: 'i8', title: 'T', names }] }], helpers: {} }
}
function wk(mid: Meeting, we: Meeting): Week {
  return { range: '', book: '', start: '2026-09-07', mid, we }
}
const MIK1: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 1, groups: false }]

describe('Gleitendes Fenster (±3 Wochen)', () => {
  it('zählt nur Einteilungen innerhalb des Fensters', () => {
    const a = named('Anton', 'Anton', [MIK]) // "A. Anton"
    const b = named('Bruno', 'Bruno', [MIK]) // "B. Bruno"
    // Fortlaufende Montage: das Fenster wird in Wochen gemessen, nicht in
    // Einträgen (`lastFenster`). Mit sechsmal demselben Datum gäbe es keinen
    // Abstand, den dieser Test prüfen könnte.
    const weeks: Week[] = Array.from({ length: 6 }, (_unused, i) => ({
      ...wk(emptyMeeting(), emptyMeeting()),
      start: new Date(Date.UTC(2026, 8, 7) + i * 7 * 864e5).toISOString().slice(0, 10),
    }))
    weeks[0]!.mid.helpers.mik = [{ name: 'Anton Anton' }] // weit weg → außerhalb des Fensters von Woche 5
    weeks[4]!.mid.helpers.mik = [{ name: 'Bruno Bruno' }] // nah dran → innerhalb des Fensters
    // Fenster für Woche 5 = [2..5]: A zählt als 0, B als 1 → A wird gewählt
    const res = autoAssignMeeting(weeks, 5, 'mid', [a, b], MIK1)
    expect(res.weeks[5]!.mid.helpers.mik?.[0]?.name).toBe('Anton Anton')
  })
})

describe('Asymmetrie Aufgaben ↔ Hilfsdienste', () => {
  it('wer viele Aufgaben hat, bekommt weniger Hilfsdienste', () => {
    // P hat in der Historie 3 Programmpunkte; drei reine Mikrofon-Leute sind frei.
    const p = named('Paul', 'Part', ['vortrag', MIK]) // "P. Part"
    const mikOnly = [named('Max', 'Mik1', [MIK]), named('Mia', 'Mik2', [MIK]), named('Mio', 'Mik3', [MIK])]
    const weeks: Week[] = [
      wk(partHistoryMeeting('Paul Part', 3), emptyMeeting()),
      wk(emptyMeeting(), emptyMeeting()),
    ]
    const mik2: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 2, groups: false }]
    const res = autoAssignMeeting(weeks, 1, 'mid', [p, ...mikOnly], mik2)
    const mik = (res.weeks[1]!.mid.helpers.mik ?? []).map((s) => s.name)
    expect(mik).not.toContain('Paul Part') // hohe Gesamtlast → kein Hilfsdienst
    expect(mik.some((n) => n.endsWith('Mik1') || n.endsWith('Mik2') || n.endsWith('Mik3'))).toBe(true) // freie Leute übernehmen
  })

  it('Hilfsdienst-Last verringert die Aufgaben-Zuteilung NICHT', () => {
    // Q hat viele Hilfsdienste, aber 0 Aufgaben-Last → volle Chance auf Aufgaben.
    const q = named('Quirin', 'Quell', ['vortrag', MIK]) // "Q. Quell"
    const history = emptyMeeting()
    history.helpers.mik = [{ name: 'Quirin Quell' }]
    const weeks: Week[] = [wk(history, emptyMeeting()), wk(history, emptyMeeting()), wk(history, emptyMeeting())]
    // Aufgaben-Last (partWorkload) bleibt 0 trotz vieler Hilfsdienste
    expect(partWorkload(weeks, alsPerson('Quirin Quell'))).toBe(0)
    expect(workloadOf(weeks, alsPerson('Quirin Quell'))).toBeGreaterThan(0)
    // In einer Aufgaben-Auswahl ist Q gleichauf mit einem frischen vortrag-Leut:
    const fresh = named('Rolf', 'Rein', ['vortrag']) // "R. Rein"
    const plan: Week[] = [...weeks, wk(partHistoryMeeting('', 0), emptyMeeting())]
    plan[3]!.mid = { date: '', end: '', sections: [{ label: 'X', farbe: 'neutral', items: [{ iid: 'i7', title: 'T', names: [{ name: '', bereichsKey: 'vortrag' }] }] }], helpers: {} }
    const res = autoAssignMeeting(plan, 3, 'mid', [q, fresh], [])
    // Fenster für Woche 3 = [0..3]; Q hat partLoad 0 wie R → einer von beiden
    // bekommt die Aufgabe (nicht durch Hilfsdienste ausgeschlossen).
    const assigned = (res.weeks[3]!.mid.sections[0]!.items[0] as PartItem).names[0]!.name
    expect(['Quirin Quell', 'Rolf Rein']).toContain(assigned)
  })
})

describe('Hilfsdienst-Bereiche (1:1 zum Dienst)', () => {
  const oneWeek = (): Week[] => [wk(emptyMeeting(), emptyMeeting())]

  it('trennt Dienste, die früher einen Bereich teilten (Eingangs- vs. Saalordner)', () => {
    const entranceOnly = named('Erik', 'Eingang', [serviceQualKey('eingang')])
    const services: Service[] = [
      { key: 'eingang', name: 'Eingangsordner', count: 1, groups: false },
      { key: 'saal', name: 'Saalordner', count: 1, groups: false },
    ]
    const res = autoAssignMeeting(oneWeek(), 0, 'mid', [entranceOnly], services)
    expect(res.weeks[0]!.mid.helpers.eingang?.[0]?.name).toBe('Erik Eingang')
    expect(res.weeks[0]!.mid.helpers.saal?.[0]?.name ?? '').toBe('') // eigener Bereich → offen
    expect(res.offen).toHaveLength(1)
  })

  it('ein neu angelegter Dienst bringt seinen eigenen Bereich mit', () => {
    const parking: Service[] = [{ key: 'svc-parkplatz', name: 'Parkplatz', count: 1, groups: false }]
    const nobody = named('Otto', 'Ohne', [MIK]) // qualifiziert, aber nicht für Parkplatz
    const willing = named('Werner', 'Wagen', [serviceQualKey('svc-parkplatz')])

    const without = autoAssignMeeting(oneWeek(), 0, 'mid', [nobody], parking)
    expect(without.weeks[0]!.mid.helpers['svc-parkplatz']?.[0]?.name ?? '').toBe('')

    const with_ = autoAssignMeeting(oneWeek(), 0, 'mid', [nobody, willing], parking)
    expect(with_.weeks[0]!.mid.helpers['svc-parkplatz']?.[0]?.name).toBe('Werner Wagen')
  })

  it('keine Geschlechts-Sperre: Schwestern mit aktiviertem Bereich werden zugeteilt', () => {
    const sister = mk([MIK], { female: true })
    const res = autoAssignMeeting(oneWeek(), 0, 'mid', [sister], MIK1)
    expect(res.weeks[0]!.mid.helpers.mik?.[0]?.name ?? '').not.toBe('')
  })
})

describe('Predigtdienstgruppen (Reinigung)', () => {
  const emptyMeeting = (): Meeting => ({ date: '', end: '', sections: [], helpers: {} })
  const wk1 = (): Week => ({ range: '', book: '', start: '2026-09-07', mid: emptyMeeting(), we: emptyMeeting() })
  const REIN: Service[] = [{ key: 'rein', name: 'Reinigung', count: 1, groups: true }]

  it('Reinigung rotiert über die konfigurierten Gruppen (mod Anzahl)', () => {
    const groups: Group[] = [
      { id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null },
      { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null },
    ]
    const montage = ['2026-09-07', '2026-09-14', '2026-09-21']
    const weeks: Week[] = montage.map((start) => ({ ...wk1(), start }))
    const gruppe = (ws: Week[], wi: number): string | undefined =>
      autoAssignMeeting(ws, wi, 'mid', [], REIN, groups).weeks[wi]?.mid.helpers.rein?.[0]?.name
    expect(gruppe(weeks, 0)).not.toBe(gruppe(weeks, 1))
    expect(gruppe(weeks, 2)).toBe(gruppe(weeks, 0))
  })

  it('die Reinigung hängt am Montag der Woche, nicht an ihrer Position im Ladefenster', () => {
    // Das Fenster hält die jüngsten 52 Wochen und rutscht mit jedem Import. Ab
    // dann lag jede neue Woche an derselben Stelle — und nach dem Index
    // gerechnet reinigte Woche für Woche dieselbe Gruppe.
    const groups: Group[] = ['g1', 'g2', 'g3'].map((id, i) => ({
      id, name: `Gruppe ${i + 1}`, overseerId: null, assistantId: null,
    }))
    const fenster = (ab: number): Week[] =>
      Array.from({ length: 52 }, (_unused, i) => ({
        ...wk1(),
        start: new Date(Date.UTC(2026, 8, 7) + (ab + i) * 7 * 864e5).toISOString().slice(0, 10),
      }))
    const neueste = (ab: number): string | undefined =>
      autoAssignMeeting(fenster(ab), 51, 'mid', [], REIN, groups).weeks[51]?.mid.helpers.rein?.[0]?.name
    expect(new Set([0, 1, 2].map(neueste)).size).toBe(3)
  })

  it('Aufseher/Gehilfe der reinigenden Gruppe bekommen möglichst keinen weiteren Hilfsdienst', () => {
    // Woche 0 → Gruppe 1 reinigt. Aufseher (Otto) und ein freier Bruder können
    // beide Mikrofon; der Aufseher soll den Mikro-Dienst NICHT bekommen.
    const overseer: Person = {
      id: 'ov1', fn: 'Otto', ln: 'Overseer', role: 'aeltester', priv: priv([MIK]),
    }
    const free = named('Frank', 'Frei', [MIK])
    const groups: Group[] = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'ov1', assistantId: null }]
    const services: Service[] = [
      { key: 'mik', name: 'Mikrofone', count: 1, groups: false },
      { key: 'rein', name: 'Reinigung', count: 1, groups: true },
    ]
    const res = autoAssignMeeting([wk1()], 0, 'mid', [overseer, free], services, groups)
    expect(res.weeks[0]!.mid.helpers.mik?.[0]?.name).toBe('Frank Frei')

    // Ohne Alternative bekommt der Aufseher den Dienst trotzdem (weiche Regel).
    const solo = autoAssignMeeting([wk1()], 0, 'mid', [overseer], services, groups)
    expect(solo.weeks[0]!.mid.helpers.mik?.[0]?.name).toBe('Otto Overseer')
  })
})

/**
 * **Gruppen aus der Reinigung nehmen** (18.10.2026). Im Blatt der Reinigung
 * lässt sich jede Gruppe abschalten (`Group.ohneReinigung`) — etwa eine, die
 * weit weg wohnt. „Automatisch" geht dann nur noch unter den übrigen reihum.
 */
describe('Gruppen aus der Reinigung genommen', () => {
  const leer = (): Meeting => ({ date: '', end: '', sections: [], helpers: {} })
  const REIN: Service[] = [{ key: 'rein', name: 'Reinigung', count: 1, groups: true }]
  const gruppe = (n: number, extra: Partial<Group> = {}): Group => ({
    id: `g${n}`, name: `Gruppe ${n}`, overseerId: null, assistantId: null, ...extra,
  })
  /** Zwölf aufeinanderfolgende Wochen — genug, dass jede Gruppe mehrmals dran wäre. */
  const WOCHEN: Week[] = Array.from({ length: 12 }, (_unused, i) => ({
    range: '', book: '', mid: leer(), we: leer(),
    start: new Date(Date.UTC(2026, 8, 7) + i * 7 * 864e5).toISOString().slice(0, 10),
  }))
  const reinigt = (groups: Group[], wi: number): string | undefined =>
    autoAssignMeeting(WOCHEN, wi, 'mid', [], REIN, groups).weeks[wi]?.mid.helpers.rein?.[0]?.name
  const ueberAlle = (groups: Group[]): string[] => WOCHEN.map((_w, wi) => reinigt(groups, wi) ?? '')

  it('eine herausgenommene Gruppe reinigt in keiner Woche — die übrigen wechseln sich ab', () => {
    const groups = [gruppe(1), gruppe(2, { ohneReinigung: true }), gruppe(3)]
    const folge = ueberAlle(groups)
    expect(new Set(folge)).toEqual(new Set(['Gruppe 1', 'Gruppe 3']))
    // Reihum, nicht immer dieselbe: Woche für Woche die andere.
    for (let wi = 1; wi < folge.length; wi++) expect(folge[wi]).not.toBe(folge[wi - 1])
  })

  it('wieder hineingenommen ist sie wieder dabei', () => {
    const folge = ueberAlle([gruppe(1), gruppe(2, { ohneReinigung: false }), gruppe(3)])
    expect(new Set(folge)).toEqual(new Set(['Gruppe 1', 'Gruppe 2', 'Gruppe 3']))
  })

  it('sind alle herausgenommen, bleibt die Reinigung offen — und es heißt nicht „Gruppe 1"', () => {
    // Ohne angelegte Gruppen rotiert sie über „Gruppe 1–3". Hier gibt es
    // Gruppen; erfunden wird keine, und der Lauf meldet den Platz als offen.
    const alle = [gruppe(1, { ohneReinigung: true }), gruppe(2, { ohneReinigung: true })]
    const res = autoAssignMeeting(WOCHEN, 0, 'mid', [], REIN, alle)
    expect(res.weeks[0]!.mid.helpers.rein?.[0]?.name ?? '').toBe('')
    expect(res.count).toBe(0)
    expect(res.offen).toHaveLength(1)
  })

  it('ohne angelegte Gruppen bleibt es bei „Gruppe 1–3"', () => {
    expect(new Set(ueberAlle([]))).toEqual(new Set(['Gruppe 1', 'Gruppe 2', 'Gruppe 3']))
  })

  const mik = (id: string, fn: string, ln: string): Person => ({
    id, fn, ln, role: 'aeltester', priv: priv([MIK]),
  })
  const otto = mik('ov1', 'Otto', 'Overseer')
  const paul = mik('ov2', 'Paul', 'Putz')
  const MIK_UND_REIN: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 1, groups: false }, ...REIN]

  it('Aufseher und Gehilfe einer herausgenommenen Gruppe sind nie mit der Reinigung beschäftigt', () => {
    // Gruppe 1 reinigt nicht; ihr Aufseher Otto soll deshalb in keiner Woche
    // hinter Frank zurückstehen. Gruppe 2 ist die einzige, die reinigt — ihr
    // Aufseher Paul bekommt den Mikrofondienst nur, wenn sonst keiner frei ist.
    const groups = [gruppe(1, { overseerId: 'ov1', ohneReinigung: true }), gruppe(2, { overseerId: 'ov2' })]
    for (let wi = 0; wi < 4; wi++) {
      const res = autoAssignMeeting(WOCHEN, wi, 'mid', [otto, paul], MIK_UND_REIN, groups)
      expect(res.weeks[wi]!.mid.helpers.rein?.[0]?.name).toBe('Gruppe 2')
      expect(res.weeks[wi]!.mid.helpers.mik?.[0]?.name).toBe('Otto Overseer')
    }
  })

  it('steht eine herausgenommene Gruppe noch im Platz, ist ihr Aufseher mit der Reinigung beschäftigt', () => {
    // Gruppe 1 ist abgeschaltet, aber noch eingetragen — sie bleibt, bis der
    // Platz neu besetzt wird. Otto reinigt also in dieser Woche; das Mikrofon
    // bekommt Paul, obwohl seine Gruppe 2 an der Reihe wäre (Review 18.10.2026).
    const groups = [gruppe(1, { overseerId: 'ov1', ohneReinigung: true }), gruppe(2, { overseerId: 'ov2' })]
    for (let wi = 0; wi < 4; wi++) {
      const eingetragen = WOCHEN.map((w, i) => (i === wi ? { ...w, mid: { ...leer(), helpers: { rein: [{ name: 'Gruppe 1' }] } } } : w))
      const res = autoAssignMeeting(eingetragen, wi, 'mid', [otto, paul], MIK_UND_REIN, groups)
      expect(res.weeks[wi]!.mid.helpers.rein?.[0]?.name).toBe('Gruppe 1')
      expect(res.weeks[wi]!.mid.helpers.mik?.[0]?.name).toBe('Paul Putz')
    }
  })
})
