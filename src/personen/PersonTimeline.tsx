import { useMemo, type ReactNode } from 'react'
import { useApp } from '../app/context'
import { useDienste } from '../app/useDienste'
import { useKalendertag } from '../app/useKalendertag'
import { AufgabeText } from '../aufgaben/AufgabeText'
import { fromIso } from '../data/meeting-dates'
import { besuchsGruppe } from '../components/gruppenbesuch-anzeige'
import { Zeitleiste, type ZeitZeile } from '../components/Zeitleiste'
import { abwesenheitsArt, zeitleisteDatum } from '../components/zeitleiste-gemeinsam'
import type { Person } from '../data/types'
import { fill, useT } from '../i18n/useT'
import { personTimeline, WOCHEN_ZURUECK, type TimelineEntry } from './person-timeline'
import { ortText } from '../i18n/translate'

/**
 * Zeitleiste einer Person: je Eintrag Datum und Art, die neuesten zuerst,
 * vergangene blasser und höchstens acht Wochen zurück (`personTimeline`).
 *
 * Sie führt **beide Richtungen** zusammen — wann jemand dran ist (Zuteilungen,
 * geleitete Treffpunkte, Trolley-Termine, vorgemerkte Gruppenbesuche) und
 * wann er nicht kann (Abwesenheiten). Zwei Punkte markieren Beginn und Ende
 * eines Zeitraums, und die Strecke dazwischen ist eingefärbt: Was in diesen
 * Abschnitt fällt, liegt sichtbar darin.
 *
 * Entfernt wird eine Abwesenheit seit der Phase 6b in ihrer eigenen Karte
 * (`AbwesenheitenKarte`, wie im Entwurf `GPerson`); hier steht sie nur noch im
 * Zusammenhang. Ohne jeden Eintrag bleibt die Karte ganz weg.
 */
export function PersonTimeline({ person }: { person: Person }) {
  const { state } = useApp()
  const { t, tu } = useT()
  // Was vergangen ist, misst der Kalendertag — er rückt um Mitternacht weiter,
  // auch wenn sich sonst nichts ändert (wie bei „Meine Aufgaben"). Bis zum
  // 16.10.2026 galt der Tag, an dem zuletzt gerechnet wurde.
  const tag = useKalendertag()
  // Mehrere Hilfsdienste derselben Zusammenkunft stehen alphabetisch.
  const dienste = useDienste()
  /*
   * Gemerkt: `personTimeline` läuft über **alle** geladenen Wochen (bis zu 52,
   * zwei Zusammenkünfte je Woche).
   */
  const entries = useMemo(
    () => personTimeline(person, { ...state, services: dienste }, fromIso(tag)),
    [person, state, dienste, tag],
  )

  const beschriftung = (e: TimelineEntry): ReactNode => {
    // Der Programmpunkt mit dem `lang` des Programms, die Rolle in der Sprache des Lesers.
    if (e.kind === 'meeting') return <AufgabeText task={{ title: e.titel, rolle: e.rolle }} />
    // Der Ort ist frei und darf fehlen — dann ohne Punkt am Ende.
    if (e.kind === 'fs') return [t.privTreffpunkt, ortText(e.ort, tu)].filter(Boolean).join(' · ')
    // Der Name, wie die Versammlung ihn vergeben hat („Trolley 3") — er sagt,
    // was es ist; übersetzt wird er nicht.
    if (e.kind === 'trolley') return e.trolley || t.privZeugnis
    if (e.kind === 'besuch') return `${t.gbMarker} · ${besuchsGruppe(e, state.groups, tu)}`
    return abwesenheitsArt(e.grund, t.abwesendChip)
  }

  const zeilen: ZeitZeile[] = entries.map((e) => ({
    key: e.key,
    wann: zeitleisteDatum(e.datum, state.lang, e.zeit),
    art: beschriftung(e),
    abw: e.kind === 'abw',
    ...(e.abwOben ? { abwOben: true } : {}),
    ...(e.abwUnten ? { abwUnten: true } : {}),
    vergangen: e.vergangen,
  }))

  /*
   * **Wie viel die Person zuletzt hatte** (T136, statt der Karte „Auslastung"):
   * gezählt wird, was in der Leiste blass dasteht, ohne die Abwesenheiten — die
   * Zahl lässt sich an der Liste nachzählen. Die Karte zählte die laufende
   * Woche mit und je Woche einen Kreis; Zahl und Kreise passten nicht
   * zusammen, und ob Kommendes mitzählte, sah man nicht (Betreiber, 24.10.2026).
   */
  const zuletzt = entries.filter((e) => e.vergangen && e.kind !== 'abw').length
  const zusatz = fill(t.aufgabenLetzteW, { w: WOCHEN_ZURUECK, n: zuletzt })

  return <Zeitleiste label={t.zeitleiste} zusatz={zusatz} zeilen={zeilen} />
}
