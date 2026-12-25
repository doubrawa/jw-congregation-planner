import { describe, expect, it } from 'vitest'
import { syncAuxSlots } from './aux-class'
import { buildImportWeek, DEMO_SERVICES } from '../../tests/testdaten/testdaten'
import { displayName, isSong, serviceQualKey } from './helpers'
import { fensterJeWoche, lastFenster, lastJeZusammenkunft, LOAD_RADIUS, LOAD_WEEKS, partWorkload, workloadOf } from './auslastung'
import { autoAssignMeeting } from './planung/automatik'
import type { Meeting, Person, Qualifications, Service, SlotAssignment, Week } from './types'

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
 * Langzeit-Fairness der Auto-Zuteilung.
 *
 * Die Strichliste zählt nur ein gleitendes Fenster von ±LOAD_RADIUS Wochen. Bei
 * Schulungsaufgaben gibt es aber mehr Schwestern als Plätze — dort stehen fast
 * alle im Fenster bei null, die Zahl unterscheidet also nichts mehr und die
 * Auswahl hängt ganz an den Kriterien danach. Diese Tests messen deshalb, was
 * über Monate herauskommt, nicht was eine einzelne Woche tut.
 *
 * Sie hielten drei Fehler fest, die sich erst über einen langen Zeitraum
 * zeigten (Zahlen aus derselben Simulation, 30 Schwestern, ein Jahr):
 *  - Tie-Break-Hash ohne Nachmischung → feste Rangliste nach Namen: 0 bis 13
 *    Aufgaben, eine Schwester ein ganzes Jahr lang keine einzige.
 *  - Zusätzliche Klasse zählte nicht als Auslastung → 16 bis 24.
 *  - Kein Kriterium für „wer wartet am längsten" → 8 bis 12.
 * Heute: 10 bis 11.
 */

let counter = 0
function priv(on: string[]): Qualifications {
  const base: Qualifications = {
    vorsitzMid: false, vorsitzWe: false, vortrag: false, gebet: false, bibellesung: false,
    leser: false, schulung: false, schulungPartner: false, studium: false, treffpunkt: false,
  }
  for (const key of on) privSetzen(base, key, true)
  return base
}
function mk(
  quals: string[],
  opts: { female?: boolean; role?: Person['role']; ln?: string } = {},
): Person {
  counter += 1
  return {
    id: `f${counter}`,
    fn: 'T',
    ln: opts.ln ?? `P${counter}`,
    role: opts.role ?? 'verkuendiger',
    priv: priv(quals),
    ...(opts.female ? { female: true } : {}),
  }
}
function many(n: number, quals: string[], opts: { female?: boolean; role?: Person['role'] } = {}): Person[] {
  return Array.from({ length: n }, () => mk(quals, opts))
}

/** Alle belegten Aufgaben-Namen einer Zusammenkunft — beide Räume, mit Ratgeber. */
function partNames(meeting: Meeting): string[] {
  const names: string[] = []
  for (const section of meeting.sections) {
    for (const item of section.items) {
      if (isSong(item)) continue
      for (const slot of [...item.names, ...(item.aux ?? [])]) if (slot.name) names.push(slot.name)
    }
  }
  if (meeting.auxRatgeber?.name) names.push(meeting.auxRatgeber.name)
  return names
}

/** Wie oft jede der `wer` über alle Wochen eine Aufgabe bekommen hat. */
function strichliste(weeks: Week[], wer: Person[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const p of wer) counts.set(displayName(p), 0)
  for (const week of weeks) {
    for (const meeting of [week.mid, week.we]) {
      for (const name of partNames(meeting)) {
        if (counts.has(name)) counts.set(name, (counts.get(name) ?? 0) + 1)
      }
    }
  }
  return counts
}

/** Wie oft jede der `wer` je Bereich eingeteilt war: Bereich → Name → Anzahl. */
function bereichsZaehlung(weeks: Week[], wer: Person[]): Map<string, Map<string, number>> {
  const namen = new Set(wer.map(displayName))
  const out = new Map<string, Map<string, number>>()
  for (const week of weeks) {
    for (const meeting of [week.mid, week.we]) {
      for (const section of meeting.sections) {
        for (const item of section.items) {
          if (isSong(item)) continue
          for (const slot of [...item.names, ...(item.aux ?? [])]) {
            if (!slot.name || !slot.bereichsKey || !namen.has(slot.name)) continue
            let map = out.get(slot.bereichsKey)
            if (!map) { map = new Map(); out.set(slot.bereichsKey, map) }
            map.set(slot.name, (map.get(slot.name) ?? 0) + 1)
          }
        }
      }
    }
  }
  // Wer im Bereich nie vorkam, muss als 0 auftauchen — sonst misst min nichts.
  for (const map of out.values()) {
    for (const name of namen) if (!map.has(name)) map.set(name, 0)
  }
  return out
}

/** min/max eines Bereichs aus der Bereichs-Zählung. */
function verteilung(proBereich: Map<string, Map<string, number>>, bereich: string): { min: number; max: number } {
  const werte = [...(proBereich.get(bereich)?.values() ?? [])]
  return { min: Math.min(...werte), max: Math.max(...werte) }
}

/** Plant `n` Wochen der Reihe nach durch — wie der Planer Woche für Woche. */
function simulate(persons: Person[], n: number, aux = false): Week[] {
  let weeks: Week[] = Array.from({ length: n }, (_, i) => ({
    ...buildImportWeek(),
    start: montag(i),
  }))
  if (aux) weeks = syncAuxSlots(weeks, true)
  for (let wi = 0; wi < n; wi++) {
    weeks = autoAssignMeeting(weeks, wi, 'mid', persons, DEMO_SERVICES).weeks
    weeks = autoAssignMeeting(weeks, wi, 'we', persons, DEMO_SERVICES).weeks
  }
  return weeks
}

/* ---- Minimalbauten für die Einzelkriterien ------------------------------ */

function emptyMeeting(): Meeting {
  return { date: '', end: '', sections: [], helpers: {} }
}
/** Zusammenkunft mit genau einem offenen Platz des Bereichs `bereich`. */
function einPlatz(bereich: string): Meeting {
  return {
    date: '', end: '',
    sections: [{ label: 'X', farbe: 'neutral', items: [{ iid: 'i6', title: 'T', names: [{ name: '', bereichsKey: bereich }] }] }],
    helpers: {},
  }
}
/** Zusammenkunft, in der `name` einen Platz belegt (Historie). */
function belegt(name: string, bereich = 'vortrag'): Meeting {
  const m = einPlatz(bereich)
  ;(m.sections[0]!.items[0] as { names: SlotAssignment[] }).names[0]!.name = name
  return m
}
/** Montag der Woche `i`, ab 7. September 2026 — Wochen sind sieben Tage. */
function montag(i: number): string {
  const d = new Date(Date.UTC(2026, 8, 7 + i * 7))
  return d.toISOString().slice(0, 10)
}
function wk(mid: Meeting, we: Meeting = emptyMeeting(), i = 0): Week {
  return { range: '', book: '', start: montag(i), mid, we }
}
/** Name auf dem einen Platz der geplanten Woche. */
function gewaehlt(weeks: Week[], wi: number, persons: Person[]): string {
  const res = autoAssignMeeting(weeks, wi, 'mid', persons, [])
  return partNames(res.weeks[wi]!.mid)[0] ?? ''
}

describe('Tie-Break bei gleicher Auslastung', () => {
  /**
   * Stehen mehrere bei null, entscheidet der Hash aus Name + Woche. Er MUSS die
   * Reihenfolge von Woche zu Woche wechseln — sonst ist er eine feste Rangliste
   * nach Namen und wer darin hinten steht, kommt nie dran.
   */
  it('wechselt die Reihenfolge von Woche zu Woche (keine feste Rangliste)', () => {
    const a = mk(['vortrag'], { ln: 'Anders' })
    const b = mk(['vortrag'], { ln: 'Berger' })
    const gewinner = new Set<string>()
    for (let wi = 0; wi < 12; wi++) {
      // Jede Woche mit LEERER Historie planen: beide stehen bei null und sind
      // gleich lange nicht dran gewesen — es entscheidet allein der Hash.
      const weeks: Week[] = Array.from({ length: 12 }, (_, i) => wk(einPlatz('vortrag'), emptyMeeting(), i))
      gewinner.add(gewaehlt(weeks, wi, [a, b]))
    }
    expect(gewinner).toEqual(new Set([displayName(a), displayName(b)]))
  })

  /**
   * Das Kernproblem des kurzen Fensters: außerhalb davon ist alles
   * gleich „null". Wer seit Monaten wartet, muss trotzdem vor dem stehen, der
   * vor fünf Wochen dran war — sonst entscheidet der Zufall.
   */
  it('wer am längsten nicht dran war, kommt zuerst — auch außerhalb des Fensters', () => {
    const a = mk(['vortrag'], { ln: 'Alt' })
    const b = mk(['vortrag'], { ln: 'Bald' })
    const plan = (langHer: Person, kuerzlich: Person): string => {
      const weeks: Week[] = Array.from({ length: 12 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
      weeks[0]!.mid = belegt(displayName(langHer)) // 10 Wochen her
      weeks[6]!.mid = belegt(displayName(kuerzlich)) // 4 Wochen her
      weeks[10]!.mid = einPlatz('vortrag')
      // Fenster um Woche 10 = [8..12] → beide zählen dort null.
      expect(partWorkload(weeks.slice(8), langHer)).toBe(0)
      expect(partWorkload(weeks.slice(8), kuerzlich)).toBe(0)
      return gewaehlt(weeks, 10, [a, b])
    }
    // Beide Richtungen, damit nicht der Hash das Ergebnis zufällig trifft.
    expect(plan(a, b)).toBe(displayName(a))
    expect(plan(b, a)).toBe(displayName(b))
  })

  it('die Auslastung im Fenster wiegt schwerer als die Wartezeit', () => {
    // Der einzige Fall, in dem sich die beiden Kriterien widersprechen: A hat im
    // Fenster ZWEI Aufgaben, aber beide weiter weg; B nur eine, dafür näher.
    // Nach Wartezeit gewönne A (Abstand 2 gegen 1), nach Auslastung B (1 gegen
    // 2). Die Auslastung steht vorn, also gewinnt B.
    const a = mk(['vortrag'], { ln: 'Ausgelastet' })
    const b = mk(['vortrag'], { ln: 'Frei' })
    const weeks: Week[] = Array.from({ length: 14 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
    weeks[8]!.mid = belegt(displayName(a))
    weeks[12]!.mid = belegt(displayName(a))
    weeks[9]!.mid = belegt(displayName(b))
    weeks[10]!.mid = einPlatz('vortrag')
    // Fenster um Woche 10 = [8..12]
    expect(partWorkload(weeks.slice(8, 13), a)).toBe(2)
    expect(partWorkload(weeks.slice(8, 13), b)).toBe(1)
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(b))
  })
})

describe('Zusätzliche Klasse zählt als Auslastung', () => {
  it('partWorkload zählt Plätze der Klasse und den Ratgeber mit', () => {
    const meeting = einPlatz('schulung')
    const item = meeting.sections[0]!.items[0] as { names: SlotAssignment[]; aux?: SlotAssignment[] }
    item.names[0]!.name = 'Haupt Saal'
    item.aux = [{ name: 'Zweite Klasse', bereichsKey: 'schulung' }]
    meeting.auxRatgeber = { name: 'Rolf Ratgeber', rolle: 'Ratgeber', bereichsKey: 'ratgeber' }
    const weeks = [wk(meeting)]
    expect(partWorkload(weeks, alsPerson('Haupt Saal'))).toBe(1)
    expect(partWorkload(weeks, alsPerson('Zweite Klasse'))).toBe(1) // zählte früher 0
    expect(partWorkload(weeks, alsPerson('Rolf Ratgeber'))).toBe(1) // zählte früher 0
  })

  it('wer in der Klasse dran war, kommt nicht sofort wieder', () => {
    const a = mk(['schulung'], { female: true, ln: 'Klasse' })
    const b = mk(['schulung'], { female: true, ln: 'Frei' })
    const weeks: Week[] = Array.from({ length: 3 }, () => wk(emptyMeeting()))
    const vorwoche = einPlatz('schulung')
    const item = vorwoche.sections[0]!.items[0] as { names: SlotAssignment[]; aux?: SlotAssignment[] }
    item.names[0]!.name = '' // Hauptsaal blieb offen …
    item.aux = [{ name: displayName(a), bereichsKey: 'schulung' }] // … A war in der Klasse
    weeks[0]!.mid = vorwoche
    weeks[1]!.mid = einPlatz('schulung')
    expect(gewaehlt(weeks, 1, [a, b])).toBe(displayName(b))
  })
})

describe('Verteilung über ein halbes Jahr (Simulation)', () => {
  /**
   * Versammlung mit deutlich mehr Schwestern als Schulungsplätzen — genau die
   * Lage, in der das ±3-Wochen-Fenster nichts mehr unterscheidet.
   */
  const sisters = many(30, ['schulung', 'schulungPartner'], { female: true })
  /** Brüder, die Bibellesung UND Leser können — für die Bereichs-Verteilung. */
  const brothers = many(20, ['bibellesung', 'leser', 'schulung', 'schulungPartner', serviceQualKey('ton'), serviceQualKey('mik'), serviceQualKey('eingang')])
  const persons: Person[] = [
    ...many(10, ['vorsitzMid', 'vorsitzWe', 'vortrag', 'gebet', 'studium', 'bibellesung', 'leser', 'schulung', 'schulungPartner', 'ratgeber'], { role: 'aeltester' }),
    ...many(8, ['vortrag', 'gebet', 'bibellesung', 'leser', 'schulung', 'schulungPartner', serviceQualKey('mik'), serviceQualKey('eingang')], { role: 'dienstamtgehilfe' }),
    ...brothers,
    ...sisters,
  ]
  const WOCHEN = 26
  const weeks = simulate(persons, WOCHEN)
  const counts = strichliste(weeks, sisters)
  const werte = [...counts.values()].sort((a, b) => a - b)

  it('lässt in einem halben Jahr keine Schwester leer ausgehen', () => {
    // Der Fehlerfall, den das hier festhält: eine Schwester bekam in 52 Wochen
    // keine einzige Aufgabe, weil der Tie-Break eine feste Namensrangliste war.
    expect(werte[0]).toBeGreaterThan(0)
    expect(counts.size).toBe(sisters.length)
  })

  it('verteilt die Schulungsaufgaben nahezu gleich oft', () => {
    // 3 Schulungs- und 3 Partnerplätze je Woche auf 30 Schwestern → rund fünf
    // Aufgaben je Schwester im halben Jahr. Zugelassen ist ein Unterschied von
    // einer Aufgabe; früher lag die Spanne bei 0 bis 7.
    expect(werte.at(-1)! - werte[0]!).toBeLessThanOrEqual(1)
  })

  it('lässt niemanden länger als zwei Monate warten', () => {
    const wochenMit = new Map<string, number[]>()
    for (const s of sisters) wochenMit.set(displayName(s), [])
    weeks.forEach((week, wi) => {
      for (const meeting of [week.mid, week.we]) {
        for (const name of partNames(meeting)) wochenMit.get(name)?.push(wi)
      }
    })
    for (const [name, wochen] of wochenMit) {
      let luecke = wochen.length ? wochen[0] : WOCHEN
      for (let i = 1; i < wochen.length; i++) luecke = Math.max(luecke!, wochen[i]! - wochen[i - 1]!)
      expect(luecke, `längste Pause von ${name}`).toBeLessThanOrEqual(8)
    }
  })

  /**
   * Gleich verteilt unter den Schwestern heißt noch nicht gerecht: Zählte bei den
   * Gesprächen zuerst der Aufgabenbereich, rückten die Brüder vor, die viel
   * anderes haben und deshalb selten ein Gespräch — im Jahr blieben den Schwestern
   * 6 bis 7 statt 10 bis 11 Aufgaben, jeder gleich viele zu wenig.
   */
  it('die Gespräche gehen an die Schwestern, nicht an Brüder mit vielen anderen Aufgaben', () => {
    const alle = [...bereichsZaehlung(weeks, persons)].filter(([b]) => b === 'schulung' || b === 'schulungPartner')
    const zahl = (wer: Person[]) => alle.flatMap(([, map]) => wer.map((p) => map.get(displayName(p)) ?? 0)).reduce((a, b) => a + b, 0)
    expect(zahl(persons)).toBeGreaterThan(100)
    expect(zahl(sisters) / zahl(persons)).toBeGreaterThan(0.95)
  })

  // Eigene Frist: die Simulation rechnet ein halbes Jahr mit **beiden** Räumen
  // durch, also doppelt so viele Plätze wie die übrigen Läufe. Allein braucht
  // sie gut anderthalb Sekunden, unter paralleler Last reichten die 5 Sekunden
  // Vorgabe nicht mehr — sie fiel dann mit „timed out", nicht an einer
  // Zusage. Die Prüfung selbst bleibt unverändert.
  it('bleibt auch mit Zusätzlicher Klasse ausgewogen (doppelt so viele Plätze)', () => {
    const mitKlasse = strichliste(simulate(persons, WOCHEN, true), sisters)
    const v = [...mitKlasse.values()].sort((a, b) => a - b)
    expect(v[0]).toBeGreaterThan(0)
    // Früher: 16 bis 24 über ein Jahr, weil die Klasse keine Last erzeugte.
    expect(v.at(-1)! - v[0]!).toBeLessThanOrEqual(3)
  }, 30_000)

  /**
   * Gleich viele Aufgaben heißt noch nicht gleich behandelt: eine Schwester
   * kann jede Woche Gesprächspartnerin sein und nie das Gespräch führen. Beide
   * Rollen zählen in der Strichliste als eine Aufgabe — ohne eigenes Kriterium
   * bleibt die Aufteilung, wie sie sich zufällig eingependelt hat (gemessen
   * über ein Jahr: von 1 Gespräch geführt / 9 mal Partnerin bis 8 / 2).
   */
  it('verteilt auch die Rolle im Bereich gleich (Gesprächsführer / Partner)', () => {
    const proBereich = bereichsZaehlung(weeks, sisters)
    const fuehrer = verteilung(proBereich, 'schulung')
    const partner = verteilung(proBereich, 'schulungPartner')
    expect(fuehrer.min).toBeGreaterThan(0) // niemand ist nur Partnerin
    expect(partner.min).toBeGreaterThan(0) // und niemand führt nur
    expect(fuehrer.max - fuehrer.min).toBeLessThanOrEqual(1)
    expect(partner.max - partner.min).toBeLessThanOrEqual(1)
  })

  it('verteilt auch über mehrere Bereiche gleich (Bibellesung / Leser)', () => {
    // Dieselben 20 Brüder können beides. Vor dem Bereichs-Ausgleich las einer
    // sechsmal aus der Bibel und ein anderer einmal — bei gleicher Gesamtzahl.
    const proBereich = bereichsZaehlung(weeks, brothers)
    for (const bereich of ['bibellesung', 'leser']) {
      const v = verteilung(proBereich, bereich)
      expect(v.min, `${bereich}: niemand ohne`).toBeGreaterThan(0)
      expect(v.max - v.min, `${bereich}: Spanne`).toBeLessThanOrEqual(2)
    }
  })

  /**
   * Der Bereich steht vor der allgemeinen Wartezeit, jeder Bereich rotiert also
   * für sich. Dass dieselbe Person deshalb nicht drei Wochen nacheinander in
   * drei verschiedenen Bereichen landet, verhindert die Last im Fenster — und
   * die Frage, wer in dieser Woche schon dran ist.
   *
   * Gemessen wurde das früher mit `weekConflicts(...).kind === 'streak'` — die
   * Meldung ist mit T81 gestrichen, weil sie den Planer nur belästigte. Die
   * **Eigenschaft** bleibt richtig, also zählt der Test die Serien seither
   * selbst. Ein Maßstab, der aus der Anzeige verschwindet, darf die Messung
   * nicht mitnehmen.
   */
  it('teilt niemanden drei Wochen am Stück ein', () => {
    const lauf = new Map<string, number>()
    const laengste = new Map<string, number>()
    for (const week of weeks) {
      const dran = new Set([...partNames(week.mid), ...partNames(week.we)])
      for (const p of persons) {
        const name = displayName(p)
        const n = dran.has(name) ? (lauf.get(name) ?? 0) + 1 : 0
        lauf.set(name, n)
        laengste.set(name, Math.max(laengste.get(name) ?? 0, n))
      }
    }
    const serien = [...laengste].filter(([, n]) => n >= 3).map(([name, n]) => `${name}: ${n}`)
    expect(serien).toEqual([])
  })
})

describe('Anzeige und Entscheidung nutzen dasselbe Fenster', () => {
  /**
   * Der Planer liest im Zuteilungs-Sheet die Aufgaben je Woche der fünf Wochen
   * um die geplante. Sortiert wurde lange nach einem anderen, breiteren
   * Fenster — die Anzeige erklärte die Reihenfolge also nicht. Beides hängt
   * jetzt an LOAD_RADIUS; dieser Test hält das zusammen.
   */
  it('die Auto-Zuteilung zählt genau die Wochen, die das Sheet zeigt', () => {
    // Bewusst so gebaut, dass ein BREITERES Entscheidungsfenster das Ergebnis
    // umdrehen würde: A liegt gerade noch im gezeigten Fenster (eine Aufgabe),
    // B knapp außerhalb — dort aber gleich zweimal. Zählt die Zuteilung nur die
    // gezeigten Wochen, ist B frei und bekommt den Platz; zählte sie eine Woche
    // mehr in jede Richtung, wäre B der Ausgelastete und A käme dran.
    const a = mk(['vortrag'], { ln: 'Innen' })
    const b = mk(['vortrag'], { ln: 'Aussen' })
    const weeks: Week[] = Array.from({ length: 20 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
    weeks[10 - LOAD_RADIUS]!.mid = belegt(displayName(a))
    weeks[10 - LOAD_RADIUS - 1]!.mid = belegt(displayName(b))
    weeks[10 + LOAD_RADIUS + 1]!.mid = belegt(displayName(b))
    weeks[10]!.mid = einPlatz('vortrag')

    // Das zeigt auch die Anzeige im Sheet: A hat eine Aufgabe, ganz links in
    // der ältesten Woche des Fensters, unter der Woche; B keine — seine liegen
    // außerhalb.
    expect(workloadOf(lastFenster(weeks, 10), a)).toBe(1)
    expect(workloadOf(lastFenster(weeks, 10), b)).toBe(0)
    const frei = Array<number[]>(LOAD_WEEKS - 1).fill([0, 0])
    expect(lastJeZusammenkunft(fensterJeWoche(weeks, 10), a, 'aufgaben')).toEqual([[1, 0], ...frei])
    expect(lastJeZusammenkunft(fensterJeWoche(weeks, 10), b, 'aufgaben')).toEqual([[0, 0], ...frei])
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(b))
  })

  it('das Fenster ist so breit, wie das Sheet sagt („Aufgaben in 5 Wochen")', () => {
    expect(LOAD_WEEKS).toBe(LOAD_RADIUS * 2 + 1)
    const weeks: Week[] = Array.from({ length: 20 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
    expect(lastFenster(weeks, 10)).toHaveLength(LOAD_WEEKS)
  })
})

/**
 * **Bei gleicher Last zählt, was im Zuteilen-Blatt in der Zeile steht**
 * (Betreiber, 25.12.2026): erst, ob jemand in dieser Woche schon dran ist, dann
 * „zuletzt vor …" in diesem Bereich, dann erst, wie lange er überhaupt wartet.
 */
describe('Bereichs-Wartezeit bei gleicher Last', () => {
  /**
   * Fokussiert auf das Kriterium selbst: gleiche Last, gleich lange her — aber
   * der eine hat diesen Bereich zuletzt gemacht, der andere einen anderen.
   */
  it('bei gleicher Last und gleicher Wartezeit entscheidet der Bereich', () => {
    const a = mk(['vortrag', 'bibellesung'], { ln: 'Aabe' })
    const b = mk(['vortrag', 'bibellesung'], { ln: 'Bebe' })
    const plan = (vortragZuletzt: Person, lesungZuletzt: Person): string => {
      const weeks: Week[] = Array.from({ length: 12 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
      // Beide in derselben Woche dran → gleiche Last, gleicher Abstand.
      weeks[5]!.mid = belegt(displayName(vortragZuletzt), 'vortrag')
      weeks[5]!.we = belegt(displayName(lesungZuletzt), 'bibellesung')
      weeks[10]!.mid = einPlatz('vortrag')
      return gewaehlt(weeks, 10, [a, b])
    }
    // Wer zuletzt den Vortrag hatte, tritt beim Vortrag zurück — in beide
    // Richtungen geprüft, damit nicht der Hash zufällig richtig liegt.
    expect(plan(a, b)).toBe(displayName(b))
    expect(plan(b, a)).toBe(displayName(a))
  })

  it('der Bereich geht vor der allgemeinen Wartezeit', () => {
    const a = mk(['vortrag', 'bibellesung'], { ln: 'Kuerzlich' })
    const b = mk(['vortrag', 'bibellesung'], { ln: 'Lange' })
    const weeks: Week[] = Array.from({ length: 12 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
    // Beide Einteilungen liegen außerhalb des Fensters [7..12] → gleiche Last.
    // A war vor 4 Wochen dran (Bibellesung — im Bereich Vortrag also nie),
    // B vor 9 Wochen (Vortrag). Beim Vortrag steht unter A nichts, unter B
    // „zuletzt vor 9 Wochen": A kommt zuerst, obwohl er überhaupt kürzer wartet.
    weeks[6]!.mid = belegt(displayName(a), 'bibellesung')
    weeks[1]!.mid = belegt(displayName(b), 'vortrag')
    weeks[10]!.mid = einPlatz('vortrag')
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(a))
    // Gegenprobe: Warten beide im Bereich gleich lange, entscheidet die allgemeine Wartezeit.
    weeks[1]!.we = belegt(displayName(a), 'vortrag')
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(b))
  })

  it('beim Gespräch zählt zuerst, wer überhaupt am längsten wartet — erst danach, wer führte und wer Partner war', () => {
    const a = mk(['schulung', 'bibellesung'], { ln: 'Kuerzlich' })
    const b = mk(['schulung', 'bibellesung'], { ln: 'Lange' })
    const weeks: Week[] = Array.from({ length: 12 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
    // A hatte nie ein Gespräch, aber vor 4 Wochen die Bibellesung; B führte vor 9 Wochen.
    weeks[6]!.mid = belegt(displayName(a), 'bibellesung')
    weeks[1]!.mid = belegt(displayName(b), 'schulung')
    weeks[10]!.mid = einPlatz('schulung')
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(b))
    // Gegenprobe: Warten beide gleich lange, führt, wer noch nie führte.
    weeks[1]!.we = belegt(displayName(a), 'bibellesung')
    weeks[6]!.mid = emptyMeeting()
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(a))
  })

  it('wer denselben Bereich in drei Wochen schon wieder hat, tritt jetzt zurück — Wochen plant man in beliebiger Folge', () => {
    const a = mk(['vortrag'], { ln: 'Bald' })
    const b = mk(['vortrag'], { ln: 'Frei' })
    const weeks: Week[] = Array.from({ length: 16 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
    weeks[0]!.mid = belegt(displayName(a)) // zehn Wochen her …
    weeks[2]!.mid = belegt(displayName(b)) // … und acht
    weeks[10]!.mid = einPlatz('vortrag')
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(a))
    // Außerhalb des Fensters: Die Last sieht es nicht.
    weeks[13]!.mid = belegt(displayName(a))
    expect(partWorkload(lastFenster(weeks, 10), a)).toBe(0)
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(b))
  })

  it('wer am anderen Tag dieser Woche schon dran ist, tritt zurück — auch wenn er im Bereich länger wartet', () => {
    // Beide haben eine Aufgabe im Fenster: A in dieser Woche am Sonntag, B in
    // der Vorwoche. Den Vortrag hatte A noch nie, B vor neun Wochen.
    const a = mk(['vortrag', 'bibellesung'], { ln: 'Sonntag' })
    const b = mk(['vortrag', 'bibellesung'], { ln: 'Vorwoche' })
    const weeks: Week[] = Array.from({ length: 12 }, (_, i) => wk(emptyMeeting(), emptyMeeting(), i))
    weeks[10]!.we = belegt(displayName(a), 'bibellesung')
    weeks[9]!.mid = belegt(displayName(b), 'bibellesung')
    weeks[1]!.mid = belegt(displayName(b), 'vortrag')
    weeks[10]!.mid = einPlatz('vortrag')
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(b))
    // Gegenprobe: Liegt auch A's Aufgabe in der Vorwoche, entscheidet der Bereich.
    weeks[10]!.we = emptyMeeting()
    weeks[9]!.we = belegt(displayName(a), 'bibellesung')
    expect(gewaehlt(weeks, 10, [a, b])).toBe(displayName(a))
  })
})

describe('Verteilung der Hilfsdienste über ein halbes Jahr', () => {
  it('teilt einen reinen Ordner-Pool reihum ein', () => {
    const EINGANG = serviceQualKey('eingang')
    const pool = many(14, [EINGANG])
    const services: Service[] = [{ key: 'eingang', name: 'Ordner', count: 2, groups: false }]
    // Mit fortlaufenden Montagen: das Auslastungs-Fenster rechnet in Wochen,
    // nicht in Einträgen (`lastFenster`). Trügen alle Wochen dasselbe Datum,
    // fiele das Fenster auf eine einzige zusammen.
    let weeks: Week[] = Array.from({ length: 26 }, (_unused, i) =>
      wk(emptyMeeting(), emptyMeeting(), i),
    )
    for (let wi = 0; wi < 26; wi++) {
      weeks = autoAssignMeeting(weeks, wi, 'mid', pool, services).weeks
      weeks = autoAssignMeeting(weeks, wi, 'we', pool, services).weeks
    }
    const counts = new Map<string, number>()
    for (const p of pool) counts.set(displayName(p), 0)
    for (const week of weeks) {
      for (const meeting of [week.mid, week.we]) {
        for (const slot of meeting.helpers.eingang ?? []) {
          if (slot.name) counts.set(slot.name, (counts.get(slot.name) ?? 0) + 1)
        }
      }
    }
    const werte = [...counts.values()].sort((a, b) => a - b)
    // 14 Ordner auf 2 Plätze × 2 Zusammenkünfte × 26 Wochen → rund 7 Einsätze
    // je Person. Gemessen 6 bis 9; vor den Korrekturen 6 bis 11.
    expect(werte[0]).toBeGreaterThan(0) // niemand bleibt außen vor
    expect(werte.at(-1)! - werte[0]!).toBeLessThanOrEqual(3)
  })
})
