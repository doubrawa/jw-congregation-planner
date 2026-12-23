import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { quelldateien, WURZEL } from './quelldateien'

/**
 * **Ein Auswahlfeld, das nichts behält, ist `PersonWahl`** (23.12.2026).
 *
 * Steht an einem `<select>` fest `value=""`, ist die Wahl kein Wert, sondern
 * eine Handlung: Jemand kommt zur Familie, zu „nicht zusammen mit" oder an ein
 * Konto. Auf dem geschlossenen Feld wählen Chrome und Firefox unter Windows
 * schon mit einer Taste, und die Handlung liefe bei jedem Druck. `PersonWahl`
 * lässt sie erst aus der offenen Liste zu — das stand dreimal für sich gebaut
 * da, und das nächste Feld kennte die Falle wieder nicht.
 */

/** Die fest leeren Auswahlfelder eines Textes: je Feld alles vor seiner ersten Zeile. */
function festLeer(text: string): string[] {
  return [...text.matchAll(/<select\b[\s\S]*?(?=<option|<\/select>)/g)].map((m) => m[0]).filter((kopf) => /\bvalue=""/.test(kopf))
}

describe('Auswahlfelder, deren Wahl sofort handelt', () => {
  it('gibt es nur in PersonWahl', () => {
    const dateien = quelldateien({ orte: ['src'], endungen: ['.tsx'], ohneTests: true })
    expect(dateien.filter((d) => festLeer(readFileSync(join(WURZEL, d), 'utf8')).length > 0)).toEqual(['src/personen/PersonWahl.tsx'])
  })

  it('Gegenprobe: erkannt wird das fest leere Feld, nicht das mit einer leeren Zeile', () => {
    const zeile = '<option value="">—</option></select>'
    expect(festLeer(`<select className="feld-wahl" value="" onChange={(e) => dazu(e.target.value)}>${zeile}`)).toHaveLength(1)
    expect(festLeer(`<select className="feld-wahl" value={grp} onChange={(e) => setGrp(e.target.value)}>${zeile}`)).toEqual([])
  })
})
