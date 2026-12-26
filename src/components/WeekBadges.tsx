import { useT } from '../i18n/useT'
import { useApp } from '../app/context'
import { zusammenkunftName } from './anlass-name'
import { abweichungsGrund, istAusgefallen, verlegungsGrund } from '../data/helpers'
import { termineVon } from '../data/termine'
import type { MeetingKey, Week } from '../data/types'
import { terminWann } from './termin-anzeige'
import './components.css'

/**
 * Hinweis, dass diese Zusammenkunft in dieser Woche **nicht stattfindet** (T30)
 * — oder dass sie verlegt ist und der Planer dazu einen Grund genannt hat.
 *
 * Beim Ausfall ist zu sehen der Name der Zusammenkunft, durchgestrichen — das ist
 * unmissverständlich, auch ohne Satz. Vorgelesen wird dazu „entfällt"
 * (`druckEntfaellt`, dasselbe Wort wie auf dem Druckbogen): Das Durchstreichen
 * liest kein Vorleseprogramm vor.
 *
 * Darunter steht der Grund, den der Planer selbst eingetragen hat — seine
 * Worte, in seiner Sprache, wie ein Name oder ein Vortragsthema. Ohne Grund
 * bleibt der durchgestrichene Name allein stehen; das ist selten, wer eine
 * Zusammenkunft absagt, schreibt üblicherweise dazu, warum.
 *
 * Bei einer Verlegung steht der Name nicht durchgestrichen da, und ohne Grund
 * gibt es keinen Hinweis: Den neuen Tag nennt schon der Termin.
 */
export function AusfallBanner({ week, tab }: { week: Week | undefined; tab: MeetingKey }) {
  const { t } = useT()
  if (!week) return null
  const ausgefallen = istAusgefallen(week, tab)
  if (!ausgefallen && !verlegungsGrund(week, tab)) return null
  const grund = abweichungsGrund(week, tab)
  const name = zusammenkunftName(week, tab, t)
  return (
    <div className={ausgefallen ? 'ausfall-banner' : 'ausfall-banner ausfall-banner--verlegt'} role="status">
      {ausgefallen ? (
        <>
          <s className="ausfall-name">{name}</s>
          <span className="sr-only"> {t.druckEntfaellt}</span>
        </>
      ) : (
        <span>{name}</span>
      )}
      {grund && (
        <div className="ausfall-grund" dir="auto">
          {grund}
        </div>
      )}
    </div>
  )
}

/**
 * Weitere Termine dieser Woche (T63) — für **alle** sichtbar, denn es sind
 * Ankündigungen und keine Zuteilungen.
 *
 * Aufgebaut wie das Ausfall-Banner darüber und aus demselben Grund: Der Text
 * gehört dem Planer. Übersetzt wird nur, was gemessen vorliegt — der Wochentag
 * kommt aus `Intl`, die Uhrzeit in den Ziffern der Sprache, alles andere
 * (Bezeichnung, Ort) steht so da, wie er es geschrieben hat. Ein Kopf wie „WEITERE TERMINE" wäre ein erfundenes Wort in
 * jeder anderen Sprache; die Zeilen tragen ihre Bedeutung selbst.
 */
export function TerminListe({ week }: { week: Week | undefined }) {
  const { state } = useApp()
  const termine = termineVon(week)
  if (termine.length === 0) return null
  return (
    <div className="termin-liste">
      {termine.map((termin) => {
        const wann = terminWann(termin, state.lang)
        return (
          <div key={termin.id} className="termin-zeile">
            {wann && <span className="termin-wann">{wann}</span>}
            <span className="termin-was" dir="auto">
              {termin.title}
            </span>
            {termin.place && (
              <span className="termin-ort" dir="auto">
                {termin.place}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
