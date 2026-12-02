import { useApp } from '../app/context'
import { bereichsTitel, planenTitel, zumAnsehen, zumPlanen, zurueckInDerPlanung } from '../app/bereich'
import { Zeichen } from '../bausteine/Zeichen'
import { darfPlanen, rechteVon, themaVon } from '../data/rechte'
import type { Thema } from '../data/types'
import { useT } from '../i18n/useT'
import { WOCHEN_SPALTE_BREITE, useMedia } from './useMedia'
import '../bausteine/bausteine.css'

/**
 * **Der Titel eines Bereichs mit „Planen"** (T121, Baustein `GBereiche`):
 * Zusammenkünfte, Predigtdienst oder Weitere Pläne — und daneben „Planen" für
 * alle, die den Bereich planen dürfen. Beim Planen steht dort „Fertig".
 *
 * Planen ist ein eigener Modus (entschieden am 11.10.2026): Am Handy trägt dann
 * der Kopf des Planens Titel und „Fertig" (`PlanenKopf`); ab Tablet-Breite
 * steht beides hier.
 *
 * **Unter „Planung" und von Start** — die Seite der Wochen und das Planen, das
 * von dort oder von der Planungs-Karte kam — gibt es nichts zu beenden: Dann
 * steht vor dem Titel Zurück, dorthin, woher man kam (`zurueckInDerPlanung`) —
 * ab Tablet-Breite hier, am Handy beides im Kopf darüber (`UnterseiteKopf`).
 *
 * `thema` gibt der Bildschirm mit, wenn er es selbst entscheidet: Den
 * Gruppenaufseher führt `PlanenScreen` auch mit einem Reiter von früher zu den
 * Treffpunkten — der Titel muss dann nennen, was darunter steht.
 */
export function Bereichstitel({ thema: vorgegeben }: { thema?: Thema }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const mitSpalte = useMedia(WOCHEN_SPALTE_BREITE)
  const thema = vorgegeben ?? themaVon(state.tab)
  const rechte = rechteVon(state)
  const planen = state.screen === 'planen'
  const titel = planen ? planenTitel(t, thema) : bereichsTitel(t, thema)
  const zurueck = zurueckInDerPlanung(state.screen, state.planenVon, state.wochenVon, rechte, mitSpalte)
  if (zurueck) {
    return (
      <div className="bereichstitel bereichstitel--zurueck">
        <div className="bereichstitel-zeile">
          <button
            type="button"
            className="rund-knopf"
            aria-label={t.a11yZurueck}
            onClick={() => dispatch({ type: 'navigate', screen: zurueck })}
          >
            <Zeichen name="zurueck" />
          </button>
          <h1 className="seitentitel">{titel}</h1>
        </div>
      </div>
    )
  }
  const knopf = planen ? (
    <button
      type="button"
      className="planen-knopf"
      onClick={() => dispatch(zumAnsehen(thema))}
    >
      {t.fertig}
    </button>
  ) : (
    darfPlanen(rechte, thema) && (
      <button
        type="button"
        className="planen-knopf"
        onClick={() => dispatch(zumPlanen(thema, 'ansicht'))}
      >
        {t.planen}
      </button>
    )
  )
  return (
    <div className={planen ? 'bereichstitel bereichstitel--planen' : 'bereichstitel'}>
      <div className="bereichstitel-zeile">
        <h1 className="seitentitel">{titel}</h1>
        {knopf}
      </div>
    </div>
  )
}
