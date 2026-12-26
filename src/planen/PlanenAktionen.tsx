import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../app/context'
import { useKalendertag } from '../app/useKalendertag'
import { Zeichen } from '../bausteine/Zeichen'
import { istMahlAbend } from '../data/gedaechtnismahl'
import { mtab } from '../data/helpers'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import { useT } from '../i18n/useT'
import { AutomatischBlatt } from './AutomatischBlatt'
import { type PlanArt, versandBereichVon } from './planen-raster'
import { PlanSendenBlatt } from './PlanSendenBlatt'
import { TreffpunkteAutomatikBlatt } from './TreffpunkteAutomatikBlatt'
import { ansichtSperrtVersand, sendeUmfang, useOffeneMeldungen, useWocheSenden } from './wochen-versand'

/** Welches Blatt die Leiste geöffnet hat. */
type Offen = 'automatisch' | 'senden' | null

/**
 * **Die Aktionsleiste beim Planen** (T121, Entwürfe `GPlanen`,
 * `GTreffpunktePlanen`, `GDesktopPlanen`): „Automatisch" und „Plan senden" mit
 * der Zahl dessen, was noch niemand weiß. Am Handy eine Leiste am unteren Rand
 * (`leiste`), ab dem Tablet zwei Knöpfe rechts neben der Woche.
 *
 * Dieselbe Leiste für die Zusammenkünfte und die Treffpunkte der Woche
 * (`art`), und beide Knöpfe wirken nur dort: „Automatisch" öffnet das Blatt
 * des Bereichs, „Plan senden" gibt seine Plätze frei — beim Gruppenaufseher,
 * der nicht zuteilt, die Treffpunkte seiner Gruppe (`sendeUmfang`).
 *
 * In der Ansicht als andere Stufe steht an der Stelle von „Plan senden" ein
 * Satz, warum (`ansichtSperrtVersand`).
 *
 * Am Abend des Gedächtnismahls fehlt „Automatisch": Er wird von Hand geplant.
 *
 * Hier steht auch der Stand des Versands — die Leiste bleibt beim Planen
 * stehen, das Blatt nicht. Gezählt **und** gesendet wird mit demselben
 * Kalendertag: Die Function soll denselben Tag meinen wie die Zahl am Knopf.
 *
 * Beide Blätter hängen per Portal am Dokument: Die Knöpfe neben der Woche
 * liegen im Wochenstreifen, und der wird zum Wischen per `transform`
 * verschoben — ein Blatt darin läge mit ihm daneben.
 */
export function PlanenAktionen({ art, leiste = false }: { art: PlanArt; leiste?: boolean }) {
  const { state } = useApp()
  const { t } = useT()
  const [offen, setOffen] = useState<Offen>(null)
  const tag = useKalendertag()
  const umfang = sendeUmfang(state)
  const gruppe = umfang?.gruppe ?? null
  const bereich = versandBereichVon(art)
  const { week, offen: meldungen, zuletzt, ohneBescheid } = useOffeneMeldungen(tag, bereich, gruppe)
  const nurAnsicht = ansichtSperrtVersand(state)
  const versand = useWocheSenden(week, tag, bereich)
  const schliessen = (): void => setOffen(null)
  const vonHand = art === 'zusammenkuenfte' && istMahlAbend(week?.[mtab(state.tab)])
  if (vonHand && !umfang && !nurAnsicht) return null

  return (
    <div className={leiste ? 'planen-aktionen planen-leiste' : 'planen-aktionen'}>
      {!vonHand && (
        <button type="button" className="aktion-neben" onClick={() => setOffen('automatisch')}>
          <Zeichen name="stab" />
          {t.autoKnopf}
        </button>
      )}
      {umfang && (
        <button type="button" className="aktion-haupt" onClick={() => setOffen('senden')}>
          {t.planSenden}
          {meldungen.length > 0 && <span className="zahl-marke">{inAnzeigeZiffern(meldungen.length)}</span>}
        </button>
      )}
      {nurAnsicht && <p className="klein-text planen-ansicht-satz">{t.ansichtKeinVersand}</p>}
      {offen === 'automatisch' &&
        createPortal(
          art === 'treffpunkte' ? <TreffpunkteAutomatikBlatt onClose={schliessen} /> : <AutomatischBlatt onClose={schliessen} />,
          document.body,
        )}
      {offen === 'senden' &&
        createPortal(
          <PlanSendenBlatt
            art={art}
            meldungen={meldungen}
            zuletzt={zuletzt}
            ohneBescheid={ohneBescheid}
            versand={versand}
            gruppe={gruppe !== null}
            onClose={schliessen}
          />,
          document.body,
        )}
    </div>
  )
}
