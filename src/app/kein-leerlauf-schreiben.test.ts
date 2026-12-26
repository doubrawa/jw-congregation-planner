/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppAction, AppState, HydratePayload } from './context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import {
  buildDemoFsWeeks,
  buildDemoWeeks,
  CONGREGATION,
  DEMO_ABSENCES,
  DEMO_FS_RULES,
  DEMO_GROUPS,
  DEMO_NOTIFICATIONS,
  DEMO_PERSONS,
  DEMO_REMINDERS,
  DEMO_SERVICES,
} from '../../tests/testdaten/testdaten'
import { fsTaskKey } from '../data/fs'
import { isSong } from '../data/helpers'
import { itemMinutes } from '../data/meeting-edit'
import type { PartItem, Week } from '../data/types'

/**
 * **Eine unveränderte Woche darf nicht geschrieben werden.**
 *
 * Die Wochen gehen mit Vergleiche-und-Tausche in die Datenbank (T39):
 * `saveWeek` schickt den zuletzt gelesenen Zeitstempel mit und schlägt fehl,
 * wenn inzwischen jemand anderes geschrieben hat. Der Nutzer bekommt dann einen
 * Konflikt gemeldet und seine Ansicht neu geladen.
 *
 * Ein Schreibvorgang **ohne Änderung** ist damit nicht bloß Verschwendung: Er
 * meldet einem zweiten Planer einen Konflikt für eine Woche, die niemand
 * angefasst hat. Genau davor warnt `endenNachziehen` in `meeting-edit.ts`
 * ausdrücklich — dort wurde es einmal gefunden und behoben, an einer Stelle.
 *
 * Die Gefahr liegt in der Bauart von `persist`: Es entscheidet über die
 * **Aktion**, nicht über einen Vergleich. `case 'lacAdd': wocheSpeichern(…)`
 * schreibt, ob der Punkt angelegt wurde oder nicht — dass eine abgeprallte
 * Aktion nichts schreibt, muss die Aktion selbst sicherstellen.
 *
 * Geprüft wird deshalb an der Woche, nicht am Zustand: **Jede Woche, die an
 * `saveWeek` geht, muss ein anderes Objekt sein als die, die vorher an ihrer
 * Stelle stand.** Das braucht keine Liste, die jemand pflegen müsste — der
 * Reducer gibt unberührte Wochen identisch zurück, und genau darauf baut die
 * ganze Persistenzschicht auf.
 */

vi.mock('../lib/supabase', () => ({ supabase: {}, isSupabaseConfigured: true }))

/*
 * Dieselbe Liste wie in `persist.test.ts` — sie deckt sich mit der Importliste
 * in `persist.ts`. Bliebe eine Funktion übrig, liefe sie gegen den leeren
 * Supabase-Stub und flöge; der Test fiele also auf, statt still zu schweigen.
 */
vi.mock('../lib/daten/konto', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/konto')>()),
  deleteMemberRow: vi.fn(),
  deleteAnmeldeLink: vi.fn(),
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
  deletePersonRow: vi.fn(),
  saveAbsence: vi.fn(),
  savePerson: vi.fn(),
  savePersonGroup: vi.fn(),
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
  sendPlanEntzug: vi.fn(),
}))
vi.mock('../lib/daten/wochen', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/wochen')>()),
  saveVortraege: vi.fn(),
  saveFsWeek: vi.fn(),
  saveWeek: vi.fn(),
}))
vi.mock('../lib/daten/zusagen', async (importActual) => ({
  ...(await importActual<typeof import('../lib/daten/zusagen')>()),
  absageMelden: vi.fn(),
  deleteConfirmationRows: vi.fn(),
  saveConfirmation: vi.fn(),
  substituteSeek: vi.fn(),
  substituteTake: vi.fn(),
  substituteWithdraw: vi.fn(),
  platzFuellen: vi.fn(),
}))

import * as wochen from '../lib/daten/wochen'
import { persist } from './persist'
import { reducer } from './reducer'

function ladung(): HydratePayload {
  return {
    congregationId: 'c1',
    userId: 'u1',
    empty: false,
    congregation: { ...CONGREGATION },
    admin: true,
    personId: DEMO_PERSONS[0]!.id,
    persons: DEMO_PERSONS.map((p) => ({ ...p })),
    services: DEMO_SERVICES.map((s) => ({ ...s })),
    groups: DEMO_GROUPS.map((g) => ({ ...g })),
    weeks: buildDemoWeeks(),
    fsRules: DEMO_FS_RULES.map((r) => ({ ...r })),
    fsWeeks: buildDemoFsWeeks(),
    gruppenbesuche: [],
    vortraege: [],
    vorgemerkteAnlaesse: [],
    trolleys: [],
    trolleyTermine: [],
    plaene: [],
    planEintraege: [],
    absences: DEMO_ABSENCES.map((a) => ({ ...a })),
    notifications: DEMO_NOTIFICATIONS.map((n) => ({ ...n })),
    confirmations: {},
    sentLog: {},
    reminders: { ...DEMO_REMINDERS },
    congLang: 'de',
    progLangs: [],
    auxClass: true,
    members: [{ userId: 'u1', personId: DEMO_PERSONS[0]!.id, admin: true, zuteiler: false, email: 'a@b.c' }],
    anmeldeLinks: [],
  }
}

/** Erster zuteilbarer Programmpunkt einer Zusammenkunft. */
function ersterPunkt(week: Week, tab: 'mid' | 'we'): { si: number; ii: number; mins: number } {
  const sections = week[tab].sections
  for (let si = 0; si < sections.length; si++) {
    const items = sections[si]!.items
    for (let ii = 0; ii < items.length; ii++) {
      const it = items[ii]!
      // Die Dauer kommt mit: Ein „auf denselben Wert gesetzt" lässt sich sonst
      // nicht formulieren, und genau das ist hier der Leerlauf.
      if (!isSong(it) && (it as PartItem).names.length > 0) {
        return { si, ii, mins: itemMinutes(it as PartItem) ?? 0 }
      }
    }
  }
  throw new Error('kein Programmpunkt gefunden')
}

/**
 * Aktionen, die etwas ändern **können** — jede mit brauchbaren Nutzdaten.
 *
 * Welche davon beim zweiten Mal abprallen, entscheidet der Test selbst; eine
 * Liste „diese sind wiederholbar" wäre genau die Sorte handgepflegte Liste, die
 * hier schon mehrfach schiefgegangen ist.
 */
function folge(s: AppState): AppAction[] {
  const week = s.weeks[0]!
  const p = ersterPunkt(week, 'mid')
  const person = s.persons[0]!
  const svc = s.services[0]!
  const grp = s.groups[0]!
  const regel = s.fsRules[0]!
  return [
    { type: 'openSlot', sel: { kind: 'part', wi: 0, tab: 'mid', si: p.si, ii: p.ii, ni: 0, priv: null, groups: false, label: 'x' } },
    { type: 'assign', name: `${person.fn} ${person.ln}`, pid: person.id },
    { type: 'openSlot', sel: { kind: 'part', wi: 0, tab: 'mid', si: p.si, ii: p.ii, ni: 0, priv: null, groups: false, label: 'x' } },
    { type: 'assign', name: '' },
    { type: 'setPartThema', tab: 'mid', si: p.si, ii: p.ii, begriff: 'Thema', thema: 'Probe' },
    { type: 'talkEdit', si: p.si, ii: p.ii, title: 'Probevortrag' },
    { type: 'openingSong', song: '12' },
    { type: 'closingSong', song: '34' },
    // „Rückgängig" für einen Platz, an dem nicht mehr steht, was die Automatik setzte.
    { type: 'autoZurueck', gesetzt: [{ key: 'gibt-es-nicht', name: 'Niemand' }] },
    { type: 'lacAdd', si: p.si, title: '' }, // leerer Titel → legt nichts an
    { type: 'lacRemove', si: p.si, ii: 999 }, // Punkt gibt es nicht
    { type: 'lacMove', si: p.si, ii: 0, dir: -1 }, // schon ganz oben
    // Dieselbe Dauer noch einmal gesetzt — das Feld gibt beim Verlassen auch
    // dann einen Wert ab, wenn niemand etwas geändert hat.
    { type: 'lacMinuten', si: p.si, ii: p.ii, mins: p.mins },
    { type: 'lacTitel', si: p.si, ii: p.ii, title: 'Probetitel' },
    { type: 'setAbweichung', tab: 'mid', patch: { wd: 3 } },
    { type: 'setAnlass', art: null }, // ist ohnehin keiner gesetzt
    { type: 'updatePerson', id: person.id, patch: { fn: person.fn } },
    { type: 'updateCongregation', patch: { hall: CONGREGATION.hall } },
    { type: 'changeServiceCount', key: svc.key, delta: 1 },
    { type: 'renameService', key: svc.key, name: svc.name }, // heißt schon so
    { type: 'updateGroup', id: grp.id, patch: { overseerId: grp.overseerId } },
    { type: 'fsRuleUpdate', id: regel.id, patch: { time: regel.time } },
    { type: 'setCongLang', code: 'de' }, // ist ohnehin schon gesetzt
    { type: 'removeProgLang', code: 'gibt-es-nicht' },
    { type: 'removeAbsence', id: 'gibt-es-nicht' },
    { type: 'removeService', key: 'gibt-es-nicht' },
    { type: 'removeGroup', id: 'gibt-es-nicht' },
    { type: 'removePerson', id: 'gibt-es-nicht' },
    { type: 'removeMember', userId: 'gibt-es-nicht' },
    { type: 'toggleReminderRepeat' },
    { type: 'setAuxClass', on: true }, // ist schon an
    { type: 'markAllRead' },
    { type: 'clearNotifs' },
    { type: 'mitteilungGelesen', id: DEMO_NOTIFICATIONS[0]!.id },
  ]
}

/** Die Module der Datenschicht, wie die Attrappen oben sie liefern — ein neues zählt von selbst mit. */
const DATENSCHICHT = import.meta.glob<Record<string, unknown>>(['../lib/daten/*.ts', '!../lib/daten/*.test.ts'], { eager: true })

/** Jede gemockte Schreibfunktion — dieselbe Menge, die `persist` benutzt. */
function schreiber(): Array<[string, { mockClear: () => void }]> {
  const module = Object.values(DATENSCHICHT)
  if (module.length < 11) throw new Error(`Datenschicht nicht gefunden (${module.length} Module) — Glob nachziehen`)
  const out: Array<[string, { mockClear: () => void }]> = []
  for (const [name, wert] of module.flatMap((m) => Object.entries(m))) {
    if (vi.isMockFunction(wert)) out.push([name, wert as { mockClear: () => void }])
  }
  return out
}

/** Die Woche, die vor der Aktion an derselben Stelle stand (über `start`). */
function vorher(weeks: Week[], week: Week): Week | undefined {
  return weeks.find((w) => w.start === week.start)
}

describe('Ein Leerlauf schreibt keine Woche', () => {
  beforeEach(() => {
    for (const [, fn] of schreiber()) fn.mockClear()
  })
  afterEach(() => vi.clearAllMocks())

  it('jede geschriebene Woche hat sich wirklich geändert', () => {
    const basis = reducer(demoZustand(), { type: 'hydrate', payload: ladung() })
    let s = basis
    let geschrieben = 0
    const verstoesse: string[] = []
    const saveWeek = wochen.saveWeek as unknown as ReturnType<typeof vi.fn>

    /*
      **Jede Aktion zweimal.** Der erste Lauf ändert etwas und darf schreiben;
      der zweite ist der Fall, den die Bedienung wirklich auslöst — dasselbe
      Thema noch einmal aus dem Feld heraus (`onBlur` schickt bei jedem
      Verlassen), dieselbe Liednummer, derselbe schon gesetzte Anlass. Dabei
      darf keine Woche mehr an die Datenbank gehen.
    */
    for (const action of folge(basis)) {
      for (const lauf of [1, 2]) {
        saveWeek.mockClear()
        const next = reducer(s, action)
        persist(s, next, action)
        for (const aufruf of saveWeek.mock.calls) {
          const week = aufruf[1] as Week
          geschrieben++
          if (vorher(s.weeks, week) === week) {
            verstoesse.push(`${action.type} (${lauf}. Lauf) → ${week.start} unverändert`)
          }
        }
        s = next
      }
    }

    // Gegenprobe: Wurde gar nichts geschrieben, prüfte der Test nichts.
    expect(geschrieben, 'keine einzige Woche geschrieben').toBeGreaterThan(3)
    expect(verstoesse, verstoesse.join(' · ')).toEqual([])
  })

  it('ebenso jede geschriebene Treffpunkt-Woche', () => {
    // Seit dem 16.10.2026 liest auch hier der Block unter dem Switch ab, was
    // sich geändert hat (`geaenderteTreffpunktWochenSpeichern`).
    const basis = reducer(demoZustand(), { type: 'hydrate', payload: ladung() })
    let s = basis
    let geschrieben = 0
    const verstoesse: string[] = []
    const saveFsWeek = wochen.saveFsWeek as unknown as ReturnType<typeof vi.fn>
    const folgeMitTreffpunkten: AppAction[] = [
      ...folge(basis),
      { type: 'openSlot', sel: { kind: 'fs', wi: 0, instId: basis.fsWeeks[0]![0]!.id, label: 'x', priv: null, groups: false } },
      { type: 'assign', name: `${basis.persons[1]!.fn} ${basis.persons[1]!.ln}`, pid: basis.persons[1]!.id },
      { type: 'fsAutoAssign', onlyGroup: null },
      { type: 'fsInstRemove', wi: 0, id: 'gibt-es-nicht' },
    ]
    for (const action of folgeMitTreffpunkten) {
      for (const lauf of [1, 2]) {
        saveFsWeek.mockClear()
        const next = reducer(s, action)
        persist(s, next, action)
        for (const aufruf of saveFsWeek.mock.calls) {
          const [, woche, insts] = aufruf as [string, string, unknown]
          geschrieben++
          const wi = s.weeks.findIndex((w) => w.start === woche)
          if (wi >= 0 && s.fsWeeks[wi] === insts) verstoesse.push(`${action.type} (${lauf}. Lauf) → ${woche} unverändert`)
        }
        s = next
      }
    }
    expect(geschrieben, 'keine einzige Treffpunkt-Woche geschrieben').toBeGreaterThan(0)
    expect(verstoesse, verstoesse.join(' · ')).toEqual([])
  })
})

/**
 * **Jede geänderte Treffpunkt-Woche geht hinaus — abgelesen, nicht aufgezählt.**
 *
 * Bis zum 16.10.2026 schrieb jede Aktion ihre Treffpunkt-Woche selbst, in
 * ihrem `case` und teils über einen festen Index. Eine neue Aktion, die
 * Treffpunkte änderte und dort fehlte, verlor ihre Änderung beim nächsten
 * Laden. Geprüft wird deshalb mit einer Aktion, die selbst nichts mit
 * Treffpunkten zu tun hat: Was sich geändert hat, geht trotzdem hinaus.
 */
describe('Eine geänderte Treffpunkt-Woche braucht keinen eigenen Fall', () => {
  beforeEach(() => {
    for (const [, fn] of schreiber()) fn.mockClear()
  })
  afterEach(() => vi.clearAllMocks())

  function mitGeaenderterWoche(): { vorher: AppState; nachher: AppState } {
    const vorher = reducer(demoZustand(), { type: 'hydrate', payload: ladung() })
    const erste = vorher.fsWeeks[0]!
    const geaendert = [{ ...erste[0]!, place: 'Anderswo' }, ...erste.slice(1)]
    return { vorher, nachher: { ...vorher, fsWeeks: [geaendert, ...vorher.fsWeeks.slice(1)] } }
  }

  it('eine Aktion ohne Treffpunkt-Fall schreibt die Woche, die sich geändert hat — und nur sie', () => {
    const { vorher, nachher } = mitGeaenderterWoche()
    persist(vorher, nachher, { type: 'toggleReminderRepeat' })
    expect(wochen.saveFsWeek).toHaveBeenCalledTimes(1)
    // Ein anderer Ort ist ein anderer Termin: Was am Treffpunkt zugesagt war, geht mit.
    const start = vorher.weeks[0]!.start
    expect(wochen.saveFsWeek).toHaveBeenCalledWith('c1', start, nachher.fsWeeks[0], expect.any(Function))
    expect(vi.mocked(wochen.saveFsWeek).mock.lastCall?.[3]?.()).toEqual([fsTaskKey(start, vorher.fsWeeks[0]![0]!.id)])
  })

  it('was eine Function schreibt oder was geladen wird, geht nicht noch einmal hinaus', () => {
    const { vorher, nachher } = mitGeaenderterWoche()
    persist(vorher, nachher, { type: 'platzUebernehmen', key: 'x' })
    persist(vorher, nachher, { type: 'takeSubstitute', key: 'x' })
    persist(vorher, nachher, { type: 'hydrate', payload: ladung() })
    expect(wochen.saveFsWeek).not.toHaveBeenCalled()
  })
})
