/**
 * Was beim **Löschen eines Hilfsdienstes** zu tun ist.
 *
 * Ein Dienst zieht drei Spuren durch die Daten, und keine davon räumt sich
 * selbst auf, weil alle drei in JSONB liegen (die Datenbank kann hier also
 * keinen Fremdschlüssel anbieten):
 *
 *  1. je Person einen Aufgabenbereich `svc:<key>` (`persons.priv`),
 *  2. je Zusammenkunft eine Platzreihe `helpers[<key>]` (`weeks.data`),
 *  3. je besetztem Platz eine Bestätigung `…|helper|<key>|<pos>`.
 *
 * Bis zum 18. September 2026 blieb alles drei stehen. Sichtbar war das nicht —
 * die Anzeige geht über die Liste der Dienste, und ein gelöschter steht nicht
 * mehr darin. Gemerkt hätte man es erst bei einem Dienst mit **festem**
 * Schlüssel (`ton`, `mik`, …): Wer ihn löscht und später neu anlegt, bekommt
 * lautlos die alten Freigaben und die alten Besetzungen zurück — eine Entscheidung,
 * die niemand getroffen hat.
 *
 * Das Gegenstück, das Löschen einer **Gruppe**, räumt seit jeher auf
 * (`fsGruppeEntfernen`, `persons.grp`); hier fehlte es schlicht.
 *
 * Alle Funktionen sind pur und geben Unverändertes **identisch** zurück — daran
 * erkennt `persist.ts`, was zu schreiben ist (dieselbe Linie wie `fs.ts`,
 * `meeting-edit.ts` und `termine.ts`).
 */

import { auchBeiseite, MEETING_TABS } from './helpers'
import { wocheDavor } from './meeting-dates'
import { helferKey } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { dienstNamenFolge } from '../../supabase/functions/_shared/zuteilungen.ts'
import type { ConfirmationMap, Person, Service, Week } from './types'

/** Den Aufgabenbereich eines gelöschten Dienstes aus allen Personen nehmen. */
export function dienstBereichEntfernen(persons: Person[], key: string): Person[] {
  // `svc:${string}` — die Form, die `Qualifications` für Hilfsdienst-Bereiche
  // zulässt; `serviceQualKey` bildet genau sie, sagt es dem Typ aber nicht.
  const bereich: `svc:${string}` = `svc:${key}`
  let geaendert = false
  const next = persons.map((p) => {
    if (!(bereich in p.priv)) return p
    const { [bereich]: _weg, ...priv } = p.priv
    geaendert = true
    return { ...p, priv }
  })
  return geaendert ? next : persons
}

/**
 * Die Plätze eines gelöschten Dienstes aus den geladenen Wochen nehmen.
 *
 * **Nur die geladenen** — ältere Wochen außerhalb des Ladefensters behalten
 * ihre Platzreihe. Das ist hinnehmbar: Sie zeigen ohnehin nur, was einmal war,
 * und ein Dienst, den es nicht mehr gibt, wird dort auch nicht mehr angezeigt.
 */
export function dienstAusWochenEntfernen(weeks: Week[], key: string): Week[] {
  return auchBeiseite(weeks, (wochen) => ohneDienst(wochen, key))
}

function ohneDienst(weeks: Week[], key: string): Week[] {
  let geaendert = false
  const next = weeks.map((week) => {
    let kopie: Week | null = null
    for (const tab of MEETING_TABS) {
      if (!(key in week[tab].helpers)) continue
      const { [key]: _weg, ...helpers } = week[tab].helpers
      kopie = { ...(kopie ?? week), [tab]: { ...week[tab], helpers } }
      geaendert = true
    }
    return kopie ?? week
  })
  return geaendert ? next : weeks
}

/**
 * Die Bestätigungs-Schlüssel der Plätze eines gelöschten Dienstes — über die
 * geladenen Wochen, beide Zusammenkünfte und alle Positionen, die dort besetzt
 * waren. Steht an einer Stelle das Gedächtnismahl, sind es die der Zusammenkunft,
 * die dafür beiseiteliegt: Ihre Zusagen ruhen mit ihr, und der Dienst geht auch
 * dort (`dienstAusWochenEntfernen`).
 *
 * Gesucht wird in den **Wochen**, nicht in den Bestätigungen: Ein Schlüssel
 * entsteht aus Woche, Zusammenkunft, Dienst und Platznummer — wer ihn aus der
 * Bestätigungs-Karte zurücklesen wollte, müsste ihn zerlegen und käme bei einem
 * Dienstnamen mit `|` durcheinander.
 */
export function dienstZusagenKeys(weeks: Week[], key: string): string[] {
  const out: string[] = []
  for (const week of weeks) {
    for (const tab of MEETING_TABS) {
      const meeting = (week.memData?.tab === tab ? week.memData.verdraengt : undefined) ?? week[tab]
      const arr = meeting.helpers[key]
      if (!arr) continue
      arr.forEach((_slot, pos) => out.push(helferKey(week.start, tab, key, pos)))
    }
  }
  return out
}

/** Dieselben Schlüssel aus der Bestätigungs-Karte nehmen (für den Zustand). */
export function ohneDienstZusagen(map: ConfirmationMap, keys: string[]): ConfirmationMap {
  if (keys.length === 0 || keys.every((k) => !(k in map))) return map
  const next = { ...map }
  for (const k of keys) delete next[k]
  return next
}

/**
 * **Eine umbenannte Gruppe in der geplanten Reinigung nachziehen** (T121,
 * Phase 6c-3). Ein Gruppen-Dienst merkt sich an seinem Platz nur den **Namen**
 * der Gruppe, keine Id (`assignHelpers`, `gruppenKandidaten`). Seit die Namen
 * frei sind, stünde nach dem Umbenennen in jeder geplanten Woche weiter der
 * alte — wie bei einer Person, deren Name nicht durch die Wochen gezogen würde
 * (`renameInWeeks`).
 *
 * Nur die Plätze der Gruppen-Dienste, nur der genaue alte Name; unveränderte
 * Wochen behalten ihre Referenz — daran erkennt `persist.ts`, was zu schreiben
 * ist. Einen doppelten Gruppennamen nimmt das Blatt gar nicht erst an, sonst
 * sagte der Name nicht, wessen Platz es ist.
 */
export function gruppeInWochenUmbenennen(
  weeks: Week[],
  services: readonly Service[],
  alt: string,
  neu: string,
): Week[] {
  if (alt === neu) return weeks
  return gruppenPlaetzeAendern(weeks, services, alt, neu)
}

/**
 * **Die geplante Reinigung einer entfernten Gruppe freigeben**, ab der Woche
 * `ab`: Ihr Platz ist wieder offen, sonst gälte er als besetzt, und niemand
 * reinigte. Vergangenes bleibt, wie es war.
 */
export function gruppeAusWochenEntfernen(weeks: Week[], services: readonly Service[], name: string, ab: string): Week[] {
  return gruppenPlaetzeAendern(weeks, services, name, '', ab)
}

/** Die Plätze der Gruppen-Dienste, an denen genau `alt` steht, auf `neu` setzen — auch in Beiseitegelegtem. */
function gruppenPlaetzeAendern(weeks: Week[], services: readonly Service[], alt: string, neu: string, ab = ''): Week[] {
  const keys = services.filter((s) => s.groups).map((s) => s.key)
  if (alt === '' || keys.length === 0) return weeks
  return auchBeiseite(weeks, (wochen) => plaetzeAendern(wochen, keys, alt, neu, ab))
}

function plaetzeAendern(weeks: Week[], keys: readonly string[], alt: string, neu: string, ab: string): Week[] {
  let geaendert = false
  const next = weeks.map((week) => {
    if (wocheDavor(week.start, ab)) return week
    let kopie = week
    for (const tab of MEETING_TABS) {
      for (const key of keys) {
        const arr = kopie[tab].helpers[key]
        if (!arr?.some((platz) => platz.name === alt)) continue
        const geaenderte = arr.map((platz) => (platz.name === alt ? { ...platz, name: neu } : platz))
        kopie = { ...kopie, [tab]: { ...kopie[tab], helpers: { ...kopie[tab].helpers, [key]: geaenderte } } }
      }
    }
    if (kopie !== week) geaendert = true
    return kopie
  })
  return geaendert ? next : weeks
}

/**
 * **Die Dienste in der Folge, in der jede Liste sie zeigt: alphabetisch** nach
 * dem Namen, wie der Leser ihn liest (`tu`) — dieselbe Regel wie in den
 * Nachrichten der Functions (`dienstNamenFolge`). Bei gleichem Namen
 * entscheidet der Schlüssel, damit die Folge nicht vom Laden abhängt.
 *
 * Gespeichert bleibt die Folge des Anlegens (`services.position`); verschieben
 * lässt sich ein Dienst nicht.
 */
export function diensteAlphabetisch(
  services: readonly Service[],
  tu: (text: string) => string,
  locale: string,
): Service[] {
  return nachDienstnamen(services, (service) => ({ name: tu(service.name), kennung: service.key }), locale)
}

/** Die Folge selbst — auch für die Dienste des Gedächtnismahls, die keine `Service` sind (`gedaechtnismahl.ts`). */
export function nachDienstnamen<T>(
  dienste: readonly T[],
  von: (dienst: T) => { name: string; kennung: string },
  locale: string,
): T[] {
  return dienste
    .map((dienst) => ({ dienst, ...von(dienst) }))
    .sort((a, b) => dienstNamenFolge(a.name, b.name, locale) || a.kennung.localeCompare(b.kennung))
    .map(({ dienst }) => dienst)
}
