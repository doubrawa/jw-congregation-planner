/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { wochenSpanne } from '../components/datum-anzeige'
import { emptyQualifications, serviceQualKey } from '../data/helpers'
import { sentKey } from '../data/planung/schluessel'
import { helferKey, punktKey } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { APP_TO_JW } from '../i18n/langs'
import { makeTr } from '../i18n/translate'
import { dict, loadOverlay } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import type {
  Absence,
  ConfirmationMap,
  FsInstance,
  MyTask,
  PartItem,
  Person,
  S89Payload,
  Service,
  Week,
} from '../data/types'
import { DashboardScreen } from './DashboardScreen'
import { privSetzen } from '../data/helpers'

/**
 * **Der Start-Bildschirm — die Landeseite nach dem Anmelden.**
 *
 * Er ist für die meisten Nutzer die ganze App: Gruß, die nächste eigene
 * Aufgabe groß — beim Planer mit dem Saal darüber —, die nächsten danach, die
 * Woche der Versammlung. Zusicherungen mit Fachlogik:
 *
 * - Die **große Karte** bietet an, was zum Stand der Aufgabe passt: bestätigen
 *   oder absagen, nach der Zusage doch absagen, nach der Absage doch bestätigen.
 * - Der **Saal** zählt die Plätze ihrer Zusammenkunft (die Verteilung selbst
 *   prüft `saal.test.ts`) und nennt die Zahlen in Worten. Er ist der Stand der
 *   Planung und steht deshalb nur bei dem, der plant — ein Verkündiger kann
 *   daran nichts tun.
 * - Unter der Karte stehen erst **drei Zeilen**; „Alle zeigen" klappt alle
 *   künftigen auf. Sonst stünde eine Aufgabe nach der dritten nur unter
 *   „Meine Aufgaben".
 * - **Nach Rolle sortiert:** Der Planer sieht seine Arbeit gleich neben
 *   der eigenen. Ein Verkündiger sieht die Karte gar nicht — er käme über sie
 *   auf einen Screen, den er nicht betreten darf.
 * - Die **Planungs-Karte** nennt die kommenden Wochen, in denen etwas zu tun
 *   ist, mit den Zahlen der Banner in Planen — und was vorbei ist, zählt nicht
 *   (die Regeln selbst prüft `planungsstand.test.ts`; hier geht es darum, dass
 *   der Bildschirm sie mit dem heutigen Tag und dem echten Zustand aufruft).
 */

/*
 * Der Import geht in der Produktion an eine Edge Function. Die Testumgebung hat
 * Supabase konfiguriert — ein ungestellter Aufruf liefe gegen das Live-Projekt.
 */
const importNextWeek = vi.hoisted(() => vi.fn())
vi.mock('../lib/import', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  importNextWeek: (...args: unknown[]) => importNextWeek(...args),
  importWeekVariants: () => Promise.resolve({ ok: false, error: 'unbekannt' }),
}))

const t = dict('de')

// jsdom kennt `matchMedia` nicht; das Blatt „Programm holen" fragt danach
// (Wischen am Handy). Keine Abfrage trifft zu: die Fassung des Handys.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia

const ICH: Person = {
  id: 'p-a', fn: 'Anton', ln: 'Alt', role: 'verkuendiger', female: false,
  priv: emptyQualifications(),
}

const S89: S89Payload = {
  name: 'Anton Alt', partner: '', date: 'Di, 8. September · 19:00',
  type: 'Bibellesung', point: 'lmd Lektion 1',
}

const task = (over: Partial<MyTask> = {}): MyTask => ({
  id: 'T1', title: 'Bibellesung', rolle: '', date: 'Di, 8. September · ca. 19:35',
  at: null, status: 'offen', s89: null, ...over,
})

const DIENSTE: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 2, groups: false }]

/** Woche, die den heutigen Tag enthält — damit `currentWeekIndex` sie findet. */
function laufendeWoche(over: Partial<Week> = {}): Week {
  const heute = new Date()
  const montag = new Date(heute)
  montag.setDate(heute.getDate() - ((heute.getDay() + 6) % 7))
  const iso = `${montag.getFullYear()}-${String(montag.getMonth() + 1).padStart(2, '0')}-${String(montag.getDate()).padStart(2, '0')}`
  return {
    range: 'diese Woche', book: '', start: iso, 
    mid: {
      // Anzeigetext, wie ihn der Demo-Bestand trägt. Gerechnet wird der Termin
      // seit T105 aus Kennung, Wochentag und Uhrzeit — aus diesem Feld liest
      // ihn niemand mehr zurück.
      date: 'Dienstag, 8. September · 19:00', end: '20:45',
      sections: [{
        label: 'X', farbe: 'petrol',
        items: [{ iid: 'i2', num: 1, title: 'Bibellesung', meta: '', names: [{ name: '', bereichsKey: 'bibellesung' }] }],
      }],
      helpers: { mik: [] },
    },
    we: { date: 'Sonntag, 13. September · 10:00', end: '11:45', sections: [], helpers: { mik: [] } },
    ...over,
  }
}

/** Der eine Programm-Platz der Wochenmitte — die Testwoche hat genau einen. */
const platz = (w: Week) => (w.mid.sections[0]!.items[0] as PartItem).names[0]!

/** Sein Aufgaben-Schlüssel — über die Kennung des Punkts. */
const platzKey = (w: Week) => punktKey(w.start, 'mid', (w.mid.sections[0]!.items[0] as PartItem).iid, 0)

function zustand(over: Partial<AppState> = {}): AppState {
  return {
    ...demoZustand(),
    screen: 'start', dataStatus: 'ready',
    congregationId: 'c1', userId: 'u1', personId: 'p-a', admin: false,
    persons: [ICH], services: DIENSTE, groups: [], absences: [],
    weeks: [laufendeWoche()], fsWeeks: [[]], fsRules: [],
    myTasks: [], notifs: [], substituteReqs: [],
    congregation: { name: 'Nordheim', hall: 'Saal', times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
    ...over,
  }
}

/** Der Start mit diesem Zustand — eine Bühne für alle Tests, damit ein `rerender` denselben Baum behält. */
function Buehne({ state, dispatch }: { state: AppState; dispatch: () => void }) {
  const store = useStaticStore(state)
  return (
    <AppDispatchContext.Provider value={dispatch}>
      <AppStoreContext.Provider value={store}>
        <AppStateContext.Provider value={state}>
          <DashboardScreen />
        </AppStateContext.Provider>
      </AppStoreContext.Provider>
    </AppDispatchContext.Provider>
  )
}

function zeige(over: Partial<AppState> = {}) {
  const dispatch = vi.fn()
  return { dispatch, ...render(<Buehne state={zustand(over)} dispatch={dispatch} />) }
}

afterEach(cleanup)

describe('Der Gruß', () => {
  const gruss = (container: HTMLElement) => container.querySelector('h1')?.textContent ?? ''

  it('begrüßt mit dem Vornamen', () => {
    const { container } = zeige()
    expect(gruss(container)).toContain('Anton')
  })

  it('ohne verknüpfte Person bleibt es beim Gruß — ohne „undefined" und ohne Komma', () => {
    const { container } = zeige({ personId: null })
    expect(gruss(container)).not.toContain('undefined')
    expect(gruss(container)).not.toContain(',')
  })

  it('der Gruß richtet sich nach der Tageszeit', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      for (const [stunde, erwartet] of [[8, t.grussMorgen], [14, t.grussTag], [20, t.grussAbend]] as const) {
        vi.setSystemTime(new Date(2026, 8, 7, stunde, 0))
        const { container } = zeige()
        expect(gruss(container)).toContain(erwartet)
        cleanup()
      }
    } finally {
      vi.useRealTimers()
    }
  })
})

/* ---- Die nächste eigene Aufgabe, groß (T121) -------------------------------- */

/** Der Kalendertag in `n` Tagen als UTC-Mitternacht — die Form von `MyTask.at`. */
const inTagen = (n: number): number => {
  const h = new Date()
  return Date.UTC(h.getFullYear(), h.getMonth(), h.getDate() + n)
}

const karte = (container: HTMLElement) => container.querySelector('.aufgabe-karte')
const knopf = (root: Element | null, text: string) =>
  [...(root?.querySelectorAll('button') ?? [])].find((b) => b.textContent === text)

describe('Die nächste Aufgabe steht groß oben', () => {
  it('ohne jede Aufgabe steht der ruhige Satz statt einer leeren Karte', () => {
    const { container } = zeige({ myTasks: [] })
    expect(karte(container)).toBeNull()
    expect(container.querySelector('.start-leer')?.textContent).toBe(t.dashKeineAufgabe)
  })

  it('mit Programmpunkt, Rolle und Termin — der Abstand in Worten vorn', () => {
    const { container } = zeige({ myTasks: [task({ rolle: 'Schüler', at: inTagen(1) })] })
    expect(container.querySelector('.aufgabe-titel')?.textContent).toBe('Bibellesung')
    expect(container.querySelector('.aufgabe-unter')?.textContent).toBe('Schüler')
    const wann = container.querySelector('.aufgabe-wann')?.textContent ?? ''
    expect(wann).toMatch(/^Morgen · /)
    // Tag und Monat gebunden (T128).
    expect(wann).toContain(zahlBinden('8. September'))
  })

  it('bei einer Schulungsaufgabe steht der Partner dabei', () => {
    const { container } = zeige({ myTasks: [task({ rolle: 'Schüler', s89: { ...S89, partner: 'Bruno Bauer' } })] })
    expect(container.querySelector('.aufgabe-unter')?.textContent).toBe(`Schüler · ${t.s89Partner}: Bruno Bauer`)
  })

  it('wo die Rolle allein trägt, steht sie oben', () => {
    const { container } = zeige({ myTasks: [task({ title: '', rolle: 'Mikrofone' })] })
    expect(container.querySelector('.aufgabe-titel')?.textContent).toBe('Mikrofone')
    expect(container.querySelector('.aufgabe-unter')).toBeNull()
  })

  it('der Titel trägt die Sprache des Programms — er trennt, und das nach ihren Regeln', () => {
    // Russische App, deutsche Versammlung: Nach russischen Regeln trennte
    // „Versammlungsbibelstudium" gar nicht und ragte am Handy aus der Karte.
    const titel = (c: HTMLElement) => c.querySelector('.aufgabe-titel')
    const { container } = zeige({ myTasks: [task({ title: 'Versammlungsbibelstudium' })], lang: 'ru', congLang: 'de' })
    expect(titel(container)?.getAttribute('lang')).toBe('de')
    cleanup()
    // Mit Sprachvariante steht der Titel in der Sprache des Lesers.
    const zwei = zeige({ myTasks: [task({ lesersprache: true })], lang: 'ru', congLang: 'de' })
    expect(titel(zwei.container)?.getAttribute('lang')).toBe('ru')
    cleanup()
    // Ohne Programmpunkt steht oben die Rolle — in der Sprache des Lesers, ohne eigenes `lang`.
    const drei = zeige({ myTasks: [task({ title: '', rolle: 'Mikrofone' })], lang: 'ru', congLang: 'de' })
    expect(titel(drei.container)?.hasAttribute('lang')).toBe(false)
  })

  it('offen: Bestätigen und „Ich kann nicht" — das öffnet das Absage-Blatt', () => {
    const { container, dispatch } = zeige({ myTasks: [task()] })
    fireEvent.click(knopf(karte(container), t.bestaetigen)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'confirmTask', id: 'T1' })
    fireEvent.click(knopf(karte(container), t.kannNicht)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'openAbsage', id: 'T1' })
  })

  it('bestätigt: statt des Knopfs steht der Stand — absagen geht weiter', () => {
    const { container } = zeige({ myTasks: [task({ status: 'bestätigt' })] })
    expect(knopf(karte(container), t.bestaetigen)).toBeUndefined()
    expect(container.querySelector('.aufgabe-stand')?.textContent).toBe(t.bestaetigt)
    expect(knopf(karte(container), t.kannNicht)).toBeDefined()
  })

  it('verhindert: der Stand, und „Doch bestätigen"', () => {
    const { container, dispatch } = zeige({ myTasks: [task({ status: 'verhindert' })] })
    expect(container.querySelector('.aufgabe-stand.is-problem')?.textContent).toBe(t.verhindertChip)
    expect(knopf(karte(container), t.kannNicht)).toBeUndefined()
    fireEvent.click(knopf(karte(container), t.dochBestaetigen)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'confirmTask', id: 'T1' })
  })

  it('bei einer Schulungsaufgabe führt der Weg zum S-89-Formular', () => {
    const { container, dispatch } = zeige({ myTasks: [task({ s89: S89 })] })
    fireEvent.click(knopf(karte(container), t.s89Kurz)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'openS89', payload: S89 })
  })

  it('sonst nicht — für einen Hilfsdienst gibt es kein Formular', () => {
    const { container } = zeige({ myTasks: [task({ s89: null })] })
    expect(knopf(karte(container), t.s89Kurz)).toBeUndefined()
  })
})

describe('Über einer Aufgabe in einer Zusammenkunft steht beim Planer der Saal', () => {
  /** Wer plant, ohne Admin zu sein — der Saal hängt am Recht zu planen, nicht am Admin. */
  const PLANER: Partial<AppState> = { zuteiler: true }

  /** Die laufende Woche mit dem eigenen Platz besetzt — die Aufgabe dazu trägt seinen Schlüssel. */
  function meinAbend(): { woche: Week; meine: MyTask } {
    const woche = laufendeWoche()
    platz(woche).name = 'Anton Alt'
    platz(woche).pid = 'p-a'
    woche.mid.helpers.mik = [{ name: 'Bruno Test', pid: 'p-b' }]
    return { woche, meine: task({ id: platzKey(woche), at: inTagen(1) }) }
  }

  it('mit Worten, sichtbar unter dem Bild: wie viele Plätze besetzt sind, und dass der eigene markiert ist (T188)', () => {
    const { woche, meine } = meinAbend()
    const { container } = zeige({ ...PLANER, weeks: [woche], myTasks: [meine] })
    // Bibellesung (ich) + Mikrofon 1 besetzt, Mikrofon 2 offen.
    expect(container.querySelector('.saal-figur figcaption')?.textContent).toBe(
      `${zahlBinden(`${t.saalBesetzung}: 2/3`)} · ${t.saalDeinPlatz}`,
    )
    // Das Bild ist dann still — sonst läse ein Vorleseprogramm die Zahl zweimal.
    expect(container.querySelector('svg.saal')?.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelectorAll('.saal-du')).toHaveLength(1)
  })

  it('die Absage eines anderen steht rot im Saal — wer ihn sieht, plant und kann sie beheben', () => {
    const { woche, meine } = meinAbend()
    const rot = (c: HTMLElement) => c.querySelectorAll('.saal-platz.is-problem').length
    // Gegenprobe: Ohne die Absage wartet Brunos Platz nur, rot ist nichts.
    expect(rot(zeige({ ...PLANER, weeks: [woche], myTasks: [meine] }).container)).toBe(0)
    cleanup()
    const confirmations: ConfirmationMap = { [helferKey(woche.start, 'mid', 'mik', 0)]: 'verhindert' }
    // Wie viele Punkte, sagt die Verteilung auf 18 Plätze (`saal.test.ts`) — hier: überhaupt welche.
    expect(rot(zeige({ ...PLANER, weeks: [woche], myTasks: [meine], confirmations }).container)).toBeGreaterThan(0)
  })

  it('die eigene Absage steht rot am eigenen Platz', () => {
    const { woche, meine } = meinAbend()
    const { container } = zeige({ ...PLANER, weeks: [woche], myTasks: [{ ...meine, status: 'verhindert' }] })
    expect(container.querySelector('.saal-du.is-problem')).toBeTruthy()
  })

  /*
   * Betreiber 31.10.2026: Der Haken „weiß Bescheid" zählt im Saal wie eine
   * Zusage. Bruno hat kein Konto, der Planer hat es ihm gesagt.
   */
  it('wem der Planer ohne Konto Bescheid gegeben hat, sitzt im Saal voll — nicht blass', () => {
    const { woche, meine } = meinAbend()
    const lagen = (c: HTMLElement) => [...c.querySelectorAll('.saal-platz')].map((p) => p.getAttribute('class'))
    expect(lagen(zeige({ ...PLANER, weeks: [woche], myTasks: [meine] }).container)).toContain('saal-platz is-wartet')
    cleanup()
    const persoenlich = { [sentKey(helferKey(woche.start, 'mid', 'mik', 0), 'Bruno Test')]: '2026-09-07T10:00:00Z' }
    const mit = lagen(zeige({ ...PLANER, weeks: [woche], myTasks: [meine], persoenlich }).container)
    expect(mit).toContain('saal-platz is-voll')
    expect(mit).not.toContain('saal-platz is-wartet')
  })

  it('der eigene Platz zeigt den Stand der eigenen Zusage — blass, gefüllt, rot (29.10.2026)', () => {
    // Sonst stünde er immer gefüllt da, ob zugesagt oder nicht.
    const { woche, meine } = meinAbend()
    for (const [status, klasse] of [['offen', 'saal-du is-wartet'], ['bestätigt', 'saal-du is-voll'], ['verhindert', 'saal-du is-problem']] as const) {
      const { container } = zeige({ ...PLANER, weeks: [woche], myTasks: [{ ...meine, status }] })
      expect(container.querySelector('.saal-du')?.getAttribute('class'), status).toBe(klasse)
      cleanup()
    }
  })

  it('mit dem Bestätigen füllt sich derselbe Platz — er wird nicht neu gezeichnet, sonst liefe kein Übergang', () => {
    // Die Füllung wächst per CSS-Übergang (bausteine.css). Der läuft nur, wenn
    // dasselbe Element die Klasse wechselt; ein neu eingesetztes stünde gleich voll da.
    const { woche, meine } = meinAbend()
    const dispatch = vi.fn()
    const { container, rerender } = render(<Buehne state={zustand({ ...PLANER, weeks: [woche], myTasks: [meine] })} dispatch={dispatch} />)
    const platz = container.querySelector('.saal-du')
    expect(platz?.getAttribute('class')).toBe('saal-du is-wartet')
    rerender(<Buehne state={zustand({ ...PLANER, weeks: [woche], myTasks: [{ ...meine, status: 'bestätigt' }] })} dispatch={dispatch} />)
    expect(container.querySelector('.saal-du')).toBe(platz)
    expect(platz?.getAttribute('class')).toBe('saal-du is-voll')
  })

  it('wird eine andere Aufgabe die nächste, steht ein neuer Saal da — ihr Platz füllt sich nicht, als hätte man eben bestätigt', () => {
    // Über Nacht fällt die gestrige Aufgabe weg; ist die nächste schon zugesagt,
    // liefe am selben Knoten der Übergang der Zusage (Review 29.10.2026).
    const { woche, meine } = meinAbend()
    const andere: MyTask = { ...meine, id: helferKey(woche.start, 'mid', 'mik', 0), status: 'bestätigt' }
    woche.mid.helpers.mik = [{ name: 'Anton Alt', pid: 'p-a' }]
    const dispatch = vi.fn()
    const { container, rerender } = render(<Buehne state={zustand({ ...PLANER, weeks: [woche], myTasks: [meine] })} dispatch={dispatch} />)
    const vorher = container.querySelector('.saal-du')
    rerender(<Buehne state={zustand({ ...PLANER, weeks: [woche], myTasks: [andere] })} dispatch={dispatch} />)
    const nachher = container.querySelector('.saal-du')
    expect(nachher?.getAttribute('class')).toBe('saal-du is-voll')
    expect(nachher).not.toBe(vorher)
  })

  it('ein Treffpunkt hat keinen Saal — auch beim Planer nicht', () => {
    const { container } = zeige({ ...PLANER, myTasks: [task({ id: `fs|${laufendeWoche().start}|r1`, title: '', rolle: t.fsLeiterLbl })] })
    expect(container.querySelector('svg.saal')).toBeNull()
  })

  describe('Den Saal sieht nur, wer plant', () => {
    /** Die große Karte steht da, nur ohne Saal — sonst prüfte die Probe eine leere Seite. */
    function ohneSaal(container: HTMLElement) {
      expect(karte(container)?.querySelector('.aufgabe-titel')?.textContent).toBe('Bibellesung')
      expect(knopf(karte(container), t.bestaetigen)).toBeTruthy()
      expect(container.querySelector('svg.saal')).toBeNull()
      expect(container.querySelector('.saal-figur')).toBeNull()
      expect(karte(container)?.classList.contains('mit-saal')).toBe(false)
    }

    it('ein Verkündiger sieht über seiner Aufgabe keinen Saal — die Aufgabe selbst bleibt', () => {
      const { woche, meine } = meinAbend()
      ohneSaal(zeige({ weeks: [woche], myTasks: [meine] }).container)
    })

    it('ein Gruppenaufseher ebenso — er plant nur die Treffpunkte seiner Gruppe', () => {
      const { woche, meine } = meinAbend()
      const groups = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-a', assistantId: null }]
      ohneSaal(zeige({ weeks: [woche], myTasks: [meine], groups }).container)
    })

    it('Gegenprobe: der Planer und der Admin sehen ihn über derselben Aufgabe', () => {
      const { woche, meine } = meinAbend()
      for (const recht of [PLANER, { admin: true }]) {
        const { container } = zeige({ ...recht, weeks: [woche], myTasks: [meine] })
        expect(container.querySelector('svg.saal'), JSON.stringify(recht)).not.toBeNull()
        expect(karte(container)?.classList.contains('mit-saal')).toBe(true)
        cleanup()
      }
    })

    it('der Admin sieht die App als Verkündiger — dann auch ohne Saal', () => {
      // Die Ansicht zum Testen soll zeigen, was ein Verkündiger sieht; am
      // echten Admin-Recht vorbei gefragt, stünde der Saal trotzdem da.
      const { woche, meine } = meinAbend()
      ohneSaal(zeige({ admin: true, ansicht: { stufe: 'verkuendiger', gruppe: null }, weeks: [woche], myTasks: [meine] }).container)
      cleanup()
      const alsPlaner = zeige({ admin: true, ansicht: { stufe: 'planer', gruppe: null }, weeks: [woche], myTasks: [meine] })
      expect(alsPlaner.container.querySelector('svg.saal')).not.toBeNull()
    })
  })
})

describe('Die nächsten Aufgaben danach, je eine Zeile', () => {
  const vier = (): MyTask[] => [1, 2, 3, 4, 5].map((n) => task({ id: `T${n}`, title: `Aufgabe ${n}`, at: inTagen(n) }))
  const zeilen = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.start-spalte > .start-liste .start-zeile')]
  /** Was die Zeilen sagen, von oben nach unten. */
  const zeilenTexte = (c: HTMLElement) => zeilen(c).map((z) => z.querySelector('.start-zeile-text')?.textContent)
  /** Die Zeile, die auf- und zuklappt — `null`, wo es nichts aufzuklappen gibt. */
  const mehr = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('.start-spalte > .start-liste .start-mehr')

  it('erst drei unter der großen Karte — darunter „Alle zeigen"', () => {
    const { container } = zeige({ myTasks: vier() })
    expect(zeilenTexte(container)).toEqual(['Aufgabe 2', 'Aufgabe 3', 'Aufgabe 4'])
    expect(mehr(container)?.textContent).toBe(t.awAlleZeigen)
    expect(mehr(container)?.getAttribute('aria-expanded')).toBe('false')
  })

  it('„Alle zeigen" klappt alle künftigen auf, „Weniger zeigen" wieder zu', () => {
    // Zehn, nicht fünf: Mit nur einer Zeile über der Grenze sähe „eine mehr"
    // genauso aus wie „alle".
    const zehn = [...Array(10).keys()].map((i) => task({ id: `T${i + 1}`, title: `Aufgabe ${i + 1}`, at: inTagen(i + 1) }))
    const { container } = zeige({ myTasks: zehn })
    fireEvent.click(mehr(container)!)
    expect(zeilenTexte(container)).toEqual(zehn.slice(1).map((a) => a.title))
    expect(mehr(container)?.textContent).toBe(t.awWeniger)
    expect(mehr(container)?.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(mehr(container)!)
    expect(zeilenTexte(container)).toEqual(['Aufgabe 2', 'Aufgabe 3', 'Aufgabe 4'])
    expect(mehr(container)?.textContent).toBe(t.awAlleZeigen)
  })

  it('aufgeklappt öffnet ein Tipp auch die Aufgabe hinter der dritten Zeile', () => {
    const { container, dispatch } = zeige({ myTasks: vier() })
    fireEvent.click(mehr(container)!)
    fireEvent.click(zeilen(container)[3]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'openMyTask', id: 'T5' })
  })

  it('bei genau drei Zeilen gibt es nichts aufzuklappen', () => {
    const { container } = zeige({ myTasks: vier().slice(0, 4) })
    expect(zeilenTexte(container)).toEqual(['Aufgabe 2', 'Aufgabe 3', 'Aufgabe 4'])
    expect(mehr(container)).toBeNull()
  })

  it('ein Tipp öffnet das Blatt genau dieser Aufgabe', () => {
    const { container, dispatch } = zeige({ myTasks: vier() })
    fireEvent.click(container.querySelector('.start-spalte > .start-liste .start-zeile')!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'openMyTask', id: 'T2' })
  })

  /** Ein eigener Trolley-Termin (T121, Phase 7) in `n` Tagen — ohne Zusage, also nie die große Karte. */
  const trolley = (n: number): Partial<AppState> => ({
    trolleys: [{ id: 'tr1', name: 'Trolley 1', ort: '', hinweis: '' }],
    trolleyTermine: [
      {
        id: 'r1', trolleyId: 'tr1', datum: new Date(inTagen(n)).toISOString().slice(0, 10),
        von: '09:00', bis: '11:00', pid: 'p-a', partner: null, gemeinsam: false,
      },
    ],
  })

  /*
   * Auf dem Start trug keine Zeile einen Stand: „Do., 17.9. · Mikrofone" sagte
   * nicht, ob das noch zu bestätigen ist. Jetzt steht er als Wort dahinter —
   * dieselben Wörter wie unter „Meine Aufgaben".
   */
  it('jede Aufgabe nennt ihren Stand als Wort: „Zu bestätigen", „Bestätigt" (mit Haken), „Verhindert"', () => {
    const { container } = zeige({
      myTasks: [
        task({ id: 'T1' }),
        task({ id: 'T2', title: 'Offen', at: inTagen(1) }),
        task({ id: 'T3', title: 'Zugesagt', at: inTagen(2), status: 'bestätigt' }),
        task({ id: 'T4', title: 'Abgesagt', at: inTagen(3), status: 'verhindert' }),
      ],
    })
    expect(zeilen(container).map((z) => z.querySelector('.zusage-stand')?.textContent)).toEqual([
      t.dashZuBest,
      t.bestaetigt,
      t.verhindertChip,
    ])
    // Der Haken steht allein beim Bestätigten — an einer offenen Zeile läse er sich wie „erledigt".
    expect(zeilen(container).map((z) => z.querySelector('.zusage-stand svg') !== null)).toEqual([false, true, false])
    // Was die Zeile sagt, bleibt für sich: Der Stand steht daneben, nicht darin.
    expect(zeilenTexte(container)).toEqual(['Offen', 'Zugesagt', 'Abgesagt'])
  })

  it('Gegenprobe: Ein Trolley-Termin trägt keinen Stand — dort gibt es nichts zu bestätigen', () => {
    const { container } = zeige({ myTasks: [task({ id: 'T1' })], ...trolley(3) })
    expect(zeilenTexte(container)).toEqual([`${t.privZeugnis} · 09:00–11:00`])
    expect(zeilen(container)[0]!.querySelector('.zusage-stand')).toBeNull()
  })

  it('dazwischen, nach dem Tag, die eigenen Trolley-Termine — ein Tipp führt zu den Trolleys', () => {
    const { container, dispatch } = zeige({ myTasks: vier(), ...trolley(3) })
    // Am selben Tag steht die Aufgabe vorn.
    expect(zeilenTexte(container)).toEqual(['Aufgabe 2', 'Aufgabe 3', `${t.privZeugnis} · 09:00–11:00`])
    fireEvent.click(zeilen(container)[2]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setFsBereich', bereich: 'trolleys' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'programm', thema: 'predigtdienst' })
  })

  it('ein Trolley-Termin zählt als Zeile — ist er die vierte, steht er hinter „Alle zeigen" an seinem Tag', () => {
    const { container } = zeige({ myTasks: vier().slice(0, 4), ...trolley(5) })
    expect(zeilenTexte(container)).toEqual(['Aufgabe 2', 'Aufgabe 3', 'Aufgabe 4'])
    fireEvent.click(mehr(container)!)
    expect(zeilenTexte(container)).toEqual(['Aufgabe 2', 'Aufgabe 3', 'Aufgabe 4', `${t.privZeugnis} · 09:00–11:00`])
    cleanup()
    // Mitten zwischen den Aufgaben steht er aufgeklappt an seinem Tag, nicht am Ende.
    const mitten = zeige({ myTasks: vier(), ...trolley(3) }).container
    fireEvent.click(mehr(mitten)!)
    expect(zeilenTexte(mitten)).toEqual(['Aufgabe 2', 'Aufgabe 3', `${t.privZeugnis} · 09:00–11:00`, 'Aufgabe 4', 'Aufgabe 5'])
  })

  it('auch ohne Aufgabe steht der Trolley-Termin da', () => {
    const { container } = zeige(trolley(2))
    expect(container.querySelector('.start-leer')).not.toBeNull()
    expect(zeilenTexte(container)).toEqual([`${t.privZeugnis} · 09:00–11:00`])
  })

  /*
   * „Du bist dran" aus einem Weiteren Plan stand nur im Plan selbst — auf Start
   * und unter „Meine Aufgaben" fehlte es, ein Trolley-Termin dagegen stand da.
   */
  it('eine Woche, in der man in einem Weiteren Plan selbst dran ist, steht als Zeile da — ein Tipp führt zu den Plänen', () => {
    const montag = (n: number): string => {
      const d = new Date(inTagen(n))
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    const woche = montag(7)
    const plan = { id: 'pl1', name: 'Grundreinigung', von: montag(0), bis: montag(21), entwurf: false }
    const { container, dispatch } = zeige({
      plaene: [plan],
      planEintraege: [{ id: 'e1', planId: 'pl1', datum: woche, grp: null, pid: ICH.id }],
    })
    const zeile = zeilen(container).find((z) => z.textContent?.includes('Grundreinigung'))!
    expect(zeile.querySelector('.start-zeile-text')?.textContent).toBe(`Grundreinigung · ${wochenSpanne(woche, 'de')}`)
    expect(zeile.querySelector('.zusage-stand')).toBeNull()
    // Vorn kein Tag: Der Montag der Woche ist kein Termin, die Spanne steht in der Zeile.
    expect(zeile.querySelector('.start-zeile-tag')?.textContent).toBe('')
    fireEvent.click(zeile)
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'programm', thema: 'weitere' })
  })

  it('die Zeile trennt wie der Titel der großen Karte — der Programmpunkt nach der Sprache des Programms, die Rolle nach der des Lesers', () => {
    // Seit dem 29.10.2026 bricht die Zeile um, statt mit „…" zu enden. Russische
    // App, deutsche Versammlung: „Versammlungsbibelstudium" trennte nach
    // russischen Regeln gar nicht — und die russische Rolle daneben darf nicht
    // nach deutschen Regeln trennen (Review 29.10.2026).
    const aufgaben = [
      task({ id: 'T1', at: inTagen(1) }),
      task({ id: 'T2', title: 'Versammlungsbibelstudium', rolle: 'Leser', at: inTagen(2) }),
      task({ id: 'T3', title: '', rolle: 'Mikrofone', at: inTagen(3) }),
    ]
    const { container } = zeige({ myTasks: aufgaben, lang: 'ru', congLang: 'de' })
    const texte = zeilen(container).map((z) => z.querySelector('.start-zeile-text')!)
    const punktUndRolle = texte[0]!
    const nurRolle = texte[1]!
    const punkt = punktUndRolle.querySelector('[lang]')
    expect(punkt?.getAttribute('lang')).toBe('de')
    expect(punkt?.textContent).toBe('Versammlungsbibelstudium')
    // Die Rolle steht hinter dem Punkt, außerhalb seiner Sprache.
    expect(punktUndRolle.textContent).toBe(`Versammlungsbibelstudium · ${makeTr('ru')('Leser')}`)
    expect(punktUndRolle.hasAttribute('lang')).toBe(false)
    // Ohne Programmpunkt gar kein eigenes `lang`, wie oben auf der Karte.
    expect(nurRolle.querySelector('[lang]')).toBeNull()
  })
})

describe('Diese Woche in der Versammlung', () => {
  it('nennt die Zusammenkünfte und die Treffpunkte der eigenen Gruppe, nicht die fremder', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0)) // Montag
    try {
      const woche = { ...laufendeWoche(), start: '2026-09-07' }
      const eigene: FsInstance = { id: 'g1', ruleId: 'g1', grp: 'g1', wd: 6, time: '09:30', place: 'Bei Albrechts', leader: '' }
      const fremde: FsInstance = { ...eigene, id: 'g2', ruleId: 'g2', grp: 'g2', place: 'Anderswo' }
      const { container } = zeige({
        weeks: [woche],
        fsWeeks: [[fremde, eigene]],
        persons: [{ ...ICH, grp: 'g1' }],
        groups: [
          { id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null },
          { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null },
        ],
      })
      const was = [...container.querySelectorAll('.start-woche .start-zeile-text')].map((z) => z.textContent)
      expect(was).toEqual([t.tabMid, 'Gruppe 1 · Bei Albrechts', t.tabWe])
    } finally {
      vi.useRealTimers()
    }
  })

  it('… und die der Gruppe, die man leitet — wie im Predigtdienst (`eigeneGruppen`)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0)) // Montag
    try {
      const woche = { ...laufendeWoche(), start: '2026-09-07' }
      const geleitet: FsInstance = { id: 'g2', ruleId: 'g2', grp: 'g2', wd: 6, time: '09:30', place: 'Anderswo', leader: '' }
      const { container } = zeige({
        weeks: [woche],
        fsWeeks: [[geleitet]],
        persons: [{ ...ICH, grp: 'g1' }],
        groups: [
          { id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null },
          { id: 'g2', name: 'Gruppe 2', overseerId: ICH.id, assistantId: null },
        ],
      })
      const was = [...container.querySelectorAll('.start-woche .start-zeile-text')].map((z) => z.textContent)
      expect(was).toEqual([t.tabMid, 'Gruppe 2 · Anderswo', t.tabWe])
    } finally {
      vi.useRealTimers()
    }
  })

  it('ein Ort bleibt, wie er dasteht — auch wenn eine Übersetzerregel auf ihn passt', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0)) // Montag
    try {
      const woche = { ...laufendeWoche(), start: '2026-09-07' }
      const ort: FsInstance = { id: 'v1', ruleId: 'v1', grp: null, wd: 6, time: '09:30', place: 'mit Auto ab Saal', leader: '' }
      const { container } = zeige({ lang: 'en', weeks: [woche], fsWeeks: [[ort]] })
      const was = [...container.querySelectorAll('.start-woche .start-zeile-text')].map((z) => z.textContent)
      expect(was).toContain(`${dict('en').fsVers} · mit Auto ab Saal`)
    } finally {
      vi.useRealTimers()
    }
  })

  it('der Ort steht in der Sprache des Lesers — wie im Programm', () => {
    // Bis zum 15.10.2026 stand hier „Congregation field service meeting ·
    // Königreichssaal": Der Vorgabewert steht im Wörterbuch, nur der Start
    // ließ ihn aus.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0)) // Montag
    try {
      const woche = { ...laufendeWoche(), start: '2026-09-07' }
      const saal: FsInstance = { id: 'v1', ruleId: 'v1', grp: null, wd: 6, time: '09:30', place: 'Königreichssaal', leader: '' }
      const { container } = zeige({ lang: 'en', weeks: [woche], fsWeeks: [[saal]] })
      const en = makeTr('en')
      expect(en('Königreichssaal')).not.toBe('Königreichssaal')
      const was = [...container.querySelectorAll('.start-woche .start-zeile-text')].map((z) => z.textContent)
      expect(was).toContain(`${dict('en').fsVers} · ${en('Königreichssaal')}`)
    } finally {
      vi.useRealTimers()
    }
  })
})

/* ---- Die Planungs-Karte (T95) ---------------------------------------------- */

/**
 * Montag, 7. September 2026, 9 Uhr. Die Karte fragt, was **ansteht** — ohne
 * festen Tag hinge jede Zahl davon ab, an welchem Wochentag der Test läuft.
 */
const MONTAG = new Date(2026, 8, 7, 9, 0)
const WOCHEN = ['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'] as const
const [W1, W2] = WOCHEN

/** Wer die Plätze der Testwochen übernehmen kann — genug, dass nichts „nicht besetzbar" ist. */
const qualifiziert = (id: string, fn: string, ...bereiche: string[]): Person => {
  const priv = emptyQualifications()
  for (const b of bereiche) privSetzen(priv, b, true)
  return { id, fn, ln: 'Test', role: 'verkuendiger', female: false, priv }
}
const LEUTE: Person[] = [
  { ...ICH, priv: { ...emptyQualifications(), bibellesung: true, [serviceQualKey('mik')]: true } },
  qualifiziert('p-b', 'Bruno', serviceQualKey('mik')),
  qualifiziert('p-c', 'Carl', serviceQualKey('mik')),
]

/**
 * Eine Woche, wie der Import sie ablegt: Wochenspanne statt Termin im
 * `date`-Feld, der Tag kommt aus den Zusammenkunftszeiten (Di 19:00 · So 10:00).
 * Offen: eine Bibellesung und zwei Mikrofone unter der Woche, zwei Mikrofone am
 * Wochenende — fünf Plätze.
 */
function importiert(start: string): Week {
  const range = `Woche ab ${start}`
  return {
    range, book: '', start, 
    mid: {
      date: range, end: '',
      sections: [{
        label: 'X', farbe: 'petrol',
        items: [{ iid: 'i1', num: 1, title: 'Bibellesung', meta: '', names: [{ name: '', bereichsKey: 'bibellesung' }] }],
      }],
      helpers: { mik: [] },
    },
    we: { date: range, end: '', sections: [], helpers: { mik: [] } },
  }
}

/** Dieselbe Woche, vollständig besetzt. */
function besetzt(start: string): Week {
  const w = importiert(start)
  platz(w).name = 'Anton Alt'
  platz(w).pid = 'p-a'
  w.mid.helpers.mik = [{ name: 'Bruno Test', pid: 'p-b' }, { name: 'Carl Test', pid: 'p-c' }]
  w.we.helpers.mik = [{ name: 'Bruno Test', pid: 'p-b' }, { name: 'Carl Test', pid: 'p-c' }]
  return w
}

/** Alle Plätze dieser Wochen bestätigt — wer zugesagt hat, weiß Bescheid. */
function allesBestaetigt(weeks: Week[]): ConfirmationMap {
  const map: ConfirmationMap = {}
  for (const w of weeks) {
    const start = w.start
    map[platzKey(w)] = 'bestätigt'
    for (const tab of ['mid', 'we'] as const) {
      for (const pos of [0, 1]) map[helferKey(start, tab, 'mik', pos)] = 'bestätigt'
    }
  }
  return map
}

/** Alle Plätze dieser Wochen als gesendet — über das Tagebuch, nicht über Zusagen. */
function allesGesendet(weeks: Week[]): Record<string, string> {
  const log: Record<string, string> = {}
  const eintrag = (key: string, name: string) => (log[sentKey(key, name)] = '2026-09-01T08:00:00Z')
  for (const w of weeks) {
    eintrag(platzKey(w), 'Anton Alt')
    for (const tab of ['mid', 'we'] as const) {
      eintrag(helferKey(w.start, tab, 'mik', 0), 'Bruno Test')
      eintrag(helferKey(w.start, tab, 'mik', 1), 'Carl Test')
    }
  }
  return log
}

/** Ein Planer mit festem Tag, vier geladenen Wochen und genug Leuten. */
function planer(over: Partial<AppState> = {}) {
  return zeige({
    admin: true,
    persons: LEUTE,
    fsWeeks: [],
    ...over,
  })
}

/** Was ein Chip sagt — „Offen: 5" —, oder null, wenn es ihn nicht gibt. */
const chip = (root: Element, art: 'probleme' | 'offen' | 'senden') =>
  root.querySelector(`.dash-chip[data-art="${art}"]`)?.textContent ?? null

/** „Holen" auf der Karte — derselbe Knopf wie bei den Wochen. */
const importKnopf = (root: Element) => root.querySelector<HTMLButtonElement>('.dash-plan-vorrat button')

/** Ein Knopf im Blatt „Programm holen", nach seiner Beschriftung — das Blatt hängt an `body` (Portal). */
const blattKnopf = (text: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent === text)
/** Das Blatt „Programm holen", falls offen. */
const holenBlatt = () => document.body.querySelector('[role="dialog"]')

describe('Die Planungs-Karte gehört dem Planer — und steht bei ihm gleich daneben (T95)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MONTAG)
  })
  afterEach(() => vi.useRealTimers())

  it('ein Verkündiger sieht sie nicht — er dürfte den Screen dahinter gar nicht betreten', () => {
    const { container } = zeige({ admin: false, weeks: [importiert(W1)] })
    expect(container.querySelector('.dash-planung')).toBeNull()
    expect(container.querySelector('.dash-plan')).toBeNull()
  })

  it('ein Gruppenaufseher auch nicht — seine Treffpunkte plant er in Planen', () => {
    const { container } = zeige({
      admin: false,
      weeks: [importiert(W1)],
      groups: [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-a', assistantId: null }],
    })
    expect(container.querySelector('.dash-planung')).toBeNull()
  })

  it('beim Planer steht sie in einer eigenen Spalte neben den eigenen Aufgaben', () => {
    // Bis T95 stand die Arbeit des Planers als letzte Zeile unter seinem
    // eigenen Verkündiger-Teil. Seit T121 steht sie daneben — am Handy darunter.
    const { container } = planer({ weeks: [importiert(W1)], myTasks: [task()] })
    const spalten = [...container.querySelectorAll('.start-spalten.is-planer > .start-spalte')]
    expect(spalten).toHaveLength(2)
    expect(spalten[0]!.querySelector('.aufgabe-karte')).not.toBeNull()
    expect(spalten[1]!.querySelector('.dash-planung')).not.toBeNull()
  })

  it('… und unter ihr die Woche der Versammlung — links war die Spalte lang, rechts halb leer (29.10.2026)', () => {
    const { container } = planer({ weeks: [importiert(W1)], myTasks: [task()] })
    const [links, rechts] = [...container.querySelectorAll('.start-spalten.is-planer > .start-spalte')]
    expect(links!.querySelector('.start-woche')).toBeNull()
    // Unter der Planung, nicht davor: Sie ist die Arbeit, die Woche die Auskunft.
    expect([...rechts!.children].map((k) => k.className)).toEqual(['dash-planung', 'start-woche'])
  })

  it('„Zum Vormerken" steht auch beim Planer — in einem eigenen Block, nicht in dem der Woche (T242)', () => {
    // `.start-woche` blendet `dashboard.css` beim Planer am Handy aus: Die
    // Woche sieht er dort, wo er sie plant. Der Kongress im Herbst gehört nicht dazu.
    const { container } = planer({ weeks: [importiert(W1)], vorgemerkteAnlaesse: [{ id: 'a1', woche: '2027-03-22', art: 'mem', von: '2027-03-22' }] })
    const rechts = container.querySelector('.start-spalten.is-planer > .start-spalte:last-child')!
    expect([...rechts.children].map((k) => k.className)).toEqual(['dash-planung', 'start-woche', 'start-vormerkungen'])
    expect(rechts.querySelector('.start-vormerkungen')?.textContent).toContain(t.memWoche)
  })

  it('wer nicht plant, hat die Woche in seiner einen Spalte unter den eigenen Aufgaben', () => {
    const { container } = zeige({ admin: false, weeks: [importiert(W1)], myTasks: [task()] })
    const spalten = [...container.querySelectorAll('.start-spalten > .start-spalte')]
    expect(spalten).toHaveLength(1)
    expect(spalten[0]!.lastElementChild?.className).toBe('start-woche')
  })

  it('„Alle Wochen" führt zu den Wochen — ohne Platz für die Spalte auf ihre Seite, mit Start als Herkunft', () => {
    // jsdom kennt keine Breite: Hier gilt die Fassung des Handys. Die Wochen
    // haben seit T144 eine eigene Seite unter der Wahl von „Planung".
    const { container, dispatch } = planer({ weeks: [importiert(W1)] })
    fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === t.alleWochen)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'wochen', von: 'start' })
  })

  it('… und wo die Wochen neben den Plan passen, ins Planen — Zurück führt dann wieder nach Start', () => {
    const vorher = window.matchMedia
    window.matchMedia = vi.fn((abfrage: string) => ({ matches: abfrage === '(min-width: 1400px)' })) as unknown as typeof window.matchMedia
    try {
      const { container, dispatch } = planer({ weeks: [importiert(W1)] })
      fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === t.alleWochen)!)
      expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte', von: 'start' })
    } finally {
      window.matchMedia = vorher
    }
  })
})

describe('Eine Zeile je Woche, in der etwas zu tun ist', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MONTAG)
  })
  afterEach(() => vi.useRealTimers())

  /** Vier Wochen: die erste frisch importiert, die übrigen fertig und bestätigt. */
  const ersteOffen = (): Week[] => [importiert(W1), ...WOCHEN.slice(1).map(besetzt)]

  it('nennt die Woche und die offenen Plätze — mit dem Wort der Wochen beim Planen', () => {
    const weeks = ersteOffen()
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    const zeilen = container.querySelectorAll('.dash-plan-woche')
    expect(zeilen).toHaveLength(1)
    expect(zeilen[0]!.querySelector('.dash-plan-range')?.textContent).toBe(`Woche ab ${W1}`)
    expect(chip(zeilen[0]!, 'offen')).toBe(fill(t.lageOffen, { n: 5 }))
    // Nur, was zutrifft: keine Probleme, nichts zu senden.
    expect(chip(zeilen[0]!, 'probleme')).toBeNull()
    expect(chip(zeilen[0]!, 'senden')).toBeNull()
  })

  it('über den Chips der Saal als Balken, daneben die Zahl der Spur bei den Wochen (29.10.2026)', () => {
    // Die erste Woche frisch importiert: fünf Plätze, keiner besetzt.
    const weeks = ersteOffen()
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    const zeile = container.querySelector('.dash-plan-woche')!
    const balken = zeile.querySelector('.saal-balken')
    expect(balken?.getAttribute('role')).toBe('img')
    expect(balken?.getAttribute('aria-label')).toBe(zahlBinden(`${t.saalBesetzung}: 0/5`))
    // Alles offen: ein einziger gestrichelter Teil, keine leeren Teile daneben.
    expect([...balken!.children].map((k) => k.className)).toEqual(['saal-balken-teil is-offen'])
    // Die Zahl steht sichtbar daneben; vorgelesen wird sie schon mit dem Balken.
    const zahl = zeile.querySelector('.dash-plan-zahl')
    expect(zahl?.textContent).toBe('0/5')
    expect(zahl?.getAttribute('aria-hidden')).toBe('true')
  })

  it('der Balken zeigt, was zugesagt ist, was wartet und wo ein Problem steht — jede Lage nach ihrem Anteil', () => {
    const weeks = WOCHEN.map(besetzt)
    // Woche 1: Anton hat zugesagt, die Mikrofone warten; Bruno ist am Sonntag weg.
    const confirmations: ConfirmationMap = { ...allesBestaetigt(weeks.slice(1)), [platzKey(weeks[0]!)]: 'bestätigt' }
    const absences: Absence[] = [{ id: 'a1', personId: 'p-b', userId: null, from: '2026-09-13', to: '2026-09-13', reason: '' }]
    const { container } = planer({ weeks, confirmations, absences })
    const balken = container.querySelector('.dash-plan-woche .saal-balken')!
    const teile = Object.fromEntries([...balken.children].map((k) => [k.className.replace('saal-balken-teil is-', ''), Number((k as HTMLElement).style.flexGrow)]))
    expect(teile).toEqual({ voll: 1, wartet: 3, problem: 1 })
    expect(balken.getAttribute('aria-label')).toBe(zahlBinden(`${t.saalBesetzung}: 5/5`))
  })

  /*
   * Betreiber 31.10.2026: Der Haken „weiß Bescheid" füllt den Balken wie eine
   * Zusage — bei 111 von 112 Personen ohne Konto bliebe er sonst blass, obwohl
   * alle Bescheid wissen. Bruno und Carl haben kein Konto.
   */
  it('wem der Planer ohne Konto Bescheid gegeben hat, füllt den Balken wie eine Zusage', () => {
    const weeks = WOCHEN.map(besetzt)
    const confirmations: ConfirmationMap = { ...allesBestaetigt(weeks.slice(1)), [platzKey(weeks[0]!)]: 'bestätigt' }
    const persoenlich = Object.fromEntries(
      (['mid', 'we'] as const).flatMap((tab) => [
        [sentKey(helferKey(W1, tab, 'mik', 0), 'Bruno Test'), '2026-09-07T10:00:00Z'],
        [sentKey(helferKey(W1, tab, 'mik', 1), 'Carl Test'), '2026-09-07T10:00:00Z'],
      ]),
    )
    const { container } = planer({ weeks, confirmations, persoenlich })
    const balken = container.querySelector('.dash-plan-woche .saal-balken')!
    const teile = Object.fromEntries([...balken.children].map((k) => [k.className.replace('saal-balken-teil is-', ''), Number((k as HTMLElement).style.flexGrow)]))
    expect(teile).toEqual({ voll: 5 })
  })

  it('Konflikt und Engpass zählen zusammen als Probleme — „Probleme: 2", nicht „1 Konflikte"', () => {
    const weeks = WOCHEN.map(besetzt)
    const absences: Absence[] = [
      // Anton hält am Dienstag die Bibellesung und ist an dem Tag weg: ein
      // Konflikt (eingeteilt, aber abwesend) — und weil nur er sie halten
      // kann, ist sie an dem Tag auch nicht besetzbar.
      { id: 'a1', personId: 'p-a', userId: null, from: '2026-09-08', to: '2026-09-08', reason: '' },
    ]
    const { container } = planer({ weeks, absences, confirmations: allesBestaetigt(weeks) })
    const karte = container.querySelector('.dash-planung')!
    expect(chip(karte, 'probleme')).toBe(fill(t.lageProbleme, { n: 2 }))
    expect(karte.textContent).not.toMatch(/1 Konflikte/)
  })

  it('nicht besetzbar zählt ebenso als Problem: an einem Tag zu wenige Leute für die Plätze (T96)', () => {
    // Nur Anton kann Mikrofone — zwei Plätze je Zusammenkunft, je einer bleibt offen.
    const weeks = ersteOffen()
    const { container } = planer({ weeks, persons: [LEUTE[0]!], confirmations: allesBestaetigt(weeks) })
    const erste = container.querySelector('.dash-plan-woche')!
    expect(chip(erste, 'probleme')).toBe(fill(t.lageProbleme, { n: 2 }))
  })

  it('eine fertig geplante Woche, von der noch niemand weiß, sagt „Zu senden" (T99)', () => {
    const weeks = WOCHEN.map(besetzt)
    // Nur die erste Woche ist noch nicht hinaus.
    const confirmations = allesBestaetigt(weeks.slice(1))
    const { container } = planer({ weeks, confirmations })
    const zeilen = container.querySelectorAll('.dash-plan-woche')
    expect(zeilen).toHaveLength(1)
    expect(chip(zeilen[0]!, 'senden')).toBe(fill(t.lageSenden, { n: 5 }))
  })

  it('offline kein „Plan senden" — Planen blendet den Knopf dann auch aus', () => {
    const weeks = WOCHEN.map(besetzt)
    const { container } = planer({ weeks, confirmations: {}, staleAt: Date.now() })
    expect(container.querySelector('.dash-chip[data-art="senden"]')).toBeNull()
  })

  it('ein Tipp öffnet Planen auf genau dieser Woche', () => {
    const weeks = [...WOCHEN.slice(0, 2).map(besetzt), importiert(WOCHEN[2]), besetzt(WOCHEN[3])]
    const { container, dispatch } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    fireEvent.click(container.querySelector('.dash-plan-woche')!)
    expect(dispatch).toHaveBeenCalledWith({
      type: 'navigate', screen: 'planen', woche: { wi: 2, tab: 'mid' }, von: 'start',
    })
  })

  it('am Donnerstag ist der Dienstag vorbei — es zählt nur noch das Wochenende', () => {
    // Der Bildschirm fragt mit dem heutigen Tag, nicht mit dem Wochenanfang.
    vi.setSystemTime(new Date(2026, 8, 10, 9, 0))
    const weeks = ersteOffen()
    const { container, dispatch } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    const erste = container.querySelector('.dash-plan-woche')!
    expect(chip(erste, 'offen')).toBe(fill(t.lageOffen, { n: 2 }))
    fireEvent.click(erste)
    // Und Planen öffnet dort, wo noch etwas zu tun ist.
    expect(dispatch).toHaveBeenCalledWith({
      type: 'navigate', screen: 'planen', woche: { wi: 0, tab: 'we' }, von: 'start',
    })
  })

  /*
   * **Jeder Bereich zählt sich.** Ein Treffpunkt ohne Leiter zählte unter den
   * offenen Plätzen der Woche mit: „30/36" am Balken und daneben „Offen: 8".
   */
  describe('die Treffpunkte haben ihre eigene Zeile', () => {
    const offenerTreffpunkt: FsInstance = { id: 'f-sa', ruleId: null, grp: null, wd: 6, time: '09:30', place: 'Saal', leader: '' }
    const zeileDerTreffpunkte = (c: HTMLElement) =>
      [...c.querySelectorAll('.dash-plan-woche')].find((z) => z.querySelector('.dash-plan-range')?.textContent === t.fsTreffpunkteTab)

    it('eine fertige Woche mit offenem Treffpunkt: keine Zeile der Woche, aber eine der Treffpunkte', () => {
      const weeks = WOCHEN.map(besetzt)
      const { container, dispatch } = planer({
        weeks, confirmations: allesBestaetigt(weeks), sentLog: allesGesendet(weeks), fsWeeks: [[], [offenerTreffpunkt]],
      })
      const zeilen = [...container.querySelectorAll('.dash-plan-woche')]
      expect(zeilen).toHaveLength(1)
      const treffpunkte = zeileDerTreffpunkte(container)!
      expect(chip(treffpunkte, 'offen')).toBe(fill(t.lageOffen, { n: 1 }))
      fireEvent.click(treffpunkte)
      expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'fs' }, von: 'start' })
    })

    it('„Offen" an der Woche ist, was ihr Balken offen zeigt — der Treffpunkt zählt nicht mit', () => {
      const weeks = [importiert(W1), ...WOCHEN.slice(1).map(besetzt)]
      const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks), fsWeeks: [[offenerTreffpunkt]] })
      const woche = [...container.querySelectorAll('.dash-plan-woche')].find((z) => z !== zeileDerTreffpunkte(container))!
      expect(chip(woche, 'offen')).toBe(fill(t.lageOffen, { n: 5 }))
      expect(woche.querySelector('.dash-plan-zahl')?.textContent).toBe('0/5')
      expect(chip(zeileDerTreffpunkte(container)!, 'offen')).toBe(fill(t.lageOffen, { n: 1 }))
    })

    it('Gegenprobe: ohne offenen Treffpunkt keine Zeile der Treffpunkte', () => {
      const weeks = WOCHEN.map(besetzt)
      const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks), sentLog: allesGesendet(weeks) })
      expect(zeileDerTreffpunkte(container)).toBeUndefined()
      expect(container.querySelector('.dash-plan-text')?.textContent).toBe(t.dashAllesZugeteilt)
    })
  })

  it('Konflikte der Gruppenbesuche stehen dabei — auch Monate voraus (T120)', () => {
    // Alles zugeteilt, aber ein Besuch am 7. November: dem ersten Samstag, an
    // dem sich die Gruppen nicht treffen. Er liegt weit hinter den vier
    // Wochen der Karte — gerade dann ist noch Zeit, ihn zu verlegen.
    const weeks = WOCHEN.map(besetzt)
    const { container, dispatch } = planer({
      weeks,
      confirmations: allesBestaetigt(weeks),
      gruppenbesuche: [{ id: 'b1', woche: '2026-11-02', grp: 'g1', pid: 'p-a' }],
    })
    expect(container.querySelector('.dash-plan-text')).toBeNull() // kein „Alles zugeteilt"
    const zeile = [...container.querySelectorAll('.dash-plan-woche')].find((z) => z.textContent?.includes(t.gbTitel))!
    expect(chip(zeile, 'probleme')).toBe(fill(t.lageProbleme, { n: 1 }))
    fireEvent.click(zeile)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setFsBereich', bereich: 'gruppenbesuche' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'planen', thema: 'predigtdienst', von: 'start' })
  })

  /*
   * **Trolleys plant niemand** (T121, Phase 7): Wer einen Partner sucht,
   * findet ihn selbst — die Karte der Planer nennt dazu nichts.
   */
  it('ein Trolley-Termin, bei dem ein Partner gesucht wird, ändert an „Alles zugeteilt" nichts', () => {
    const weeks = WOCHEN.map(besetzt)
    const { container } = planer({
      weeks,
      confirmations: allesBestaetigt(weeks),
      trolleys: [{ id: 'tr1', name: 'Trolley 1', ort: '', hinweis: '' }],
      trolleyTermine: [
        { id: 'r1', trolleyId: 'tr1', datum: '2026-09-09', von: '10:00', bis: '12:00', pid: 'p-b', partner: null, gemeinsam: false },
      ],
    })
    expect(container.querySelector('.dash-plan-text')?.textContent).toBe(t.dashAllesZugeteilt)
  })

  it('ist nichts zu tun, schrumpft sie auf eine Zeile „Alles zugeteilt"', () => {
    const weeks = WOCHEN.map(besetzt)
    const { container, dispatch } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    expect(container.querySelector('.dash-planung')).toBeNull()
    expect(container.querySelector('.dash-plan-text')?.textContent).toBe(t.dashAllesZugeteilt)
    fireEvent.click(container.querySelector('.dash-plan .dash-plan-woche')!)
    // Mit Thema: Wer zuletzt im Predigtdienst war, käme sonst dort heraus.
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte', von: 'start' })
  })
})

describe('Reichen die Programme nicht mehr, steht „Holen" gleich auf der Karte', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MONTAG)
    importNextWeek.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('eine Woche Vorrat: der Stand und der Knopf', () => {
    const weeks = [besetzt(W1)]
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    // Tag und Monat stehen gebunden (T128) — `\s` trifft beide Leerzeichen.
    expect(container.querySelector('.dash-plan-vorrat-text')?.textContent).toMatch(/^Geladen bis 13\.\sSept\. 2026$/)
    expect(importKnopf(container)?.textContent).toBe(t.holen)
  })

  it('auch der Planer holt das Programm — wer die Woche plant, holt sie (15.10.2026)', () => {
    const weeks = [besetzt(W1)]
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks), admin: false, zuteiler: true })
    expect(importKnopf(container)?.textContent).toBe(t.holen)
  })

  it('der Knopf holt die nächste Woche und legt sie vor — übernommen wird erst im Blatt', async () => {
    const neu = importiert(W2)
    importNextWeek.mockResolvedValue({ ok: true, week: neu, befunde: [] })
    const weeks = [besetzt(W1)]
    const { container, dispatch } = planer({ weeks, confirmations: allesBestaetigt(weeks), dataStatus: 'ready' })
    fireEvent.click(importKnopf(container)!)
    // Ab der zuletzt geladenen Woche, in der Versammlungssprache.
    await waitFor(() => expect(blattKnopf(t.nurUebernehmen)?.disabled).toBe(false))
    expect(importNextWeek).toHaveBeenCalledWith(W1, 'de', [])
    expect(dispatch).toHaveBeenCalledWith({ type: 'startImport' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'stopImport' })
    // Geholt ist noch nicht übernommen: Das Blatt zeigt erst, was kam.
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'addImportedWeek', week: neu })
    fireEvent.click(blattKnopf(t.nurUebernehmen)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'addImportedWeek', week: neu })
    // „Nur übernehmen" öffnet nichts und teilt nichts zu.
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'autoAssign' }))
    expect(holenBlatt()).toBeNull()
  })

  it('„Übernehmen und zuteilen" öffnet die neue Woche und besetzt ihre offenen Plätze', async () => {
    const neu = importiert(W2)
    importNextWeek.mockResolvedValue({ ok: true, week: neu, befunde: [] })
    const weeks = [besetzt(W1)]
    const { container, dispatch } = planer({ weeks, confirmations: allesBestaetigt(weeks), dataStatus: 'ready' })
    fireEvent.click(importKnopf(container)!)
    await waitFor(() => expect(blattKnopf(t.uebernehmenZuteilen)?.disabled).toBe(false))
    dispatch.mockClear()
    fireEvent.click(blattKnopf(t.uebernehmenZuteilen)!)
    // In dieser Reihenfolge: anhängen, zur neuen Woche (sie kommt ans Ende), zuteilen.
    expect(dispatch.mock.calls.map(([a]) => a)).toEqual([
      { type: 'addImportedWeek', week: neu },
      { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'mid' } },
      { type: 'autoAssign', scope: 'all', umfang: 'woche' },
    ])
  })

  it('„Abbrechen" verwirft die geholte Woche', async () => {
    const neu = importiert(W2)
    importNextWeek.mockResolvedValue({ ok: true, week: neu, befunde: [] })
    const weeks = [besetzt(W1)]
    const { container, dispatch } = planer({ weeks, confirmations: allesBestaetigt(weeks), dataStatus: 'ready' })
    fireEvent.click(importKnopf(container)!)
    await waitFor(() => expect(blattKnopf(t.nurUebernehmen)?.disabled).toBe(false))
    fireEvent.click(blattKnopf(t.abbrechen)!)
    expect(holenBlatt()).toBeNull()
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'addImportedWeek', week: neu })
  })

  it('offline fängt er gar nicht erst an', () => {
    const weeks = [besetzt(W1)]
    const { container, dispatch } = planer({ weeks, staleAt: Date.now() })
    fireEvent.click(importKnopf(container)!)
    expect(importNextWeek).not.toHaveBeenCalled()
    expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.offlineReadOnly })
  })

  it('ohne jede Woche: „Noch keine Woche geladen" — der erste Import steht aus', () => {
    const { container } = planer({ weeks: [] })
    expect(container.querySelector('.dash-plan-vorrat-text')?.textContent).toBe(t.geladenNichts)
    expect(importKnopf(container)).not.toBeNull()
  })

  it('reicht der Vorrat, steht nichts davon da', () => {
    const weeks = WOCHEN.map(besetzt)
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    expect(container.querySelector('.dash-plan-vorrat')).toBeNull()
  })
})

/* ---- Nachgezogen aus der Durchsicht (T95) ---------------------------------- */

describe('Die Karte zeigt an, wofür „Alles zugeteilt" gilt', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MONTAG)
  })
  afterEach(() => vi.useRealTimers())

  it('mit dem Zeitraum der angesehenen Wochen — dahinter kann noch Arbeit liegen', () => {
    /*
     * Die eingeklappte Karte sagte „Alles zugeteilt", geprüft waren aber nur vier
     * Wochen. Acht importierte Wochen, die ersten vier fertig: Der Satz las sich
     * wie „nichts mehr zu tun", und dahinter lagen 140 offene Plätze.
     */
    const weeks = WOCHEN.map(besetzt)
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    expect(container.querySelector('.dash-plan-text')?.textContent).toBe(t.dashAllesZugeteilt)
    expect(container.querySelector('.dash-plan-zeitraum')?.textContent).toMatch(/^7\.\sSept\.\s–\s4\.\sOkt\.\s2026$/) // formatRange setzt schmale Leerzeichen
  })
})

describe('Die Karte rechnet mit dem Tag, der gerade ist', () => {
  afterEach(() => vi.useRealTimers())

  it('am Mittwochmorgen zählt sie den Dienstag nicht mehr — auch ohne dass sich an den Wochen etwas ändert', () => {
    /*
     * Die Karte merkt sich ihre Rechnung. Das Datum stand darin, war aber keine
     * Abhängigkeit: Eine installierte App, die über Nacht im Hintergrund lag,
     * zählte am Morgen noch den Dienstag — bis jemand etwas an den Wochen
     * änderte. Jetzt liest sie den Tag beim Zurückkehren neu.
     */
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 8, 21, 0)) // Dienstagabend
    const weeks = [importiert(W1), ...WOCHEN.slice(1).map(besetzt)]
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks) })
    expect(chip(container.querySelector('.dash-plan-woche')!, 'offen')).toBe(fill(t.lageOffen, { n: 5 }))

    vi.setSystemTime(new Date(2026, 8, 9, 7, 30)) // die Nacht vergeht im Hintergrund
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(chip(container.querySelector('.dash-plan-woche')!, 'offen')).toBe(fill(t.lageOffen, { n: 2 }))
  })
})

describe('Die Wochenspanne steht in derselben Sprache wie in Planen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MONTAG)
  })
  afterEach(() => vi.useRealTimers())

  it('mit Sprachvariante der App-Sprache die Spanne der Variante', () => {
    /*
     * Planen zeigt den Kopf der Woche aus der mitgeholten Sprachvariante
     * (`useProgWeek`). Die Karte nahm die kanonische Spanne: Eine englische App
     * mit deutscher Versammlung las auf dem Start „Woche ab …" und nach dem
     * Tippen die englische Fassung.
     */
    const erste = importiert(W1)
    const jw = APP_TO_JW.en!
    erste.alt = { [jw]: { ...importiert(W1), range: 'Week of September 7' } }
    const weeks = [erste, ...WOCHEN.slice(1).map(besetzt)]
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks), lang: 'en', congLang: 'de' })
    expect(container.querySelector('.dash-plan-range')?.textContent).toBe('Week of September 7')
  })

  it('Gegenprobe: ohne Variante bleibt es bei der Spanne der Versammlung', () => {
    const weeks = [importiert(W1), ...WOCHEN.slice(1).map(besetzt)]
    const { container } = planer({ weeks, confirmations: allesBestaetigt(weeks), lang: 'en', congLang: 'de' })
    expect(container.querySelector('.dash-plan-range')?.textContent).toBe(`Woche ab ${W1}`)
  })
})

/**
 * **Was die Karte aus dem Zustand übernimmt, muss auch ankommen.**
 *
 * Die Rechnung selbst prüft `planungsstand.test.ts`. Hier geht es um den
 * Aufrufer: Gibt die Karte die Treffpunkte, die Abwesenheiten oder das
 * Versand-Tagebuch nicht weiter, rechnet sie still mit leeren Listen — die
 * häufigste Fehlerart dieses Projekts (Regel geprüft, Aufrufer nicht).
 */
describe('Die Karte gibt Treffpunkte, Abwesenheiten und Tagebuch weiter', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MONTAG)
  })
  afterEach(() => vi.useRealTimers())

  const fertig = (): Week[] => WOCHEN.map(besetzt)

  it('ein Treffpunkt ohne Leiter steht offen in der Zeile der Treffpunkte — ein Tipp öffnet sie', () => {
    const weeks = fertig()
    const offen: FsInstance = { id: 'mi', ruleId: 'mi', grp: null, wd: 3, time: '09:30', place: 'Saal', leader: '' }
    const { container, dispatch } = planer({
      weeks,
      confirmations: allesBestaetigt(weeks),
      fsWeeks: [[offen], [], [], []],
    })
    const zeile = container.querySelector('.dash-plan-woche')!
    expect(zeile.querySelector('.dash-plan-range')?.textContent).toBe(t.fsTreffpunkteTab)
    expect(chip(zeile, 'offen')).toBe(fill(t.lageOffen, { n: 1 }))
    fireEvent.click(zeile)
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'planen', woche: { wi: 0, tab: 'fs' }, von: 'start' })
  })

  it('die Zeile der Treffpunkte heißt auch dort nicht wie die der Zusammenkünfte, wo beide Wörter gleich sind', async () => {
    await loadOverlay('en')
    const weeks = fertig()
    const offen: FsInstance = { id: 'mi', ruleId: 'mi', grp: null, wd: 3, time: '09:30', place: 'Saal', leader: '' }
    const { container } = planer({ lang: 'en', weeks, confirmations: allesBestaetigt(weeks), fsWeeks: [[offen], [], [], []] })
    const titel = container.querySelector('.dash-plan-woche .dash-plan-range')?.textContent
    expect(titel).toBe(dict('en').awTreffpunkteTitel)
    expect(titel).not.toBe(dict('en').navZusammenkuenfte)
  })

  it('ein abwesender Treffpunkt-Leiter ist ein Problem der Treffpunkte', () => {
    const weeks = fertig()
    const leitung: FsInstance = {
      id: 'mi', ruleId: 'mi', grp: null, wd: 3, time: '09:30', place: 'Saal', leader: 'Anton Alt', lpid: 'p-a',
    }
    const confirmations: ConfirmationMap = { ...allesBestaetigt(weeks), [`fs|${W1}|mi`]: 'bestätigt' }
    const absences: Absence[] = [
      { id: 'a1', personId: 'p-a', userId: null, from: '2026-09-09', to: '2026-09-09', reason: '' },
    ]
    const { container } = planer({ weeks, confirmations, absences, fsWeeks: [[leitung], [], [], []] })
    const zeile = container.querySelector('.dash-plan-woche')!
    expect(zeile.querySelector('.dash-plan-range')?.textContent).toBe(t.fsTreffpunkteTab)
    expect(chip(zeile, 'probleme')).toBe(fill(t.lageProbleme, { n: 1 }))
  })

  it('was im Tagebuch steht, ist gesendet — die Woche verschwindet von der Karte', () => {
    const weeks = fertig()
    const { container } = planer({ weeks, confirmations: {}, sentLog: allesGesendet(weeks) })
    expect(container.querySelector('.dash-planung')).toBeNull()
    expect(container.querySelector('.dash-plan-text')?.textContent).toBe(t.dashAllesZugeteilt)
  })
})
