/** @vitest-environment happy-dom */
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { APP_LANGS } from '../i18n/langs'
import { dict, loadOverlay } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { SatzMitWochen } from './SatzMitWochen'

/**
 * **Eine Woche mitten im Satz bleibt am Stück**: Am Handy brach „als Nächstes
 * 14.–20. September, dann 5.–11. Oktober" hinter dem Strich der zweiten Woche.
 * Jede Woche steht deshalb in einem eigenen Element (`.am-stueck`), das als
 * Ganzes umbricht — der Satz selbst bleibt, wie `fill` ihn schreibt.
 */

afterEach(cleanup)

const WERTE = { spanne: '14.–20. September', danach: '5.–11. Oktober', wochen: '3 Wochen' }

describe('Eine Woche mitten im Satz (SatzMitWochen)', () => {
  it.each(APP_LANGS.map((l) => l.code))('%s: jede Woche steht als Ganzes, der Satz ist derselbe', async (lang) => {
    await loadOverlay(lang)
    const t = dict(lang)
    for (const [vorlage, wochen] of [
      [t.einschrNaechste, [WERTE.spanne, WERTE.danach]],
      [t.einschrNurAlleDann, [WERTE.spanne]],
    ] as const) {
      const { container } = render(<SatzMitWochen vorlage={vorlage} werte={WERTE} />)
      const ohneNbsp = (s: string | null) => s?.replace(/\s/g, ' ')
      expect(ohneNbsp(container.textContent)).toBe(ohneNbsp(fill(vorlage, WERTE)))
      const stuecke = [...container.querySelectorAll('.am-stueck')]
      expect(stuecke.map((e) => ohneNbsp(e.textContent)?.replace(/[,،]$/, ''))).toEqual(wochen)
      // Hinter einem Kasten darf eine Zeile enden: Ein Komma danach stünde allein am Anfang der nächsten.
      for (const s of stuecke) expect(s.nextSibling?.textContent ?? '').not.toMatch(/^[,،.]/)
      cleanup()
    }
  })

  it('ein Satz ohne Woche bleibt ein Satz', () => {
    const { container } = render(<SatzMitWochen vorlage={dict('de').einschrNichtMit} werte={{ name: 'Clara Cohn' }} />)
    expect(container.innerHTML).toBe('nicht zusammen mit Clara Cohn')
  })
})
