import { useId, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useApp, type AppState } from '../app/context'
import { useKalendertag } from '../app/useKalendertag'
import { SatzMitNamen } from '../bausteine/Name'
import { PlusMinus } from '../bausteine/PlusMinus'
import { SatzMitWochen } from '../bausteine/SatzMitWochen'
import { Wahl } from '../bausteine/Wahl'
import { Zeichen } from '../bausteine/Zeichen'
import { AbWocheWahl } from '../components/AbWocheWahl'
import { einschraenkungSatz, naechsteZwei, regelTag, taktWochen } from '../components/einschraenkung-anzeige'
import { Sheet } from '../components/Sheet'
import { einschraenkungenVon, nichtZusammenMit, RHYTHMUS_MAX, type Einschraenkung } from '../data/einschraenkungen'
import { personCompare, personLabel } from '../data/helpers'
import { montagVon } from '../data/meeting-dates'
import { rechteVon } from '../data/rechte'
import type { MeetingKey, Person, WannRegel, WochenRhythmus } from '../data/types'
import { grossAmAnfang } from '../i18n/gross-am-anfang'
import { fill, useT } from '../i18n/useT'
import { PersonChips } from './PersonChips'

/** Mit wem diese Person nie zusammen eingeteilt wird, alphabetisch. */
function getrennteVon({ persons, einschraenkungen, lang }: AppState, person: Person): Person[] {
  const ids = new Set(nichtZusammenMit(einschraenkungen, person.id))
  return persons.filter((p) => ids.has(p.id)).sort((a, b) => personCompare(a, b, lang))
}

/**
 * **Woran sich „Automatisch" bei dieser Person hält** — nur alle drei Wochen,
 * nur an einem Tag, nie zusammen mit einer anderen. Admin und Planer lesen und
 * schreiben es, sonst niemand; die Karte steht deshalb nur bei ihnen.
 *
 * Offline fehlt sie ganz, wie die Planer-Notiz: Die Momentaufnahme trägt keine
 * Einschränkungen (`lib/snapshot.ts`), und die Karte sagte sonst „Hinzufügen",
 * als gäbe es keine.
 */
export function EinschraenkungenKarte({ person, onAendern }: { person: Person; onAendern: () => void }) {
  const { state } = useApp()
  const { t } = useT()
  const woche = montagVon(useKalendertag())
  if (!rechteVon(state).zuteilen || state.staleAt !== null) return null
  const liste: Einschraenkung[] = [
    ...einschraenkungenVon(state.einschraenkungen, person.id).filter((e) => e.art !== 'nichtZusammen'),
    ...getrennteVon(state, person).map((p) => ({ art: 'nichtZusammen', personId: p.id }) as const),
  ]
  const darunter = (e: Einschraenkung): ReactNode => {
    if (e.art === 'nichtZusammen') return t.einschrNieBeide
    return e.art === 'wochen' ? <SatzMitWochen {...naechsteZwei(e.wochen, { t, state, woche })} /> : null
  }
  return (
    <section className="karte person-karte">
      <div className="person-karte-kopf">
        <h2 className="abschnitt-titel karte-titel">{t.einschraenkungen}</h2>
        <button type="button" className="knopf-leise person-aendern" onClick={onAendern}>
          {liste.length > 0 ? t.aendern : t.hinzufuegenKnopf}
        </button>
      </div>
      {liste.length > 0 ? (
        <>
          <ul className="einschr-liste">
            {liste.map((e) => {
              const { vorlage, werte } = einschraenkungSatz(e, { t, state, woche })
              const unter = darunter(e)
              return (
                <li key={e.art === 'nichtZusammen' ? e.personId : e.art} className="einschr-zeile">
                  <span className="einschr-regel">
                    <SatzMitNamen vorlage={grossAmAnfang(vorlage, state.lang)} werte={werte} />
                  </span>
                  {unter && <span className="klein-text">{unter}</span>}
                </li>
              )
            })}
          </ul>
          <p className="klein-text">{t.einschrGilt}</p>
        </>
      ) : (
        <p className="klein-text">{t.einschrHint}</p>
      )}
    </section>
  )
}

/**
 * **Die Einschränkungen einstellen.** Jeder Tipp gilt sofort, wie in den anderen
 * Blättern der Person; das Speichern bündelt schnelle Tipps (`persist.ts`).
 *
 * Die Tage heißen, wie die Versammlung sich trifft („Dienstag", „Sonntag"),
 * gespeichert wird die Zusammenkunft: Wechselt die Versammlung ihren Tag, geht
 * die Einschränkung mit.
 */
export function EinschraenkungenBlatt({ person, onClose }: { person: Person; onClose: () => void }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const woche = montagVon(useKalendertag())
  const id = useId()
  const { lang, persons, einschraenkungen } = state
  const regel = einschraenkungen.wann[person.id] ?? {}
  const setze = (neu: WannRegel) => dispatch({ type: 'wannRegelSetzen', personId: person.id, regel: neu })
  const trenne = (mit: string, an: boolean) => dispatch({ type: 'nichtZusammen', personId: person.id, mit, an })
  const tag = (tab: MeetingKey): string => grossAmAnfang(regelTag(tab, { state, woche }), lang)

  const getrennte = getrennteVon(state, person)
  const waehlbar = persons
    .filter((p) => p.id !== person.id && !getrennte.includes(p))
    .sort((a, b) => personCompare(a, b, lang))

  return createPortal(
    <Sheet
      label={t.einschraenkungen}
      title={t.einschraenkungen}
      sub={<span dir="auto">{personLabel(person)}</span>}
      onClose={onClose}
    >
      <div className="sheet-inhalt blatt-felder">
        <WochenFeld rhythmus={regel.wochen} laufend={woche} onAendern={(wochen) => setze({ ...regel, wochen })} />
        <div className="blatt-feld">
          <span className="feld-marke">{t.einschrTage}</span>
          <Wahl<MeetingKey | 'beide'>
            label={t.einschrTage}
            optionen={[
              { wert: 'beide', text: t.einschrBeide },
              { wert: 'mid', text: tag('mid') },
              { wert: 'we', text: tag('we') },
            ]}
            wert={regel.tab ?? 'beide'}
            onWahl={(w) => setze({ ...regel, tab: w === 'beide' ? undefined : w })}
          />
        </div>
        <div className="blatt-feld einschr-paare">
          <span id={`${id}mit`} className="feld-marke">
            {t.einschrNichtMitTitel}
          </span>
          <PersonChips personen={getrennte} onEntfernen={(p) => trenne(p.id, false)}>
            {/* Die Auswahl des Geräts, als Knopf gezeichnet: Sie liegt durchsichtig
                darüber. Ihr Name enthält das Wort, das man sieht — sonst fände
                die Sprachsteuerung sie nicht unter „Person". */}
            <span className="knopf-pille einschr-dazu">
              <Zeichen name="plus" />
              <span id={`${id}person`}>{t.person}</span>
              <select
                className="einschr-dazu-wahl"
                aria-labelledby={`${id}mit ${id}person`}
                value=""
                onChange={(e) => {
                  if (e.target.value) trenne(e.target.value, true)
                }}
              >
                <option value="">{t.person}</option>
                {waehlbar.map((p) => (
                  <option key={p.id} value={p.id}>
                    {personLabel(p)}
                  </option>
                ))}
              </select>
            </span>
          </PersonChips>
          <p className="klein-text">{t.einschrFuerBeide}</p>
        </div>
      </div>
      <div className="sheet-fuss-ende sheet-fuss-linie einschr-fuss">
        <p className="klein-text">{t.einschrVonHand}</p>
        <button type="button" className="knopf-haupt" onClick={onClose}>
          {t.fertig}
        </button>
      </div>
    </Sheet>,
    document.body,
  )
}

/**
 * **Alle wie viele Wochen, und ab welcher** — „Jede Woche" schränkt nichts ein.
 * Darunter die nächsten beiden mit Datum: Ob der Rhythmus stimmt, sieht man an
 * ihnen, nicht an der Zahl.
 *
 * Ohne Rhythmus sind die Anfangswoche und die nächsten beiden trotzdem da, nur
 * unsichtbar und am Ende des Blatts. Das hängt am Handy unten: Wüchse es mit dem
 * ersten Tipp auf +, rutschte die Leiste nach oben, und der zweite ginge daneben.
 */
function WochenFeld({
  rhythmus,
  laufend,
  onAendern,
}: {
  rhythmus: WochenRhythmus | undefined
  /** Der Montag der laufenden Woche. */
  laufend: string
  onAendern: (rhythmus: WochenRhythmus | undefined) => void
}) {
  const { state } = useApp()
  const { t } = useT()
  // Die gewählte Anfangswoche, gemerkt, solange das Blatt offen ist: Wer einmal zu
  // oft auf − tippt, stünde sonst nach dem + wieder bei der laufenden.
  const [gemerkt, setGemerkt] = useState<string | null>(null)
  // Ohne Rhythmus der, den der erste Tipp auf + ergibt.
  const takt = rhythmus ?? { alle: 2, ab: gemerkt ?? laufend }
  const setze = (neu: WochenRhythmus) => {
    setGemerkt(neu.ab)
    onAendern(neu.alle > 1 ? neu : undefined)
  }
  return (
    <>
      <div className="blatt-feld">
        <span className="feld-marke">{t.wochenLbl}</span>
        <PlusMinus
          breit
          wert={rhythmus?.alle ?? 1}
          min={1}
          max={RHYTHMUS_MAX}
          label={t.wochenLbl}
          anzeige={rhythmus ? fill(t.einschrAlle, { wochen: taktWochen(rhythmus, state.lang) }) : t.einschrJede}
          onWert={(alle) => setze({ ...takt, alle })}
        />
      </div>
      <div className="blatt-feld einschr-takt" inert={!rhythmus}>
        <label className="einschr-ab">
          <span>{t.einschrAbWoche}</span>
          <AbWocheWahl ab={takt.ab} laufend={laufend} onWahl={(ab) => setze({ ...takt, ab })} />
        </label>
        <span className="klein-text">
          <SatzMitWochen {...naechsteZwei(takt, { t, state, woche: laufend })} />
        </span>
      </div>
    </>
  )
}
