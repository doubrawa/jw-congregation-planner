/**
 * Was mehrere Teile des Reducers brauchen: Toasts, Mitteilungen, was nach
 * „Automatisch" bleibt, das Abräumen von Zusagen, das Freigeben künftiger
 * Plätze, die Kennungen der Wochen und der Sprung zur nächsten Zusammenkunft.
 * Keine Aktionen.
 */

import { plaetzeFreigeben } from '../../data/freiwerden'
import { naechsteZusammenkunft } from '../../data/meeting-dates'
import { sichtbareNotizen } from '../../data/planer-notizen'
import { autoErgebnis } from '../../data/planung/auto-ergebnis'
import type { AutoGesetzt } from '../../data/planung/auto-zurueck'
import { dict, type Dict } from '../../i18n/ui'
import { fill } from '../../i18n/useT'
import type { ConfirmationMap, MeetingTab, Notification, NotificationType } from '../../data/types'
import type { AppAction, AppState } from '../context'

/** Nächster Toast (id erzwingt Timer-/Animations-Neustart bei gleichem Text). */
export function nextToast(state: AppState, text: string): AppState['toast'] {
  return { id: (state.toast?.id ?? 0) + 1, text }
}

/** Toast aus einem übersetzten UI-Schlüssel (Reducer kennt state.lang). */
export function toastKey(
  state: AppState,
  key: keyof Dict,
  params?: Record<string, string | number>,
): AppState['toast'] {
  return nextToast(state, fill(dict(state.lang)[key], params ?? {}))
}

/**
 * Die Meldung mit dem Knopf „Rückgängig", der `aktion` schickt — nach dem
 * Bestätigen und nach dem automatischen Zuteilen. Ein Fehltipp ließe sich dort
 * sonst nur auf Umwegen zurückholen.
 */
export function mitRueckgaengig(state: AppState, toast: AppState['toast'], aktion: AppAction): AppState['toast'] {
  return toast && { ...toast, handlung: { text: dict(state.lang).rueckgaengig, aktion } }
}

/**
 * Was „Automatisch" zurücklässt — bei den Zusammenkünften wie bei den
 * Treffpunkten: die Meldung, deren „Rückgängig" genau die besetzten Plätze
 * zurücknimmt, und was der Planer danach ansehen sollte (`autoErgebnis`): die
 * Plätze in `offen`, für die sich niemand fand, und die Eingeteilten mit
 * Planer-Notiz.
 *
 * Hat es nichts besetzt, gibt es nichts zurückzunehmen. Dann sagt die Meldung
 * nur, wenn schon alles besetzt war — sonst sagt es das Blatt, mit den Gründen.
 *
 * Gibt die Teile zurück, der Reducer-Fall setzt sie selbst — so lesen die
 * Quelltext-Wachen weiter ab, was ein Fall schreibt.
 */
export function nachAutomatik(
  state: AppState,
  gesetzt: readonly AutoGesetzt[],
  offen: readonly string[],
): Pick<AppState, 'toast' | 'autoErgebnis'> {
  const nichtsZuTun = offen.length > 0 ? null : toastKey(state, 'toastKeineOffen')
  return {
    toast:
      gesetzt.length > 0
        ? mitRueckgaengig(state, toastKey(state, 'toastAutoN', { n: gesetzt.length }), { type: 'autoZurueck', gesetzt })
        : nichtsZuTun,
    autoErgebnis: autoErgebnis(state.weeks[state.week]?.start ?? '', gesetzt, offen, sichtbareNotizen(state)),
  }
}

export function makeNotif(
  type: NotificationType,
  title: string,
  text: string,
  taskId?: string,
): Notification {
  // `local`: hier entstanden, also noch zu verteilen (siehe persist.ts).
  return { id: crypto.randomUUID(), type, title, text, at: new Date().toISOString(), read: false, taskId, local: true }
}

/** Neue Mitteilung vorne anfügen. */
export function pushNotif(
  notifs: Notification[],
  type: NotificationType,
  title: string,
  text: string,
): Notification[] {
  return [makeNotif(type, title, text), ...notifs]
}

/*
 * **Ein Zuteilungsklick schreibt keine Mitteilung an die Planer**, aus zwei
 * Gründen. Erstens ginge sie an den Falschen: Die eingeteilte Person erführe
 * nichts, der Planer bekäme die Meldung über seine eigene Handlung, die er als
 * Toast gerade quittiert hat. Zweitens wäre es zu viel — eine Woche hat gut 35
 * Plätze, von Hand geteilt also 35 Zeilen in der Glocke jedes Planers; das
 * Ladefenster von 50 wäre nach anderthalb Wochen voll und verdrängte alles
 * andere, die eigenen Erinnerungen eingeschlossen.
 *
 * Bescheid gibt „Plan senden" (`PlanSendenBlatt` → Edge Function
 * `send-plan`): eine Nachricht je **eingeteilter Person**, wenn der Plan steht.
 * Was der Planer über den Stand seiner Woche wissen muss, steht ohnehin im
 * Planen-Screen — Konflikte, offene Plätze, Engpässe und die Lage jedes
 * besetzten Platzes. Dafür braucht es keine Nachricht.
 */

/** Eine Map ohne diese Schlüssel — dieselbe, wenn keiner davon darin steht. */
export function ohneEintraege<T>(map: Record<string, T>, keys: readonly string[]): Record<string, T> {
  if (keys.every((k) => !(k in map))) return map
  const next = { ...map }
  for (const k of keys) delete next[k]
  return next
}

/** Bestätigungs-Status der angegebenen Slots aus der Map entfernen. */
export function dropConfirmations(map: ConfirmationMap, keys: string[]): ConfirmationMap {
  return ohneEintraege(map, keys)
}

/**
 * **Künftige Plätze einer Person freigeben** (T181, T182) — die Plätze `keys`,
 * an denen sie noch steht (`plaetzeFreigeben`), samt ihren Zusagen, wie beim
 * Entfernen im Blatt. `frei` zählt, was wirklich frei wurde; ohne die Person
 * oder ohne einen solchen Platz bleiben die drei Teile dieselben.
 *
 * Für zwei Wege: `plaetzeFreigeben` (gemeldet wird es wie jedes Umteilen) und
 * `removePerson` (gemeldet wird nichts, `OHNE_ENTZUG`). Zurück kommen die
 * Teile, nicht ein ganzer Zustand: Der Fall im Reducer setzt sie sichtbar —
 * daran lesen die Wachen ab, was eine Aktion schreibt (`readonly.test.ts`).
 */
export function mitFreienPlaetzen(
  state: AppState,
  personId: string,
  keys: readonly string[],
): Pick<AppState, 'weeks' | 'fsWeeks' | 'confirmations'> & { frei: number } {
  const unveraendert = { weeks: state.weeks, fsWeeks: state.fsWeeks, confirmations: state.confirmations, frei: 0 }
  const person = state.persons.find((p) => p.id === personId)
  if (!person || keys.length === 0) return unveraendert
  const { weeks, fsWeeks, frei } = plaetzeFreigeben(state, person, new Set(keys))
  if (frei.length === 0) return unveraendert
  return { weeks, fsWeeks, confirmations: dropConfirmations(state.confirmations, frei), frei: frei.length }
}

/**
 * Die Kennungen der geladenen Wochen (ihre Montage) — die Treffpunkt-
 * Wochen liegen parallel dazu und werden darüber materialisiert.
 */
export function wochenKennungen(state: Pick<AppState, 'weeks'>): string[] {
  return state.weeks.map((w) => w.start)
}

/**
 * Die Reiter, von denen ein stilles Nachladen auf die nächste Zusammenkunft
 * springen darf: die beiden Zusammenkünfte und ihr Bearbeiten. Alle übrigen —
 * Treffpunkte, Weitere Pläne — bleiben stehen.
 *
 * **Positiv aufgezählt.** Ein neuer Reiter ist von selbst geschützt; wer ihn
 * springen lassen will, muss es hier sagen. In einer Gegenliste müsste sich
 * jeder neue Reiter selbst eintragen.
 */
const NACHLADEN_DARF_SPRINGEN: ReadonlySet<MeetingTab> = new Set<MeetingTab>(['mid', 'we', 'edit'])

/**
 * Woche und Reiter auf die nächste Zusammenkunft setzen — es sei denn,
 * der Nutzer hat in dieser Sitzung schon selbst gewählt.
 *
 * Gibt es keine nächste (keine Wochen geladen, alle Termine vorbei), bleibt
 * alles stehen: eine Ansicht auf gut Glück zu verschieben wäre schlechter als
 * die, auf der man ist.
 *
 * Die Treffpunkte bleiben unangetastet: Wer im Predigtdienst ist, meint ihn und
 * keine Zusammenkunft. Das Menü führt ohne eigene Wahl dorthin; sonst würfe
 * das Nachladen (etwa nach „Plan senden") mitten in der Arbeit in die
 * Zusammenkünfte. Ebenso die Weiteren Pläne, zu denen das Menü ohne Wahl
 * führt.
 */
export function zurNaechstenZusammenkunft(state: AppState): AppState {
  if (state.terminGewaehlt || !NACHLADEN_DARF_SPRINGEN.has(state.tab)) return state
  const naechste = naechsteZusammenkunft(state.weeks, state.congregation.times)
  return naechste ? { ...state, week: naechste.wi, tab: naechste.tab } : state
}
