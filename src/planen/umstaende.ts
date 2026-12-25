import type { AppState } from '../app/context'
import { diensteDerSprache } from '../app/useDienste'
import { treffpunktTitel } from '../components/treffpunkt-beschriftung'
import { abwesenheitAm, istAbwesend, type AbsenceSet } from '../data/absence'
import { hindernisse, type Einschraenkung } from '../data/einschraenkungen'
import { fsLeiterZuteilung, fsTag } from '../data/fs'
import { gehoertZu, idAufloeser } from '../data/helpers'
import { meetingDate } from '../data/meeting-dates'
import { platzDerAuswahl } from '../data/plaetze'
import { eingeteilte } from '../data/planung/waehler'
import { assignmentsInMeeting } from '../data/planung/zuteilen'
import type { Absence, FsInstance, MeetingAssignment, Person, SlotSelection } from '../data/types'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import type { I18n } from '../i18n/useT'

/**
 * **Was gegen jemanden an einem Platz spricht** — für die Zeile im
 * Zuteilen-Blatt und für die Gründe nach „Automatisch". Wer auf den Platz passt,
 * entscheidet `passtAufPlatz`; das hier sagt, warum er ihn trotzdem nicht bekam.
 */
export interface Umstaende {
  /** Schon an diesem Tag zugeteilt — Hinweis auf Doppelbelegung. */
  today: MeetingAssignment[]
  absent: boolean
  /** Die Abwesenheit, die den Termin trifft — für „abwesend 7.–11. September". */
  abwesenheit?: Absence
  /**
   * Die Einschränkungen, derentwegen „Automatisch" sie hier überginge. Bei
   * „nicht zusammen mit" samt dem, was die andere Person in dieser
   * Zusammenkunft schon hat. Von Hand lässt sie sich trotzdem zuteilen.
   */
  hindernisse: (Einschraenkung & { aufgaben?: MeetingAssignment[] })[]
}

/**
 * **Ist die Einschränkung das, was zählt?** Nur, wenn nichts Dringenderes
 * ansteht: Wer abwesend oder an diesem Tag schon eingeteilt ist, käme auch ohne
 * sie nicht in Frage.
 */
export function istEingeschraenkt(u: Umstaende): boolean {
  return !u.absent && u.today.length === 0 && u.hindernisse.length > 0
}

/**
 * Was dafür aus dem Zustand gebraucht wird (`useUmstandsDaten`).
 * `einschraenkungen` gibt der Aufrufer, wie das Konto sie sehen darf
 * (`sichtbareEinschraenkungen`).
 */
export type UmstandsDaten = Pick<
  AppState,
  'weeks' | 'persons' | 'groups' | 'services' | 'fsWeeks' | 'absences' | 'einschraenkungen' | 'lang' | 'congregation'
>

export function umstaendeAmPlatz(
  state: UmstandsDaten,
  sel: SlotSelection,
  abwesend: AbsenceSet,
  i18n: Pick<I18n, 't' | 'tu'>,
): (p: Person) => Umstaende {
  return sel.kind === 'fs' ? amTreffpunkt(state, sel, i18n) : inDerZusammenkunft(state, sel, abwesend)
}

/** Eine Treffpunkt-Leitung in einer Zeile: „14:00 · Gruppe 2". */
export function treffpunktAufgabe(
  inst: FsInstance,
  state: Pick<UmstandsDaten, 'lang' | 'groups'>,
  i18n: Pick<I18n, 't' | 'tu'>,
): MeetingAssignment {
  return { text: `${ziffernDerSprache(inst.time, state.lang)} · ${treffpunktTitel(inst, state.groups, i18n)}`, lang: 'u' }
}

/**
 * An einem Treffpunkt: „schon heute" ist ein anderer Treffpunkt am selben
 * Wochentag, den die Person bereits leitet; abwesend heißt an seinem Tag, nicht
 * in der ganzen Woche.
 */
function amTreffpunkt(
  state: UmstandsDaten,
  sel: Extract<SlotSelection, { kind: 'fs' }>,
  i18n: Pick<I18n, 't' | 'tu'>,
): (p: Person) => Umstaende {
  const inst = state.fsWeeks[sel.wi]?.find((i) => i.id === sel.instId)
  // Derselbe Montag, mit dem `fsWeekConflicts` rechnet: der der Woche selbst.
  // Über eine Rechnung aus der Ordnungszahl widersprachen sich Konfliktbanner
  // und Kandidatenblatt bei einer Lücke im Bestand um sieben Tage.
  const montag = state.weeks[sel.wi]?.start ?? ''
  const tag = inst ? fsTag(montag, inst.wd) : null
  const amSelbenTag = (state.fsWeeks[sel.wi] ?? []).filter((o) => o.id !== sel.instId && o.wd === inst?.wd)
  return (person) => {
    const abwesenheit = tag ? abwesenheitAm(state.absences, person.id, tag) : undefined
    return {
      // Über `gehoertZu`, Id vor Name: Ein Gleichnamiger leitet nicht, was der
      // andere leitet — und ein Freitext-Leiter (`lext`) ist nicht diese
      // Person, er heißt nur so (`fsLeiterZuteilung`).
      today: amSelbenTag
        .filter((o) => gehoertZu(fsLeiterZuteilung(o), person))
        .map((o) => treffpunktAufgabe(o, state, i18n)),
      absent: abwesenheit !== undefined,
      abwesenheit,
      hindernisse: hindernisse(state.einschraenkungen, person.id, montag),
    }
  }
}

function inDerZusammenkunft(
  state: UmstandsDaten,
  sel: Exclude<SlotSelection, { kind: 'fs' }>,
  abwesend: AbsenceSet,
): (p: Person) => Umstaende {
  // Die Woche gibt es, sonst wäre das Blatt nicht offen; ohne sie bleiben die
  // Hinweise zum Tag einfach aus.
  const week = state.weeks[sel.wi]
  if (!week) return () => ({ today: [], absent: false, hindernisse: [] })
  const meeting = week[sel.tab]
  // Der Tag, an dem `abwesend` misst (`buildAbsences`) — für den Zeitraum dazu.
  const termin = meetingDate(week, sel.tab, state.congregation.times)
  // „An diesem Tag schon: …" nennt mehrere Hilfsdienste alphabetisch.
  const dienste = diensteDerSprache(state.services, state.lang)
  const hat = (person: Person): MeetingAssignment[] => assignmentsInMeeting(meeting, person, dienste, sel)
  /**
   * Was der andere hier hat, neben dem „nicht zusammen mit" steht. `hat` lässt
   * am Vorsitz und an dem, was ihm folgt, die eine Aufgabe weg, die beides ist —
   * dort steht der Vorsitz selbst da.
   */
  const aufgabenVon = (andere: Person): MeetingAssignment[] => {
    const daneben = hat(andere)
    return daneben.length > 0 ? daneben : assignmentsInMeeting(meeting, andere, dienste)
  }
  const hier = platzDerAuswahl(meeting, state.services, sel)?.slot
  const imSaal = { tab: sel.tab, eingeteilt: eingeteilte(meeting, idAufloeser(state.persons), hier) }
  return (person) => {
    const absent = istAbwesend(abwesend, person.id, sel.wi, sel.tab)
    return {
      today: hat(person),
      absent,
      abwesenheit: absent ? abwesenheitAm(state.absences, person.id, termin) : undefined,
      hindernisse: hindernisse(state.einschraenkungen, person.id, week.start, imSaal).map((h) => {
        const andere = h.art === 'nichtZusammen' ? state.persons.find((p) => p.id === h.personId) : undefined
        return andere ? { ...h, aufgaben: aufgabenVon(andere) } : h
      }),
    }
  }
}
