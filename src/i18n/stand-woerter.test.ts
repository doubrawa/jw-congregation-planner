import { describe, expect, it } from 'vitest'
import { APP_LANGS } from './langs'
import { dict, loadOverlay } from './ui'

for (const { code } of APP_LANGS) await loadOverlay(code)

/**
 * **Ein Stand heißt in jeder Rolle gleich.** Nach „Absagen" meldete die
 * Einblendung „Abgesagt", die eigene Karte zeigte „Verhindert", und der Planer
 * las „abgesagt"; in mehreren Sprachen stand auf der Karte „ich kann nicht",
 * beim Planer ein anderes Wort. Geprüft wird jede App-Sprache.
 */
describe.each(APP_LANGS.map((l) => l.code))('%s', (code) => {
  const t = dict(code)
  const klein = (s: string): string => s.toLocaleLowerCase(code)

  it('abgesagt: die eigene Karte, der Plan und die Einblendung nach dem Absagen sagen dasselbe Wort', () => {
    expect(klein(t.verhindertChip)).toBe(klein(t.zusageAbgesagt))
    expect(t.toastErsatzGesucht.startsWith(`${t.verhindertChip} · `)).toBe(true)
  })

  it('abgesagt: auch die Auswertung nennt den Stand so', () => {
    expect(klein(t.awAbgesagt)).toBe(klein(t.zusageAbgesagt))
  })

  // Wer absagt, storniert nichts: „Annulé“ oder „Odwołane“ neben einem Namen
  // liest sich als gestrichener Termin.
  it('abgesagt ist nicht das Wort für einen gestrichenen Dienst', () => {
    // Ohne die Endung, die sich nach dem Hauptwort richtet.
    const stamm = klein(t.verhindertChip).slice(0, -1)
    expect(klein(t.notifOzAusfall)).not.toContain(stamm)
    expect(klein(t.toastZusageZurueck)).not.toContain(stamm)
  })

  it('wartend: der Plan und die Zusagen der Woche', () => {
    expect(klein(t.zusagenWarten)).toBe(klein(t.zusageWartet))
  })

  it('bestätigt: die eigene Karte und der Plan', () => {
    expect(klein(t.bestaetigt)).toBe(klein(t.zusageBestaetigt))
  })
})
