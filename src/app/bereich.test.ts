import { describe, expect, it } from 'vitest'
import type { Rechte } from '../data/rechte'
import { hatPlanungsWahl, zuDenWochen, zurueckInDerPlanung } from './bereich'

/**
 * **Wohin Zurück beim Planen führt** — die Rechnung allein, für jeden Weg
 * hinein. Wie die Wege in der App aussehen, prüfen `zurueck-am-handy.test.tsx`
 * (echter Verlauf) und `shell.test.tsx` (der Kopf).
 */

const PLANER: Rechte = { admin: false, zuteilen: true, gruppe: null }
const AUFSEHER: Rechte = { admin: false, zuteilen: false, gruppe: 'g1' }

describe('zurueckInDerPlanung', () => {
  it('die Seite der Wochen führt zur Wahl', () => {
    for (const mitSpalte of [false, true]) {
      expect(zurueckInDerPlanung('wochen', null, null, PLANER, mitSpalte)).toBe('planung')
    }
  })

  it('kam die Seite der Wochen von Start („Alle Wochen"), führt sie nach Start — nicht zur Wahl, die man nie sah', () => {
    expect(zurueckInDerPlanung('wochen', 'start', 'start', PLANER, false)).toBe('start')
    // Gegenprobe: dieselbe Seite von der Wahl.
    expect(zurueckInDerPlanung('wochen', null, null, PLANER, false)).toBe('planung')
  })

  it('ein Plan von der Seite der Wochen führt dorthin zurück — wo die Wochen daneben stehen, zur Wahl', () => {
    expect(zurueckInDerPlanung('planen', 'wochen', null, PLANER, false)).toBe('wochen')
    expect(zurueckInDerPlanung('planen', 'wochen', null, PLANER, true)).toBe('planung')
  })

  it('ein Plan direkt von der Wahl führt zur Wahl', () => {
    for (const mitSpalte of [false, true]) {
      expect(zurueckInDerPlanung('planen', 'planung', null, PLANER, mitSpalte)).toBe('planung')
    }
  })

  it('ein Plan von der Planungs-Karte auf Start führt nach Start — „Fertig" führte in die Ansicht', () => {
    for (const mitSpalte of [false, true]) {
      expect(zurueckInDerPlanung('planen', 'start', null, PLANER, mitSpalte)).toBe('start')
    }
  })

  it('aus der Ansicht oder von außen gibt es keinen Weg hinauf — dann gilt „Fertig"', () => {
    for (const von of ['ansicht', null] as const) {
      expect(zurueckInDerPlanung('planen', von, null, PLANER, false), String(von)).toBeNull()
    }
  })

  it('ohne Wahl (der Gruppenaufseher) auch nicht', () => {
    expect(hatPlanungsWahl(AUFSEHER)).toBe(false)
    expect(zurueckInDerPlanung('planen', 'planung', null, AUFSEHER, false)).toBeNull()
  })

  it('auf anderen Bildschirmen nicht — auch wenn noch eine Herkunft im Zustand steht', () => {
    // Ein abgewiesener Sprung ins Planen landet im Programm; `planenVon` steht dann noch da.
    for (const screen of ['programm', 'planung', 'start', 'mitteilungen'] as const) {
      expect(zurueckInDerPlanung(screen, 'wochen', null, PLANER, false), screen).toBeNull()
    }
  })
})

describe('zuDenWochen', () => {
  it('von Start trägt der Weg seine Herkunft mit — schmal auf die Seite der Wochen, breit gleich ins Planen', () => {
    expect(zuDenWochen(false, 'start')).toEqual({ type: 'navigate', screen: 'wochen', von: 'start' })
    expect(zuDenWochen(true, 'start')).toEqual({ type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte', von: 'start' })
  })

  it('von der Wahl wie bisher', () => {
    expect(zuDenWochen(false)).toEqual({ type: 'navigate', screen: 'wochen' })
    expect(zuDenWochen(true)).toEqual({ type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte', von: 'planung' })
  })
})
