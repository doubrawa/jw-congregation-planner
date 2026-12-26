/**
 * Lädt die Versammlungsdaten des eingeloggten Nutzers aus Supabase und spielt
 * sie in den State (Hydration). Getrennt vom Provider, damit auch der
 * Erstbefüllungs-Flow (AppShell) sie aufrufen kann.
 *
 * Jeder erfolgreiche Ladevorgang legt zusätzlich eine Momentaufnahme ab
 * (lib/snapshot.ts). Scheitert das Laden (typischerweise ohne Netz), wird sie
 * zurückgespielt: die App zeigt den letzten Stand mit Zeitangabe und lässt
 * keine Änderungen zu (staleAt), statt eine Fehlerseite zu zeigen.
 */

import type { Dispatch } from 'react'
import { performLogout } from '../lib/abmelden'
import { loadCongregationData, type LoadResult } from '../lib/daten/laden'
import { schreibenAbwarten, schreibStand } from '../lib/schreiben-unterwegs'
import { clearSnapshot, readSnapshot, saveSnapshot } from '../lib/snapshot'
import type { AppAction, HydratePayload } from './context'
import { ausstehendesSchreiben } from './persist'
import { aktuelleSitzung } from './sitzung'

/** Wie `loadAndHydrate` lädt. */
export interface LadeOptionen {
  /**
   * Still laden: kein Startbild, und scheitert es, bleibt stehen, was steht.
   *
   * **Als Frage** stellt das Laden sie zweimal (19.10.2026): vorher, ob das
   * Startbild kommt, und mit der Antwort, wie sie eingespielt wird.
   * Dazwischen kann der Provider den letzten Stand gezeigt haben, weil die
   * Antwort auf sich warten ließ (Offline-Start, `store.tsx`). Dann kommen
   * die Daten still darüber. Sonst legten sie das Blatt beim Öffnen noch
   * einmal vor, und scheiterte das Laden, spielte es den letzten Stand ein
   * zweites Mal ein, mitten in die Ansicht, in der man schon war.
   */
  silent?: boolean | (() => boolean)
  /**
   * Scheitert ein stilles Laden, sagt es nichts — für das Nachladen, um das
   * niemand gebeten hat (`useNachladenBeiRueckkehr`). „Daten konnten nicht
   * geladen werden" nach jeder Rückkehr in ein Funkloch erklärte nichts, und
   * die nächste Rückkehr versucht es ohnehin wieder.
   */
  ohneHinweis?: boolean
}

/** Wann das letzte Laden begann (ms seit 1970) — 0, solange keines lief. */
let letztesLaden = 0

/**
 * **Wann das letzte Laden begann** — für das Nachladen bei der Rückkehr
 * (`useNachladenBeiRueckkehr`): Es lädt erst wieder, wenn das ein paar Minuten
 * her ist. Gezählt wird der Beginn, nicht der Erfolg: Ein Laden, das noch
 * läuft, zählt mit, und ein gescheitertes versucht die App nicht bei jedem
 * Zurückwechseln gleich wieder.
 */
export function letztesLadenBegann(): number {
  return letztesLaden
}

export async function loadAndHydrate(
  dispatch: Dispatch<AppAction>,
  userId: string,
  { silent = false, ohneHinweis = false }: LadeOptionen = {},
): Promise<void> {
  letztesLaden = Date.now()
  // Einmal festgehalten, für beide Durchläufe unten: Der zweite gehört zur
  // selben Sitzung wie der erste, auch wenn dazwischen abgemeldet wurde.
  const meine = aktuelleSitzung()
  // Erst hinaus, was gebündelt wartet: `hydrate` verwirft, was dann noch
  // wartet — es beruht auf dem Stand, der gleich ersetzt wird (`persist.ts`).
  // Ohne das ginge eine eben getippte Änderung verloren, nur weil gerade
  // nachgeladen wird, nach „Plan senden" etwa oder einem Push-Klick.
  ausstehendesSchreiben()
  const still = typeof silent === 'function' ? silent : (): boolean => silent
  // Stiller Refresh (z. B. nach einem Push-Klick): kein „lädt…"-Zwischenschritt,
  // die aktuelle Ansicht bleibt stehen, bis die frischen Daten da sind.
  if (!still()) dispatch({ type: 'setDataStatus', status: 'loading' })
  /*
   * **Ging während des Ladens etwas hinaus, wird noch einmal geladen** — still
   * und einmal, nicht im Kreis. Die Abfrage kann vor ihm gelesen haben, und
   * der eingespielte Stand zeigte die eben gegebene Zusage wieder offen.
   *
   * Erst eingespielt, dann nachgeholt — nicht das erste Ergebnis verworfen:
   * Das Laden setzt die Stände der Wochen schon beim Lesen (`staendeSetzen`,
   * T39). Zeigte der Bildschirm bis zum zweiten Laden den alten Inhalt,
   * schriebe eine Änderung darin ihn mit dem neuen Stand — lautlos über das,
   * was ein anderer inzwischen gespeichert hat.
   */
  if (await ladenUndEinspielen(dispatch, userId, meine, still, ohneHinweis)) {
    ausstehendesSchreiben()
    // Das zweite Laden ist eines mitten in der Sitzung — still, wie es heißt.
    await ladenUndEinspielen(dispatch, userId, meine, () => true, ohneHinweis)
  }
}

/**
 * Einmal laden und einspielen. `true`: Während des Ladens ging etwas hinaus,
 * das die Abfrage verpasst haben kann (`schreibStand`).
 *
 * `still`, gefragt, wenn die Antwort da ist: ein Nachladen mitten in der
 * Sitzung oder über dem letzten Stand. Es legt das Blatt beim Öffnen nicht
 * erneut vor, und scheitert es, bleibt der Bestand stehen — er ist frischer
 * als jede Momentaufnahme. Bis zum 16.10.2026 fiel auch ein stilles
 * Nachladen auf die Momentaufnahme zurück: Ein Netzaussetzer nach „Plan
 * senden" ersetzte den Bildschirm durch den älteren Stand und sperrte ihn; ohne
 * Momentaufnahme stand die ganze App auf der Fehlerseite.
 */
async function ladenUndEinspielen(
  dispatch: Dispatch<AppAction>,
  userId: string,
  meine: number,
  still: () => boolean,
  ohneHinweis: boolean,
): Promise<boolean> {
  // Was schon unterwegs ist — eben hinausgeschrieben oder vorher losgegangen —,
  // soll im geladenen Stand stehen. Bis zum 15.10.2026 wurde es nur losgeschickt,
  // und die Abfrage konnte es überholen.
  await schreibenAbwarten()
  const vorher = schreibStand()
  const res = await geladen(userId)
  // Inzwischen abgemeldet: Dieser Stand gehört niemandem mehr (`sitzung.ts`).
  if (meine !== aktuelleSitzung()) return false
  if (res.ok) {
    const payload: HydratePayload = {
      ...res.data,
      congregationId: res.congregationId,
      userId: res.userId,
      empty: res.empty,
    }
    saveSnapshot(payload)
    dispatch({ type: 'hydrate', payload, ...(still() ? { nachgeladen: true as const } : {}) })
    return schreibStand() !== vorher
  }

  // Mitgliedschaft ist weg → der alte Stand darf nicht weiterleben, und ohne
  // Versammlung gibt es nichts mehr zu zeigen (Betreiber, 21.10.2026): Das
  // Gerät meldet sich ab, die Anmeldung sagt, warum. Bis dahin blieb es
  // angemeldet und zeigte die Seite „Keine Versammlung".
  if (res.reason === 'no-membership') {
    clearSnapshot()
    performLogout(dispatch, { keineVersammlung: true })
    return false
  }

  // Mitten in der Sitzung: Der Bestand bleibt, ein Hinweis sagt es (siehe oben)
  // — außer bei einem Laden, um das niemand gebeten hat (`ohneHinweis`).
  if (still()) {
    if (!ohneHinweis) dispatch({ type: 'nachladenGescheitert' })
    return false
  }
  letztenStandZeigen(dispatch, userId)
  return false
}

/**
 * **Was während des Ladens getippt wurde und noch gebündelt wartet, geht hinaus,
 * bevor der geladene Stand gilt.** `hydrate` verwirft es sonst: Es beruht auf
 * dem alten Stand und nähme danach den neuen mit. Hier trägt es noch den, zu dem
 * es gehört; hat inzwischen ein anderer geschrieben, ist das ein Konflikt und
 * kein stilles Überschreiben. Der geladene Stand kennt es nicht — deshalb lädt
 * `loadAndHydrate` danach noch einmal (`schreibStand`).
 *
 * Höchstens dreimal: Wer dabei weitertippt, hält das Laden nicht endlos auf.
 */
async function getipptesHinaus(): Promise<void> {
  for (let runde = 0; runde < 3 && ausstehendesSchreiben(); runde++) await schreibenAbwarten()
}

/**
 * Laden — und was dabei wirft, als gescheitertes Laden. Ein unerwarteter Wurf
 * (ein Fehler beim Zusammensetzen der Daten, ein Netzfehler, den supabase-js
 * nicht in eine Antwort fasst) hielte sonst das Startbild für immer stehen,
 * statt den letzten Stand oder die Fehlerseite zu zeigen.
 */
async function geladen(userId: string): Promise<LoadResult> {
  try {
    return await loadCongregationData(userId, getipptesHinaus)
  } catch (err) {
    console.error('[laden]', err)
    return { ok: false, reason: 'error', message: err instanceof Error ? err.message : String(err) }
  }
}

/**
 * **Den letzten Stand zeigen, nur lesend**: die Momentaufnahme dieses Kontos,
 * sonst die Fehlerseite („Erneut versuchen", „Abmelden").
 *
 * Der Rückfall, wenn das Laden scheitert, und seit dem 19.10.2026 auch der
 * Offline-Start (`store.tsx`). Dort wäre ein Ladeversuch zwecklos: Nach über
 * einer Stunde wartet jede Abfrage, bis supabase-js das Token erneuert hat,
 * offline also 25 s. Und auch mit gültigem Token wiederholt PostgREST jede
 * Abfrage, die am Netz scheitert, dreimal — sieben Sekunden Startbild für
 * nichts.
 */
export function letztenStandZeigen(dispatch: Dispatch<AppAction>, userId: string, wie: StandOptionen = {}): void {
  // userId mitgeben: Retry und Code-Einlösen brauchen es ohne Hydration
  if (!momentaufnahmeZeigen(dispatch, userId, wie)) dispatch({ type: 'setDataStatus', status: 'error', userId })
}

/** Wie der letzte Stand dasteht. */
export interface StandOptionen {
  /**
   * Weil die Daten auf sich warten lassen, nicht weil das Gerät offline ist —
   * der Streifen sagt dann „Verbindung langsam" (`staleLangsam`, 19.10.2026).
   */
  langsam?: boolean
}

/**
 * **Die Momentaufnahme dieses Kontos zeigen, nur lesend** — wenn es eine gibt;
 * `true`, wenn sie jetzt steht. Ohne sie geschieht nichts.
 *
 * Für den Vorgriff, während die Daten noch kommen (`store.tsx`): Lassen sie
 * auf sich warten, steht der letzte Stand statt des Startbilds. Gibt es keinen,
 * bleibt das Startbild, denn das Laden läuft ja noch; eine Fehlerseite wäre
 * dort verfrüht.
 */
export function momentaufnahmeZeigen(dispatch: Dispatch<AppAction>, userId: string, { langsam = false }: StandOptionen = {}): boolean {
  const snap = readSnapshot(userId)
  if (snap) dispatch({ type: 'hydrate', payload: snap.payload, staleAt: snap.at, ...(langsam ? { langsam: true as const } : {}) })
  return snap !== null
}
