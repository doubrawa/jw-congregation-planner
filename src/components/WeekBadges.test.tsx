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
import { demoZustand } from '../../tests/testdaten/demo-start'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import { dict, loadOverlay } from '../i18n/ui'
import type { Week } from '../data/types'
import { AusfallBanner, TerminListe } from './WeekBadges'
import { WeekNav } from './WeekNav'

/**
 * **Die Banner über dem Wochenprogramm.**
 *
 * Sie beantworten in einem Blick die Frage, die im Saal am häufigsten gestellt
 * wird: *Findet diese Woche überhaupt etwas statt — und wann?* Genau deshalb
 * sind hier mehrere Regeln zusammengekommen, die nichts miteinander zu tun
 * haben und trotzdem dieselbe Fläche teilen:
 *
 * - Der **Grund eines Ausfalls** sind die Worte des Planers und bleiben
 *   unübersetzt. Zu sehen ist der durchgestrichene Name der Zusammenkunft;
 *   vorgelesen wird dazu „entfällt" — das Durchstreichen liest niemand vor.
 *
 * Die Chips unter der Wochen-Navigation gibt es seit T121 nicht mehr: Den
 * Anlass nennt die Wochenwahl (`WochenWahl`), eine verlegte oder ausgefallene
 * Zusammenkunft ihre Karte (`MeetingTabs`).
 */

const t = dict('de')

function woche(over: Partial<Week> = {}): Week {
  return {
    range: '1.–7. September', book: '', start: '2026-09-07', 
    mid: { date: 'Di, 8. September · 19:00', end: '20:45', sections: [], helpers: {} },
    we: { date: 'So, 13. September · 10:00', end: '11:45', sections: [], helpers: {} },
    ...over,
  }
}

function buehne(kind: string, inhalt: ReactNode, over: Partial<AppState> = {}) {
  const dispatch = vi.fn()
  const state: AppState = { ...demoZustand(), dataStatus: 'ready', ...over }
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>{inhalt}</AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  void kind
  return { dispatch, ...render(<Buehne />) }
}

afterEach(cleanup)

describe('Das Ausfall-Banner (T30)', () => {
  it('streicht den Namen der Zusammenkunft durch und nennt den Grund des Planers', () => {
    const aus = woche({ dev: { mid: { cancelled: true, reason: 'Kongress in Nürnberg' } } })
    const { container } = buehne('aus', <AusfallBanner week={aus} tab="mid" />)
    expect(container.querySelector('.ausfall-name')?.textContent).toBe(t.tabMid)
    expect(container.querySelector('.ausfall-grund')?.textContent).toBe('Kongress in Nürnberg')
  })

  it('ohne Grund bleibt der durchgestrichene Name allein — das genügt', () => {
    const aus = woche({ dev: { mid: { cancelled: true } } })
    const { container } = buehne('aus', <AusfallBanner week={aus} tab="mid" />)
    expect(container.querySelector('.ausfall-name')).toBeTruthy()
    expect(container.querySelector('.ausfall-grund')).toBeNull()
  })

  it('der Grund steht in Leserichtung seiner eigenen Schrift — er ist unübersetzter Freitext', () => {
    const aus = woche({ dev: { mid: { cancelled: true, reason: 'Kongress' } } })
    const { container } = buehne('aus', <AusfallBanner week={aus} tab="mid" />)
    expect(container.querySelector('.ausfall-grund')?.getAttribute('dir')).toBe('auto')
  })

  it('eine Verlegung ohne Grund zeigt nichts — den neuen Tag nennt der Termin', () => {
    const verlegt = woche({ dev: { mid: { wd: 4, time: '18:30' } } })
    const { container } = buehne('aus', <AusfallBanner week={verlegt} tab="mid" />)
    expect(container.querySelector('.ausfall-banner')).toBeNull()
  })

  it('bei einer Verlegung mit Grund: der Name ungestrichen, darunter die Worte des Planers', () => {
    const verlegt = woche({ dev: { mid: { wd: 4, reason: 'Saal belegt' } } })
    const { container } = buehne('aus', <AusfallBanner week={verlegt} tab="mid" />, { lang: 'en' })
    expect(container.querySelector('.ausfall-banner--verlegt')).not.toBeNull()
    expect(container.querySelector('s')).toBeNull()
    expect(container.querySelector('.sr-only')).toBeNull()
    expect(container.querySelector('.ausfall-grund')?.textContent).toBe('Saal belegt')
  })

  it('ein Grund ohne Abweichung zeigt nichts', () => {
    const { container } = buehne('aus', <AusfallBanner week={woche({ dev: { mid: { reason: 'Saal belegt' } } })} tab="mid" />)
    expect(container.querySelector('.ausfall-banner')).toBeNull()
  })

  it('ohne Woche stürzt es nicht ab — die leere Versammlung hat keine', () => {
    const { container } = buehne('aus', <AusfallBanner week={undefined} tab="mid" />)
    expect(container.querySelector('.ausfall-banner')).toBeNull()
  })

  it('meldet sich als Statusmeldung — auch für Screenreader', () => {
    const aus = woche({ dev: { mid: { cancelled: true } } })
    const { container } = buehne('aus', <AusfallBanner week={aus} tab="mid" />)
    expect(container.querySelector('.ausfall-banner')?.getAttribute('role')).toBe('status')
  })

  it('vorgelesen wird „entfällt" — das Durchstreichen liest kein Vorleseprogramm vor', async () => {
    await loadOverlay('ar')
    expect(dict('ar').druckEntfaellt, 'Arabisch nicht geladen').not.toBe(dict('en').druckEntfaellt)
    const aus = woche({ dev: { mid: { cancelled: true } } })
    for (const lang of ['de', 'ar'] as const) {
      const { container } = buehne('aus', <AusfallBanner week={aus} tab="mid" />, { lang })
      expect(container.querySelector('.ausfall-banner .sr-only')?.textContent?.trim()).toBe(dict(lang).druckEntfaellt)
      cleanup()
    }
  })
})

describe('Weitere Termine der Woche (T63)', () => {
  const mitTerminen = (): Week =>
    woche({
      termine: [
        { id: 'x2', title: 'Ältestenbesprechung', wd: 4, time: '19:30', place: 'Saal' },
        { id: 'x1', title: 'Pionierbesprechung', wd: 1, time: '18:00' },
      ],
    } as Partial<Week>)

  it('stehen nach Wochentag sortiert da — nicht in Eingabereihenfolge', () => {
    const { container } = buehne('termine', <TerminListe week={mitTerminen()} />)
    expect([...container.querySelectorAll('.termin-was')].map((x) => x.textContent)).toEqual([
      'Pionierbesprechung', 'Ältestenbesprechung',
    ])
  })

  it('jeder nennt Tag und Uhrzeit, der Ort steht nur, wenn einer da ist', () => {
    const { container } = buehne('termine', <TerminListe week={mitTerminen()} />)
    const zeilen = [...container.querySelectorAll('.termin-zeile')]
    expect(zeilen[0]!.querySelector('.termin-wann')?.textContent).toBe('Montag · 18:00')
    expect(zeilen[0]!.querySelector('.termin-ort')).toBeNull()
    expect(zeilen[1]!.querySelector('.termin-ort')?.textContent).toBe('Saal')
  })

  it('in Persisch steht die Uhrzeit in den Ziffern der Sprache — Bezeichnung und Ort, wie der Planer sie geschrieben hat', () => {
    const w = woche({ termine: [{ id: 'x1', title: 'Besprechung 2', wd: 1, time: '18:00', place: 'Hauptstraße 12' }] } as Partial<Week>)
    const zeile = buehne('termine', <TerminListe week={w} />, { lang: 'fa' }).container.querySelector('.termin-zeile')!
    expect(zeile.querySelector('.termin-wann')?.textContent).toContain(ziffernDerSprache('18:00', 'fa'))
    expect(zeile.querySelector('.termin-wann')?.textContent).not.toMatch(/[0-9]/)
    expect(zeile.querySelector('.termin-was')?.textContent).toBe('Besprechung 2')
    expect(zeile.querySelector('.termin-ort')?.textContent).toBe('Hauptstraße 12')
  })

  it('die Bezeichnung bleibt in ihrer eigenen Leserichtung — sie ist unübersetzter Freitext', () => {
    const { container } = buehne('termine', <TerminListe week={mitTerminen()} />)
    expect(container.querySelector('.termin-was')?.getAttribute('dir')).toBe('auto')
  })

  it('ein Termin ohne Tag steht hinten und ohne Zeitangabe da — er ist unfertig', () => {
    const w = woche({
      termine: [
        { id: 'x1', title: 'Ohne Tag' },
        { id: 'x2', title: 'Mit Tag', wd: 1 },
      ],
    } as Partial<Week>)
    const { container } = buehne('termine', <TerminListe week={w} />)
    const zeilen = [...container.querySelectorAll('.termin-zeile')]
    expect(zeilen.map((z) => z.querySelector('.termin-was')?.textContent)).toEqual(['Mit Tag', 'Ohne Tag'])
    expect(zeilen[1]!.querySelector('.termin-wann')).toBeNull()
  })

  it('ohne Termine steht keine Liste da', () => {
    expect(buehne('termine', <TerminListe week={woche()} />).container.querySelector('.termin-liste'))
      .toBeNull()
  })

  it('ohne Woche ebenso wenig', () => {
    expect(buehne('termine', <TerminListe week={undefined} />).container.querySelector('.termin-liste'))
      .toBeNull()
  })
})

describe('Die Wochen-Navigation', () => {
  const nav = (canPrev: boolean, canNext: boolean, onPrev = vi.fn(), onNext = vi.fn()) =>
    buehne('nav', (
      <WeekNav canPrev={canPrev} canNext={canNext} onPrev={onPrev} onNext={onNext}>
        <span className="probe">1.–7. September</span>
      </WeekNav>
    ))

  it('die beiden Pfeile sind benannt — sonst hört ein Screenreader nur „Schaltfläche"', () => {
    const { container } = nav(true, true)
    expect([...container.querySelectorAll('.week-arrow')].map((b) => b.getAttribute('aria-label'))).toEqual([
      t.a11yPrevWeek, t.a11yNextWeek,
    ])
  })

  it('der Mittelteil trägt, was hineingegeben wird', () => {
    const { container } = nav(true, true)
    expect(container.querySelector('.week-center .probe')?.textContent).toBe('1.–7. September')
  })

  it('blättern löst genau die passende Seite aus', () => {
    const prev = vi.fn()
    const next = vi.fn()
    const { container } = nav(true, true, prev, next)
    const pfeile = [...container.querySelectorAll('.week-arrow')]
    fireEvent.click(pfeile[0]!)
    fireEvent.click(pfeile[1]!)
    expect(prev).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('am Rand ist der jeweilige Pfeil gesperrt — er liefe ins Leere', () => {
    const { container } = nav(false, true)
    const pfeile = [...container.querySelectorAll<HTMLButtonElement>('.week-arrow')]
    expect(pfeile[0]!.getAttribute('aria-disabled')).toBe('true')
    expect(pfeile[1]!.getAttribute('aria-disabled')).toBe('false')
  })

  it('gesperrt per aria-disabled, nicht per disabled — der Fokus bleibt am Pfeil (15.10.2026)', () => {
    // Wer mit der Tastatur bis zur letzten Woche blättert, sperrt den Pfeil
    // unter dem eigenen Fokus. Ein `disabled` gab den Fokus an die Seite ab
    // (im Browser gemessen), und der nächste Tab begann wieder oben.
    const { container } = nav(false, false)
    for (const pfeil of container.querySelectorAll<HTMLButtonElement>('.week-arrow')) {
      expect(pfeil.disabled).toBe(false)
      expect(pfeil.getAttribute('aria-disabled')).toBe('true')
    }
  })

  it('ein gesperrter Pfeil löst auch beim Tippen nichts aus', () => {
    const prev = vi.fn()
    const { container } = nav(false, true, prev)
    fireEvent.click(container.querySelector('.week-arrow')!)
    expect(prev).not.toHaveBeenCalled()
  })
})
