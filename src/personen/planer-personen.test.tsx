/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
import type { Dispatch } from 'react'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppAction,
  type AppState,
  useStaticStore,
} from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { emptyQualifications } from '../data/helpers'
import { darfAbwesenheitBearbeiten, darfPersonEntfernen } from '../data/rechte'
import type { Member, Person } from '../data/types'
import { dict } from '../i18n/ui'
import { NotizHinweisBlatt } from '../planen/NotizHinweisBlatt'

/**
 * **Der Planer pflegt die Personen** — und die Planer-Notiz.
 *
 * Der Betreiber: „planer sollen personen auch sehen können. sie müssen ja auch
 * einstellen können was eine person an aufgaben machen darf" — und auf
 * Nachfrage „Personen ganz bearbeiten". Beim Admin bleiben Rechte, Konten und
 * Anmelde-Links. Was hier verteidigt wird:
 *
 *  - Der Planer sieht keine Konto-Spur, keine Rechte-Schalter, keinen
 *    Anmeldestand und keine Links. Sie verwaltet der Admin; den Stand der
 *    Links könnte der Planer nicht einmal lesen, er stünde bei ihm falsch.
 *  - Eine Person **mit Konto** entfernt nur der Admin — beim Planer steht statt
 *    des Knopfs der Grund. Die Datenbank wiese ihn ab (`persons_pruefen`), und
 *    die Person stünde nach dem nächsten Laden wieder da.
 *  - Die Planer-Notiz: Karte im Detail, Blatt zum Schreiben, das erst beim
 *    Schließen übernimmt; leer geschlossen ist sie fort.
 */

vi.mock('../lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))

const { PersonenScreen } = await import('./PersonenScreen')

const t = dict('de')

const person = (id: string, fn: string, ln: string): Person => ({
  id, fn, ln, role: 'verkuendiger', female: false, priv: emptyQualifications(), grp: null,
})
const ANNA = person('p-a', 'Anna', 'Alt')
const BERND = person('p-b', 'Bernd', 'Brand') // mit Konto
const PERSONEN = [ANNA, BERND]
const konto = (personId: string | null, over: Partial<Member> = {}): Member => ({
  userId: `u-${personId}`, personId, email: '', admin: false, zuteiler: false, ...over,
})
// Bernds Konto, das eigene des Planers (ohne Person) — und ein Konto ohne Person.
const KONTEN: Member[] = [konto('p-b'), konto(null, { userId: 'u-ich', zuteiler: true }), konto(null, { userId: 'u-waise' })]

const PLANER = { admin: false, zuteiler: true, userId: 'u-ich' }
const ADMIN = { admin: true, zuteiler: false, userId: 'u-ich' }

function zustand(over: Partial<AppState> = {}): AppState {
  return {
    ...demoZustand(),
    screen: 'personen',
    dataStatus: 'ready', congregationId: 'c1', userId: 'u-ich',
    persons: PERSONEN, groups: [], members: KONTEN, anmeldeLinks: [],
    weeks: [], fsWeeks: [], absences: [], selectedPersonId: null,
    planerNotizen: {},
    ...over,
  }
}

function Buehne({ state, dispatch, children }: { state: AppState; dispatch: Dispatch<AppAction>; children: React.ReactNode }) {
  const store = useStaticStore(state)
  return (
    <AppDispatchContext.Provider value={dispatch}>
      <AppStoreContext.Provider value={store}>
        <AppStateContext.Provider value={state}>{children}</AppStateContext.Provider>
      </AppStoreContext.Provider>
    </AppDispatchContext.Provider>
  )
}

function zeige(over: Partial<AppState> = {}, inhalt: React.ReactNode = <PersonenScreen />) {
  const dispatch = vi.fn()
  return { dispatch, ...render(<Buehne state={zustand(over)} dispatch={dispatch}>{inhalt}</Buehne>) }
}

/** Eine Karte des Details, erkannt an ihrem Titel. */
const karte = (c: HTMLElement, titel: string) =>
  [...c.querySelectorAll<HTMLElement>('.karte')].find((k) => k.querySelector('.karte-titel')?.textContent === titel)
const knopf = (wo: HTMLElement, text: string) =>
  [...wo.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)
/** Das Blatt der Notiz — es liegt am Dokument, nicht im Bildschirm. */
const notizBlatt = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${t.planerNotiz}"]`)

beforeEach(() => {
  // Am Handy: Das Detail ersetzt die Liste.
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

describe('Die Liste beim Planer', () => {
  it('ohne Anmeldestand, ohne Links und ohne Konten ohne Person — beim Admin mit', () => {
    const planer = zeige(PLANER)
    const stand = (c: HTMLElement) => [...c.querySelectorAll('.personen-auswahl')].map((b) => b.textContent ?? '')
    expect(stand(planer.container).some((w) => w.includes(t.standAngemeldet))).toBe(false)
    expect(planer.container.textContent).not.toContain(t.kontenOhnePerson)
    expect(planer.container.querySelectorAll('.personen-zeile .punkt')).toHaveLength(0)
    // Die Personen selbst sieht er, und anlegen darf er.
    expect([...planer.container.querySelectorAll('.personen-name')].map((n) => n.textContent)).toEqual(['Alt, Anna', 'Brand, Bernd'])
    expect(planer.container.querySelector(`[aria-label="${t.personAnlegen}"]`)).not.toBeNull()
    cleanup()
    // Gegenprobe: Der Admin hat alles davon.
    const admin = zeige(ADMIN)
    expect(stand(admin.container).some((w) => w.includes(t.standAngemeldet))).toBe(true)
    expect(admin.container.textContent).toContain(t.kontenOhnePerson)
  })
})

describe('Das Detail beim Planer', () => {
  it('ohne Konto-Spur und Rechte, mit Planer-Notiz, Bereichen und Abwesenheiten', () => {
    const { container } = zeige({ ...PLANER, selectedPersonId: BERND.id })
    expect(container.querySelector('.konto-karte')).toBeNull()
    expect(karte(container, t.rechte)).toBeUndefined()
    expect(karte(container, t.planerNotiz)).toBeDefined()
    expect(karte(container, t.aufgabenbereiche)).toBeDefined()
    // Abwesenheiten trägt er auch für andere ein.
    expect(knopf(karte(container, t.abwesenheiten)!, t.abwEintragen)).toBeDefined()
  })

  it('Gegenprobe: Der Admin sieht Konto und Rechte', () => {
    const { container } = zeige({ ...ADMIN, selectedPersonId: BERND.id })
    expect(container.querySelector('.konto-karte')).not.toBeNull()
    expect(karte(container, t.rechte)).toBeDefined()
    expect(karte(container, t.planerNotiz)).toBeDefined()
  })

  it('eine Person mit Konto entfernt er nicht — statt des Knopfs steht der Grund', () => {
    const { container } = zeige({ ...PLANER, selectedPersonId: BERND.id })
    expect(knopf(container, t.persLoeschen)).toBeUndefined()
    expect(container.textContent).toContain(t.personMitKontoEntfernen)
  })

  it('eine Person ohne Konto entfernt er — und der Admin auch die mit Konto', () => {
    const ohne = zeige({ ...PLANER, selectedPersonId: ANNA.id })
    expect(knopf(ohne.container, t.persLoeschen)).toBeDefined()
    expect(ohne.container.textContent).not.toContain(t.personMitKontoEntfernen)
    cleanup()
    const admin = zeige({ ...ADMIN, selectedPersonId: BERND.id })
    expect(knopf(admin.container, t.persLoeschen)).toBeDefined()
  })
})

describe('Die Planer-Notiz im Detail', () => {
  it('ohne Notiz: der Hinweis, was sie ist, und „Hinzufügen"', () => {
    const { container } = zeige({ ...PLANER, selectedPersonId: ANNA.id })
    const k = karte(container, t.planerNotiz)!
    expect(k.textContent).toContain(t.planerNotizHint)
    expect(knopf(k, t.hinzufuegenKnopf)).toBeDefined()
  })

  it('offline steht keine Karte da — die Momentaufnahme trägt keine Notizen', () => {
    // Sonst sagte die Karte „Hinzufügen", als hätte die Person keine Notiz.
    const offline = zeige({ ...PLANER, selectedPersonId: ANNA.id, staleAt: Date.now() - 3_600_000 })
    expect(karte(offline.container, t.planerNotiz)).toBeUndefined()
    // Gegenprobe: Die übrigen Karten stehen weiter da.
    expect(karte(offline.container, t.aufgabenbereiche)).toBeDefined()
  })

  it('mit Notiz: ihr Text, wie getippt, und „Ändern"', () => {
    const { container } = zeige({ ...PLANER, selectedPersonId: ANNA.id, planerNotizen: { [ANNA.id]: 'Schichtdienst\nnur gerade Wochen' } })
    const k = karte(container, t.planerNotiz)!
    expect(k.querySelector('.person-notiz-text')?.textContent).toBe('Schichtdienst\nnur gerade Wochen')
    expect(k.textContent).not.toContain(t.planerNotizHint)
    expect(knopf(k, t.aendern)).toBeDefined()
  })

  it('das Blatt übernimmt erst beim Schließen — nicht Buchstabe für Buchstabe', () => {
    const { container, dispatch } = zeige({ ...PLANER, selectedPersonId: ANNA.id, planerNotizen: { [ANNA.id]: 'alt' } })
    fireEvent.click(knopf(karte(container, t.planerNotiz)!, t.aendern)!)
    const feld = within(notizBlatt()!).getByRole('textbox') as HTMLTextAreaElement
    expect(feld.value).toBe('alt')
    expect(feld.maxLength).toBe(500)
    fireEvent.change(feld, { target: { value: 'nur gerade Wochen' } })
    expect(dispatch).not.toHaveBeenCalled()
    fireEvent.click(knopf(notizBlatt()!, t.fertig)!)
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'planerNotizSetzen', personId: ANNA.id, notiz: 'nur gerade Wochen' })
  })

  it('leer geschlossen ist sie fort; unverändert geschlossen geht nichts hinaus', () => {
    const { container, dispatch } = zeige({ ...PLANER, selectedPersonId: ANNA.id, planerNotizen: { [ANNA.id]: 'alt' } })
    fireEvent.click(knopf(karte(container, t.planerNotiz)!, t.aendern)!)
    fireEvent.click(knopf(notizBlatt()!, t.fertig)!)
    expect(dispatch).not.toHaveBeenCalled()
    fireEvent.click(knopf(karte(container, t.planerNotiz)!, t.aendern)!)
    fireEvent.change(within(notizBlatt()!).getByRole('textbox'), { target: { value: '   ' } })
    fireEvent.click(knopf(notizBlatt()!, t.fertig)!)
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'planerNotizSetzen', personId: ANNA.id, notiz: '   ' })
  })

  it('verschwindet das Blatt ohne Schließen, gilt trotzdem, was dasteht', () => {
    const { container, dispatch, unmount } = zeige({ ...PLANER, selectedPersonId: ANNA.id })
    fireEvent.click(knopf(karte(container, t.planerNotiz)!, t.hinzufuegenKnopf)!)
    fireEvent.change(within(notizBlatt()!).getByRole('textbox'), { target: { value: 'fährt nur mit dem Bus' } })
    unmount()
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'planerNotizSetzen', personId: ANNA.id, notiz: 'fährt nur mit dem Bus' })
  })
})

describe('Wer welche Person entfernen und wessen Abwesenheiten er pflegen darf', () => {
  const quelle = (r: { admin: boolean; zuteiler: boolean }, personId: string | null = null) => ({ ...r, groups: [], personId, members: KONTEN })

  it('der Admin jede Person, der Planer nur eine ohne Konto, der Verkündiger keine', () => {
    expect(darfPersonEntfernen(quelle({ admin: true, zuteiler: false }), BERND.id)).toBe(true)
    expect(darfPersonEntfernen(quelle({ admin: false, zuteiler: true }), BERND.id)).toBe(false)
    expect(darfPersonEntfernen(quelle({ admin: false, zuteiler: true }), ANNA.id)).toBe(true)
    expect(darfPersonEntfernen(quelle({ admin: false, zuteiler: false }), ANNA.id)).toBe(false)
  })

  it('Abwesenheiten: Admin und Planer für jeden, sonst nur für sich', () => {
    expect(darfAbwesenheitBearbeiten(quelle({ admin: false, zuteiler: true }), ANNA.id)).toBe(true)
    expect(darfAbwesenheitBearbeiten(quelle({ admin: true, zuteiler: false }), ANNA.id)).toBe(true)
    expect(darfAbwesenheitBearbeiten(quelle({ admin: false, zuteiler: false }, BERND.id), ANNA.id)).toBe(false)
    expect(darfAbwesenheitBearbeiten(quelle({ admin: false, zuteiler: false }, BERND.id), BERND.id)).toBe(true)
  })
})

describe('Nach „Automatisch": das Blatt mit den Notizen', () => {
  it('nennt je Person Name und ganze Notiz — „Fertig" schließt es', () => {
    const { dispatch } = zeige(
      { ...PLANER, planerNotizen: { [ANNA.id]: 'nur gerade Wochen', [BERND.id]: 'nicht vor 10 Uhr' } },
      <NotizHinweisBlatt personen={[BERND.id, ANNA.id]} />,
    )
    const blatt = document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${t.notizHinweisTitel}"]`)!
    expect(blatt.textContent).toContain(t.notizHinweisText)
    const zeilen = [...blatt.querySelectorAll('.notiz-hinweis-zeile')].map((z) => [
      z.querySelector('.notiz-hinweis-name')?.textContent,
      z.querySelector('.zuteilen-notiz-text')?.textContent,
    ])
    expect(zeilen).toEqual([
      ['Bernd Brand', `${t.planerNotiz}: nicht vor 10 Uhr`],
      ['Anna Alt', `${t.planerNotiz}: nur gerade Wochen`],
    ])
    // Hier ganz — gekürzt wird nur im Zuteilen-Blatt.
    expect(blatt.querySelectorAll('.is-gekuerzt')).toHaveLength(0)
    fireEvent.click(knopf(blatt, t.fertig)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'notizHinweisWeg' })
  })

  it('wer inzwischen keine Notiz mehr hat oder fort ist, fällt heraus — bleibt niemand, steht kein Blatt da', () => {
    zeige({ ...PLANER, planerNotizen: { [ANNA.id]: 'nur gerade Wochen' } }, <NotizHinweisBlatt personen={['p-fort', BERND.id, ANNA.id]} />)
    const namen = [...document.querySelectorAll('.notiz-hinweis-name')].map((n) => n.textContent)
    expect(namen).toEqual(['Anna Alt'])
    cleanup()
    zeige({ ...PLANER, planerNotizen: {} }, <NotizHinweisBlatt personen={[ANNA.id]} />)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})
