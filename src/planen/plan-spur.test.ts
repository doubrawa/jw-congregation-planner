import { describe, expect, it } from 'vitest'
import { allePlaetze, platzKey } from '../data/plaetze'
import { sentKey } from '../data/planung/schluessel'
import { besetztVon } from '../data/saal'
import type { FsInstance, MeetingTimes, Service, Week } from '../data/types'
import type { PlanStand } from '../data/weitere-plaene'
import { dict } from '../i18n/ui'
import { zahlBinden } from '../i18n/zahl-binden'
import { KEINE_ABWESENHEIT } from '../data/absence'
import { wochenstand } from '../data/planungsstand'
import { spurDerWoche, spurDesPlans, zahlenDerWoche, type WochenZahlen } from './plan-spur'

/**
 * **Die Spur beim Planen** (`GPlanen`): Zuteilen, Senden, Zusagen — welcher
 * Schritt gerade dran ist und welche Zahl darunter steht.
 *
 * Die Zahlen kommen aus den Funktionen, die sie auch sonst liefern (Saal,
 * „Plan senden"). Geprüft wird hier, dass `zahlenDerWoche` die ganze Woche
 * fragt, und dass die Lagen der Reihenfolge der Arbeit folgen: erst besetzen,
 * dann senden, dann kommen die Zusagen.
 */

const t = dict('de')
const WOCHE = '2026-09-07'
const ZEITEN: MeetingTimes = { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } }
const SERVICES: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 2, groups: false }]
/** Montag der Woche, 9 Uhr: Beide Zusammenkünfte und der Treffpunkt liegen voraus. */
const HEUTE = new Date(2026, 8, 7, 9, 0)

/**
 * Unter der Woche zwei Punkte (einer besetzt) und zwei Mikrofone (eins
 * besetzt), am Wochenende ein Gastredner — er hat nichts zu bestätigen.
 */
function woche(): Week {
  return {
    range: '7.–13. September', book: '', start: WOCHE,
    mid: {
      date: '', end: '20:45',
      sections: [{
        label: 'UNS IM DIENST VERBESSERN', farbe: 'gold',
        items: [
          { iid: 'i1', title: 'Punkt 1', meta: '', names: [{ name: 'Anna Alt' }] },
          { iid: 'i2', title: 'Punkt 2', meta: '', names: [{ name: '' }] },
        ],
      }],
      helpers: { mik: [{ name: 'Bert Bau' }] },
    },
    we: {
      date: '', end: '11:45',
      sections: [{
        label: 'ÖFFENTLICHER VORTRAG', farbe: 'petrol',
        items: [{ iid: 'v1', title: 'Ein Thema', names: [{ name: 'Gast Redner', rolle: 'Gastredner' }] }],
      }],
      helpers: {},
    },
  }
}

const TREFFPUNKT: FsInstance = { id: 'f1', ruleId: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', leader: 'Cora Clas' }

/** Der Schlüssel des Platzes, auf dem `name` steht. */
function keyVon(w: Week, name: string): string {
  const platz = [...allePlaetze(w.mid, SERVICES)].find((p) => p.slot?.name === name)!
  return platzKey(platz, WOCHE, 'mid')
}

const keinKonflikt = () => () => false

/**
 * **Die Zahlen einer Woche** zählen beide Zusammenkünfte zusammen — beim Planen,
 * in den Wochen und in den Zusagen dieselben. Vorher zählte die Spur im Plan
 * nur den gezeigten Tag und führte auf die Zusagen der Woche, die die ganze
 * Woche zählen: „Zusagen 16/18" am Knopf, „24/27" auf der Seite dahinter.
 */
describe('zahlenDerWoche: beide Zusammenkünfte, ohne was vorbei ist', () => {
  const q = (w: Week) => ({ services: SERVICES, confirmations: { [keyVon(w, 'Anna Alt')]: 'bestätigt' as const }, persoenlich: {}, sentLog: {}, zeiten: ZEITEN })

  it('Dienstag und Sonntag zusammen; „Zu senden" ist dieselbe Zahl wie am Knopf der Zusammenkünfte', () => {
    const w = woche()
    // Neu ist nur Bert: Anna hat zugesagt, der Gastredner kommt von außen.
    expect(zahlenDerWoche(w, q(w), HEUTE, keinKonflikt)).toEqual({ besetzt: 3, gesamt: 7, zuSenden: 1, bestaetigt: 1, zuBestaetigen: 2 })
  })

  it('am Mittwoch ist der Dienstag vorbei — es bleibt der Sonntag', () => {
    const w = woche()
    const mittwoch = new Date(2026, 8, 9, 12, 0)
    expect(zahlenDerWoche(w, q(w), mittwoch, keinKonflikt)).toMatchObject({ besetzt: 1, gesamt: 3, bestaetigt: 0, zuBestaetigen: 0 })
  })

  it('eine zugesagte Zuteilung im Konflikt zählt nicht als zugesagt — sie steht unter „Zu klären"', () => {
    const w = woche()
    const annaWeg = (tab: string) => (slot: { name?: string }) => tab === 'mid' && slot.name === 'Anna Alt'
    expect(zahlenDerWoche(w, q(w), HEUTE, annaWeg)).toMatchObject({ bestaetigt: 0, zuBestaetigen: 2 })
  })

  it('wem der Planer ohne Konto Bescheid gegeben hat, zählt wie eine Zusage', () => {
    const w = woche()
    const bert = keyVon(w, 'Bert Bau')
    const quellen = { ...q(w), persoenlich: { [sentKey(bert, 'Bert Bau')]: '2026-09-07T10:00:00Z' } }
    expect(zahlenDerWoche(w, quellen, HEUTE, keinKonflikt)).toMatchObject({ bestaetigt: 2, zuBestaetigen: 2 })
  })
})

/**
 * **Der Balken auf Start** zeigt dieselben Zahlen wie die Spur: Sonst stünde auf
 * dem Start „30/37" und bei den Wochen „31/37" — der Planer sucht dann den
 * Platz, den es nicht gibt.
 */
describe('Der Balken auf Start und die Spur zählen dieselben Plätze', () => {
  it('besetzt und gesamt sind gleich — auch, wenn der Dienstag vorbei ist', () => {
    const w = woche()
    const quellen = {
      weeks: [w], fsWeeks: [[TREFFPUNKT]], persons: [], services: SERVICES, absences: [], abwesend: KEINE_ABWESENHEIT,
      confirmations: {}, persoenlich: {}, sentLog: {}, zeiten: ZEITEN, sendenMoeglich: true,
    }
    for (const tag of [HEUTE, new Date(2026, 8, 9, 12, 0)]) {
      const spur = zahlenDerWoche(w, quellen, tag, keinKonflikt)
      expect(besetztVon(wochenstand(quellen, 0, tag).besetzung)).toEqual({ besetzt: spur.besetzt, gesamt: spur.gesamt })
    }
  })
})


describe('Wege in der Spur (Entwurf: `ziele`)', () => {
  const zahlen: WochenZahlen = { besetzt: 4, gesamt: 4, zuSenden: 0, bestaetigt: 1, zuBestaetigen: 4 }

  it('ohne Ziele ist kein Schritt ein Weg', () => {
    expect(spurDerWoche(zahlen, t).some((s) => s.ziel)).toBe(false)
  })

  it('„Zusagen" und „Zuteilen" werden Wege, „Senden" nicht', () => {
    const zuDenZusagen = (): void => {}
    const zumPlan = (): void => {}
    const [zuteilen, senden, zusagen] = spurDerWoche(zahlen, t, { zuteilen: zumPlan, zusagen: zuDenZusagen })
    expect(zuteilen!.ziel).toBe(zumPlan)
    expect(senden!.ziel).toBeUndefined()
    expect(zusagen!.ziel).toBe(zuDenZusagen)
  })
})

describe('spurDerWoche: der laufende Schritt ist der erste, der nicht fertig ist', () => {
  const z = (over: Partial<WochenZahlen>): WochenZahlen => ({
    besetzt: 0, gesamt: 4, zuSenden: 0, bestaetigt: 0, zuBestaetigen: 0, ...over,
  })
  const lagen = (zahlen: WochenZahlen) => spurDerWoche(zahlen, t).map((s) => s.lage)

  it.each([
    ['nichts besetzt: Zuteilen ist dran, der Rest wartet', z({}), ['jetzt', 'leer', 'leer']],
    ['halb besetzt, noch nicht gesendet', z({ besetzt: 2, zuSenden: 2, zuBestaetigen: 2 }), ['jetzt', 'teil', 'leer']],
    ['alles besetzt, noch nicht gesendet: Senden ist dran', z({ besetzt: 4, zuSenden: 4, zuBestaetigen: 4 }), ['voll', 'jetzt', 'leer']],
    ['gesendet: jetzt die Zusagen', z({ besetzt: 4, zuBestaetigen: 4, bestaetigt: 1 }), ['voll', 'voll', 'jetzt']],
    ['alle zugesagt', z({ besetzt: 4, zuBestaetigen: 4, bestaetigt: 4 }), ['voll', 'voll', 'voll']],
    ['halb besetzt, das Besetzte gesendet und zum Teil zugesagt', z({ besetzt: 2, zuBestaetigen: 2, bestaetigt: 1 }), ['jetzt', 'voll', 'teil']],
  ] as const)('%s', (_fall, zahlen, erwartet) => {
    expect(lagen(zahlen)).toEqual(erwartet)
  })

  it('die Zahlen stehen als „a/b" und „Zu senden: n" — dasselbe Wort wie die Chips auf Start', () => {
    const [zuteilen, senden, zusagen] = spurDerWoche(z({ besetzt: 3, zuSenden: 2, zuBestaetigen: 3, bestaetigt: 1 }), t)
    expect(zuteilen).toEqual({ name: t.spurZuteilen, wert: '3/4', lage: 'jetzt' })
    expect(senden!.wert).toBe(zahlBinden(t.lageSenden.replace('{n}', '2')))
    expect(zusagen!.wert).toBe('1/3')
  })

  it('ohne Neues und ohne etwas zu bestätigen steht keine Zahl da', () => {
    const [, senden, zusagen] = spurDerWoche(z({ besetzt: 4 }), t)
    expect(senden!.wert).toBeUndefined()
    expect(zusagen!.wert).toBeUndefined()
  })
})

/** **Die Spur eines Weiteren Plans** (T121, `GPlaenePlanen`): Entwurf, veröffentlicht, abgeschlossen. */
describe('Wo ein Weiterer Plan steht', () => {
  const lagen = (entwurf: boolean, stand: PlanStand) => spurDesPlans({ entwurf }, stand, t).map((s) => s.lage)

  it('der Entwurf steht am Anfang, ein veröffentlichter Plan in der Mitte', () => {
    expect(lagen(true, 'entwurf')).toEqual(['jetzt', 'leer', 'leer'])
    expect(lagen(false, 'aktuell')).toEqual(['voll', 'jetzt', 'leer'])
  })

  it('ein abgeschlossener ist durch — als Entwurf abgelaufen, war er nie veröffentlicht', () => {
    expect(lagen(false, 'abgeschlossen')).toEqual(['voll', 'voll', 'voll'])
    expect(lagen(true, 'abgeschlossen')).toEqual(['voll', 'leer', 'voll'])
  })

  it('die Schritte heißen wie der Stand des einen Plans', () => {
    expect(spurDesPlans({ entwurf: true }, 'entwurf', t).map((s) => s.name)).toEqual([
      t.wpEntwurf,
      t.spurVeroeffentlicht,
      t.spurAbgeschlossen,
    ])
  })
})
