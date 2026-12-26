import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aufgabenAbgeleitet, reducer } from './reducer'
import { hatAuxKlasse } from '../data/aux-class'
import { KEINE_EINSCHRAENKUNGEN } from '../data/einschraenkungen'
import type { AppAction, AppState } from './context'
import type { HydratePayload } from './context'
import { fill } from '../i18n/useT'
import type { Befund } from '../../supabase/functions/import-week/befunde.ts'
import {
  buildDemoFsWeeks,
  buildDemoWeeks,
  buildImportWeek,
  CONGREGATION,
  DEMO_ABSENCES,
  DEMO_FS_RULES,
  DEMO_GROUPS,
  DEMO_MY_TASKS,
  DEMO_NOTIFICATIONS,
  DEMO_ADMIN,
  DEMO_PERSONS,
  DEMO_REMINDERS,
  DEMO_SERVICES,
} from '../../tests/testdaten/testdaten'
import { LABEL_VORTRAG, LABEL_WT_STUDIUM } from '../data/constants'
import { mahlStelle } from '../data/gedaechtnismahl'
import { displayName, isGuestRole, isNameless, isQualified, isSong, istAusgefallen, ROLE_OWN_SPEAKER, serviceQualKey } from '../data/helpers'
import { pidsNachtragen } from '../data/namensbindung'
import { allePlaetze, auswahlFuer, platzKey } from '../data/plaetze'
import { diensteDerSprache } from './useDienste'
import { fsTaskKey, genFsWeek, neueRegel } from '../data/fs'
import { deriveMyTasks, eachAssignedSlot } from '../data/planung/aufgaben'
import { sentKey } from '../data/planung/schluessel'
import { offeneMeldungen } from '../data/plan-versand'
import { helferKey, punktKey } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { rechteVon } from '../data/rechte'
import { tagNach } from '../data/meeting-dates'
import { itemMinutes } from '../data/meeting-edit'
import { DE as t } from '../i18n/de'
import { alsFreitext } from '../i18n/translate'
import type { AnmeldeLink, PartItem, PartSlotSelection, Person, SlotSelection, Week } from '../data/types'
import { STANDARD_ZEITEN } from '../data/vorgaben'

/** Ein Montag, den die Demo-Wochen nicht haben — für frisch importierte Wochen. */
const NEUER_MONTAG = '2026-10-12'

/** Ein Anmelde-Link, ausgestellt am Tag der Demo-Uhr. */
const link = (personId: string): AnmeldeLink => ({
  personId,
  gueltigBis: '2026-10-07T09:00:00.000Z',
  erstelltAt: '2026-09-07T09:00:00.000Z',
  gesendetAt: null,
  benutztAt: null,
})

/** Voller Demo-AppState; `over` überschreibt einzelne Felder je Test. */
function makeState(over: Partial<AppState> = {}): AppState {
  return {
    screen: 'start',
    week: 0,
    tab: 'mid',
    fsBereich: 'treffpunkte',
    theme: 'auto',
    fontScale: 1,
    sitzungPruefen: false,
    admin: DEMO_ADMIN,
    zuteiler: false,
    ansicht: null,
    congregation: { ...CONGREGATION },
    congregationId: null,
    userId: null,
    personId: null,
    dataStatus: 'ready',
    dataEmpty: false,
    staleAt: null,
    staleLangsam: false,
    members: [],
    anmeldeLinks: [],
    auxClass: false,
    weeks: buildDemoWeeks(),
    persons: [...DEMO_PERSONS],
    services: [...DEMO_SERVICES],
    groups: [...DEMO_GROUPS],
    fsRules: [...DEMO_FS_RULES],
    fsWeeks: buildDemoFsWeeks(),
    gruppenbesuche: [],
    vortraege: [],
    vorgemerkteAnlaesse: [],
    trolleys: [],
    trolleyTermine: [],
    plaene: [],
    planEintraege: [],
    absences: [...DEMO_ABSENCES],
    planerNotizen: {},
    einschraenkungen: KEINE_EINSCHRAENKUNGEN,
    autoErgebnis: null,
    absagen: [],
    anwesenheit: [],
    tauschAnfragen: [],
    abgelehnteGesuche: [],
    notifs: [...DEMO_NOTIFICATIONS],
    slotSel: null,
    selectedPersonId: null,
    importing: false,
    myTasks: [...DEMO_MY_TASKS],
    confirmations: {},
    sentLog: {},
    persoenlich: {},
    nachrichten: {},
    confirmOpen: false,
    myTaskId: null,
    absageId: null,
    tauschId: null,
    uebernehmen: null,
    speicherFehler: false,
    bescheidSagen: [],
    bereicheWeg: {},
    substituteReqs: [],
    offenePlaetze: [],
    s89: null,
    reminders: { ...DEMO_REMINDERS },
    lang: 'de',
    langSheetOpen: false,
    langSheetFor: 'cong',
    svcSheet: null,
    terminGewaehlt: true, // Tests wählen Woche/Reiter selbst — kein Springen (T82)
    sprungZiel: null,
    planenVon: null,
    wochenVon: null,
    congLang: 'de',
    progLangs: [],
    langSearch: '',
    toast: null,
    welcomePending: false,
    keineVersammlung: false,
    ...over,
  }
}

/** Erster zuteilbarer Programmpunkt-Slot (kein Lied) einer Woche. */
function firstPartSlot(week: Week, tab: 'mid' | 'we'): PartSlotSelection {
  for (let si = 0; si < week[tab].sections.length; si++) {
    const items = week[tab].sections[si]!.items
    for (let ii = 0; ii < items.length; ii++) {
      if (!isSong(items[ii]!) && (items[ii] as PartItem).names.length > 0) {
        return { kind: 'part', wi: 0, tab, si, ii, ni: 0, priv: null, groups: false, label: 'Test' }
      }
    }
  }
  throw new Error('kein Programmpunkt-Slot gefunden')
}

/** Steht `name` irgendwo in den Zuteilungen (Programmpunkte + Hilfsdienste)? */
function weeksContainName(weeks: Week[], name: string): boolean {
  for (const w of weeks) {
    for (const tab of ['mid', 'we'] as const) {
      for (const s of w[tab].sections) {
        for (const it of s.items) {
          if (!isSong(it) && (it as PartItem).names.some((n) => n.name === name)) return true
        }
      }
      for (const arr of Object.values(w[tab].helpers)) if (arr.some((s) => s.name === name)) return true
    }
  }
  return false
}

const person = (name: string): Person => DEMO_PERSONS.find((p) => displayName(p) === name)!

/**
 * Eine Neuableitung anstoßen (`myTasks`, `substituteReqs`).
 *
 * Der Reducer rechnet nach, sobald sich eine seiner Rechengrundlagen geändert
 * hat; ein Sprachwechsel ist der billigste Anstoß dafür. Auf **dieselbe**
 * Sprache zu wechseln ändert nichts und löst deshalb zu Recht auch nichts aus —
 * darum hier immer die andere.
 */
const neuAbgeleitet = (s: AppState): AppState =>
  reducer(s, { type: 'setLang', lang: s.lang === 'de' ? 'en' : 'de' })

/**
 * Das Versand-Tagebuch, wie „Plan senden" es für jede Person und alle vier
 * Platzsorten samt Treffpunkt-Leitungen führt.
 */
function allesGesendet(s: AppState): AppState['sentLog'] {
  // Ein Tag vor allen Demo-Wochen: Vergangenes lässt „Plan senden" aus.
  const davor = new Date(2026, 0, 1)
  const meldungen = s.weeks.flatMap((w, wi) =>
    offeneMeldungen(w, s.fsWeeks[wi], s.services, {}, {}, s.congregation.times, davor),
  )
  return Object.fromEntries(meldungen.map((m) => [sentKey(m.key, m.name), '2026-09-06T18:00:00.000Z']))
}

/** Derselbe Stand, nachdem der Planer alles gesendet hat. */
const mitVersand = (s: AppState): AppState => ({ ...s, sentLog: allesGesendet(s) })

describe('isNameless', () => {
  it('true nur ohne jeglichen Namen', () => {
    expect(isNameless({ fn: '', ln: '' } as Person)).toBe(true)
    expect(isNameless({ fn: '  ', ln: '' } as Person)).toBe(true)
    expect(isNameless({ fn: 'A', ln: '' } as Person)).toBe(false)
    expect(isNameless({ fn: '', ln: 'Beispiel' } as Person)).toBe(false)
  })
})

describe('navigate (Rechteprüfung)', () => {
  it('Planer darf jede Ansicht', () => {
    expect(reducer(makeState({ admin: true }), { type: 'navigate', screen: 'planen' }).screen).toBe('planen')
    expect(reducer(makeState({ admin: true }), { type: 'navigate', screen: 'personen' }).screen).toBe('personen')
  })

  it('Nicht-Planer wird von Planer-Ansichten auf Programm umgeleitet', () => {
    const s = makeState({ admin: false, personId: 'p9', groups: [] })
    expect(reducer(s, { type: 'navigate', screen: 'planen' }).screen).toBe('programm')
    expect(reducer(s, { type: 'navigate', screen: 'personen' }).screen).toBe('programm')
    expect(reducer(s, { type: 'navigate', screen: 'einstellungen' }).screen).toBe('programm')
    expect(reducer(s, { type: 'navigate', screen: 'aufgaben' }).screen).toBe('aufgaben') // erlaubt
  })

  it('Gruppenaufseher darf Planen, aber weder Personen noch Einstellungen (T120)', () => {
    // p1 ist Aufseher (ov) von Gruppe 1 → fsOverseer. Die Einstellungen
    // brauchte er nur für den Grundplan seiner Gruppe; der steht seit T120 im
    // Predigtdienst.
    const s = makeState({ admin: false, personId: 'p1' })
    expect(reducer(s, { type: 'navigate', screen: 'planen' }).screen).toBe('planen')
    expect(reducer(s, { type: 'navigate', screen: 'einstellungen' }).screen).toBe('programm')
    expect(reducer(s, { type: 'navigate', screen: 'personen' }).screen).toBe('programm')
  })

  it('merkt sich, woher das Planen kommt — jede Navigation ohne Angabe vergisst es (T144)', () => {
    // Von außen (Start, Mitteilung, Push) gibt es keinen Weg zurück außer „Fertig".
    const ausWahl = reducer(makeState({ admin: true }), { type: 'navigate', screen: 'planen', thema: 'predigtdienst', von: 'planung' })
    expect(ausWahl.planenVon).toBe('planung')
    expect(reducer(ausWahl, { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'mid' } }).planenVon).toBeNull()
    expect(reducer(ausWahl, { type: 'navigate', screen: 'start' }).planenVon).toBeNull()
    // Innerhalb des Planens (Reiter, Woche) bleibt es.
    expect(reducer(ausWahl, { type: 'setTab', tab: 'mid' }).planenVon).toBe('planung')
  })

  it('die Seite der Wochen merkt sich Start, solange man von ihr aus plant und zu ihr zurückkehrt', () => {
    const wochen = reducer(makeState({ admin: true }), { type: 'navigate', screen: 'wochen', von: 'start' })
    expect(wochen.wochenVon).toBe('start')
    const woche = reducer(wochen, { type: 'navigate', screen: 'planen', woche: { wi: 0, tab: 'mid' }, von: 'wochen' })
    expect(woche.wochenVon).toBe('start')
    // Zurück zu den Wochen: Sie wissen noch, dass sie von Start kamen.
    expect(reducer(woche, { type: 'navigate', screen: 'wochen' }).wochenVon).toBe('start')
    // Gegenprobe: Jeder andere Weg vergisst es — auch die Wochen von der Wahl.
    expect(reducer(woche, { type: 'navigate', screen: 'start' }).wochenVon).toBeNull()
    const vonDerWahl = reducer(makeState({ admin: true, screen: 'planung' }), { type: 'navigate', screen: 'wochen' })
    expect(vonDerWahl.wochenVon).toBeNull()
  })

  it('setzt den fs-Tab beim Verlassen von Programm/Planen zurück', () => {
    expect(reducer(makeState({ tab: 'fs' }), { type: 'navigate', screen: 'aufgaben' }).tab).toBe('mid')
    expect(reducer(makeState({ tab: 'fs', admin: true }), { type: 'navigate', screen: 'planen' }).tab).toBe('fs')
    expect(reducer(makeState({ tab: 'we' }), { type: 'navigate', screen: 'aufgaben' }).tab).toBe('we')
  })

  /*
   * **Vom Start-Bildschirm auf eine bestimmte Woche** (T95). Die Planungs-Karte
   * nennt die Woche, in der etwas zu tun ist; ein Tipp muss genau dort landen,
   * nicht bei der nächsten Zusammenkunft. Über dieselbe Aktion wie jede
   * Navigation, damit die Rechteprüfung eine Stelle bleibt.
   */
  it('mit Zielwoche öffnet Planen genau diese Woche und diesen Reiter', () => {
    const s = makeState({ admin: true, week: 0, tab: 'mid', terminGewaehlt: false })
    const next = reducer(s, { type: 'navigate', screen: 'planen', woche: { wi: 2, tab: 'fs' } })
    expect(next).toMatchObject({ screen: 'planen', week: 2, tab: 'fs' })
    // Eine Wahl wie das Blättern: Der nächste Wechsel springt nicht weg (T82).
    expect(next.terminGewaehlt).toBe(true)
  })

  it('ohne Planer-Recht bleibt es beim Programm — und die Woche wird nicht umgestellt', () => {
    // Die Karte steht nur beim Planer; ein veralteter Knopf oder ein
    // Doppeltipp nach Rechteentzug darf trotzdem nirgends hinführen.
    const s = makeState({ admin: false, personId: 'p9', groups: [], week: 1, tab: 'we' })
    const next = reducer(s, { type: 'navigate', screen: 'planen', woche: { wi: 3, tab: 'mid' } })
    expect(next.screen).toBe('programm')
    expect(next.week).not.toBe(3)
  })

  it('eine Zielwoche außerhalb des Bestands wird an seinen Rand gelegt', () => {
    // Zwischen Rechnen und Tippen kann ein Nachladen die Wochen verkürzt haben.
    const s = makeState({ admin: true })
    const zuWeit = reducer(s, { type: 'navigate', screen: 'planen', woche: { wi: 99, tab: 'mid' } })
    expect(zuWeit.week).toBe(s.weeks.length - 1)
    expect(reducer(s, { type: 'navigate', screen: 'planen', woche: { wi: -1, tab: 'mid' } }).week).toBe(0)
  })

  it('„Bearbeiten" gibt es nur im Planen — im Programm wird daraus die Zusammenkunft', () => {
    const s = makeState({ admin: true })
    const next = reducer(s, { type: 'navigate', screen: 'programm', woche: { wi: 1, tab: 'edit' } })
    expect(next).toMatchObject({ screen: 'programm', week: 1, tab: 'mid' })
  })

  it('… für Admin und Planer — wer die Woche plant, richtet sie auch ein (15.10.2026)', () => {
    const admin = reducer(makeState({ admin: true }), { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'edit' } })
    expect(admin).toMatchObject({ screen: 'planen', tab: 'edit' })
    const planer = reducer(makeState({ admin: false, zuteiler: true }), { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'edit' } })
    expect(planer).toMatchObject({ screen: 'planen', week: 1, tab: 'edit' })
    // Wer nicht plant, kommt dort nicht hin — der Gruppenaufseher plant nur
    // Treffpunkte. Er darf ins Planen, also misst das die Grenze am Reiter.
    const aufseher = reducer(
      makeState({ admin: false, zuteiler: false, personId: 'p-auf', groups: [{ id: 'g1', name: 'Gruppe 1', overseerId: 'p-auf', assistantId: null }] }),
      { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'edit' } },
    )
    expect(aufseher.screen).toBe('planen')
    expect(aufseher.tab).not.toBe('edit')
  })

  it('der Planer kommt ins Planen aller Themen und zu den Personen — die Einstellungen bleiben zu', () => {
    const s = makeState({ admin: false, zuteiler: true })
    expect(reducer(s, { type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte' }).screen).toBe('planen')
    expect(reducer(s, { type: 'navigate', screen: 'planen', thema: 'weitere' })).toMatchObject({ screen: 'planen', tab: 'wp' })
    // „sie müssen ja auch einstellen können, was eine Person an Aufgaben machen darf"
    expect(reducer(s, { type: 'navigate', screen: 'personen' }).screen).toBe('personen')
    expect(reducer(s, { type: 'navigate', screen: 'einstellungen' }).screen).toBe('programm')
  })
})

/*
 * **Befristet (T124): die Ansicht einer anderen Stufe.** Nur ein echtes
 * Admin-Konto schaltet; fällt der Bildschirm unter der Ansicht weg, geht es
 * zum Start.
 */
describe('setAnsicht (T124)', () => {
  const VERKUENDIGER = { stufe: 'verkuendiger', gruppe: null } as const
  const PLANER = { stufe: 'planer', gruppe: null } as const

  it('ohne echtes Admin-Recht ändert sich nichts — auch nicht für den Planer', () => {
    const s = makeState({ admin: false, zuteiler: true, screen: 'profil' })
    expect(reducer(s, { type: 'setAnsicht', ansicht: VERKUENDIGER })).toBe(s)
  })

  it('der Admin schaltet um und wieder zurück — der Bildschirm bleibt, wo er erlaubt ist', () => {
    const an = reducer(makeState({ admin: true, screen: 'profil' }), { type: 'setAnsicht', ansicht: VERKUENDIGER })
    expect(an.ansicht).toEqual(VERKUENDIGER)
    expect(an.screen).toBe('profil')
    const aus = reducer(an, { type: 'setAnsicht', ansicht: null })
    expect(aus.ansicht).toBeNull()
    expect(aus.screen).toBe('profil')
  })

  it('fällt der Bildschirm weg, geht es zum Start', () => {
    expect(reducer(makeState({ admin: true, screen: 'einstellungen' }), { type: 'setAnsicht', ansicht: PLANER }).screen).toBe('start')
    // Die Personen pflegt der Planer mit — sie bleiben stehen.
    expect(reducer(makeState({ admin: true, screen: 'personen' }), { type: 'setAnsicht', ansicht: PLANER }).screen).toBe('personen')
    expect(reducer(makeState({ admin: true, screen: 'planung' }), { type: 'setAnsicht', ansicht: VERKUENDIGER }).screen).toBe('start')
    // Planen bleibt dem Planer — auch beim Bearbeiten des Programms.
    expect(reducer(makeState({ admin: true, screen: 'planen', tab: 'edit' }), { type: 'setAnsicht', ansicht: PLANER }).screen).toBe('planen')
  })

  it('fällt der Bildschirm weg, steht derselbe Zustand da wie nach navigate zum Start über den ganzen Reducer', () => {
    // Der navigate-Fall läuft dabei direkt im Teil (`aktionen/ansicht.ts`), ohne
    // die Nachschritte des Reducers (Ableitung, Entzug, verwaiste
    // Treffpunkt-Zusagen). Die ändern bei navigate nichts: Wochen, Treffpunkte,
    // Zusagen und die übrigen Rechengrundlagen bleiben dieselben. Geprüft mit
    // abgeleiteten Aufgaben und allem, was navigate abräumt.
    const s = aufgabenAbgeleitet(
      makeState({
        admin: true,
        screen: 'einstellungen',
        personId: DEMO_PERSONS[0]!.id,
        slotSel: firstPartSlot(buildDemoWeeks()[0]!, 'mid'),
        selectedPersonId: DEMO_PERSONS[1]!.id,
        langSheetOpen: true,
        sprungZiel: 'einspringen',
        planenVon: 'wochen',
      }),
    )
    const nachher = reducer(s, { type: 'setAnsicht', ansicht: PLANER })
    expect(nachher.screen).toBe('start')
    expect(nachher.slotSel).toBeNull()
    expect(nachher).toEqual(reducer({ ...s, ansicht: PLANER }, { type: 'navigate', screen: 'start' }))
  })

  it('der Gruppenaufseher behält Planen nur bei den Treffpunkten', () => {
    const aufseher = { stufe: 'gruppenaufseher', gruppe: 'g1' } as const
    const groups = [{ id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null }]
    expect(reducer(makeState({ admin: true, groups, screen: 'planen', tab: 'fs' }), { type: 'setAnsicht', ansicht: aufseher }).screen).toBe('planen')
    expect(reducer(makeState({ admin: true, groups, screen: 'planen', tab: 'mid' }), { type: 'setAnsicht', ansicht: aufseher }).screen).toBe('start')
  })

  it('unter der Ansicht weist navigate ab, was die Stufe nicht sieht', () => {
    const s = reducer(makeState({ admin: true, screen: 'profil' }), { type: 'setAnsicht', ansicht: VERKUENDIGER })
    expect(reducer(s, { type: 'navigate', screen: 'personen' }).screen).toBe('programm')
  })

  it('das Abmelden beendet die Ansicht', () => {
    const s = reducer(makeState({ admin: true, screen: 'profil' }), { type: 'setAnsicht', ansicht: VERKUENDIGER })
    expect(reducer(s, { type: 'logout' }).ansicht).toBeNull()
  })
})

/*
 * **Das Menü nach Themen** (T120). Zusammenkünfte und Predigtdienst sind keine
 * eigenen Bildschirme, sondern eine Sicht auf Programm/Planen: Das Thema bringt
 * seinen Reiter mit, der Schalter Ansehen/Planen wechselt den Bildschirm.
 */
describe('navigate nach Thema (T120)', () => {
  it('der Predigtdienst öffnet die Treffpunkte', () => {
    const next = reducer(makeState({ admin: true, tab: 'we' }), {
      type: 'navigate', screen: 'programm', thema: 'predigtdienst',
    })
    expect(next).toMatchObject({ screen: 'programm', tab: 'fs' })
  })

  /*
   * **Welche Zusammenkunft, steht fest** (3.10.2026). Hier stand nur „eine der
   * beiden" (`['mid', 'we']`), ohne feste Uhr — der Test hätte jede Wahl
   * hingenommen. Die Regel (`zusammenkunftDerWoche`): die nächste Zusammenkunft,
   * wenn sie in der gezeigten Woche liegt, sonst die unter der Woche; die Woche
   * selbst bleibt. Die Demo-Woche 0 ist der 7.–13.9.2026, Di 19:00 und So 10:00.
   */
  describe('vom Predigtdienst zu den Zusammenkünften: zurück auf eine Zusammenkunft', () => {
    const zuDenZusammenkuenften = (over: Partial<AppState>, tag: number) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 8, tag, 10))
      try {
        return reducer(makeState({ admin: true, tab: 'fs', terminGewaehlt: true, ...over }), {
          type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte',
        })
      } finally {
        vi.useRealTimers()
      }
    }

    it('am Montag die unter der Woche — sie ist die nächste', () => {
      expect(zuDenZusammenkuenften({ week: 0 }, 7)).toMatchObject({ screen: 'planen', week: 0, tab: 'mid' })
    })

    it('am Mittwoch der Sonntag — der Dienstag ist vorbei', () => {
      expect(zuDenZusammenkuenften({ week: 0 }, 9)).toMatchObject({ screen: 'planen', week: 0, tab: 'we' })
    })

    it('in einer anderen Woche die unter der Woche — und die Woche bleibt', () => {
      // Wer zwei Wochen weiter blättert, will dort bleiben; der Sonntag der
      // laufenden Woche gehört nicht hierher.
      expect(zuDenZusammenkuenften({ week: 2 }, 9)).toMatchObject({ week: 2, tab: 'mid' })
    })

    it('aus den Weiteren Plänen gilt dasselbe', () => {
      expect(zuDenZusammenkuenften({ week: 0, tab: 'wp' }, 9)).toMatchObject({ week: 0, tab: 'we' })
    })
  })

  it('wer schon bei den Zusammenkünften ist, behält seinen Reiter', () => {
    // Auch „Bearbeiten": Es gehört zu den Zusammenkünften und bleibt im Planen.
    for (const tab of ['we', 'edit'] as const) {
      const next = reducer(makeState({ admin: true, tab, terminGewaehlt: true, screen: 'planen' }), {
        type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte',
      })
      expect(next.tab).toBe(tab)
    }
  })

  it('der Gruppenaufseher plant nur den Predigtdienst', () => {
    const s = makeState({ admin: false, personId: 'p1', tab: 'mid' })
    // Ausdrücklich die Zusammenkünfte planen → er sieht sie an.
    expect(reducer(s, { type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte' })).toMatchObject({
      screen: 'programm',
    })
    // Planen ohne Thema (Push, Sprung) → seine Treffpunkte, wie vor T120.
    expect(reducer(s, { type: 'navigate', screen: 'planen' })).toMatchObject({ screen: 'planen', tab: 'fs' })
    // Auch mit einer Zielwoche, die eine Zusammenkunft nennt.
    expect(
      reducer(s, { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'mid' } }),
    ).toMatchObject({ screen: 'planen', tab: 'fs', week: 1 })
  })

  it('setFsBereich wechselt den Bereich und ist ohne Änderung wirkungslos', () => {
    const s = makeState()
    const grund = reducer(s, { type: 'setFsBereich', bereich: 'grundplan' })
    expect(grund.fsBereich).toBe('grundplan')
    expect(reducer(grund, { type: 'setFsBereich', bereich: 'grundplan' })).toBe(grund)
  })

  it('eine neue Sitzung beginnt bei den Treffpunkten', () => {
    const s = makeState({ fsBereich: 'grundplan', screen: 'planen' })
    expect(reducer(s, { type: 'logout' })).toMatchObject({ screen: 'login', fsBereich: 'treffpunkte' })
  })

  it('der Sprung zu einer Woche bei den Treffpunkten zeigt ihre Treffpunkte (16.10.2026)', () => {
    // Stand der Bereich noch auf Grundplan oder Gruppenbesuchen, zeigte der
    // Sprung keine Woche — die Treffpunkte, um die es ging, fehlten.
    for (const fsBereich of ['grundplan', 'gruppenbesuche'] as const) {
      const s = makeState({ admin: true, screen: 'planen', fsBereich })
      expect(reducer(s, { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'fs' } })).toMatchObject({
        tab: 'fs', week: 1, fsBereich: 'treffpunkte',
      })
      // Gegenprobe: Ein Sprung zu einer Zusammenkunft lässt den Bereich, wie er ist.
      expect(reducer(s, { type: 'navigate', screen: 'planen', woche: { wi: 1, tab: 'mid' } }).fsBereich).toBe(fsBereich)
    }
  })
})

/*
 * **Die Auswahl eines Platzes gilt in seinem Reiter** (16.10.2026). Am Desktop
 * steht das Zuteilen-Blatt als Spalte neben dem Plan; wechselte man den Reiter
 * oder den Bereich, blieb die Auswahl stehen und sprang als Blatt auf — für
 * einen Platz, den dort niemand sah.
 */
describe('Auswahl beim Wechsel der Ansicht', () => {
  const platz: SlotSelection = { kind: 'part', wi: 0, tab: 'mid', si: 0, ii: 0, ni: 0, label: '', priv: null, groups: false }
  const treffpunkt: SlotSelection = { kind: 'fs', wi: 0, instId: 'a', label: '', priv: 'treffpunkt', groups: false }

  it('„Woche einrichten", „Zusagen" und der andere Tag räumen sie ab', () => {
    for (const tab of ['edit', 'zusagen', 'we', 'fs'] as const) {
      const s = makeState({ admin: true, screen: 'planen', tab: 'mid', slotSel: platz })
      expect(reducer(s, { type: 'setTab', tab }).slotSel, tab).toBeNull()
    }
  })

  it('im eigenen Reiter bleibt sie — auch ein Treffpunkt bei den Treffpunkten', () => {
    const s = makeState({ admin: true, screen: 'planen', tab: 'mid', slotSel: platz })
    expect(reducer(s, { type: 'setTab', tab: 'mid' }).slotSel).toBe(platz)
    const fs = makeState({ admin: true, screen: 'planen', tab: 'fs', slotSel: treffpunkt })
    expect(reducer(fs, { type: 'setTab', tab: 'fs' }).slotSel).toBe(treffpunkt)
  })

  it('ein anderer Bereich des Predigtdienstes räumt den gewählten Treffpunkt ab', () => {
    const s = makeState({ admin: true, screen: 'planen', tab: 'fs', slotSel: treffpunkt })
    expect(reducer(s, { type: 'setFsBereich', bereich: 'grundplan' }).slotSel).toBeNull()
  })
})

/*
 * **Ein Klick auf „Ersatz gesucht" landet beim Einspringen** (T109). Die
 * Navigation merkt sich den Bereich; „Meine Aufgaben" springt hin, sobald er
 * steht, und meldet sich zurück. Hier die Hälfte im Reducer: wann das Ziel
 * gilt und wann es verfällt.
 */
describe('navigate mit Bereich (Sprung aus dem Push)', () => {
  it('merkt sich den Bereich, wenn der Screen erreicht wird', () => {
    const s = makeState({ admin: false, personId: 'p9', groups: [] })
    const next = reducer(s, { type: 'navigate', screen: 'aufgaben', abschnitt: 'einspringen' })
    expect(next.screen).toBe('aufgaben')
    expect(next.sprungZiel).toBe('einspringen')
  })

  it('wird der Screen abgewiesen, gilt auch der Bereich nicht', () => {
    // Der Bereich gehört zu seinem Screen. Landet die Navigation woanders,
    // gäbe es dort nichts, wohin gesprungen werden könnte.
    const s = makeState({ admin: false, personId: 'p9', groups: [] })
    const next = reducer(s, { type: 'navigate', screen: 'planen', abschnitt: 'einspringen' })
    expect(next.screen).toBe('programm')
    expect(next.sprungZiel).toBeNull()
  })

  it('jede andere Navigation räumt ein altes Ziel ab', () => {
    // Sonst verschöbe ein später eintreffendes Gesuch die Seite, lange nachdem
    // der Push vergessen ist.
    const s = makeState({ screen: 'aufgaben', sprungZiel: 'einspringen' })
    expect(reducer(s, { type: 'navigate', screen: 'programm' }).sprungZiel).toBeNull()
    expect(reducer(s, { type: 'navigate', screen: 'aufgaben' }).sprungZiel).toBeNull()
  })

  it('„angekommen" räumt das Ziel ab — und ist ohne Ziel wirkungslos', () => {
    const s = makeState({ screen: 'aufgaben', sprungZiel: 'einspringen' })
    expect(reducer(s, { type: 'sprungZielErreicht' }).sprungZiel).toBeNull()
    const ohne = makeState({ sprungZiel: null })
    expect(reducer(ohne, { type: 'sprungZielErreicht' })).toBe(ohne)
  })

  it('das Abmelden nimmt ein offenes Ziel nicht in die nächste Sitzung mit', () => {
    const s = makeState({ screen: 'aufgaben', sprungZiel: 'einspringen' })
    expect(reducer(s, { type: 'logout' }).sprungZiel).toBeNull()
  })
})

describe('Wochennavigation', () => {
  it('prevWeek klemmt bei 0, nextWeek beim letzten Index', () => {
    const s = makeState({ week: 0 })
    expect(reducer(s, { type: 'prevWeek' }).week).toBe(0)
    const last = s.weeks.length - 1
    expect(reducer(makeState({ week: last }), { type: 'nextWeek' }).week).toBe(last)
  })

  it('bewegt sich innerhalb der Grenzen', () => {
    expect(reducer(makeState({ week: 1 }), { type: 'prevWeek' }).week).toBe(0)
    expect(reducer(makeState({ week: 0 }), { type: 'nextWeek' }).week).toBe(1)
  })

  it('geht nicht vor die erste Woche zurück', () => {
    // Bis T66 lag diese Grenze bei `weekFrom`: davor standen Platzhalter für
    // Wochen außerhalb des Ladefensters, damit der Index die Datenbank-Position
    // blieb. Die Platzhalter sind weg — die erste geladene Woche ist die erste.
    expect(reducer(makeState({ week: 0 }), { type: 'prevWeek' }).week).toBe(0)
  })
})

describe('einfache UI-Setter', () => {
  it('setTab / setTheme / Slot', () => {
    expect(reducer(makeState(), { type: 'setTab', tab: 'we' }).tab).toBe('we')
    expect(reducer(makeState(), { type: 'setTheme', theme: 'dunkel' }).theme).toBe('dunkel')
    expect(reducer(makeState(), { type: 'setFontScale', scale: 1.3 }).fontScale).toBe(1.3)
    const sel = { kind: 'part', wi: 0, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' } as const
    expect(reducer(makeState(), { type: 'openSlot', sel }).slotSel).toEqual(sel)
    expect(reducer(makeState({ slotSel: sel }), { type: 'closeSlot' }).slotSel).toBeNull()
  })

  it('markAllRead', () => {
    const read = reducer(makeState(), { type: 'markAllRead' })
    expect(read.notifs.every((n) => n.read)).toBe(true)
  })

  it('clearNotifs: alle Mitteilungen fort — ohne welche derselbe Zustand (T140)', () => {
    const s = makeState()
    expect(s.notifs.length).toBeGreaterThan(0)
    const leer = reducer(s, { type: 'clearNotifs' })
    expect(leer.notifs).toEqual([])
    expect(reducer(leer, { type: 'clearNotifs' })).toBe(leer)
  })

  it('mitteilungGelesen: nur die angetippte Zeile; eine gelesene oder unbekannte ändert nichts', () => {
    const notifs = [
      { id: 'a', type: 'zuteilung' as const, title: 'Neue Zuteilung', text: '', at: '', read: false },
      { id: 'b', type: 'zuteilung' as const, title: 'Neue Zuteilung', text: '', at: '', read: false },
    ]
    const s = makeState({ notifs })
    const nach = reducer(s, { type: 'mitteilungGelesen', id: 'b' })
    expect(nach.notifs.map((n) => n.read)).toEqual([false, true])
    // Die andere Zeile bleibt dasselbe Objekt.
    expect(nach.notifs[0]).toBe(notifs[0])
    // Leerlauf: derselbe Zustand, damit niemand etwas zu schreiben meint.
    expect(reducer(nach, { type: 'mitteilungGelesen', id: 'b' })).toBe(nach)
    expect(reducer(nach, { type: 'mitteilungGelesen', id: 'weg' })).toBe(nach)
  })

  /*
   * **Gelesen bleibt gelesen** (15.10.2026). Beim Öffnen der Mitteilungen
   * läuft eine Abfrage; wer währenddessen „Alle gelesen" tippt, bekam mit
   * ihrer Antwort — abgefragt vor dem eigenen Schreiben — alles wieder als
   * „Neu" zurück. Die Marke kennt nur eine Richtung.
   */
  it('setNotifs: eine Antwort von vor dem eigenen „gelesen" macht nichts wieder ungelesen', () => {
    const zeile = (id: string, read: boolean) => ({ id, type: 'zuteilung' as const, title: 'Neue Zuteilung', text: '', at: '', read })
    const gelesen = reducer(makeState({ notifs: [zeile('a', false), zeile('b', false)] }), { type: 'markAllRead' })
    const nach = reducer(gelesen, { type: 'setNotifs', notifs: [zeile('a', false), zeile('b', false), zeile('c', false)] })
    expect(nach.notifs.map((n) => [n.id, n.read])).toEqual([['a', true], ['b', true], ['c', false]])
    // Was der Server schon gelesen nennt, bleibt es ohnehin.
    expect(reducer(makeState({ notifs: [] }), { type: 'setNotifs', notifs: [zeile('d', true)] }).notifs[0]!.read).toBe(true)
  })

  it('showToast / hideToast (id steigt monoton)', () => {
    const t1 = reducer(makeState(), { type: 'showToast', text: 'Hallo' })
    expect(t1.toast).toMatchObject({ text: 'Hallo', id: 1 })
    const t2 = reducer(t1, { type: 'showToast', text: 'Hallo' })
    expect(t2.toast!.id).toBe(2) // gleicher Text, neue id → Timer-Neustart
    expect(reducer(t1, { type: 'hideToast' }).toast).toBeNull()
  })
})

describe('Abwesenheiten', () => {
  const abs = { id: 'a99', personId: 'p1', userId: 'u1', from: '2026-09-01', to: '2026-09-05', reason: 'Urlaub' }
  it('addAbsence hängt an und meldet Toast', () => {
    const next = reducer(makeState({ absences: [] }), { type: 'addAbsence', absence: abs })
    expect(next.absences).toEqual([abs])
    expect(next.toast?.text).toBeTruthy()
  })
  it('removeAbsence filtert', () => {
    const next = reducer(makeState({ absences: [abs] }), { type: 'removeAbsence', id: 'a99' })
    expect(next.absences).toEqual([])
  })
})

describe('Personen', () => {
  const fresh: Person = { id: 'pNeu', fn: 'Neu', ln: 'Person', role: 'verkuendiger', priv: {} as Person['priv'], grp: null }

  it('addPerson hängt an, öffnet das Detail', () => {
    const next = reducer(makeState(), { type: 'addPerson', person: fresh })
    expect(next.persons.at(-1)).toEqual(fresh)
    expect(next.selectedPersonId).toBe('pNeu')
    expect(next.toast?.text).toBeTruthy()
  })

  it('updatePerson zieht eine Namensänderung durch die Wochen — die Zusagen bleiben', () => {
    const target = person('Manfred Albrecht')
    const seine = deriveMyTasks(buildDemoWeeks(), DEMO_SERVICES, 'Manfred Albrecht', {}, STANDARD_ZEITEN)
    const zusagen = Object.fromEntries(seine.map((t) => [t.id, 'bestätigt' as const]))
    const s = makeState({ confirmations: zusagen })
    const next = reducer(s, { type: 'updatePerson', id: target.id, patch: { fn: 'Manfredo' } })
    expect(weeksContainName(next.weeks, 'Manfredo Albrecht')).toBe(true)
    expect(weeksContainName(next.weeks, 'Manfred Albrecht')).toBe(false)
    // Wer umbenannt wird, hat nichts neu zuzusagen: Die Zusagen hängen am Platz,
    // und darauf steht dieselbe Person.
    expect(next.confirmations).toEqual(zusagen)
  })

  it('updatePerson zieht die Namensänderung auch durch die Treffpunkte', () => {
    // Zweite Datenquelle, eigener Schreibweg — und lange vergessen: der
    // Treffpunkt-Plan zeigte weiter den alten Namen, während die
    // Zusammenkünfte daneben schon den neuen trugen.
    const target = person('Manfred Albrecht')
    const s = makeState({
      fsWeeks: [[
        { id: '0|r1', ruleId: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal',
          leader: 'Manfred Albrecht', lpid: target.id },
        { id: '0|r2', ruleId: 'r2', grp: null, wd: 3, time: '09:30', place: 'Halle',
          leader: 'Jemand Anders', lpid: 'p-fremd' },
      ]],
    })
    const next = reducer(s, { type: 'updatePerson', id: target.id, patch: { fn: 'Manfredo' } })
    expect(next.fsWeeks[0]![0]!.leader).toBe('Manfredo Albrecht')
    expect(next.fsWeeks[0]![1]!.leader).toBe('Jemand Anders')
  })

  it('updatePerson mit unverändertem Namen lässt Wochen und Treffpunkte, wie sie sind — es gibt nichts zu schreiben', () => {
    // „Person bearbeiten" schickt Vor- und Nachname mit, auch wenn sich nur
    // etwas anderes ändert. Die Gegenprobe (neuer Name) steht darüber.
    const target = person('Manfred Albrecht')
    const s = makeState({
      fsWeeks: [[{ id: '0|r1', ruleId: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', leader: 'Manfred Albrecht', lpid: target.id }]],
    })
    const next = reducer(s, { type: 'updatePerson', id: target.id, patch: { fn: 'Manfred', ln: 'Albrecht', } })
    expect(next.weeks).toBe(s.weeks)
    expect(next.fsWeeks).toBe(s.fsWeeks)
  })

  it('updatePerson merkt sich den Tag, an dem ein Bereich dazukommt — wer ihn neu hat, zählt in der Auswertung erst ab da (T226)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 10, 0))
    try {
      const target = person('Manfred Albrecht')
      const seit = (s: AppState) => s.persons.find((p) => p.id === target.id)?.privSeit
      const next = reducer(makeState(), { type: 'updatePerson', id: target.id, patch: { priv: { ...target.priv, leser: true } } })
      // Nur das Lesen ist neu; die Bereiche, die er schon hatte, bleiben ohne Tag.
      expect(seit(next)).toEqual({ leser: '2026-12-01' })
      // Ein Patch ohne Bereiche lässt die Tage in Ruhe.
      expect(seit(reducer(next, { type: 'updatePerson', id: target.id, patch: { fn: 'Manfred' } }))).toEqual({ leser: '2026-12-01' })
      // Fällt der Bereich weg, fällt sein Tag mit.
      expect(seit(reducer(next, { type: 'updatePerson', id: target.id, patch: { priv: target.priv } }))).toEqual({})
    } finally {
      vi.useRealTimers()
    }
  })

  /*
   * Review 1.12.2026: Die Schalter wirken sofort. Ein versehentliches Aus und
   * Ein machte einen alten Bereich neu ab heute — die Person fiel aus „Wen
   * haben wir übersehen?".
   */
  it('updatePerson: am selben Tag aus und wieder an, behält ein Bereich seinen Tag — oder bleibt ohne', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const target = person('Manfred Albrecht')
      const alt = Object.keys(target.priv).find((k) => isQualified(target, k))!
      const seit = (s: AppState) => s.persons.find((p) => p.id === target.id)?.privSeit
      const schalten = (s: AppState, an: Record<string, boolean>) =>
        reducer(s, { type: 'updatePerson', id: target.id, patch: { priv: { ...target.priv, ...an } } })
      vi.setSystemTime(new Date(2026, 10, 20, 10, 0))
      const mitLeser = schalten(makeState(), { leser: true })
      vi.setSystemTime(new Date(2026, 11, 1, 10, 0))
      const aus = schalten(mitLeser, { [alt]: false, leser: false })
      expect(seit(aus)).toEqual({})
      expect(seit(schalten(aus, { leser: true }))).toEqual({ leser: '2026-11-20' })
      // Gegenprobe: erst am nächsten Tag wieder an — dann sind beide neu.
      vi.setSystemTime(new Date(2026, 11, 2, 10, 0))
      expect(seit(schalten(aus, { leser: true }))).toEqual({ [alt]: '2026-12-02', leser: '2026-12-02' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('updatePerson spiegelt das Admin-Recht in die Konten (eigenes Konto ausgenommen)', () => {
    const target = person('Manfred Albrecht')
    const s = makeState({
      userId: 'me',
      members: [
        { userId: 'u1', email: 'u1@x', personId: target.id, admin: false, zuteiler: false },
        { userId: 'me', email: 'me@x', personId: target.id, admin: false, zuteiler: false },
      ],
    })
    const next = reducer(s, { type: 'updatePerson', id: target.id, patch: { adminVorgemerkt: true } })
    expect(next.members.find((m) => m.userId === 'u1')!.admin).toBe(true)
    expect(next.members.find((m) => m.userId === 'me')!.admin).toBe(false)
  })

  it('updatePerson spiegelt ebenso das Recht „Planer" (zuteiler) ins Konto, das eigene ausgenommen', () => {
    // Der Zweig lief bis zum 15.10.2026 in keinem Test (Abdeckung als
    // Landkarte): Er ist das Gegenstück zum Admin-Recht darüber.
    const target = person('Manfred Albrecht')
    const s = makeState({
      userId: 'me',
      members: [
        { userId: 'u1', email: 'u1@x', personId: target.id, admin: false, zuteiler: false },
        { userId: 'me', email: 'me@x', personId: target.id, admin: false, zuteiler: false },
      ],
    })
    const an = reducer(s, { type: 'updatePerson', id: target.id, patch: { zuteilerVorgemerkt: true } })
    expect(an.members.find((m) => m.userId === 'u1')!.zuteiler).toBe(true)
    expect(an.members.find((m) => m.userId === 'me')!.zuteiler).toBe(false)
    // Das Admin-Recht bleibt dabei unberührt.
    expect(an.members.find((m) => m.userId === 'u1')!.admin).toBe(false)
    const aus = reducer(an, { type: 'updatePerson', id: target.id, patch: { zuteilerVorgemerkt: false } })
    expect(aus.members.find((m) => m.userId === 'u1')!.zuteiler).toBe(false)
  })

  it('removePerson löst Gruppen-Referenzen und nimmt Konto und Link mit', () => {
    const s = makeState({
      userId: 'u-admin',
      groups: [{ id: 'g1', name: 'G1', overseerId: 'p1', assistantId: 'p6' }],
      members: [
        { userId: 'u1', email: 'u1@x', personId: 'p1', admin: true, zuteiler: false },
        { userId: 'u6', email: '', personId: 'p6', admin: false, zuteiler: false },
      ],
      anmeldeLinks: [link('p1'), link('p6')],
    })
    const next = reducer(s, { type: 'removePerson', id: 'p1' })
    expect(next.persons.some((p) => p.id === 'p1')).toBe(false)
    expect(next.groups[0]!.overseerId).toBeNull()
    // Ihr Konto geht mit (21.10.2026) — das anderer bleibt.
    expect(next.members.map((m) => m.userId)).toEqual(['u6'])
    // Wie in der Datenbank (`on delete cascade`): Der Link der Person geht mit, der anderer bleibt.
    expect(next.anmeldeLinks.map((l) => l.personId)).toEqual(['p6'])
  })

  it('removePerson der eigenen Person: das eigene Konto bleibt, nur ohne Person — sich selbst entfernen sperrt die Datenbank', () => {
    const s = makeState({
      userId: 'u1',
      members: [{ userId: 'u1', email: '', personId: 'p1', admin: true, zuteiler: false }],
    })
    const next = reducer(s, { type: 'removePerson', id: 'p1' })
    expect(next.members).toEqual([{ userId: 'u1', email: '', personId: null, admin: true, zuteiler: false }])
  })

  it('removePerson nimmt die Abwesenheiten der Person mit (T118)', () => {
    // Mit toter `personId` gehörte die Abwesenheit niemandem mehr, stand aber
    // bis zum nächsten Laden im Zustand — und in der Datenbank bleibt die Zeile
    // ohnehin liegen (`set null`), dafür sorgt persist.ts.
    const abw = (id: string, personId: string) =>
      ({ id, personId, userId: null, from: '2026-10-01', to: '2026-10-02', reason: '' }) as const
    const s = makeState({ absences: [abw('a1', 'p1'), abw('a2', 'p2')] })
    const next = reducer(s, { type: 'removePerson', id: 'p1' })
    expect(next.absences.map((a) => a.id)).toEqual(['a2'])
  })

  it('removePerson löst auch die pid aus Wochen und Treffpunkten (T38)', () => {
    // Der Name bleibt als Text stehen — so war es immer dokumentiert. Die Id
    // aber muss weg: ohne Ziel ist sie ein Fremdschlüssel ins Leere, der Slot
    // zählte nirgends mehr, und eine neu angelegte Person desselben Namens
    // bekäme eine neue Id und passte nie wieder dazu.
    const s = makeState()
    const mitPid = (w: Week): { name: string; pid?: string } | undefined => {
      for (const tab of ['mid', 'we'] as const) {
        for (const sec of w[tab].sections) {
          for (const it of sec.items) {
            if (isSong(it)) continue
            const slot = (it as PartItem).names.find((n) => n.pid)
            if (slot) return slot
          }
        }
      }
      return undefined
    }
    // Eine echte Zuteilung mit pid herstellen und dann ihre Person löschen.
    const sel = firstPartSlot(s.weeks[0]!, 'mid')
    const belegt = reducer(makeState({ slotSel: sel }), {
      type: 'assign', name: 'Anna Beispiel', pid: 'p1',
    })
    expect(mitPid(belegt.weeks[0]!)?.pid).toBe('p1')

    const geloescht = reducer(belegt, { type: 'removePerson', id: 'p1' })
    const slot = (geloescht.weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem).names[0]!
    expect(slot.name).toBe('Anna Beispiel') // Name bleibt
    expect(slot.pid).toBeUndefined() // Id ist gelöst
  })

  /*
    Jeder gehört genau einer Gruppe an, und wer eine leitet, gehört ihr an
    (Betreiber, 14.10.2026). Wechselt der Aufseher die Gruppe, ist er es in der
    alten nicht mehr: Sonst plante er sie weiter, ohne dazuzugehören — und
    leitete er auch die neue, sähe er in der App nur eine von beiden
    (`overseerGroup` findet die erste).
  */
  describe('Ein Gruppenwechsel beendet das Amt in der alten Gruppe', () => {
    // Demo: Manfred Albrecht (p1) ist Aufseher von Gruppe 1, Jonas Berger (p6) ihr Gehilfe.
    const gruppe = (s: AppState, id: string) => s.groups.find((g) => g.id === id)
    const plantGruppe = (s: AppState, personId: string) =>
      rechteVon({ admin: false, zuteiler: false, groups: s.groups, personId }).gruppe

    it('der Aufseher wechselt: Gruppe 1 hat keinen mehr, und er plant sie nicht mehr', () => {
      const s = makeState()
      expect(plantGruppe(s, 'p1')).toBe('g1')
      const next = reducer(s, { type: 'updatePerson', id: 'p1', patch: { grp: 'g2' } })
      expect(gruppe(next, 'g1')).toMatchObject({ overseerId: null, assistantId: 'p6' })
      // Die neue Gruppe behält ihren Aufseher — er wird dort nicht von selbst einer.
      expect(gruppe(next, 'g2')).toBe(gruppe(s, 'g2'))
      expect(plantGruppe(next, 'p1')).toBeNull()
    })

    it('der Gehilfe ebenso — auch wenn er gar keine Gruppe mehr hat', () => {
      const next = reducer(makeState(), { type: 'updatePerson', id: 'p6', patch: { grp: null } })
      expect(gruppe(next, 'g1')).toMatchObject({ overseerId: 'p1', assistantId: null })
    })

    it('wer in die Gruppe wechselt, die er schon leitet, behält dort das Amt', () => {
      // Altbestand gegen die Regel: Thomas Lindner (p2) leitet Gruppe 2, ist
      // aber in Gruppe 3 geführt. Ihn in Gruppe 2 zu setzen ist genau die
      // Reparatur — sie darf ihm das Amt dort nicht nehmen.
      const s = makeState({ persons: DEMO_PERSONS.map((p) => (p.id === 'p2' ? { ...p, grp: 'g3' } : p)) })
      const next = reducer(s, { type: 'updatePerson', id: 'p2', patch: { grp: 'g2' } })
      expect(gruppe(next, 'g2')?.overseerId).toBe('p2')
      expect(plantGruppe(next, 'p2')).toBe('g2')
    })

    it('alles andere an der Person lässt das Amt stehen — auch dieselbe Gruppe noch einmal', () => {
      const s = makeState()
      for (const patch of [{ fn: 'Manfredo' }, { role: 'dienstamtgehilfe' as const }, { grp: 'g1' }]) {
        expect(reducer(s, { type: 'updatePerson', id: 'p1', patch }).groups).toBe(s.groups)
      }
    })
  })
})

describe('Dienste', () => {
  it('changeServiceCount bleibt in 1..6', () => {
    const s = makeState({ services: [{ key: 'x', name: 'X', count: 6, groups: false }] })
    expect(reducer(s, { type: 'changeServiceCount', key: 'x', delta: 1 }).services[0]!.count).toBe(6)
    const lo = makeState({ services: [{ key: 'x', name: 'X', count: 1, groups: false }] })
    expect(reducer(lo, { type: 'changeServiceCount', key: 'x', delta: -1 }).services[0]!.count).toBe(1)
    const mid = makeState({ services: [{ key: 'x', name: 'X', count: 3, groups: false }] })
    expect(reducer(mid, { type: 'changeServiceCount', key: 'x', delta: 1 }).services[0]!.count).toBe(4)
  })

  /*
   * Umbenennen ging bis zum 13.11.2026 nur über Entfernen und neu Anlegen —
   * und damit gingen die Plätze des Dienstes in allen Wochen, jede Freigabe und
   * beim Saal- und Zoom-Ordner das Recht, Anwesende einzutragen. Alles das
   * hängt am Schlüssel; der Name ist nur, wie man den Dienst liest.
   */
  it('renameService ändert nur den Namen — Schlüssel, Plätze, Freigaben und Zusagen bleiben', () => {
    const s = makeState()
    const dienst = s.services[0]!
    // Positivkontrolle: Der Dienst ist in den Wochen wirklich besetzt.
    expect(s.weeks.some((w) => (w.mid.helpers[dienst.key] ?? []).some((p) => p.name))).toBe(true)
    const next = reducer(s, { type: 'renameService', key: dienst.key, name: '  Empfang ' })
    expect(next.services[0]).toEqual({ ...dienst, name: 'Empfang' })
    expect(next.services.slice(1)).toEqual(s.services.slice(1))
    expect(next.weeks).toBe(s.weeks)
    expect(next.persons).toBe(s.persons)
    expect(next.confirmations).toBe(s.confirmations)
  })

  it('renameService ohne Namen, mit demselben Namen oder für einen unbekannten Dienst lässt alles, wie es ist', () => {
    const s = makeState()
    const dienst = s.services[0]!
    expect(reducer(s, { type: 'renameService', key: dienst.key, name: '   ' })).toBe(s)
    expect(reducer(s, { type: 'renameService', key: dienst.key, name: dienst.name })).toBe(s)
    expect(reducer(s, { type: 'renameService', key: 'gibt-es-nicht', name: 'Empfang' })).toBe(s)
  })

  it('updateGroup mit neuem Namen zieht ihn durch die geplante Reinigung', () => {
    const grundwoche = makeState().weeks[0]!
    const woche = { ...grundwoche, mid: { ...grundwoche.mid, helpers: { rein: [{ name: 'Gruppe 1' }] } } }
    const s = makeState({
      groups: [{ id: 'g1', name: 'Gruppe 1', overseerId: null, assistantId: null }],
      services: [{ key: 'rein', name: 'Reinigung', count: 1, groups: true }],
      weeks: [woche],
    })
    const next = reducer(s, { type: 'updateGroup', id: 'g1', patch: { name: 'Nord' } })
    expect(next.groups[0]!.name).toBe('Nord')
    expect(next.weeks[0]!.mid.helpers.rein).toEqual([{ name: 'Nord' }])
    // Aufseher und Gehilfe ändern nichts an den Wochen.
    expect(reducer(s, { type: 'updateGroup', id: 'g1', patch: { overseerId: 'p1' } }).weeks).toBe(s.weeks)
  })

  it('addService / removeService', () => {
    const svc = { key: 'neu', name: 'Neu', count: 1, groups: false }
    expect(reducer(makeState(), { type: 'addService', service: svc }).services.at(-1)).toEqual(svc)
    const next = reducer(makeState({ services: [svc] }), { type: 'removeService', key: 'neu' })
    expect(next.services).toEqual([])
  })
})

describe('Gruppen', () => {
  it('addGroup / updateGroup', () => {
    const g = { id: 'gN', name: 'Neu', overseerId: null, assistantId: null }
    expect(reducer(makeState(), { type: 'addGroup', group: g }).groups.at(-1)).toEqual(g)
    const upd = reducer(makeState({ groups: [g] }), { type: 'updateGroup', id: 'gN', patch: { overseerId: 'p2' } })
    expect(upd.groups[0]!.overseerId).toBe('p2')
  })

  it('removeGroup entfernt die Gruppe und löst die Mitglieder-Zuordnung', () => {
    const s = makeState({
      groups: [{ id: 'gN', name: 'Neu', overseerId: null, assistantId: null }],
      persons: [{ ...person('Manfred Albrecht'), grp: 'gN' }],
    })
    const next = reducer(s, { type: 'removeGroup', id: 'gN' })
    expect(next.groups).toEqual([])
    expect(next.persons[0]!.grp).toBeNull()
  })
})

describe('Versammlung / Mitglieder / Einladungen', () => {
  it('updateCongregation mischt Felder', () => {
    const next = reducer(makeState(), { type: 'updateCongregation', patch: { hall: 'Neu 1' } })
    expect(next.congregation.hall).toBe('Neu 1')
    expect(next.congregation.name).toBe(CONGREGATION.name)
  })

  describe('geänderte Zusammenkunftszeit zieht die Endzeiten nach', () => {
    /**
     * Importierte Wochen: im `date`-Feld steht die Überschrift der
     * jw.org-Seite, ohne Uhrzeit — ihre Startzeit kommt aus den Einstellungen,
     * ihre Endzeit stand bis hierher unveränderlich in der Woche.
     */
    function importState(): AppState {
      const weeks = buildDemoWeeks()
      for (const week of weeks) {
        week.mid.date = '7.–13. September'
        week.mid.end = 'Ende ca. 20:45'
      }
      return makeState({
        weeks,
        congregation: { ...CONGREGATION, times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
      })
    }

    it('verschiebt das Ende mit der Startzeit', () => {
      const next = reducer(importState(), {
        type: 'updateCongregation',
        patch: { times: { mid: { wd: 2, time: '18:30' }, we: { wd: 0, time: '10:00' } } },
      })
      expect(next.congregation.times).toEqual({ mid: { wd: 2, time: '18:30' }, we: { wd: 0, time: '10:00' } })
      expect(next.weeks[0]!.mid.end).toBe('Ende ca. 20:15')
    })

    it('lässt die Wochen in Ruhe, wenn ein anderes Feld gepflegt wird', () => {
      // Identität: sonst schriebe die Persistenz bei jeder Namensänderung
      // sämtliche geladenen Wochen in die Datenbank.
      const s = importState()
      const next = reducer(s, { type: 'updateCongregation', patch: { hall: 'Neu 1' } })
      expect(next.weeks).toBe(s.weeks)
    })

    it('lässt die Wochen in Ruhe, wenn die Zeit gleich bleibt', () => {
      const s = importState()
      const next = reducer(s, {
        type: 'updateCongregation',
        patch: { times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
      })
      expect(next.weeks).toBe(s.weeks)
    })
  })
  it('updateMember / removeMember', () => {
    const s = makeState({ members: [{ userId: 'u1', email: 'u1@x', personId: null, admin: false, zuteiler: false }] })
    expect(reducer(s, { type: 'updateMember', userId: 'u1', patch: { admin: true } }).members[0]!.admin).toBe(true)
    expect(reducer(s, { type: 'removeMember', userId: 'u1' }).members).toEqual([])
  })
  it('wer sein eigenes Konto einer Person zuordnet oder es löst, ist sofort „ich" bzw. es nicht mehr', () => {
    const konto = (userId: string) => ({ userId, email: '', personId: null, admin: false, zuteiler: false })
    const s = makeState({ userId: 'u1', personId: null, members: [konto('u1'), konto('u2')] })
    const verknuepft = reducer(s, { type: 'updateMember', userId: 'u1', patch: { personId: 'p1' } })
    expect(verknuepft.personId).toBe('p1')
    expect(reducer(verknuepft, { type: 'updateMember', userId: 'u1', patch: { personId: null } }).personId).toBeNull()
    // Gegenprobe: ein fremdes Konto oder ein Recht sagen nichts darüber, wer ich bin.
    expect(reducer(verknuepft, { type: 'updateMember', userId: 'u2', patch: { personId: 'p6' } }).personId).toBe('p1')
    expect(reducer(verknuepft, { type: 'updateMember', userId: 'u1', patch: { zuteiler: true } }).personId).toBe('p1')
  })
  it('mit dem Konto geht der Link der Person — sonst käme sie mit ihm gleich wieder herein', () => {
    const s = makeState({
      members: [{ userId: 'u1', email: '', personId: 'p1', admin: false, zuteiler: false }],
      anmeldeLinks: [link('p1'), link('p6')],
    })
    expect(reducer(s, { type: 'removeMember', userId: 'u1' }).anmeldeLinks.map((l) => l.personId)).toEqual(['p6'])
  })
  it('ein neuer Link ersetzt den alten derselben Person, die anderen bleiben', () => {
    const s = makeState({ anmeldeLinks: [link('p1'), link('p6')] })
    const neu = { ...link('p1'), gueltigBis: '2026-11-07T09:00:00.000Z', gesendetAt: '2026-10-08T09:00:00.000Z' }
    const next = reducer(s, { type: 'linksAusgestellt', links: [neu] })
    expect(next.anmeldeLinks).toHaveLength(2)
    expect(next.anmeldeLinks.find((l) => l.personId === 'p1')).toEqual(neu)
    expect(next.anmeldeLinks.find((l) => l.personId === 'p6')).toEqual(link('p6'))
  })
})

describe('Import', () => {
  it('startImport setzt importing, ein zweiter Start während des Laufs ändert nichts', () => {
    expect(reducer(makeState(), { type: 'startImport' }).importing).toBe(true)
    const busy = makeState({ importing: true })
    expect(reducer(busy, { type: 'startImport' })).toBe(busy)
  })

  it('addImportedWeek hängt die übergebene Woche an', () => {
    const s = makeState()
    const week = { ...s.weeks[0]!, range: 'Testwoche', start: NEUER_MONTAG }
    const next = reducer(s, { type: 'addImportedWeek', week })
    expect(next.weeks.at(-1)!.range).toBe('Testwoche')
    expect(next.notifs[0]!.type).toBe('import')
  })

  it('addImportedWeek bringt den festen Studienleiter mit — fehlt er am Sonntag, seinen Vertreter (18.10.2026)', () => {
    // Demo-Bestand: Manfred Albrecht (p1) leitet das Wachtturm-Studium fest,
    // Thomas Lindner (p2) vertritt ihn. Die Woche des 12. Oktober hat ihren
    // Sonntag am 18. — auch „Nur übernehmen" kommt hier durch.
    const leiter = (w: Week | undefined) =>
      w?.we.sections
        .find((sec) => sec.label === LABEL_WT_STUDIUM)
        ?.items.flatMap((i) => (isSong(i) ? [] : i.names))
        .find((n) => n.rolle === 'Leiter')
    const woche: Week = { ...buildImportWeek(), start: NEUER_MONTAG }
    const da = reducer(makeState({ absences: [] }), { type: 'addImportedWeek', week: woche })
    expect(leiter(da.weeks.at(-1))).toMatchObject({ name: 'Manfred Albrecht', pid: 'p1' })
    const weg = makeState({ absences: [{ id: 'a-p1', personId: 'p1', userId: null, from: '2026-10-17', to: '2026-10-18', reason: '' }] })
    expect(leiter(reducer(weg, { type: 'addImportedWeek', week: woche }).weeks.at(-1))).toMatchObject({ name: 'Thomas Lindner', pid: 'p2' })
  })

  it('eine schon geladene Woche wird nicht ein zweites Mal angehängt', () => {
    // Gespeichert überschrieb die Dublette die geplante Woche gleichen Montags
    // mit einer leeren — so kam sie, solange `import-week` mangels neuerer
    // Woche die letzte noch einmal schickte.
    const s = makeState({ importing: true })
    const next = reducer(s, { type: 'addImportedWeek', week: { ...s.weeks.at(-1)!, range: 'Dublette' } })
    expect(next.weeks).toBe(s.weeks)
    expect(next.importing).toBe(false)
    expect(next.toast?.text).toBe(t.toastAlleWochen)
  })

  it('eine importierte Woche bekommt ihre Treffpunkte aus dem Grundplan', () => {
    // `fsWeeks[wi]` gehört zu `weeks[wi]`. Ohne die neue Treffpunkt-Woche stand
    // die importierte bis zum Neuladen ohne da, und Hinzugefügtes ging verloren.
    const s = makeState()
    const next = reducer(s, { type: 'addImportedWeek', week: { ...s.weeks[0]!, start: NEUER_MONTAG } })
    expect(next.fsWeeks).toHaveLength(next.weeks.length)
    expect(next.fsWeeks.at(-1)).toEqual(genFsWeek(NEUER_MONTAG, s.fsRules))
    expect(next.fsWeeks.at(-1)!.length).toBeGreaterThan(0)
  })

  it('eine importierte Woche bekommt die Zusätzliche Klasse mit', () => {
    // Ohne dieses Angleichen stünde die neue Woche ohne zweite Platzreihe und
    // ohne Ratgeber da — die Klasse verschwände ab dem nächsten Import.
    const s = makeState({ auxClass: true })
    const week = { ...s.weeks[0]!, range: 'Testwoche', start: NEUER_MONTAG }
    const next = reducer(s, { type: 'addImportedWeek', week })
    expect(hatAuxKlasse(next.weeks.at(-1)!.mid)).toBe(true)
  })

  /*
    T65 — die Gedächtnismahl-Woche kommt aus dem Import mit ihrem Anlass, aber
    **ohne** den Abend. An wessen Stelle er tritt, leitet der Client ab; die
    Edge Function tut es ausdrücklich nicht. So steht die Regel an einer Stelle
    — sie ein zweites Mal serverseitig zu führen war schon einmal die Ursache
    eines Fehlers (B8/T40).
  */
  it('eine importierte Gedächtnismahl-Woche bekommt ihren Abend', () => {
    const s = makeState()
    const week: Week = {
      ...s.weeks[0]!,
      range: '30. März–5. April',
      start: '2026-03-30',
      anlass: { art: 'mem', von: '2026-04-02' }, // Donnerstag
    }
    const next = reducer(s, { type: 'addImportedWeek', week })
    expect(mahlStelle(next.weeks.at(-1))).toBe('mid')
  })

  it('fällt das Mahl aufs Wochenende, steht er dort', () => {
    const s = makeState()
    const week: Week = {
      ...s.weeks[0]!,
      start: '2024-03-18',
      anlass: { art: 'mem', von: '2024-03-24' }, // Sonntag — die Woche gibt es im Heft
    }
    expect(mahlStelle(reducer(s, { type: 'addImportedWeek', week }).weeks.at(-1))).toBe('we')
  })

  it('eine gewöhnliche Woche bleibt ungestrichen', () => {
    const s = makeState()
    const neu = reducer(s, { type: 'addImportedWeek', week: { ...s.weeks[0]!, range: 'X', start: NEUER_MONTAG } }).weeks.at(-1)!
    expect(istAusgefallen(neu, 'mid')).toBe(false)
    expect(istAusgefallen(neu, 'we')).toBe(false)
  })

  it('ohne Bibellese-Kapitel bleibt kein leeres Atom in der Meldung stehen', () => {
    // Die Gedächtnismahl-Woche hat keins — sie hat gar keine Arbeitsheft-Seite.
    const s = makeState()
    const week: Week = { ...s.weeks[0]!, range: '30. März–5. April', book: '', start: '2026-03-30' }
    const next = reducer(s, { type: 'addImportedWeek', week })
    expect(next.notifs[0]!.text).toBe('30. März–5. April — ohne Zuteilungen')
  })

  it('mergeWeekAlt mischt Sprachvarianten; stopImport beendet', () => {
    const s = makeState()
    const alt = { en: s.weeks[0]! }
    const next = reducer(s, { type: 'mergeWeekAlt', start: s.weeks[0]!.start!, alt })
    expect(next.weeks[0]!.alt).toMatchObject({ en: expect.anything() })
    expect(reducer(makeState({ importing: true }), { type: 'stopImport' }).importing).toBe(false)
  })

  it('mergeWeekAlt findet die Woche über ihren Montag — auch nach einem verschobenen Fenster (15.10.2026)', () => {
    // Der Abruf der Varianten dauert. Lud die App dazwischen neu und war eine
    // Woche vorne herausgefallen, zeigte der alte Index auf die Nachbarwoche.
    const s = makeState()
    const ziel = s.weeks[1]!
    const verschoben = { ...s, weeks: s.weeks.slice(1) }
    const next = reducer(verschoben, { type: 'mergeWeekAlt', start: ziel.start!, alt: { en: ziel } })
    expect(next.weeks.find((w) => w.start === ziel.start)?.alt).toMatchObject({ en: expect.anything() })
    expect(next.weeks.filter((w) => w.alt?.en).length).toBe(1)
    // Gibt es die Woche nicht mehr, ändert sich nichts.
    expect(reducer(verschoben, { type: 'mergeWeekAlt', start: '2099-01-05', alt: { en: ziel } })).toBe(verschoben)
  })

  it('mergeWeekAlt hängt an, wie sich eine nachgeholte Sprache gliedert — zu dem, was die Woche schon hatte (T163)', () => {
    const vorher: Befund = { art: 'lied', abschnitt: 'lac' }
    const fr: Befund = { art: 'gliederung', sprache: 'fr', ist: 'a', soll: 'b' }
    const s = makeState()
    const mit = { ...s, weeks: s.weeks.map((w, i) => (i === 0 ? { ...w, befunde: [vorher] } : w)) }
    const next = reducer(mit, { type: 'mergeWeekAlt', start: mit.weeks[0]!.start, alt: {}, befunde: [fr] })
    expect(next.weeks[0]!.befunde).toEqual([vorher, fr])
    // Ohne neue Befunde bekommt keine Woche eine leere Liste.
    const ohne = reducer(s, { type: 'mergeWeekAlt', start: s.weeks[0]!.start, alt: {}, befunde: [] })
    expect(ohne.weeks[0]).not.toHaveProperty('befunde')
  })
})

describe('heftBefundeGeprueft (T163, Review Nr. 4)', () => {
  const BEFUNDE: Befund[] = [{ art: 'unbekannt', nr: 4, iid: 'i4', titel: 'Neu', form: 'Rollenspiel' }]
  const mitBefunden = () => {
    const s = makeState()
    return { ...s, weeks: s.weeks.map((w) => ({ ...w, befunde: BEFUNDE })) }
  }

  it('nimmt die Befunde von dieser einen Woche — die übrigen bleiben dieselben Objekte', () => {
    const s = mitBefunden()
    const next = reducer(s, { type: 'heftBefundeGeprueft', start: s.weeks[1]!.start })
    expect(next.weeks[1]).not.toHaveProperty('befunde')
    // Positivkontrolle und Speichern: Unberührte Wochen sind identisch — die
    // Persistenz schreibt, was sich als Objekt geändert hat.
    expect(next.weeks[0]).toBe(s.weeks[0])
    expect(next.weeks.filter((w, i) => w !== s.weeks[i])).toHaveLength(1)
  })

  it('ein zweites „Geprüft" ändert nichts — sonst ginge die Woche noch einmal hinaus', () => {
    const s = mitBefunden()
    const einmal = reducer(s, { type: 'heftBefundeGeprueft', start: s.weeks[0]!.start })
    expect(reducer(einmal, { type: 'heftBefundeGeprueft', start: s.weeks[0]!.start })).toBe(einmal)
    expect(reducer(s, { type: 'heftBefundeGeprueft', start: '2099-01-05' })).toBe(s)
  })
})

describe('assign (Zuteilen)', () => {
  it('ohne offenes Sheet unverändert', () => {
    const s = makeState({ slotSel: null })
    expect(reducer(s, { type: 'assign', name: 'X' })).toBe(s)
  })

  it('Programmpunkt: setzt Namen — und die Zusage des Vorgängers verfällt', () => {
    const s = makeState()
    const sel = firstPartSlot(s.weeks[0]!, 'mid')
    const vorgaenger = (s.weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem).names[0]!.name
    const key = deriveMyTasks(s.weeks, s.services, vorgaenger, {}, STANDARD_ZEITEN)[0]!.id
    const next = reducer(makeState({ slotSel: sel, confirmations: { [key]: 'bestätigt' } }), {
      type: 'assign', name: 'Neue Person', pid: 'neu-1',
    })
    expect((next.weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem).names[0]!.name).toBe('Neue Person')
    // Sonst stünde die neue Person grün da, ohne zugesagt zu haben.
    expect(next.confirmations).toEqual({})
    // Eine Mitteilung entsteht dabei nicht mehr (T99) — dafür gibt es den
    // eigenen Fall weiter unten.
    expect(next.slotSel).toBeNull()
  })

  it('an einen Namensvetter umgeteilt: die Zusage verfällt trotzdem', () => {
    // Zwei Brüder desselben Namens — bis T110 möglich, seither verbietet es
    // `persons_name_eindeutig`. Am Namen gemessen sah das Umteilen nach nichts
    // aus — der zweite stand mit der Zusage des ersten grün im Plan.
    const weeks = buildDemoWeeks()
    const sel = firstPartSlot(weeks[0]!, 'mid')
    const platz = (weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem).names[0]!
    platz.pid = 'p-erster'
    const key = deriveMyTasks(weeks, DEMO_SERVICES, platz.name, {}, STANDARD_ZEITEN, 'p-erster')[0]!.id
    const next = reducer(makeState({ weeks, slotSel: sel, confirmations: { [key]: 'bestätigt' } }), {
      type: 'assign', name: platz.name, pid: 'p-zweiter',
    })
    expect(next.confirmations).toEqual({})
  })

  /*
    Der Redner-Platz des öffentlichen Vortrags trägt beide Fälle, und **die
    geschriebene Rolle** entscheidet — nicht `sel.guest`. Das Flag sagt nur
    „das ist der Redner-Platz"; es steht bei beiden Fällen auf true, weil es
    im Sheet die Freitext-Felder öffnet (T29). Ob es danach eine Aufgabe zu
    bestätigen gibt, sagt `eachAssignedSlot` an der Rolle (t29.test.ts).
  */
  const rednerPlatz = (): PartSlotSelection => {
    const s = makeState()
    const si = s.weeks[0]!.we.sections.findIndex((x) => x.label === LABEL_VORTRAG)
    return { kind: 'part', wi: 0, tab: 'we', si, ii: 0, ni: 0, priv: 'vortrag', groups: false, label: 'Vortrag', guest: true }
  }

  it('ein Gastredner bekommt keine Zusage angelegt', () => {
    const sel = rednerPlatz()
    const next = reducer(makeState({ slotSel: sel }), {
      type: 'assign', name: 'Gast Redner', rolle: 'Gastredner · Vers. Nordheim',
    })
    expect(next.confirmations).toEqual({})
  })

  it('der eigene Redner steht danach unter „Meine Aufgaben" — der Gast mit derselben pid nicht', () => {
    // Vor der Woche, sonst fiele die Aufgabe als vergangen heraus (T77).
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 10))
    try {
      const sel = rednerPlatz()
      const p = person('Simon Krüger')
      const fall = (rolle: string) =>
        reducer(makeState({ slotSel: sel, dataStatus: 'ready', personId: p.id, myTasks: [] }), {
          type: 'assign', name: displayName(p), rolle, pid: p.id,
        })
      const amSonntag = (s: AppState) =>
        neuAbgeleitet(mitVersand(s)).myTasks.filter((t) => t.id.startsWith('2026-09-07|we|'))
      expect(amSonntag(fall(ROLE_OWN_SPEAKER)).length - amSonntag(fall('Gastredner')).length).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('leerer Name entfernt (kein pending, kein Mitteilungs-Push)', () => {
    const s = makeState()
    const sel = firstPartSlot(s.weeks[0]!, 'mid')
    const before = makeState({ slotSel: sel })
    const next = reducer(before, { type: 'assign', name: '' })
    expect((next.weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem).names[0]!.name).toBe('')
    expect(next.notifs.length).toBe(before.notifs.length) // kein neuer Eintrag
  })

  it('Treffpunkt-Leiter (fs): setzt Leiter in fsWeeks, kein Wochen-Slot', () => {
    const s = makeState()
    const inst = s.fsWeeks[0]![0]!
    const sel = { kind: 'fs', wi: 0, instId: inst.id, label: 'Leiter', priv: 'treffpunkt', groups: false } as const
    const vorher = makeState({ slotSel: sel })
    const next = reducer(vorher, { type: 'assign', name: 'Fritz Leiter', pid: 'fritz-1' })
    expect(next.fsWeeks[0]!.find((i) => i.id === inst.id)!.leader).toBe('Fritz Leiter')
    expect(next.weeks).toBe(vorher.weeks)
  })
})

describe('Aufgaben aus einer Sprachvariante', () => {
  it('liegt die Woche in der Sprache des Lesers vor, sind ihre Aufgaben markiert — die anderen nicht', () => {
    // Der Titel kommt dann aus der Variante; das Datum muss mit (`aufgabenTp`),
    // sonst stand „Congregation Bible Study" über „Dienstag, 8. September".
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 1, 10)) // vor allen Demo-Wochen
    try {
      const weeks = buildDemoWeeks()
      const englisch = structuredClone(weeks[0]!)
      delete englisch.alt
      weeks[0] = { ...weeks[0]!, alt: { en: englisch } }
      const sel = firstPartSlot(weeks[0]!, 'mid')
      const name = (weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem).names[0]!.name
      const ich = DEMO_PERSONS.find((p) => displayName(p) === name)!
      // Abgeleitet direkt: Bis zum 2.10.2026 stieß hier der Wechsel von `demo`
      // auf `ready` die Ableitung an. Den Datenstand `demo` gibt es nicht mehr,
      // und ein Sprachwechsel (`neuAbgeleitet`) nähme dem Fall seine Sprache.
      const s = aufgabenAbgeleitet(mitVersand(makeState({ weeks, personId: ich.id, lang: 'en', congLang: 'de', myTasks: [] })))
      const erste = s.myTasks.filter((task) => task.id.startsWith(`${weeks[0]!.start}|`))
      expect(erste.length).toBeGreaterThan(0)
      expect(erste.every((task) => task.lesersprache)).toBe(true)
      expect(s.myTasks.filter((task) => !task.id.startsWith(`${weeks[0]!.start}|`)).some((task) => task.lesersprache)).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Anlass: Kreisaufseher-Woche', () => {
  it('der Dienstvortrag nimmt dem VBS-Leiter die Zusage — und das Zurücknehmen gibt sie nicht still zurück', () => {
    // Beim Einschalten geht an ihn „Zuteilung zurückgezogen". Stand die Zusage
    // danach noch da, kam er beim Zurücknehmen samt Haken wieder — „Plan
    // senden" und die Erinnerungen übergingen ihn, und er hielt sich für frei.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 1, 10)) // vor der Woche
    try {
      const vbsIn = (w: Week): PartItem | undefined =>
        w.mid.sections
          .flatMap((sec) => sec.items)
          .find((it): it is PartItem => !isSong(it) && it.names.some((n) => n.bereichsKey === 'leser'))
      const w0 = makeState().weeks[0]!
      const vbs = vbsIn(w0)!
      const leiter = vbs.names[0]!.name
      expect(leiter).not.toBe('')
      const key = punktKey(w0.start, 'mid', vbs.iid, 0)
      const s = makeState({ confirmations: { [key]: 'bestätigt' } })

      const co = reducer(s, { type: 'setAnlass', art: 'co' })
      expect(co.confirmations[key]).toBeUndefined()

      const zurueck = reducer(co, { type: 'setAnlass', art: null })
      expect(vbsIn(zurueck.weeks[0]!)?.names[0]?.name).toBe(leiter)
      expect(zurueck.confirmations[key]).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })
})

/*
 * **Was ein Entzug nimmt, räumt der Reducer ab** (15.10.2026). Wem ein Platz
 * gemeldet wurde, der weiß davon. Wird er ihm genommen, löscht die Function
 * `send-plan` beim Entzug seinen Tagebuch-Eintrag — hier verschwindet er mit.
 * Blieb er stehen, zählte „Plan senden" ihn bis zum nächsten Laden als schon
 * gemeldet, und ein zweites Umteilen schickte ihm noch einmal „zurückgezogen"
 * für einen Platz, von dem er gar nichts mehr wusste.
 */
describe('Entzug: der Reducer räumt ab', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 1, 10)) // vor der ersten Demo-Woche
  })
  afterEach(() => vi.useRealTimers())

  /** Der erste Programmpunkt-Platz der ersten Woche, sein Inhaber und sein Tagebuch-Eintrag. */
  function gemeldeterPlatz() {
    const w0 = makeState().weeks[0]!
    const sel = firstPartSlot(w0, 'mid')
    const item = w0.mid.sections[sel.si]!.items[sel.ii] as PartItem
    const key = punktKey(w0.start, 'mid', item.iid, sel.ni)
    return { sel, key, eintrag: sentKey(key, item.names[0]!.name) }
  }
  const FREMD = sentKey('2026-09-07|we|part|i-anderer|0', 'Jemand Anders')

  it('ein gemeldeter Platz, umgeteilt: sein Tagebuch-Eintrag geht mit — andere bleiben', () => {
    const { sel, eintrag } = gemeldeterPlatz()
    const s = makeState({ slotSel: sel, sentLog: { [eintrag]: '2026-08-30T10:00:00Z', [FREMD]: '2026-08-30T10:00:00Z' } })
    const next = reducer(s, { type: 'assign', name: 'Neue Person', pid: 'neu-1' })
    expect(next.sentLog[eintrag]).toBeUndefined()
    expect(next.sentLog[FREMD]).toBeDefined()
  })

  it('ohne Konto gehen Haken und „Nachricht geschickt" mit — zurückgeteilt fängt er von vorn an', () => {
    const { sel, eintrag } = gemeldeterPlatz()
    const zeit = '2026-08-30T10:00:00Z'
    const s = makeState({
      slotSel: sel,
      sentLog: { [eintrag]: zeit, [FREMD]: zeit },
      persoenlich: { [eintrag]: zeit, [FREMD]: null },
      nachrichten: { [eintrag]: zeit, [FREMD]: zeit },
    })
    const next = reducer(s, { type: 'assign', name: 'Neue Person', pid: 'neu-1' })
    expect([next.persoenlich, next.nachrichten]).toEqual([{ [FREMD]: null }, { [FREMD]: zeit }])
  })

  /*
   * Das Gedächtnismahl nimmt niemandem etwas (`platzNochDa`): Was es verdrängt,
   * ruht. Der ganze Rundweg — eingetragen, auf den anderen Tag verschoben, gegen
   * den Kongress getauscht, wieder zurück — lässt Zusagen, Meldungen und die
   * Woche selbst, wie sie waren.
   */
  it('das Gedächtnismahl hin und zurück: jede Zusage und jede Meldung bleibt', () => {
    const leer = makeState()
    const woche = leer.weeks[0]!
    const plaetze: [string, string][] = []
    eachAssignedSlot([woche], leer.services, leer.congregation.times, (slot, key) => plaetze.push([key, slot.name]))
    expect(plaetze.length).toBeGreaterThan(10)
    const start = makeState({
      confirmations: Object.fromEntries(plaetze.map(([key]) => [key, 'bestätigt' as const])),
      sentLog: Object.fromEntries(plaetze.map(([key, name]) => [sentKey(key, name), '2026-08-30T10:00:00Z'])),
    })
    const schritte: AppAction[] = [
      { type: 'setAnlass', art: 'mem' },
      { type: 'setAnlassTermin', patch: { von: woche.start, zeit: '19:45' } },
      { type: 'setAnlassTermin', patch: { von: tagNach(woche.start, 6) } },
      { type: 'setAnlass', art: 'kongress' },
      { type: 'setAnlass', art: 'mem' },
      { type: 'setAnlass', art: null },
    ]
    const ende = schritte.reduce((s, schritt) => {
      const next = reducer(s, schritt)
      expect([next.confirmations, next.sentLog]).toEqual([start.confirmations, start.sentLog])
      return next
    }, start)
    expect(ende.weeks[0]).toEqual(woche)
  })

  /*
   * Was unterdessen durch alle Wochen geht, muss auch das erreichen, was für das
   * Gedächtnismahl beiseiteliegt — samt seinen Zusagen. Sonst käme die
   * Zusammenkunft mit alter Endzeit, altem Namen oder einem gelöschten Dienst
   * zurück. Verglichen wird mit denselben Schritten ohne den Umweg.
   */
  it('was unterdessen alle Wochen ändert, ändert auch, was für das Gedächtnismahl beiseiteliegt', () => {
    // Mit Ids an den Plätzen, wie nach dem Laden.
    const weeks = pidsNachtragen(buildDemoWeeks(), DEMO_PERSONS)
    const woche = weeks[0]!
    const leer = makeState({ weeks })
    const zugesagt: AppState['confirmations'] = {}
    eachAssignedSlot([woche], leer.services, leer.congregation.times, (_slot, key) => void (zugesagt[key] = 'bestätigt'))
    const start = makeState({ weeks, confirmations: zugesagt })
    const { times } = start.congregation
    // Zwei, die dienstags am Mikrofon und am Eingang stehen, und die Gruppe, die reinigt.
    const steht = (dienst: string) => start.persons.find((p) => p.id === woche.mid.helpers[dienst]![0]!.pid)!
    const [umbenannt, entfernt] = [steht('mik'), steht('eingang')]
    const reinigt = start.groups.find((g) => g.name === woche.mid.helpers.rein![0]!.name)!
    const alleWochen: AppAction[] = [
      { type: 'updateCongregation', patch: { times: { ...times, mid: { ...times.mid, time: '18:30' } } } },
      { type: 'setAuxClass', on: true },
      { type: 'updateGroup', id: reinigt.id, patch: { name: 'Nord' } },
      { type: 'removeService', key: 'ton' },
      { type: 'updatePerson', id: umbenannt.id, patch: { ln: 'Umbenannt' } },
      { type: 'removePerson', id: entfernt.id },
    ]
    const nach = (schritte: AppAction[]) => schritte.reduce(reducer, start)
    const ohne = nach(alleWochen)
    // Jeder Schritt hinterlässt hier etwas — sonst verglichen wir zwei unberührte Wochen.
    expect(ohne.weeks[0]!.mid).toMatchObject({
      end: expect.stringContaining('20:15'), auxRatgeber: { rolle: 'Ratgeber' },
      helpers: { mik: [{ name: expect.stringContaining('Umbenannt') }, {}], rein: [{ name: 'Nord' }] },
    })
    expect(ohne.weeks[0]!.mid.helpers).not.toHaveProperty('ton')
    expect(Object.keys(ohne.confirmations).length).toBeLessThan(Object.keys(zugesagt).length)
    const mit = nach([
      { type: 'setAnlass', art: 'mem' },
      { type: 'setAnlassTermin', patch: { von: woche.start } },
      ...alleWochen,
      { type: 'setAnlass', art: null },
    ])
    expect(mit.weeks[0]).toEqual(ohne.weeks[0])
    expect(mit.confirmations).toEqual(ohne.confirmations)
  })

  it('wer abgesagt hat und ersetzt wird: Sein Eintrag geht — zurückgeteilt erfährt er es wieder', () => {
    const { sel, key, eintrag } = gemeldeterPlatz()
    const s = makeState({
      slotSel: sel,
      confirmations: { [key]: 'verhindert' },
      sentLog: { [eintrag]: '2026-08-30T10:00:00Z' },
    })
    expect(reducer(s, { type: 'assign', name: 'Neue Person', pid: 'neu-1' }).sentLog[eintrag]).toBeUndefined()
    // Gegenprobe: Bleibt der Platz bei ihm, bleibt auch der Eintrag.
    expect(reducer(s, { type: 'showToast', text: 'x' }).sentLog[eintrag]).toBeDefined()
  })
})

/** Die Treffpunkt-Wochen ohne Leiter — Platz für „Automatisch". */
const ohneLeiter = (fsWeeks: AppState['fsWeeks']): AppState['fsWeeks'] =>
  fsWeeks.map((woche) => woche.map(({ lpid: _id, lext: _frei, ...inst }) => ({ ...inst, leader: '' })))

describe('autoAssign', () => {
  it('autoAssign füllt offene Slots (Toast mit Anzahl)', () => {
    const weeks = buildDemoWeeks()
    const closeSi = weeks[0]!.mid.sections.length - 1
    ;(weeks[0]!.mid.sections[closeSi]!.items[0] as PartItem).names[0]!.name = ''
    const s = makeState({ weeks, week: 0, tab: 'mid' })
    const next = reducer(s, { type: 'autoAssign', scope: 'parts' })
    expect(next.toast!.text).toMatch(/\d/) // enthält die Anzahl
  })

  it('autoAssign ohne geladene Woche ist ein No-op', () => {
    const s = makeState({ week: 99 })
    expect(reducer(s, { type: 'autoAssign' })).toBe(s)
  })

  it('nichts zugeteilt: das Blatt mit dem Platz, wenn etwas offen blieb — „keine offenen Plätze", wenn alles besetzt ist', () => {
    // Wie bei den Treffpunkten: Der Planer soll wissen, ob er jemanden
    // freigeben muss oder ob es schlicht nichts zu tun gab.
    const weeks = buildDemoWeeks()
    const closeSi = weeks[0]!.mid.sections.length - 1
    ;(weeks[0]!.mid.sections[closeSi]!.items[0] as PartItem).names[0]!.name = ''
    const niemand = makeState({ weeks, week: 0, tab: 'mid', persons: [] })
    const nichts = reducer(niemand, { type: 'autoAssign', scope: 'parts' })
    expect(nichts.autoErgebnis?.offen).toHaveLength(1)
    // Daneben keine Meldung: Sie sagte dasselbe, nur ohne die Gründe.
    expect(nichts.toast).toBeNull()
    expect(nichts.weeks, 'die Woche ginge unverändert in die Datenbank').toBe(weeks)
    const voll = reducer(makeState({ weeks, week: 0, tab: 'mid' }), { type: 'autoAssign', scope: 'parts' })
    expect(voll.toast?.text).toMatch(/\d/)
    const nochmal = reducer(voll, { type: 'autoAssign', scope: 'parts' })
    expect(nochmal.toast?.text).toBe(t.toastKeineOffen)
    expect(nochmal.autoErgebnis).toBeNull()
  })

  /*
   * „Ganze Woche" (T121, Phase 5c, Entscheid vom 13.10.2026): beide
   * Zusammenkünfte auf einmal — ausgefallene ausgenommen.
   */
  /** Wie viele Plätze einer Zusammenkunft jemand trägt. */
  const besetzteIn = (s: AppState, tab: 'mid' | 'we'): number =>
    [...allePlaetze(s.weeks[0]![tab], s.services)].filter((p) => p.slot?.name).length

  // „Ganze Woche" meint, was noch kommt — die Uhr steht vor den Demo-Wochen.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /** Die erste Demo-Woche ohne Zuteilungen — nur die Gastredner bleiben: Platz für „Automatisch". */
  const ohneZuteilungen = (over: (w: Week) => void = () => {}): AppState => {
    const weeks = buildDemoWeeks()
    for (const tab of ['mid', 'we'] as const) {
      const meeting = weeks[0]![tab]
      for (const platz of allePlaetze(meeting)) {
        if (isGuestRole(platz.slot.rolle)) continue
        platz.slot.name = ''
        delete platz.slot.pid
      }
      meeting.helpers = Object.fromEntries(Object.keys(meeting.helpers).map((key) => [key, []]))
    }
    over(weeks[0]!)
    return makeState({ weeks, week: 0, tab: 'mid' })
  }

  it('„Ganze Woche" teilt beide Zusammenkünfte zu — mit einer Meldung über alle', () => {
    const leer = ohneZuteilungen()
    const voll = reducer(leer, { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    expect(besetzteIn(voll, 'mid')).toBeGreaterThan(0)
    expect(besetzteIn(voll, 'we')).toBeGreaterThan(0)
    const n = besetzteIn(voll, 'mid') + besetzteIn(voll, 'we') - besetzteIn(leer, 'mid') - besetzteIn(leer, 'we')
    expect(voll.toast?.text).toContain(String(n))
  })

  it('eine ausgefallene Zusammenkunft bekommt auch mit „Ganze Woche" niemanden (T30)', () => {
    const leer = ohneZuteilungen((w) => (w.dev = { we: { cancelled: true } }))
    const voll = reducer(leer, { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    expect(besetzteIn(voll, 'mid')).toBeGreaterThan(besetzteIn(leer, 'mid'))
    expect(besetzteIn(voll, 'we')).toBe(besetzteIn(leer, 'we'))
  })
})

/**
 * **„Rückgängig" nach dem automatischen Zuteilen** — statt eines „Leeren"
 * neben „Zuteilen" (Betreiber: „muss man beim zuteilen unbedingt gleichzeitig
 * vorher noch leeren können - nein"). Die Meldung trägt den Knopf; er nimmt
 * genau die Plätze zurück, die die Automatik eben besetzt hat.
 */
describe('„Rückgängig" nach Automatisch', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const besetzteIn = (s: AppState, tab: 'mid' | 'we'): number =>
    [...allePlaetze(s.weeks[0]![tab], s.services)].filter((p) => p.slot?.name).length
  /** Der Schlussteil der Woche ohne Namen — einer der Plätze, die „Automatisch" füllt. */
  const mitOffenemPlatz = (): AppState => {
    const weeks = buildDemoWeeks()
    const closeSi = weeks[0]!.mid.sections.length - 1
    ;(weeks[0]!.mid.sections[closeSi]!.items[0] as PartItem).names[0]!.name = ''
    return makeState({ weeks, week: 0, tab: 'mid' })
  }

  it('die Meldung nach „Automatisch" trägt „Rückgängig" — sein Tipp macht die Plätze wieder offen und sagt, wie viele', () => {
    const vorher = mitOffenemPlatz()
    const nach = reducer(vorher, { type: 'autoAssign', scope: 'all', umfang: 'woche' })
    expect(nach.toast?.handlung?.text).toBe(t.rueckgaengig)
    const zurueck = reducer(nach, nach.toast!.handlung!.aktion)
    for (const tab of ['mid', 'we'] as const) expect(besetzteIn(zurueck, tab), tab).toBe(besetzteIn(vorher, tab))
    const frei = besetzteIn(nach, 'mid') + besetzteIn(nach, 'we') - besetzteIn(vorher, 'mid') - besetzteIn(vorher, 'we')
    expect(frei).toBeGreaterThan(0)
    expect(zurueck.toast?.text).toBe(fill(t.toastAutoZurueck, { n: frei }))
    // Nach dem Zurücknehmen gibt es nichts mehr zurückzunehmen.
    expect(zurueck.toast?.handlung).toBeUndefined()
  })

  it('was vorher schon besetzt war, bleibt — „Automatisch" füllt nur Offenes, und zurück geht nur das', () => {
    const vorher = mitOffenemPlatz()
    const nach = reducer(vorher, { type: 'autoAssign', scope: 'parts' })
    const zurueck = reducer(nach, nach.toast!.handlung!.aktion)
    const namen = (s: AppState) => [...allePlaetze(s.weeks[0]!.mid, s.services)].map((p) => p.slot?.name ?? '')
    expect(namen(zurueck)).toEqual(namen(vorher))
  })

  it('hat der Planer einen der Plätze inzwischen umbesetzt, bleibt seine Wahl', () => {
    const vorher = mitOffenemPlatz()
    const nach = reducer(vorher, { type: 'autoAssign', scope: 'parts' })
    const aktion = nach.toast!.handlung!.aktion
    if (aktion.type !== 'autoZurueck') throw new Error('Testaufbau: kein Zurücknehmen')
    const [erster] = aktion.gesetzt
    if (!erster) throw new Error('Testaufbau: nichts gesetzt')
    // Den ersten gesetzten Platz von Hand neu besetzen.
    const stelle = [...allePlaetze(nach.weeks[0]!.mid, nach.services)].find((p) => platzKey(p, nach.weeks[0]!.start, 'mid') === erster.key)
    if (!stelle) throw new Error('Testaufbau: Platz nicht gefunden')
    const umbesetzt = reducer(
      { ...nach, slotSel: auswahlFuer(stelle, 0, 'mid') },
      { type: 'assign', name: 'Von Hand', pid: 'p-hand' },
    )
    const zurueck = reducer(umbesetzt, aktion)
    const danach = [...allePlaetze(zurueck.weeks[0]!.mid, zurueck.services)].find((p) => platzKey(p, zurueck.weeks[0]!.start, 'mid') === erster.key)
    expect(danach?.slot?.name).toBe('Von Hand')
  })

  it('eine Zusage am zurückgenommenen Platz verfällt — sonst erbte sie, wer ihn als Nächster bekommt', () => {
    const nach = reducer(mitOffenemPlatz(), { type: 'autoAssign', scope: 'parts' })
    const aktion = nach.toast!.handlung!.aktion
    if (aktion.type !== 'autoZurueck' || !aktion.gesetzt[0]) throw new Error('Testaufbau: nichts gesetzt')
    const key = aktion.gesetzt[0].key
    const zurueck = reducer({ ...nach, confirmations: { ...nach.confirmations, [key]: 'bestätigt' } }, aktion)
    expect(zurueck.confirmations[key]).toBeUndefined()
  })

  it('Gegenprobe: Steht an keinem der Plätze mehr, was die Automatik gesetzt hat, ändert sich nichts', () => {
    const s = makeState({ week: 0, tab: 'mid' })
    expect(reducer(s, { type: 'autoZurueck', gesetzt: [{ key: 'gibt-es-nicht', name: 'Niemand' }] })).toBe(s)
    expect(reducer(s, { type: 'autoZurueck', gesetzt: [] })).toBe(s)
  })

  it('ohne neu besetzten Platz trägt die Meldung keinen Knopf — „keine offenen Plätze" nimmt man nicht zurück', () => {
    const voll = reducer(mitOffenemPlatz(), { type: 'autoAssign', scope: 'parts' })
    const nochmal = reducer({ ...voll, toast: null }, { type: 'autoAssign', scope: 'parts' })
    expect(nochmal.toast?.text).toBe(t.toastKeineOffen)
    expect(nochmal.toast?.handlung).toBeUndefined()
  })
})

describe('Treffpunkte-Instanzen', () => {
  // Die Demo-Wochen liegen im September 2026, und der Grundplan formt nur die
  // ab der laufenden (`wirktAb`) — die Uhr steht davor.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-01T10:00:00') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /*
   * **Vergangenes bleibt, wie es war.** Eine Grundplan-Änderung formt die
   * Wochen ab der laufenden; die davor haben so stattgefunden.
   */
  it('eine Grundplan-Änderung lässt die Wochen vor der laufenden stehen', () => {
    const s = makeState()
    // Heute ist die zweite Woche die laufende.
    vi.setSystemTime(new Date(`${s.weeks[1]!.start}T10:00:00`))
    const danach = reducer(s, { type: 'fsRuleUpdate', id: 'r1', patch: { place: 'Neu' } })
    expect(danach.fsWeeks[0]).toBe(s.fsWeeks[0])
    expect(danach.fsWeeks[1]!.find((i) => i.id === 'r1')?.place).toBe('Neu')
  })

  it('fsInstUpdate ändert Zeit/Ort der Woche', () => {
    const s = makeState()
    const inst = s.fsWeeks[0]![0]!
    const next = reducer(s, { type: 'fsInstUpdate', wi: 0, id: inst.id, patch: { time: '11:11' } })
    expect(next.fsWeeks[0]!.find((i) => i.id === inst.id)!.time).toBe('11:11')
  })
  it('fsInstRemove entfernt die Instanz', () => {
    const s = makeState()
    const inst = s.fsWeeks[0]![0]!
    const next = reducer(s, { type: 'fsInstRemove', wi: 0, id: inst.id })
    expect(next.fsWeeks[0]!.some((i) => i.id === inst.id)).toBe(false)
    expect(next.toast?.text).toBeTruthy()
  })
  it('ein entfernter Grundplan-Treffpunkt kommt nicht wieder', () => {
    // Aus der Woche allein genommen, baute `regenFsWeeks` ihn beim Laden und
    // bei jeder Grundplan-Änderung neu — ohne Leiter, als offene Zuteilung.
    const s = makeState()
    const weg = reducer(s, { type: 'fsInstRemove', wi: 0, id: 'r1' })
    expect(weg.fsRules.find((r) => r.id === 'r1')!.aus).toEqual([s.weeks[0]!.start])
    const danach = reducer(weg, { type: 'fsRuleUpdate', id: 'r1', patch: { place: 'Neu' } })
    expect(danach.fsWeeks[0]!.some((i) => i.id === 'r1')).toBe(false)
    // In den übrigen Wochen gilt die Regel weiter.
    expect(danach.fsWeeks[1]!.find((i) => i.id === 'r1')?.place).toBe('Neu')
  })
  it('ein nur für diese Woche angelegter Treffpunkt lässt den Grundplan in Ruhe', () => {
    const s = makeState({ week: 1 })
    const inst = { id: 'xManual', ruleId: null, grp: null, wd: 4, time: '18:00', place: 'Ort', leader: '', manual: true }
    const mit = reducer(s, { type: 'fsInstAdd', inst })
    expect(reducer(mit, { type: 'fsInstRemove', wi: 1, id: 'xManual' }).fsRules).toBe(mit.fsRules)
  })
  it('fsInstAdd fügt in die aktuelle Woche ein', () => {
    const s = makeState({ week: 1 })
    const inst = { id: 'xManual', ruleId: null, grp: null, wd: 4, time: '18:00', place: 'Ort', leader: '', manual: true }
    const next = reducer(s, { type: 'fsInstAdd', inst })
    expect(next.fsWeeks[1]!.some((i) => i.id === 'xManual')).toBe(true)
  })
})

describe('Treffpunkte-Grundplan (Regeln)', () => {
  it('fsRuleAdd legt die Vorgabe an: Versammlungsregel ohne skipCong, Gruppenregel mit (`neueRegel`)', () => {
    const cong = reducer(makeState(), { type: 'fsRuleAdd', rule: neueRegel(null) })
    expect(cong.fsRules.at(-1)).toMatchObject({ grp: null, wd: 6, skipCong: false })
    const grp = reducer(makeState(), { type: 'fsRuleAdd', rule: neueRegel('g1') })
    expect(grp.fsRules.at(-1)).toMatchObject({ grp: 'g1', skipCong: true })
    expect(cong.fsWeeks.length).toBe(cong.weeks.length === 0 ? 0 : cong.fsWeeks.length) // regeneriert
  })
  it('fsRuleAdd vergibt eindeutige Ids, auch zweimal hintereinander', () => {
    // Die Id steckt in jeder Treffpunkt-Kennung (`<wi>|<ruleId>`) und darüber
    // im Aufgaben-Schlüssel. `r${Date.now()}` gab zwei Regeln derselben
    // Millisekunde dieselbe — zwei Treffpunkte teilten sich dann eine
    // Bestätigung.
    const eins = reducer(makeState(), { type: 'fsRuleAdd', rule: neueRegel(null) })
    const zwei = reducer(eins, { type: 'fsRuleAdd', rule: neueRegel(null) })
    const ids = zwei.fsRules.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.some((id) => id.includes('|'))).toBe(false) // sonst bräche der Schlüssel
  })

  it('fsRuleUpdate patcht eine Regel', () => {
    const s = makeState()
    const id = s.fsRules[0]!.id
    const next = reducer(s, { type: 'fsRuleUpdate', id, patch: { time: '20:00' } })
    expect(next.fsRules.find((r) => r.id === id)!.time).toBe('20:00')
  })
  it('fsRuleRemove entfernt und regeneriert', () => {
    const s = makeState()
    const id = s.fsRules[0]!.id
    const next = reducer(s, { type: 'fsRuleRemove', id })
    expect(next.fsRules.some((r) => r.id === id)).toBe(false)
    expect(next.toast?.text).toBeTruthy()
  })
})

describe('Bestätigungs-Flow', () => {
  // Bis zum 2.10.2026 stand hier dazu „Demo: confirmTask/declineTask ändern den
  // Task-Status direkt". Einen Demo-Zweig gibt es nicht mehr — bestätigt wird
  // überall über die Zusagen, die Liste folgt aus der Ableitung.
  it('schreibt in die ConfirmationMap statt in myTasks', () => {
    const s = makeState({ dataStatus: 'ready', personId: null })
    const conf = reducer(s, { type: 'confirmTask', id: 'slot|key|1' })
    expect(conf.confirmations['slot|key|1']).toBe('bestätigt')
    const dec = reducer(s, { type: 'declineTask', ids: ['slot|key|2'] })
    expect(dec.confirmations['slot|key|2']).toBe('verhindert')
    expect(dec.notifs[0]!.type).toBe('verhindert')
    // Die Meldung an die Planer trägt den Schlüssel der Aufgabe — daran
    // findet ihr Tipp in der Glocke die Woche (4.10.2026).
    expect(dec.notifs[0]!.taskId).toBe('slot|key|2')
  })

  it('der Name in der Meldung geht als Freitext hinaus', () => {
    /*
      Die Glocke übersetzt beim Anzeigen jedes „ · "-Atom (und rekursiv jede
      „ — "-Hälfte). Der Name gehört zu den Atomen, die kein Übersetzer
      anfassen darf: Sehr viele Bibelbücher heißen wie ein Vorname, und die
      Schreibweise für Namensgleiche („Markus 2", siehe `displayName`) trägt
      obendrein die Ziffer, an der die Buch-Regel Schriftstellen erkennt.
      Deshalb trägt er die Freitext-Marke schon hier (`i18n/freitext.ts`).
    */
    const ich = person('Simon Krüger')
    const s = makeState({ dataStatus: 'ready', personId: ich.id })
    const dec = reducer(s, { type: 'declineTask', ids: ['slot|key|2'] })
    const text = dec.notifs[0]!.text

    expect(text).toContain(alsFreitext(displayName(ich)))
    // Gegenprobe: unmarkiert stünde der Name nicht drin.
    expect(text.includes(` — ${displayName(ich)}`)).toBe(false)
  })

  /*
   * **Mehrere auf einmal** — so sagt die Abwesenheit ab (T181): Jede Aufgabe
   * gilt als verhindert, und jede hat ihre eigene Zeile, wie in den Glocken der
   * Planer (`substitute/absage.ts`): Jede führt in ihre Woche.
   */
  it('mehrere Absagen: jede verhindert, jede mit eigener Zeile und eigenem Schlüssel', () => {
    const s = makeState({ dataStatus: 'ready', personId: null, notifs: [] })
    const ids = ['2026-09-07|mid|helper|mik|0', '2026-09-07|mid|part|i1|0', 'fs|2026-09-07|r1']
    const dec = reducer(s, { type: 'declineTask', ids })
    expect(ids.map((id) => dec.confirmations[id])).toEqual(['verhindert', 'verhindert', 'verhindert'])
    expect(dec.notifs.map((n) => n.taskId)).toEqual(ids)
    expect(dec.notifs.every((n) => n.type === 'verhindert' && n.local)).toBe(true)
    // Der Toast fürs Ersatzgesuch gilt einem Hilfsdienst allein — mehrere
    // nennt die Abwesenheit danach selbst.
    expect(dec.toast?.text).toBe(t.toastVerhindert)
    expect(reducer(s, { type: 'declineTask', ids: [ids[0]!] }).toast?.text).toBe(t.toastErsatzGesucht)
  })

  it('ohne Aufgabe ändert sich nichts', () => {
    const s = makeState({ dataStatus: 'ready' })
    expect(reducer(s, { type: 'declineTask', ids: [] })).toBe(s)
  })
})

describe('LAC / Vortrag (über den Reducer)', () => {
  const lacSi = (s: AppState) => s.weeks[0]!.mid.sections.findIndex((x) => x.label === 'UNSER LEBEN ALS CHRIST')
  const gehIdx = (s: AppState) =>
    s.weeks[0]!.mid.sections[lacSi(s)]!.items.findIndex(
      (i) => !isSong(i) && (i as PartItem).title.startsWith('Demoaufgabe 9'),
    )

  it('lacAdd fügt einen Punkt ein (mit Toast)', () => {
    const s = makeState({ week: 0, tab: 'mid' })
    const before = s.weeks[0]!.mid.sections[lacSi(s)]!.items.length
    const next = reducer(s, { type: 'lacAdd', si: lacSi(s), title: 'Örtliche Hinweise' })
    expect(next.weeks[0]!.mid.sections[lacSi(s)]!.items.length).toBe(before + 1)
    expect(next.toast?.text).toBeTruthy()
  })

  it('der neue Punkt bekommt den Bereich der importierten dort: Besprechungen leiten', () => {
    // Bis zum 4.10.2026 stand hier 'studium' — der Ausweg aus F6, als es nur
    // 'vortrag' gab. Seither hat „Unser Leben als Christ" seinen Bereich.
    const s = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s)
    const next = reducer(s, { type: 'lacAdd', si, title: 'Örtliche Hinweise' })
    const neu = next.weeks[0]!.mid.sections[si]!.items.find(
      (i) => !isSong(i) && (i as PartItem).title === 'Örtliche Hinweise',
    ) as PartItem
    expect(neu.names).toEqual([{ name: '', bereichsKey: 'besprechung' }])
  })

  it('lacMinuten setzt die Dauer — auch auf eine ungerade Zahl', () => {
    // Bis zum 18.9.2026 sprang die Dauer in Fünferschritten, weil die Aktion
    // einen Versatz nahm und zwei Knöpfe ±5 schickten. „19" war nicht
    // einstellbar; genau das misst diese Probe.
    const s = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s)
    const ii = gehIdx(s)
    const next = reducer(s, { type: 'lacMinuten', si, ii, mins: 19 })
    expect(next.weeks).not.toBe(s.weeks)
    expect(itemMinutes(next.weeks[0]!.mid.sections[si]!.items[ii] as PartItem)).toBe(19)
    expect(next.weeks[0]!.mid.end).not.toBe(s.weeks[0]!.mid.end) // Endzeit nachgezogen
  })

  it('lacRemove entfernt den Punkt (mit Toast)', () => {
    const s = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s)
    const before = s.weeks[0]!.mid.sections[si]!.items.length
    const next = reducer(s, { type: 'lacRemove', si, ii: gehIdx(s) })
    expect(next.weeks[0]!.mid.sections[si]!.items.length).toBe(before - 1)
    expect(next.toast?.text).toBeTruthy()
  })

  /*
    Was mit den **Zusagen** geschieht, ist der eigentliche Punkt an lacRemove —
    und war bis zum Code-Review vom 17. September 2026 ungeprüft: Der Test
    darüber zählt nur Zeilen und einen Toast.

    Seit T104 hängt eine Zusage an der Kennung ihres Punkts, nicht an seiner
    Stelle in der Liste. Beim Löschen heißt das: genau die Zusagen des
    gelöschten Punkts verfallen — und die der anderen bleiben, auch wenn sie
    dadurch eine Position nach vorn rücken. Vorher mussten dafür alle folgenden
    Schlüssel umbenannt werden.
  */
  /** Die Programmpunkte des LAC-Abschnitts, mit Wächter statt `!` (T42). */
  const lacPunkte = (s: AppState): PartItem[] => {
    const items = s.weeks[0]?.mid.sections[lacSi(s)]?.items
    if (!items) throw new Error('Testaufbau: kein LAC-Abschnitt')
    return items.filter((i) => !isSong(i)) as PartItem[]
  }
  /** Ein Punkt daraus, über seine Kennung gesucht. */
  const mitKennung = (s: AppState, iid: string): PartItem | undefined =>
    lacPunkte(s).find((p) => p.iid === iid)
  const wocheVon = (s: AppState): string => s.weeks[0]?.start ?? ''
  const nimm = <T,>(wert: T | undefined, was: string): T => {
    if (wert === undefined) throw new Error(`Testaufbau: ${was} fehlt`)
    return wert
  }

  it('lacRemove: nur die Zusagen des gelöschten Punkts verfallen', () => {
    const s0 = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s0)
    const ii = gehIdx(s0)
    const punkte = lacPunkte(s0)
    const weg = nimm(punkte.find((p) => p === s0.weeks[0]?.mid.sections[si]?.items[ii]), 'zu löschender Punkt')
    const bleibt = nimm(punkte.find((p) => p !== weg), 'zweiter Punkt')
    const woche = wocheVon(s0)

    const s = {
      ...s0,
      confirmations: {
        [punktKey(woche, 'mid', weg.iid, 0)]: 'bestätigt' as const,
        [punktKey(woche, 'mid', bleibt.iid, 0)]: 'verhindert' as const,
      },
    }
    const next = reducer(s, { type: 'lacRemove', si, ii })

    expect(next.confirmations[punktKey(woche, 'mid', weg.iid, 0)]).toBeUndefined()
    expect(next.confirmations[punktKey(woche, 'mid', bleibt.iid, 0)]).toBe('verhindert')
    // Und der verbliebene Punkt trägt weiterhin dieselbe Kennung — daran hängt
    // sein Schlüssel, ganz gleich, an welcher Stelle er jetzt steht.
    expect(mitKennung(next, bleibt.iid)).toBeDefined()
    expect(mitKennung(next, weg.iid)).toBeUndefined()
  })

  it('lacRemove ohne Zusage zu diesem Punkt lässt die Map, wie sie ist', () => {
    const s0 = makeState({ week: 0, tab: 'mid' })
    const andere = { 'fremde|woche|part|xyz|0': 'bestätigt' as const }
    const next = reducer({ ...s0, confirmations: andere }, { type: 'lacRemove', si: lacSi(s0), ii: gehIdx(s0) })
    expect(next.confirmations).toBe(andere) // gleiche Referenz → kein Schreibvorgang
  })

  it('lacTitel benennt den Punkt um — seine Zusage bleibt, sie hängt an der Kennung', () => {
    const s0 = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s0)
    const ii = gehIdx(s0)
    const punkt = nimm(
      lacPunkte(s0).find((p) => p === s0.weeks[0]?.mid.sections[si]?.items[ii]),
      'umzubenennender Punkt',
    )
    const map = { [punktKey(wocheVon(s0), 'mid', punkt.iid, 0)]: 'bestätigt' as const }

    const next = reducer({ ...s0, confirmations: map }, { type: 'lacTitel', si, ii, title: 'Spendenbericht' })
    expect(mitKennung(next, punkt.iid)?.title).toBe('Spendenbericht')
    expect(next.confirmations).toBe(map)
    // Derselbe Titel noch einmal ist kein Schreibvorgang.
    expect(reducer(next, { type: 'lacTitel', si, ii, title: 'Spendenbericht' })).toBe(next)
  })

  it('lacMove am Rand lässt den State unverändert', () => {
    const s = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s)
    const items = nimm(s.weeks[0]?.mid.sections[si]?.items, 'LAC-Punkte')
    const firstReal = items.findIndex((i) => !isSong(i))
    expect(reducer(s, { type: 'lacMove', si, ii: firstReal, dir: -1 })).toBe(s)
  })

  it('lacMove tauscht einen Nicht-Rand-Punkt — und rührt keine Zusage an', () => {
    // Bis T104 mussten hier zwei Schlüssel getauscht werden. Heute nimmt der
    // Punkt seinen Schlüssel beim Verschieben mit; zu tun ist nichts.
    const s0 = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s0)
    const ii = gehIdx(s0)
    const vorherIds = lacPunkte(s0).map((p) => p.iid)
    const punkt = nimm(
      lacPunkte(s0).find((p) => p === s0.weeks[0]?.mid.sections[si]?.items[ii]),
      'zu verschiebender Punkt',
    )
    const map = { [punktKey(wocheVon(s0), 'mid', punkt.iid, 0)]: 'bestätigt' as const }

    const next = reducer({ ...s0, confirmations: map }, { type: 'lacMove', si, ii, dir: 1 })
    expect(next.weeks).not.toBe(s0.weeks) // getauscht → neuer Wochen-Baum
    expect(next.confirmations).toBe(map) // unberührt, gleiche Referenz
    // Dieselben Punkte, andere Reihenfolge — und derselbe Punkt eine Stelle tiefer.
    const nachherIds = lacPunkte(next).map((p) => p.iid)
    expect([...nachherIds].sort()).toEqual([...vorherIds].sort())
    expect(nachherIds.indexOf(punkt.iid)).toBe(vorherIds.indexOf(punkt.iid) + 1)
  })

  it('lacAdd: der neue Punkt erbt keine fremde Zusage', () => {
    const s0 = makeState({ week: 0, tab: 'mid' })
    const si = lacSi(s0)
    const map = Object.fromEntries(
      lacPunkte(s0).map((p) => [punktKey(wocheVon(s0), 'mid', p.iid, 0), 'bestätigt' as const]),
    )
    const next = reducer({ ...s0, confirmations: map }, { type: 'lacAdd', si, title: 'Örtliche Hinweise' })

    expect(next.confirmations).toBe(map) // eingefügt heißt nicht umbenannt
    const neu = nimm(lacPunkte(next).find((p) => p.title === 'Örtliche Hinweise'), 'neuer Punkt')
    expect(next.confirmations[punktKey(wocheVon(s0), 'mid', neu.iid, 0)]).toBeUndefined()
  })

  it('talkEdit setzt das Vortragsthema (Wochenende)', () => {
    const s = makeState({ week: 1 })
    // ersten Nicht-Lied-Punkt im Wochenende finden
    let tsi = -1
    let tii = -1
    for (let si = 0; si < s.weeks[1]!.we.sections.length && tsi < 0; si++) {
      const ii = s.weeks[1]!.we.sections[si]!.items.findIndex((i) => !isSong(i))
      if (ii >= 0) {
        tsi = si
        tii = ii
      }
    }
    const next = reducer(s, { type: 'talkEdit', si: tsi, ii: tii, title: 'Mein Thema' })
    expect((next.weeks[1]!.we.sections[tsi]!.items[tii] as PartItem).title).toBe('Mein Thema')
  })
  it('openingSong setzt das Anfangslied der Wochenend-ZK', () => {
    const next = reducer(makeState({ week: 0 }), { type: 'openingSong', song: '99' })
    const found = next.weeks[0]!.we.sections.some((sec) =>
      sec.items.some((it) => !isSong(it) && (it as PartItem).title.includes('Lied 99')),
    )
    expect(found).toBe(true)
  })
})

describe('Erinnerungen', () => {
  it('changeReminder klemmt first (1..21) und last (0..7)', () => {
    const s = makeState({ reminders: { first: 1, last: 0, repeat: false } })
    expect(reducer(s, { type: 'changeReminder', key: 'first', delta: -1 }).reminders.first).toBe(1)
    expect(reducer(s, { type: 'changeReminder', key: 'last', delta: -1 }).reminders.last).toBe(0)
    const hi = makeState({ reminders: { first: 21, last: 7, repeat: false } })
    expect(reducer(hi, { type: 'changeReminder', key: 'first', delta: 1 }).reminders.first).toBe(21)
    expect(reducer(hi, { type: 'changeReminder', key: 'last', delta: 1 }).reminders.last).toBe(7)
  })
  it('toggleReminderRepeat kippt den Schalter', () => {
    expect(reducer(makeState({ reminders: { first: 5, last: 1, repeat: false } }), { type: 'toggleReminderRepeat' }).reminders.repeat).toBe(true)
  })

})

/**
 * T99. **Zuteilen erzeugt keine Mitteilung mehr.**
 *
 * Vorher entstand bei jedem Zuteilungsklick eine Zeile „Zuteilung gesendet" —
 * adressiert an die Planer, also an den, der gerade selbst geklickt hatte. Eine
 * von Hand geteilte Woche schrieb so 35 Zeilen in die Glocke jedes Planers und
 * verdrängte im Ladefenster von 50 alles andere, die eigenen Erinnerungen
 * eingeschlossen. Wer eingeteilt wurde, erfuhr davon nichts.
 *
 * Geprüft wird auf **allen vier Wegen** (einzeln, Treffpunkt-Leiter,
 * Auto-Zuteilung, Treffpunkt-Auto) — genau hier verliert sich sonst einer, ohne
 * dass etwas fehlschlägt: eine Mitteilung zu viel bricht nichts, sie sammelt
 * sich nur an. Dieselbe Sorgfalt, die vorher der Schalter brauchte.
 *
 * Und zugleich, dass **nur** die Mitteilung wegfällt: zugeteilt wird weiter,
 * und die Aufgabe bleibt unbestätigt (keine Zusage angelegt).
 */
describe('Zuteilen meldet nichts mehr an die Planer (T99)', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  /** Demo-Woche mit einem offenen Programmpunkt — sonst gibt es nichts zu tun. */
  const mitOffenemSlot = (over: Partial<AppState> = {}) => {
    const weeks = buildDemoWeeks()
    const closeSi = weeks[0]!.mid.sections.length - 1
    ;(weeks[0]!.mid.sections[closeSi]!.items[0] as PartItem).names[0]!.name = ''
    return makeState({ weeks, week: 0, tab: 'mid', ...over })
  }

  /** Treffpunkt-Woche ohne Leiter. */
  const mitOffenenTreffpunkten = (over: Partial<AppState> = {}) =>
    makeState({ fsWeeks: ohneLeiter(makeState().fsWeeks), week: 0, ...over })

  it('einzelner Programmpunkt: keine Mitteilung, Zuteilung trotzdem', () => {
    const sel = firstPartSlot(makeState().weeks[0]!, 'mid')
    const s = makeState({ slotSel: sel })
    const next = reducer(s, { type: 'assign', name: 'Neue Person', pid: 'neu-1' })
    expect(next.notifs).toBe(s.notifs)
    expect((next.weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem).names[0]!.name).toBe('Neue Person')
    expect(next.confirmations).toEqual({})
  })

  it('Treffpunkt-Leiter: keine Mitteilung, Leiter trotzdem gesetzt', () => {
    const inst = makeState().fsWeeks[0]![0]!
    const sel = { kind: 'fs', wi: 0, instId: inst.id, label: 'Leiter', priv: 'treffpunkt', groups: false } as const
    const s = makeState({ slotSel: sel })
    const next = reducer(s, { type: 'assign', name: 'Fritz Leiter', pid: 'fritz-1' })
    expect(next.notifs).toBe(s.notifs)
    expect(next.fsWeeks[0]!.find((i) => i.id === inst.id)!.leader).toBe('Fritz Leiter')
  })

  it('Auto-Zuteilung: keine Mitteilung, Plätze trotzdem besetzt', () => {
    const s = mitOffenemSlot()
    const next = reducer(s, { type: 'autoAssign', scope: 'parts' })
    expect(next.notifs).toBe(s.notifs)
    expect(next.weeks).not.toBe(s.weeks) // zugeteilt wurde trotzdem
  })

  it('Treffpunkt-Auto: keine Mitteilung, Leiter trotzdem besetzt', () => {
    const s = mitOffenenTreffpunkten()
    const next = reducer(s, { type: 'fsAutoAssign', onlyGroup: null })
    expect(next.notifs).toBe(s.notifs)
    expect(next.fsWeeks).not.toBe(s.fsWeeks)
  })

  it('auch nach vielen Zuteilungen bleibt die Glocke unverändert', () => {
    // Die eigentliche Beschwerde war die Menge: eine Woche hat gut 35 Plätze.
    // Ein einzelner Weg, der wieder meldet, fiele in den Einzelproben oben
    // vielleicht durch — hier nicht, weil hier alle zusammen laufen.
    let s = mitOffenemSlot()
    const vorher = s.notifs
    s = reducer(s, { type: 'autoAssign', scope: 'parts' })
    s = reducer(s, { type: 'autoAssign', scope: 'helpers' })
    s = reducer(s, { type: 'fsAutoAssign', onlyGroup: null })
    expect(s.notifs).toBe(vorher)
  })
})

describe('„Automatisch" bei den Treffpunkten sagt, warum nichts geschah (16.10.2026)', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  const offen = () => ohneLeiter(makeState().fsWeeks)

  it('offen, aber alle abwesend: das Blatt mit den Treffpunkten — nicht „keine offenen Plätze"', () => {
    const basis = makeState()
    const weg = basis.persons.map((p, i) => ({ id: `a${i}`, personId: p.id, userId: null, from: '2026-09-01', to: '2026-09-30', reason: '' }))
    const s = makeState({ fsWeeks: offen(), week: 0, absences: weg })
    const nach = reducer(s, { type: 'fsAutoAssign', onlyGroup: null })
    expect(nach.autoErgebnis?.offen).toHaveLength(offen()[0]!.length)
    expect(nach.toast).toBeNull()
  })

  it('alles besetzt: „keine offenen Plätze"', () => {
    const voll = reducer(makeState({ fsWeeks: offen(), week: 0 }), { type: 'fsAutoAssign', onlyGroup: null })
    expect(reducer(voll, { type: 'fsAutoAssign', onlyGroup: null }).toast?.text).toBe(t.toastKeineOffen)
  })

  it('in einer leeren Versammlung (noch keine Woche geholt) geschieht nichts — kein Absturz, „keine offenen Plätze"', () => {
    const leer = makeState({ weeks: [], fsWeeks: [], week: 0 })
    const auto = reducer(leer, { type: 'fsAutoAssign', onlyGroup: null })
    expect(auto.fsWeeks).toBe(leer.fsWeeks)
    expect(auto.toast?.text).toBe(t.toastKeineOffen)
  })

  it('die Meldung trägt „Rückgängig" — sein Tipp nimmt genau die eben gesetzten Leiter zurück', () => {
    const vorher = makeState({ fsWeeks: offen(), week: 0 })
    const nach = reducer(vorher, { type: 'fsAutoAssign', onlyGroup: null })
    expect(nach.toast?.handlung?.text).toBe(t.rueckgaengig)
    const gesetzt = (nach.fsWeeks[0] ?? []).filter((i) => i.leader).length
    expect(gesetzt).toBeGreaterThan(0)
    const zurueck = reducer(nach, nach.toast!.handlung!.aktion)
    expect((zurueck.fsWeeks[0] ?? []).filter((i) => i.leader)).toEqual([])
    // Ohne Spur der Person: Ein leerer Platz gehört niemandem.
    expect((zurueck.fsWeeks[0] ?? []).some((i) => i.lpid)).toBe(false)
    expect(zurueck.toast?.text).toBe(fill(t.toastAutoZurueck, { n: gesetzt }))
  })
})

describe('Sprache', () => {
  it('setLang / setCongLang / Sprach-Sheet', () => {
    expect(reducer(makeState(), { type: 'setLang', lang: 'en' }).lang).toBe('en')
    const open = reducer(makeState(), { type: 'openLangSheet', mode: 'alt' })
    expect(open).toMatchObject({ langSheetOpen: true, langSheetFor: 'alt' })
    expect(reducer(makeState(), { type: 'openLangSheet' }).langSheetFor).toBe('cong')
    expect(reducer(makeState({ langSheetOpen: true, langSearch: 'x' }), { type: 'closeLangSheet' })).toMatchObject({ langSheetOpen: false, langSearch: '' })
    expect(reducer(makeState(), { type: 'setLangSearch', text: 'fr' }).langSearch).toBe('fr')
    expect(reducer(makeState({ langSheetOpen: true }), { type: 'setCongLang', code: 'en' })).toMatchObject({ congLang: 'en', langSheetOpen: false })
  })

  it('wird eine weitere Programmsprache zur Sprache der Versammlung, ist sie keine weitere mehr', () => {
    // Bis Phase 10 stand sie zweimal da: „Englisch, Englisch".
    const s = makeState({ congLang: 'de', progLangs: ['en', 'fr'] })
    expect(reducer(s, { type: 'setCongLang', code: 'en' })).toMatchObject({ congLang: 'en', progLangs: ['fr'] })
    // Eine andere Sprache lässt die weiteren, wie sie sind — dieselbe Liste.
    expect(reducer(s, { type: 'setCongLang', code: 'it' }).progLangs).toBe(s.progLangs)
  })

  it('Programm und Planen öffnen mit der nächsten Zusammenkunft (T82)', () => {
    // Wochen ab Montag, 7. September 2026; heute ist in dieser Testumgebung
    // fest verdrahtet nicht steuerbar, deshalb prüft der Test die Weiche und
    // nicht das Datum — das tut `naechste-zusammenkunft.test.ts`.
    const s = makeState({ terminGewaehlt: false, tab: 'we', week: 3 })
    // Ohne Wochen mit Datum gibt es keine nächste — dann bleibt alles stehen.
    const ohne = reducer({ ...s, weeks: [] }, { type: 'navigate', screen: 'planen' })
    expect(ohne).toMatchObject({ tab: 'we', week: 3 })

    // Eine eigene Wahl schlägt den Sprung — sonst würde der Planer beim
    // Hin- und Herwechseln immer wieder umgesetzt.
    const gewaehlt = reducer(makeState({ terminGewaehlt: true, tab: 'we', week: 3 }), {
      type: 'navigate', screen: 'planen',
    })
    expect(gewaehlt).toMatchObject({ tab: 'we', week: 3 })

    // Reiter- und Wochenwechsel sind eine solche Wahl.
    expect(reducer(makeState({ terminGewaehlt: false }), { type: 'setTab', tab: 'we' }).terminGewaehlt).toBe(true)
    expect(reducer(makeState({ terminGewaehlt: false }), { type: 'nextWeek' }).terminGewaehlt).toBe(true)
    expect(reducer(makeState({ terminGewaehlt: false }), { type: 'prevWeek' }).terminGewaehlt).toBe(true)

    // Die Treffpunkte meint, wer sie ansieht — dort wird nichts umgesetzt.
    const fs = reducer(makeState({ terminGewaehlt: false, tab: 'fs', week: 3 }), {
      type: 'navigate', screen: 'programm',
    })
    expect(fs).toMatchObject({ tab: 'fs', week: 3 })
  })

  it('das Blatt beim Öffnen hält auch ein Ersatzgesuch (T69)', () => {
    const gesuch = { key: 'k1', svc: 'mik', title: 'Mikrofone', date: 'Di', declinedBy: 'A. B.', schonHeute: [] }
    // Nichts zu bestätigen, aber ein Gesuch offen: früher blieb das Blatt weg,
    // und wer nicht von selbst nachsah, erfuhr nie davon.
    const s = makeState({ myTasks: [], substituteReqs: [gesuch] })
    expect(reducer(s, { type: 'login' }).confirmOpen).toBe(true)
    // Weglegen darf man es — einspringen ist freiwillig.
    expect(reducer({ ...s, confirmOpen: true }, { type: 'closeConfirm' }).confirmOpen).toBe(false)
    // Und ohne beides gibt es nichts vorzulegen.
    expect(reducer(makeState({ myTasks: [], substituteReqs: [] }), { type: 'login' }).confirmOpen).toBe(false)
  })

  it('„Später" legt das Blatt weg, auch mit offener Zuteilung — beim nächsten Öffnen liegt es wieder da (T121)', () => {
    // Bis zum 12.10.2026 hielt das Blatt, bis alles bestätigt war.
    const offen = { id: 't1', title: 'X', date: 'Di', status: 'offen' as const, s89: null }
    const s = makeState({ confirmOpen: true, myTasks: [offen] })
    const spaeter = reducer(s, { type: 'closeConfirm' })
    expect(spaeter.confirmOpen).toBe(false)
    // Eine Änderung danach holt es nicht von selbst zurück …
    expect(reducer(spaeter, { type: 'navigate', screen: 'programm' }).confirmOpen).toBe(false)
    // … erst das nächste Öffnen der App.
    expect(reducer(spaeter, { type: 'login' }).confirmOpen).toBe(true)
  })

  it('„Alle bestätigen" sagt jede offene Aufgabe zu — und nur die offenen (T121)', () => {
    const s = makeState({
      myTasks: [
        { id: 'a', title: 'A', date: 'Di', status: 'offen', s89: null },
        { id: 'b', title: 'B', date: 'Di', status: 'verhindert', s89: null },
        { id: 'c', title: 'C', date: 'So', status: 'offen', s89: null },
      ],
      confirmations: { b: 'verhindert' },
    })
    const nach = reducer(s, { type: 'confirmAll' })
    expect(nach.confirmations).toEqual({ a: 'bestätigt', b: 'verhindert', c: 'bestätigt' })
    // Der Toast nennt die Zahl (T186): Man sieht, wie viel man zugesagt hat.
    expect(nach.toast?.text).toBe(fill(t.toastAlleBestaetigt, { n: 2 }))
    // Nichts offen: nichts geändert, auch kein Toast.
    const ohne = makeState({ myTasks: [{ id: 'b', title: 'B', date: 'Di', status: 'verhindert', s89: null }] })
    expect(reducer(ohne, { type: 'confirmAll' })).toBe(ohne)
  })

  /*
   * „Rückgängig" nach dem Bestätigen. Ein Fehltipp auf „Bestätigen" — oder auf
   * „Alle 5 bestätigen" — ließ sich nur absagen, mit einer Meldung an alle, die
   * planen. Die Meldung trägt deshalb einen Knopf, der genau diese Zusagen
   * zurücknimmt; danach stehen sie wieder offen da.
   */
  describe('„Rückgängig" nach dem Bestätigen', () => {
    it('die Meldung nach „Bestätigen" trägt den Knopf — für genau diese Aufgabe', () => {
      const nach = reducer(makeState(), { type: 'confirmTask', id: 'a' })
      expect(nach.toast?.text).toBe(t.toastBestaetigt)
      expect(nach.toast?.handlung).toEqual({ text: t.rueckgaengig, aktion: { type: 'zusageZurueck', ids: ['a'] } })
    })

    it('nach „Alle bestätigen" nimmt er alle eben bestätigten zurück — die abgesagte gehört nicht dazu', () => {
      const s = makeState({
        myTasks: [
          { id: 'a', title: 'A', date: 'Di', status: 'offen', s89: null },
          { id: 'b', title: 'B', date: 'Do', status: 'verhindert', s89: null },
          { id: 'c', title: 'C', date: 'So', status: 'offen', s89: null },
        ],
        confirmations: { b: 'verhindert' },
      })
      const nach = reducer(s, { type: 'confirmAll' })
      expect(nach.toast?.handlung?.aktion).toEqual({ type: 'zusageZurueck', ids: ['a', 'c'] })
      const zurueck = reducer(nach, nach.toast!.handlung!.aktion)
      expect(zurueck.confirmations).toEqual({ b: 'verhindert' })
    })

    it('der Tipp darauf macht die Aufgabe wieder offen und sagt es — ohne einen neuen Knopf', () => {
      const bestaetigt = reducer(makeState(), { type: 'confirmTask', id: 'a' })
      const zurueck = reducer(bestaetigt, bestaetigt.toast!.handlung!.aktion)
      // Ohne Zeile ist eine Zusage offen.
      expect('a' in zurueck.confirmations).toBe(false)
      expect(zurueck.toast?.text).toBe(t.toastZusageZurueck)
      expect(zurueck.toast?.handlung).toBeUndefined()
    })

    it('Gegenprobe: „Doch bestätigen" nach einer Absage trägt keinen Knopf — zurück führte dort nur eine neue Absage', () => {
      const nach = reducer(makeState({ confirmations: { a: 'verhindert' } }), { type: 'confirmTask', id: 'a' })
      expect(nach.confirmations.a).toBe('bestätigt')
      expect(nach.toast?.text).toBe(t.toastBestaetigt)
      expect(nach.toast?.handlung).toBeUndefined()
    })

    it('was inzwischen abgesagt ist, bleibt abgesagt — und gibt es nichts zurückzunehmen, ändert sich nichts', () => {
      const s = makeState({ confirmations: { a: 'verhindert', b: 'bestätigt' } })
      expect(reducer(s, { type: 'zusageZurueck', ids: ['a', 'b'] }).confirmations).toEqual({ a: 'verhindert' })
      const nichts = makeState({ confirmations: { a: 'verhindert' } })
      expect(reducer(nichts, { type: 'zusageZurueck', ids: ['a', 'x'] })).toBe(nichts)
    })
  })

  it('das Absage-Blatt ersetzt das Aufgaben-Blatt — Absagen und Bestätigen schließen es (T121)', () => {
    const offen = makeState({ myTaskId: 'x' })
    const auf = reducer(offen, { type: 'openAbsage', id: 'x' })
    expect(auf).toMatchObject({ absageId: 'x', myTaskId: null })
    expect(reducer(auf, { type: 'closeAbsage' }).absageId).toBeNull()
    expect(reducer(auf, { type: 'confirmTask', id: 'x' }).absageId).toBeNull()
    expect(reducer(auf, { type: 'declineTask', ids: ['x'] }).absageId).toBeNull()
  })

  it('Freigabe-Liste eines Hilfsdienstes: öffnen, schließen — und beim Löschen mit weg (T79)', () => {
    expect(reducer(makeState(), { type: 'openServiceSheet', key: 'rund' }).svcSheet).toBe('rund')
    expect(reducer(makeState({ svcSheet: 'rund' }), { type: 'closeServiceSheet' }).svcSheet).toBeNull()
    // Wird der Dienst gelöscht, während seine Liste offen steht, zeigte sie
    // Schalter für einen Bereich, den es nicht mehr gibt.
    const geloescht = reducer(makeState({ svcSheet: 'rund' }), { type: 'removeService', key: 'rund' })
    expect(geloescht.svcSheet).toBeNull()
    // Ein anderer Dienst geht die offene Liste nichts an.
    expect(reducer(makeState({ svcSheet: 'rund' }), { type: 'removeService', key: 'ton' }).svcSheet).toBe('rund')
    expect(reducer(makeState({ svcSheet: 'rund' }), { type: 'logout' }).svcSheet).toBeNull()
  })

  it('addProgLang überspringt Versammlungssprache und Duplikate', () => {
    const self = reducer(makeState({ congLang: 'de' }), { type: 'addProgLang', code: 'de' })
    expect(self.progLangs).toEqual([])
    const dup = reducer(makeState({ progLangs: ['en'] }), { type: 'addProgLang', code: 'en' })
    expect(dup.progLangs).toEqual(['en'])
    const add = reducer(makeState({ progLangs: [] }), { type: 'addProgLang', code: 'fr' })
    expect(add.progLangs).toEqual(['fr'])
    expect(add.toast?.text).toBeTruthy()
  })

  it('removeProgLang entfernt eine Programmsprache', () => {
    const next = reducer(makeState({ progLangs: ['en', 'fr'] }), { type: 'removeProgLang', code: 'en' })
    expect(next.progLangs).toEqual(['fr'])
  })
})

describe('login / logout', () => {
  it('login → Startseite', () => {
    expect(reducer(makeState({ screen: 'login' }), { type: 'login' }).screen).toBe('start')
  })
  it('nur ein echtes Anmelden merkt die Begrüßung vor', () => {
    // Eine wiederhergestellte Sitzung beim App-Start meldet ebenfalls „login" —
    // dabei darf nicht jedes Mal aufs Neue begrüßt werden.
    expect(reducer(makeState({ screen: 'login' }), { type: 'login', welcome: true }).welcomePending).toBe(true)
    expect(reducer(makeState({ screen: 'login' }), { type: 'login' }).welcomePending).toBe(false)
  })
  it('welcomeShown räumt die Vormerkung ab', () => {
    const s = makeState({ welcomePending: true })
    expect(reducer(s, { type: 'welcomeShown' }).welcomePending).toBe(false)
  })
  it('abmelden verwirft eine offene Begrüßung', () => {
    // Sonst würde die nächste Anmeldung mit fremdem Vormerker starten.
    expect(reducer(makeState({ welcomePending: true }), { type: 'logout' }).welcomePending).toBe(false)
  })
  it('logout schließt alle Overlays', () => {
    const s = makeState({ langSheetOpen: true, selectedPersonId: 'p1', confirmOpen: true })
    const next = reducer(s, { type: 'logout' })
    expect(next).toMatchObject({ screen: 'login', langSheetOpen: false, selectedPersonId: null, confirmOpen: false })
  })
  it('logout verwirft den Offline-Stand', () => {
    expect(reducer(makeState({ staleAt: 123 }), { type: 'logout' }).staleAt).toBeNull()
  })
  /*
   * **Am geteilten Gerät** (16.10.2026): A meldet sich ab, B meldet sich an.
   * Bis dahin blieb As Bestand stehen, und `login` legte B das
   * Bestätigungsblatt mit As Aufgaben vor — samt As Namen und Versammlung im
   * Menü, bis Bs Daten geladen waren.
   */
  it('logout leert den Bestand, das nächste Anmelden legt nichts vom Vorgänger vor', () => {
    const offen = { id: 't1', title: 'X', date: 'Di', status: 'offen' as const, s89: null }
    const vonA = makeState({
      userId: 'uA',
      congregationId: 'cA',
      personId: 'p9',
      myTasks: [offen],
      members: [{ userId: 'uA', email: 'a@example.org', personId: 'p9', admin: false, zuteiler: false }],
      theme: 'dunkel',
      fontScale: 1.3,
      lang: 'en',
    })
    const leer = reducer(vonA, { type: 'logout' })
    expect(leer).toMatchObject({
      screen: 'login',
      userId: null,
      congregationId: null,
      personId: null,
      persons: [],
      weeks: [],
      members: [],
      myTasks: [],
      confirmations: {},
    })
    // Was dem Gerät gehört, bleibt.
    expect(leer).toMatchObject({ theme: 'dunkel', fontScale: 1.3, lang: 'en' })
    expect(reducer(leer, { type: 'login' }).confirmOpen).toBe(false)
  })

  /*
   * **Erst prüfen, dann zeigen** (19.10.2026): Beim Start ist offen, ob jemand
   * angemeldet ist; bis dahin zeigt die App das Ladebild. Das Ende der Prüfung
   * meldet der Provider (`store.tsx`) auf jedem Weg — bliebe der Merker stehen,
   * käme man weder in die App noch zur Anmeldung.
   */
  it('ist die Prüfung durch, steht die Sitzung fest — ohne Anmeldung bleibt die Anmeldung stehen', () => {
    const pruefen = makeState({ screen: 'login', sitzungPruefen: true })
    expect(reducer(pruefen, { type: 'sitzungGeprueft' })).toMatchObject({ screen: 'login', sitzungPruefen: false })
  })
  it('ein zweites Melden ändert nichts — die App zeichnet nicht neu', () => {
    // Hat der Offline-Start vorgegriffen, meldet die Prüfung ihr Ende später noch einmal.
    const geprueft = makeState({ screen: 'start', sitzungPruefen: false })
    expect(reducer(geprueft, { type: 'sitzungGeprueft' })).toBe(geprueft)
  })
  it('nach dem Abmelden ist nichts mehr offen: niemand ist angemeldet', () => {
    expect(reducer(makeState({ sitzungPruefen: true }), { type: 'logout' }).sitzungPruefen).toBe(false)
  })
})

describe('S-89', () => {
  it('openS89 / closeS89', () => {
    const payload = { name: 'A', partner: '', date: '', type: 'X', point: '' }
    expect(reducer(makeState(), { type: 'openS89', payload }).s89).toEqual(payload)
    expect(reducer(makeState({ s89: payload }), { type: 'closeS89' }).s89).toBeNull()
  })
})

describe('hydrate / setDataStatus', () => {
  const payload: HydratePayload = {
    congregationId: 'c1',
    userId: 'u1',
    empty: false,
    congregation: { name: 'Krumbach', hall: 'H', times: STANDARD_ZEITEN },
    auxClass: false,
    admin: true,
    personId: 'p9',
    persons: DEMO_PERSONS,
    services: DEMO_SERVICES,
    groups: DEMO_GROUPS,
    weeks: buildDemoWeeks(),
    fsRules: DEMO_FS_RULES,
    fsWeeks: buildDemoFsWeeks(),
    gruppenbesuche: [],
    vortraege: [],
    vorgemerkteAnlaesse: [],
    trolleys: [],
    trolleyTermine: [],
    plaene: [],
    planEintraege: [],
    absences: [],
    notifications: [],
    confirmations: {},
    sentLog: allesGesendet(makeState()),
    reminders: DEMO_REMINDERS,
    congLang: 'de',
    progLangs: [],
    members: [],
    anmeldeLinks: [],
  }

  describe('die offene Auswahl beim stillen Nachladen', () => {
    /** Die Bibellesung steht offen; ein anderer Planer hat davor einen Punkt eingefügt. */
    const offen = () => {
      const weeks = buildDemoWeeks()
      const sel = firstPartSlot(weeks[0]!, 'mid')
      return { weeks, sel, punkt: weeks[0]!.mid.sections[sel.si]!.items[sel.ii] as PartItem }
    }
    const laden = (weeks: Week[], sel: SlotSelection, neu: Week[], fsWeeks = buildDemoFsWeeks()) =>
      reducer(makeState({ weeks, slotSel: sel }), { type: 'hydrate', payload: { ...payload, weeks: neu, fsWeeks }, nachgeladen: true })
    const mitPunkten = (weeks: Week[], si: number, items: PartItem[]): Week[] =>
      weeks.map((w, i) =>
        i === 0 ? { ...w, mid: { ...w.mid, sections: w.mid.sections.map((s, j) => (j === si ? { ...s, items } : s)) } } : w,
      )

    it('meint weiter denselben Programmpunkt, auch wenn davor einer eingefügt wurde', () => {
      const { weeks, sel, punkt } = offen()
      const items = weeks[0]!.mid.sections[sel.si]!.items as PartItem[]
      const neu = mitPunkten(weeks, sel.si, [{ ...punkt, iid: 'neu', title: 'Eingefügter Punkt' }, ...items])
      const nach = laden(weeks, sel, neu).slotSel as PartSlotSelection
      expect((neu[0]!.mid.sections[nach.si]!.items[nach.ii] as PartItem).iid).toBe(punkt.iid)
    })

    it('schließt das Blatt, wenn es den Punkt nicht mehr gibt', () => {
      const { weeks, sel, punkt } = offen()
      const items = weeks[0]!.mid.sections[sel.si]!.items as PartItem[]
      const neu = mitPunkten(weeks, sel.si, items.filter((i) => i.iid !== punkt.iid))
      expect(laden(weeks, sel, neu).slotSel).toBeNull()
    })

    it('Hilfsdienst und Treffpunkt: bleiben, solange es den Platz gibt', () => {
      const weeks = buildDemoWeeks()
      const svc = DEMO_SERVICES.find((s) => !s.groups)!
      const helfer: SlotSelection = { kind: 'helper', wi: 0, tab: 'mid', svc: svc.key, pos: 0, label: svc.name, priv: null, groups: false }
      expect(laden(weeks, helfer, weeks).slotSel).toMatchObject({ kind: 'helper', svc: svc.key, pos: 0 })
      expect(laden(weeks, { ...helfer, pos: svc.count }, weeks).slotSel).toBeNull()
      const inst = buildDemoFsWeeks()[0]![0]!
      const fs: SlotSelection = { kind: 'fs', wi: 0, instId: inst.id, label: '', priv: 'treffpunkt', groups: false }
      expect(laden(weeks, fs, weeks).slotSel).toMatchObject({ instId: inst.id })
      expect(laden(weeks, fs, weeks, []).slotSel).toBeNull()
    })
  })

  describe('Rechte und Konto nach dem Laden', () => {
    const offen = (over: Partial<AppState> = {}) =>
      makeState({ userId: 'u1', admin: true, screen: 'einstellungen', selectedPersonId: 'p1', ...over })

    it('wem das Recht genommen wurde, der bleibt nicht auf dem gesperrten Bildschirm', () => {
      const nach = reducer(offen(), { type: 'hydrate', payload: { ...payload, admin: false }, nachgeladen: true })
      expect(nach.screen).toBe('start')
    })

    it('ein gewöhnliches Nachladen lässt die Ansicht stehen', () => {
      const nach = reducer(offen(), { type: 'hydrate', payload, nachgeladen: true })
      expect(nach.screen).toBe('einstellungen')
      expect(nach.selectedPersonId).toBe('p1')
    })

    it('meldet sich ein anderes Konto an, gilt nichts von der Ansicht des vorigen', () => {
      const vorher = offen({ screen: 'personen', myTaskId: 'x', slotSel: firstPartSlot(buildDemoWeeks()[0]!, 'mid') })
      const nach = reducer(vorher, { type: 'hydrate', payload: { ...payload, userId: 'u2' } })
      expect(nach.screen).toBe('start')
      expect(nach.selectedPersonId).toBeNull()
      expect(nach.myTaskId).toBeNull()
      expect(nach.slotSel).toBeNull()
    })
  })

  it('eine anderswo umgeteilte Treffpunkt-Leitung behält beim Laden die Zusage des neuen Leiters', () => {
    /*
     * Ein anderer Planer hat den Treffpunkt an Jonas gegeben, und Jonas hat
     * zugesagt. Auf diesem Gerät steht noch Simon. Beim Nachladen kommen Jonas
     * und seine Zusage vom Server. Räumte der Reducer dabei „verwaiste" Zusagen
     * ab, verlöre er genau diese — der Planer sähe Jonas gelb statt grün.
     */
    const mitLeiter = (p: Person) => {
      const fsWeeks = buildDemoFsWeeks()
      fsWeeks[0] = [{ id: 'tp1', ruleId: null, grp: null, wd: 1, time: '14:00', place: 'Saal', leader: displayName(p), lpid: p.id }]
      return fsWeeks
    }
    const key = fsTaskKey('2026-09-07', 'tp1')
    const next = reducer(makeState({ dataStatus: 'ready', fsWeeks: mitLeiter(person('Simon Krüger')) }), {
      type: 'hydrate',
      payload: { ...payload, fsWeeks: mitLeiter(person('Jonas Berger')), confirmations: { [key]: 'bestätigt' } },
    })
    expect(next.confirmations).toEqual({ [key]: 'bestätigt' })
  })

  it('eine Momentaufnahme von vor T121 (ohne Trolleys, Pläne und Versand-Tagebuch) lädt — die Felder stehen leer da, nicht mit dem alten Stand', () => {
    // Gegenprobe zuerst: Mit den Feldern kommen sie an.
    const mit = reducer(makeState(), {
      type: 'hydrate',
      payload: {
        ...payload,
        trolleys: [{ id: 'tr1', name: 'Trolley 1', ort: 'Saal', hinweis: '' }],
        trolleyTermine: [{ id: 'r1', trolleyId: 'tr1', datum: '2026-09-19', von: '09:00', bis: '11:00', pid: 'p2', partner: null, gemeinsam: false }],
        plaene: [{ id: 'pl1', name: 'Demoplan 1', von: '2026-09-01', bis: '2026-12-31', entwurf: false }],
        planEintraege: [{ id: 'e1', planId: 'pl1', datum: '2026-09-14', grp: 'g1' }],
        sentLog: { '2026-09-07|mid|helper|mik|0|Anna Beispiel': '2026-09-01T10:00:00Z' },
      },
    })
    expect([mit.trolleys, mit.trolleyTermine, mit.plaene, mit.planEintraege].map((l) => l.length)).toEqual([1, 1, 1, 1])
    expect(Object.keys(mit.sentLog)).toHaveLength(1)

    const { trolleys: _t, trolleyTermine: _tt, plaene: _p, planEintraege: _pe, sentLog: _s, ...alt } = payload
    const next = reducer(mit, { type: 'hydrate', payload: alt as unknown as HydratePayload })
    expect([next.trolleys, next.trolleyTermine, next.plaene, next.planEintraege, next.sentLog]).toEqual([[], [], [], [], {}])
  })

  it('ein stilles Nachladen macht eine eben gelesene Mitteilung nicht wieder neu', () => {
    // Die Abfrage lief schon, als die Mitteilung angetippt wurde (Push-Klick,
    // Mitteilungen mit Neuem): Ihre Antwort kennt das „gelesen" noch nicht.
    const zeile = { id: 'n1', type: 'zuteilung' as const, title: 'Neue Zuteilung', text: '', at: '', read: false }
    const vorher = reducer(makeState({ notifs: [zeile] }), { type: 'mitteilungGelesen', id: 'n1' })
    const next = reducer(vorher, { type: 'hydrate', payload: { ...payload, notifications: [zeile] } })
    expect(next.notifs[0]!.read).toBe(true)
  })

  /*
   * **„Später" hält bis zum nächsten Öffnen der App** (16.10.2026) — nicht
   * nur bis zum nächsten Nachladen. Bis dahin legte jedes `hydrate` das Blatt
   * wieder vor, also auch das nach „Plan senden", nach Mitteilungen mit Neuem
   * und nach einem Konflikt: mitten in der Arbeit.
   */
  it('ein Nachladen legt das Blatt beim Öffnen nicht erneut vor', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9))
    try {
      const geoeffnet = reducer(makeState({ confirmOpen: false }), { type: 'hydrate', payload })
      // Simon hat offene Aufgaben — beim Öffnen liegt das Blatt da.
      expect(geoeffnet.confirmOpen).toBe(true)
      const spaeter = reducer(geoeffnet, { type: 'closeConfirm' })
      expect(reducer(spaeter, { type: 'hydrate', payload, nachgeladen: true }).confirmOpen).toBe(false)
      expect(reducer(spaeter, { type: 'hydrate', payload }).confirmOpen).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  /*
   * **Ein neuer Tag leitet „Meine Aufgaben" neu ab** (16.10.2026). Vergangenes
   * fällt nur beim Ableiten heraus, und abgeleitet wurde nur, wenn sich eine
   * Quelle änderte. Eine App, die über Nacht offen blieb, zeigte morgens die
   * gestrige Aufgabe als nächste.
   */
  it('ein neuer Tag nimmt Vergangenes aus „Meine Aufgaben", auch ohne sonstige Änderung', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 9))
    try {
      const geladen = reducer(makeState(), { type: 'hydrate', payload })
      expect(geladen.myTasks.length).toBeGreaterThan(0)
      // Wochen später: Alles davon ist vorbei.
      vi.setSystemTime(new Date(2026, 9, 30, 9))
      expect(reducer(geladen, { type: 'navigate', screen: 'programm' }).myTasks).toEqual(geladen.myTasks)
      expect(reducer(geladen, { type: 'neuerTag' }).myTasks).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('ein still gescheitertes Nachladen lässt den Bestand und sagt es', () => {
    const s = makeState()
    const next = reducer(s, { type: 'nachladenGescheitert' })
    expect(next.weeks).toBe(s.weeks)
    expect(next.toast?.text).toBe(t.stFehler)
  })

  /*
   * **„Verbindung langsam" gilt nur, solange die Daten noch kommen können**
   * (19.10.2026): Der Vorgriff zeigt den letzten Stand mit `langsam`; frische
   * Daten nehmen ihn weg, ein gescheitertes Laden macht daraus „Offline".
   */
  it('„langsam" kommt nur mit dem letzten Stand — und geht mit frischen Daten oder einem Fehlschlag', () => {
    const langsam = reducer(makeState(), { type: 'hydrate', payload, staleAt: 1_700_000_000_000, langsam: true })
    expect(langsam).toMatchObject({ staleAt: 1_700_000_000_000, staleLangsam: true })
    expect(reducer(makeState(), { type: 'hydrate', payload, staleAt: 1_700_000_000_000 }).staleLangsam).toBe(false)
    // Ohne `staleAt` ist es kein letzter Stand, auch wenn `langsam` mitkäme.
    expect(reducer(makeState(), { type: 'hydrate', payload, langsam: true }).staleLangsam).toBe(false)
    expect(reducer(langsam, { type: 'hydrate', payload, nachgeladen: true })).toMatchObject({ staleAt: null, staleLangsam: false })
    expect(reducer(langsam, { type: 'nachladenGescheitert' })).toMatchObject({ staleAt: 1_700_000_000_000, staleLangsam: false })
  })

  it('übernimmt die Nutzdaten, setzt ready und Woche 0', () => {
    // `terminGewaehlt: false` ist die Lage beim **Start** — so steht es in
    // init.ts (nur die Entwicklerseite gibt per Hash einen Reiter vor). Nur dann darf das
    // Laden die Woche bestimmen; hat der Planer selbst geblättert, bleibt sie
    // stehen (siehe „lässt eine selbst gewählte Woche stehen").
    //
    // **Mit festem Tag.** Das Laden springt auf die laufende Woche, und „Woche 0"
    // stimmte nur, solange der echte Kalender in der ersten Demo-Woche lag
    // (7.–13.9.2026). Am 14.9. wurde der Test von selbst rot — ohne dass sich
    // am Code etwas geändert hatte, und jeder Deploy mit ihm.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 9, 10)) // Mittwoch der ersten Woche
    try {
      const next = reducer(makeState({ dataStatus: 'loading', week: 3, terminGewaehlt: false }), {
        type: 'hydrate',
        payload,
      })
      expect(next.dataStatus).toBe('ready')
      expect(next.week).toBe(0)
      expect(next.congregation.name).toBe('Krumbach')
      expect(next.congregationId).toBe('c1')
    } finally {
      vi.useRealTimers()
    }
  })

  it('springt auf die laufende Woche, nicht auf die älteste geladene', () => {
    // Bisher stand hier weekFrom: nach dem Login zeigte die App die älteste
    // geladene Woche — bei 52 geladenen Wochen ein Jahr altes Programm.
    // Die Startdaten kommen aus den Demo-Wochen selbst: seit T66 trägt jede
    // Woche ihre Kennung, eine zweite Liste daneben wäre eine Quelle zu viel.
    const wochen = buildDemoWeeks().slice(0, 3).map((w) => ({ ...w }))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 16, 10)) // Mittwoch der zweiten Woche
    try {
      const next = reducer(makeState({ week: 0, terminGewaehlt: false }), {
        type: 'hydrate',
        payload: { ...payload, weeks: wochen },
      })
      expect(next.week).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  /*
   * **Ein stilles Nachladen darf den Planer nicht aus seiner Woche tragen** (T99).
   *
   * Seit „Plan senden" und der Glocke lädt die App auch mitten in der Arbeit
   * nach. Sprang sie dabei auf die laufende Woche, gab der Planer Woche +3 frei
   * und stand danach vor einer anderen — mit deren Zahlen und deren Namen.
   */
  it('lässt eine selbst gewählte Woche stehen und findet sie über ihre Kennung wieder', () => {
    const wochen = buildDemoWeeks().slice(0, 3).map((w) => ({ ...w }))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 16, 10)) // Mittwoch der zweiten Woche
    try {
      // Der Planer steht auf der dritten Woche (nicht der laufenden).
      const gewaehlt = makeState({ week: 2, terminGewaehlt: true, weeks: wochen })
      const kennung = wochen[2]?.start

      // Gleicher Bestand: die Woche bleibt.
      const gleich = reducer(gewaehlt, { type: 'hydrate', payload: { ...payload, weeks: wochen } })
      expect(gleich.weeks[gleich.week]?.start).toBe(kennung)

      // Eine Woche ist **vorn** dazugekommen — die Ordnungszahl zeigt jetzt
      // woandershin, die Kennung nicht. Genau dafür wird über sie gesucht.
      const davor = { ...(buildDemoWeeks()[0] as (typeof wochen)[number]), start: '2026-08-24' }
      const laenger = [davor, ...wochen]
      const verschoben = reducer(gewaehlt, {
        type: 'hydrate',
        payload: { ...payload, weeks: laenger },
      })
      expect(verschoben.weeks[verschoben.week]?.start).toBe(kennung)
      expect(verschoben.week).toBe(3)

      // Ist sie gar nicht mehr dabei, gilt wieder die laufende Woche.
      const ohne = reducer(gewaehlt, {
        type: 'hydrate',
        payload: { ...payload, weeks: wochen.slice(0, 2) },
      })
      expect(ohne.week).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  /*
   * **Ein stilles Nachladen wirft nicht aus dem Predigtdienst** (T120).
   *
   * Bis T120 kam man zu den Treffpunkten nur über ihren Reiter, und der zählte
   * als eigene Wahl (`terminGewaehlt`). Seitdem führt das Menü hin — ohne
   * Reiterwahl. Das Nachladen nach „Plan senden" setzte den Planer dann auf
   * die nächste Zusammenkunft: Er stand mitten in der Arbeit im anderen Thema.
   */
  it('lässt den Predigtdienst stehen, auch ohne eigene Reiterwahl', () => {
    const wochen = buildDemoWeeks().slice(0, 3).map((w) => ({ ...w }))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 16, 10)) // Mittwoch der zweiten Woche
    try {
      let s = makeState({ screen: 'start', tab: 'mid', terminGewaehlt: false, weeks: wochen, week: 1 })
      s = reducer(s, { type: 'navigate', screen: 'planen', thema: 'predigtdienst' })
      expect(s).toMatchObject({ screen: 'planen', tab: 'fs', terminGewaehlt: false })
      const nachgeladen = reducer(s, { type: 'hydrate', payload: { ...payload, weeks: wochen } })
      expect(nachgeladen).toMatchObject({ screen: 'planen', tab: 'fs' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('eine neue Sitzung beginnt nicht im Reiter des Vorgängers', () => {
    // Das Nachladen lässt den Predigtdienst stehen (oben) — also muss das
    // Abmelden den Reiter zurücksetzen, sonst erbte der nächste Nutzer am
    // selben Gerät ihn.
    expect(reducer(makeState({ tab: 'fs' }), { type: 'logout' }).tab).toBe('mid')
  })

  it('bleibt beim Anfang, wenn heute in keine geladene Woche fällt', () => {
    const wochen = buildDemoWeeks().slice(0, 2).map((w) => ({ ...w }))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2027, 0, 5))
    try {
      const next = reducer(makeState(), {
        type: 'hydrate',
        payload: { ...payload, weeks: wochen },
      })
      expect(next.week).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ohne staleAt ist der Stand aktuell, mit staleAt der Offline-Stand', () => {
    // Frisch geladen: staleAt null — auch wenn vorher ein Offline-Stand lief.
    expect(reducer(makeState({ staleAt: 123 }), { type: 'hydrate', payload }).staleAt).toBeNull()
    // Aus der Momentaufnahme: Zeitpunkt übernehmen (schaltet auf „nur lesen").
    expect(reducer(makeState(), { type: 'hydrate', payload, staleAt: 456 }).staleAt).toBe(456)
  })

  it('setDataStatus übernimmt Status und optional userId', () => {
    expect(reducer(makeState(), { type: 'setDataStatus', status: 'error', userId: 'u9' })).toMatchObject({ dataStatus: 'error', userId: 'u9' })
    expect(reducer(makeState({ userId: 'keep' }), { type: 'setDataStatus', status: 'loading' }).userId).toBe('keep')
  })

  /*
   * **Ohne Versammlung abgemeldet** (21.10.2026): Nichts bleibt stehen, auch
   * nicht der letzte Stand oder der Name der alten Versammlung, und die
   * Anmeldung sagt, warum. Das Abmelden kommt zweimal — das zweite als
   * `SIGNED_OUT`, ohne Grund (`store.tsx`); erst eine Anmeldung nimmt den Satz
   * weg.
   */
  it('ohne Versammlung abgemeldet: leer bis auf den Grund — der bleibt bis zur nächsten Anmeldung', () => {
    const ueberDemLetztenStand = makeState({
      staleAt: 1_700_000_000_000,
      userId: 'u9',
      congregation: { name: 'Alte Versammlung', hall: '', times: STANDARD_ZEITEN },
    })
    const ab = reducer(ueberDemLetztenStand, { type: 'logout', keineVersammlung: true })
    expect(ab).toMatchObject({ screen: 'login', userId: null, staleAt: null, keineVersammlung: true })
    expect(ab.congregation.name).toBe('')
    expect(reducer(ab, { type: 'logout' }).keineVersammlung).toBe(true)
    expect(reducer(ab, { type: 'login' }).keineVersammlung).toBe(false)
  })

  it('wer selbst abmeldet, bekommt den Satz nicht', () => {
    expect(reducer(makeState({ userId: 'u9' }), { type: 'logout' }).keineVersammlung).toBe(false)
  })
})

/**
 * **Abgeleitete Aufgaben — mit festem Standpunkt im Kalender.**
 *
 * Die Gruppe rechnet mit den Demo-Wochen, und die tragen feste Daten
 * (7.–28. September 2026). Der Reducer wirft Vergangenes aus `myTasks`
 * (`!istVorbei(task.at)`) — sobald der Dienstag der ersten Woche herum war,
 * fiel sie aus der Ableitung. Vier Tests hier standen deshalb am 10.9.2026
 * rot, ohne dass jemand etwas gebrochen hatte: sie erwarteten
 * `Date.UTC(2026, 8, 8)` und `fs|2026-09-07|tp1` als Literal und waren am
 * 8.9.2026 stillschweigend abgelaufen. Sie liefen nie wegen der Regel grün,
 * sondern weil „heute" noch vor den Demo-Daten lag.
 *
 * Montag der ersten Woche: damit liegen alle vier Zusammenkünfte noch bevor,
 * und `2026-01-05` (die Gegenprobe unten) bleibt Vergangenheit. Das
 * Weglaufen selbst ist kein Nebeneffekt mehr, sondern eigens geprüft —
 * siehe „dieselbe Aufgabe fällt weg, sobald ihr Termin herum ist".
 */
describe('abgeleitete Aufgaben (Produktionsmodus)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 10)) // Montag der ersten Demo-Woche
  })
  afterEach(() => vi.useRealTimers())

  it('eine geänderte Rechengrundlage berechnet myTasks neu', () => {
    const me = person('Simon Krüger')
    const s = mitVersand(makeState({ dataStatus: 'ready', personId: me.id, myTasks: [] }))
    const next = neuAbgeleitet(s)
    expect(next.myTasks.length).toBeGreaterThan(0)
  })

  it('Vergangenes legt sich nicht mehr zum Bestätigen vor (T77)', () => {
    /*
     * Befund des Betreibers: „vergangene zuteilungen dürfen nicht auftauchen
     * zum bestätigen oder im dashboard". Die Liste ist nach Termin sortiert —
     * Vergangenes stand also vorn und galt auf dem Start-Bildschirm als
     * „nächste Aufgabe".
     */
    const me = person('Simon Krüger')
    const weeks = buildDemoWeeks()
    const vorbei = weeks[0]!
    vorbei.start = '2026-01-05' // Montag, sicher in der Vergangenheit
    ;(vorbei.mid.sections[0]!.items[0] as PartItem).names[0]!.name = displayName(me)
    const s = mitVersand(makeState({ dataStatus: 'ready', personId: me.id, weeks, myTasks: [] }))
    const next = neuAbgeleitet(s)

    const heute = new Date()
    const heuteMs = Date.UTC(heute.getFullYear(), heute.getMonth(), heute.getDate())
    // Gegenprobe, damit der Test nicht ins Leere prüft: In der alten Woche
    // steckt sehr wohl eine Zuteilung für mich.
    const roh = deriveMyTasks(weeks, DEMO_SERVICES, displayName(me), {}, STANDARD_ZEITEN, me.id)
    expect(roh.some((t) => t.at != null && t.at < heuteMs)).toBe(true)
    expect(next.myTasks.some((t) => t.at != null && t.at < heuteMs)).toBe(false)
  })

  it('dieselbe Aufgabe fällt weg, sobald ihr Termin herum ist', () => {
    /*
      Der Grenzfall, an dem die vier Tests dieser Gruppe zerbrochen sind: Es
      ist nicht die **Woche**, die eine Aufgabe verschwinden lässt, sondern
      ihr **Termin**. Am Dienstag steht die Zuteilung noch da, am Mittwoch
      nicht mehr — mitten in derselben laufenden Woche. Der Test oben (T77)
      prüft eine Woche, die ganz zurückliegt, und übersah diese Kante.

      Ein einziger Datenstand, zwei Standpunkte: so kann der Unterschied nur
      von der Uhr kommen und von nichts sonst.
    */
    const me = person('Simon Krüger')
    const idsAm = (tag: number): string[] => {
      vi.setSystemTime(new Date(2026, 8, tag, 10))
      const s = mitVersand(makeState({ dataStatus: 'ready', personId: me.id, myTasks: [] }))
      return neuAbgeleitet(s).myTasks.map((t) => t.id)
    }
    const ersteWoche = (ids: string[]): string[] => ids.filter((id) => id.includes('2026-09-07'))

    const dienstag = idsAm(8)
    const mittwoch = idsAm(9)

    // Gegenprobe, damit der Test nicht ins Leere prüft: am Tag selbst ist
    // nichts vorbei — auch abends nicht (`istVorbei`, T77).
    expect(ersteWoche(dienstag), 'keine Aufgabe der ersten Woche zu prüfen').not.toEqual([])
    expect(ersteWoche(mittwoch), 'der Dienstag ist herum').toEqual([])
    // Und es fällt **nur** weg, was vorbei ist — der Rest bleibt unangetastet.
    expect(mittwoch).toEqual(dienstag.filter((id) => !id.includes('2026-09-07')))
  })

  it('geänderte Zusammenkunftszeit zieht die Termine meiner Aufgaben nach', () => {
    /*
      Die Termine der Aufgaben stehen nirgends in den Wochendaten: sie werden
      bei jeder Ableitung aus `congregation.times` gerechnet. Wird der Tag
      der Zusammenkunft umgestellt, muss die Ableitung deshalb erneut laufen —
      sonst nennt „Meine Aufgaben" weiter den alten Tag, während das Programm
      daneben schon den neuen zeigt.
    */
    const me = person('Simon Krüger')
    // Importierte Wochen: im `date`-Feld steht die Wochenspanne, kein Termin —
    // erst dann kommt der Tag aus den Einstellungen (`meetingOffset`).
    const weeks = buildDemoWeeks()
    for (const week of weeks) week.mid.date = '7.–13. September'
    const s = mitVersand(makeState({
      dataStatus: 'ready',
      personId: me.id,
      weeks,
      congregation: { ...CONGREGATION, times: { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
      myTasks: [],
    }))
    const vorher = neuAbgeleitet(s)
    const midTask = vorher.myTasks.find((t) => t.id.includes('|mid|'))
    expect(midTask, 'keine Zusammenkunfts-Aufgabe in den Demo-Wochen').toBeDefined()
    expect(midTask!.at).toBe(Date.UTC(2026, 8, 8)) // Dienstag der ersten Demo-Woche

    const nachher = reducer(vorher, {
      type: 'updateCongregation',
      patch: { times: { mid: { wd: 4, time: '19:00' }, we: { wd: 0, time: '10:00' } } },
    })
    const neuerTermin = nachher.myTasks.find((t) => t.id === midTask!.id)
    expect(neuerTermin, 'Aufgabe verschwunden').toBeDefined()
    expect(neuerTermin!.at, 'Termin hängt an der alten Einstellung').toBe(Date.UTC(2026, 8, 10))
  })

  it('Treffpunkt-Leitungen stehen mit unter „Meine Aufgaben"', () => {
    // Sie kommen aus fsWeeks, nicht aus weeks — ein zugeteilter Leiter sah
    // seine Einteilung deshalb nirgends außer im Treffpunkt-Plan und konnte
    // sie nicht bestätigen.
    const me = person('Simon Krüger')
    const fsWeeks = buildDemoFsWeeks()
    fsWeeks[0] = [
      { id: 'tp1', ruleId: null, grp: null, wd: 1, time: '14:00', place: 'Saal', leader: displayName(me), lpid: me.id },
    ]
    const s = mitVersand(makeState({ dataStatus: 'ready', personId: me.id, fsWeeks, myTasks: [] }))
    const next = neuAbgeleitet(s)
    const fsTask = next.myTasks.find((t) => t.id === 'fs|2026-09-07|tp1')
    expect(fsTask, 'Treffpunkt fehlt in myTasks').toBeDefined()
    expect(fsTask!.status).toBe('offen')
  })

  it('eine bestätigte Treffpunkt-Leitung gilt auch als bestätigt', () => {
    const me = person('Simon Krüger')
    const fsWeeks = buildDemoFsWeeks()
    fsWeeks[0] = [
      { id: 'tp1', ruleId: null, grp: null, wd: 1, time: '14:00', place: 'Saal', leader: displayName(me), lpid: me.id },
    ]
    const s = mitVersand(makeState({
      dataStatus: 'ready',
      personId: me.id,
      fsWeeks,
      confirmations: { 'fs|2026-09-07|tp1': 'bestätigt' },
      myTasks: [],
    }))
    const next = neuAbgeleitet(s)
    expect(next.myTasks.find((t) => t.id === 'fs|2026-09-07|tp1')!.status).toBe('bestätigt')
  })

  it('ein gelöschter Treffpunkt nimmt meine Aufgabe mit', () => {
    /*
      Die Treffpunkt-Aktionen standen allesamt nicht in der Liste der
      Ableitungs-Aktionen: Wer den Treffpunkt löschte, dem blieb die Aufgabe
      unter „Meine Aufgaben" stehen — samt Bestätigungs-Knopf für eine
      Zusammenkunft, die es nicht mehr gab. Dasselbe galt für jede gelöschte
      Regel (`fsRuleRemove` baut die Wochen neu auf).
    */
    const me = person('Simon Krüger')
    const fsWeeks = buildDemoFsWeeks()
    fsWeeks[0] = [
      { id: 'tp1', ruleId: null, grp: null, wd: 1, time: '14:00', place: 'Saal', leader: displayName(me), lpid: me.id },
    ]
    const s = neuAbgeleitet(mitVersand(makeState({ dataStatus: 'ready', personId: me.id, fsWeeks, myTasks: [] })))
    expect(s.myTasks.some((t) => t.id === 'fs|2026-09-07|tp1'), 'Aufgabe fehlt schon vorher').toBe(true)

    const nachher = reducer(s, { type: 'fsInstRemove', wi: 0, id: 'tp1' })
    expect(
      nachher.myTasks.some((t) => t.id === 'fs|2026-09-07|tp1'),
      'Aufgabe zu einem gelöschten Treffpunkt',
    ).toBe(false)
  })

  it('was die Rechengrundlage nicht anfasst, rechnet auch nicht neu', () => {
    // Die Kehrseite: Die Ableitung hängt an den Quellen, nicht am Aktionsnamen.
    // Ein Farbwechsel fasst keine an — `myTasks` bleibt dasselbe Objekt und
    // niemand rendert deswegen neu.
    const s = neuAbgeleitet(
      mitVersand(makeState({ dataStatus: 'ready', personId: person('Simon Krüger').id, myTasks: [] })),
    )
    const nachher = reducer(s, { type: 'setTheme', theme: 'hell' })
    expect(nachher.myTasks).toBe(s.myTasks)
    expect(nachher.confirmations).toBe(s.confirmations)
  })

  it('wer einen Treffpunkt übernimmt, wird gefragt — nicht als bestätigt geführt', () => {
    // Die sichtbare Folge, wenn die Zusage des Vorgängers stehen bliebe: Der
    // Nachfolger hätte nichts zu bestätigen, bekäme keine Erinnerung, und der
    // Planer sähe einen grünen Punkt (Einzelheiten im Block darunter).
    const vorgaenger = person('Simon Krüger')
    const nachfolger = person('Jonas Berger')
    const fsWeeks = buildDemoFsWeeks()
    fsWeeks[0] = [
      { id: 'tp1', ruleId: null, grp: null, wd: 1, time: '14:00', place: 'Saal', leader: displayName(vorgaenger), lpid: vorgaenger.id },
    ]
    const sel = { kind: 'fs' as const, wi: 0, instId: 'tp1', label: 'Leiter', priv: 'treffpunkt', groups: false }
    const s = mitVersand(makeState({
      dataStatus: 'ready', personId: nachfolger.id, fsWeeks, slotSel: sel, myTasks: [],
      confirmations: { 'fs|2026-09-07|tp1': 'bestätigt' },
    }))
    const next = reducer(s, { type: 'assign', name: displayName(nachfolger), pid: nachfolger.id })
    expect(next.myTasks.find((t) => t.id === 'fs|2026-09-07|tp1'), 'noch nicht gesendet').toBeUndefined()
    expect(neuAbgeleitet(mitVersand(next)).myTasks.find((t) => t.id === 'fs|2026-09-07|tp1')?.status).toBe('offen')
  })
})

/**
 * **Leitet jemand anderes den Treffpunkt, verfällt die Zusage** — auf jedem Weg.
 *
 * Bis zum 14. September 2026 blieb sie stehen: Bei den Zusammenkünften räumt
 * jede Zuteilung ihre Schlüssel ab, bei den Treffpunkten tat es keine. Der
 * Nachfolger erbte „bestätigt" (oder „verhindert"), und der Ampel-Punkt im
 * Planen hätte das angezeigt. Abgeräumt wird jetzt an **einer** Stelle für alle
 * Aktionen (`ohneVerwaisteTreffpunktZusagen`) — geprüft wird deshalb jeder Weg,
 * der einen Leiter ändert, und die Wege, die ihn **nicht** ändern.
 */
describe('Treffpunkt-Zusagen verfallen mit dem Leiter', () => {
  const KEY = fsTaskKey('2026-09-07', 'tp1')
  const ANDERER = fsTaskKey('2026-09-07', 'tp2')
  const simon = person('Simon Krüger')
  const sel = { kind: 'fs' as const, wi: 0, instId: 'tp1', label: 'Leiter', priv: 'treffpunkt', groups: false }

  /** Zwei Treffpunkte, beide von Simon geleitet und zugesagt. */
  const zugesagt = (status: 'bestätigt' | 'verhindert' = 'bestätigt', over: Partial<AppState> = {}) => {
    const fsWeeks = buildDemoFsWeeks()
    const leitung = { ruleId: null, grp: null, time: '14:00', place: 'Saal', leader: displayName(simon), lpid: simon.id }
    fsWeeks[0] = [{ id: 'tp1', wd: 1, ...leitung }, { id: 'tp2', wd: 3, ...leitung }]
    return makeState({ fsWeeks, week: 0, confirmations: { [KEY]: status, [ANDERER]: 'bestätigt' }, ...over })
  }

  it('umgeteilt: der Nachfolger erbt die Zusage nicht — der andere Treffpunkt behält seine', () => {
    const next = reducer(zugesagt('bestätigt', { slotSel: sel }), { type: 'assign', name: 'Fritz Leiter', pid: 'fritz-1' })
    expect(next.confirmations).toEqual({ [ANDERER]: 'bestätigt' })
  })

  it('auch eine Absage vererbt sich nicht — der Nachfolger hat nicht abgesagt', () => {
    const next = reducer(zugesagt('verhindert', { slotSel: sel }), { type: 'assign', name: 'Fritz Leiter', pid: 'fritz-1' })
    expect(next.confirmations[KEY]).toBeUndefined()
  })

  it('ausgetragen', () => {
    const next = reducer(zugesagt('bestätigt', { slotSel: sel }), { type: 'assign', name: '' })
    expect(next.confirmations[KEY]).toBeUndefined()
  })

  it('an einen Freitext-Leiter gegeben', () => {
    const next = reducer(zugesagt('bestätigt', { slotSel: sel }), { type: 'assign', name: 'Kreisaufseher', extern: true })
    expect(next.confirmations[KEY]).toBeUndefined()
  })

  it('„Rückgängig" nach Automatisch räumt die Zusage des zurückgenommenen Leiters ab — der andere behält seine', () => {
    const next = reducer(zugesagt(), { type: 'autoZurueck', gesetzt: [{ key: KEY, name: displayName(simon), pid: simon.id }] })
    expect(next.confirmations).toEqual({ [ANDERER]: 'bestätigt' })
  })

  it('der Treffpunkt ist aus der Woche gelöscht', () => {
    const next = reducer(zugesagt(), { type: 'fsInstRemove', wi: 0, id: 'tp1' })
    expect(next.confirmations).toEqual({ [ANDERER]: 'bestätigt' })
  })

  it('Zeit oder Ort geändert: dieselbe Person, aber neu zu sagen — die Zusage verfällt', () => {
    // Zugesagt hat der Leiter zu einem anderen Termin; er bleibt eingeteilt.
    const s = zugesagt()
    const next = reducer(s, { type: 'fsInstUpdate', wi: 0, id: 'tp1', patch: { time: '15:00' } })
    expect(next.fsWeeks[0]!.find((i) => i.id === 'tp1')?.leader).toBe(s.fsWeeks[0]!.find((i) => i.id === 'tp1')?.leader)
    expect(Object.keys(next.confirmations)).toEqual(Object.keys(s.confirmations).filter((k) => !k.endsWith('|tp1')))
  })

  it('der Leiter wird umbenannt: dieselbe Person, die Zusage bleibt', () => {
    const s = zugesagt()
    const next = reducer(s, { type: 'updatePerson', id: simon.id, patch: { fn: 'Simeon' } })
    expect(next.fsWeeks[0]![0]!.leader).toBe('Simeon Krüger')
    expect(next.confirmations).toBe(s.confirmations)
  })
})

/*
 * Ein Index aus einer Aktion oder aus dem Zustand kann ins Leere zeigen: eine
 * Lücke im geladenen Fenster (T35), eine Woche, die zwischen Auswahl und
 * Ausführung herausgerutscht ist, ein Abschnitt, den es in dieser Woche nicht
 * gibt. Ungeprüft warf der Zugriff mitten im Dispatch — und ein Reducer, der
 * wirft, reißt die ganze Ansicht mit. Er gibt jetzt den Zustand zurück (T42).
 */
/**
 * **Die Rechengrundlagen gegen die Ableitung gehalten.**
 *
 * `reducer` rechnet `myTasks`/`pendingIds`/`substituteReqs` neu, sobald sich
 * eine der Quellen in `ableitungsQuellen` geaendert hat. Diese Liste ist von
 * Hand gepflegt — und damit steht und faellt die ganze Mechanik: Liest
 * `withDerivedTasks` kuenftig ein Feld, das dort nicht steht, bleibt der
 * abgeleitete Zustand nach der ausloesenden Aktion veraltet. Gueltig, nur
 * falsch, und ohne Test bemerkt es niemand — genau die Fehlerklasse, die die
 * Vorgaengerloesung (eine Liste von Aktionsnamen) jahrelang getragen hat.
 *
 * Gelesen wird der Quelltext, wie in `readonly.test.ts`: Beide Listen sind
 * Ausdruecke und existieren zur Laufzeit nicht als Daten.
 */
describe('ableitungsQuellen deckt ab, was withDerivedTasks liest', () => {
  const REDUCER = import.meta.glob('./reducer.ts', { query: '?raw', import: 'default', eager: true })
  const quelle = String(Object.values(REDUCER)[0] ?? '').replace(/\r\n/g, '\n')

  /** Rumpf einer Top-Level-Funktion: ab ihrem Kopf bis zur schliessenden Klammer in Spalte 0. */
  const rumpf = (kopf: string): string => {
    const ab = quelle.indexOf(kopf)
    if (ab < 0) throw new Error(`${kopf} nicht gefunden — Muster nachziehen`)
    const ende = quelle.indexOf('\n}\n', ab)
    if (ende < 0) throw new Error(`Ende von ${kopf} nicht gefunden`)
    return quelle.slice(ab, ende)
  }

  /** Die ersten Glieder aller `<praefix>.<feld>`-Zugriffe. */
  const felder = (text: string, praefix: string): Set<string> => {
    const out = new Set([...text.matchAll(new RegExp(`\\b${praefix}\\.([a-zA-Z]+)`, 'g'))].map((m) => m[1]!))
    // `eigenePerson(x)` liest `persons` und `personId` — die Suche steht in
    // `eigene-person.ts`, nicht mehr ausgeschrieben an jeder Stelle.
    if (new RegExp(`\\beigenePerson\\(${praefix}\\)`).test(text)) {
      out.add('persons')
      out.add('personId')
    }
    return out
  }

  const gelesen = () => felder(rumpf('function withDerivedTasks('), 'state')
  const quellen = () => felder(rumpf('function ableitungsQuellen('), 's')

  /**
   * Gelesen, aber keine Rechengrundlage: `confirmOpen` geht nur durch —
   * `withDerivedTasks` traegt den vorigen Wert weiter und prueft ihn gegen das
   * frische Ergebnis. Stuende es in den Quellen, liefe die Ableitung bei jedem
   * Oeffnen und Schliessen des Blattes, ohne dass sich etwas aendern koennte.
   */
  const DURCHGEREICHT = new Set(['confirmOpen'])

  it('jedes gelesene Feld steht in den Quellen', () => {
    const a = gelesen()
    const b = quellen()
    // Gegenprobe: Ohne Treffer prueft der Test nichts.
    expect(a.size, 'keine state-Zugriffe gefunden').toBeGreaterThan(8)
    expect(b.size, 'keine Quellen gefunden').toBeGreaterThan(8)

    const fehlend = [...a].filter((f) => !b.has(f) && !DURCHGEREICHT.has(f))
    expect(fehlend, `gelesen, aber keine Quelle: ${fehlend.join(', ')}`).toEqual([])
  })

  it('und keine Quelle steht dort umsonst', () => {
    // Die Gegenrichtung: Ein Feld, das niemand mehr liest, loest Ableitungen
    // ohne Anlass aus — bei `persons` etwa je Tastenanschlag im Personen-Detail.
    const ueberzaehlig = [...quellen()].filter((f) => !gelesen().has(f))
    expect(ueberzaehlig, `Quelle ohne Leser: ${ueberzaehlig.join(', ')}`).toEqual([])
  })
})

/**
 * **Einspringen und freie Plätze im Reducer** (31.10.2026). Die Knöpfe dazu
 * prüfen ihre Oberflächen-Tests mit einer Attrappe für `dispatch` — was der
 * Reducer daraus macht, prüfte bis hierher nur ein Test mit einer Woche, die
 * es nicht gibt.
 */
describe('Einspringen: takeSubstitute und platzUebernehmen', () => {
  const woche = buildDemoWeeks()[0]!
  const KEY = `${woche.start}|mid|helper|mik|0`
  /** Steht der Name unter der Woche — im Programm oder in einem Hilfsdienst? */
  const unterDerWoche = (name: string) => weeksContainName([{ ...woche, we: { ...woche.we, sections: [], helpers: {} } }], name)
  const frei = DEMO_PERSONS.find((p) => !unterDerWoche(displayName(p)))!

  it('wer einspringt, steht mit Kennung auf dem Platz, hat zugesagt — und die Karte ist zu', () => {
    const s = makeState({ personId: frei.id, myTaskId: KEY })
    const next = reducer(s, { type: 'takeSubstitute', key: KEY })
    expect(next.weeks[0]!.mid.helpers.mik![0]).toMatchObject({ name: displayName(frei), pid: frei.id })
    expect(next.confirmations[KEY]).toBe('bestätigt')
    expect(next.myTaskId).toBeNull()
    expect(next.toast?.text).toBe(t.toastUebernommen)
  })

  it('wer für einen Abgesagten einspringt, behält seine Zusage', () => {
    const inhaber = woche.mid.helpers.mik![0]!.name
    const s = makeState({
      personId: frei.id,
      confirmations: { [KEY]: 'verhindert' },
      sentLog: { [sentKey(KEY, inhaber)]: '2026-08-30T10:00:00Z' },
    })
    const next = reducer(s, { type: 'takeSubstitute', key: KEY })
    expect(next.confirmations[KEY]).toBe('bestätigt')
    // Mitgeteilt ist der Platz jetzt ihm, nicht mehr dem Abgesagten: Teilt der
    // Planer den zurück, zählt „Plan senden" ihn wieder.
    expect(Object.keys(next.sentLog)).toEqual([sentKey(KEY, displayName(frei))])
  })

  it('wer an dem Abend schon eingeteilt ist, springt trotzdem ein — mit Hinweis', () => {
    const vorsitz = person('Manfred Albrecht')
    expect(unterDerWoche('Manfred Albrecht')).toBe(true)
    const next = reducer(makeState({ personId: vorsitz.id }), { type: 'takeSubstitute', key: KEY })
    expect(next.weeks[0]!.mid.helpers.mik![0]).toMatchObject({ pid: vorsitz.id })
    expect(next.toast?.text).toBe(t.toastUebernommenKonflikt)
  })

  it('ohne eigene Person und mit einem Schlüssel, der kein Hilfsdienst ist, ändert sich nichts', () => {
    const ohne = makeState({ personId: null })
    expect(reducer(ohne, { type: 'takeSubstitute', key: KEY })).toBe(ohne)
    const mit = makeState({ personId: frei.id })
    expect(reducer(mit, { type: 'takeSubstitute', key: `${woche.start}|mid|part|x|0` })).toBe(mit)
  })

  it('ein Gesuch aus einer Woche, die hier nicht geladen ist, ändert nichts — weder Platz noch Zusage, auch keine fremde Woche', () => {
    // Eingetragen wird ohnehin serverseitig (`substituteTake`); zeigen kann
    // der Bildschirm nur, was er hat.
    const s = makeState({ personId: frei.id })
    expect(reducer(s, { type: 'takeSubstitute', key: '2027-01-04|mid|helper|mik|0' })).toBe(s)
  })

  it('platzUebernehmen: nur ein angebotener Platz — wer an dem Tag schon etwas hat, bekommt den Hinweis', () => {
    const s = makeState({ personId: frei.id })
    expect(reducer(s, { type: 'platzUebernehmen', key: KEY })).toBe(s)
    const angeboten = makeState({
      personId: frei.id,
      // Was der Leser an dem Tag schon hat, zählt hier nur als „etwas".
      offenePlaetze: [{ key: KEY, title: '', rolle: 'Mikrofone', date: '', at: null, schonHeute: [{} as never] }],
    })
    const next = reducer(angeboten, { type: 'platzUebernehmen', key: KEY })
    expect(next.weeks[0]!.mid.helpers.mik![0]).toMatchObject({ pid: frei.id })
    expect(next.confirmations[KEY]).toBe('bestätigt')
    expect(next.toast?.text).toBe(t.toastUebernommenKonflikt)
  })
})

/**
 * **Mehrere Hilfsdienste an einem Tag stehen alphabetisch** — in den Listen,
 * die der Reducer ableitet, wie in jeder Liste der Dienste. Angelegt sind die
 * Testdaten umgekehrt: „Ton / Video" vor „Mikrofone".
 */
describe('Ersatzgesuche eines Tages stehen alphabetisch', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 10)) // Montag der ersten Demo-Woche
  })
  afterEach(() => vi.useRealTimers())

  const woche = buildDemoWeeks()[0]!
  const MIK = `${woche.start}|mid|helper|mik|0`
  const TON = `${woche.start}|mid|helper|ton|0`
  // Wer schon einen Platz eines der beiden Dienste hat, bekäme dessen Gesuch nicht.
  const belegt = [...woche.mid.helpers.mik!, ...woche.mid.helpers.ton!].map((platz) => platz.name)
  const ich = DEMO_PERSONS.find(
    (p) => !belegt.includes(displayName(p)) && isQualified(p, serviceQualKey('mik')) && isQualified(p, serviceQualKey('ton')),
  )!
  // Die Absagen in der Folge der Testdaten — erst Ton, dann Mikrofone. Nicht
  // über `neuAbgeleitet`: Das wechselt die Sprache.
  const gesuche = (lang: AppState['lang']) =>
    aufgabenAbgeleitet(makeState({ personId: ich.id, lang, absences: [], confirmations: { [TON]: 'verhindert', [MIK]: 'verhindert' } }))
      .substituteReqs.map((r) => r.key)
      .filter((key) => key === MIK || key === TON)

  it('nach dem Namen in der Sprache des Lesers — nicht in der Folge des Anlegens', () => {
    expect(ich).toBeDefined()
    expect(DEMO_SERVICES.findIndex((s) => s.key === 'ton')).toBeLessThan(DEMO_SERVICES.findIndex((s) => s.key === 'mik'))
    expect(gesuche('de')).toEqual([MIK, TON]) // Mikrofone, Ton / Video
    expect(gesuche('en')).toEqual([TON, MIK]) // Audio / video, Microphones
  })
})

/**
 * **„Nein, danke" auf ein Ersatzgesuch** (1.11.2026). Bis dahin kannte das
 * Blatt beim Öffnen nur „Später" — und legte dasselbe Gesuch bei jedem Laden
 * wieder vor, bis zum Termin. Mit echten Wochen und einer echten Absage, damit
 * das Gesuch so entsteht wie im Betrieb.
 */
describe('„Nein, danke" auf ein Ersatzgesuch', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 10)) // Montag der ersten Demo-Woche
  })
  afterEach(() => vi.useRealTimers())

  const woche = buildDemoWeeks()[0]!
  const KEY = `${woche.start}|mid|helper|mik|0`
  const belegt = woche.mid.helpers.mik![0]!.name
  const springer = DEMO_PERSONS.filter((p) => displayName(p) !== belegt && isQualified(p, serviceQualKey('mik')))

  /**
   * Der Inhaber des Mikrofons hat abgesagt; `ich` könnte einspringen. Die
   * eigenen Zuteilungen sind zugesagt — so hängt das Blatt allein am Gesuch.
   */
  function abgesagt(ich: Person, over: Partial<AppState> = {}): AppState {
    const roh = neuAbgeleitet(makeState({ personId: ich.id, absences: [], confirmations: { [KEY]: 'verhindert' }, ...over }))
    const zugesagt = Object.fromEntries(roh.myTasks.map((a) => [a.id, 'bestätigt' as const]))
    return neuAbgeleitet({ ...roh, confirmations: { ...zugesagt, [KEY]: 'verhindert' } })
  }
  const gesuchIn = (s: AppState) => s.substituteReqs.find((r) => r.key === KEY)

  it('das Blatt fragt nicht mehr — unter „Freie Plätze" steht das Gesuch weiter', () => {
    const offen = reducer(abgesagt(springer[0]!), { type: 'login' })
    // Gegenprobe: Ohne Ablehnung liegt das Blatt beim Öffnen da.
    expect(gesuchIn(offen)?.abgelehnt).toBeUndefined()
    expect(offen.confirmOpen).toBe(true)

    const nein = reducer(offen, { type: 'gesuchAblehnen', key: KEY })
    expect(gesuchIn(nein)?.abgelehnt).toBe(true)
    // Es war das einzige: Das Blatt geht zu — und beim nächsten Öffnen bleibt es weg.
    expect(nein.confirmOpen).toBe(false)
    expect(reducer(nein, { type: 'login' }).confirmOpen).toBe(false)
    // Niemand erfährt davon: Plan und Zusagen bleiben, wie sie waren.
    expect(nein.weeks).toBe(offen.weeks)
    expect(nein.confirmations).toBe(offen.confirmations)
  })

  it('kommt mit dem Laden des Kontos — auf jedem Gerät — und geht mit dem Abmelden (1.11.2026)', () => {
    const nein = reducer(abgesagt(springer[0]!), { type: 'gesuchAblehnen', key: KEY })
    // Ein zweites Gerät desselben Kontos lädt die Antwort mit dem Bestand.
    const tablet = abgesagt(springer[0]!, { abgelehnteGesuche: nein.abgelehnteGesuche })
    expect(gesuchIn(tablet)?.abgelehnt).toBe(true)
    expect(reducer(tablet, { type: 'login' }).confirmOpen).toBe(false)
    // Abgemeldet gehört sie niemandem mehr; der nächste lädt seine eigenen.
    expect(reducer(nein, { type: 'logout' }).abgelehnteGesuche).toEqual([])
  })

  it('das Laden bringt die Antworten des Kontos — eine Momentaufnahme von davor ohne sie (1.11.2026)', () => {
    // Wie ein frischer Start am Tablet: Der Zustand kennt noch nichts, der Server schon.
    const nein = reducer(abgesagt(springer[0]!), { type: 'gesuchAblehnen', key: KEY })
    const roh = abgesagt(springer[0]!)
    const payload = { ...roh, notifications: [], empty: false, congregationId: 'c1', userId: 'u1' } as unknown as HydratePayload
    const geladen = reducer(roh, { type: 'hydrate', payload: { ...payload, abgelehnteGesuche: nein.abgelehnteGesuche } })
    expect(gesuchIn(geladen)?.abgelehnt).toBe(true)
    expect(geladen.confirmOpen).toBe(false)
    // Gegenprobe: ohne die Antworten liegt das Blatt beim Öffnen da …
    const ohneAntwort = reducer(roh, { type: 'hydrate', payload: { ...payload, abgelehnteGesuche: [] } })
    expect(ohneAntwort.confirmOpen).toBe(true)
    // … und aus einer Momentaufnahme von davor bleibt kein alter Stand stehen.
    const { abgelehnteGesuche: _a, ...alt } = { ...payload, abgelehnteGesuche: [] }
    expect(reducer(nein, { type: 'hydrate', payload: alt as HydratePayload }).abgelehnteGesuche).toEqual([])
  })

  it('ein zweites „Nein, danke" auf dasselbe Gesuch ändert nichts — es ginge sonst noch einmal hinaus', () => {
    const nein = reducer(abgesagt(springer[0]!), { type: 'gesuchAblehnen', key: KEY })
    expect(reducer(nein, { type: 'gesuchAblehnen', key: KEY })).toBe(nein)
  })

  it('zieht der Absagende zurück und sagt wieder ab, bleibt es abgelehnt — sagt ein anderer ab, fragt das Blatt neu', () => {
    const nein = reducer(abgesagt(springer[0]!), { type: 'gesuchAblehnen', key: KEY })
    // Er kann doch („Doch bestätigen"): Mit der Absage geht das Gesuch.
    const zurueck = neuAbgeleitet({ ...nein, confirmations: { ...nein.confirmations, [KEY]: 'bestätigt' } })
    expect(gesuchIn(zurueck)).toBeUndefined()
    // Und dann doch nicht: dasselbe Gesuch noch einmal — schon beantwortet.
    const wiederAbgesagt = neuAbgeleitet({ ...zurueck, confirmations: { ...zurueck.confirmations, [KEY]: 'verhindert' } })
    expect(gesuchIn(wiederAbgesagt)?.abgelehnt).toBe(true)
    expect(reducer(wiederAbgesagt, { type: 'login' }).confirmOpen).toBe(false)

    // Der Planer hat den Platz neu vergeben, und der Neue kann auch nicht.
    const neu = DEMO_PERSONS.find((p) => p.id !== springer[0]!.id && displayName(p) !== belegt)!
    const weeks = nein.weeks.map((w, i) =>
      i === 0 ? { ...w, mid: { ...w.mid, helpers: { ...w.mid.helpers, mik: [{ name: displayName(neu), pid: neu.id }, ...w.mid.helpers.mik!.slice(1)] } } } : w,
    )
    const neuesGesuch = neuAbgeleitet({ ...nein, weeks })
    expect(gesuchIn(neuesGesuch)?.declinedBy).toBe(displayName(neu))
    expect(gesuchIn(neuesGesuch)?.abgelehnt).toBeUndefined()
    expect(reducer(neuesGesuch, { type: 'login' }).confirmOpen).toBe(true)
  })

  it('ein Gesuch, das es nicht gibt: nichts geändert', () => {
    const s = abgesagt(springer[0]!)
    expect(reducer(s, { type: 'gesuchAblehnen', key: 'gibt-es-nicht' })).toBe(s)
  })
})

describe('Woche einrichten ohne geladene Woche', () => {
  it('Abweichung, Anlass, sein Termin und ein weiterer Termin ändern nichts, solange keine Woche da ist', () => {
    const s = makeState({ weeks: [], week: 0 })
    expect(reducer(s, { type: 'setAbweichung', tab: 'mid', patch: { time: '19:30' } })).toBe(s)
    expect(reducer(s, { type: 'setAnlass', art: null })).toBe(s)
    expect(reducer(s, { type: 'setAnlassTermin', patch: {} })).toBe(s)
    expect(reducer(s, { type: 'terminAdd' })).toBe(s)
  })

  it('eine verlegte Uhrzeit nimmt das Ende der Zusammenkunft mit', () => {
    const s = makeState()
    const zeit = s.congregation.times.mid.time
    const [h, m] = zeit.split(':')
    const spaeter = reducer(s, { type: 'setAbweichung', tab: 'mid', patch: { time: `${Number(h) + 1}:${m}` } })
    expect(spaeter.weeks[s.week]!.mid.end).not.toBe(s.weeks[s.week]!.mid.end)
    const zurueck = reducer(spaeter, { type: 'setAbweichung', tab: 'mid', patch: { time: '' } })
    expect(zurueck.weeks[s.week]!.mid.end).toBe(s.weeks[s.week]!.mid.end)
  })

  it('ein weiterer Termin lässt sich wieder entfernen — die übrigen bleiben', () => {
    const zwei = reducer(reducer(makeState(), { type: 'terminAdd' }), { type: 'terminAdd' })
    const [erster, zweiter] = zwei.weeks[0]!.termine!
    const einer = reducer(zwei, { type: 'terminRemove', id: erster!.id })
    expect(einer.weeks[0]!.termine).toEqual([zweiter])
  })
})

/**
 * **Nach dem Zuteilen in der Spalte gleich der nächste offene Platz** (T190):
 * Am Desktop teilt der Planer am Donnerstagabend Platz für Platz zu. Mit
 * `weiter` steht danach der nächste offene Platz derselben Zusammenkunft da,
 * statt dass die Spalte leer wird und man ihn im Plan suchen muss.
 */
describe('Zuteilen mit „weiter" (T190)', () => {
  /** Die Plätze der Zusammenkunft in der Reihenfolge des Plans — die Dienste alphabetisch, wie er sie zeigt. */
  const plaetze = (s: AppState) => [...allePlaetze(s.weeks[0]!.mid, diensteDerSprache(s.services, s.lang))]
  const leer = (s: AppState) => {
    const weeks = structuredClone(s.weeks)
    for (const platz of allePlaetze(weeks[0]!.mid, s.services)) if (platz.slot) platz.slot.name = ''
    return { ...s, weeks }
  }

  it('springt zum nächsten offenen Platz — nicht zu einem davor, nicht zum selben', () => {
    const s = leer(makeState())
    const erster = plaetze(s)[0]!
    const sel = auswahlFuer(erster, 0, 'mid')
    const nach = reducer({ ...s, slotSel: sel }, { type: 'assign', name: 'Anna Beispiel', pid: 'p1', weiter: true })
    const zweiter = auswahlFuer(plaetze(s)[1]!, 0, 'mid')
    expect(nach.slotSel).toEqual(zweiter)
  })

  it('ein offener Platz davor bleibt liegen — gesucht wird nach dem eben zugeteilten', () => {
    const s = leer(makeState())
    const sel = auswahlFuer(plaetze(s)[2]!, 0, 'mid')
    const nach = reducer({ ...s, slotSel: sel }, { type: 'assign', name: 'Anna Beispiel', pid: 'p1', weiter: true })
    expect(nach.slotSel).toEqual(auswahlFuer(plaetze(s)[3]!, 0, 'mid'))
  })

  it('besetzte Plätze dazwischen überspringt er', () => {
    const s0 = leer(makeState())
    const weeks = structuredClone(s0.weeks)
    const [, zweiter] = [...allePlaetze(weeks[0]!.mid, diensteDerSprache(s0.services, s0.lang))]
    zweiter!.slot!.name = 'Bernd Brand'
    const s = { ...s0, weeks }
    const sel = auswahlFuer(plaetze(s)[0]!, 0, 'mid')
    const nach = reducer({ ...s, slotSel: sel }, { type: 'assign', name: 'Anna Beispiel', pid: 'p1', weiter: true })
    expect(nach.slotSel).toEqual(auswahlFuer(plaetze(s)[2]!, 0, 'mid'))
  })

  it('Gegenprobe: ohne „weiter" schließt es wie bisher — so im Blatt am Handy', () => {
    const s = leer(makeState())
    const sel = auswahlFuer(plaetze(s)[0]!, 0, 'mid')
    expect(reducer({ ...s, slotSel: sel }, { type: 'assign', name: 'Anna Beispiel', pid: 'p1' }).slotSel).toBeNull()
  })

  it('Entfernen springt nicht — da wollte man nicht weiter', () => {
    const s = makeState()
    const sel = firstPartSlot(s.weeks[0]!, 'mid')
    expect(reducer({ ...s, slotSel: sel }, { type: 'assign', name: '', weiter: true }).slotSel).toBeNull()
  })

  it('nach dem letzten Platz des Plans schließt es — kein Sprung zurück an den Anfang', () => {
    const s = leer(makeState()) // vorn ist alles offen
    const letzter = plaetze(s).at(-1)!
    const sel = auswahlFuer(letzter, 0, 'mid')
    expect(reducer({ ...s, slotSel: sel }, { type: 'assign', name: 'Anna Beispiel', pid: 'p1', weiter: true }).slotSel).toBeNull()
  })
})

describe('Index außerhalb des Fensters', () => {
  const WEIT_DRAUSSEN = 99

  it('assign auf eine Woche, die es nicht gibt, stürzt nicht ab', () => {
    const s = makeState({
      slotSel: { ...firstPartSlot(buildDemoWeeks()[0]!, 'mid'), wi: WEIT_DRAUSSEN },
    })
    let next: AppState | undefined
    expect(() => {
      next = reducer(s, { type: 'assign', name: 'Anna Beispiel', pid: 'p1' })
    }).not.toThrow()
    // Zugeteilt wird nichts (assignSlot findet die Woche nicht) — und es
    // entsteht auch keine Mitteilung mehr, in der ein leerer Trenner stünde
    // (die war der ursprüngliche Anlass dieser Probe, siehe T42/T99).
    expect(next!.weeks).toBe(s.weeks)
    expect(next!.notifs).toBe(s.notifs)
  })

  it('takeSubstitute auf eine Woche, die es nicht gibt, stürzt nicht ab', () => {
    const me = person('Simon Krüger')
    const s = makeState({ dataStatus: 'ready', personId: me.id })
    expect(() =>
      reducer(s, { type: 'takeSubstitute', key: `${WEIT_DRAUSSEN}|mid|svc|ordner|0` }),
    ).not.toThrow()
  })

  it('lacMove auf einen Abschnitt, den es nicht gibt, stürzt nicht ab', () => {
    const s = makeState()
    let next: AppState | undefined
    expect(() => {
      next = reducer(s, { type: 'lacMove', si: WEIT_DRAUSSEN, ii: 0, dir: 1 })
    }).not.toThrow()
    expect(next!).toBe(s) // kein Tausch möglich → Zustand unverändert
  })

  it('lacAdd auf einen Abschnitt, den es nicht gibt, stürzt nicht ab', () => {
    const s = makeState()
    expect(() => reducer(s, { type: 'lacAdd', si: WEIT_DRAUSSEN, title: 'Neu' })).not.toThrow()
  })

  it('autoAssign ohne geladene Wochen gibt den Zustand zurück', () => {
    const s = makeState({ weeks: [] })
    expect(reducer(s, { type: 'autoAssign', scope: 'all' })).toBe(s)
  })
})

/**
 * **Die Meldungen des Reducers sprechen die Sprache des Nutzers.**
 *
 * Der Reducer ist die einzige Stelle außerhalb der Bausteine, die selbst Text
 * erzeugt: „Person angelegt", „12 Zuteilungen vergeben", „Bestätigt". Er hat
 * keinen `useT`-Hook, sondern greift über `dict(state.lang)` — eine zweite
 * Zuleitung zum selben Wörterbuch, und eine, die niemand gemessen hat: Alle
 * Toast-Prüfungen oben verlangen nur `toBeTruthy()`, und der Zustand ist überall
 * deutsch.
 *
 * Damit wäre `dict(DE)` statt `dict(state.lang)` durch keinen Test gefallen —
 * und jede Meldung stünde in jeder anderen Sprache deutsch da.
 */
describe('Toasts in der Sprache des Nutzers', () => {
  /** Ein besetzter Platz der Demo-Woche — als hätte ihn „Automatisch" gesetzt. */
  const besetzt = (() => {
    const s = makeState()
    const woche = s.weeks[0]!
    const platz = [...allePlaetze(woche.mid, s.services)].find((p) => p.slot?.name && !isGuestRole(p.slot.rolle))
    if (!platz?.slot) throw new Error('Testaufbau: kein besetzter Platz')
    const { name, pid } = platz.slot
    return { key: platzKey(platz, woche.start, 'mid'), name, ...(pid ? { pid } : {}) }
  })()
  /** Aktionen, die eine Meldung erzeugen — je eine je Bauart. */
  const AKTIONEN: Array<[string, AppAction, Partial<AppState>?]> = [
    ['Person angelegt', { type: 'addPerson', person: { id: 'pX', fn: 'Neu', ln: 'Person', role: 'verkuendiger', priv: {} as Person['priv'], grp: null } }],
    ['Abwesenheit angelegt', { type: 'addAbsence', absence: { id: 'aX', personId: 'p1', userId: 'u1', from: '2026-09-01', to: '2026-09-05', reason: '' } }],
    ['Gruppe angelegt', { type: 'addGroup', group: { id: 'gX', name: 'Gruppe 9', overseerId: null, assistantId: null } }],
    ['Dienst angelegt', { type: 'addService', service: { key: 'svcX', name: 'Neuer Dienst', count: 1 } }],
    ['automatisch zugeteilt', { type: 'autoAssign', scope: 'all' }],
    ['zurückgenommen', { type: 'autoZurueck', gesetzt: [besetzt] }],
  ]

  it.each(AKTIONEN)('%s: ukrainisch statt deutsch', async (name, action, over) => {
    const { loadOverlay } = await import('../i18n/ui')
    await loadOverlay('uk')
    const deutsch = reducer(makeState({ lang: 'de', ...over }), action).toast?.text ?? ''
    const ukrainisch = reducer(makeState({ lang: 'uk', ...over }), action).toast?.text ?? ''
    expect(deutsch, `${name}: gar keine Meldung`).toBeTruthy()
    expect(ukrainisch, `${name}: gar keine Meldung`).toBeTruthy()
    expect(ukrainisch, `${name}: blieb deutsch`).not.toBe(deutsch)
  })

  it('eine Meldung mit Zahl behält ihre Zahl', () => {
    // `fill()` setzt `{n}` ein — in jeder Sprache dieselbe Zahl, nur an
    // womöglich anderer Stelle im Satz.
    const de = reducer(makeState({ lang: 'de' }), { type: 'autoAssign', scope: 'all' })
    const uk = reducer(makeState({ lang: 'uk' }), { type: 'autoAssign', scope: 'all' })
    const zahl = (s: string) => (s.match(/\d+/) ?? [''])[0]
    expect(zahl(de.toast!.text)).toBeTruthy()
    expect(zahl(uk.toast!.text)).toBe(zahl(de.toast!.text))
  })

  it('kein Platzhalter bleibt ungefüllt stehen', () => {
    // Ein vergessenes `fill()` zeigt sich als „{n}" im Text — sichtbar, aber
    // nur, wenn jemand hinsieht.
    for (const [name, action, over] of AKTIONEN) {
      const text = reducer(makeState({ lang: 'uk', ...over }), action).toast?.text ?? ''
      expect(text, `${name}: ${text}`).not.toMatch(/\{\w+\}/)
    }
  })
})

/**
 * **Was eine Aktion nicht meint, bleibt dasselbe Objekt** (31.10.2026). Die
 * Gegenproben zu „die gemeinte Zeile ändert sich": Eine Vormerkung, ein
 * Trolley-Termin, ein Konto oder ein Trolley, der nicht gemeint ist, behält
 * seinen Inhalt — und seine Referenz, an der `persist.ts` abliest, was zu
 * schreiben ist.
 */
describe('Was eine Aktion nicht meint, bleibt dasselbe', () => {
  it('removePerson: die Vormerkung und der Trolley-Termin anderer bleiben, wie sie sind', () => {
    // Die Gegenstücke: „mit einer Person geht nur ihre Id" (vortragsplan-reducer)
    // und „als Partner fehlt sie nur" (t120-ablauf).
    const vortrag = { id: 'v1', woche: '2026-10-12', redner: 'Bernd Beispiel', versammlung: '', eigener: true, pid: 'p2', thema: 'Demothema 1', lied: '' }
    const termin = { id: 'r1', trolleyId: 'tr1', datum: '2026-09-19', von: '09:00', bis: '11:00', pid: 'p2', partner: 'p3', gemeinsam: true }
    const s = makeState({ vortraege: [vortrag], trolleyTermine: [termin] })
    const next = reducer(s, { type: 'removePerson', id: 'p1' })
    expect(next.vortraege).toEqual([vortrag])
    expect(next.vortraege[0]).toBe(vortrag)
    expect(next.trolleyTermine[0]).toBe(termin)
  })

  it('updateMember ändert nur dieses Konto', () => {
    const anderes = { userId: 'u2', email: 'u2@x', personId: 'p2', admin: false, zuteiler: false }
    const s = makeState({ members: [{ userId: 'u1', email: 'u1@x', personId: null, admin: false, zuteiler: false }, anderes] })
    const next = reducer(s, { type: 'updateMember', userId: 'u1', patch: { zuteiler: true } })
    expect(next.members.map((m) => [m.userId, m.zuteiler])).toEqual([['u1', true], ['u2', false]])
    expect(next.members[1]).toBe(anderes)
  })

  it('trolleyAendern ändert nur diesen Trolley', () => {
    const erster = { id: 'tr1', name: 'Trolley 1', ort: 'Saal', hinweis: '' }
    const zweiter = { id: 'tr2', name: 'Trolley 2', ort: 'Depot', hinweis: '' }
    const next = reducer(makeState({ trolleys: [erster, zweiter] }), { type: 'trolleyAendern', id: 'tr1', patch: { ort: 'Bühne' } })
    expect(next.trolleys).toEqual([{ ...erster, ort: 'Bühne' }, zweiter])
    expect(next.trolleys[1]).toBe(zweiter)
  })
})

describe('„Rückgängig" nach dem Entfernen eines Treffpunkts', () => {
  // Die Uhr steht vor der Testwoche: Für Gewesenes gelten eigene Regeln.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  afterEach(() => vi.useRealTimers())
  const zurueck = (s: AppState): AppState => reducer(s, s.toast!.handlung!.aktion)

  it('legt den Grundplan-Treffpunkt wie vorher in die Woche und nimmt die Ausnahme aus der Regel', () => {
    const s = makeState()
    const vorher = s.fsWeeks[0]!.find((i) => i.id === 'r1')!
    const weg = reducer(s, { type: 'fsInstRemove', wi: 0, id: 'r1' })
    expect(weg.toast?.handlung).toBeDefined()
    const wieder = zurueck(weg)
    expect(wieder.fsWeeks[0]!.find((i) => i.id === 'r1')).toEqual(vorher)
    expect(wieder.fsRules.find((r) => r.id === 'r1')!.aus ?? []).toEqual([])
  })

  it('bringt auch einen von Hand angelegten zurück — zweimal getippt steht er trotzdem nur einmal da', () => {
    const s = makeState({ week: 1 })
    const inst = { id: 'xManual', ruleId: null, grp: null, wd: 4, time: '18:00', place: 'Ort', leader: 'Gast', lext: true, manual: true }
    const weg = reducer(reducer(s, { type: 'fsInstAdd', inst }), { type: 'fsInstRemove', wi: 1, id: 'xManual' })
    const wieder = zurueck(weg)
    expect(wieder.fsWeeks[1]!.filter((i) => i.id === 'xManual')).toEqual([inst])
    const nochmal = reducer(wieder, weg.toast!.handlung!.aktion)
    expect(nochmal.fsWeeks).toBe(wieder.fsWeeks)
  })

  it('täuscht weder Zusage noch Benachrichtigung vor — der Leiter gilt als neu eingeteilt', () => {
    const basis = makeState()
    const inst = basis.fsWeeks[0]!.find((i) => i.id === 'r1')!
    const key = fsTaskKey(basis.weeks[0]!.start, 'r1')
    const s = makeState({
      confirmations: { [key]: 'bestätigt' },
      sentLog: { [sentKey(key, inst.leader)]: '2026-09-01T10:00:00.000Z' } as AppState['sentLog'],
    })
    const wieder = zurueck(reducer(s, { type: 'fsInstRemove', wi: 0, id: 'r1' }))
    expect(wieder.fsWeeks[0]!.find((i) => i.id === 'r1')?.leader).toBe(inst.leader)
    expect(wieder.confirmations[key]).toBeUndefined()
    expect(Object.keys(wieder.sentLog)).toEqual([])
  })

  it('ist die Regel inzwischen gelöscht, bleibt alles, wie es ist', () => {
    const weg = reducer(makeState(), { type: 'fsInstRemove', wi: 0, id: 'r1' })
    const ohne = reducer(weg, { type: 'fsRuleRemove', id: 'r1' })
    expect(reducer(ohne, weg.toast!.handlung!.aktion)).toBe(ohne)
  })
})

describe('„Meine Aufgaben" erst nach „Plan senden"', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 10)) // Montag der ersten Demo-Woche
  })
  afterEach(() => vi.useRealTimers())

  const ich = person('Simon Krüger')
  /** Ein Stand, in dem jeder Platz der Zusätzlichen Klasse und jeder Treffpunkt Simon gehört. */
  const stand = (over: Partial<AppState> = {}): AppState => {
    const weeks = buildDemoWeeks()
    const mitte = weeks[0]!.mid
    mitte.auxRatgeber = { name: displayName(ich), pid: ich.id, rolle: 'Ratgeber' }
    const punkt = mitte.sections[1]!.items[0] as PartItem
    punkt.aux = [{ name: displayName(ich), pid: ich.id }]
    const fsWeeks = buildDemoFsWeeks()
    fsWeeks[0] = fsWeeks[0]!.map((inst) => ({ ...inst, leader: displayName(ich), lpid: ich.id, lext: false }))
    return makeState({ dataStatus: 'ready', personId: ich.id, weeks, fsWeeks, myTasks: [], sentLog: {}, ...over })
  }
  const ids = (s: AppState): string[] => neuAbgeleitet(s).myTasks.map((task) => task.id)
  /** Alles, was Simon hat — so, wie es nach dem Senden dasteht. */
  const gesendet = (): AppState => stand({ sentLog: allesGesendet(stand()) })

  it('der Planer hat eingeteilt, aber nicht gesendet: nichts zu bestätigen, kein Blatt', () => {
    const s = neuAbgeleitet(stand({ confirmOpen: true }))
    expect(s.myTasks).toEqual([])
    expect(s.confirmOpen).toBe(false)
    // Im Programm steht der Name trotzdem.
    expect(s.weeks[0]!.mid.auxRatgeber!.name).toBe(displayName(ich))
  })

  it('nach dem Senden stehen Programm, Dienste, Zusätzliche Klasse, Ratgeber und Treffpunkte da', () => {
    const liste = ids(gesendet())
    const woche = stand().weeks[0]!.start
    for (const teil of [`${woche}|mid|ratgeber`, `${woche}|mid|aux|`, `${woche}|mid|part|`, `fs|${woche}|`]) {
      expect(liste.some((id) => id.startsWith(teil)), teil).toBe(true)
    }
    expect(liste.some((id) => id.includes('|helper|'))).toBe(true)
  })

  it('gesendet war der Platz an jemand anderen — wer ihn jetzt hat, weiß noch nichts', () => {
    const platz = ids(gesendet())[0]!
    expect(ids(stand({ sentLog: { [sentKey(platz, 'Markus Ernst')]: '2026-09-06T18:00:00.000Z' } }))).toEqual([])
    expect(ids(stand({ sentLog: { [sentKey(platz, displayName(ich))]: '2026-09-06T18:00:00.000Z' } }))).toEqual([platz])
  })

  it.each(['bestätigt', 'verhindert'] as const)('was schon beantwortet ist (%s), steht auch ohne Tagebuch da', (status) => {
    const [platz] = ids(gesendet())
    expect(ids(stand({ confirmations: { [platz!]: status } }))).toEqual([platz])
  })

  it('wer sich umbenennt, behält seine gesendeten Aufgaben', () => {
    const vorher = neuAbgeleitet(gesendet())
    const nachher = reducer(vorher, { type: 'updatePerson', id: ich.id, patch: { ln: 'Krüger-Beispiel' } })
    expect(nachher.myTasks.map((task) => task.id)).toEqual(vorher.myTasks.map((task) => task.id))
  })

  it('„Alle bestätigen" sagt nur zu, was mitgeteilt ist', () => {
    const [platz] = ids(gesendet())
    const einer = neuAbgeleitet(stand({ sentLog: { [sentKey(platz!, displayName(ich))]: '2026-09-06T18:00:00.000Z' } }))
    expect(Object.keys(reducer(einer, { type: 'confirmAll' }).confirmations)).toEqual([platz])
  })

  it('wer einen abgesagten Dienst übernimmt, hat ihn sofort — ohne „Plan senden"', () => {
    const s = makeState({ dataStatus: 'ready', personId: ich.id, myTasks: [], sentLog: {} })
    const key = helferKey(s.weeks[1]!.start, 'mid', 'mik', 1)
    const next = reducer({ ...s, confirmations: { [key]: 'verhindert' } }, { type: 'takeSubstitute', key })
    expect(next.myTasks.map((task) => task.id)).toContain(key)
    // Eine Verlegung lässt die Zusage verfallen — der Dienst bleibt da und fragt neu.
    const verlegt = neuAbgeleitet({ ...next, confirmations: {} })
    expect(verlegt.myTasks.find((task) => task.id === key)?.status).toBe('offen')
  })

  it('ebenso, wer einen freien Platz nimmt', () => {
    const s = makeState({ dataStatus: 'ready', personId: ich.id, myTasks: [], sentLog: {} })
    const key = helferKey(s.weeks[1]!.start, 'mid', 'mik', 1)
    const angebot = { key, title: '', rolle: 'Mikrofone', date: '', at: null, schonHeute: [] }
    const next = reducer({ ...s, offenePlaetze: [angebot] }, { type: 'platzUebernehmen', key })
    expect(neuAbgeleitet({ ...next, confirmations: {} }).myTasks.map((task) => task.id)).toContain(key)
  })
})
