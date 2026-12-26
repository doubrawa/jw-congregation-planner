import { useCallback, useMemo, useState } from 'react'
import { imVersandBereich, type VersandBereich } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { useApp, type AppState } from '../app/context'
import { loadAndHydrate } from '../app/hydrate'
import { ausstehendesSchreiben } from '../app/persist'
import { useDienste } from '../app/useDienste'
import { aktiveAnsicht } from '../data/ansicht'
import { fsInGruppe, fsTaskKey } from '../data/fs'
import { fromIso } from '../data/meeting-dates'
import { type OffeneWochenMeldung, offeneMeldungen, zuletztGesendet, zuletztGesendetFuer } from '../data/plan-versand'
import { sentKey } from '../data/planung/schluessel'
import { rechteVon, treffpunktGruppe } from '../data/rechte'
import type { Week } from '../data/types'
import type { Dict } from '../i18n/ui'
import { fill, useT } from '../i18n/useT'
import { type Erinnert, erinnerungSenden, type PlanVersand, sendPlan } from '../lib/daten/versand'
import { wocheGeschrieben } from '../lib/daten/wochen'

/**
 * **Der Versand eines Plans** — was die Sendeknöpfe teilen: der Aktionsleiste
 * und des Blatts „Plan senden" (T121); dazu „Jetzt erinnern" in den Zusagen
 * der Woche. Eigene Datei, weil es Hooks sind und keine Bausteine: Neben
 * Komponenten exportiert, hielten sie das schnelle Neuladen beim Entwickeln an.
 */

/** Der Aufruf, der sendet — mit der Kennung, zu der er gehört. */
export interface Versand {
  (kennung: string): Promise<PlanVersand | null>
}

/** Was ein Sendeknopf über seinen Versand weiß: ob er läuft, wen er nicht erreicht hat, und wie man sendet. */
export interface VersandStand {
  laeuft: boolean
  /** Namen ohne App-Konto aus dem letzten Versand dieser Kennung. */
  ohneKonto: string[]
  senden(): Promise<void>
}

/**
 * Senden — für die Woche und die Gruppe derselbe Weg: senden, das Ergebnis
 * melden, die Namen ohne Konto festhalten.
 *
 * Namen ohne App-Konto aus dem letzten Versand bleiben stehen — **mit der
 * Kennung, zu der sie gehören** (der Woche).
 * Sie stehen im Tagebuch wie alle anderen — sonst zeigte der Knopf für sie auf
 * ewig „noch nicht gesendet", obwohl niemand sie erreichen kann. Damit
 * verschwinden sie aber aus der Liste oben, und genau sie sind die, die der
 * Planer jetzt persönlich ansprechen muss. Also bleiben sie stehen, bis er die
 * Woche wechselt.
 *
 * Die Kennung gehört dazu, weil der Baustein beim Blättern **nicht** neu
 * aufgesetzt wird: Ohne sie standen die Namen aus Woche 37 unter Woche 38, wo
 * die Genannten gar nichts haben. Verglichen statt zurückgesetzt, weil ein
 * Effekt hier nur eine zweite Buchführung über dasselbe wäre. Ohne Kennung
 * (keine Woche geladen) gibt es nichts zu senden.
 */
export function useSenden(kennung: string | null, versand: Versand): VersandStand {
  const [laeuft, setLaeuft] = useState(false)
  const [ohneKontoStand, setOhneKonto] = useState<{ kennung: string; namen: string[] } | null>(null)
  const versandGemeldet = useVersandGemeldet()
  const senden = async (): Promise<void> => {
    if (kennung === null) return
    setLaeuft(true)
    await wocheDraussen(kennung)
    const res = await versand(kennung)
    setLaeuft(false)
    if (res) setOhneKonto({ kennung, namen: res.ohneKonto })
    versandGemeldet(res)
  }
  const ohneKonto = kennung !== null && ohneKontoStand?.kennung === kennung ? ohneKontoStand.namen : []
  return { laeuft, ohneKonto, senden }
}

/**
 * **Erst draußen, was hier eben geändert wurde** — bevor eine Function die
 * Woche aus der Datenbank liest. Sonst ging der Stand vor der letzten
 * Zuteilung hinaus, die noch unterwegs war, oder vor dem eben getippten Ort
 * eines Treffpunkts, der gebündelt wartete (bis zum 15.10.2026).
 */
async function wocheDraussen(woche: string): Promise<void> {
  ausstehendesSchreiben()
  await wocheGeschrieben(woche)
}

/**
 * Nach dem Druck: das Ergebnis melden und nachladen.
 *
 * Das Tagebuch steht jetzt anders da als vor dem Druck — ohne Nachladen zeigte
 * der Knopf weiter „12 noch nicht gesendet", obwohl sie draußen sind.
 */
function useVersandGemeldet(): (res: PlanVersand | null) => void {
  const { state, dispatch } = useApp()
  const { t } = useT()
  return (res) => {
    if (!res) {
      dispatch({ type: 'showToast', text: t.toastSpeicherFehler })
      return
    }
    // Erreicht wurde niemand, und doch war etwas zu sagen: Wer kein Konto hat,
    // muss es vom Planer hören — „nichts zu senden" wäre dort falsch.
    const niemand = res.ohneKonto.length === 0 ? t.toastPlanNichts : fill(t.planSendenOhneKonto, { namen: res.ohneKonto.join(' · ') })
    dispatch({ type: 'showToast', text: res.personen === 0 ? niemand : fill(t.toastPlanGesendet, { n: res.personen }) })
    if (state.userId) void loadAndHydrate(dispatch, state.userId, { silent: true })
  }
}

/**
 * Einen Bereich der Woche senden — der Knopf des Planers wie der der Gruppe.
 * Der Kalendertag geht mit: Die Function soll denselben Tag meinen wie die Zahl
 * am Knopf.
 */
export function useWocheSenden(week: Week | undefined, tag: string, bereich: VersandBereich): VersandStand {
  return useSenden(week?.start ?? null, (start) => sendPlan(start, tag, bereich))
}

/**
 * **Jetzt erinnern** (Zusagen der Woche, T121, Phase 5g): Wer von seinem Platz
 * der Woche schon weiß und noch nicht zugesagt hat, bekommt die Erinnerung
 * sofort. Was daraus wurde, sagt ein Hinweis — auch, dass heute schon erinnert
 * war. Nachzuladen gibt es nichts: Die Zusagen ändern sich davon nicht.
 *
 * In der Ansicht als andere Stufe geht nichts hinaus (`ansichtSperrtVersand`);
 * der Hinweis sagt es.
 */
export function useErinnern(week: Week, tag: string): { laeuft: boolean; erinnern(): Promise<void> } {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const [laeuft, setLaeuft] = useState(false)
  const erinnern = async (): Promise<void> => {
    if (aktiveAnsicht(state)) {
      dispatch({ type: 'showToast', text: t.ansichtKeinVersand })
      return
    }
    setLaeuft(true)
    await wocheDraussen(week.start)
    const res = await erinnerungSenden(week.start, tag)
    setLaeuft(false)
    dispatch({ type: 'showToast', text: erinnertMeldung(res, t) })
  }
  return { laeuft, erinnern }
}

/** Was „Jetzt erinnern" erreicht hat, als Hinweis. */
function erinnertMeldung(res: Erinnert | null, t: Dict): string {
  if (!res) return t.toastSpeicherFehler
  if (res.personen > 0) return fill(t.toastErinnert, { n: res.personen })
  return res.schonHeute > 0 ? t.toastSchonErinnert : t.toastNiemandZuErinnern
}

/**
 * **Wer trotz gesendetem Plan nichts weiß**: Plätze ohne App-Konto, für die
 * niemand „weiß Bescheid" abgehakt und niemand die fertige Nachricht
 * geschickt hat.
 */
export interface OhneBescheid {
  /** Wie viele Zuteilungen das sind. */
  plaetze: number
  /** Die Personen dazu, jede einmal. */
  namen: string[]
  /** Alle, die das Tagebuch in diesem Bereich als „ohne Konto" führt — auch die, die inzwischen Bescheid wissen. */
  gefuehrt: ReadonlySet<string>
}

/** `plaetze`: jeder besetzte Platz des Bereichs, der noch bevorsteht. */
function ohneBescheidVon(
  plaetze: readonly OffeneWochenMeldung[],
  { persoenlich, nachrichten, confirmations }: Pick<AppState, 'persoenlich' | 'nachrichten' | 'confirmations'>,
): OhneBescheid {
  const gefuehrt = plaetze.filter((p) => sentKey(p.key, p.name) in persoenlich)
  const offen = gefuehrt.filter((p) => {
    const zeile = sentKey(p.key, p.name)
    return !persoenlich[zeile] && !nachrichten[zeile] && !confirmations[p.key]
  })
  return {
    plaetze: offen.length,
    namen: [...new Set(offen.map((p) => p.name))],
    gefuehrt: new Set(gefuehrt.map((p) => p.name)),
  }
}

/**
 * **Was „Plan senden" für die gezeigte Woche noch zu tun hat**: die offenen
 * Meldungen und wann zuletzt gesendet wurde — für die Zahl an der
 * Aktionsleiste und das Blatt „Plan senden" derselbe Stand.
 *
 * `bereich`: Gezählt wird, was der Knopf sendet — die Zusammenkünfte oder die
 * Treffpunkte (`imVersandBereich`), nie beide.
 *
 * `gruppe`: Der Gruppenaufseher, der nicht zuteilt, sendet nur die Treffpunkte
 * seiner Gruppe — gezählt wird dieselbe Auswahl, die der Server trifft, und
 * „zuletzt gesendet" meint den jüngsten Versand an sie: Das Tagebuch führt
 * jeden Platz einzeln (`zuletztGesendetFuer`).
 *
 * `ohneBescheid` kommt aus dem Tagebuch, nicht aus dem letzten Versand: Es
 * gilt auch nach dem Neuladen und auf einem anderen Gerät.
 *
 * `tag` ist der Kalendertag, mit dem gezählt **und** gesendet wird
 * (`useKalendertag`): Vergangenes geht nicht mehr hinaus, und die Function
 * soll denselben Tag meinen wie die Zahl am Knopf — sonst ginge sie nach dem
 * Drücken nicht auf null.
 *
 * Gemerkt, weil beides teuer und der Anlass häufig ist: Wer das nutzt, hängt am
 * ganzen Zustand und rechnet damit bei **jedem** Dispatch neu — auch bei jedem
 * Tastenanschlag in einem Freitextfeld nebenan. `offeneMeldungen` läuft dabei
 * über alle gut 35 Plätze der Woche, `zuletztGesendet` über das gesamte
 * Tagebuch, das mit jedem Versand wächst.
 */
export function useOffeneMeldungen(
  tag: string,
  bereich: VersandBereich,
  gruppe: string | null = null,
): {
  week: Week | undefined
  offen: OffeneWochenMeldung[]
  zuletzt: string | null
  ohneBescheid: OhneBescheid
} {
  const { state } = useApp()
  // Das Blatt listet die Meldungen in dieser Folge — die Hilfsdienste darin alphabetisch.
  const dienste = useDienste()
  const week = state.weeks[state.week]
  const fsWeek = state.fsWeeks[state.week]
  // Beim Gruppenaufseher die Aufgaben seiner Treffpunkte, sonst die ganze Woche.
  const eigene = useMemo(
    () =>
      week && gruppe !== null
        ? new Set((fsWeek ?? []).filter((i) => fsInGruppe(i, gruppe)).map((i) => fsTaskKey(week.start, i.id)))
        : null,
    [week, fsWeek, gruppe],
  )
  // Die offenen Meldungen des Bereichs (beim Gruppenaufseher die seiner
  // Gruppe). Mit leerem Zusagen- und Versandstand gefragt, ist es jeder
  // bevorstehende Platz.
  const imBlick = useCallback(
    (confirmations: AppState['confirmations'], sentLog: AppState['sentLog']) =>
      week
        ? offeneMeldungen(week, fsWeek, dienste, confirmations, sentLog, state.congregation.times, fromIso(tag)).filter(
            (o) => imVersandBereich(o.key, bereich) && (!eigene || eigene.has(o.key)),
          )
        : [],
    [week, fsWeek, eigene, bereich, dienste, state.congregation.times, tag],
  )
  const offen = useMemo(() => imBlick(state.confirmations, state.sentLog), [imBlick, state.confirmations, state.sentLog])
  const ohneBescheid = useMemo(
    () =>
      ohneBescheidVon(imBlick({}, {}), {
        persoenlich: state.persoenlich,
        nachrichten: state.nachrichten,
        confirmations: state.confirmations,
      }),
    [imBlick, state.persoenlich, state.nachrichten, state.confirmations],
  )
  const zuletzt = useMemo(() => {
    if (!week) return null
    return eigene ? zuletztGesendetFuer(state.sentLog, eigene) : zuletztGesendet(state.sentLog, week.start, bereich)
  }, [state.sentLog, week, eigene, bereich])
  return { week, offen, zuletzt, ohneBescheid }
}

/**
 * **Darf hier die Woche gesendet werden?** Nur, wer zuteilt — Admin oder
 * Planer (4.10.2026): `send-plan` sendet für jeden anderen höchstens die
 * Treffpunkte seiner Gruppe (`sendeUmfang`). Ein Knopf, der die ganze Woche
 * verspricht, wäre dort falsch.
 *
 * Und nur auf frischem Stand: Nach einem gescheiterten Laden zeigt die App die
 * Momentaufnahme und lässt keine Änderungen zu (`staleAt`). Der Knopf liefe
 * daran vorbei — er ruft die Function unmittelbar auf, nicht über den Reducer —
 * und gäbe eine Woche frei, die der Planer so gar nicht vor sich hat.
 */
export function darfWocheSenden(state: AppState): boolean {
  return rechteVon(state).zuteilen && !state.staleAt
}

/**
 * **Was hier gesendet werden darf** (T121, Phase 5e): die ganze Woche
 * (`gruppe: null`) für den, der zuteilt (`darfWocheSenden`); die Treffpunkte
 * der eigenen Gruppe für den Gruppenaufseher, der nicht zuteilt (4.10.2026) —
 * mehr sendet `send-plan` für ihn ohnehin nicht. Sonst nichts: kein Recht,
 * nur die Momentaufnahme (`staleAt`) oder die Ansicht als andere Stufe
 * (`ansichtSperrtVersand`).
 */
export function sendeUmfang(state: AppState): { gruppe: string | null } | null {
  return aktiveAnsicht(state) ? null : umfangNachRechten(state)
}

/**
 * **Stünde hier der Knopf, gäbe es die Ansicht nicht?** In der Ansicht als
 * andere Stufe wird nicht gesendet: `send-plan` kennt nur das echte
 * Admin-Recht, und hinaus ginge mehr, als die Ansicht zeigt.
 */
export function ansichtSperrtVersand(state: AppState): boolean {
  return aktiveAnsicht(state) !== null && umfangNachRechten(state) !== null
}

function umfangNachRechten(state: AppState): { gruppe: string | null } | null {
  if (darfWocheSenden(state)) return { gruppe: null }
  const gruppe = treffpunktGruppe(rechteVon(state))
  return gruppe !== null && !state.staleAt ? { gruppe } : null
}
