import { beforeAll, describe, expect, it } from 'vitest'
import { APP_LANGS } from './langs'
import { DE, dict, loadOverlay } from './ui'

describe('UI-Wörterbücher (Fallback-Kette DE ← EN ← Sprache)', () => {
  const deKeys = Object.keys(DE).sort()

  // Overlays sind lazy (Code-Splitting) — für die Vollständigkeitsprüfung
  // alle Sprachen vorab nachladen.
  beforeAll(async () => {
    await Promise.all(APP_LANGS.map(({ code }) => loadOverlay(code)))
  })

  it('jede App-Sprache liefert alle Keys mit nicht-leeren Strings', () => {
    for (const { code } of APP_LANGS) {
      const d = dict(code) as unknown as Record<string, string>
      expect(Object.keys(d).sort(), code).toEqual(deKeys)
      for (const key of deKeys) {
        expect(typeof d[key], `${code}.${key}`).toBe('string')
        expect(d[key]!.length, `${code}.${key}`).toBeGreaterThan(0)
      }
    }
  })

  it('jedes Overlay übersetzt jeden Schlüssel selbst (kein stiller EN-Rückfall)', async () => {
    // Die Prüfung oben geht durch dict() und sieht deshalb den EN-Rückfall
    // nicht: ein im Overlay fehlender Schlüssel fiele dort nicht auf. Genau so
    // stand der Familien-Block monatelang in 32 Sprachen englisch da.
    const module = import.meta.glob<{ default: Record<string, string> }>('./overlays/*.ts')
    const fehlend: string[] = []
    for (const [pfad, laden] of Object.entries(module)) {
      const code = pfad.slice('./overlays/'.length, -'.ts'.length)
      const overlay = (await laden()).default
      for (const key of deKeys) {
        if (!(key in overlay)) fehlend.push(`${code}.${key}`)
      }
    }
    expect(fehlend).toEqual([])
  })

  it('kein Wörterbuch mischt Kyrillisch, Griechisch, Hebräisch oder Arabisch hinein, wo es nicht hingehört', () => {
    /*
     * Serbisch läuft lateinisch (`sr-Latn-RS`, der Programm-Übersetzer ebenso),
     * im Overlay standen aber 35 Einträge in Kyrillisch: die Reiter der
     * Zusammenkünfte, „Start", die Grüße und der ganze Treffpunkt-Bereich —
     * neben „Program" und „Profil" auf demselben Bildschirm. Die Prüfungen
     * darüber sehen Schlüssel und Platzhalter, keine Schrift.
     */
    const FREMD = /[Ͱ-ϿЀ-ӿ֐-׿؀-ۿ]/
    const EIGENE_SCHRIFT = new Set(['ru', 'uk', 'bg', 'el', 'he', 'ar', 'fa', 'ur'])
    const falsch: string[] = []
    for (const { code } of APP_LANGS) {
      if (EIGENE_SCHRIFT.has(code)) continue
      const d = dict(code) as unknown as Record<string, string>
      for (const key of deKeys) if (FREMD.test(d[key] ?? '')) falsch.push(`${code}.${key}`)
    }
    expect(falsch).toEqual([])
  })

  it('ein deutscher Zahltext stellt {n} nicht vor ein Wort', () => {
    /*
     * „{n} Personen" ergab „1 Personen", und ein Paar `…N`/`…1` half nur für die
     * 1: Slawische Sprachen haben eine eigene Form für 2–4, Arabisch den Dual.
     * Die Form „Bezeichnung: {n}" stimmt für jede Zahl, und die Übersetzungen
     * folgen dem Deutschen.
     */
    // Dubletten gibt es nie einzeln; „Alle {n} bestätigen" steht erst ab zwei offenen Aufgaben da.
    const MINDESTENS_ZWEI = new Set(['dublettenRow', 'alleNBestaetigen'])
    // „Seite {n} von {m}", „Schritt {n} von {m}" (Film „Erste Schritte"), „Im
    // Jahr mit Teil: {n} von {m}" (Schulungsaufgaben der Auswertung, T226),
    // „{n} mehr", „{n} weniger" (Marken der Auswertung, T138): Auf die Zahl
    // folgt eine Präposition oder ein Vergleichswort, kein Nomen — es gibt
    // nichts zu beugen. Ebenso im Knopf der Abwesenheit: „Eintragen und {n}
    // absagen" (oder „freigeben") — auf die Zahl folgt ein Verb, das Hauptwort
    // dazu steht in der Zeile darüber.
    const KEIN_NOMEN = new Set([
      'seiteVon',
      'ersteSchritteSchritt',
      'awSchulungFuss',
      'awMehrN',
      'awWenigerN',
      'abwEintragenAbsagen',
      'abwEintragenFreigeben',
    ])
    const falsch = Object.entries(DE as Record<string, string>)
      .filter(([key, text]) => /\{n\} \p{L}/u.test(text) && !MINDESTENS_ZWEI.has(key) && !KEIN_NOMEN.has(key))
      .map(([key]) => key)
    expect(falsch).toEqual([])
  })

  it('Platzhalter ({n}, {name}, …) stimmen in jeder Sprache mit DE überein', () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',')
    const broken: string[] = []
    for (const { code } of APP_LANGS) {
      const d = dict(code) as unknown as Record<string, string>
      for (const key of deKeys) {
        const want = placeholders((DE as Record<string, string>)[key]!)
        const got = placeholders(d[key]!)
        if (got !== want) broken.push(`${code}.${key}: [${got}] statt [${want}]`)
      }
    }
    expect(broken).toEqual([])
  })

  it('keine Werte mit führendem/doppeltem Leerraum (Ausnahme: bewusste Suffixe)', () => {
    const suffixKeys = new Set(['duMarker']) // beginnt bewusst mit Leerzeichen
    for (const { code } of APP_LANGS) {
      const d = dict(code) as unknown as Record<string, string>
      for (const key of deKeys) {
        if (!suffixKeys.has(key)) {
          expect(d[key], `${code}.${key}`).toBe(d[key]!.trim())
        }
        expect(d[key]!.includes('  '), `${code}.${key} doppelter Leerraum`).toBe(false)
      }
    }
  })

  it('dict schichtet DE ← EN ← Sprache (eigene Übersetzung gewinnt vor EN)', () => {
    // Alle App-Sprachen sind inzwischen vollständig übersetzt; die eigene
    // Übersetzung hat Vorrang vor der EN-Fallback-Schicht.
    expect(dict('pl').keineWochenTitel).not.toBe(dict('en').keineWochenTitel)
    expect(dict('es').lageProbleme).not.toBe(dict('en').lageProbleme)
    // DE ist die Basis, EN eine getrennte Schicht darüber.
    expect(dict('de').keineWochenTitel).not.toBe(dict('en').keineWochenTitel)
  })

  it('EN bleibt Fallback-Basis für nicht (nach)geladene Sprach-Overlays', () => {
    // dict() legt EN unter die Sprache; ist ein Overlay (noch) nicht geladen,
    // greift EN. Hier verifiziert an DE↔EN-Trennung + vorhandenem EN-Wert.
    expect(typeof dict('en').keineWochenTitel).toBe('string')
    expect(dict('en').keineWochenTitel).not.toBe(DE.keineWochenTitel)
  })
})
