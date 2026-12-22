import { useApp } from '../app/context'
import { useKalendertag } from '../app/useKalendertag'
import { AnlassTermin } from '../components/AnlassTermin'
import { anlassName } from '../components/anlass-name'
import { kommendeAnlaesse, stehtAlsZusammenkunft } from '../data/vorgemerkte-anlaesse'
import { montagVon } from '../data/meeting-dates'
import { useT } from '../i18n/useT'

/**
 * **Zum Vormerken** (T242) — für die ganze Versammlung: wann der Kreisaufseher
 * kommt, wann Kongress und Gedächtnismahl sind, auch Monate voraus. Steht das
 * Gedächtnismahl in dieser Woche an, nennt es schon „Diese Woche". Anders als
 * die bleibt der Block auch beim Planer am Handy stehen (`dashboard.css`).
 */
export function ZumVormerken() {
  const { state } = useApp()
  const { t } = useT()
  const heute = useKalendertag()
  const diese = montagVon(heute)
  const termine = kommendeAnlaesse(state.weeks, state.vorgemerkteAnlaesse, heute).filter(
    (k) => k.woche !== diese || !stehtAlsZusammenkunft(k),
  )
  if (termine.length === 0) return null
  return (
    <section className="start-vormerkungen">
      <h2 className="abschnitt-titel">{t.zumVormerken}</h2>
      <div className="karte start-liste">
        {termine.map((k) => (
          <div key={k.woche} className="start-zeile start-vormerken">
            <span className="start-vormerken-name">{anlassName(k.anlass.art, t)}</span>
            <span className="klein-text">
              <AnlassTermin termin={k} />
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
