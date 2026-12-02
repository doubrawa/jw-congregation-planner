/** @vitest-environment jsdom */
// jsdom statt happy-dom: Hier zählt der echte Verlauf — sein `popstate` kommt wie im Browser erst nach `history.back()` (tests/dom-umgebung.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { AppState } from './context'
import { planenTitel } from './bereich'
import { ausklingen } from '../../tests/verlauf'
import { isoDay, montagVon, tagNach } from '../data/meeting-dates'
import type { WeitererPlan } from '../data/types'
import {
  WaechterAttrappe,
  attrappenEinsetzen,
  attrappenEntfernen,
  mitGeste,
  zurueckTaste,
} from '../../tests/zurueck-attrappen'

/**
 * **Zurück am Handy bleibt in der App** (4.10.2026, Variante B).
 *
 * Die App führt keinen Verlauf je Bildschirm; bis dahin legten nur Blätter und
 * das Handy-Menü einen Eintrag an. Auf jedem gewöhnlichen Bildschirm verließ
 * Zurück deshalb die App. Jetzt:
 *
 * - Ist eine Unteransicht offen (Personen-Detail, geöffneter Plan), schließt
 *   Zurück zuerst sie.
 * - Sonst führt es zu Start — ein Druck, gleich wie viele Bildschirme davor
 *   lagen: Reiter, Wochen und Bildschirmwechsel sind keine Schritte.
 * - Auf Start verlässt es die App.
 *
 * Gemessen mit dem echten Speicher, der ganzen Hülle und dem echten Verlauf von
 * jsdom. Unter allem liegt ein eigener Grundeintrag: In jsdom gehört jeder
 * ältere Eintrag zum selben Dokument, „die App verlassen" zeigt sich dort nur
 * daran, dass der Verlauf wieder auf ihm steht.
 */

vi.mock('./hydrate', () => ({ loadAndHydrate: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../lib/supabase', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  supabase: null,
  isSupabaseConfigured: false,
}))

const { AppProvider } = await import('./store')
const { AppShell } = await import('./AppShell')
const { demoZustand } = await import('../../tests/testdaten/demo-start')
const { dict } = await import('../i18n/ui')

const t = dict('de')

// jsdom kennt `matchMedia` nicht; die Wisch-Gesten fragen danach.
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia

/**
 * Ein Plan, der läuft — damit die Liste der Weiteren Pläne etwas zum Öffnen
 * hat. Ein knappes Jahr um heute, nicht bis 2099: Geöffnet steht jede seiner
 * Wochen da, und 3900 Zeilen kosteten den Test 2,5 s (31.10.2026).
 */
const DIESE_WOCHE = montagVon(isoDay(new Date()))
const PLAN: WeitererPlan = { id: 'pl-x', name: 'Winterdienst', von: tagNach(DIESE_WOCHE, -7 * 8), bis: tagNach(DIESE_WOCHE, 7 * 44 + 6), entwurf: false }

let basis = ''

/**
 * Die ganze App mit echtem Speicher, angemeldet als Planer, auf Start — mit
 * `link` (`#go=…`) so geöffnet wie von einem Push-Tipp.
 */
function zeige(over: Partial<AppState> = {}, link?: string) {
  basis = `basis-${Math.random()}`
  history.pushState({ basis }, '', link)
  const anfang: AppState = {
    ...demoZustand(),
    dataStatus: 'ready',
    congregationId: 'c1',
    userId: 'u1',
    personId: 'p1',
    admin: true,
    screen: 'start',
    confirmations: {},
    notifs: [],
    ...over,
  }
  return render(
    <AppProvider start={() => anfang}>
      <AppShell />
    </AppProvider>,
  )
}

/** Ein echter Zurück-Druck — warten, bis sein `popstate` da und alles verarbeitet ist. */
async function zurueck(): Promise<void> {
  await new Promise<void>((fertig) => {
    window.addEventListener('popstate', () => fertig(), { once: true })
    history.back()
  })
  await ausklingen()
}

const zustand = () => (history.state ?? {}) as Record<string, unknown>
/** Steht der Verlauf wieder auf dem Grundeintrag — der nächste Druck verließe die App? */
const amGrund = () => zustand().basis === basis && zustand().cpOverlay === undefined

/** Der aktive Punkt im Menü der Leiste (am Desktop). */
const aktiv = (c: HTMLElement) =>
  c.querySelector('.leiste .menue-eintrag.is-active .menue-eintrag-text')?.textContent ?? null

function klickMenue(c: HTMLElement, text: string, wo = '.leiste'): void {
  const knopf = [...c.querySelectorAll<HTMLElement>(`${wo} .menue-eintrag`)].find(
    (b) => b.querySelector('.menue-eintrag-text')?.textContent === text,
  )
  if (!knopf) throw new Error(`Kein Menüpunkt „${text}" in ${wo}`)
  fireEvent.click(knopf)
}

afterEach(async () => {
  cleanup()
  await ausklingen() // eigenes Aufräumen der Ebenen nicht in den nächsten Test tragen
})

describe('Zurück am Handy', () => {
  it('auf Start hält die App nichts fest — Zurück verlässt sie', async () => {
    zeige()
    await ausklingen()
    expect(aktiv(document.body)).toBe(t.navStart)
    expect(amGrund(), 'auf Start liegt ein Eintrag zu viel').toBe(true)
  })

  it('von einem Bildschirm führt Zurück zu Start — und von dort hinaus', async () => {
    const { container } = zeige()
    klickMenue(container, t.navPersonen)
    await ausklingen()
    expect(aktiv(container)).toBe(t.navPersonen)
    expect(zustand().cpOverlay, 'kein Eintrag für den Bildschirm').toBe(true)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'nach Start liegt noch ein Eintrag').toBe(true)
  })

  it('Bildschirmwechsel sammeln keine Schritte — ein Druck führt zu Start', async () => {
    const { container } = zeige()
    klickMenue(container, t.navPersonen)
    klickMenue(container, t.navZusammenkuenfte)
    klickMenue(container, t.navEinstellungen)
    await ausklingen()

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('das Personen-Detail schließt zuerst, dann geht es zu Start', async () => {
    const { container } = zeige()
    klickMenue(container, t.navPersonen)
    fireEvent.click(container.querySelector('.personen-zeile')!)
    await ausklingen()
    expect(container.querySelector('.person-kopf')).not.toBeNull()

    await zurueck()
    expect(container.querySelector('.person-kopf'), 'das Detail blieb offen').toBeNull()
    expect(aktiv(container)).toBe(t.navPersonen)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('eine Unteransicht der Einstellungen schließt zuerst, dann geht es zu Start', async () => {
    const { container } = zeige()
    klickMenue(container, t.navEinstellungen)
    const gruppen = [...container.querySelectorAll<HTMLElement>('.einst-zeile')].find(
      (z) => z.querySelector('.einst-zeile-name')?.textContent === t.gruppenTitel,
    )!
    fireEvent.click(gruppen)
    await ausklingen()
    expect(container.querySelector('.unteransicht-kopf')).not.toBeNull()

    await zurueck()
    expect(container.querySelector('.unteransicht-kopf'), 'die Unteransicht blieb offen').toBeNull()
    expect(aktiv(container)).toBe(t.navEinstellungen)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('ein geöffneter Plan schließt zuerst, dann die Liste, dann die Ansicht (T144)', async () => {
    const { container } = zeige({ plaene: [PLAN], planEintraege: [] })
    klickMenue(container, t.navWeiterePlaene)
    fireEvent.click(container.querySelector('.bereichstitel .planen-knopf')!)
    fireEvent.click(container.querySelector('.wp-plan-zeile')!)
    await ausklingen()
    expect(container.querySelector('.unteransicht-kopf')).not.toBeNull()

    await zurueck()
    expect(container.querySelector('.unteransicht-kopf'), 'der Plan blieb offen').toBeNull()
    expect(container.querySelector('.wp-plan-zeile')).not.toBeNull()

    // Geplant wurde aus der Ansicht heraus — dorthin führt Zurück (T144).
    await zurueck()
    expect(aktiv(container)).toBe(t.navWeiterePlaene)
    expect(container.querySelector('.bereichstitel .planen-knopf'), 'nicht zurück in der Ansicht').not.toBeNull()

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('die Zusagen der Woche schließen zuerst — Zurück führt in den Plan, in die Ansicht, dann zu Start (Phase 5g, T144)', async () => {
    // Die Spur zählt, was noch ansteht — der Tag muss vor der Testwoche liegen.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
    try {
      const { container } = zeige()
      // In den Plan über „Planen" am Titel — „Planung" führt erst zur Wahl.
      klickMenue(container, t.navZusammenkuenfte)
      fireEvent.click(container.querySelector('.bereichstitel .planen-knopf')!)
      await ausklingen()
      fireEvent.click([...container.querySelectorAll('.spur-ziel')].find((b) => b.textContent?.startsWith(t.spurZusagen))!)
      await ausklingen()
      expect(container.querySelector('.screen.zusagen')).not.toBeNull()

      await zurueck()
      expect(container.querySelector('.screen.zusagen'), 'die Zusagen blieben offen').toBeNull()
      expect(container.querySelector('.spur-ziel'), 'nicht zurück im Plan').not.toBeNull()

      await zurueck()
      expect(aktiv(container)).toBe(t.navZusammenkuenfte)
      expect(container.querySelector('.spur-ziel'), 'noch im Plan').toBeNull()

      await zurueck()
      expect(aktiv(container)).toBe(t.navStart)
      expect(amGrund()).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('„Planung" zeigt nur die Wahl — ein Druck führt zu Start (T144)', async () => {
    const { container } = zeige()
    klickMenue(container, t.dashPlanung)
    await ausklingen()
    expect(container.querySelectorAll('.planung-karte').length, 'die Wahl fehlt').toBe(3)
    expect(container.querySelector('.wochen-karte'), 'die Wochen stehen schon da').toBeNull()

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
  })

  it('Wahl → Wochen → Woche: Zurück geht denselben Weg hinauf, dann zu Start (T144)', async () => {
    // Die Liste zeigt die Wochen ab der laufenden — der Tag muss in den
    // Testwochen (7.9.–4.10.2026) liegen. Nur das Datum steht, die Zeitgeber laufen.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
    try {
      const { container } = zeige()
      klickMenue(container, t.dashPlanung)
      fireEvent.click(
        [...container.querySelectorAll('.planung-karte')].find((k) => k.textContent?.includes(t.navZusammenkuenfte))!,
      )
      await ausklingen()
      expect(container.querySelector('.wochen-karte'), 'die Wochen sind nicht offen').not.toBeNull()
      expect(container.querySelector('.planung-karte'), 'die Wahl steht noch da').toBeNull()
      fireEvent.click(container.querySelector('.wochen-karte-knopf')!)
      await ausklingen()
      expect(container.querySelector('.spur-ziel'), 'der Plan ist nicht offen').not.toBeNull()

      await zurueck()
      expect(container.querySelector('.wochen-karte'), 'nicht zurück bei den Wochen').not.toBeNull()
      await zurueck()
      expect(container.querySelectorAll('.planung-karte').length, 'nicht zurück bei der Wahl').toBe(3)
      expect(aktiv(container)).toBe(t.dashPlanung)
      await zurueck()
      expect(aktiv(container)).toBe(t.navStart)
      expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('Start → „Alle Wochen" → Woche: Zurück geht über die Wochen wieder nach Start — nicht zur Wahl', async () => {
    // Bisher landete Zurück von den Wochen bei „Planung", das man nie gesehen hatte.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
    try {
      const { container } = zeige()
      fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === t.alleWochen)!)
      await ausklingen()
      expect(container.querySelector('.wochen-karte'), 'die Wochen sind nicht offen').not.toBeNull()
      fireEvent.click(container.querySelector('.wochen-karte-knopf')!)
      await ausklingen()
      expect(container.querySelector('.spur-ziel'), 'der Plan ist nicht offen').not.toBeNull()

      await zurueck()
      expect(container.querySelector('.wochen-karte'), 'nicht zurück bei den Wochen').not.toBeNull()
      await zurueck()
      expect(container.querySelector('.planung-karte'), 'bei der Wahl gelandet').toBeNull()
      expect(aktiv(container)).toBe(t.navStart)
      expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('Start → Woche der Planungs-Karte: Zurück führt nach Start, und der Pfeil im Titel auch', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
    try {
      const { container } = zeige()
      fireEvent.click(container.querySelector('.dash-planung .dash-plan-woche')!)
      await ausklingen()
      expect(container.querySelector('.spur-ziel'), 'der Plan ist nicht offen').not.toBeNull()
      // Kein „Fertig", das in die Ansicht führte — ein Pfeil zurück.
      expect(container.querySelector('.bereichstitel .planen-knopf')).toBeNull()
      fireEvent.click(container.querySelector<HTMLElement>('.bereichstitel--zurueck .rund-knopf')!)
      await ausklingen()
      expect(aktiv(container)).toBe(t.navStart)
      expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('eine Woche von der Seite der Wochen, bei den Treffpunkten geöffnet: Zurück führt zu den Wochen (T144, Review)', async () => {
    // Ist in einer Woche nur bei den Treffpunkten etwas zu tun, öffnet sie dort
    // (`zielReiter`) — die Seite der Wochen gibt dann `von: 'wochen'` mit.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
    try {
      const { container } = zeige({ screen: 'planen', tab: 'fs', planenVon: 'wochen' })
      await ausklingen()
      expect(container.querySelector('.bereichstitel h1')?.textContent).toBe(planenTitel(t, 'predigtdienst'))

      await zurueck()
      expect(container.querySelector('.wochen-karte'), 'nicht zurück bei den Wochen').not.toBeNull()
      await zurueck()
      expect(container.querySelectorAll('.planung-karte').length, 'nicht zurück bei der Wahl').toBe(3)
      await zurueck()
      expect(aktiv(container)).toBe(t.navStart)
      expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('der Pfeil im Kopf schließt, was die Taste schlösse — erst die Zusagen, dann hinauf (T144, Review)', async () => {
    // Bis zum Review führte der Pfeil im Kopf aus den Zusagen gleich zu den
    // Wochen, der Pfeil darunter und die Taste aber in den Plan.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
    try {
      const { container } = zeige()
      const kopfZurueck = () =>
        fireEvent.click(container.querySelector(`.unterseitenkopf [aria-label="${t.a11yZurueck}"]`)!)
      klickMenue(container, t.dashPlanung)
      fireEvent.click(
        [...container.querySelectorAll('.planung-karte')].find((k) => k.textContent?.includes(t.navZusammenkuenfte))!,
      )
      await ausklingen()
      fireEvent.click(container.querySelector('.wochen-karte-knopf')!)
      await ausklingen()
      fireEvent.click([...container.querySelectorAll('.spur-ziel')].find((b) => b.textContent?.startsWith(t.spurZusagen))!)
      await ausklingen()
      expect(container.querySelector('.screen.zusagen'), 'die Zusagen sind nicht offen').not.toBeNull()

      kopfZurueck()
      await ausklingen()
      expect(container.querySelector('.screen.zusagen'), 'die Zusagen blieben offen').toBeNull()
      expect(container.querySelector('.spur-ziel'), 'nicht zurück im Plan').not.toBeNull()

      kopfZurueck()
      await ausklingen()
      expect(container.querySelector('.wochen-karte'), 'nicht zurück bei den Wochen').not.toBeNull()

      // Die Taste geht von hier denselben Weg weiter — kein Eintrag blieb liegen.
      await zurueck()
      expect(container.querySelectorAll('.planung-karte').length, 'nicht zurück bei der Wahl').toBe(3)
      await zurueck()
      expect(aktiv(container)).toBe(t.navStart)
      expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('Wahl → Predigtdienst: Zurück führt zur Wahl, dann zu Start (T144)', async () => {
    const { container } = zeige()
    klickMenue(container, t.dashPlanung)
    fireEvent.click([...container.querySelectorAll('.planung-karte')].find((k) => k.textContent?.includes(t.tabFs))!)
    await ausklingen()
    expect(container.querySelector('.planung-karte'), 'die Wahl steht noch da').toBeNull()

    await zurueck()
    expect(container.querySelectorAll('.planung-karte').length, 'nicht zurück bei der Wahl').toBe(3)
    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
  })

  it('die Auswertung: erst die Person, dann die Fragen — dann Start (T126, T226)', async () => {
    // Die Testwochen (7.9.–4.10.2026) müssen zurückliegen, sonst hat die
    // Auswertung nichts zu zeigen. Nur das Datum steht, die Zeitgeber laufen.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 12, 9, 0))
    try {
      const { container } = zeige()
      klickMenue(container, t.navAuswertung)
      fireEvent.click(container.querySelector('button.aw-z')!)
      await ausklingen()
      expect(container.querySelector('.aw-wochen'), 'die Person ist nicht offen').not.toBeNull()

      await zurueck()
      expect(container.querySelector('.aw-karte'), 'nicht zurück bei den Fragen').not.toBeNull()
      expect(container.querySelector('.aw-wochen')).toBeNull()
      expect(aktiv(container)).toBe(t.navAuswertung)
      await zurueck()
      expect(aktiv(container)).toBe(t.navStart)
      expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ein neuer Plan steht gleich offen da — Zurück führt zur Liste, zur Ansicht, dann zu Start', async () => {
    const { container } = zeige({ plaene: [], planEintraege: [] })
    klickMenue(container, t.navWeiterePlaene)
    fireEvent.click(container.querySelector('.bereichstitel .planen-knopf')!)
    fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === t.wpNeu)!)
    await ausklingen()
    expect(container.querySelector('.unteransicht-kopf'), 'der neue Plan ist nicht offen').not.toBeNull()

    await zurueck()
    expect(container.querySelector('.unteransicht-kopf'), 'der Plan blieb offen').toBeNull()
    expect(container.querySelector('.wp-plan-zeile'), 'der neue Plan fehlt in der Liste').not.toBeNull()

    await zurueck()
    expect(aktiv(container)).toBe(t.navWeiterePlaene)
    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('aus dem Handy-Menü gewählt: ein Druck führt zu Start', async () => {
    // Das Menü schließt (sein Eintrag geht) und der Bildschirm wechselt (sein
    // Eintrag kommt) im selben Augenblick.
    const { container } = zeige()
    fireEvent.click(container.querySelector('.kopfzeile-menue')!)
    await ausklingen()
    klickMenue(container, t.navPersonen, '.schublade')
    await ausklingen()
    expect(container.querySelector('.schublade')).toBeNull()
    expect(aktiv(container)).toBe(t.navPersonen)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
  })

  it('erst schließt das Handy-Menü, dann geht es zu Start', async () => {
    const { container } = zeige()
    klickMenue(container, t.navPersonen)
    fireEvent.click(container.querySelector('.kopfzeile-menue')!)
    await ausklingen()

    await zurueck()
    expect(container.querySelector('.schublade'), 'das Menü blieb offen').toBeNull()
    expect(aktiv(container)).toBe(t.navPersonen)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('ein Blatt über einem Bildschirm schließt zuerst', async () => {
    // `a1` ist eine offene Aufgabe des Demo-Bestands (DEMO_MY_TASKS); „Ich kann
    // nicht" an ihrer Karte legt das Blatt zum Absagen darüber.
    const { container } = zeige({ admin: false, personId: 'p9' })
    klickMenue(container, t.navAufgabenLong)
    fireEvent.click([...container.querySelectorAll('.aufgabe-karte button')].find((b) => b.textContent === t.kannNicht)!)
    await ausklingen()
    expect(container.querySelector('.sheet')).not.toBeNull()

    await zurueck()
    expect(container.querySelector('.sheet'), 'das Blatt blieb offen').toBeNull()
    expect(aktiv(container)).toBe(t.navAufgabenLong)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('die Glocke führt auf die Seite der Mitteilungen — Zurück von dort zu Start (T121)', async () => {
    const { container } = zeige()
    klickMenue(container, t.navPersonen)
    fireEvent.click(container.querySelector('.kopfzeile-glocke')!)
    await ausklingen()
    expect(aktiv(container)).toBe(t.mitteilungen)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund()).toBe(true)
  })

  it('der Knopf Zurück im Kopf der Mitteilungen führt ebenso zu Start — ohne einen Eintrag liegen zu lassen', async () => {
    const { container } = zeige()
    fireEvent.click(container.querySelector('.kopfzeile-glocke')!)
    await ausklingen()
    fireEvent.click(container.querySelector(`.unterseitenkopf [aria-label="${t.a11yZurueck}"]`)!)
    await ausklingen()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'auf Start blieb ein Eintrag liegen').toBe(true)
  })

  /*
   * **Ein Tipp auf eine Mitteilung** (4.10.2026): Der Bildschirm wechselt und —
   * bei der eigenen Aufgabe — öffnet ihr Blatt. Bis T121 schloss im selben
   * Augenblick noch die Glocke, die sich über die Seite gelegt hatte.
   */
  const zeile = (over: Partial<AppState['notifs'][number]>) => ({
    id: 'n1', type: 'zuteilung' as const, title: 'Neue Zuteilung', text: 'x',
    at: new Date().toISOString(), read: false, ...over,
  })

  async function tippeAufDieMitteilung(c: HTMLElement): Promise<void> {
    fireEvent.click(c.querySelector('.kopfzeile-glocke')!)
    await ausklingen()
    fireEvent.click(c.querySelector('.mitteilung-link')!)
    await ausklingen()
    expect(c.querySelector('.screen.mitteilungen'), 'die Mitteilungen blieben stehen').toBeNull()
  }

  it('Tipp auf die eigene Aufgabe: ihr Blatt auf „Meine Aufgaben" — Zurück schließt es, dann geht es zu Start', async () => {
    // `a1` ist eine offene Aufgabe des Demo-Bestands (DEMO_MY_TASKS).
    const { container } = zeige({ admin: false, personId: 'p9', notifs: [zeile({ taskId: 'a1' })] })
    await tippeAufDieMitteilung(container)
    expect(aktiv(container)).toBe(t.navAufgabenLong)
    expect(container.querySelector('.sheet'), 'das Blatt ist nicht offen').not.toBeNull()

    await zurueck()
    expect(container.querySelector('.sheet'), 'das Blatt blieb offen').toBeNull()
    expect(aktiv(container)).toBe(t.navAufgabenLong)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
  })

  it('der Planer tippt auf eine Absage: die Woche im Planen — ein Druck führt zu Start', async () => {
    const woche = demoZustand().weeks[1]!.start
    const absage = zeile({ type: 'verhindert', title: 'Verhinderung gemeldet', taskId: `${woche}|mid|ratgeber` })
    const { container } = zeige({ notifs: [absage] })
    await tippeAufDieMitteilung(container)
    // Im Planen steht im Menü „Planung" als aktuelle Seite (T121).
    expect(aktiv(container)).toBe(t.dashPlanung)

    await zurueck()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
  })

  it('über das Menü zu Start: kein Eintrag bleibt liegen', async () => {
    const { container } = zeige()
    klickMenue(container, t.navPersonen)
    await ausklingen()
    klickMenue(container, t.navStart)
    await ausklingen()
    expect(amGrund(), 'auf Start blieb ein Eintrag liegen').toBe(true)
  })
})

/*
 * **Nach einem Push-Tipp** (4.10.2026): Der Bildschirm aus `#go=…` geht auf,
 * ohne dass jemand getippt hat. Einen so angelegten Eintrag überspränge
 * Chromium, und auf Android schlösse der erste Zurück-Druck die App — deshalb
 * hält dort ein Wächter die Taste fest (`useBackDismiss`, „Ohne Geste kein
 * Eintrag"; Attrappen in `tests/zurueck-attrappen.ts`).
 */
describe('Zurück nach einem Push-Tipp', () => {
  beforeEach(() => attrappenEinsetzen())
  afterEach(() => attrappenEntfernen())

  it('„Meine Aufgaben" ohne Eintrag — die Zurück-Taste führt zu Start, der nächste Druck verließe die App', async () => {
    const { container } = zeige({}, '#go=aufgaben')
    await ausklingen()
    expect(aktiv(container)).toBe(t.navAufgabenLong)
    expect(amGrund(), 'ohne Geste entstand ein Eintrag — Chromium überspränge ihn').toBe(true)

    expect(await zurueckTaste()).toBe('waechter')
    await ausklingen()
    expect(aktiv(container)).toBe(t.navStart)
    expect(WaechterAttrappe.aufgestellt).toHaveLength(0)
    expect(amGrund()).toBe(true)
  })

  it('danach Menü und „Personen": Der Bildschirm bekommt seinen Eintrag mit — ein Druck führt zu Start', async () => {
    const { container } = zeige({}, '#go=aufgaben')
    await ausklingen()
    await mitGeste(() => fireEvent.click(container.querySelector('.kopfzeile-menue')!))
    await mitGeste(() => klickMenue(container, t.navPersonen, '.schublade'))
    expect(container.querySelector('.schublade')).toBeNull()
    expect(aktiv(container)).toBe(t.navPersonen)
    expect(WaechterAttrappe.aufgestellt, 'der Wächter blieb — die Taste träfe ihn vor dem Verlauf').toHaveLength(0)

    expect(await zurueckTaste()).toBe('verlauf')
    await ausklingen()
    expect(aktiv(container)).toBe(t.navStart)
    expect(amGrund(), 'ein Eintrag zu viel oder zu wenig').toBe(true)
  })
})
