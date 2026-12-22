import { describe, expect, it } from 'vitest'
import {
  begrenzt,
  einschraenkungenVon,
  hindernisse,
  KEINE_EINSCHRAENKUNGEN,
  naechsteWochen,
  nichtZusammenMit,
  ohneEinschraenkungenVon,
  personenPaar,
  sichtbareEinschraenkungen,
  wochePasst,
  type ImSaal,
} from './einschraenkungen'
import { kalenderwoche } from './meeting-dates'
import type { Einschraenkungen } from './types'

/**
 * **Woran sich „Automatisch" bei einer Person hält.**
 *
 * Wer in Schichten arbeitet, kann etwa nur in geraden Wochen; wer am Sonntag
 * arbeitet, nur unter der Woche; und bei Eltern kleiner Kinder bleibt immer
 * einer bei den Kindern — beide zugleich einzuteilen geht nicht. Hier stehen
 * die Regeln selbst; dass „Automatisch" sie befolgt, prüft
 * `einschraenkungen-automatik.test.ts`.
 */

const JONAS = 'p-jonas'
const CLARA = 'p-clara'
const BERND = 'p-bernd'

const E: Einschraenkungen = {
  wann: { [JONAS]: { wochen: 'gerade' }, [BERND]: { wochen: 'ungerade', tab: 'mid' } },
  nichtZusammen: [personenPaar(JONAS, CLARA)],
}

// Montage, wie sie im Kalender stehen.
const KW37 = '2026-09-07'
const KW38 = '2026-09-14'

const saal = (tab: ImSaal['tab'], ...eingeteilt: string[]): ImSaal => ({ tab, eingeteilt: new Set(eingeteilt) })

describe('Gerade und ungerade Wochen', () => {
  it('zählt wie der Kalender: Die Woche mit dem ersten Donnerstag des Jahres ist die KW 1', () => {
    expect(kalenderwoche(KW37)).toBe(37)
    expect(kalenderwoche(KW38)).toBe(38)
    // Der 29.12.2025 ist ein Montag und gehört schon zur KW 1 von 2026.
    expect(kalenderwoche('2025-12-29')).toBe(1)
    // 2026 hat 53 Wochen: Der 28.12. ist noch KW 53, der 4.1.2027 dann KW 1.
    expect(kalenderwoche('2026-12-28')).toBe(53)
    expect(kalenderwoche('2027-01-04')).toBe(1)
    // Über die Zeitumstellung (25.10.2026) hinweg fällt keine Woche aus.
    expect(['2026-10-19', '2026-10-26', '2026-11-02'].map(kalenderwoche)).toEqual([43, 44, 45])
  })

  it('eine gerade Regel passt in KW 38, nicht in KW 37 — die ungerade umgekehrt, ohne Regel jede', () => {
    expect([KW37, KW38].map((w) => wochePasst('gerade', w))).toEqual([false, true])
    expect([KW37, KW38].map((w) => wochePasst('ungerade', w))).toEqual([true, false])
    expect([KW37, KW38].map((w) => wochePasst(undefined, w))).toEqual([true, true])
  })

  it('nennt die nächsten Wochen, die laufende eingeschlossen', () => {
    // In der KW 38 ist die laufende Woche die erste gerade.
    expect(naechsteWochen('gerade', 3, KW38)).toEqual(['2026-09-14', '2026-09-28', '2026-10-12'])
    expect(naechsteWochen('ungerade', 1, KW38)).toEqual(['2026-09-21'])
  })

  it('auf die KW 53 folgt die KW 1: zwei ungerade Wochen nacheinander, wie im Kalender', () => {
    expect(naechsteWochen('ungerade', 3, '2026-12-21')).toEqual(['2026-12-28', '2027-01-04', '2027-01-18'])
    // Für die geraden heißt das: drei Wochen Abstand statt zwei.
    expect(naechsteWochen('gerade', 2, '2026-12-21')).toEqual(['2026-12-21', '2027-01-11'])
  })

  it('eine Woche ohne lesbares Datum hat keine Nummer — dort hält die Regel niemanden zurück', () => {
    expect(wochePasst('gerade', '')).toBe(true)
    expect(hindernisse(E, JONAS, '', saal('mid'))).toEqual([])
  })
})

describe('Was gegen jemanden an einem Platz spricht', () => {
  it('nur in geraden Wochen: In der ungeraden steht der Grund da, in der geraden nichts', () => {
    expect(hindernisse(E, JONAS, KW37, saal('mid'))).toEqual([{ art: 'wochen', wochen: 'gerade' }])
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
    const alles: Einschraenkungen = { wann: { [JONAS]: { wochen: 'gerade', tab: 'mid' } }, nichtZusammen: [personenPaar(CLARA, JONAS)] }
    expect(hindernisse(alles, JONAS, KW37, saal('we', CLARA)).map((h) => h.art)).toEqual(['wochen', 'tag', 'nichtZusammen'])
  })

  it('am Treffpunkt zählt nur die Woche — er hat seinen eigenen Tag und einen Leiter', () => {
    expect(hindernisse(E, BERND, KW38)).toEqual([{ art: 'wochen', wochen: 'ungerade' }])
    expect(hindernisse(E, BERND, KW37)).toEqual([])
    expect(hindernisse({ ...E, wann: {} }, JONAS, KW37)).toEqual([])
  })

  it('wer schon einen Platz in der Zusammenkunft hat, ist da — ihn hält nichts mehr ab', () => {
    const alles: Einschraenkungen = { wann: { [JONAS]: { wochen: 'gerade', tab: 'mid' } }, nichtZusammen: [personenPaar(CLARA, JONAS)] }
    expect(hindernisse(alles, JONAS, KW37, saal('we', CLARA, JONAS))).toEqual([])
  })

  it('wer keine Einschränkung hat, wird nie zurückgehalten', () => {
    expect(hindernisse(E, 'p-frei', KW37, saal('we', JONAS, CLARA, BERND))).toEqual([])
    expect(hindernisse(KEINE_EINSCHRAENKUNGEN, JONAS, KW37, saal('we', CLARA))).toEqual([])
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
    expect(einschraenkungenVon(E, BERND)).toEqual([{ art: 'wochen', wochen: 'ungerade' }, { art: 'tag', tab: 'mid' }])
    expect(einschraenkungenVon(E, CLARA)).toEqual([{ art: 'nichtZusammen', personId: JONAS }])
    expect(einschraenkungenVon(E, 'p-frei')).toEqual([])
  })

  it('gehen mit der Person — auch jedes Paar, zu dem sie gehörte', () => {
    expect(ohneEinschraenkungenVon(E, JONAS)).toEqual({ wann: { [BERND]: { wochen: 'ungerade', tab: 'mid' } }, nichtZusammen: [] })
    // Clara hat nur das Paar, Bernd nur die Regel.
    expect(ohneEinschraenkungenVon(E, CLARA).nichtZusammen).toEqual([])
    expect(ohneEinschraenkungenVon(E, BERND)).toEqual({ wann: { [JONAS]: { wochen: 'gerade' } }, nichtZusammen: E.nichtZusammen })
    // Wer keine hatte, ändert nichts — dieselbe Referenz, sonst schriebe `persist.ts`.
    expect(ohneEinschraenkungenVon(E, 'p-frei')).toBe(E)
  })

  it('eine Regel ohne Grenze ist keine', () => {
    expect(begrenzt({})).toBe(false)
    expect(begrenzt({ wochen: 'gerade' })).toBe(true)
    expect(begrenzt({ tab: 'we' })).toBe(true)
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
