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
import { displayName, idAufloeser, istAusgefallen, personCompare, reinigungsGruppen, ROLE_CIRCUIT } from '../data/helpers'
import { fensterJeWoche, lastJeZusammenkunft, type LastInZusammenkunft } from '../data/auslastung'
import { istSymbolePlatz } from '../data/gedaechtnismahl'
import { platzDerAuswahl } from '../data/plaetze'
import { lastArtFuer, rangfolgeFuer } from '../data/planung/automatik'
import { passtAufPlatz } from '../data/planung/eignung'
import { assignmentsInMeeting, zuletztImBereich } from '../data/planung/zuteilen'
import type { MeetingAssignment, MeetingKey, SlotSelection } from '../data/types'
import { ROLE_KEY, type Dict } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { istEingeschraenkt, umstaendeAmPlatz, type Umstaende, type UmstandsDaten } from './umstaende'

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
   * sortiert. Fehlt bei Gruppen und Treffpunkten: Dort zählt die Automatik
   * anders (die Reinigung rotiert, Treffpunkte haben `fsLast`).
   */
  lastJeZusammenkunft?: (readonly LastInZusammenkunft[] | null)[]
  /** Der „Vorschlag": die Person, die „Automatisch" hier wählen würde (`rangfolgeFuer`). */
  vorschlag: boolean
  /**
   * Wochen, seit die Person zuletzt in diesem Bereich dran war
   * (`zuletztImBereich`) — `null`, wenn im geladenen Bestand davor nie; fehlt,
   * wo es nichts zu zählen gibt (Treffpunkte, Gruppen, Platz ohne Bereich).
   */
  zuletzt?: number | null
  /** Was die Person am anderen Tag dieser Woche schon hat („So Saalordner") — fehlt, wenn nichts. */
  andererTag?: { tab: MeetingKey; aufgaben: MeetingAssignment[] }
}

/** Was die Kandidatenliste aus dem Zustand braucht — genau das, woran das Blatt sie neu rechnet (`useUmstandsDaten`). */
export type KandidatenDaten = UmstandsDaten

export function kandidaten(
  state: KandidatenDaten,
  sel: SlotSelection,
  abwesend: AbsenceSet,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  if (sel.kind === 'fs') return fsKandidaten(state, sel, abwesend, t, tu)
  if (sel.groups) return gruppenKandidaten(state, t, tu)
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
 * Treffpunkt-Leiter: wer Treffpunkte leitet, alphabetisch — danach, wen
 * „Automatisch" in dieser Woche überginge, zuletzt die Abwesenden.
 */
function fsKandidaten(
  state: KandidatenDaten,
  sel: Extract<SlotSelection, { kind: 'fs' }>,
  abwesend: AbsenceSet,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  const umstaende = umstaendeAmPlatz(state, sel, abwesend, { t, tu })
  const stufe = (c: Candidate): number => (c.absent ? 2 : istEingeschraenkt(c) ? 1 : 0)
  // **Erst filtern, dann sortieren.** Umgekehrt vergleicht `personCompare` —
  // und mit ihm `localeCompare` — auch alle, die gleich wegfallen; bei 300
  // Personen und einer Handvoll Treffpunkt-Leitern ist das die überwiegende
  // Mehrzahl der Vergleiche. Die Reihenfolge ist dieselbe: Sortieren einer
  // Teilmenge ist das Sortieren der ganzen Menge ohne die Weggelassenen.
  return state.persons
    .filter(passtAufPlatz(state, sel))
    .sort((a, b) => personCompare(a, b, state.lang))
    .map((p): Candidate => {
      const name = displayName(p)
      return { key: p.id, name, assignName: name, sub: t[ROLE_KEY[p.role]], ...umstaende(p), vorschlag: false }
    })
    .sort((a, b) => stufe(a) - stufe(b))
}

/**
 * Reinigung u. Ä.: die Predigtdienstgruppen statt einzelner Personen — nur
 * die, die reinigen (`reinigungsGruppen`). Eine herausgenommene steht nicht
 * zur Wahl, wie eine Person ohne den Bereich eines Dienstes.
 */
function gruppenKandidaten(
  state: KandidatenDaten,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  const sub = (id: string, overseerId: string | null): string => {
    const aufseher = state.persons.find((p) => p.id === overseerId)
    const n = state.persons.filter((p) => p.grp === id).length
    const label = fill(t.mitgliederN, { n })
    return aufseher ? `${displayName(aufseher)} · ${label}` : label
  }
  return reinigungsGruppen(state.groups).map((group) => ({
    key: group.id,
    name: tu(group.name),
    assignName: group.name,
    sub: sub(group.id, group.overseerId),
    today: [],
    absent: false,
    hindernisse: [],
    vorschlag: false,
  }))
}

function personenKandidaten(
  state: KandidatenDaten,
  sel: Exclude<SlotSelection, { kind: 'fs' }>,
  abwesend: AbsenceSet,
  t: Dict,
  tu: (s: string) => string,
): Candidate[] {
  // Wer überhaupt in Frage kommt — dieselbe Regel, nach der beim Ändern einer
  // Person ihre künftigen Plätze frei werden (`passtAufPlatz`, T182).
  const passt = passtAufPlatz(state, sel)
  // Die Punkte zählen über dasselbe Fenster und dieselbe Last, nach denen
  // „Automatisch" sortiert — einmal bestimmt für alle Kandidaten.
  const fenster = fensterJeWoche(state.weeks, sel.wi)
  const art = lastArtFuer(state.weeks, sel, state.persons)
  // Die Woche gibt es, sonst wäre das Sheet nicht offen; ohne sie bleiben die
  // Hinweise zum Tag einfach aus.
  const week = state.weeks[sel.wi]
  const meeting = week?.[sel.tab]
  // Wen „Automatisch" hier nähme, in seiner Reihenfolge (T121, Phase 5d): Die
  // erste ist der Vorschlag, die übrigen stehen in derselben Ordnung darunter.
  const rang = new Map(
    rangfolgeFuer(state.weeks, sel, state.persons, state.services, state.groups, abwesend, state.einschraenkungen).map(
      (p, i) => [p.id, i],
    ),
  )
  const zuletzt = sel.priv ? zuletztImBereich(state.weeks, sel.wi, sel.priv, state.services, idAufloeser(state.persons)) : null
  // Was jemand am anderen Tag dieser Woche schon hat — sofern er stattfindet.
  const andererTab: MeetingKey = sel.tab === 'mid' ? 'we' : 'mid'
  const anderes = week && !istAusgefallen(week, andererTab) ? week[andererTab] : undefined
  // „So. Mikrofone, Saalordner" nennt mehrere Hilfsdienste alphabetisch.
  const dienste = diensteDerSprache(state.services, state.lang)
  const umstaende = umstaendeAmPlatz(state, sel, abwesend, { t, tu })
  /**
   * Die Stufen der Liste: erst, wen die Automatik nähme, dann wer sonst frei
   * ist, dann wer an diesem Tag schon dran ist, dann wen sie einer Einschränkung
   * wegen überginge, zuletzt die Abwesenden — innerhalb einer Stufe in der
   * Rangfolge der Automatik, sonst alphabetisch.
   */
  const stufe = (c: Candidate): number =>
    c.absent ? 4 : istEingeschraenkt(c) ? 3 : c.today.length > 0 ? 2 : rang.has(c.key) ? 0 : 1
  // Die Symbole reichen möglichst Älteste und Dienstamtgehilfen herum (jw.org,
  // „Unser Königreichsdienst“ 3/1989) — sie stehen in ihrer Stufe vorn.
  const symbole = meeting ? istSymbolePlatz(meeting, sel) : false
  const amt = new Set(symbole ? state.persons.filter((p) => p.role === 'aeltester' || p.role === 'dienstamtgehilfe').map((p) => p.id) : [])
  const vorrang = (c: Candidate): number => (amt.has(c.key) ? 0 : 1)
  // Erst filtern, dann sortieren (siehe `fsKandidaten`): Sortiert werden
  // müssen nur die Qualifizierten. Alphabetisch, danach stabil nach Stufe und
  // Rang.
  return state.persons
    .filter(passt)
    .sort((a, b) => personCompare(a, b, state.lang))
    .map((p): Candidate => {
      const name = displayName(p)
      const dort = anderes ? assignmentsInMeeting(anderes, p, dienste) : []
      const u = umstaende(p)
      return {
        key: p.id,
        name,
        assignName: name,
        sub: t[ROLE_KEY[p.role]],
        ...u,
        lastJeZusammenkunft: lastJeZusammenkunft(fenster, p, art, state.services),
        // Ein Vorsitzender, der inzwischen abwesend ist, hat zwar noch den
        // Vorsitz, und das Anfangsgebet folgte ihm — vorschlagen kann ihn niemand.
        vorschlag: rang.get(p.id) === 0 && !u.absent,
        zuletzt: zuletzt ? (zuletzt.get(p.id) ?? null) : undefined,
        andererTag: dort.length > 0 ? { tab: andererTab, aufgaben: dort } : undefined,
      }
    })
    .sort((a, b) => stufe(a) - stufe(b) || vorrang(a) - vorrang(b) || (rang.get(a.key) ?? 0) - (rang.get(b.key) ?? 0))
}
