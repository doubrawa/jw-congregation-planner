/**
 * Sprachvarianten einer Woche (Week.alt): beim Import mitgeholte, struktur-
 * gleiche Fassungen des Programms in weiteren Sprachen. `localizedWeek`
 * übernimmt daraus nur die Texte (Titel, Meta, Lieder, Labels, Datum) — die
 * Zuteilungen (names/helpers), Flags und die Struktur bleiben kanonisch, denn
 * die Slot-Indizes sind über alle jw.org-Sprachfassungen identisch.
 */

import { isSong } from './helpers'
import type { Meeting, PartItem, Week } from './types'
import { zahlErsetzen } from './ziffern'

/** Das Lied-Atom der deutschen Vorlage: „Lied" oder „Lied 78". */
const VORLAGEN_LIED = /^Lied( \d+)?$/

/**
 * **Titel und Meta-Zeile eines Punkts aus der Variante** — nur, was Sprache ist.
 * Dauer und Liednummer gehören der Woche: Der Planer ändert sie, und eine später
 * nachgeholte Variante bringt noch die von jw.org bzw. die leere Vorlage mit.
 */
function textUebernehmen(item: PartItem, alt: PartItem): void {
  const lied = item.title.split(' · ').find((a) => VORLAGEN_LIED.test(a) && a !== 'Lied')
  item.title = lied
    ? alt.title.split(' · ').map((a) => (VORLAGEN_LIED.test(a) ? lied : a)).join(' · ')
    : alt.title
  if (!alt.meta) return
  item.meta = item.mins !== undefined && alt.mins !== undefined ? zahlErsetzen(alt.meta, alt.mins, item.mins) : alt.meta
}

/** Texte einer Zusammenkunft aus der Variante übernehmen (Struktur muss passen). */
function mergeMeeting(target: Meeting, alt: Meeting): void {
  /*
   * Defensive: weicht die Struktur ab (z. B. nach nicht gespiegelten Edits),
   * bleibt die ganze Zusammenkunft kanonisch — falsche Titelzuordnung wäre
   * schlimmer als die falsche Sprache.
   *
   * **Die Anzahl allein genügt dafür nicht.** Eine Variante, die erst später
   * nachgeholt wurde (`missingVariants`, wenn eine Programmsprache nach dem
   * Import dazukommt), kommt frisch von jw.org. Löscht der Planer inzwischen
   * einen Punkt und legt einen eigenen an, stimmt die Zahl wieder — und die
   * fremden Titel legten sich Punkt für Punkt über einen anderen Ablauf. Wer
   * den eigenen Punkt zugeteilt bekommen hat, bereitete etwas vor, das gar
   * nicht auf dem Programm steht. Deshalb zuerst die Marke: Ist die
   * Zusammenkunft umgebaut worden, muss die Variante denselben Umbau
   * mitgemacht haben (`Meeting.umgebaut`).
   */
  if (Boolean(target.umgebaut) !== Boolean(alt.umgebaut)) return
  if (alt.sections.length !== target.sections.length) return
  const aligned = target.sections.every(
    (s, si) => alt.sections[si]?.items.length === s.items.length,
  )
  if (!aligned) return

  if (alt.date) target.date = alt.date
  // **Die Endzeit nicht** — sie gehört der Versammlung, nicht der Sprache: aus
  // ihrer Zusammenkunftszeit (`neueWocheEinordnen`, `endenNachziehen`) und den
  // Minuten des Programms (`lacMinuten`), kanonisch deutsch und erst beim
  // Anzeigen übersetzt. Die Variante trägt den festen Wert des Imports
  // („Ende ca. 20:45"); bis zum 15.10.2026 stand er über der Endzeit der
  // Versammlung, und wer um 18:30 beginnt, las in der zweiten Sprache 20:45.
  target.sections.forEach((section, si) => {
    // Gleiche Länge ist oben geprüft; der Index-Zugriff sieht das nicht. Fehlt
    // wider Erwarten etwas, bleibt dieser Abschnitt kanonisch — dieselbe
    // Vorsicht wie beim Struktur-Vergleich darüber.
    const altSection = alt.sections[si]
    if (!altSection) return
    if (altSection.label) section.label = altSection.label
    section.items.forEach((item, ii) => {
      const altItem = altSection.items[ii]
      if (!altItem) return
      if (isSong(item) && isSong(altItem)) {
        item.song = altItem.song
      } else if (!isSong(item) && !isSong(altItem)) {
        textUebernehmen(item, altItem)
      }
    })
  })
}

/**
 * Woche in der Sprachvariante `jwCode` (jw.org-Code) — oder unverändert, wenn
 * keine Variante vorliegt. Gleiche Referenz zurück = keine Variante aktiv.
 */
export function localizedWeek(week: Week, jwCode: string | null | undefined): Week {
  const alt = jwCode ? week.alt?.[jwCode] : undefined
  if (!alt) return week
  // Geklont wird ohne die Varianten — sie bleiben, wie sie sind, und kämen
  // sonst bei jeder Ableitung mit (16.10.2026 gemessen: 9,5 statt 3,1 ms für
  // 52 Wochen mit je zwei Varianten). Wer die Fassung liest (Ableitung,
  // Anzeige), ändert sie nicht; die Varianten stehen darin wie im Original.
  const { alt: varianten, ...ohneVarianten } = week
  const merged: Week = { ...structuredClone(ohneVarianten), alt: varianten }
  if (alt.range) merged.range = alt.range
  if (alt.book) merged.book = alt.book
  mergeMeeting(merged.mid, alt.mid)
  mergeMeeting(merged.we, alt.we)
  return merged
}

/** Alle Wochen in der Variante `jwCode` (für die Aufgaben-Ableitung). */
export function localizedWeeks(weeks: Week[], jwCode: string | null | undefined): Week[] {
  if (!jwCode || !weeks.some((w) => w.alt?.[jwCode])) return weeks
  return weeks.map((w) => localizedWeek(w, jwCode))
}

/** Eine importierte Woche, der Sprachvarianten fehlen (Nachimport-Kandidat). */
export interface MissingVariants {
  wi: number // Wochenindex
  start: string // ISO-Startdatum (identifiziert die Woche auf jw.org)
  lang: string // Primärsprache der Woche (jw.org-Code)
  codes: string[] // fehlende Varianten-Sprachcodes
}

/**
 * Importierte Wochen (mit `start`), denen für die konfigurierten
 * Programmsprachen `altCodes` noch Varianten fehlen — etwa weil eine Sprache
 * erst nach dem Import hinzugefügt wurde. `fallbackLang` gilt für Alt-Wochen
 * ohne gespeicherte Herkunftssprache.
 */
export function missingVariants(
  weeks: Week[],
  altCodes: string[],
  fallbackLang: string,
): MissingVariants[] {
  const out: MissingVariants[] = []
  weeks.forEach((week, wi) => {
    if (!week.start) return // Demo-/Vorlagen-Wochen sind nicht nachladbar
    const lang = week.lang ?? fallbackLang
    const codes = altCodes.filter((c) => c !== lang && !week.alt?.[c])
    if (codes.length > 0) out.push({ wi, start: week.start, lang, codes })
  })
  return out
}
