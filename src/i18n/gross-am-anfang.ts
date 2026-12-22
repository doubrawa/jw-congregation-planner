import type { Lang } from '../data/types'
import { LOCALES } from './langs'

/**
 * **Ein Satzstück am Anfang einer Zeile**: Hinter einem Namen steht „nur in
 * geraden Wochen", für sich allein „Nur in geraden Wochen". Die Wörterbücher
 * führen solche Stücke klein, denn groß machen geht in jeder Sprache — klein
 * nicht: Ein deutsches Hauptwort bliebe groß. Eine Schrift ohne Groß und Klein
 * (Arabisch) bleibt, wie sie ist.
 */
export function grossAmAnfang(text: string, lang: Lang): string {
  return text.charAt(0).toLocaleUpperCase(LOCALES[lang]) + text.slice(1)
}
