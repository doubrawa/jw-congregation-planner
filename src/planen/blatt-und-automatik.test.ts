/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { demoZustand } from '../../tests/testdaten/demo-start'
import type { AppState } from '../app/context'
import { reducer } from '../app/reducer'
import { abwesenheitenVon } from '../data/absence'
import { syncAuxSlots } from '../data/aux-class'
import { personenPaar } from '../data/einschraenkungen'
import { fsAutoAssign } from '../data/fs'
import { istSymbolePlatz } from '../data/gedaechtnismahl'
import { gehoertZu, isPlainPublisher, MEETING_TABS } from '../data/helpers'
import { montagNach, tagNach } from '../data/meeting-dates'
import { allePlaetze, auswahlFuer, platzKey } from '../data/plaetze'
import { platzRang } from '../data/planung/automatik'
import { folgtAuswahlDemVorsitz, istAuswahlDerVorsitz } from '../data/planung/vorsitz'
import type { FsInstance, PersonenPaar, SlotSelection, WannRegel, WochenRhythmus } from '../data/types'
import { dict } from '../i18n/ui'
import { kandidaten, type Candidate } from './kandidaten'
import { offenGeblieben } from './offen-geblieben'
import { istEingeschraenkt } from './umstaende'

/**
 * **Das Zuteilen-Blatt und „Automatisch" sagen dasselbe** — an Hunderten
 * Plätzen, nicht an einem ausgesuchten.
 *
 * Wen die Automatik übergeht, entscheidet sie beim Wählen; das Blatt sagt für
 * jede Zeile, was dagegen spricht. Das sind zwei Rechnungen. Liefen sie
 * auseinander, stünde jemand ohne Grund unten, der Vorschlag wäre einer, den die
 * Automatik nicht nähme, oder ein Platz bliebe offen, und das Blatt danach
 * wüsste nicht, warum.
 *
 * Gewürfelt wird mit fester Saat: wer da ist, wer eingeschränkt oder abwesend
 * ist, wer nicht mit wem darf, und welche Plätze leer sind.
 */

const t = dict('de')
const i18n = { t, tu: (s: string) => s }

function wuerfel(saat: number) {
  let z = saat
  const zahl = (): number => {
    z = (z * 1103515245 + 12345) % 2147483648
    return z / 2147483648
  }
  return { zahl, eins: <T>(liste: readonly T[]): T => liste[Math.floor(zahl() * liste.length)]! }
}

/** Ein Bestand mit Lücken: gut die Hälfte der Plätze einer Woche leer, viele eingeschränkt, einige weg. */
function bestand(runde: number): AppState {
  const { zahl, eins } = wuerfel(runde + 7)
  const basis: AppState = { ...demoZustand(), admin: true, planerNotizen: {} }
  // Mal eine kleine Versammlung, in der vieles offen bleibt, mal die ganze.
  const persons = basis.persons.filter(() => zahl() < (runde % 2 ? 0.45 : 0.9))
  const wi = runde % basis.weeks.length
  // Erste Wochen von vier davor bis zwei danach: mal trifft es diese, mal nicht, mal fängt es erst an.
  const takt = (): WochenRhythmus => ({ alle: eins([2, 3, 4]), ab: montagNach(basis.weeks[wi]!.start!, eins([-4, -3, -2, -1, 0, 1, 2])) })
  const wann: Record<string, WannRegel> = {}
  for (const p of persons) {
    const art = zahl()
    if (art < 0.2) wann[p.id] = { wochen: takt() }
    else if (art < 0.3) wann[p.id] = { tab: eins(MEETING_TABS) }
    else if (art < 0.35) wann[p.id] = { wochen: takt(), tab: eins(MEETING_TABS) }
  }
  const paare = new Map<string, PersonenPaar>()
  for (let i = 0; i < 12; i++) {
    const [a, b] = [eins(persons).id, eins(persons).id]
    if (a !== b) paare.set(personenPaar(a, b).join('|'), personenPaar(a, b))
  }
  const auxClass = runde % 3 === 0
  const weeks = structuredClone(auxClass ? syncAuxSlots(basis.weeks, true) : basis.weeks)
  const woche = weeks[wi]!
  for (const tab of MEETING_TABS) {
    for (const { slot } of allePlaetze(woche[tab], basis.services)) {
      if (!slot || zahl() < 0.5) continue
      slot.name = ''
      delete slot.pid
    }
  }
  const absences = persons
    .filter(() => zahl() < 0.1)
    .map((p, i) => ({ id: `a${i}`, personId: p.id, userId: null, from: woche.start, to: tagNach(woche.start, 3), reason: '' }))
  return { ...basis, persons, weeks, auxClass, absences, einschraenkungen: { wann, nichtZusammen: [...paare.values()] }, week: wi, tab: 'mid' }
}

/** Alles, worin Blatt und Automatik an den Plätzen dieser Woche auseinandergehen. */
function abweichungen(s: AppState): { plaetze: number; funde: string[] } {
  const abwesend = abwesenheitenVon(s.absences, s.weeks, s.congregation.times)
  const woche = s.weeks[s.week]!
  const funde: string[] = []
  let plaetze = 0
  for (const tab of MEETING_TABS) {
    for (const platz of allePlaetze(woche[tab], s.services)) {
      const sel = auswahlFuer(platz, s.week, tab)
      if (sel.groups) continue
      plaetze++
      const liste = kandidaten(s, sel, abwesend, t, i18n.tu)
      const rang = platzRang(s.weeks, sel, s.persons, s.services, s.groups, abwesend, s.einschraenkungen).rangfolge.map((p) => p.id)
      const fund = (was: string, wer = '') => funde.push(`${platzKey(platz, woche.start, tab)}: ${was} ${wer}`.trim())
      const erster = liste.find((k) => k.key === rang[0])
      // Wer den Platz hat, steht nicht in der Liste — auch nicht der Vorsitzende
      // am Anfangsgebet, das er schon spricht.
      const inhaber = s.persons.find((p) => gehoertZu(platz.slot, p))?.id
      if (liste.some((k) => k.key === inhaber)) fund('wer den Platz hat, steht in der Liste')
      if (rang.length > 0 && rang[0] !== inhaber && !erster?.vorschlag) fund('kein Vorschlag, die Automatik hätte einen')
      if (liste.some((k, i) => k.vorschlag && i > 0)) fund('der Vorschlag steht nicht oben')
      const folgt = folgtAuswahlDemVorsitz(woche[tab], sel)
      for (const k of liste) {
        const frei = !k.absent && k.today.length === 0 && k.hindernisse.length === 0
        if (rang.includes(k.key) && !frei) fund('die Automatik nähme, wogegen das Blatt etwas hat:', k.name)
        // Wo alles dem Vorsitz folgt, wählt die Automatik nicht; am Vorsitz
        // selbst ist das Gebet kein Grund (`assignmentsInMeeting`), sie nimmt
        // dessen Bruder trotzdem nicht. Und wer den Platz hat, ist die Frage nicht.
        const waehlt = rang.length > 0 && !folgt && !istAuswahlDerVorsitz(woche[tab], sel)
        if (waehlt && frei && !rang.includes(k.key)) fund('ohne Grund übergangen:', k.name)
        if (k.hindernisse.some((h) => h.aufgaben?.length === 0)) fund('„nicht zusammen mit" ohne zu sagen, was der andere hat:', k.name)
      }
    }
  }
  return { plaetze, funde }
}

/** Wie weit oben jemand steht, bevor das Maß zählt: frei, schon dran, eingeschränkt, abwesend. */
const stufe = (k: Candidate): number => (k.absent ? 3 : istEingeschraenkt(k) ? 2 : k.today.length > 0 ? 1 : 0)

/** So lange wartet jemand, wie es in der Zeile steht: „zuletzt vor …" oder, wenn es näher liegt, „als Nächstes in …" — ohne beides am längsten. */
const wartet = (k: Candidate): number => k.wieder ?? k.zuletzt ?? 1000

/** Die erste Zeile, die weiter unten stehen müsste — verglichen wird Zahl für Zahl, die kleinere zuerst. */
function sprung(liste: Candidate[], mass: (k: Candidate) => number[]): string | null {
  for (let i = 1; i < liste.length; i++) {
    const [oben, unten] = [mass(liste[i - 1]!), mass(liste[i]!)]
    const stelle = oben.findIndex((wert, n) => wert !== unten[n])
    if (stelle >= 0 && oben[stelle]! > unten[stelle]!) return `${liste[i - 1]!.name} [${oben}] über ${liste[i]!.name} [${unten}]`
  }
  return null
}

/**
 * **Woran ein Planer die Reihenfolge in der Zusammenkunft abliest** — nur aus
 * dem, was in der Zeile steht: der Grund, aus dem jemand vorgeht oder letzte Wahl
 * ist, die Punkte, der Punkt in der Mitte (diese Woche schon dran) und „zuletzt
 * vor …".
 */
function massAmPlatz(s: AppState, sel: Extract<SlotSelection, { kind: 'part' | 'helper' | 'ratgeber' }>) {
  const jePerson = new Map(s.persons.map((p) => [p.id, p]))
  const gespraech = sel.priv === 'schulung' || sel.priv === 'schulungPartner'
  /** Leiter des Wachtturm-Studiums: erst der feste, dann sein Vertreter. */
  const rolle = (k: Candidate): number => [t.privWtLeiter, t.privWtVertreter, undefined].indexOf(k.einordnung)
  const symbole = istSymbolePlatz(s.weeks[sel.wi]![sel.tab], sel)
  return (k: Candidate): number[] => {
    const imAmt = !isPlainPublisher(jePerson.get(k.key)!)
    const wochen = k.lastJeZusammenkunft!.map((w) => (w ?? []).reduce<number>((n, last) => n + (last === 'aus' ? 0 : last), 0))
    return [
      stufe(k),
      symbole && !imAmt ? 1 : 0,
      sel.kind === 'helper' ? (k.einordnung === undefined ? 0 : 1) : gespraech && imAmt ? 1 : 0,
      sel.priv === 'studium' ? rolle(k) : 0,
      wochen.reduce((n, last) => n + last, 0),
      wochen[2]! > 0 ? 1 : 0,
      -wartet(k),
    ]
  }
}

/** Dasselbe am Treffpunkt: diese Woche schon dran, die eigene Gruppe, die Zahl der Leitungen, zuletzt oder wieder. */
function massAmTreffpunkt(s: AppState, inst: FsInstance) {
  const gruppe = s.groups.find((g) => g.id === inst.grp)?.name
  return (k: Candidate): number[] => [
    stufe(k),
    k.andereTage.length > 0 || k.today.length > 0 ? 1 : 0,
    gruppe !== undefined && k.einordnung !== gruppe ? 1 : 0,
    k.leitungen!,
    -wartet(k),
  ]
}

// „Ganze Woche" meint, was noch kommt — die Uhr steht vor den Demo-Wochen.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Das Zuteilen-Blatt sagt dasselbe wie „Automatisch"', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  // Vier Bestände: kleine und große Versammlung, mit und ohne Zusätzliche Klasse — je rund eine Sekunde.
  const RUNDEN = Array.from({ length: 4 }, (_unbenutzt, runde) => runde)
  let gezaehlt = 0
  let offen = 0

  it.each(RUNDEN)('Bestand %i: vor und nach dem Lauf, an jedem Platz der Woche', (runde) => {
    const vorher = bestand(runde)
    const nachher = reducer(vorher, { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    for (const s of [vorher, nachher]) {
      const { plaetze, funde } = abweichungen(s)
      gezaehlt += plaetze
      expect(funde).toEqual([])
    }
    // Und das Blatt danach: jeder offene Platz steht da, keiner ohne Grund.
    const keys = nachher.autoErgebnis?.offen ?? []
    const abwesend = abwesenheitenVon(nachher.absences, nachher.weeks, nachher.congregation.times)
    const zeilen = offenGeblieben(nachher, keys, abwesend, i18n)
    expect(zeilen.reduce((summe, z) => summe + z.n, 0)).toBe(keys.length)
    for (const z of zeilen) {
      offen++
      expect(z.niemand || z.uebergangen.length > 0 || z.schonDran > 0, z.key).toBe(true)
    }
  })

  it('geprüft wurde wirklich etwas: Hunderte Plätze, und einige blieben offen', () => {
    expect(gezaehlt).toBeGreaterThan(250)
    expect(offen).toBeGreaterThan(0)
  })
})

/**
 * **Oben der Vorschlag, darunter der jeweils Nächstbeste** (Betreiber,
 * 25.12.2026) — an jedem Platz, in jeder Stufe, und ablesbar an der Zeile. Vorher
 * standen alle, die die Automatik nicht nähme, alphabetisch, ebenso ganze Listen
 * (Redner, Gebet, Treffpunkte), und bei gleich vielen Punkten stand „zuletzt vor
 * 4 Wochen" über „vor 18 Wochen".
 */
describe('Die Liste ist von oben nach unten sortiert', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  const RUNDEN = Array.from({ length: 8 }, (_unbenutzt, runde) => runde)
  let zeilen = 0
  const stufen = new Set<number>()

  it.each(RUNDEN)('Bestand %i: jeder Platz der Woche, vor und nach „Automatisch"', (runde) => {
    const vorher = bestand(runde)
    for (const s of [vorher, reducer(vorher, { type: 'autoAssign', scope: 'all', umfang: 'woche' })]) {
      const abwesend = abwesenheitenVon(s.absences, s.weeks, s.congregation.times)
      const woche = s.weeks[s.week]!
      for (const tab of MEETING_TABS) {
        for (const platz of allePlaetze(woche[tab], s.services)) {
          const sel = auswahlFuer(platz, s.week, tab)
          if (sel.groups) continue
          const alle = kandidaten(s, sel, abwesend, t, i18n.tu)
          // Der Vorschlag steht oben, gleich warum: Der feste Studienleiter und
          // der Vorsitzende an dem, was ihm folgt, kommen nach fester Regel.
          const liste = alle.filter((k) => !k.vorschlag)
          liste.forEach((k) => stufen.add(stufe(k)))
          zeilen += liste.length
          expect(sprung(liste, massAmPlatz(s, sel)), platzKey(platz, woche.start, tab)).toBeNull()
        }
      }
    }
  })

  it('auch am Treffpunkt — und der Vorschlag ist, wen „Automatisch" nähme', () => {
    const s: AppState = { ...demoZustand(), admin: true }
    const kennungen = s.weeks.map((w) => w.start)
    let geprueft = 0
    for (const [wi, week] of s.weeks.entries()) {
      const automatisch = (fsWeeks: FsInstance[][]) =>
        fsAutoAssign(fsWeeks, wi, s.persons, null, s.absences, week.start, s.groups, kennungen, s.einschraenkungen).fsWeeks
      const voll = automatisch(s.fsWeeks)
      for (const inst of voll[wi]!) {
        const leer = voll.map((w, i) => (i === wi ? w.map((o) => (o.id === inst.id ? { ...o, leader: '', lpid: undefined, lext: undefined } : o)) : w))
        const liste = kandidaten({ ...s, fsWeeks: leer }, { kind: 'fs', wi, instId: inst.id, label: '', priv: 'treffpunkt', groups: false }, new Set(), t, i18n.tu)
        expect(liste.find((k) => k.vorschlag)?.key, inst.id).toBe(automatisch(leer)[wi]!.find((o) => o.id === inst.id)?.lpid)
        expect(liste.findIndex((k) => k.vorschlag), inst.id).toBe(0)
        expect(sprung(liste, massAmTreffpunkt(s, inst)), inst.id).toBeNull()
        geprueft++
      }
    }
    expect(geprueft).toBeGreaterThan(8)
  })

  it('geprüft wurde wirklich etwas: Tausende Zeilen, in jeder Stufe', () => {
    expect(zeilen).toBeGreaterThan(5000)
    expect([...stufen].sort()).toEqual([0, 1, 2, 3])
  })
})
