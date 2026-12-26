/**
 * **Was hat der Planer in den kommenden Wochen noch zu tun?** — die Auskunft
 * hinter der Planungs-Karte auf Start, der Wahl unter „Planung" und den Wochen
 * der Zusammenkünfte.
 *
 * **Jeder Bereich zählt sich.** Die Zusammenkünfte einer Woche und ihre
 * Treffpunkte stehen getrennt da, so wie man sie getrennt plant und sendet
 * (`imVersandBereich`): Ein Treffpunkt ohne Leiter ist keine offene Stelle der
 * Zusammenkünfte.
 *
 * **Keine Zahl ist hier neu gerechnet.** Jede kommt aus der Funktion, die auch
 * den Plan selbst speist: „Probleme" sind die Plätze, die der Saal rot zeigt
 * und die Zusagen der Woche unter „Zu klären" nennen (`besetzung` mit den
 * Konflikten, `machKonfliktVon`), dazu, was niemand besetzen kann
 * (`engpaesse`); „Offen" ist, was der Balken offen zeigt; „Zu senden" zählt
 * dieselbe Menge wie der Knopf (`offeneMeldungen`). Eine zweite Zählweise
 * liefe auseinander, und dann stünde auf Start eine Zahl, die man im Plan
 * nicht wiederfindet.
 *
 * Gezählt wird je **Woche**, ohne was vorbei ist: Am Donnerstag ist der offene
 * Platz vom Dienstag keine Aufgabe mehr, sondern eine Zahl, die niemand
 * abarbeiten kann. Auch „Plan senden" lässt Vergangenes weg.
 */

import { imVersandBereich } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { engpaesse, offenTrotzAllem } from './bedarf'
import type { AbsenceSet } from './absence'
import { fsKonfliktVon, fsLeiterZuteilung, fsTagVorbei, fsTaskKey, fsWeekConflicts } from './fs'
import { istAusgefallen, MEETING_TABS } from './helpers'
import { istVorbei, kalendertagMs, meetingDateMs, weekEndMs } from './meeting-dates'
import { offeneMeldungen, type OffeneMeldung } from './plan-versand'
import { zusageStatus } from './planung/aufgaben'
import { machKonfliktVon, weekConflicts } from './planung/konflikte'
import { taskKeyWeek } from './planung/schluessel'
import { besetzung, keineBesetzung, PLATZ_LAGEN, type Besetzung } from './saal'
import type {
  Absence,
  ConfirmationMap,
  FsInstance,
  MeetingKey,
  MeetingTimes,
  PersoenlichLog,
  Person,
  SentLog,
  Service,
  SlotAssignment,
  Week,
} from './types'

/**
 * So viele Wochen schaut die Karte voraus — die laufende Kalenderwoche und drei
 * danach.
 *
 * Weiter nicht, weil eine frisch importierte Woche ohnehin ganz offen ist: Acht
 * geladene Wochen ergäben acht Zeilen „35 offen", und die eine, um die es heute
 * geht, ginge darin unter.
 */
export const WOCHEN_VORAUS = 4

/**
 * Reichen die Programme weniger als so viele Tage voraus, erinnert die Karte an
 * den Import.
 *
 * Der Import holt eine Woche je Knopfdruck und läuft nicht von selbst. Wie weit
 * die Programme reichen, stand bisher nur im Import-Panel — also dort, wo man
 * nur hingeht, wenn man ohnehin importieren will. Drei Wochen lassen Zeit, eine
 * Woche zu planen und zu senden, bevor sie beginnt.
 */
export const VORRAT_TAGE = 21

/** Stand der Treffpunkte einer Woche — beim Predigtdienst gezählt, nie bei den Zusammenkünften. */
export interface TreffpunktStand {
  /** Mögliche Konflikte und abgesagte Leitungen an Treffpunkten, die noch anstehen — was der Plan rot zeigt. */
  probleme: number
  /** Anstehende Treffpunkte ohne Leiter. */
  offen: number
  /** Leitungen, die noch niemandem mitgeteilt sind. */
  nichtGesendet: number
}

/** Stand einer Woche: ihre Zusammenkünfte und, getrennt, ihre Treffpunkte. */
export interface Wochenstand {
  /** Index in `weeks`. */
  wi: number
  /** Die Zusammenkunft, bei der Planen öffnet — dort, wo das Erste zu tun ist (`zielReiter`). */
  tab: MeetingKey
  /** Die Lagen der Plätze aller anstehenden Zusammenkünfte — der Balken auf Start. */
  besetzung: Besetzung
  /**
   * Plätze der Zusammenkünfte, die zu klären sind: im Konflikt oder abgesagt.
   * Es sind dieselben, die der Saal rot zeigt und die Zusagen der Woche unter
   * „Zu klären" nennen.
   */
  zuKlaeren: number
  /**
   * Plätze, die offen bleiben **müssen**, weil an dem Tag zu wenige Leute da
   * sind.
   *
   * **Kein Teil von `offen`.** Gerechnet wird gegen alle Plätze, besetzte
   * eingeschlossen: Melden sich zwei Eingeteilte nachträglich abwesend, ist
   * nichts offen, und trotzdem fehlen Leute.
   */
  nichtBesetzbar: number
  /** Offene Plätze der Zusammenkünfte — was der Balken offen zeigt. */
  offen: number
  /** Plätze der Zusammenkünfte, die noch niemandem mitgeteilt sind — ohne Vergangenes. */
  nichtGesendet: number
  /** Die Treffpunkte derselben Woche. */
  treffpunkte: TreffpunktStand
}

/**
 * **Was bei den Zusammenkünften als Problem zählt:** die Plätze unter „Zu
 * klären" und die, die niemand besetzen kann. Eine Stelle für die Karte auf
 * Start, die Wochen und die Wahl unter „Planung" — sie sagen dasselbe Wort.
 */
export const problemeDerWoche = (s: Pick<Wochenstand, 'zuKlaeren' | 'nichtBesetzbar'>): number =>
  s.zuKlaeren + s.nichtBesetzbar

/** Ist bei den Zusammenkünften dieser Woche etwas zu tun? */
export const zusammenkuenfteZuTun = (s: Wochenstand): boolean => problemeDerWoche(s) + s.offen + s.nichtGesendet > 0

/** Und bei Treffpunkten? */
export const treffpunkteZuTun = (s: TreffpunktStand): boolean => s.probleme + s.offen + s.nichtGesendet > 0

export interface Planungsstand {
  /** Nur Wochen, in denen bei den Zusammenkünften etwas zu tun ist — in Kalenderfolge. */
  wochen: Wochenstand[]
  /**
   * Die Treffpunkte aller angesehenen Wochen zusammen — eine Zeile auf Start —
   * und die erste Woche, in der dort etwas zu tun ist (`null`: nirgends).
   */
  treffpunkte: TreffpunktStand & { wi: number | null }
  /** Reichen die Programme nicht mehr weit genug? Auch, wenn gar keine da sind. */
  vorratKnapp: boolean
  /**
   * Welche Tage die Karte angesehen hat: vom Montag der ersten bis zum Sonntag
   * der letzten Woche, als Kalendertage (`kalendertagMs`).
   *
   * Damit sagt die eingeklappte Karte, **wofür** „Alles zugeteilt" gilt. Ohne
   * diesen Zeitraum behauptete sie mehr, als gerechnet wurde: Vier fertige
   * Wochen und dahinter vier leere lasen sich wie „nichts mehr zu tun". `null`,
   * wenn keine Woche ansteht oder eine davon kein Datum trägt.
   */
  zeitraum: { vonMs: number; bisMs: number } | null
}

/** Woraus gerechnet wird — die Teile des Zustands, ohne ihn selbst zu kennen. */
export interface PlanungsQuellen {
  weeks: Week[]
  fsWeeks: FsInstance[][]
  persons: Person[]
  services: Service[]
  absences: readonly Absence[]
  /** Abwesenheiten je Zusammenkunft (`useAbwesend`). */
  abwesend: AbsenceSet
  confirmations: ConfirmationMap
  /** Wem der Planer persönlich Bescheid gegeben hat — wie im Saal des Plans (`besetzung`). */
  persoenlich: PersoenlichLog
  sentLog: SentLog
  /** Regeltermine der Versammlung (Wochentag + Uhrzeit je Zusammenkunft). */
  zeiten: MeetingTimes
  /** Ende der spätesten geladenen Woche (`loadedUntilMs`). */
  geladenBisMs: number | null
  /**
   * Kann gerade gesendet werden? Offline nicht — dann blendet Planen den Knopf
   * aus (`sendeUmfang`), und die Karte verweist nicht auf einen Knopf, den es
   * dort nicht gibt.
   */
  sendenMoeglich: boolean
}

export function planungsstand(q: PlanungsQuellen, heute = new Date()): Planungsstand {
  const angesehen = horizont(q.weeks, heute)
  const wochen: Wochenstand[] = []
  const treffpunkte: Planungsstand['treffpunkte'] = { probleme: 0, offen: 0, nichtGesendet: 0, wi: null }
  for (const wi of angesehen) {
    const stand = wochenstand(q, wi, heute)
    if (zusammenkuenfteZuTun(stand)) wochen.push(stand)
    const fs = stand.treffpunkte
    treffpunkte.probleme += fs.probleme
    treffpunkte.offen += fs.offen
    treffpunkte.nichtGesendet += fs.nichtGesendet
    if (treffpunkte.wi === null && treffpunkteZuTun(fs)) treffpunkte.wi = wi
  }
  return {
    wochen,
    treffpunkte,
    vorratKnapp: vorratKnapp(q.weeks, q.geladenBisMs, heute),
    zeitraum: zeitraum(q.weeks, angesehen),
  }
}

/**
 * Welche Wochen die Karte ansieht — ab der Kalenderwoche, deren Sonntag noch
 * nicht vorbei ist.
 *
 * Nicht ab der nächsten **Zusammenkunft**: Die überspringt Wochen, in denen
 * alles entfällt (Kongress, T30) — deren Treffpunkte finden aber statt, und ein
 * fehlender Leiter am Mittwoch bliebe unsichtbar. Was in der laufenden Woche
 * schon vorbei ist, fällt ohnehin einzeln heraus (`wochenstand`).
 *
 * Begrenzt zweifach: auf `WOCHEN_VORAUS` Zeilen **und** auf ebenso viele
 * Kalenderwochen. Der Bestand hat Lücken (T66 — eine fehlende Woche verschiebt
 * nichts); ohne die zweite Grenze reichten „vier Wochen" über eine Lücke hinweg
 * bis in den übernächsten Monat.
 */
function horizont(weeks: readonly Week[], heute: Date): number[] {
  const heuteMs = kalendertagMs(heute)
  const ab = weeks.findIndex((w) => {
    const sonntag = weekEndMs(w.start)
    return sonntag !== null && sonntag >= heuteMs
  })
  // Liegt keine Woche vor uns, ist alles vorbei: nichts mehr zu planen. Es
  // bleibt der Hinweis auf den Import.
  if (ab === -1) return []

  const grenzeMs = heuteMs + WOCHEN_VORAUS * 7 * 864e5
  const out: number[] = []
  for (let wi = ab; wi < weeks.length && out.length < WOCHEN_VORAUS; wi++) {
    const start = weeks[wi]?.start
    if (start && Date.parse(start) >= grenzeMs) break
    out.push(wi)
  }
  return out
}

/**
 * Der Stand **einer** Woche — für die Karte, wo etwas zu tun ist, und für die
 * Übersicht aller Wochen beim Planen (`wochenKarten`), dort für jede.
 */
export function wochenstand(q: Omit<PlanungsQuellen, 'geladenBisMs'>, wi: number, heute: Date): Wochenstand {
  const week = q.weeks[wi]
  if (!week) {
    return {
      wi,
      tab: 'mid',
      besetzung: keineBesetzung(),
      zuKlaeren: 0,
      nichtBesetzbar: 0,
      offen: 0,
      nichtGesendet: 0,
      treffpunkte: { probleme: 0, offen: 0, nichtGesendet: 0 },
    }
  }
  const kennung = week.start

  // Zusammenkünfte, die noch anstehen: nicht entfallen, nicht vorbei.
  const tabs = MEETING_TABS.filter(
    (tab) => !istAusgefallen(week, tab) && !istVorbei(meetingDateMs(week, tab, q.zeiten), heute),
  )
  // Einmal je Woche gerechnet und nach Zusammenkunft verteilt — jeder Aufruf
  // baut die Personen-Tabellen neu auf.
  const alleKonflikte = weekConflicts(q.weeks, wi, q.persons, q.services, undefined, q.abwesend)
  const jeTab = tabs.map((tab) => {
    const von = machKonfliktVon(q.persons, alleKonflikte.filter((c) => c.tab === tab))
    const imKonflikt = (slot: SlotAssignment, platz: string): boolean => von(slot, platz) !== undefined
    const b = besetzung(week[tab], q.services, q.confirmations, q.persoenlich, kennung, tab, null, imKonflikt)
    return {
      tab,
      besetzung: b,
      zuKlaeren: b.problem,
      nichtBesetzbar: offenTrotzAllem(engpaesse(week[tab], q.services, q.persons, q.abwesend, wi, tab)),
      offen: b.offen,
    }
  })
  const besetzungDerWoche = keineBesetzung()
  for (const s of jeTab) for (const lage of PLATZ_LAGEN) besetzungDerWoche[lage] += s.besetzung[lage]

  // Treffpunkte haben ihren eigenen Wochentag — vorbei ist jeder für sich.
  const fsAnstehend = (wd: number): boolean => !fsTagVorbei(kennung, wd, heute)
  const fsKonflikte = fsWeekConflicts(q.fsWeeks, wi, q.persons, q.absences, kennung).filter(
    (c) => c.wd === undefined || fsAnstehend(c.wd),
  )
  // Eine Absage zeigt der Plan rot wie einen Konflikt. Wer schon in einem steht,
  // zählt nicht doppelt.
  const imKonflikt = fsKonfliktVon(fsKonflikte)
  const fsAbgesagt = (q.fsWeeks[wi] ?? []).filter(
    (inst) =>
      fsAnstehend(inst.wd) &&
      fsLeiterZuteilung(inst) !== undefined &&
      zusageStatus(q.confirmations, fsTaskKey(kennung, inst.id)) === 'verhindert' &&
      !imKonflikt(inst),
  ).length
  const fsOffen = (q.fsWeeks[wi] ?? []).filter((inst) => !inst.leader && fsAnstehend(inst.wd)).length

  // Vergangenes lässt die Vorschau selbst weg — dieselbe Menge wie am Knopf,
  // nach Bereich getrennt wie der Knopf.
  const ungesendet = q.sendenMoeglich
    ? offeneMeldungen(week, q.fsWeeks[wi], q.services, q.confirmations, q.sentLog, q.zeiten, heute)
    : []
  const ungesendetZusammenkuenfte = ungesendet.filter((m) => imVersandBereich(m.key, 'zusammenkuenfte'))

  const summe = (feld: 'zuKlaeren' | 'nichtBesetzbar' | 'offen'): number =>
    jeTab.reduce((n, s) => n + s[feld], 0)

  return {
    wi,
    tab: zielReiter(jeTab, ungesendetZusammenkuenfte),
    besetzung: besetzungDerWoche,
    zuKlaeren: summe('zuKlaeren'),
    nichtBesetzbar: summe('nichtBesetzbar'),
    offen: summe('offen'),
    nichtGesendet: ungesendetZusammenkuenfte.length,
    treffpunkte: {
      probleme: fsKonflikte.length + fsAbgesagt,
      offen: fsOffen,
      nichtGesendet: ungesendet.length - ungesendetZusammenkuenfte.length,
    },
  }
}

/**
 * **Bei welcher Zusammenkunft Planen für diese Woche öffnet** — dort, wo das
 * Erste zu tun ist: erst eine mit Problemen oder offenen Plätzen, dann eine
 * mit Ungesendetem, sonst die erste anstehende. Nie bei den Treffpunkten: Die
 * haben ihre eigene Zeile und ihren eigenen Bereich.
 */
function zielReiter(
  jeTab: ReadonlyArray<{ tab: MeetingKey; zuKlaeren: number; nichtBesetzbar: number; offen: number }>,
  ungesendet: readonly OffeneMeldung[],
): MeetingKey {
  const mitSorgen = jeTab.find((s) => s.zuKlaeren + s.nichtBesetzbar + s.offen > 0)
  if (mitSorgen) return mitSorgen.tab
  const zuSenden = jeTab.find((s) => ungesendet.some((m) => taskKeyWeek(m.key)?.tab === s.tab))
  return zuSenden?.tab ?? jeTab[0]?.tab ?? 'mid'
}

/**
 * Programme reichen weniger als `VORRAT_TAGE` voraus — oder es sind gar keine
 * geladen.
 *
 * Ohne Kalenderdaten (`geladenBisMs` null bei vorhandenen Wochen: Demo,
 * Vorlagen) lässt sich nichts sagen, und es wird auch nichts behauptet.
 */
function vorratKnapp(weeks: readonly Week[], geladenBisMs: number | null, heute: Date): boolean {
  if (weeks.length === 0) return true
  if (geladenBisMs === null) return false
  return geladenBisMs - kalendertagMs(heute) < VORRAT_TAGE * 864e5
}

/** Montag der ersten bis Sonntag der letzten angesehenen Woche — oder null. */
function zeitraum(weeks: readonly Week[], angesehen: readonly number[]): Planungsstand['zeitraum'] {
  const erste = angesehen[0]
  const letzte = angesehen[angesehen.length - 1]
  if (erste === undefined || letzte === undefined) return null
  const von = weeks[erste]?.start
  const bisMs = weekEndMs(weeks[letzte]?.start)
  if (!von || bisMs === null || angesehen.some((wi) => !weeks[wi]?.start)) return null
  const vonMs = Date.parse(von)
  return Number.isNaN(vonMs) ? null : { vonMs, bisMs }
}
