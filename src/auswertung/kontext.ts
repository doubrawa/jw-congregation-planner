import { gebundenesDatum, jahrZahl, monatsName, zeitspanne } from '../components/datum-anzeige'
import { namenSatzTeile } from '../components/namen-satz'
import { gruppenName } from '../components/weitere-plaene-anzeige'
import type { Auswertung } from '../data/auswertung'
import { displayName } from '../data/helpers'
import { fromIso } from '../data/meeting-dates'
import type { Group, Lang, Person, Service } from '../data/types'
import { LOCALES } from '../i18n/langs'
import type { Dict } from '../i18n/ui'
import { bereichsName, bereichsTeile } from '../personen/priv-label'

/**
 * **Was jede Karte der Auswertung braucht**: die Zahlen und wie sie zu Wörtern
 * werden. Namen, Bereiche und Mengen formatiert eine Stelle (`kontextBauen`),
 * damit alle Karten dieselbe Sprache sprechen.
 */
export interface Kontext {
  a: Auswertung
  t: Dict
  lang: Lang
  /**
   * Programmdaten in der Sprache der Versammlung, wie das Programm sie zeigt
   * (`useT().tp`): der Titel eines Punkts, die Lektion („th Lektion 11").
   */
  tp: (text: string) => string
  /** Der Name einer Person der Versammlung. */
  name: (pid: string) => string
  /** Die Beschriftung eines Aufgabenbereichs (`bereichsName`). */
  bereich: (key: string) => string
  /** Dieselbe in Bausteinen, die Zusammenkunft kurz — je Baustein eine Zeile (`bereichsTeile`). */
  bereichKurz: (key: string) => string[]
  /** Der Name einer Predigtdienstgruppe, übersetzt. */
  gruppe: (id: string) => string
  /** Eine Anzahl Wochen in Worten der Sprache („34 Wochen", `zeitspanne`). */
  dauer: (wochen: number) => string
  /** Eine Zahl in der Schreibweise der Sprache (Tausender, Dezimalstelle). */
  zahl: (n: number) => string
  /** Ein Tag kurz („17. Feb."). */
  datum: (iso: string) => string
  /** Ein Tag mit Wochentag („Di., 8. Dez.") — aus ISO oder dem Kalendertag in ms (`meetingDateMs`). */
  tag: (wann: string | number) => string
  /** Der Monat eines Tages allein, kurz („Feb"), und sein Jahr („2026"). */
  monat: (iso: string) => string
  jahr: (iso: string) => string
  /** Ein Anteil (0 bis 1) als Prozent der Sprache („4,2 %"). */
  prozent: (anteil: number) => string
  /** Mehrere Wörter als Aufzählung der Sprache („Lesen und Gebet"). */
  liste: (woerter: readonly string[]) => string
  personOeffnen: (pid: string) => void
}

/** Ein Kalendertag in ms (`meetingDateMs`, UTC-Mitternacht) als Tag der Ortszeit. */
function utcTag(ms: number): Date {
  const d = new Date(ms)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

/** **Der Kontext** aus der Rechnung und der Sprache — für die Seite und für ihre Proben dieselbe Stelle. */
export function kontextBauen(args: {
  a: Auswertung
  t: Dict
  tu: (text: string) => string
  tp: (text: string) => string
  lang: Lang
  persons: readonly Person[]
  services: readonly Service[]
  groups: readonly Group[]
  personOeffnen: (pid: string) => void
}): Kontext {
  const { a, t, tu, lang, persons, services, groups } = args
  const namen = new Map(persons.map((p) => [p.id, displayName(p)]))
  const zahl = new Intl.NumberFormat(LOCALES[lang] ?? lang, { maximumFractionDigits: 1 })
  const prozent = new Intl.NumberFormat(LOCALES[lang] ?? lang, { style: 'percent', maximumFractionDigits: 1 })
  return {
    a,
    t,
    lang,
    tp: args.tp,
    name: (pid) => namen.get(pid) ?? '',
    bereich: (key) => bereichsName(key, services, t, tu),
    bereichKurz: (key) => bereichsTeile(key, services, t, tu, true),
    gruppe: (id) => gruppenName(id, groups, tu),
    dauer: (wochen) => zeitspanne(wochen, 'week', lang),
    zahl: (n) => zahl.format(n),
    datum: (iso) => gebundenesDatum(fromIso(iso), lang, 'tagMonatKurz'),
    tag: (wann) => gebundenesDatum(typeof wann === 'number' ? utcTag(wann) : fromIso(wann), lang, 'kurzerTag'),
    monat: (iso) => monatsName(iso, lang),
    jahr: (iso) => jahrZahl(iso, lang),
    prozent: (anteil) => prozent.format(anteil),
    liste: (woerter) => namenSatzTeile(woerter, lang).map((teil) => teil.text).join(''),
    personOeffnen: args.personOeffnen,
  }
}

/** Erwartet wird ganz gezählt, wie die Zuteilungen auch. */
export function gerundet(erwartet: number): number {
  return Math.round(erwartet)
}
