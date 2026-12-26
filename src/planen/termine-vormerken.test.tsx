/** @vitest-environment happy-dom */
import { useReducer, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { AppDispatchContext, AppStateContext, AppStoreContext, type AppAction, type AppState, useStaticStore } from '../app/context'
import { reducer } from '../app/reducer'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { bestaetigen } from '../../tests/zwei-tipps'
import { ZumVormerken } from '../dashboard/ZumVormerken'
import type { VorgemerkterAnlass } from '../data/vorgemerkte-anlaesse'
import { dict } from '../i18n/ui'
import { TermineKarte } from './TermineVormerken'

/**
 * **Termine vormerken** (T242) — durch die Oberfläche, mit dem echten Reducer:
 * Der Planer trägt einen Termin ein, lange bevor es die Woche gibt, und die
 * ganze Versammlung sieht ihn auf dem Start. Die Regeln dahinter prüft
 * `data/vorgemerkte-anlaesse.test.ts`.
 */

const t = dict('de')

// happy-dom kennt kein matchMedia; das Blatt fragt danach.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia

/** `Intl` setzt schmale und geschützte Leerzeichen — verglichen wird, was dasteht. */
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s/g, ' ').trim()

let stand: AppState
let aktionen: AppAction[]

function Buehne({ start, children }: { start: AppState; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, start)
  stand = state
  const store = useStaticStore(state)
  return (
    <AppDispatchContext.Provider
      value={(a) => {
        aktionen.push(a)
        dispatch(a)
      }}
    >
      <AppStoreContext.Provider value={store}>
        <AppStateContext.Provider value={state}>{children}</AppStateContext.Provider>
      </AppStoreContext.Provider>
    </AppDispatchContext.Provider>
  )
}

const zeige = (over: Partial<AppState> = {}) =>
  render(
    <Buehne start={{ ...demoZustand(), admin: true, ...over }}>
      <TermineKarte />
      <ZumVormerken />
    </Buehne>,
  )

const oeffnen = () => {
  fireEvent.click(screen.getByRole('button', { name: t.vormerkenBtn }))
  return within(screen.getByRole('dialog', { name: t.vormerkenTitel }))
}
type Blatt = ReturnType<typeof oeffnen>
const datum = (blatt: Blatt, label: string, tag: string) => {
  const feld = blatt.getAllByRole('button').find((b) => b.classList.contains('dp-field') && text(b.querySelector('.sr-only')) === label)!
  fireEvent.click(feld)
  const tage = [...feld.parentElement!.querySelectorAll<HTMLButtonElement>('.dp-day:not(.dp-day--muted)')]
  fireEvent.click(tage.find((b) => b.textContent === tag)!)
}
const abschicken = (blatt: Blatt) => fireEvent.click(blatt.getByRole('button', { name: t.vormerkenBtn }))

beforeEach(() => {
  aktionen = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 7, 9, 0)) // Montag, 7. September 2026
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Einen Termin vormerken', () => {
  it('ohne Termine sagt die Karte, wofür sie da ist — und der Start zeigt nichts', () => {
    const { container } = zeige({ weeks: [] })
    expect(text(container.querySelector('.vp-karte .klein-text'))).toBe(t.vormerkenText)
    expect(screen.queryByRole('heading', { name: t.zumVormerken })).toBeNull()
  })

  it('offline steht die Karte nicht da — eintragen ginge dann nicht; der Start nennt die Termine weiter', () => {
    const { container } = zeige({ weeks: [], staleAt: Date.now(), vorgemerkteAnlaesse: [{ id: 'a1', woche: '2026-09-21', art: 'co' }] })
    expect(container.querySelector('.vp-karte')).toBeNull()
    expect(screen.getByRole('heading', { name: t.zumVormerken })).toBeDefined()
  })

  it('ein Kongress mit Von, Bis und Ort steht gleich in der Karte und auf dem Start', () => {
    const { container } = zeige({ weeks: [] })
    const blatt = oeffnen()
    fireEvent.click(blatt.getByRole('button', { name: t.kongress }))
    // Ohne Tag gibt es nichts vorzumerken.
    expect(blatt.getByRole<HTMLButtonElement>('button', { name: t.vormerkenBtn }).disabled).toBe(true)
    datum(blatt, t.von, '25')
    datum(blatt, t.bis, '27')
    fireEvent.change(blatt.getByLabelText(t.ortLbl), { target: { value: ' Messehalle ' } })
    abschicken(blatt)

    expect(stand.vorgemerkteAnlaesse).toEqual([
      { id: expect.stringMatching(/^a/), woche: '2026-09-21', art: 'kongress', von: '2026-09-25', bis: '2026-09-27', ort: 'Messehalle' },
    ])
    expect(text(container.querySelector('.vp-karte .klein-text'))).toBe('Kongress · 25.–27. September · Messehalle')
    const start = screen.getByRole('heading', { name: t.zumVormerken }).parentElement!
    expect(text(start.querySelector('.start-vormerken'))).toBe('Kongress25.–27. September · Messehalle')
  })

  it('verschiebt sich „Von", wandert „Bis" mit: Der Kongress behält seine Dauer', () => {
    zeige({ weeks: [] })
    const blatt = oeffnen()
    fireEvent.click(blatt.getByRole('button', { name: t.kongress }))
    datum(blatt, t.von, '18')
    datum(blatt, t.bis, '20')
    datum(blatt, t.von, '25')
    abschicken(blatt)
    expect(stand.vorgemerkteAnlaesse[0]).toMatchObject({ woche: '2026-09-21', von: '2026-09-25', bis: '2026-09-27' })
  })

  it('ohne gewähltes „Bis" bleibt der Kongress eintägig, auch nach dem Verschieben', () => {
    zeige({ weeks: [] })
    const blatt = oeffnen()
    fireEvent.click(blatt.getByRole('button', { name: t.kongress }))
    datum(blatt, t.von, '18')
    datum(blatt, t.von, '25')
    abschicken(blatt)
    expect(stand.vorgemerkteAnlaesse[0]).toMatchObject({ von: '2026-09-25', bis: '2026-09-25' })
  })

  it('nach dem Löschen bleibt der Fokus im Blatt: am nächsten Eintrag, beim letzten an der Überschrift', () => {
    zeige({
      weeks: [],
      vorgemerkteAnlaesse: [
        { id: 'a1', woche: '2026-09-21', art: 'co' },
        { id: 'a2', woche: '2026-10-05', art: 'co' },
      ],
    })
    const blatt = oeffnen()
    const dialog = screen.getByRole('dialog', { name: t.vormerkenTitel })
    const loeschen = () => {
      const knopf = dialog.querySelector<HTMLButtonElement>('.termin-karte button')!
      knopf.focus()
      fireEvent.click(knopf)
      bestaetigen(knopf)
    }
    loeschen()
    expect(document.activeElement).toBe(dialog.querySelector('.termin-karte button'))
    loeschen()
    expect(document.activeElement).toBe(blatt.getByRole('heading', { name: t.vormerkenTitel }))
  })

  it('beim Kreisaufseher wählt man einen Tag und meint seine Woche', () => {
    zeige({ weeks: [] })
    const blatt = oeffnen()
    fireEvent.click(blatt.getByRole('button', { name: t.coWoche }))
    datum(blatt, t.s89Datum, '30')
    abschicken(blatt)
    expect(stand.vorgemerkteAnlaesse).toEqual([{ id: expect.any(String), woche: '2026-09-28', art: 'co' }])
    const start = screen.getByRole('heading', { name: t.zumVormerken }).parentElement!
    expect(text(start.querySelector('.start-vormerken .klein-text'))).toBe('28. September – 4. Oktober')
  })

  it('beim Gedächtnismahl steht der Tag schon da, den jw.org nennt', () => {
    zeige({ weeks: [] })
    const blatt = oeffnen()
    fireEvent.click(blatt.getByRole('button', { name: t.memWoche }))
    abschicken(blatt)
    expect(stand.vorgemerkteAnlaesse[0]).toMatchObject({ woche: '2027-03-22', art: 'mem', von: '2027-03-22' })
  })

  it('je Woche einer: Der neue ersetzt den alten', () => {
    zeige({ weeks: [], vorgemerkteAnlaesse: [{ id: 'a1', woche: '2026-09-21', art: 'co' }] })
    const blatt = oeffnen()
    fireEvent.click(blatt.getByRole('button', { name: t.kongress }))
    datum(blatt, t.von, '25')
    abschicken(blatt)
    expect(stand.vorgemerkteAnlaesse).toEqual([{ id: 'a1', woche: '2026-09-21', art: 'kongress', von: '2026-09-25', bis: '2026-09-25' }])
  })

  it('das Formular steht an der Stelle der Liste — und Abbrechen führt zu ihr zurück', () => {
    zeige({ weeks: [], vorgemerkteAnlaesse: [{ id: 'a1', woche: '2026-09-21', art: 'co' }] })
    const blatt = oeffnen()
    const liste = () => document.querySelectorAll('.termin-karte').length
    expect(liste()).toBe(1)
    fireEvent.click(blatt.getByRole('button', { name: t.kongress }))
    expect(liste()).toBe(0)
    // Der getippte Knopf ist weg; wer mit der Tastatur kommt, steht am Anfang des Formulars …
    expect(text(document.activeElement)).toBe(t.kongress)
    expect(document.activeElement?.tagName).toBe('H3')
    fireEvent.click(blatt.getByRole('button', { name: t.abbrechen }))
    expect(liste()).toBe(1)
    // … und danach wieder dort, wo er war.
    expect(document.activeElement).toBe(blatt.getByRole('button', { name: t.kongress }))
    expect(stand.vorgemerkteAnlaesse).toHaveLength(1)
  })

  it('zurücknehmen fragt nach', () => {
    zeige({ weeks: [], vorgemerkteAnlaesse: [{ id: 'a1', woche: '2026-09-21', art: 'co' }] })
    const weg = oeffnen().getByRole('button', { name: `${t.coWoche}: ${t.a11yRemove}` })
    fireEvent.click(weg)
    expect(stand.vorgemerkteAnlaesse).toHaveLength(1)
    bestaetigen(weg)
    expect(stand.vorgemerkteAnlaesse).toEqual([])
  })
})

describe('Eine Woche, die es schon gibt', () => {
  it('bekommt den Anlass selbst — vorgemerkt bleibt nichts, und beide Zusammenkünfte entfallen', () => {
    zeige()
    const blatt = oeffnen()
    fireEvent.click(blatt.getByRole('button', { name: t.kongress }))
    datum(blatt, t.von, '12')
    abschicken(blatt)
    expect(stand.vorgemerkteAnlaesse).toEqual([])
    expect(stand.weeks[0]!.anlass).toMatchObject({ art: 'kongress', von: '2026-09-12', bis: '2026-09-12' })
    expect(stand.weeks[0]!.dev?.mid?.cancelled && stand.weeks[0]!.dev?.we?.cancelled).toBe(true)
  })

  it('ein Platz, der daneben zum Zuteilen offen steht, geht dabei zu — er meinte danach vielleicht einen anderen', () => {
    const offen = (wi: number) => ({ kind: 'part', wi, tab: 'mid', si: 0, ii: 0, ni: 0, label: 'X', priv: null, groups: false }) as const
    const kongress = { type: 'anlassVormerken', woche: demoZustand().weeks[0]!.start, anlass: { art: 'kongress', von: '2026-09-12', bis: '2026-09-12' } } as const
    expect(reducer({ ...demoZustand(), slotSel: offen(0) }, kongress).slotSel).toBeNull()
    // Einer in einer anderen Woche bleibt.
    expect(reducer({ ...demoZustand(), slotSel: offen(1) }, kongress).slotSel).toEqual(offen(1))
  })

  /** Der Weg von der Zeile des Kreisaufsehers in seine Woche. */
  const inDieWoche = () => {
    const blatt = oeffnen()
    fireEvent.click(blatt.getAllByRole('button').find((b) => text(b).startsWith(t.coWoche) && b.classList.contains('termin-weg'))!)
  }

  it.each([
    ['von der Seite der Wochen führt Zurück wieder dorthin', { screen: 'wochen', planenVon: null }, 'wochen'],
    ['aus dem Plan bleibt, woher er kam', { screen: 'planen', planenVon: 'start' }, 'start'],
  ] as const)('%s', (_was, von, danach) => {
    zeige(von)
    inDieWoche()
    expect(stand.planenVon).toBe(danach)
  })

  it('steht im Blatt mit; ein Tipp führt in ihre Einrichtung', () => {
    zeige()
    inDieWoche()
    const wi = stand.weeks.findIndex((w) => w.anlass?.art === 'co' || w.co)
    expect(aktionen.at(-1)).toMatchObject({ type: 'navigate', screen: 'planen', woche: { wi, tab: 'edit' } })
    expect([stand.screen, stand.week, stand.tab]).toEqual(['planen', wi, 'edit'])
  })
})

describe('Auf dem Start', () => {
  const MAHL: VorgemerkterAnlass = { id: 'a3', woche: '2027-03-22', art: 'mem', von: '2027-03-22', bis: '2027-03-22', zeit: '19:45', ort: 'Stadthalle' }
  const zeilen = () => [...document.querySelectorAll('.start-vormerken')].map(text)

  it('Tag, Uhrzeit und Ort des Gedächtnismahls', () => {
    zeige({ weeks: [], vorgemerkteAnlaesse: [MAHL] })
    expect(zeilen()).toEqual(['GedächtnismahlMontag, 22. März · 19:45 · Stadthalle'])
  })

  it('in seiner Woche nennt es schon „Diese Woche" — hier steht es dann nicht noch einmal', () => {
    const { weeks } = demoZustand()
    vi.setSystemTime(new Date(2026, 8, 21, 9, 0))
    zeige({ weeks })
    expect(zeilen().some((z) => z.startsWith('Gedächtnismahl'))).toBe(true)
    cleanup()
    vi.setSystemTime(new Date(2026, 8, 28, 9, 0)) // der Montag der Woche des Gedächtnismahls
    zeige({ weeks })
    expect(zeilen()).toEqual([])
  })
})
