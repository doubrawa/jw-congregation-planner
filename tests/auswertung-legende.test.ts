import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * **Jedes Muster der Legende hat die Farbe seiner Felder** (Auswertung, T126).
 *
 * Muster und Feld sind getrennte CSS-Regeln: `.aw-muster.is-aufgabe` in der
 * Legende, `.aw-halb.is-aufgabe` in den Wochen einer Person. Bis zum 17.10.2026
 * trugen die Wochen einer Person `--umriss` neben einer Legende in `--text3`
 * (Review): Die Legende erklärte eine Farbe, die im Diagramm nicht vorkam.
 * Seit dem Kalender (24.10.2026) teilen sich Feld und Muster je eine Regel —
 * die Probe hält das fest. Die Muster der Tabelle Person × Bereich sind mit ihr
 * gegangen (T226).
 *
 * Gelesen wird die Datei selbst — unter vitest ist CSS leer.
 */

const CSS = readFileSync(fileURLToPath(new URL('../src/auswertung/auswertung.css', import.meta.url)), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')

/** Je Selektor die Farb-Tokens seiner Regeln: `var(--x)` in `background` und `border…`. */
function farben(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const [, kopf, rumpf] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const tokens = new Set<string>()
    for (const [, eigenschaft, wert] of (rumpf ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
      if (!/^(background|border)/.test(eigenschaft ?? '')) continue
      for (const [, token] of (wert ?? '').matchAll(/var\(--([\w-]+)\)/g)) tokens.add(token ?? '')
    }
    for (const selektor of (kopf ?? '').split(',').map((s) => s.trim())) {
      if (tokens.size > 0) out.set(selektor, new Set([...(out.get(selektor) ?? []), ...tokens]))
    }
  }
  return out
}

/**
 * Jedes Legendenmuster mit den Feldern, die es erklärt. Die Muster der Balken
 * (Zahl, Feld, Strich, darüber, darunter) sind mit den Balken gegangen (T138).
 */
const PAARE: Array<[string, string[]]> = [
  ['.aw-muster.is-aufgabe', ['.aw-halb.is-aufgabe']],
  ['.aw-muster.is-dienst', ['.aw-halb.is-dienst']],
  ['.aw-muster.is-beides', ['.aw-halb.is-beides']],
  ['.aw-muster.is-abgesagt', ['.aw-halb.is-abgesagt']],
  ['.aw-muster.is-abwesend', ['.aw-halb.is-abwesend']],
  ['.aw-muster.is-ausgefallen', ['.aw-halb.is-ausgefallen']],
  ['.aw-muster.is-geplant', ['.aw-halb.is-geplant.is-aufgabe', '.aw-halb.is-geplant.is-beides']],
]

describe('Legende und Diagramm der Auswertung sprechen dieselbe Farbe', () => {
  const f = farben()

  it('jedes Muster und jedes Feld hat eine Farbe — sonst prüfte die Probe nichts', () => {
    const ohne = PAARE.flatMap(([muster, felder]) => [muster, ...felder]).filter((s) => !f.get(s)?.size)
    expect(ohne).toEqual([])
  })

  it.each(PAARE)('%s', (muster, felder) => {
    const soll = [...(f.get(muster) ?? [])]
    for (const feld of felder) expect([...(f.get(feld) ?? [])], feld).toEqual(soll)
  })

  it('jedes Muster der Legende steht in der Liste', () => {
    // Ein neues Muster ohne Paar fiele sonst still durch.
    const muster = [...CSS.matchAll(/\.aw-muster\.is-[\w-]+/g)].map((m) => m[0])
    expect([...new Set(muster)].sort()).toEqual(PAARE.map(([m]) => m).sort())
  })
})
