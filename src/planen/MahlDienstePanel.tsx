import { useApp } from '../app/context'
import { Zeichen } from '../bausteine/Zeichen'
import { mahlDiensteAlphabetisch } from '../data/gedaechtnismahl'
import { istArt, mtab } from '../data/helpers'
import { auswahlFuer } from '../data/plaetze'
import type { Week } from '../data/types'
import { punktKey } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { LOCALES } from '../i18n/langs'
import { useT } from '../i18n/useT'
import { platzAnzeige } from './platz-anzeige'
import { istGewaehlt } from './planen-raster'
import { PlatzZeile } from './PlatzZeile'
import { useKonflikte } from './useKonflikte'
import { useZusage } from './useZusage'

/**
 * **Die Dienste am Gedächtnismahl** (T243) — an der Stelle der Hilfsdienste
 * (`HelpersPanel`) und wie sie: je Platz eine Zeile. Welche es an diesem Abend
 * gibt, legt der Planer unter „Woche einrichten" fest (`MahlKarte`). Solange
 * dort noch etwas fehlt — ein Dienst, die Uhrzeit, der Ort —, steht hier der
 * Weg dorthin: Vorgabewerte gibt es für diesen Abend keine.
 */
export function MahlDienstePanel({ rawWeek }: { rawWeek: Week }) {
  const { state, dispatch } = useApp()
  const { t, tu } = useT()
  const zusage = useZusage()
  const tab = mtab(state.tab)
  const konflikte = useKonflikte(tab)
  const meeting = rawWeek[tab]
  const si = meeting.sections.findIndex((s) => istArt(s, 'mahldienste'))
  const section = meeting.sections[si]
  if (!section) return null
  const fehltNoch = section.items.length === 0 || !rawWeek.anlass?.zeit || !rawWeek.anlass.ort

  return (
    <section className="prog-abschnitt" data-farbe="neutral2">
      <div className="prog-abschnitt-kopf">
        <h2 className="prog-abschnitt-name">{t.hilfsdienste}</h2>
      </div>
      <div className="plan-plaetze">
        {mahlDiensteAlphabetisch(meeting, tu, LOCALES[state.lang]).map((item) => {
          const ii = section.items.indexOf(item)
          return item.names.map((slot, ni) => {
            const stand = slot.name && zusage.moeglich(tab) ? zusage.teil(tab, item, ni, false) : null
            const sel = auswahlFuer({ art: 'programm', slot, section, si, item, ii, ni, aux: false }, state.week, tab)
            return (
              <PlatzZeile
                key={`${item.iid}-${ni}`}
                name={slot.name}
                rolle={tu(item.title)}
                {...platzAnzeige(slot, stand, konflikte.von(slot, punktKey(rawWeek.start, tab, item.iid, ni, false)), t)}
                gewaehlt={istGewaehlt(state.slotSel, { kind: 'part', wi: state.week, tab, si, ii, ni, aux: false })}
                onClick={() => dispatch({ type: 'openSlot', sel })}
              />
            )
          })
        })}
      </div>
      {fehltNoch && (
        <div className="mahl-hinweis">
          <p className="klein-text">{t.mahlFehltNoch}</p>
          <button type="button" className="knopf-pille" onClick={() => dispatch({ type: 'setTab', tab: 'edit' })}>
            <Zeichen name="einstellungen" />
            {t.wocheEinrichten}
          </button>
        </div>
      )}
    </section>
  )
}
