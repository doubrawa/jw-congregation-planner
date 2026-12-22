/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import type { Screen } from '../data/types'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { reducer } from '../app/reducer'
import { MeetingTabs } from '../components/MeetingTabs'
import { buildDemoWeeks } from '../../tests/testdaten/testdaten'
import { bestaetigen } from '../../tests/zwei-tipps'
import { anlassArt } from '../data/anlass'
import { dict } from '../i18n/ui'
import { WochePanel } from './WochePanel'
import { zahlBinden } from '../i18n/zahl-binden'

/**
 * T64 — der Bearbeiten-Reiter und die Ansicht dahinter, seit T121 „Woche
 * einrichten" (Entwurf `GWochePlanen`).
 *
 * Der Befund war ein Bedienelement auf der falschen Ebene: Der
 * Kreisaufseher-Schalter stand im Panel **einer** Zusammenkunft, änderte aber
 * **beide**. Geprüft wird deshalb dreierlei — dass es den Eintrag gibt und nur
 * dort, wo er hingehört; dass die Ansicht **beide** Zusammenkünfte zeigt; und
 * dass der Schalter aus dem Zusammenkunfts-Panel verschwunden ist.
 */

function Buehne({ state, children }: { state: AppState; children: ReactNode }) {
  const store = useStaticStore(state)
  return (
    <AppDispatchContext.Provider value={() => {}}>
      <AppStoreContext.Provider value={store}>
        <AppStateContext.Provider value={state}>{children}</AppStateContext.Provider>
      </AppStoreContext.Provider>
    </AppDispatchContext.Provider>
  )
}

afterEach(cleanup)

const t = dict('de')

/** Der Datumswähler mit der Beschriftung `label` — sie steht vorlesbar im Feld, vor dem Datum. */
const datumsfeld = (c: ParentNode, label: string) =>
  [...c.querySelectorAll<HTMLButtonElement>('.dp-field')].find((b) => b.querySelector('.sr-only')?.textContent?.trim() === label)

// jsdom kennt kein matchMedia; das Blatt des Programms fragt danach.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
const basis = (): AppState => ({ ...demoZustand(), weeks: buildDemoWeeks(), week: 0, admin: true })

describe('Der Bearbeiten-Reiter', () => {
  it('erscheint nur, wenn er angefordert wird', () => {
    const { queryByRole, rerender } = render(
      <Buehne state={basis()}>
        <MeetingTabs tab="mid" onChange={() => {}} />
      </Buehne>,
    )
    expect(queryByRole('button', { name: t.wocheEinrichten })).toBeNull()

    rerender(
      <Buehne state={basis()}>
        <MeetingTabs tab="mid" onChange={() => {}} showEdit />
      </Buehne>,
    )
    // Er trägt sein Wort sichtbar: Das Zeichen allein sagte niemandem, was dahinter liegt.
    const reiter = queryByRole('button', { name: t.wocheEinrichten })!
    expect(reiter.textContent).toBe(t.wocheEinrichten)
    expect(reiter.querySelector('svg')).not.toBeNull()
  })

  it('schaltet auf „edit" um', () => {
    let gewaehlt: string | null = null
    const { getByRole } = render(
      <Buehne state={basis()}>
        <MeetingTabs tab="mid" onChange={(tab) => (gewaehlt = tab)} showEdit />
      </Buehne>,
    )
    fireEvent.click(getByRole('button', { name: t.wocheEinrichten }))
    expect(gewaehlt).toBe('edit')
  })
})

describe('Die Wochen-Ansicht', () => {
  it('der Anlass ist eine Auswahl aus vier — je mit dem, was er bedeutet', () => {
    const { getByRole } = render(
      <Buehne state={basis()}>
        <WochePanel />
      </Buehne>,
    )
    const gruppe = getByRole('radiogroup', { name: t.anlassDerWoche })
    const optionen = [...gruppe.querySelectorAll('[role="radio"]')]
    expect(optionen.map((o) => o.querySelector('.option-titel')?.textContent)).toEqual([
      t.anlassNormal,
      t.coWoche,
      t.kongress,
      t.memWoche,
    ])
    expect(optionen.map((o) => o.querySelector('.klein-text')?.textContent)).toEqual([
      t.anlassNormalText,
      t.anlassCoText,
      t.kongressAusfall,
      t.anlassMemText,
    ])
    // Ohne Anlass ist „Normale Woche" gewählt.
    expect(optionen.map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false'])
  })

  it('zeigt **beide** Zusammenkünfte auf einmal — „Verlegen" klappt ihre Abweichung auf', () => {
    // Vorher ging nur die des offenen Reiters: „Mittwoch statt Dienstag" und
    // „Wochenende entfällt" waren zwei Reiterwechsel.
    const { container, getAllByRole, queryAllByRole } = render(
      <Buehne state={basis()}>
        <WochePanel />
      </Buehne>,
    )
    const zeilen = [...container.querySelectorAll('.einrichten-zusammenkunft')]
    expect(zeilen.map((z) => z.querySelector('.klein-text')?.textContent)).toEqual([t.tabMid, t.tabWe])
    // Zu, solange nichts abweicht.
    expect(queryAllByRole('switch')).toHaveLength(0)
    for (const knopf of getAllByRole('button', { name: t.verlegen })) fireEvent.click(knopf)
    const namen = getAllByRole('switch').map((el) => el.getAttribute('aria-label'))
    expect(namen).toEqual([t.tabMid, t.tabWe])
  })

  it('eine Zusammenkunft, die schon abweicht, steht offen da', () => {
    const verlegt = reducer({ ...basis(), screen: 'planen', tab: 'edit' }, { type: 'setAbweichung', tab: 'we', patch: { cancelled: true } })
    const { getAllByRole, container } = render(
      <Buehne state={verlegt}>
        <WochePanel />
      </Buehne>,
    )
    expect(getAllByRole('switch').map((el) => el.getAttribute('aria-label'))).toEqual([t.tabWe])
    // Ausgefallen: der Termin steht durchgestrichen da.
    expect(container.querySelectorAll('.einrichten-wann s')).toHaveLength(1)
  })

  it('„Programmpunkte bearbeiten" öffnet das Programm der Woche', () => {
    const { getByRole } = render(
      <Buehne state={basis()}>
        <WochePanel />
      </Buehne>,
    )
    fireEvent.click(getByRole('button', { name: new RegExp(t.programmpunkteBearbeiten) }))
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(t.programmTitel)
  })

  it('der Kreisaufseher-Schalter steht **nicht** mehr bei einer Zusammenkunft', () => {
    // Genau der Befund, aus dem T64 entstand.
    const { queryByLabelText } = render(
      <Buehne state={basis()}>
        <WochePanel />
      </Buehne>,
    )
    expect(queryByLabelText(t.coWoche)).toBeNull()
  })

  it('zeigt die Termin-Felder erst zum passenden Anlass', () => {
    const ohne = basis()
    const { container, rerender } = render(
      <Buehne state={ohne}>
        <WochePanel />
      </Buehne>,
    )
    expect(datumsfeld(container, t.von)).toBeUndefined()
    expect(datumsfeld(container, t.s89Datum)).toBeUndefined()

    const mit = reducer(ohne, { type: 'setAnlass', art: 'kongress' })
    rerender(
      <Buehne state={mit}>
        <WochePanel />
      </Buehne>,
    )
    expect(anlassArt(mit.weeks[0])).toBe('kongress')
    expect(datumsfeld(container, t.von)).toBeDefined()
    expect(datumsfeld(container, t.bis)).toBeDefined()
  })
})

/**
 * **Der Reiter gilt nur im Planen — und wohin er fällt, sagt der Kalender.**
 *
 * Zwei Regeln greifen hier hintereinander: `navigate` setzt einen Reiter
 * zurück, den es am Ziel nicht gibt, und danach zieht
 * `zurNaechstenZusammenkunft` ihn auf die **nächste** Zusammenkunft. Bis zum
 * 10.9.2026 stand hier nur `toBe('mid')` — richtig an einem Montag, falsch ab
 * Mitte der Woche, wenn die nächste Zusammenkunft die am Wochenende ist. Der
 * Test lief also nicht wegen der Regel grün, sondern wegen des Wochentags
 * (dieselbe Uhr-Falle wie in `reducer.test.ts`).
 *
 * Deshalb jetzt dreigeteilt: die **kalenderunabhängige** Regel („Bearbeiten
 * bleibt nie stehen"), und je ein Fall für die beiden Richtungen, in die der
 * Reiter danach fällt.
 */
describe('Der Reiter gilt nur im Planen', () => {
  /** Reiter nach einem Wechsel — von einem festen Tag im September aus gesehen. */
  const nachWechsel = (tab: 'edit' | 'fs', ziel: Screen, tag: number): string => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, tag, 10))
    try {
      const stand = { ...basis(), screen: 'planen' as const, tab }
      return reducer(stand, { type: 'navigate', screen: ziel }).tab
    } finally {
      vi.useRealTimers()
    }
  }
  const nachProgramm = (tab: 'edit' | 'fs', tag: number): string =>
    nachWechsel(tab, 'programm', tag)

  it('„Bearbeiten" bleibt an keinem Tag der Woche stehen', () => {
    // Das Programm ist für alle nur lesend — dort gibt es nichts zu bearbeiten.
    // Die Regel selbst, ohne Rücksicht darauf, welcher Tag gerade ist.
    for (let tag = 7; tag <= 13; tag++) {
      expect(nachProgramm('edit', tag), `9/${tag}`).not.toBe('edit')
    }
  })

  it('vor der Zusammenkunft fällt er auf die unter der Woche', () => {
    expect(nachProgramm('edit', 7)).toBe('mid') // Montag, der Dienstag steht bevor
  })

  it('nach ihr auf die am Wochenende — er folgt der nächsten Zusammenkunft', () => {
    expect(nachProgramm('edit', 10)).toBe('we') // Donnerstag, der Dienstag ist herum
  })

  /*
    **Wo die Rücksetzung überhaupt entscheidet.**

    Beim Wechsel ins Programm ist sie nicht messbar: `navigate` setzt zwar
    auf `mid`, doch gleich danach zieht `zurNaechstenZusammenkunft` den
    Reiter ohnehin auf eine Zusammenkunft — nimmt man die Rücksetzung
    heraus, bleiben alle Prüfungen oben trotzdem grün (nachgemessen am
    10.9.2026). Sichtbar wird sie erst auf einem Bildschirm, der **keine**
    Zusammenkunft zeigt: dort greift kein Nachrücken mehr, und ein Reiter,
    den es nicht gibt, bliebe stehen.
  */
  it('auf einem Bildschirm ohne Zusammenkunft fällt er auf die unter der Woche', () => {
    for (const ziel of ['einstellungen', 'personen', 'profil'] as const) {
      expect(nachWechsel('edit', ziel, 7), ziel).toBe('mid')
      // „Treffpunkte" gibt es in Programm und Planen — sonst nirgends.
      expect(nachWechsel('fs', ziel, 7), ziel).toBe('mid')
    }
  })

  it('der Treffpunkt-Reiter überlebt den Wechsel ins Programm dagegen', () => {
    // Gegenprobe zur Regel: „nicht überall erlaubt" heißt nicht „nirgends".
    // Und er bleibt auch vom Nachrücken der Zusammenkunft unberührt: wer die
    // Treffpunkte ansieht, meint sie und keine Zusammenkunft.
    expect(nachProgramm('fs', 7)).toBe('fs')
    expect(nachProgramm('fs', 10)).toBe('fs')
  })
})

/**
 * **Den Termin des Anlasses eintragen.**
 *
 * Die Prüfung oben hält fest, dass die Felder zum passenden Anlass erscheinen.
 * Was sie schreiben, stand nirgends — und daran hängt mehr als eine Anzeige:
 * Aus dem Gedächtnismahl-Datum leitet die App ab, **an wessen Stelle der Abend
 * tritt** (`anlass.ts`, geprüft in `anlass.test.ts`). Kommt das Datum nicht an,
 * steht der Abend nirgends, und der Plan zeigt ein Programm, das nicht
 * stattfindet.
 *
 * Beim Kongress ist es ein **Zeitraum**: ein Kreiskongress dauert einen Tag,
 * ein Regionalkongress drei. „Bis" übernimmt beim Eintragen von „Von" denselben
 * Wert — dieselbe Regel wie bei den Abwesenheiten, nicht eine zweite erfundene.
 */
describe('Der Termin des Anlasses', () => {
  /** Zustand mit gesetztem Anlass — über den echten Reducer, nicht von Hand. */
  const mitAnlass = (art: 'mem' | 'kongress'): AppState =>
    reducer(basis(), { type: 'setAnlass', art })

  function zeige(state: AppState) {
    const gesendet: Array<{ type: string } & Record<string, unknown>> = []
    function Bahn() {
      const store = useStaticStore(state)
      return (
        <AppDispatchContext.Provider value={(a) => gesendet.push(a as never)}>
          <AppStoreContext.Provider value={store}>
            <AppStateContext.Provider value={state}>
              <WochePanel />
            </AppStateContext.Provider>
          </AppStoreContext.Provider>
        </AppDispatchContext.Provider>
      )
    }
    return { gesendet, ...render(<Bahn />) }
  }

  /** Im Datumswähler mit der Beschriftung `label` einen Tag anklicken. */
  const waehle = (c: HTMLElement, label: string, tag: string) => {
    const feld = datumsfeld(c, label)!
    fireEvent.click(feld)
    const knopf = [...feld.closest('.dp')!.querySelectorAll<HTMLButtonElement>('.dp-day')]
      .filter((b) => !b.className.includes('dp-day--muted'))
      .find((b) => b.textContent === tag)!
    fireEvent.click(knopf)
  }

  const termine = (g: Array<{ type: string } & Record<string, unknown>>) =>
    g.filter((a) => a.type === 'setAnlassTermin').map((a) => a.patch)

  it('das Gedächtnismahl trägt ein Datum — einen Tag dieser Woche', () => {
    const { container, gesendet } = zeige(mitAnlass('mem'))
    waehle(container, t.s89Datum, '10')
    expect(termine(gesendet)).toEqual([{ von: '2026-09-10' }])
    // Der Abend steht in dieser Woche; andere Tage sind gesperrt.
    fireEvent.click(datumsfeld(container, t.s89Datum)!)
    const tage = [...container.querySelectorAll<HTMLButtonElement>('.dp-day:not(.dp-day--muted)')]
    expect(tage.filter((b) => !b.disabled).map((b) => b.textContent)).toEqual(['7', '8', '9', '10', '11', '12', '13'])
  })

  it('und eine Uhrzeit — es ist ein Abend nach Sonnenuntergang', () => {
    const { container, gesendet } = zeige(mitAnlass('mem'))
    fireEvent.change(container.querySelector('.sonder-time')!, { target: { value: '19:30' } })
    expect(termine(gesendet)).toContainEqual({ zeit: '19:30' })
  })

  it('Gedächtnismahl und Kongress haben einen Ort — ein Leerzeichen beim Tippen bleibt stehen', () => {
    for (const art of ['mem', 'kongress'] as const) {
      const { container, gesendet, getByLabelText } = zeige(mitAnlass(art))
      const feld = getByLabelText(t.ortLbl) as HTMLInputElement
      fireEvent.change(feld, { target: { value: 'Halle ' } })
      expect(termine(gesendet)).toEqual([{ ort: 'Halle ' }])
      expect(feld.value).toBe('Halle ')
      expect(container.querySelectorAll('.einrichten-karte > .sonder-feld--grund')).toHaveLength(1)
      cleanup()
    }
    // Der Besuch des Kreisaufsehers ist im eigenen Saal.
    const co = zeige(reducer(basis(), { type: 'setAnlass', art: 'co' }))
    expect(co.container.querySelector('.einrichten-karte > .sonder-feld--grund')).toBeNull()
  })

  it('der Kongress trägt Von und Bis — er dauert einen bis drei Tage', () => {
    const { container, gesendet } = zeige(mitAnlass('kongress'))
    waehle(container, t.von, '10')
    waehle(container, t.bis, '12')
    const felder = termine(gesendet) as Array<Record<string, string>>
    expect(felder.some((p) => 'von' in p)).toBe(true)
    expect(felder.some((p) => 'bis' in p)).toBe(true)
  })

  it('„Bis" kann nicht vor „Von" liegen — die früheren Tage sind gesperrt', () => {
    const state = reducer(mitAnlass('kongress'), {
      type: 'setAnlassTermin', patch: { von: '2026-09-10' },
    })
    const { container } = zeige(state)
    const bis = datumsfeld(container, t.bis)!
    fireEvent.click(bis)
    const tage = [...bis.closest('.dp')!.querySelectorAll<HTMLButtonElement>('.dp-day')]
      .filter((b) => !b.className.includes('dp-day--muted'))
    expect(tage.find((b) => b.textContent === '9')?.disabled).toBe(true)
    expect(tage.find((b) => b.textContent === '10')?.disabled).toBe(false)
  })

  it('ein eingetragener Termin steht in den Feldern', () => {
    const state = reducer(mitAnlass('mem'), {
      type: 'setAnlassTermin', patch: { von: '2026-09-10', zeit: '19:30' },
    })
    const { container } = zeige(state)
    const feld = datumsfeld(container, t.s89Datum)!
    expect(feld.textContent).toContain(zahlBinden('10. Sept. 2026'))
    expect(container.querySelector<HTMLInputElement>('.sonder-time')?.value).toBe('19:30')
  })

  /*
   * **Der Abend selbst** (T243): Was er braucht, legt der Planer hier fest —
   * die Hilfsdienste der anderen Tage stehen nicht zur Wahl.
   */
  describe('Was der Abend des Gedächtnismahls braucht', () => {
    const abend = () => reducer(mitAnlass('mem'), { type: 'setAnlassTermin', patch: { von: '2026-09-10' } })
    const karte = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.einrichten-karte')].find((k) => k.querySelector('h2')?.textContent === t.memWoche)
    const pillen = (c: HTMLElement) => [...c.querySelectorAll<HTMLButtonElement>('.plus-pillen button')]

    it('erst mit dem Datum gibt es die Karte — und statt der Programmpunkte der verdrängten Zusammenkunft', () => {
      expect(karte(zeige(mitAnlass('mem')).container)).toBeUndefined()
      cleanup()
      const { container, queryByRole } = zeige(abend())
      expect(karte(container)).toBeDefined()
      expect(queryByRole('button', { name: new RegExp(t.programmpunkteBearbeiten) })).toBeNull()
    })

    it('ein üblicher Dienst mit einem Tipp, ein eigener getippt — die Hilfsdienste der anderen Tage fehlen', () => {
      const { container, gesendet, getByLabelText } = zeige(abend())
      // Alphabetisch, wie jede Liste der Hilfsdienste.
      expect(pillen(container).map((b) => b.textContent)).toEqual(['Garderobe', 'Parkplatz', 'Ton / Video', 'Türordner'])
      fireEvent.click(pillen(container).at(-1)!)
      const feld = getByLabelText(t.mahlDienstPh)
      fireEvent.change(feld, { target: { value: 'Seiteneingang' } })
      fireEvent.submit(feld)
      // Leer abgeschickt legt nichts an.
      fireEvent.submit(feld)
      expect(gesendet).toEqual([
        { type: 'mahlDienstHinzu', titel: 'Türordner' },
        { type: 'mahlDienstHinzu', titel: 'Seiteneingang' },
      ])
    })

    it('ein angelegter Dienst steht mit seiner Zahl da und wird nicht mehr vorgeschlagen; Löschen fragt nach', () => {
      const state = reducer(abend(), { type: 'mahlDienstHinzu', titel: 'Türordner' })
      const { container, gesendet, getByRole } = zeige(state)
      expect(pillen(container).map((b) => b.textContent)).not.toContain('Türordner')
      const zahl = getByRole('group', { name: 'Türordner' })
      expect(zahl.textContent).toContain('1')
      fireEvent.click(zahl.querySelector<HTMLButtonElement>(`[aria-label="${t.a11yIncrease}"]`)!)
      const weg = getByRole('button', { name: `Türordner: ${t.a11yRemove}` })
      fireEvent.click(weg)
      expect(gesendet.map((a) => a.type)).toEqual(['mahlPlaetze'])
      bestaetigen(weg)
      expect(gesendet.map((a) => a.type)).toEqual(['mahlPlaetze', 'mahlDienstWeg'])
    })

    it('die Zeile des Abends lässt sich nicht verlegen — sein Tag steht beim Anlass', () => {
      const { container, getAllByRole } = zeige(abend())
      const zeilen = [...container.querySelectorAll('.einrichten-zusammenkunft')]
      expect(zeilen.map((z) => z.querySelector('.klein-text')?.textContent)).toEqual([t.memWoche, t.tabWe])
      expect(getAllByRole('button', { name: t.verlegen })).toHaveLength(1)
    })
  })

  it('der Anlass selbst wird über die Auswahl gesetzt und wieder aufgehoben', () => {
    const option = (c: HTMLElement, titel: string) =>
      [...c.querySelectorAll<HTMLButtonElement>('.anlass-liste [role="radio"]')].find(
        (o) => o.querySelector('.option-titel')?.textContent === titel,
      )!
    const { container, gesendet } = zeige(basis())
    fireEvent.click(option(container, t.kongress))
    expect(gesendet).toContainEqual({ type: 'setAnlass', art: 'kongress' })
    cleanup()
    const zweiter = zeige(mitAnlass('kongress'))
    expect(option(zweiter.container, t.kongress).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(option(zweiter.container, t.anlassNormal))
    expect(zweiter.gesendet).toContainEqual({ type: 'setAnlass', art: null })
  })

  it('ohne geladene Woche steht gar nichts da', () => {
    const { container } = zeige({ ...basis(), weeks: [] })
    expect(container.querySelector('.anlass-liste')).toBeNull()
  })
})
