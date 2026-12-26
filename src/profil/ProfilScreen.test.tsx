/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { bestaetigen } from '../../tests/zwei-tipps'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { FONT_SCALES, THEME_LIST } from '../data/constants'
import { emptyQualifications } from '../data/helpers'
import { APP_LANGS } from '../i18n/langs'
import { dict, loadOverlay } from '../i18n/ui'
import type { Member, Person } from '../data/types'
import { HANDBUCH } from './handbuch'

/**
 * **Das Profil — der einzige Ort, an dem jeder Nutzer etwas einstellen kann.**
 *
 * Es ist der Screen, den ein Verkündiger am ehesten öffnet, und er trägt vier
 * Geräte-Einstellungen (Farbschema, Schriftgröße, Sprache, Push) sowie das
 * Abmelden. Drei Zusicherungen daran sind es wert, gemessen zu werden:
 *
 * - Der **Push-Schalter** darf nur da stehen, wo Push wirklich geht. Auf iOS
 *   im Browser steht stattdessen der Hinweis, dass die App erst installiert
 *   werden muss — ein toter Schalter wäre dort schlimmer als keiner.
 * - Der **Schriftgrößen-Regler** hat feste Stufen. Ein unbekannter Wert aus
 *   altem localStorage darf ihn nicht auf −1 setzen.
 * - Die **Gesten-Diagnose** ist absichtlich schwer erreichbar (fünf Antipper).
 *   Fände man sie versehentlich, stünde ein unübersetztes Protokoll im Profil.
 */

const promptInstall = vi.fn(() => Promise.resolve())
const performLogout = vi.fn()
const push = {
  angemeldet: true, supported: true, needsInstall: false, subscribed: false,
  enable: vi.fn(() => Promise.resolve(true)),
  disable: vi.fn(() => Promise.resolve()),
}
const installAvail = { wert: false }

vi.mock('../lib/install', () => ({ promptInstall: () => promptInstall() }))
vi.mock('../lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))
vi.mock('../lib/abmelden', () => ({ performLogout: (d: unknown) => performLogout(d) }))
vi.mock('../components/usePush', () => ({
  usePush: () => push,
  useInstallAvailable: () => installAvail.wert,
}))

const kalenderStand = vi.fn(async () => ({ erstelltAt: '2026-11-22T10:00:00Z', abgerufenAt: null }) as null | { erstelltAt: string; abgerufenAt: null })
vi.mock('../lib/kalender', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  kalenderStand: () => kalenderStand(),
}))

const { ProfilScreen } = await import('./ProfilScreen')

const t = dict('de')

const ICH: Person = {
  id: 'p-a', fn: 'Anton', ln: 'Alt', role: 'verkuendiger', female: false,
  priv: emptyQualifications(),
}
const MITGLIED: Member[] = [{ userId: 'u1', personId: 'p-a', email: 'anton@example.org', admin: false, zuteiler: false }]

function zeige(over: Partial<AppState> = {}) {
  const dispatch = vi.fn()
  const state: AppState = {
    ...demoZustand(),
    screen: 'profil', dataStatus: 'ready',
    congregationId: 'c1', userId: 'u1', personId: 'p-a',
    persons: [ICH], members: MITGLIED,
    congregation: { name: 'Nordheim', hall: 'Saal', times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
    ...over,
  }
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>
            <ProfilScreen />
          </AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  return { dispatch, ...render(<Buehne />) }
}

const knopf = (c: HTMLElement, text: string) => [...c.querySelectorAll('button')].find((b) => b.textContent === text)
const sprachwahl = (c: HTMLElement) => c.querySelector<HTMLSelectElement>('.profil-sprache select')!
const schriftKnoepfe = (c: HTMLElement) => [...c.querySelectorAll<HTMLButtonElement>('.profil-schriftwahl button')]
const stufe = (c: HTMLElement) => c.querySelector('.profil-schrift-stufe')?.textContent

beforeEach(() => {
  Object.assign(push, { angemeldet: true, supported: true, needsInstall: false, subscribed: false })
  push.enable.mockClear()
  push.disable.mockClear()
  installAvail.wert = false
  promptInstall.mockClear()
  performLogout.mockClear()
})
afterEach(cleanup)

describe('Wer bin ich, wo bin ich', () => {
  it('nennt Initialen, Name und Konto-Adresse', () => {
    const { container } = zeige()
    expect(container.querySelector('.profil-bild')?.textContent).toBe('AA')
    expect(container.querySelector('h1')?.textContent).toBe('Anton Alt')
    expect(container.querySelector('.profil-wer')?.textContent).toContain('anton@example.org')
  })

  it('ohne verknüpfte Person steht „Profil" statt „undefined"', () => {
    const { container } = zeige({ personId: null })
    expect(container.querySelector('h1')?.textContent).toBe(t.navProfil)
  })

  it('ohne Konto-Adresse (Demo) entfällt die Zeile ganz', () => {
    const { container } = zeige({ members: [] })
    expect(container.querySelector('.profil-wer [dir="ltr"]')).toBeNull()
  })

  it('die Adresse steht von links nach rechts — auch in einer RTL-Oberfläche', () => {
    // Eine E-Mail-Adresse ist keine Sprache; auf Arabisch stünde sie sonst verdreht.
    const { container } = zeige()
    expect(container.querySelector('.profil-wer [dir="ltr"]')?.textContent).toBe('anton@example.org')
  })

  it('„Abmelden" fragt erst nach, dann meldet es ab', () => {
    // Seit dem 4.10.2026 mit Rückfrage („Wirklich abmelden?").
    const { container, dispatch } = zeige()
    const knopf = [...container.querySelectorAll('button')].find((b) => b.textContent === t.abmelden)!
    fireEvent.click(knopf)
    expect(performLogout).not.toHaveBeenCalled()
    expect(knopf.textContent).toBe(t.abmeldenSicher)
    bestaetigen(knopf)
    expect(performLogout).toHaveBeenCalledWith(dispatch)
  })
})

describe('Push-Mitteilungen', () => {
  it('der Schalter steht da, wo Push geht — und meldet den Zustand', () => {
    const { container } = zeige()
    const schalter = container.querySelector('[role="switch"]')!
    expect(schalter.getAttribute('aria-checked')).toBe('false')
    expect(schalter.getAttribute('aria-label')).toBe(t.pushLbl)
  })

  it('ein Tipp schaltet ein', () => {
    const { container } = zeige()
    fireEvent.click(container.querySelector('[role="switch"]')!)
    expect(push.enable).toHaveBeenCalled()
  })

  it('und noch einer wieder aus', () => {
    push.subscribed = true
    const { container } = zeige()
    expect(container.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(container.querySelector('[role="switch"]')!)
    expect(push.disable).toHaveBeenCalled()
  })

  it('auf iOS im Browser steht statt des Schalters der Installations-Hinweis', () => {
    // Ein Schalter, der dort nichts bewirkt, wäre schlimmer als keiner.
    Object.assign(push, { supported: false, needsInstall: true })
    const { container } = zeige()
    expect(container.querySelector('[role="switch"]')).toBeNull()
    expect(container.textContent).toContain(t.pushIosHint)
  })

  it('ohne angemeldetes Konto gibt es weder Schalter noch Hinweis — es gibt kein Abo dafür', () => {
    Object.assign(push, { angemeldet: false, needsInstall: true })
    const { container } = zeige({ userId: null })
    expect(container.querySelector('[role="switch"]')).toBeNull()
    expect(container.textContent).not.toContain(t.pushIosHint)
  })

  it('kann der Browser gar nichts davon, steht nichts da', () => {
    Object.assign(push, { supported: false, needsInstall: false })
    const { container } = zeige()
    expect(container.querySelector('[role="switch"]')).toBeNull()
    expect(container.textContent).not.toContain(t.pushIosHint)
  })
})

describe('App installieren', () => {
  it('wird nur angeboten, wenn der Browser es kann', () => {
    expect(knopf(zeige().container, t.appInstallieren)).toBeUndefined()
    cleanup()
    installAvail.wert = true
    expect(knopf(zeige().container, t.appInstallieren)).toBeDefined()
  })

  it('ein Tipp startet die Installation', () => {
    installAvail.wert = true
    const { container } = zeige()
    fireEvent.click(knopf(container, t.appInstallieren)!)
    expect(promptInstall).toHaveBeenCalled()
  })
})

describe('Erste Schritte (22.10.2026)', () => {
  it('der Film ist im Profil immer zu finden — auch wenn die Karte auf Start schon fort ist', () => {
    // Der Film fragt nach „Bewegung reduzieren"; jsdom kennt matchMedia nicht.
    // Nur für diese Probe — die übrigen laufen wie bisher ohne.
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
    localStorage.setItem('ersteSchritteWeg', '1')
    try {
      const { container } = zeige()
      fireEvent.click(knopf(container, t.ersteSchritte)!)
      expect(document.querySelector(`[role="dialog"][aria-label="${t.ersteSchritte}"]`)).not.toBeNull()
    } finally {
      localStorage.removeItem('ersteSchritteWeg')
      vi.unstubAllGlobals()
    }
  })
})

/**
 * **Das Handbuch aus der App öffnen** (1.11.2026). Bis dahin führte kein Weg
 * dorthin — der Betreiber fragte, und die Antwort war nein. Entschieden hat er:
 * Verweise auf GitHub, im Profil neben „Erste Schritte", das Handbuch für
 * Planer nur für die, die planen dürfen, und in jeder Sprache — mit dem
 * Hinweis, dass es Deutsch ist.
 */
describe('Handbuch (1.11.2026)', () => {
  /** Die Karte mit den Verweisen — an ihnen gefunden, der Titel hängt an der Sprache. */
  const karte = (c: HTMLElement) => c.querySelector('a[hreflang="de"]')?.closest('section') ?? undefined
  const verweise = (c: HTMLElement) =>
    [...(karte(c)?.querySelectorAll('a') ?? [])].map((a) => [a.textContent, a.getAttribute('href')])

  it('der Verkündiger findet sein Handbuch — es öffnet sich außerhalb der App', () => {
    const { container } = zeige({ admin: false, zuteiler: false })
    expect(verweise(container)).toEqual([[t.handbuchVerkuendiger, HANDBUCH.verkuendiger]])
    const a = karte(container)!.querySelector('a')!
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    expect(a.getAttribute('hreflang')).toBe('de')
  })

  it('wer planen darf, bekommt das Handbuch für Planer dazu — Planer wie Admin', () => {
    for (const rechte of [{ admin: false, zuteiler: true }, { admin: true, zuteiler: false }]) {
      expect(verweise(zeige(rechte).container), JSON.stringify(rechte)).toEqual([
        [t.handbuchVerkuendiger, HANDBUCH.verkuendiger],
        [t.handbuchPlaner, HANDBUCH.planer],
      ])
      cleanup()
    }
  })

  it('steht über „Erste Schritte" — beides Hilfe', () => {
    const { container } = zeige()
    const film = knopf(container, t.ersteSchritte)!
    expect(karte(container)!.compareDocumentPosition(film) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('auf Deutsch ohne Hinweis, in jeder anderen Sprache sagt der Titel, dass es Deutsch ist', () => {
    expect(karte(zeige({ lang: 'de' }).container)?.querySelector('h2')?.textContent).toBe('Handbuch')
    cleanup()
    const en = dict('en')
    const { container } = zeige({ lang: 'en', admin: false, zuteiler: false })
    expect(karte(container)?.querySelector('h2')?.textContent).toBe('User guide (in German)')
    expect(verweise(container)).toEqual([[en.handbuchVerkuendiger, HANDBUCH.verkuendiger]])
  })

  it('der Hinweis steht in jeder Sprache außer Deutsch — als ganzer Titel, in Klammern (Review 1.11.2026)', async () => {
    // Zusammengesetzt aus dem Sprachnamen der App hieß es „(Allemand)",
    // „(Tedesco)": Das sind Listenformen. Jetzt trägt jede Sprache ihren Titel
    // samt Hinweis selbst — und keine darf ihn verlieren. Die Wörterbücher
    // außer en kommen nachgeladen; ohne `loadOverlay` läse `dict` überall den
    // englischen Rückfall (die Gegenprobe am arabischen Titel blieb so grün).
    await Promise.all(APP_LANGS.map(({ code }) => loadOverlay(code)))
    for (const { code } of APP_LANGS.filter((l) => l.code !== 'de')) {
      expect(dict(code).handbuch, code).toMatch(/\S \(.+\)$/)
    }
    expect(t.handbuch).not.toContain('(')
  })

  it('eine Karte wie die übrigen im Profil — keine eigene Landmarke (Review 1.11.2026)', () => {
    expect(karte(zeige().container)?.getAttribute('aria-labelledby')).toBeNull()
  })
})

describe('Darstellung (T121): Dunkel, Hell, Automatisch', () => {
  /** Die Knöpfe der Wahl „Darstellung", in ihrer Reihenfolge. */
  const knoepfe = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${t.darstellung}"] button`)]

  it('alle drei stehen zur Wahl, in der Reihenfolge des Entwurfs und mit Namen aus dem Wörterbuch', () => {
    const { container } = zeige()
    expect(knoepfe(container).map((k) => k.textContent)).toEqual([t.themeDunkel, t.themeHell, t.themeAuto])
    expect(THEME_LIST.map((o) => o.key)).toEqual(['dunkel', 'hell', 'auto'])
  })

  it('die eingestellte ist gedrückt, ein Tipp auf eine andere schlägt durch', () => {
    const { container, dispatch } = zeige({ theme: 'hell' })
    const [dunkel, hell, auto] = knoepfe(container)
    expect(hell!.getAttribute('aria-pressed')).toBe('true')
    expect([dunkel, auto].map((k) => k!.getAttribute('aria-pressed'))).toEqual(['false', 'false'])
    fireEvent.click(auto!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setTheme', theme: 'auto' })
  })
})

/**
 * **Schriftgröße: fünf Knöpfe, jeder mit einem „A" in seiner Größe.** Hier
 * stellt ein, wer schlecht sieht — oft mit unsicherer Hand. Ein Schieberegler
 * war dafür das kleinste Ziel der ganzen App (16 px hoch), und die beiden „A"
 * daneben sahen aus wie Knöpfe, taten aber nichts.
 */
describe('Schriftgröße', () => {
  const namen = [t.schriftKlein, t.schriftStandard, t.schriftGross, t.schriftGroesser, t.schriftSehrGross]

  it('je Stufe ein Knopf, von klein nach groß — jeder heißt wie seine Stufe', () => {
    const { container } = zeige()
    expect(schriftKnoepfe(container).map((k) => k.getAttribute('aria-label'))).toEqual(namen)
    expect(schriftKnoepfe(container)).toHaveLength(FONT_SCALES.length)
    expect(container.querySelector('.profil-schrift input[type="range"]')).toBeNull()
  })

  it('jedes „A" steht in der Größe seiner Stufe — das kleinste vorn, das größte hinten, unabhängig von der gewählten', () => {
    const groessen = (c: HTMLElement) => schriftKnoepfe(c).map((k) => parseFloat(k.querySelector('span')!.style.fontSize))
    const beiStandard = groessen(zeige().container)
    expect(beiStandard).toEqual([...beiStandard].sort((a, b) => a - b))
    expect(new Set(beiStandard).size).toBe(FONT_SCALES.length)
    expect(beiStandard[4]! / beiStandard[1]!).toBeCloseTo(FONT_SCALES[4]! / FONT_SCALES[1]!, 5)
    cleanup()
    // Wüchsen sie mit der gewählten Stufe, zeigte keines mehr, was sein Tipp bringt.
    expect(groessen(zeige({ fontScale: FONT_SCALES[4]! }).container)).toEqual(beiStandard)
  })

  it('ein Tipp setzt genau diese Stufe', () => {
    const { container, dispatch } = zeige()
    fireEvent.click(schriftKnoepfe(container)[3]!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'setFontScale', scale: FONT_SCALES[3] })
    fireEvent.click(schriftKnoepfe(container)[0]!)
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'setFontScale', scale: FONT_SCALES[0] })
  })

  it('die gewählte Stufe ist gedrückt — nur sie — und steht als Wort daneben', () => {
    // Ein unbekannter gespeicherter Wert kommt hier nicht an: Ihn fängt schon
    // der Start ab (`asFontScale`, init.test.ts).
    FONT_SCALES.forEach((fontScale, i) => {
      const { container } = zeige({ fontScale })
      expect(schriftKnoepfe(container).map((k) => k.getAttribute('aria-pressed'))).toEqual(
        FONT_SCALES.map((_, j) => String(j === i)),
      )
      expect(stufe(container)).toBe(namen[i])
      cleanup()
    })
  })
})

describe('App-Sprache', () => {
  it('führt alle Oberflächensprachen und steht auf der eingestellten', () => {
    const { container } = zeige({ lang: 'de' })
    const wahl = sprachwahl(container)
    expect(wahl.value).toBe('de')
    expect(wahl.querySelectorAll('option').length).toBe(APP_LANGS.length)
  })

  it('ein Wechsel schlägt durch', () => {
    const { container, dispatch } = zeige()
    fireEvent.change(sprachwahl(container), { target: { value: 'fr' } })
    expect(dispatch).toHaveBeenCalledWith({ type: 'setLang', lang: 'fr' })
  })
})

describe('Abwesenheiten (T121: im Profil statt unter „Meine Aufgaben")', () => {
  it('die eigenen, die anstehen — mit Zeitraum, Grund und ✕', () => {
    const { container } = zeige({
      absences: [
        { id: 'a1', personId: 'p-a', userId: 'u1', from: '2099-11-02', to: '2099-11-06', reason: 'Besuch' },
        { id: 'a2', personId: 'p-b', userId: 'u1', from: '2099-11-02', to: '2099-11-06', reason: 'Fremd' },
      ],
    })
    const zeilen = [...container.querySelectorAll('.abw-zeile')]
    expect(zeilen).toHaveLength(1)
    expect(zeilen[0]!.textContent).toContain('Besuch')
    expect(zeilen[0]!.querySelector('.entfernen')).not.toBeNull()
  })

  it('„Abwesenheit eintragen" steht darunter', () => {
    expect(knopf(zeige().container, t.abwEintragen)).toBeDefined()
  })
})

describe('Verwaltung (Admins, am Handy)', () => {
  it('Personen mit ihrer Zahl und die Einstellungen — ein Tipp führt hin', () => {
    const { container, dispatch } = zeige({ admin: true })
    const karte = container.querySelector('.profil-verwaltung')!
    expect(karte.textContent).toContain(t.navPersonen)
    fireEvent.click(knopf(container, t.navEinstellungen)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'einstellungen' })
  })

  it('ein Verkündiger sieht sie nicht', () => {
    expect(zeige({ admin: false }).container.querySelector('.profil-verwaltung')).toBeNull()
  })

  it('der Planer sieht die Personen — die Einstellungen nicht, die bleiben beim Admin', () => {
    const { container, dispatch } = zeige({ admin: false, zuteiler: true })
    const karte = container.querySelector('.profil-verwaltung')!
    expect(karte.textContent).toContain(t.navPersonen)
    expect(karte.textContent).not.toContain(t.navEinstellungen)
    // Der Knopf trägt neben dem Wort die Zahl der Personen.
    expect(karte.querySelectorAll('button')).toHaveLength(1)
    fireEvent.click(karte.querySelector('button')!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'personen' })
  })
})

describe('Die versteckte Gesten-Diagnose', () => {
  const bauZeile = (c: HTMLElement) => c.querySelector('.prof-build')!

  it('die Build-Kennung steht offen da — sie beantwortet „läuft hier die neueste Fassung?"', () => {
    const { container } = zeige()
    expect(bauZeile(container).textContent).toMatch(/^Build /)
  })

  it('vier Antipper zeigen noch nichts — sie ist absichtlich schwer erreichbar', () => {
    const { container } = zeige()
    for (let i = 0; i < 4; i++) fireEvent.click(bauZeile(container))
    expect(container.querySelector('.prof-diag')).toBeNull()
  })

  it('beim fünften erscheint das Protokoll', () => {
    const { container } = zeige()
    for (let i = 0; i < 5; i++) fireEvent.click(bauZeile(container))
    expect(container.querySelector('.prof-diag-text')).toBeTruthy()
  })

  it('es lässt sich aktualisieren, kopieren und leeren', async () => {
    const { container } = zeige()
    for (let i = 0; i < 5; i++) fireEvent.click(bauZeile(container))
    const knoepfe = [...container.querySelectorAll('.prof-diag-btns button')]
    expect(knoepfe.map((b) => b.textContent)).toEqual(['Aktualisieren', 'Kopieren', 'Leeren'])
    for (const b of knoepfe) fireEvent.click(b)
    await waitFor(() => expect(container.querySelector('.prof-diag-text')).toBeTruthy())
  })
})

/**
 * **Befristet (T124): Ansicht zum Testen.** Nur ein echtes Admin-Konto sieht
 * die Karte — auch dann noch, wenn es gerade als Verkündiger ansieht; sonst
 * gäbe es kein Zurück.
 */
describe('Ansicht zum Testen (T124)', () => {
  const karte = (c: HTMLElement) =>
    [...c.querySelectorAll('.profil-karte')].find((k) => k.querySelector('h2')?.textContent === t.ansichtTitel)
  const auswahl = (c: HTMLElement) => karte(c)!.querySelectorAll<HTMLSelectElement>('select')

  it('der Planer und der Verkündiger sehen sie nicht', () => {
    expect(karte(zeige({ admin: false, zuteiler: true }).container)).toBeUndefined()
    cleanup()
    expect(karte(zeige({ admin: false, zuteiler: false }).container)).toBeUndefined()
  })

  const GRUPPEN = [
    { id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null },
    { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null },
  ]

  it('der Admin wählt die Stufe — zuerst steht sein eigenes Recht da', () => {
    const { container, dispatch } = zeige({ admin: true, groups: GRUPPEN, persons: [{ ...ICH, grp: 'g1' }] })
    const [stufen] = auswahl(container)
    expect([...stufen!.options].map((o) => o.textContent)).toEqual([
      t.rolleKoordinator,
      t.rollePlaner,
      `${t.rolleGruppenaufseher} · Gruppe 1`,
      t.rolleVerkuendiger,
    ])
    expect(stufen!.value).toBe('admin')
    fireEvent.change(stufen!, { target: { value: 'verkuendiger' } })
    expect(dispatch).toHaveBeenCalledWith({ type: 'setAnsicht', ansicht: { stufe: 'verkuendiger', gruppe: null } })
  })

  it('als Gruppenaufseher die eigene Gruppe — eine andere steht nicht zur Wahl (17.10.2026)', () => {
    // Gewirkt hätte eine andere nur beim Planen; Programm, Start und die Zeile
    // unter dem Namen kennen die eigene Gruppe.
    const ich = { ...ICH, grp: 'g2' }
    const erst = zeige({ admin: true, groups: GRUPPEN, persons: [ich] })
    fireEvent.change(auswahl(erst.container)[0]!, { target: { value: 'gruppenaufseher' } })
    expect(erst.dispatch).toHaveBeenCalledWith({ type: 'setAnsicht', ansicht: { stufe: 'gruppenaufseher', gruppe: 'g2' } })
    cleanup()
    const dann = zeige({ admin: true, groups: GRUPPEN, persons: [ich], ansicht: { stufe: 'gruppenaufseher', gruppe: 'g2' } })
    const felder = auswahl(dann.container)
    expect(felder).toHaveLength(1)
    expect(felder[0]!.value).toBe('gruppenaufseher')
    expect(felder[0]!.selectedOptions[0]?.textContent).toBe(`${t.rolleGruppenaufseher} · Gruppe 2`)
  })

  it('ohne eigene Gruppe gibt es den Gruppenaufseher nicht — auch wenn die Versammlung Gruppen hat', () => {
    const { container } = zeige({ admin: true, groups: GRUPPEN, persons: [{ ...ICH, grp: null }] })
    expect([...auswahl(container)[0]!.options].map((o) => o.value)).toEqual(['admin', 'planer', 'verkuendiger'])
    cleanup()
    const ohneGruppen = zeige({ admin: true, groups: [] })
    expect([...auswahl(ohneGruppen.container)[0]!.options].map((o) => o.value)).toEqual(['admin', 'planer', 'verkuendiger'])
  })

  it('in der Ansicht als Verkündiger steht sie weiter da — und führt zurück', () => {
    const { container, dispatch } = zeige({ admin: true, ansicht: { stufe: 'verkuendiger', gruppe: null } })
    const [stufen] = auswahl(container)
    expect(stufen!.value).toBe('verkuendiger')
    // Die Verwaltung gehört dem Admin — in der Ansicht fehlt sie wie beim Verkündiger.
    expect(container.querySelector('.profil-verwaltung')).toBeNull()
    fireEvent.change(stufen!, { target: { value: 'admin' } })
    expect(dispatch).toHaveBeenCalledWith({ type: 'setAnsicht', ansicht: null })
  })
})

describe('Zettel und Link sperren', () => {
  it('sperrt das Kalender-Abo mit: Die Kalender-Karte bietet danach das Abonnieren an', async () => {
    const { container } = zeige()
    await waitFor(() => expect(knopf(container, t.kalenderAbonnieren)).toBeUndefined())
    kalenderStand.mockResolvedValue(null)
    fireEvent.click(knopf(container, t.zugangSperren)!)
    bestaetigen(knopf(container, t.zugangSperrenSicher))
    await waitFor(() => expect(knopf(container, t.kalenderAbonnieren)).toBeDefined())
  })
})
