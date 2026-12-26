import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * **Die Naht vom Einspielen über den Lader bis zum echten Client.**
 *
 * `hydrate.test.ts` ersetzt den Lader, `data-load.test.ts` den Client samt
 * `rpc`. Dazwischen fuhr niemand: Dass `rpc()` auch beim Lesen ein POST ist und
 * jedes Laden damit ein zweites auslöste, sah keine der beiden Seiten. Hier ist
 * nur das Netz erfunden — supabase-js, der zählende `fetch`, der Lader und
 * `loadAndHydrate` sind die echten.
 */
const netz = vi.hoisted(() => ({
  anfragen: [] as string[],
  /** Die Zeile in `members`, die das Konto sieht — `null`: keine. */
  mitglied: null as Record<string, unknown> | null,
  /** Wie supabase-js die Anfrage unterschrieben hat: mit dem Token des Kontos oder dem öffentlichen Schlüssel. */
  unterschrift: [] as string[],
  /** Die Zeilen der Tabellen, die eine Probe braucht. */
  tabellen: {} as Record<string, Record<string, unknown>[]>,
  /** Hält die Antwort auf `weeks` an, bis die Probe sie freigibt. */
  wochenTor: null as Promise<void> | null,
}))

/** Ein Token, das noch eine Stunde gilt. */
const TOKEN = vi.hoisted(() => {
  const teil = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  return `${teil({ alg: 'HS256' })}.${teil({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 })}.x`
})
const speicher = vi.hoisted(() => new Map<string, string>())

vi.mock('../lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  const { verfolgterFetch } = await import('../lib/schreiben-unterwegs')
  /** Wie die Datenbank: geschrieben wird nur auf dem Stand, den der Aufruf nennt. */
  const wocheSpeichern = ({ p_start, p_stand, p_data }: Record<string, unknown>): { stand: string }[] => {
    const zeile = netz.tabellen.weeks?.find((w) => w.start === p_start && w.updated_at === p_stand)
    if (!zeile) return []
    Object.assign(zeile, { data: p_data, updated_at: `${String(p_stand)}+` })
    return [{ stand: String(zeile.updated_at) }]
  }
  const erfunden: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const kopf = new Headers(init?.headers)
    // Der Anmeldedienst antwortet nicht: Ein abgelaufenes Token bleibt abgelaufen.
    if (url.pathname.startsWith('/auth/')) return new Response('{}', { status: 503 })
    const tabelle = url.pathname.replace('/rest/v1/', '')
    netz.anfragen.push(`${(init?.method ?? 'GET').toUpperCase()} ${tabelle}`)
    const alsKonto = kopf.get('authorization') === `Bearer ${TOKEN}`
    netz.unterschrift.push(alsKonto ? 'konto' : 'anon')
    if (tabelle === 'weeks') await netz.wochenTor
    if (tabelle === 'rpc/woche_speichern') return Response.json(wocheSpeichern(JSON.parse(String(init?.body))))
    // Wie RLS: Dem öffentlichen Schlüssel fehlt die Zeile, ohne Fehler.
    const zeilen = tabelle === 'members' && netz.mitglied && alsKonto ? [netz.mitglied] : (netz.tabellen[tabelle] ?? [])
    const einzeln = kopf.get('accept')?.includes('vnd.pgrst.object')
    return new Response(JSON.stringify(einzeln ? (zeilen[0] ?? null) : zeilen), {
      status: 200,
      headers: { 'content-type': 'application/json', 'content-range': '*/0' },
    })
  }
  return {
    supabase: createClient('https://beispiel.supabase.co', 'oeffentlich', {
      auth: {
        autoRefreshToken: false,
        persistSession: true,
        storageKey: 'probe',
        storage: {
          getItem: (k) => speicher.get(k) ?? null,
          setItem: (k, v) => void speicher.set(k, v),
          removeItem: (k) => void speicher.delete(k),
        },
      },
      global: { fetch: verfolgterFetch(erfunden) },
    }),
  }
})

import type { AppAction, AppState } from './context'
import { loadAndHydrate } from './hydrate'
import { initialState } from './init'
import { persist } from './persist'
import { reducer } from './reducer'
import { loadCongregationData } from '../lib/daten/laden'
import { buildDemoWeeks } from '../../tests/testdaten/testdaten'

const sitzungAblegen = (laeuftAb: number): void => {
  speicher.set(
    'probe',
    JSON.stringify({ access_token: TOKEN, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: laeuftAb, user: { id: 'u1' } }),
  )
}
const inEinerStunde = (): number => Math.floor(Date.now() / 1000) + 3600

beforeEach(() => {
  netz.anfragen.length = 0
  netz.unterschrift.length = 0
  netz.mitglied = { congregation_id: 'c1', person_id: 'p1', admin: false, zuteiler: false }
  netz.tabellen = {}
  netz.wochenTor = null
  sitzungAblegen(inEinerStunde())
})

describe('Ein Laden bis zum echten Client', () => {
  it('holt jede Tabelle einmal und spielt einmal ein', async () => {
    const aktionen: AppAction['type'][] = []
    await loadAndHydrate((a) => aktionen.push(a.type), 'u1')
    expect(aktionen).toEqual(['setDataStatus', 'hydrate'])
    expect(netz.anfragen.filter((a) => a === 'GET weeks')).toHaveLength(1)
    // Was kein GET ist, zählt als Schreiben und löst ein zweites Laden aus.
    expect(netz.anfragen.filter((a) => !a.startsWith('GET '))).toEqual([])
  })

  /*
   * Ein stilles Nachladen läuft, und der Planer tippt weiter. Was in den letzten
   * Augenblicken vor der Antwort noch gebündelt wartet, verwarf das Einspielen:
   * Der Text sprang zurück, und niemand erfuhr davon.
   */
  it('was während des Ladens getippt wurde, geht noch hinaus — auf dem Stand, auf dem es beruht', async () => {
    netz.mitglied = { congregation_id: 'c1', person_id: 'p1', admin: true, zuteiler: false }
    netz.tabellen.weeks = [{ start: '2026-09-07', data: buildDemoWeeks()[0], updated_at: 's1' }]
    let zustand: AppState = initialState()
    const dispatch = (aktion: AppAction): void => {
      const vorher = zustand
      zustand = reducer(vorher, aktion)
      persist(vorher, zustand, aktion)
    }
    await loadAndHydrate(dispatch, 'u1')

    let oeffnen = (): void => {}
    netz.wochenTor = new Promise((weiter) => (oeffnen = weiter))
    const laden = loadAndHydrate(dispatch, 'u1', { silent: true })
    await vi.waitFor(() => expect(netz.anfragen.filter((a) => a === 'GET weeks')).toHaveLength(2))
    dispatch({ type: 'terminAdd' })
    const id = zustand.weeks[0]!.termine![0]!.id
    dispatch({ type: 'terminUpdate', id, patch: { title: 'Reinigungstag' } })
    oeffnen()
    await laden

    const titel = (woche: unknown) => (woche as { termine?: { title: string }[] }).termine?.map((t) => t.title)
    expect(titel(netz.tabellen.weeks[0]!.data)).toEqual(['Reinigungstag'])
    expect(titel(zustand.weeks[0])).toEqual(['Reinigungstag'])
  })

  it('das Konto selbst sieht keine Mitgliedschaft → no-membership', async () => {
    netz.mitglied = null
    expect(await loadCongregationData('u1')).toEqual({ ok: false, reason: 'no-membership' })
    expect(netz.unterschrift).toEqual(['konto'])
  })

  it('lässt sich das Token nicht erneuern, ist es ein Fehler und kein Abmelden', async () => {
    vi.useFakeTimers()
    try {
      sitzungAblegen(Math.floor(Date.now() / 1000) - 60)
      const laden = loadCongregationData('u1')
      // auth-js versucht es rund eine halbe Minute lang mit wachsenden Pausen.
      await vi.advanceTimersByTimeAsync(60_000)
      const ergebnis = await laden
      // Die Anfrage ging mit dem öffentlichen Schlüssel hinaus — genau das ist die Lage.
      expect(netz.unterschrift).toEqual(['anon'])
      expect(ergebnis).toMatchObject({ ok: false, reason: 'error' })
    } finally {
      vi.useRealTimers()
    }
  })
})
