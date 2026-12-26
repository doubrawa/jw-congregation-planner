/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reducer } from './reducer'
import type { AppAction, AppState, HydratePayload } from './context'
import { demoZustand } from '../../tests/testdaten/demo-start'
import {
  buildDemoFsWeeks,
  buildDemoWeeks,
  buildImportWeek,
  CONGREGATION,
  DEMO_ABSENCES,
  DEMO_FS_RULES,
  DEMO_GROUPS,
  DEMO_NOTIFICATIONS,
  DEMO_PERSONS,
  DEMO_REMINDERS,
  DEMO_SERVICES,
} from '../../tests/testdaten/testdaten'
import { neueRegel } from '../data/fs'
import { mahlDienste } from '../data/gedaechtnismahl'
import { isSong } from '../data/helpers'
import { tagNach } from '../data/meeting-dates'
import { offeneMeldungen } from '../data/plan-versand'
import { sentKey } from '../data/planung/schluessel'
import type { PartItem, Week } from '../data/types'

/**
 * **Der Reducer ist rein — gemessen statt behauptet.**
 *
 * Die ganze Anwendung hängt daran: `persist.ts` entscheidet allein über den
 * Referenzvergleich `prev` gegen `next`, welche Zeilen geschrieben werden, und
 * die Selektoren (T41) wecken einen Baustein nur, wenn sich *sein* Ausschnitt
 * geändert hat. Wird irgendwo im Zustand an Ort und Stelle geschrieben, bleibt
 * die Referenz gleich — dann wird die Änderung weder gespeichert noch
 * gezeichnet, und beides fällt erst beim nächsten Laden auf.
 *
 * Nachlesen kann man das nicht: Es sind über 90 Aktionen, und der Weg führt
 * durch `planung/`, `fs.ts`, `meeting-edit.ts`, `aux-class.ts` und
 * `termine.ts`. Hier wird es deshalb erzwungen — der Zustand geht
 * **tiefgefroren** hinein. Jeder Schreibzugriff auf ein eingefrorenes Objekt
 * wirft im strikten Modus (und ES-Module sind immer strikt), der Test schlägt
 * also mit dem genauen Ort fehl statt mit einem stillen Datenverlust Wochen
 * später.
 */
function tiefFrieren<T>(wert: T, gesehen = new WeakSet<object>()): T {
  if (wert === null || typeof wert !== 'object') return wert
  const o = wert as unknown as object
  if (gesehen.has(o)) return wert
  gesehen.add(o)
  // Ein Datum hat interne Felder, keine Eigenschaften — Einfrieren brächte
  // nichts und nähme nur `setDate` die Wirkung, ohne dass es auffiele.
  if (wert instanceof Date) return wert
  for (const v of Object.values(o)) tiefFrieren(v, gesehen)
  Object.freeze(o)
  return wert
}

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

/** Die Ladung, nachdem der Planer alles gesendet hat — erst dann stehen Aufgaben unter „Meine Aufgaben". */
function gesendeteLadung(): HydratePayload {
  const p = ladung()
  const meldungen = p.weeks.flatMap((w, wi) =>
    offeneMeldungen(w, p.fsWeeks[wi], p.services, {}, {}, p.congregation.times),
  )
  return { ...p, sentLog: Object.fromEntries(meldungen.map((m) => [sentKey(m.key, m.name), '2026-09-06T18:00:00.000Z'])) }
}

/** Erster zuteilbarer Programmpunkt einer Zusammenkunft. */
function ersterPunkt(week: Week, tab: 'mid' | 'we'): { si: number; ii: number } {
  const sections = week[tab].sections
  for (let si = 0; si < sections.length; si++) {
    const items = sections[si]!.items
    for (let ii = 0; ii < items.length; ii++) {
      const it = items[ii]!
      if (!isSong(it) && (it as PartItem).names.length > 0) return { si, ii }
    }
  }
  throw new Error('kein Programmpunkt gefunden')
}

/**
 * Alle Schreib-Aktionen mit brauchbaren Nutzdaten — abgeleitet aus dem Zustand,
 * damit sie wirklich greifen und nicht am ersten `if` abprallen.
 *
 * Bewusst **nacheinander** auf demselben Faden: So sieht jede Aktion einen
 * Zustand, den eine andere gerade gebaut hat, und nicht nur die Demo-Daten.
 */
function schreibfolge(s: AppState): AppAction[] {
  const week = s.weeks[0]!
  const p = ersterPunkt(week, 'mid')
  const person = s.persons[0]!
  const zweite = s.persons[1]!
  const svc = s.services[0]!
  const grp = s.groups[0]!
  const inst = s.fsWeeks[0]?.[0]
  const regel = s.fsRules[0]!
  const folge: AppAction[] = [
    { type: 'setTab', tab: 'mid' },
    // Programmpunkte
    { type: 'openSlot', sel: { kind: 'part', wi: 0, tab: 'mid', si: p.si, ii: p.ii, ni: 0, priv: null, groups: false, label: 'x' } },
    { type: 'assign', name: `${person.fn} ${person.ln}`, pid: person.id },
    { type: 'assign', name: '' },
    { type: 'closeSlot' },
    { type: 'togglePartner', si: p.si, ii: p.ii },
    { type: 'togglePartner', si: p.si, ii: p.ii },
    { type: 'setPartThema', tab: 'mid', si: p.si, ii: p.ii, begriff: 'Thema', thema: 'Probe' },
    { type: 'talkEdit', si: p.si, ii: p.ii, title: 'Probevortrag' },
    { type: 'openingSong', song: '12' },
    { type: 'closingSong', song: '34' },
    { type: 'autoAssign', scope: 'all' },
    // Ratgeber-Platz der Zusätzlichen Klasse
    { type: 'openSlot', sel: { kind: 'ratgeber', wi: 0, tab: 'mid', priv: null, groups: false, label: 'x' } },
    { type: 'assign', name: `${zweite.fn} ${zweite.ln}`, pid: zweite.id },
    { type: 'closeSlot' },
    { type: 'setAuxClass', on: false },
    { type: 'setAuxClass', on: true },
    // Leben-und-Dienst-Punkte
    { type: 'lacAdd', si: p.si, title: 'Neuer Punkt' },
    { type: 'lacMinuten', si: p.si, ii: p.ii, mins: 19 },
    { type: 'lacMove', si: p.si, ii: p.ii, dir: 1 },
    { type: 'lacTitel', si: p.si, ii: p.ii, title: 'Neuer Titel' },
    { type: 'lacRemove', si: p.si, ii: p.ii },
    // Wochen-Sonderfälle
    { type: 'setAbweichung', tab: 'mid', patch: { wd: 3, time: '19:30' } },
    { type: 'setAbweichung', tab: 'mid', patch: { cancelled: true, reason: 'Probe' } },
    { type: 'setAnlass', art: 'co' },
    { type: 'setAnlassTermin', patch: { von: '2026-09-12', bis: '2026-09-13' } },
    { type: 'setAnlass', art: null },
    // Termine
    { type: 'terminAdd' },
    { type: 'terminAdd' },
    // Personen und Stammdaten
    { type: 'updatePerson', id: person.id, patch: { female: !person.female } },
    { type: 'setFamily', id: person.id, memberId: zweite.id, add: true },
    { type: 'setFamily', id: person.id, memberId: zweite.id, add: false },
    { type: 'changeServiceCount', key: svc.key, delta: 1 },
    { type: 'changeServiceCount', key: svc.key, delta: -1 },
    { type: 'renameService', key: svc.key, name: 'Probedienst' },
    { type: 'addService', service: { key: 'probe', name: 'Probe', count: 2 } },
    { type: 'removeService', key: 'probe' },
    { type: 'addGroup', group: { id: 'g-probe', name: 'Probe', overseerId: '', assistantId: '' } },
    { type: 'updateGroup', id: grp.id, patch: { overseerId: person.id } },
    { type: 'removeGroup', id: 'g-probe' },
    { type: 'updateCongregation', patch: { hall: 'Probesaal' } },
    { type: 'updateCongregation', patch: { times: { mid: { wd: 3, time: '19:30' }, we: { wd: 0, time: '09:30' } } } },
    // Treffpunkte
    { type: 'fsAutoAssign', onlyGroup: null },
    { type: 'fsRuleAdd', rule: neueRegel(grp.name) },
    { type: 'fsRuleUpdate', id: regel.id, patch: { time: '09:15' } },
    { type: 'fsRuleRemove', id: regel.id },
    // Abwesenheiten, Mitteilungen, Erinnerungen
    { type: 'addAbsence', absence: { id: 'a-probe', personId: person.id, userId: 'u1', from: '2026-10-01', to: '2026-10-05', reason: '' } },
    { type: 'removeAbsence', id: 'a-probe' },
    { type: 'mitteilungGelesen', id: DEMO_NOTIFICATIONS[0]!.id },
    { type: 'markAllRead' },
    { type: 'clearNotifs' },
    { type: 'changeReminder', key: 'first', delta: 1 },
    { type: 'toggleReminderRepeat' },
    // Sprachen
    { type: 'setCongLang', code: 'Englisch' },
    { type: 'addProgLang', code: 'Französisch' },
    { type: 'removeProgLang', code: 'Französisch' },
    { type: 'setLang', lang: 'en' },
    { type: 'setLang', lang: 'de' },
    // Konten
    { type: 'updateMember', userId: 'u1', patch: { admin: true } },
    { type: 'linksAusgestellt', links: [{ personId: 'p-probe', gueltigBis: '2026-10-07T09:00:00.000Z', erstelltAt: '2026-09-07T09:00:00.000Z', gesendetAt: null, benutztAt: null }] },
    // Import
    { type: 'addImportedWeek', week: buildImportWeek() },
    { type: 'startImport' },
    { type: 'stopImport' },
    // Zum Schluss: Person entfernen (löst Gruppen-/Konto-Bezüge)
    { type: 'removePerson', id: zweite.id },
  ]
  if (inst) folge.push({ type: 'fsInstUpdate', wi: 0, id: inst.id, patch: { place: 'Probeort' } })
  return folge
}

describe('Der Zustand wird nie an Ort und Stelle geändert', () => {
  /**
   * **Ein fester Standpunkt im Kalender**, wie in `reducer.test.ts`.
   *
   * Die Nutzlast baut auf den Demo-Wochen auf, und die tragen feste Daten
   * (7.–28. September 2026). Der Reducer wirft Vergangenes aus `myTasks`,
   * also wäre die Liste ab dem 5.10.2026 leer — und der Test hätte nichts
   * mehr zu frieren. Er hätte es selbst gemeldet ("keine eigenen Aufgaben —
   * der Test prüfte nichts"), aber erst als roter Lauf ohne Anlass. Am
   * 10.9.2026 mit verschobener Uhr gefunden, drei Wochen vor dem Termin.
   */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 7, 10)) // Montag der ersten Demo-Woche
  })
  afterEach(() => vi.useRealTimers())

  it('die Schreib-Aktionen auf einem tiefgefrorenen Zustand', () => {
    let s = tiefFrieren(reducer(demoZustand(), { type: 'hydrate', payload: tiefFrieren(ladung()) }))
    const folge = schreibfolge(s)
    // Gegenprobe: Eine leere Folge prüfte nichts.
    expect(folge.length).toBeGreaterThan(50)
    /*
     * **Wirkungslose Aktionen zählen nicht.**
     *
     * Eine Nutzlast kann veralten — ein Index zeigt auf einen Platz, den es
     * nicht mehr gibt, eine Id gehört keinem Eintrag mehr. Der Reducer gibt
     * dann denselben Zustand zurück, und ein eingefrorenes Objekt, das nie
     * angefasst wird, beweist gar nichts. Deshalb wird mitgezählt, wie viele
     * Aktionen wirklich einen neuen Zustand gebaut haben.
     */
    let wirksam = 0
    for (const action of folge) {
      // Der Ort steht in der Meldung — sonst sucht man die ganze Folge ab.
      try {
        const vorher = s
        s = tiefFrieren(reducer(s, action))
        if (s !== vorher) wirksam++
      } catch (e) {
        throw new Error(`${action.type}: ${(e as Error).message}`)
      }
    }
    // Gemessen: 65 von 66. Die eine Ausnahme ist `setTab` auf den Reiter, der
    // ohnehin schon steht — sie eröffnet nur die Folge.
    expect(wirksam, 'zu wenige Aktionen wirkten — Nutzlast veraltet?').toBeGreaterThan(
      folge.length - 3,
    )
  })

  it('… auch das Gedächtnismahl und die vorgemerkten Termine (T243, T242)', () => {
    let s = tiefFrieren(reducer(demoZustand(), { type: 'hydrate', payload: tiefFrieren(ladung()) }))
    const tun = (action: AppAction): void => {
      const vorher = s
      s = tiefFrieren(reducer(s, action))
      expect(s, `${action.type} wirkte nicht`).not.toBe(vorher)
    }
    tun({ type: 'setAnlass', art: 'mem' })
    tun({ type: 'setAnlassTermin', patch: { von: '2026-09-10', zeit: '19:30', ort: 'Stadthalle' } })
    tun({ type: 'mahlDienstHinzu', titel: 'Türordner' })
    const { iid } = mahlDienste(s.weeks[0]!.mid)[0]!
    tun({ type: 'mahlPlaetze', iid, anzahl: 3 })
    tun({ type: 'setTab', tab: 'mid' })
    tun({ type: 'openingSong', song: '18' })
    tun({ type: 'mahlDienstWeg', iid })
    // Der Tag wechselt die Stelle, dann kommt die verdrängte Zusammenkunft zurück.
    tun({ type: 'setAnlassTermin', patch: { von: '2026-09-12' } })
    tun({ type: 'setAnlass', art: null })

    tun({ type: 'anlassVormerken', woche: '2027-03-22', anlass: { art: 'mem', von: '2027-03-22' } })
    tun({ type: 'anlassVormerken', woche: '2027-03-22', anlass: { art: 'co' } })
    // Eine Woche, die es schon gibt, bekommt den Anlass selbst.
    tun({ type: 'anlassVormerken', woche: s.weeks[1]!.start, anlass: { art: 'kongress', von: tagNach(s.weeks[1]!.start, 4) } })
    tun({ type: 'anlassVormerkungWeg', id: s.vorgemerkteAnlaesse[0]!.id })
  })

  it('… auch die eigenen Aufgaben (bestätigen, absagen, einspringen)', () => {
    let s = tiefFrieren(reducer(demoZustand(), { type: 'hydrate', payload: tiefFrieren(gesendeteLadung()) }))
    const ids = s.myTasks.map((x) => x.id)
    expect(ids.length, 'keine eigenen Aufgaben — der Test prüfte nichts').toBeGreaterThan(0)
    for (const id of ids) {
      const schritte: AppAction[] = [
        { type: 'openMyTask', id },
        { type: 'confirmTask', id },
        { type: 'declineTask', ids: [id] },
        { type: 'closeMyTask' },
      ]
      for (const action of schritte) {
        try {
          s = tiefFrieren(reducer(s, action))
        } catch (e) {
          throw new Error(`${action.type} (${id}): ${(e as Error).message}`)
        }
      }
    }
    for (const req of s.substituteReqs) {
      s = tiefFrieren(reducer(s, { type: 'takeSubstitute', key: req.key }))
    }
  })

  /*
   * „Rückgängig" in der Meldung nach „Automatisch" steht in keiner festen
   * Folge: Was es zurücknimmt, weiß erst die Meldung. Deshalb hier eigens —
   * Zusammenkünfte und Treffpunkte, beide Male mit Wirkung.
   */
  it('… auch „Rückgängig" nach dem automatischen Zuteilen', () => {
    const start = tiefFrieren(reducer(demoZustand(), { type: 'hydrate', payload: tiefFrieren(ladung()) }))
    const leiterFrei = tiefFrieren({ ...start, fsWeeks: start.fsWeeks.map((w) => w.map((i) => ({ ...i, leader: '', lpid: undefined }))) })
    for (const [vorher, auto] of [
      [start, { type: 'autoAssign', scope: 'all', umfang: 'woche' }],
      [leiterFrei, { type: 'fsAutoAssign', onlyGroup: null }],
    ] as const) {
      const s = tiefFrieren(reducer(vorher, auto))
      const zurueck = s.toast?.handlung?.aktion
      expect(zurueck?.type, auto.type).toBe('autoZurueck')
      try {
        expect(reducer(s, zurueck!), auto.type).not.toBe(s)
      } catch (e) {
        throw new Error(`autoZurueck nach ${auto.type}: ${(e as Error).message}`)
      }
    }
  })
})
