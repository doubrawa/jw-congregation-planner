import type { ReactNode } from 'react'
import { namenSatzTeile } from '../components/namen-satz'
import type { Lang } from '../data/types'
import { fill } from '../i18n/useT'
import './bausteine.css'

/**
 * **Ein Name, der sagt, wer etwas macht** (T225): wer eine Aufgabe hat — im
 * Programm, in den Plänen, an den Treffpunkten und Trolleys, auch mitten im
 * Satz („mit Jonas Berger"). Er steht in der Namensfarbe (`--name`), damit sich
 * die Namen vom übrigen Text abheben und ein Programm nicht wie eine Wand aus
 * Text wirkt.
 *
 * **Nicht** für einen Namen, der selbst der Gegenstand ist — die
 * Personenliste, die Person, das Profil, die Auswahl beim Zuteilen, die
 * Auswertung —, und nicht in Meldungen, Rückfragen, Beschriftungen für
 * Vorleseprogramme und Zeilen, die als Ganzes eine Farbe tragen: rot ein
 * Problem, im Akzent „das betrifft dich" („Simon Krüger fragt dich"), blass
 * Vergangenes. Dort stünde die Namensfarbe gegen die Aussage der Zeile.
 *
 * Ein eigenes Element statt einer Klasse am vorhandenen: So gewinnt die Farbe
 * gegen die der Zeile (`.wp-liste-wer` in `--text2`), gleich in welcher
 * Reihenfolge die Stylesheets laden. `dir="auto"` trennt den Namen in der
 * Schreibrichtung vom Satz, wie `<bdi>`.
 */
export function Name({ children }: { children: ReactNode }) {
  return (
    <span className="name" dir="auto">
      {children}
    </span>
  )
}

/** Platzhalter, die einen Namen tragen: `{name}`, beim Partner-Konflikt auch `{zu}`. */
const NAMENS_PLATZHALTER = /\{(name|zu)\}/

/**
 * **`fill` mit den Namen als `Name`**: „Angefragt bei {name}" wird zu Text und
 * Name. Zerlegt wird nur an den Namens-Platzhaltern; jedes Stück dazwischen
 * geht durch `fill` — die übrigen Platzhalter und die Regeln für Zahlen bleiben
 * also dieselben wie im ganzen Satz.
 */
export function SatzMitNamen({ vorlage, werte }: { vorlage: string; werte: Record<string, string | number> }) {
  // `split` mit Gruppe liefert abwechselnd Text und den Namen des Platzhalters.
  return vorlage
    .split(NAMENS_PLATZHALTER)
    .map((teil, i) => (i % 2 === 0 ? fill(teil, werte) : <Name key={i}>{fill(`{${teil}}`, werte)}</Name>))
}

/** Mehrere Namen als ein Satz (`namenSatzTeile`) — die Namen in der Namensfarbe, die Verbindung („, ", „und") nicht. */
export function NamenSatz({ namen, lang }: { namen: readonly string[]; lang: Lang }) {
  return namenSatzTeile(namen, lang).map((teil, i) => (teil.name ? <Name key={i}>{teil.text}</Name> : teil.text))
}
