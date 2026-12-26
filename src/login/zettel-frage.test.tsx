/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApp, type AppState } from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { fill } from '../i18n/useT'
import { dict } from '../i18n/ui'

/**
 * **Ein Zettel-Code bei bestehender Anmeldung** (`#code=…`, mit der Kamera
 * gescannt): Die App fragt, als wen man angemeldet sein will — sie bleibt nicht
 * still beim bisherigen Konto.
 */

/** Was der Reihe nach geschah — am Wechsel zählt die Reihenfolge. */
const ablauf: string[] = []
const sitzung = { wert: { user: { id: 'konto-a' } } as { user: { id: string } } | null }
type Antwort = { data: unknown; error: unknown }
const invoke = vi.fn(async (_name: string, _opts: { body: Record<string, unknown> }): Promise<Antwort> => ({ data: {}, error: null }))

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: sitzung.wert }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: async () => {
        ablauf.push('abgemeldet')
        return { error: null }
      },
      setSession: async () => {
        ablauf.push('neue Sitzung')
        return { error: null }
      },
    },
    functions: { invoke: (name: string, opts: { body: Record<string, unknown> }) => invoke(name, opts) },
  },
}))
vi.mock('../lib/push-abo', () => ({
  pushAboAbgleichen: async () => {},
  pushAboBeenden: async () => {},
  pushAboLoesen: async () => {
    ablauf.push('Push gelöst')
  },
}))
vi.mock('../app/hydrate', () => ({
  loadAndHydrate: async () => {},
  letztenStandZeigen: () => {},
  momentaufnahmeZeigen: () => false,
}))

const { AppProvider } = await import('../app/store')
const { ZettelFrage } = await import('./ZettelFrage')
const { anmeldeAdresseVergessen } = await import('./anmelde-adresse')

const t = dict('de')
// Blätter fragen beim Herunterwischen, ob sie am Schreibtisch sitzen.
window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as typeof window.matchMedia

const PERSON = demoZustand().persons[0]!
const ICH = `${PERSON.fn} ${PERSON.ln}`

/** Die Antwort der Function auf „wem gehört der Code". */
let pruefung: Record<string, unknown>
let einloesen: () => Promise<Antwort>

const abgewiesen = (grund: string): Antwort => ({ data: null, error: { message: 'non-2xx', context: { json: async () => ({ error: grund }) } } })

beforeEach(() => {
  ablauf.length = 0
  sitzung.wert = { user: { id: 'konto-a' } }
  pruefung = { ok: true, name: 'Konto B', versammlung: 'Musterstadt' }
  einloesen = async () => ({ data: { sitzung: { access_token: 'z', refresh_token: 'r' } }, error: null })
  invoke.mockReset().mockImplementation(async (_name, { body }) => {
    if (body.pruefen) return { data: pruefung, error: null }
    ablauf.push('eingelöst')
    return einloesen()
  })
  window.history.replaceState(null, '', '/#code=K7RD2QWM')
  anmeldeAdresseVergessen()
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

let zustand: AppState
function Zeuge() {
  zustand = useApp().state
  return null
}

async function starte() {
  const start = (): AppState => ({ ...demoZustand(), screen: 'login', userId: 'konto-a', personId: PERSON.id, toast: null })
  const bild = render(
    <AppProvider start={start}>
      <ZettelFrage />
      <Zeuge />
    </AppProvider>,
  )
  await act(async () => void (await new Promise((r) => setTimeout(r, 20))))
  return bild
}

const knopf = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)

describe('Zettel-Code, während schon jemand angemeldet ist', () => {
  it('fragt mit beiden Namen; der Code steht nicht mehr in der Adresse, eingelöst ist noch nichts', async () => {
    await starte()
    expect(document.body.textContent).toContain(fill(t.zettelGehoert, { name: 'Konto B' }))
    expect(knopf(fill(t.zettelAnmelden, { name: 'Konto B' }))).toBeDefined()
    expect(knopf(fill(t.zettelBleiben, { name: ICH }))).toBeDefined()
    expect(location.hash).toBe('')
    expect(ablauf).toEqual([])
  })

  it('„angemeldet bleiben": Die Frage ist fort, nichts eingelöst, nichts abgemeldet', async () => {
    await starte()
    fireEvent.click(knopf(fill(t.zettelBleiben, { name: ICH }))!)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(ablauf).toEqual([])
    expect(zustand.screen).not.toBe('login')
  })

  it('„als B anmelden": erst einlösen, dann ordentlich abmelden, dann die neue Sitzung', async () => {
    await starte()
    fireEvent.click(knopf(fill(t.zettelAnmelden, { name: 'Konto B' }))!)
    await waitFor(() => expect(ablauf).toEqual(['eingelöst', 'Push gelöst', 'abgemeldet', 'neue Sitzung']))
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
    expect(zustand.screen).toBe('start')
    expect(zustand.welcomePending).toBe(true)
  })

  it('gilt der Code beim Einlösen nicht mehr, bleibt A angemeldet und erfährt es', async () => {
    einloesen = async () => abgewiesen('abgelaufen')
    await starte()
    fireEvent.click(knopf(fill(t.zettelAnmelden, { name: 'Konto B' }))!)
    await waitFor(() => expect(zustand.toast?.text).toBe(t.codeAbgelaufen))
    expect(ablauf).toEqual(['eingelöst'])
    expect(zustand.screen).not.toBe('login')
  })

  it('der eigene Zettel fragt nichts', async () => {
    pruefung = { ok: true, name: ICH, versammlung: 'Musterstadt', selbst: true }
    await starte()
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('offline sagt sie es, statt zu schweigen — „Erneut versuchen" fragt, sobald das Netz da ist', async () => {
    const netz = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await starte()
    expect(document.body.textContent).toContain(t.zettelKeinNetz)
    expect(invoke).not.toHaveBeenCalled()
    netz.mockReturnValue(true)
    fireEvent.click(knopf(t.stErneut)!)
    await waitFor(() => expect(document.body.textContent).toContain(fill(t.zettelGehoert, { name: 'Konto B' })))
  })

  it('Gegenprobe: ohne Anmeldung gehört der Code der Anmeldeseite', async () => {
    sitzung.wert = null
    await starte()
    expect(invoke).not.toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})
