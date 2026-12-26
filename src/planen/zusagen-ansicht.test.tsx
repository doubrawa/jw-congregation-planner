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
import { offeneMeldungen } from '../data/plan-versand'
import { sentKey } from '../data/planung/schluessel'
import { dict } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import { PlanenScreen } from './PlanenScreen'

/**
 * **Die Zusagen der Woche an der Oberfläche** (T121, Phase 5g,
 * `GRueckmeldungen`): was zu klären ist, wer wartet, wer zugesagt hat — und die
 * Wege hin und zurück. Welcher Platz in welcher Lage steht, prüft
 * `data/zusagen.test.ts`; hier zählt, was der Planer sieht und tun kann.
 * Gerechnet wird mit der Demo-Woche vom 7. September.
 */

const t = dict('de')

// „Jetzt erinnern" geht an die Function — hier abgefangen.
const erinnerungSenden = vi.fn()
vi.mock('../lib/daten/versand', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/daten/versand')>()),
  erinnerungSenden: (weekStart: string, heute: string) => erinnerungSenden(weekStart, heute),
}))

function zeige(over: Partial<AppState> = {}) {
  const dispatch = vi.fn()
  const state: AppState = {
    ...demoZustand(),
    screen: 'planen',
    tab: 'zusagen',
    dataStatus: 'ready',
    congregationId: 'c1',
    userId: 'u1',
    admin: true,
    ...over,
  }
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>
            <PlanenScreen />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  return { dispatch, ...render(<Buehne />) }
}

/** Die Ansicht der gezeigten Woche — der Streifen zeichnet auch die Nachbarn. */
const ansicht = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLElement>('.screen.zusagen')].find((s) => s.textContent?.includes(zahlBinden('7.–13. September')))!
const karte = (c: HTMLElement, titel: string) =>
  [...ansicht(c).querySelectorAll<HTMLElement>('.zusagen-karte')].find((k) =>
    k.querySelector('.karte-titel')?.textContent?.startsWith(titel),
  )

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 7, 9, 0)) // Montag, 7. September 2026
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete (window as { matchMedia?: unknown }).matchMedia
})

describe('Die Zusagen der Woche', () => {
  it('drei Karten in der Reihenfolge der Arbeit: zu klären, warten, zugesagt — je mit ihrer Zahl', () => {
    const { container } = zeige()
    const titel = [...ansicht(container).querySelectorAll('.zusagen-karte .karte-titel')].map((h) => h.textContent)
    expect(titel.map((h) => h?.replace(/ · \d+$/, ''))).toEqual([t.zuKlaeren, t.zusagenWarten, t.bestaetigt])
    expect(titel.every((h) => / · \d+$/.test(h ?? ''))).toBe(true)
  })

  it('ein Problem nennt seinen Grund — und „Zuteilen" öffnet den Platz', () => {
    const { container, dispatch } = zeige()
    const zeile = [...karte(container, t.zuKlaeren)!.querySelectorAll('.zusage-zeile')].find((z) =>
      z.textContent?.includes('Bernd Klein'),
    )!
    // Ein Hilfsdienst: Nach der Absage sucht die App selbst Ersatz.
    expect(zeile.querySelector('.zusage-grund')?.textContent).toContain(t.spurErsatzGesucht)
    fireEvent.click(zeile.querySelector('.knopf-pille')!)
    expect(dispatch).toHaveBeenCalledWith({
      type: 'openSlot',
      sel: expect.objectContaining({ kind: 'helper', svc: 'mik' }),
    })
  })

  it('ein unpassender Partner steht unter „Zu klären" — nur mit dem Platz, an dem er nicht passt', () => {
    // Andreas Müller begleitet Lena Hoffmann (eine Schwester, nicht sein
    // Haushalt) und Simon Krüger. Zu klären ist nur der erste Platz.
    const s = demoZustand()
    const weeks = s.weeks.map((w) => {
      if (w.start !== '2026-09-07') return w
      const sections = w.mid.sections.map((sec) => ({
        ...sec,
        items: sec.items.map((it) =>
          'names' in it && (it.iid === 'dw5' || it.iid === 'dw6')
            ? { ...it, names: it.names.map((n, ni) => (ni === 1 ? { ...n, name: 'Andreas Müller', pid: 'p17' } : n)) }
            : it,
        ),
      }))
      return { ...w, mid: { ...w.mid, sections } }
    })
    const { container } = zeige({ weeks })
    const zeilen = (titel: string) =>
      [...(karte(container, titel)?.querySelectorAll('.zusage-zeile') ?? [])].filter((z) => z.textContent?.includes('Andreas Müller'))
    const zuKlaeren = zeilen(t.zuKlaeren)
    expect(zuKlaeren).toHaveLength(1)
    expect(zuKlaeren[0]?.querySelector('.zusage-grund')?.textContent).toContain(t.paarPasstNicht)
  })

  it('wer wartet, steht mit seinem Tag und seit wann die Nachricht draußen ist', () => {
    const { container } = zeige()
    const zeilen = [...karte(container, t.zusagenWarten)!.querySelectorAll('.zusage-zeile')].map((z) => z.textContent)
    expect(zeilen.length).toBeGreaterThan(0)
    expect(zeilen.every((z) => z?.includes('Dienstag ·') || z?.includes('Sonntag ·'))).toBe(true)
    expect(zeilen.every((z) => z?.includes(t.zusagenNichtGesendet) || z?.includes('gesendet vor'))).toBe(true)
  })

  it('wer zugesagt hat, steht mit Namen in einem Satz — jeder einmal', () => {
    const { container } = zeige()
    const satz = karte(container, t.bestaetigt)!.querySelector('.zusagen-namen')?.textContent ?? ''
    expect(satz).toMatch(/ und /)
    const namen = satz.split(/, | und /)
    expect(new Set(namen).size).toBe(namen.length)
  })

  it('zurück in den Plan führen Zurück und der Schritt „Zuteilen" der Spur', () => {
    const { container, dispatch } = zeige()
    fireEvent.click(ansicht(container).querySelector(`.unteransicht-kopf [aria-label="${t.a11yZurueck}"]`)!)
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'setTab', tab: 'mid' })
    dispatch.mockClear()
    const zuteilen = [...ansicht(container).querySelectorAll('.spur-ziel')].find((b) => b.textContent?.startsWith(t.spurZuteilen))!
    fireEvent.click(zuteilen)
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'setTab', tab: 'mid' })
  })

  it('ist die Woche vorbei, steht nur der Hinweis da — nichts wartet mehr', () => {
    vi.setSystemTime(new Date(2026, 8, 14, 9, 0)) // eine Woche später
    const wi = demoZustand().weeks.findIndex((w) => w.start === '2026-09-07')
    const { container } = zeige({ week: wi })
    expect(ansicht(container).querySelector('.zusagen-karte')).toBeNull()
    expect(ansicht(container).textContent).toContain(t.zusagenLeer)
    // „Zuteilen 0/0" sagte nichts.
    expect(ansicht(container).querySelector('.spur')).toBeNull()
  })

  it('Gegenprobe: in der laufenden Woche steht die Spur da', () => {
    const { container } = zeige()
    expect(ansicht(container).querySelector('.spur')).not.toBeNull()
  })

  it('auch der Planer, der nicht Admin ist, sieht sie', () => {
    const { container } = zeige({ admin: false, zuteiler: true })
    expect(container.querySelector('.screen.zusagen')).not.toBeNull()
  })

  it('wer nicht zuteilt, bekommt sie nicht — der Gruppenaufseher plant die Treffpunkte', () => {
    const { container } = zeige({ admin: false, zuteiler: false, personId: 'p1' })
    expect(container.querySelector('.screen.zusagen')).toBeNull()
  })
})

/**
 * **Noch nicht angemeldet** (Phase 5g-2): Wer kein Konto hat, steht ohne
 * `user_id` im Versand-Tagebuch — erreicht hat ihn nichts. Gesendet ist hier die
 * ganze Woche; Elke Brandt hat kein Konto.
 */
describe('Noch nicht angemeldet', () => {
  /** `bescheid`: wann der Planer abgehakt hat, dass er es Elke gesagt hat — `null`: noch nicht. */
  function gesendet(bescheid: string | null = null): Partial<AppState> {
    const s = demoZustand()
    const woche = s.weeks.find((w) => w.start === '2026-09-07')!
    const meldungen = offeneMeldungen(woche, undefined, s.services, s.confirmations, {}, s.congregation.times, new Date(2026, 8, 7, 9))
    const sentLog = Object.fromEntries(meldungen.map((m) => [sentKey(m.key, m.name), '2026-09-06T18:00:00.000Z']))
    const persoenlich = Object.fromEntries(
      Object.keys(sentLog)
        .filter((k) => k.endsWith(' Elke Brandt'))
        .map((k) => [k, bescheid]),
    )
    return { sentLog, persoenlich }
  }
  const haken = (c: HTMLElement) =>
    karte(c, t.zusagenOhneKonto)!.querySelector<HTMLInputElement>(
      `input[aria-label="${fill(t.zusagenWeissBescheid, { name: 'Elke Brandt' })}"]`,
    )!

  it('wer kein Konto hat, steht dort mit dem Hinweis — und nicht unter „Warten auf Zusage"', () => {
    const { container } = zeige(gesendet())
    const ohne = karte(container, t.zusagenOhneKonto)!
    expect(ohne.textContent).toContain(t.zusagenOhneKontoHinweis)
    expect(ohne.textContent).toContain('Elke Brandt')
    expect(karte(container, t.zusagenWarten)?.textContent ?? '').not.toContain('Elke Brandt')
  })

  it('der Haken sagt der App, dass es ihm jemand gesagt hat', () => {
    const { container, dispatch } = zeige(gesendet())
    expect(haken(container).checked).toBe(false)
    fireEvent.click(haken(container))
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'persoenlichBescheid', name: 'Elke Brandt', ja: true }))
  })

  it('wem es schon jemand gesagt hat, der steht abgehakt da — ein Tipp nimmt den Haken weg', () => {
    const { container, dispatch } = zeige(gesendet('2026-09-06T19:30:00.000Z'))
    expect(haken(container).checked).toBe(true)
    fireEvent.click(haken(container))
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'persoenlichBescheid', name: 'Elke Brandt', ja: false }))
  })

  /*
   * **Der Haken zählt wie eine Zusage** (entschieden am 14.10.2026): Sonst
   * würde der Schritt „Zusagen" in einer Woche mit Personen ohne Konto nie
   * fertig. Elke bleibt dabei unter „Noch nicht angemeldet" stehen — der
   * Unterschied zur Zusage in der App geht nicht verloren.
   */
  it('der Haken zählt in der Spur wie eine Zusage — Elke bleibt, wo sie steht', () => {
    const wert = (c: HTMLElement) =>
      [...ansicht(c).querySelectorAll('.spur-schritt')].find((s) => s.textContent?.startsWith(t.spurZusagen))?.querySelector('.spur-wert')?.textContent ?? ''
    const zaehler = (text: string) => Number(text.split('/')[0])
    const ohneHaken = zaehler(wert(zeige(gesendet()).container))
    cleanup()
    const { container } = zeige(gesendet('2026-09-06T19:30:00.000Z'))
    expect(zaehler(wert(container))).toBe(ohneHaken + 1)
    expect(karte(container, t.zusagenOhneKonto)?.textContent).toContain('Elke Brandt')
  })
})

/**
 * **Die Nachricht an jemanden ohne Konto** (T241): je Person ein Knopf — am
 * Handy das Teilen des Geräts, am Computer die Zwischenablage. Danach steht, wann
 * sie hinausging; der Haken kommt erst mit der Antwort.
 * Elke Brandt hat am Dienstag eine Schulungsaufgabe und kein Konto.
 */
describe('Nachricht an jemanden ohne Konto', () => {
  const ELKE = ' Elke Brandt'
  function gesendet(over: Partial<AppState> = {}): Partial<AppState> {
    const s = demoZustand()
    const woche = s.weeks.find((w) => w.start === '2026-09-07')!
    const meldungen = offeneMeldungen(woche, undefined, s.services, s.confirmations, {}, s.congregation.times, new Date(2026, 8, 7, 9))
    const sentLog = Object.fromEntries(meldungen.map((m) => [sentKey(m.key, m.name), '2026-09-06T18:00:00.000Z']))
    const persoenlich = Object.fromEntries(Object.keys(sentLog).filter((k) => k.endsWith(ELKE)).map((k) => [k, null]))
    return { sentLog, persoenlich, ...over }
  }
  const zeile = (c: HTMLElement) =>
    [...karte(c, t.zusagenOhneKonto)!.querySelectorAll<HTMLElement>('.zusage-person')].find((z) => z.textContent?.includes('Elke Brandt'))!
  const knopf = (c: HTMLElement) => zeile(c).querySelector<HTMLButtonElement>('button')!
  /** Was die App in die Zwischenablage legt — happy-dom kennt `execCommand` nicht. */
  const kopiert = vi.fn()
  const geteilt = vi.fn()

  beforeEach(() => {
    kopiert.mockReset()
    geteilt.mockReset().mockResolvedValue(undefined)
    document.execCommand = () => {
      kopiert((document.activeElement as HTMLTextAreaElement).value)
      return true
    }
  })
  afterEach(() => {
    delete (navigator as { share?: unknown }).share
  })
  /** Ein Gerät mit Finger, das teilen kann. */
  function handy() {
    window.matchMedia = vi.fn().mockImplementation((abfrage: string) => ({ matches: abfrage.includes('coarse') })) as unknown as typeof window.matchMedia
    Object.defineProperty(navigator, 'share', { value: geteilt, configurable: true })
  }

  it('am Computer kopiert der Knopf den fertigen Text — und die Aufgabe trägt „geschickt"', async () => {
    const { container, dispatch } = zeige(gesendet())
    expect(knopf(container).textContent).toBe(t.kopierenBtn)
    fireEvent.click(knopf(container))
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'nachrichtGeschickt', name: 'Elke Brandt' })))
    const text = kopiert.mock.calls[0]?.[0] as string
    expect(text).toMatch(/^Hallo Elke,\n/)
    expect(text).toContain('Dienstag, 8. September · 19:00')
    expect(geteilt).not.toHaveBeenCalled()
    // Kein Haken: Ob sie zugesagt hat, weiß noch niemand.
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'persoenlichBescheid' }))
  })

  it('am Handy öffnet er das Teilen des Geräts', async () => {
    handy()
    const { container, dispatch } = zeige(gesendet())
    expect(knopf(container).textContent).toBe(t.teilenBtn)
    fireEvent.click(knopf(container))
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'nachrichtGeschickt' })))
    expect(geteilt).toHaveBeenCalledWith({ text: expect.stringContaining('Hallo Elke,') })
    expect(kopiert).not.toHaveBeenCalled()
  })

  it('wer das Teilen abbricht, hat nichts geschickt', async () => {
    handy()
    geteilt.mockRejectedValue(new DOMException('abgebrochen', 'AbortError'))
    const { container, dispatch } = zeige(gesendet())
    fireEvent.click(knopf(container))
    await waitFor(() => expect(geteilt).toHaveBeenCalled())
    await Promise.resolve()
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('offline geht keine hinaus: Der Plan ist vielleicht nicht mehr der von heute', async () => {
    const { container, dispatch } = zeige(gesendet({ staleAt: Date.parse('2026-09-06T20:00:00.000Z') }))
    fireEvent.click(knopf(container))
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.offlineReadOnly }))
    expect(kopiert).not.toHaveBeenCalled()
  })

  it('ist sie geschickt, steht da, wann — auch wenn es ein anderer Planer war', () => {
    const { sentLog, persoenlich } = gesendet() as Pick<AppState, 'sentLog' | 'persoenlich'>
    const nachrichten = Object.fromEntries(Object.keys(persoenlich).map((k) => [k, new Date(2026, 8, 7, 7, 0).toISOString()]))
    const { container } = zeige({ sentLog, persoenlich, nachrichten })
    expect(zeile(container).textContent).toContain(fill(t.zusagenNachrichtGeschickt, { zeit: zahlBinden('vor 2 Stunden') }))
    // Der Haken bleibt offen, und der Knopf bleibt da.
    expect(zeile(container).querySelector('input')?.checked).toBe(false)
    expect(knopf(container)).toBeTruthy()
  })
})

/**
 * **Jetzt erinnern** (Phase 5g-3): Unter den Wartenden steht, wann die nächste
 * Erinnerung von selbst hinausgeht — und, sobald einer von ihnen die Nachricht
 * hat, „Jetzt erinnern". Die Uhr steht in UTC vor dem täglichen Lauf (08:00
 * UTC), damit „heute" in jeder Zeitzone dasselbe meint: Am Dienstag ist
 * Zusammenkunft, der Vortag ist der Tag der letzten Erinnerung.
 */
describe('Jetzt erinnern', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 7, 7, 0)))
    erinnerungSenden.mockReset()
  })
  const warten = (c: HTMLElement) => karte(c, t.zusagenWarten)!
  const knopf = (c: HTMLElement) =>
    [...warten(c).querySelectorAll('button')].find((b) => b.textContent === t.zusagenErinnern)
  /** Gesendet ist die ganze Woche — wer wartet, hat die Nachricht. */
  function gesendet(): Partial<AppState> {
    const s = demoZustand()
    const woche = s.weeks.find((w) => w.start === '2026-09-07')!
    const meldungen = offeneMeldungen(woche, undefined, s.services, s.confirmations, {}, s.congregation.times, new Date(2026, 8, 7, 9))
    return { sentLog: Object.fromEntries(meldungen.map((m) => [sentKey(m.key, m.name), '2026-09-06T18:00:00.000Z'])) }
  }

  it('unter den Wartenden steht, wann die nächste Erinnerung von selbst hinausgeht', () => {
    const { container } = zeige(gesendet())
    expect(warten(container).textContent).toContain(fill(t.zusagenNaechsteErinnerung, { wann: 'heute' }))
  })

  it('solange nichts gesendet ist, steht kein Termin einer Erinnerung da — es geht keine raus', () => {
    const { container } = zeige()
    expect(warten(container).querySelector('.zusagen-erinnern')).toBeNull()
    expect(warten(container).textContent).not.toContain(fill(t.zusagenNaechsteErinnerung, { wann: 'heute' }))
  })

  it('ist nur der Sonntag gesendet, zählt der Dienstag nicht mit — der Termin richtet sich nach dem Sonntag', () => {
    // Heute ist Montag. Erinnert würde drei Tage vorher: am Dienstag (heute
    // fällig, aber nie gemeldet) nicht, am Sonntag erst am Donnerstag.
    const s = demoZustand()
    const alle = gesendet().sentLog!
    const sonntag = Object.fromEntries(Object.entries(alle).filter(([k]) => k.startsWith('2026-09-07|we|')))
    const { container } = zeige({ sentLog: sonntag, reminders: { ...s.reminders, first: 3, last: 0, repeat: false } })
    expect(warten(container).textContent).toContain(fill(t.zusagenNaechsteErinnerung, { wann: 'in 3 Tagen' }))
  })

  it('auf dem letzten Stand (ohne Verbindung) gibt es kein „Jetzt erinnern" — der Satz bleibt', () => {
    const { container } = zeige({ ...gesendet(), staleAt: Date.parse('2026-09-07T06:00:00.000Z') })
    expect(knopf(container)).toBeUndefined()
    expect(warten(container).textContent).toContain(fill(t.zusagenNaechsteErinnerung, { wann: 'heute' }))
  })

  it('wer die App als Planer ansieht, verschickt von dort nichts', () => {
    const { container } = zeige({ ...gesendet(), ansicht: { stufe: 'planer', gruppe: null } })
    expect(warten(container)).not.toBeUndefined()
    expect(knopf(container)).toBeUndefined()
  })

  it('ohne gesendete Nachricht gibt es nichts zu erinnern — zuerst kommt „Plan senden"', () => {
    const { container } = zeige()
    expect(knopf(container)).toBeUndefined()
  })

  it('„Jetzt erinnern" geht an die Woche, mit dem Kalendertag — und sagt, wie viele es waren', async () => {
    erinnerungSenden.mockResolvedValue({ personen: 2, schonHeute: 0 })
    const { container, dispatch } = zeige(gesendet())
    fireEvent.click(knopf(container)!)
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: fill(t.toastErinnert, { n: 2 }) }))
    expect(erinnerungSenden).toHaveBeenCalledWith('2026-09-07', '2026-09-07')
  })

  it('wer heute schon eine Erinnerung hatte, bekommt keine zweite — das sagt der Hinweis', async () => {
    erinnerungSenden.mockResolvedValue({ personen: 0, schonHeute: 3 })
    const { container, dispatch } = zeige(gesendet())
    fireEvent.click(knopf(container)!)
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'showToast', text: t.toastSchonErinnert }))
  })
})

describe('Vom Plan zu den Zusagen', () => {
  it('der Schritt „Zusagen" der Spur ist ein Weg', () => {
    const { container, dispatch } = zeige({ tab: 'mid' })
    const zusagen = [...container.querySelectorAll('.spur-ziel')].find((b) => b.textContent?.startsWith(t.spurZusagen))!
    fireEvent.click(zusagen)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setTab', tab: 'zusagen' })
  })
})
