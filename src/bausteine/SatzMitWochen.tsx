import { satzMit, type Satz } from './satz-mit'
import './bausteine.css'

/**
 * Platzhalter, die eine Woche mit Datum tragen: „als Nächstes {spanne}, dann
 * {danach}". Ein Komma dahinter gehört dazu: Hinter einem Kasten darf jede Zeile
 * enden, und die nächste begänne sonst mit ihm.
 */
const WOCHEN_PLATZHALTER = /(\{(?:spanne|danach)\}[,،]?)/

/**
 * **`fill` mit den Wochen am Stück**: „5.–11. Oktober" rückt als Ganzes in die
 * nächste Zeile, statt hinter dem Strich zu brechen. Breiter als die Zeile wird
 * es dabei nicht — „28. September – 4. Oktober" bricht am Handy mit großer
 * Schrift in sich um.
 */
export function SatzMitWochen(satz: Satz) {
  return satzMit(satz, WOCHEN_PLATZHALTER, (woche, key) => (
    <span key={key} className="am-stueck">
      {woche}
    </span>
  ))
}
