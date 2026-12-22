import { copyText } from './clipboard'

/** Wie ein Text hinausgeht: über das Teilen des Geräts oder in die Zwischenablage. */
export type Weitergabe = 'teilen' | 'kopieren'

/**
 * **Einen fertigen Text weitergeben.** `'fertig'`, wenn er hinausging;
 * `'abgebrochen'`, wenn jemand das Teilen des Geräts wieder schloss — dann ging
 * nichts hinaus, und zu melden gibt es nichts. Sonst `'gescheitert'`: Safari
 * lässt das Teilen nur kurz nach dem Tipp zu, der nächste Tipp gelingt.
 */
export async function textWeitergeben(
  daten: { text: string; title?: string },
  art: Weitergabe,
): Promise<'fertig' | 'abgebrochen' | 'gescheitert'> {
  if (art === 'kopieren') return (await copyText(daten.text)) ? 'fertig' : 'gescheitert'
  try {
    await navigator.share(daten)
    return 'fertig'
  } catch (fehler) {
    return fehler instanceof DOMException && fehler.name === 'AbortError' ? 'abgebrochen' : 'gescheitert'
  }
}
