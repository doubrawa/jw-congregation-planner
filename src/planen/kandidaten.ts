/**
 * Wer steht im Zuteilungs-Sheet zur Auswahl — und in welcher Reihenfolge?
 *
 * Aus `AssignSheet.tsx` herausgelöst: dort lagen Filter, Geschlechtsregeln,
 * Auslastung und Sortierung mitten im JSX und waren dadurch nicht prüfbar. Die
 * Regeln sind aber dieselben, nach denen auch die Auto-Zuteilung entscheidet
 * (`planung/waehler.ts`) — nur eben mit dem Planer statt dem Algorithmus als
 * Entscheider. Wo sie auseinanderlaufen, entsteht genau die Art Fehler, die
 * niemand bemerkt: der Gesprächsführer wurde hier immer im Hauptsaal gesucht,
 * auch wenn es um einen Platz der Zusätzlichen Klasse ging.
 *
 * Rein: keine Hooks, kein Dispatch. Die Texte kommen als Wörterbuch herein.
 */

import { diensteDerSprache } from '../app/useDienste'
import type { AbsenceSet } from '../data/absence'
import { fsLeiterZuteilung, fsTag, fsWaehler } from '../data/fs'
import { displayName, gehoertZu, isPlainPublisher, istAusgefallen, personCompare, ROLE_CIRCUIT } from '../data/helpers'
import { fensterJeWoche, lastJeZusammenkunft, type Abstaende, type LastInZusammenkunft } from '../data/auslastung'
import { istSymbolePlatz, reihumGeplant } from '../data/gedaechtnismahl'
import { meetingDate } from '../data/meeting-dates'
import { platzDerAuswahl } from '../data/plaetze'
import { lastArtFuer, platzRang } from '../data/planung/automatik'
import { passtAufPlatz } from '../data/planung/eignung'
import { folgtAuswahlDemVorsitz, nachFesterRegel } from '../data/planung/vorsitz'
import { belegtePlaetze, reinigungsBesetzung, reinigungsFolge } from '../data/planung/waehler'
import { assignmentsInMeeting, slotValue } from '../data/planung/zuteilen'
import type { MeetingAssignment, MeetingKey, Person, SlotSelection } from '../data/types'
import { ROLE_KEY, type Dict } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import { istEingeschraenkt, treffpunktAufgabe, umstaendeAmPlatz, type Umstaende, type UmstandsDaten } from './umstaende'

/** Eine Zeile der Liste: wer, und was für oder gegen ihn spricht (`Umstaende`). */
export interface Candidate extends Umstaende {
  key: string
  /** Anzeigename (Gruppen: übersetzt). */
  name: string
  /** In die Woche geschriebener kanonischer Name (Gruppen: „Gruppe N"). */
  assignName: string
  /**
   * Was die Zeile über die Person sagt, wenn nichts Dringenderes ansteht: die
   * Stellung, bei Gruppen Aufseher und Mitglieder.
   */
  sub: string
  /**
   * Die Last je Zusammenkunft des Lastfensters (`lastJeZusammenkunft`: zwei
   * Wochen davor, die geplante, zwei danach, je Woche unter der Woche und
   * Wochenende; `null` = Woche nicht im Bestand) — die Spur rechts in der
   * Zeile. Gezählt wird, was für diesen Platz zählt (`lastArtFuer`): bei
   * Hilfsdiensten und Gesprächsteilen alle Aufgaben, sonst nur die
   * Programmpunkte. Zusammengezählt also die Zahl, nach der „Automatisch"
   * sortiert. Fehlt bei Gruppen (die Reinigung rotiert) und Treffpunkten
   * (`leitungen`).
   */
  lastJeZusammenkunft?: (readonly LastInZusammenkunft[] | null)[]
  /** Am Treffpunkt statt der Punkte: wie oft die Person zuletzt einen geleitet hat (`fsLast`). */
  leitungen?: number
  /** Der „Vorschlag": wen „Automatisch" hier wählen würde (`platzRang`, `fsWaehler`, bei der Reinigung die Rotation). */
  vorschlag: boolean
  /**
   * Wochen, seit die Person zuletzt dran war — in dem, was an diesem Platz zählt
   * (`PlatzRang.abstaende`): im Aufgabenbereich, bei Gesprächsteilen und ohne
   * Bereich überhaupt, am Treffpunkt als Leiter. Fehlt, wenn davor im geladenen
   * Bestand nie.
   */
  zuletzt?: number
  /** In wie vielen Wochen sie es wieder ist — nur, wenn das näher liegt als `zuletzt`: Dann steht sie deshalb weiter unten. */
  wieder?: number
  /** Was die Person an anderen Tagen dieser Woche schon hat („So Saalordner"). */
  andereTage: { datum: Date; aufgaben: MeetingAssignment[] }[]
  /**
   * Warum jemand trotz weniger Aufgaben weiter unten steht oder umgekehrt, wo es
   * keine andere Angabe erklärt: am Hilfsdienst „Reinigung: Gruppe 2" (Aufseher
   * und Gehilfe der reinigenden Gruppe sind dort letzte Wahl), am
   * Gruppentreffpunkt die eigene Gruppe (sie geht vor), und wer nach fester Regel
   * auf den Platz kommt — der Vorsitzende am Anfangsgebet, der Leiter des
   * Wachtturm-Studiums und sein Vertreter.
   */
  einordnung?: string
}

/** Die Wartezeit einer Zeile, wie sie in die Reihenfolge eingeht (`wartezeit`): das nähere der beiden Male. */
function zeitangaben(abstaende: Abstaende | undefined): Pick<Candidate, 'zuletzt' | 'wieder'> {
  const { davor, danach } = abstaende ?? {}
  return { zuletzt: davor, wieder: danach !== undefined && danach < (davor ?? Infinity) ? danach : undefined }
}

/** Was die Kandidatenliste aus dem Zustand braucht — genau das, woran das Blatt sie neu rechnet (`useUmstandsDaten`). */
export type KandidatenDaten = UmstandsDaten

/**
 * **Wer zur Wahl steht, der Passendste zuerst** — an jedem Platz: oben der
 * Vorschlag, darunter alle anderen nach demselben Maß wie die Automatik, auch
 * wer an dem Tag schon dran, eingeschränkt oder abwesend ist, und auch dort, wo
 * sie nicht wählt.
 *
 * **Wer den Platz schon hat, fehlt** (Betreiber, 25.12.2026): Gefragt ist, wer
 * ihn übernimmt, und er steht oben in der Karte.
 */
export function kandidaten(
  state: KandidatenDaten,
  sel: SlotSelection,
  abwesend: AbsenceSet,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  if (sel.kind === 'fs') return fsKandidaten(state, sel, abwesend, t, tu)
  if (sel.groups) return gruppenKandidaten(state, sel, t, tu)
  if (kreisaufseherPlatz(state, sel)) return []
  return personenKandidaten(state, sel, abwesend, t, tu)
}

/**
 * **Ein Platz des Kreisaufsehers** (Dienstvortrag, Schlussvortrag; T62) — dort
 * steht keine Person zur Wahl, nur sein Name als Freitext. Er steht in keiner
 * Personenliste, und wer ihn vertritt, hält den gewöhnlichen Punkt: Dann ist
 * es keine Kreisaufseher-Woche mehr.
 *
 * Bis zum 16.10.2026 bot das Blatt hier die Ältesten und Dienstamtgehilfen an
 * wie am Redner-Platz. Ein Tipp machte den Platz zum „Redner", Entfernen danach
 * zum „Gastredner" — der Punkt des Kreisaufsehers war aus der Woche
 * verschwunden, und nichts führte zurück.
 */
function kreisaufseherPlatz(state: KandidatenDaten, sel: Exclude<SlotSelection, { kind: 'fs' }>): boolean {
  if (sel.kind !== 'part' || !sel.guest) return false
  const meeting = state.weeks[sel.wi]?.[sel.tab]
  return Boolean(meeting && platzDerAuswahl(meeting, state.services, sel)?.slot?.rolle === ROLE_CIRCUIT)
}

/**
 * Die Stufen der Liste: erst der Vorschlag, dann wer frei ist, dann wer an
 * diesem Tag schon dran ist, dann wen die Automatik einer Einschränkung wegen
 * überginge, zuletzt die Abwesenden.
 */
function stufe(c: Candidate): number {
  return c.vorschlag ? 0 : c.absent ? 4 : istEingeschraenkt(c) ? 3 : c.today.length > 0 ? 2 : 1
}

/** Die Liste in ihrer Folge: nach Stufe, darin nach dem Maß der Automatik — der Beste zuerst. */
function geordnet(zeilen: { person: Person; zeile: Candidate }[], vergleich: (a: Person, b: Person) => number): Candidate[] {
  return zeilen
    .sort((a, b) => stufe(a.zeile) - stufe(b.zeile) || vergleich(a.person, b.person))
    .map(({ zeile }) => zeile)
}

/** Treffpunkt-Leiter: wer Treffpunkte leitet, geordnet wie bei `fsAutoAssign`. */
function fsKandidaten(
  state: KandidatenDaten,
  sel: Extract<SlotSelection, { kind: 'fs' }>,
  abwesend: AbsenceSet,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  const { weeks, fsWeeks, persons, groups, absences, einschraenkungen } = state
  const inst = fsWeeks[sel.wi]?.find((i) => i.id === sel.instId)
  const montag = weeks[sel.wi]?.start ?? ''
  const waehler = fsWaehler({
    fsWeeks, wi: sel.wi, persons, absences, wochenStart: montag, groups, kennungen: weeks.map((w) => w.start), einschraenkungen,
  })
  const vorschlag = inst && waehler.rangfolge(inst)[0]
  const umstaende = umstaendeAmPlatz(state, sel, abwesend, { t, tu })
  /** Was er an anderen Tagen dieser Woche schon leitet — „Mi 09:00 · Gruppe 2". */
  const andereTage = (p: Person): Candidate['andereTage'] =>
    (fsWeeks[sel.wi] ?? []).flatMap((o) => {
      const datum = o.wd !== inst?.wd && gehoertZu(fsLeiterZuteilung(o), p) ? fsTag(montag, o.wd) : null
      return datum ? [{ datum, aufgaben: [treffpunktAufgabe(o, state, { t, tu })] }] : []
    })
  const zeilen = persons
    .filter(passtAufPlatz(state, sel))
    .filter((p) => !gehoertZu(inst && fsLeiterZuteilung(inst), p))
    .map((person) => {
      const name = displayName(person)
      const zeile: Candidate = {
        key: person.id,
        name,
        assignName: name,
        sub: t[ROLE_KEY[person.role]],
        ...umstaende(person),
        leitungen: waehler.last.get(person.id) ?? 0,
        vorschlag: person === vorschlag,
        ...zeitangaben(waehler.abstaende.get(person.id)),
        andereTage: andereTage(person),
        einordnung: inst?.grp ? gruppenName(state, person.grp, tu) : undefined,
      }
      return { person, zeile }
    })
  // Ist der Treffpunkt nach dem stillen Nachladen fort, gibt es nichts zu messen.
  return geordnet(zeilen, inst ? waehler.vergleich(inst) : (a, b) => personCompare(a, b, state.lang))
}

/** Der Name einer Gruppe in der Sprache des Lesers — `undefined` ohne Gruppe. */
function gruppenName(state: KandidatenDaten, id: string | null | undefined, tu: (s: string) => string): string | undefined {
  const gruppe = state.groups.find((g) => g.id === id)
  return gruppe && zahlBinden(tu(gruppe.name))
}

/**
 * Reinigung u. Ä.: die Predigtdienstgruppen statt einzelner Personen — nur
 * die, die reinigen (`reinigungsGruppen`). Eine herausgenommene steht nicht
 * zur Wahl, wie eine Person ohne den Bereich eines Dienstes. Oben steht, wer
 * nach der Rotation an diesem Platz dran ist (`reinigungsBesetzung`), darunter
 * die übrigen in ihrer Folge.
 */
function gruppenKandidaten(
  state: KandidatenDaten,
  sel: Exclude<SlotSelection, { kind: 'fs' }>,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  const sub = (id: string, overseerId: string | null): string => {
    const aufseher = state.persons.find((p) => p.id === overseerId)
    const n = state.persons.filter((p) => p.grp === id).length
    const label = fill(t.mitgliederN, { n })
    return aufseher ? `${displayName(aufseher)} · ${label}` : label
  }
  const jetzt = slotValue(state.weeks, sel)
  const reihum = reihumGeplant(state.weeks[sel.wi], sel.tab)
  const dienst = state.services.find((s) => sel.kind === 'helper' && s.key === sel.svc)
  if (sel.kind !== 'helper' || !dienst) return []
  // Was die Rotation diesem Platz gäbe, wäre er offen — neben dem, was an den anderen steht.
  const belegt = belegtePlaetze(state.weeks[sel.wi]?.[sel.tab], dienst)
  belegt[sel.pos] = ''
  const dran = reihum ? reinigungsBesetzung(state.weeks, sel.wi, state.groups, belegt)[sel.pos] : null
  return reinigungsFolge(state.weeks, sel.wi, state.groups, dienst.count)
    .map((group) => ({
      key: group.id,
      name: tu(group.name),
      assignName: group.name,
      sub: sub(group.id, group.overseerId),
      today: [],
      absent: false,
      hindernisse: [],
      andereTage: [],
      vorschlag: group.name === dran,
    }))
    .filter((c) => c.assignName !== jetzt)
    .sort((a, b) => Number(b.vorschlag) - Number(a.vorschlag))
}

function personenKandidaten(
  state: KandidatenDaten,
  sel: Exclude<SlotSelection, { kind: 'fs' }>,
  abwesend: AbsenceSet,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  // Die Punkte zählen über dasselbe Fenster und dieselbe Last, nach denen
  // „Automatisch" sortiert — einmal bestimmt für alle Kandidaten.
  const fenster = fensterJeWoche(state.weeks, sel.wi)
  const art = lastArtFuer(state.weeks, sel, state.persons)
  // Die Woche gibt es, sonst wäre das Sheet nicht offen; ohne sie bleiben die
  // Hinweise zum Tag einfach aus.
  const week = state.weeks[sel.wi]
  const meeting = week?.[sel.tab]
  // Wen „Automatisch" hier nähme, ist der Vorschlag (T121, Phase 5d).
  const { rangfolge: [vorschlag], vergleich, abstaende, reinigungsAufseher } = platzRang(
    state.weeks, sel, state.persons, state.services, state.groups, abwesend, state.einschraenkungen,
  )
  // Was jemand am anderen Tag dieser Woche schon hat — sofern er stattfindet.
  const andererTab: MeetingKey = sel.tab === 'mid' ? 'we' : 'mid'
  const anderes = week && !istAusgefallen(week, andererTab)
    ? { meeting: week[andererTab], datum: meetingDate(week, andererTab, state.congregation.times) }
    : undefined
  // „So. Mikrofone, Saalordner" nennt mehrere Hilfsdienste alphabetisch.
  const dienste = diensteDerSprache(state.services, state.lang)
  const umstaende = umstaendeAmPlatz(state, sel, abwesend, { t, tu })
  const jetzt = meeting && platzDerAuswahl(meeting, state.services, sel)?.slot
  const nachRegel = meeting ? nachFesterRegel(meeting, sel) : () => false
  const wieVorsitz = meeting !== undefined && folgtAuswahlDemVorsitz(meeting, sel)
  /** Warum jemand hier vorgeht (feste Regel) oder letzte Wahl ist („Reinigung: Gruppe 2"). */
  const einordnung = (p: Person): string | undefined => {
    if (nachRegel(p)) return wieVorsitz ? tu('Vorsitz') : p.priv.wtLeiter ? t.privWtLeiter : t.privWtVertreter
    const r = reinigungsAufseher.get(p.id)
    return r && zahlBinden(`${tu(r.dienst.name)}: ${tu(r.gruppe.name)}`)
  }
  const zeilen = state.persons
    // Wer überhaupt in Frage kommt — dieselbe Regel, nach der beim Ändern einer
    // Person ihre künftigen Plätze frei werden (`passtAufPlatz`, T182).
    .filter(passtAufPlatz(state, sel))
    .filter((p) => !gehoertZu(jetzt, p))
    .map((person) => {
      const name = displayName(person)
      const dort = anderes ? assignmentsInMeeting(anderes.meeting, person, dienste) : []
      const u = umstaende(person)
      const zeile: Candidate = {
        key: person.id,
        name,
        assignName: name,
        sub: t[ROLE_KEY[person.role]],
        ...u,
        lastJeZusammenkunft: lastJeZusammenkunft(fenster, person, art, state.services),
        vorschlag: person === vorschlag,
        ...zeitangaben(abstaende.get(person.id)),
        andereTage: anderes && dort.length > 0 ? [{ datum: anderes.datum, aufgaben: dort }] : [],
        einordnung: einordnung(person),
      }
      return { person, zeile }
    })
  // Die Symbole reichen möglichst Älteste und Dienstamtgehilfen herum (jw.org,
  // „Unser Königreichsdienst“ 3/1989) — sie stehen in ihrer Stufe vorn.
  const symbole = meeting ? istSymbolePlatz(meeting, sel) : false
  const ohneAmt = (p: Person): number => (symbole && isPlainPublisher(p) ? 1 : 0)
  return geordnet(zeilen, (a, b) => ohneAmt(a) - ohneAmt(b) || vergleich(a, b))
}
