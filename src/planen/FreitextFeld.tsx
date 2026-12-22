import { useState } from 'react'

/**
 * **Ein Freitext beim Einrichten** — der Grund einer Abweichung, der Ort eines
 * Anlasses: die Worte des Planers, mit der Marke darüber.
 *
 * Gezeigt wird, was gerade getippt wird, nicht, was gespeichert ist: Der Reducer
 * trimmt, und allein aus dem Zustand gespeist verlöre das Feld jedes Leerzeichen
 * am Ende sofort wieder — aus „Kongress in Nürnberg" würde „KongressinNürnberg".
 * Beim Verlassen gilt wieder der gespeicherte Text.
 */
export function FreitextFeld({
  marke,
  wert,
  hoechstens,
  onText,
}: {
  marke: string
  wert: string
  hoechstens?: number
  onText: (text: string) => void
}) {
  const [entwurf, setEntwurf] = useState<string | null>(null)
  return (
    <label className="sonder-feld sonder-feld--grund">
      <span className="sonder-label">{marke}</span>
      <input
        type="text"
        className="sonder-grund"
        dir="auto"
        maxLength={hoechstens}
        value={entwurf ?? wert}
        onChange={(e) => {
          setEntwurf(e.target.value)
          onText(e.target.value)
        }}
        onBlur={() => setEntwurf(null)}
      />
    </label>
  )
}
