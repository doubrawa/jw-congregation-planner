import type { Lang } from '../data/types'
import { LOCALES } from '../i18n/langs'

/**
 * **Namen als ein Satz** — „Anna Test, Carl Test und Dora Test", die
 * Verbindung aus `Intl` in der Sprache des Lesers („、" im Japanischen, „و" im
 * Arabischen). Kennt `Intl` die Sprache nicht, stehen sie mit Komma da.
 *
 * In Stücken: die Namen (`name: true`) und die Verbindung dazwischen — damit
 * `NamenSatz` die Namen in der Namensfarbe zeigen kann (T225). Für die
 * Zugesagten einer Woche und für „Wer plant" in den Einstellungen.
 */
export function namenSatzTeile(namen: readonly string[], lang: Lang): Array<{ text: string; name: boolean }> {
  try {
    return new Intl.ListFormat(LOCALES[lang] ?? lang, { type: 'conjunction', style: 'long' })
      .formatToParts(namen)
      .map((teil) => ({ text: teil.value, name: teil.type === 'element' }))
  } catch {
    return namen.flatMap((name, i) => [...(i > 0 ? [{ text: ', ', name: false }] : []), { text: name, name: true }])
  }
}
