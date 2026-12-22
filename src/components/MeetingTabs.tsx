import { useApp } from '../app/context'
import { Zeichen } from '../bausteine/Zeichen'
import { istAusgefallen, MEETING_TABS } from '../data/helpers'
import { meetingDate, meetingTime, regelzeit, versatzAbMontag, wirktAb } from '../data/meeting-dates'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import { useT } from '../i18n/useT'
import type { MeetingTab, Week } from '../data/types'
import { datumsFormat } from './datum-anzeige'
import './components.css'

interface MeetingTabsProps {
  tab: MeetingTab
  onChange: (tab: MeetingTab) => void
  /*
   * Einen dritten Reiter „Predigtdienst" gab es hier bis T120. Der Predigtdienst
   * ist seitdem ein eigenes Thema im Menü — die Reiter hier gehören allein den
   * Zusammenkünften.
   */
  /**
   * Weiterer Eintrag: „Woche einrichten" (T64, T121 `GWochePlanen`) — Anlass,
   * Abweichungen, Termine, Programm. Nur im Planen und nur für den Admin; das
   * Ansehen ist für alle nur lesend, und der Gruppenaufseher plant ohnehin nur
   * den Predigtdienst.
   *
   * Er trägt sein Zeichen und sein Wort: Das Zeichen allein sagt niemandem,
   * was dahinter liegt.
   */
  showEdit?: boolean
  /**
   * Die gezeigte Woche. Weicht sie ab (T30), steht auf der Karte ihr
   * **tatsächlicher** Tag — nicht der Rhythmus aus den Einstellungen. Sonst
   * stünde „Sonntag" über einer Zusammenkunft, die auf Samstag verlegt wurde.
   * Ohne Woche gilt weiterhin der Rhythmus, und das Datum fehlt.
   */
  week?: Week
}

/**
 * **Die beiden Zusammenkünfte der Woche als Karten** (T121, `GAnsehenWoche`):
 * je Karte der Wochentag, darunter Datum und Uhrzeit — „Dienstag · 8.9. ·
 * 19:00". Die gewählte ist in der Textfarbe hinterlegt, wie der gedrückte
 * Knopf der `Wahl`. Eine ausgefallene steht durchgestrichen da (T30).
 *
 * Vorgelesen wird, was dasteht — „Dienstag 8.9. · 19:00" —, und wofür die
 * Karten stehen, sagt ihre Gruppe („Zusammenkünfte"). Ein eigener Name je
 * Karte („Versammlung Dienstag, …") enthielte in manchen Sprachen den
 * sichtbaren Text nicht am Stück („Tuesday meeting, 9/8"), und Sprachsteuerung
 * fände die Karte nicht unter dem, was man sieht (WCAG 2.5.3). Bei einer
 * ausgefallenen folgt „entfällt" (`druckEntfaellt`) — das Durchstreichen liest
 * kein Vorleseprogramm vor.
 */
export function MeetingTabs({ tab, onChange, showEdit = false, week }: MeetingTabsProps) {
  const { state } = useApp()
  const { t } = useT()
  const zeiten = state.congregation.times
  const tagName = datumsFormat(state.lang, 'wochentag')
  const tagZahl = datumsFormat(state.lang, 'tagZahl')

  return (
    <div className="meeting-tabs" role="group" aria-label={t.navZusammenkuenfte}>
      {MEETING_TABS.map((key) => {
        let datum: Date
        let wann: string
        if (week) {
          // Verlegte Woche → ihr echter Tag (T30), sonst der Rhythmus dieser Woche.
          datum = meetingDate(week, key, zeiten)
          // Das Gedächtnismahl hat keine Uhrzeit, solange niemand sie eingetragen hat.
          wann = [tagZahl.format(datum), ziffernDerSprache(meetingTime(week, key, zeiten), state.lang)].filter(Boolean).join(' · ')
        } else {
          // Ohne Woche gilt, was heute gilt — nicht die Grundzeit von vor einem
          // Wechsel. Der Wochentag gezählt vom Montag, 1. Januar 2024, örtlich
          // zur Mittagszeit, damit keine Zeitzone ihn verschiebt.
          const heute = regelzeit(zeiten, key, wirktAb())
          datum = new Date(2024, 0, 1 + versatzAbMontag(heute.wd), 12)
          wann = ziffernDerSprache(heute.time, state.lang)
        }
        const name = tagName.format(datum)
        const aus = istAusgefallen(week, key)
        return (
          <button
            key={key}
            type="button"
            className={tab === key ? 'meeting-tab is-active' : 'meeting-tab'}
            aria-pressed={tab === key}
            onClick={() => onChange(key)}
          >
            {/* Das Leerzeichen trennt Tag und Zeit im vorgelesenen Text — in
                der Spalte ist es nicht zu sehen. */}
            <span className="meeting-tab-name">{aus ? <s>{name}</s> : name}</span>{' '}
            <span className="meeting-tab-wann">{wann}</span>
            {aus && <span className="sr-only">, {t.druckEntfaellt}</span>}
          </button>
        )
      })}
      {/* „Woche einrichten" ist kein Reiter neben den Tagen: Es führt auf eine
          Unterseite mit eigenem Zurück — deshalb ein Knopf mit Pfeil, ohne die
          Fläche der Tage und ohne „gedrückt". */}
      {showEdit && (
        <button type="button" className="woche-einrichten-knopf" onClick={() => onChange('edit')}>
          <Zeichen name="einstellungen" />
          <span className="woche-einrichten-wort">{t.wocheEinrichten}</span>
          <Zeichen name="weiter" />
        </button>
      )}
    </div>
  )
}
