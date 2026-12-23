import type { ComponentProps, KeyboardEvent } from 'react'
import { personLabel } from '../data/helpers'
import type { Person } from '../data/types'

/** Tasten, die auf einem geschlossenen Auswahlfeld wählen: Pfeile, Pos1, Ende, Bild auf und ab, jedes Zeichen. */
const WAEHLT_SCHON = /^(?:Arrow(?:Up|Down|Left|Right)|Home|End|Page(?:Up|Down)|\S)$/u

/** Solche Tasten öffnen die Liste. Wo der Browser `showPicker` nicht kennt, bleibt es bei seinem Verhalten. */
function listeOeffnen(e: KeyboardEvent<HTMLSelectElement>) {
  if (e.ctrlKey || e.altKey || e.metaKey || !WAEHLT_SCHON.test(e.key) || !('showPicker' in e.currentTarget)) return
  e.preventDefault()
  e.currentTarget.showPicker()
}

/**
 * **Eine Person dazunehmen** — ein Auswahlfeld, das nichts behält: Wer gewählt
 * wird, ist sofort eingetragen, und das Feld steht wieder auf `leer`.
 *
 * Eingetragen wird nur aus der offenen Liste. Auf dem geschlossenen Feld wählen
 * Chrome und Firefox unter Windows schon mit einer Taste — hier trüge jeder
 * Druck die nächste Person ein, und ein Konto ohne Person hinge mit dem ersten
 * an der falschen.
 */
export function PersonWahl({
  personen,
  leer,
  onWahl,
  ...feld
}: {
  personen: readonly Person[]
  /** Was im Feld steht, solange niemand gewählt ist. */
  leer: string
  onWahl: (personId: string) => void
} & Pick<ComponentProps<'select'>, 'className' | 'aria-label' | 'aria-labelledby'>) {
  return (
    <select
      {...feld}
      value=""
      onKeyDown={listeOeffnen}
      onChange={(e) => {
        if (e.target.value) onWahl(e.target.value)
      }}
    >
      <option value="">{leer}</option>
      {personen.map((p) => (
        <option key={p.id} value={p.id}>
          {personLabel(p)}
        </option>
      ))}
    </select>
  )
}
