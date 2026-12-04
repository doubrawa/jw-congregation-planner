import { useApp } from '../app/context'
import { Zeichen } from '../bausteine/Zeichen'
import { Sheet } from '../components/Sheet'
import { personLabel } from '../data/helpers'
import { sichtbareNotizen } from '../data/planer-notizen'
import { useT } from '../i18n/useT'

/**
 * **Planer-Notizen beachten** — nach „Automatisch", wenn es Personen mit
 * Planer-Notiz eingeteilt hat. Die Automatik kann freien Text nicht lesen
 * („nur in geraden Wochen"); ob es passt, entscheidet der Planer. Je Person ihr
 * Name und ihre Notiz. Zurück geht es wie sonst: einen Platz im Plan, alles
 * mit „Rückgängig" in der Meldung darunter.
 *
 * Wer inzwischen keine Notiz mehr hat oder gar nicht mehr da ist, fällt heraus;
 * bleibt niemand, steht kein leeres Blatt da.
 */
export function NotizHinweisBlatt({ personen }: { personen: readonly string[] }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const notizen = sichtbareNotizen(state)
  const zeilen = personen.flatMap((id) => {
    const person = state.persons.find((p) => p.id === id)
    const notiz = notizen[id]
    return person && notiz ? [{ id, name: personLabel(person), notiz }] : []
  })
  if (zeilen.length === 0) return null
  const schliessen = () => dispatch({ type: 'notizHinweisWeg' })
  return (
    <Sheet label={t.notizHinweisTitel} title={t.notizHinweisTitel} onClose={schliessen}>
      <div className="sheet-inhalt">
        <p className="klein-text">{t.notizHinweisText}</p>
        <ul className="notiz-hinweis-liste">
          {zeilen.map((z) => (
            <li key={z.id} className="notiz-hinweis-zeile">
              <span className="notiz-hinweis-name" dir="auto">
                {z.name}
              </span>
              <span className="zuteilen-notiz">
                <Zeichen name="notiz" />
                <span className="notiz-hinweis-text" dir="auto">
                  <span className="sr-only">{t.planerNotiz}: </span>
                  {z.notiz}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="sheet-fuss-ende">
        <button type="button" className="knopf-haupt" onClick={schliessen}>
          {t.fertig}
        </button>
      </div>
    </Sheet>
  )
}
