import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Verkettbarer Supabase-Stub: jede Methode liefert dasselbe Objekt zurück und
 * ist zugleich „thenable" (löst zu {data:null,error:null} auf) — so funktioniert
 * jede Kette `.from().upsert()`, `.delete().eq()`, `.update().eq().eq()`,
 * `.rpc()`. Geprüft wird, WELCHE Tabelle + Terminal-Operation aufgerufen wurde.
 */
const chain = vi.hoisted(() => {
  const c: Record<string, ReturnType<typeof vi.fn>> & {
    then: unknown
    functions: { invoke: ReturnType<typeof vi.fn> }
  } = {} as never
  for (const m of ['from', 'select', 'insert', 'upsert', 'update', 'delete', 'eq', 'in', 'is', 'not', 'order', 'maybeSingle', 'rpc']) {
    c[m] = vi.fn(() => c)
  }
  c.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: null })
  // Edge Functions laufen nicht über die Kette, sondern über einen eigenen Zweig.
  c.functions = { invoke: vi.fn(() => Promise.resolve({ data: null, error: null })) }
  return c
})

vi.mock('./supabase', () => ({ supabase: chain }))

import { deleteAnmeldeLink, deleteMemberRow, saveMemberRow } from './daten/konto'
import {
  deleteNotifications,
  deletePushSubscription,
  markNotificationRead,
  markNotificationsRead,
  notifyPlanners,
  savePushSubscription,
  savePushLanguage,
  pushAboEigen,
  pushAboEintragen,
} from './daten/mitteilungen'
import {
  deleteAbsenceRow,
  deletePersonRow,
  saveAbsence,
  savePerson,
  savePersonGroup,
  saveFamily,
  deleteHouseholdRow,
  planerNotizenAus,
  saveNichtZusammen,
  savePlanerNotiz,
  saveWannRegel,
} from './daten/personen'
import { saveFsRules, saveTrolleys } from './daten/predigtdienst'
import { setKonfliktMelder, setSchreibfehlerMelder } from './daten/schreibweg'
import {
  deleteGroupRow,
  deleteServiceRow,
  saveCongregationInfo,
  saveGroupRow,
  saveService,
  saveSettings,
} from './daten/versammlung'
import { erinnerungSenden, nachrichtVermerken, persoenlichBescheid, sendPlan, setEntzugMelder, sendPlanEntzug } from './daten/versand'
import { saveAnlaesse, saveFsWeek, saveWeek, saveAnwesenheit, saveVortraege } from './daten/wochen'
import {
  absageMelden,
  deleteConfirmationRows,
  gesuchAblehnen,
  saveConfirmation,
  substituteSeek,
  substituteTake,
  substituteWithdraw,
  platzFuellen,
  zusageZuruecknehmen,
} from './daten/zusagen'
import type { Group, Person, Service, Week } from '../data/types'
import { schreibenAbwarten } from './schreiben-unterwegs'
import { isoDay } from '../data/meeting-dates'
import { STANDARD_ZEITEN } from '../data/vorgaben'

const person = { id: 'p1', fn: 'A', ln: 'B', role: 'verkuendiger', priv: {} as Person['priv'], grp: null } as Person
const group: Group = { id: 'g1', name: 'G', overseerId: null, assistantId: null }
const service: Service = { key: 'mik', name: 'Mikrofone', count: 2, groups: false }

beforeEach(() => vi.clearAllMocks())

describe('Upsert-Schreiber (onConflict)', () => {
  /*
    `saveWeek` ist seit T39 **kein** Upsert mehr: die Woche trägt einen Stand
    (`weeks.updated_at`), und der Schreibvorgang nennt den Stand, auf dem er
    beruht. Ein Upsert kennt diese Bedingung nicht — er überschreibt immer, und
    genau daran verlor der zweite Planer die Arbeit des ersten.

    Der Ablauf mit allen Verzweigungen steht in `week-konflikt.test.ts`. Hier
    bleibt nur, was in diese Datei gehört: dass ohne Kennung nichts geschrieben
    wird, und dass es kein Upsert mehr ist.
  */
  // `saveWeek` schreibt seit T39 über eine Warteschlange je Woche und ist damit
  // asynchron — die Kette läuft erst im nächsten Tick.
  const geschrieben = () => new Promise((r) => setTimeout(r, 0))

  it('saveWeek ist kein Upsert — der Stand entscheidet (T39), die Zusagen gehen mit', async () => {
    saveWeek('c1', { range: 'X', start: '2026-09-07' } as Week, () => ['2026-09-07|mid|part|a1|0'])
    await geschrieben()
    expect(chain.rpc).toHaveBeenCalledWith('woche_speichern', {
      p_cong: 'c1',
      p_start: '2026-09-07',
      p_stand: null,
      p_data: { range: 'X', start: '2026-09-07' },
      p_verfallen: ['2026-09-07|mid|part|a1|0'],
    })
    expect(chain.upsert).not.toHaveBeenCalled()
  })
  it('saveWeek schreibt nichts ohne Kennung der Woche (T66)', async () => {
    // Die Kennung sagt, welche Zeile gemeint ist. Ohne sie gibt es keine —
    // und ein Schreibvorgang ins Ungefähre wäre schlimmer als keiner.
    saveWeek('c1', { range: 'X', start: '' } as Week)
    await geschrieben()
    expect(chain.rpc).not.toHaveBeenCalledWith('woche_speichern', expect.anything())
  })

  /*
    Eine neue Person geht in einem Upsert hinaus. Das liest jede Spalte, die es
    schreibt (`on conflict … do update set x = excluded.x` verlangt das
    Leserecht) — eine Spalte außerhalb der Freigabe ließe die Datenbank jedes
    Anlegen abweisen (42501).
  */
  it('savePerson ohne Vorher → persons upsert der ganzen Zeile, ohne Adresse — und nichts schreibt hinterher', async () => {
    savePerson('c1', person)
    await geschrieben()
    expect(chain.from).toHaveBeenCalledWith('persons')
    expect(chain.upsert).toHaveBeenCalledTimes(1)
    expect(chain.upsert).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', fn: 'A', congregation_id: 'c1' }))
    expect(chain.upsert!.mock.calls[0]![0]).not.toHaveProperty('mail')
    expect(chain.update).not.toHaveBeenCalled()
  })
  it('saveFsRules → eine Zeile je Regel', async () => {
    // Der Grundplan war bis T105 ein JSONB-Blob je Versammlung (samt einer
    // Spalte `base`, die nie gelesen wurde). Jetzt ist jede Regel eine Zeile.
    saveFsRules('c1', [
      { id: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', monthly: 0, skipCong: false },
    ])
    await geschrieben()
    expect(chain.from).toHaveBeenCalledWith('fs_rules')
    expect(chain.upsert).toHaveBeenCalledWith([
      {
        id: 'r1',
        congregation_id: 'c1',
        grp: null,
        wd: 6,
        time: '09:30',
        place: 'Saal',
        monthly: 0,
        skip_cong: false,
        aus: [],
      },
    ])
  })

  const regel = { id: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', monthly: 0, skipCong: false }

  it('saveFsRules mit dem Stand davor → nur die geänderte Spalte, die übrigen bleiben dem anderen Planer', async () => {
    saveFsRules('c1', [{ ...regel, time: '10:00' }], [], [regel])
    await geschrieben()
    expect(chain.update).toHaveBeenCalledWith({ time: '10:00' })
    expect(chain.upsert).not.toHaveBeenCalled()
  })

  it('eine ausgesetzte Woche kommt zu den gespeicherten dazu, statt sie zu ersetzen', async () => {
    chain.maybeSingle!.mockReturnValueOnce(Promise.resolve({ data: { aus: ['2026-09-21'] }, error: null }) as never)
    saveFsRules('c1', [{ ...regel, aus: ['2026-09-14'] }], [], [regel])
    await geschrieben()
    expect(chain.update).toHaveBeenCalledWith({ aus: ['2026-09-21', '2026-09-14'] })
  })

  it('zurückgenommen wird nur die eigene', async () => {
    chain.maybeSingle!.mockReturnValueOnce(
      Promise.resolve({ data: { aus: ['2026-09-14', '2026-09-21'] }, error: null }) as never,
    )
    saveFsRules('c1', [{ ...regel, aus: [] }], [], [{ ...regel, aus: ['2026-09-14'] }])
    await geschrieben()
    expect(chain.update).toHaveBeenCalledWith({ aus: ['2026-09-21'] })
  })

  it('eine neue Regel geht auch dann ganz hinaus', async () => {
    saveFsRules('c1', [regel], [], [])
    await geschrieben()
    expect(chain.upsert).toHaveBeenCalledWith([expect.objectContaining({ id: 'r1', place: 'Saal' })])
    expect(chain.update).not.toHaveBeenCalled()
  })

  it('saveTrolleys → eine Zeile je Trolley, und gelöscht wird nie', async () => {
    // Einen Trolley entfernt die Function `trolley`, die den Eingetragenen
    // Bescheid sagt — dieser Weg schreibt nur an.
    saveTrolleys('c1', [{ id: 'tr1', name: 'Trolley 1', ort: 'Depot', hinweis: '' }])
    await geschrieben()
    expect(chain.from).toHaveBeenCalledWith('trolleys')
    expect(chain.upsert).toHaveBeenCalledWith([
      { id: 'tr1', congregation_id: 'c1', name: 'Trolley 1', ort: 'Depot', hinweis: '' },
    ])
    expect(chain.delete).not.toHaveBeenCalled()
  })

  it('saveFsRules ohne Streichungen löscht nichts — auch nicht die Regel eines anderen', async () => {
    /*
      Hier stand `delete … where id not in (<meine Regeln>)`. Das räumte jede
      Zeile weg, die der Aufrufer nicht kannte — also auch die Regel, die ein
      zweiter Planer gerade angelegt hatte. Ohne Fehler und auf beiden
      Bildschirmen unbemerkt: Der Grundplan hat keine Vergleiche-und-Tausche-
      Sperre wie die Wochen (T39), darf also nichts anfassen, wovon er nichts
      weiß. Gelöscht wird jetzt nur, was **dieser** Planer entfernt hat.
    */
    saveFsRules('c1', [
      { id: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', monthly: 0, skipCong: false },
    ])
    await geschrieben()
    expect(chain.delete).not.toHaveBeenCalled()
  })

  it('saveFsRules löscht die gestrichenen Regeln — über ihre Kennung', async () => {
    // Erst weg, dann der Rest per upsert. Die beiden Schritte laufen
    // **nacheinander**, der zweite also erst im nächsten Tick.
    saveFsRules(
      'c1',
      [{ id: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', monthly: 0, skipCong: false }],
      ['r7', 'r8'],
    )
    await geschrieben()
    expect(chain.delete).toHaveBeenCalled()
    expect(chain.in).toHaveBeenCalledWith('id', ['r7', 'r8'])
    expect(chain.upsert).toHaveBeenCalled()
  })
  it('saveFsWeek legt eine Woche ohne bekannten Stand an — kein Upsert mehr (15.10.2026)', async () => {
    // Den Ablauf mit Stand und Konflikt prüft `fs-woche-konflikt.test.ts`.
    saveFsWeek('c1', '2026-09-14', [])
    await geschrieben()
    expect(chain.rpc).toHaveBeenCalledWith('treffpunkte_speichern', {
      p_cong: 'c1',
      p_start: '2026-09-14',
      p_stand: null,
      p_data: [],
      p_verfallen: [],
    })
    expect(chain.upsert).not.toHaveBeenCalled()
  })
  it('saveFsWeek schreibt ebenfalls nichts ohne Kennung', () => {
    saveFsWeek('c1', '', [])
    expect(chain.rpc).not.toHaveBeenCalledWith('treffpunkte_speichern', expect.anything())
  })
  it('saveService → services upsert', () => {
    saveService('c1', service, 4)
    expect(chain.from).toHaveBeenCalledWith('services')
    expect(chain.upsert).toHaveBeenCalledWith(expect.objectContaining({ key: 'mik', position: 4 }), { onConflict: 'congregation_id,key' })
  })
  it('saveGroupRow → groups upsert; saveConfirmation → confirmations upsert', () => {
    saveGroupRow('c1', group, 2)
    expect(chain.from).toHaveBeenCalledWith('groups')
    // Die Position muss mit: geladen wird `.order('position')`, und bei lauter
    // Nullen entscheidet die Ablage der Datenbank — auch über die Reihenfolge,
    // in der die Reinigung rotiert.
    expect(chain.upsert).toHaveBeenCalledWith(expect.objectContaining({ id: group.id, position: 2 }))
    // Ob sie reinigt, geht mit (18.10.2026) — auch das Zurücknehmen.
    expect(chain.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ ohne_reinigung: false }))
    saveGroupRow('c1', { ...group, ohneReinigung: true }, 2)
    expect(chain.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ id: group.id, ohne_reinigung: true }))
    saveConfirmation('c1', 'u1', 'k1', 'bestätigt')
    expect(chain.from).toHaveBeenCalledWith('confirmations')
    expect(chain.upsert).toHaveBeenCalledWith(expect.objectContaining({ task_key: 'k1', status: 'bestätigt' }), { onConflict: 'congregation_id,task_key,user_id' })
  })
  it('gesuchAblehnen → abgelehnte_gesuche, eine schon gegebene Antwort ist kein Fehler (1.11.2026)', () => {
    // Ein zweites Fenster desselben Kontos kann vor dem Laden dasselbe Gesuch ablehnen.
    gesuchAblehnen('c1', 'u1', 'k1', 'Max Platzhalter')
    expect(chain.from).toHaveBeenCalledWith('abgelehnte_gesuche')
    expect(chain.upsert).toHaveBeenCalledWith(
      { congregation_id: 'c1', user_id: 'u1', task_key: 'k1', abgesagt_von: 'Max Platzhalter' },
      { onConflict: 'congregation_id,user_id,task_key,abgesagt_von', ignoreDuplicates: true },
    )
  })
  it('savePushSubscription → push_subscriptions upsert (endpoint)', () => {
    savePushSubscription('c1', 'u1', { endpoint: 'e', p256dh: 'p', auth: 'a' }, 'fr')
    expect(chain.from).toHaveBeenCalledWith('push_subscriptions')
    // Die Sprache muss mit: Push-Text entsteht beim Versand und ist danach fest.
    expect(chain.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'e', lang: 'fr' }),
      { onConflict: 'endpoint' },
    )
  })
})

describe('Insert-Schreiber', () => {
  it('saveAbsence → absences insert, Person und Ersteller aus dem Datensatz', () => {
    /*
     * Beide standen bis August 2026 als eigene Parameter daneben — und der
     * Aufrufer füllte sie aus dem angemeldeten Konto. Seit der Planer im
     * Personen-Detail für **andere** einträgt, wäre das die falsche Person, ohne
     * dass es auffiele. Deshalb hier ausdrücklich geprüft: geschrieben wird, was
     * im Datensatz steht.
     */
    saveAbsence('c1', { id: 'a1', personId: 'p-fremd', userId: 'u1', from: '2026-01-01', to: '2026-01-02', reason: 'r' })
    expect(chain.from).toHaveBeenCalledWith('absences')
    expect(chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'a1', person_id: 'p-fremd', user_id: 'u1',
        from_date: '2026-01-01', to_date: '2026-01-02',
      }),
    )
  })

  it('savePlanerNotiz → eine Zeile je Person: Upsert mit Versammlung und Text', () => {
    savePlanerNotiz('c1', 'p1', 'Schichtdienst, nur in geraden Wochen')
    expect(chain.from).toHaveBeenCalledWith('planer_notizen')
    expect(chain.upsert).toHaveBeenCalledExactlyOnceWith({ person_id: 'p1', congregation_id: 'c1', notiz: 'Schichtdienst, nur in geraden Wochen' }, { onConflict: 'person_id' })
    expect(chain.delete).not.toHaveBeenCalled()
  })

  it('savePlanerNotiz leer → die Zeile geht, statt leer zu werden (die Datenbank kennt keine leere Notiz)', () => {
    savePlanerNotiz('c1', 'p1', '')
    expect(chain.from).toHaveBeenCalledWith('planer_notizen')
    expect(chain.delete).toHaveBeenCalledOnce()
    expect(chain.eq).toHaveBeenCalledWith('person_id', 'p1')
    expect(chain.upsert).not.toHaveBeenCalled()
  })

  it('saveWannRegel → eine Zeile je Person; was nicht begrenzt ist, steht als leer darin', () => {
    saveWannRegel('c1', 'p1', { wochen: { alle: 3, ab: '2026-12-21' } })
    expect(chain.from).toHaveBeenCalledWith('einschraenkungen')
    expect(chain.upsert).toHaveBeenCalledExactlyOnceWith(
      { person_id: 'p1', congregation_id: 'c1', alle_wochen: 3, ab_woche: '2026-12-21', zusammenkunft: null },
      { onConflict: 'person_id' },
    )
    expect(chain.delete).not.toHaveBeenCalled()
  })

  it('saveWannRegel ohne Grenze → die Zeile geht (die Datenbank kennt keine leere)', () => {
    saveWannRegel('c1', 'p1', {})
    expect(chain.from).toHaveBeenCalledWith('einschraenkungen')
    expect(chain.delete).toHaveBeenCalledOnce()
    expect(chain.eq).toHaveBeenCalledExactlyOnceWith('person_id', 'p1')
    expect(chain.upsert).not.toHaveBeenCalled()
  })

  it('saveNichtZusammen → das Paar anlegen, gelöscht wird genau dieses eine', () => {
    saveNichtZusammen('c1', ['p1', 'p2'], true)
    expect(chain.from).toHaveBeenCalledWith('nicht_zusammen')
    expect(chain.upsert).toHaveBeenCalledExactlyOnceWith(
      { congregation_id: 'c1', person_a: 'p1', person_b: 'p2' },
      { onConflict: 'person_a,person_b' },
    )
    saveNichtZusammen('c1', ['p1', 'p2'], false)
    expect(chain.delete).toHaveBeenCalledOnce()
    // Mit nur einer der beiden Bedingungen gingen alle Paare dieser Person.
    expect(chain.eq?.mock.calls).toEqual([['person_a', 'p1'], ['person_b', 'p2']])
  })

  it('planerNotizenAus → Person-Id auf Notiz; ohne Zeilen keine', () => {
    expect(planerNotizenAus([{ person_id: 'p1', notiz: 'a' }, { person_id: 'p2', notiz: 'b' }])).toEqual({ p1: 'a', p2: 'b' })
    expect(planerNotizenAus([])).toEqual({})
  })

  it('saveAbsence → importierte Abwesenheit ohne Ersteller bleibt ohne', () => {
    // `user_id` null = importiert. Ein hier eingesetztes Konto
    // trüge die Zeile in dessen „Deine Einträge".
    saveAbsence('c1', { id: 'a2', personId: 'p1', userId: null, from: '2026-02-01', to: '2026-02-02', reason: '' })
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ id: 'a2', user_id: null }))
  })
  it('notifyPlanners → rpc notify_planners; die Empfänger sucht die Datenbank', () => {
    notifyPlanners('verhindert', 'Verhinderung gemeldet', 'B')
    expect(chain.rpc).toHaveBeenCalledWith('notify_planners', {
      kind: 'verhindert', subject: 'Verhinderung gemeldet', message: 'B',
    })
    // Keine Empfängerliste und kein eigener Insert aus dem Client: Ein
    // Verkündiger kennt die Planer nicht (RLS zeigt ihm nur die eigene Zeile).
    expect(chain.from).not.toHaveBeenCalled()
  })
  it('persoenlichBescheid → rpc persoenlich_bescheid; das Tagebuch schreibt der Client nicht selbst (Phase 5g)', () => {
    persoenlichBescheid('2026-09-07|we|part|i-gebet|0', 'Gustav Test', true)
    expect(chain.rpc).toHaveBeenCalledWith('persoenlich_bescheid', {
      p_task_key: '2026-09-07|we|part|i-gebet|0',
      p_name: 'Gustav Test',
      p_ja: true,
    })
    expect(chain.from).not.toHaveBeenCalled()
  })
  it('nachrichtVermerken → rpc nachricht_vermerken, alle Aufgaben der Nachricht in einem Aufruf (T241)', () => {
    nachrichtVermerken(['2026-09-07|we|part|i-gebet|0', '2026-09-07|mid|helper|mik|0'], 'Gustav Test')
    expect(chain.rpc).toHaveBeenCalledWith('nachricht_vermerken', {
      p_task_keys: ['2026-09-07|we|part|i-gebet|0', '2026-09-07|mid|helper|mik|0'],
      p_name: 'Gustav Test',
    })
    expect(chain.from).not.toHaveBeenCalled()
  })
  it('notifyPlanners mit Aufgabe → der Schlüssel geht als `task` mit (4.10.2026)', () => {
    notifyPlanners('verhindert', 'Verhinderung gemeldet', 'B', '2026-09-14|mid|ratgeber')
    expect(chain.rpc).toHaveBeenCalledWith('notify_planners', {
      kind: 'verhindert', subject: 'Verhinderung gemeldet', message: 'B', task: '2026-09-14|mid|ratgeber',
    })
  })
})

describe('Update-Schreiber', () => {
  /*
   * **Nur die geänderten Spalten** einer Zeile, die es schon gibt. Ändern zwei
   * zugleich verschiedene Felder derselben Person, nähme ein Upsert der ganzen
   * Zeile dem Früheren seine Änderung still zurück.
   */
  describe('mit dem Stand davor: nur, was sich geändert hat', () => {
    it('savePerson → persons update der geänderten Spalten, kein Upsert', () => {
      savePerson('c1', { ...person, ln: 'C', female: true }, person)
      expect(chain.from).toHaveBeenCalledWith('persons')
      expect(chain.update).toHaveBeenCalledWith({ ln: 'C', female: true })
      expect(chain.eq).toHaveBeenCalledWith('id', 'p1')
      expect(chain.upsert).not.toHaveBeenCalled()
    })

    it('savePerson ohne Änderung schreibt nichts — auch nicht, wenn die Bereiche nur anders geordnet sind', () => {
      savePerson('c1', { ...person }, person)
      const priv = (eintraege: [string, boolean][]) => Object.fromEntries(eintraege) as Person['priv']
      savePerson('c1', { ...person, priv: priv([['vortrag', true], ['gebet', true]]) }, { ...person, priv: priv([['gebet', true], ['vortrag', true]]) })
      expect(chain.from).not.toHaveBeenCalled()
    })

    it('savePerson: ein geänderter Bereich schreibt die Bereiche', () => {
      savePerson('c1', { ...person, priv: { gebet: true } as Person['priv'] }, person)
      expect(chain.update).toHaveBeenCalledWith({ priv: { gebet: true } })
    })

    it('saveService → services update, nur die neue Position', () => {
      saveService('c1', service, 3, { eintrag: service, position: 1 })
      expect(chain.from).toHaveBeenCalledWith('services')
      expect(chain.update).toHaveBeenCalledWith({ position: 3 })
      expect(chain.eq).toHaveBeenCalledWith('congregation_id', 'c1')
      expect(chain.eq).toHaveBeenCalledWith('key', 'mik')
      expect(chain.upsert).not.toHaveBeenCalled()
    })

    it('saveGroupRow → groups update, nur der neue Aufseher', () => {
      saveGroupRow('c1', { ...group, overseerId: 'p9' }, 2, { eintrag: group, position: 2 })
      expect(chain.from).toHaveBeenCalledWith('groups')
      expect(chain.update).toHaveBeenCalledWith({ overseer_id: 'p9' })
      expect(chain.eq).toHaveBeenCalledWith('id', 'g1')
      expect(chain.upsert).not.toHaveBeenCalled()
    })

    it('saveMemberRow → nur das geänderte Recht', () => {
      const konto = { userId: 'u1', email: '', personId: 'p1', admin: false, zuteiler: false }
      saveMemberRow({ ...konto, zuteiler: true }, konto)
      expect(chain.update).toHaveBeenCalledWith({ zuteiler: true })
      expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
    })

    it('unverändert schreibt weder Dienst noch Gruppe noch Konto', () => {
      saveService('c1', service, 1, { eintrag: service, position: 1 })
      saveGroupRow('c1', group, 2, { eintrag: { ...group }, position: 2 })
      const konto = { userId: 'u1', email: '', personId: 'p1', admin: true, zuteiler: false }
      saveMemberRow(konto, { ...konto })
      expect(chain.from).not.toHaveBeenCalled()
    })
  })

  it('savePersonGroup → persons update(grp).eq(id)', () => {
    savePersonGroup(person)
    expect(chain.from).toHaveBeenCalledWith('persons')
    expect(chain.update).toHaveBeenCalledWith({ grp: null })
    expect(chain.eq).toHaveBeenCalledWith('id', 'p1')
  })
  it('markNotificationsRead → notifications update(read).eq.eq', () => {
    markNotificationsRead('c1', 'u1')
    expect(chain.update).toHaveBeenCalledWith({ read: true })
    expect(chain.eq).toHaveBeenCalledWith('congregation_id', 'c1')
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
  })
  it('deleteNotifications → notifications delete, nur die eigenen dieser Versammlung (T140)', () => {
    deleteNotifications('c1', 'u1')
    expect(chain.from).toHaveBeenCalledWith('notifications')
    expect(chain.delete).toHaveBeenCalled()
    expect(chain.eq).toHaveBeenCalledWith('congregation_id', 'c1')
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
  })
  it('markNotificationRead → nur die eine Zeile, und nur die eigene', () => {
    markNotificationRead('c1', 'u1', 'n7')
    expect(chain.from).toHaveBeenCalledWith('notifications')
    expect(chain.update).toHaveBeenCalledWith({ read: true })
    expect(chain.eq).toHaveBeenCalledWith('congregation_id', 'c1')
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
    expect(chain.eq).toHaveBeenCalledWith('id', 'n7')
  })
  it('saveCongregationInfo / saveSettings → congregations update', () => {
    saveCongregationInfo('c1', { name: 'N', hall: 'H', times: STANDARD_ZEITEN })
    expect(chain.from).toHaveBeenCalledWith('congregations')
    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'N', mid_wd: 2, mid_time: '19:00', we_wd: 0, we_time: '10:00' }),
    )
    vi.clearAllMocks()
    // Einstellungen sind Spalten, kein JSONB-Beutel mehr. Der Zustand führt den
    // Anzeigenamen, gespeichert wird der jw.org-Code — ein Name ist keine
    // Kennung (Kopf von schema.sql), und die Liste der 482 Namen kann sich
    // ändern, ohne dass eine Versammlung davon wüsste.
    saveSettings('c1', {
      reminders: { first: 7, last: 1, repeat: false },
      congLang: 'de',
      progLangs: ['en', 'es'],
      auxClass: false,
    })
    expect(chain.update).toHaveBeenCalledWith({
      reminder_first: 7,
      reminder_last: 1,
      reminder_repeat: false,
      cong_lang: 'de',
      prog_langs: ['en', 'es'],
      aux_class: false,
    })
  })

  it('Stammdaten und Einstellungen schreiben nur die übergebenen Spalten (15.10.2026)', () => {
    // Ein zweiter Admin mit älterem Stand schrieb sonst zurück, was der erste
    // eben geändert hatte — hier gehen nur die Spalten der Änderung hinaus.
    saveSettings('c1', { auxClass: true })
    expect(chain.update).toHaveBeenCalledWith({ aux_class: true })
    vi.clearAllMocks()
    saveCongregationInfo('c1', { hall: 'Saal' })
    expect(chain.update).toHaveBeenCalledWith({ hall: 'Saal' })
    vi.clearAllMocks()
    // Nichts zu ändern, nichts zu schreiben.
    saveSettings('c1', {})
    saveCongregationInfo('c1', {})
    expect(chain.update).not.toHaveBeenCalled()
  })

  it('die Zusammenkunftszeiten gehen als Ganzes hinaus: Grundzeit und Wechsel (13.11.2026)', () => {
    // Was in einer Woche gilt, ergibt sich aus beidem. Ginge die Grundzeit ohne
    // die Wechsel hinaus, bliebe ein gestrichener Wechsel in der Datenbank
    // stehen — und käme mit dem nächsten Laden zurück.
    saveCongregationInfo('c1', {
      times: {
        mid: { wd: 2, time: '19:00', spaeter: [{ ab: '2027-01-04', wd: 4, time: '19:30' }] },
        we: { wd: 0, time: '10:00' },
      },
    })
    expect(chain.update).toHaveBeenCalledWith({
      mid_wd: 2,
      mid_time: '19:00',
      we_wd: 0,
      we_time: '10:00',
      zeiten_ab: [{ ab: '2027-01-04', tab: 'mid', wd: 4, time: '19:30' }],
    })
    vi.clearAllMocks()
    // Ohne Wechsel die leere Liste — nicht „nichts": Sonst bliebe der alte stehen.
    saveCongregationInfo('c1', { times: STANDARD_ZEITEN })
    expect(chain.update).toHaveBeenCalledWith(expect.objectContaining({ zeiten_ab: [] }))
  })

  it('saveMemberRow — beide Rechte in derselben Zeile', () => {
    saveMemberRow({ userId: 'u1', email: '', personId: 'p1', admin: true, zuteiler: false })
    expect(chain.from).toHaveBeenCalledWith('members')
    expect(chain.update).toHaveBeenCalledWith({ person_id: 'p1', admin: true, zuteiler: false })
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
  })
})

describe('Unterwegs, sobald es losgeht', () => {
  /*
   * Wer auf das Schreiben wartet — das Nachladen, das Abmelden, das Neuladen
   * einer neuen Fassung —, wartet auch auf das, dessen `fetch` noch nicht
   * losging: der zweite Schreibvorgang einer Woche, der auf den ersten
   * wartet; ein Aufruf, der erst das Token holt (`mitverfolgen`).
   */
  const ruhig = (resolve: (v: unknown) => void) => resolve({ data: null, error: null })
  afterEach(() => {
    chain.then = ruhig
  })
  const gleichDanach = () => new Promise((r) => setTimeout(r, 10))

  it('ein Schreiben, dessen Antwort aussteht, hält das Warten auf', async () => {
    let antworten!: () => void
    chain.then = (resolve: (v: unknown) => void) => {
      antworten = () => ruhig(resolve)
    }
    savePerson('c1', person)
    let fertig = false
    const warten = schreibenAbwarten().then(() => {
      fertig = true
    })
    await gleichDanach()
    expect(fertig).toBe(false)
    antworten()
    await warten
    expect(fertig).toBe(true)
  })

  it('ebenso die Schlange einer Tabelle „eine Zeile je …" (Grundplan, Besuche, Vorträge)', async () => {
    let antworten!: () => void
    chain.then = (resolve: (v: unknown) => void) => {
      antworten = () => ruhig(resolve)
    }
    saveFsRules('c1', [{ id: 'r1', grp: null, wd: 6, time: '09:30', place: 'Saal', monthly: 0, skipCong: false }])
    let fertig = false
    const warten = schreibenAbwarten().then(() => {
      fertig = true
    })
    await gleichDanach()
    expect(fertig).toBe(false)
    antworten()
    await warten
    expect(fertig).toBe(true)
  })

  it('auch der zweite Schreibvorgang einer Woche, der noch auf den ersten wartet', async () => {
    const antworten: Array<() => void> = []
    chain.then = (resolve: (v: unknown) => void) => {
      antworten.push(() => resolve({ data: [{ stand: `s${antworten.length}` }], error: null }))
    }
    saveWeek('c1', { range: 'A', start: '2026-10-05' } as Week)
    saveWeek('c1', { range: 'B', start: '2026-10-05' } as Week)
    let fertig = false
    const warten = schreibenAbwarten().then(() => {
      fertig = true
    })
    await vi.waitFor(() => expect(antworten).toHaveLength(1))
    antworten[0]!()
    // Der erste ist angekommen; der zweite geht erst jetzt los.
    await vi.waitFor(() => expect(antworten).toHaveLength(2))
    expect(fertig).toBe(false)
    antworten[1]!()
    await warten
    expect(fertig).toBe(true)
  })
})

describe('Delete-Schreiber', () => {
  it('deletePersonRow / deleteGroupRow (.eq id)', () => {
    deletePersonRow('p1')
    expect(chain.from).toHaveBeenCalledWith('persons')
    deleteGroupRow('g1')
    expect(chain.delete).toHaveBeenCalledTimes(2)
    expect(chain.eq).toHaveBeenCalledWith('id', 'g1')
  })
  it('deleteAnmeldeLink zieht den Link einer Person zurück (.eq person_id)', () => {
    deleteAnmeldeLink('p1')
    expect(chain.from).toHaveBeenCalledWith('anmelde_links')
    expect(chain.delete).toHaveBeenCalledTimes(1)
    expect(chain.eq).toHaveBeenCalledWith('person_id', 'p1')
  })
  it('deleteServiceRow (.eq.eq) / deleteMemberRow / deleteAbsenceRow / deletePushSubscription', () => {
    deleteServiceRow('c1', 'mik')
    expect(chain.eq).toHaveBeenCalledWith('key', 'mik')
    deleteMemberRow('u1')
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
    deleteAbsenceRow('a1')
    deletePushSubscription('e1')
    expect(chain.eq).toHaveBeenCalledWith('endpoint', 'e1')
  })
  it('deleteConfirmationRows leert per .in, leer = No-op', () => {
    deleteConfirmationRows('c1', ['k1', 'k2'])
    expect(chain.in).toHaveBeenCalledWith('task_key', ['k1', 'k2'])
    vi.clearAllMocks()
    deleteConfirmationRows('c1', [])
    expect(chain.from).not.toHaveBeenCalled()
  })
})

/**
 * **Die eigene Zusage zurücknehmen** — „Rückgängig" nach dem Bestätigen. Ohne
 * Zeile ist eine Zusage offen; gelöscht werden deshalb die eigenen Zeilen zu
 * genau diesen Aufgaben. Unter demselben Schlüssel kann die Zeile eines
 * anderen stehen (wer abgesagt hat, bevor jemand einsprang) — die bleibt.
 */
describe('Die eigene Zusage zurücknehmen', () => {
  const abwarten = () => new Promise((r) => setTimeout(r, 0))
  const ruhig = (resolve: (v: unknown) => void) => resolve({ data: null, error: null })
  afterEach(() => {
    chain.then = ruhig
  })

  it('löscht die eigenen Zeilen zu genau diesen Aufgaben — eingegrenzt auf Versammlung UND Konto', async () => {
    zusageZuruecknehmen('c1', 'u1', ['k1', 'k2'])
    await abwarten()
    expect(chain.from).toHaveBeenCalledWith('confirmations')
    expect(chain.delete).toHaveBeenCalledTimes(1)
    expect(chain.eq).toHaveBeenCalledWith('congregation_id', 'c1')
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
    expect(chain.in).toHaveBeenCalledWith('task_key', ['k1', 'k2'])
  })

  it('ohne Aufgabe geht nichts hinaus', async () => {
    zusageZuruecknehmen('c1', 'u1', [])
    await abwarten()
    expect(chain.from).not.toHaveBeenCalled()
  })

  /*
   * Bestätigen und gleich „Rückgängig": Beide Aufrufe gehen einzeln hinaus.
   * Käme das Löschen bei langsamem Netz vor dem Bestätigen an, stünde die
   * Zusage danach wieder in der Datenbank — hier offen, dort bestätigt, bis
   * zum nächsten Laden.
   */
  it('wartet auf die Zusage davor: Erst wenn sie geschrieben ist, geht das Löschen hinaus', async () => {
    let antworten: (v: unknown) => void = () => {}
    chain.then = (resolve: (v: unknown) => void) => {
      antworten = resolve
    }
    saveConfirmation('c1', 'u1', 'k1', 'bestätigt')
    await abwarten() // die Zusage ist unterwegs, ihre Antwort steht aus
    chain.then = ruhig
    zusageZuruecknehmen('c1', 'u1', ['k1'])
    await abwarten()
    expect(chain.delete).not.toHaveBeenCalled()
    antworten({ data: null, error: null })
    await abwarten()
    expect(chain.delete).toHaveBeenCalledTimes(1)
  })

  /*
   * Bestätigen, „Rückgängig" und gleich wieder bestätigen (oder „Ich kann
   * nicht"): Ginge die neue Zusage sofort hinaus, käme sie bei langsamem Netz
   * vor dem Löschen an, und das Löschen nähme sie mit — hier „Bestätigt", in
   * der Datenbank keine Zeile.
   */
  it('eine neue Zusage wartet auf das Zurücknehmen davor: erst das Löschen, dann die Zusage', async () => {
    const antworten: Array<(v: unknown) => void> = []
    chain.then = (resolve: (v: unknown) => void) => {
      antworten.push(resolve)
    }
    const kommtAn = async () => {
      await vi.waitFor(() => expect(antworten.length).toBeGreaterThan(0))
      antworten.shift()!({ data: null, error: null })
    }
    try {
      saveConfirmation('c1', 'u1', 'k1', 'bestätigt')
      zusageZuruecknehmen('c1', 'u1', ['k1'])
      saveConfirmation('c1', 'u1', 'k1', 'verhindert')
      await abwarten()
      expect(chain.upsert).toHaveBeenCalledTimes(1)
      expect(chain.delete).not.toHaveBeenCalled()
      await kommtAn() // die erste Zusage
      await vi.waitFor(() => expect(chain.delete).toHaveBeenCalledTimes(1))
      expect(chain.upsert).toHaveBeenCalledTimes(1)
      await kommtAn() // das Löschen
      await vi.waitFor(() => expect(chain.upsert).toHaveBeenCalledTimes(2))
      expect(chain.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({ task_key: 'k1', status: 'verhindert' }),
        expect.anything(),
      )
    } finally {
      // Was noch aussteht, kommt an — sonst wartete das nächste Zurücknehmen ewig.
      chain.then = ruhig
      for (const antwort of antworten.splice(0)) antwort({ data: null, error: null })
    }
  })

  /*
   * „Ich kann nicht" gleich nach „Rückgängig" (Hilfsdienst): Das Gesuch legt
   * Zeilen „Ersatz gesucht" in fremde Glocken. Käme es vor dem Löschen an,
   * räumte der Trigger des Löschens sie wieder ab — die neue Absage wartet ja
   * selbst noch auf das Löschen.
   */
  it('auch ein Ersatzgesuch wartet auf das Zurücknehmen davor', async () => {
    const antworten: Array<(v: unknown) => void> = []
    chain.then = (resolve: (v: unknown) => void) => {
      antworten.push(resolve)
    }
    const kommtAn = async () => {
      await vi.waitFor(() => expect(antworten.length).toBeGreaterThan(0))
      antworten.shift()!({ data: null, error: null })
    }
    try {
      saveConfirmation('c1', 'u1', 'k1', 'bestätigt')
      zusageZuruecknehmen('c1', 'u1', ['k1'])
      substituteSeek('k1')
      await abwarten()
      expect(chain.functions.invoke).not.toHaveBeenCalled()
      await kommtAn() // die Zusage
      await vi.waitFor(() => expect(chain.delete).toHaveBeenCalledTimes(1))
      expect(chain.functions.invoke).not.toHaveBeenCalled()
      await kommtAn() // das Löschen
      await vi.waitFor(() =>
        expect(chain.functions.invoke).toHaveBeenCalledWith('substitute', { body: { action: 'seek', taskKey: 'k1' } }),
      )
    } finally {
      chain.then = ruhig
      for (const antwort of antworten.splice(0)) antwort({ data: null, error: null })
    }
  })

  it('Gegenprobe: Läuft kein Zurücknehmen, geht eine Zusage sofort hinaus — auch nach einem, das schon angekommen ist', async () => {
    zusageZuruecknehmen('c1', 'u1', ['k1'])
    await vi.waitFor(() => expect(chain.delete).toHaveBeenCalledTimes(1))
    await abwarten()
    saveConfirmation('c1', 'u1', 'k1', 'bestätigt')
    expect(chain.upsert).toHaveBeenCalledTimes(1)
  })
})

describe('Fehlgeschlagene Schreibvorgänge werden gemeldet', () => {
  // Die Schreiber sind fire-and-forget: der Erfolgs-Toast entsteht im Reducer,
  // bevor die Datenbank geantwortet hat. Ohne Meldung sah der Nutzer
  // „Zugeteilt", während RLS-Verstoß oder abgelaufenes Token nichts schrieben.
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    setSchreibfehlerMelder(null)
    vi.restoreAllMocks()
  })

  /** Ein Durchlauf der Mikrotask-Warteschlange — run() ist async. */
  const abwarten = () => new Promise((r) => setTimeout(r, 0))

  it('meldet, wenn der Schreibvorgang einen Fehler liefert', async () => {
    const melder = vi.fn()
    setSchreibfehlerMelder(melder)
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: { message: 'rls' } })
    savePerson('c1', person)
    await abwarten()
    expect(melder).toHaveBeenCalledTimes(1)
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: null })
  })

  it('schweigt, solange alles durchgeht', async () => {
    const melder = vi.fn()
    setSchreibfehlerMelder(melder)
    savePerson('c1', person)
    await abwarten()
    expect(melder).not.toHaveBeenCalled()
  })

  it('eine Zusage, die die Datenbank abweist (nicht mehr meine Aufgabe), lädt nach (16.10.2026)', async () => {
    // Mit bloßer Meldung blieb lokal „bestätigt" für einen Platz stehen, den
    // inzwischen ein anderer hat (`task_gehoert_mir` → 42501).
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: { code: '42501', message: 'rls' } })
    saveConfirmation('c1', 'u1', 'k1', 'bestätigt')
    await abwarten()
    expect(konflikt).toHaveBeenCalledTimes(1)
    expect(melder).not.toHaveBeenCalled()
    // Gegenprobe: Ein Netzfehler (ohne Code) bleibt eine Meldung.
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: { message: 'netz' } })
    saveConfirmation('c1', 'u1', 'k1', 'bestätigt')
    await abwarten()
    expect(melder).toHaveBeenCalledTimes(1)
    expect(konflikt).toHaveBeenCalledTimes(1)
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: null })
    setKonfliktMelder(null)
  })

  /** Der Server antwortet mit einem Grund — `functions.invoke` legt die Antwort hinter `error.context`. */
  const abgewiesen = (grund: string) =>
    Promise.resolve({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context: { json: () => Promise.resolve({ error: grund }) } },
    })

  it('Einspringen, das der Server abweist, lädt nach — statt nur zu melden (14.10.2026)', async () => {
    // takeSubstitute ist der Fall, in dem ein stiller Fehlschlag am meisten
    // wehtut: der Aufrufer hat „Übernommen" gesehen, der Slot blieb unverändert.
    // Bis zum 14.10.2026 kam nur die Meldung — und er stand weiter als
    // eingesprungen da, wo längst ein anderer stand. Wie beim freien Platz.
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    chain.functions.invoke.mockReturnValueOnce(abgewiesen('slot-taken'))
    substituteTake('k1')
    await abwarten()
    expect(konflikt).toHaveBeenCalledTimes(1)
    expect(melder).not.toHaveBeenCalled()
    setKonfliktMelder(null)
  })

  it('ein freier Platz, den der Server abweist, lädt nach — statt nur zu melden (4.10.2026)', async () => {
    // Mit bloßer Meldung stünde man hier weiter eingetragen, wo längst ein
    // anderer steht. Der Konflikt-Melder lädt nach (store.tsx).
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    chain.functions.invoke.mockReturnValueOnce(abgewiesen('slot-taken'))
    platzFuellen('k1')
    await abwarten()
    expect(konflikt).toHaveBeenCalledTimes(1)
    expect(melder).not.toHaveBeenCalled()
    setKonfliktMelder(null)
  })

  /*
   * **Der Grund kommt mit** (1.11.2026). Beim Testen: abgesagt, Ersatz gesucht,
   * dann doch gekonnt und zurückgezogen — das andere Gerät tippte noch auf
   * „Übernehmen" und las „Änderung konnte nicht gespeichert werden". Der Server
   * wusste es genauer (`not-sought`) und schickt den Grund in der Antwort.
   */
  it.each([
    ['Einspringen, Gesuch zurückgezogen', () => substituteTake('k1'), 'not-sought', 'nicht-gesucht'],
    ['Freier Platz, schon vergeben', () => platzFuellen('k1'), 'slot-taken', 'vergeben'],
    // Gegenproben: Jeder andere Grund bleibt beim allgemeinen Hinweis —
    // auch derselbe Grund an der anderen Stelle.
    ['Einspringen, anderer Grund', () => substituteTake('k1'), 'meeting-cancelled', undefined],
    ['Einspringen, Woche geändert', () => substituteTake('k1'), 'slot-taken', undefined],
    ['Freier Platz, anderer Grund', () => platzFuellen('k1'), 'not-sought', undefined],
  ])('%s: der Konflikt nennt den Grund des Servers', async (_name, ruf, server, erwartet) => {
    const konflikt = vi.fn()
    setKonfliktMelder(konflikt)
    chain.functions.invoke.mockReturnValueOnce(abgewiesen(server))
    ruf()
    await abwarten()
    expect(konflikt).toHaveBeenCalledTimes(1)
    expect(konflikt).toHaveBeenCalledWith(erwartet)
    setKonfliktMelder(null)
  })

  it('antwortet der Server ohne lesbaren Grund, bleibt der allgemeine Hinweis', async () => {
    const konflikt = vi.fn()
    setKonfliktMelder(konflikt)
    const unlesbar = { json: () => Promise.reject(new SyntaxError('kein JSON')) }
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'non-2xx', context: unlesbar } }))
    substituteTake('k1')
    await abwarten()
    expect(konflikt).toHaveBeenCalledWith(undefined)
    setKonfliktMelder(null)
  })

  /*
   * Kein Netz: Nachladen scheiterte ebenso — der Aufrufer stünde weiter als
   * „übernommen" da, und nach zwei Toasts sagte es ihm nichts mehr. Das Banner
   * „nicht gespeichert" bleibt stehen, bis neu geladen ist.
   */
  it.each([
    ['Einspringen', () => substituteTake('k1')],
    ['Freier Platz', () => platzFuellen('k1')],
  ])('%s ohne Netz: gemeldet wie jeder Schreibfehler, nicht als Konflikt', async (_name, ruf) => {
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    // Wie supabase-js: Hinter `context` liegt der Fehler von `fetch`, keine Antwort.
    const keinNetz = { message: 'Failed to send a request to the Edge Function', context: new TypeError('Failed to fetch') }
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: keinNetz }))
    ruf()
    await abwarten()
    expect(melder).toHaveBeenCalledTimes(1)
    expect(konflikt).not.toHaveBeenCalled()
    setKonfliktMelder(null)
  })

  /*
   * **Die Absage an alle, die planen** (13.11.2026) geht über dieselbe
   * Function: Sie schreibt die Glocken und schickt den Push. Scheitert der
   * Aufruf, hat niemand etwas erfahren — das darf nicht still bleiben.
   */
  it('die Absage nennt die Plätze, die Nachricht und den Kalendertag des Geräts — und keine Versammlung', async () => {
    chain.functions.invoke.mockClear()
    absageMelden(['k1'], 'bin verreist')
    absageMelden(['k2', 'k3'], undefined)
    // Ohne Platz gibt es nichts zu melden.
    absageMelden([], undefined)
    await abwarten()
    const heute = isoDay(new Date())
    expect(chain.functions.invoke.mock.calls).toEqual([
      ['substitute', { body: { action: 'absage', taskKeys: ['k1'], nachricht: 'bin verreist', heute } }],
      ['substitute', { body: { action: 'absage', taskKeys: ['k2', 'k3'], nachricht: '', heute } }],
    ])
  })

  /*
   * **Ein Teil abgewiesen** (14.11.2026): Von mehreren Plätzen meldet die
   * Function, was geht, und nennt den Rest (`abgewiesen`). Ist einer nicht
   * mehr der eigene, zeigt der Bildschirm einen alten Stand — nachgeladen wird
   * wie bei einem ganz abgewiesenen Aufruf.
   */
  const teilweise = (...gruende: string[]) =>
    Promise.resolve({ data: { ok: true, gemeldet: 2, abgewiesen: gruende.map((error, i) => ({ taskKey: `k${i}`, error })) }, error: null })

  it('weist die Function einen von mehreren ab, weil er nicht mehr der eigene ist, wird nachgeladen', async () => {
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    chain.functions.invoke.mockReturnValueOnce(teilweise('not-assigned'))
    absageMelden(['k1', 'k2'], '')
    await abwarten()
    expect(konflikt).toHaveBeenCalledTimes(1)
    expect(melder).not.toHaveBeenCalled()
    setKonfliktMelder(null)
  })

  it('ein anderer Grund für einen Teil bleibt nicht still — wer plant, hat davon nichts erfahren', async () => {
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      chain.functions.invoke.mockReturnValueOnce(teilweise('bad-request'))
      absageMelden(['k1', 'k2'], '')
      await abwarten()
      expect(melder).toHaveBeenCalledTimes(1)
      expect(konflikt).not.toHaveBeenCalled()
    } finally {
      protokoll.mockRestore()
      setKonfliktMelder(null)
    }
  })

  it.each(['not-assigned', 'slot-not-found', 'meeting-cancelled', 'past'])(
    'weist der Server die Absage ab, weil der Platz nicht mehr der eigene ist (%s), wird nachgeladen — ohne Fehlermeldung',
    async (grund) => {
      const melder = vi.fn()
      const konflikt = vi.fn()
      setSchreibfehlerMelder(melder)
      setKonfliktMelder(konflikt)
      chain.functions.invoke.mockReturnValueOnce(abgewiesen(grund))
      absageMelden(['k1'], '')
      await abwarten()
      expect(konflikt).toHaveBeenCalledTimes(1)
      expect(melder).not.toHaveBeenCalled()
      setKonfliktMelder(null)
    },
  )

  it('scheitert die Absage am Netz oder am Server, wird es gemeldet — wer plant, hat nichts erfahren', async () => {
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }))
    absageMelden(['k1'], '')
    await abwarten()
    chain.functions.invoke.mockReturnValueOnce(abgewiesen('server-error'))
    absageMelden(['k1'], '')
    await abwarten()
    expect(melder).toHaveBeenCalledTimes(2)
    expect(konflikt).not.toHaveBeenCalled()
    setKonfliktMelder(null)
  })

  it('geht die Absage durch, bleibt es still', async () => {
    const melder = vi.fn()
    const konflikt = vi.fn()
    setSchreibfehlerMelder(melder)
    setKonfliktMelder(konflikt)
    absageMelden(['k1'], '')
    await abwarten()
    expect(melder).not.toHaveBeenCalled()
    expect(konflikt).not.toHaveBeenCalled()
    setKonfliktMelder(null)
  })

  it.each([
    ['Einspringen', () => substituteTake('k1'), 'take'],
    ['Ersatzsuche', () => substituteSeek('k1'), 'seek'],
    ['Zurückziehen', () => substituteWithdraw('k1'), 'withdraw'],
    ['Freier Platz', () => platzFuellen('k1'), 'fill'],
  ])('%s schickt keine Versammlung mit — die liest der Server selbst (S10)', async (_name, ruf, action) => {
    // Der Server nahm die Versammlung früher aus diesem Rumpf. Ein angehängtes
    // `#` schnitt dort die folgenden Filter ab, und ein einfaches Mitglied
    // konnte damit die Wochen der ganzen Versammlung überschreiben. Er liest
    // sie jetzt aus der eigenen Mitgliedszeile — und was der Client gar nicht
    // erst schickt, kann auch niemand fälschen.
    chain.functions.invoke.mockClear()
    ruf()
    await abwarten()
    const [name, optionen] = chain.functions.invoke.mock.calls[0] as [string, { body: unknown }]
    expect(name).toBe('substitute')
    // Freier Platz und Einspringen nennen dazu den Kalendertag des Geräts — der
    // Server prüft damit, ob die Zusammenkunft vorbei ist.
    const tag = action === 'fill' || action === 'take' ? { heute: isoDay(new Date()) } : {}
    expect(optionen.body).toEqual({ action, taskKey: 'k1', ...tag })
  })
})

/**
 * **Was an `send-plan` geht, wenn eine bestätigte Zuteilung zurückgezogen
 * wird.** Feldnamen und Aktion müssen genau die sein, die die Function liest —
 * ein Tippfehler auf einer Seite ginge still unter: Die Function antwortete
 * 400, der Client protokollierte es nur.
 */
describe('send-plan: der Entzug', () => {
  const abwarten = () => new Promise((r) => setTimeout(r, 0))
  // Auch wenn eine Erwartung scheitert: Melder und Konsolen-Spion gelten nur für den einen Fall.
  afterEach(() => {
    setSchreibfehlerMelder(null)
    vi.restoreAllMocks()
  })

  it('je Entzug Schlüssel, Name, Person, Bezeichnung und Termin — in einem Aufruf', async () => {
    chain.functions.invoke.mockClear()
    const ENTZUG = { key: '2026-09-07|mid|helper|mik|0', name: 'A B', pid: 'p1', label: 'Mikrofone', datum: 'Di' }
    sendPlanEntzug([ENTZUG, { ...ENTZUG, key: '2026-09-07|mid|helper|mik|1' }])
    await abwarten()
    expect(chain.functions.invoke).toHaveBeenCalledTimes(1)
    const [name, optionen] = chain.functions.invoke.mock.calls[0] as [string, { body: { action: string; entzuege: unknown[] } }]
    expect(name).toBe('send-plan')
    expect(optionen.body.action).toBe('entzug')
    expect(optionen.body.entzuege).toEqual([
      { taskKey: '2026-09-07|mid|helper|mik|0', name: 'A B', pid: 'p1', label: 'Mikrofone', datum: 'Di' },
      { taskKey: '2026-09-07|mid|helper|mik|1', name: 'A B', pid: 'p1', label: 'Mikrofone', datum: 'Di' },
    ])
  })

  const ENTZUG_EINER = { key: '2026-09-07|mid|helper|mik|0', name: 'A B', label: 'Mikrofone', datum: 'Di' }

  it('verliert jemand ohne Konto seinen Platz, erfährt der Planer die Namen', async () => {
    const entzug = vi.fn()
    setEntzugMelder(entzug)
    try {
      chain.functions.invoke.mockReturnValueOnce(
        Promise.resolve({ data: { personen: 0, ohneKonto: ['Konto A', 'Konto B'] }, error: null }),
      )
      sendPlanEntzug([ENTZUG_EINER])
      await abwarten()
      expect(entzug).toHaveBeenCalledWith(['Konto A', 'Konto B'])
      // Gegenprobe: Hatten alle ein Konto, sagt niemand etwas.
      entzug.mockClear()
      chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: { personen: 1, ohneKonto: [] }, error: null }))
      sendPlanEntzug([ENTZUG_EINER])
      await abwarten()
      expect(entzug).not.toHaveBeenCalled()
    } finally {
      setEntzugMelder(null)
    }
  })

  it('still Abgegebene gehen mit ihrer Marke hinaus — scheitert nur das, fehlt niemandem eine Nachricht', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const entzug = vi.fn()
    setEntzugMelder(entzug)
    try {
      chain.functions.invoke.mockClear()
      chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'boom' } }))
      sendPlanEntzug([{ ...ENTZUG_EINER, still: true }])
      await abwarten()
      const optionen = chain.functions.invoke.mock.calls[0]![1] as { body: { entzuege: { still?: boolean }[] } }
      expect(optionen.body.entzuege[0]!.still).toBe(true)
      expect(entzug).not.toHaveBeenCalled()
      // Gegenprobe: Ist einer dabei, der es erfahren sollte, wird gewarnt.
      chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'boom' } }))
      sendPlanEntzug([{ ...ENTZUG_EINER, still: true }, ENTZUG_EINER])
      await abwarten()
      expect(entzug).toHaveBeenCalledTimes(1)
    } finally {
      setEntzugMelder(null)
    }
  })

  it('scheitert der Aufruf, erfährt es der Planer — „nicht benachrichtigt", nicht „nicht gespeichert"', async () => {
    // Die Änderung des Planers steht längst in der Datenbank; eine Warnung
    // über einen Verlust, den es nicht gab, wäre falsch (deshalb kein `run()`).
    // Wohl aber weiß der Betroffene nichts — das soll der Planer ihm sagen.
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    const melder = vi.fn()
    const entzug = vi.fn()
    setSchreibfehlerMelder(melder)
    setEntzugMelder(entzug)
    try {
      const ENTZUG = { key: '2026-09-07|mid|helper|mik|0', name: 'A B', pid: 'p1', label: 'Mikrofone', datum: 'Di' }
      chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'boom' } }))
      sendPlanEntzug([ENTZUG])
      await abwarten()
      expect(fehler).toHaveBeenCalledWith('[send-plan/entzug]', 'boom')
      expect(entzug).toHaveBeenCalledTimes(1)
      expect(melder).not.toHaveBeenCalled()
      // Gegenprobe: Geht er durch, steht nichts im Log, und niemand wird gewarnt.
      fehler.mockClear()
      sendPlanEntzug([ENTZUG])
      await abwarten()
      expect(fehler).not.toHaveBeenCalled()
      expect(entzug).toHaveBeenCalledTimes(1)
    } finally {
      setEntzugMelder(null)
    }
  })
})

/**
 * **Jetzt erinnern** (T121, Phase 5g-3): Aktion und Feldnamen, wie die Function
 * sie liest — und ihre Antwort, wie der Hinweis sie braucht. Ein Fehler kommt
 * als `null` zurück: Der Planer hat gedrückt und muss es erfahren.
 */
describe('send-plan: Jetzt erinnern', () => {
  it('geht als `erinnern` mit Woche und Kalendertag — und bringt zurück, wie viele erinnert wurden', async () => {
    chain.functions.invoke.mockClear()
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: { ok: true, personen: 2, push: 3, schonHeute: 1 }, error: null }))
    const res = await erinnerungSenden('2026-09-07', '2026-09-08')
    expect(chain.functions.invoke).toHaveBeenCalledWith('send-plan', {
      body: { action: 'erinnern', weekStart: '2026-09-07', heute: '2026-09-08' },
    })
    expect(res).toEqual({ personen: 2, schonHeute: 1 })
  })

  it('scheitert der Aufruf, kommt `null` zurück', async () => {
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'boom' } }))
    expect(await erinnerungSenden('2026-09-07', '2026-09-08')).toBeNull()
  })

  it('eine Antwort ohne Zahlen heißt: niemand erinnert — der Hinweis zeigt 0, nicht „undefined"', async () => {
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: { ok: true }, error: null }))
    expect(await erinnerungSenden('2026-09-07', '2026-09-08')).toEqual({ personen: 0, schonHeute: 0 })
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: null }))
    expect(await erinnerungSenden('2026-09-07', '2026-09-08')).toEqual({ personen: 0, schonHeute: 0 })
  })
})

/**
 * Schreiber, die bis zum 31.10.2026 kein Test aufrief — je Weg auch der
 * Gegenfall: was nicht hinausgehen darf, wenn der erste Schritt scheitert oder
 * nichts zu schreiben ist.
 */
describe('Weitere Schreiber mit Gegenfall', () => {
  const geschrieben = () => new Promise((r) => setTimeout(r, 0))
  const OHNE_FEHLER = chain.then
  // Auch wenn eine Erwartung scheitert: Antworten, Melder und Konsolen-Spion gelten nur für den einen Fall.
  afterEach(() => {
    chain.then = OHNE_FEHLER
    setSchreibfehlerMelder(null)
    vi.restoreAllMocks()
  })
  /** Die nächsten Antworten der Kette der Reihe nach; danach wieder leer und ohne Fehler. */
  function antworten(...folge: Array<{ data?: unknown; error?: unknown }>) {
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: null, ...folge.shift() })
  }
  /** So meldet Postgres die Regel `push_subscriptions_dienst` (schema.sql) — gemessen in `supabase/push-dienste.test.ts`. */
  const DIENST_UNBEKANNT = 'new row for relation "push_subscriptions" violates check constraint "push_subscriptions_dienst"'

  const ANWESEND = { woche: '2026-09-07', tab: 'mid' as const, saal: 42, video: 7, pid: 'p1' }

  it('saveAnwesenheit schreibt nur die genannten Zahlen — ohne Feld gar nichts (T152)', async () => {
    saveAnwesenheit('c1', ANWESEND, ['saal'])
    await geschrieben()
    expect(chain.from).toHaveBeenCalledWith('anwesenheit')
    expect(chain.upsert).toHaveBeenCalledWith(
      { congregation_id: 'c1', woche: '2026-09-07', zusammenkunft: 'mid', saal: 42 },
      { onConflict: 'congregation_id,woche,zusammenkunft' },
    )
    vi.clearAllMocks()
    saveAnwesenheit('c1', ANWESEND, [])
    await geschrieben()
    expect(chain.from).not.toHaveBeenCalled()
  })

  const VORTRAG = { id: 'v1', woche: '2026-09-13', redner: 'R', versammlung: 'V', eigener: false, pid: null, thema: 'T', lied: '' }

  it('saveVortraege löscht erst die gestrichenen, dann schreibt es die übrigen', async () => {
    saveVortraege('c1', [VORTRAG], ['v7'])
    await geschrieben()
    expect(chain.delete).toHaveBeenCalled()
    expect(chain.in).toHaveBeenCalledWith('id', ['v7'])
    expect(chain.upsert).toHaveBeenCalledWith([expect.objectContaining({ id: 'v1', congregation_id: 'c1', woche: '2026-09-13' })])
  })

  it('saveAnlaesse schreibt, was fehlt, als leere Spalte — sonst bliebe der alte Ort stehen (T242)', async () => {
    saveAnlaesse('c1', [{ id: 'a1', woche: '2026-10-12', art: 'co' }], ['a7'])
    await geschrieben()
    expect(chain.in).toHaveBeenCalledWith('id', ['a7'])
    expect(chain.upsert).toHaveBeenCalledWith([
      { id: 'a1', congregation_id: 'c1', woche: '2026-10-12', art: 'co', von: null, bis: null, zeit: '', ort: '' },
    ])
  })

  it('saveVortraege: scheitert das Löschen, wird nichts geschrieben — und der Fehler gemeldet', async () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    const melder = vi.fn()
    setSchreibfehlerMelder(melder)
    antworten({ error: { message: 'abgewiesen' } })
    saveVortraege('c1', [VORTRAG], ['v7'])
    await geschrieben()
    expect(chain.delete).toHaveBeenCalled()
    expect(chain.upsert).not.toHaveBeenCalled()
    expect(melder).toHaveBeenCalledTimes(1)
    expect(fehler).toHaveBeenCalled()
  })

  it('saveFamily legt erst den Haushalt an, dann die Personen — scheitert der Haushalt, keine Person', async () => {
    saveFamily('c1', 'h1', [{ ...person, fam: 'h1' }, { ...person, id: 'p2', fam: 'h1' }, { ...person, id: 'p3', fam: null }])
    await geschrieben()
    expect(chain.upsert).toHaveBeenCalledTimes(1)
    expect(chain.upsert).toHaveBeenCalledWith({ id: 'h1', congregation_id: 'c1' })
    // An den Personen nur der Haushalt — je Haushalt eine Anfrage, in der Reihenfolge danach.
    expect(chain.update!.mock.calls).toEqual([[{ fam: 'h1' }], [{ fam: null }]])
    expect(chain.in!.mock.calls).toEqual([['id', ['p1', 'p2']], ['id', ['p3']]])
    expect(chain.upsert!.mock.invocationCallOrder[0]).toBeLessThan(chain.update!.mock.invocationCallOrder[0]!)

    vi.clearAllMocks()
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    const melder = vi.fn()
    setSchreibfehlerMelder(melder)
    antworten({ error: { message: 'Haushalt abgewiesen' } })
    saveFamily('c1', 'h1', [person])
    await geschrieben()
    expect(chain.upsert).toHaveBeenCalledTimes(1)
    expect(chain.from).not.toHaveBeenCalledWith('persons')
    expect(melder).toHaveBeenCalledTimes(1)
    expect(fehler).toHaveBeenCalled()
  })

  it('deleteHouseholdRow löscht nur den Haushalt — die Personen verlieren ihn über den Fremdschlüssel', () => {
    deleteHouseholdRow('h1')
    expect(chain.from).toHaveBeenCalledWith('households')
    expect(chain.delete).toHaveBeenCalled()
    expect(chain.eq).toHaveBeenCalledWith('id', 'h1')
    expect(chain.from).not.toHaveBeenCalledWith('persons')
  })

  it('savePushLanguage zieht nur die Sprache des einen Abos nach', () => {
    savePushLanguage('e1', 'uk')
    expect(chain.from).toHaveBeenCalledWith('push_subscriptions')
    expect(chain.update).toHaveBeenCalledWith({ lang: 'uk' })
    expect(chain.eq).toHaveBeenCalledWith('endpoint', 'e1')
  })

  it('pushAboEigen: eigene Zeile ja, keine nein, gescheiterte Frage null', async () => {
    antworten({ data: { endpoint: 'e1' } })
    expect(await pushAboEigen('e1')).toBe(true)
    antworten({ data: null })
    expect(await pushAboEigen('e1')).toBe(false)
    antworten({ error: { message: 'Netz' } })
    expect(await pushAboEigen('e1')).toBeNull()
  })

  it('pushAboEintragen: eingetragen, fremd (Endpoint schon vergeben) oder Fehler — und nie ein Upsert', async () => {
    const abo = { endpoint: 'e1', p256dh: 'p', auth: 'a' }
    expect(await pushAboEintragen('c1', 'u1', abo, 'de')).toBe('eingetragen')
    expect(chain.insert).toHaveBeenCalledWith({ congregation_id: 'c1', user_id: 'u1', endpoint: 'e1', p256dh: 'p', auth: 'a', lang: 'de' })
    antworten({ error: { message: 'doppelt', code: '23505' } })
    expect(await pushAboEintragen('c1', 'u1', abo, 'de')).toBe('fremd')
    antworten({ error: { message: DIENST_UNBEKANNT, code: '23514' } })
    expect(await pushAboEintragen('c1', 'u1', abo, 'de')).toBe('dienst-unbekannt')
    antworten({ error: { message: 'Netz', code: '' } })
    expect(await pushAboEintragen('c1', 'u1', abo, 'de')).toBe('fehler')
    expect(chain.upsert).not.toHaveBeenCalled()
  })

  it('savePushSubscription: Einen unbekannten Push-Dienst sagt sie dem Aufrufer, statt ihn als Schreibfehler zu melden — jeder andere Fehler bleibt eine Meldung', async () => {
    const melder = vi.fn()
    setSchreibfehlerMelder(melder)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const abo = { endpoint: 'https://beliebig.example/x', p256dh: 'p', auth: 'a' }
    antworten({ error: { message: DIENST_UNBEKANNT, code: '23514' } })
    expect(await savePushSubscription('c1', 'u1', abo, 'de')).toBe('dienst-unbekannt')
    expect(melder).not.toHaveBeenCalled()
    // Gegenprobe: eine andere verletzte Regel ist kein unbekannter Dienst.
    antworten({ error: { message: 'violates check constraint "andere_regel"', code: '23514' } })
    expect(await savePushSubscription('c1', 'u1', abo, 'de')).toBe('ok')
    expect(melder).toHaveBeenCalledTimes(1)
    antworten({})
    expect(await savePushSubscription('c1', 'u1', abo, 'de')).toBe('ok')
    expect(melder).toHaveBeenCalledTimes(1)
  })

  it('sendPlan: Antwort der Function, fehlende Zahlen als null bzw. leer — gescheitert null', async () => {
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: { personen: 3, ohneKonto: ['Person ohne Konto'] }, error: null }))
    expect(await sendPlan('2026-09-07', '2026-09-08', 'zusammenkuenfte')).toEqual({ personen: 3, ohneKonto: ['Person ohne Konto'] })
    expect(chain.functions.invoke).toHaveBeenCalledWith('send-plan', {
      body: { action: 'plan', weekStart: '2026-09-07', heute: '2026-09-08', bereich: 'zusammenkuenfte' },
    })
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: null }))
    expect(await sendPlan('2026-09-07', '2026-09-08', 'zusammenkuenfte')).toEqual({ personen: 0, ohneKonto: [] })
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    chain.functions.invoke.mockReturnValueOnce(Promise.resolve({ data: null, error: { message: 'boom' } }))
    expect(await sendPlan('2026-09-07', '2026-09-08', 'zusammenkuenfte')).toBeNull()
    expect(fehler).toHaveBeenCalledWith('[send-plan/plan]', 'boom')
  })
})
