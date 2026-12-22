import { useState } from 'react'
import { useApp } from '../app/context'
import { PlusMinus } from '../bausteine/PlusMinus'
import { Zeichen } from '../bausteine/Zeichen'
import { EntfernenKnopf } from '../components/EntfernenKnopf'
import { nachDienstnamen } from '../data/dienste'
import {
  MAHL_DIENST_VORSCHLAEGE,
  MAHL_PLAETZE_HOECHSTENS,
  mahlDiensteAlphabetisch,
  mahlSymbole,
  mindestPlaetze,
} from '../data/gedaechtnismahl'
import type { Meeting, PartItem } from '../data/types'
import { LOCALES } from '../i18n/langs'
import { useT } from '../i18n/useT'

/**
 * **Was der Abend des Gedächtnismahls braucht** (T243) — unter „Woche
 * einrichten": wie viele die Symbole herumreichen und welche Dienste es gibt,
 * jeder mit seiner Zahl an Plätzen.
 *
 * Die Hilfsdienste der anderen Tage stehen nicht zur Wahl: Mikrofone braucht es
 * keine, und welche Ordner es braucht, hängt am Ort (Betreiber).
 * Übliche sind Vorschläge zum Antippen, alles andere schreibt der Planer.
 *
 * Eine Zahl sinkt nur bis zum letzten besetzten Platz (`mindestPlaetze`): Wer
 * eingeteilt ist, wird im Plan ausgetragen, nicht nebenbei hier.
 */
export function MahlKarte({ meeting }: { meeting: Meeting }) {
  const { state, dispatch } = useApp()
  const { t, tu } = useT()
  const [neu, setNeu] = useState('')
  const symbole = mahlSymbole(meeting)
  const locale = LOCALES[state.lang]
  const dienste = mahlDiensteAlphabetisch(meeting, tu, locale)
  const vorschlaege = nachDienstnamen(
    MAHL_DIENST_VORSCHLAEGE.filter((name) => !dienste.some((d) => d.title === name)),
    (name) => ({ name: tu(name), kennung: name }),
    locale,
  )
  const hinzufuegen = (titel: string): void => {
    if (titel.trim()) dispatch({ type: 'mahlDienstHinzu', titel })
  }

  return (
    <section className="karte einrichten-karte">
      <h2 className="abschnitt-titel karte-titel">{t.memWoche}</h2>
      {symbole && (
        <div className="mahl-zeile">
          <span className="mahl-name">{tu(symbole.title)}</span>
          <Plaetze item={symbole} />
        </div>
      )}
      <h3 className="feld-marke mahl-marke">{t.hilfsdienste}</h3>
      <p className="klein-text einrichten-text">{t.mahlDiensteText}</p>
      {dienste.map((dienst) => (
        <div key={dienst.iid} className="mahl-zeile">
          <span className="mahl-name">
            {/* Innen: Am Kasten selbst stünde ein lateinischer Name in einer arabischen App am falschen Rand. */}
            <span dir="auto">{tu(dienst.title)}</span>
          </span>
          <Plaetze item={dienst} />
          <EntfernenKnopf
            className="rund-knopf rund-knopf--feld"
            label={`${tu(dienst.title)}: ${t.a11yRemove}`}
            onEntfernen={() => dispatch({ type: 'mahlDienstWeg', iid: dienst.iid })}
          />
        </div>
      ))}
      {vorschlaege.length > 0 && (
        <div className="plus-pillen">
          {vorschlaege.map((name) => (
            <button key={name} type="button" className="knopf-pille" onClick={() => hinzufuegen(name)}>
              <Zeichen name="plus" />
              {tu(name)}
            </button>
          ))}
        </div>
      )}
      <form
        className="mahl-neu"
        onSubmit={(e) => {
          e.preventDefault()
          hinzufuegen(neu)
          setNeu('')
        }}
      >
        <input
          type="text"
          className="feld"
          dir="auto"
          maxLength={60}
          value={neu}
          placeholder={t.mahlDienstPh}
          aria-label={t.mahlDienstPh}
          onChange={(e) => setNeu(e.target.value)}
        />
        <button type="submit" className="knopf-umriss">
          {t.hinzufuegenKnopf}
        </button>
      </form>
    </section>
  )
}

/** Wie viele Plätze ein Punkt des Abends hat, mit − und +. */
function Plaetze({ item }: { item: PartItem }) {
  const { dispatch } = useApp()
  const { tu } = useT()
  return (
    <PlusMinus
      wert={item.names.length}
      min={mindestPlaetze(item)}
      max={MAHL_PLAETZE_HOECHSTENS}
      label={tu(item.title)}
      onWert={(anzahl) => dispatch({ type: 'mahlPlaetze', iid: item.iid, anzahl })}
    />
  )
}
