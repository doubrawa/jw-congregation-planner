import { useMemo, useState, type ReactNode } from 'react'
import { zumAnsehen } from '../app/bereich'
import { useApp } from '../app/context'
import { eigenePerson } from '../app/eigene-person'
import { useKalendertag } from '../app/useKalendertag'
import { Zeichen } from '../bausteine/Zeichen'
import { aufgabeTag } from '../aufgaben/aufgabe-anzeige'
import { AufgabeKarte } from '../aufgaben/AufgabeKarte'
import { AufgabeText } from '../aufgaben/AufgabeText'
import { ZusageStand } from '../aufgaben/ZusageStand'
import { ortDerZusammenkunft } from '../../supabase/functions/_shared/planung.ts'
import { zusammenkunftName } from '../components/anlass-name'
import { datumsFormat } from '../components/datum-anzeige'
import { treffpunktTitel } from '../components/treffpunkt-beschriftung'
import { spannenText } from '../components/weitere-plaene-anzeige'
import { eigeneGruppen } from '../data/fs'
import { fromIso } from '../data/meeting-dates'
import { rechteVon } from '../data/rechte'
import { eigeneTermine } from '../data/trolleys'
import { eigeneSpannen, type EigeneSpanne } from '../data/weitere-plaene'
import type { MyTask, TaskStatus, TrolleyTermin } from '../data/types'
import { AnwesenheitKarte } from '../anwesenheit/AnwesenheitKarte'
import { TauschAnfragen } from '../tauschen/TauschAnfragen'
import { ErsteSchritteKarte } from '../erste-schritte/ErsteSchritteKarte'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import { fill, useT } from '../i18n/useT'
import { zuDenTrolleys } from '../trolleys/trolley-anzeige'
import { Zeitspanne } from '../trolleys/Zeitspanne'
import { termineDieserWoche, type Termin } from './diese-woche'
import { PlanungsKarte } from './PlanungsKarte'
import { ZumVormerken } from './ZumVormerken'
import './dashboard.css'

/** So viele Zeilen stehen unter der großen Karte, bis man alle aufklappt. */
const WEITERE_AUFGABEN = 3

/**
 * **Start:** was einen selbst angeht, in der Reihenfolge, in der man fragt.
 *
 *  1. **Der Gruß** — mit Vornamen. Darunter, bis man ihn gesehen oder
 *     weggeklickt hat, der Film **Erste Schritte**.
 *  2. **Die nächste eigene Aufgabe, groß**, mit Bestätigen und Absagen gleich
 *     darunter. Liegt sie in einer Zusammenkunft, steht beim Planer der Saal
 *     darüber: wie weit der Abend besetzt ist, und wo man selbst sitzt
 *     (`useSaal`).
 *  3. **Die nächsten danach**, je eine Zeile mit ihrem Stand als Wort („Zu
 *     bestätigen", „Bestätigt", „Verhindert"); ein Tipp öffnet die Aufgabe.
 *     Dazwischen, nach dem Tag, die eigenen Trolley-Termine. Erst drei, mit
 *     „Alle zeigen" alle, die noch kommen.
 *  4. **Diese Woche in der Versammlung** — die Zusammenkünfte und Treffpunkte,
 *     die noch kommen. Darunter **zum Vormerken** (T242): Kreisaufseher, Kongress
 *     und Gedächtnismahl, auch Monate voraus.
 *  5. Für Planer: **die Planung** der kommenden Wochen, ab dem Tablet in einer
 *     zweiten Spalte daneben. Die Woche der Versammlung steht dann dort unter
 *     der Planung; sonst wäre die linke Spalte lang und die rechte halb leer.
 *     Am Handy hat der Planer die Woche gar nicht — dort steht die Planung an
 *     ihrer Stelle.
 *
 * Keine Zeile schneidet ihren Text ab: Wo er nicht passt, bricht er um. Mit
 * „…" stünde beim Planer am Tablet „Gruppe 1 · Bei Familie Al…" da.
 *
 * Die Abwesenheiten stehen im Profil, wo man sie auch einträgt.
 */
export function DashboardScreen() {
  const { state } = useApp()
  const { t } = useT()
  const me = eigenePerson(state)
  // Ein neuer Render, sobald der Tag wechselt — sonst stünde nach einer Nacht im
  // Hintergrund noch der gestrige Gruß über den gestrigen Terminen.
  const tag = useKalendertag()
  const hour = new Date().getHours()
  const gruss = hour < 11 ? t.grussMorgen : hour < 18 ? t.grussTag : t.grussAbend
  const { zuteilen } = rechteVon(state)

  const [naechste, ...danach] = state.myTasks
  const { weeks, fsWeeks, persons, groups, personId } = state
  const termine = useMemo(
    () =>
      termineDieserWoche(weeks, fsWeeks, state.congregation.times, eigeneGruppen(persons, groups, personId), fromIso(tag)),
    [weeks, fsWeeks, state.congregation.times, persons, groups, personId, tag],
  )
  const trolley = eigeneTermine(state.trolleyTermine, me?.id, fromIso(tag))
  const plaene = eigeneSpannen(state.plaene, state.planEintraege, me?.id, tag)

  return (
    <section className="screen start">
      {/* Die Anrede als Vorlage je Sprache (T193): Arabisch und Persisch setzen „،". */}
      <h1 className="seitentitel seitentitel--gross">{me?.fn ? fill(t.anrede, { gruss, name: me.fn }) : gruss}</h1>

      <div className={zuteilen ? 'start-spalten is-planer' : 'start-spalten'}>
        <div className="start-spalte">
          {/* Während der eigenen Zusammenkunft als Saalordner oder Zoom-Ordner
              zuoberst: die Anwesenden eintragen (T152). */}
          <AnwesenheitKarte />
          {/* Wer gefragt wird, ob er tauscht, sieht es hier zuerst (T153). */}
          <TauschAnfragen />
          <ErsteSchritteKarte />
          {naechste ? (
            <AufgabeKarte task={naechste} saal />
          ) : (
            <p className="karte karte--held start-leer">{t.dashKeineAufgabe}</p>
          )}
          {(danach.length > 0 || trolley.length > 0 || plaene.length > 0) && (
            <WeitereAufgaben aufgaben={danach} trolley={trolley} plaene={plaene} />
          )}
          {!zuteilen && termine.length > 0 && <DieseWoche termine={termine} />}
          {!zuteilen && <ZumVormerken />}
        </div>
        {/* Wer zuteilt — Admin oder Planer —, sieht seine Arbeit gleich daneben
            (T95), darunter die Woche der Versammlung. Wer nicht plant, dürfte
            den Bildschirm dahinter gar nicht betreten. */}
        {zuteilen && (
          <div className="start-spalte">
            <PlanungsKarte />
            {termine.length > 0 && <DieseWoche termine={termine} />}
            <ZumVormerken />
          </div>
        )}
      </div>
    </section>
  )
}

/** Eine Zeile unter der großen Karte: Tag, was — und wohin ein Tipp führt. */
interface StartZeile {
  key: string
  /** Der Tag, nach dem die Zeilen geordnet sind — und der vorn in der Spalte steht. */
  tag: string | null
  /**
   * Ohne Tag in der Spalte: Eine Woche oder ein Monat eines Weiteren Plans
   * beginnt nicht an einem Termin — „Di., 1.12." vor „Dezember" läse sich wie
   * einer. Die Zeile nennt ihre Spanne selbst.
   */
  ohneTagInSpalte?: true
  text: ReactNode
  /** Der Stand der Zusage bei einer eigenen Aufgabe. Ein Trolley-Termin hat keinen: Wer sich einträgt, hat sich verabredet. */
  status?: TaskStatus
  onTipp: () => void
}

/**
 * Was nach der nächsten Aufgabe kommt, nach dem Tag: die Aufgaben — ein Tipp
 * öffnet sie —, die eigenen Trolley-Termine, ein Tipp führt zu den Trolleys
 * (Entwurf `GStart`), und die Wochen oder Monate, in denen man in einem
 * Weiteren Plan selbst dran ist — ein Tipp führt zu den Plänen. Am selben Tag
 * steht die Aufgabe vorn; ohne Tag steht sie am Ende (Vorlagen).
 *
 * Erst die nächsten drei; **„Alle zeigen"** klappt alle auf, die noch kommen.
 * Vergangenes steht nie darin: `myTasks`, `eigeneTermine` und `eigeneSpannen`
 * führen nur, was noch kommt.
 */
function WeitereAufgaben({
  aufgaben,
  trolley,
  plaene,
}: {
  aufgaben: readonly MyTask[]
  trolley: readonly TrolleyTermin[]
  plaene: readonly EigeneSpanne[]
}) {
  const { state, dispatch } = useApp()
  const i18n = useT()
  const [alle, setAlle] = useState(false)
  const kurz = datumsFormat(state.lang, 'wochentagZahl')
  const zeilen: StartZeile[] = [
    ...aufgaben.map((task) => ({
      key: task.id,
      tag: aufgabeTag(task),
      text: <AufgabeText task={task} />,
      status: task.status,
      onTipp: () => dispatch({ type: 'openMyTask', id: task.id }),
    })),
    ...trolley.map((termin) => ({
      key: termin.id,
      tag: termin.datum,
      text: (
        <>
          {i18n.t.privZeugnis} · <Zeitspanne termin={termin} />
        </>
      ),
      onTipp: () => zuDenTrolleys(dispatch),
    })),
    ...plaene.map(({ plan, spanne }) => ({
      key: `wp|${plan.id}|${spanne}`,
      tag: spanne,
      ohneTagInSpalte: true as const,
      text: (
        <>
          <span dir="auto">{plan.name}</span> · {spannenText(plan, spanne, state.lang)}
        </>
      ),
      onTipp: () => dispatch(zumAnsehen('weitere')),
    })),
  ]
  const ohneTag = '9999-12-31'
  zeilen.sort((a, b) => (a.tag ?? ohneTag).localeCompare(b.tag ?? ohneTag))
  const gezeigt = alle ? zeilen : zeilen.slice(0, WEITERE_AUFGABEN)
  return (
    <div className="karte start-liste">
      {gezeigt.map((zeile) => (
        <button key={zeile.key} type="button" className="start-zeile" onClick={zeile.onTipp}>
          <span className="start-zeile-inhalt">
            <span className="start-zeile-tag">{zeile.tag && !zeile.ohneTagInSpalte ? kurz.format(fromIso(zeile.tag)) : ''}</span>
            <span className="start-zeile-was">
              <span className="start-zeile-text">{zeile.text}</span>
              {zeile.status && <ZusageStand status={zeile.status} />}
            </span>
          </span>
          <Zeichen name="weiter" />
        </button>
      ))}
      {zeilen.length > WEITERE_AUFGABEN && (
        <button type="button" className="start-mehr" aria-expanded={alle} onClick={() => setAlle(!alle)}>
          {alle ? i18n.t.awWeniger : i18n.t.awAlleZeigen}
        </button>
      )}
    </div>
  )
}

/** Was diese Woche in der Versammlung noch ansteht. */
function DieseWoche({ termine }: { termine: readonly Termin[] }) {
  const { state } = useApp()
  const i18n = useT()
  const { t } = i18n
  const kurz = datumsFormat(state.lang, 'wochentagZahl')
  const was = (termin: Termin): string => {
    if (termin.art === 'zusammenkunft') {
      const name = zusammenkunftName(termin.week, termin.tab, t)
      const ort = ortDerZusammenkunft(termin.week, termin.tab)
      return ort ? `${name} · ${i18n.tu(ort)}` : name
    }
    const titel = treffpunktTitel(termin.inst, state.groups, i18n)
    // Der Ort durch `tu` wie im Programm: Der Vorgabewert („Königreichssaal")
    // steht im Wörterbuch und blieb hier als einziges Wort deutsch.
    return termin.inst.place ? `${titel} · ${i18n.tu(termin.inst.place)}` : titel
  }
  return (
    <section className="start-woche">
      <h2 className="abschnitt-titel">{t.dieseWocheVersammlung}</h2>
      <div className="karte start-liste">
        {termine.map((termin) => (
          <div key={termin.key} className="start-zeile start-termin">
            <span className="start-zeile-inhalt">
              <span className="start-zeile-tag">{kurz.format(termin.tag)}</span>
              <span className="start-zeile-tag start-zeile-zeit">{inAnzeigeZiffern(termin.zeit)}</span>
              <span className="start-zeile-text">{was(termin)}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
