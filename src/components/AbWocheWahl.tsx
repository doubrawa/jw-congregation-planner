import { useApp } from '../app/context'
import { montagNach, tagNach } from '../data/meeting-dates'
import { tageSpanne, wochenSpanne } from './datum-anzeige'

/**
 * Wie viele Wochen zur Wahl stehen: die laufende und die 51 danach. Ein Jahr
 * reicht für den Wechsel zum Jahresanfang, und keine Spanne steht zweimal da —
 * „9.–15. November" hieße nach 52 Wochen fast genauso.
 */
const WOCHEN_ZUR_WAHL = 52

/**
 * **Ab welcher Woche etwas gilt** — die Auswahl des Geräts mit den Wochen des
 * nächsten Jahres: für eine neue Zusammenkunftszeit und für den Rhythmus einer
 * Person. Liegt die gewählte schon zurück (ein Rhythmus läuft weiter), steht sie
 * trotzdem in der Liste, sonst zeigte das Feld eine andere, als gilt — und mit
 * dem Jahr: „21.–27. Dezember" läse sich sonst wie der kommende.
 */
export function AbWocheWahl({
  ab,
  laufend,
  laufendeHeisst,
  onWahl,
}: {
  /** Der Montag der gewählten Woche. */
  ab: string
  /** Der Montag der laufenden — mit ihm fängt die Liste an. */
  laufend: string
  /** Was hinter der laufenden Woche steht, etwa „Aktuelle Woche"; ohne bleibt sie, wie die anderen sind. */
  laufendeHeisst?: string
  onWahl: (montag: string) => void
}) {
  const { state } = useApp()
  const kommende = Array.from({ length: WOCHEN_ZUR_WAHL }, (_, i) => montagNach(laufend, i))
  const wochen = [...new Set([ab, ...kommende])].sort()
  return (
    <select className="feld-wahl" value={ab} onChange={(e) => onWahl(e.target.value)}>
      {wochen.map((montag) => (
        <option key={montag} value={montag}>
          {montag < laufend ? tageSpanne(montag, tagNach(montag, 6), state.lang, 'tagMonatJahr') : wochenSpanne(montag, state.lang)}
          {laufendeHeisst && montag === laufend && ` · ${laufendeHeisst}`}
        </option>
      ))}
    </select>
  )
}
