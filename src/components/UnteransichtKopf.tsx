import type { ReactNode } from 'react'
import { Zeichen } from '../bausteine/Zeichen'
import { useT } from '../i18n/useT'
import '../bausteine/bausteine.css'

/**
 * **Der Kopf einer Unteransicht** (Baustein `kopfZurueck`): Zurück, der Titel,
 * rechts, was die Ansicht anbietet. Er steht an der Stelle des Bereichstitels.
 * Zurück führt in die Ansicht darüber, nicht aus dem Bereich hinaus.
 *
 * `abTablet`: Am Handy trägt der Kopf der App schon Titel und Zurück — beim
 * Planen in „Woche einrichten" und den Zusagen der Woche. Dann steht dieser Kopf
 * erst ab Tablet-Breite; zwei Köpfe übereinander hätten drei Ausgänge.
 */
export function UnteransichtKopf({
  titel,
  onZurueck,
  abTablet = false,
  children,
}: {
  titel: string
  onZurueck: () => void
  abTablet?: boolean
  children?: ReactNode
}) {
  const { t } = useT()
  return (
    <div className={abTablet ? 'unteransicht-kopf unteransicht-kopf--ab-tablet' : 'unteransicht-kopf'}>
      <button type="button" className="rund-knopf" aria-label={t.a11yZurueck} onClick={onZurueck}>
        <Zeichen name="zurueck" />
      </button>
      <h1 className="seitentitel">{titel}</h1>
      {children}
    </div>
  )
}
