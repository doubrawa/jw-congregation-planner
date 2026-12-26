import { useState } from 'react'
import { useApp } from '../app/context'
import { Wahl } from '../bausteine/Wahl'
import { datumsFormat } from '../components/datum-anzeige'
import { Sheet } from '../components/Sheet'
import { mtab } from '../data/helpers'
import { meetingDate } from '../data/meeting-dates'
import { tabsImUmfang, zuteilbarePlaetze, type AssignScope, type Umfang } from '../data/planung/automatik'
import type { Meeting, MeetingKey, MeetingTimes, Service, Week } from '../data/types'
import { besetzungText, fill, useT } from '../i18n/useT'

/** Ein Bereich, den „Automatisch" füllt. */
type Bereich = Exclude<AssignScope, 'all'>
const BEREICHE: readonly Bereich[] = ['parts', 'helpers']

interface Stand {
  besetzt: number
  gesamt: number
}

/** Besetzte und alle Plätze eines Bereichs, über die Zusammenkünfte des Umfangs. */
function standVon(meetings: readonly Meeting[], services: readonly Service[], bereich: Bereich): Stand {
  const stand = { besetzt: 0, gesamt: 0 }
  for (const meeting of meetings) {
    const z = zuteilbarePlaetze(meeting, services, bereich)
    stand.besetzt += z.besetzt
    stand.gesamt += z.gesamt
  }
  return stand
}

/** Der Stand beider Bereiche im Umfang. */
function standImUmfang(
  week: Week,
  gezeigt: MeetingKey,
  umfang: Umfang,
  services: readonly Service[],
  zeiten: MeetingTimes,
): Record<Bereich, Stand> {
  const meetings = tabsImUmfang(week, gezeigt, umfang, zeiten).map((tab) => week[tab])
  return { parts: standVon(meetings, services, 'parts'), helpers: standVon(meetings, services, 'helpers') }
}

/** Beide Bereiche gewählt heißt „alles" — so nimmt es die Auto-Zuteilung. */
function scopeVon(gewaehlt: ReadonlySet<Bereich>): AssignScope | null {
  if (gewaehlt.size === BEREICHE.length) return 'all'
  return BEREICHE.find((b) => gewaehlt.has(b)) ?? null
}

/**
 * **Automatisch zuteilen** (T121, Entwurf `GAutomatisch`) — hinter dem Knopf
 * „Automatisch" der Aktionsleiste: welche Bereiche (Aufgaben im Programm,
 * Hilfsdienste), wie weit sie besetzt sind, und ob nur die gezeigte
 * Zusammenkunft oder die ganze Woche (Entscheid vom 13.10.2026). Gefüllt
 * werden nur offene Plätze; zurück geht es über „Rückgängig" in der Meldung
 * danach (`autoZurueck`) — ein „Leeren" neben „Zuteilen" gibt es nicht.
 *
 * Vorgewählt sind die Bereiche, in denen im gewählten Umfang etwas offen ist —
 * bis der Planer selbst wählt. Gälte beim Wechsel auf „Ganze Woche" weiter die
 * Vorwahl des Tages, bliebe am anderen Tag ein Bereich liegen, und das Blatt
 * danach sagte es nicht: Es nennt nur, was im gewählten Bereich offen blieb.
 *
 * Die Zahlen und der Knopf rechnen über dieselben Zusammenkünfte
 * (`tabsImUmfang`) wie der Reducer — eine ausgefallene zählt nicht mit, von der
 * ganzen Woche auch keine gewesene.
 */
export function AutomatischBlatt({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const week = state.weeks[state.week]
  const tab = mtab(state.tab)
  const [umfang, setUmfang] = useState<Umfang>('tag')
  /** Was der Planer angetippt hat; `null`, solange die Vorwahl gilt. */
  const [eigeneWahl, setEigeneWahl] = useState<ReadonlySet<Bereich> | null>(null)
  if (!week) return null

  const stand = standImUmfang(week, tab, umfang, state.services, state.congregation.times)
  const mitOffenen = new Set(BEREICHE.filter((b) => stand[b].besetzt < stand[b].gesamt))
  const gewaehlt = eigeneWahl ?? mitOffenen
  const scope = scopeVon(gewaehlt)
  const offen = BEREICHE.some((b) => gewaehlt.has(b) && mitOffenen.has(b))
  const tagName = datumsFormat(state.lang, 'wochentag').format(meetingDate(week, tab, state.congregation.times))
  const bereichName = (b: Bereich): string => (b === 'parts' ? t.autoAufgaben : t.hilfsdienste)

  const umschalten = (b: Bereich): void => {
    setEigeneWahl((alt) => {
      const neu = new Set(alt ?? mitOffenen)
      if (neu.has(b)) neu.delete(b)
      else neu.add(b)
      return neu
    })
  }

  return (
    <Sheet label={t.autoTitel} title={t.autoTitel} onClose={onClose}>
      <div className="sheet-inhalt automatisch">
        <p className="klein-text">{t.autoHinweisPlaner}</p>
        <div className="auto-bereiche">
          {BEREICHE.map((b) => (
            <label key={b} className="auto-bereich">
              <span className="auto-bereich-text">
                <span className="auto-bereich-name">{bereichName(b)}</span>
                <span className="klein-text">{besetzungText(t, stand[b].besetzt, stand[b].gesamt)}</span>
              </span>
              <input type="checkbox" checked={gewaehlt.has(b)} onChange={() => umschalten(b)} />
            </label>
          ))}
        </div>
        <Wahl
          label={t.autoUmfang}
          optionen={[
            { wert: 'tag', text: fill(t.autoNurTag, { tag: tagName }) },
            { wert: 'woche', text: t.ganzeWoche },
          ]}
          wert={umfang}
          onWahl={setUmfang}
        />
      </div>
      <AutomatikFuss
        zuteilen={
          scope && offen
            ? () => {
                dispatch({ type: 'autoAssign', scope, umfang })
                onClose()
              }
            : null
        }
        onClose={onClose}
      />
    </Sheet>
  )
}

/**
 * **Der Fuß beider Automatik-Blätter** (Zusammenkünfte, Treffpunkte):
 * „Zuteilen" und „Abbrechen" — sonst nichts. Ein „Leeren" daneben wäre eine
 * zweite, zerstörende Handlung im selben Blatt; zurück geht es über
 * „Rückgängig" in der Meldung nach dem Zuteilen.
 */
export function AutomatikFuss({
  zuteilen,
  onClose,
}: {
  /** `null`: Es gibt nichts zuzuteilen — der Knopf ist gesperrt. */
  zuteilen: (() => void) | null
  onClose: () => void
}) {
  const { t } = useT()
  return (
    <div className="sheet-fuss sheet-fuss--haupt">
      <button type="button" className="knopf-haupt" disabled={!zuteilen} onClick={() => zuteilen?.()}>
        {t.spurZuteilen}
      </button>
      <button type="button" className="knopf-leise" onClick={onClose}>
        {t.abbrechen}
      </button>
    </div>
  )
}
