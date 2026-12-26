import { useApp } from '../app/context'
import { Sheet } from '../components/Sheet'
import { fsInGruppe, fsTagVorbei } from '../data/fs'
import { rechteVon, treffpunktGruppe } from '../data/rechte'
import { besetzungText, useT } from '../i18n/useT'
import { AutomatikFuss } from './AutomatischBlatt'

/**
 * **„Automatisch" bei den Treffpunkten der Woche** (T121, Phase 5e): die
 * offenen Leiter besetzen — wie bei den Zusammenkünften, nur mit einem Bereich
 * und ohne Umfang; zurück geht es über „Rückgängig" in der Meldung danach. Der
 * Gruppenaufseher, der nicht zuteilt, wirkt nur auf die Treffpunkte seiner
 * Gruppe, wie im Plan darunter. Gewesene Tage zählen nicht mit: Die Automatik
 * lässt sie aus (`fsAutoAssign`).
 */
export function TreffpunkteAutomatikBlatt({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const rechte = rechteVon(state)
  const onlyGroup = treffpunktGruppe(rechte)
  const kennung = state.weeks[state.week]?.start ?? ''
  const treffpunkte = (state.fsWeeks[state.week] ?? []).filter(
    (i) => fsInGruppe(i, onlyGroup) && !fsTagVorbei(kennung, i.wd),
  )
  const besetzt = treffpunkte.filter((i) => i.leader).length

  return (
    <Sheet label={t.autoTitel} title={t.autoTitel} onClose={onClose}>
      <div className="sheet-inhalt automatisch">
        {/* Der Gruppenaufseher sieht keine Einschränkungen, also wirken bei ihm auch keine. */}
        <p className="klein-text">{rechte.zuteilen ? t.autoHinweisPlaner : t.autoHinweis}</p>
        <div className="auto-bereiche">
          <div className="auto-bereich">
            <span className="auto-bereich-text">
              <span className="auto-bereich-name">{t.fsLeiterLbl}</span>
              <span className="klein-text">{besetzungText(t, besetzt, treffpunkte.length)}</span>
            </span>
          </div>
        </div>
      </div>
      <AutomatikFuss
        zuteilen={
          besetzt < treffpunkte.length
            ? () => {
                dispatch({ type: 'fsAutoAssign', onlyGroup })
                onClose()
              }
            : null
        }
        onClose={onClose}
      />
    </Sheet>
  )
}
