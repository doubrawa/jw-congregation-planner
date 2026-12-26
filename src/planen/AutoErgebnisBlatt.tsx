import { useEffect, useMemo } from 'react'
import { useApp } from '../app/context'
import { useAbwesend } from '../app/useAbwesend'
import { Name, SatzMitNamen } from '../bausteine/Name'
import { abwesendText } from '../components/abwesenheit-anzeige'
import { wochenSpanne } from '../components/datum-anzeige'
import { einschraenkungSatz } from '../components/einschraenkung-anzeige'
import { Sheet } from '../components/Sheet'
import { treffpunktTagLabel } from '../components/treffpunkt-beschriftung'
import { displayName, personLabel, reinigungsGruppen } from '../data/helpers'
import { sichtbareNotizen } from '../data/planer-notizen'
import type { AutoErgebnis } from '../data/planung/auto-ergebnis'
import type { SlotSelection } from '../data/types'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import { fill, useT } from '../i18n/useT'
import { NotizZeile } from './NotizZeile'
import { offenGeblieben, type OffenGeblieben } from './offen-geblieben'
import { useUmstandsDaten } from './useUmstandsDaten'
import { useZuteilenKopf } from './useZuteilenKopf'

/**
 * **Nach „Automatisch"** — was der Planer danach ansehen sollte: die Plätze, die
 * offen geblieben sind, je Platz mit den Gründen und dem Weg zum Zuteilen, und
 * die Eingeteilten mit Planer-Notiz. Freien Text kann die Automatik nicht lesen;
 * ob es passt, entscheidet der Planer.
 *
 * „Zuteilen" öffnet das Zuteilen-Blatt darüber; danach steht diese Liste wieder
 * da, ohne den besetzten Platz. Am Desktop teilt die Spalte neben dem Plan zu
 * (`inSpalte`) und geht von selbst zum nächsten offenen Platz — dafür macht das
 * Blatt Platz.
 *
 * Ist alles besetzt und trägt niemand mehr eine Notiz, schließt es sich: Bliebe
 * das Ergebnis liegen, spränge das Blatt wieder auf, sobald einer der Plätze
 * später frei wird.
 */
export function AutoErgebnisBlatt({ ergebnis, inSpalte = false }: { ergebnis: AutoErgebnis; inSpalte?: boolean }) {
  const { state, dispatch } = useApp()
  const { t, tu } = useT()
  const abwesend = useAbwesend()
  const daten = useUmstandsDaten()
  const offen = useMemo(
    () => offenGeblieben(daten, ergebnis.offen, abwesend, { t, tu }),
    [daten, ergebnis.offen, abwesend, t, tu],
  )
  const notizen = sichtbareNotizen(state)
  const mitNotiz = ergebnis.mitNotiz.flatMap((id) => {
    const person = state.persons.find((p) => p.id === id)
    const notiz = notizen[id]
    return person && notiz ? [{ id, name: personLabel(person), notiz }] : []
  })

  const leer = offen.length === 0 && mitNotiz.length === 0
  useEffect(() => {
    if (leer) dispatch({ type: 'autoErgebnisWeg' })
  }, [leer, dispatch])
  if (leer) return null

  const schliessen = () => dispatch({ type: 'autoErgebnisWeg' })
  const zuteilen = (sel: SlotSelection) => {
    if (inSpalte) {
      schliessen()
      // Die Spalte zeigt nur einen Platz des Tages, der daneben steht.
      if (sel.kind !== 'fs' && sel.tab !== state.tab) dispatch({ type: 'setTab', tab: sel.tab })
    }
    dispatch({ type: 'openSlot', sel })
  }

  const titel = offen.length > 0 ? fill(t.autoOffenN, { n: offen.reduce((summe, p) => summe + p.n, 0) }) : t.notizHinweisTitel
  const besetzt = `${fill(t.autoBesetztN, { n: ergebnis.besetzt })} · ${wochenSpanne(ergebnis.woche, state.lang)}`
  return (
    <Sheet label={titel} title={titel} sub={offen.length > 0 ? besetzt : undefined} onClose={schliessen}>
      <div className="sheet-inhalt">
        {offen.length > 0 && (
          <ul className="auto-offen">
            {offen.map((platz) => (
              <OffenerPlatz key={platz.key} platz={platz} woche={ergebnis.woche} onZuteilen={() => zuteilen(platz.sel)} />
            ))}
          </ul>
        )}
        {mitNotiz.length > 0 && (
          <>
            {offen.length > 0 ? (
              <h3 className="auto-abschnitt">{t.notizHinweisTitel}</h3>
            ) : (
              <p className="klein-text">{t.notizHinweisText}</p>
            )}
            <ul className="notiz-hinweis-liste">
              {mitNotiz.map((z) => (
                <li key={z.id} className="notiz-hinweis-zeile">
                  <span className="notiz-hinweis-name" dir="auto">
                    {z.name}
                  </span>
                  <NotizZeile notiz={z.notiz} ganz />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="sheet-fuss-ende sheet-fuss-linie">
        <button type="button" className="knopf-haupt" onClick={schliessen}>
          {t.fertig}
        </button>
      </div>
    </Sheet>
  )
}

/** Ein offener Platz: was und wann, „Zuteilen" — darunter, wen „Automatisch" übergangen hat und warum. */
function OffenerPlatz({ platz, woche, onZuteilen }: { platz: OffenGeblieben; woche: string; onZuteilen: () => void }) {
  const { state } = useApp()
  const { t } = useT()
  const { sel, n, uebergangen, schonDran, niemand } = platz
  const kopf = useZuteilenKopf(sel)
  // Beim Treffpunkt nennt der Kopf nur Zeit und Ort — hier stehen mehrere Tage untereinander.
  const inst = sel.kind === 'fs' ? state.fsWeeks[sel.wi]?.find((i) => i.id === sel.instId) : undefined
  const tag = inst && treffpunktTagLabel(woche, inst.wd, state.lang)
  return (
    <li className="auto-platz">
      <div className="auto-platz-kopf">
        <span className="auto-platz-text">
          <span className="auto-platz-name">
            {kopf.titel}
            {n > 1 && ` ×${inAnzeigeZiffern(n)}`}
          </span>
          <span className="klein-text">
            {tag && `${tag} · `}
            {kopf.sub}
          </span>
        </span>
        <button type="button" className="knopf-pille" aria-label={`${kopf.label}: ${t.spurZuteilen}`} onClick={onZuteilen}>
          {t.spurZuteilen}
        </button>
      </div>
      {sel.groups ? (
        // Ein Gruppen-Dienst bleibt offen, wenn weniger Gruppen reinigen, als er Plätze hat.
        <ul className="auto-gruende">
          <li>{fill(t.gruppenN, { n: reinigungsGruppen(state.groups).length })}</li>
        </ul>
      ) : (
        <ul className="auto-gruende">
          {uebergangen.map(({ person, umstaende }) => (
            <li key={person.id}>
              <Name>{displayName(person)}</Name>
              {': '}
              {umstaende.abwesenheit
                ? abwesendText(umstaende.abwesenheit, t, state.lang)
                : umstaende.hindernisse.map((h, i) => (
                    <span key={i}>
                      {i > 0 && ' · '}
                      <SatzMitNamen {...einschraenkungSatz(h, { t, state, woche })} />
                    </span>
                  ))}
            </li>
          ))}
          {schonDran > 0 && <li>{fill(t.autoSchonDranN, { n: schonDran })}</li>}
          {niemand && <li>{t.autoNiemand}</li>}
        </ul>
      )}
    </li>
  )
}
