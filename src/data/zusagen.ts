/**
 * **Die Zusagen einer Woche** (T121, Phase 5g, Entwürfe `GRueckmeldungen` und
 * `GDesktopZusagen`) — reine Logik.
 *
 * Nach „Plan senden" will der Planer wissen, wo die Woche steht: Was ist zu
 * klären (abgesagt, abwesend, doppelt eingeteilt), wer hat noch nicht
 * zugesagt, wer schon. Jeder Platz steht dabei in **derselben Lage wie im
 * Plan** (`lageVon`): rot, blass, voll. Eine eigene Einteilung hier nennte über
 * kurz oder lang einen Platz „zugesagt", den der Plan rot zeigt. Einzige
 * Ausnahme: Wer ohne Konto als „weiß Bescheid" abgehakt ist, steht im Plan
 * voll (`zusageMitBescheid`, 31.10.2026), hier aber weiter in der Karte „Ohne
 * Konto" — dort wird der Haken gesetzt und zurückgenommen.
 *
 * Gezählt werden die Plätze, die etwas zu bestätigen haben — dieselbe
 * Aufzählung wie bei den eigenen Aufgaben und bei „Plan senden"
 * (`eachAssignedSlot`): keine Gastredner, keine Gruppen-Dienste, nichts aus
 * einer ausgefallenen Zusammenkunft. Was vorbei ist, fehlt: Danach zählt keine
 * Zusage mehr, und niemand wird mehr erinnert.
 */

import { dueKind, ERINNERUNG_STUNDE_UTC, type Rhythmus } from '../../supabase/functions/_shared/erinnerung.ts'
import { kalendertagMs, meetingDateMs } from './meeting-dates'
import { vergangeneZusammenkuenfte } from './plan-versand'
import { eachAssignedSlot, zusageStatus } from './planung/aufgaben'
import type { Conflict } from './planung/konflikte'
import { sentKey } from './planung/schluessel'
import { lageVon, type PlatzLage } from './saal'
import type {
  ConfirmationMap,
  MeetingKey,
  MeetingTimes,
  MyTask,
  NachrichtLog,
  PersoenlichLog,
  SentLog,
  Service,
  SlotAssignment,
  Week,
} from './types'

/** Ein besetzter Platz der Woche, so wie die Zusagen ihn zeigen. */
export interface ZusagePlatz {
  /** Aufgaben-Schlüssel — derselbe wie in `confirmations` und im Versand-Tagebuch. */
  key: string
  tab: MeetingKey
  slot: SlotAssignment
  /** Wie im Plan: Problem, wartet oder zugesagt. Offen ist ein besetzter Platz nie. */
  lage: Exclude<PlatzLage, 'offen'>
  /** Der Konflikt, in dem die Zuteilung steht — er nennt den Grund eines Problems. */
  konflikt?: Conflict
  /** Ein Hilfsdienst: Nach einer Absage sucht die App dort selbst Ersatz (`declineTask`). */
  hilfsdienst: boolean
  /** Wann die Nachricht hinausging (Versand-Tagebuch) — `null`: noch nicht gesendet. */
  gesendet: string | null
  /**
   * Gesendet, aber ohne Konto: Erreicht hat die Nachricht niemanden, der Planer
   * sagt es selbst — `bescheid` ist, wann er es abgehakt hat (`PersoenlichLog`),
   * `nachricht`, wann er dafür die fertige Nachricht geschickt hat
   * (`NachrichtLog`).
   */
  ohneKonto?: { bescheid: string | null; nachricht: string | null }
  /** Die Aufgabe, wie „Meine Aufgaben" sie zeigt — erst auf Abruf. */
  aufgabe: () => MyTask
}

/**
 * Jeder besetzte Platz beider Zusammenkünfte einer Woche, der etwas zu
 * bestätigen hat, mit seiner Lage. `konfliktVon` ist dieselbe Frage wie im
 * Plan (`machKonfliktVon` je Zusammenkunft), mit dem Schlüssel des Platzes;
 * `heute` sagt, was vorbei ist.
 */
export function zusagenDerWoche(args: {
  week: Week
  services: readonly Service[]
  confirmations: ConfirmationMap
  sentLog: SentLog
  persoenlich: PersoenlichLog
  nachrichten: NachrichtLog
  zeiten: MeetingTimes
  konfliktVon: (tab: MeetingKey, slot: SlotAssignment, key: string) => Conflict | undefined
  heute: Date
}): ZusagePlatz[] {
  const { week, services, confirmations, sentLog, persoenlich, nachrichten, zeiten, konfliktVon, heute } = args
  const vorbei = vergangeneZusammenkuenfte(week, zeiten, heute)
  const out: ZusagePlatz[] = []
  eachAssignedSlot([week], services, zeiten, (slot, key, aufgabe, { tab, platz }) => {
    if (vorbei.has(tab)) return
    const konflikt = konfliktVon(tab, slot, key)
    const lage = lageVon(slot, zusageStatus(confirmations, key), konflikt !== undefined)
    if (lage === 'offen') return
    const tagebuch = sentKey(key, slot.name)
    out.push({
      key,
      tab,
      slot,
      lage,
      ...(konflikt ? { konflikt } : {}),
      hilfsdienst: platz.art === 'helper',
      gesendet: sentLog[tagebuch] ?? null,
      ...(tagebuch in persoenlich
        ? { ohneKonto: { bescheid: persoenlich[tagebuch] ?? null, nachricht: nachrichten[tagebuch] ?? null } }
        : {}),
      aufgabe,
    })
  })
  return out
}

/** Was eine Person ohne Konto in dieser Woche hat — eine Zeile in „Noch nicht angemeldet", eine Nachricht. */
export interface PersonOhneKonto {
  name: string
  /** Fehlt, wo der Platz nur einen Namen trägt. */
  pid?: string
  plaetze: ZusagePlatz[]
  /** Wann die Nachricht über **alle** ihre Aufgaben hinausging — `null`: noch keine, oder seither kam eine Aufgabe dazu. */
  nachricht: string | null
}

/**
 * Die Plätze ohne Konto **je Person**, in der Folge ihrer ersten Aufgabe: Wer am
 * Dienstag und am Sonntag dran ist, bekommt eine Nachricht mit beidem.
 */
export function ohneKontoJePerson(plaetze: readonly ZusagePlatz[]): PersonOhneKonto[] {
  const out = new Map<string, PersonOhneKonto>()
  for (const p of plaetze) {
    const { name, pid } = p.slot
    const wer = pid ?? name
    const da = out.get(wer)
    if (da) da.plaetze.push(p)
    else out.set(wer, { name, ...(pid ? { pid } : {}), plaetze: [p], nachricht: null })
  }
  for (const person of out.values()) {
    const zeiten = person.plaetze.map((p) => p.ohneKonto?.nachricht ?? null)
    // Die letzte, falls sie auseinanderliegen: Erst seit da weiß die Person alles.
    person.nachricht = zeiten.includes(null) ? null : (zeiten.sort().at(-1) ?? null)
  }
  return [...out.values()]
}

/**
 * **Wann die nächste Erinnerung von selbst hinausgeht** — für die Plätze, die
 * auf eine Zusage warten: der erste Lauf von `send-reminders` (täglich um
 * `ERINNERUNG_STUNDE_UTC`), an dem einer ihrer Termine fällig ist. Fällig
 * heißt dasselbe wie dort (`dueKind`, beide aus `_shared/erinnerung.ts`).
 *
 * `termine` sind die Tage der Zusammenkünfte (`meetingDateMs`); zurück kommt
 * der Tag des Laufs in derselben Kodierung — `null`, wenn keiner mehr kommt.
 * Ist der Lauf heute schon vorbei, kommt der nächste frühestens morgen.
 */
export function naechsteErinnerung(termine: readonly number[], rhythmus: Rhythmus, jetzt: Date): number | null {
  const heute = kalendertagMs(jetzt)
  const ab = jetzt.getTime() < heute + ERINNERUNG_STUNDE_UTC * 36e5 ? heute : heute + 864e5
  const letzter = Math.max(...termine)
  for (let lauf = ab; lauf <= letzter; lauf += 864e5) {
    if (termine.some((termin) => dueKind(rhythmus, Math.round((termin - lauf) / 864e5)) !== null)) return lauf
  }
  return null
}

/** So viele Tage voraus blicken die Zusagen der Auswertung (T226). */
export const ZUSAGEN_TAGE = 7
/** Ab so vielen Absagen im Jahr fällt jemand auf (T226). */
export const VIELE_ABSAGEN_AB = 3

/** Eine Person, deren Zusagen die Auswertung nennt. */
export interface ZusageImBlick {
  pid: string
  /** Die Zuteilungen der nächsten Tage, die noch auf ihre Zusage warten — die früheste zuerst, mit ihrem Tag (`meetingDateMs`). */
  offen: { platz: ZusagePlatz; tag: number }[]
  /** Die Absagen im Jahr, wenn es `VIELE_ABSAGEN_AB` oder mehr sind — sonst 0. */
  absagen: number
}

/**
 * **Zusagen im Blick** (T226; im Entwurf erst „Wer braucht einen Anruf?",
 * Betreiber: „etwas weniger aggressives"): wer eine Zuteilung der nächsten
 * `ZUSAGEN_TAGE` Tage noch nicht bestätigt hat, und wer im Jahr
 * `VIELE_ABSAGEN_AB`-mal oder öfter abgesagt hat. Je Person eine Zeile, wer
 * noch zusagen muss zuerst.
 *
 * „Noch nicht bestätigt" heißt: gesendet und im Plan „wartet" (`lageVon`) — wo
 * die App nichts gesendet hat, konnte niemand zusagen, und ein Problem
 * (abgesagt, abwesend) steht in den Zusagen der Woche unter „zu klären". Ohne
 * Konto zählt nicht: Dort hakt der Planer „weiß Bescheid" ab, und „kein Konto"
 * als Grund hat der Betreiber gestrichen. `konfliktVon` ist dieselbe Frage wie
 * im Plan, je Woche.
 */
export function zusagenImBlick(args: {
  weeks: readonly Week[]
  services: readonly Service[]
  confirmations: ConfirmationMap
  sentLog: SentLog
  persoenlich: PersoenlichLog
  zeiten: MeetingTimes
  konfliktVon: (wi: number, tab: MeetingKey, slot: SlotAssignment, key: string) => Conflict | undefined
  heute: Date
  /** Die Absagen des Jahres je Person (`Grundlage.absagen`). */
  absagenJePerson: ReadonlyMap<string, number>
}): ZusageImBlick[] {
  const { weeks, zeiten, heute } = args
  const von = kalendertagMs(heute)
  const bis = von + ZUSAGEN_TAGE * 864e5
  const offen = new Map<string, ZusageImBlick['offen']>()
  weeks.forEach((week, wi) => {
    // Nur Wochen, die in die nächsten Tage reichen: Montag bis Sonntag (UTC-Mitternacht wie `meetingDateMs`).
    const montag = Date.parse(week.start)
    if (Number.isNaN(montag) || montag + 7 * 864e5 <= von || montag >= bis) return
    // Ohne Konto zählt hier nicht — die geschickten Nachrichten braucht es nicht.
    const plaetze = zusagenDerWoche({ ...args, nachrichten: {}, week, konfliktVon: (tab, slot, key) => args.konfliktVon(wi, tab, slot, key) })
    for (const platz of plaetze) {
      const tag = meetingDateMs(week, platz.tab, zeiten)
      if (platz.lage !== 'wartet' || platz.gesendet === null || platz.ohneKonto || !platz.slot.pid) continue
      if (tag === null || tag < von || tag >= bis) continue
      offen.set(platz.slot.pid, [...(offen.get(platz.slot.pid) ?? []), { platz, tag }])
    }
  })
  const pids = new Set([...offen.keys(), ...[...args.absagenJePerson].filter(([, n]) => n >= VIELE_ABSAGEN_AB).map(([pid]) => pid)])
  return [...pids]
    .map((pid) => {
      const n = args.absagenJePerson.get(pid) ?? 0
      return { pid, offen: (offen.get(pid) ?? []).sort((a, b) => a.tag - b.tag), absagen: n >= VIELE_ABSAGEN_AB ? n : 0 }
    })
    .sort(
      (a, b) =>
        Number(b.offen.length > 0) - Number(a.offen.length > 0) ||
        (a.offen[0]?.tag ?? 0) - (b.offen[0]?.tag ?? 0) ||
        b.absagen - a.absagen ||
        a.pid.localeCompare(b.pid),
    )
}
