import { describe, expect, it } from 'vitest'
import {
  begrenzt,
  einschraenkungenVon,
  gleicheRegel,
  hindernisse,
  KEINE_EINSCHRAENKUNGEN,
  naechsteWochen,
  nichtZusammenMit,
  ohneEinschraenkungenVon,
  personenPaar,
  sichtbareEinschraenkungen,
  warZugelassen,
  wochePasst,
  type ImSaal,
} from './einschraenkungen'
import { montagNach } from './meeting-dates'
import type { Einschraenkungen, WochenRhythmus } from './types'

/**
 * **Woran sich „Automatisch" bei einer Person hält.**
 *
 * Wer in Schichten arbeitet, kann etwa nur alle drei Wochen; wer am Sonntag
 * arbeitet, nur unter der Woche; und bei Eltern kleiner Kinder bleibt immer
 * einer bei den Kindern — beide zugleich einzuteilen geht nicht. Hier stehen
 * die Regeln selbst; dass „Automatisch" sie befolgt, prüft
 * `einschraenkungen-automatik.test.ts`.
 */

const JONAS = 'p-jonas'
const CLARA = 'p-clara'
const BERND = 'p-bernd'

// Zwei Montage nacheinander. Jonas kann ab dem zweiten alle zwei Wochen, Bernd ab dem ersten.
const KW37 = '2026-09-07'
const KW38 = '2026-09-14'
const AB37: WochenRhythmus = { alle: 2, ab: KW37 }
const AB38: WochenRhythmus = { alle: 2, ab: KW38 }

const E: Einschraenkungen = {
  wann: { [JONAS]: { wochen: AB38 }, [BERND]: { wochen: AB37, tab: 'mid' } },
  nichtZusammen: [personenPaar(JONAS, CLARA)],
}

const saal = (tab: ImSaal['tab'], ...eingeteilt: string[]): ImSaal => ({ tab, eingeteilt: new Set(eingeteilt) })

describe('Alle so viele Wochen, ab einer bestimmten', () => {
  // „Alle 3 Wochen ab der Woche vom 21.12.2026" — so wünscht es sich, wer im Dreierwechsel arbeitet.
  const DREI: WochenRhythmus = { alle: 3, ab: '2026-12-21' }
  const montage = (von: string, anzahl: number) => Array.from({ length: anzahl }, (_, i) => montagNach(von, i))
  const treffer = (r: WochenRhythmus, von: string, anzahl: number) => montage(von, anzahl).filter((m) => wochePasst(r, m))

  it('trifft die erste Woche und dann jede dritte, über den Jahreswechsel hinweg', () => {
    expect(treffer(DREI, '2026-12-21', 10)).toEqual(['2026-12-21', '2027-01-11', '2027-02-01', '2027-02-22'])
  })

  it('davor trifft er keine — auch nicht die, die rückwärts gezählt passte', () => {
    expect(treffer(DREI, '2026-10-05', 11)).toEqual([])
    // Drei Wochen vorher: im selben Takt, aber noch nicht dran.
    expect(wochePasst(DREI, '2026-11-30')).toBe(false)
  })

  it('zählt durch, was auch der Kalender macht: Zeitumstellung, KW 53, Schaltjahr', () => {
    // Beide Umstellungen (25.10.2026, 28.3.2027) und der Sprung von KW 53 auf KW 1.
    expect(treffer({ alle: 2, ab: '2026-10-12' }, '2026-10-12', 26)).toEqual(montage('2026-10-12', 26).filter((_, i) => i % 2 === 0))
    expect(treffer({ alle: 2, ab: '2026-12-28' }, '2026-12-28', 4)).toEqual(['2026-12-28', '2027-01-11'])
    expect(wochePasst({ alle: 4, ab: '2028-02-07' }, '2028-03-06')).toBe(true)
  })

  it('ohne Rhythmus passt jede Woche', () => {
    expect(montage('2026-12-21', 3).every((m) => wochePasst(undefined, m))).toBe(true)
  })

  it('nennt die nächsten Wochen, die laufende eingeschlossen — vor der ersten fängt es mit ihr an', () => {
    expect(naechsteWochen(DREI, 2, '2026-12-21')).toEqual(['2026-12-21', '2027-01-11'])
    expect(naechsteWochen(DREI, 2, '2026-12-28')).toEqual(['2027-01-11', '2027-02-01'])
    expect(naechsteWochen(DREI, 2, '2026-11-09')).toEqual(['2026-12-21', '2027-01-11'])
    // Lange danach noch dieselben, die auch `wochePasst` trifft.
    const [spaet] = naechsteWochen(DREI, 1, '2027-12-06')
    expect([spaet, wochePasst(DREI, spaet!)]).toEqual(['2027-12-13', true])
  })

  it('die genannten sind genau die, die „Automatisch" trifft — abgezählt für jeden Abstand und jede erste Woche', () => {
    // Die Anzeige rechnet, „Automatisch" prüft Woche für Woche: zwei Rechnungen, die dasselbe sagen müssen.
    const heute = '2026-12-21'
    for (let alle = 2; alle <= 12; alle++) {
      for (let versatz = -30; versatz <= 30; versatz++) {
        const r = { alle, ab: montagNach(heute, versatz) }
        expect(naechsteWochen(r, 3, heute), `alle ${alle} ab ${r.ab}`).toEqual(treffer(r, heute, 30 + 3 * alle).slice(0, 3))
      }
    }
  })

  it('eine Woche ohne lesbares Datum lässt sich nicht zählen — dort hält er niemanden zurück', () => {
    expect(wochePasst(DREI, '')).toBe(true)
    expect(hindernisse(E, JONAS, '', saal('mid'))).toEqual([])
  })
})

describe('Was gegen jemanden an einem Platz spricht', () => {
  it('nicht in seinem Rhythmus: Dann steht der Grund da, in seiner Woche nichts', () => {
    expect(hindernisse(E, JONAS, KW37, saal('mid'))).toEqual([{ art: 'wochen', wochen: AB38 }])
    expect(hindernisse(E, JONAS, KW38, saal('mid'))).toEqual([])
  })

  it('nur an einem Tag: am anderen steht der Tag da, an dem es ginge', () => {
    expect(hindernisse(E, BERND, KW37, saal('we'))).toEqual([{ art: 'tag', tab: 'mid' }])
    expect(hindernisse(E, BERND, KW37, saal('mid'))).toEqual([])
  })

  it('nicht zusammen: nur, wenn die andere Person in derselben Zusammenkunft steht — für beide gleich', () => {
    expect(hindernisse(E, JONAS, KW38, saal('mid', CLARA))).toEqual([{ art: 'nichtZusammen', personId: CLARA }])
    expect(hindernisse(E, CLARA, KW38, saal('mid', JONAS))).toEqual([{ art: 'nichtZusammen', personId: JONAS }])
    expect(hindernisse(E, CLARA, KW38, saal('mid', BERND))).toEqual([])
  })

  it('mehrere Gründe stehen in fester Folge: Woche, Tag, mit wem', () => {
    const alles: Einschraenkungen = { wann: { [JONAS]: { wochen: AB38, tab: 'mid' } }, nichtZusammen: [personenPaar(CLARA, JONAS)] }
    expect(hindernisse(alles, JONAS, KW37, saal('we', CLARA)).map((h) => h.art)).toEqual(['wochen', 'tag', 'nichtZusammen'])
  })

  it('am Treffpunkt zählt nur die Woche — er hat seinen eigenen Tag und einen Leiter', () => {
    expect(hindernisse(E, BERND, KW38)).toEqual([{ art: 'wochen', wochen: AB37 }])
    expect(hindernisse(E, BERND, KW37)).toEqual([])
    expect(hindernisse({ ...E, wann: {} }, JONAS, KW37)).toEqual([])
  })

  it('wer schon einen Platz in der Zusammenkunft hat, ist da — ihn hält nichts mehr ab', () => {
    const alles: Einschraenkungen = { wann: { [JONAS]: { wochen: AB38, tab: 'mid' } }, nichtZusammen: [personenPaar(CLARA, JONAS)] }
    expect(hindernisse(alles, JONAS, KW37, saal('we', CLARA, JONAS))).toEqual([])
  })

  it('wer keine Einschränkung hat, wird nie zurückgehalten', () => {
    expect(hindernisse(E, 'p-frei', KW37, saal('we', JONAS, CLARA, BERND))).toEqual([])
    expect(hindernisse(KEINE_EINSCHRAENKUNGEN, JONAS, KW37, saal('we', CLARA))).toEqual([])
  })
})

describe('Rückblickend: Ließ ihre Einschränkung sie zu?', () => {
  const mit = (regel: Einschraenkungen['wann'][string]): Einschraenkungen => ({ wann: { [JONAS]: regel }, nichtZusammen: [] })

  it('in den Wochen seines Rhythmus ja, dazwischen nein — und davor, als er noch nicht galt, ja', () => {
    const e = mit({ wochen: { alle: 3, ab: KW38 } })
    const wochen = [KW37, KW38, '2026-09-21', '2026-09-28', '2026-10-05']
    expect(wochen.map((w) => warZugelassen(e, JONAS, w, 'mid'))).toEqual([true, true, false, false, true])
    // Vorausschauend ist er vor der ersten Woche noch nicht dran.
    expect(hindernisse(e, JONAS, KW37, saal('mid'))).not.toEqual([])
  })

  it('nur an seinem Tag — wer keine Einschränkung hat, immer', () => {
    const e = mit({ tab: 'mid' })
    expect([warZugelassen(e, JONAS, KW37, 'mid'), warZugelassen(e, JONAS, KW37, 'we')]).toEqual([true, false])
    expect(warZugelassen(e, CLARA, KW37, 'we')).toBe(true)
  })
})

describe('Die Einschränkungen einer Person', () => {
  it('ein Paar steht bei beiden, egal wer es eingetragen hat', () => {
    expect(personenPaar(JONAS, CLARA)).toEqual(personenPaar(CLARA, JONAS))
    expect(nichtZusammenMit(E, JONAS)).toEqual([CLARA])
    expect(nichtZusammenMit(E, CLARA)).toEqual([JONAS])
    expect(nichtZusammenMit(E, BERND)).toEqual([])
  })

  it('stehen vollständig bei der Person', () => {
    expect(einschraenkungenVon(E, BERND)).toEqual([{ art: 'wochen', wochen: AB37 }, { art: 'tag', tab: 'mid' }])
    expect(einschraenkungenVon(E, CLARA)).toEqual([{ art: 'nichtZusammen', personId: JONAS }])
    expect(einschraenkungenVon(E, 'p-frei')).toEqual([])
  })

  it('gehen mit der Person — auch jedes Paar, zu dem sie gehörte', () => {
    expect(ohneEinschraenkungenVon(E, JONAS)).toEqual({ wann: { [BERND]: { wochen: AB37, tab: 'mid' } }, nichtZusammen: [] })
    // Clara hat nur das Paar, Bernd nur die Regel.
    expect(ohneEinschraenkungenVon(E, CLARA).nichtZusammen).toEqual([])
    expect(ohneEinschraenkungenVon(E, BERND)).toEqual({ wann: { [JONAS]: { wochen: AB38 } }, nichtZusammen: E.nichtZusammen })
    // Wer keine hatte, ändert nichts — dieselbe Referenz, sonst schriebe `persist.ts`.
    expect(ohneEinschraenkungenVon(E, 'p-frei')).toBe(E)
  })

  it('eine Regel ohne Grenze ist keine', () => {
    expect(begrenzt({})).toBe(false)
    expect(begrenzt({ wochen: AB38 })).toBe(true)
    expect(begrenzt({ tab: 'we' })).toBe(true)
  })

  it('gleich ist, was dasselbe sagt — Zahl, erste Woche und Tag', () => {
    expect(gleicheRegel({ wochen: AB37, tab: 'mid' }, { wochen: { ...AB37 }, tab: 'mid' })).toBe(true)
    expect(gleicheRegel(undefined, {})).toBe(true)
    expect(gleicheRegel({ wochen: AB37 }, { wochen: AB38 })).toBe(false)
    expect(gleicheRegel({ wochen: AB37 }, { wochen: { ...AB37, alle: 3 } })).toBe(false)
    expect(gleicheRegel({ wochen: AB37 }, { wochen: AB37, tab: 'mid' })).toBe(false)
    expect(gleicheRegel({ wochen: AB37 }, {})).toBe(false)
  })
})

describe('Wer sie zu sehen bekommt', () => {
  const quelle = (over: object) => ({ admin: false, zuteiler: false, personId: 'p-ov', members: [], groups: [], einschraenkungen: E, ...over })

  it('Admin und Planer — sonst niemand, auch der Gruppenaufseher nicht', () => {
    expect(sichtbareEinschraenkungen(quelle({ admin: true }))).toBe(E)
    expect(sichtbareEinschraenkungen(quelle({ zuteiler: true }))).toBe(E)
    expect(sichtbareEinschraenkungen(quelle({}))).toBe(KEINE_EINSCHRAENKUNGEN)
    const groups = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-ov', assistantId: null }]
    expect(sichtbareEinschraenkungen(quelle({ groups }))).toBe(KEINE_EINSCHRAENKUNGEN)
  })

  it('in der Ansicht einer anderen Stufe auch der Admin nicht', () => {
    const groups = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-ov', assistantId: null }]
    expect(sichtbareEinschraenkungen(quelle({ admin: true, groups, ansicht: { stufe: 'gruppenaufseher', gruppe: 'g1' } }))).toBe(
      KEINE_EINSCHRAENKUNGEN,
    )
  })
})
