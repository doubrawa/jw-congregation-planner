/** @vitest-environment jsdom */
// jsdom, nicht happy-dom wie die übrigen Bildschirm-Proben: happy-dom gibt den
// Klick einer `<label>` schon beim Durchlaufen an ihr Feld weiter, bevor Reacts
// `preventDefault` an der Wurzel ankommt — der Browser erst danach. Genau diese
// Weitergabe misst „Der Datumswähler in einer Marke".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import { dict } from '../i18n/ui'
import { DatePicker } from './DatePicker'
import { useBackDismiss, zurueckWieDieTaste } from './useBackDismiss'
import { useEscape } from './useEscape'
import { zahlBinden } from '../i18n/zahl-binden'

/**
 * **Der eigene Datumswähler** (statt des nativen Felds, das auf jedem Gerät
 * anders aussieht und sich nicht in der Sprache der App führen lässt). Er steht in den
 * Plänen und Sonderwochen; das Monatsraster teilt er mit dem Zeitraum-Kalender
 * der Abwesenheiten (`kalender.ts`).
 */

const t = dict('de')

/** Was ins Bild gerollt wurde — jsdom rechnet kein Layout und kennt `scrollIntoView` nicht. */
let gerollt: { was: Element; wie: unknown }[]
Element.prototype.scrollIntoView = function (this: Element, wie) {
  gerollt.push({ was: this, wie })
}

beforeEach(() => {
  gerollt = []
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 15, 12, 0)) // 15. Oktober 2026
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

describe('Der Datumswähler', () => {
  const zeigeDP = (value = '', over: Partial<Parameters<typeof DatePicker>[0]> = {}) => {
    const onChange = vi.fn()
    const r = render(
      <DatePicker
        value={value}
        onChange={onChange}
        locale="de-DE"
        placeholder={t.datumPh}
        ariaLabel={t.von}
        prevLabel={t.a11yPrevMonth}
        nextLabel={t.a11yNextMonth}
        {...over}
      />,
    )
    return { onChange, ...r }
  }

  it('zeigt den Platzhalter, solange nichts gewählt ist', () => {
    const { container } = zeigeDP('')
    const feld = container.querySelector('.dp-field')!
    expect(feld.textContent).toContain(t.datumPh)
    expect(feld.className).toContain('dp-field--empty')
  })

  it('ein gewähltes Datum steht lesbar da — nicht als ISO', () => {
    const { container } = zeigeDP('2026-10-01')
    expect(container.querySelector('.dp-field')?.textContent).toContain(zahlBinden('1. Okt. 2026'))
  })

  it('vorgelesen wird die Beschriftung, dann das Datum, wie es dasteht (T173, WCAG 2.5.3)', () => {
    // Über `aria-labelledby`, nicht über den Inhalt: In einer `<label>` nähme
    // der Browser sonst deren Text und übergänge das Datum (in Chrome gemessen).
    const { container } = render(
      <label>
        <span>{t.von}</span>
        <DatePicker value="2026-10-01" onChange={() => {}} locale="de-DE" placeholder={t.datumPh} ariaLabel={t.von} prevLabel="‹" nextLabel="›" />
      </label>,
    )
    const feld = container.querySelector('.dp-field')!
    expect(feld.getAttribute('aria-label')).toBeNull()
    const name = (feld.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent)
    expect(name).toEqual([t.von, zahlBinden('1. Okt. 2026')])
  })

  it('rückt beim Öffnen einmal ganz ins Bild — nicht bei jedem Blättern', () => {
    const { container } = zeigeDP()
    expect(gerollt).toEqual([])
    fireEvent.click(container.querySelector('.dp-field')!)
    const kalender = container.querySelector('.dp-pop')
    expect(gerollt).toEqual([{ was: kalender, wie: { block: 'nearest' } }])
    fireEvent.click(container.querySelectorAll('.dp-nav')[1]!)
    expect(gerollt).toHaveLength(1)
  })

  it('das Popup ist zu, bis man es öffnet', () => {
    const { container } = zeigeDP()
    expect(container.querySelector('.dp-pop')).toBeNull()
    expect(container.querySelector('.dp-field')?.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(container.querySelector('.dp-pop')?.getAttribute('role')).toBe('dialog')
  })

  it('es öffnet auf dem Monat des gewählten Datums', () => {
    const { container } = zeigeDP('2026-03-05')
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(container.querySelector('.dp-title')?.textContent).toBe('März 2026')
  })

  it('ohne Auswahl auf dem laufenden Monat', () => {
    const { container } = zeigeDP('')
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(container.querySelector('.dp-title')?.textContent).toBe('Oktober 2026')
  })

  it('ohne Auswahl, aber mit Grenzen, dort, wo sich ein Tag wählen lässt', () => {
    const monatMit = (grenzen: { min?: string; max?: string }) => {
      const { container } = render(
        <DatePicker value="" onChange={() => {}} locale="de-DE" placeholder={t.datumPh} ariaLabel={t.von} prevLabel="‹" nextLabel="›" {...grenzen} />,
      )
      fireEvent.click(container.querySelector('.dp-field')!)
      const titel = container.querySelector('.dp-title')?.textContent
      cleanup()
      return titel
    }
    expect(monatMit({ min: '2027-03-22', max: '2027-03-28' })).toBe('März 2027')
    expect(monatMit({ max: '2026-08-31' })).toBe('August 2026')
    expect(monatMit({ min: '2026-10-01', max: '2026-12-31' })).toBe('Oktober 2026')
  })

  it('die Pfeile blättern Monat für Monat — über den Jahreswechsel hinweg', () => {
    const { container } = zeigeDP('2026-12-01')
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(container.querySelector('.dp-title')?.textContent).toBe('Dezember 2026')
    fireEvent.click(container.querySelector(`[aria-label="${t.a11yNextMonth}"]`)!)
    expect(container.querySelector('.dp-title')?.textContent).toBe('Januar 2027')
    fireEvent.click(container.querySelector(`[aria-label="${t.a11yPrevMonth}"]`)!)
    fireEvent.click(container.querySelector(`[aria-label="${t.a11yPrevMonth}"]`)!)
    expect(container.querySelector('.dp-title')?.textContent).toBe('November 2026')
  })

  it('ein Tag meldet sich als ISO-Datum und schließt das Popup', () => {
    const { container, onChange } = zeigeDP('2026-10-01')
    fireEvent.click(container.querySelector('.dp-field')!)
    const zwoelf = [...container.querySelectorAll<HTMLButtonElement>('.dp-day:not(.dp-day--muted)')]
      .find((b) => b.textContent === '12')!
    fireEvent.click(zwoelf)
    expect(onChange).toHaveBeenCalledWith('2026-10-12')
    expect(container.querySelector('.dp-pop')).toBeNull()
  })

  it('der gewählte Tag und heute sind markiert — und nie beide derselbe', () => {
    const { container } = zeigeDP('2026-10-01')
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(container.querySelectorAll('.dp-day--sel')).toHaveLength(1)
    const heute = container.querySelectorAll('.dp-day--today')
    expect(heute).toHaveLength(1)
    expect(heute[0]!.textContent).toBe('15')
    expect(heute[0]!.className).not.toContain('dp-day--sel')
  })

  it('geht ohne Wert im ÖRTLICHEN Monat auf, nicht im UTC-Monat', () => {
    /*
      „Dieser Monat" ist ein örtlicher Begriff. Der Kalender las ihn über
      `getUTCMonth()`, und in Mitteleuropa ist der UTC-Tag zwischen Mitternacht
      und 01:00 bzw. 02:00 noch der gestrige — am Monatsersten also der
      Vormonat. Wer nach Mitternacht eine Abwesenheit eintrug, bekam den
      **Februar** vorgelegt, während die Heute-Marke auf dem 1. März in der
      ausgegrauten Nachzeile saß.

      Für die Heute-Marke selbst steht dieselbe Begründung längst im
      Quelltext (`todayIso`) — nur die Monatswahl daneben war noch die alte.
      Die Tests der Suite laufen sonst auf 12:00 mittags und können den
      Unterschied gar nicht sehen; deshalb stellt dieser die Uhr selbst.
    */
    vi.setSystemTime(new Date(2026, 2, 1, 0, 30)) // 1. März 2026, 00:30 Ortszeit
    const { container } = zeigeDP('')
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(container.querySelector('.dp-title')?.textContent).toContain('März')
  })

  it('mit Wert entscheidet der Wert, nicht die Uhr', () => {
    // Die Gegenprobe: Das ISO-Datum wird über UTC-Mittag gelesen und ist
    // damit zeitzonenfrei — daran ändert die Uhrzeit nichts.
    vi.setSystemTime(new Date(2026, 2, 1, 0, 30))
    const { container } = zeigeDP('2026-08-01')
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(container.querySelector('.dp-title')?.textContent).toContain('August')
  })

  it('Tage vor `min` sind gesperrt — „Bis" kann nicht vor „Von" liegen', () => {
    const { container } = zeigeDP('', { value: '', min: '2026-10-10' })
    fireEvent.click(container.querySelector('.dp-field')!)
    const tage = [...container.querySelectorAll<HTMLButtonElement>('.dp-day:not(.dp-day--muted)')]
    expect(tage.find((b) => b.textContent === '9')?.disabled).toBe(true)
    expect(tage.find((b) => b.textContent === '10')?.disabled).toBe(false)
  })

  it('Escape und ein Klick daneben schließen', () => {
    const { container } = zeigeDP()
    fireEvent.click(container.querySelector('.dp-field')!)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(container.querySelector('.dp-pop')).toBeNull()
    fireEvent.click(container.querySelector('.dp-field')!)
    fireEvent.mouseDown(document.body)
    expect(container.querySelector('.dp-pop')).toBeNull()
  })

  it('in einem Blatt schließt Escape erst den Kalender — das Blatt bleibt offen', () => {
    // Horchten beide auf dieselbe Taste, schlösse ein Druck beide: Wer nur den
    // Kalender wegdrücken wollte, stünde samt Formular wieder draußen.
    const blattZu = vi.fn()
    function Blatt() {
      useEscape(blattZu)
      return (
        <DatePicker value="" onChange={vi.fn()} locale="de-DE" placeholder={t.datumPh} ariaLabel={t.von}
          prevLabel={t.a11yPrevMonth} nextLabel={t.a11yNextMonth} />
      )
    }
    const { container } = render(<Blatt />)
    fireEvent.click(container.querySelector('.dp-field')!)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(container.querySelector('.dp-pop')).toBeNull()
    expect(blattZu).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(blattZu).toHaveBeenCalledTimes(1)
  })

  it('ein Klick INS Popup schließt nicht — sonst käme man nie zum Tag', () => {
    const { container } = zeigeDP()
    fireEvent.click(container.querySelector('.dp-field')!)
    fireEvent.mouseDown(container.querySelector('.dp-title')!)
    expect(container.querySelector('.dp-pop')).toBeTruthy()
  })

  it('die Wochentagsköpfe stehen in der Sprache des Lesers, Montag zuerst', () => {
    const { container } = zeigeDP()
    fireEvent.click(container.querySelector('.dp-field')!)
    const koepfe = [...container.querySelectorAll('.dp-weekdays span')].map((s) => s.textContent)
    expect(koepfe).toHaveLength(7)
    expect(koepfe[0]).toMatch(/^Mo/)
  })
})

describe('Der Datumswähler in anderen Sprachen', () => {
  const oeffne = (locale: string, value = '2026-03-15') => {
    const r = render(
      <DatePicker
        value={value}
        onChange={vi.fn()}
        locale={locale}
        placeholder={t.datumPh}
        ariaLabel={t.von}
        prevLabel={t.a11yPrevMonth}
        nextLabel={t.a11yNextMonth}
      />,
    )
    fireEvent.click(r.container.querySelector('.dp-field')!)
    return r
  }

  const LOCALES_PROBE: Array<[string, string, RegExp]> = [
    ['englisch', 'en-US', /March/],
    ['spanisch', 'es-ES', /marzo/],
    ['griechisch', 'el-GR', /\p{Script=Greek}/u],
    ['japanisch', 'ja-JP', /3月/],
    ['koreanisch', 'ko-KR', /3월/],
    ['arabisch', 'ar', /\p{Script=Arabic}/u],
    ['hebräisch', 'he-IL', /\p{Script=Hebrew}/u],
    // Persisch ist der Grund für `-u-ca-gregory` in LOCALES: ohne die
    // Erweiterung stünde hier ein Dschalali-Monat statt März.
    ['persisch', 'fa-IR-u-ca-gregory', /مارس/],
  ]

  it.each(LOCALES_PROBE)('%s: Monatstitel in der eigenen Sprache', (_name, locale, muster) => {
    const { container } = oeffne(locale)
    expect(container.querySelector('.dp-title')?.textContent, locale).toMatch(muster)
  })

  it.each(LOCALES_PROBE)('%s: die Wochentagsköpfe kommen aus der Locale', (_name, locale) => {
    const { container } = oeffne(locale)
    const koepfe = [...container.querySelectorAll('.dp-weekdays span')].map((e) => e.textContent ?? '')
    expect(koepfe, locale).toHaveLength(7)
    expect(koepfe.every(Boolean), locale).toBe(true)
    // Nicht die deutschen — sonst wäre die Locale nicht angekommen.
    const deutsch = [...oeffne('de-DE').container.querySelectorAll('.dp-weekdays span')].map((e) => e.textContent)
    expect(koepfe.join('|'), locale).not.toBe(deutsch.join('|'))
  })

  it.each(LOCALES_PROBE)('%s: das Raster beginnt trotzdem am Montag', (_name, locale) => {
    /*
      Die eigentliche Zusicherung. `en-US` und `ar` beginnen die Woche sonst am
      Sonntag, `fa` am Samstag. Bliebe das Raster locale-abhängig, stünde der
      1. März 2026 (ein Sonntag) in einer anderen Spalte als die Woche des
      Programms — und der Planer klickte auf den falschen Tag.
    */
    const { container } = oeffne(locale, '2026-03-15')
    const tage = [...container.querySelectorAll('.dp-day')]
    expect(tage.length, locale).toBe(42)
    // Der erste Tag des Rasters für März 2026 ist Montag, der 23. Februar —
    // geschrieben in den Ziffern der Sprache (Persisch „۲۳").
    const ersterTitel = tage[0]?.textContent ?? ''
    expect(ersterTitel, `${locale}: ${ersterTitel}`).toBe(ziffernDerSprache('23', locale))
  })

  it('auf Deutsch ist der erste Rasterplatz derselbe — die Sprache verschiebt nichts', () => {
    // Gegenprobe: Fände die Prüfung oben „23" auch bei einem sonntagsbasierten
    // Raster, prüfte sie nichts. Deutsch beginnt ohnehin am Montag; entscheidend
    // ist, dass **alle** dasselbe zeigen.
    const de = [...oeffne('de-DE').container.querySelectorAll('.dp-day')]
    const en = [...oeffne('en-US').container.querySelectorAll('.dp-day')]
    expect(en.length).toBe(de.length)
    expect(en[0]?.textContent).toBe(de[0]?.textContent)
    expect(en[41]?.textContent).toBe(de[41]?.textContent)
  })
})

describe('Der Datumswähler in einer Marke (`BlattFeld`)', () => {
  /*
   * Gemessen am 15.10.2026 im Browser (Trolley eintragen): Ein Tipp auf den
   * Monatstitel des offenen Kalenders schloss ihn. Die `<label>` um das Feld
   * gibt jeden Klick auf eine Fläche ohne eigenen Knopf an ihr erstes Feld
   * weiter — und das ist der Auslöser, der auf- und zuklappt.
   */
  const inMarke = () => {
    const r = render(
      <label>
        <span className="marke">{t.trolleyTag}</span>
        <DatePicker
          value="2026-10-20"
          onChange={vi.fn()}
          locale="de-DE"
          min="2026-10-15"
          placeholder={t.datumPh}
          ariaLabel={t.trolleyTag}
          prevLabel={t.a11yPrevMonth}
          nextLabel={t.a11yNextMonth}
        />
      </label>,
    )
    const offen = () => r.container.querySelector('.dp-pop') !== null
    return { ...r, offen }
  }

  it.each([
    ['den Monatstitel', '.dp-title'],
    ['einen Wochentag', '.dp-weekdays span'],
    ['das Raster zwischen den Tagen', '.dp-grid'],
  ])('ein Tipp auf %s lässt den Kalender offen', (_was, wahl) => {
    const { container, offen } = inMarke()
    fireEvent.click(container.querySelector('.dp-field')!)
    expect(offen()).toBe(true)
    fireEvent.click(container.querySelector(wahl)!)
    expect(offen()).toBe(true)
  })

  it('die Marke selbst öffnet ihn weiter — und ein Tag wählt und schließt', () => {
    const { container, offen } = inMarke()
    fireEvent.click(container.querySelector('.marke')!)
    expect(offen()).toBe(true)
    fireEvent.click([...container.querySelectorAll('.dp-day')].find((b) => b.textContent === '21')!)
    expect(offen()).toBe(false)
  })
})

describe('Die Zurück-Taste bei offenem Kalender', () => {
  it('schließt erst den Kalender — das Blatt mit den Eingaben bleibt, der nächste Druck schließt es', () => {
    const zu = vi.fn()
    function Blatt({ children }: { children: React.ReactNode }) {
      useBackDismiss(true, zu)
      return <>{children}</>
    }
    const { container } = render(
      <Blatt>
        <DatePicker
          value="2026-10-20"
          onChange={vi.fn()}
          locale="de-DE"
          placeholder={t.datumPh}
          ariaLabel={t.trolleyTag}
          prevLabel={t.a11yPrevMonth}
          nextLabel={t.a11yNextMonth}
        />
      </Blatt>,
    )
    fireEvent.click(container.querySelector('.dp-field')!)
    act(() => zurueckWieDieTaste())
    expect(container.querySelector('.dp-pop')).toBeNull()
    expect(zu).not.toHaveBeenCalled()
    act(() => zurueckWieDieTaste())
    expect(zu).toHaveBeenCalledTimes(1)
  })
})
