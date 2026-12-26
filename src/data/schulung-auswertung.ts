/**
 * **Schulungsaufgaben im Blick** (T226, Entwurf „Neue Auswertung" vom
 * 1.12.2026): je Schüler das letzte Mal — mit Lektion und Partner — und wie
 * lange das her ist, in zwei Listen: die Schulungsaufgaben (samt dem Vortrag
 * eines Schülers) und die Bibellesung. Dazu je Person alle Teile des Jahres.
 *
 * Gerechnet über dieselbe Grundlage wie die übrige Auswertung (`grundlage`):
 * ihr Jahr, und nur die Wochen, in denen jemand eingeteilt werden konnte —
 * abwesende Wochen zählen nicht als Warten (Betreiber: „abwesenheiten sollten
 * nicht als unregelmäßigkeit gelten"), ebenso wenig die, die eine Einschränkung
 * ausschließt.
 */

import { wartezeitSeit, type Grundlage } from './auswertung'
import { isQualified, isSong, istAusgefallen, qualifiziertSeit, raeume, slotsOf } from './helpers'
import { schulungspunkt } from './planung/s89'
import { meetingOffset, tagNach } from './meeting-dates'
import type { MeetingTimes, Person, Week } from './types'

/** Die beiden Listen — und welche Bereiche als Schülerteil in ihnen zählen. */
export type SchulListe = 'schulung' | 'bibellesung'
export const SCHUL_LISTEN: readonly SchulListe[] = ['schulung', 'bibellesung']
const BEREICHE: Record<SchulListe, readonly string[]> = {
  schulung: ['schulung', 'schulungVortrag'],
  bibellesung: ['bibellesung'],
}

/** Ein Schülerteil einer Person. */
export interface Schuelerteil {
  /** Montag der Woche (ISO). */
  start: string
  liste: SchulListe
  /** Der Programmpunkt, wie das Arbeitsheft ihn nennt („Gespräche beginnen"). */
  titel: string
  /** Die Lektion — die Quelle der Meta-Zeile (`schulungspunkt`), leer, wo keine steht. */
  punkt: string
  /** Der Gesprächspartner, wie er im Plan steht — `null` ohne. */
  partner: { pid?: string; name: string } | null
  /** Hatte die Person diese Lektion im Jahr schon einmal? */
  doppelt: boolean
  /** Steht der Tag der Zusammenkunft noch aus? Heute gehört dazu. */
  geplant: boolean
}

export interface SchuelerZeile {
  pid: string
  /** Hat die Person einen Bereich der Liste? Wer ohne ihn einen Teil hatte, steht auch da. */
  hat: boolean
  /** Die gehaltenen Teile im Jahr — die der laufenden Woche zählen wie überall erst ab Montag. */
  teile: number
  /** Der letzte gehaltene Teil — `null`: im Jahr keiner. */
  zuletzt: Schuelerteil | null
  /**
   * Die Wochen seit dem letzten Teil, in denen die Person hätte drankommen
   * können — ohne einen Teil im Jahr seit dem Bereich oder dem Anfang des Jahres.
   */
  wartend: number
  /** Montag der Woche des nächsten geplanten Teils — `null`: keiner. */
  geplant: string | null
  /** Seit welchem Tag die Person einen Bereich der Liste hat (`qualifiziertSeit`), wenn die App es weiß. */
  seit: string | null
}

/** Dieselbe Lektion, gleich wie geschrieben — Leerraum und Groß-/Kleinschreibung zählen nicht. */
function lektionsSchluessel(punkt: string): string {
  return punkt.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

/**
 * Jeder Schülerteil im Jahr und danach, je Person nach der Zeit geordnet —
 * mit `doppelt`, wo die Lektion im Jahr schon einmal kam. Gezählt wird, wo
 * eine Person (`pid`) auf dem Platz des Schülers steht, in beiden Räumen der
 * Zusätzlichen Klasse, ohne ausgefallene Zusammenkünfte.
 */
function teileJePerson(weeks: readonly Week[], g: Grundlage, zeiten: MeetingTimes): Map<string, Schuelerteil[]> {
  const out = new Map<string, Schuelerteil[]>()
  for (const week of weeks) {
    if (week.start < g.fenster.von || istAusgefallen(week, 'mid')) continue
    const geplant = tagNach(week.start, meetingOffset(week, 'mid', zeiten)) >= g.fenster.heute
    for (const section of week.mid.sections) {
      for (const item of section.items) {
        if (isSong(item)) continue
        for (const raum of raeume(week.mid)) {
          const plaetze = slotsOf(item, raum)
          for (const liste of SCHUL_LISTEN) {
            const schueler = plaetze.find((s) => s.bereichsKey !== undefined && BEREICHE[liste].includes(s.bereichsKey))
            if (!schueler?.pid) continue
            const partner = plaetze.find((s) => s.bereichsKey === 'schulungPartner' && s.name)
            const teil: Schuelerteil = {
              start: week.start,
              liste,
              titel: item.title,
              punkt: schulungspunkt(item.meta),
              partner: partner ? { ...(partner.pid ? { pid: partner.pid } : {}), name: partner.name } : null,
              doppelt: false,
              geplant,
            }
            out.set(schueler.pid, [...(out.get(schueler.pid) ?? []), teil])
          }
        }
      }
    }
  }
  for (const teile of out.values()) {
    teile.sort((a, b) => a.start.localeCompare(b.start))
    const gesehen = new Set<string>()
    for (const teil of teile) {
      const schluessel = lektionsSchluessel(teil.punkt)
      if (schluessel === '') continue
      teil.doppelt = gesehen.has(schluessel)
      gesehen.add(schluessel)
    }
  }
  return out
}

/**
 * **Die Listen der Schüler** (`SCHUL_LISTEN`), je die am längsten ohne Teil
 * zuerst: wer noch keinen hatte vor allen anderen, wer schon einen geplant hat
 * ganz hinten. Gelistet ist, wer einen der Bereiche der Liste hat und im Jahr da
 * war — und wer ohne den Bereich einen Teil hatte.
 */
export function schuelerListen(weeks: readonly Week[], persons: readonly Person[], g: Grundlage, zeiten: MeetingTimes): Record<SchulListe, SchuelerZeile[]> {
  const teile = teileJePerson(weeks, g, zeiten)
  return { schulung: schuelerListe(teile, persons, g, 'schulung'), bibellesung: schuelerListe(teile, persons, g, 'bibellesung') }
}

function schuelerListe(teile: ReadonlyMap<string, readonly Schuelerteil[]>, persons: readonly Person[], g: Grundlage, liste: SchulListe): SchuelerZeile[] {
  const bereiche = BEREICHE[liste]
  const zeilen: SchuelerZeile[] = []
  for (const p of persons) {
    const eigene = (teile.get(p.id) ?? []).filter((t) => t.liste === liste)
    const hat = bereiche.some((b) => isQualified(p, b))
    if (eigene.length === 0 && (!hat || (g.verfuegbar.get(p.id) ?? 0) === 0)) continue
    const gehalten = eigene.filter((t) => !t.geplant)
    const zuletzt = gehalten.at(-1) ?? null
    const seit = qualifiziertSeit(p, bereiche)
    // Gewartet wird wie bei den Wartezeiten, nur auf die Zusammenkunft unter der
    // Woche — und ab dem letzten Teil, auch wenn ein Bereich erst danach einen
    // Tag bekam: „Am längsten ohne Teil". Der Tag zählt nur ohne Teil.
    const { wartend } = wartezeitSeit(g, {
      zuletzt: zuletzt?.start ?? null,
      anfang: g.fenster.von,
      seit: zuletzt ? null : seit,
      einteilbar: (montag) => g.einteilbar.get(p.id)?.has(`${montag}|mid`) ?? false,
    })
    zeilen.push({ pid: p.id, hat, teile: gehalten.filter((t) => t.start < g.fenster.bis).length, zuletzt, wartend, geplant: eigene.find((t) => t.geplant)?.start ?? null, seit })
  }
  return zeilen.sort(
    (a, b) =>
      Number(a.geplant !== null) - Number(b.geplant !== null) ||
      Number(a.zuletzt !== null) - Number(b.zuletzt !== null) ||
      b.wartend - a.wartend ||
      a.pid.localeCompare(b.pid),
  )
}

/** **Alle Schülerteile einer Person** im Jahr und was ansteht, das Neueste zuerst — für ihre Seite in der Auswertung. */
export function schuelerteileVon(weeks: readonly Week[], g: Grundlage, pid: string, zeiten: MeetingTimes): Schuelerteil[] {
  return [...(teileJePerson(weeks, g, zeiten).get(pid) ?? [])].reverse()
}
