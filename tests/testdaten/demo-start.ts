/**
 * **Der Start der Entwicklerseite** — die App mit den erfundenen Daten, ohne
 * Login und ohne Datenbank. Der Dev-Server liefert sie unter `/demo.html` aus
 * (`scripts/testdaten-grenze.mjs`); gebaut wird sie nie.
 *
 * Bis zum 2.10.2026 stand dieser Zweig in `src/app/init.ts`, hinter
 * `import.meta.env.DEV`. Die Testdaten landeten trotzdem im ausgelieferten
 * Bündel (siehe `testdaten.ts`). Jetzt kennt die App keinen Demo-Start mehr;
 * sie bekommt ihren Startzustand von hier (`<App start={entwicklerStart} />`).
 *
 * Dieselben Daten benutzen die Tests: `demoZustand()` ist der Bestand, den bis
 * dahin `initialState()` im Demo-Modus lieferte.
 *
 * **Ohne Sonderweg in der App.** Bis zum 2.10.2026 lief die Seite im
 * Datenstand `demo`, und an acht Stellen verhielt sich die App dann anders:
 * feste statt abgeleiteter Aufgaben, Bestätigen ohne Zusagen, ein „(Demo)" am
 * Rollennamen. Jetzt startet sie `ready` wie nach dem Laden und läuft dieselben
 * Wege wie der Betrieb — nur ohne Datenbank und mit gestellter Uhr (`uhr.ts`).
 */
import type { AppState } from '../../src/app/context'
import { initialState } from '../../src/app/init'
import { aufgabenAbgeleitet, reducer } from '../../src/app/reducer'
import { treffpunktAuswahl } from '../../src/components/treffpunkt-beschriftung'
import { asFontScale, asTheme, type FontScale } from '../../src/data/constants'
import { fsLeiterBinden } from '../../src/data/fs'
import { displayName, serviceQualKey } from '../../src/data/helpers'
import { pidsNachtragen } from '../../src/data/namensbindung'
import { platzAuswahl } from '../../src/data/offene-plaetze'
import { offeneMeldungen } from '../../src/data/plan-versand'
import { sentKey } from '../../src/data/planung/schluessel'
import { tauschbar } from '../../src/data/tausch'
import type { FsBereich, Lang, MeetingTab, NachrichtLog, PersoenlichLog, Person, Screen, SentLog, Theme } from '../../src/data/types'
import { DE } from '../../src/i18n/de'
import { CONG_TO_JW } from '../../src/i18n/langs'
import { buildDemoConfirmations } from './demo-zusagen'
import {
  buildDemoFsWeeks,
  buildDemoWeeks,
  CONGREGATION,
  DEMO_ABSENCES,
  DEMO_ANWESENHEIT,
  DEMO_EINSCHRAENKUNGEN,
  DEMO_FS_RULES,
  DEMO_GROUPS,
  DEMO_GRUPPENBESUCHE,
  DEMO_VORGEMERKTE_ANLAESSE,
  DEMO_MY_TASKS,
  DEMO_NOTIFICATIONS,
  DEMO_TROLLEY_PERSONEN,
  DEMO_TROLLEY_TERMINE,
  DEMO_TROLLEYS,
  DEMO_PERSONS,
  DEMO_PLAENE,
  DEMO_PLANER_NOTIZEN,
  demoPlanEintraege,
  DEMO_ADMIN,
  DEMO_SERVICES,
  DEMO_TAUSCH_ANFRAGEN,
  DEMO_UNBESTAETIGT,
} from './testdaten'

/**
 * Der Demo-Bestand als Zustand: die Versammlung „Musterstadt" mit rund hundert
 * Personen, vier Wochen Programm, Treffpunkten, Zusagen und Glocke.
 *
 * „Meine Aufgaben" stehen hier **fest** (`DEMO_MY_TASKS`), nicht abgeleitet:
 * Tests, die eine Aufgabenliste anzeigen, sollen nicht davon abhängen, welcher
 * Tag heute ist. Die Entwicklerseite leitet sie ab (`entwicklerStart`).
 *
 * **Namen an Personen binden wie der echte Ladevorgang** (`lib/daten/laden.ts`:
 * `pidsNachtragen`, `fsLeiterBinden`). Die Wochen tragen nur Namen; ohne Id
 * liefen Umbenennungen über den Namensweg, und eine kurzzeitige Namensdublette
 * beim Tippen nahm alle Zuteilungen des Namensvetters mit — gemessen am
 * 1.10.2026: „Manfred Albrecht" auf „Thomas Lindner" und zurück, danach stand
 * jede Aufgabe Lindners bei Albrecht.
 */
export function demoZustand(): AppState {
  // Einmal gebaut: Die Zusagen hängen an genau diesen Wochen.
  const weeks = pidsNachtragen(buildDemoWeeks(), DEMO_PERSONS)
  const fsWeeks = fsLeiterBinden(buildDemoFsWeeks(), DEMO_PERSONS)
  return {
    ...initialState(),
    admin: DEMO_ADMIN,
    congregation: { ...CONGREGATION },
    weeks,
    persons: DEMO_PERSONS,
    services: DEMO_SERVICES,
    groups: DEMO_GROUPS,
    fsRules: DEMO_FS_RULES,
    fsWeeks,
    absences: DEMO_ABSENCES,
    planerNotizen: DEMO_PLANER_NOTIZEN,
    anwesenheit: DEMO_ANWESENHEIT,
    notifs: DEMO_NOTIFICATIONS,
    myTasks: DEMO_MY_TASKS,
    confirmations: buildDemoConfirmations(weeks, DEMO_SERVICES, fsWeeks, DEMO_UNBESTAETIGT),
  }
}

/**
 * Der Hash der Entwicklerseite: `#s=<screen>&l=<lang>&c=<congLang>&…` springt
 * einen Zustand direkt an — für die Handbuch-Aufnahmen
 * (`docs/user-guide/capture-screenshots.sh`) und für Prüfungen im Browser.
 */
export interface DebugHash {
  screen?: Screen
  lang?: Lang
  congLang?: string
  theme?: Theme
  fontScale?: FontScale // fs=<Faktor> — Schriftgrößen-Stufe für Doku-Screenshots
  personId?: string
  /**
   * `me=<Person-Id>` — **wessen** App das hier ist (`state.personId`).
   *
   * Nicht dasselbe wie `p=`: Das wählt eine Person im Personen-Screen aus
   * (`selectedPersonId`), das hier meldet einen an. Ohne `me=` gehört die Seite
   * niemandem, und alles, was von der eigenen Person abhängt, ist nicht
   * anzusehen: der DU-Chip, „Deine Einträge" — und die Treffpunkte der
   * **eigenen** Predigtdienstgruppe.
   */
  me?: string
  tab?: MeetingTab // Programm/Planen-Tab (mid|we|fs|wp|zusagen|edit) — für Doku-Screenshots
  /** `w=<1…>` — die wievielte geladene Woche offen ist; die vierte ist die des Gedächtnismahls. */
  woche?: number
  fsBereich?: FsBereich // fb=<treffpunkte|gruppenbesuche|trolleys|grundplan> — Reiter im Predigtdienst (T120)
  admin?: boolean // Rechte erzwingen (pl=0 Verkündiger, pl=1 Admin, pl=2 Planer)
  /** `pl=2`: Planer — teilt zu und sendet, ändert die Pläne nicht (4.10.2026). */
  zuteiler?: boolean
  shot?: boolean // Screenshot-Modus: Spaltenschatten aus (randloses Zuschneiden)
  staleAt?: number // Offline-Stand vortäuschen (stale=<Stunden alt>) — Banner + nur lesen
  /** `langsam=1` (mit `stale=`): Der Stand steht, weil die Daten auf sich warten lassen — „Verbindung langsam". */
  staleLangsam?: boolean
  /** `vorlage=1`: das Blatt beim Öffnen vorlegen, wie nach dem Anmelden (T121). */
  vorlage?: boolean
  /**
   * `konto=1` — die Seite tritt auf wie ein angemeldeter Admin (T121, Phase 8):
   * mit Konten und Anmelde-Links. Erst dann zeigen die Personen den Stand der
   * Anmeldung, die Konto-Karte und „Links senden" — für die Handbuch-Aufnahmen.
   * Ausstellen kann die Seite trotzdem nichts: Ohne Client meldet „Link
   * senden" einen Fehler.
   */
  konto?: boolean
  /**
   * `ohnevers=1` (mit `s=login`): die Anmeldung, wie sie nach dem Abmelden ohne
   * Versammlung dasteht — mit dem Satz, warum (`keineVersammlung`, 21.10.2026).
   */
  keineVersammlung?: boolean
  /** `blatt=<name>`: ein Blatt, das sonst ein Tipp öffnet, gleich offen (`BLAETTER`). */
  blatt?: Blatt
}

/**
 * **Blätter, die der Hash öffnet** (T173) — damit die Laufzeit-Messung auch
 * sie misst. Die Aufgabe ist die erste eigene (`me=`), beim Tauschen die erste
 * tauschbare, beim S-89 die erste mit Zettel; `zuteilen` öffnet den Platz der
 * ersten eigenen Aufgabe mit Programmpunkt, `leiter` den ersten
 * Gruppentreffpunkt der offenen Woche, `sprache` die Wahl der
 * Versammlungssprache, `notizen` den Hinweis nach „Automatisch“ mit allen
 * Planer-Notizen. Blätter mit eigenem Zustand im Baustein (Programm,
 * Plan senden, Drucken) öffnet die Messung per Klick.
 */
export const BLAETTER = ['aufgabe', 'absage', 'tausch', 's89', 'zuteilen', 'leiter', 'sprache', 'uebernehmen', 'notizen', 'offen'] as const
export type Blatt = (typeof BLAETTER)[number]

function blattOeffnen(s: AppState, blatt: Blatt): AppState {
  const erste = s.myTasks[0]
  switch (blatt) {
    case 'aufgabe':
      return { ...s, myTaskId: erste?.id ?? null }
    case 'absage':
      return { ...s, absageId: erste?.id ?? null }
    case 'tausch':
      return { ...s, tauschId: s.myTasks.find((task) => tauschbar(task, s.personId, s))?.id ?? null }
    case 's89':
      return { ...s, s89: s.myTasks.find((task) => task.s89)?.s89 ?? null }
    case 'zuteilen': {
      const mitPunkt = s.myTasks.find((task) => task.title)
      return { ...s, slotSel: mitPunkt ? platzAuswahl(s.weeks, s.services, mitPunkt.id) : null }
    }
    case 'leiter': {
      const inst = s.fsWeeks[s.week]?.find((i) => i.grp)
      // Der Titel kanonisch — übersetzt wird er beim Anzeigen.
      return { ...s, slotSel: inst ? treffpunktAuswahl(inst, s.week, s.groups, { t: DE, tu: (text) => text }) : null }
    }
    case 'sprache':
      return { ...s, langSheetOpen: true, langSheetFor: 'cong' }
    case 'uebernehmen': {
      // Das erste Ersatzgesuch, sonst der erste freie Platz (T185).
      const req = s.substituteReqs[0]
      const platz = s.offenePlaetze[0]
      const uebernehmen = req ? { art: 'gesuch' as const, key: req.key } : platz ? { art: 'platz' as const, key: platz.key } : null
      return { ...s, uebernehmen }
    }
    case 'notizen': {
      // Nach „Automatisch“, alles besetzt: alle mit Planer-Notiz.
      const mitNotiz = Object.keys(s.planerNotizen)
      return { ...s, autoErgebnis: { woche: s.weeks[0]?.start ?? '', besetzt: mitNotiz.length, offen: [], mitNotiz } }
    }
    case 'offen':
      return mitOffenGebliebenen(s)
  }
}

/**
 * **Nach „Automatisch“, und etwas blieb offen** — wie in einer kleinen
 * Versammlung: In der zweiten Woche bedienen nur drei den Zoom und einer macht
 * den Rundgang. Am Dienstag geht es auf, am Sonntag fehlen beide, aus vier
 * verschiedenen Gründen. Zugeteilt hat die Automatik der App.
 */
function mitOffenGebliebenen(s: AppState): AppState {
  const nur: Record<string, string[]> = {
    [serviceQualKey('zoom')]: ['p10', 'p20', 'p27'],
    [serviceQualKey('rund')]: ['p21'],
  }
  const klein: AppState = {
    ...s,
    week: 1,
    persons: s.persons.map((p) => ({
      ...p,
      priv: { ...p.priv, ...Object.fromEntries(Object.entries(nur).map(([bereich, wer]) => [bereich, wer.includes(p.id)])) },
    })),
    // Niklas Feld (p10) ist in dieser Woche abwesend (`DEMO_ABSENCES`), Georg
    // Peters (p13) spricht am Sonntag das Schlussgebet.
    einschraenkungen: {
      wann: { p20: { wochen: { alle: 2, ab: '2026-09-07' } }, p27: { tab: 'mid' } },
      nichtZusammen: [['p13', 'p21']],
    },
    planerNotizen: { p27: 'Bedient den Zoom nur, wenn jemand Erfahrenes da ist' },
  }
  return { ...reducer(klein, { type: 'autoAssign', umfang: 'woche' }), toast: null }
}

export function parseDebugHash(hash: string, jetzt = Date.now()): DebugHash | null {
  const raw = hash.replace(/^#/, '')
  if (!raw) return null
  const p = new URLSearchParams(raw)
  const out: DebugHash = {}
  const s = p.get('s')
  if (s) out.screen = s as Screen
  const l = p.get('l')
  if (l) out.lang = l as Lang
  const c = p.get('c')
  // Der Hash darf den deutschen Namen tragen („c=Englisch") — getippt wird er
  // von Hand, und der Code ist nicht jedem geläufig. Geführt wird der Code.
  if (c) out.congLang = CONG_TO_JW[c] ?? c
  const th = asTheme(p.get('t'))
  if (th) out.theme = th
  const fs = asFontScale(p.get('fs'))
  if (fs) out.fontScale = fs
  const person = p.get('p')
  if (person) out.personId = person
  const me = p.get('me')
  if (me) out.me = me
  const tab = p.get('tab')
  if (tab === 'mid' || tab === 'we' || tab === 'fs' || tab === 'wp' || tab === 'zusagen' || tab === 'edit') out.tab = tab
  const w = Number(p.get('w'))
  if (Number.isInteger(w) && w > 0) out.woche = w - 1
  const fb = p.get('fb')
  if (fb === 'treffpunkte' || fb === 'gruppenbesuche' || fb === 'trolleys' || fb === 'grundplan') out.fsBereich = fb
  const pl = p.get('pl')
  if (pl === '0' || pl === '1') out.admin = pl === '1'
  if (pl === '2') {
    out.admin = false
    out.zuteiler = true
  }
  if (p.get('shot') === '1') out.shot = true
  if (p.get('vorlage') === '1') out.vorlage = true
  if (p.get('konto') === '1') out.konto = true
  if (p.get('ohnevers') === '1') out.keineVersammlung = true
  const blatt = p.get('blatt')
  if (blatt && (BLAETTER as readonly string[]).includes(blatt)) out.blatt = blatt as Blatt
  // stale=<Stunden>: Offline-Stand simulieren (ohne Netzabbruch nachstellbar)
  const stale = Number(p.get('stale'))
  if (Number.isFinite(stale) && stale > 0) out.staleAt = jetzt - stale * 3600_000
  if (out.staleAt !== undefined && p.get('langsam') === '1') out.staleLangsam = true
  return Object.keys(out).length ? out : null
}

/**
 * **Der Plan der ersten Woche ist gesendet**: Jeder Platz, den „Plan senden"
 * verschicken würde, steht im Versand-Tagebuch. Erst danach bietet „Meine
 * Aufgaben" die freien Plätze dieser Woche an — ohne Tagebuch gäbe es auf der
 * Seite nichts davon zu sehen. Dazu die Plätze der angemeldeten Person (`me=`)
 * aus allen Wochen: „Meine Aufgaben" zeigt nur, was mitgeteilt ist. Mit der
 * echten Uhr (Tests) liegen die Wochen zurück, und das Tagebuch bleibt leer.
 */
function demoVersand(s: AppState, me: string | undefined): SentLog {
  const person = s.persons.find((p) => p.id === me)
  const ich = person ? displayName(person) : null
  const meldungen = s.weeks.flatMap((week, wi) => [
    ...(wi === 0 ? offeneMeldungen(week, undefined, s.services, s.confirmations, {}, s.congregation.times) : []),
    ...offeneMeldungen(week, s.fsWeeks[wi], s.services, s.confirmations, {}, s.congregation.times).filter(
      (m) => m.name === ich,
    ),
  ])
  return Object.fromEntries(meldungen.map((m) => [sentKey(m.key, m.name), '2026-09-06T18:00:00.000Z']))
}

/** Auf der Entwicklerseite ohne Konto (Phase 5g-2): Ihre Zeilen im Tagebuch erreichten niemanden. */
const DEMO_OHNE_KONTO = ['Elke Brandt', 'Jörg Roth']

/**
 * **Wer davon persönlich zu sagen ist** — die Zeilen der Personen ohne Konto.
 * Für den Sonntag hat der Planer es schon gesagt und abgehakt; so zeigt die
 * Seite beide Lagen des Hakens.
 */
function demoPersoenlich(versand: SentLog): PersoenlichLog {
  return Object.fromEntries(
    Object.keys(versand)
      .filter((schluessel) => DEMO_OHNE_KONTO.some((name) => schluessel.endsWith(` ${name}`)))
      .map((schluessel) => [schluessel, schluessel.includes('|we|') ? '2026-09-06T19:30:00.000Z' : null]),
  )
}

/** An Jörg Roth ging die fertige Nachricht schon hinaus (T241), an Elke Brandt noch nicht. */
function demoNachrichten(versand: SentLog): NachrichtLog {
  return Object.fromEntries(
    Object.keys(versand)
      .filter((schluessel) => schluessel.endsWith(' Jörg Roth'))
      .map((schluessel) => [schluessel, '2026-09-07T06:30:00.000Z']),
  )
}

/**
 * **Konten und Links für `konto=1`**, nach der gestellten Uhr (7.9.2026): jede
 * dritte Person angemeldet — die erste als Admin —, jede dritte mit Link, der
 * erste davon abgelaufen, jeder zweite als gesendet vermerkt. Mit `me=` ist das Konto
 * dieser Person das eigene.
 */
function demoKonten(persons: readonly Person[], me: string | undefined): Pick<AppState, 'userId' | 'members' | 'anmeldeLinks'> {
  const members = persons
    .filter((_, i) => i % 3 === 0)
    .map((p, j) => ({ userId: p.id === me ? 'demo-konto' : `konto-${p.id}`, email: '', personId: p.id, admin: j === 0, zuteiler: false }))
  const anmeldeLinks = persons
    .filter((_, i) => i % 3 === 1)
    .map((p, j) => ({
      personId: p.id,
      gueltigBis: j === 0 ? '2026-09-01T09:00:00.000Z' : '2026-10-01T09:00:00.000Z',
      erstelltAt: j === 0 ? '2026-08-02T09:00:00.000Z' : '2026-09-01T09:00:00.000Z',
      gesendetAt: j % 2 === 1 ? '2026-09-01T09:00:00.000Z' : null,
      benutztAt: null,
    }))
  return { userId: 'demo-konto', members, anmeldeLinks }
}

/**
 * Startzustand der Entwicklerseite: der Demo-Bestand, dazu was der Hash
 * verlangt. Ohne `s=` beginnt sie auf dem Start-Bildschirm, angemeldet ist
 * niemand — wer die Anmeldemaske sehen will, nennt sie (`#s=login`).
 *
 * „Meine Aufgaben" und Ersatzgesuche werden **abgeleitet** wie nach dem Laden
 * im Betrieb — aus den Wochen, den Zusagen und der Person aus `me=`. Ohne
 * `me=` gehört die Seite niemandem, und es gibt keine eigenen Aufgaben.
 */
export function entwicklerStart(hash: string = location.hash): AppState {
  const debug = parseDebugHash(hash)
  // Screenshot-Modus: Spaltenschatten per Attribut abschalten, damit die
  // Doku-Screenshots randlos zugeschnitten werden können (siehe shell.css).
  if (debug?.shot) document.documentElement.dataset.shot = '1'
  const basis = demoZustand()
  const versand = demoVersand(basis, debug?.me)
  const start = aufgabenAbgeleitet({
    ...basis,
    // Gruppenbesuche (T120) nur hier, nicht in `demoZustand`: Die Tests laufen
    // mit der echten Uhr, und ein Besuch im Bestand machte jede Ansicht des
    // Predigtdienstes vom Kalender abhängig. Die Seite hat ihre gestellte.
    gruppenbesuche: DEMO_GRUPPENBESUCHE,
    vorgemerkteAnlaesse: DEMO_VORGEMERKTE_ANLAESSE,
    einschraenkungen: DEMO_EINSCHRAENKUNGEN,
    // Trolleys (T121) ebenso nur hier — samt dem Aufgabenbereich derer, die
    // mit ihm gehen dürfen.
    trolleys: DEMO_TROLLEYS,
    trolleyTermine: DEMO_TROLLEY_TERMINE,
    persons: basis.persons.map((p) =>
      DEMO_TROLLEY_PERSONEN.includes(p.id) ? { ...p, priv: { ...p.priv, zeugnis: true } } : p,
    ),
    // Und die Weiteren Pläne (Phase 5).
    plaene: DEMO_PLAENE,
    planEintraege: demoPlanEintraege(),
    // Eine Tausch-Anfrage an Bernd Klein (T153) — gilt bis Dienstag, 15.9.,
    // also nur mit der gestellten Uhr der Seite.
    tauschAnfragen: DEMO_TAUSCH_ANFRAGEN,
    sentLog: versand,
    persoenlich: demoPersoenlich(versand),
    nachrichten: demoNachrichten(versand),
    screen: debug?.screen ?? 'start',
    tab: debug?.tab ?? basis.tab,
    week: debug?.woche !== undefined && basis.weeks[debug.woche] ? debug.woche : basis.week,
    fsBereich: debug?.fsBereich ?? basis.fsBereich,
    theme: debug?.theme ?? basis.theme,
    fontScale: debug?.fontScale ?? basis.fontScale,
    admin: debug?.admin ?? basis.admin,
    zuteiler: debug?.zuteiler ?? basis.zuteiler,
    personId: debug?.me ?? null,
    selectedPersonId: debug?.personId ?? null,
    staleAt: debug?.staleAt ?? null,
    staleLangsam: debug?.staleLangsam ?? false,
    keineVersammlung: debug?.keineVersammlung ?? false,
    // Liegt nichts vor (ohne `me=` keine eigenen Aufgaben), bleibt es zu —
    // die Ableitung prüft das (`vorzulegen`).
    confirmOpen: debug?.vorlage === true,
    lang: debug?.lang ?? basis.lang,
    congLang: debug?.congLang ?? basis.congLang,
    // Ein Hash mit `tab=` ist eine Wahl — sonst spränge der Reiter beim
    // ersten Navigieren weg und die Doku-Screenshots zeigten das Falsche.
    terminGewaehlt: debug?.tab != null,
    ...(debug?.konto ? demoKonten(basis.persons, debug.me) : {}),
  })
  // Erst nach der Ableitung: Die Blätter hängen an den eigenen Aufgaben.
  return debug?.blatt ? blattOeffnen(start, debug.blatt) : start
}
