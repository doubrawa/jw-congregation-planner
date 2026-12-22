import { describe, expect, it } from 'vitest'
import { STANDARD_ZEITEN } from './vorgaben'
import { KEINE_EINSCHRAENKUNGEN } from './einschraenkungen'
import { setAnlass } from './anlass'
import { mahlStelle } from './gedaechtnismahl'
import { istAusgefallen } from './helpers'
import { neueWocheEinordnen } from './neue-woche'
import type { Meeting, Week } from './types'
import { anlassInNeueWoche, kommendeAnlaesse, stehtAlsZusammenkunft, vormerken, type VorgemerkterAnlass } from './vorgemerkte-anlaesse'

/**
 * **Termine vormerken** (T242). Zwei Fragen: Was steht wann bei allen auf dem
 * Start — und was macht die Vormerkung aus der Woche, wenn sie geholt wird?
 */

const leer = (): Meeting => ({ date: '', end: '', sections: [], helpers: {} })
const woche = (start: string, extra: Partial<Week> = {}): Week => ({ range: start, book: '', start, mid: leer(), we: leer(), ...extra })

const KONGRESS: VorgemerkterAnlass = { id: 'a1', woche: '2026-10-12', art: 'kongress', von: '2026-10-16', bis: '2026-10-18', ort: 'Messehalle' }
const BESUCH: VorgemerkterAnlass = { id: 'a2', woche: '2026-11-02', art: 'co' }
const MAHL: VorgemerkterAnlass = { id: 'a3', woche: '2027-03-22', art: 'mem', von: '2027-03-22', bis: '2027-03-22', zeit: '19:45', ort: 'Stadthalle' }

describe('Was noch kommt', () => {
  it('aus den geladenen Wochen und den Vormerkungen, nach der Zeit', () => {
    const geladen = setAnlass([woche('2026-09-21')], 0, 'co')
    const liste = kommendeAnlaesse(geladen, [MAHL, KONGRESS, BESUCH], '2026-09-07')
    expect(liste.map((k) => [k.woche, k.anlass.art, k.id ?? 'geladen'])).toEqual([
      ['2026-09-21', 'co', 'geladen'],
      ['2026-10-12', 'kongress', 'a1'],
      ['2026-11-02', 'co', 'a2'],
      ['2027-03-22', 'mem', 'a3'],
    ])
  })

  it('ein Kongress steht da, bis sein letzter Tag vorbei ist, der Besuch bis zum Sonntag seiner Woche', () => {
    const am = (tag: string) => kommendeAnlaesse([], [KONGRESS, BESUCH], tag).map((k) => k.id)
    expect(am('2026-10-18')).toEqual(['a1', 'a2'])
    expect(am('2026-10-19')).toEqual(['a2'])
    expect(am('2026-11-08')).toEqual(['a2'])
    expect(am('2026-11-09')).toEqual([])
  })

  it('gibt es die Woche schon, zählt sie — auch wenn dort jetzt „Normale Woche" steht', () => {
    // Die Zeile bleibt liegen; käme sie wieder hervor, wäre der Kongress nicht abzusagen.
    expect(kommendeAnlaesse([woche('2026-10-12')], [KONGRESS], '2026-09-07')).toEqual([])
  })

  it('das Gedächtnismahl einer geladenen Woche steht schon als Zusammenkunft da, der Kongress nicht', () => {
    const mahl = anlassInNeueWoche(woche('2027-03-22'), [MAHL])
    const kongress = anlassInNeueWoche(woche('2026-10-12'), [KONGRESS])
    const [erster, zweiter] = kommendeAnlaesse([kongress, mahl], [], '2026-09-07')
    expect(stehtAlsZusammenkunft(erster!)).toBe(false)
    expect(stehtAlsZusammenkunft(zweiter!)).toBe(true)
  })
})

describe('Vormerken', () => {
  it('je Woche einer: Der neue ersetzt den alten und behält dessen Zeile', () => {
    const liste = vormerken([KONGRESS, MAHL], { woche: '2026-10-12', art: 'co' }, () => 'neu')
    expect(liste).toEqual([{ id: 'a1', woche: '2026-10-12', art: 'co' }, MAHL])
    // Der andere bleibt dasselbe Objekt — daran erkennt das Speichern, was zu schreiben ist.
    expect(liste[1]).toBe(MAHL)
  })

  it('eine neue Woche bekommt ihre Kennung und steht an ihrer Stelle', () => {
    const liste = vormerken([MAHL], { woche: '2026-11-02', art: 'co' }, () => 'neu')
    expect(liste.map((v) => v.id)).toEqual(['neu', 'a3'])
  })
})

describe('Beim Holen der Woche', () => {
  const einordnen = (roh: Week, vorgemerkteAnlaesse: VorgemerkterAnlass[]) =>
    neueWocheEinordnen(roh, {
      zeiten: STANDARD_ZEITEN, auxClass: false, fsRules: [], gruppenbesuche: [], vorgemerkteAnlaesse, vortraege: [], persons: [], absences: [],
      einschraenkungen: KEINE_EINSCHRAENKUNGEN,
    }).week

  it('ein Kongress streicht beide Zusammenkünfte — es gibt nichts zu besetzen', () => {
    const w = einordnen(woche('2026-10-12'), [KONGRESS, BESUCH])
    expect(w.anlass).toEqual({ art: 'kongress', von: '2026-10-16', bis: '2026-10-18', ort: 'Messehalle' })
    expect(istAusgefallen(w, 'mid') && istAusgefallen(w, 'we')).toBe(true)
  })

  it('der Besuch des Kreisaufsehers baut das Programm um', () => {
    const w = einordnen(woche('2026-11-02'), [BESUCH])
    expect([w.anlass, w.co]).toEqual([{ art: 'co' }, true])
  })

  it('das Gedächtnismahl: Den Tag nennt das Arbeitsheft, Uhrzeit und Ort kommen aus der Vormerkung', () => {
    const w = einordnen(woche('2027-03-22', { anlass: { art: 'mem', von: '2027-03-22' } }), [{ ...MAHL, von: '2027-03-23', bis: '2027-03-23' }])
    expect(w.anlass).toEqual({ art: 'mem', von: '2027-03-22', bis: '2027-03-22', zeit: '19:45', ort: 'Stadthalle' })
    expect(mahlStelle(w)).toBe('mid')
  })

  it('nennt das Heft in dieser Woche etwas anderes als die Vormerkung, gilt das Heft', () => {
    const w = einordnen(woche('2027-03-22', { anlass: { art: 'mem', von: '2027-03-22' } }), [{ id: 'x', woche: '2027-03-22', art: 'kongress' }])
    expect(w.anlass?.art).toBe('mem')
  })

  it('ohne Vormerkung für diese Woche dieselbe Woche', () => {
    const w = woche('2026-10-19')
    expect(anlassInNeueWoche(w, [KONGRESS, BESUCH])).toBe(w)
  })
})
