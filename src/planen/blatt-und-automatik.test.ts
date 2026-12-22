/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest'
import { demoZustand } from '../../tests/testdaten/demo-start'
import type { AppState } from '../app/context'
import { reducer } from '../app/reducer'
import { abwesenheitenVon } from '../data/absence'
import { syncAuxSlots } from '../data/aux-class'
import { personenPaar } from '../data/einschraenkungen'
import { MEETING_TABS } from '../data/helpers'
import { montagNach, tagNach } from '../data/meeting-dates'
import { allePlaetze, auswahlFuer, platzKey } from '../data/plaetze'
import { rangfolgeFuer } from '../data/planung/automatik'
import { folgtAuswahlDemVorsitz, istAuswahlDerVorsitz } from '../data/planung/vorsitz'
import type { PersonenPaar, WannRegel, WochenRhythmus } from '../data/types'
import { dict } from '../i18n/ui'
import { kandidaten } from './kandidaten'
import { offenGeblieben } from './offen-geblieben'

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
      const rang = rangfolgeFuer(s.weeks, sel, s.persons, s.services, s.groups, abwesend, s.einschraenkungen).map((p) => p.id)
      const fund = (was: string, wer = '') => funde.push(`${platzKey(platz, woche.start, tab)}: ${was} ${wer}`.trim())
      const erster = liste.find((k) => k.key === rang[0])
      // Ein Vorsitzender, der inzwischen abwesend ist, wird nicht vorgeschlagen —
      // was ihm folgt, bekäme er trotzdem.
      if (rang.length > 0 && !erster?.absent && !erster?.vorschlag) fund('kein Vorschlag, die Automatik hätte einen')
      const folgt = folgtAuswahlDemVorsitz(woche[tab], sel)
      for (const k of liste) {
        const frei = !k.absent && k.today.length === 0 && k.hindernisse.length === 0
        if (rang.includes(k.key) && !frei && !(folgt && k.absent)) fund('die Automatik nähme, wogegen das Blatt etwas hat:', k.name)
        // Wo alles dem Vorsitz folgt, wählt die Automatik nicht; am Vorsitz
        // selbst ist das Gebet kein Grund (`assignmentsInMeeting`), sie nimmt
        // dessen Bruder trotzdem nicht. Und wer den Platz hat, ist die Frage nicht.
        const waehlt = rang.length > 0 && !folgt && !istAuswahlDerVorsitz(woche[tab], sel)
        if (waehlt && frei && !rang.includes(k.key) && platz.slot?.pid !== k.key) fund('ohne Grund übergangen:', k.name)
        if (k.hindernisse.some((h) => h.aufgaben?.length === 0)) fund('„nicht zusammen mit" ohne zu sagen, was der andere hat:', k.name)
      }
    }
  }
  return { plaetze, funde }
}

describe('Das Zuteilen-Blatt sagt dasselbe wie „Automatisch"', () => {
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
