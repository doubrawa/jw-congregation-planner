/*
 * Die Edge Function `substitute`, Aufruf 'fill' (`fuellen.ts`): einen freien
 * Platz selbst übernehmen (4.10.2026) — seit dem 25.10.2026 nur einen
 * Hilfsdienst (Betreiber: „aufgaben weist der planer zu").
 *
 * Die Function schreibt mit der Service-Role Wochen und Zusagen — an RLS
 * vorbei. Geprüft wird deshalb vor allem, was **nicht** gehen darf, und dass
 * jede Abweisung schreibfrei bleibt. Der REST-Zugang ist eine Attrappe des
 * `Rest`-Vertrags (`_shared/rest.ts`), die Filter wirklich auswertet: Fiele ein
 * Filter weg, sähe die Function hier nichts mehr.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { Rest } from '../_shared/rest.ts'
import { helferKey, punktKey, ratgeberKey } from '../_shared/aufgaben-schluessel.ts'
import type { HelperEntry, Week } from '../_shared/zuteilungen.ts'
import { platzFuellen } from '../substitute/fuellen.ts'
import { filterWert, likeMuster, nurSpalten, passtAufMuster } from './attrappe.ts'

const CONG = 'cong-1'
const MONTAG = '2026-09-07' // Dienstag 8.9., Sonntag 13.9.
const HEUTE = '2026-09-07'

const U_ICH = 'user-ich'
const U_OHNE = 'user-ohne-person'
const U_FREMD = 'user-fremd'

const MEMBERS = [
  { user_id: U_ICH, person_id: 'p-ich', congregation_id: CONG },
  { user_id: U_OHNE, person_id: null, congregation_id: CONG },
]

// Jeder Bereich der Probe-Woche — auch die der Programmpunkte, die trotzdem niemand selbst übernimmt.
const PRIV: Record<string, boolean> = { gebet: true, vortrag: true, bibellesung: true, ratgeber: true, 'svc:mik': true, 'svc:rein': true }
const PERSONS = [{ id: 'p-ich', fn: 'Ich', ln: 'Selbst', priv: PRIV }]

const SERVICES = [
  { key: 'mik', name: 'Mikrofone', count: 2, groups: false },
  { key: 'rein', name: 'Reinigung', count: 1, groups: true },
]

const K_GEBET = punktKey(MONTAG, 'mid', 'k1', 0)
const K_VORTRAG = punktKey(MONTAG, 'mid', 'k2', 0)
const K_BIBELLESUNG = punktKey(MONTAG, 'mid', 'k3', 0)
const K_REDNER = punktKey(MONTAG, 'we', 'v1', 0)
const K_MIK = helferKey(MONTAG, 'mid', 'mik', 1)
const K_REIN = helferKey(MONTAG, 'mid', 'rein', 0)
const K_RATGEBER = ratgeberKey(MONTAG, 'mid')

function frischeWoche(): Week {
  return {
    start: MONTAG,
    mid: {
      date: '7.–13. September',
      sections: [
        { label: 'ERÖFFNUNG', items: [{ iid: 'k1', title: 'Lied 1 · Gebet', names: [{ name: '', rolle: 'Gebet', bereichsKey: 'gebet' }] }] },
        { label: 'SCHÄTZE AUS GOTTES WORT', items: [
          { iid: 'k2', title: 'Platzhalter-Thema', names: [{ name: '', bereichsKey: 'vortrag', male: true }] },
          { iid: 'k3', title: 'Bibellesung', names: [{ name: '', bereichsKey: 'bibellesung' }], aux: [{ name: '', bereichsKey: 'bibellesung' }] },
        ] },
      ],
      helpers: { mik: [{ name: 'Andere Person', pid: 'p-x' }] },
    },
    we: {
      date: '7.–13. September',
      sections: [{ label: 'ÖFFENTLICHER VORTRAG', items: [{ iid: 'v1', title: 'Platzhalter-Vortrag', names: [{ name: '', rolle: 'Gastredner', bereichsKey: 'vortrag' }] }] }],
      helpers: {},
    },
  } as Week
}

/* ---- Attrappe ------------------------------------------------------------ */

interface Aufruf {
  method: string
  path: string
  body?: unknown
}

let woche: Week
let stand: string
let versand: string[]
let abwesend: { person_id: string; from_date: string; to_date: string }[]
let aufrufe: Aufruf[]
/** Ändert die Woche zwischen Lesen und Schreiben — der Wettlauf, den der Vergleich abfangen muss. */
let konkurrent: (() => void) | null
/** So oft scheitert ein Schreibversuch, ohne dass jemand geschrieben hat — ein Aussetzer (Netz, Zeitüberschreitung). */
let aussetzer: number
/** Läuft einmal nach einem Aussetzer — ein anderer schreibt genau zwischen erstem und zweitem Versuch. */
let zwischendurch: (() => void) | null
/** Die Wechsel der Regelzeit (`congregations.zeiten_ab`) — ohne Angabe keiner. */
let zeitenAb: Array<{ ab: string; tab: 'mid' | 'we'; wd: number; time: string }>

const kopie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T

const rest: Rest = {
  async get<T>(path: string): Promise<T> {
    const cong = filterWert(path, 'congregation_id') ?? filterWert(path, 'id')
    const fremd = path.startsWith('congregations') ? cong !== CONG : cong !== null && cong !== CONG
    let rows: unknown[] = []
    if (path.startsWith('members')) {
      const wer = filterWert(path, 'user_id')
      rows = MEMBERS.filter((m) => m.user_id === wer)
    } else if (fremd) {
      rows = []
    } else if (path.startsWith('weeks?select=updated_at')) {
      rows = filterWert(path, 'start') === MONTAG ? [{ updated_at: stand }] : []
    } else if (path.startsWith('weeks')) {
      rows = filterWert(path, 'start') === MONTAG ? [{ start: MONTAG, data: kopie(woche), updated_at: stand }] : []
      if (konkurrent) {
        konkurrent()
        konkurrent = null
      }
    } else if (path.startsWith('services')) {
      rows = SERVICES
    } else if (path.startsWith('persons')) {
      rows = PERSONS.filter((p) => p.id === filterWert(path, 'id'))
    } else if (path.startsWith('congregations')) {
      // Nur die verlangten Spalten: Fehlte `zeiten_ab` in der Abfrage, gälte
      // nach einem Wechsel der Regelzeit still der alte Tag.
      rows = nurSpalten([{ mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00', zeiten_ab: zeitenAb }], path)
    } else if (path.startsWith('absences')) {
      rows = abwesend.filter((a) => a.person_id === filterWert(path, 'person_id'))
    } else if (path.startsWith('assignment_log')) {
      const muster = likeMuster(path, 'task_key')
      rows = versand.filter((k) => muster.every((m) => passtAufMuster(k, m))).map((task_key) => ({ task_key }))
    }
    return rows as T
  },
  async insert(path, rows, opts): Promise<void> {
    aufrufe.push({ method: 'POST', path: opts ? `${path}?on_conflict=${opts.nurNeueJe}` : path, body: rows })
  },
  async upsert(path): Promise<boolean> {
    throw new Error(`fuellen schreibt nicht über upsert: ${path}`)
  },
  async send(method, path, body): Promise<void> {
    aufrufe.push({ method, path, body })
  },
  async patchZeilen<T>(path: string, body: unknown): Promise<T[] | null> {
    aufrufe.push({ method: 'PATCH', path, body })
    if (aussetzer > 0) {
      aussetzer--
      zwischendurch?.()
      zwischendurch = null
      return []
    }
    if (!path.startsWith('weeks') || filterWert(path, 'congregation_id') !== CONG) return []
    const bedingung = filterWert(path, 'updated_at')
    if (bedingung !== null && bedingung !== stand) return []
    woche = (body as { data: Week }).data
    stand = `${stand}+1`
    return [{ updated_at: stand }] as T[]
  },
  async zeilenSchreiben(method, path): Promise<null> {
    throw new Error(`Füllen schreibt nicht über zeilenSchreiben: ${method} ${path}`)
  },
  async userId(): Promise<string | null> {
    return null
  },
}

beforeEach(() => {
  woche = frischeWoche()
  stand = '2026-09-01T10:00:00.000000+00:00'
  // Der Plan ist gesendet: ein Eintrag zu einem Platz dieser Woche.
  versand = [punktKey(MONTAG, 'mid', 'kx', 0)]
  abwesend = []
  aufrufe = []
  konkurrent = null
  aussetzer = 0
  zwischendurch = null
  zeitenAb = []
})

const fuellen =(taskKey: string, wer = U_ICH, heute = HEUTE) => platzFuellen(rest, wer, taskKey, heute)
const antwort = async (res: Response) => ({ status: res.status, body: await res.json() })
const geschrieben = () => aufrufe.filter((a) => a.method !== 'GET')

/** Die Mikrofon-Plätze am Dienstag, wie sie gespeichert wurden — der zweite ist frei. */
const mikrofone = (): HelperEntry[] => woche.mid?.helpers?.mik ?? []

/* ---- Fälle --------------------------------------------------------------- */

describe('fill: der Weg, der gehen soll', () => {
  it('trägt in den Hilfsdienst ein — Name und Person-Id — und setzt die Zusage', async () => {
    const vorher = stand
    // Mit beiden Ständen: Der Client übernimmt den neuen, wenn der alte seiner
    // war — sonst meldete seine nächste Änderung derselben Woche einen Konflikt.
    expect(await antwort(await fuellen(K_MIK))).toEqual({
      status: 200,
      body: { ok: true, filled: true, woche: MONTAG, vorher, stand: `${vorher}+1` },
    })
    expect(mikrofone()).toEqual([{ name: 'Andere Person', pid: 'p-x' }, { name: 'Ich Selbst', pid: 'p-ich' }])
    const zusage = aufrufe.find((a) => a.method === 'POST' && a.path === 'confirmations')
    expect(zusage?.body).toEqual([{ congregation_id: CONG, user_id: U_ICH, task_key: K_MIK, status: 'bestätigt' }])
    // Erst die alte Zeile weg (eine Absage dessen, der ihn vorher hatte), dann die neue.
    const loeschen = aufrufe.findIndex((a) => a.method === 'DELETE' && a.path.startsWith('confirmations'))
    expect(loeschen).toBeGreaterThanOrEqual(0)
    expect(loeschen).toBeLessThan(aufrufe.findIndex((a) => a.method === 'POST'))
  })

  it('steht danach im Versand-Tagebuch — verfällt die Zusage später, weiß er trotzdem vom Platz', async () => {
    await fuellen(K_MIK)
    const [neu, frueher, ...weitere] = aufrufe.filter((a) => a.path.startsWith('assignment_log'))
    expect(neu).toEqual({
      method: 'POST',
      path: 'assignment_log?on_conflict=congregation_id,task_key,name',
      body: [{ congregation_id: CONG, task_key: K_MIK, name: 'Ich Selbst', person_id: 'p-ich', user_id: U_ICH }],
    })
    // Wer den Platz früher hatte, gilt nicht mehr als benachrichtigt.
    expect(frueher?.method).toBe('DELETE')
    expect([filterWert(frueher!.path, 'task_key'), filterWert(frueher!.path, 'name', 'neq')]).toEqual([K_MIK, 'Ich Selbst'])
    expect(weitere).toEqual([])
  })

  it('schreibt nur mit dem gelesenen Stand — Vergleiche-und-Tausche auf updated_at', async () => {
    await fuellen(K_MIK)
    const patch = aufrufe.find((a) => a.method === 'PATCH')
    expect(filterWert(patch?.path ?? '', 'updated_at')).toBe('2026-09-01T10:00:00.000000+00:00')
    expect(filterWert(patch?.path ?? '', 'congregation_id')).toBe(CONG)
  })

  it('einen Hilfsdienst-Platz hinter dem letzten belegten — die Lücke davor bleibt leer', async () => {
    woche.mid!.helpers = {}
    expect((await fuellen(K_MIK)).status).toBe(200)
    expect(woche.mid?.helpers?.mik).toEqual([{ name: '' }, { name: 'Ich Selbst', pid: 'p-ich' }])
  })

  it('schickt keine Mitteilung (Betreiber, 4.10.2026)', async () => {
    await fuellen(K_MIK)
    expect(aufrufe.some((a) => a.path.startsWith('notifications'))).toBe(false)
  })

  it('ein Aussetzer beim ersten Schreiben verwirft den Tipp nicht — der zweite Versuch trägt dieselbe Bedingung', async () => {
    aussetzer = 1
    expect((await fuellen(K_MIK)).status).toBe(200)
    expect(mikrofone()[1]?.name).toBe('Ich Selbst')
    const patches = aufrufe.filter((a) => a.method === 'PATCH')
    expect(patches).toHaveLength(2)
    expect(patches.every((p) => filterWert(p.path, 'updated_at') === '2026-09-01T10:00:00.000000+00:00')).toBe(true)
  })
})

describe('fill: was abgewiesen wird — und dann nichts schreibt', () => {
  it.each([
    ['ein Treffpunkt', `fs|${MONTAG}|i1`],
    ['eine Schicht von Stand und Schicht (entfernt)', `oz|${MONTAG}|e1`],
    ['Unsinn', 'kaputt'],
  ])('%s → 400', async (_name, key) => {
    expect((await fuellen(key)).status).toBe(400)
    expect(geschrieben()).toEqual([])
  })

  it('kein Mitglied → 403 forbidden', async () => {
    expect(await antwort(await fuellen(K_MIK, U_FREMD))).toEqual({ status: 403, body: { error: 'forbidden' } })
    expect(geschrieben()).toEqual([])
  })

  it('ein Konto ohne Person → 403', async () => {
    expect(await antwort(await fuellen(K_MIK, U_OHNE))).toEqual({ status: 403, body: { error: 'not-qualified' } })
    expect(geschrieben()).toEqual([])
  })

  it('ohne den Bereich des Dienstes → 403', async () => {
    PERSONS[0]!.priv = { ...PRIV, 'svc:mik': false }
    try {
      expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 403, body: { error: 'not-qualified' } })
      expect(geschrieben()).toEqual([])
    } finally {
      PERSONS[0]!.priv = PRIV
    }
  })

  it.each([
    ['ein Programmpunkt', K_GEBET],
    ['ein Brüder-Platz', K_VORTRAG],
    ['eine Schulungsaufgabe', K_BIBELLESUNG],
    ['ein Platz der Zusätzlichen Klasse', punktKey(MONTAG, 'mid', 'k3', 0, true)],
    ['der Rednerplatz', K_REDNER],
    ['der Ratgeber der Zusätzlichen Klasse', K_RATGEBER],
  ])('%s: teilt der Planer zu → 403 not-offered (25.10.2026)', async (_name, key) => {
    // Mit jedem Bereich dazu, und der Platz ist leer — bis dahin trug die
    // Function hier ein. Der Ratgeber auch dann nicht, wenn es die Klasse gibt.
    woche.mid!.auxRatgeber = { name: '', rolle: 'Ratgeber', bereichsKey: 'ratgeber', male: true }
    expect(await antwort(await fuellen(key))).toEqual({ status: 403, body: { error: 'not-offered' } })
    expect(geschrieben()).toEqual([])
  })

  it.each([
    ['über die Person-Id', { name: 'Ich Selbst', pid: 'p-ich' }],
    ['über den Namen, wo der Platz keine Id trägt', { name: 'Ich Selbst' }],
  ])('wer im Dienst schon einen Platz hat, bekommt den zweiten nicht (%s) → 403', async (_wie, eigener) => {
    // So bietet es auch die App nicht an (`offenePlaetze`): Ein zweiter Platz
    // desselben Dienstes brächte niemanden dazu (Review 25.10.2026).
    woche.mid!.helpers!.mik = [eigener]
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 403, body: { error: 'not-offered' } })
    expect(geschrieben()).toEqual([])
  })

  it('die Reinigung wird nicht angeboten → 403 not-offered', async () => {
    expect(await antwort(await fuellen(K_REIN))).toEqual({ status: 403, body: { error: 'not-offered' } })
    expect(geschrieben()).toEqual([])
  })

  it('vor „Plan senden" → 409 — ein gesendeter Treffpunkt zählt nicht', async () => {
    versand = []
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 409, body: { error: 'not-published' } })
    versand = [`fs|${MONTAG}|i1`]
    expect((await fuellen(K_MIK)).status).toBe(409)
    expect(geschrieben()).toEqual([])
  })

  it('ein schon besetzter Platz → 409 slot-taken', async () => {
    woche.mid!.helpers!.mik = [{ name: 'Andere Person', pid: 'p-x' }, { name: 'Noch Jemand', pid: 'p-y' }]
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 409, body: { error: 'slot-taken' } })
    expect(geschrieben()).toEqual([])
  })

  it('die Woche hat sich zwischen Lesen und Schreiben geändert → 409, keine Zusage', async () => {
    konkurrent = () => {
      stand = '2026-09-07T08:00:00.000000+00:00' // ein Planer hat gespeichert
    }
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 409, body: { error: 'slot-taken' } })
    expect(aufrufe.some((a) => a.path.startsWith('confirmations'))).toBe(false)
  })

  it('schreibt genau zwischen den beiden Versuchen ein anderer, bleibt dessen Woche — 409, keine Zusage (5.10.2026)', async () => {
    // Bis zum 5.10.2026 ging der zweite Versuch ohne Bedingung hinaus, sobald
    // beim Nachsehen noch der alte Stand dastand — und schrieb über das, was
    // ein Planer in genau diesem Augenblick gespeichert hatte.
    aussetzer = 1
    zwischendurch = () => {
      const fremd = frischeWoche()
      fremd.mid!.helpers!.mik = [{ name: 'Andere Person', pid: 'p-x' }, { name: 'Noch Jemand' }]
      woche = fremd
      stand = '2026-09-07T08:00:00.000000+00:00'
    }
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 409, body: { error: 'slot-taken' } })
    expect(mikrofone()[1]?.name).toBe('Noch Jemand')
    expect(aufrufe.some((a) => a.path.startsWith('confirmations'))).toBe(false)
  })

  it('am Gedächtnismahl gibt es die eingestellten Dienste nicht → 404 (T243)', async () => {
    woche.mid!.sections = [{ label: 'GEDÄCHTNISMAHL', items: [{ iid: 'g1', title: 'Ansprache', names: [{ name: '' }] }] }]
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 404, body: { error: 'slot-not-found' } })
    expect(geschrieben()).toEqual([])
  })

  it('eine ausgefallene Zusammenkunft → 409', async () => {
    woche.dev = { mid: { cancelled: true } }
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 409, body: { error: 'meeting-cancelled' } })
    expect(geschrieben()).toEqual([])
  })

  it('eine vergangene Zusammenkunft → 409 — am Tag selbst geht es noch', async () => {
    expect(await antwort(await fuellen(K_MIK, U_ICH, '2026-09-09'))).toEqual({ status: 409, body: { error: 'past' } })
    expect(geschrieben()).toEqual([])
    expect((await fuellen(K_MIK, U_ICH, '2026-09-08')).status).toBe(200)
  })

  it('nach einem Wechsel der Regelzeit zählt der Tag dieser Woche (13.11.2026)', async () => {
    // Seit dieser Woche am Donnerstag: Am Mittwoch lässt sich der Platz noch
    // übernehmen — nach dem alten Dienstag wäre er vorbei (Fall darüber).
    zeitenAb = [{ ab: MONTAG, tab: 'mid', wd: 4, time: '19:30' }]
    expect((await fuellen(K_MIK, U_ICH, '2026-09-09')).status).toBe(200)
  })

  it('Gegenprobe: Ein Wechsel erst ab der nächsten Woche lässt diese beim Dienstag', async () => {
    zeitenAb = [{ ab: '2026-09-14', tab: 'mid', wd: 4, time: '19:30' }]
    expect(await antwort(await fuellen(K_MIK, U_ICH, '2026-09-09'))).toEqual({ status: 409, body: { error: 'past' } })
  })

  it('an dem Tag abwesend → 409', async () => {
    abwesend = [{ person_id: 'p-ich', from_date: '2026-09-08', to_date: '2026-09-08' }]
    expect(await antwort(await fuellen(K_MIK))).toEqual({ status: 409, body: { error: 'absent' } })
    expect(geschrieben()).toEqual([])
  })

  it.each([
    ['ein Hilfsdienst-Platz jenseits der Platzzahl', helferKey(MONTAG, 'mid', 'mik', 2)],
    ['ein Dienst, den es nicht gibt', helferKey(MONTAG, 'mid', 'weg', 0)],
    ['eine Woche, die es nicht gibt', helferKey('2027-01-04', 'mid', 'mik', 1)],
  ])('%s → 404', async (_name, key) => {
    expect((await fuellen(key)).status).toBe(404)
    expect(geschrieben()).toEqual([])
  })
})
