import { describe, expect, it } from 'vitest'
import { mitgeteiltAus, tagebuchAufloeser } from '../_shared/tagebuch.ts'

/**
 * **Wem gilt eine Zeile des Versand-Tagebuchs?** Dieselbe Antwort für „Plan
 * senden", die Erinnerungen, die Zahl am App-Symbol, das Tauschen und den
 * Kalender — sonst gälte ein Platz an der einen Stelle als mitgeteilt und an der
 * anderen nicht.
 */
const PLATZ = '2026-09-07|mid|helper|mik|0'
const zeile = (name: string, person_id: string | null, task_key = PLATZ) => ({ task_key, name, person_id })

describe('Das Versand-Tagebuch: Person vor Name', () => {
  it('nach einer Umbenennung gilt die Zeile weiter — gleich, wo der alte Name noch steht', () => {
    expect(mitgeteiltAus([zeile('Anna Früher', 'p-anna')])(PLATZ, { name: 'Anna Berg', pid: 'p-anna' })).toBe(true)
    expect(mitgeteiltAus([zeile('Anna Berg', 'p-anna')])(PLATZ, { name: 'Anna Früher', pid: 'p-anna' })).toBe(true)
  })

  it('ein Namensvetter erbt sie nicht', () => {
    expect(mitgeteiltAus([zeile('Tim Zwill', 'p-tim-a')])(PLATZ, { name: 'Tim Zwill', pid: 'p-tim-b' })).toBe(false)
  })

  it('der Name entscheidet, wo eine Seite keine Person nennt', () => {
    expect(mitgeteiltAus([zeile('Anna Berg', null)])(PLATZ, { name: 'Anna Berg', pid: 'p-anna' })).toBe(true)
    expect(mitgeteiltAus([zeile('Anna Berg', 'p-anna')])(PLATZ, { name: 'Anna Berg' })).toBe(true)
    expect(mitgeteiltAus([zeile('Anna Berg', null)])(PLATZ, { name: 'Bernd Cohn', pid: 'p-bernd' })).toBe(false)
  })

  it('nur für diesen Platz — und jede seiner Zeilen einmal', () => {
    const zeilen = [zeile('Anna Berg', 'p-anna'), zeile('Anna Berg', null), zeile('Anna Berg', 'p-anna', '2026-09-14|mid|helper|mik|0')]
    expect(tagebuchAufloeser(zeilen)(PLATZ, { name: 'Anna Berg', pid: 'p-anna' })).toEqual([zeilen[0], zeilen[1]])
  })
})
