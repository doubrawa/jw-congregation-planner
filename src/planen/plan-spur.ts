import type { SpurLage, SpurSchritt } from '../bausteine/Spur'
import { istAusgefallen, MEETING_TABS } from '../data/helpers'
import { offeneMeldungen, vergangeneZusammenkuenfte } from '../data/plan-versand'
import { besetztVon, besetzung, zusagenStand } from '../data/saal'
import type {
  ConfirmationMap,
  MeetingKey,
  MeetingTimes,
  PersoenlichLog,
  SentLog,
  Service,
  SlotAssignment,
  Week,
  WeitererPlan,
} from '../data/types'
import type { PlanStand } from '../data/weitere-plaene'
import type { Dict } from '../i18n/ui'
import { anteilText, fill } from '../i18n/useT'

/**
 * Die Zahlen hinter der Spur einer Woche — beim Planen, in den Wochen und in
 * den Zusagen dieselben: immer die anstehenden Zusammenkünfte der ganzen Woche,
 * nie ein einzelner Tag und nie die Treffpunkte.
 */
export interface WochenZahlen {
  /** Besetzte und alle Plätze — die Zahl am Balken auf Start. */
  besetzt: number
  gesamt: number
  /** Plätze, von denen noch niemand weiß — die Zahl am „Plan senden" der Zusammenkünfte. */
  zuSenden: number
  /**
   * Zugesagt — in der App oder vom Planer persönlich abgehakt —, ohne die
   * Plätze, die zu klären sind: Die Zusagen der Woche führen sie dort, nicht
   * unter „Zugesagt".
   */
  bestaetigt: number
  zuBestaetigen: number
}

/** Steht diese Zuteilung der Zusammenkunft in einem Konflikt? (`konflikteVon(…).betrifft`) */
export type KonfliktJeZusammenkunft = (tab: MeetingKey) => (slot: SlotAssignment, platz: string) => boolean

/**
 * Was die Zahlen der Spur aus dem Zustand brauchen. `persoenlich`: wem der
 * Planer ohne Konto Bescheid gegeben hat — der Haken zählt wie eine Zusage.
 */
type SpurQuellen = {
  services: Service[]
  confirmations: ConfirmationMap
  persoenlich: PersoenlichLog
  sentLog: SentLog
  zeiten: MeetingTimes
}

/** Besetzung und Zusagen **einer** Zusammenkunft — wie der Saal (`besetzung`) und `zusagenStand`. */
function zahlenDerZusammenkunft(
  week: Week,
  tab: MeetingKey,
  q: SpurQuellen,
  imKonflikt: (slot: SlotAssignment, platz: string) => boolean,
): Omit<WochenZahlen, 'zuSenden'> {
  const meeting = week[tab]
  const { besetzt, gesamt } = besetztVon(besetzung(meeting, q.services, q.confirmations, q.persoenlich, week.start, tab, null))
  const zusagen = zusagenStand(meeting, q.services, q.confirmations, q.persoenlich, week.start, tab, imKonflikt)
  return { besetzt, gesamt, bestaetigt: zusagen.bestaetigt, zuBestaetigen: zusagen.gesamt }
}

/** Die Zusammenkünfte einer Woche, die noch zählen: weder ausgefallen noch vorbei. */
function anstehende(week: Week, zeiten: MeetingTimes, heute: Date): MeetingKey[] {
  const vorbei = vergangeneZusammenkuenfte(week, zeiten, heute)
  return MEETING_TABS.filter((tab) => !istAusgefallen(week, tab) && !vorbei.has(tab))
}

/**
 * Die Zahlen einer Woche: beide Zusammenkünfte zusammen, ohne die
 * ausgefallenen und ohne die, die vorbei sind — wie die Zusagen der Woche
 * (`zusagenDerWoche`). Was noch hinaus muss, zählt wie der Knopf „Plan senden"
 * der Zusammenkünfte (`offeneMeldungen` ohne Treffpunkte).
 */
export function zahlenDerWoche(week: Week, q: SpurQuellen, heute: Date, imKonflikt: KonfliktJeZusammenkunft): WochenZahlen {
  const summe = { besetzt: 0, gesamt: 0, bestaetigt: 0, zuBestaetigen: 0 }
  for (const tab of anstehende(week, q.zeiten, heute)) {
    const z = zahlenDerZusammenkunft(week, tab, q, imKonflikt(tab))
    summe.besetzt += z.besetzt
    summe.gesamt += z.gesamt
    summe.bestaetigt += z.bestaetigt
    summe.zuBestaetigen += z.zuBestaetigen
  }
  const zuSenden = offeneMeldungen(week, undefined, q.services, q.confirmations, q.sentLog, q.zeiten, heute).length
  return { ...summe, zuSenden }
}

/** Wohin ein Tipp auf einen Schritt der Spur führt — wo es einen Weg gibt. */
export type SpurZiele = Partial<Record<'zuteilen' | 'zusagen', () => void>>

/**
 * **Wie weit die Woche ist** (Baustein `GSpur`): Zuteilen, Senden, Zusagen.
 * Der laufende Schritt ist der erste, der nicht fertig ist — erst werden die
 * Plätze besetzt, dann geht der Plan hinaus, dann kommen die Zusagen. Zahlen
 * stehen als „a/b" oder „Zu senden: n", mit demselben Wort wie die Chips auf
 * Start: So stimmt die Form in jeder Sprache. `ziele` macht Schritte zu Wegen:
 * vom Plan zu den Zusagen der Woche und zurück.
 */
export function spurDerWoche(
  z: WochenZahlen,
  t: Pick<Dict, 'spurZuteilen' | 'spurSenden' | 'spurZusagen' | 'lageSenden'>,
  ziele: SpurZiele = {},
): SpurSchritt[] {
  const alleBesetzt = z.besetzt >= z.gesamt
  const zuteilen: SpurLage = alleBesetzt ? 'voll' : 'jetzt'
  const senden: SpurLage = z.zuSenden > 0 ? (alleBesetzt ? 'jetzt' : 'teil') : z.besetzt > 0 ? 'voll' : 'leer'
  const zusagenFertig = z.zuBestaetigen > 0 && z.bestaetigt >= z.zuBestaetigen
  const zusagen: SpurLage = zusagenFertig
    ? 'voll'
    : zuteilen === 'voll' && senden === 'voll'
      ? 'jetzt'
      : z.bestaetigt > 0
        ? 'teil'
        : 'leer'
  return [
    { name: t.spurZuteilen, wert: anteilText(z.besetzt, z.gesamt), lage: zuteilen, ziel: ziele.zuteilen },
    { name: t.spurSenden, wert: z.zuSenden > 0 ? fill(t.lageSenden, { n: z.zuSenden }) : undefined, lage: senden },
    {
      name: t.spurZusagen,
      wert: z.zuBestaetigen > 0 ? anteilText(z.bestaetigt, z.zuBestaetigen) : undefined,
      lage: zusagen,
      ziel: ziele.zusagen,
    },
  ]
}

/**
 * **Wo ein Weiterer Plan steht** (T121, Entwurf `GPlaenePlanen`): Entwurf,
 * veröffentlicht, abgeschlossen. Ein Plan, der als Entwurf ablief, war nie
 * veröffentlicht — sein mittlerer Schritt bleibt leer.
 */
export function spurDesPlans(
  plan: Pick<WeitererPlan, 'entwurf'>,
  stand: PlanStand,
  t: Pick<Dict, 'wpEntwurf' | 'spurVeroeffentlicht' | 'spurAbgeschlossen'>,
): SpurSchritt[] {
  const [entwurf, veroeffentlicht, abgeschlossen]: [SpurLage, SpurLage, SpurLage] =
    stand === 'entwurf'
      ? ['jetzt', 'leer', 'leer']
      : stand === 'aktuell'
        ? ['voll', 'jetzt', 'leer']
        : ['voll', plan.entwurf ? 'leer' : 'voll', 'voll']
  return [
    { name: t.wpEntwurf, lage: entwurf },
    { name: t.spurVeroeffentlicht, lage: veroeffentlicht },
    { name: t.spurAbgeschlossen, lage: abgeschlossen },
  ]
}
