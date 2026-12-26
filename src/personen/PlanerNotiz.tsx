import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../app/context'
import { Sheet } from '../components/Sheet'
import { useUebernehmen } from '../components/useUebernehmen'
import { personLabel } from '../data/helpers'
import { rechteVon } from '../data/rechte'
import { PLANER_NOTIZ_MAX, type Person } from '../data/types'
import { useT } from '../i18n/useT'

/**
 * **Die Planer-Notiz einer Person** — ein freier Hinweis, den das Zuteilen
 * unter ihrem Namen zeigt („Fährt nur mit dem Bus"). Admin und Planer lesen und
 * schreiben sie, sonst niemand (`planer_notizen`); die Karte steht deshalb nur
 * bei ihnen.
 *
 * Offline fehlt sie ganz: Die Momentaufnahme trägt keine Notizen
 * (`lib/snapshot.ts`), und die Karte sagte sonst „Hinzufügen", als hätte die
 * Person keine.
 */
export function PlanerNotizKarte({ person, onAendern }: { person: Person; onAendern: () => void }) {
  const { state } = useApp()
  const { t } = useT()
  if (!rechteVon(state).zuteilen || state.staleAt !== null) return null
  const notiz = state.planerNotizen[person.id]
  return (
    <section className="karte person-karte">
      <div className="person-karte-kopf">
        <h2 className="abschnitt-titel karte-titel">{t.planerNotiz}</h2>
        <button type="button" className="knopf-leise person-aendern" onClick={onAendern}>
          {notiz ? t.aendern : t.hinzufuegenKnopf}
        </button>
      </div>
      {/* `dir="auto"`: Die Notiz gehört dem, der sie schreibt, nicht der App. */}
      {notiz ? (
        <p className="person-notiz-text" dir="auto">
          {notiz}
        </p>
      ) : (
        <p className="klein-text">{t.planerNotizHint}</p>
      )}
    </section>
  )
}

/**
 * **Die Notiz schreiben.** Sie gilt beim Schließen, wie der Name in „Person
 * bearbeiten" (`useUebernehmen`): Ein halb getippter Satz stünde sonst schon
 * beim Zuteilen — und ginge Buchstabe für Buchstabe an die Datenbank. Leer
 * geschlossen ist die Notiz entfernt. Wer nichts geändert hat, schreibt nichts —
 * auch dann nicht, wenn inzwischen ein anderer die Notiz geändert hat.
 */
export function PlanerNotizBlatt({ person, onClose }: { person: Person; onClose: () => void }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const hinweisId = useId()
  const alt = state.planerNotizen[person.id] ?? ''
  const [beimOeffnen] = useState(alt)
  const [text, setText] = useState(beimOeffnen)
  const blatt = useUebernehmen(() => {
    const neu = text.trim()
    if (neu !== beimOeffnen && neu !== alt) dispatch({ type: 'planerNotizSetzen', personId: person.id, notiz: text })
  })
  const schliessen = () => {
    blatt.uebernehmen()
    onClose()
  }
  return createPortal(
    <Sheet label={t.planerNotiz} title={t.planerNotiz} sub={<span dir="auto">{personLabel(person)}</span>} onClose={schliessen}>
      <div className="sheet-inhalt blatt-felder">
        <textarea
          className="feld person-notiz-feld"
          dir="auto"
          rows={4}
          maxLength={PLANER_NOTIZ_MAX}
          value={text}
          placeholder={t.planerNotizPh}
          aria-label={t.planerNotiz}
          aria-describedby={hinweisId}
          onChange={(e) => setText(e.target.value)}
        />
        <p id={hinweisId} className="klein-text">
          {t.planerNotizHint}
        </p>
      </div>
      <div className="sheet-fuss-ende">
        <button type="button" className="knopf-haupt" onClick={schliessen}>
          {t.fertig}
        </button>
      </div>
    </Sheet>,
    document.body,
  )
}
