import type { ReactNode } from 'react'
import { EntfernenKnopf } from '../components/EntfernenKnopf'
import { personLabel } from '../data/helpers'
import type { Person } from '../data/types'
import { useT } from '../i18n/useT'

/**
 * **Personen zum Herausnehmen** — die Familie, und mit wem jemand nie zusammen
 * eingeteilt wird: je Person ihr Name und ein ✕, das erst nachfragt. `children`
 * stehen in derselben Reihe dahinter — der Knopf, der eine dazuholt.
 */
export function PersonChips({
  personen,
  onEntfernen,
  children,
}: {
  personen: readonly Person[]
  onEntfernen: (p: Person) => void
  children?: ReactNode
}) {
  const { t } = useT()
  if (personen.length === 0 && !children) return null
  return (
    <div className="person-familie">
      {personen.map((p) => (
        <span key={p.id} className="person-familie-chip" dir="auto">
          {personLabel(p)}
          <EntfernenKnopf
            className="person-familie-weg"
            frage={t.entfernenSicher}
            label={`${personLabel(p)}: ${t.a11yRemove}`}
            onEntfernen={() => onEntfernen(p)}
          />
        </span>
      ))}
      {children}
    </div>
  )
}
