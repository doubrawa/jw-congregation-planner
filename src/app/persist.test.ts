import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ausstehendesSchreiben, persist } from './persist'
import { schreibenAbwarten } from '../lib/schreiben-unterwegs'
import type { AppAction, AppState } from './context'
import {
  buildDemoFsWeeks,
  buildDemoWeeks,
  DEMO_FS_RULES,
  DEMO_GROUPS,
  DEMO_PERSONS,
  DEMO_SERVICES,
} from '../../tests/testdaten/testdaten'
import { demoZustand } from '../../tests/testdaten/demo-start'
import { syncAuxSlots } from '../data/aux-class'
import { fsGruppeEntfernen, fsTaskKey, neueRegel } from '../data/fs'
import { emptyQualifications } from '../data/helpers'
import { sentKey } from '../data/planung/schluessel'
import type { FsInstance, MyTask, Person, Trolley, TrolleyTermin, Week } from '../data/types'

// Supabase truthy (Guard soll durchlassen) — kein echter Client/Netz.
vi.mock('../lib/supabase', () => ({ supabase: {} }))

/*
 * Persistenz-Schicht mocken: Wir prüfen NUR, welche Schreibfunktion mit welchen
 * Argumenten je Aktion aufgerufen wird (kein echtes Supabase).
 *
 * Der echte Modulinhalt bleibt darunter liegen (`importActual`): Überschrieben
 * wird nur, was schreibt, alles Übrige eines Moduls bleibt echt. Die **reinen**
 * Helfer des Reducers — `renameInWeeks` etwa, das er beim Umbenennen einer
 * Person braucht — liegen in `data/` (`data/namensbindung.ts`) und sind gar
 * nicht gemockt: Der Vorher/Nachher-Stand, den die Entzugs-Prüfung unten sieht,
 * ist echt, nicht von Hand nachgebaut.
 *
 * **Jede** Funktion, die `persist` aufruft, ist darunter überschrieben — die
 * Liste unten deckt sich mit der Importliste in persist.ts. Bliebe eine übrig,
 * liefe sie gegen den leeren Supabase-Stub und flöge.
 */
vi.mock('../lib/daten/konto', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/konto')>()),
  deleteAnmeldeLink: vi.fn(),
  deleteMemberRow: vi.fn(),
  saveMemberRow: vi.fn(),
}))
vi.mock('../lib/daten/mitteilungen', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/mitteilungen')>()),
  deleteNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationsRead: vi.fn(),
  notifyPlanners: vi.fn(),
}))
vi.mock('../lib/daten/personen', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/personen')>()),
  deleteAbsenceRow: vi.fn(),
  deleteHouseholdRow: vi.fn(),
  deletePersonRow: vi.fn(),
  saveAbsence: vi.fn(),
  saveFamily: vi.fn(),
  savePerson: vi.fn(),
  savePersonGroup: vi.fn(),
  saveNichtZusammen: vi.fn(),
  savePlanerNotiz: vi.fn(),
  saveWannRegel: vi.fn(),
}))
vi.mock('../lib/daten/plaene', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/plaene')>()),
  savePlaene: vi.fn(),
  savePlanEintraege: vi.fn(),
}))
vi.mock('../lib/daten/predigtdienst', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/predigtdienst')>()),
  saveFsRules: vi.fn(),
  saveGruppenbesuche: vi.fn(),
  saveTrolleys: vi.fn(),
}))
vi.mock('../lib/daten/versammlung', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/versammlung')>()),
  deleteGroupRow: vi.fn(),
  deleteServiceRow: vi.fn(),
  saveCongregationInfo: vi.fn(),
  saveGroupRow: vi.fn(),
  saveService: vi.fn(),
  saveSettings: vi.fn(),
}))
vi.mock('../lib/daten/versand', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/versand')>()),
  persoenlichBescheid: vi.fn(),
  nachrichtVermerken: vi.fn(),
  sendPlanEntzug: vi.fn(),
}))
/** Das Schreiben der Wochen, mit den verfallenen Zusagen als Liste — die echte Funktion fragt sie beim Losgehen, hier ist das sofort. */
const { saveWeek, saveFsWeek } = vi.hoisted(() => ({
  saveWeek: vi.fn<(cong: string, week: Week, verfallen: readonly string[]) => Promise<boolean>>(),
  saveFsWeek: vi.fn<(cong: string, woche: string, insts: FsInstance[], verfallen: readonly string[]) => Promise<boolean>>(),
}))
vi.mock('../lib/daten/wochen', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/wochen')>()),
  saveVortraege: vi.fn(),
  saveAnlaesse: vi.fn(),
  saveAnwesenheit: vi.fn(),
  saveFsWeek: vi.fn((cong: string, woche: string, insts: FsInstance[], verfallen: () => readonly string[]) =>
    saveFsWeek(cong, woche, insts, verfallen()),
  ),
  saveWeek: vi.fn((cong: string, week: Week, verfallen: () => readonly string[]) => saveWeek(cong, week, verfallen())),
}))
vi.mock('../lib/daten/zusagen', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/zusagen')>()),
  absageMelden: vi.fn(),
  deleteConfirmationRows: vi.fn(),
  saveConfirmation: vi.fn(),
  substituteSeek: vi.fn(),
  substituteTake: vi.fn(),
  substituteWithdraw: vi.fn(),
  gesuchAblehnen: vi.fn(),
  platzFuellen: vi.fn(),
  zusageZuruecknehmen: vi.fn(),
}))

import { deleteAnmeldeLink, deleteMemberRow, saveMemberRow } from '../lib/daten/konto'
import {
  deleteNotifications,
  markNotificationRead,
  markNotificationsRead,
  notifyPlanners,
} from '../lib/daten/mitteilungen'
import {
  deleteAbsenceRow,
  deleteHouseholdRow,
  deletePersonRow,
  saveAbsence,
  saveFamily,
  saveNichtZusammen,
  savePerson,
  savePersonGroup,
  savePlanerNotiz,
  saveWannRegel,
} from '../lib/daten/personen'
import { savePlaene, savePlanEintraege } from '../lib/daten/plaene'
import { saveFsRules, saveGruppenbesuche, saveTrolleys } from '../lib/daten/predigtdienst'
import {
  deleteGroupRow,
  deleteServiceRow,
  saveCongregationInfo,
  saveGroupRow,
  saveService,
  saveSettings,
} from '../lib/daten/versammlung'
import { nachrichtVermerken, persoenlichBescheid, sendPlanEntzug } from '../lib/daten/versand'
import { saveAnlaesse, saveAnwesenheit, saveVortraege } from '../lib/daten/wochen'
import {
  absageMelden,
  deleteConfirmationRows,
  gesuchAblehnen,
  saveConfirmation,
  substituteSeek,
  substituteWithdraw,
  zusageZuruecknehmen,
} from '../lib/daten/zusagen'
import { reducerFaelle, setztFeld } from './quelltext-proben'
import { renameInWeeks } from '../data/namensbindung'
import { KEINE_EINSCHRAENKUNGEN } from '../data/einschraenkungen'
import { STANDARD_ZEITEN } from '../data/vorgaben'
import { reducer } from './reducer'
import { vortragSetzen } from '../data/vortragsplan'

function st(over: Partial<AppState> = {}): AppState {
  return {
    congregationId: 'c1',
    userId: 'u1',
    // Ein Admin. Der Planer schreibt Wochen genauso unmittelbar (eigener Fall unten).
    admin: true,
    zuteiler: false,
    personId: 'p9',
    week: 0,
    tab: 'mid',
    weeks: buildDemoWeeks(),
    fsWeeks: buildDemoFsWeeks(),
    fsRules: [...DEMO_FS_RULES],
    services: [...DEMO_SERVICES],
    persons: [...DEMO_PERSONS],
    groups: [],
    members: [],
    anmeldeLinks: [],
    notifs: [],
    absences: [],
    slotSel: null,
    selectedPersonId: null,
    congregation: { name: 'K', hall: 'H', times: STANDARD_ZEITEN },
    // Ohne Bestätigungen kann nichts entzogen werden — die Prüfung auf
    // zurückgezogene Zusagen (T99) liest sie bei jeder Wochen-Änderung.
    confirmations: {},
    sentLog: {},
    reminders: { first: 7, last: 1, repeat: false },
    congLang: 'de',
    progLangs: [],
    plaene: [],
    planEintraege: [],
    planerNotizen: {},
    einschraenkungen: KEINE_EINSCHRAENKUNGEN,
    ...over,
  } as unknown as AppState
}

beforeEach(() => {
  // `persist` behält über seine Aufrufe hinweg, was noch hinausgehen soll —
  // auch die Zusagen eines gescheiterten Schreibens. Jedes Beispiel beginnt
  // wie nach dem Laden ohne sie.
  const leer = st()
  persist(leer, leer, { type: 'hydrate', payload: {} } as unknown as AppAction)
  vi.clearAllMocks()
  vi.useFakeTimers()
  // Die Wochen gelingen — erst danach geht hinaus, was an ihnen hängt (16.10.2026).
  vi.mocked(saveWeek).mockResolvedValue(true)
  vi.mocked(saveFsWeek).mockResolvedValue(true)
})

/**
 * Bis das Schreiben einer Woche geantwortet hat: Erst dann löscht `persist`
 * verfallene Zusagen und meldet Entzüge (`nachDemSchreiben`).
 */
async function geschrieben(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}
afterEach(() => {
  vi.runOnlyPendingTimers() // ausstehende Debounce-Writes leeren (Singleton-Writer)
  vi.useRealTimers()
})

describe('Guard', () => {
  it('ohne congregationId/userId wird nichts geschrieben', () => {
    persist(st({ congregationId: null }), st({ congregationId: null }), { type: 'markAllRead' })
    persist(st({ userId: null }), st({ userId: null }), { type: 'markAllRead' })
    expect(markNotificationsRead).not.toHaveBeenCalled()
  })

  it('im Offline-Stand (staleAt) wird nichts geschrieben', () => {
    // Zweite Absicherung hinter readonly.ts: auf veraltetem Stand darf keine
    // Schreibfunktion laufen, egal über welchen Pfad die Aktion kam.
    persist(st({ staleAt: 1_700_000_000_000 }), st({ staleAt: 1_700_000_000_000 }), { type: 'markAllRead' })
    const prev = st({ staleAt: 1, slotSel: { kind: 'part', wi: 0, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' } })
    persist(prev, st({ staleAt: 1 }), { type: 'assign', name: 'A' })
    expect(markNotificationsRead).not.toHaveBeenCalled()
    expect(saveWeek).not.toHaveBeenCalled()
  })
})

describe('Zuteilen', () => {
  // Welche Zusage mit einer Zuteilung verfällt, entscheidet der Reducer —
  // `persist` liest nur ab, was im neuen Zustand fehlt (`verfalleneZusagen`).
  const VERFALLEN = '2026-09-07|mid|part|dw3|0'

  /*
   * **Die verfallene Zusage geht mit der Woche hinaus — in einer Transaktion**
   * (`woche_speichern`). Folgte ihr Löschen als zweiter Aufruf und ginge der
   * verloren (App geschlossen, Netz weg), erbte der Neue die Zusage des Alten.
   */
  it('assign (Programmpunkt) → saveWeek, und die verfallene Zusage geht mit', async () => {
    const prev = st({
      slotSel: { kind: 'part', wi: 0, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' },
      confirmations: { [VERFALLEN]: 'bestätigt' },
    })
    const next = st()
    persist(prev, next, { type: 'assign', name: 'A' })
    expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks[0], [VERFALLEN])
    await geschrieben()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  /*
   * **Erst geschrieben, dann gelöscht und gemeldet** (16.10.2026). Bis dahin
   * gingen Löschen und Entzug im selben Augenblick hinaus wie die Woche. Traf
   * sie einen Konflikt, lud die App nach, und der Platz gehörte wieder dem
   * Alten — nur war seine Zusage gelöscht, und er hatte „zurückgezogen"
   * bekommen.
   */
  it('scheitert das Schreiben der Woche, bleibt die Zusage stehen und niemand erfährt einen Entzug', async () => {
    vi.mocked(saveWeek).mockResolvedValue(false)
    const prev = st({
      slotSel: { kind: 'part', wi: 0, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' },
      confirmations: { [VERFALLEN]: 'bestätigt' },
    })
    persist(prev, st(), { type: 'assign', name: 'A' })
    await geschrieben()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  it('scheitert das Schreiben der Woche, geht die verfallene Zusage mit ihrem nächsten Schreiben', async () => {
    // Das Netz war kurz weg. Ginge das nächste Schreiben derselben Woche ohne
    // sie, stünde der Neue in der Datenbank — mit der Zusage des Alten.
    vi.mocked(saveWeek).mockResolvedValueOnce(false)
    const sel = { kind: 'part', wi: 0, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' } as const
    const weeks = buildDemoWeeks()
    const erste = [{ ...weeks[0]! }, ...weeks.slice(1)]
    persist(st({ weeks, slotSel: sel, confirmations: { [VERFALLEN]: 'bestätigt' } }), st({ weeks: erste }), { type: 'assign', name: 'A' })
    expect(vi.mocked(saveWeek).mock.calls[0]?.[2]).toEqual([VERFALLEN])
    await geschrieben()
    const zweite = [{ ...erste[0]! }, ...erste.slice(1)]
    persist(st({ weeks: erste, slotSel: sel }), st({ weeks: zweite }), { type: 'assign', name: 'B' })
    expect(saveWeek).toHaveBeenCalledTimes(2)
    expect(vi.mocked(saveWeek).mock.calls[1]?.[2]).toEqual([VERFALLEN])
    // Gelungen: Danach geht sie nicht noch einmal mit.
    await geschrieben()
    persist(st({ weeks: zweite, slotSel: sel }), st({ weeks: [{ ...zweite[0]! }, ...zweite.slice(1)] }), { type: 'assign', name: 'C' })
    expect(vi.mocked(saveWeek).mock.calls[2]?.[2]).toEqual([])
  })

  it('das Löschen folgt dem Schreiben nicht mehr als eigener Aufruf — auch nicht nach der Antwort', async () => {
    // Je geschriebener Woche eine Antwort, die noch aussteht.
    const antworten: Array<(ok: boolean) => void> = []
    vi.mocked(saveWeek).mockImplementation(() => new Promise((weiter) => void antworten.push(weiter)))
    const prev = st({
      slotSel: { kind: 'part', wi: 0, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' },
      confirmations: { [VERFALLEN]: 'bestätigt' },
    })
    persist(prev, st(), { type: 'assign', name: 'A' })
    expect(vi.mocked(saveWeek).mock.calls[0]?.[2]).toEqual([VERFALLEN])
    for (const antworte of antworten) antworte(true)
    await geschrieben()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('zwei Änderungen derselben Woche vor dem Schreiben: Beide verfallenen Zusagen gehen mit dem einen Schreiben', () => {
    // Gebündelt (`setAbweichung` kommt je Tastenanschlag) schreibt der Bündler
    // die Woche erst nach kurzer Ruhe — und nimmt dann mit, was bis dahin verfiel.
    const zweite = '2026-09-07|mid|part|dw3|1'
    const weeks = buildDemoWeeks()
    const geaendert = [{ ...weeks[0]! }, ...weeks.slice(1)]
    const aktion = { type: 'setAbweichung', wi: 0, tab: 'mid', patch: {} } as unknown as AppAction
    persist(st({ weeks, confirmations: { [VERFALLEN]: 'bestätigt' } }), st({ weeks: geaendert }), aktion)
    persist(st({ weeks: geaendert, confirmations: { [zweite]: 'bestätigt' } }), st({ weeks: [{ ...geaendert[0]! }, ...weeks.slice(1)] }), aktion)
    expect(saveWeek).not.toHaveBeenCalled()
    vi.advanceTimersByTime(600)
    expect(saveWeek).toHaveBeenCalledTimes(1)
    expect([...(vi.mocked(saveWeek).mock.calls[0]?.[2] ?? [])].sort()).toEqual([VERFALLEN, zweite].sort())
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('assign (Treffpunkt-Leiter) → saveFsWeek statt saveWeek', () => {
    // Geteilte Wochen: Der Reducer gibt unberührte Wochen **identisch** zurück,
    // und genau daran liest `persist` ab, was zu schreiben ist. Zwei frisch
    // gebaute Bestände wären nirgends gleich — das gäbe es im Betrieb nicht.
    const weeks = buildDemoWeeks()
    const prev = st({ weeks, slotSel: { kind: 'fs', wi: 0, instId: 'x', label: '', priv: null, groups: false } })
    const next = st({ weeks })
    persist(prev, next, { type: 'assign', name: 'A' })
    expect(saveFsWeek).toHaveBeenCalledWith('c1', next.weeks[0]?.start, next.fsWeeks[0], [])
    expect(saveWeek).not.toHaveBeenCalled()
  })

  it('autoAssign → saveWeek, und die verfallenen Zusagen gehen mit', async () => {
    const prev = st({ confirmations: { [VERFALLEN]: 'bestätigt' } })
    const next = st()
    persist(prev, next, { type: 'autoAssign' })
    expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks[0], [VERFALLEN])
    await geschrieben()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  /*
   * **Der Planer schreibt seine Wochen wie der Admin** (15.10.2026, „Alles
   * Planen"): unmittelbar in die Tabelle (RLS `weeks_write` mit
   * `darf_zuteilen`). Bis dahin ging seine Woche über die Edge Function
   * `zuteilen`, die nur Zuteilungen durchließ.
   */
  it('beim Planer geht dieselbe Woche unmittelbar hinaus, die Zusagen räumt er selbst ab', async () => {
    const prev = st({ admin: false, zuteiler: true, confirmations: { [VERFALLEN]: 'bestätigt' } })
    const next = st({ admin: false, zuteiler: true })
    persist(prev, next, { type: 'autoAssign' })
    // Zusagen löschen darf der Planer selbst (RLS `confirmations_delete_planner`
    // gilt auch in `woche_speichern`).
    expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks[0], [VERFALLEN])
  })

  it('hydrate löscht nichts — ein frischer Bestand ist kein Entzug', () => {
    const prev = st({ confirmations: { [VERFALLEN]: 'bestätigt' } })
    persist(prev, st(), { type: 'hydrate', payload: {} as never })
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('„Rückgängig" nach Automatisch schreibt nur bei geänderten Wochen', () => {
    const shared = buildDemoWeeks()
    const aktion = { type: 'autoZurueck', gesetzt: [{ key: 'k', name: 'N' }] } as const
    persist(st({ weeks: shared }), st({ weeks: shared }), aktion)
    expect(saveWeek).not.toHaveBeenCalled() // gleiche Referenz → nichts
    persist(st({ weeks: shared }), st({ weeks: buildDemoWeeks() }), aktion)
    expect(saveWeek).toHaveBeenCalled()
  })
})

/**
 * **Persönlich Bescheid gegeben** (T121, Phase 5g-2): Wer kein Konto hat,
 * steht ohne `user_id` im Versand-Tagebuch; der Planer hakt ab, dass er es ihm
 * selbst gesagt hat — und nimmt den Haken auch wieder weg.
 */
describe('Persönlich Bescheid gegeben', () => {
  const KEY = '2026-09-07|we|part|i-gebet|0'
  const ZEILE = sentKey(KEY, 'Gustav Test')
  const bescheid = (ja: boolean) => ({ type: 'persoenlichBescheid', key: KEY, name: 'Gustav Test', ja }) as const

  it('der Haken steht im Zustand mit seiner Zeit — und geht an die Datenbank', () => {
    vi.setSystemTime(new Date('2026-09-07T08:00:00Z'))
    const prev = st({ persoenlich: { [ZEILE]: null } })
    const next = reducer(prev, bescheid(true))
    expect(next.persoenlich[ZEILE]).toBe('2026-09-07T08:00:00.000Z')
    persist(prev, next, bescheid(true))
    expect(persoenlichBescheid).toHaveBeenCalledWith(KEY, 'Gustav Test', true)
  })

  it('weggenommen steht er wieder offen da', () => {
    const prev = st({ persoenlich: { [ZEILE]: '2026-09-07T08:00:00.000Z' } })
    const next = reducer(prev, bescheid(false))
    expect(next.persoenlich[ZEILE]).toBeNull()
    persist(prev, next, bescheid(false))
    expect(persoenlichBescheid).toHaveBeenCalledWith(KEY, 'Gustav Test', false)
  })

  it('an einer Zeile mit Konto — oder einer, die es nicht gibt — ändert sich nichts, und nichts geht hinaus', () => {
    const prev = st({ persoenlich: {} })
    const next = reducer(prev, bescheid(true))
    expect(next).toBe(prev)
    persist(prev, next, bescheid(true))
    expect(persoenlichBescheid).not.toHaveBeenCalled()
  })

  /*
   * **Nachricht geschickt** (T241): Der Planer hat den fertigen Text geteilt
   * oder kopiert. Vermerkt wird es an jeder Aufgabe, die darin steht — der
   * Haken bleibt offen, bis eine Antwort da ist.
   */
  describe('Nachricht geschickt', () => {
    const DIENST = '2026-09-07|mid|helper|mik|0'
    const DIENST_ZEILE = sentKey(DIENST, 'Gustav Test')
    const geschickt = { type: 'nachrichtGeschickt', keys: [KEY, DIENST], name: 'Gustav Test' } as const

    it('steht an jeder Aufgabe der Nachricht und geht als ein Aufruf hinaus — kein Haken', () => {
      vi.setSystemTime(new Date('2026-09-07T08:00:00Z'))
      const prev = st({ persoenlich: { [ZEILE]: null, [DIENST_ZEILE]: null }, nachrichten: {} })
      const next = reducer(prev, geschickt)
      expect(next.nachrichten).toEqual({ [ZEILE]: '2026-09-07T08:00:00.000Z', [DIENST_ZEILE]: '2026-09-07T08:00:00.000Z' })
      expect(next.persoenlich).toBe(prev.persoenlich)
      persist(prev, next, geschickt)
      expect(nachrichtVermerken).toHaveBeenCalledTimes(1)
      expect(nachrichtVermerken).toHaveBeenCalledWith([KEY, DIENST], 'Gustav Test')
      expect(persoenlichBescheid).not.toHaveBeenCalled()
    })

    it('hat sich die Person inzwischen angemeldet, wird nichts vermerkt', () => {
      const prev = st({ persoenlich: {}, nachrichten: {} })
      const next = reducer(prev, geschickt)
      expect(next).toBe(prev)
      persist(prev, next, geschickt)
      expect(nachrichtVermerken).not.toHaveBeenCalled()
    })
  })
})

describe('Treffpunkte', () => {
  /*
   * Leitet jemand anderes den Treffpunkt, verschwindet die alte Zusage auch aus
   * der Datenbank. Der Reducer räumt den Zustand ab; `persist` liest am
   * Unterschied der Zusagen ab, was zu löschen ist — und löscht es **mit dem
   * Schreiben der Woche**, nie davor. Sonst stünde nach einem abgebrochenen
   * Speichern der alte Leiter ohne seine Zusage in der Datenbank.
   */
  const KEY = fsTaskKey('2026-09-07', 'tp1')
  const mitLeiter = (leader: string, lpid: string, time = '14:00') => {
    const fsWeeks = buildDemoFsWeeks()
    fsWeeks[0] = [{ id: 'tp1', ruleId: null, grp: null, wd: 1, time, place: 'Saal', leader, lpid }]
    return fsWeeks
  }
  const FS_SEL = { kind: 'fs', wi: 0, instId: 'tp1', label: '', priv: null, groups: false } as const

  it('ein Leiterwechsel löscht die Zusage des Vorgängers — mit dem Schreiben der Woche, in einer Transaktion', async () => {
    const prev = st({ slotSel: FS_SEL, fsWeeks: mitLeiter('Anton Alt', 'p-a'), confirmations: { [KEY]: 'bestätigt' } })
    const next = st({ fsWeeks: mitLeiter('Bernd Brand', 'p-b'), confirmations: {} })
    persist(prev, next, { type: 'assign', name: 'Bernd Brand', pid: 'p-b' })
    expect(saveFsWeek).toHaveBeenCalledWith('c1', '2026-09-07', next.fsWeeks[0], [KEY])
    await geschrieben()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('scheitert das Schreiben der Treffpunkt-Woche, behält der alte Leiter seine Zusage (16.10.2026)', async () => {
    vi.mocked(saveFsWeek).mockResolvedValue(false)
    const prev = st({ slotSel: FS_SEL, fsWeeks: mitLeiter('Anton Alt', 'p-a'), confirmations: { [KEY]: 'bestätigt' } })
    const next = st({ fsWeeks: mitLeiter('Bernd Brand', 'p-b'), confirmations: {} })
    persist(prev, next, { type: 'assign', name: 'Bernd Brand', pid: 'p-b' })
    await geschrieben()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  /*
   * **Nur, was sich geändert hat** (16.10.2026): „Automatisch" ohne passende
   * Person ließ die Liste, wie sie war, und schrieb sie trotzdem. Jedes
   * Schreiben hebt den Stand, und die nächste Änderung eines anderen Planers an
   * dieser Woche galt als Konflikt.
   */
  it('eine unveränderte Treffpunkt-Woche geht nicht hinaus', () => {
    const s = st({ slotSel: FS_SEL })
    persist(s, { ...s, toast: { id: 1, text: 'Keine' } } as AppState, { type: 'fsAutoAssign', onlyGroup: null })
    persist(s, s, { type: 'assign', name: 'Anton Alt', pid: 'p-a' })
    vi.advanceTimersByTime(600)
    expect(saveFsWeek).not.toHaveBeenCalled()
  })

  it('bei einer Grundplan-Änderung wartet das Löschen auf das gebündelte Schreiben der Woche', async () => {
    // Die Regel ist weg, mit ihr der Treffpunkt und seine Zusage. Geschrieben
    // wird die Woche erst nach 600 ms Ruhe — bis dahin darf nichts gelöscht
    // sein: Wird die App vorher geschlossen, bleibt die Datenbank beim alten
    // Leiter, und dem gehört dann auch weiter seine Zusage.
    const prev = st({ fsWeeks: mitLeiter('Anton Alt', 'p-a'), confirmations: { [KEY]: 'bestätigt' } })
    const ohneTreffpunkt = buildDemoFsWeeks()
    ohneTreffpunkt[0] = []
    const next = st({ fsWeeks: ohneTreffpunkt, fsRules: [], confirmations: {} })
    persist(prev, next, { type: 'fsRuleRemove', id: 'r-weg' })
    expect(saveFsWeek).not.toHaveBeenCalled()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()

    vi.advanceTimersByTime(600)
    expect(saveFsWeek).toHaveBeenCalledWith('c1', '2026-09-07', [], [KEY])
    await geschrieben()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('… und geht beim Verlassen der Ansicht gemeinsam mit der Woche hinaus', async () => {
    const prev = st({ fsWeeks: mitLeiter('Anton Alt', 'p-a'), confirmations: { [KEY]: 'bestätigt' } })
    const ohneTreffpunkt = buildDemoFsWeeks()
    ohneTreffpunkt[0] = []
    const next = st({ fsWeeks: ohneTreffpunkt, fsRules: [], confirmations: {} })
    persist(prev, next, { type: 'fsRuleRemove', id: 'r-weg' })
    persist(next, next, { type: 'navigate', screen: 'start' })
    expect(saveFsWeek).toHaveBeenCalledWith('c1', '2026-09-07', [], [KEY])
  })

  it('bleibt der Leiter derselbe, wird nichts gelöscht — auch nicht bei neuer Uhrzeit', () => {
    const zusagen = { [KEY]: 'bestätigt' as const }
    const prev = st({ fsWeeks: mitLeiter('Anton Alt', 'p-a'), confirmations: zusagen })
    const next = st({ fsWeeks: mitLeiter('Anton Alt', 'p-a', '15:00'), confirmations: zusagen })
    persist(prev, next, { type: 'fsInstUpdate', wi: 0, id: 'tp1', patch: { time: '15:00' } })
    vi.advanceTimersByTime(600)
    expect(saveFsWeek).toHaveBeenCalled()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  /*
   * **Der Ort kommt je Tastenanschlag** (15.10.2026). Bis dahin ging jeder
   * Buchstabe als eigener Schreibvorgang der ganzen Woche hinaus — zehn für
   * „Marktplatz", einer hinter dem anderen.
   */
  it('Zeit und Ort eines Treffpunkts gehen gebündelt hinaus — einmal, mit dem letzten Stand', () => {
    const weeks = buildDemoWeeks()
    let vorher = st({ weeks, fsWeeks: mitLeiter('Anton Alt', 'p-a') })
    for (const place of ['M', 'Ma', 'Mar']) {
      const nachher = reducer(vorher, { type: 'fsInstUpdate', wi: 0, id: 'tp1', patch: { place } })
      persist(vorher, nachher, { type: 'fsInstUpdate', wi: 0, id: 'tp1', patch: { place } })
      vorher = nachher
    }
    expect(saveFsWeek).not.toHaveBeenCalled()
    vi.advanceTimersByTime(600)
    expect(saveFsWeek).toHaveBeenCalledTimes(1)
    // Ein neuer Ort ist ein neuer Termin: Der Leiter sagt neu zu — auch, wenn
    // seine Zusage erst nach dem Laden einging und hier niemand von ihr weiß.
    expect(saveFsWeek).toHaveBeenCalledWith('c1', '2026-09-07', vorher.fsWeeks[0], [KEY])
  })

  /*
   * **Sofort überholt das Bündel** (15.10.2026). Wer den Ort tippt und gleich
   * danach den Leiter einträgt, schreibt die Woche zweimal: gebündelt den Ort,
   * sofort den Leiter. Ging das Gebündelte an der sofortigen Fassung vorbei,
   * kam es 600 ms später hinterher — mit dem Ort, aber ohne den Leiter — und
   * nahm die Zuteilung in der Datenbank still zurück.
   */
  it('ein Schreiben sofort nimmt die wartende Fassung derselben Woche mit — sie geht nicht hinterher', () => {
    const weeks = buildDemoWeeks()
    const anfang = st({ weeks, fsWeeks: mitLeiter('', '') })
    const mitOrt = reducer(anfang, { type: 'fsInstUpdate', wi: 0, id: 'tp1', patch: { place: 'Markt' } })
    persist(anfang, mitOrt, { type: 'fsInstUpdate', wi: 0, id: 'tp1', patch: { place: 'Markt' } })
    const offen = { ...mitOrt, slotSel: FS_SEL }
    const mitLeiterUndOrt = reducer(offen, { type: 'assign', name: 'Bernd Brand', pid: 'p-b' })
    persist(offen, mitLeiterUndOrt, { type: 'assign', name: 'Bernd Brand', pid: 'p-b' })
    vi.advanceTimersByTime(600)
    expect(saveFsWeek).toHaveBeenCalledTimes(1)
    const geschrieben = vi.mocked(saveFsWeek).mock.calls[0]?.[2]
    expect(geschrieben?.[0]).toMatchObject({ place: 'Markt', leader: 'Bernd Brand' })
  })

  it('das Laden löscht nichts — es schreibt keine Woche, also verfällt dabei auch nichts', () => {
    const prev = st({ fsWeeks: mitLeiter('Anton Alt', 'p-a'), confirmations: { [KEY]: 'bestätigt' } })
    const next = st({ fsWeeks: mitLeiter('Bernd Brand', 'p-b'), confirmations: {} })
    persist(prev, next, { type: 'hydrate', payload: {} } as unknown as AppAction)
    vi.advanceTimersByTime(600)
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('eine verschwundene Zusammenkunfts-Zusage geht mit ihrer Woche hinaus — nicht erst mit der Treffpunkt-Woche', async () => {
    // Beide Sorten liest derselbe Vergleich ab (`verfalleneZusagen`); nur die
    // Woche, auf die gewartet wird, unterscheidet sich: Treffpunkt-Zusagen
    // warten auf ihre Treffpunkt-Woche, Zusammenkunfts-Zusagen auf ihre.
    const meeting = '2026-09-07|mid|part|k3f9x|0'
    const prev = st({ fsWeeks: mitLeiter('Anton Alt', 'p-a'), confirmations: { [meeting]: 'bestätigt' } })
    const next = st({ fsWeeks: mitLeiter('Anton Alt', 'p-a', '15:00'), confirmations: {} })
    persist(prev, next, { type: 'fsInstUpdate', wi: 0, id: 'tp1', patch: { time: '15:00' } })
    expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks[0], [meeting])
    expect(saveFsWeek).not.toHaveBeenCalled()
  })

  it('ändert sich die Woche einer verfallenen Zusage gar nicht, geht das Löschen für sich hinaus', () => {
    // Nichts schreibt die Woche, das die Zusage mitnehmen könnte — verloren gehen soll sie trotzdem nicht.
    const meeting = '2026-09-07|mid|part|k3f9x|0'
    const weeks = buildDemoWeeks()
    persist(st({ weeks, confirmations: { [meeting]: 'bestätigt' } }), st({ weeks, confirmations: {} }), { type: 'autoAssign' })
    expect(saveWeek).not.toHaveBeenCalled()
    expect(deleteConfirmationRows).toHaveBeenCalledWith('c1', [meeting])
  })

  it('fsInstUpdate/Remove speichern die betroffene Woche', () => {
    const next = st()
    persist(st(), next, { type: 'fsInstUpdate', wi: 2, id: 'x', patch: {} })
    vi.advanceTimersByTime(600)
    expect(saveFsWeek).toHaveBeenCalledWith('c1', next.weeks[2]?.start, next.fsWeeks[2], [])
    vi.clearAllMocks()
    persist(st(), next, { type: 'fsInstRemove', wi: 3, id: 'x' })
    expect(saveFsWeek).toHaveBeenCalledWith('c1', next.weeks[3]?.start, next.fsWeeks[3], [])
  })

  it('„Rückgängig" nach dem Entfernen schreibt Grundplan und Woche', () => {
    const fsRules = [{ ...DEMO_FS_RULES[0]!, aus: ['2026-09-07'] }, ...DEMO_FS_RULES.slice(1)]
    const next = st({ fsRules: DEMO_FS_RULES })
    persist(st({ fsRules }), next, { type: 'fsInstZurueck', woche: '2026-09-07', inst: {} as never })
    vi.advanceTimersByTime(600)
    expect(saveFsRules).toHaveBeenCalled()
    expect(saveFsWeek).toHaveBeenCalled()
  })

  it('fsInstAdd speichert die aktuelle Woche', () => {
    const next = st({ week: 1 })
    persist(st({ week: 1 }), next, { type: 'fsInstAdd', inst: {} as never })
    expect(saveFsWeek).toHaveBeenCalledWith('c1', next.weeks[1]?.start, next.fsWeeks[1], [])
  })

  // Gebündelt: der Ort ist ein Freitextfeld, und ohne Bündelung ging je
  // Tastenanschlag der Grundplan samt jeder erzeugten Woche an die Datenbank.
  it('fsRuleAdd speichert die neue Regel + alle Wochen (gebündelt)', () => {
    const neu = { ...DEMO_FS_RULES[0]!, id: 'r-neu' }
    const next = st({ fsRules: [...DEMO_FS_RULES, neu] })
    persist(st(), next, { type: 'fsRuleAdd', rule: neueRegel(null) })
    expect(saveFsRules).not.toHaveBeenCalled() // erst nach der Bündelung
    vi.advanceTimersByTime(600)
    // Nur die neue Regel, nichts zu streichen beim Anlegen.
    expect(saveFsRules).toHaveBeenCalledWith('c1', [neu], [], [])
    expect((saveFsWeek as ReturnType<typeof vi.fn>).mock.calls.length).toBe(next.fsWeeks.length)
  })

  it('zwei Streichungen in einer Bündelung gehen beide hinaus', () => {
    /*
      Der Bündler hält je Schlüssel **einen** Wert, und der neuere gewinnt. Für
      den Regelstand ist das richtig; für die Streichungen wäre es falsch — die
      stehen im neueren Wert nicht mehr drin. „Regel A löschen, dann Regel B
      löschen" hätte A verloren, und A bliebe für immer in der Datenbank
      stehen: Beim nächsten Laden käme sie zurück, und der Planer löschte sie
      erneut. Deshalb fallen die Werte über `merge` zusammen, nicht einfach
      übereinander.
    */
    const start = st()
    const [a, b] = start.fsRules
    if (!a || !b) throw new Error('Vorbedingung: mindestens zwei Regeln')
    const ohneA = { ...start, fsRules: start.fsRules.filter((r) => r.id !== a.id) }
    const ohneAB = { ...ohneA, fsRules: ohneA.fsRules.filter((r) => r.id !== b.id) }

    persist(start, ohneA, { type: 'fsRuleRemove', id: a.id })
    persist(ohneA, ohneAB, { type: 'fsRuleRemove', id: b.id })
    vi.advanceTimersByTime(600)

    expect(saveFsRules).toHaveBeenCalledTimes(1)
    const [, regeln, entfernt] = vi.mocked(saveFsRules).mock.calls[0]!
    // Geschrieben wird nichts — die übrigen Regeln hat niemand angefasst.
    expect(regeln).toEqual([])
    expect([...(entfernt ?? [])].sort()).toEqual([a.id, b.id].sort())
  })

  /*
   * **Nur, was dieser Planer geändert hat** (3.10.2026). Bis dahin ging der
   * ganze Grundplan als Upsert hinaus: Hatte ein zweiter Planer inzwischen eine
   * Regel gelöscht oder geändert, holte das nächste Tippen hier sie zurück bzw.
   * stellte sie zurück — ohne Fehler, auf beiden Bildschirmen unbemerkt.
   */
  it('ein getippter Ort schreibt nur seine Regel, nicht den ganzen Grundplan', () => {
    const prev = st()
    const r1 = prev.fsRules[0]!
    const geaendert = { ...r1, place: 'Neuer Ort' }
    const next = { ...prev, fsRules: prev.fsRules.map((r) => (r === r1 ? geaendert : r)) } as AppState
    persist(prev, next, { type: 'fsRuleUpdate', id: r1.id, patch: { place: 'Neuer Ort' } })
    vi.advanceTimersByTime(600)
    expect(saveFsRules).toHaveBeenCalledTimes(1)
    // Mit dem Stand davor: Hinaus geht nur die geänderte Spalte (`saveFsRules`).
    expect(saveFsRules).toHaveBeenCalledWith('c1', [geaendert], [], [r1])
  })

  it('angelegt und gleich geändert: Die Regel geht ganz hinaus — in der Datenbank gibt es sie noch nicht', () => {
    const prev = st()
    const neu = { ...DEMO_FS_RULES[0]!, id: 'r-neu' }
    const angelegt = { ...prev, fsRules: [...prev.fsRules, neu] } as AppState
    const fertig = { ...neu, place: 'Marktplatz' }
    persist(prev, angelegt, { type: 'fsRuleAdd', rule: neueRegel(null) })
    persist(angelegt, { ...angelegt, fsRules: [...prev.fsRules, fertig] }, { type: 'fsRuleUpdate', id: 'r-neu', patch: { place: 'Marktplatz' } })
    vi.advanceTimersByTime(600)
    expect(saveFsRules).toHaveBeenCalledTimes(1)
    expect(saveFsRules).toHaveBeenCalledWith('c1', [fertig], [], [])
  })

  /*
    Gespeichert wird unter der **Kennung der Woche**, nicht unter ihrem Index
    (T66). Hier stand bis dahin der umgekehrte Test: „lässt Wochen unterhalb von
    `weekFrom` aus" — Platzhalter, deren Zeilen in der Datenbank echte
    Treffpunkte enthielten und nicht geleert werden durften. Die gibt es nicht
    mehr; jede geladene Woche ist eine echte.
  */
  it('fsRuleAdd schreibt jede Woche unter ihre Kennung', () => {
    const next = st()
    persist(st(), next, { type: 'fsRuleAdd', rule: neueRegel(null) })
    vi.advanceTimersByTime(600)
    const kennungen = (saveFsWeek as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[1])
    expect(kennungen).toEqual(next.weeks.map((w) => w.start))
  })

  /*
    Der Ort einer Regel ist ein Freitextfeld: `fsRuleUpdate` kam je
    Tastenanschlag. Ungebündelt hieß das ein Grundplan-Upsert **plus** ein
    Upsert je materialisierter Woche — für einen fünfzehn Zeichen langen
    Ortsnamen mehrere Hundert Anfragen, während der Benutzer noch tippt.
  */
  it('mehrere Tastenanschläge werden zu einem Schreibvorgang gebündelt', () => {
    let vorher = st()
    const anfang = vorher.fsRules.find((r) => r.id === 'r1')
    const mitOrt = (ort: string) => st({ fsRules: vorher.fsRules.map((r) => (r.id === 'r1' ? { ...r, place: ort } : r)) })
    for (const ort of ['S', 'Sa', 'Saa', 'Saal']) {
      const nachher = mitOrt(ort)
      persist(vorher, nachher, { type: 'fsRuleUpdate', id: 'r1', patch: { place: ort } })
      vorher = nachher
    }
    expect(saveFsRules).not.toHaveBeenCalled()
    vi.advanceTimersByTime(600)
    expect(saveFsRules).toHaveBeenCalledTimes(1)
    // Die neueste Fassung — nur diese Regel, gemessen am Stand vor dem ersten Anschlag.
    expect(saveFsRules).toHaveBeenCalledWith('c1', [expect.objectContaining({ id: 'r1', place: 'Saal' })], [], [anfang])
  })

  it('unveränderte Treffpunkt-Wochen werden nicht geschrieben', () => {
    // Gleiche Referenz auf beiden Seiten = nichts hat sich geändert. Vorher
    // ging trotzdem jede der Wochen einzeln an die Datenbank.
    const gemeinsam = st().fsWeeks
    const prev = st({ fsWeeks: gemeinsam })
    persist(prev, st({ fsWeeks: gemeinsam }), { type: 'fsRuleUpdate', id: 'r1', patch: { place: 'X' } })
    vi.advanceTimersByTime(600)
    expect(saveFsWeek).not.toHaveBeenCalled()
  })

  it('ohne die Woche selbst wird ihr Treffpunkt-Blatt nicht geschrieben', () => {
    // Die Kennung steht bei der Woche. Fehlt sie, gäbe es nichts zu bezeichnen
    // — und ein Schreibversuch träfe entweder nichts oder das Falsche.
    const next = st({ weeks: [] })
    persist(st({ weeks: [] }), next, { type: 'fsRuleAdd', rule: neueRegel(null) })
    vi.advanceTimersByTime(600)
    expect(saveFsWeek).not.toHaveBeenCalled()
  })
})

describe('Gruppenbesuche (T120)', () => {
  /*
   * Je Besuch eine Zeile: geschrieben wird, was neu oder geändert ist,
   * gelöscht nur, was dieser Planer entfernt hat — und mit dem Besuch die
   * Treffpunkt-Woche, in die er eingetragen oder aus der er ausgetragen wurde.
   * Geteilte Wochen, damit nur die eine Woche als geändert gilt.
   */
  const B1 = { id: 'b1', woche: '2026-09-14', grp: 'g1', pid: 'p5' }
  const B2 = { id: 'b2', woche: '2026-10-12', grp: 'g2', pid: 'p5' }

  it('ein neuer Besuch geht hinaus — und die Woche, in die er eingetragen wurde', () => {
    const weeks = buildDemoWeeks()
    const fsWeeks = buildDemoFsWeeks()
    const geaendert = [...fsWeeks[1]!]
    const prev = st({ weeks, fsWeeks, gruppenbesuche: [B2] })
    const next = st({ weeks, fsWeeks: fsWeeks.map((w, i) => (i === 1 ? geaendert : w)), gruppenbesuche: [B1, B2] })
    persist(prev, next, { type: 'besuchHinzufuegen', woche: B1.woche, grp: B1.grp, pid: B1.pid })
    // B2 ist unverändert (dieselbe Referenz) und geht nicht noch einmal hinaus.
    expect(saveGruppenbesuche).toHaveBeenCalledWith('c1', [B1], [])
    expect(saveFsWeek).toHaveBeenCalledTimes(1)
    expect(saveFsWeek).toHaveBeenCalledWith('c1', weeks[1]?.start, geaendert, [])
    expect(saveWeek).not.toHaveBeenCalled()
  })

  it('ein verlegter Besuch geht hinaus — samt beiden Wochen, der alten und der neuen', () => {
    const weeks = buildDemoWeeks()
    const fsWeeks = buildDemoFsWeeks()
    const verlegt = { ...B1, woche: '2026-09-21' }
    // Der Reducer ändert beide Wochen: aus der alten geht der Besucher, in die neue tritt er.
    const naechste = fsWeeks.map((w, i) => (i === 1 || i === 2 ? [...w] : w))
    persist(st({ weeks, fsWeeks, gruppenbesuche: [B1, B2] }), st({ weeks, fsWeeks: naechste, gruppenbesuche: [verlegt, B2] }), {
      type: 'besuchAendern',
      id: 'b1',
      patch: { woche: '2026-09-21' },
    })
    expect(saveGruppenbesuche).toHaveBeenCalledWith('c1', [verlegt], [])
    expect(saveFsWeek).toHaveBeenCalledTimes(2)
    expect(saveFsWeek).toHaveBeenCalledWith('c1', weeks[1]?.start, naechste[1], [])
    expect(saveFsWeek).toHaveBeenCalledWith('c1', weeks[2]?.start, naechste[2], [])
  })

  it('ein entfernter Besuch wird gelöscht, nicht überschrieben', () => {
    const weeks = buildDemoWeeks()
    const fsWeeks = buildDemoFsWeeks()
    persist(st({ weeks, fsWeeks, gruppenbesuche: [B1, B2] }), st({ weeks, fsWeeks, gruppenbesuche: [B2] }), {
      type: 'besuchEntfernen',
      id: 'b1',
    })
    expect(saveGruppenbesuche).toHaveBeenCalledWith('c1', [], ['b1'])
    expect(saveFsWeek).not.toHaveBeenCalled()
  })

  it('ändert eine Aktion nichts, geht nichts hinaus', () => {
    const weeks = buildDemoWeeks()
    const fsWeeks = buildDemoFsWeeks()
    const besuche = [B1]
    persist(st({ weeks, fsWeeks, gruppenbesuche: besuche }), st({ weeks, fsWeeks, gruppenbesuche: besuche }), {
      type: 'besuchUebernehmen',
      id: 'b1',
    })
    expect(saveGruppenbesuche).not.toHaveBeenCalled()
    expect(saveFsWeek).not.toHaveBeenCalled()
  })
})

describe('Vortragsplan (T122)', () => {
  /*
   * Die Vormerkungen je Zeile wie die Gruppenbesuche; die Wochen, in die der
   * Plan schrieb, über den allgemeinen Weg — beim Planer wie beim Admin.
   */
  const V5 = { id: 'v5', woche: '2026-10-12', redner: 'Max Mustermann', versammlung: 'Musterstadt', eigener: false, pid: null, thema: '', lied: '' }
  const V6 = { id: 'v6', woche: '2026-10-19', redner: 'Klaus Platzhalter', versammlung: 'Nord', eigener: false, pid: null, thema: '', lied: '' }
  const UEBERNEHMEN: AppAction = { type: 'vortragsplanUebernehmen', plan: { von: '', bis: '', vortraege: [] } }

  it('geänderte Vormerkungen gehen hinaus, entfallene werden gelöscht — keine Woche', () => {
    const weeks = buildDemoWeeks()
    const geaendert = { ...V5, redner: 'Neu Redner' }
    persist(st({ weeks, vortraege: [V5, V6] }), st({ weeks, vortraege: [geaendert] }), UEBERNEHMEN)
    expect(saveVortraege).toHaveBeenCalledWith('c1', [geaendert], ['v6'])
    expect(saveWeek).not.toHaveBeenCalled()
  })

  it('ein vorgemerkter Termin geht hinaus, ein zurückgenommener wird gelöscht (T242)', () => {
    const weeks = buildDemoWeeks()
    const A1 = { id: 'a1', woche: '2026-10-12', art: 'kongress' as const, von: '2026-10-16', bis: '2026-10-18' }
    const A2 = { id: 'a2', woche: '2026-11-02', art: 'co' as const }
    const geaendert = { ...A1, ort: 'Messehalle' }
    persist(st({ weeks, vorgemerkteAnlaesse: [A1, A2] }), st({ weeks, vorgemerkteAnlaesse: [geaendert, A2] }), {
      type: 'anlassVormerken', woche: A1.woche, anlass: { art: 'kongress' },
    })
    expect(saveAnlaesse).toHaveBeenLastCalledWith('c1', [geaendert], [])
    persist(st({ weeks, vorgemerkteAnlaesse: [A1, A2] }), st({ weeks, vorgemerkteAnlaesse: [A2] }), { type: 'anlassVormerkungWeg', id: 'a1' })
    expect(saveAnlaesse).toHaveBeenLastCalledWith('c1', [], ['a1'])
    expect(saveWeek).not.toHaveBeenCalled()
  })

  it('die Woche, in die der Plan schrieb, geht beim Planer unmittelbar hinaus', () => {
    const vortraege = [V5]
    const prev = st({ admin: false, zuteiler: true, vortraege })
    const weeks = vortragSetzen(prev.weeks, 0, {
      redner: 'Max Mustermann', versammlung: 'Musterstadt', eigener: false, thema: 'Demo-Thema 1', lied: '151',
    })
    expect(weeks).not.toBe(prev.weeks)
    const next = st({ admin: false, zuteiler: true, weeks, vortraege })
    persist(prev, next, UEBERNEHMEN)
    expect(saveWeek).toHaveBeenCalledTimes(1)
    // Der Redner hat gewechselt — was am Platz noch an Zusagen liegt, geht mit.
    const [platz, ...weitere] = vi.mocked(saveWeek).mock.calls[0]?.[2] ?? []
    expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks[0], [platz])
    expect(platz).toMatch(/^2026-09-07\|we\|part\|/)
    expect(weitere).toEqual([])
    expect(saveVortraege).not.toHaveBeenCalled()
  })
})

describe('Die Anwesenden (T152)', () => {
  /*
   * Eine Zeile je Zusammenkunft: hinaus geht nur die eine, die sich geändert
   * hat, und in ihr nur die geänderte Zahl — gelöscht wird hier nie, leer
   * heißt `null`.
   */
  const MID = { woche: '2026-09-07', tab: 'mid' as const, saal: 60, video: 20, pid: 'p1' }
  const WE = { woche: '2026-09-07', tab: 'we' as const, saal: 80, video: null, pid: 'p1' }
  const SETZEN: AppAction = { type: 'anwesenheitSetzen', woche: '2026-09-07', tab: 'we', saal: 81, video: null }

  it('nur die geänderte Zusammenkunft geht hinaus — und in ihr nur die geänderte Zahl', () => {
    const neu = { ...WE, saal: 81 }
    persist(st({ anwesenheit: [MID, WE] }), st({ anwesenheit: [MID, neu] }), SETZEN)
    expect(saveAnwesenheit).toHaveBeenCalledTimes(1)
    expect(saveAnwesenheit).toHaveBeenCalledWith('c1', neu, ['saal'])
  })

  it('Saalordner und Zoom-Ordner zugleich: wer nur das Video einträgt, löscht den Saal des anderen nicht (Review 30.10.2026)', () => {
    // Das Gerät des Zoom-Ordners hat die Zahl des Saalordners noch nicht
    // geladen, sein Saal-Feld ist leer. Hinaus geht nur das Video — mit der
    // ganzen Zeile stünde in der Datenbank danach kein Saal mehr.
    const neu = { woche: '2026-09-07', tab: 'we' as const, saal: null, video: 23, pid: 'p2' }
    const aktion: AppAction = { type: 'anwesenheitSetzen', woche: '2026-09-07', tab: 'we', saal: null, video: 23 }
    persist(st({ anwesenheit: [MID] }), st({ anwesenheit: [MID, neu] }), aktion)
    expect(saveAnwesenheit).toHaveBeenCalledWith('c1', neu, ['video'])
  })

  it('wer eine Zahl leert, schickt sie als null — nur sie', () => {
    const neu = { ...WE, saal: null }
    persist(st({ anwesenheit: [MID, WE] }), st({ anwesenheit: [MID, neu] }), SETZEN)
    expect(saveAnwesenheit).toHaveBeenCalledWith('c1', neu, ['saal'])
  })

  it('ein leer gespeichertes Formular, wo nichts stand, schickt nichts', () => {
    const neu = { woche: '2026-09-07', tab: 'we' as const, saal: null, video: null, pid: 'p2' }
    const aktion: AppAction = { type: 'anwesenheitSetzen', woche: '2026-09-07', tab: 'we', saal: null, video: null }
    persist(st({ anwesenheit: [MID] }), st({ anwesenheit: [MID, neu] }), aktion)
    expect(saveAnwesenheit).not.toHaveBeenCalled()
  })

  it('unverändert geht nichts hinaus', () => {
    const anwesenheit = [MID, WE]
    persist(st({ anwesenheit }), st({ anwesenheit }), SETZEN)
    expect(saveAnwesenheit).not.toHaveBeenCalled()
  })
})

describe('Trolleys (T121, Phase 7)', () => {
  const T1: Trolley = { id: 'tr1', name: 'Trolley 1', ort: 'Depot', hinweis: '' }
  const TERMIN: TrolleyTermin = {
    id: 'r1',
    trolleyId: 'tr1',
    datum: '2026-09-09',
    von: '10:00',
    bis: '12:00',
    pid: 'p1',
    partner: null,
    gemeinsam: false,
  }

  it('ein neuer Trolley wartet im Bündel und geht dann hinaus — nur er', () => {
    persist(st({ trolleys: [] }), st({ trolleys: [T1] }), { type: 'trolleyAnlegen', trolley: T1 })
    expect(saveTrolleys).not.toHaveBeenCalled()
    vi.runOnlyPendingTimers()
    expect(saveTrolleys).toHaveBeenCalledWith('c1', [T1])
  })

  it('getippt wird je Taste — hinaus geht der Name einmal, in seiner neuesten Fassung', () => {
    const a = st({ trolleys: [T1] })
    const b = st({ trolleys: [{ ...T1, name: 'Trolley' }] })
    const c = st({ trolleys: [{ ...T1, name: 'Trolley Saal' }] })
    persist(a, b, { type: 'trolleyAendern', id: 'tr1', patch: { name: 'Trolley' } })
    persist(b, c, { type: 'trolleyAendern', id: 'tr1', patch: { name: 'Trolley Saal' } })
    vi.runOnlyPendingTimers()
    expect(saveTrolleys).toHaveBeenCalledTimes(1)
    expect(saveTrolleys).toHaveBeenCalledWith('c1', c.trolleys)
  })

  /*
   * Einen Trolley entfernt die Function `trolley` — sie sagt den
   * Eingetragenen Bescheid, und erst danach verliert ihn der Zustand. Löschte
   * dieser Weg mit, käme er ihr womöglich zuvor.
   */
  it('ein entfernter Trolley geht hier nicht hinaus — das hat die Function schon getan', () => {
    // Nachher aus Vorher: `st()` baut jedes Mal neue Wochen, und die gingen sonst als Änderung hinaus.
    const vorher = st({ trolleys: [T1], trolleyTermine: [TERMIN] })
    persist(vorher, { ...vorher, trolleys: [], trolleyTermine: [] }, { type: 'trolleyEntfernt', id: 'tr1' })
    vi.runOnlyPendingTimers()
    expect(saveTrolleys).not.toHaveBeenCalled()
    expect(saveWeek).not.toHaveBeenCalled()
  })

  /*
   * Wartete der Trolley noch im Bündel (eben umbenannt), legte ihn das
   * Schreiben nach dem Entfernen wieder an — `saveTrolleys` ist ein Upsert und
   * löscht nie. Derselbe Fall wie bei der Person (`personEntfernt`).
   */
  it('ein wartendes Schreiben des entfernten Trolleys fällt weg (15.10.2026)', () => {
    const T2: Trolley = { id: 'tr2', name: 'Trolley 2', ort: '', hinweis: '' }
    const a = st({ trolleys: [T1, T2] })
    const b = { ...a, trolleys: [{ ...T1, name: 'Trolley Saal' }, { ...T2, ort: 'Keller' }] }
    persist(a, b, { type: 'trolleyAendern', id: 'tr1', patch: { name: 'Trolley Saal' } })
    persist(b, { ...b, trolleys: [b.trolleys[1]!] }, { type: 'trolleyEntfernt', id: 'tr1' })
    vi.runOnlyPendingTimers()
    expect(saveTrolleys).toHaveBeenCalledTimes(1)
    expect(saveTrolleys).toHaveBeenCalledWith('c1', [{ ...T2, ort: 'Keller' }])
  })

  it('ein Termin, den die Function zurückgibt, geht nicht noch einmal hinaus', () => {
    const vorher = st({ trolleyTermine: [] })
    persist(vorher, { ...vorher, trolleyTermine: [TERMIN] }, { type: 'trolleyTermin', id: 'r1', termin: TERMIN })
    vi.runOnlyPendingTimers()
    expect(saveTrolleys).not.toHaveBeenCalled()
    expect(saveWeek).not.toHaveBeenCalled()
  })
})

describe('Weitere Pläne (T120, Phase 5)', () => {
  const PLAN = { id: 'pl', name: '', von: '2026-09-07', bis: '2026-10-04', entwurf: true }
  const woche = (datum: string, grp: string) => ({ id: `e-${datum}`, planId: 'pl', datum, grp })

  it('der Name wird getippt — der Plan geht gebündelt hinaus, nicht je Taste', () => {
    const a = st({ plaene: [PLAN] })
    const b = st({ plaene: [{ ...PLAN, name: 'W' }] })
    const c = st({ plaene: [{ ...PLAN, name: 'Wi' }] })
    persist(a, b, { type: 'wpPlanAendern', id: 'pl', patch: { name: 'W' } })
    persist(b, c, { type: 'wpPlanAendern', id: 'pl', patch: { name: 'Wi' } })
    expect(savePlaene).not.toHaveBeenCalled()
    vi.runOnlyPendingTimers()
    expect(savePlaene).toHaveBeenCalledTimes(1)
    expect(savePlaene).toHaveBeenCalledWith('c1', c.plaene, [])
  })

  it('ein Eintrag geht sofort hinaus — aber nie vor dem Plan, auf den er zeigt', () => {
    const leer = st({ plaene: [] })
    const mitPlan = st({ plaene: [PLAN] })
    persist(leer, mitPlan, { type: 'wpPlanAnlegen', plan: PLAN })
    const eintraege = [woche('2026-09-07', 'g1'), woche('2026-09-14', 'g2')]
    persist(mitPlan, st({ plaene: [PLAN], planEintraege: eintraege }), { type: 'wpGruppenVerteilen', planId: 'pl', abGruppe: 'g1' })
    expect(savePlanEintraege).toHaveBeenCalledWith('c1', eintraege, [])
    const plan = vi.mocked(savePlaene).mock.invocationCallOrder[0]
    const eintrag = vi.mocked(savePlanEintraege).mock.invocationCallOrder[0]
    expect(plan).toBeDefined()
    expect(eintrag).toBeGreaterThan(plan!)
  })

  it('nur Geänderte und Entfernte — Unberührte gehen nicht noch einmal hinaus', () => {
    const bleibt = woche('2026-09-07', 'g1')
    const alt = woche('2026-09-14', 'g2')
    const neu = { ...alt, grp: 'g3' }
    persist(st({ plaene: [PLAN], planEintraege: [bleibt, alt, woche('2026-09-21', 'g4')] }), st({ plaene: [PLAN], planEintraege: [bleibt, neu] }), {
      type: 'wpEintragSetzen',
      planId: 'pl',
      datum: '2026-09-14',
      belegung: { grp: 'g3' },
    })
    expect(savePlanEintraege).toHaveBeenCalledWith('c1', [neu], ['e-2026-09-21'])
  })

  it('ein gelöschter Plan wird gelöscht, seine Einträge gehen mit', () => {
    const e = woche('2026-09-07', 'g1')
    persist(st({ plaene: [PLAN], planEintraege: [e] }), st({ plaene: [], planEintraege: [] }), { type: 'wpPlanLoeschen', id: 'pl' })
    expect(savePlaene).toHaveBeenCalledWith('c1', [], ['pl'])
    expect(savePlanEintraege).toHaveBeenCalledWith('c1', [], [e.id])
  })

  it('zwei Pläne, einer bekommt seinen Namen — nur er geht hinaus', () => {
    // Den anderen hat womöglich ein zweiter Planer inzwischen veröffentlicht
    // oder gelöscht. Bis zum 3.10.2026 ging er hier mit hinaus — und stand
    // danach wieder als Entwurf da bzw. wieder da.
    const anderer = { ...PLAN, id: 'p2', entwurf: false }
    const benannt = { ...PLAN, name: 'Winterdienst' }
    persist(st({ plaene: [PLAN, anderer] }), st({ plaene: [benannt, anderer] }), {
      type: 'wpPlanAendern',
      id: 'pl',
      patch: { name: 'Winterdienst' },
    })
    vi.runOnlyPendingTimers()
    expect(savePlaene).toHaveBeenCalledWith('c1', [benannt], [])
  })
})

/*
 * Wer die Ansicht verlässt oder sich abmeldet, solange ein getipptes Feld noch
 * im Bündel wartet, dessen Änderung muss **jetzt** hinaus: Nach dem Abmelden
 * scheitert sie an der Anmeldung. Bis zum 3.10.2026 standen die Schreiber
 * dafür in einer Liste von Hand — die beiden aus T120 fehlten.
 */
describe('Ansicht verlassen mitten im Tippen', () => {
  const TROLLEY: Trolley = { id: 'tr1', name: 'T', ort: '', hinweis: '' }
  const PLAN = { id: 'pl', vorlage: 'saal' as const, name: '', von: '2026-09-07', bis: '2026-10-04', entwurf: true }

  it.each<AppAction>([
    { type: 'logout' },
    { type: 'navigate', screen: 'start' },
    { type: 'selectPerson', id: null },
  ])('$type: Name eines Trolleys und Name eines Plans gehen sofort hinaus', (verlassen) => {
    const a = st({ trolleys: [TROLLEY], plaene: [PLAN] })
    const b = st({ trolleys: [{ ...TROLLEY, name: 'Tr' }], plaene: [PLAN] })
    const c = st({ trolleys: b.trolleys, plaene: [{ ...PLAN, name: 'W' }] })
    persist(a, b, { type: 'trolleyAendern', id: 'tr1', patch: { name: 'Tr' } })
    persist(b, c, { type: 'wpPlanAendern', id: 'pl', patch: { name: 'W' } })
    expect(saveTrolleys).not.toHaveBeenCalled()
    expect(savePlaene).not.toHaveBeenCalled()

    persist(c, c, verlassen)
    expect(saveTrolleys).toHaveBeenCalledWith('c1', c.trolleys)
    expect(savePlaene).toHaveBeenCalledWith('c1', c.plaene, [])
    // Und nichts geht danach ein zweites Mal hinaus.
    vi.runOnlyPendingTimers()
    expect(saveTrolleys).toHaveBeenCalledTimes(1)
    expect(savePlaene).toHaveBeenCalledTimes(1)
  })
})

describe('LAC / Import / Vortrag', () => {
  it('lacMove schreibt nur bei geänderter Woche', () => {
    const shared = buildDemoWeeks()
    persist(st({ weeks: shared }), st({ weeks: shared }), { type: 'lacMove', si: 0, ii: 1, dir: 1 })
    expect(saveWeek).not.toHaveBeenCalled()
  })

  /*
    **Was lacRemove in der Datenbank anrichtet** — bis zum Code-Review vom
    17. September 2026 ungeprüft.

    Der Zweig rechnet nichts nach, er liest ab: Was zwischen `prev` und `next`
    aus den Zusagen verschwunden ist, wird gelöscht. Diese Richtung ist der
    Grund, warum der Reducer allein entscheidet, welche Zusage verfällt — und
    warum hier kein zweiter Weg entstehen darf, der auseinanderlaufen kann
    (dieselbe Begründung wie bei `verwaisteFsZusagen`).
  */
  it('lacRemove löscht genau die Zusagen, die im Zustand fehlen', () => {
    const weeks = buildDemoWeeks()
    const bleibt = '2026-09-07|mid|part|bleibt|0'
    const weg = '2026-09-07|mid|part|weg|0'
    const prev = st({ weeks, confirmations: { [bleibt]: 'bestätigt', [weg]: 'bestätigt' } })
    const next = st({ weeks, confirmations: { [bleibt]: 'bestätigt' } })

    persist(prev, next, { type: 'lacRemove', si: 0, ii: 1 })
    expect(deleteConfirmationRows).toHaveBeenCalledWith('c1', [weg])
  })

  it('lacRemove ohne verfallene Zusage löscht nichts', () => {
    const weeks = buildDemoWeeks()
    const map = { '2026-09-07|mid|part|bleibt|0': 'bestätigt' as const }
    persist(st({ weeks, confirmations: map }), st({ weeks, confirmations: map }), {
      type: 'lacRemove',
      si: 0,
      ii: 1,
    })
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('lacAdd/talkEdit/openingSong → saveWeek der aktuellen Woche', () => {
    const next = st()
    for (const action of [
      { type: 'lacAdd', si: 0, title: 'T' },
      { type: 'talkEdit', si: 0, ii: 0, title: 'T' },
      { type: 'openingSong', song: '5' },
    ] as AppAction[]) {
      vi.clearAllMocks()
      persist(st(), next, action)
      expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks[0], [])
    }
  })

  it('addImportedWeek speichert die letzte Woche', () => {
    const neu = { range: 'Neu' } as Week
    const next = st({ weeks: [...buildDemoWeeks(), neu] })
    persist(st(), next, { type: 'addImportedWeek', week: neu })
    expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks.at(-1), [])
  })

  it('mergeWeekAlt speichert die betroffene Woche', () => {
    const next = st()
    persist(st(), next, { type: 'mergeWeekAlt', start: next.weeks[1]!.start!, alt: {} })
    expect(saveWeek).toHaveBeenCalledWith('c1', next.weeks[1], [])
  })
})

/*
 * Ein Index aus einer Aktion muss nicht mehr im geladenen Fenster stehen — eine
 * Lücke (T35), eine Woche, die zwischen Auswahl und Speichern herausgerutscht
 * ist. `weeks[wi]` ist dann undefined. Ungeprüft ging genau das an saveWeek,
 * und die liest als Erstes `week.stub`: TypeError mitten im Dispatch. Deshalb
 * hier für jeden Weg eine Probe mit einem Index, den es nicht gibt (T42).
 */
describe('Index außerhalb des Fensters', () => {
  const WEIT_DRAUSSEN = 99

  it('assign auf eine Woche, die es nicht gibt, schreibt nichts', () => {
    const sel = { kind: 'part', wi: WEIT_DRAUSSEN, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' } as const
    const weeks = buildDemoWeeks() // geteilt: unberührte Wochen sind identisch
    const prev = st({ weeks, slotSel: sel })
    expect(() => persist(prev, st({ weeks, slotSel: sel }), { type: 'assign', name: 'A' })).not.toThrow()
    expect(saveWeek).not.toHaveBeenCalled()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('assign auf einen Treffpunkt, den es nicht gibt, schreibt nichts', () => {
    const sel = { kind: 'fs', wi: WEIT_DRAUSSEN, instId: 'x', label: '', priv: null, groups: false } as const
    // Geteilt wie oben: Seit dem 16.10.2026 schreibt der Block unter dem Switch
    // jede Treffpunkt-Woche, deren Referenz sich geändert hat.
    const weeks = buildDemoWeeks()
    const fsWeeks = buildDemoFsWeeks()
    persist(st({ weeks, fsWeeks, slotSel: sel }), st({ weeks, fsWeeks, slotSel: sel }), { type: 'assign', name: 'A' })
    expect(saveFsWeek).not.toHaveBeenCalled()
  })

  it('mergeWeekAlt auf eine Woche, die es nicht gibt, schreibt nichts', () => {
    const weeks = buildDemoWeeks() // geteilt: unberührte Wochen sind identisch
    persist(st({ weeks }), st({ weeks }), { type: 'mergeWeekAlt', start: '2099-01-05', alt: {} })
    expect(saveWeek).not.toHaveBeenCalled()
  })

  it('fsInstUpdate auf eine Woche, die es nicht gibt, schreibt nichts', () => {
    const weeks = buildDemoWeeks()
    const fsWeeks = buildDemoFsWeeks()
    persist(st({ weeks, fsWeeks }), st({ weeks, fsWeeks }), { type: 'fsInstUpdate', wi: WEIT_DRAUSSEN, id: 'x', patch: {} })
    // Gebündelt: erst das Verlassen der Ansicht schreibt, was aussteht.
    persist(st({ weeks, fsWeeks }), st({ weeks, fsWeeks }), { type: 'navigate', screen: 'start' })
    expect(saveFsWeek).not.toHaveBeenCalled()
  })

  it('lacMove/lacAdd auf einen Abschnitt, den es nicht gibt, stürzt nicht ab', () => {
    // Die Woche gibt es, den Abschnitt nicht: hier bricht die Kette erst im
    // zweiten Glied — die Woche wird gespeichert, die Bestätigungsrechnung
    // entfällt.
    const next = st()
    expect(() =>
      persist(st(), next, { type: 'lacMove', si: WEIT_DRAUSSEN, ii: 0, dir: 1 }),
    ).not.toThrow()
    vi.clearAllMocks()
    expect(() =>
      persist(st(), next, { type: 'lacAdd', si: WEIT_DRAUSSEN, title: 'T' }),
    ).not.toThrow()
    // Weder Einfügen noch Verschieben rührt eine Bestätigung an: Der Schlüssel
    // trägt die Kennung des Punkts, nicht seine Position.
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('addImportedWeek ohne eine einzige Woche schreibt nichts', () => {
    const neu = { range: 'Neu' } as Week
    persist(st({ weeks: [] }), st({ weeks: [] }), { type: 'addImportedWeek', week: neu })
    expect(saveWeek).not.toHaveBeenCalled()
  })
})

describe('Personen (inkl. Debounce)', () => {
  it('addPerson → savePerson sofort, ohne Vorher: Die Zeile ist neu', () => {
    const p = DEMO_PERSONS[0]!
    persist(st(), st(), { type: 'addPerson', person: p })
    expect(savePerson).toHaveBeenCalledWith('c1', p, undefined)
  })

  it('updatePerson schreibt gebündelt (Debounce, nach 600 ms) — gegen den Stand davor', () => {
    const p = DEMO_PERSONS[0]!
    const neu = { ...p, female: true }
    persist(st(), st({ persons: [neu, ...DEMO_PERSONS.slice(1)] }), { type: 'updatePerson', id: p.id, patch: { female: true } })
    expect(savePerson).not.toHaveBeenCalled() // noch nicht
    vi.advanceTimersByTime(600)
    expect(savePerson).toHaveBeenCalledWith('c1', neu, p)
  })

  /*
   * Hinaus gehen nur die geänderten Spalten (`savePerson`). Im Bündel zählt
   * deshalb der **älteste** Stand: Verglichen mit dem nach dem ersten
   * Tastenanschlag fehlte, was dieser geändert hat.
   */
  it('mehrere Änderungen in einem Bündel: der neueste Stand gegen den ältesten', () => {
    const p = DEMO_PERSONS[0]!
    const mit = (person: typeof p) => st({ persons: [person, ...DEMO_PERSONS.slice(1)] })
    const erst = { ...p, ln: 'A' }
    const dann = { ...erst, female: true }
    persist(mit(p), mit(erst), { type: 'updatePerson', id: p.id, patch: { ln: 'A' } })
    persist(mit(erst), mit(dann), { type: 'updatePerson', id: p.id, patch: { female: true } })
    vi.advanceTimersByTime(600)
    expect(savePerson).toHaveBeenCalledTimes(1)
    expect(savePerson).toHaveBeenCalledWith('c1', dann, p)
  })

  /*
    Gebündelt wird je **Woche**, nicht je Index (T66).

    Der Unterschied wird erst sichtbar, wenn sich die geladene Menge zwischen
    zwei Änderungen verschiebt — beim stillen Nachladen nach einem
    Schreibkonflikt etwa, das eine ältere Woche mitbringt. Dieselbe Woche steht
    dann an einem anderen Index. Über den Index gebündelt lägen zwei Einträge in
    der Warteschlange, und der ältere schriebe seine überholte Fassung
    hinterher; über die Kennung gebündelt bleibt es bei einem.
  */
  it('bündelt dieselbe Woche auch dann, wenn ihr Index sich verschoben hat', () => {
    const p = DEMO_PERSONS[0]!
    const [w0, w1] = [buildDemoWeeks()[0]!, buildDemoWeeks()[1]!]
    const aendern = (w: Week): Week => ({ ...w, book: `${w.book}!` })
    // Erst steht w1 an Index 1 …
    const vorher = st({ weeks: [w0, w1] })
    const neuer1 = aendern(w1)
    persist(vorher, st({ weeks: [w0, neuer1] }), { type: 'updatePerson', id: p.id, patch: { ln: 'A' } })
    // … dann ist w0 aus dem Fenster gerutscht und w1 steht an Index 0.
    const neuer2 = aendern(neuer1)
    persist(st({ weeks: [neuer1] }), st({ weeks: [neuer2] }), { type: 'updatePerson', id: p.id, patch: { ln: 'B' } })

    vi.advanceTimersByTime(600)
    expect(saveWeek).toHaveBeenCalledTimes(1)
    expect(saveWeek).toHaveBeenCalledWith('c1', neuer2, [])
  })

  /*
   * **Sofort überholt das Bündel** (15.10.2026) — für die Wochen der
   * Zusammenkünfte wie für die Treffpunkte. Eine neue Zusammenkunftszeit zieht
   * die Endzeiten aller Wochen nach und wartet gebündelt; wer in den 600 ms
   * danach in derselben Woche zuteilt, schreibt sie sofort. Die wartende
   * Fassung ging bis dahin hinterher und nahm die Zuteilung still zurück.
   */
  it('ein Schreiben sofort nimmt die wartende Fassung derselben Woche mit', () => {
    const p = DEMO_PERSONS[0]!
    const w = buildDemoWeeks()[0]!
    const umbenannt: Week = { ...w, book: `${w.book}!` }
    persist(st({ weeks: [w] }), st({ weeks: [umbenannt] }), { type: 'updatePerson', id: p.id, patch: { ln: 'A' } })
    const zugeteilt: Week = { ...umbenannt, range: `${w.range}?` }
    const sel = { kind: 'part', wi: 0, tab: 'mid', si: 1, ii: 1, ni: 0, priv: null, groups: false, label: 'X' } as const
    persist(st({ weeks: [umbenannt], slotSel: sel }), st({ weeks: [zugeteilt] }), { type: 'assign', name: 'A' })
    expect(saveWeek).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(600)
    expect(saveWeek).toHaveBeenCalledTimes(1)
    expect(saveWeek).toHaveBeenCalledWith('c1', zugeteilt, [])
  })

  /*
   * **Neu geladen: Was gebündelt wartete, fällt weg** (15.10.2026).
   *
   * Ein Konflikt lädt mitten in der Arbeit nach. Wer dabei weitertippte, dessen
   * Änderung wartete auf dem **alten** Stand — und ging nach dem Laden mit dem
   * **frischen** Stand hinaus (`saveWeek` nimmt den jüngsten). Damit schrieb
   * sie still über das, was das Laden gerade gebracht hatte: die Woche, die ein
   * anderer Planer eben geändert hat. Genau das soll der Stand verhindern (T39).
   */
  it('ein Neuladen verwirft, was gebündelt wartete — Woche, Person, Treffpunkte und ihre Zusagen', () => {
    const p = DEMO_PERSONS[0]!
    const w = buildDemoWeeks()[0]!
    const umbenannt: Week = { ...w, book: `${w.book}!` }
    const fsVorher = buildDemoFsWeeks()
    const fsNachher = buildDemoFsWeeks()
    fsNachher[0] = []
    const vorher = st({ weeks: [w], fsWeeks: fsVorher, confirmations: { [fsTaskKey(w.start, 'x')]: 'bestätigt' } })
    const nachher = st({ weeks: [umbenannt], fsWeeks: fsNachher, persons: [{ ...p, ln: 'A' }, ...DEMO_PERSONS.slice(1)], confirmations: {} })
    persist(vorher, nachher, { type: 'updatePerson', id: p.id, patch: { ln: 'A' } })
    persist(nachher, st({ weeks: [w] }), { type: 'hydrate', payload: {} } as unknown as AppAction)
    vi.advanceTimersByTime(600)
    expect(saveWeek).not.toHaveBeenCalled()
    expect(savePerson).not.toHaveBeenCalled()
    expect(saveFsWeek).not.toHaveBeenCalled()
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })

  it('beim Verlassen der App geht hinaus, was wartet (`ausstehendesSchreiben`)', () => {
    const p = DEMO_PERSONS[0]!
    const neu = { ...p, female: true }
    persist(st(), st({ persons: [neu, ...DEMO_PERSONS.slice(1)] }), { type: 'updatePerson', id: p.id, patch: { female: true } })
    ausstehendesSchreiben()
    expect(savePerson).toHaveBeenCalledWith('c1', neu, p)
    vi.advanceTimersByTime(600)
    expect(savePerson).toHaveBeenCalledTimes(1)
  })

  it('updatePerson mit Admin-Recht spiegelt die Konten sofort', () => {
    const p = DEMO_PERSONS[0]!
    const next = st({
      members: [{ userId: 'm1', email: '', personId: p.id, admin: true, zuteiler: false }, { userId: 'u1', email: '', personId: p.id, admin: true, zuteiler: false }],
    })
    persist(st(), next, { type: 'updatePerson', id: p.id, patch: { adminVorgemerkt: true } })
    expect(saveMemberRow).toHaveBeenCalledTimes(1) // eigenes Konto (u1) ausgenommen
  })

  it('updatePerson mit Planer-Recht (zuteiler) spiegelt ebenso — dieselbe Zeile, beide Rechte', () => {
    const p = DEMO_PERSONS[0]!
    const konto = { userId: 'm1', email: '', personId: p.id, admin: false, zuteiler: false }
    const next = st({ members: [{ ...konto, zuteiler: true }] })
    persist(st({ members: [konto] }), next, { type: 'updatePerson', id: p.id, patch: { zuteilerVorgemerkt: true } })
    // Mit dem Stand davor: Hinaus geht nur das Recht, das sich geändert hat.
    expect(saveMemberRow).toHaveBeenCalledWith(next.members[0]!, konto)
  })

  it('Verlassen der Ansicht holt die gebündelten Saves sofort nach', () => {
    const p = DEMO_PERSONS[0]!
    persist(st(), st(), { type: 'updatePerson', id: p.id, patch: { female: true } })
    expect(savePerson).not.toHaveBeenCalled()
    persist(st(), st(), { type: 'navigate', screen: 'programm' })
    expect(savePerson).toHaveBeenCalledTimes(1)
  })

  /*
    Ein Gruppenwechsel beendet das Amt in der alten Gruppe (14.10.2026) — im
    Zustand macht das der Reducer, in der Datenbank dieser Weg: Die Gruppe ist
    eine eigene Zeile. Ohne ihn stünde der Aufseher nach dem nächsten Laden
    wieder da und plante eine Gruppe, der er nicht mehr angehört
    (`eigene_gruppen()`). Demo: Manfred Albrecht (p1) ist Aufseher von Gruppe 1.
  */
  it('die Planer-Notiz geht sofort hinaus — so, wie der Reducer sie bereinigt hat', () => {
    const vorher = st({ planerNotizen: {} })
    const aktion = { type: 'planerNotizSetzen', personId: 'p1', notiz: '  nur in geraden Wochen ' } as const
    persist(vorher, reducer(vorher, aktion), aktion)
    expect(savePlanerNotiz).toHaveBeenCalledExactlyOnceWith('c1', 'p1', 'nur in geraden Wochen')
    // Keine Person wird dafür geschrieben: Die Notiz steht in ihrer eigenen Tabelle.
    expect(savePerson).not.toHaveBeenCalled()
  })

  it('eine geleerte Notiz geht als leere hinaus — die Schreibschicht löscht die Zeile', () => {
    const vorher = st({ planerNotizen: { p1: 'alt' } })
    const aktion = { type: 'planerNotizSetzen', personId: 'p1', notiz: '   ' } as const
    persist(vorher, reducer(vorher, aktion), aktion)
    expect(savePlanerNotiz).toHaveBeenCalledExactlyOnceWith('c1', 'p1', '')
  })

  it('unverändert geht nichts hinaus', () => {
    const vorher = st({ planerNotizen: { p1: 'alt' } })
    const aktion = { type: 'planerNotizSetzen', personId: 'p1', notiz: 'alt ' } as const
    persist(vorher, reducer(vorher, aktion), aktion)
    expect(savePlanerNotiz).not.toHaveBeenCalled()
  })

  /** Ausführen wie die App: erst der Reducer, dann das Speichern. */
  function tue(vorher: AppState, aktion: AppAction): AppState {
    const nachher = reducer(vorher, aktion)
    persist(vorher, nachher, aktion)
    return nachher
  }

  it('wer schnell mehrmals auf + tippt, schickt nur die letzte Wahl — sonst sicherte nichts die Reihenfolge', () => {
    let s = tue(st(), { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: { alle: 2, ab: '2026-09-07' } } })
    s = tue(s, { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: { alle: 3, ab: '2026-09-07' } } })
    s = tue(s, { type: 'wannRegelSetzen', personId: 'p1', regel: { wochen: { alle: 3, ab: '2026-09-07' }, tab: 'mid' } })
    expect(saveWannRegel).not.toHaveBeenCalled()
    vi.advanceTimersByTime(600)
    expect(saveWannRegel).toHaveBeenCalledExactlyOnceWith('c1', 'p1', { wochen: { alle: 3, ab: '2026-09-07' }, tab: 'mid' })
    // Zurück auf „Jede Woche" und „Beide": Die leere Regel geht hinaus — die Schreibschicht löscht die Zeile.
    tue(s, { type: 'wannRegelSetzen', personId: 'p1', regel: {} })
    vi.advanceTimersByTime(600)
    expect(saveWannRegel).toHaveBeenLastCalledWith('c1', 'p1', {})
    expect(savePerson).not.toHaveBeenCalled()
  })

  it('beim Verlassen der Ansicht geht die Wahl sofort hinaus', () => {
    const s = tue(st(), { type: 'wannRegelSetzen', personId: 'p1', regel: { tab: 'we' } })
    persist(s, s, { type: 'navigate', screen: 'start' })
    expect(saveWannRegel).toHaveBeenCalledExactlyOnceWith('c1', 'p1', { tab: 'we' })
  })

  it('wird die Person entfernt, geht ihre wartende Wahl nicht mehr hinaus — die Zeile zeigte ins Leere', () => {
    const s = tue(st(), { type: 'wannRegelSetzen', personId: 'p1', regel: { tab: 'we' } })
    persist(s, s, { type: 'removePerson', id: 'p1' })
    vi.advanceTimersByTime(600)
    expect(saveWannRegel).not.toHaveBeenCalled()
  })

  it('ein Paar geht sofort hinaus, in fester Folge — egal, bei wem man es einträgt', () => {
    let s = tue(st(), { type: 'nichtZusammen', personId: 'p2', mit: 'p1', an: true })
    expect(saveNichtZusammen).toHaveBeenCalledExactlyOnceWith('c1', ['p1', 'p2'], true)
    s = tue(s, { type: 'nichtZusammen', personId: 'p1', mit: 'p2', an: false })
    expect(saveNichtZusammen).toHaveBeenLastCalledWith('c1', ['p1', 'p2'], false)
    // Was schon so ist, schreibt nichts.
    tue(s, { type: 'nichtZusammen', personId: 'p1', mit: 'p2', an: false })
    expect(saveNichtZusammen).toHaveBeenCalledTimes(2)
  })

  it('ein Gruppenwechsel schreibt nur die Person — das Amt in der alten Gruppe beendet die Datenbank', () => {
    // Die Gruppen ändert nur der Admin, die Person auch der Planer: Schriebe
    // die App die Gruppe, prallte das beim Planer still ab (RLS trifft keine
    // Zeile). Der Trigger `aemter_beenden` tut es für beide — gemessen in
    // `supabase/planer-personen-rechte.test.ts`.
    const vorher = st({ groups: [...DEMO_GROUPS] })
    const aktion = { type: 'updatePerson', id: 'p1', patch: { grp: 'g2' } } as const
    const nachher = reducer(vorher, aktion)
    // Die Anzeige rechnet das Ende des Amts trotzdem gleich mit.
    expect(nachher.groups[0]?.overseerId).toBeNull()
    persist(vorher, nachher, aktion)
    expect(saveGroupRow).not.toHaveBeenCalled()
  })

  it('jede andere Änderung an der Person schreibt keine Gruppe', () => {
    const vorher = st({ groups: [...DEMO_GROUPS] })
    const aktion = { type: 'updatePerson', id: 'p1', patch: { female: true } } as const
    persist(vorher, reducer(vorher, aktion), aktion)
    expect(saveGroupRow).not.toHaveBeenCalled()
  })

  it('removePerson löscht die Zeile und nimmt ihr Konto mit', () => {
    persist(
      st({ members: [{ userId: 'm1', email: '', personId: 'p1', admin: false, zuteiler: false }] }),
      st(),
      { type: 'removePerson', id: 'p1' },
    )
    expect(deletePersonRow).toHaveBeenCalledWith('p1')
    // Seit dem 21.10.2026 geht die Mitgliedschaft mit — das Konto löscht die
    // Datenbank mit ihr (`members_konto_loeschen`). Bis dahin nullte der
    // Fremdschlüssel nur die Person (seit T105; davor ein Schreibvorgang von
    // Hand), und das Konto sah weiter alles.
    expect(deleteMemberRow).toHaveBeenCalledWith('m1')
    expect(saveMemberRow).not.toHaveBeenCalled()
  })

  it('removePerson der eigenen Person lässt das eigene Konto stehen — sich selbst entfernen sperrt die Datenbank', () => {
    persist(
      st({ members: [{ userId: 'u1', email: '', personId: 'p1', admin: true, zuteiler: false }] }),
      st(),
      { type: 'removePerson', id: 'p1' },
    )
    expect(deletePersonRow).toHaveBeenCalledWith('p1')
    expect(deleteMemberRow).not.toHaveBeenCalled()
  })
})

describe('Die Mock-Liste deckt jeden Schreibweg ab', () => {
  /*
   * Der Kopf dieser Datei verspricht: „**Jede** Funktion, die `persist` aufruft,
   * ist darunter überschrieben. Bliebe eine übrig, liefe sie gegen den leeren
   * Supabase-Stub und flöge."
   *
   * Das war eine **handgepflegte Liste** — und die verlor am 18. September 2026
   * prompt zwei Einträge (`saveFamily`, `deleteHouseholdRow`), ohne dass etwas
   * rot wurde: Solange kein Test die Aktion auslöst, fällt die Lücke nicht auf.
   * Sie fällt dem auf die Füße, der **den nächsten** Test schreibt.
   *
   * Statt der Liste steht hier jetzt die Frage selbst: Ist alles, was
   * `persist.ts` aus `lib/daten/` holt, eine Attrappe?
   */
  const QUELLE = import.meta.glob('./persist.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>
  /** Die Module der Datenschicht, wie die Attrappen oben sie liefern. */
  const DATENSCHICHT = import.meta.glob<Record<string, unknown>>(['../lib/daten/*.ts', '!../lib/daten/*.test.ts'], { eager: true })

  it('jeder Import aus lib/daten ist eine Attrappe', () => {
    const quelle = Object.values(QUELLE)[0] ?? ''
    // `[^}]*`, nicht `[\s\S]*?`: Das faule Muster begann beim ersten
    // `import {` der Datei und schluckte alle Importe bis zu diesem — ein
    // einzelner Name aus einem anderen Modul galt dann als Import aus lib/daten/
    // (5.10.2026, damals ein Helfer des öffentlichen Zeugnisgebens).
    const bloecke = [...quelle.matchAll(/import \{([^}]*)\} from '\.\.\/lib\/daten\/(\w+)'/g)]
    expect(bloecke.length, 'Import-Blöcke aus lib/daten/ nicht gefunden — Muster nachziehen').toBeGreaterThan(5)
    const namen = bloecke.flatMap(([, block = '', modul]) =>
      block
        .split(',')
        .map((n) => n.trim())
        .filter((n) => /^[a-zA-Z]\w*$/.test(n))
        .map((n) => [n, `../lib/daten/${modul}.ts`] as const),
    )
    expect(namen.length).toBeGreaterThan(20)
    const echt = namen.filter(([n, pfad]) => {
      const wert = DATENSCHICHT[pfad]?.[n]
      // Nicht gefunden zählt mit — sonst prüfte ein Glob, der das Modul verfehlt, still nichts.
      return wert === undefined || (typeof wert === 'function' && !vi.isMockFunction(wert))
    })
    expect(echt, 'nicht überschrieben — liefe gegen den leeren Supabase-Stub').toEqual([])
  })
})

describe('Haushalte: erst die Zeile, dann die Person', () => {
  /*
   * Ein Haushalt ist seit T105 eine **eigene Zeile**, auf die `persons.fam` per
   * Fremdschlüssel zeigt. Damit hat dieser eine Schreibweg eine Reihenfolge,
   * die alle anderen hier nicht haben (sie sind „abschicken und weitergehen"):
   * Ginge die Person zuerst hinaus, wiese die Datenbank sie ab — und weil
   * nichts auf die Antwort wartet, bliebe davon nur ein Fehler-Toast.
   *
   * Deshalb `saveFamily` statt `savePerson`: Die Funktion hält die Reihenfolge
   * ein, und dieser Test hält fest, dass sie gerufen wird.
   */
  const mitFam = (id: string, fam: string | null) => ({
    ...DEMO_PERSONS.find((p) => p.id === id)!,
    fam,
  })

  it('verbinden schreibt Haushalt und Personen gemeinsam', () => {
    const prev = st()
    const next = st({
      persons: prev.persons.map((p) => (p.id === 'p1' || p.id === 'p2' ? { ...p, fam: 'h1' } : p)),
    })
    persist(prev, next, { type: 'setFamily', id: 'p1', memberId: 'p2', add: true })
    expect(saveFamily).toHaveBeenCalledWith('c1', 'h1', [mitFam('p1', 'h1'), mitFam('p2', 'h1')])
    // Nicht einzeln: ein `savePerson` daneben liefe an der Reihenfolge vorbei.
    expect(savePerson).not.toHaveBeenCalled()
  })

  it('der letzte Bewohner nimmt den Haushalt mit', () => {
    const prev = st({ persons: st().persons.map((p) => (p.id === 'p1' ? { ...p, fam: 'h1' } : p)) })
    const next = st()
    persist(prev, next, { type: 'setFamily', id: 'p1', memberId: 'p1', add: false })
    expect(deleteHouseholdRow).toHaveBeenCalledWith('h1')
  })

  /*
   * **Sofort neben gebündelt**: Eine Änderung an der Person wartet gebündelt —
   * mit dem alten Haushalt. Wird gleich danach eine Familie gewählt, geht der
   * Haushalt sofort hinaus (`saveFamily` schreibt an den Personen nur `fam`),
   * die wartende Änderung hinterher, mit ihren eigenen Spalten. Den Haushalt
   * nimmt sie nicht zurück: Ihr Vorher und ihr Nachher tragen denselben.
   */
  it('was von der Person gebündelt wartete, geht hinter dem Haushalt her — ohne ihn zurückzunehmen', () => {
    const p1 = st().persons.find((p) => p.id === 'p1')!
    const geaendert = st({ persons: st().persons.map((p) => (p.id === 'p1' ? { ...p, female: true } : p)) })
    persist(st(), geaendert, { type: 'updatePerson', id: 'p1', patch: { female: true } })
    const verbunden = st({
      persons: geaendert.persons.map((p) => (p.id === 'p1' || p.id === 'p2' ? { ...p, fam: 'h1' } : p)),
    })
    persist(geaendert, verbunden, { type: 'setFamily', id: 'p1', memberId: 'p2', add: true })
    expect(saveFamily).toHaveBeenCalledWith('c1', 'h1', expect.arrayContaining([{ ...p1, female: true, fam: 'h1' }]))
    vi.advanceTimersByTime(600)
    expect(savePerson).toHaveBeenCalledTimes(1)
    const [, nachher, vorher] = vi.mocked(savePerson).mock.calls[0]!
    expect(nachher).toEqual({ ...p1, female: true })
    expect(vorher?.fam).toBe(nachher.fam)
  })

  it('ohne neuen Haushalt geht die Person einmal hinaus, mit beidem — gegen den Stand vor beidem', () => {
    const beide = st().persons.map((p) => (p.id === 'p1' || p.id === 'p2' ? { ...p, fam: 'h1' } : p))
    const geaendert = st({ persons: beide.map((p) => (p.id === 'p1' ? { ...p, female: true } : p)) })
    persist(st({ persons: beide }), geaendert, { type: 'updatePerson', id: 'p1', patch: { female: true } })
    const getrennt = st({ persons: geaendert.persons.map((p) => (p.id === 'p1' ? { ...p, fam: null } : p)) })
    persist(geaendert, getrennt, { type: 'setFamily', id: 'p1', memberId: 'p1', add: false })
    vi.advanceTimersByTime(600)
    expect(savePerson).toHaveBeenCalledTimes(1)
    expect(savePerson).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ id: 'p1', female: true, fam: null }),
      beide.find((p) => p.id === 'p1'),
    )
  })

  it('wohnt noch jemand darin, bleibt die Zeile stehen', () => {
    const beide = st().persons.map((p) => (p.id === 'p1' || p.id === 'p2' ? { ...p, fam: 'h1' } : p))
    const prev = st({ persons: beide })
    const next = st({ persons: beide.map((p) => (p.id === 'p1' ? { ...p, fam: null } : p)) })
    persist(prev, next, { type: 'setFamily', id: 'p1', memberId: 'p1', add: false })
    expect(deleteHouseholdRow).not.toHaveBeenCalled()
    expect(savePerson).toHaveBeenCalledWith('c1', mitFam('p1', null), mitFam('p1', 'h1'))
  })
})

describe('Ein gelöschter Dienst nimmt seine drei Spuren mit', () => {
  /*
   * Bereich bei jeder Person, Platzreihe in jeder Woche, Bestätigungen der
   * Plätze — alle drei liegen in JSONB, die Datenbank räumt hier also nichts.
   * Bis T105 blieb alles stehen, und beim Wiederanlegen desselben Schlüssels
   * kamen die alten Freigaben lautlos zurück (siehe `data/dienste.ts`).
   */
  const ohneTon = (s: AppState): AppState => ({
    ...s,
    services: s.services.filter((x) => x.key !== 'ton'),
    confirmations: Object.fromEntries(
      Object.entries(s.confirmations).filter(([k]) => !k.includes('|helper|ton|')),
    ),
    persons: s.persons.map((p) => {
      if (!('svc:ton' in p.priv)) return p
      const { 'svc:ton': _weg, ...priv } = p.priv
      return { ...p, priv }
    }),
    weeks: s.weeks.map((w) => {
      const mid = { ...w.mid, helpers: { ...w.mid.helpers } }
      const we = { ...w.we, helpers: { ...w.we.helpers } }
      delete mid.helpers.ton
      delete we.helpers.ton
      return { ...w, mid, we }
    }),
  })

  it('schreibt die geänderten Personen und Wochen und räumt die Zusagen ab', async () => {
    const prev = st({ confirmations: { '2026-09-07|mid|helper|ton|0': 'bestätigt' } })
    persist(prev, ohneTon(prev), { type: 'removeService', key: 'ton' })
    expect(deleteServiceRow).toHaveBeenCalledWith('c1', 'ton')
    // Die Personen mit dem Bereich — und nur die.
    const personen = vi.mocked(savePerson).mock.calls.map((c) => c[1].id)
    const erwartet = prev.persons.filter((p) => 'svc:ton' in p.priv).map((p) => p.id)
    expect(personen.sort()).toEqual(erwartet.sort())
    expect(personen.length).toBeGreaterThan(0)
    // Die Wochen mit der Platzreihe — gebündelt wie jede Wochen-Änderung.
    vi.advanceTimersByTime(600)
    expect(vi.mocked(saveWeek).mock.calls.length).toBeGreaterThan(0)
    // Und die Bestätigungen dieser Plätze — mit dem Schreiben ihrer Woche.
    const keys = vi.mocked(saveWeek).mock.calls.flatMap((c) => c[2] ?? [])
    expect(keys.some((k) => k.includes('|helper|ton|'))).toBe(true)
    expect(deleteConfirmationRows).not.toHaveBeenCalled()
  })
})

describe('Abwesenheiten / Dienste / Gruppen', () => {
  it('addAbsence / removeAbsence', () => {
    const abs = { id: 'a1', personId: 'p9', userId: 'u1', from: '', to: '', reason: '' }
    persist(st(), st(), { type: 'addAbsence', absence: abs })
    expect(saveAbsence).toHaveBeenCalledWith('c1', abs)
    persist(st(), st(), { type: 'removeAbsence', id: 'a1' })
    expect(deleteAbsenceRow).toHaveBeenCalledWith('a1')
  })

  it('addAbsence für eine ANDERE Person geht auch an diese Person', () => {
    /*
     * Der Planer trägt im Personen-Detail für jemand anderen ein. Die
     * Effekt-Schicht hat dabei früher `state.personId` mitgegeben — die eigene
     * Person des Angemeldeten. Die Zeile wäre auf dem Planer gelandet, und
     * gemerkt hätte es niemand: In seiner Liste taucht sie nicht auf (die
     * filtert seit T93 über die Person), beim Gemeinten auch nicht.
     */
    const fremd = { id: 'a2', personId: 'p-anders', userId: 'u1', from: '', to: '', reason: '' }
    persist(st(), st(), { type: 'addAbsence', absence: fremd })
    expect(saveAbsence).toHaveBeenCalledWith('c1', fremd)
  })

  it('addService / changeServiceCount / removeService', () => {
    const svc = { key: 'neu', name: 'N', count: 1, groups: false }
    persist(st(), st({ services: [...DEMO_SERVICES, svc] }), { type: 'addService', service: svc })
    expect(saveService).toHaveBeenCalledWith('c1', svc, DEMO_SERVICES.length)
    vi.clearAllMocks()
    const [erster, ...rest] = DEMO_SERVICES
    const mehr = { ...erster!, count: erster!.count + 1 }
    persist(st(), st({ services: [mehr, ...rest] }), { type: 'changeServiceCount', key: mehr.key, delta: 1 })
    expect(saveService).toHaveBeenCalledWith('c1', mehr, 0, { eintrag: erster, position: 0 })
    // Umbenennen: dieselbe Zeile, mit dem Stand davor — hinaus geht nur der Name.
    vi.clearAllMocks()
    const umbenannt = { ...erster!, name: 'Empfang' }
    persist(st(), st({ services: [umbenannt, ...rest] }), { type: 'renameService', key: umbenannt.key, name: 'Empfang' })
    expect(saveService).toHaveBeenCalledWith('c1', umbenannt, 0, { eintrag: erster, position: 0 })
    expect(deleteServiceRow).not.toHaveBeenCalled()
    persist(st(), st(), { type: 'removeService', key: 'x' })
    expect(deleteServiceRow).toHaveBeenCalledWith('c1', 'x')
  })

  it('addGroup / updateGroup / removeGroup (inkl. grp-Auflösung)', () => {
    /*
      **Die Position gehört dazu.** Geladen werden die Gruppen
      `.order('position')`; stünden alle auf 0, entschiede die Ablage der
      Datenbank über die Reihenfolge — und ein `update` schreibt eine neue
      Version der Zeile, meist ans Ende. „Gruppe 2" stünde danach hinter
      „Gruppe 4", und die Reinigung rotierte ab da in einer anderen Folge
      (`groups[weekIndex % groups.length]`).
    */
    const g = { id: 'g9', name: 'G', overseerId: null, assistantId: null }
    const g0 = { id: 'g0', name: 'A', overseerId: null, assistantId: null }
    persist(st({ groups: [g0] }), st({ groups: [g0, g] }), { type: 'addGroup', group: g })
    expect(saveGroupRow).toHaveBeenCalledWith('c1', g, 1) // hinten angehängt
    persist(st({ groups: [g0, g] }), st({ groups: [g0, { ...g, overseerId: 'p1' }] }), { type: 'updateGroup', id: 'g9', patch: { overseerId: 'p1' } })
    // Bleibt, wo sie war — und mit dem Stand davor: Hinaus geht nur der Aufseher.
    expect(saveGroupRow).toHaveBeenCalledWith('c1', { ...g, overseerId: 'p1' }, 1, { eintrag: g, position: 1 })
    // removeGroup: ein Mitglied hatte grp='g9', jetzt null → savePersonGroup
    const before = { id: 'pm', grp: 'g9' } as never
    const after = { id: 'pm', grp: null } as never
    persist(st({ persons: [before] }), st({ persons: [after] }), { type: 'removeGroup', id: 'g9' })
    expect(deleteGroupRow).toHaveBeenCalledWith('g9')
    expect(savePersonGroup).toHaveBeenCalledWith(after)
  })

  it('Löschen aus der Mitte nummeriert die Nachrücker neu', () => {
    /*
      **Sonst wird dieselbe Nummer zweimal vergeben.** Die Position ist der
      Index in der Liste. Fällt die zweite von vieren weg und bleiben die alten
      Nummern stehen (0, 2, 3), bekommt die nächste **neu angelegte** Gruppe
      `Länge − 1` = 3 — also die der letzten. `.order('position')` ist damit
      für zwei Zeilen unentschieden: Die Reihenfolge kann beim nächsten Laden
      kippen, und mit ihr die Reinigungs-Rotation, die über sie läuft.

      Geschrieben wird nur, was wirklich verrutscht ist: Der Reducer filtert,
      unberührte Einträge behalten ihre Referenz.
    */
    const grp = (id: string) => ({ id, name: id.toUpperCase(), overseerId: null, assistantId: null })
    const vorher = [grp('a'), grp('b'), grp('c'), grp('d')]
    const nachher = vorher.filter((g) => g.id !== 'b')

    persist(st({ groups: vorher }), st({ groups: nachher }), { type: 'removeGroup', id: 'b' })

    expect(deleteGroupRow).toHaveBeenCalledWith('b')
    // „a" steht weiter auf 0 und wird nicht angefasst.
    expect(saveGroupRow).toHaveBeenCalledTimes(2)
    expect(saveGroupRow).toHaveBeenCalledWith('c1', nachher[1], 1, { eintrag: nachher[1], position: 2 })
    expect(saveGroupRow).toHaveBeenCalledWith('c1', nachher[2], 2, { eintrag: nachher[2], position: 3 })
  })

  it('dasselbe bei den Diensten — dieselbe Nummerierung, dieselbe Lücke', () => {
    const svc = (key: string) => ({ key, name: key, count: 1, groups: false })
    const vorher = [svc('a'), svc('b'), svc('c')]
    const nachher = vorher.filter((x) => x.key !== 'a')

    persist(st({ services: vorher }), st({ services: nachher }), { type: 'removeService', key: 'a' })

    expect(deleteServiceRow).toHaveBeenCalledWith('c1', 'a')
    expect(saveService).toHaveBeenCalledTimes(2)
    expect(saveService).toHaveBeenCalledWith('c1', nachher[0], 0, { eintrag: nachher[0], position: 1 })
    expect(saveService).toHaveBeenCalledWith('c1', nachher[1], 1, { eintrag: nachher[1], position: 2 })
  })

  /*
   * **Mit der Gruppe gehen ihre Treffpunkte — auch in der Datenbank.**
   *
   * Die Regeln räumt seit T105 der Fremdschlüssel weg (`fs_rules.grp` →
   * `groups`, `on delete cascade`). Die daraus **erzeugten Wochen**
   * (`fs_weeks`) hängen an keinem: Bliebe ihr Schreiben aus, stünden die
   * Treffpunkte der gelöschten Gruppe nach dem nächsten Laden wieder in jeder
   * Woche. Geprüft wird deshalb beides — der Grundplan ohne ihre Regeln und
   * genau die Wochen, in denen sie stand.
   */
  describe('removeGroup und die Treffpunkte der Gruppe', () => {
    const regelIds = (aufruf: unknown[] | undefined) =>
      ((aufruf?.[1] ?? []) as Array<{ id: string }>).map((r) => r.id)

    it('löscht ihre Regeln — schreibt die übrigen nicht — und nur die Wochen, in denen sie stand', () => {
      const prev = st()
      const { fsRules, fsWeeks } = fsGruppeEntfernen(prev.fsRules, prev.fsWeeks, 'g1')
      const next = { ...prev, fsRules, fsWeeks } as AppState

      persist(prev, next, { type: 'removeGroup', id: 'g1' })
      vi.advanceTimersByTime(600)

      const regeln = vi.mocked(saveFsRules).mock.calls
      expect(regeln).toHaveLength(1)
      expect(regelIds(regeln[0])).toEqual([])
      expect(regeln[0]?.[2]).toEqual(['r4'])
      // Woche 3 hat den ersten Samstag im Oktober — dort weichen alle
      // Gruppentreffpunkte dem der Versammlung. Sie bleibt ungeschrieben.
      const wochen = vi.mocked(saveFsWeek).mock.calls.map((c) => c[1])
      expect(wochen).toEqual(prev.weeks.slice(0, 3).map((w) => w.start))
    })

    it('eine Gruppe ohne Treffpunkte schreibt weder Grundplan noch Wochen', () => {
      const prev = st()
      persist(prev, { ...prev } as AppState, { type: 'removeGroup', id: 'g-leer' })
      vi.advanceTimersByTime(600)
      expect(deleteGroupRow).toHaveBeenCalledWith('g-leer')
      expect(saveFsRules).not.toHaveBeenCalled()
      expect(saveFsWeek).not.toHaveBeenCalled()
    })

    it('ein eben noch getippter Ort bringt die Regeln der gelöschten Gruppe nicht zurück', () => {
      /*
        Der Planer ändert den Ort des Gruppentreffpunkts und löscht die Gruppe
        gleich danach. Der Ort liegt noch im Bündel (600 ms). Schriebe das
        Löschen am Bündel vorbei, ginge zuerst der neue Grundplan hinaus und
        danach der gebündelte alte — mit den Regeln der gelöschten Gruppe.
      */
      const prev = st()
      const getippt = {
        ...prev,
        fsRules: prev.fsRules.map((r) => (r.id === 'r4' ? { ...r, place: 'Neuer Ort' } : r)),
      } as AppState
      persist(prev, getippt, { type: 'fsRuleUpdate', id: 'r4', patch: { place: 'Neuer Ort' } })

      const { fsRules, fsWeeks } = fsGruppeEntfernen(getippt.fsRules, getippt.fsWeeks, 'g1')
      persist(getippt, { ...getippt, fsRules, fsWeeks } as AppState, { type: 'removeGroup', id: 'g1' })
      vi.advanceTimersByTime(600)

      // Die getippte Regel liegt im Bündel — sie geht als Löschung hinaus, nicht
      // als Zeile: Geschrieben nach dem Löschen, käme sie sonst zurück.
      const aufrufe = vi.mocked(saveFsRules).mock.calls
      expect(aufrufe.map(regelIds)).toEqual([[]])
      expect(aufrufe[0]?.[2]).toEqual(['r4'])
    })
  })
})

describe('Mitteilungen / Bestätigungen / Einstellungen / Mitglieder', () => {
  it('markAllRead', () => {
    persist(st(), st(), { type: 'markAllRead' })
    expect(markNotificationsRead).toHaveBeenCalledWith('c1', 'u1')
  })

  it('clearNotifs löscht die eigenen Mitteilungen dieser Versammlung (T140)', () => {
    persist(st(), st({ notifs: [] }), { type: 'clearNotifs' })
    expect(deleteNotifications).toHaveBeenCalledWith('c1', 'u1')
    expect(markNotificationsRead).not.toHaveBeenCalled()
  })

  describe('mitteilungGelesen — die angetippte Zeile (4.10.2026)', () => {
    const zeile = (over: Partial<AppState['notifs'][number]> = {}) => ({
      id: 'n1', type: 'zuteilung' as const, title: 'Neue Zuteilung', text: 'x', at: '', read: false, ...over,
    })

    it('schreibt genau diese eine Zeile als gelesen', () => {
      persist(st({ notifs: [zeile()] }), st({ notifs: [zeile({ read: true })] }), { type: 'mitteilungGelesen', id: 'n1' })
      expect(markNotificationRead).toHaveBeenCalledWith('c1', 'u1', 'n1')
      expect(markNotificationsRead).not.toHaveBeenCalled()
    })

    it('eine schon gelesene nicht noch einmal', () => {
      persist(st({ notifs: [zeile({ read: true })] }), st({ notifs: [zeile({ read: true })] }), { type: 'mitteilungGelesen', id: 'n1' })
      expect(markNotificationRead).not.toHaveBeenCalled()
    })

    it('eine hier entstandene nicht — unter ihrer Kennung steht nichts in der Datenbank', () => {
      // Die Planer haben je eine eigene Abschrift (`notify_planners`) mit eigener Kennung.
      persist(st({ notifs: [zeile({ local: true })] }), st({ notifs: [zeile({ local: true, read: true })] }), {
        type: 'mitteilungGelesen',
        id: 'n1',
      })
      expect(markNotificationRead).not.toHaveBeenCalled()
    })

    it('eine unbekannte nicht', () => {
      persist(st({ notifs: [] }), st({ notifs: [] }), { type: 'mitteilungGelesen', id: 'weg' })
      expect(markNotificationRead).not.toHaveBeenCalled()
    })
  })

  it('confirmTask / declineTask schreiben den Status', () => {
    persist(st(), st(), { type: 'confirmTask', id: 'k1' })
    expect(saveConfirmation).toHaveBeenCalledWith('c1', 'u1', 'k1', 'bestätigt')
    persist(st(), st(), { type: 'declineTask', ids: ['k2'] })
    expect(saveConfirmation).toHaveBeenCalledWith('c1', 'u1', 'k2', 'verhindert')
  })

  /*
   * „Rückgängig" nach dem Bestätigen: Gelöscht werden die eigenen Zeilen zu
   * genau den Aufgaben, die der Reducer zurückgenommen hat. Was inzwischen
   * abgesagt ist, behält seine Zeile — sonst stünde eine Absage, von der die
   * Planer schon wissen, in der Datenbank wieder als offen da.
   */
  it('„Rückgängig" löscht die eigene Zusage zu den zurückgenommenen Aufgaben — nicht die zu einer inzwischen abgesagten', () => {
    const vorher = st({ confirmations: { a: 'bestätigt', b: 'bestätigt', c: 'verhindert' } })
    const nachher = st({ confirmations: { c: 'verhindert' } })
    persist(vorher, nachher, { type: 'zusageZurueck', ids: ['a', 'b', 'c'] })
    expect(vi.mocked(zusageZuruecknehmen).mock.calls).toEqual([['c1', 'u1', ['a', 'b']]])
    expect(saveConfirmation).not.toHaveBeenCalled()
  })

  it('„Alle bestätigen" schreibt die Zusage jeder Aufgabe, die offen stand — eine Absage bleibt eine (T121)', () => {
    const aufgabe = (id: string, status: MyTask['status']): MyTask => ({ id, title: 'X', date: 'Di', status, s89: null })
    persist(st({ myTasks: [aufgabe('a', 'offen'), aufgabe('b', 'verhindert'), aufgabe('c', 'offen')] }), st(), {
      type: 'confirmAll',
    })
    expect(vi.mocked(saveConfirmation).mock.calls).toEqual([
      ['c1', 'u1', 'a', 'bestätigt'],
      ['c1', 'u1', 'c', 'bestätigt'],
    ])
  })

  it('Einstellungen → saveSettings, nur was die Aktion geändert hat (15.10.2026)', () => {
    // Bis zum 15.10.2026 gingen bei jeder Einstellung alle Spalten hinaus: Ein
    // zweiter Admin mit älterem Stand schrieb so still zurück, was der erste
    // eben geändert hatte (die Zusätzliche Klasse, die Programmsprachen …).
    const vorher = st({ congLang: 'de', progLangs: ['en'], auxClass: false })
    const faelle: Array<[AppAction, object]> = [
      [{ type: 'changeReminder', key: 'first', delta: -1 }, { reminders: expect.anything() }],
      [{ type: 'toggleReminderRepeat' }, { reminders: expect.anything() }],
      [{ type: 'setCongLang', code: 'fr' }, { congLang: 'fr' }],
      // Die weitere Sprache, die zur Sprache der Versammlung wird, geht mit aus der Liste.
      [{ type: 'setCongLang', code: 'en' }, { congLang: 'en', progLangs: [] }],
      [{ type: 'addProgLang', code: 'es' }, { progLangs: ['en', 'es'] }],
      [{ type: 'removeProgLang', code: 'en' }, { progLangs: [] }],
      [{ type: 'setAuxClass', on: true }, { auxClass: true }],
    ]
    for (const [action, erwartet] of faelle) {
      vi.clearAllMocks()
      persist(vorher, reducer(vorher, action), action)
      expect(saveSettings, action.type).toHaveBeenCalledWith('c1', erwartet)
    }
    // Ändert eine Aktion nichts, geht nichts hinaus.
    vi.clearAllMocks()
    const doppelt: AppAction = { type: 'addProgLang', code: 'en' }
    persist(vorher, reducer(vorher, doppelt), doppelt)
    expect(saveSettings).not.toHaveBeenCalled()
  })

  it('updateCongregation schreibt gebündelt (Debounce) — nur die geänderten Felder (15.10.2026)', () => {
    const vorher = st()
    const name: AppAction = { type: 'updateCongregation', patch: { name: 'Neu' } }
    const mitName = reducer(vorher, name)
    persist(vorher, mitName, name)
    const saal: AppAction = { type: 'updateCongregation', patch: { hall: 'Saal' } }
    persist(mitName, reducer(mitName, saal), saal)
    expect(saveCongregationInfo).not.toHaveBeenCalled()
    vi.advanceTimersByTime(600)
    // Beide Tipp-Änderungen in einem Schreibvorgang — aber ohne die Zeiten, die
    // niemand angefasst hat.
    expect(saveCongregationInfo).toHaveBeenCalledTimes(1)
    expect(saveCongregationInfo).toHaveBeenCalledWith('c1', { name: 'Neu', hall: 'Saal' })
  })

  /*
   * **Getippte Wochenfelder gehen gebündelt hinaus**: Der Grund einer
   * Sonderwoche, der Ort eines Anlasses, Titel und Ort eines weiteren Termins
   * kommen je Tastenanschlag. Einzeln geschrieben ginge dafür jedes Mal die
   * ganze Woche hinaus.
   */
  it.each([
    ['der Grund einer Sonderwoche', (g: string): AppAction => ({ type: 'setAbweichung', tab: 'mid', patch: { reason: g } })],
    ['der Ort eines Anlasses', (g: string): AppAction => ({ type: 'setAnlassTermin', patch: { ort: g } })],
    ['der Titel eines weiteren Termins', (g: string): AppAction => ({ type: 'terminUpdate', id: 't1', patch: { title: g } })],
  ])('%s: je Tastenanschlag gebündelt — einmal, mit dem letzten Stand', (_was, aktion) => {
    const anfang = st({ week: 0 })
    const s0 = reducer(reducer(anfang, { type: 'terminAdd' }), { type: 'setAnlass', art: 'kongress' })
    const termin = s0.weeks[0]?.termine?.[0]?.id ?? 't1'
    let vorher = s0
    for (const g of ['S', 'Sa', 'Saa']) {
      const a = aktion(g)
      const echt = a.type === 'terminUpdate' ? { ...a, id: termin } : a
      const nachher = reducer(vorher, echt)
      persist(vorher, nachher, echt)
      vorher = nachher
    }
    vi.mocked(saveWeek).mockClear()
    vi.advanceTimersByTime(600)
    expect(saveWeek).toHaveBeenCalledTimes(1)
    expect(saveWeek).toHaveBeenCalledWith('c1', vorher.weeks[0], [])
  })

  it('updateCongregation speichert die Wochen, deren Endzeit mitgewandert ist', () => {
    // Die Endzeit steht in der Wochenzeile, nicht in den Einstellungen: ohne
    // dieses saveWeek stünde nach dem nächsten Laden wieder die alte da.
    const prev = st()
    // Nur Position 1 bekommt ein neues Objekt — der Reducer gibt unveränderte
    // Wochen identisch zurück, und genau daran erkennt die Persistenz sie.
    const weeks = [...prev.weeks]
    weeks[1] = { ...weeks[1]!, mid: { ...weeks[1]!.mid, end: 'Ende ca. 20:15' } }
    persist(prev, st({ weeks, congregation: { name: 'K', hall: 'H', times: { mid: { wd: 2, time: '18:30' }, we: { wd: 0, time: '10:00' } } } }), {
      type: 'updateCongregation',
      patch: { times: { mid: { wd: 2, time: '18:30' }, we: { wd: 0, time: '10:00' } } },
    })
    // Gebündelt (T118): Eine Zeitänderung zieht die Endzeit **jeder** geladenen
    // Woche nach, und Stunde und Minute sind zwei Auswahlfelder — sofort
    // geschrieben wären das zweimal bis zu 52 Anfragen.
    expect(saveWeek).not.toHaveBeenCalled()
    vi.advanceTimersByTime(600)
    expect(saveWeek).toHaveBeenCalledTimes(1) // nur die eine geänderte
    expect(saveWeek).toHaveBeenCalledWith('c1', weeks[1], [])
  })

  it('zwei Zeitänderungen kurz nacheinander schreiben jede Woche einmal — mit dem letzten Stand (T118)', () => {
    const prev = st()
    const zeiten = (time: string) => ({ mid: { wd: 2, time }, we: { wd: 0, time: '10:00' } })
    const w1 = [...prev.weeks]
    w1[1] = { ...w1[1]!, mid: { ...w1[1]!.mid, end: 'Ende ca. 20:15' } }
    const w2 = [...w1]
    w2[1] = { ...w2[1]!, mid: { ...w2[1]!.mid, end: 'Ende ca. 20:00' } }
    const mit = (weeks: typeof prev.weeks, time: string) =>
      st({ weeks, congregation: { name: 'K', hall: 'H', times: zeiten(time) } })
    persist(prev, mit(w1, '18:30'), { type: 'updateCongregation', patch: { times: zeiten('18:30') } })
    persist(mit(w1, '18:30'), mit(w2, '18:15'), { type: 'updateCongregation', patch: { times: zeiten('18:15') } })
    vi.advanceTimersByTime(600)
    expect(saveWeek).toHaveBeenCalledTimes(1)
    expect(saveWeek).toHaveBeenCalledWith('c1', w2[1], [])
  })

  it('updateCongregation ohne Zeitänderung schreibt keine Woche', () => {
    const prev = st()
    persist(prev, st({ weeks: prev.weeks, congregation: { name: 'Neu', hall: 'H', times: STANDARD_ZEITEN } }), {
      type: 'updateCongregation',
      patch: { name: 'Neu' },
    })
    expect(saveWeek).not.toHaveBeenCalled()
  })

  it('setAuxClass speichert die Wochen, die es dabei umgebaut hat', () => {
    /*
      Der Schalter steht in den Einstellungen, die Zusätzliche Klasse steht in
      den **Wochen**: `syncAuxSlots` setzt beim Einschalten in jede Woche die
      Marke `auxRatgeber` und nimmt sie beim Ausschalten wieder heraus.

      Genau an dieser Marke erkennen die Edge Functions, ob es die Klasse gibt
      (`zuteilungen.ts`: „if (meeting.auxRatgeber)") — sie kennen die
      Einstellung nicht. Blieb die Marke in der Datenbank stehen, hielten sie
      die Klasse weiter für eingerichtet: Erinnerungen und „Plan senden" gingen
      an einen Raum, den der Planer längst abgeschaltet hatte, und an einen
      Ratgeber, den die App nirgends mehr zeigt.
    */
    const mitKlasse = syncAuxSlots(st().weeks, true)
    const prev = st({ weeks: mitKlasse, auxClass: true })
    const weeks = syncAuxSlots(mitKlasse, false)

    // Gegenprobe: Das Ausschalten hat wirklich Wochen angefasst — sonst prüfte
    // der Test ins Leere.
    const geaendert = weeks.filter((w, i) => w !== prev.weeks[i])
    expect(geaendert.length, 'nichts umgebaut').toBeGreaterThan(0)

    persist(prev, st({ weeks, auxClass: false }), { type: 'setAuxClass', on: false })

    expect(saveSettings).toHaveBeenCalled()
    expect(saveWeek).toHaveBeenCalledTimes(geaendert.length)
    for (const w of geaendert) expect(saveWeek).toHaveBeenCalledWith('c1', w, [])
  })

  it('updateMember / removeMember', () => {
    const m = { userId: 'm1', email: '', personId: null, admin: false, zuteiler: false }
    const admin = { ...m, admin: true }
    persist(st({ members: [m] }), st({ members: [admin] }), { type: 'updateMember', userId: 'm1', patch: { admin: true } })
    expect(saveMemberRow).toHaveBeenCalledWith(admin, m)
    persist(st(), st(), { type: 'removeMember', userId: 'm1' })
    expect(deleteMemberRow).toHaveBeenCalledWith('m1')
  })

  it('mit dem Konto geht der Link der Person — sonst käme sie mit ihm gleich wieder herein', () => {
    const m = { userId: 'm1', email: '', personId: 'p-a', admin: false, zuteiler: false }
    persist(st({ members: [m] }), st(), { type: 'removeMember', userId: 'm1' })
    expect(deleteMemberRow).toHaveBeenCalledWith('m1')
    expect(deleteAnmeldeLink).toHaveBeenCalledWith('p-a')
  })

  it('ein Konto ohne Person hat keinen Link zu löschen', () => {
    const m = { userId: 'm1', email: '', personId: null, admin: false, zuteiler: false }
    persist(st({ members: [m] }), st(), { type: 'removeMember', userId: 'm1' })
    expect(deleteAnmeldeLink).not.toHaveBeenCalled()
  })

  it('ausgestellte Links schreibt die Function selbst — hier geht nichts hinaus', () => {
    const link = { personId: 'p-a', gueltigBis: '2026-10-07T09:00:00.000Z', erstelltAt: '2026-09-07T09:00:00.000Z', gesendetAt: null, benutztAt: null }
    persist(st(), st({ anmeldeLinks: [link] }), { type: 'linksAusgestellt', links: [link] })
    expect(deleteAnmeldeLink).not.toHaveBeenCalled()
    expect(saveMemberRow).not.toHaveBeenCalled()
  })
})

/**
 * **„Nein, danke" auf ein Ersatzgesuch geht ans Konto** (1.11.2026) — damit es
 * auf jedem Gerät gilt. Bis dahin stand es nur im Speicher des Geräts.
 */
describe('„Nein, danke" auf ein Ersatzgesuch', () => {
  const key = '2026-09-07|mid|helper|mik|0'
  const gesuch = { key, svc: 'mik', title: 'Mikrofone', date: '', declinedBy: 'Max Platzhalter', schonHeute: [] }

  it('schreibt Platz und Absagenden des Gesuchs — mit Versammlung und Konto', () => {
    const prev = st({ substituteReqs: [gesuch], abgelehnteGesuche: [] })
    const next = st({ substituteReqs: [{ ...gesuch, abgelehnt: true }], abgelehnteGesuche: ['x'] })
    persist(prev, next, { type: 'gesuchAblehnen', key })
    expect(gesuchAblehnen).toHaveBeenCalledWith('c1', 'u1', key, 'Max Platzhalter')
  })

  it('hat der Reducer nichts vermerkt (schon abgelehnt, Gesuch weg), geht nichts hinaus', () => {
    const s = st({ substituteReqs: [gesuch], abgelehnteGesuche: ['x'] })
    persist(s, s, { type: 'gesuchAblehnen', key })
    persist(st({ substituteReqs: [gesuch] }), st({ substituteReqs: [gesuch], abgelehnteGesuche: ['x'] }), { type: 'gesuchAblehnen', key: 'weg' })
    expect(gesuchAblehnen).not.toHaveBeenCalled()
  })
})

describe('T118: „Doch bestätigen" und die Abwesenheiten einer gelöschten Person', () => {
  const key = '2026-09-07|mid|helper|mik|0'

  it('„Doch bestätigen" nach der Absage eines Hilfsdienstes zieht das Gesuch zurück', () => {
    // Die Zeilen „Ersatz gesucht" stehen in fremden Glocken — nur der Server
    // kann sie entfernen. Bis zum 25.9.2026 tat das allein das Einspringen.
    persist(st({ confirmations: { [key]: 'verhindert' } }), st({ confirmations: { [key]: 'bestätigt' } }), {
      type: 'confirmTask',
      id: key,
    })
    expect(saveConfirmation).toHaveBeenCalledWith('c1', 'u1', key, 'bestätigt')
    expect(substituteWithdraw).toHaveBeenCalledWith(key)
  })

  it('eine erste Bestätigung und ein Programmpunkt ziehen nichts zurück', () => {
    persist(st(), st({ confirmations: { [key]: 'bestätigt' } }), { type: 'confirmTask', id: key })
    persist(st({ confirmations: { k1: 'verhindert' } }), st({ confirmations: { k1: 'bestätigt' } }), {
      type: 'confirmTask',
      id: 'k1',
    })
    expect(substituteWithdraw).not.toHaveBeenCalled()
  })

  it('removePerson löscht die Abwesenheiten der Person — die Datenbank nullt nur die Person', () => {
    const abw = (id: string, personId: string) =>
      ({ id, personId, userId: null, from: '2026-10-01', to: '2026-10-02', reason: '' }) as const
    const prev = st({ absences: [abw('a1', 'p1'), abw('a2', 'p2')] })
    const next = st({
      weeks: prev.weeks,
      fsWeeks: prev.fsWeeks,
      absences: [abw('a2', 'p2')],
      persons: prev.persons.filter((p) => p.id !== 'p1'),
    })
    persist(prev, next, { type: 'removePerson', id: 'p1' })
    expect(deleteAbsenceRow).toHaveBeenCalledTimes(1)
    expect(deleteAbsenceRow).toHaveBeenCalledWith('a1')
  })
})

describe('Mitteilungs-Fanout', () => {
  /** Wie der Reducer sie erzeugt: mit `local`-Kennzeichen und dem Schlüssel der Aufgabe. */
  const hier = {
    id: 'n1', type: 'verhindert' as const, title: 'Verhinderung gemeldet', text: 'B', at: '2026-09-14T10:00:00Z', read: false,
    local: true as const, taskId: '2026-09-14|mid|ratgeber',
  }
  /** Wie sie aus der Datenbank kommt: ohne Kennzeichen. */
  const geladen = { id: 'n2', type: 'verhindert' as const, title: 'Verhinderung gemeldet', text: 'B', at: '2026-09-14T10:00:00Z', read: false }
  /** Was beim Holen eines Programms entsteht — die Sorte, die über `notify_planners` geht. */
  const importiert = { ...hier, type: 'import' as const, title: 'Programm importiert', taskId: undefined }

  it('eine hier entstandene Mitteilung geht an die Planer — die Empfänger sucht die Datenbank', () => {
    /*
      Bis zum 24.9.2026 filterte persist die Planer aus `next.members`, und dem
      Fixture lag ein Planer bei. In Wirklichkeit sieht, wer nicht Admin ist,
      per RLS nur die eigene Zeile: Die Liste war leer, und keine Mitteilung hat
      je einen Planer erreicht. Deshalb hier ausdrücklich **ohne** Mitglieder.
      Ohne Aufgabe geht sie ohne Schlüssel.
    */
    persist(st({ notifs: [] }), st({ notifs: [importiert], members: [] }), { type: 'autoAssign' })
    expect(notifyPlanners).toHaveBeenCalledWith('import', 'Programm importiert', 'B', undefined)
  })

  /*
   * **Die Absage meldet die Function** (13.11.2026), nicht `notify_planners`:
   * Wer plant, soll es per Push erfahren, und bei einem Gruppentreffpunkt auch,
   * wer die Gruppe leitet — beides kann nur der Server. Ginge die Zeile
   * zusätzlich über die Datenbank-Routine, stünde die Absage zweimal in jeder
   * Glocke.
   */
  it('eine Absage geht über die Function — mit dem Schlüssel und der Nachricht, und nur einmal', () => {
    const key = '2026-09-14|mid|ratgeber'
    persist(st({ notifs: [] }), st({ notifs: [hier], members: [] }), { type: 'declineTask', ids: [key], nachricht: 'bin verreist' })
    expect(absageMelden).toHaveBeenCalledTimes(1)
    expect(absageMelden).toHaveBeenCalledWith([key], 'bin verreist')
    expect(notifyPlanners).not.toHaveBeenCalled()
  })

  it('auch ohne Nachricht, und für jede Art von Platz — Hilfsdienst, Programmpunkt, Treffpunkt', () => {
    for (const key of ['2026-09-07|mid|helper|mik|0', '2026-09-07|mid|part|i1|0', 'fs|2026-09-07|r1']) {
      vi.mocked(absageMelden).mockClear()
      persist(st(), st(), { type: 'declineTask', ids: [key] })
      expect(absageMelden).toHaveBeenCalledWith([key], undefined)
    }
  })

  /*
   * **Mehrere Absagen auf einmal** (Abwesenheit eintragen, T181): je Aufgabe
   * die Zusage und beim Hilfsdienst die Ersatzsuche — gemeldet aber in einem
   * Aufruf, damit wer plant einen Push für alle bekommt (Betreiber: „ein push
   * je planer").
   */
  it('mehrere Absagen: je Aufgabe gespeichert, gemeldet in einem Aufruf', () => {
    const keys = ['2026-09-07|mid|helper|mik|0', '2026-09-07|mid|part|i1|0', 'fs|2026-09-07|r1']
    persist(st(), st(), { type: 'declineTask', ids: keys })
    expect(vi.mocked(saveConfirmation).mock.calls).toEqual(keys.map((k) => ['c1', 'u1', k, 'verhindert']))
    expect(substituteSeek).toHaveBeenCalledTimes(1)
    expect(substituteSeek).toHaveBeenCalledWith(keys[0])
    expect(absageMelden).toHaveBeenCalledTimes(1)
    expect(absageMelden).toHaveBeenCalledWith(keys, undefined)
  })

  it('nur das Absagen meldet — Bestätigen und Einspringen nicht', () => {
    persist(st(), st(), { type: 'confirmTask', id: '2026-09-07|mid|part|i1|0' })
    persist(st(), st(), { type: 'takeSubstitute', key: '2026-09-07|mid|helper|mik|0' })
    expect(absageMelden).not.toHaveBeenCalled()
  })

  it('Laden aus der Datenbank verteilt NICHTS', () => {
    // Der Fehler: frueher haengte das Verteilen daran, dass die Liste laenger
    // geworden ist. Auf `hydrate` trifft das ebenfalls zu — es bringt die
    // gespeicherten Mitteilungen mit. Aus jedem Laden wurde so eine neue, die
    // beim naechsten Laden wieder mitkam; der Zaehler wuchs bei jeder
    // Aktualisierung um eins.
    persist(st({ notifs: [] }), st({ notifs: [geladen] }), {
      type: 'hydrate',
      payload: {} as never,
    })
    expect(notifyPlanners).not.toHaveBeenCalled()
  })

  it('dieselbe Mitteilung wird nicht zweimal verteilt', () => {
    // Jede Aktion laeuft durch persist; nur das ERSTE Auftreten zaehlt.
    persist(st({ notifs: [hier] }), st({ notifs: [hier] }), {
      type: 'showToast',
      text: 'x',
    })
    expect(notifyPlanners).not.toHaveBeenCalled()
  })

  it('unabhaengig von der Aktion — das Kennzeichen entscheidet', () => {
    // Genau das ist der Gewinn: wer kuenftig eine Aktion mit Mitteilung
    // ergaenzt, muss an keiner zweiten Stelle etwas eintragen.
    persist(st({ notifs: [] }), st({ notifs: [importiert] }), { type: 'showToast', text: 'x' })
    expect(notifyPlanners).toHaveBeenCalledTimes(1)
  })
})

/*
 * **Wann eine Nachricht „Zuteilung zurückgezogen" hinausgeht — und wann nicht.**
 *
 * Der Auslöser steht am Ende von `persist` und liest den Vorher/Nachher-Stand
 * der Wochen. Genau darin lag die Gefahr, und genau die prüfen die Fälle hier:
 * Die reine Rechenfunktion (`entzogeneZuteilungen`) hatte ihre Tests, der Auslöser
 * keinen — und deshalb fiel lange nicht auf, dass ganz andere Vorgänge als das
 * Umteilen denselben Vorher/Nachher-Unterschied erzeugen.
 *
 * Der teure Fehler ist hier die **falsche** Nachricht: Wer erfährt, ihm sei
 * etwas genommen worden, hört auf vorzubereiten. Deshalb steht unter jedem
 * Fall, der schweigen muss, auch einer, der reden muss — sonst wäre die
 * Prüfung mit einem `return []` zu bestehen.
 */
describe('Entzug einer bestätigten Zusage: der Auslöser', () => {
  const MONTAG = '2026-09-07'

  /*
   * Montagmorgen der Testwoche: Der Dienstag steht noch bevor. Seit ein Entzug
   * für Vergangenes schweigt, hinge jeder Fall hier sonst vom Tag des Testlaufs
   * ab.
   */
  beforeEach(() => {
    // Die Datei läuft ohnehin auf gestellten Zeitgebern (siehe oben) — die
    // tragen das Datum mit.
    vi.setSystemTime(new Date(2026, 8, 7, 8, 0))
  })
  const SCHLUESSEL = `${MONTAG}|mid|part|i-lesung|0`
  const AUX_SCHLUESSEL = `${MONTAG}|mid|aux|i-lesung|0`
  const RATGEBER = `${MONTAG}|mid|ratgeber`

  /** Eine Woche mit einem Schülerteil im Hauptsaal und in der Zweitklasse. */
  function wocheMitKlasse(): Week {
    return {
      range: '7.–13. September',
      book: '',
      start: MONTAG,
      
      mid: {
        date: '',
        end: '',
        sections: [
          {
            label: 'SCHÄTZE AUS GOTTES WORT',
            kind: 'schatz',
            items: [
              {
                iid: 'i-lesung',
                title: 'Bibellesung',
                mins: 4,
                names: [{ name: 'A. Berg', rolle: '', pid: 'pA' }],
                aux: [{ name: 'K. Zwei', rolle: '', pid: 'pK' }],
              },
            ],
          },
        ],
        helpers: {},
        auxRatgeber: { name: 'R. Geber', rolle: '', pid: 'pR' },
      },
      we: { date: '', end: '', sections: [], helpers: {} },
    } as unknown as Week
  }

  const bestaetigt = {
    [SCHLUESSEL]: 'bestätigt',
    [AUX_SCHLUESSEL]: 'bestätigt',
    [RATGEBER]: 'bestätigt',
  } as const

  /** Zustand mit **einer** Woche — sonst mischen sich die Demo-Wochen ein. */
  function mitWoche(week: Week, over: Partial<AppState> = {}): AppState {
    return st({
      weeks: [week],
      fsWeeks: [[]],
      services: [],
      confirmations: { ...bestaetigt },
      ...over,
    })
  }

  it('das Umteilen eines bestätigten Platzes meldet — mit Person-Id', async () => {
    // Die Gegenprobe zu allem Folgenden: Der Weg funktioniert überhaupt.
    const vorher = wocheMitKlasse()
    const nachher = wocheMitKlasse()
    const punkt = nachher.mid.sections[0]?.items[0] as { names: { name: string; pid?: string }[] }
    punkt.names[0] = { name: 'B. Neu', pid: 'pB' }

    persist(mitWoche(vorher), mitWoche(nachher), { type: 'assign', name: 'B. Neu' })

    // Erst, wenn die Woche geschrieben ist (16.10.2026).
    expect(sendPlanEntzug).not.toHaveBeenCalled()
    await geschrieben()
    expect(sendPlanEntzug).toHaveBeenCalledTimes(1)
    // Die Id muss mit: Zwei Gleichnamige bekämen sonst gegenseitig die
    // Nachricht des anderen — die Function stellt danach zu.
    expect(sendPlanEntzug).toHaveBeenCalledWith([
      {
        key: SCHLUESSEL,
        name: 'A. Berg',
        pid: 'pA',
        label: expect.any(String),
        datum: expect.any(String),
      },
    ])
  })

  it('wer auf das Schreiben wartet (Nachladen, Abmelden, Neuladen), wartet auch auf die Meldung daran', async () => {
    let antworte!: (ok: boolean) => void
    vi.mocked(saveWeek).mockImplementation(() => new Promise((weiter) => (antworte = weiter)))
    const vorher = wocheMitKlasse()
    const nachher = wocheMitKlasse()
    const punkt = nachher.mid.sections[0]?.items[0] as { names: { name: string; pid?: string }[] }
    punkt.names[0] = { name: 'B. Neu', pid: 'pB' }
    persist(mitWoche(vorher), mitWoche(nachher), { type: 'assign', name: 'B. Neu' })
    const gemeldet = schreibenAbwarten().then(() => vi.mocked(sendPlanEntzug).mock.calls.length)
    // Die Antwort kommt erst, nachdem das Warten begann.
    await Promise.resolve()
    await Promise.resolve()
    antworte(true)
    expect(await gemeldet).toBe(1)
  })

  it('scheitert das Schreiben der Woche, erfährt niemand einen Entzug — der Platz ist ja noch seiner (16.10.2026)', async () => {
    vi.mocked(saveWeek).mockResolvedValue(false)
    const vorher = wocheMitKlasse()
    const nachher = wocheMitKlasse()
    const punkt = nachher.mid.sections[0]?.items[0] as { names: { name: string; pid?: string }[] }
    punkt.names[0] = { name: 'B. Neu', pid: 'pB' }
    persist(mitWoche(vorher), mitWoche(nachher), { type: 'assign', name: 'B. Neu' })
    await geschrieben()
    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  it('auch wem der Platz nur gemeldet wurde, erfährt das Umteilen (15.10.2026)', async () => {
    // „Plan senden" hat ihn benachrichtigt, zugesagt hat er noch nicht — er
    // weiß von seinem Platz und bereitet womöglich vor.
    const vorher = wocheMitKlasse()
    const nachher = wocheMitKlasse()
    const punkt = nachher.mid.sections[0]?.items[0] as { names: { name: string; pid?: string }[] }
    punkt.names[0] = { name: 'B. Neu', pid: 'pB' }
    const gemeldet = { [sentKey(SCHLUESSEL, 'A. Berg')]: '2026-09-06T10:00:00Z' }

    persist(
      mitWoche(vorher, { confirmations: {}, sentLog: gemeldet }),
      mitWoche(nachher, { confirmations: {}, sentLog: gemeldet }),
      { type: 'assign', name: 'B. Neu' },
    )
    await geschrieben()
    expect(sendPlanEntzug).toHaveBeenCalledWith([expect.objectContaining({ key: SCHLUESSEL, name: 'A. Berg' })])
  })

  it('mehrere Entzüge derselben Änderung gehen in EINEM Aufruf hinaus', async () => {
    /*
     * Je Entzug ein eigener Aufruf hieß: Die Function las für jeden davon
     * aufs Neue alle Mitglieder, Personen und Push-Abos der Versammlung. Eine
     * Auto-Zuteilung fasst aber die ganze Zusammenkunft an — aus einer
     * Handlung wurden ein Dutzend voller Aufrufe.
     *
     * Geprüft wird deshalb die **Zahl der Aufrufe**, nicht nur ihr Inhalt:
     * Die alte Fassung bestünde jede Inhaltsprüfung und fiele nur hier.
     */
    const vorher = wocheMitKlasse()
    const nachher = wocheMitKlasse()
    const punkt = nachher.mid.sections[0]?.items[0] as {
      names: { name: string; pid?: string }[]
      aux: { name: string; pid?: string }[]
    }
    punkt.names[0] = { name: 'B. Neu', pid: 'pB' }
    punkt.aux[0] = { name: 'C. Neu', pid: 'pC' }

    persist(mitWoche(vorher), mitWoche(nachher), { type: 'autoAssign' })

    await geschrieben()
    expect(sendPlanEntzug).toHaveBeenCalledTimes(1)
    const liste = (sendPlanEntzug as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as Array<{ key: string }>
    expect(liste.map((z) => z.key).sort()).toEqual([SCHLUESSEL, AUX_SCHLUESSEL].sort())
  })

  it('eine berichtigte Schreibweise des Namens meldet nichts', () => {
    /*
     * Der teuerste der falschen Fälle: Personenfelder lösen **je
     * Tastenanschlag** aus, und der Reducer zieht den neuen Namen durch alle
     * geladenen Wochen (`renameInWeeks`). Am Namen verglichen sah das aus wie
     * „ein anderer sitzt jetzt dort" — und weil die Datenbank wegen der
     * Verzögerung noch den alten Namen führte, kam die Nachricht auch wirklich
     * bei der Person an, deren Namen man gerade berichtigte.
     */
    const vorher = wocheMitKlasse()
    const umbenannt = renameInWeeks([vorher], 'pA', 'A. Berg', 'A. Bergh')[0] as Week

    persist(mitWoche(vorher), mitWoche(umbenannt), {
      type: 'updatePerson',
      id: 'pA',
      patch: { ln: 'Bergh' },
    })

    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  it('das Abschalten der Zusätzlichen Klasse meldet nichts', () => {
    /*
     * Beim Ausschalten bleiben die Namen der Klasse absichtlich stehen — der
     * Reducer nimmt nur die Marke `auxRatgeber` weg, damit ein Fehlgriff nicht
     * die Planung mehrerer Wochen kostet. Danach zählt die Aufzählung den Raum
     * nicht mehr auf. Das ist kein Entzug, sondern ein abwesender Raum: Die
     * Zuteilungen ruhen, sie sind nicht verwaist.
     */
    const vorher = wocheMitKlasse()
    const nachher = syncAuxSlots([vorher], false)[0] as Week

    persist(mitWoche(vorher), mitWoche(nachher), { type: 'setAuxClass', on: false })

    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  it('eine ausgefallene Zusammenkunft meldet nichts', () => {
    /*
     * Der Regelfall dafür ist die Kongress-Woche: Dort fallen **alle**
     * Zusammenkünfte aus, planmäßig und jedes Jahr. Ohne diese Prüfung ginge
     * an die halbe Versammlung „Zuteilung zurückgezogen" — und beim
     * Zurücknehmen des Hakens käme keine Berichtigung hinterher.
     */
    const vorher = wocheMitKlasse()
    const nachher = { ...vorher, dev: { mid: { cancelled: true } } } as unknown as Week

    persist(mitWoche(vorher), mitWoche(nachher), {
      type: 'setAbweichung',
      tab: 'mid',
      dev: { cancelled: true },
    } as unknown as AppAction)

    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  it('ein Neuladen meldet nichts, auch wenn der Bestand ein anderer ist', () => {
    // `hydrate` ersetzt alles auf einmal. Zählte es mit, brächte jedes
    // Nachladen nach einem Schreibkonflikt ganze Wochen voller Entzüge hervor.
    persist(mitWoche(wocheMitKlasse()), mitWoche({ ...wocheMitKlasse(), mid: { date: '', end: '', sections: [], helpers: {} } } as unknown as Week), {
      type: 'hydrate',
      payload: {} as never,
    })
    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  it('ein vergangener Platz bleibt still — wer ihn nachträgt, nimmt niemandem etwas', () => {
    /*
     * Am Donnerstag trägt der Planer nach, wer am Dienstag wirklich gelesen hat.
     * Eine Nachricht „Zuteilung zurückgezogen" über einen Abend, der gewesen
     * ist, erschreckt nur — vorzubereiten gibt es nichts mehr. Die Gegenprobe ist
     * der erste Fall dieses Blocks: derselbe Vorgang am Montag meldet.
     */
    vi.setSystemTime(new Date(2026, 8, 10, 9, 0))
    const vorher = wocheMitKlasse()
    const nachher = wocheMitKlasse()
    const punkt = nachher.mid.sections[0]?.items[0] as { names: { name: string; pid?: string }[] }
    punkt.names[0] = { name: 'B. Neu', pid: 'pB' }

    persist(mitWoche(vorher), mitWoche(nachher), { type: 'assign', name: 'B. Neu' })

    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  it('unbestätigte Zuteilungen bleiben still — sie sind Entwurf', () => {
    const vorher = wocheMitKlasse()
    const nachher = wocheMitKlasse()
    const punkt = nachher.mid.sections[0]?.items[0] as { names: { name: string; pid?: string }[] }
    punkt.names[0] = { name: 'B. Neu', pid: 'pB' }

    persist(mitWoche(vorher, { confirmations: {} }), mitWoche(nachher, { confirmations: {} }), {
      type: 'assign',
      name: 'B. Neu',
    })

    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })

  /** Der Bruder am Platz der Bibellesung, als Person — für die Wege über den Reducer (T182). */
  const BERG: Person = { id: 'pA', fn: 'A.', ln: 'Berg', role: 'verkuendiger', priv: emptyQualifications() }
  const mitPerson = (): AppState => ({ ...demoZustand(), ...mitWoche(wocheMitKlasse(), { persons: [BERG] }) })

  it('Plätze freigeben (T181, T182) meldet es wie jedes Umteilen — wer zugesagt hatte, erfährt es', async () => {
    const vorher = mitPerson()
    const aktion = { type: 'plaetzeFreigeben', personId: BERG.id, keys: [SCHLUESSEL] } as const
    persist(vorher, reducer(vorher, aktion), aktion)
    await geschrieben()
    expect(sendPlanEntzug).toHaveBeenCalledWith([expect.objectContaining({ key: SCHLUESSEL, name: 'A. Berg', pid: 'pA' })])
  })

  it('eine Person entfernen und ihre Plätze freigeben meldet niemandem etwas — sie geht, ihr Konto mit ihr (T182)', async () => {
    const vorher = mitPerson()
    const aktion = { type: 'removePerson', id: BERG.id, freigeben: [SCHLUESSEL] } as const
    const nachher = reducer(vorher, aktion)
    // Dass überhaupt etwas geschah: Der Platz ist frei.
    const punkt = nachher.weeks[0]?.mid.sections[0]?.items[0]
    expect(punkt && 'names' in punkt ? punkt.names[0]?.name : undefined).toBe('')
    persist(vorher, nachher, aktion)
    // Die Wochen gehen beim Entfernen gebündelt hinaus — erst danach käme ein Entzug.
    ausstehendesSchreiben()
    await geschrieben()
    expect(saveWeek).toHaveBeenCalled()
    expect(sendPlanEntzug).not.toHaveBeenCalled()
  })
})

/**
 * **Was der Reducer dauerhaft ändert, muss die Persistenz auch schreiben.**
 *
 * `readonly.test.ts` prüft die eine Richtung: Wofür `persist` keinen Fall hat,
 * das darf offline laufen. Hier steht die andere, und sie ist die teurere —
 * fehlt ein Fall, ist die Änderung auf dem Bildschirm da und beim nächsten
 * Laden weg. Genau das war bei `setAuxClass` so: Der Schalter wurde
 * gespeichert, die Wochen, die `syncAuxSlots` gerade umgebaut hatte, nicht.
 *
 * Gelesen wird der Quelltext (wie in `readonly.test.ts`): Welche Zustandsteile
 * ein `case` schreibt, steht im Rückgabewert und nirgends zur Laufzeit.
 */
describe('Jede dauerhafte Änderung hat einen Schreibweg', () => {
  const roh = (glob: Record<string, unknown>): string =>
    String(Object.values(glob)[0] ?? '').split('\r\n').join('\n')
  /** Die Teile des Reducers — dort stehen die Fälle, `reducer.ts` verteilt nur. */
  const AKTIONEN = import.meta.glob(['./aktionen/*.ts', '!./aktionen/*.test.ts'], { query: '?raw', import: 'default', eager: true })
  const PERSIST = import.meta.glob('./persist.ts', { query: '?raw', import: 'default', eager: true })
  const CONTEXT = import.meta.glob('./context.ts', { query: '?raw', import: 'default', eager: true })

  /**
   * Was geladen wird, aber **keinen eigenen** `case` braucht — je mit Grund.
   *
   * `weeks`: Sie haben seit dem Umbau einen allgemeinen Schreibweg — der Block
   * unter dem Switch schreibt jede Woche, deren Referenz sich geändert hat,
   * gleich welche Aktion sie angefasst hat. Dafür wacht die Probe darunter über
   * die Ausnahmen. `fsWeeks` ebenso, seit dem 16.10.2026: Bis dahin schrieb
   * jede Aktion ihre Treffpunkt-Woche selbst.
   *
   * `notifications` (im Zustand `notifs`) aus demselben Grund: Eine hier
   * entstandene Mitteilung geht am `local`-Kennzeichen hinaus, nicht an der
   * auslösenden Aktion (siehe Ende von `persist.ts`).
   *
   * `confirmations` seit dem 25. September 2026 ebenso: Was der Reducer an
   * Zusagen abräumt, liest `verfalleneZusagen` am Unterschied der Zustände ab —
   * für jede Aktion. Was er **setzt** (`confirmTask`, `declineTask`,
   * `takeSubstitute`), hat weiterhin seinen eigenen Fall; die Probe darunter
   * hält das fest.
   */
  const NICHT_JE_FALL: Record<string, string> = {
    congregationId: 'Kennung des Ladevorgangs, kein Inhalt',
    userId: 'Kennung des Ladevorgangs, kein Inhalt',
    empty: 'abgeleitet beim Laden',
    admin: 'Recht des eigenen Kontos — gelesen, nie hier gesetzt',
    personId: 'Zuordnung des eigenen Kontos — gelesen, nie hier gesetzt',
    weeks: 'allgemeiner Schreibweg unter dem Switch',
    fsWeeks: 'allgemeiner Schreibweg unter dem Switch (seit dem 16.10.2026)',
    notifications: 'geht am local-Kennzeichen hinaus',
    confirmations: 'Abräumen allgemein, Setzen eigene Probe darunter',
    sentLog: 'schreibt nur die Edge Function send-plan',
  }

  /**
   * Zustandsteile, die in der Datenbank stehen und einen **eigenen** `case`
   * brauchen — **abgelesen am Ladeumfang** (`HydratePayload`), nicht
   * abgeschrieben.
   *
   * Hier stand bis zum 3. Oktober 2026 eine Liste von Hand, und ihr fehlten die
   * Gruppenbesuche (T120, Phase 2): Eine Aktion, die sie ändert, ohne dass
   * `persist.ts` einen Fall dafür hat, wäre nicht aufgefallen. Was neu geladen
   * wird, gilt jetzt von selbst als dauerhaft; eine Ausnahme braucht oben einen
   * Grund.
   */
  const DAUERHAFT = (/export interface HydratePayload \{([\s\S]*?)\n\}/.exec(roh(CONTEXT))?.[1] ?? '')
    .split('\n')
    .map((zeile) => /^\s+(\w+)\??:/.exec(zeile)?.[1])
    .filter((feld): feld is string => feld !== undefined && !(feld in NICHT_JE_FALL))

  it('der Ladeumfang ist gelesen, und jede Ausnahme gibt es dort', () => {
    expect(DAUERHAFT).toEqual(expect.arrayContaining(['persons', 'fsRules', 'gruppenbesuche', 'trolleys', 'trolleyTermine']))
    expect(DAUERHAFT).not.toContain('weeks')
    expect(DAUERHAFT).not.toContain('fsWeeks')
    const geladen = (/export interface HydratePayload \{([\s\S]*?)\n\}/.exec(roh(CONTEXT))?.[1] ?? '')
    const tot = Object.keys(NICHT_JE_FALL).filter((feld) => !new RegExp(`^\\s+${feld}\\??:`, 'm').test(geladen))
    expect(tot, 'Ausnahme ohne Feld im Ladeumfang').toEqual([])
  })

  /**
   * Aktionen, die einen dauerhaften Teil setzen und trotzdem keinen Schreibweg
   * brauchen — alle, weil sie **gelesene** Daten einsetzen statt neue zu
   * erzeugen: Laden und Glocke aus der Datenbank, ein Trolley-Termin (T121) aus
   * der Antwort der Function `trolley`, die schon geschrieben hat, ebenso die
   * Anmelde-Links aus der Antwort von `send-invite` (Phase 8). Das Entfernen
   * eines Trolleys steht seit dem 15.10.2026 nicht mehr hier: Es räumt ein
   * wartendes Schreiben ab (`persist.ts`). Ebenso die drei Schritte des
   * Tauschens (T153) aus den Antworten der Function `tauschen`: die Anfrage,
   * ihr Ende und der Tausch selbst — samt Wochen und beiden Zusagen.
   */
  const AUS_DER_DATENBANK = new Set(['hydrate', 'setNotifs', 'trolleyTermin', 'linksAusgestellt', 'tauschAngefragt', 'tauschWeg', 'getauscht'])

  const faelle = (): Array<[string, string]> =>
    reducerFaelle(Object.values(AKTIONEN).map((quelle) => String(quelle).split('\r\n').join('\n')))

  it('kein Fall ändert etwas Dauerhaftes ohne Schreibweg', () => {
    const persistQuelle = roh(PERSIST)
    const offen: string[] = []
    for (const [name, text] of faelle()) {
      if (AUS_DER_DATENBANK.has(name)) continue
      if (persistQuelle.includes(`case '${name}':`)) continue
      const felder = DAUERHAFT.filter((f) => setztFeld(text, f))
      if (felder.length > 0) offen.push(`${name} → ${felder.join(', ')}`)
    }
    expect(offen, `ohne Schreibweg: ${offen.join(' | ')}`).toEqual([])
  })

  it('wer eine Zusage setzt, schreibt sie selbst — nur das Abräumen ist allgemein', () => {
    // `verfalleneZusagen` sieht nur, was **fehlt**. Ein Fall, der eine Zusage
    // neu setzt oder umsetzt, braucht deshalb weiter seinen eigenen Zweig.
    const persistQuelle = roh(PERSIST)
    const setzer = faelle()
      .filter(([name, text]) => !AUS_DER_DATENBANK.has(name) && /confirmations: \{ \.\.\.state\.confirmations/.test(text))
      .map(([name]) => name)
    expect(setzer.length, 'keine setzende Aktion gefunden').toBeGreaterThan(1)
    const offen = setzer.filter((name) => !persistQuelle.includes(`case '${name}':`))
    expect(offen, `setzt eine Zusage ohne Schreibweg: ${offen.join(', ')}`).toEqual([])
  })

  /**
   * **Die Ausnahmeliste bleibt klein.**
   *
   * Der allgemeine Weg trägt die Wochen; wer ihn umgeht, umgeht ihn still —
   * die Änderung steht auf dem Bildschirm und ist beim nächsten Laden weg.
   * Beide Einträge haben in `persist.ts` einen Grund; ein dritter soll nicht
   * nebenbei entstehen.
   */
  it('nur die vier begründeten Aktionen umgehen den Wochen-Schreibweg', () => {
    // Seit dem 4.10.2026 auch `platzUebernehmen`: Den offenen Platz trägt wie
    // beim Einspringen die Edge Function ein. Seit dem 29.10.2026 `getauscht`
    // (T153): Beide Wochen hat die Function `tauschen` schon geschrieben.
    const liste = /const OHNE_WOCHENSCHREIBEN[^=]*=[^[]*\[([^\]]*)\]/.exec(roh(PERSIST))?.[1]
    const namen = (liste ?? '').split(',').map((n) => n.trim().replace(/'/g, '')).filter(Boolean)
    expect(namen).toEqual(['hydrate', 'takeSubstitute', 'platzUebernehmen', 'getauscht'])
  })

  it('und die Ausnahmen sind wirklich welche', () => {
    // Gegenprobe: Stünde eine der beiden doch in `persist`, wäre die Ausnahme
    // überflüssig und der Wächter schwächer als er aussieht.
    const persistQuelle = roh(PERSIST)
    for (const name of AUS_DER_DATENBANK) {
      expect(persistQuelle.includes(`case '${name}':`), name).toBe(false)
    }
  })
})

/*
 * **Wer einen Hilfsdienst absagt, sucht damit Ersatz.** Die Absage allein
 * schriebe nur den Status; die Qualifizierten erführen nichts, und der Platz
 * bliebe bis zur Zusammenkunft leer. Bei einem Programmpunkt dagegen sucht die
 * App niemanden — den teilt der Planer neu zu.
 */
describe('Absage: ein Hilfsdienst sucht Ersatz, ein Programmpunkt nicht', () => {
  it('Hilfsdienst: Status „verhindert" und die Ersatzsuche über die Function', () => {
    const key = '2026-09-07|mid|helper|mik|0'
    persist(st(), st(), { type: 'declineTask', ids: [key] })
    expect(saveConfirmation).toHaveBeenCalledWith('c1', 'u1', key, 'verhindert')
    expect(substituteSeek).toHaveBeenCalledWith(key)
  })

  it('Programmpunkt: nur der Status — keine Ersatzsuche', () => {
    const key = '2026-09-07|mid|part|i1|0'
    persist(st(), st(), { type: 'declineTask', ids: [key] })
    expect(saveConfirmation).toHaveBeenCalledWith('c1', 'u1', key, 'verhindert')
    expect(substituteSeek).not.toHaveBeenCalled()
  })
})

/*
 * **Mit der letzten Person geht ihr Haushalt.** Die Datenbank nullt beim
 * Löschen nur `persons.fam`; die Haushaltszeile bliebe stehen, gehörte niemandem
 * und käme bei jedem Neuaufbau wieder mit. Solange noch jemand darin wohnt,
 * bleibt sie.
 */
describe('removePerson und der Haushalt', () => {
  const mitHaushalt = (...ids: string[]) =>
    DEMO_PERSONS.map((p) => (ids.includes(p.id) ? { ...p, fam: 'h1' } : p))

  it('war sie die Letzte, wird der Haushalt gelöscht', () => {
    const prev = st({ persons: mitHaushalt('p1') })
    const next = st({ persons: prev.persons.filter((p) => p.id !== 'p1') })
    persist(prev, next, { type: 'removePerson', id: 'p1' })
    expect(deleteHouseholdRow).toHaveBeenCalledWith('h1')
  })

  it('wohnt noch jemand darin, bleibt er', () => {
    const prev = st({ persons: mitHaushalt('p1', 'p6') })
    const next = st({ persons: prev.persons.filter((p) => p.id !== 'p1') })
    persist(prev, next, { type: 'removePerson', id: 'p1' })
    expect(deletePersonRow).toHaveBeenCalledWith('p1') // Positivkontrolle: entfernt wurde
    expect(deleteHouseholdRow).not.toHaveBeenCalled()
  })

  it('ohne Haushalt gibt es keinen zu löschen', () => {
    const prev = st()
    persist(prev, st({ persons: prev.persons.filter((p) => p.id !== 'p1') }), { type: 'removePerson', id: 'p1' })
    expect(deleteHouseholdRow).not.toHaveBeenCalled()
  })
})

/*
 * **Eine neue Liste mit denselben Zeilen schreibt nichts** — bei den
 * Vormerkungen des Vortragsplans wie bei den Gruppenbesuchen. Verglichen wird je
 * Zeile, nicht die Liste: Ein Aufruf mit zwei leeren Listen wäre eine Anfrage
 * ohne Inhalt. Fällt nur etwas weg, geht nur die Löschung hinaus.
 */
describe('Vormerkungen und Gruppenbesuche: je Zeile, nicht je Liste', () => {
  const V5 = { id: 'v5', woche: '2026-10-12', redner: 'Max Mustermann', versammlung: 'Musterstadt', eigener: false, pid: null, thema: '', lied: '' }
  const V6 = { id: 'v6', woche: '2026-10-19', redner: 'Klaus Platzhalter', versammlung: 'Nord', eigener: false, pid: null, thema: '', lied: '' }
  const B1 = { id: 'b1', woche: '2026-09-14', grp: 'g1', pid: 'p1' }
  const UEBERNEHMEN: AppAction = { type: 'vortragsplanUebernehmen', plan: { von: '', bis: '', vortraege: [] } }

  it('Vormerkungen: dieselben Zeilen in neuer Liste — kein Schreiben', () => {
    persist(st({ vortraege: [V5, V6] }), st({ vortraege: [V5, V6] }), UEBERNEHMEN)
    expect(saveVortraege).not.toHaveBeenCalled()
  })

  it('Vormerkungen: nur eine entfallen — nur die Löschung', () => {
    persist(st({ vortraege: [V5, V6] }), st({ vortraege: [V5] }), UEBERNEHMEN)
    expect(saveVortraege).toHaveBeenCalledWith('c1', [], ['v6'])
  })

  it('Gruppenbesuche: dieselben Zeilen in neuer Liste — kein Schreiben', () => {
    persist(st({ gruppenbesuche: [B1] }), st({ gruppenbesuche: [B1] }), { type: 'besuchUebernehmen', id: 'b1' })
    expect(saveGruppenbesuche).not.toHaveBeenCalled()
  })
})
