import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { alsKonto, fehlercode, leerePostgres } from '../scripts/pglite-postgres.mjs'
import type { AnlassArt } from '../src/data/types'

/**
 * **Vorgemerkte Termine** (T242) und **die Nachricht an Personen ohne Konto**
 * (T241) — gegen eine echte Postgres gemessen, als Rolle `authenticated` mit dem
 * Konto im Anspruch, wie PostgREST die App ausführt.
 *
 * Was ohne die Grenzen schiefginge:
 *  - Trüge jedes Mitglied einen Termin ein, stünde bei allen ein Kongress auf
 *    dem Start, den es nicht gibt — und die Woche fiele beim Holen aus.
 *  - Vermerkte die Funktion auch Zeilen mit Konto oder die einer anderen
 *    Versammlung, stünde „Nachricht geschickt", wo keine hinausging.
 */

const SCHEMA = fs.readFileSync(path.join(import.meta.dirname, 'schema.sql'), 'utf8')

const A = '00000000-0000-4000-8000-0000000000a1' // die Versammlung
const B = '00000000-0000-4000-8000-0000000000b1' // eine andere
const ADMIN = '00000000-0000-4000-8000-00000000a001'
const PLANER = '00000000-0000-4000-8000-00000000a002'
const VERKUENDIGER = '00000000-0000-4000-8000-00000000a004'
const PLANER_B = '00000000-0000-4000-8000-00000000b001'
const KONTEN = [ADMIN, PLANER, VERKUENDIGER, PLANER_B]

type DB = {
  query: (sql: string, werte?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; affectedRows?: number }>
  exec: (sql: string) => Promise<unknown>
  close: () => Promise<void>
}
let db: DB

/** Als dieses Konto ausführen — der Fehlercode, oder null, wenn es durchging. */
const versuch = (konto: string | null, sql: string, werte: unknown[] = []): Promise<string | null> =>
  alsKonto(db, konto, () => fehlercode(() => db.query(sql, werte)))

const lesen = (konto: string | null, sql: string, werte: unknown[] = []): Promise<Record<string, unknown>[]> =>
  alsKonto(db, konto, async () => (await db.query(sql, werte)).rows)

/** Wie die Datenbank es sieht — ohne Rolle, an jeder Richtlinie vorbei. */
const stand = async (sql: string, werte: unknown[] = []): Promise<Record<string, unknown>[]> => {
  await db.exec('set role postgres')
  return (await db.query(sql, werte)).rows
}

beforeAll(async () => {
  db = (await leerePostgres([SCHEMA])) as unknown as DB
  for (const [i, id] of KONTEN.entries()) await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `k${i}@konten.invalid`])
  await db.query(`insert into public.congregations (id, name) values ($1, 'A'), ($2, 'B')`, [A, B])
  await db.query(
    `insert into public.members (user_id, congregation_id, admin, zuteiler) values
       ($1, $5, true, false), ($2, $5, false, true), ($3, $5, false, false), ($4, $6, false, true)`,
    [...KONTEN, A, B],
  )
}, 300_000)

beforeEach(async () => {
  await db.exec('set role postgres')
  await db.exec(`set request.jwt.claim.sub = ''`)
  await db.exec('delete from public.anlaesse')
  await db.exec('delete from public.assignment_log')
})

afterAll(async () => {
  await db?.close()
})

describe('Vorgemerkte Termine: alle lesen, eintragen darf, wer zuteilt', () => {
  /** So schreibt die App: ein Upsert über die Kennung. */
  const UPSERT = `insert into public.anlaesse (id, congregation_id, woche, art, von, bis, zeit, ort) values ($1, $2, $3, $4, $5, $6, $7, $8)
                  on conflict (id) do update set art = excluded.art, von = excluded.von, bis = excluded.bis, zeit = excluded.zeit, ort = excluded.ort`
  const kongress = (id = 'a1', cong = A) => [id, cong, '2026-10-12', 'kongress', '2026-10-16', '2026-10-18', '', 'Messehalle']

  it.each([
    ['der Planer', PLANER],
    ['der Admin', ADMIN],
  ])('%s merkt vor, ändert und nimmt zurück — wie die App', async (_wer, konto) => {
    expect(await versuch(konto, UPSERT, kongress())).toBeNull()
    expect(await versuch(konto, UPSERT, ['a1', A, '2026-10-12', 'co', null, null, '', ''])).toBeNull()
    expect(await stand(`select art, von from public.anlaesse`)).toEqual([{ art: 'co', von: null }])
    expect(await versuch(konto, `delete from public.anlaesse where id = 'a1'`)).toBeNull()
    expect(await stand(`select id from public.anlaesse`)).toEqual([])
  })

  it('der Verkündiger liest sie, trägt aber nichts ein und löscht nichts', async () => {
    await versuch(PLANER, UPSERT, kongress())
    expect(await lesen(VERKUENDIGER, `select art, ort from public.anlaesse`)).toEqual([{ art: 'kongress', ort: 'Messehalle' }])
    expect(await versuch(VERKUENDIGER, UPSERT, kongress('a2'))).toBe('42501')
    // Ändern und Löschen treffen keine Zeile, die er anfassen dürfte — der Bestand bleibt.
    expect(await versuch(VERKUENDIGER, `update public.anlaesse set ort = 'woanders'`)).toBeNull()
    expect(await versuch(VERKUENDIGER, `delete from public.anlaesse`)).toBeNull()
    expect(await stand(`select ort from public.anlaesse`)).toEqual([{ ort: 'Messehalle' }])
  })

  it('eine andere Versammlung sieht sie nicht und trägt hier nichts ein; ohne Anmeldung sieht niemand etwas', async () => {
    await versuch(PLANER, UPSERT, kongress())
    expect(await lesen(PLANER_B, `select id from public.anlaesse`)).toEqual([])
    expect(await versuch(PLANER_B, UPSERT, kongress('a3', A))).toBe('42501')
    expect(await versuch(null, `select id from public.anlaesse`)).toBe('42501')
  })

  it('je Woche einer — den zweiten weist die Datenbank ab, und die App lädt nach', async () => {
    await versuch(PLANER, UPSERT, kongress())
    expect(await versuch(ADMIN, UPSERT, kongress('a2'))).toBe('23505')
    // Dieselbe Woche in einer anderen Versammlung ist eine andere.
    expect(await versuch(PLANER_B, UPSERT, kongress('b1', B))).toBeNull()
  })

  it('nimmt jeden Anlass, den die App kennt', async () => {
    for (const art of Object.keys({ co: 1, mem: 1, kongress: 1 } satisfies Record<AnlassArt, 1>)) {
      expect(await versuch(PLANER, UPSERT, ['a1', A, '2026-10-12', art, null, null, '', '']), art).toBeNull()
    }
  })

  it.each([
    ['eine Woche, die nicht am Montag beginnt', ['x', A, '2026-10-13', 'co', null, null, '', '']],
    ['einen Anlass, den die App nicht kennt', ['x', A, '2026-10-12', 'urlaub', null, null, '', '']],
    ['einen Tag außerhalb der Woche', ['x', A, '2026-10-12', 'mem', '2026-10-19', '2026-10-19', '', '']],
    ['ein Ende vor dem Anfang', ['x', A, '2026-10-12', 'kongress', '2026-10-16', '2026-10-15', '', '']],
    ['eine Uhrzeit, die keine ist', ['x', A, '2026-10-12', 'mem', '2026-10-13', '2026-10-13', 'abends', '']],
    ['einen überlangen Ort', ['x', A, '2026-10-12', 'mem', '2026-10-13', '2026-10-13', '19:45', 'x'.repeat(201)]],
  ])('nimmt nicht: %s', async (_was, werte) => {
    expect(await versuch(PLANER, UPSERT, werte)).toBe('23514')
  })
})

describe('„Nachricht geschickt" vermerkt nur, was hinausging', () => {
  const eintragen = (cong: string, key: string, name: string, konto: string | null): Promise<unknown> =>
    stand(`insert into public.assignment_log (congregation_id, task_key, name, user_id) values ($1, $2, $3, $4)`, [cong, key, name, konto])
  const vermerken = `select public.nachricht_vermerken($1::text[], $2)`
  const vermerkt = async (): Promise<string[]> =>
    (await stand(`select congregation_id || ' ' || task_key || ' ' || name as z from public.assignment_log where nachricht_at is not null order by 1`)).map((r) => String(r.z))

  it.each([
    ['der Planer', PLANER],
    ['der Admin', ADMIN],
  ])('%s vermerkt alle Plätze dieser Person auf einmal — und nur ihre', async (_wer, konto) => {
    await eintragen(A, 'k1', 'Otto Ohne', null)
    await eintragen(A, 'k2', 'Otto Ohne', null)
    await eintragen(A, 'k3', 'Otto Ohne', null)
    await eintragen(A, 'k1', 'Frida Früher', null)
    expect(await versuch(konto, vermerken, [['k1', 'k2'], 'Otto Ohne'])).toBeNull()
    expect(await vermerkt()).toEqual([`${A} k1 Otto Ohne`, `${A} k2 Otto Ohne`])
    // Der Haken „weiß Bescheid" bleibt offen: Er kommt erst mit der Antwort.
    expect(await stand(`select 1 from public.assignment_log where persoenlich_at is not null`)).toEqual([])
  })

  it('nicht, wo jemand ein Konto hat, und nicht in einer anderen Versammlung', async () => {
    await eintragen(A, 'k1', 'Otto Ohne', VERKUENDIGER)
    await eintragen(B, 'k1', 'Otto Ohne', null)
    expect(await versuch(PLANER, vermerken, [['k1'], 'Otto Ohne'])).toBeNull()
    expect(await vermerkt()).toEqual([])
  })

  it('der Verkündiger und wer nicht angemeldet ist, dürfen es nicht', async () => {
    await eintragen(A, 'k1', 'Otto Ohne', null)
    expect(await versuch(VERKUENDIGER, vermerken, [['k1'], 'Otto Ohne'])).toBe('42501')
    expect(await versuch(null, vermerken, [['k1'], 'Otto Ohne'])).toBe('42501')
    expect(await vermerkt()).toEqual([])
  })
})
