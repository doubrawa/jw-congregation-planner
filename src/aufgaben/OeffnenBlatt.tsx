import { useApp } from '../app/context'
import { vorzulegendeGesuche } from '../app/vorlegen'
import { Zeichen } from '../bausteine/Zeichen'
import { Sheet } from '../components/Sheet'
import { aufgabenTitelSprache, aufgabenZeilen, fill, useT, wortMitZahl } from '../i18n/useT'
import { GesuchText } from './Angebot'
import { AufgabeWann } from './AufgabeText'
import './aufgaben.css'

/**
 * **Das Blatt beim Öffnen der App.** Es legt zweierlei vor, aus derselben
 * Ableitung — eine zweite Mechanik neben dem Bestätigen wäre ein zweiter Ort,
 * an dem so etwas vergessen wird:
 *
 *  1. **Offene Zuteilungen** — je Aufgabe Bestätigen oder „Ich kann nicht"
 *     (das Absage-Blatt), unten „Alle bestätigen" für alles auf einmal.
 *  2. **Offene Ersatzgesuche** — freiwillig. Ohne das Blatt erreichten sie
 *     nur, wer von selbst nachsah oder über einen Push hereinkam.
 *
 * **Eine Aufgabe je Blatt.** Stehen eigene Zuteilungen offen, geht es um sie:
 * Die Gesuche stehen dann als eine Zeile darunter, die zu „Freie Plätze"
 * führt — mit ihren Knöpfen standen bei fünf Aufgaben und vier Gesuchen 20
 * Knöpfe im Blatt, und „Alle bestätigen" erst unter den Gesuchen. Sind keine
 * offen, legt das Blatt die Gesuche selbst vor, mit Übernehmen und „Nein, danke".
 *
 * **„Später" legt es weg** — auch mit offenen Zuteilungen; wer gerade nur
 * nachsehen will, kommt an alles andere heran. Beim nächsten Öffnen liegt es
 * wieder da (`login`), und die Zahl am Menüpunkt erinnert dazwischen.
 *
 * **„Nein, danke" beantwortet ein Gesuch**: Danach legt das Blatt es nicht mehr
 * vor. Übernehmen geht weiter unter „Freie Plätze".
 */
export function OeffnenBlatt() {
  const { state, dispatch } = useApp()
  const i18n = useT()
  const { t } = i18n
  const offen = state.myTasks.filter((task) => task.status === 'offen')
  const gesuche = vorzulegendeGesuche(state.substituteReqs)
  const spaeter = () => dispatch({ type: 'closeConfirm' })
  const zumEinspringen = (): void => {
    dispatch({ type: 'closeConfirm' })
    dispatch({ type: 'navigate', screen: 'freie', abschnitt: 'einspringen' })
  }

  return (
    <Sheet
      label={offen.length > 0 ? t.confirmTitle : t.einspringenTitle}
      title={offen.length > 0 ? t.confirmTitle : t.einspringenTitle}
      sub={offen.length > 0 ? wortMitZahl(t.dashZuBest, offen.length) : t.einspringenHint}
      schliessen={false}
      onClose={spaeter}
    >
      <div className="sheet-inhalt oeffnen-liste">
        {offen.map((task) => {
          const { titel, unter } = aufgabenZeilen(task, i18n)
          return (
            <div key={task.id} className="oeffnen-aufgabe">
              <div className="oeffnen-text">
                <span className="oeffnen-wann">
                  <AufgabeWann task={task} />
                </span>
                <span className="oeffnen-titel" lang={aufgabenTitelSprache(task, state.lang, state.congLang)}>
                  {titel}
                </span>
                {unter && <span className="klein-text">{unter}</span>}
              </div>
              <div className="oeffnen-knoepfe">
                <button type="button" className="knopf-haupt" onClick={() => dispatch({ type: 'confirmTask', id: task.id })}>
                  {t.bestaetigen}
                </button>
                <button type="button" className="knopf-leise" onClick={() => dispatch({ type: 'openAbsage', id: task.id })}>
                  {t.kannNicht}
                </button>
              </div>
            </div>
          )
        })}

        {gesuche.length > 0 && offen.length > 0 && (
          <button type="button" className="oeffnen-einspringen" onClick={zumEinspringen}>
            <span className="oeffnen-text">
              <span className="oeffnen-titel">{wortMitZahl(t.einspringenTitle, gesuche.length)}</span>
              <span className="klein-text">{t.einspringenHint}</span>
            </span>
            <Zeichen name="weiter" />
          </button>
        )}

        {gesuche.length > 0 && offen.length === 0 && (
          <section className="oeffnen-gesuche">
            {gesuche.map((req) => (
              <div key={req.key} className="oeffnen-aufgabe">
                <GesuchText req={req} />
                <div className="oeffnen-knoepfe">
                  <button
                    type="button"
                    className="knopf-dunkel"
                    onClick={() => dispatch({ type: 'openUebernehmen', auswahl: { art: 'gesuch', key: req.key } })}
                  >
                    {t.uebernehmen}
                  </button>
                  <button type="button" className="knopf-leise" onClick={() => dispatch({ type: 'gesuchAblehnen', key: req.key })}>
                    {t.neinDanke}
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
      <div className="sheet-fuss sheet-fuss--haupt">
        {offen.length > 1 ? (
          <button type="button" className="knopf-umriss" onClick={() => dispatch({ type: 'confirmAll' })}>
            {fill(t.alleNBestaetigen, { n: offen.length })}
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="knopf-leise" onClick={spaeter}>
          {t.spaeter}
        </button>
      </div>
    </Sheet>
  )
}
