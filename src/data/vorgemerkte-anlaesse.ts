/**
 * **Vorgemerkte Termine der Versammlung** (T242): Besuch des Kreisaufsehers,
 * Kongress, Gedächtnismahl — in Wochen, deren Programm noch nicht geholt ist.
 *
 * Sie stehen oft Monate vorher fest. An der Woche einstellen (`setAnlass`)
 * lässt sich ein Anlass aber erst, wenn es sie gibt — ohne Vormerkung besetzte
 * „Übernehmen und zuteilen" eine Kongresswoche wie jede andere, wenn niemand
 * daran denkt. Vorgemerkt sieht ihn die ganze Versammlung auf dem Start, und
 * beim Anlegen der Woche wird er ihr Anlass (`anlassInNeueWoche`).
 *
 * **Sobald es die Woche gibt, zählt sie, nicht die Vormerkung.** Die Zeile
 * bleibt liegen: Stellt der Planer die Woche danach auf „Normale Woche", darf
 * sie nicht wieder hervorkommen.
 */

import { setAnlass, setAnlassTermin } from './anlass'
import { mahlStelle } from './gedaechtnismahl'
import { tagNach } from './meeting-dates'
import type { Anlass, Week } from './types'

/** Ein Anlass für eine Woche, die es noch nicht gibt — höchstens einer je Woche. */
export interface VorgemerkterAnlass extends Anlass {
  id: string
  /** Montag der Woche (ISO), wie `Week.start`. */
  woche: string
}

/** Ein kommender Termin, für Start und Planung. */
export interface KommenderAnlass {
  woche: string
  anlass: Anlass
  /** Die geladene Woche, an der er steht — sonst ist er vorgemerkt. */
  week?: Week
  /** Die Kennung der Vormerkung — an ihr hängt das Entfernen. */
  id?: string
}

/** Der letzte Tag, an dem ein Anlass noch bevorsteht: sein Ende, sonst der Sonntag seiner Woche. */
function letzterTag(woche: string, anlass: Anlass): string {
  return anlass.bis ?? anlass.von ?? tagNach(woche, 6)
}

/**
 * **Was noch kommt** — aus den geladenen Wochen und aus den Vormerkungen für
 * die übrigen, nach Wochen. `ab` ist der heutige Tag (ISO): Ein Kongress steht
 * da, bis sein letzter Tag vorbei ist.
 */
export function kommendeAnlaesse(
  weeks: readonly Week[],
  vorgemerkt: readonly VorgemerkterAnlass[],
  ab: string,
): KommenderAnlass[] {
  const geladen = new Set(weeks.map((w) => w.start))
  return [
    ...weeks.flatMap((week): KommenderAnlass[] => (week.anlass ? [{ woche: week.start, anlass: week.anlass, week }] : [])),
    ...vorgemerkt.filter((v) => !geladen.has(v.woche)).map(({ id, woche, ...anlass }) => ({ woche, anlass, id })),
  ]
    .filter((k) => letzterTag(k.woche, k.anlass) >= ab)
    .sort((a, b) => a.woche.localeCompare(b.woche))
}

/**
 * Den vorgemerkten Anlass einer frisch angelegten Woche setzen (aus
 * `neueWocheEinordnen`) — auf demselben Weg wie „Woche einrichten", samt seiner
 * Wirkung. Ohne Vormerkung dieselbe Woche.
 *
 * Das Gedächtnismahl nennt auch das Arbeitsheft. Dann gilt dessen Tag, und von
 * der Vormerkung kommen Uhrzeit und Ort dazu, die dort nicht stehen.
 */
export function anlassInNeueWoche(week: Week, vorgemerkt: readonly VorgemerkterAnlass[]): Week {
  const v = vorgemerkt.find((x) => x.woche === week.start)
  if (!v) return week
  const { art, von, bis, zeit, ort } = v
  if (week.anlass) {
    if (week.anlass.art !== art) return week
    return setAnlassTermin([week], 0, { zeit, ort })[0] ?? week
  }
  return setAnlassTermin(setAnlass([week], 0, art), 0, { von, bis, zeit, ort })[0] ?? week
}

/**
 * Einen Termin vormerken. Je Woche gibt es einen: Steht dort schon einer,
 * ersetzt ihn der neue und behält seine Kennung.
 */
export function vormerken(
  vorgemerkt: readonly VorgemerkterAnlass[],
  neu: Omit<VorgemerkterAnlass, 'id'>,
  neueId: () => string,
): VorgemerkterAnlass[] {
  const alt = vorgemerkt.find((v) => v.woche === neu.woche)
  const zeile: VorgemerkterAnlass = { ...neu, id: alt?.id ?? neueId() }
  return [...vorgemerkt.filter((v) => v !== alt), zeile].sort((a, b) => a.woche.localeCompare(b.woche))
}

/** Steht dieser Termin schon als Zusammenkunft da („Diese Woche")? Das Gedächtnismahl ist selbst eine. */
export function stehtAlsZusammenkunft(k: KommenderAnlass): boolean {
  return mahlStelle(k.week) !== null
}
