import { useEffect, useId, useRef, useState } from 'react'
import { fromIso, isoDay } from '../data/meeting-dates'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import { Chevron } from './Chevron'
import { gebundenesDatum } from './datum-anzeige'
import { imMonat, monatPlus, monatsRaster, monatVon, wochentagKuerzel } from './kalender'
import { useBackDismiss } from './useBackDismiss'
import { useEscape } from './useEscape'
import './datepicker.css'

/**
 * Eigener Datums-Popup-Kalender (statt des nicht stylebaren nativen
 * `<input type="date">`). Controlled über ISO-Strings ("YYYY-MM-DD"); Wochentags-
 * und Monatsnamen kommen aus `Intl` (locale). `min`/`max` (ISO) sperren Tage —
 * so lassen sich Von/Bis koppeln. Layout spiegelt sich in RTL automatisch.
 */
interface DatePickerProps {
  value: string
  onChange: (iso: string) => void
  locale: string
  min?: string
  max?: string
  placeholder: string
  ariaLabel: string
  prevLabel: string // Vorlesbare Beschriftung „‹" (Screenreader)
  nextLabel: string // Vorlesbare Beschriftung „›"
}

/**
 * Wo der Kalender ohne gewählten Tag beginnt: heute — oder am nächsten Tag, der
 * sich wählen lässt. Für die Woche des Gedächtnismahls im März öffnete er sonst
 * im Dezember, mit lauter gesperrten Tagen.
 */
function ersterMonatstag(min: string | undefined, max: string | undefined): string {
  const heute = isoDay(new Date())
  if (min && heute < min) return min
  return max && heute > max ? max : heute
}

/**
 * Beim Öffnen rückt der Kalender ganz ins Bild. In einem Blatt endete er sonst
 * unter dessen Rand, und die letzte Woche des Monats war erst nach Rollen da.
 */
function insBild(kalender: HTMLDivElement | null): void {
  kalender?.scrollIntoView({ block: 'nearest' })
}

export function DatePicker({ value, onChange, locale, min, max, placeholder, ariaLabel, prevLabel, nextLabel }: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const start = value || ersterMonatstag(min, max)
  const [view, setView] = useState(() => monatVon(start))
  const ref = useRef<HTMLDivElement>(null)
  const markeId = useId()
  const wertId = useId()

  // Beim Öffnen auf den gewählten (bzw. aktuellen) Monat springen.
  useEffect(() => {
    if (open) setView(monatVon(start))
  }, [open, start])

  // Escape und die Zurück-Taste gehören dem offenen Kalender, nicht dem Blatt,
  // in dem er steht: Ein Druck schließt nur ihn, der nächste das Blatt.
  useEscape(() => setOpen(false), open)
  useBackDismiss(open, () => setOpen(false))

  // Ein Klick außerhalb schließt das Popup.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Über `datum-anzeige`: einmal gebaute Formate, Zahl und Wort gebunden (T128).
  const label = value ? gebundenesDatum(fromIso(value), locale, 'tagKurzJahr') : ''
  const title = gebundenesDatum(new Date(view.y, view.m, 1), locale, 'monatJahr')
  // „Heute" ist ein örtlicher Begriff: `isoDay` liest die örtlichen Bestandteile
  // — der UTC-Tag wäre in Mitteleuropa nach Mitternacht noch der gestrige.
  const todayIso = isoDay(new Date())
  const shift = (delta: number) => setView(monatPlus(view, delta))

  return (
    <div className="dp" ref={ref}>
      {/* Vorgelesen wird die Beschriftung, dann das Datum, wie es dasteht
          (WCAG 2.5.3). `aria-labelledby` statt Inhalt: In einer Marke
          (`BlattFeld`, eine `<label>`) nähme der Browser sonst deren Text als
          Namen und übergänge das gewählte Datum (gemessen in Chrome). */}
      <button
        type="button"
        className={value ? 'dp-field' : 'dp-field dp-field--empty'}
        aria-labelledby={`${markeId} ${wertId}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span id={markeId} className="sr-only">
          {ariaLabel}
        </span>
        <span id={wertId}>{label || placeholder}</span>
        <svg className="dp-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M2 6.5h12M5 1.5v3M11 1.5v3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        // **Steht der Wähler in einer Marke** (`BlattFeld`, eine `<label>`),
        // gibt der Browser jeden Klick auf eine Fläche ohne eigenen Knopf —
        // Monatstitel, Wochentage, die Fugen des Rasters — an das erste Feld der
        // Marke weiter: an den Auslöser, der den Kalender wieder zuklappte
        // (gemessen am 15.10.2026, Trolley eintragen). Ein Klick hier drin ist
        // erledigt; die Knöpfe haben ihn da schon bekommen.
        <div ref={insBild} className="dp-pop" role="dialog" aria-label={ariaLabel} onClick={(e) => e.preventDefault()}>
          <div className="dp-head">
            <button type="button" className="dp-nav" aria-label={prevLabel} onClick={() => shift(-1)}>
              <Chevron dir="prev" />
            </button>
            <div className="dp-title">{title}</div>
            <button type="button" className="dp-nav" aria-label={nextLabel} onClick={() => shift(1)}>
              <Chevron dir="next" />
            </button>
          </div>
          <div className="dp-weekdays">
            {wochentagKuerzel(locale).map((w, i) => (
              <span key={i}>{w}</span>
            ))}
          </div>
          <div className="dp-grid">
            {monatsRaster(view).map((di) => {
              const disabled = (min != null && di < min) || (max != null && di > max)
              const cls = ['dp-day']
              if (!imMonat(di, view)) cls.push('dp-day--muted')
              if (di === value) cls.push('dp-day--sel')
              else if (di === todayIso) cls.push('dp-day--today')
              return (
                <button
                  key={di}
                  type="button"
                  className={cls.join(' ')}
                  disabled={disabled}
                  onClick={() => {
                    onChange(di)
                    setOpen(false)
                  }}
                >
                  {ziffernDerSprache(Number(di.slice(8)), locale)}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
