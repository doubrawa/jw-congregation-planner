/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { bestaetigen } from '../../tests/zwei-tipps'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { syncAuxSlots } from '../data/aux-class'
import { emptyQualifications } from '../data/helpers'
import { LOAD_WEEKS } from '../data/auslastung'
import { ROLE_GUEST_SPEAKER, ROLE_OWN_SPEAKER } from '../data/helpers'
import { bibelbuecherLaden, makeTr } from '../i18n/translate'
import { dict, loadOverlay } from '../i18n/ui'
import { fill } from '../i18n/useT'
import type {
  Absence,
  FsInstance,
  Group,
  PartItem,
  Person,
  Qualifications,
  Service,
  SlotSelection,
  Week,
} from '../data/types'
import { AssignSheet } from './AssignSheet'
import { punktKey } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { privSetzen } from '../data/helpers'
import { wochenHer } from '../i18n/relative-time'
import { zahlBinden } from '../i18n/zahl-binden'

/**
 * **Das Zuteilungs-Sheet — der Ort, an dem der Planer wirklich arbeitet.**
 *
 * Die Auswahlregeln stecken in `kandidaten.ts` und sind dort geprüft, die
 * Rangfolge in `rangfolge.test.ts`. Was hier geprüft wird, ist das Verhalten
 * des Blattes selbst, und das trägt eigene fachliche Entscheidungen:
 *
 * - Der **Redner-Platz** ist zweierlei zugleich (T29). Es gibt keinen
 *   Umschalter: der Freitext macht ihn auswärtig, ein Tipp auf eine Person
 *   macht ihn zum eigenen Redner. Beide Wege müssen in den jeweils anderen
 *   Zustand zurückführen, sonst ist ein Platz einmal gesetzt für immer falsch.
 * - **Abwesende** stehen in der Liste, sind aber nicht wählbar. Sie zu
 *   entfernen wäre falsch (der Planer will sehen, wen es gäbe), sie wählbar zu
 *   lassen auch.
 * - Ein **Gruppen-Slot ohne Gruppen** blieb wortlos leer, während die
 *   Auto-Zuteilung „Gruppe 1…3" eintrug.
 * - Jede Zeile sagt, **was für oder gegen die Person spricht** (T121,
 *   `GZuteilen`): abwesend mit Zeitraum, an diesem Tag schon dran, sonst wann
 *   zuletzt im Bereich und was am anderen Tag ansteht.
 * - Die **Auslastung** zeigt, in welchen Wochen jemand dran ist (T237): jede
 *   Woche an ihrem Platz, die geplante in der Mitte. Fünf Punkte in einer
 *   Reihe las man als fünf Wochen, gezählt wurden aber Aufgaben.
 * - Und in **welcher Zusammenkunft** (T238): je Woche zwei Halte wie in der
 *   Spur. Je Woche zusammengefasst sah man nicht, ob eine Aufgabe am Dienstag
 *   oder am Sonntag lag; den Ring trägt die Zusammenkunft, die gerade
 *   besetzt wird.
 * - Die Punkte zählen, was **„Automatisch" für den Platz zählt**: Zählten sie
 *   bei der Bibellesung auch die Mikrofone, stünde der Vorschlag mit drei
 *   Punkten über jemandem mit einem.
 */

const t = dict('de')

const priv = (...keys: string[]): Qualifications => {
  const q = emptyQualifications()
  for (const k of keys) privSetzen(q, k, true)
  return q
}

const person = (id: string, fn: string, ln: string, ...q: string[]): Person => ({
  id, fn, ln, role: 'verkuendiger', female: false, priv: priv(...q), grp: null,
})

// Ältester und Dienstamtgehilfe: Den öffentlichen Vortrag kann jeder von ihnen
// halten (4.10.2026, `kandidaten.ts`). Carlo hat denselben Bereich, ist aber
// Verkündiger — er steht deshalb nicht in der Redner-Liste.
const ANTON: Person = { ...person('p-a', 'Anton', 'Alt', 'vorsitzWe', 'schulung', 'svc:mik'), role: 'aeltester' }
const BERND: Person = { ...person('p-b', 'Bernd', 'Brand', 'vorsitzWe', 'schulung', 'svc:mik'), role: 'dienstamtgehilfe' }
const CARLO = person('p-c', 'Carlo', 'Cohn', 'vorsitzWe')
const PERSONEN = [ANTON, BERND, CARLO]
const DIENSTE: Service[] = [
  { key: 'mik', name: 'Mikrofone', count: 2, groups: false },
  { key: 'rein', name: 'Reinigung', count: 1, groups: true },
]

/** Eine Woche mit Redner-Platz (Wochenende) und einem Schülerteil (Mitte). */
function woche(start: string, rednerName = '', rednerRolle = ROLE_GUEST_SPEAKER, herkunft?: string): Week {
  const schueler: PartItem = { iid: 'i73',
    num: 4, title: 'Gespräche beginnen', meta: '3 Min.', mins: 3,
    names: [{ name: '', rolle: '', bereichsKey: 'schulung' }],
  }
  return {
    range: '1.–7. September', book: '', start,
    mid: {
      date: '', end: '',
      sections: [{ label: 'UNS IM DIENST VERBESSERN', farbe: 'gold', items: [schueler] }],
      helpers: { mik: [], rein: [] },
    },
    we: {
      date: '', end: '',
      sections: [{
        label: 'ÖFFENTLICHER VORTRAG', farbe: 'petrol',
        items: [{ iid: 'i72',
          num: 1, title: 'Öffentlicher Vortrag', meta: '',
          names: [{ name: rednerName, rolle: rednerRolle, bereichsKey: 'vorsitzWe', ...(herkunft ? { herkunft } : {}) }],
        }],
      }],
      helpers: { mik: [], rein: [] },
    },
  }
}

/** Der Schülerteil der Woche (Hauptsaal, erster Platz). */
const schuelerPlatz = (w: Week) => (w.mid.sections[0]!.items[0] as PartItem).names[0]!

const SEL_REDNER = (guest = true): SlotSelection => ({
  kind: 'part', wi: 0, tab: 'we', si: 0, ii: 0, ni: 0,
  label: 'Öffentlicher Vortrag', labelRolle: 'Redner', priv: 'vorsitzWe', groups: false, guest,
})

const SEL_SCHUELER: SlotSelection = {
  kind: 'part', wi: 0, tab: 'mid', si: 0, ii: 0, ni: 0,
  label: 'Gespräche beginnen', labelRolle: '', priv: 'schulung', groups: false,
}

const SEL_HELFER: SlotSelection = {
  kind: 'helper', wi: 0, tab: 'mid', svc: 'mik', pos: 0,
  label: 'Mikrofone', priv: 'svc:mik', groups: false,
}

const SEL_GRUPPE: SlotSelection = {
  kind: 'helper', wi: 0, tab: 'mid', svc: 'rein', pos: 0,
  label: 'Reinigung', priv: 'svc:rein', groups: true,
}

function zeige(sel: SlotSelection, over: Partial<AppState> = {}) {
  const dispatch = vi.fn()
  const state: AppState = {
    ...demoZustand(),
    dataStatus: 'ready',
    congregationId: 'c1', userId: 'u1', admin: true,
    persons: PERSONEN,
    services: DIENSTE,
    groups: [],
    weeks: [woche('2026-09-07')],
    week: 0,
    fsWeeks: [[]],
    absences: [],
    confirmations: {},
    congregation: { name: 'Test', hall: 'Saal', times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
    ...over,
  }
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>
            <AssignSheet sel={sel} />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  return { dispatch, ...render(<Buehne />) }
}

const zeilen = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.zuteilen-zeile')]
/** Der Name einer Zeile, ohne den Zusatz „· Vorschlag". */
const nameVon = (r: Element) => r.querySelector('.zuteilen-name')?.childNodes[0]?.textContent ?? ''
const namen = (c: HTMLElement) => zeilen(c).map(nameVon)
const zeile = (c: HTMLElement, name: string) => zeilen(c).find((r) => nameVon(r) === name)!
const info = (r: Element) => r.querySelector('.zuteilen-info')!
const knopf = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!

beforeEach(() => {
  // Das Sheet lässt sich wegwischen; die Geste fragt zuerst nach dem Schreibtisch.
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

describe('Kopf und Schließen', () => {
  it('nennt den Abschnitt, den Punkt mit Nummer, den Tag und die Dauer', () => {
    const { container } = zeige(SEL_SCHUELER)
    expect(container.querySelector('.zuteilen-abschnitt')?.textContent).toBe('UNS IM DIENST VERBESSERN')
    expect(container.querySelector('.zuteilen-abschnitt')?.getAttribute('data-farbe')).toBe('gold')
    expect(container.querySelector('.sheet-title')?.textContent).toBe('4 Gespräche beginnen')
    // Die Woche beginnt Montag, 7.9.; die Zusammenkunft ist am Dienstag.
    expect(container.querySelector('.sheet-sub')?.textContent).toBe(zahlBinden('Dienstag, 8. September · 3 Min.'))
  })

  it('Punkt und Abschnitt tragen die Sprache des Programms, die Rolle dahinter nicht (T128)', () => {
    // Der Titel trennt (`.sheet-title`), und zwar nach `lang`: In einer
    // russischen App trennte das deutsche Programm sonst nach russischen Regeln.
    const { container } = zeige(SEL_REDNER(), { lang: 'ru', congLang: 'de' })
    const titel = container.querySelector('.sheet-title')!
    const punkt = titel.querySelector('[lang]')
    expect(punkt?.getAttribute('lang')).toBe('de')
    expect(punkt?.textContent).toBe('Öffentlicher Vortrag')
    // Die Rolle steht hinter dem Punkt, in der Sprache des Lesers.
    expect(titel.textContent).toMatch(/^1 Öffentlicher Vortrag · \S/)
    expect(container.querySelector('.zuteilen-abschnitt')?.getAttribute('lang')).toBe('de')
  })

  it('ist ein modaler Dialog — mit Punkt und Rolle als Beschriftung', () => {
    const { container } = zeige(SEL_REDNER())
    const dlg = container.querySelector('.sheet')!
    expect(dlg.getAttribute('role')).toBe('dialog')
    expect(dlg.getAttribute('aria-modal')).toBe('true')
    expect(dlg.getAttribute('aria-label')).toBe('Öffentlicher Vortrag · Redner')
  })

  it('das ✕, der Hintergrund und Escape schließen alle drei', () => {
    const { container, dispatch } = zeige(SEL_SCHUELER)
    fireEvent.click(container.querySelector(`[aria-label="${t.a11yClose}"]`)!)
    fireEvent.click(container.querySelector('.sheet-backdrop')!)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(dispatch.mock.calls.filter((c) => c[0].type === 'closeSlot')).toHaveLength(3)
  })
})

describe('Die Kandidatenliste', () => {
  it('zeigt nur, wer den Bereich hat — und sagt, wie viele das sind', () => {
    const { container } = zeige(SEL_SCHUELER)
    expect(namen(container).sort()).toEqual(['Anton Alt', 'Bernd Brand'])
    const zaehler = container.querySelector('.zuteilen-zaehler')?.textContent
    expect(zaehler).toContain(fill(t.mitBereichN, { n: 2 }))
    expect(zaehler).toContain(fill(t.aufgabenInWochen, { w: LOAD_WEEKS }))
  })

  it('wer den Platz hat, steht nur oben in der Karte — bei der Zahl des Bereichs zählt er mit', () => {
    const w = woche('2026-09-07')
    Object.assign(schuelerPlatz(w), { name: 'Bernd Brand', pid: 'p-b' })
    const { container } = zeige(SEL_SCHUELER, { weeks: [w] })
    expect(container.querySelector('.zuteilen-aktuell .zuteilen-name')?.textContent).toBe('Bernd Brand')
    expect(namen(container)).toEqual(['Anton Alt'])
    expect(container.querySelector('.zuteilen-zaehler')?.textContent).toContain(fill(t.mitBereichN, { n: 2 }))
  })

  it('wer am Hilfsdienst letzte Wahl ist, weil seine Gruppe reinigt: Die Zeile nennt den Grund zuerst', () => {
    const w = woche('2026-09-07')
    w.mid.helpers.rein = [{ name: 'Gruppe 1' }]
    const vorher = woche('2026-08-31')
    vorher.mid.helpers.mik = [{ name: 'Anton Alt', pid: 'p-a' }]
    const groups: Group[] = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-a', assistantId: null }]
    const { container } = zeige({ ...SEL_HELFER, wi: 1 } as SlotSelection, { weeks: [vorher, w], groups })
    expect(namen(container)).toEqual(['Bernd Brand', 'Anton Alt'])
    expect(info(zeile(container, 'Anton Alt')).textContent).toBe(
      `Reinigung: Gruppe 1 · ${fill(t.zuletztWann, { wann: wochenHer(1, 'de') })}`,
    )
  })

  it('oben steht der Vorschlag — der eine, den „Automatisch" nähme', () => {
    const { container } = zeige(SEL_SCHUELER)
    const markiert = zeilen(container).filter((r) => r.querySelector('.zuteilen-vorschlag'))
    expect(markiert).toEqual([zeilen(container)[0]])
    expect(markiert[0]!.querySelector('.zuteilen-vorschlag')?.textContent).toBe(` · ${t.vorschlag}`)
  })

  it('ein Tipp teilt zu — mit Person-Id, nicht nur mit dem Namen', () => {
    const { container, dispatch } = zeige(SEL_SCHUELER)
    fireEvent.click(zeile(container, 'Bernd Brand'))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: 'Bernd Brand', pid: 'p-b' })
  })

  describe('die Auslastung je Zusammenkunft (T237, T238)', () => {
    /*
     * Fünf Punkte in einer Reihe las man als fünf Wochen; gezählt wurden aber
     * die Aufgaben im Fenster (T237). Je Woche zusammengefasst sah man dann
     * nicht, ob eine Aufgabe am Dienstag oder am Sonntag lag (T238). Jetzt hat
     * jede Woche ihre Strecke — links die zwei davor, in der Mitte die
     * geplante, rechts die zwei danach — und darauf jede Zusammenkunft ihren
     * Halt, unter der Woche links, das Wochenende rechts.
     */

    /** Fünf Wochen ab dem 24. August; geplant wird die mittlere, der 7. September. */
    const fuenfWochen = () => ['2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21'].map((start) => woche(start))
    const SEL_MITTE = { ...SEL_SCHUELER, wi: 2 } as SlotSelection
    const anton = { name: 'Anton Alt', pid: 'p-a' }
    const anzeige = (c: HTMLElement, name: string) => zeile(c, name).querySelector('.zuteilen-last')!
    /**
     * Je Woche, von links nach rechts, die Aufgaben an ihren Halten:
     * [unter der Woche, Wochenende] — „aus", wo die Zusammenkunft ausfällt.
     */
    const halte = (a: Element) =>
      [...a.querySelectorAll('.zuteilen-last-woche')].map((w) =>
        [...w.querySelectorAll('.zuteilen-last-halt')].map((h) =>
          h.classList.contains('is-aus')
            ? 'aus'
            : h.classList.contains('is-voll')
              ? 1 + h.querySelectorAll('.zuteilen-last-punkt').length
              : 0,
        ),
      )
    /** Welcher der zehn Halte den Ring trägt, von links nach rechts. */
    const ring = (a: Element) => [...a.querySelectorAll('.zuteilen-last-halt')].map((h) => h.classList.contains('is-geplant'))
    const wochenMit = (a: Element, klasse: string) =>
      [...a.querySelectorAll('.zuteilen-last-woche')].map((w) => w.classList.contains(klasse))
    const LEER = [0, 0]
    const RING_MITTE_LINKS = [false, false, false, false, true, false, false, false, false, false]
    const RING_MITTE_RECHTS = [false, false, false, false, false, true, false, false, false, false]

    it('jede Aufgabe steht an ihrer Zusammenkunft, die geplante trägt den Ring — für Vorleseprogramme mit Zahl', () => {
      const weeks = fuenfWochen()
      weeks[1]!.mid.helpers.mik = [anton] // die Woche davor, unter der Woche
      weeks[3]!.mid.helpers.mik = [anton] // die Woche danach, unter der Woche …
      weeks[3]!.we.helpers.mik = [anton] // … und am Wochenende
      const { container } = zeige(SEL_MITTE, { weeks, week: 2 })
      const a = anzeige(container, 'Anton Alt')
      expect(halte(a)).toEqual([LEER, [1, 0], LEER, [1, 1], LEER])
      // Besetzt wird der Schülerteil unter der Woche: der linke Halt der mittleren Strecke.
      expect(ring(a)).toEqual(RING_MITTE_LINKS)
      // Jede Zusammenkunft hat ihren Halt, auch ohne Aufgabe — sonst sähe man nicht, dass es zehn sind.
      expect(a.querySelectorAll('.zuteilen-last-woche > .zuteilen-last-halt > .zuteilen-last-knoten')).toHaveLength(LOAD_WEEKS * 2)
      expect(a.getAttribute('role')).toBe('img')
      expect(a.getAttribute('aria-label')).toBe(fill(t.aufgabenInW, { n: 3, w: LOAD_WEEKS }))
      // Bernd hat nichts — und steht deshalb als Vorschlag vorn: dieselbe Last, nach der sortiert wird.
      expect(halte(anzeige(container, 'Bernd Brand'))).toEqual([LEER, LEER, LEER, LEER, LEER])
      expect(namen(container)[0]).toBe('Bernd Brand')
    })

    it('am Wochenende besetzt, trägt der rechte Halt den Ring — gefärbt bei dem, der dort schon dran ist', () => {
      const weeks = fuenfWochen()
      weeks[2]!.we.helpers.mik = [anton] // das erste Mikrofon hat Anton, besetzt wird das zweite
      const { container } = zeige({ ...SEL_HELFER, wi: 2, tab: 'we', pos: 1 } as SlotSelection, { weeks, week: 2 })
      const a = anzeige(container, 'Anton Alt')
      expect(ring(a)).toEqual(RING_MITTE_RECHTS)
      expect(halte(a)[2]).toEqual([0, 1])
      // Gegenprobe: Bernd ist dort frei — derselbe Ring, der Halt leer.
      const b = anzeige(container, 'Bernd Brand')
      expect(ring(b)).toEqual(RING_MITTE_RECHTS)
      expect(halte(b)[2]).toEqual(LEER)
    })

    it('Gegenprobe: eine Aufgabe drei Wochen vorher liegt außerhalb und zeigt sich nirgends', () => {
      const weeks = [woche('2026-08-17'), ...fuenfWochen()]
      weeks[0]!.mid.helpers.mik = [anton]
      const { container } = zeige({ ...SEL_SCHUELER, wi: 3 } as SlotSelection, { weeks, week: 3 })
      const a = anzeige(container, 'Anton Alt')
      expect(halte(a)).toEqual([LEER, LEER, LEER, LEER, LEER])
      expect(a.getAttribute('aria-label')).toBe(fill(t.aufgabenInW, { n: 0, w: LOAD_WEEKS }))
      // Positivkontrolle: Eine Woche später gerückt, liegt dieselbe Aufgabe ganz links.
      weeks[0]!.mid.helpers.mik = []
      weeks[1]!.mid.helpers.mik = [anton]
      cleanup()
      const zweiter = zeige({ ...SEL_SCHUELER, wi: 3 } as SlotSelection, { weeks, week: 3 })
      expect(halte(anzeige(zweiter.container, 'Anton Alt'))).toEqual([[1, 0], LEER, LEER, LEER, LEER])
    })

    it('eine Woche, die es im Bestand nicht gibt, ist als solche markiert — nicht leer wie eine Woche ohne Aufgabe', () => {
      // Geplant wird die letzte geholte Woche: Die zwei danach fehlen.
      const { container } = zeige(SEL_MITTE, { weeks: fuenfWochen().slice(0, 3), week: 2 })
      const a = anzeige(container, 'Anton Alt')
      expect(wochenMit(a, 'is-fehlt')).toEqual([false, false, false, true, true])
      expect(ring(a)).toEqual(RING_MITTE_LINKS)
      // Gegenprobe: Mit allen fünf Wochen ist keine markiert.
      cleanup()
      const voll = zeige(SEL_MITTE, { weeks: fuenfWochen(), week: 2 })
      expect(wochenMit(anzeige(voll.container, 'Anton Alt'), 'is-fehlt')).toEqual([false, false, false, false, false])
    })

    it('eine Zusammenkunft, die ausfällt, ist ein leerer Ring — ihre stehengebliebene Aufgabe zählt nicht', () => {
      const weeks = fuenfWochen()
      weeks[3]!.mid.helpers.mik = [anton]
      weeks[3] = { ...weeks[3]!, dev: { mid: { cancelled: true, reason: 'Saal belegt' } } }
      const { container } = zeige(SEL_MITTE, { weeks, week: 2 })
      const a = anzeige(container, 'Anton Alt')
      expect(halte(a)).toEqual([LEER, LEER, LEER, ['aus', 0], LEER])
      expect(a.getAttribute('aria-label')).toBe(fill(t.aufgabenInW, { n: 0, w: LOAD_WEEKS }))
      // Gegenprobe: Findet sie statt, steht Antons Aufgabe dort.
      cleanup()
      const statt = fuenfWochen()
      statt[3]!.mid.helpers.mik = [anton]
      const zweiter = zeige(SEL_MITTE, { weeks: statt, week: 2 })
      expect(halte(anzeige(zweiter.container, 'Anton Alt'))[3]).toEqual([1, 0])
    })

    it('die Punkte zählen, was „Automatisch" für den Platz zählt — bei der Bibellesung nur Programmpunkte, bei den Mikrofonen alles', () => {
      // Xaver hat drei Mikrofon-Dienste, Yorck eine Bibellesung. Programmpunkte
      // vergibt die Automatik nach den Programmpunkten allein: Für die Lesung
      // ist Xaver frei und steht vorn. Zählten seine Punkte die Dienste mit,
      // stünde der Vorschlag mit drei Punkten über einem mit einem.
      const xaver = person('p-x', 'Xaver', 'Xenos', 'bibellesung', 'svc:mik')
      const yorck = person('p-y', 'Yorck', 'Yuen', 'bibellesung', 'svc:mik')
      const lesung = (start: string, leser?: Person): Week => {
        const w = woche(start)
        const platz = { name: leser ? `${leser.fn} ${leser.ln}` : '', ...(leser ? { pid: leser.id } : {}), rolle: '', bereichsKey: 'bibellesung' }
        w.mid.sections = [{
          label: 'SCHÄTZE AUS GOTTES WORT', farbe: 'petrol',
          items: [{ iid: `i-${start}`, num: 3, title: 'Bibellesung', meta: '4 Min.', mins: 4, names: [platz] }],
        }]
        return w
      }
      const weeks = ['2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21'].map((start) => lesung(start))
      weeks[1] = lesung('2026-08-31', yorck)
      const x = { name: 'Xaver Xenos', pid: 'p-x' }
      weeks[1]!.mid.helpers.mik = [x]
      weeks[1]!.we.helpers.mik = [x]
      weeks[3]!.mid.helpers.mik = [x]
      const nur = { persons: [xaver, yorck], weeks, week: 2 }
      const SEL_LESUNG: SlotSelection = {
        kind: 'part', wi: 2, tab: 'mid', si: 0, ii: 0, ni: 0,
        label: 'Bibellesung', labelRolle: '', priv: 'bibellesung', groups: false,
      }
      const lesen = zeige(SEL_LESUNG, nur)
      expect(namen(lesen.container)).toEqual(['Xaver Xenos', 'Yorck Yuen'])
      expect(halte(anzeige(lesen.container, 'Xaver Xenos'))).toEqual([LEER, LEER, LEER, LEER, LEER])
      expect(halte(anzeige(lesen.container, 'Yorck Yuen'))).toEqual([LEER, [1, 0], LEER, LEER, LEER])
      cleanup()
      // Gegenprobe: Hilfsdienste vergibt sie nach allen Aufgaben — dann stehen Xavers Dienste da, und Yorck ist vorn.
      const mik = zeige({ ...SEL_HELFER, wi: 2 } as SlotSelection, nur)
      expect(namen(mik.container)).toEqual(['Yorck Yuen', 'Xaver Xenos'])
      expect(halte(anzeige(mik.container, 'Xaver Xenos'))).toEqual([LEER, [1, 1], LEER, [1, 0], LEER])
      expect(halte(anzeige(mik.container, 'Yorck Yuen'))).toEqual([LEER, [1, 0], LEER, LEER, LEER])
    })

    it('höchstens vier Aufgaben an einem Halt — die ganze Zahl sagt der Satz für Vorleseprogramme', () => {
      const inDieserZusammenkunft = (n: number) => {
        const weeks = fuenfWochen()
        weeks[2]!.mid.helpers.mik = Array.from({ length: n }, () => anton)
        const dienste = [{ ...DIENSTE[0]!, count: n }, DIENSTE[1]!]
        const { container } = zeige(SEL_MITTE, { weeks, week: 2, services: dienste })
        const a = anzeige(container, 'Anton Alt')
        const ergebnis = { punkte: halte(a)[2]![0], satz: a.getAttribute('aria-label') }
        cleanup()
        return ergebnis
      }
      const satz = (n: number) => fill(t.aufgabenInW, { n, w: LOAD_WEEKS })
      expect(inDieserZusammenkunft(3)).toEqual({ punkte: 3, satz: satz(3) })
      expect(inDieserZusammenkunft(4)).toEqual({ punkte: 4, satz: satz(4) })
      expect(inDieserZusammenkunft(5)).toEqual({ punkte: 4, satz: satz(5) })
      expect(inDieserZusammenkunft(10)).toEqual({ punkte: 4, satz: satz(10) })
    })
  })

  it('eine Zeile sagt, wann die Person zuletzt in diesem Bereich dran war — wer gar nicht, bekommt keinen Zusatz (T199)', () => {
    const vorher = woche('2026-08-24')
    schuelerPlatz(vorher).name = 'Anton Alt'
    schuelerPlatz(vorher).pid = 'p-a'
    const { container } = zeige({ ...SEL_SCHUELER, wi: 1 } as SlotSelection, { weeks: [vorher, woche('2026-09-07')], week: 1 })
    expect(info(zeile(container, 'Anton Alt')).textContent).toBe(fill(t.zuletztWann, { wann: 'vor 2 Wochen' }))
    expect(info(zeile(container, 'Bernd Brand'))?.textContent ?? '').not.toMatch(/zuletzt|länger/)
  })

  it('und was am anderen Tag der Woche schon ansteht', () => {
    const w = woche('2026-09-07')
    w.we.helpers.mik = [{ name: 'Bernd Brand', pid: 'p-b' }]
    const { container } = zeige(SEL_SCHUELER, { weeks: [w] })
    // Der Wochentag aus Intl — allein steht er im Deutschen ohne Punkt.
    expect(info(zeile(container, 'Bernd Brand')).textContent).toBe('So Mikrofone')
  })

  it('die Suche findet Namen auch ohne Umlaute und in beliebiger Reihenfolge', () => {
    const JOERG = person('p-j', 'Jörg', 'Müller', 'schulung')
    // Im Blatt bekommt die Suche den Fokus nie, auch nicht für einen Augenblick:
    // Am Handy klappte schon der die Tastatur über die Liste. Danach setzt
    // `useDialogFocus` ihn ohnehin auf das erste Bedienelement — am Ende sähe
    // man den Unterschied nicht, deshalb wird jeder Aufruf mitgeschrieben.
    const fokus = vi.spyOn(HTMLElement.prototype, 'focus')
    const { container } = zeige(SEL_SCHUELER, { persons: [...PERSONEN, JOERG] })
    const suche = container.querySelector<HTMLInputElement>('.zuteilen-suche input')!
    expect(fokus.mock.contexts).not.toContain(suche)
    fokus.mockRestore()
    expect(suche.type).toBe('search')
    expect(container.querySelector('.zuteilen-suche label')?.textContent).toBe(t.werUebernimmt)
    fireEvent.change(suche, { target: { value: 'muller' } })
    expect(namen(container)).toEqual(['Jörg Müller'])
    fireEvent.change(suche, { target: { value: 'brand b' } })
    expect(namen(container)).toEqual(['Bernd Brand'])
    // Die Zahl darüber bleibt die des Bereichs, nicht die der Treffer.
    expect(container.querySelector('.zuteilen-zaehler')?.textContent).toContain(fill(t.mitBereichN, { n: 3 }))
  })
})

describe('Abwesende sieht man, wählen kann man sie nicht', () => {
  const ABWESEND: Absence[] = [
    { id: 'a1', personId: 'p-a', userId: null, from: '2026-09-01', to: '2026-09-30', reason: '' },
  ]

  it('stehen am Ende der Liste, statt zu verschwinden — mit ihrem Zeitraum', () => {
    const { container } = zeige(SEL_SCHUELER, { absences: ABWESEND })
    expect(namen(container)).toEqual(['Bernd Brand', 'Anton Alt'])
    const letzte = zeilen(container).at(-1)!
    expect(letzte.className).toContain('is-abwesend')
    expect(info(letzte).className).toContain('is-problem')
    expect(info(letzte).textContent).toBe(fill(t.abwesendZeitraum, { zeitraum: '1.–30. September' }))
  })

  it('ein Tipp darauf teilt NICHT zu, sondern erklärt warum', () => {
    const { container, dispatch } = zeige(SEL_SCHUELER, { absences: ABWESEND })
    fireEvent.click(zeilen(container).at(-1)!)
    expect(dispatch).toHaveBeenCalledWith({
      type: 'showToast',
      text: 'Anton Alt ist in dieser Woche abwesend',
    })
    expect(dispatch.mock.calls.some((c) => c[0].type === 'assign')).toBe(false)
  })
})

describe('Wer an diesem Tag schon dran ist, wird genannt — nicht gesperrt', () => {
  const belegt = () => {
    const w = woche('2026-09-07')
    w.mid.helpers.mik = [{ name: 'Anton Alt', pid: 'p-a' }]
    return w
  }

  it('nennt die andere Zuteilung desselben Tages', () => {
    const { container } = zeige(SEL_SCHUELER, { weeks: [belegt()] })
    const anton = info(zeile(container, 'Anton Alt'))
    expect(anton.className).toContain('is-doppelt')
    expect(anton.textContent).toBe(`${t.sheetSchonHeute}: Mikrofone`)
  })

  it('aber der Planer darf trotzdem — es ist ein Hinweis, keine Sperre', () => {
    const { container, dispatch } = zeige(SEL_SCHUELER, { weeks: [belegt()] })
    fireEvent.click(zeile(container, 'Anton Alt'))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: 'Anton Alt', pid: 'p-a' })
  })
})

describe('Der Redner-Platz ist Gastredner und eigener Redner zugleich (T29)', () => {
  const felder = (c: HTMLElement) => c.querySelectorAll<HTMLInputElement>('.sheet-guest .feld')

  it('am leeren Platz stehen beide Wege: Freitext und Personenliste', () => {
    const { container } = zeige(SEL_REDNER())
    expect(container.querySelector('.sheet-guest')).toBeTruthy()
    // Die Liste ist der andere Weg — und sagt das, statt zu fragen, wer übernimmt.
    expect(container.querySelector('.zuteilen-suche label')?.textContent).toBe(t.oderPersonWaehlen)
    expect(namen(container).length).toBeGreaterThan(0)
  })

  it('zur Wahl stehen die Ältesten und Dienstamtgehilfen — nach Stellung, nicht nach Bereich', () => {
    // Carlo hat den Bereich des Platzes, ist aber Verkündiger; Dieter hat ihn
    // nicht, ist aber Ältester. Entschieden wird am Redner-Platz über die
    // Stellung (Betreiber, 4.10.2026).
    const DIETER: Person = { ...person('p-d', 'Dieter', 'Dietz'), role: 'aeltester' }
    const { container } = zeige(SEL_REDNER(), { persons: [...PERSONEN, DIETER] })
    expect(namen(container).sort()).toEqual(['Anton Alt', 'Bernd Brand', 'Dieter Dietz'])
    // „Mit diesem Aufgabenbereich" stimmte hier nicht — die Zahl fehlt.
    expect(container.querySelector('.zuteilen-zaehler')?.textContent).not.toContain(fill(t.mitBereichN, { n: 3 }))
  })

  it('der Freitext macht ihn auswärtig — Name und Herkunftsversammlung', () => {
    const { container, dispatch } = zeige(SEL_REDNER())
    fireEvent.change(felder(container)[0]!, { target: { value: '  Gustav Gast  ' } })
    fireEvent.change(felder(container)[1]!, { target: { value: 'Nordheim' } })
    fireEvent.click(knopf(container, t.uebernehmenBtn))
    // Die Herkunft steht in ihrem eigenen Feld, nicht als zweites Atom in der
    // Rolle: ein Versammlungsname trägt keine Regel, er wird nur angezeigt.
    expect(dispatch).toHaveBeenCalledWith({
      type: 'assign', name: 'Gustav Gast', rolle: ROLE_GUEST_SPEAKER, herkunft: 'Nordheim',
    })
  })

  it('ohne Herkunft bleibt es bei der bloßen Rolle — kein Trenner ins Leere', () => {
    const { container, dispatch } = zeige(SEL_REDNER())
    fireEvent.change(felder(container)[0]!, { target: { value: 'Gustav Gast' } })
    fireEvent.click(knopf(container, t.uebernehmenBtn))
    expect(dispatch).toHaveBeenCalledWith({
      type: 'assign', name: 'Gustav Gast', rolle: ROLE_GUEST_SPEAKER, herkunft: '',
    })
  })

  it('ein leerer Name teilt nicht zu, sondern bittet um einen', () => {
    const { container, dispatch } = zeige(SEL_REDNER())
    fireEvent.change(felder(container)[0]!, { target: { value: '   ' } })
    fireEvent.click(knopf(container, t.uebernehmenBtn))
    expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.toastNameEingeben })
    expect(dispatch.mock.calls.some((c) => c[0].type === 'assign')).toBe(false)
  })

  it('eine Person aus der Liste macht ihn zum EIGENEN Redner — mit Rolle und Id, ohne fremde Versammlung', () => {
    // Stand vorher ein Gastredner, blieb seine Versammlung bis zum 21.10.2026
    // am Platz, und „Meine Aufgaben" nannte den eigenen Redner
    // „Redner · Nordheim". `herkunft: ''` löscht sie (`assignSlot`).
    const { container, dispatch } = zeige(SEL_REDNER(), {
      weeks: [woche('2026-09-07', 'Gustav Gast', ROLE_GUEST_SPEAKER, 'Nordheim')],
    })
    fireEvent.click(zeile(container, 'Anton Alt'))
    expect(dispatch).toHaveBeenCalledWith({
      type: 'assign', name: 'Anton Alt', rolle: ROLE_OWN_SPEAKER, pid: 'p-a', herkunft: '',
    })
  })

  it('steht schon ein eigener Redner, bleiben die Freitext-Felder leer', () => {
    // Vorbelegt wären sie ein Angebot, die Person als Gast zu verdoppeln.
    const { container } = zeige(SEL_REDNER(), {
      weeks: [woche('2026-09-07', 'Anton Alt', ROLE_OWN_SPEAKER)],
    })
    expect(felder(container)[0]!.value).toBe('')
    expect(felder(container)[1]!.value).toBe('')
  })

  it('steht ein Gastredner, sind sie vorbelegt — man will ihn korrigieren, nicht neu tippen', () => {
    const { container } = zeige(SEL_REDNER(), {
      weeks: [woche('2026-09-07', 'Gustav Gast', ROLE_GUEST_SPEAKER, 'Nordheim')],
    })
    expect(felder(container)[0]!.value).toBe('Gustav Gast')
    expect(felder(container)[1]!.value).toBe('Nordheim')
  })

  it('der Weg zurück: Freitext über einem eigenen Redner macht ihn wieder auswärtig', () => {
    const { container, dispatch } = zeige(SEL_REDNER(), {
      weeks: [woche('2026-09-07', 'Anton Alt', ROLE_OWN_SPEAKER)],
    })
    fireEvent.change(felder(container)[0]!, { target: { value: 'Gustav Gast' } })
    fireEvent.click(knopf(container, t.uebernehmenBtn))
    expect(dispatch).toHaveBeenCalledWith({
      type: 'assign', name: 'Gustav Gast', rolle: ROLE_GUEST_SPEAKER, herkunft: '',
    })
  })

  it('„Entfernen" gibt den Platz als auswärtigen zurück — so kommt er aus dem Import', () => {
    // Bliebe er „Redner", holte ihn die Auto-Zuteilung; den Redner vereinbart man.
    const { container, dispatch } = zeige(SEL_REDNER(), {
      weeks: [woche('2026-09-07', 'Anton Alt', ROLE_OWN_SPEAKER)],
    })
    fireEvent.click(knopf(container, t.entfernen))
    bestaetigen(knopf(container, t.entfernenSicher))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: '', rolle: ROLE_GUEST_SPEAKER, herkunft: '' })
  })

  it('mit dem Gastredner geht seine Versammlung — der leere Platz nennt keine', () => {
    // Bis zum 21.10.2026 blieb sie stehen: Planen nannte den leeren Platz
    // „Gastredner · Nordheim", und das Blatt bot sie dem nächsten Gast an.
    const { container, dispatch } = zeige(SEL_REDNER(), {
      weeks: [woche('2026-09-07', 'Gustav Gast', ROLE_GUEST_SPEAKER, 'Nordheim')],
    })
    fireEvent.click(knopf(container, t.entfernen))
    bestaetigen(knopf(container, t.entfernenSicher))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: '', rolle: ROLE_GUEST_SPEAKER, herkunft: '' })
  })

  it('an einem gewöhnlichen Platz entfernt „Entfernen" ohne Rollenwechsel', () => {
    const w = woche('2026-09-07')
    schuelerPlatz(w).name = 'Anton Alt'
    const { container, dispatch } = zeige(SEL_SCHUELER, { weeks: [w] })
    fireEvent.click(knopf(container, t.entfernen))
    bestaetigen(knopf(container, t.entfernenSicher))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: '' })
  })

  it('„Entfernen" fragt erst nach — wer zugesagt hatte, bekäme sofort eine Nachricht', () => {
    const w = woche('2026-09-07')
    schuelerPlatz(w).name = 'Anton Alt'
    const { container, dispatch } = zeige(SEL_SCHUELER, { weeks: [w] })
    fireEvent.click(knopf(container, t.entfernen))
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'assign' }))
    // Ein Tipp daneben bricht ab.
    fireEvent.blur(knopf(container, t.entfernenSicher))
    expect(knopf(container, t.entfernenSicher)).toBeUndefined()
    expect(knopf(container, t.entfernen)).toBeDefined()
  })

  it('ein Doppelklick auf „Entfernen" fragt nur — erst ein späterer Tipp entfernt', () => {
    // Bis zum 16.10.2026 schärfte und bestätigte ein Doppelklick in einem: Der
    // Platz war leer, und wer zugesagt hatte, bekam „Zuteilung zurückgezogen".
    const w = woche('2026-09-07')
    schuelerPlatz(w).name = 'Anton Alt'
    const { container, dispatch } = zeige(SEL_SCHUELER, { weeks: [w] })
    fireEvent.click(knopf(container, t.entfernen))
    fireEvent.click(knopf(container, t.entfernenSicher))
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'assign' }))
    expect(knopf(container, t.entfernenSicher)).toBeDefined()
    bestaetigen(knopf(container, t.entfernenSicher))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: '' })
  })
})

describe('Wer den Platz gerade hat, steht oben — mit derselben Lage wie im Plan', () => {
  const belegt = () => {
    const w = woche('2026-09-07')
    schuelerPlatz(w).name = 'Anton Alt'
    schuelerPlatz(w).pid = 'p-a'
    return w
  }
  const karte = (c: HTMLElement) => c.querySelector('.zuteilen-aktuell')!

  it('mit Namen, der Stufe der Zusage und der Möglichkeit, ihn zu entfernen', () => {
    const { container } = zeige(SEL_SCHUELER, { weeks: [belegt()] })
    expect(karte(container).textContent).toContain(t.aktuellLbl)
    expect(karte(container).querySelector('.zuteilen-name')?.textContent).toBe('Anton Alt')
    // Noch niemand hat bestätigt: blass, „wartet auf Bestätigung".
    expect(karte(container).querySelector('.punkt')?.className).toContain('is-wartet')
    expect(info(karte(container)).textContent).toBe(t.zusageWartet)
    expect(knopf(container, t.entfernen)).toBeTruthy()
  })

  it('mit der Zusage aus der Woche seines Platzes — nicht aus der gezeigten (16.10.2026)', () => {
    // Am Desktop bleibt das Blatt beim Blättern offen. Bis dahin las die Karte
    // die Zusage der gezeigten Woche: „wartet" für einen bestätigten Platz.
    const zweite = { ...belegt(), start: '2026-09-14' }
    const { container } = zeige({ ...SEL_SCHUELER, wi: 1 }, {
      weeks: [woche('2026-09-07'), zweite],
      week: 0,
      fsWeeks: [[], []],
      confirmations: { [punktKey('2026-09-14', 'mid', 'i73', 0)]: 'bestätigt' },
    })
    expect(info(karte(container)).textContent).toBe(t.zusageBestaetigt)
  })

  it('ist die Person abwesend, steht der Platz rot da — mit dem Zeitraum', () => {
    const { container } = zeige(SEL_SCHUELER, {
      weeks: [belegt()],
      absences: [{ id: 'a1', personId: 'p-a', userId: null, from: '2026-09-07', to: '2026-09-11', reason: '' }],
    })
    expect(karte(container).querySelector('.punkt')?.className).toContain('is-problem')
    expect(info(karte(container)).className).toContain('is-problem')
    expect(info(karte(container)).textContent).toBe(fill(t.abwesendZeitraum, { zeitraum: '7.–11. September' }))
  })

  it('an einem leeren Platz steht die Karte gar nicht', () => {
    const { container } = zeige(SEL_SCHUELER)
    expect(container.querySelector('.zuteilen-aktuell')).toBeNull()
  })

  /*
   * Der Name geht nicht durch den Übersetzer (15.10.2026): Der erkennt
   * Bibelstellen und zeigte auf Englisch „Mark 2 Weber" für den Zusatz gegen
   * Namensgleichheit. Nur eine Gruppe (Reinigung) steht übersetzt da.
   */
  it('in fremder Oberfläche steht die Person da, wie sie heißt — die Gruppe übersetzt', async () => {
    // Die Buchtabellen kommen nachgeladen; ohne sie griffe die Buch-Regel gar
    // nicht, und der Test prüfte nichts — deshalb erst die Gegenprobe.
    await bibelbuecherLaden()
    expect(makeTr('en')('Markus 2 Weber')).toBe('Mark 2 Weber')
    const w = woche('2026-09-07')
    schuelerPlatz(w).name = 'Markus 2 Weber'
    w.mid.helpers.rein = [{ name: 'Gruppe 1' }]
    const person = zeige(SEL_SCHUELER, { weeks: [w], lang: 'en' })
    expect(karte(person.container).querySelector('.zuteilen-name')?.textContent).toBe('Markus 2 Weber')
    cleanup()
    const gruppe = zeige(SEL_GRUPPE, { weeks: [w], lang: 'en' })
    expect(makeTr('en')('Gruppe 1')).not.toBe('Gruppe 1')
    expect(karte(gruppe.container).querySelector('.zuteilen-name')?.textContent).toBe(makeTr('en')('Gruppe 1'))
  })

  it('bei einer Schulungsaufgabe führt von hier das S-89-Formular weg', () => {
    const { container, dispatch } = zeige(SEL_SCHUELER, { weeks: [belegt()] })
    const s89 = knopf(container, t.s89Open)
    expect(s89).toBeTruthy()
    fireEvent.click(s89)
    expect(dispatch.mock.calls.some((c) => c[0].type === 'openS89')).toBe(true)
  })

  it('an einem Hilfsdienst gibt es kein S-89 — dafür gibt es kein Formular', () => {
    const w = woche('2026-09-07')
    w.mid.helpers.mik = [{ name: 'Anton Alt', pid: 'p-a' }]
    const { container } = zeige(SEL_HELFER, { weeks: [w] })
    expect(container.querySelector('.zuteilen-aktuell')).toBeTruthy()
    expect(container.querySelector('.zuteilen-s89')).toBeNull()
  })
})

describe('Ein Gruppen-Slot ohne angelegte Gruppen bleibt nicht wortlos', () => {
  it('benennt, was fehlt, und führt in die Einstellungen', () => {
    const { container, dispatch } = zeige(SEL_GRUPPE, { groups: [] })
    const hinweis = container.querySelector('.sheet-empty')!
    expect(hinweis.textContent).toContain(t.gruppenCard)
    fireEvent.click(container.querySelector('.sheet-empty-action')!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'closeSlot' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'einstellungen' })
  })

  it('mit Gruppen stehen die Gruppen zur Wahl — ohne Person-Id, ohne Suche und Punkte', () => {
    const gruppen: Group[] = [
      { id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null },
      { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null },
    ]
    const { container, dispatch } = zeige(SEL_GRUPPE, { groups: gruppen })
    expect(container.querySelector('.sheet-empty')).toBeNull()
    expect(zeilen(container)).toHaveLength(2)
    expect(container.querySelector('.zuteilen-suche')).toBeNull()
    expect(container.querySelector('.zuteilen-last')).toBeNull()
    fireEvent.click(zeile(container, 'Gruppe 1'))
    // Eine Gruppe ist keine Person — eine pid gäbe es nicht, und sie stünde falsch.
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: 'Gruppe 1', pid: undefined })
  })

  it('hat die einzige Gruppe den Platz, ist die Liste leer — aber es fehlt nichts, also kein Hinweis', () => {
    const w = woche('2026-09-07')
    w.mid.helpers.rein = [{ name: 'Gruppe 1' }]
    const { container } = zeige(SEL_GRUPPE, { weeks: [w], groups: [{ id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null }] })
    expect(zeilen(container)).toHaveLength(0)
    expect(container.querySelector('.sheet-empty')).toBeNull()
  })

  it('bei einem gewöhnlichen Dienst kommt der Hinweis nicht — dort ist Leere etwas anderes', () => {
    const { container } = zeige(SEL_HELFER, { persons: [CARLO] })
    expect(zeilen(container)).toHaveLength(0)
    expect(container.querySelector('.sheet-empty')).toBeNull()
  })

  /*
   * Gruppen gibt es, nur reinigt keine mehr (18.10.2026). „Predigtdienstgruppen"
   * behauptete, es fehlten welche, und „Einstellungen" ließ suchen, wo sie
   * wieder anzuschalten sind (Review 18.10.2026).
   */
  const HERAUSGENOMMEN: Group[] = [
    { id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null, ohneReinigung: true },
    { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null, ohneReinigung: true },
  ]

  it('sind alle aus der Reinigung genommen, steht „Gruppen: 0" da — der Knopf öffnet ihr Blatt', () => {
    const { container, dispatch } = zeige(SEL_GRUPPE, { groups: HERAUSGENOMMEN })
    expect(container.querySelector('.sheet-empty-label')?.textContent).toBe(fill(t.gruppenN, { n: 0 }))
    const knopf = container.querySelector('.sheet-empty-action')!
    expect(knopf.textContent).toBe('Reinigung ›')
    fireEvent.click(knopf)
    expect(dispatch).toHaveBeenCalledWith({ type: 'closeSlot' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'openServiceSheet', key: 'rein' })
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'navigate' }))
  })

  it('der Planer liest den Hinweis, bekommt aber keinen Knopf — die Einstellungen sieht nur der Admin', () => {
    for (const groups of [[], HERAUSGENOMMEN]) {
      const { container } = zeige(SEL_GRUPPE, { groups, admin: false, zuteiler: true })
      expect(container.querySelector('.sheet-empty-label')).not.toBeNull()
      expect(container.querySelector('.sheet-empty-action')).toBeNull()
      cleanup()
    }
  })
})

describe('Der Treffpunkt-Leiter kennt denselben Doppelweg', () => {
  const FS_WOCHE = [[{ id: 'f1', ruleId: 'r1', wd: 6, time: '09:30', place: 'Saal', leader: '', grp: null }]]
  const SEL_FS: SlotSelection = { kind: 'fs', wi: 0, instId: 'f1', label: 'Treffpunkt', priv: 'treffpunkt' } as SlotSelection

  const mitTreffpunkt = (over: Partial<AppState> = {}, wi = 0) =>
    zeige({ ...SEL_FS, wi }, {
      fsWeeks: FS_WOCHE as unknown as AppState['fsWeeks'],
      persons: [person('p-t', 'Theo', 'Treff', 'treffpunkt')],
      ...over,
    })
  const feld = (c: HTMLElement) => c.querySelector('.sheet-guest .feld')!
  const verweis = (c: HTMLElement, d = t) => knopf(c, d.fsExternVerweis)
  /** Das Freitextfeld öffnen — es liegt hinter dem Verweis unter der Liste. */
  const vonAusserhalb = (c: HTMLElement, d = t) => fireEvent.click(verweis(c, d))

  it('nennt im Kopf Zeit und Ort statt der Zusammenkunft', () => {
    const { container } = mitTreffpunkt()
    expect(container.querySelector('.sheet-sub')?.textContent).toBe('09:30 · Saal')
  })

  it('rechts steht, wie oft jemand in zwölf Wochen geleitet hat, darunter wann zuletzt, wann wieder und was diese Woche sonst noch', () => {
    const [inst] = FS_WOCHE[0]!
    const theo = { leader: 'Theo Treff', lpid: 'p-t' }
    const { container } = mitTreffpunkt({
      weeks: ['2026-08-24', '2026-09-07', '2026-09-14'].map((start) => woche(start)),
      week: 1,
      fsWeeks: [[{ ...inst, ...theo }], [inst, { ...inst, id: 'f2', wd: 3, time: '14:00', ...theo }], [{ ...inst, ...theo }]] as unknown as AppState['fsWeeks'],
    }, 1)
    expect(container.querySelector('.zuteilen-zaehler')?.textContent).toContain(fill(t.aufgabenInWochen, { w: 12 }))
    const zahl = container.querySelector('.zuteilen-leitungen')
    expect(zahl?.textContent).toBe('2')
    expect(zahl?.getAttribute('aria-label')).toBe(fill(t.aufgabenInW, { n: 2, w: 12 }))
    expect(info(zeilen(container)[0]!).textContent).toBe(
      `${fill(t.zuletztWann, { wann: wochenHer(2, 'de') })} · ${fill(t.naechstesWann, { wann: wochenHer(-1, 'de') })} · Mi 14:00 · ${t.fsVers}`,
    )
    // Die Spur der Zusammenkünfte gehört nicht hierher.
    expect(container.querySelector('.zuteilen-last')).toBeNull()
  })

  it('ohne Ort nur die Zeit — kein Punkt am Ende, auch wenn nur Leerzeichen dastehen', () => {
    for (const place of ['', '  ']) {
      const ohneOrt = [[{ ...FS_WOCHE[0]![0]!, place }]]
      const { container, unmount } = mitTreffpunkt({ fsWeeks: ohneOrt as unknown as AppState['fsWeeks'] })
      expect(container.querySelector('.sheet-sub')?.textContent, JSON.stringify(place)).toBe('09:30')
      unmount()
    }
  })

  /*
   * Erst die Suche, dann die Liste — der Freitext liegt darunter hinter einem
   * Verweis. Stand das Feld „Name" über „Name suchen", tippte hinein, wer
   * suchen wollte, und „Übernehmen" trug einen Freitext statt der Person ein.
   */
  it('zuerst „Wer übernimmt?" mit Suche und Liste — das Freitextfeld liegt zu, hinter einem Verweis unter der Liste', () => {
    const { container } = mitTreffpunkt()
    expect(container.querySelector('.sheet-guest')).toBeNull()
    expect(container.querySelector('.zuteilen-suche .feld-marke')?.textContent).toBe(t.werUebernimmt)
    const liste = container.querySelector('.zuteilen-liste')!
    expect(liste.compareDocumentPosition(verweis(container)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(verweis(container).getAttribute('aria-expanded')).toBe('false')
  })

  it('der Verweis öffnet das Feld und stellt die Schreibmarke hinein', () => {
    const { container } = mitTreffpunkt()
    vonAusserhalb(container)
    expect(verweis(container).getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(feld(container))
  })

  it('steht schon ein Freitext-Leiter da, ist das Feld offen — mit seinem Namen, ohne die Schreibmarke zu nehmen', () => {
    const extern = [[{ ...FS_WOCHE[0]![0]!, leader: 'Kreisaufseher', lext: true }]]
    const { container } = mitTreffpunkt({ fsWeeks: extern as unknown as AppState['fsWeeks'] })
    expect((feld(container) as HTMLInputElement).value).toBe('Kreisaufseher')
    expect(document.activeElement).not.toBe(feld(container))
  })

  it('Gegenprobe: Beim Redner bleibt der Freitext oben, ohne Verweis — Gastredner sind dort der Regelfall', () => {
    const { container } = zeige(SEL_REDNER())
    expect(container.querySelector('.sheet-guest')).not.toBeNull()
    expect(knopf(container, t.fsExternVerweis)).toBeUndefined()
  })

  it('ein Freitext-Name wird als auswärtig eingetragen', () => {
    const { container, dispatch } = mitTreffpunkt()
    vonAusserhalb(container)
    fireEvent.change(feld(container), { target: { value: '  Kreisaufseher  ' } })
    fireEvent.click(knopf(container, t.uebernehmenBtn))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: 'Kreisaufseher', extern: true })
  })

  it('ein leerer Freitext bittet auch hier um einen Namen', () => {
    const { container, dispatch } = mitTreffpunkt()
    vonAusserhalb(container)
    fireEvent.click(knopf(container, t.uebernehmenBtn))
    expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.toastNameEingeben })
  })

  /*
   * `nameLbl` benennt auch Gruppe, Trolley, Plan und Termin — auf Polnisch
   * „Nazwa", für eine Person falsch. Bis T123 stand hier dieser Schlüssel, und
   * weil er auf Polnisch „Imię i nazwisko" hieß, stand das wiederum über jedem
   * Gruppen- und Trolleynamen (16.10.2026).
   */
  it('auf Polnisch fragt das Feld nach dem Namen einer Person, nicht nach einer Bezeichnung', async () => {
    await loadOverlay('pl')
    const pl = dict('pl')
    // Gegenprobe: Nur wo beide Wörter verschieden sind, prüft der Test etwas.
    expect(pl.personNameLbl).not.toBe(pl.nameLbl)
    const { container } = mitTreffpunkt({ lang: 'pl' })
    vonAusserhalb(container, pl)
    expect(feld(container).getAttribute('placeholder')).toBe(pl.personNameLbl)
    expect(feld(container).getAttribute('aria-label')).toBe(pl.personNameLbl)
  })

  it('eine Person aus der Liste wird ganz normal zugeteilt — nicht als Freitext', () => {
    const { container, dispatch } = mitTreffpunkt()
    fireEvent.click(zeilen(container)[0]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: 'Theo Treff', pid: 'p-t' })
  })

  it('nur ein Feld — eine Herkunftsversammlung hat ein Treffpunkt-Leiter nicht', () => {
    const { container } = mitTreffpunkt()
    vonAusserhalb(container)
    expect(container.querySelectorAll('.sheet-guest .feld')).toHaveLength(1)
  })

  it('der Leiter steht oben mit seiner Lage — ein Freitext-Leiter ohne Zusage', () => {
    const extern = [[{ ...FS_WOCHE[0]![0]!, leader: 'Kreisaufseher', lext: true }]]
    const { container } = mitTreffpunkt({ fsWeeks: extern as unknown as AppState['fsWeeks'] })
    const karte = container.querySelector('.zuteilen-aktuell')!
    expect(karte.querySelector('.zuteilen-name')?.textContent).toBe('Kreisaufseher')
    // Er hat die App nicht — es gibt nichts zu bestätigen, der Platz ist voll.
    expect(karte.querySelector('.punkt')?.className).toContain('is-voll')
    expect(karte.querySelector('.zuteilen-info')).toBeNull()
  })

  /** Theo leitet am Mittwoch (f1) und am Samstag (f2) — f2 in Gruppe 2. */
  const theosWoche = (f2: Partial<FsInstance> = {}) =>
    [[
      { ...FS_WOCHE[0]![0]!, wd: 3, leader: 'Theo Treff', lpid: 'p-t' },
      { ...FS_WOCHE[0]![0]!, id: 'f2', leader: 'Theo Treff', lpid: 'p-t', ...f2 },
    ]] as unknown as AppState['fsWeeks']
  const theoFehltSamstag: Absence[] = [{ id: 'a1', personId: 'p-t', userId: null, from: '2026-09-12', to: '2026-09-13', reason: '' }]
  const aktuell = (c: HTMLElement) => c.querySelector('.zuteilen-aktuell')!

  it('fehlt der Leiter an seinem Tag, steht er rot da — mit dem Zeitraum', () => {
    const samstag: SlotSelection = { kind: 'fs', wi: 0, instId: 'f2', label: 'Treffpunkt', priv: 'treffpunkt', groups: false }
    const { container } = zeige(samstag, {
      fsWeeks: theosWoche(),
      persons: [person('p-t', 'Theo', 'Treff', 'treffpunkt')],
      absences: theoFehltSamstag,
    })
    expect(aktuell(container).querySelector('.punkt')?.className).toContain('is-problem')
    expect(info(aktuell(container)).textContent).toBe(fill(t.abwesendZeitraum, { zeitraum: '12.–13. September' }))
  })

  it('am Mittwoch davor leitet er trotzdem — die Abwesenheit trifft nur ihren Tag', () => {
    const { container } = mitTreffpunkt({ fsWeeks: theosWoche(), absences: theoFehltSamstag })
    expect(aktuell(container).querySelector('.punkt')?.className).toContain('is-wartet')
  })

  it('beim Gruppenaufseher dieselbe Lage wie im Plan — gezählt wird nur seine Gruppe', () => {
    // Zweimal am selben Tag, aber einmal in der fremden Gruppe: Sein Plan
    // zeigt sie nicht, also steht sein Platz dort nicht rot — hier auch nicht.
    const zweimalSamstag = theosWoche({ wd: 6, grp: 'g2' })
    zweimalSamstag[0]![0] = { ...zweimalSamstag[0]![0]!, wd: 6, grp: 'g1' }
    const { container } = mitTreffpunkt({
      fsWeeks: zweimalSamstag,
      admin: false,
      zuteiler: false,
      personId: 'p-ov',
      groups: [
        { id: 'g1', name: 'Gruppe 1', overseerId: 'p-ov', assistantId: null },
        { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null },
      ],
    })
    expect(aktuell(container).querySelector('.punkt')?.className).toContain('is-wartet')
  })
})

describe('Die Zusätzliche Klasse ist ein eigener Platz, kein zweiter Hauptsaal', () => {
  const mitKlasse = () => syncAuxSlots([woche('2026-09-07')], true)

  it('der Kopf nennt den Raum in der Sprache des Lesers — aus `aux`, nicht aus der Auswahl', () => {
    // Die Auswahl trägt keine Wörter (`auswahlFuer`): So nennt jeder Weg ins
    // Blatt den Raum, auch „Zuteilen" in den Zusagen der Woche.
    const sel: SlotSelection = { ...SEL_SCHUELER, aux: true } as SlotSelection
    const { container } = zeige(sel, { weeks: mitKlasse(), auxClass: true, lang: 'en' })
    expect(container.querySelector('.sheet-title')?.textContent).toContain(dict('en').auxKlasse)
    // Gegenprobe: Der Hauptsaal nennt keinen Raum.
    cleanup()
    const haupt = zeige(SEL_SCHUELER, { weeks: mitKlasse(), auxClass: true, lang: 'en' })
    expect(haupt.container.querySelector('.sheet-title')?.textContent).not.toContain(dict('en').auxKlasse)
  })

  it('der Ratgeber: Raum und Rolle setzt das Blatt', () => {
    const sel: SlotSelection = { kind: 'ratgeber', wi: 0, tab: 'mid', label: '', priv: 'ratgeber', groups: false }
    const { container } = zeige(sel, { weeks: mitKlasse(), auxClass: true, lang: 'en' })
    expect(container.querySelector('.sheet-title')?.textContent).toBe(`${dict('en').auxKlasse} · ${dict('en').auxRatgeber}`)
  })

  it('wer im Hauptsaal steht, gilt in der Klasse als „an diesem Tag schon"', () => {
    const weeks = mitKlasse()
    schuelerPlatz(weeks[0]!).name = 'Anton Alt'
    const sel: SlotSelection = { ...SEL_SCHUELER, aux: true } as SlotSelection
    const { container } = zeige(sel, { weeks, auxClass: true })
    expect(info(zeile(container, 'Anton Alt')).className).toContain('is-doppelt')
  })
})

/*
  **Die Planer-Notiz beim Zuteilen**: unter dem Namen in der Auswahl und beim
  aktuell Eingeteilten oben. Die Automatik liest sie nicht — hier steht sie vor
  dem Tipp. Sehen darf sie nur, wer plant; die Ansicht als Gruppenaufseher
  zeigt keine, auch wenn der Admin sie geladen hat.
*/
describe('Planer-Notiz beim Zuteilen', () => {
  const NOTIZEN = { 'p-b': 'Schichtdienst, nur in geraden Wochen' }
  const notizVon = (r: Element) => r.querySelector('.zuteilen-notiz')?.textContent ?? null
  const mitBernd = () => {
    const w = woche('2026-09-07')
    schuelerPlatz(w).name = 'Bernd Brand'
    schuelerPlatz(w).pid = 'p-b'
    return w
  }

  it('steht unter dem Namen der Person, die eine hat — mit ihrer Bezeichnung fürs Vorleseprogramm', () => {
    const { container } = zeige(SEL_SCHUELER, { planerNotizen: NOTIZEN })
    expect(notizVon(zeile(container, 'Bernd Brand'))).toBe(`${t.planerNotiz}: Schichtdienst, nur in geraden Wochen`)
    // Gegenprobe: Wer keine hat, bekommt keine Zeile — auch keine leere.
    expect(notizVon(zeile(container, 'Anton Alt'))).toBeNull()
    expect(container.querySelectorAll('.zuteilen-notiz')).toHaveLength(1)
    // In der Liste höchstens zwei Zeilen — ganz steht sie bei der Person.
    expect(zeile(container, 'Bernd Brand').querySelector('.zuteilen-notiz-text')?.classList.contains('is-gekuerzt')).toBe(true)
  })

  it('steht auch beim Eingeteilten oben — dort, wo man nach der Automatik nachsieht', () => {
    const { container } = zeige(SEL_SCHUELER, { planerNotizen: NOTIZEN, weeks: [mitBernd()] })
    expect(notizVon(container.querySelector('.zuteilen-aktuell')!)).toBe(`${t.planerNotiz}: Schichtdienst, nur in geraden Wochen`)
  })

  it('ein Tipp auf die Zeile teilt trotzdem zu — die Notiz ist ein Hinweis, keine Sperre', () => {
    const { container, dispatch } = zeige(SEL_SCHUELER, { planerNotizen: NOTIZEN })
    fireEvent.click(zeile(container, 'Bernd Brand'))
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: 'Bernd Brand', pid: 'p-b' })
  })

  it('die Ansicht als Gruppenaufseher zeigt keine Notiz — er liest sie nicht', () => {
    const groups: Group[] = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-a', assistantId: null }]
    const { container } = zeige(SEL_SCHUELER, {
      planerNotizen: NOTIZEN,
      weeks: [mitBernd()],
      groups,
      ansicht: { stufe: 'gruppenaufseher', gruppe: 'g1' },
    })
    expect(container.querySelectorAll('.zuteilen-notiz')).toHaveLength(0)
    // Gegenprobe: Ohne Ansicht sieht derselbe Admin sie.
    cleanup()
    const admin = zeige(SEL_SCHUELER, { planerNotizen: NOTIZEN, weeks: [mitBernd()], groups })
    // Oben in der Karte: Bernd hat den Platz und steht deshalb nicht in der Liste.
    expect(admin.container.querySelectorAll('.zuteilen-aktuell .zuteilen-notiz')).toHaveLength(1)
  })

  it('ein Platz, den eine Gruppe besetzt (Reinigung), trägt keine Notiz — auch nicht bei gleicher Kennung', () => {
    const groups: Group[] = [{ id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null }]
    const { container } = zeige(SEL_GRUPPE, { groups, planerNotizen: { g1: 'gehört keiner Person' } })
    expect(zeilen(container).length).toBeGreaterThan(0)
    expect(container.querySelectorAll('.zuteilen-notiz')).toHaveLength(0)
  })
})

describe('Der feste Studienleiter ohne „Studium leiten"', () => {
  it('steht als Vorschlag da — „Mit diesem Aufgabenbereich" zählt ihn nicht mit', () => {
    const lars: Person = { ...person('p-l', 'Lars', 'Lang'), role: 'aeltester', priv: { ...emptyQualifications(), wtLeiter: true } }
    const otto: Person = { ...person('p-o', 'Otto', 'Ober', 'studium'), role: 'aeltester' }
    const w = woche('2026-09-07')
    w.we.sections = [
      { label: 'WACHTTURM-STUDIUM', kind: 'wtStudium', farbe: 'wein', items: [{ iid: 'i-wt', title: 'Studium', names: [{ name: '', rolle: 'Leiter', bereichsKey: 'studium' }] }] },
    ]
    const sel: SlotSelection = { kind: 'part', wi: 0, tab: 'we', si: 0, ii: 0, ni: 0, label: 'Studium', labelRolle: 'Leiter', priv: 'studium', groups: false }
    const { container } = zeige(sel, { weeks: [w], persons: [lars, otto] })
    expect(zeilen(container).map(nameVon)).toEqual(['Lars Lang', 'Otto Ober'])
    expect(zeile(container, 'Lars Lang').querySelector('.zuteilen-vorschlag')).not.toBeNull()
    expect(container.querySelector('.zuteilen-zaehler')?.textContent).toContain(fill(t.mitBereichN, { n: 1 }))
  })
})

/*
  **Eine Einschränkung beim Zuteilen**: Sie steht in der Zeile, im Ton von „An
  diesem Tag schon", und der Name tritt zurück — „Automatisch" überginge die
  Person. Gesperrt ist sie nicht: Der Planer weiß, wann es doch geht.
*/
describe('Einschränkungen beim Zuteilen', () => {
  // Woche vom 7.9.2026, Dienstag und Sonntag. Wer nicht kann: alle zwei Wochen, erst ab der nächsten.
  const NICHT_JETZT = { alle: 2, ab: '2026-09-14' }
  const zurueck = (r: HTMLElement) => r.classList.contains('is-eingeschraenkt')

  it('nennt den Grund am Zeilenanfang groß und lässt sich trotzdem zuteilen', () => {
    const { container, dispatch } = zeige(SEL_SCHUELER, { einschraenkungen: { wann: { 'p-b': { wochen: NICHT_JETZT, tab: 'we' } }, nichtZusammen: [] } })
    const bernd = zeile(container, 'Bernd Brand')
    // Beim Rhythmus steht dabei, wann er wieder kann — das rechnet sich niemand im Kopf aus.
    expect(info(bernd).textContent).toBe(zahlBinden('Nur alle 2 Wochen, als Nächstes 14.–20. September · nur sonntags'))
    expect(info(bernd).className).toContain('is-eingeschraenkt')
    expect(zurueck(bernd)).toBe(true)
    // Gegenprobe: Anton hat keine.
    expect(zurueck(zeile(container, 'Anton Alt'))).toBe(false)
    fireEvent.click(bernd)
    expect(dispatch).toHaveBeenCalledWith({ type: 'assign', name: 'Bernd Brand', pid: 'p-b' })
  })

  it('nicht zusammen mit: Name und Aufgabe der anderen Person — so sieht der Planer, wen er sonst umteilen müsste', () => {
    const w = woche('2026-09-07')
    w.mid.helpers.mik = [{ name: 'Anton Alt', pid: 'p-a' }, { name: '' }]
    const { container } = zeige(SEL_SCHUELER, { weeks: [w], einschraenkungen: { wann: {}, nichtZusammen: [['p-a', 'p-b']] } })
    expect(info(zeile(container, 'Bernd Brand')).textContent).toBe('Nicht zusammen mit Anton Alt (Mikrofone)')
    // Anton selbst steht an dem Abend schon im Plan; das ist bei ihm der Grund.
    expect(info(zeile(container, 'Anton Alt')).textContent).toBe('An diesem Tag schon: Mikrofone')
    expect(zurueck(zeile(container, 'Anton Alt'))).toBe(false)
  })

  it('der Abwesende bleibt abwesend, auch wenn er eingeschränkt ist', () => {
    const { container } = zeige(SEL_SCHUELER, {
      absences: [{ id: 'a', personId: 'p-b', userId: null, from: '2026-09-07', to: '2026-09-09', reason: '' }],
      einschraenkungen: { wann: { 'p-b': { wochen: NICHT_JETZT } }, nichtZusammen: [] },
    })
    const bernd = zeile(container, 'Bernd Brand')
    expect(info(bernd).className).toContain('is-problem')
    expect(zurueck(bernd)).toBe(false)
    expect(info(bernd).textContent).not.toContain('Wochen')
  })

  it('in der Ansicht als Gruppenaufseher steht keine da — er liest sie nicht', () => {
    const groups: Group[] = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-a', assistantId: null }]
    const einschraenkungen = { wann: { 'p-b': { wochen: NICHT_JETZT } }, nichtZusammen: [] }
    const { container } = zeige(SEL_SCHUELER, { groups, einschraenkungen, ansicht: { stufe: 'gruppenaufseher', gruppe: 'g1' } })
    expect(container.querySelectorAll('.is-eingeschraenkt')).toHaveLength(0)
  })
})
