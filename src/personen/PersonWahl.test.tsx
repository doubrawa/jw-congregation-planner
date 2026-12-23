/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { emptyQualifications } from '../data/helpers'
import type { Person } from '../data/types'
import { PersonWahl } from './PersonWahl'

/**
 * **Eine Person dazunehmen** — eingetragen wird erst aus der offenen Liste, mit
 * der Tastatur wie mit der Maus.
 *
 * Gemessen am 23.12.2026 unter Windows: Auf dem geschlossenen Feld wählen
 * Chrome 159 und Firefox 160 schon mit Pfeil ab, Pfeil rechts, Ende, Bild ab
 * und jedem Buchstaben. An „+ Person" trug so jeder Druck die nächste Person
 * ein, ebenso in der Familie und am Konto ohne Person.
 *
 * happy-dom wählt auf eine Taste nichts. Geprüft wird deshalb, dass der Browser
 * es nicht mehr darf (`preventDefault`) und dafür die Liste aufgeht.
 */

const person = (id: string, fn: string, ln: string): Person => ({
  id, fn, ln, role: 'verkuendiger', female: false, priv: emptyQualifications(), grp: null,
})
const LEUTE = [person('p-a', 'Anna', 'Alt'), person('p-b', 'Bernd', 'Brand')]

function zeige({ kenntOeffnen = true } = {}) {
  const onWahl = vi.fn()
  const { container } = render(<PersonWahl aria-label="Dazu" leer="Person" personen={LEUTE} onWahl={onWahl} />)
  const feld = container.querySelector('select')!
  const geoeffnet = vi.fn()
  if (kenntOeffnen) feld.showPicker = geoeffnet
  /** Drückt eine Taste — `true`, wenn der Browser danach noch tun darf, was er sonst täte. */
  const druecke = (key: string, mit: KeyboardEventInit = {}) => fireEvent.keyDown(feld, { key, ...mit })
  return { feld, onWahl, geoeffnet, druecke }
}

afterEach(cleanup)

describe('Eine Person dazunehmen', () => {
  it.each(['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'PageDown', 'PageUp', 'b', 'B', 'Ł', 'я', 'م', '7'])(
    'die Taste %s öffnet die Liste und trägt niemanden ein',
    (taste) => {
      const { druecke, geoeffnet, onWahl } = zeige()
      expect(druecke(taste), 'der Browser wählte selbst').toBe(false)
      expect(geoeffnet).toHaveBeenCalledTimes(1)
      expect(onWahl).not.toHaveBeenCalled()
    },
  )

  it.each<[string, string, KeyboardEventInit]>([
    ['Tab geht weiter', 'Tab', {}],
    ['Umschalt+Tab geht zurück', 'Tab', { shiftKey: true }],
    ['Escape schließt das Blatt', 'Escape', {}],
    ['die Leertaste öffnet von selbst', ' ', {}],
    ['Enter öffnet von selbst', 'Enter', {}],
    ['F4 öffnet von selbst', 'F4', {}],
    ['Alt+Pfeil ab öffnet von selbst', 'ArrowDown', { altKey: true }],
    ['Strg+R lädt neu', 'r', { ctrlKey: true }],
    ['Befehl+R lädt neu', 'r', { metaKey: true }],
  ])('%s — die Taste bleibt beim Browser', (_, taste, mit) => {
    const { druecke, geoeffnet } = zeige()
    expect(druecke(taste, mit)).toBe(true)
    expect(geoeffnet).not.toHaveBeenCalled()
  })

  it('kennt der Browser das Öffnen nicht, behält er seine Taste — sonst täte sie gar nichts', () => {
    const { druecke } = zeige({ kenntOeffnen: false })
    expect(druecke('ArrowDown')).toBe(true)
  })

  it('aus der Liste gewählt, ist die Person eingetragen und das Feld wieder leer', () => {
    const { feld, onWahl } = zeige()
    expect([...feld.options].map((o) => o.textContent)).toEqual(['Person', 'Anna Alt', 'Bernd Brand'])
    fireEvent.change(feld, { target: { value: 'p-b' } })
    expect(onWahl.mock.calls).toEqual([['p-b']])
    expect(feld.value).toBe('')
  })
})
