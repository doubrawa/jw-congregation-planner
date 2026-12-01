import { useState, type ReactNode } from 'react'
import { Zeichen } from '../bausteine/Zeichen'
import { fill } from '../i18n/useT'
import type { Kontext } from './kontext'

/**
 * **Eine Karte der Auswertung** (T226, Entwurf „Neue Auswertung"): oben die
 * Frage, darunter in einer Zeile, wie gezählt ist. Die Karte misst sich selbst
 * (`container-type`): Ist sie für Name und Wert nebeneinander zu schmal, rückt
 * der Wert unter den Namen. Die Überschrift ist `h3` unter den Gruppen der
 * Übersicht; wo die Karte direkt unter dem Seitentitel steht, `ebene` 2.
 */
export function AwKarte({ titel, unter, ebene = 3, children }: { titel: string; unter?: string; ebene?: 2 | 3; children: ReactNode }) {
  const Titel = ebene === 2 ? 'h2' : 'h3'
  return (
    <section className="karte aw-karte" aria-label={titel}>
      <div className="aw-karte-kopf">
        <Titel className="aw-karte-titel">{titel}</Titel>
        {unter && <p className="klein-text">{unter}</p>}
      </div>
      {children}
    </section>
  )
}

/** Eine Marke unter dem Namen: ein Grund („Noch nicht bestätigt") — rot, wenn er ein Problem ist. */
export interface AwMarke {
  text: string
  problem?: boolean
}

/**
 * **Eine Zeile der Auswertung**: links der Name, darunter die Erläuterung und
 * die Marken, rechts der Wert. Ein Tipp öffnet die Person (`onTipp`); ohne
 * Ziel steht die Zeile ohne Winkel da. Namen tragen keine Namensfarbe: Hier
 * ist die Person der Gegenstand (`Name`, T225).
 */
export function AwZeile({
  name,
  unter,
  wert,
  marken = [],
  onTipp,
}: {
  name: string
  unter?: ReactNode
  wert?: string
  marken?: readonly AwMarke[]
  onTipp?: () => void
}) {
  const inhalt = (
    <>
      <span className="aw-z-text">
        <span className="aw-z-name" dir="auto">
          {name}
        </span>
        {unter && <span className="klein-text">{unter}</span>}
        {marken.length > 0 && (
          <span className="aw-chips">
            {marken.map((m) => (
              <span key={m.text} className={m.problem ? 'aw-chip is-problem' : 'aw-chip'}>
                {m.text}
              </span>
            ))}
          </span>
        )}
      </span>
      <span className="aw-z-wert">{wert}</span>
    </>
  )
  if (!onTipp) return <div className="aw-z is-ohne-ziel">{inhalt}</div>
  return (
    <button type="button" className="aw-z" onClick={onTipp}>
      {inhalt}
      <Zeichen name="weiter" />
    </button>
  )
}

/** Eine Überschrift innerhalb einer Karte, darunter auf Wunsch ein Satz. */
export function AwUnterkopf({ titel, text }: { titel: string; text?: string }) {
  return (
    <div className="aw-unterkopf">
      <h4 className="aw-unterkopf-titel">{titel}</h4>
      {text && <p className="klein-text">{text}</p>}
    </div>
  )
}

/**
 * **Die ersten Zeilen einer Liste**, darunter „Alle 49" — ein Tipp zeigt alle,
 * ein zweiter wieder weniger. Bis zu `zeigen + 1` Zeilen stehen ganz da: Ein
 * Knopf für eine einzige weitere Zeile wäre länger als sie.
 */
export function KurzListe<T>({ liste, zeigen = 5, zeile, k }: { liste: readonly T[]; zeigen?: number; zeile: (x: T) => ReactNode; k: Kontext }) {
  const [alle, setAlle] = useState(false)
  const kuerzen = liste.length > zeigen + 1
  const sichtbar = kuerzen && !alle ? liste.slice(0, zeigen) : liste
  return (
    <>
      {sichtbar.map(zeile)}
      {kuerzen && (
        <button type="button" className="knopf-pille aw-mehr" aria-expanded={alle} onClick={() => setAlle(!alle)}>
          {alle ? k.t.awWeniger : fill(k.t.awAlleN, { n: k.zahl(liste.length) })}
        </button>
      )}
    </>
  )
}
