import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { leerePostgres } from '../scripts/pglite-postgres.mjs'

/**
 * **Aus „gerade" und „ungerade" wird „alle 2 Wochen"** — was schon eingestellt
 * ist, geht mit der Migration `wochen-rhythmus` nicht verloren.
 *
 * Gemessen an einer Datenbank auf dem Stand davor: Zwei haben eine Woche, einer
 * nur einen Tag. Danach muss die erste Woche jedes Rhythmus zu dem passen, was
 * vorher dastand, und nah genug liegen, dass niemand unbemerkt ausfällt.
 */

const MIGRATIONEN = path.join(import.meta.dirname, 'migrations')
const DIESE_MIGRATION = '20261222200000_wochen-rhythmus.sql'
const lies = (datei: string) => fs.readFileSync(path.join(MIGRATIONEN, datei), 'utf8')

const A = '00000000-0000-4000-8000-0000000000a1'
const GERADE = '00000000-0000-4000-8000-000000000001'
const UNGERADE = '00000000-0000-4000-8000-000000000002'
const NUR_TAG = '00000000-0000-4000-8000-000000000003'

type Zeile = { person_id: string; wochen: string | null; alle_wochen: number | null; ab_woche: string | null; zusammenkunft: string | null; kw: number | null; tage: number | null }
type DB = {
  query: (sql: string, werte?: unknown[]) => Promise<{ rows: Zeile[] }>
  exec: (sql: string) => Promise<unknown>
  close: () => Promise<void>
}

describe('die Migration rechnet um, was schon eingestellt ist', () => {
  let db: DB
  const zeilen = async () =>
    (
      await db.query(
        `select person_id, wochen, alle_wochen, ab_woche::text, zusammenkunft, extract(week from ab_woche)::int as kw,
                ab_woche - date_trunc('week', current_date)::date as tage
           from public.einschraenkungen order by person_id`,
      )
    ).rows

  beforeAll(async () => {
    const davor = fs.readdirSync(MIGRATIONEN).filter((f) => f.endsWith('.sql') && f < DIESE_MIGRATION).sort()
    db = (await leerePostgres(davor.map(lies))) as unknown as DB
    await db.query(`insert into public.congregations (id, name) values ($1, 'A')`, [A])
    for (const [id, name] of [[GERADE, 'Anton'], [UNGERADE, 'Bernd'], [NUR_TAG, 'Carl']]) {
      await db.query(`insert into public.persons (id, congregation_id, fn, ln) values ($1, $2, $3, 'Probe')`, [id, A, name])
    }
    await db.query(
      `insert into public.einschraenkungen (person_id, congregation_id, wochen, zusammenkunft)
       values ($1, $4, 'gerade', null), ($2, $4, 'ungerade', 'we'), ($3, $4, null, 'mid')`,
      [GERADE, UNGERADE, NUR_TAG, A],
    )
    await db.exec(lies(DIESE_MIGRATION))
  }, 60_000)
  afterAll(() => db.close())

  it('beide werden „alle 2 Wochen", ab der nächsten Woche, die passt — der Tag bleibt', async () => {
    const [gerade, ungerade] = await zeilen()
    expect(gerade).toMatchObject({ wochen: null, alle_wochen: 2, zusammenkunft: null })
    expect(ungerade).toMatchObject({ wochen: null, alle_wochen: 2, zusammenkunft: 'we' })
    expect([gerade!.kw! % 2, ungerade!.kw! % 2]).toEqual([0, 1])
    // Die laufende Woche oder eine der beiden danach, jeweils ein Montag.
    for (const z of [gerade!, ungerade!]) expect([0, 7, 14]).toContain(z.tage)
  })

  it('wer nur einen Tag hat, behält ihn, ohne Rhythmus', async () => {
    expect((await zeilen())[2]).toMatchObject({ wochen: null, alle_wochen: null, ab_woche: null, zusammenkunft: 'mid' })
  })

  it('ein zweites Mal ändert sie nichts', async () => {
    const vorher = await zeilen()
    await db.exec(lies(DIESE_MIGRATION))
    expect(await zeilen()).toEqual(vorher)
  })
})
