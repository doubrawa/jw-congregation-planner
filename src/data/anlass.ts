/**
 * Anlass der Woche (T64) — Kreisaufseher-Besuch, Gedächtnismahl oder Kongress.
 *
 * Entstanden aus einem Befund: Der Kreisaufseher-Schalter stand im Panel **einer**
 * Zusammenkunft, änderte aber beide. Daraus die Regel, die dieses Modul umsetzt:
 *
 * > Ein Bedienelement gehört auf die Ebene, die es verändert. Ein Schalter
 * > existiert genau dort, wo sich **das Programm selbst** ändert; alles andere
 * > ist Dokumentation — Freitext, der nichts steuert.
 *
 * Deshalb sind es genau diese drei: Jeder von ihnen baut den Ablauf um oder
 * streicht Zusammenkünfte. „Saal belegt", „Urlaub des Redners", „Kongress der
 * Nachbarversammlung" tun das nicht — sie bleiben Grund im Freitext.
 *
 * **Der Anlass schlägt vor, die Zusammenkunft entscheidet.** Ein Kongress
 * streicht beim Setzen beide Zusammenkünfte; die Schalter je Zusammenkunft
 * bleiben danach bedienbar. Sonst ließe sich der Fall nicht abbilden, in dem
 * der Kongress nur das Wochenende frisst.
 */

import { MAHL_TERMINE, mahlAbgleichen, mahlHerausnehmen, verdraengteZusammenkunft } from './gedaechtnismahl'
import { istAusgefallen, MEETING_TABS } from './helpers'
import { montagVon } from './meeting-dates'
import { setAbweichung, setDienstwoche } from './meeting-edit'
import type { Anlass, AnlassArt, MeetingKey, Week } from './types'

/**
 * Welcher Anlass gilt in dieser Woche?
 *
 * `co` ist eine **Wirkung** des Anlasses (der umgebaute Ablauf), nicht der
 * Anlass selbst — den trägt nur `anlass`. `co` setzt, wer den Anlass setzt
 * (`setAnlass`), und niemand sonst.
 */
export function anlassArt(week: Week | undefined): AnlassArt | undefined {
  return week?.anlass?.art
}

/**
 * Anlass setzen oder aufheben (`art === null`).
 *
 * Die Wirkungen des **alten** Anlasses werden zurückgenommen, die des neuen
 * gesetzt. Zurücknehmen heißt nicht wegwerfen: `setDienstwoche(false)` holt das
 * Versammlungsbibelstudium samt seiner Zuteilungen zurück (T62), beim Kongress
 * wird nur der eigene Ausfall gelöscht — was schon vorher ausfiel
 * (`Anlass.zuvorAus`), ein verlegter Tag oder ein eingetragener Grund bleiben
 * stehen, denn die hat der Planer selbst gesetzt —, und das
 * Gedächtnismahl gibt der verdrängten Zusammenkunft ihre Stelle wieder
 * (`mahlHerausnehmen`).
 *
 * Fällt das Gedächtnismahl nach jw.org in diese Woche (`MAHL_TERMINE`), steht
 * sein Tag gleich da.
 */
export function setAnlass(weeks: Week[], wi: number, art: AnlassArt | null): Week[] {
  const week = weeks[wi]
  if (!week) return weeks
  const vorher = anlassArt(week)
  if (vorher === art || (vorher === undefined && art === null)) return weeks

  let next = zuruecknehmen(weeks, wi, week.anlass)
  if (art === 'co') next = setDienstwoche(next, wi, true)
  const zuvorAus = art === 'kongress' ? MEETING_TABS.filter((tab) => istAusgefallen(next[wi], tab)) : []
  if (art === 'kongress') next = streichen(next, wi, MEETING_TABS, true)

  const w = next[wi]
  if (!w) return weeks
  const kopie = [...next]
  kopie[wi] = art === null ? ohneAnlass(w) : { ...w, anlass: { art, ...(zuvorAus.length > 0 ? { zuvorAus } : {}) } }
  const bekannt = art === 'mem' ? MAHL_TERMINE.find((tag) => montagVon(tag) === w.start) : undefined
  return bekannt ? setAnlassTermin(kopie, wi, { von: bekannt }) : kopie
}

/** So lang darf der Ort eines Anlasses sein — länger nimmt ihn `anlaesse.ort` nicht an. */
export const ORT_HOECHSTENS = 200

/**
 * **Ein Anlass, wie er gespeichert wird**: Was leer ist, fehlt.
 *
 * Steht kein Ende da (oder läge es vor dem Anfang), ist es der erste Tag. Der
 * eintägige Kreiskongress braucht damit keine zweite Eingabe — und trotzdem sind
 * beide Werte gefüllt, sodass es nirgends den Sonderfall „kein Ende" gibt. Ein
 * späteres Ende bleibt unangetastet: Eine Korrektur des Anfangs darf es nicht
 * überschreiben. Das Gedächtnismahl ist ein Abend; sein Ende ist immer der Tag.
 */
export function anlassOhneLeere({ art, von, bis, zeit, ort, zuvorAus }: Anlass): Anlass {
  const ende = art === 'mem' || (von && (!bis || bis < von)) ? von : bis
  const wo = ort?.trim()
  return {
    art,
    ...(von ? { von } : {}),
    ...(ende ? { bis: ende } : {}),
    ...(zeit ? { zeit } : {}),
    ...(wo ? { ort: wo } : {}),
    ...(zuvorAus ? { zuvorAus } : {}),
  }
}

/** Termin des Anlasses ändern (`anlassOhneLeere`). Beim Gedächtnismahl steht der Abend selbst in der Woche und zieht mit. */
export function setAnlassTermin(
  weeks: Week[],
  wi: number,
  patch: Partial<Anlass>,
): Week[] {
  const week = weeks[wi]
  const art = anlassArt(week)
  if (!week || !art) return weeks

  const next = [...weeks]
  const gestrichen = week.anlass?.von !== undefined && !week.memData?.tab
  next[wi] = mahlAbgleichen({ ...week, anlass: anlassOhneLeere({ ...week.anlass, ...patch, art }) }, gestrichen)
  return next
}

/*
 * **Der Abend des Gedächtnismahls hängt am Datum** — deshalb setzt ihn nicht
 * `setAnlass`, sondern `setAnlassTermin` (`mahlAbgleichen`). Beim bloßen
 * Anhaken steht das Datum meist noch nicht fest; erst mit ihm ist bekannt,
 * welche Zusammenkunft er verdrängt.
 */

/**
 * Wirkungen eines Anlasses zurücknehmen. Was der Planer selbst gesetzt hat
 * (Tag, Uhrzeit, Grund, ein früherer Ausfall), bleibt stehen — beim Kongress
 * gehen seine Striche, beim Gedächtnismahl der Abend.
 */
function zuruecknehmen(weeks: Week[], wi: number, anlass: Anlass | undefined): Week[] {
  if (anlass?.art === 'co') return setDienstwoche(weeks, wi, false)
  if (anlass?.art === 'kongress') {
    const eigene = MEETING_TABS.filter((tab) => !anlass.zuvorAus?.includes(tab))
    return streichen(weeks, wi, eigene, false)
  }
  const week = weeks[wi]
  if (anlass?.art !== 'mem' || !week) return weeks
  if (week.memData?.tab) return weeks.map((w, i) => (i === wi ? mahlHerausnehmen(w) : w))
  // Eine Woche, die ihren Abend noch nicht hat: Dort ist die verdrängte nur gestrichen.
  const tab = verdraengteZusammenkunft(anlass.von)
  return tab ? setAbweichung(weeks, wi, tab, { cancelled: undefined }) : weeks
}

/** Diese Zusammenkünfte streichen bzw. den Strich wieder aufheben. */
function streichen(weeks: Week[], wi: number, tabs: readonly MeetingKey[], aus: boolean): Week[] {
  let next = weeks
  for (const tab of tabs) {
    next = setAbweichung(next, wi, tab, { cancelled: aus ? true : undefined })
  }
  return next
}

/** Woche ohne Anlass — das Feld wird entfernt, nicht leer gesetzt. */
function ohneAnlass(week: Week): Week {
  const { anlass: _anlass, ...rest } = week
  return rest
}
