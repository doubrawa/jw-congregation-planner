import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * T39 — zwei Planer überschreiben sich nicht mehr gegenseitig.
 *
 * `saveWeek` schrieb die **komplette Woche** als JSONB-Upsert, ohne Sperre und
 * ohne Versionskennzeichen. Planen zwei Koordinatoren gleichzeitig, gewinnt
 * schlicht der Letzte: seine Fassung überschreibt die des anderen vollständig
 * und lautlos. Der README behandelt dieses Risiko ausführlich für den
 * **Offline**-Fall — online bestand es unverändert.
 *
 * Jetzt trägt jede Zeile einen Stand (`weeks.updated_at`, von einem Trigger
 * gesetzt). Wer schreibt, nennt den Stand, auf dem seine Fassung beruht; trifft
 * er nicht mehr zu, findet der Schreibvorgang keine Zeile — und statt fremde
 * Arbeit zu überschreiben, meldet sich der Client.
 *
 * **Jeder Test beginnt mit einer eigenen Woche**, deren Stand noch unbekannt
 * ist. Der erste Aufruf legt die Zeile also an und lernt dabei den Stand — das
 * ist zugleich die Reihenfolge, die im Betrieb entsteht.
 */

/**
 * Ein Aufruf von `woche_speichern` — die App schreibt jede Woche über diese
 * Datenbank-Funktion, mit den verfallenen Zusagen in derselben Transaktion:
 * ohne Stand legt sie an (`insert`), mit Stand ändert sie nur unter dieser
 * Bedingung (`update`, `filter.updated_at`).
 */
interface Aufruf {
  op: 'insert' | 'update' | 'select'
  funktion: string
  payload?: Record<string, unknown>
  filter: Record<string, unknown>
  verfallen: unknown
}

const stub = vi.hoisted(() => ({
  aufrufe: [] as Aufruf[],
  antworten: [] as Array<{ data: unknown; error: unknown }>,
}))
const rpcMock = vi.hoisted(() => vi.fn())

vi.mock('./supabase', () => ({ supabase: { rpc: rpcMock } }))

import { setKonfliktMelder, setSchreibfehlerMelder } from './daten/schreibweg'
import { saveWeek } from './daten/wochen'
import type { Week } from '../data/types'

function rpc(funktion: string, args: Record<string, unknown>) {
  stub.aufrufe.push({
    op: args.p_stand == null ? 'insert' : 'update',
    funktion,
    payload: { data: args.p_data, congregation_id: args.p_cong, start: args.p_start },
    filter: args.p_stand == null ? {} : { updated_at: args.p_stand },
    verfallen: args.p_verfallen,
  })
  return Promise.resolve(stub.antworten.shift() ?? { data: [], error: null })
}

const ok = (stand: string) => ({ data: [{ stand }], error: null })
const leer = { data: [], error: null }

/**
 * Eine Woche mit Inhalt `range` und der Kennung `start`.
 *
 * Die Kennung bezeichnet seit T66 die Zeile — sie ist das, was hier früher die
 * Positionsnummer war. Jeder Test unten nimmt deshalb sein **eigenes** Datum:
 * Stand und Schreibkette werden je Woche geführt, und zwei Tests, die sich
 * dieselbe teilten, sähen den Stand des jeweils anderen.
 */
const woche = (range: string, start: string): Week => ({
  range,
  book: '',
  start,
  
  mid: { date: '', end: '', sections: [], helpers: {} },
  we: { date: '', end: '', sections: [], helpers: {} },
})

/** Auf das Ende der (je Woche serialisierten) Schreibkette warten. */
const abgearbeitet = () => new Promise((r) => setTimeout(r, 0))

let konflikte = 0
let schreibfehler = 0

beforeEach(() => {
  rpcMock.mockReset()
  rpcMock.mockImplementation(rpc)
  stub.aufrufe = []
  stub.antworten = []
  konflikte = 0
  schreibfehler = 0
  setKonfliktMelder(() => {
    konflikte++
  })
  setSchreibfehlerMelder(() => {
    schreibfehler++
  })
})

describe('Der Stand wird gelernt und mitgeschickt', () => {
  it('legt die unbekannte Zeile an und merkt sich ihren Stand', async () => {
    stub.antworten = [ok('S1'), ok('S2')]
    saveWeek('c1', woche('erste', '2026-01-05'))
    await abgearbeitet()
    saveWeek('c1', woche('zweite', '2026-01-05'))
    await abgearbeitet()

    expect(stub.aufrufe[0]!.op).toBe('insert')
    // Der zweite Schreibvorgang ist ein Update MIT Bedingung auf den Stand,
    // den der erste zurückbekam. Ohne die Bedingung wäre es der alte Upsert.
    expect(stub.aufrufe[1]!.op).toBe('update')
    expect(stub.aufrufe[1]!.filter.updated_at).toBe('S1')
    expect(konflikte).toBe(0)
  })

  it('zieht den Stand bei jedem Schreibvorgang nach', async () => {
    stub.antworten = [ok('S1'), ok('S2'), ok('S3')]
    for (const r of ['a', 'b', 'c']) {
      saveWeek('c1', woche(r, '2026-01-12'))
      await abgearbeitet()
    }
    expect(stub.aufrufe[1]!.filter.updated_at).toBe('S1')
    expect(stub.aufrufe[2]!.filter.updated_at).toBe('S2')
  })

  it('schreibt nichts, was keine Woche bezeichnet', () => {
    // Hier stand bis T66 „schreibt Platzhalter-Wochen nie": Wochen außerhalb
    // des Ladefensters standen als leere Objekte im Array, damit der Index die
    // Datenbank-Position blieb — und hätten beim Speichern die echte Zeile
    // geleert. Die Platzhalter sind weg; geblieben ist die Bedingung dahinter:
    // ohne Kennung gibt es keine Zeile, die gemeint sein könnte.
    saveWeek('c1', woche('ohne Kennung', ''))
    expect(stub.aufrufe).toEqual([])
  })
})

describe('Ein anderer Planer war schneller', () => {
  it('meldet den Konflikt und überschreibt nichts', async () => {
    stub.antworten = [
      ok('S1'), // anlegen
      leer, // geschütztes Update trifft keine Zeile
    ]
    saveWeek('c1', woche('erste', '2026-01-26'))
    await abgearbeitet()
    saveWeek('c1', woche('meine Fassung', '2026-01-26'))
    await abgearbeitet()

    expect(konflikte).toBe(1)
    expect(schreibfehler).toBe(0)
    // Entscheidend: Danach wird nicht doch noch geschrieben.
    expect(stub.aufrufe.filter((a) => a.op === 'update')).toHaveLength(1)
  })

  it('kein zweiter Anlauf ohne Bedingung — auch nicht, wenn der Stand unverändert wäre (5.10.2026)', async () => {
    // Bis zum 5.10.2026 wurde nach einem Fehltreffer nachgesehen und, stand
    // dort noch der eigene Stand, ungeschützt geschrieben. Was ein anderer
    // zwischen Nachsehen und Schreiben speicherte, ging dabei verloren. Jetzt
    // ist ein Fehltreffer ein Konflikt — ohne Nachsehen, ohne zweites Update.
    stub.antworten = [ok('S1'), leer, ok('S1'), ok('S2')]
    saveWeek('c1', woche('erste', '2026-02-09'))
    await abgearbeitet()
    saveWeek('c1', woche('meine Fassung', '2026-02-09'))
    await abgearbeitet()

    expect(konflikte).toBe(1)
    const updates = stub.aufrufe.filter((a) => a.op === 'update')
    expect(updates).toHaveLength(1)
    expect(updates.every((u) => u.filter.updated_at === 'S1')).toBe(true)
    expect(stub.aufrufe.filter((a) => a.op === 'select')).toEqual([])
  })

  it('deutet einen Unique-Verstoß beim Anlegen als Konflikt', async () => {
    // Die Zeile existiert längst — wir kannten sie nur nicht. Angelegt hat sie
    // also jemand anders. Als bloßer Schreibfehler gemeldet, bliebe der
    // Bildschirm auf einer Fassung stehen, die es nicht gibt.
    stub.antworten = [{ data: null, error: { code: '23505', message: 'duplicate key' } }]
    saveWeek('c1', woche('erste', '2026-02-02'))
    await abgearbeitet()
    expect(konflikte).toBe(1)
    expect(schreibfehler).toBe(0)
  })
})

describe('Kein falscher Alarm', () => {
  it('zwei rasche Änderungen derselben Woche kämpfen nicht gegeneinander', async () => {
    // Ohne die Serialisierung gingen beide mit demselben Stand los und die
    // zweite meldete einen Konflikt, den es nicht gab — gegen sich selbst.
    stub.antworten = [ok('S1'), ok('S2')]
    saveWeek('c1', woche('erste', '2026-02-16'))
    saveWeek('c1', woche('zweite', '2026-02-16')) // ohne await dazwischen
    await abgearbeitet()
    await abgearbeitet()

    expect(konflikte).toBe(0)
    expect(stub.aufrufe[0]!.op).toBe('insert')
    expect(stub.aufrufe[1]!.op).toBe('update')
    expect(stub.aufrufe[1]!.filter.updated_at).toBe('S1')
  })
})

describe('Echte Schreibfehler bleiben Schreibfehler', () => {
  it('ein Datenbankfehler meldet nicht fälschlich einen Konflikt', async () => {
    stub.antworten = [{ data: null, error: { code: '08006', message: 'connection failure' } }]
    saveWeek('c1', woche('erste', '2026-02-23'))
    await abgearbeitet()
    expect(schreibfehler).toBe(1)
    expect(konflikte).toBe(0)
  })

  /*
   * Bis zum 16.10.2026 meldete die Woche hier einen Schreibfehler, die
   * Treffpunkte luden nach. Der Bildschirm zeigte dann weiter eine Zuteilung,
   * die nicht gespeichert war — bei einem Recht, das inzwischen entzogen ist.
   */
  it('eine Abweisung, die nur ein veralteter Stand erklärt (42501: das Recht ist weg), lädt nach', async () => {
    stub.antworten = [ok('S1'), { data: null, error: { code: '42501', message: 'RLS' } }]
    saveWeek('c1', woche('erste', '2026-02-24'))
    await abgearbeitet()
    saveWeek('c1', woche('zweite', '2026-02-24'))
    await abgearbeitet()
    expect(konflikte).toBe(1)
    expect(schreibfehler).toBe(0)
  })

  /*
   * Bis zum 16.10.2026 verschluckte die Kette eine Ausnahme still
   * (`catch(() => {})`) — die Treffpunkte meldeten sie längst. Wer zuteilte,
   * las „Zugeteilt", und gespeichert war nichts.
   */
  it('eine Ausnahme beim Schreiben wird gemeldet, und die Woche schreibt danach weiter', async () => {
    rpcMock.mockImplementationOnce(() => {
      throw new Error('kaputt')
    })
    stub.antworten = [ok('S1')]
    await expect(saveWeek('c1', woche('erste', '2026-03-02'))).resolves.toBe(false)
    expect(schreibfehler).toBe(1)
    await expect(saveWeek('c1', woche('zweite', '2026-03-02'))).resolves.toBe(true)
  })
})

/*
 * **Was das Schreiben zurückmeldet** (16.10.2026): An einer geschriebenen
 * Woche hängt, was erst danach geschehen darf — verfallene Zusagen löschen,
 * „zurückgezogen" melden (`persist.ts`). Dafür muss der Aufrufer wissen, ob es
 * gelang.
 */
describe('Gelungen oder nicht', () => {
  it('angelegt und geändert: true', async () => {
    stub.antworten = [ok('S1'), ok('S2')]
    await expect(saveWeek('c1', woche('erste', '2026-03-09'))).resolves.toBe(true)
    await expect(saveWeek('c1', woche('zweite', '2026-03-09'))).resolves.toBe(true)
  })

  it('ein anderer war schneller: false', async () => {
    stub.antworten = [ok('S1'), leer]
    await saveWeek('c1', woche('erste', '2026-03-16'))
    await expect(saveWeek('c1', woche('zweite', '2026-03-16'))).resolves.toBe(false)
    expect(konflikte).toBe(1)
  })

  it('ein Datenbankfehler: false', async () => {
    stub.antworten = [{ data: null, error: { code: '08006', message: 'connection failure' } }]
    await expect(saveWeek('c1', woche('erste', '2026-03-23'))).resolves.toBe(false)
  })
})

/*
 * **Die verfallenen Zusagen gehen mit**: Die Woche und das Löschen der
 * Zusagen, die mit ihr nicht mehr gelten, sind ein Aufruf — eine Transaktion
 * in der Datenbank. Folgte das Löschen als zweiter Aufruf und ginge der
 * verloren, erbte der neue Inhaber die Zusage des alten.
 */
describe('Woche und Zusagen in einem Aufruf', () => {
  it('die verfallenen Zusagen reisen mit dem Schreiben der Woche', async () => {
    stub.antworten = [ok('S1')]
    await saveWeek('c1', woche('erste', '2026-03-30'), () => ['2026-03-30|mid|part|a1|0'])
    expect(stub.aufrufe).toHaveLength(1)
    expect(stub.aufrufe[0]).toMatchObject({ funktion: 'woche_speichern', verfallen: ['2026-03-30|mid|part|a1|0'] })
  })

  it('ohne verfallene Zusagen geht eine leere Liste mit — gelöscht wird dann nichts', async () => {
    stub.antworten = [ok('S1')]
    await saveWeek('c1', woche('erste', '2026-04-06'))
    expect(stub.aufrufe[0]?.verfallen).toEqual([])
  })

  it('die Versammlung und die Kennung der Woche nennt der Aufruf selbst', async () => {
    stub.antworten = [ok('S1')]
    await saveWeek('c1', woche('erste', '2026-04-13'))
    expect(stub.aufrufe[0]?.payload).toMatchObject({ congregation_id: 'c1', start: '2026-04-13' })
  })
})
