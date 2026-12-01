import { describe, expect, it } from 'vitest'
import { emptyQualifications } from '../data/helpers'
import type { Person } from '../data/types'
import { personFromRow, personToRow, type PersonRow } from './zeilen'

/**
 * **Seit wann eine Person ihre Bereiche hat** (`persons.priv_seit`, T226): Hin
 * und zurück unverändert — und eine Zeile von vor der Spalte (alte Sicherung)
 * liest sich wie eine ohne Tage.
 */
describe('Die Tage der Bereiche in der Zeile einer Person', () => {
  const zeile: PersonRow = {
    id: 'p1',
    fn: 'Max',
    ln: 'Platzhalter',
    admin_vorgemerkt: false,
    role: 'verkuendiger',
    female: false,
    priv: { ...emptyQualifications(), leser: true },
    priv_seit: { leser: '2026-12-01' },
    grp: null,
    fam: null,
  }

  it('hin und zurück dieselben Tage', () => {
    const p = personFromRow(zeile)
    expect(p.privSeit).toEqual({ leser: '2026-12-01' })
    expect(personToRow(p, 'c1').priv_seit).toEqual({ leser: '2026-12-01' })
  })

  it('ohne Tage — leer, fehlend oder null — trägt die Person keine; geschrieben wird ein leeres Objekt, nie null', () => {
    for (const priv_seit of [{}, undefined, null]) {
      const p = personFromRow({ ...zeile, priv_seit })
      expect(p.privSeit).toBeUndefined()
      expect(personToRow(p, 'c1').priv_seit).toEqual({})
    }
    const ohne: Person = { id: 'p2', fn: 'Mia', ln: 'Muster', role: 'verkuendiger', priv: emptyQualifications() }
    expect(personToRow(ohne, 'c1').priv_seit).toEqual({})
  })
})
