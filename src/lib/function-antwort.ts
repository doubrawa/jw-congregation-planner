/** Was eine Function in einer Fehlerantwort mitschickt — die Felder, nach denen die App fragt. */
export interface FehlerAntwort {
  /** Der Grund als Kennung (`ungueltig`, `voll` …) oder eine Meldung für die Konsole. */
  error?: string
  /** Eine genauere Kennung, wo `error` ein Satz ist (Import: `sprache-fehlt`). */
  code?: string
  /** Import: Für diese Woche gibt es noch kein Programm. */
  ende?: boolean
}

/** Die Antwort hinter dem Fehler — `undefined`, wenn gar keine kam. */
function antwortVon(error: unknown): { json?: () => Promise<unknown> } | undefined {
  return (error as { context?: { json?: () => Promise<unknown> } } | null)?.context
}

/**
 * **Kam überhaupt keine Antwort?** Kein Netz: supabase-js legt dann den Fehler
 * von `fetch` hinter `error.context`, sonst die Antwort des Servers. Ohne sie
 * weiß die App nicht, ob der Aufruf ankam — und ein Nachladen scheiterte ebenso.
 */
export function ohneAntwort(error: unknown): boolean {
  return typeof antwortVon(error)?.json !== 'function'
}

/**
 * **Was eine Function zu einer Antwort mit Status ≠ 2xx sagt.**
 * `functions.invoke` meldet dann selbst nur einen festen englischen Satz und
 * legt die Antwort hinter `error.context`. Ohne lesbare Antwort — kein Netz,
 * kein JSON — bleibt `null`.
 *
 * Stand bis zum 16.10.2026 dreimal als Abschrift da: beim Import, bei den
 * Trolleys und beim Anmelden (Review, App #6).
 */
export async function fehlerAntwort(error: unknown): Promise<FehlerAntwort | null> {
  const body = await antwortVon(error)?.json?.().catch(() => null)
  return body && typeof body === 'object' ? (body as FehlerAntwort) : null
}
