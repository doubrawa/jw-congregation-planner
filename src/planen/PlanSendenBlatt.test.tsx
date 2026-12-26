/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { fsTaskKey } from '../data/fs'
import { emptyQualifications } from '../data/helpers'
import { sentKey } from '../data/planung/schluessel'
import { APP_LANGS } from '../i18n/langs'
import { dict, loadOverlay } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import type { FsInstance, Group, PartItem, Person, Service, Week } from '../data/types'
import type { PlanArt } from './planen-raster'
import { PlanenAktionen } from './PlanenAktionen'
import { useErinnern } from './wochen-versand'

/**
 * **Plan senden** (T121, Phase 5c, Entwurf `GSenden`) — das Blatt hinter dem
 * Knopf der Aktionsleiste. Es ist die einzige Stelle, an der eine Nachricht an
 * die halbe Versammlung ausgelöst wird; geprüft wird deshalb, was man nicht
 * sieht:
 *
 *  1. Den Knopf hat nur, wer senden darf — jeder andere bekäme von der
 *     Function ein 403, und ein Knopf, der verlässlich scheitert, ist
 *     schlimmer als keiner. Der Gruppenaufseher sendet die Treffpunkte seiner
 *     Gruppe (seit Phase 5e hier statt im eigenen Kasten).
 *  2. Es sagt, **wie viele** noch nichts wissen, bei den letzten mit Namen,
 *     Tag und Aufgabe; Vergangenes zählt nicht mehr.
 *  3. Ist nichts zu tun, lässt sich nichts drücken.
 *  4. Wer kein Konto hat, bleibt danach **sichtbar** stehen — den muss der
 *     Planer persönlich ansprechen, und ein Toast wäre nach drei Sekunden weg.
 *     Er gehört zu seiner Woche: Beim Blättern verschwindet er.
 */

const t = dict('de')

const sendPlan = vi.fn()
const erinnerungSenden = vi.fn()
/** Wann die Woche geschrieben ist — sofort, außer ein Fall hält es auf. */
const wocheGeschrieben = vi.fn((_woche: string) => Promise.resolve())
const ausstehendesSchreiben = vi.fn()
vi.mock('../lib/daten/versand', () => ({
  sendPlan: (w: string, heute: string, bereich: string) => sendPlan(w, heute, bereich),
  erinnerungSenden: (w: string, heute: string) => erinnerungSenden(w, heute),
}))
vi.mock('../lib/daten/wochen', () => ({
  wocheGeschrieben: (w: string) => wocheGeschrieben(w),
}))
vi.mock('../app/persist', () => ({ ausstehendesSchreiben: () => ausstehendesSchreiben() }))
vi.mock('../app/hydrate', () => ({ loadAndHydrate: vi.fn(() => Promise.resolve()) }))

// Das Blatt lässt sich nach unten wegwischen; die Geste fragt zuerst, ob wir am
// Schreibtisch sitzen. jsdom kennt matchMedia nicht — hier: kein Schreibtisch.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia

const MONTAG = '2026-09-07'
const DIENSTE: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 1, groups: false }]

const person = (id: string, fn: string, ln: string): Person => ({
  id, fn, ln, role: 'aeltester', female: false, priv: emptyQualifications(),
})
const AUFSEHER = person('p-ov', 'Olaf', 'Overseer')
const GRUPPEN: Group[] = [
  { id: 'g1', name: 'Gruppe 1', overseerId: AUFSEHER.id, assistantId: null },
  { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null },
]

const punkt = (iid: string, titel: string, name: string): PartItem => ({ iid, title: titel, mins: 5, names: [{ name }] })

function woche(namen: string[] = ['A. Berg']): Week {
  return {
    range: '7.–13. September', book: '', start: MONTAG,
    mid: {
      date: '', end: '',
      sections: [{ label: 'SCHÄTZE AUS GOTTES WORT', farbe: 'petrol', items: namen.map((n, i) => punkt(`i${i}`, `Punkt ${i}`, n)) }],
      helpers: {},
    },
    we: { date: '', end: '', sections: [], helpers: {} },
  }
}

const key = (i: number) => `${MONTAG}|mid|part|i${i}|0`

const stand = (over: Partial<AppState>): AppState => ({
  ...demoZustand(),
  dataStatus: 'ready', congregationId: 'c1', userId: 'u1', admin: true,
  persons: [AUFSEHER], groups: GRUPPEN, services: DIENSTE,
  weeks: [woche()], fsWeeks: [[]], week: 0, confirmations: {}, sentLog: {},
  congregation: { name: 'Test', hall: 'Saal', times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
  ...over,
})

/** Die Aktionsleiste — das Blatt noch zu. */
function leiste(over: Partial<AppState> = {}, art: PlanArt = 'zusammenkuenfte') {
  const dispatch = vi.fn()
  function Buehne({ s }: { s: AppState }) {
    const store = useStaticStore(s)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={s}>
            <PlanenAktionen art={art} leiste />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  const { container, rerender } = render(<Buehne s={stand(over)} />)
  /*
   * Neuer Zustand, **derselbe** eingehängte Baustein — genau die Lage beim
   * Blättern: Die Leiste wird nicht neu eingehängt, wenn die Woche wechselt.
   * Ein `render()` mit anderen Daten prüfte das nicht, weil es den inneren
   * Zustand mit zurücksetzt.
   */
  const wechsle = (o: Partial<AppState>) => rerender(<Buehne s={stand(o)} />)
  return { container, dispatch, wechsle }
}

/** Die Leiste mit offenem Blatt. */
function zeige(over: Partial<AppState> = {}, art: PlanArt = 'zusammenkuenfte') {
  const l = leiste(over, art)
  const oeffnen = () => fireEvent.click(l.container.querySelector('.aktion-haupt')!)
  oeffnen()
  return { ...l, oeffnen }
}

const blatt = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const zeilen = () => [...blatt().querySelectorAll<HTMLElement>('.senden-zeile')]
const namen = () => zeilen().map((z) => z.querySelector('.senden-name')?.textContent)
const senden = () => blatt().querySelector<HTMLButtonElement>('.sheet-fuss .knopf-haupt')!
const ausgang = () => blatt().querySelector<HTMLButtonElement>('.sheet-fuss .knopf-leise')!

beforeEach(() => {
  // Montagmorgen der Testwoche: Vergangenes geht nicht hinaus (T77).
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  erinnerungSenden.mockReset()
  sendPlan.mockReset()
  sendPlan.mockResolvedValue({ personen: 1, ohneKonto: [] })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Wer den Knopf bekommt', () => {
  it('der Admin und der Planer — sie senden jeden Bereich', () => {
    expect(leiste().container.querySelector('.aktion-haupt')).not.toBeNull()
    cleanup()
    expect(leiste({ admin: false, zuteiler: true }).container.querySelector('.aktion-haupt')).not.toBeNull()
  })

  it('ein Verkündiger nicht — die Function wiese ihn ohnehin ab', () => {
    const { container } = leiste({ admin: false, zuteiler: false, personId: 'p-x' })
    expect(container.querySelector('.aktion-haupt')).toBeNull()
  })

  it('auf altem Stand niemand — es ginge an der Momentaufnahme vorbei hinaus', () => {
    expect(leiste({ staleAt: 1_700_000_000_000 }).container.querySelector('.aktion-haupt')).toBeNull()
    cleanup()
    const aufseher: Partial<AppState> = { admin: false, zuteiler: false, personId: AUFSEHER.id, staleAt: 1_700_000_000_000 }
    expect(leiste(aufseher, 'treffpunkte').container.querySelector('.aktion-haupt')).toBeNull()
  })
})

describe('Der Gruppenaufseher sendet die Treffpunkte seiner Gruppe (4.10.2026)', () => {
  const treffpunkt = (id: string, grp: string, leader: string): FsInstance =>
    ({ id, ruleId: null, grp, wd: 6, time: '09:30', place: 'Saal', leader })
  const GRUPPENAUFSEHER: Partial<AppState> = {
    admin: false, zuteiler: false, personId: AUFSEHER.id,
    weeks: [woche()],
    fsWeeks: [[treffpunkt('f1', 'g1', 'C. Dorn'), treffpunkt('f2', 'g2', 'E. Falk')]],
  }

  it('nur was seine Gruppe betrifft — nicht die Zusammenkunft, nicht die andere Gruppe', () => {
    const { container } = zeige(GRUPPENAUFSEHER, 'treffpunkte')
    expect(container.querySelector('.aktion-haupt .zahl-marke')?.textContent).toBe('1')
    expect(blatt().querySelector('.senden-satz')?.textContent).toBe(fill(t.fsSendenOffen, { n: 1 }))
    expect(namen()).toEqual(['C. Dorn'])
  })

  it('ohne die Spur der Zusammenkunft — sie betrifft ihn nicht', () => {
    zeige(GRUPPENAUFSEHER, 'treffpunkte')
    expect(blatt().querySelector('.spur')).toBeNull()
  })

  /** Der Anfang von „Zuletzt gesendet {zeit}" — die Zeit selbst hängt an der Uhr. */
  const ZULETZT = t.planSendenZuletzt.split('{zeit}')[0]!

  it('hat er alles gesendet, sagt der Satz es für seine Gruppe — samt der Zeit', () => {
    zeige(
      { ...GRUPPENAUFSEHER, sentLog: { [sentKey(fsTaskKey(MONTAG, 'f1'), 'C. Dorn')]: '2026-09-05T10:00:00Z' } },
      'treffpunkte',
    )
    expect(blatt().querySelector('.senden-satz')?.textContent).toBe(t.fsSendenAlle)
    expect(blatt().textContent).toContain(ZULETZT)
  })

  it('ein Versand an die andere Gruppe ist nicht seiner', () => {
    zeige(
      { ...GRUPPENAUFSEHER, sentLog: { [sentKey(fsTaskKey(MONTAG, 'f2'), 'E. Falk')]: '2026-09-05T10:00:00Z' } },
      'treffpunkte',
    )
    expect(blatt().querySelector('.senden-satz')?.textContent).toBe(fill(t.fsSendenOffen, { n: 1 }))
    expect(blatt().textContent).not.toContain(ZULETZT)
  })

  it('der Planer dagegen sieht die Spur der Woche', () => {
    zeige()
    expect(blatt().querySelector('.spur')).not.toBeNull()
  })
})

describe('Jeder Bereich sendet nur sich', () => {
  /*
   * Wer die Treffpunkte fertig hatte und sendete, schickte den halbfertigen
   * Plan der Zusammenkünfte mit — und umgekehrt. Danach löst jedes Umteilen
   * dort einen Entzug aus.
   */
  const leiterAmSamstag: FsInstance = { id: 'r1', ruleId: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', leader: 'C. Dorn' }
  const BEIDE: Partial<AppState> = { weeks: [woche(['A. Berg'])], fsWeeks: [[leiterAmSamstag]] }

  it('die Zusammenkünfte zählen, nennen und senden nur Programm und Hilfsdienste', async () => {
    const { container } = zeige(BEIDE)
    expect(container.querySelector('.aktion-haupt .zahl-marke')?.textContent).toBe('1')
    expect(namen()).toEqual(['A. Berg'])
    fireEvent.click(senden())
    await waitFor(() => expect(sendPlan).toHaveBeenCalledWith(MONTAG, '2026-09-07', 'zusammenkuenfte'))
  })

  it('die Treffpunkte nur die Leiter', async () => {
    const { container } = zeige(BEIDE, 'treffpunkte')
    expect(container.querySelector('.aktion-haupt .zahl-marke')?.textContent).toBe('1')
    expect(namen()).toEqual(['C. Dorn'])
    fireEvent.click(senden())
    await waitFor(() => expect(sendPlan).toHaveBeenCalledWith(MONTAG, '2026-09-07', 'predigtdienst'))
  })

  it('über dem Titel steht, was gesendet wird', () => {
    zeige(BEIDE)
    expect(blatt().querySelector('.sheet-marke')?.textContent).toBe(t.navZusammenkuenfte)
    cleanup()
    zeige(BEIDE, 'treffpunkte')
    expect(blatt().querySelector('.sheet-marke')?.textContent).toBe(t.awTreffpunkteTitel)
  })

  it('in keiner Sprache heißt das Blatt der Treffpunkte wie das der Zusammenkünfte', async () => {
    for (const { code: lang } of APP_LANGS) {
      await loadOverlay(lang)
      zeige({ ...BEIDE, lang })
      const zusammenkuenfte = blatt().querySelector('.sheet-marke')?.textContent
      cleanup()
      zeige({ ...BEIDE, lang }, 'treffpunkte')
      expect(blatt().querySelector('.sheet-marke')?.textContent, lang).not.toBe(zusammenkuenfte)
      cleanup()
    }
  })

  it('„Zuletzt gesendet" zählt nur den eigenen Bereich', () => {
    const ZULETZT = t.planSendenZuletzt.split('{zeit}')[0]!
    const nurTreffpunkte = { [sentKey(fsTaskKey(MONTAG, 'r1'), 'C. Dorn')]: '2026-09-05T10:00:00Z' }
    zeige({ ...BEIDE, sentLog: nurTreffpunkte })
    expect(blatt().textContent).not.toContain(ZULETZT)
    cleanup()
    zeige({ ...BEIDE, sentLog: nurTreffpunkte }, 'treffpunkte')
    expect(blatt().querySelector('.senden-satz')?.textContent).toBe(t.planSendenAlle)
    expect(blatt().textContent).toContain(ZULETZT)
  })
})

describe('Wer noch nichts weiß', () => {
  it('steht mit Namen, Tag und Aufgabe da — die Zahl am Knopf', () => {
    zeige({ weeks: [woche(['A. Berg', 'B. Cohn'])] })
    expect(blatt().querySelector('.senden-satz')?.textContent).toBe(fill(t.planSendenOffen, { n: 2 }))
    expect(namen()).toEqual(['A. Berg', 'B. Cohn'])
    // Der Termin mit gebundenem Tag und Monat (T128), dahinter die Aufgabe.
    const zeile = zeilen()[0]!.querySelector('.klein-text')?.textContent ?? ''
    expect(zeile.startsWith(zahlBinden('Dienstag, 8. September'))).toBe(true)
    expect(zeile).toMatch(/ · Punkt 0$/)
    expect(senden().querySelector('.zahl-marke')?.textContent).toBe('2')
  })

  it('Termin und Punkt tragen das `lang` der Versammlung, die Rolle das des Lesers (T173)', () => {
    // Die Laufzeit-Messung öffnet das Blatt, sieht diese Liste aber nicht: Die
    // Demo-Woche hat keine oder über acht offene Meldungen (`LISTEN_GRENZE`).
    zeige({ weeks: [woche(['A. Berg'])], lang: 'ar', congLang: 'ru' })
    const teile = [...zeilen()[0]!.querySelectorAll('.klein-text [lang]')].map((el) => el.getAttribute('lang'))
    expect(teile).toEqual(['ru', 'ru'])
  })

  it('ein Treffpunkt-Leiter steht als solcher da, mit dem Ort im Termin', () => {
    const treffpunkt: FsInstance = { id: 'r1', ruleId: 'r1', grp: null, wd: 4, time: '09:30', place: 'Saal', leader: 'C. Dorn' }
    zeige({ weeks: [woche([])], fsWeeks: [[treffpunkt]] }, 'treffpunkte')
    expect(zeilen().map((z) => z.textContent)).toEqual([expect.stringContaining('C. Dorn')])
    expect(zeilen()[0]!.querySelector('.klein-text')?.textContent).toMatch(/Saal.* · Treffpunkt-Leiter$/)
  })

  it('mehrere Hilfsdienste stehen alphabetisch — nicht in der Folge des Anlegens', () => {
    const w = woche([])
    w.mid.helpers = { a: [{ name: 'T. Ton' }], b: [{ name: 'M. Mik' }] }
    zeige({
      weeks: [w],
      services: [
        { key: 'a', name: 'Ton / Video', count: 1, groups: false },
        { key: 'b', name: 'Mikrofone', count: 1, groups: false },
      ],
    })
    expect(namen()).toEqual(['M. Mik', 'T. Ton'])
  })

  it('bei vielen bleibt es beim Satz — eine Wand von Namen liest niemand', () => {
    zeige({ weeks: [woche(Array.from({ length: 12 }, (_u, i) => `P${i}. Beispiel`))] })
    expect(blatt().querySelector('.senden-liste')).toBeNull()
    expect(blatt().querySelector('.senden-satz')?.textContent).toBe(fill(t.planSendenOffen, { n: 12 }))
  })
})

describe('Was vorbei ist, zählt nicht mehr', () => {
  /*
   * Am Donnerstag zählte der Knopf noch die Plätze vom Dienstag, und die
   * Function schickte ihnen eine Nachricht über eine Zusammenkunft, die gewesen
   * ist — während die Planungs-Karte auf dem Start sie schon wegließ. Zwei
   * Zahlen für dieselbe Woche, und ein Druck verschickte mehr, als angekündigt
   * war.
   */
  const mitSonntag = (): Week => {
    const w = woche(['A. Berg'])
    w.we.helpers = { mik: [{ name: 'S. Sonntag' }] }
    return w
  }
  const donnerstag = () => vi.setSystemTime(new Date(2026, 8, 10, 9, 0))

  it('am Donnerstag nennt es nur noch das Wochenende', () => {
    donnerstag()
    const { container } = zeige({ weeks: [mitSonntag()] })
    expect(container.querySelector('.aktion-haupt .zahl-marke')?.textContent).toBe('1')
    expect(namen()).toEqual(['S. Sonntag'])
  })

  it('und schickt den Tag mit, an dem es gezählt hat', async () => {
    donnerstag()
    zeige({ weeks: [mitSonntag()] })
    fireEvent.click(senden())
    await waitFor(() => expect(sendPlan).toHaveBeenCalledWith(MONTAG, '2026-09-10', 'zusammenkuenfte'))
  })

  it('ist nur Vergangenes ungesendet, gibt es nichts mehr freizugeben', () => {
    donnerstag()
    const { container } = zeige({ weeks: [woche(['A. Berg'])] })
    expect(container.querySelector('.aktion-haupt .zahl-marke')).toBeNull()
    expect(senden().getAttribute('aria-disabled')).toBe('true')
  })
})

describe('Wer ohne Konto noch nichts weiß', () => {
  /*
   * Der Versand trägt auch die ohne Konto ins Tagebuch ein, erreicht hat er sie
   * nicht. Hier der Stand nach dem Neustart: alles „gesendet", nichts gemeldet.
   */
  const gesendet = (...plaetze: [string, string][]) =>
    Object.fromEntries(plaetze.map(([k, name]) => [sentKey(k, name), '2026-09-06T10:00:00Z']))
  const BERG = sentKey(key(0), 'A. Berg')
  const zwei: Partial<AppState> = {
    weeks: [woche(['A. Berg', 'B. Cohn'])],
    sentLog: gesendet([key(0), 'A. Berg'], [key(1), 'B. Cohn']),
    persoenlich: { [BERG]: null },
    nachrichten: {},
  }
  const satz = () => blatt().querySelector('.senden-satz')?.textContent
  const ohne = () => blatt().querySelector('.senden-ohne p')?.textContent

  it('steht mit Zahl und Namen da, samt dem Weg zu den Nachrichten — nicht „alle wissen Bescheid"', () => {
    const { dispatch } = zeige(zwei)
    expect(satz()).toBe(fill(t.planSendenOffen, { n: 1 }))
    expect(ohne()).toBe(fill(t.planSendenOhneKonto, { namen: 'A. Berg' }))
    fireEvent.click(blatt().querySelector('.senden-ohne button')!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setTab', tab: 'zusagen' })
  })

  it.each<[string, Partial<AppState>]>([
    ['als „weiß Bescheid" abgehakt', { persoenlich: { [BERG]: '2026-09-06T12:00:00Z' } }],
    ['die fertige Nachricht geschickt', { nachrichten: { [BERG]: '2026-09-06T12:00:00Z' } }],
    ['mit Konto (das Tagebuch führt nichts Persönliches)', { persoenlich: {} }],
    ['inzwischen abgesagt', { confirmations: { [key(0)]: 'verhindert' } }],
    ['der Platz hat heute jemand anderen', { persoenlich: { [sentKey(key(0), 'C. Dorn')]: null } }],
  ])('%s: alle wissen Bescheid', (_fall, over) => {
    zeige({ ...zwei, ...over })
    expect(satz()).toBe(t.planSendenAlle)
    expect(blatt().querySelector('.senden-ohne')).toBeNull()
  })

  it('Vergangenes zählt nicht mehr', () => {
    vi.setSystemTime(new Date(2026, 8, 10, 9, 0))
    zeige(zwei)
    expect(blatt().querySelector('.senden-ohne')).toBeNull()
  })

  it('ist daneben noch etwas offen, heißt es nicht „alle anderen wissen Bescheid"', () => {
    zeige({ ...zwei, sentLog: gesendet([key(0), 'A. Berg']) })
    expect(satz()).toBe(fill(t.planSendenOffen, { n: 1 }))
    expect(ohne()).toBe(fill(t.planSendenOhneKonto, { namen: 'A. Berg' }))
    expect(blatt().textContent).not.toContain(t.planSendenAndere)
  })

  it('der Gruppenaufseher sieht nur die Leiter seiner Gruppe, ohne Weg in die Zusagen', () => {
    const treffpunkt = (id: string, grp: string, leader: string): FsInstance =>
      ({ id, ruleId: null, grp, wd: 6, time: '09:30', place: 'Saal', leader })
    const eigener = fsTaskKey(MONTAG, 'f1')
    const fremder = fsTaskKey(MONTAG, 'f2')
    zeige(
      {
        admin: false, zuteiler: false, personId: AUFSEHER.id,
        fsWeeks: [[treffpunkt('f1', 'g1', 'C. Dorn'), treffpunkt('f2', 'g2', 'E. Falk')]],
        sentLog: gesendet([eigener, 'C. Dorn'], [fremder, 'E. Falk']),
        persoenlich: { [sentKey(eigener, 'C. Dorn')]: null, [sentKey(fremder, 'E. Falk')]: null },
      },
      'treffpunkte',
    )
    expect(satz()).toBe(fill(t.fsSendenOffen, { n: 1 }))
    expect(ohne()).toBe(fill(t.planSendenOhneKonto, { namen: 'C. Dorn' }))
    expect(blatt().querySelector('.senden-ohne button')).toBeNull()
  })

  it('erreicht der Versand niemanden mit Konto, nennt der Hinweis die Namen statt „nichts zu senden"', async () => {
    sendPlan.mockResolvedValue({ personen: 0, ohneKonto: ['A. Berg'] })
    const { dispatch } = zeige()
    fireEvent.click(senden())
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: fill(t.planSendenOhneKonto, { namen: 'A. Berg' }) }),
    )
  })
})

describe('In der Ansicht als andere Stufe wird nichts gesendet', () => {
  const als = (stufe: 'planer' | 'gruppenaufseher' | 'verkuendiger'): Partial<AppState> => ({
    ansicht: { stufe, gruppe: stufe === 'gruppenaufseher' ? 'g1' : null },
    fsWeeks: [[{ id: 'f1', ruleId: null, grp: 'g1', wd: 6, time: '09:30', place: 'Saal', leader: 'C. Dorn' }]],
  })

  it.each([
    ['planer', 'zusammenkuenfte'],
    ['planer', 'treffpunkte'],
    ['gruppenaufseher', 'treffpunkte'],
  ] as const)('als %s (%s): statt des Knopfs steht ein Satz', (stufe, art) => {
    const { container } = leiste(als(stufe), art)
    expect(container.querySelector('.aktion-haupt')).toBeNull()
    expect(container.querySelector('.planen-ansicht-satz')?.textContent).toBe(t.ansichtKeinVersand)
  })

  it('wo auch die Stufe keinen Knopf hätte, steht auch kein Satz', () => {
    expect(leiste(als('verkuendiger')).container.querySelector('.planen-ansicht-satz')).toBeNull()
  })

  it('ohne Ansicht steht der Knopf, kein Satz — auch bei einem Planer mit liegengebliebener Ansicht', () => {
    const { container } = leiste({ ...als('planer'), admin: false, zuteiler: true })
    expect(container.querySelector('.aktion-haupt')).not.toBeNull()
    expect(container.querySelector('.planen-ansicht-satz')).toBeNull()
  })

  /** „Jetzt erinnern" liegt in den Zusagen — derselbe Versand, derselbe Hinweis. */
  function erinnere(over: Partial<AppState>) {
    const dispatch = vi.fn()
    const s = stand(over)
    function Knopf() {
      const { erinnern } = useErinnern(woche(), '2026-09-07')
      return <button type="button" onClick={() => void erinnern()}>erinnern</button>
    }
    function Buehne() {
      const store = useStaticStore(s)
      return (
        <AppDispatchContext.Provider value={dispatch}>
          <AppStoreContext.Provider value={store}>
            <AppStateContext.Provider value={s}>
              <Knopf />
            </AppStateContext.Provider>
          </AppStoreContext.Provider>
        </AppDispatchContext.Provider>
      )
    }
    fireEvent.click(render(<Buehne />).container.querySelector('button')!)
    return dispatch
  }

  it('auch „Jetzt erinnern" schickt von dort nichts', () => {
    const dispatch = erinnere(als('planer'))
    expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.ansichtKeinVersand })
    expect(erinnerungSenden).not.toHaveBeenCalled()
  })

  it('ohne Ansicht erinnert es', async () => {
    erinnerungSenden.mockResolvedValue({ personen: 1, schonHeute: 0 })
    erinnere({})
    await waitFor(() => expect(erinnerungSenden).toHaveBeenCalledWith(MONTAG, '2026-09-07'))
  })
})

describe('Senden', () => {
  it('gibt den Bereich der Woche hinaus — über ihre Kennung, mit dem Kalendertag, an dem gezählt wurde', async () => {
    // Der Index ordnet seit T66 nur noch; die Kennung ist der Montag.
    zeige()
    fireEvent.click(senden())
    await waitFor(() => expect(sendPlan).toHaveBeenCalledWith(MONTAG, '2026-09-07', 'zusammenkuenfte'))
  })

  /*
   * **Erst draußen, was eben geändert wurde** (15.10.2026). Die Function liest
   * die Woche aus der Datenbank; ging sie los, während die letzte Zuteilung
   * noch unterwegs war oder der eben getippte Ort eines Treffpunkts gebündelt
   * wartete, verschickte sie den Stand davor.
   */
  it('sendet erst, wenn die Woche geschrieben ist — Gebündeltes geht vorher hinaus', async () => {
    let fertig: () => void = () => {}
    wocheGeschrieben.mockImplementationOnce(() => new Promise<void>((r) => (fertig = r)))
    ausstehendesSchreiben.mockClear()
    zeige()
    fireEvent.click(senden())
    await waitFor(() => expect(wocheGeschrieben).toHaveBeenCalledWith(MONTAG))
    expect(ausstehendesSchreiben).toHaveBeenCalledTimes(1)
    expect(sendPlan).not.toHaveBeenCalled()
    fertig()
    await waitFor(() => expect(sendPlan).toHaveBeenCalledWith(MONTAG, '2026-09-07', 'zusammenkuenfte'))
  })

  it('danach sagt ein Toast, wie viele benachrichtigt wurden', async () => {
    sendPlan.mockResolvedValue({ personen: 3, ohneKonto: [] })
    const { dispatch } = zeige()
    fireEvent.click(senden())
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: fill(t.toastPlanGesendet, { n: 3 }) }),
    )
  })

  it('war niemand Neues dabei, sagt er auch das', async () => {
    sendPlan.mockResolvedValue({ personen: 0, ohneKonto: [] })
    const { dispatch } = zeige()
    fireEvent.click(senden())
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.toastPlanNichts }))
  })

  it('scheitert der Aufruf, sagt es die App — statt so zu tun, als sei es getan', async () => {
    sendPlan.mockResolvedValue(null)
    const { dispatch } = zeige()
    fireEvent.click(senden())
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.toastSpeicherFehler }))
  })

  it('wer kein Konto hat, steht danach da — auch wenn das Blatt zwischendurch zu war', async () => {
    // Ein Toast wäre nach drei Sekunden weg, und ein Blatt, das beim Schließen
    // vergisst, ebenso: Die Leiste hält den Stand, bis die Woche wechselt.
    sendPlan.mockResolvedValue({ personen: 0, ohneKonto: ['A. Berg'] })
    const { oeffnen } = zeige()
    fireEvent.click(senden())
    await waitFor(() => expect(blatt().querySelector('.senden-ohne')?.textContent).toContain('A. Berg'))
    fireEvent.click(ausgang())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    oeffnen()
    expect(blatt().querySelector('.senden-ohne')?.textContent).toContain('A. Berg')
  })

  it('von dort geht es gleich zu den fertigen Nachrichten — das Blatt schließt (T241)', async () => {
    sendPlan.mockResolvedValue({ personen: 0, ohneKonto: ['A. Berg'] })
    const { dispatch } = zeige()
    fireEvent.click(senden())
    await waitFor(() => expect(blatt().querySelector('.senden-ohne button')?.textContent).toBe(t.nachrichtenSchicken))
    fireEvent.click(blatt().querySelector('.senden-ohne button')!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setTab', tab: 'zusagen' })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('bei den Treffpunkten nicht: Die Zusagen führen nur die Plätze der Zusammenkünfte', async () => {
    sendPlan.mockResolvedValue({ personen: 0, ohneKonto: ['C. Dorn'] })
    const fs = { id: 'f1', ruleId: null, grp: 'g1', wd: 6, time: '09:30', place: 'Saal', leader: 'C. Dorn' } as FsInstance
    zeige({ fsWeeks: [[fs]] }, 'treffpunkte')
    fireEvent.click(senden())
    await waitFor(() => expect(blatt().querySelector('.senden-ohne')?.textContent).toContain('C. Dorn'))
    expect(blatt().querySelector('.senden-ohne button')).toBeNull()
  })

  it('beim Blättern verschwindet er wieder — er gehört zu seiner Woche', async () => {
    // Ohne die Kennung daneben standen die Nachzügler von Woche 37 unter
    // Woche 38 — unter Namen, die dort gar nichts haben.
    sendPlan.mockResolvedValue({ personen: 1, ohneKonto: ['Karl Onto'] })
    const { wechsle } = zeige()
    fireEvent.click(senden())
    await waitFor(() => expect(blatt().querySelector('.senden-ohne')?.textContent).toContain('Karl Onto'))

    wechsle({ weeks: [{ ...woche(['C. Dorn']), start: '2026-09-14' }] })
    expect(blatt().querySelector('.senden-ohne')).toBeNull()

    // Und zurück: Er war nicht verworfen, nur der falschen Woche vorenthalten.
    wechsle({})
    expect(blatt().querySelector('.senden-ohne')?.textContent).toContain('Karl Onto')
  })

  it('ist alles gemeldet: der Satz sagt es, der Knopf ist gesperrt, der Ausgang heißt „Fertig"', () => {
    zeige({ sentLog: { [sentKey(key(0), 'A. Berg')]: '2026-08-29T10:00:00Z' } })
    expect(blatt().querySelector('.senden-satz')?.textContent).toBe(t.planSendenAlle)
    expect(senden().getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(senden())
    expect(sendPlan).not.toHaveBeenCalled()
    expect(ausgang().textContent).toBe(t.fertig)
  })

  it('sind noch welche offen und wurde schon gesendet, wissen die anderen Bescheid', () => {
    zeige({
      weeks: [woche(['A. Berg', 'B. Cohn'])],
      sentLog: { [sentKey(key(0), 'A. Berg')]: '2026-08-29T10:00:00Z' },
    })
    const zuletzt = [...blatt().querySelectorAll('.sheet-inhalt > .klein-text')].map((p) => p.textContent).at(-1)
    expect(zuletzt?.startsWith(`${t.planSendenAndere} `)).toBe(true)
    expect(ausgang().textContent).toBe(t.spaeter)
  })

  it('in einer Woche, in der noch niemand eingeteilt ist, sagt es nicht „alle wissen Bescheid"', () => {
    zeige({ weeks: [woche([])] })
    expect(blatt().querySelector('.senden-satz')).toBeNull()
    expect(senden().getAttribute('aria-disabled')).toBe('true')
  })

  it('„Später" schließt das Blatt', () => {
    zeige()
    fireEvent.click(ausgang())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})
