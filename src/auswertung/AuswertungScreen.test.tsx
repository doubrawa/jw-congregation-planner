/** @vitest-environment happy-dom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import {
  AppDispatchContext,
  AppStateContext,
  AppStoreContext,
  type AppState,
  useStaticStore,
} from '../app/context'
import { deutschFinder, sichtbareTexte } from '../../tests/deutsch-erkennen'
import { fremdsprachigerBestand, type FremdBestand } from '../../tests/fremdsprachiger-bestand'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { gebundenesDatum, monatsName, zeitspanne } from '../components/datum-anzeige'
import { abwesenheitenVon } from '../data/absence'
import { auswerten, TREFFPUNKT_BEREICH, type Einteilung } from '../data/auswertung'
import { displayName, isSong, privSetzen, privWert, serviceQualKey } from '../data/helpers'
import { fromIso, isoDay, tagNach } from '../data/meeting-dates'
import { allePlaetze, platzKey } from '../data/plaetze'
import { sentKey } from '../data/planung/schluessel'
import { bereichVon } from '../data/planung/zuteilen'
import { schuelerListen } from '../data/schulung-auswertung'
import type { Absage, FsInstance, Lang, PartItem, Person, Week } from '../data/types'
import { zusagenDerWoche } from '../data/zusagen'
import { LOCALES } from '../i18n/langs'
import { dict, loadOverlay } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import { bereichsName, bereichsTeile } from '../personen/priv-label'
import { AuswertungScreen } from './AuswertungScreen'
import { kontextBauen } from './kontext'
import { PersonAnsicht } from './PersonAnsicht'

/**
 * **Die Auswertung, wie man sie sieht** (T126, neu mit T226): oben, was beim
 * Planen zu tun ist, darunter der Überblick. Was die Zahlen bedeuten, prüfen
 * `data/auswertung.test.ts`, `data/schulung-auswertung.test.ts` und
 * `data/zusagen.test.ts` — hier geht es darum, dass jede Karte zeigt, was die
 * Rechnung ergibt, dass jeder Weg hinein auch wieder hinausführt und dass kein
 * deutsches Wort in einer fremden Sprache stehen bleibt.
 */

const t = dict('de')

/** Montag, 12. Oktober 2026: Die vier Testwochen (7.9.–4.10.) liegen zurück. */
const MONTAG = '2026-10-12'
const UHR = new Date(2026, 9, 12, 9, 0)

const DEMO = demoZustand()

/** `n` abgeschlossene Wochen vor dem 12. Oktober, reihum aus den vier Testwochen. */
function verlauf(n: number): { weeks: Week[]; fsWeeks: FsInstance[][] } {
  const weeks: Week[] = []
  const fsWeeks: FsInstance[][] = []
  for (let vor = n; vor >= 1; vor--) {
    const i = (n - vor) % DEMO.weeks.length
    weeks.push({ ...structuredClone(DEMO.weeks[i]!), start: tagNach(MONTAG, -7 * vor) })
    fsWeeks.push(structuredClone(DEMO.fsWeeks[i] ?? []))
  }
  return { weeks, fsWeeks }
}

const VERLAUF = verlauf(20)

/** Trifft die Abfrage zu? Ab dem Tablet die breite Fassung der Seite. */
function breite(geraet: 'handy' | 'tablet') {
  const passt: string[] = { handy: [], tablet: ['(min-width: 768px)'] }[geraet]
  window.matchMedia = vi.fn((abfrage: string) => ({ matches: passt.includes(abfrage) })) as unknown as typeof window.matchMedia
}

function zustand(over: Partial<AppState> = {}): AppState {
  return {
    ...DEMO,
    ...VERLAUF,
    screen: 'auswertung',
    dataStatus: 'ready',
    congregationId: 'c1',
    userId: 'u1',
    admin: true,
    ...over,
  }
}

function buehne(state: AppState, knoten: ReactNode) {
  const dispatch = vi.fn()
  function Buehne() {
    const store = useStaticStore(state)
    return (
      <AppDispatchContext.Provider value={dispatch}>
        <AppStoreContext.Provider value={store}>
          <AppStateContext.Provider value={state}>{knoten}</AppStateContext.Provider>
        </AppStoreContext.Provider>
      </AppDispatchContext.Provider>
    )
  }
  return { dispatch, ...render(<Buehne />) }
}

const zeige = (state: AppState) => buehne(state, <AuswertungScreen />)

/** Was die Rechnung für diesen Zustand ergibt — dieselben Eingaben wie die Seite. */
function rechnung(s: AppState, heute = isoDay(new Date())) {
  return auswerten({
    weeks: s.weeks,
    fsWeeks: s.fsWeeks,
    persons: s.persons,
    services: s.services,
    abwesend: abwesenheitenVon(s.absences, s.weeks, s.congregation.times),
    absagen: s.absagen,
    heute,
  })
}

/** Eine Person, wie die Auswertung sie öffnet — gleich, über welche Karte man zu ihr kommt. */
function personZeigen(s: AppState, pid: string): HTMLElement {
  const a = rechnung(s)
  const k = kontextBauen({ a, t: dict(s.lang), tu: (x) => x, tp: (x) => x, lang: s.lang, persons: s.persons, services: s.services, groups: s.groups, personOeffnen: () => {} })
  const abwesend = abwesenheitenVon(s.absences, s.weeks, s.congregation.times)
  const knoten = <PersonAnsicht k={k} pid={pid} weeks={s.weeks} fsWeeks={s.fsWeeks} zeiten={s.congregation.times} persons={s.persons} abwesend={abwesend} />
  return buehne(s, knoten).container
}

const titel = (c: HTMLElement) => c.querySelector('h1')?.textContent
const zeitraumZeile = (c: HTMLElement) => c.querySelector('.aw-zeitraum-zeile')?.textContent ?? ''
/** Die Karte mit diesem Titel. */
const karte = (c: HTMLElement, name: string) => {
  const gefunden = c.querySelector<HTMLElement>(`section.aw-karte[aria-label="${name}"]`)
  if (!gefunden) throw new Error(`Keine Karte „${name}"`)
  return gefunden
}
/** Die Zeilen einer Karte: Name, Erläuterung, Wert, Marken. */
const zeilen = (k: HTMLElement) =>
  [...k.querySelectorAll('.aw-z')].map((z) => ({
    name: z.querySelector('.aw-z-name')?.textContent,
    unter: z.querySelector('.aw-z-text > .klein-text')?.textContent,
    wert: z.querySelector('.aw-z-wert')?.textContent,
    marken: [...z.querySelectorAll('.aw-chip')].map((m) => m.textContent),
  }))
/** Der Knopf Zurück im Kopf einer Unteransicht — in jeder Sprache derselbe Ort. */
const zurueck = (c: HTMLElement) => fireEvent.click(c.querySelector('.unteransicht-kopf > button')!)
const name = (pid: string) => displayName(DEMO.persons.find((p) => p.id === pid)!)
const bereich = (key: string) => bereichsName(key, DEMO.services, t, (x) => x)
/** Ein Tag kurz, wie die Karten ihn schreiben — gebunden („5.␣Okt."). */
const tagKurz = (iso: string) => gebundenesDatum(fromIso(iso), 'de', 'tagMonatKurz')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(UHR)
  breite('handy')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete (window as { matchMedia?: unknown }).matchMedia
})

describe('Die Fragen', () => {
  it('oben, was das Jahr umfasst — ohne Wahl des Zeitraums', () => {
    const { container } = zeige(zustand())
    expect(titel(container)).toBe(t.navAuswertung)
    expect(container.querySelector('[aria-pressed]')).toBeNull()
    const a = rechnung(zustand())
    expect(zeitraumZeile(container)).toContain(zeitspanne(20, 'week', 'de'))
    expect(zeitraumZeile(container)).toContain(zahlBinden(`Zusammenkünfte: ${a.grundlage.zusammenkuenfte}`))
    // Auch die Spanne bindet ihre Zahlen (T128) — nirgends steht ein Leerzeichen zwischen Zahl und Wort.
    expect(zeitraumZeile(container)).not.toMatch(/\p{Nd}\.? (?=\p{L})/u)
  })

  it('das Jahr reicht 52 Wochen zurück — eine ältere Woche zählt nicht mit', () => {
    const mitAlter = verlauf(53)
    const a = rechnung(zustand(mitAlter))
    expect(a.grundlage.fenster.wochen).toHaveLength(52)
    const { container } = zeige(zustand(mitAlter))
    expect(zeitraumZeile(container)).toContain(zeitspanne(52, 'week', 'de'))
  })

  it('oben „Jetzt zu tun", darunter der Überblick — die Karten in dieser Folge; ohne Trolleys keine Karte dafür', () => {
    const s = zustand(verlauf(52))
    // Ein Jahr lang nie Eingeteilte, und Gruppen: Beides steht als eigene Karte da.
    expect(rechnung(s).uebersehen.nieDran.length).toBeGreaterThan(0)
    expect(s.groups.length).toBeGreaterThan(0)
    const { container } = zeige(s)
    expect([...container.querySelectorAll('.aw-gruppen-titel')].map((h) => h.textContent)).toEqual([
      `${t.awJetztZuTun} ${t.awBeimPlanen}`,
      `${t.awUeberblick} ${t.awFuerAdmin}`,
    ])
    expect([...container.querySelectorAll('.aw-karte-titel')].map((h) => h.textContent)).toEqual([
      t.awUebersehenTitel,
      t.awNochNieTitel,
      bereich('schulung'),
      bereich('bibellesung'),
      t.awZusagenTitel,
      t.awMehrLeuteTitel,
      t.awAnwesenheitJeMonat,
      t.awTreffpunkteTitel,
      t.fsGruppenbesucheTab,
    ])
  })

  /*
   * Eine Überschrift mitten in einer Karte sah aus wie eine Zeile ohne Namen
   * („Noch nie dran · 6", Betreiber). Jede Liste hat ihre Karte, jede Karte
   * genau eine Überschrift — mit nie Eingeteilten, Gruppen und Trolleys, und
   * ebenso in der Ansicht einer Person.
   */
  it('jede Karte hat genau eine Überschrift — keine mitten in der Karte, auch nicht bei der Person', async () => {
    const trolleys = [{ id: 'tr1', name: 'Trolley 1', ort: '', hinweis: '' }]
    const trolleyTermine = [{ id: 'a', trolleyId: 'tr1', datum: '2026-10-01', von: '09:00', bis: '11:00', pid: 'p1', partner: null, gemeinsam: false }]
    const s = zustand({ ...verlauf(52), trolleys, trolleyTermine })
    const ueberschriften = (c: HTMLElement) =>
      [...c.querySelectorAll('.aw-karte')].map((k) => [k.getAttribute('aria-label'), k.querySelectorAll('h2, h3, h4, h5, h6').length])
    const { container } = zeige(s)
    await act(async () => {})
    const seite = ueberschriften(container)
    expect(seite.map(([titel]) => titel)).toEqual(expect.arrayContaining([t.awNochNieTitel, t.fsGruppenbesucheTab, t.fsTrolleysTab]))
    expect(seite.filter(([, n]) => n !== 1)).toEqual([])
    cleanup()
    const schueler = schuelerListen(s.weeks, s.persons, rechnung(s).grundlage, s.congregation.times).schulung.find((z) => z.teile > 0)!
    const person = ueberschriften(personZeigen(s, schueler.pid))
    expect(person.map(([titel]) => titel)).toContain(t.awSchulungImJahr)
    expect(person.filter(([, n]) => n !== 1)).toEqual([])
  })

  it('ab dem Tablet die breite Fassung — zwei Spalten: erst, was zu tun ist, dann der Überblick', () => {
    breite('tablet')
    const { container } = zeige(zustand())
    expect(container.querySelector('.auswertung--breit')).not.toBeNull()
    const spalten = [...container.querySelectorAll('.aw-spalte')]
    expect(spalten.map((s) => s.querySelector('.aw-gruppen-titel')?.firstChild?.textContent?.trim())).toEqual([t.awJetztZuTun, t.awUeberblick])
  })

  it('ohne abgeschlossene Woche im Zeitraum steht ein Satz da statt der Karten', () => {
    const { container } = zeige(zustand({ weeks: DEMO.weeks.map((w) => ({ ...w, start: tagNach(w.start, 35) })), fsWeeks: DEMO.fsWeeks }))
    expect(container.querySelector('.aw-leer')?.textContent).toBe(t.awKeineDaten)
    expect(container.querySelector('.aw-karte')).toBeNull()
  })
})

/*
 * **Wen haben wir übersehen?** Im Verlauf eines Jahres warten die nie
 * Eingeteilten — ihre Bereiche haben keinen Tag, sie stehen unter „Noch nie
 * dran". Bekommt einer einen Tag (er hat den Bereich seit vierzig Wochen),
 * ist er übersehen.
 */
describe('Wen haben wir übersehen?', () => {
  const JAHR = verlauf(52)
  const seitVierzig = tagNach(MONTAG, -7 * 40 + 2)
  /** Der Erste unter „Noch nie dran" — mit dem Gebet seit vierzig Wochen. */
  const mitTag = (): AppState => {
    const s = zustand(JAHR)
    const pid = rechnung(s).uebersehen.nieDran.find((z) => z.bereiche.includes('gebet'))!.pid
    return { ...s, persons: s.persons.map((p) => (p.id === pid ? { ...p, privSeit: { gebet: seitVierzig } } : p)) }
  }

  it('wer mehr als doppelt so lange wartet wie dort üblich — mit dem Bereich und, wer nie dran war, seit wann er ihn hat', () => {
    const s = mitTag()
    const a = rechnung(s)
    const erster = a.uebersehen.lange[0]!
    expect(erster).toMatchObject({ bereich: 'gebet', zuletzt: null, seit: seitVierzig })
    const { container } = zeige(s)
    const k = karte(container, t.awUebersehenTitel)
    expect(k.querySelector('.aw-karte-kopf .klein-text')?.textContent).toBe(`${t.awUebersehenUnter} · ${a.uebersehen.lange.length}`)
    expect(zeilen(k)[0]).toEqual({
      name: name(erster.pid),
      unter: fill(t.awNieSeitBereich, { bereich: bereich('gebet'), datum: tagKurz(seitVierzig) }),
      wert: zeitspanne(erster.wartend, 'week', 'de'),
      marken: [],
    })
  })

  it('wer nur alle acht Wochen kann, gilt nicht als übersehen — gezählt sind nur seine Wochen', () => {
    const s = mitTag()
    const { pid } = rechnung(s).uebersehen.lange[0]!
    const einschraenkungen = { wann: { [pid]: { wochen: { alle: 8, ab: tagNach(MONTAG, -7 * 40) } } }, nichtZusammen: [] }
    const { container } = zeige({ ...s, einschraenkungen })
    expect(zeilen(karte(container, t.awUebersehenTitel)).map((z) => z.name)).not.toContain(name(pid))
  })

  it('ein Tipp öffnet die Person — Zurück führt zu den Fragen', () => {
    const s = mitTag()
    const { container } = zeige(s)
    fireEvent.click(karte(container, t.awUebersehenTitel).querySelector('button.aw-z')!)
    expect(titel(container)).toBe(name(rechnung(s).uebersehen.lange[0]!.pid))
    expect(container.querySelector('.aw-wochen')).not.toBeNull()
    zurueck(container)
    expect(titel(container)).toBe(t.navAuswertung)
  })

  it('niemand übersehen: ein Satz — wer in einem Bereich ohne bekannten Tag nie dran war, steht in der Karte danach, mit der Frage', () => {
    const s = zustand(JAHR)
    const a = rechnung(s)
    expect(a.uebersehen.lange).toEqual([])
    const { container } = zeige(s)
    const k = karte(container, t.awUebersehenTitel)
    expect(k.querySelector('.aw-leer')?.textContent).toBe(t.awNiemandUebersehen)
    expect(zeilen(k)).toEqual([])
    const nie = karte(container, t.awNochNieTitel)
    expect(k.nextElementSibling).toBe(nie)
    expect(nie.querySelector('.aw-karte-kopf .klein-text')?.textContent).toBe(`${t.awNochNieFrage} · ${a.uebersehen.nieDran.length}`)
    const erster = a.uebersehen.nieDran[0]!
    const bereiche = new Intl.ListFormat(LOCALES.de, { type: 'conjunction' }).format(erster.bereiche.map(bereich))
    expect(zeilen(nie)[0]).toMatchObject({ name: name(erster.pid), unter: fill(t.awImJahrNie, { bereiche }) })
    // Drei stehen da, „Alle …" bringt den Rest.
    expect(zeilen(nie)).toHaveLength(3)
    fireEvent.click(nie.querySelector('.aw-mehr')!)
    expect(zeilen(nie)).toHaveLength(a.uebersehen.nieDran.length)
  })

  it('kennt die App bei jedem den Tag seiner Bereiche, steht keine Karte „Noch nie dran" da', () => {
    const s = zustand(JAHR)
    expect(rechnung(s).uebersehen.nieDran.length).toBeGreaterThan(0)
    // Alle Bereiche erst seit dieser Woche: neu dort, weder übersehen noch nie dran.
    const seit = tagNach(MONTAG, -3)
    const mitTagen = {
      ...s,
      persons: s.persons.map((p) => ({
        ...p,
        privSeit: Object.fromEntries(Object.keys(p.priv).filter((b) => privWert(p.priv, b)).map((b) => [b, seit])),
      })),
    }
    expect(rechnung(mitTagen).uebersehen.nieDran).toEqual([])
    const { container } = zeige(mitTagen)
    expect(container.querySelector(`section.aw-karte[aria-label="${t.awNochNieTitel}"]`)).toBeNull()
    expect(karte(container, t.awUebersehenTitel)).not.toBeNull()
  })
})

/** Setzt `p` als Schüler (mit Partner und Lektion) in den ersten Punkt mit Schulungsplatz. */
function schueler(w: Week, p: Person, partner: Person, punkt: string): void {
  const item = w.mid.sections.flatMap((s) => s.items).find((i): i is PartItem => !isSong(i) && i.names.some((n) => n.bereichsKey === 'schulung'))!
  Object.assign(item.names.find((n) => n.bereichsKey === 'schulung')!, { name: displayName(p), pid: p.id })
  Object.assign(item.names.find((n) => n.bereichsKey === 'schulungPartner')!, { name: displayName(partner), pid: partner.id })
  item.meta = `5 Min. · ${punkt}`
}

describe('Schulungsaufgaben und Bibellesung', () => {
  const elke = DEMO.persons.find((p) => p.id === 'p16')!
  const lena = DEMO.persons.find((p) => p.id === 'p15')!
  /** Elke in den letzten beiden Wochen mit Lena, beide Male Lektion 4. */
  const mitElke = (): AppState => {
    const weeks = structuredClone(VERLAUF.weeks)
    for (const w of weeks.slice(-2)) schueler(w, elke, lena, 'lmd Lektion 4')
    return zustand({ weeks })
  }

  it('je Karte die Schüler, wer am längsten keinen Teil hatte zuerst — in der Folge der Rechnung', () => {
    const s = zustand()
    const { container } = zeige(s)
    for (const liste of ['schulung', 'bibellesung'] as const) {
      const soll = schuelerListen(s.weeks, s.persons, rechnung(s).grundlage, s.congregation.times)[liste]
      const k = karte(container, bereich(liste))
      expect(k.querySelector('.aw-karte-kopf .klein-text')?.textContent).toBe(`${t.awAmLaengstenOhneTeil} · ${zahlBinden(fill(t.awMitBereichN, { n: soll.filter((z) => z.hat).length }))}`)
      fireEvent.click(k.querySelector('.aw-mehr')!)
      expect(zeilen(k).map((z) => z.name)).toEqual(soll.map((z) => name(z.pid)))
    }
  })

  it('die letzte Lektion mit dem Partner — eine Lektion zum zweiten Mal steht als Marke da', () => {
    const { container } = zeige(mitElke())
    const k = karte(container, bereich('schulung'))
    fireEvent.click(k.querySelector('.aw-mehr')!)
    expect(zeilen(k).find((z) => z.name === displayName(elke))).toEqual({
      name: displayName(elke),
      unter: `${fill(t.awZuletztPunkt, { punkt: 'lmd Lektion 4' })} · ${fill(t.awMitName, { name: displayName(lena) })}`,
      wert: zeitspanne(1, 'week', 'de'),
      marken: [fill(t.awLektionZweiterMal, { punkt: 'lmd Lektion 4' })],
    })
  })

  it('wem der Bereich entzogen ist, der steht seines Teils wegen da — „mit dem Bereich" zählt ihn nicht', () => {
    const s = mitElke()
    const persons = s.persons.map((p) => (p.id === elke.id ? { ...p, priv: { ...p.priv, schulung: false, schulungVortrag: false } } : p))
    const ohne = { ...s, persons }
    const { container } = zeige(ohne)
    const k = karte(container, bereich('schulung'))
    const liste = schuelerListen(ohne.weeks, ohne.persons, rechnung(ohne).grundlage, ohne.congregation.times).schulung
    const mit = liste.filter((z) => z.hat)
    expect(mit.map((z) => z.pid)).not.toContain(elke.id)
    fireEvent.click(k.querySelector('.aw-mehr')!)
    // Gegenprobe: In der Liste steht sie weiter.
    expect(zeilen(k).map((z) => z.name)).toContain(displayName(elke))
    expect(k.querySelector('.aw-karte-kopf .klein-text')?.textContent).toBe(`${t.awAmLaengstenOhneTeil} · ${zahlBinden(fill(t.awMitBereichN, { n: mit.length }))}`)
    const fuss = k.querySelector('.aw-fuss')?.textContent ?? ''
    expect(fuss).toContain(zahlBinden(fill(t.awSchulungFuss, { n: mit.filter((z) => z.teile > 0).length, m: mit.length, d: '' })).split('·')[0]!.trim())
  })

  it('wer noch keinen Teil hatte, steht mit „noch keinen" da', () => {
    const s = zustand()
    const ohne = schuelerListen(s.weeks, s.persons, rechnung(s).grundlage, s.congregation.times).schulung.find((z) => z.zuletzt === null)!
    const { container } = zeige(s)
    expect(zeilen(karte(container, bereich('schulung'))).find((z) => z.name === name(ohne.pid))).toMatchObject({ wert: t.awNochKeinen, unter: t.awNochKeinTeil })
  })

  it('die Person zeigt alle ihre Lektionen des Jahres, die neueste zuerst', () => {
    const c = personZeigen(mitElke(), elke.id)
    const k = karte(c, t.awSchulungImJahr)
    const reihen = zeilen(k)
    const mitLena = fill(t.awMitName, { name: displayName(lena) })
    expect(reihen.slice(0, 2)).toEqual([
      { name: 'lmd Lektion 4', unter: `Gespräche beginnen · ${mitLena}`, wert: tagKurz(tagNach(MONTAG, -7)), marken: [t.awZumZweitenMal] },
      { name: 'lmd Lektion 4', unter: `Gespräche beginnen · ${mitLena}`, wert: tagKurz(tagNach(MONTAG, -14)), marken: [] },
    ])
  })
})

describe('Zusagen im Blick', () => {
  /** Die laufende Woche (12. Oktober) aus Testwoche 1 — und an die erste Zuteilung am Dienstag ist die Nachricht hinaus. */
  const mitGesendet = () => {
    const laufend = { ...structuredClone(DEMO.weeks[0]!), start: MONTAG }
    const s = zustand({ weeks: [...VERLAUF.weeks, laufend], fsWeeks: [...VERLAUF.fsWeeks, []], confirmations: {}, persoenlich: {} })
    const offen = zusagenDerWoche({
      week: laufend,
      services: s.services,
      confirmations: {},
      sentLog: {},
      persoenlich: {},
      nachrichten: {},
      zeiten: s.congregation.times,
      konfliktVon: () => undefined,
      heute: UHR,
    }).find((p) => p.tab === 'mid' && p.slot.pid)!
    return { s: { ...s, sentLog: { [sentKey(offen.key, offen.slot.name)]: '2026-10-11T18:00:00Z' } }, offen, wi: s.weeks.length - 1 }
  }

  it('ohne Offenes ein Satz', () => {
    const { container } = zeige(zustand())
    expect(karte(container, t.awZusagenTitel).querySelector('.aw-leer')?.textContent).toBe(t.awZusagenAllesGut)
  })

  it('wer eine gesendete Zuteilung der nächsten Tage noch nicht bestätigt hat — mit Aufgabe, Tag und Marke', () => {
    const { s, offen } = mitGesendet()
    const { container } = zeige(s)
    const reihe = zeilen(karte(container, t.awZusagenTitel))[0]!
    expect(reihe.name).toBe(offen.slot.name)
    expect(reihe.unter).toContain(gebundenesDatum(new Date(2026, 9, 13), 'de', 'kurzerTag'))
    expect(reihe.marken).toEqual([t.awNochNichtBestaetigt])
  })

  it('„Zu den Zusagen der Woche" führt in die Zusagen der laufenden Woche', () => {
    const { s, wi } = mitGesendet()
    const { container, dispatch } = zeige(s)
    const k = karte(container, t.awZusagenTitel)
    fireEvent.click([...k.querySelectorAll('button')].find((b) => b.textContent === t.awZuDenZusagen)!)
    expect(dispatch).toHaveBeenCalledWith({ type: 'navigate', screen: 'planen', woche: { wi, tab: 'zusagen' } })
  })

  it('wer im Jahr dreimal abgesagt hat, steht mit der Zahl da', () => {
    const pid = 'p12'
    const absagen = VERLAUF.weeks.slice(-3).map((w): Absage => {
      const platz = [...allePlaetze(w.mid, DEMO.services)].find((p) => bereichVon(p) === 'gebet')!
      return { personId: pid, taskKey: platzKey(platz, w.start, 'mid') }
    })
    const { container } = zeige(zustand({ absagen }))
    expect(zeilen(karte(container, t.awZusagenTitel))).toEqual([
      { name: name(pid), unter: undefined, wert: '', marken: [zahlBinden(fill(t.awAbsagenImJahr, { n: 3 }))] },
    ])
  })
})

describe('Wo brauchen wir mehr Leute?', () => {
  /** Ton haben nur noch zwei — beide mit den Mikrofonen: knapp, und in Frage kommt, wer die Mikrofone hat. */
  const knapp = (): AppState => {
    const ton = serviceQualKey('ton')
    const mik = serviceQualKey('mik')
    const behalten = DEMO.persons.filter((p) => privWert(p.priv, ton) && privWert(p.priv, mik)).slice(0, 2).map((p) => p.id)
    const persons = DEMO.persons.map((p) => {
      if (behalten.includes(p.id) || !privWert(p.priv, ton)) return p
      const priv = { ...p.priv }
      privSetzen(priv, ton, false)
      return { ...p, priv }
    })
    return zustand({ persons })
  }

  it('die Bereiche auf den wenigsten Schultern zuerst — wie die Rechnung', () => {
    const s = zustand()
    const { container } = zeige(s)
    const k = karte(container, t.awMehrLeuteTitel)
    fireEvent.click(k.querySelector('.aw-mehr')!)
    expect([...k.querySelectorAll('.aw-last-name')].map((n) => n.textContent)).toEqual(rechnung(s).engpaesse.map((e) => bereich(e.bereich)))
    expect(k.querySelector('.aw-marke')).toBeNull()
  })

  it('knapp markiert — „In Frage" zeigt, wer den verwandten Bereich hat; ein Name öffnet die Person', () => {
    const s = knapp()
    const wer = rechnung(s).inFrage.get(serviceQualKey('ton'))!
    expect(wer.verwandt).toBe(serviceQualKey('mik'))
    const { container } = zeige(s)
    const k = karte(container, t.awMehrLeuteTitel)
    const ton = [...k.querySelectorAll('.aw-last')].find((z) => z.querySelector('.aw-last-name')?.textContent === bereich(serviceQualKey('ton')))!
    expect(ton.querySelector('.aw-marke')?.textContent).toBe(t.awKnappMarke)
    const frage = ton.querySelector<HTMLElement>('.aw-last-frage')!
    expect(frage.textContent).toBe(zahlBinden(fill(t.awInFrage, { n: wer.pids.length, bereich: bereich(serviceQualKey('mik')) })))
    expect(frage.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(frage)
    const namen = zeilen(ton as HTMLElement).map((z) => z.name)
    expect([...namen].sort()).toEqual(wer.pids.map(name).sort())
    fireEvent.click(ton.querySelector('button.aw-z')!)
    expect(titel(container)).toBe(namen[0])
  })
})

describe('Treffpunkte und Gruppenbesuche — je eine Karte', () => {
  it('wer wie oft leitete, der häufigste zuerst — die Zahl im Kopf ist der Schnitt', () => {
    const s = zustand()
    const leiter = rechnung(s).leiter
    const { container } = zeige(s)
    const k = karte(container, t.awTreffpunkteTitel)
    const schnitt = Math.round(leiter.reduce((x, z) => x + z.n, 0) / leiter.length)
    expect(k.querySelector('.aw-karte-kopf .klein-text')?.textContent).toBe(zahlBinden(fill(t.awLeiterSchnitt, { n: leiter.length, d: schnitt })))
    expect(zeilen(k).slice(0, 3)).toEqual(
      leiter.slice(0, 3).map((z) => ({ name: name(z.pid), unter: undefined, wert: zahlBinden(fill(t.awTreffpunkteN, { n: z.n })), marken: [] })),
    )
  })

  it('je Gruppe der letzte und der nächste Besuch — ohne Besuch ein Satz', () => {
    const [g1, g2] = DEMO.groups
    const besuche = [
      { id: 'b1', woche: tagNach(MONTAG, -21), grp: g1!.id, pid: 'p1' },
      { id: 'b2', woche: tagNach(MONTAG, 14), grp: g1!.id, pid: 'p1' },
    ]
    const { container } = zeige(zustand({ gruppenbesuche: besuche }))
    const gb = karte(container, t.fsGruppenbesucheTab)
    expect(karte(container, t.awTreffpunkteTitel).nextElementSibling).toBe(gb)
    const reihen = zeilen(gb)
    expect(reihen.map((z) => z.name)).toEqual(DEMO.groups.map((g) => g.name))
    expect(reihen[0]).toEqual({ name: g1!.name, unter: fill(t.awZuletztVor, { dauer: zeitspanne(3, 'week', 'de') }), wert: fill(t.awGeplant, { datum: '26. Okt.' }), marken: [] })
    expect(reihen[1]).toMatchObject({ name: g2!.name, unter: t.awNichtBesucht, wert: '' })
    cleanup()
    const ohne = zeige(zustand()).container
    expect(karte(ohne, t.fsGruppenbesucheTab).querySelector('.aw-leer')?.textContent).toBe(t.awKeineGruppenbesuche)
  })

  it('ohne Gruppen keine Karte der Gruppenbesuche — die der Treffpunkte bleibt', () => {
    const { container } = zeige(zustand({ groups: [] }))
    expect(container.querySelector(`section.aw-karte[aria-label="${t.fsGruppenbesucheTab}"]`)).toBeNull()
    expect(karte(container, t.awTreffpunkteTitel)).not.toBeNull()
  })
})

describe('Trolleys', () => {
  const trolleys = [{ id: 'tr1', name: 'Trolley 1', ort: '', hinweis: '' }]
  const termin = (id: string, datum: string, partner: string | null) => ({ id, trolleyId: 'tr1', datum, von: '09:00', bis: '11:00', pid: 'p1', partner, gemeinsam: false })

  it('die letzten vier Wochen: wie viele Termine, wie viele ohne Partner — ohne Datenbank aus den Terminen der App', async () => {
    const termine = [termin('a', '2026-10-01', 'p2'), termin('b', '2026-10-05', null), termin('c', '2026-09-01', null)]
    const { container } = zeige(zustand({ trolleys, trolleyTermine: termine }))
    await act(async () => {})
    const k = karte(container, t.fsTrolleysTab)
    expect(k.querySelector('.aw-karte-kopf .klein-text')?.textContent).toBe(
      zahlBinden(fill(t.awTrolleyRueckblick, { dauer: zeitspanne(4, 'week', 'de'), n: 2, m: 1 })),
    )
    expect(k.querySelector('.aw-last-name')?.textContent).toBe('Trolley 1')
  })

  /*
   * Review 1.12.2026: Ohne Trolleys lädt die Karte nichts. Kamen welche dazu,
   * während die Auswertung offen war, galt bis zum Nachladen der Stand ohne
   * Trolleys — „kein Trolley unterwegs".
   */
  it('kommen Trolleys dazu, während die Auswertung offen ist, steht „Einen Moment …" bis zu den Zahlen', async () => {
    function Buehne({ state }: { state: AppState }) {
      const store = useStaticStore(state)
      return (
        <AppDispatchContext.Provider value={vi.fn()}>
          <AppStoreContext.Provider value={store}>
            <AppStateContext.Provider value={state}>
              <AuswertungScreen />
            </AppStateContext.Provider>
          </AppStoreContext.Provider>
        </AppDispatchContext.Provider>
      )
    }
    const termine = [termin('a', '2026-10-01', 'p2')]
    const { container, rerender } = render(<Buehne state={zustand({ trolleys: [], trolleyTermine: termine })} />)
    await act(async () => {})
    expect(container.querySelector(`section.aw-karte[aria-label="${t.fsTrolleysTab}"]`)).toBeNull()
    rerender(<Buehne state={zustand({ trolleys, trolleyTermine: termine })} />)
    expect(karte(container, t.fsTrolleysTab).querySelector('.aw-leer')?.textContent).toBe(t.awLaedt)
    await act(async () => {})
    expect(karte(container, t.fsTrolleysTab).querySelector('.aw-karte-kopf .klein-text')?.textContent).toBe(
      zahlBinden(fill(t.awTrolleyRueckblick, { dauer: zeitspanne(4, 'week', 'de'), n: 1, m: 0 })),
    )
  })
})

/* ---- Die Wochen einer Person ------------------------------------------------- */

function absagenIn(bereich_: string, n: number, pid: string): Absage[] {
  return VERLAUF.weeks.slice(-n).map((w) => {
    const platz = [...allePlaetze(w.mid, DEMO.services)].find((p) => bereichVon(p) === bereich_)
    if (!platz) throw new Error(`kein Platz ${bereich_} am ${w.start}`)
    return { personId: pid, taskKey: platzKey(platz, w.start, 'mid') }
  })
}

/**
 * **Die Wochen einer Person als Kalender** (Entwurf `GWochenbildKalender`,
 * 23.10.2026): je Monat eine Zeile, der neueste oben, je Woche zwei Felder,
 * daneben die Aufgaben. Was gezählt wird, prüft `data/auswertung.test.ts`;
 * hier, dass jede Zusammenkunft ihr Feld bekommt und neben dem Monat steht,
 * was sie brachte. Geöffnet wird die Person direkt — die Karten nennen nur,
 * wer auffällt.
 */
describe('Die Wochen einer Person', () => {
  /**
   * Die Zusammenkünfte („Montag|mid"), in denen `pid` einen Hilfsdienst bzw. eine
   * Aufgabe hatte. Die Einteilungen einmal gerechnet hereingeben: Eine Rechnung je
   * Aufruf kostete im Sortieren 32 s — über der Frist der CI (Review 24.10.2026).
   */
  const zusammenkuenfte = (einteilungen: readonly Einteilung[], pid: string, hilfsdienst: boolean) =>
    new Set(einteilungen.filter((e) => e.pid === pid && e.hilfsdienst === hilfsdienst).map((e) => `${e.start}|${e.tab}`))
  /** Ein Bereich, wie er neben dem Monat steht: kurz wie im Kopf der Tabelle. */
  const kurz = (b: string) => bereichsTeile(b, DEMO.services, t, (x) => x, true).join(' · ')
  const gebet = kurz('gebet')
  /** Ohne die Zahl dahinter („Gebete: 2" — der Doppelpunkt bindet sie, `zahlBinden`). */
  const ohneZahl = (text: string | null | undefined) => (text ?? '').replace(/:\s\d+$/u, '')
  /** Die Einträge neben den Monaten, der neueste zuerst: [Monat, Texte, abgesagt ja/nein]. */
  const monatsTexte = (c: HTMLElement) =>
    [...c.querySelectorAll('.aw-monat')].map((m) => [
      m.querySelector('.aw-monat-name')?.textContent,
      [...m.querySelectorAll('.aw-monat-text > span')].map((e) => [e.textContent, e.classList.contains('is-absage')]),
    ])

  it('jede Zusammenkunft mit Hilfsdienst ist grau oder „beides" — auch in einer Woche mit Aufgabe', () => {
    const s = zustand()
    const einteilungen = rechnung(s).grundlage.einteilungen
    const woche = (z: string) => z.slice(0, 10)
    const beides = (pid: string) => {
      const aufgaben = new Set([...zusammenkuenfte(einteilungen, pid, false)].map(woche))
      return [...zusammenkuenfte(einteilungen, pid, true)].filter((z) => aufgaben.has(woche(z))).length
    }
    const pid = [...DEMO.persons].sort((a, b) => beides(b.id) - beides(a.id))[0]!.id
    expect(beides(pid), 'im Verlauf hat niemand Aufgabe und Hilfsdienst in einer Woche').toBeGreaterThan(0)
    const mitDienst = zusammenkuenfte(einteilungen, pid, true)
    const mitAufgabe = zusammenkuenfte(einteilungen, pid, false)
    const c = personZeigen(s, pid)
    expect(c.querySelectorAll('.aw-halb')).toHaveLength(2 * 20)
    expect(c.querySelectorAll('.aw-halb.is-dienst, .aw-halb.is-beides')).toHaveLength(mitDienst.size)
    expect(c.querySelectorAll('.aw-halb.is-aufgabe, .aw-halb.is-beides')).toHaveLength(mitAufgabe.size)
    expect(c.querySelectorAll('.aw-halb.is-beides')).toHaveLength([...mitDienst].filter((z) => mitAufgabe.has(z)).length)
  })

  it('beim Monat steht jede Aufgabe mit ihrem Bereich und jeder geleitete Treffpunkt — die Hilfsdienste nicht', () => {
    const s = zustand()
    const a = rechnung(s)
    const leitet = (pid: string, wi: number) => (VERLAUF.fsWeeks[wi] ?? []).some((inst) => inst.lpid === pid && !inst.lext)
    const pid = a.grundlage.einteilungen.find((e) => !e.hilfsdienst && e.bereich && VERLAUF.weeks.some((_, wi) => leitet(e.pid, wi)))?.pid
    if (!pid) throw new Error('im Verlauf leitet niemand mit Aufgaben einen Treffpunkt')
    const c = personZeigen(s, pid)
    const eigene = a.grundlage.einteilungen.filter((e) => e.pid === pid)
    const monatVon = (montag: string) => monatsName(`${montag.slice(0, 7)}-01`, 'de')
    const alle: string[] = []
    for (const [monat, texte] of monatsTexte(c)) {
      const aufgaben = eigene.filter((e) => !e.hilfsdienst && monatVon(e.start) === monat).map((e) => (e.bereich ? kurz(e.bereich) : t.awAufgabe))
      const treffpunkte = VERLAUF.weeks.some((w, wi) => monatVon(w.start) === monat && leitet(pid, wi)) ? [kurz(TREFFPUNKT_BEREICH)] : []
      const gelesen = (texte as [string, boolean][]).map(([text]) => ohneZahl(text))
      expect([...gelesen].sort(), String(monat)).toEqual([...new Set([...aufgaben, ...treffpunkte])].sort())
      alle.push(...gelesen)
    }
    expect(alle, 'kein Treffpunkt beim Monat').toContain(kurz(TREFFPUNKT_BEREICH))
  })

  it('eine Absage steht im Feld und daneben in der Problemfarbe — zwei im selben Monat mit der Zahl', () => {
    const einteilungen = rechnung(zustand()).grundlage.einteilungen
    const letzte = new Set(VERLAUF.weeks.slice(-3).map((w) => w.start))
    const frei = (pid: string) => !einteilungen.some((e) => e.pid === pid && e.tab === 'mid' && letzte.has(e.start))
    const pid = DEMO.persons.find((p) => p.priv.gebet && frei(p.id))!.id
    // Drei Absagen: 21. und 28. September, 5. Oktober.
    const c = personZeigen(zustand({ absagen: absagenIn('gebet', 3, pid) }), pid)
    expect(c.querySelectorAll('.aw-halb.is-abgesagt')).toHaveLength(3)
    const stand = fill(t.awEintragStand, { bereich: gebet, stand: t.awAbgesagt })
    const absagen = monatsTexte(c).flatMap(([monat, texte]) => (texte as [string, boolean][]).filter(([, rot]) => rot).map(([text]) => [monat, text]))
    expect(absagen).toEqual([
      [monatsName('2026-10-01', 'de'), stand],
      [monatsName('2026-09-01', 'de'), fill(t.awBereichZahl, { bereich: stand, n: '2' })],
    ])
    expect([...c.querySelectorAll('.aw-legende-eintrag')].map((e) => e.textContent)).toContain(t.awAbgesagt)
  })

  it('kommen die Wochen außer der Reihe, stehen die Monate trotzdem nach dem Datum — jedes Jahr einmal', () => {
    const s = zustand({ weeks: [...VERLAUF.weeks].reverse(), fsWeeks: [...VERLAUF.fsWeeks].reverse() })
    const pid = rechnung(s).grundlage.einteilungen[0]!.pid
    const c = personZeigen(s, pid)
    expect([...c.querySelectorAll('.aw-monat-name')].map((m) => m.textContent)).toEqual(
      ['2026-10', '2026-09', '2026-08', '2026-07', '2026-06', '2026-05'].map((m) => monatsName(`${m}-01`, 'de')),
    )
    expect([...c.querySelectorAll('.aw-jahr')].map((j) => j.textContent)).toEqual(['2026'])
    expect(c.querySelectorAll('.aw-woche')).toHaveLength(20)
  })

  it('was ansteht, steht gestrichelt oben — die Überschrift sagt es und zählt nur den Zeitraum', () => {
    const kommend = [0, 1].map((i) => ({ ...structuredClone(DEMO.weeks[i]!), start: tagNach(MONTAG, 7 * i) }))
    const s = zustand({ weeks: [...VERLAUF.weeks, ...kommend], fsWeeks: [...VERLAUF.fsWeeks, [], []] })
    const geplant = rechnung(s).grundlage.geplant.find((e) => !e.hilfsdienst && e.bereich && e.start === MONTAG)!
    const c = personZeigen(s, geplant.pid)
    const kopf = (x: HTMLElement) => x.querySelector('.aw-wochen')?.closest('section')?.querySelector('h2')?.textContent
    expect(kopf(c)).toBe(fill(t.awLetzteUndKommend, { dauer: zeitspanne(20, 'week', 'de') }))
    const oben = c.querySelector('.aw-monat')!
    expect(oben.querySelector('.aw-monat-name')?.textContent).toBe(monatsName('2026-10-01', 'de'))
    expect(oben.querySelectorAll('.aw-halb.is-geplant.is-aufgabe, .aw-halb.is-geplant.is-beides').length).toBeGreaterThan(0)
    const texte = [...oben.querySelectorAll('.aw-monat-text > span')].map((e) => ohneZahl(e.textContent))
    expect(texte).toContain(fill(t.awEintragStand, { bereich: kurz(geplant.bereich!), stand: t.awGeplantKurz }))
    // Gegenprobe: Ohne die kommenden Wochen steht nichts Gestricheltes da, und die Überschrift bleibt kurz.
    cleanup()
    const ohne = personZeigen(zustand(), geplant.pid)
    expect(ohne.querySelector('.aw-halb.is-geplant')).toBeNull()
    expect(kopf(ohne)).toBe(fill(t.awLetzte, { dauer: zeitspanne(20, 'week', 'de') }))
  })

  it('die laufende Woche nach dem Tag: am Donnerstag ist der Dienstag gehalten, am Montag steht er aus', () => {
    const kommend = [0, 1].map((i) => ({ ...structuredClone(DEMO.weeks[i]!), start: tagNach(MONTAG, 7 * i) }))
    const s = zustand({ weeks: [...VERLAUF.weeks, ...kommend], fsWeeks: [...VERLAUF.fsWeeks, [], []] })
    const dienstag = rechnung(s).grundlage.geplant.find((e) => !e.hilfsdienst && e.start === MONTAG && e.tab === 'mid')!
    /** Das Feld unter der Woche in der laufenden Woche (Oktober: 5., 12., 19.). */
    const feld = (c: HTMLElement) => c.querySelector('.aw-monat')!.querySelectorAll('.aw-woche')[1]!.querySelector('.aw-halb')!.className
    vi.setSystemTime(new Date(2026, 9, 15, 9, 0))
    const donnerstag = feld(personZeigen(s, dienstag.pid))
    expect(donnerstag).toMatch(/is-(aufgabe|beides)/)
    expect(donnerstag).not.toContain('is-geplant')
    cleanup()
    vi.setSystemTime(UHR)
    expect(feld(personZeigen(s, dienstag.pid))).toContain('is-geplant')
  })
})

/* ---- In einer fremden Sprache ------------------------------------------------ */

/**
 * Jede Karte einmal ansehen, jede Liste ganz aufklappen, jede Frage „In
 * Frage" öffnen, die erste Person öffnen — am Handy und am Tablet. Gelesen wird
 * wie im Durchgang durch die ganze Oberfläche (`tests/oberflaeche-durchgang.test.tsx`),
 * der die Auswertung nicht erreicht: Seine Uhr steht vor den Testwochen.
 */
function allesAblesen(state: AppState): string[] {
  const gelesen: string[] = []
  const lesen = () => gelesen.push(...sichtbareTexte())
  for (const geraet of ['handy', 'tablet'] as const) {
    breite(geraet)
    const { container } = zeige(state)
    lesen()
    container.querySelectorAll<HTMLElement>('.aw-karte .aw-mehr[aria-expanded]').forEach((m) => fireEvent.click(m))
    container.querySelectorAll<HTMLElement>('.aw-last-frage').forEach((f) => fireEvent.click(f))
    lesen()
    const person = container.querySelector<HTMLElement>('button.aw-z')
    if (person) {
      fireEvent.click(person)
      lesen()
      zurueck(container)
    }
    cleanup()
  }
  return gelesen
}

describe('In einer fremden Sprache steht nichts Deutsches da', () => {
  let bestand: FremdBestand
  const SPRACHEN = ['en', 'uk', 'ar', 'fr'] as const satisfies readonly Exclude<Lang, 'de'>[]

  beforeAll(async () => {
    await Promise.all(SPRACHEN.map((code) => loadOverlay(code)))
    bestand = await fremdsprachigerBestand()
  })

  /** Der Bestand ohne deutsche Namen, über `n` Wochen gestreckt wie oben. */
  function fremd(lang: Lang, n = 20): AppState {
    const z = bestand.zustand
    const weeks: Week[] = []
    const fsWeeks: FsInstance[][] = []
    for (let vor = n; vor >= 1; vor--) {
      const i = (n - vor) % z.weeks.length
      weeks.push({ ...structuredClone(z.weeks[i]!), start: tagNach(MONTAG, -7 * vor) })
      fsWeeks.push(structuredClone(z.fsWeeks[i] ?? []))
    }
    return { ...structuredClone(z), weeks, fsWeeks, screen: 'auswertung', lang, congLang: lang }
  }

  it.each(SPRACHEN)('%s', (lang) => {
    const finde = deutschFinder(lang, bestand.erfunden)
    const gelesen = allesAblesen(fremd(lang))
    expect(gelesen.length, 'kaum etwas gelesen').toBeGreaterThan(100)
    const reste = [...new Set(gelesen.flatMap((zeile) => finde(zeile).map((r) => `„${r.wort}" in „${zeile.slice(0, 100)}"`)))]
    expect(reste).toEqual([])
  })

  it('die Zahlen der Karten kommen aus der Sprache — auf Persisch', async () => {
    await loadOverlay('fa')
    const { container } = zeige(fremd('fa'))
    const werte = [...container.querySelectorAll('.aw-z-wert, .aw-karte-kopf .klein-text, .aw-tabelle td')].map((e) => e.textContent ?? '')
    expect(werte.filter((w) => /\p{Nd}/u.test(w)).length, 'keine Zahl gelesen').toBeGreaterThan(0)
    expect(werte.join(' ')).not.toMatch(/[0-9]/)
  })

  it('die Probe findet Deutsch, wo es steht', () => {
    // Dieselben Karten auf Deutsch, mit den Augen der fremden Prüfungen gelesen.
    const gelesen = allesAblesen(fremd('de'))
    for (const lang of ['uk', 'en'] as const) {
      expect(gelesen.flatMap(deutschFinder(lang, bestand.erfunden)).length, lang).toBeGreaterThan(50)
    }
  })
})
