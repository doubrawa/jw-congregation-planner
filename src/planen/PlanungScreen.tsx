import { useMemo } from 'react'
import { BEREICHS_ZEICHEN, bereichsTitel, planbareBereiche, zuDenWochen, zumPlanen } from '../app/bereich'
import { useApp } from '../app/context'
import { Zeichen } from '../bausteine/Zeichen'
import { Bereichstitel } from '../components/Bereichstitel'
import { useBesuchsKonflikte } from '../components/useBesuchsLage'
import { WOCHEN_SPALTE_BREITE, useMedia } from '../components/useMedia'
import { Chips } from '../dashboard/PlanungsKarte'
import { problemeDerWoche } from '../data/planungsstand'
import { rechteVon } from '../data/rechte'
import type { Thema } from '../data/types'
import type { Dict } from '../i18n/ui'
import { useT } from '../i18n/useT'
import { useWochenKarten } from './useWochenKarten'
import { WochenListe } from './WochenUebersicht'
import './planen.css'

/** Was unter dem Titel einer Karte steht: was der Bereich umfasst. */
const HINWEIS: Record<Thema, (t: Dict) => string> = {
  zusammenkuenfte: (t) => t.planungZusammenkuenfteHint,
  predigtdienst: (t) => t.planungPredigtdienstHint,
  weitere: (t) => t.planungWeitereHint,
}

/**
 * **Planung — erst nur die Wahl**, was man plant: Je Bereich, den man planen
 * darf, eine Karte; „Zusammenkünfte" führt zu den Wochen (`zuDenWochen`), die
 * anderen in ihr Planen. Zurück führt von dort wieder hierher
 * (`zurueckInDerPlanung`).
 *
 * **Jede Karte zählt ihren Bereich** mit den Wörtern der Wochen: die
 * Zusammenkünfte ihre Plätze, der Predigtdienst die Treffpunkte und die
 * Gruppenbesuche. So steht unter „Zusammenkünfte" nichts, was man dort nicht
 * findet.
 *
 * Ein Menüziel wie die anderen: am Handy mit dem Menüknopf, nicht mit Zurück.
 * Wer nur einen Bereich plant (der Gruppenaufseher), sieht diese Seite nicht —
 * „Planung" führt ihn gleich hinein.
 */
export function PlanungScreen() {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const mitSpalte = useMedia(WOCHEN_SPALTE_BREITE)
  const karten = useWochenKarten()
  const besuchsKonflikte = useBesuchsKonflikte()
  // Was je Bereich ansteht, über alle Wochen.
  const stand = useMemo((): Record<Thema, { probleme: number; senden: number }> => {
    const summe = {
      zusammenkuenfte: { probleme: 0, senden: 0 },
      predigtdienst: { probleme: besuchsKonflikte, senden: 0 },
      weitere: { probleme: 0, senden: 0 },
    }
    for (const k of karten) {
      summe.zusammenkuenfte.probleme += problemeDerWoche(k.stand)
      summe.zusammenkuenfte.senden += k.stand.nichtGesendet
      summe.predigtdienst.probleme += k.stand.treffpunkte.probleme
      summe.predigtdienst.senden += k.stand.treffpunkte.nichtGesendet
    }
    return summe
  }, [karten, besuchsKonflikte])
  const oeffnen = (thema: Thema): void =>
    dispatch(thema === 'zusammenkuenfte' ? zuDenWochen(mitSpalte) : zumPlanen(thema, 'planung'))

  return (
    <section className="screen planung">
      <h1 className="seitentitel seitentitel--gross">{t.dashPlanung}</h1>
      <p className="planung-frage">{t.planungFrage}</p>
      <div className="planung-wahl">
        {planbareBereiche(rechteVon(state)).map((thema) => (
          <button key={thema} type="button" className="planung-karte" onClick={() => oeffnen(thema)}>
            <span className="planung-karte-zeichen">
              <Zeichen name={BEREICHS_ZEICHEN[thema]} />
            </span>
            <span className="planung-karte-text">
              <span className="planung-karte-titel">{bereichsTitel(t, thema)}</span>
              <span className="klein-text">{HINWEIS[thema](t)}</span>
              {stand[thema].probleme + stand[thema].senden > 0 && (
                <span className="planung-karte-stand">
                  <Chips probleme={stand[thema].probleme} senden={stand[thema].senden} />
                </span>
              )}
            </span>
            <Zeichen name="weiter" />
          </button>
        ))}
      </div>
    </section>
  )
}

/**
 * **Die Wochen der Zusammenkünfte** (T144; Entwurf `GPlanungZusammenkuenfte`)
 * — bis dahin der untere Teil von „Planung". Je Woche eine Karte, darunter
 * „Holen" und der Vortragsplan (`WochenListe`). Zurück vor dem Titel führt
 * dorthin, woher die Seite kam — zur Wahl oder nach Start (`wochenVon`) —, wie
 * aus dem Plan einer Woche hierher (`Bereichstitel`). Am breiten Bildschirm
 * gibt es diese Seite nicht, die Wochen stehen dort neben dem Plan
 * (`WochenSpalte`).
 */
export function PlanungWochenScreen() {
  const { t } = useT()
  return (
    <section className="screen planung">
      <Bereichstitel thema="zusammenkuenfte" />
      <section className="planung-wochen" aria-label={t.wochenLbl}>
        <h2 className="abschnitt-titel">{t.wochenLbl}</h2>
        <WochenListe />
      </section>
    </section>
  )
}
