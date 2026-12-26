/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TABLET_BREITE, useMedia } from './useMedia'

/** Ein Fenster, dessen Medien sich stellen lassen — und das den Wechsel meldet wie der Browser. */
let medien: Record<string, boolean>
let lauscher: Map<string, Set<() => void>>
const vorher = window.matchMedia

function stellen(neu: Record<string, boolean>): void {
  medien = { ...medien, ...neu }
  act(() => {
    for (const abfrage of Object.keys(neu)) for (const f of lauscher.get(abfrage) ?? []) f()
  })
}

beforeEach(() => {
  medien = { [TABLET_BREITE]: true, print: false }
  lauscher = new Map()
  window.matchMedia = ((abfrage: string) => ({
    get matches() {
      return medien[abfrage] ?? false
    },
    addEventListener: (_: string, f: () => void) => {
      const menge = lauscher.get(abfrage) ?? new Set()
      lauscher.set(abfrage, menge.add(f))
    },
    removeEventListener: (_: string, f: () => void) => lauscher.get(abfrage)?.delete(f),
  })) as unknown as typeof window.matchMedia
})

afterEach(() => {
  cleanup()
  window.matchMedia = vorher
})

function Ansicht() {
  return <p>{useMedia(TABLET_BREITE) ? 'breit' : 'schmal'}</p>
}

describe('useMedia', () => {
  it('folgt dem Fenster: schmaler gezogen, wieder breiter', () => {
    render(<Ansicht />)
    expect(screen.getByText('breit')).toBeTruthy()
    stellen({ [TABLET_BREITE]: false })
    expect(screen.getByText('schmal')).toBeTruthy()
    stellen({ [TABLET_BREITE]: true })
    expect(screen.getByText('breit')).toBeTruthy()
  })

  it('beim Drucken zählt die Breite des Papiers nicht — sonst verschwände mit dem Umbau der Bogen', () => {
    render(<Ansicht />)
    medien.print = true
    stellen({ [TABLET_BREITE]: false })
    expect(screen.getByText('breit')).toBeTruthy()
    medien.print = false
    stellen({ [TABLET_BREITE]: true })
    expect(screen.getByText('breit')).toBeTruthy()
  })
})
