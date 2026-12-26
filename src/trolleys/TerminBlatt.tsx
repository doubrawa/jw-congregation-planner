import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../app/context'
import { eigenePerson } from '../app/eigene-person'
import { useKalendertag } from '../app/useKalendertag'
import { GesperrterKnopf } from '../bausteine/GesperrterKnopf'
import { Name, SatzMitNamen } from '../bausteine/Name'
import { EntfernenKnopf } from '../components/EntfernenKnopf'
import { Sheet } from '../components/Sheet'
import { darfTrolley, istDabei } from '../data/trolleys'
import type { TrolleyTermin } from '../data/types'
import { fill, useT } from '../i18n/useT'
import { andererIm, nameVon, tagLang, vornameVon } from './trolley-anzeige'
import { Zeitspanne } from './Zeitspanne'
import { trolleyFehlerText, useTrolleyAktion } from './useTrolleyAktion'

/**
 * **Ein Trolley-Termin** — wann, welcher Trolley und wo man ihn abholt, sein
 * Hinweis, wer dabei ist. Der Entwurf zeichnet nur den Verweis (`#termin`);
 * das Blatt bietet, was man dort tun kann:
 *
 * - **Austragen**, wer dabei ist — mit Rückfrage wie jedes Entfernen. Bleibt
 *   der andere, erfährt er es und sucht wieder einen Partner (`wasBleibt`).
 * - **Dazukommen**, wer das Trolley-Recht hat, wo jemand einen Partner sucht —
 *   hier, nachdem man gesehen hat, wann, wo und mit wem, und mit dem Satz, wer
 *   davon erfährt.
 *
 * Vorbei ist vorbei: Dann steht der Termin nur noch da.
 */
export function TerminBlatt({ termin, onClose }: { termin: TrolleyTermin; onClose: () => void }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const heute = useKalendertag()
  const aktion = useTrolleyAktion()
  const [fehler, setFehler] = useState<string | null>(null)
  const ich = eigenePerson(state)
  const trolley = state.trolleys.find((x) => x.id === termin.trolleyId)
  const name = trolley?.name ?? t.privZeugnis
  const vorbei = termin.datum < heute
  const dabei = istDabei(termin, ich?.id)
  const anderer = dabei ? andererIm(termin, ich?.id) : null
  const kannDazu = !vorbei && !dabei && termin.partner === null && darfTrolley(ich)

  const fertig = (grund: Awaited<ReturnType<typeof aktion.austragen>>) => {
    if (!grund) return onClose()
    const text = trolleyFehlerText(grund, t, vornameVon(state.persons, anderer))
    if (grund !== 'weg') return setFehler(text)
    // Den Termin gibt es nicht mehr: Das Nachladen nimmt gleich das Blatt mit,
    // und ein Grund darin wäre fort, bevor ihn jemand liest.
    dispatch({ type: 'showToast', text })
    onClose()
  }

  return createPortal(
    <Sheet
      label={name}
      eyebrow={<div className="sheet-marke">{t.privZeugnis}</div>}
      title={<span dir="auto">{name}</span>}
      sub={
        <>
          {tagLang(termin.datum, state.lang)} · <Zeitspanne termin={termin} />
        </>
      }
      onClose={onClose}
    >
      <div className="sheet-inhalt trolley-termin-blatt">
        {trolley?.ort && (
          <p dir="auto">
            {fill(t.trolleyAbholen, { ort: trolley.ort })}
          </p>
        )}
        {trolley?.hinweis && (
          <p className="klein-text" dir="auto">
            {trolley.hinweis}
          </p>
        )}
        <ul className="trolley-personen" aria-label={t.trolleyWer}>
          <li dir="auto">
            <Name>{nameVon(state.persons, termin.pid)}</Name>
          </li>
          <li dir="auto" className={termin.partner ? undefined : 'trolley-termin-gesucht'}>
            {termin.partner ? <Name>{nameVon(state.persons, termin.partner)}</Name> : t.trolleyPartnerGesucht}
          </li>
        </ul>
        {dabei && anderer && !vorbei && (
          <p className="klein-text" dir="auto">
            <SatzMitNamen vorlage={t.trolleyAustragenHinweis} werte={{ name: vornameVon(state.persons, anderer) }} />
          </p>
        )}
        {kannDazu && (
          <p className="klein-text" dir="auto">
            <SatzMitNamen vorlage={t.trolleyPartnerHinweis} werte={{ name: vornameVon(state.persons, termin.pid) }} />
          </p>
        )}
        {fehler && (
          <p className="feld-fehler" role="alert" dir="auto">
            {fehler}
          </p>
        )}
      </div>
      {(kannDazu || (dabei && !vorbei)) && ich && (
        <div className="sheet-fuss-ende">
          {dabei ? (
            <EntfernenKnopf
              className="knopf-umriss knopf-entfernen"
              text={t.trolleyAustragen}
              frage={t.trolleyAustragenSicher}
              onEntfernen={() => void aktion.austragen(termin, ich.id).then(fertig)}
            />
          ) : (
            <GesperrterKnopf
              className="knopf-haupt"
              gesperrt={aktion.laeuft}
              onTipp={() => void aktion.dazukommen(termin, ich.id).then(fertig)}
            >
              {t.trolleyDazukommen}
            </GesperrterKnopf>
          )}
        </div>
      )}
    </Sheet>,
    document.body,
  )
}
