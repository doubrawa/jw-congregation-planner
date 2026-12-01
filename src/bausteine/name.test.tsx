/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { AppDispatchContext, AppStateContext, AppStoreContext, type AppState, useStaticStore } from '../app/context'
import { demoZustand, entwicklerStart } from '../../tests/testdaten/demo-start'
import { AufgabenScreen } from '../aufgaben/AufgabenScreen'
import { FreiePlaetzeScreen } from '../aufgaben/FreiePlaetzeScreen'
import { displayName } from '../data/helpers'
import type { MeetingTab } from '../data/types'
import { GruppenInhalt } from '../einstellungen/GruppenInhalt'
import { WerPlantKarte } from '../einstellungen/WerPlantKarte'
import { anzeigeSpracheSetzen } from '../i18n/anzeige-ziffern'
import { dict } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { PlanenScreen } from '../planen/PlanenScreen'
import { PlatzZeile } from '../planen/PlatzZeile'
import { PersonZeile } from '../programm/PersonZeile'
import { ProgrammScreen } from '../programm/ProgrammScreen'
import { MitWem } from '../trolleys/MitWem'
import { NamenSatz, SatzMitNamen } from './Name'

/**
 * **Namen in der Namensfarbe, Plätze mit Pfeil** (T225).
 *
 * Der Betreiber am 30.11.2026: Das Programm sah aus „wie eine Wand von Text" —
 * Titel und Namen in derselben Schrift —, und beim Planen war nicht zu sehen,
 * dass ein Tipp auf den Namen das Zuteilen öffnet. Seither steht jeder Name,
 * der sagt, wer etwas macht, in einem eigenen Element `.name` (Farbe
 * `--name`), auch mitten im Satz; und jeder Platz beim Planen trägt den Pfeil
 * „weiter" wie jede andere Zeile, die etwas öffnet.
 *
 * Verteidigt wird beides in beide Richtungen: Wo ein Name steht, ist er
 * ausgezeichnet — und wo statt eines Namens „— offen —", „Zuteilen" oder „Du"
 * steht, nicht. Sonst sähe ein offener Platz aus wie ein besetzter, und „Du"
 * ginge zwischen den Namen unter. Die Probe über ganze Ansichten fängt eine
 * neue Stelle, die den Namen ohne `Name` zeigt.
 */

const t = dict('de')
const dispatch = vi.fn()

afterEach(() => {
  cleanup()
  anzeigeSpracheSetzen('de')
})

function zeige(knoten: ReactNode, over: Partial<AppState> = {}) {
  const state: AppState = { ...demoZustand(), lang: 'de', dataStatus: 'ready', congregationId: 'c1', userId: 'u1', ...over }
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>{knoten}</AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  return { state, ...render(<Buehne />) }
}

/** Die Namen in `.name`, in ihrer Reihenfolge. */
const ausgezeichnet = (wurzel: ParentNode): string[] => [...wurzel.querySelectorAll('.name')].map((e) => e.textContent ?? '')

/**
 * **Die Probe über eine ganze Ansicht:** jeder Name einer Person, der im Bild
 * steht und nicht in `.name` — außer, wo er nur für den Druck (`.nur-druck`)
 * oder nur für Vorleseprogramme (`.sr-only`) da ist. Die Nachbarwochen des
 * Streifens (`inert`) zeigen dasselbe noch einmal und zählen nicht.
 */
function namenOhneFarbe(wurzel: HTMLElement, namen: readonly string[]): string[] {
  const fehlt: string[] = []
  const gang = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT)
  for (let knoten = gang.nextNode(); knoten; knoten = gang.nextNode()) {
    const el = knoten.parentElement
    if (!el || el.closest('.nur-druck, .sr-only, [inert]')) continue
    const text = knoten.textContent ?? ''
    for (const name of namen) if (text.includes(name) && !el.closest('.name')) fehlt.push(`${name} in „${text.trim()}"`)
  }
  return fehlt
}

/** Was in der aktuellen Woche steht — ohne die Nachbarn des Streifens. */
const sichtbar = (wurzel: HTMLElement, sel: string): Element[] => [...wurzel.querySelectorAll(sel)].filter((e) => !e.closest('[inert]'))

describe('Ein Name mitten im Satz (SatzMitNamen)', () => {
  it('zeichnet den Namen aus; der Satz drumherum bleibt, wie fill ihn schreibt', () => {
    const { container } = zeige(
      <p>
        <SatzMitNamen vorlage={t.tauschAngefragtBei} werte={{ name: 'Jonas Berger' }} />
      </p>,
    )
    const p = container.querySelector('p')!
    expect(p.textContent).toBe(fill(t.tauschAngefragtBei, { name: 'Jonas Berger' }))
    expect(ausgezeichnet(p)).toEqual(['Jonas Berger'])
  })

  it('übrige Platzhalter bleiben Text — mit den Zahlen in den Ziffern der Sprache, wie bei fill', () => {
    const werte = { name: 'Bernd Klein', n: 2, tab: 'Wochenende' }
    for (const sprache of ['de', 'fa']) {
      anzeigeSpracheSetzen(sprache)
      const { container } = zeige(
        <p>
          <SatzMitNamen vorlage={t.konfliktDouble} werte={werte} />
        </p>,
      )
      const p = container.querySelector('p')!
      expect(p.textContent).toBe(fill(t.konfliktDouble, werte))
      expect(ausgezeichnet(p)).toEqual(['Bernd Klein'])
      // Positivkontrolle: Die Zahl lief wirklich durch `fill` (persisch ۲, sonst 2).
      expect(p.textContent).toContain(sprache === 'fa' ? '۲' : '2')
      cleanup()
    }
  })

  it('zwei Namen in einem Satz (Partner-Konflikt) — beide ausgezeichnet, in ihrer Reihenfolge', () => {
    const werte = { name: 'Lena Hoffmann', zu: 'Jonas Berger', tab: 'Zusammenkunft unter der Woche' }
    const { container } = zeige(
      <p>
        <SatzMitNamen vorlage={t.konfliktPartner} werte={werte} />
      </p>,
    )
    const p = container.querySelector('p')!
    expect(p.textContent).toBe(fill(t.konfliktPartner, werte))
    expect(ausgezeichnet(p)).toEqual(['Lena Hoffmann', 'Jonas Berger'])
  })

  it('ein Satz ohne Namen bleibt ohne Auszeichnung', () => {
    const { container } = zeige(
      <p>
        <SatzMitNamen vorlage={t.offeneZut} werte={{ n: 3 }} />
      </p>,
    )
    expect(container.querySelector('p')!.textContent).toBe(fill(t.offeneZut, { n: 3 }))
    expect(container.querySelector('.name')).toBeNull()
  })
})

describe('Mehrere Namen als ein Satz (NamenSatz)', () => {
  it('die Namen ausgezeichnet, Komma und „und" nicht', () => {
    const { container } = zeige(
      <p>
        <NamenSatz namen={['Anna Test', 'Carl Test', 'Dora Test']} lang="de" />
      </p>,
    )
    const p = container.querySelector('p')!
    expect(p.textContent).toBe('Anna Test, Carl Test und Dora Test')
    expect(ausgezeichnet(p)).toEqual(['Anna Test', 'Carl Test', 'Dora Test'])
  })

  it('mit der Verbindung der Sprache — im Arabischen „و", und die bleibt außerhalb der Namen', () => {
    const { container } = zeige(
      <p>
        <NamenSatz namen={['Anna Test', 'Carl Test', 'Dora Test']} lang="ar" />
      </p>,
    )
    const p = container.querySelector('p')!
    expect(p.textContent).toContain('و')
    expect(ausgezeichnet(p)).toEqual(['Anna Test', 'Carl Test', 'Dora Test'])
  })

  it('ein einzelner Name steht allein, ohne Verbindung', () => {
    const { container } = zeige(
      <p>
        <NamenSatz namen={['Anna Test']} lang="de" />
      </p>,
    )
    expect(container.querySelector('p')!.textContent).toBe('Anna Test')
    expect(ausgezeichnet(container)).toEqual(['Anna Test'])
  })
})

describe('Eine Person an einem Platz (Programm, Treffpunkte)', () => {
  it('der Name in der Namensfarbe, die Rolle nicht', () => {
    const { container } = zeige(<PersonZeile name="Manfred Albrecht" rolle="Vorsitz" du={false} />)
    expect(ausgezeichnet(container)).toEqual(['Manfred Albrecht'])
    expect(container.querySelector('.prog-role .name, .name .prog-role')).toBeNull()
  })

  it('ein offener Platz und das Schlussgebet vor Ort tragen keinen Namen — und keine Namensfarbe', () => {
    const { container } = zeige(
      <>
        <PersonZeile name="" du={false} />
        <PersonZeile name="" du={false} leer={t.schlussgebetVorOrt} />
      </>,
    )
    // Positivkontrolle: Die beiden Zeilen stehen wirklich da.
    expect(container.textContent).toContain(t.offenDash)
    expect(container.textContent).toContain(t.schlussgebetVorOrt)
    expect(container.querySelector('.name')).toBeNull()
  })

  it('am eigenen Platz steht „Du" — der Name dahinter gehört dem Druck und bleibt schwarz', () => {
    const { container } = zeige(<PersonZeile name="Simon Krüger" du />)
    expect(container.querySelector('.prog-du')?.textContent).toBe(t.chipDu)
    expect(container.querySelector('.nur-druck')?.textContent).toBe('Simon Krüger')
    expect(container.querySelector('.name')).toBeNull()
  })
})

describe('Ein Platz beim Planen', () => {
  const LAGEN = ['voll', 'wartet', 'problem', 'offen'] as const

  it.each(LAGEN)('trägt am Ende den Pfeil, der sagt: Ein Tipp öffnet das Zuteilen (%s)', (lage) => {
    const { container } = zeige(<PlatzZeile name={lage === 'offen' ? '' : 'Simon Krüger'} rolle="Schüler" lage={lage} onClick={vi.fn()} />)
    const platz = container.querySelector('button.platz')!
    expect(platz.querySelectorAll('svg.zeichen')).toHaveLength(1)
    const pfeil = platz.querySelector('svg.zeichen')!
    // Am Ende der Zeile, und nichts für Vorleseprogramme — dort sagt es der Knopf.
    expect(platz.lastElementChild).toBe(pfeil)
    expect(pfeil.getAttribute('aria-hidden')).toBe('true')
  })

  it('der Name in der Namensfarbe — „Zuteilen" und „vor Ort" nicht', () => {
    const { container } = zeige(
      <>
        <PlatzZeile name="Simon Krüger" lage="wartet" onClick={vi.fn()} />
        <PlatzZeile name="" lage="offen" onClick={vi.fn()} />
        <PlatzZeile name="" lage="offen" leer={t.schlussgebetVorOrt} onClick={vi.fn()} />
      </>,
    )
    const plaetze = [...container.querySelectorAll('button.platz')]
    expect(plaetze).toHaveLength(3)
    const [besetzt, offen, vorOrt] = plaetze as [Element, Element, Element]
    expect(ausgezeichnet(besetzt)).toEqual(['Simon Krüger'])
    expect(offen.textContent).toContain(t.spurZuteilen)
    expect(offen.querySelector('.name')).toBeNull()
    expect(vorOrt.textContent).toContain(t.schlussgebetVorOrt)
    expect(vorOrt.querySelector('.name')).toBeNull()
  })
})

describe('Trolley-Termin: mit wem', () => {
  it('„mit Jonas Berger" — der Name ausgezeichnet', () => {
    const { container, state } = zeige(<MitWem termin={{ pid: 'p9', partner: 'p6' }} ich="p9" />)
    expect(container.textContent).toBe(fill(t.trolleyMit, { name: displayName(state.persons.find((p) => p.id === 'p6')!) }))
    expect(ausgezeichnet(container)).toEqual(['Jonas Berger'])
  })

  it('allein: „Partner gesucht" — kein Name, keine Namensfarbe', () => {
    const { container } = zeige(<MitWem termin={{ pid: 'p9', partner: null }} ich="p9" />)
    expect(container.textContent).toBe(t.trolleyPartnerGesucht)
    expect(container.querySelector('.name')).toBeNull()
  })
})

describe('Ganze Ansichten: jeder Name in der Namensfarbe', () => {
  it('die Probe meldet einen Namen ohne Farbe (Positivkontrolle der Probe)', () => {
    const { container } = zeige(<p>Bisher: Jonas Berger</p>)
    expect(namenOhneFarbe(container, ['Jonas Berger'])).toEqual(['Jonas Berger in „Bisher: Jonas Berger"'])
  })

  it.each(['mid', 'we', 'fs'] as const satisfies readonly MeetingTab[])('Zusammenkünfte und Treffpunkte (%s) — als Verkündiger mit eigener Aufgabe', (tab) => {
    const { container, state } = zeige(<ProgrammScreen />, { screen: 'programm', tab, week: 0, personId: 'p9', admin: false })
    expect(namenOhneFarbe(container, state.persons.map(displayName))).toEqual([])
    // Positivkontrolle: Die Probe hatte Namen vor sich.
    expect(sichtbar(container, '.name').length).toBeGreaterThan(2)
    expect(sichtbar(container, '.prog-dienst-offen .name, .prog-person.is-offen .name')).toEqual([])
  })

  it('Planen — jeder Platz mit Pfeil, jeder Name ausgezeichnet, offene Plätze nicht', () => {
    const { container, state } = zeige(<PlanenScreen />, { screen: 'planen', tab: 'mid', week: 0, personId: 'p6', admin: true })
    expect(namenOhneFarbe(container, state.persons.map(displayName))).toEqual([])
    const plaetze = sichtbar(container, 'button.platz')
    expect(plaetze.length).toBeGreaterThan(10)
    for (const platz of plaetze) expect(platz.querySelectorAll('svg.zeichen')).toHaveLength(1)
    const offen = sichtbar(container, 'button.platz.is-offen')
    // Positivkontrolle: Die Demo-Woche hat offene Hilfsdienste.
    expect(offen.length).toBeGreaterThan(0)
    for (const platz of offen) expect(platz.querySelector('.name')).toBeNull()
  })

  /**
   * Die übrigen Ansichten mit Namen — im Zustand der Entwicklerseite
   * (`entwicklerStart`: Trolleys, Weitere Pläne, Gruppenbesuche, abgeleitete
   * Aufgaben) und mit ihrer Uhr, Montag, 7. September 2026: Mit der echten
   * Uhr läge alles davon in der Vergangenheit und wäre gar nicht zu sehen.
   */
  describe('mit der Uhr der Entwicklerseite', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
    })
    afterEach(() => vi.useRealTimers())

    /** Rendert, prüft die Namen und zählt, wie viele ausgezeichnet sind — die Positivkontrolle. */
    function probe(knoten: ReactNode, hash: string, wurzel?: () => HTMLElement): { container: HTMLElement; namen: number } {
      const zustand = entwicklerStart(hash)
      const { container } = zeige(knoten, zustand)
      const feld = wurzel?.() ?? container
      expect(namenOhneFarbe(feld, zustand.persons.map(displayName))).toEqual([])
      return { container, namen: sichtbar(feld, '.name').length }
    }

    it.each([
      ['Meine Aufgaben („mit Jonas Berger")', AufgabenScreen, '#s=aufgaben&pl=0&me=p9'],
      ['Freie Plätze („für Bernd Klein")', FreiePlaetzeScreen, '#s=freie&pl=0&me=p7'],
      ['Trolleys (Raster, deine Termine, Partner gesucht)', ProgrammScreen, '#s=programm&tab=fs&fb=trolleys&pl=0&me=p9'],
      ['Gruppenbesuche („… leitet dann euren Treffpunkt")', ProgrammScreen, '#s=programm&tab=fs&fb=gruppenbesuche&pl=0&me=p9'],
      ['Zusagen der Woche', PlanenScreen, '#s=planen&tab=zusagen&me=p6'],
    ])('%s', (_, Ansicht, hash) => {
      expect(probe(<Ansicht />, hash).namen).toBeGreaterThan(0)
    })

    it('Weitere Pläne — wer dran ist, in der Namensfarbe (hier Gruppen), „— offen —" nicht', () => {
      const { container, namen } = probe(<ProgrammScreen />, '#s=programm&tab=wp&pl=0&me=p9')
      const wer = sichtbar(container, '.wp-liste-wer')
      expect(wer.length).toBeGreaterThan(0)
      expect(namen).toBe(wer.filter((w) => w.textContent !== t.offenDash).length)
      for (const w of wer) expect(Boolean(w.querySelector('.name'))).toBe(w.textContent !== t.offenDash)
    })

    it('Plan senden — wer eine Mitteilung bekommt, steht im Blatt in der Namensfarbe', () => {
      // Das Blatt fragt nach dem Schreibtisch; happy-dom kennt matchMedia nicht — hier: Handy.
      window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
      // Ohne Versand-Tagebuch bekommt jeder Eingeteilte eine Mitteilung; in der Demo ist sonst alles versandt.
      const zustand = { ...entwicklerStart('#s=planen&tab=mid&me=p6'), sentLog: {} }
      zeige(<PlanenScreen />, zustand)
      const senden = sichtbar(document.body, 'button.aktion-haupt').find((k) => k.textContent?.startsWith(t.planSenden))
      fireEvent.click(senden!)
      const namen = sichtbar(document.body, '.senden-name')
      // Positivkontrolle: Das Blatt ist offen und nennt Empfänger.
      expect(namen.length).toBeGreaterThan(0)
      for (const n of namen) expect(n.querySelector('.name')?.textContent).toBe(n.textContent)
      expect(namenOhneFarbe(document.body, zustand.persons.map(displayName))).toEqual([])
      delete (window as { matchMedia?: unknown }).matchMedia
    })

    it('Einstellungen — „Wer plant" und Aufseher und Gehilfe der Gruppen, am Handy wie in der Tabelle', () => {
      const { namen } = probe(
        <>
          <WerPlantKarte />
          <GruppenInhalt />
          <GruppenInhalt tabelle />
        </>,
        '#s=einstellungen&me=p6',
      )
      expect(namen).toBeGreaterThan(4)
    })
  })
})
