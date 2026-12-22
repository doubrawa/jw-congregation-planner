import { useState } from 'react'
import { useApp } from '../app/context'
import { gebundenesDatum } from '../components/datum-anzeige'
import { videoAnteil, type AnwesenheitImMonat, type AnwesenheitMonat } from '../data/anwesenheit'
import { MEETING_TABS } from '../data/helpers'
import { fromIso } from '../data/meeting-dates'
import { rechteVon } from '../data/rechte'
import type { MeetingKey, Week } from '../data/types'
import { useDruckBogen } from '../druck/useDruckBogen'
import { useT } from '../i18n/useT'
import { AnwesenheitBlatt } from './AnwesenheitBlatt'
import { AnwesenheitDruck } from './AnwesenheitDruck'
import { mahlZeile, useMahlAnwesenheit, type MahlMitZahl } from './mahl-anwesenheit'
import './anwesenheit.css'

/** Wie die Zahlen geschrieben werden — von der Auswertung (`k.zahl`, `k.prozent`), in der Schrift der Sprache. */
interface Format {
  zahl: (n: number) => string
  prozent: (anteil: number) => string
}

/**
 * **Die Anwesenheit in der Auswertung** (T152, als Tabelle seit T226): je
 * Monat, der jüngste zuerst, der Durchschnitt unter der Woche und am
 * Wochenende, in Klammern wie viele Zusammenkünfte eine Zahl haben, dazu der
 * Anteil per Video — Zahlen zum Abschreiben für den Bericht. Bis zum 1.12.2026
 * stand darüber der Verlauf als Linie und je Monat eine Karte.
 *
 * Das Gedächtnismahl steht für sich darunter: Mit seinen Gästen verschöbe es
 * den Durchschnitt des Monats (`mahlAnwesenheit`).
 *
 * Wo eine Zusammenkunft stattfand, aber keine Zahl hat, steht ihr Tag
 * darunter; ein Tipp darauf öffnet das Eintragen. Unten „Für den Bericht
 * drucken". Die Monate rechnet die Auswertung (`useAnwesenheitMonate`); die
 * Zahlen schreibt sie wie überall (`k.zahl`) — in fa mit persischen Ziffern.
 */
export function AnwesenheitAnsicht({ monate, zahl, prozent }: { monate: readonly AnwesenheitMonat[] } & Format) {
  const { state } = useApp()
  const { t } = useT()
  const { drucken, bogen } = useDruckBogen()
  const [nachtragen, setNachtragen] = useState<{ week: Week; tab: MeetingKey } | null>(null)
  const darfNachtragen = rechteVon(state).zuteilen && state.staleAt === null
  const mitZahl = monate.filter((m) => MEETING_TABS.some((tab) => m.je[tab].anzahl > 0))
  const monatsName = (iso: string) => gebundenesDatum(fromIso(iso), state.lang, 'monatJahr')
  const tagText = (iso: string) => gebundenesDatum(fromIso(iso), state.lang, 'wochentagZahl')
  const mahl = useMahlAnwesenheit()
  const mahlMitZahl = mahl.filter((m): m is MahlMitZahl => m.gesamt !== null)
  // Die Tage ohne Zahl, der jüngste zuerst — über alle Monate in einer Zeile.
  const fehlt = [
    ...monate.flatMap((m) => MEETING_TABS.flatMap((tab) => m.je[tab].fehlt.map((f) => ({ ...f, tab })))),
    ...mahl.filter((m) => m.gesamt === null),
  ].sort((a, b) => b.tag.localeCompare(a.tag))

  const oeffnen = (woche: string, tab: MeetingKey) => {
    const week = state.weeks.find((w) => w.start === woche)
    if (week) setNachtragen({ week, tab })
  }
  const zelle = (z: AnwesenheitImMonat) => (z.schnitt === null ? '–' : `${zahl(z.schnitt)} (${zahl(z.anzahl)})`)

  return (
    <div className="aw-anwesend">
      {mitZahl.length === 0 && mahlMitZahl.length === 0 && <p className="aw-leer">{t.awAnwesenheitKeine}</p>}
      {mitZahl.length > 0 && (
        <>
          <table className="aw-tabelle">
            <thead>
              <tr>
                <th scope="col">{t.awMonat}</th>
                <th scope="col">{t.awSpalteWoche}</th>
                <th scope="col">{t.awSpalteWochenende}</th>
                <th scope="col">{t.awSpalteVideo}</th>
              </tr>
            </thead>
            <tbody>
              {mitZahl.map((m) => {
                const video = videoAnteil({ summe: m.je.mid.summe + m.je.we.summe, video: m.je.mid.video + m.je.we.video })
                return (
                  <tr key={m.monat}>
                    <th scope="row">{monatsName(m.monat)}</th>
                    <td>{zelle(m.je.mid)}</td>
                    <td>{zelle(m.je.we)}</td>
                    <td>{video === null ? '–' : prozent(video)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="klein-text">{t.awInKlammern}</p>
        </>
      )}
      {mahlMitZahl.map((m) => (
        <p key={m.woche} className="aw-anwesend-mahl">
          <span>{mahlZeile(m.tag, t, state.lang)}</span>
          <b>{zahl(m.gesamt)}</b>
        </p>
      ))}
      {fehlt.length > 0 && (
        <p className="aw-anwesend-fehlt">
          <span>{t.awAnwesenheitOhne}</span>
          {fehlt.map(({ tag, woche, tab }) =>
            darfNachtragen ? (
              <button key={`${tab}-${tag}`} type="button" className="verweis-leise" onClick={() => oeffnen(woche, tab)}>
                {tagText(tag)}
              </button>
            ) : (
              <span key={`${tab}-${tag}`}>{tagText(tag)}</span>
            ),
          )}
        </p>
      )}
      {mitZahl.length > 0 && (
        <button type="button" className="knopf-pille aw-anwesend-drucken" onClick={() => drucken(<AnwesenheitDruck monate={mitZahl} mahl={mahlMitZahl} />)}>
          {t.awAnwesenheitDrucken}
        </button>
      )}
      {bogen}
      {nachtragen && <AnwesenheitBlatt week={nachtragen.week} tab={nachtragen.tab} onClose={() => setNachtragen(null)} />}
    </div>
  )
}
