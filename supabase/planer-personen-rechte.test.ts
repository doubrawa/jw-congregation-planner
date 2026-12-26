import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { alsKonto, fehlercode, leerePostgres } from '../scripts/pglite-postgres.mjs'

/**
 * **Der Planer pflegt die Personen — Rechte und Konten bleiben beim Admin**,
 * und **die Planer-Notiz lesen nur Admin und Planer**. Gegen eine echte
 * Postgres gemessen, als Rolle `authenticated` mit dem Konto im Anspruch, wie
 * PostgREST die App ausführt.
 *
 * Was ohne die Grenzen schiefginge:
 *  - Ein Planer, der ein Recht vormerkt, macht jemanden — oder über eine neu
 *    angelegte Person sich selbst — bei der ersten Anmeldung zum Admin.
 *  - Ein Planer, der eine Person mit Konto entfernt, ließe das Konto ohne
 *    Person in der Versammlung zurück (er kann Konten nicht entfernen) — beim
 *    Konto des Admins hätte der seine Person verloren.
 *  - Läse die Versammlung die Notizen, stünde für jeden, was die Planer über
 *    ihn notieren („nur in geraden Wochen", „nicht mit X einteilen").
 *  - Wechselt jemand die Gruppe, ohne dass sein Amt in der alten endet, leitet
 *    er eine Gruppe, der er nicht angehört — und plant deren Treffpunkte.
 */

const hier = import.meta.dirname
const SCHEMA = fs.readFileSync(path.join(hier, 'schema.sql'), 'utf8')

const A = '00000000-0000-4000-8000-0000000000a1' // die Versammlung
const B = '00000000-0000-4000-8000-0000000000b1' // eine andere

// Konten
const ADMIN = '00000000-0000-4000-8000-00000000a001'
const PLANER = '00000000-0000-4000-8000-00000000a002'
const AUFSEHER = '00000000-0000-4000-8000-00000000a003'
const VERKUENDIGER = '00000000-0000-4000-8000-00000000a004'
const ADMIN_B = '00000000-0000-4000-8000-00000000b001'

// Personen in A — die ersten vier mit Konto, die übrigen ohne
const P_ADMIN = '00000000-0000-4000-8000-0000000001a1'
const P_PLANER = '00000000-0000-4000-8000-0000000001a2'
const P_AUFSEHER = '00000000-0000-4000-8000-0000000001a3'
const P_VERK = '00000000-0000-4000-8000-0000000001a4'
const P_OHNE = '00000000-0000-4000-8000-0000000001a5'
const P_VORGEMERKT = '00000000-0000-4000-8000-0000000001a6'
const P_GEHILFE = '00000000-0000-4000-8000-0000000001a7'
const P_NEU = '00000000-0000-4000-8000-0000000001a8'
// …und eine in B
const P_B = '00000000-0000-4000-8000-0000000001b1'

const G1 = '00000000-0000-4000-8000-0000000000c1'
const G2 = '00000000-0000-4000-8000-0000000000c2'

type DB = {
  query: (sql: string, werte?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; affectedRows?: number }>
  exec: (sql: string) => Promise<unknown>
  close: () => Promise<void>
}
let db: DB

/** Als dieses Konto ausführen — der Fehlercode, oder null, wenn es durchging. */
const versuch = (konto: string | null, sql: string, werte: unknown[] = []): Promise<string | null> =>
  alsKonto(db, konto, () => fehlercode(() => db.query(sql, werte)))

/** Als dieses Konto lesen. */
const lesen = (konto: string | null, sql: string, werte: unknown[] = []): Promise<Record<string, unknown>[]> =>
  alsKonto(db, konto, async () => (await db.query(sql, werte)).rows)

/** Wie die Datenbank es sieht — ohne Rolle, an jeder Richtlinie vorbei. */
const stand = async (sql: string, werte: unknown[] = []): Promise<Record<string, unknown>[]> => {
  await db.exec('set role postgres')
  return (await db.query(sql, werte)).rows
}

const notizenVon = async (person: string): Promise<string[]> =>
  (await stand(`select notiz from public.planer_notizen where person_id = $1`, [person])).map((r) => String(r.notiz))

beforeAll(async () => {
  db = (await leerePostgres([SCHEMA])) as unknown as DB
  const konten = [ADMIN, PLANER, AUFSEHER, VERKUENDIGER, ADMIN_B]
  for (const [i, id] of konten.entries()) await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `k${i}@konten.invalid`])
  await db.query(`insert into public.congregations (id, name) values ($1, 'A'), ($2, 'B')`, [A, B])
}, 300_000)

/**
 * Jeder Fall beginnt beim selben Bestand — ein Fall, der eine Person entfernt
 * oder ein Amt beendet, verdirbt dem nächsten sonst die Ausgangslage.
 */
beforeEach(async () => {
  await db.exec('set role postgres')
  await db.exec(`set request.jwt.claim.sub = ''`)
  await db.exec('delete from public.members')
  // `members_konto_loeschen` nimmt mit der Mitgliedschaft das Konto — wieder anlegen.
  for (const [i, id] of [ADMIN, PLANER, AUFSEHER, VERKUENDIGER, ADMIN_B].entries()) {
    await db.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, `k${i}@konten.invalid`])
  }
  await db.exec('delete from public.planer_notizen')
  await db.exec('delete from public.absences')
  await db.exec('delete from public.groups')
  await db.exec('delete from public.persons')
  await db.exec('delete from public.households')
  await db.query(
    `insert into public.persons (id, congregation_id, fn, ln, admin_vorgemerkt) values
       ($1, $9, 'Anna', 'Admin', false), ($2, $9, 'Paul', 'Planer', false), ($3, $9, 'Arno', 'Aufseher', false),
       ($4, $9, 'Vera', 'Verkündiger', false), ($5, $9, 'Otto', 'Ohne', false), ($6, $9, 'Viktor', 'Vorgemerkt', true),
       ($7, $9, 'Gerd', 'Gehilfe', false), ($8, $10, 'Bert', 'Fremd', false)`,
    [P_ADMIN, P_PLANER, P_AUFSEHER, P_VERK, P_OHNE, P_VORGEMERKT, P_GEHILFE, P_B, A, B],
  )
  await db.query(
    `insert into public.groups (id, congregation_id, name, overseer_id, assistant_id) values
       ($1, $3, 'Gruppe 1', $4, $5), ($2, $3, 'Gruppe 2', null, null)`,
    [G1, G2, A, P_AUFSEHER, P_GEHILFE],
  )
  await db.query(`update public.persons set grp = $1 where id in ($2, $3)`, [G1, P_AUFSEHER, P_GEHILFE])
  await db.query(
    `insert into public.members (user_id, congregation_id, person_id, admin, zuteiler) values
       ($1, $6, $7, true, false), ($2, $6, $8, false, true), ($3, $6, $9, false, false), ($4, $6, $10, false, false),
       ($5, $11, null, true, false)`,
    [ADMIN, PLANER, AUFSEHER, VERKUENDIGER, ADMIN_B, A, P_ADMIN, P_PLANER, P_AUFSEHER, P_VERK, B],
  )
  await db.query(
    `insert into public.planer_notizen (person_id, congregation_id, notiz) values ($1, $3, 'Schichtdienst, nur in geraden Wochen'), ($2, $3, 'Über sich selbst')`,
    [P_OHNE, P_VERK, A],
  )
})

afterAll(async () => {
  await db?.close()
})

describe('Planer-Notizen: lesen und schreiben nur Admin und Planer', () => {
  it.each([
    ['der Planer', PLANER],
    ['der Admin', ADMIN],
  ])('%s liest alle Notizen seiner Versammlung', async (_wer, konto) => {
    const zeilen = await lesen(konto, `select person_id, notiz from public.planer_notizen order by notiz`)
    expect(zeilen.map((z) => z.notiz)).toEqual(['Schichtdienst, nur in geraden Wochen', 'Über sich selbst'])
  })

  it.each([
    ['der Planer', PLANER],
    ['der Admin', ADMIN],
  ])('%s legt eine Notiz an, ändert und entfernt sie — wie die App (Upsert, dann Löschen)', async (_wer, konto) => {
    const upsert = `insert into public.planer_notizen (person_id, congregation_id, notiz) values ($1, $2, $3)
                    on conflict (person_id) do update set notiz = excluded.notiz`
    expect(await versuch(konto, upsert, [P_GEHILFE, A, 'Fährt nur mit dem Bus'])).toBeNull()
    expect(await notizenVon(P_GEHILFE)).toEqual(['Fährt nur mit dem Bus'])
    expect(await versuch(konto, upsert, [P_GEHILFE, A, 'Fährt wieder selbst'])).toBeNull()
    expect(await notizenVon(P_GEHILFE)).toEqual(['Fährt wieder selbst'])
    expect(await versuch(konto, `delete from public.planer_notizen where person_id = $1`, [P_GEHILFE])).toBeNull()
    expect(await notizenVon(P_GEHILFE)).toEqual([])
  })

  it('der Verkündiger sieht keine Notiz — auch nicht die über sich selbst', async () => {
    expect(await lesen(VERKUENDIGER, `select notiz from public.planer_notizen`)).toEqual([])
  })

  it('der Gruppenaufseher plant die Treffpunkte seiner Gruppe, sieht aber keine Notiz', async () => {
    expect(await lesen(AUFSEHER, `select notiz from public.planer_notizen`)).toEqual([])
  })

  it('der Verkündiger schreibt, ändert und löscht keine Notiz', async () => {
    expect(await versuch(VERKUENDIGER, `insert into public.planer_notizen (person_id, congregation_id, notiz) values ($1, $2, 'x')`, [P_GEHILFE, A])).toBe('42501')
    // Ändern und Löschen treffen keine Zeile, die er sehen dürfte — der Bestand bleibt.
    expect(await versuch(VERKUENDIGER, `update public.planer_notizen set notiz = 'geändert'`)).toBeNull()
    expect(await versuch(VERKUENDIGER, `delete from public.planer_notizen`)).toBeNull()
    expect(await notizenVon(P_OHNE)).toEqual(['Schichtdienst, nur in geraden Wochen'])
    expect(await notizenVon(P_VERK)).toEqual(['Über sich selbst'])
  })

  it('der Admin einer anderen Versammlung sieht keine Notiz von A und schreibt keine hinein', async () => {
    expect(await lesen(ADMIN_B, `select notiz from public.planer_notizen`)).toEqual([])
    expect(await versuch(ADMIN_B, `insert into public.planer_notizen (person_id, congregation_id, notiz) values ($1, $2, 'x')`, [P_GEHILFE, A])).toBe('42501')
    // Auch nicht, indem er eine Person von A unter seiner Versammlung nennt: Der
    // Fremdschlüssel trägt die Versammlung mit.
    expect(await versuch(ADMIN_B, `insert into public.planer_notizen (person_id, congregation_id, notiz) values ($1, $2, 'x')`, [P_GEHILFE, B])).toBe('23503')
  })

  it('ohne Anmeldung gibt es nicht einmal das Recht zu lesen', async () => {
    expect(await versuch(null, `select notiz from public.planer_notizen`)).toBe('42501')
  })

  it('eine leere oder überlange Notiz ist keine — die Datenbank weist sie ab', async () => {
    const neu = `insert into public.planer_notizen (person_id, congregation_id, notiz) values ($1, $2, $3)`
    expect(await versuch(PLANER, neu, [P_GEHILFE, A, ''])).toBe('23514')
    expect(await versuch(PLANER, neu, [P_GEHILFE, A, '   '])).toBe('23514')
    expect(await versuch(PLANER, neu, [P_GEHILFE, A, 'x'.repeat(501)])).toBe('23514')
    // Genau an der Grenze geht sie.
    expect(await versuch(PLANER, neu, [P_GEHILFE, A, 'x'.repeat(500)])).toBeNull()
  })

  it('mit der Person geht ihre Notiz', async () => {
    expect(await versuch(PLANER, `delete from public.persons where id = $1`, [P_OHNE])).toBeNull()
    expect(await notizenVon(P_OHNE)).toEqual([])
  })
})

/*
  **Die Einschränkungen** stehen in zwei Tabellen: wann jemand eingeteilt wird
  (eine Zeile je Person), und mit wem nicht zusammen (eine Zeile je Paar). Dass
  zwei nie zusammen eingeteilt werden sollen, ist das Persönlichste im Bestand —
  lesen darf es deshalb nur, wer plant, auch die Betroffenen nicht.
*/
describe('Einschränkungen: lesen und schreiben nur Admin und Planer', () => {
  const REGEL_NEU = `insert into public.einschraenkungen (person_id, congregation_id, alle_wochen, ab_woche, zusammenkunft) values ($1, $2, $3, $4, $5)`
  const PAAR_NEU = `insert into public.nicht_zusammen (congregation_id, person_a, person_b) values ($1, $2, $3)`
  const regeln = () => stand(`select person_id, alle_wochen, ab_woche::text, zusammenkunft from public.einschraenkungen order by person_id`)
  const paare = () => stand(`select person_a, person_b from public.nicht_zusammen order by person_a, person_b`)
  const geordnet = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a])
  /** Alle 3 Wochen ab der Woche vom 21.12.2026, einem Montag. */
  const DREI = [3, '2026-12-21', null]

  beforeEach(async () => {
    await db.query(REGEL_NEU, [P_VERK, A, ...DREI])
    await db.query(PAAR_NEU, [A, ...geordnet(P_VERK, P_OHNE)])
  })

  it.each([
    ['der Planer', PLANER],
    ['der Admin', ADMIN],
  ])('%s liest sie, stellt sie ein und hebt sie auf — wie die App', async (_wer, konto) => {
    expect(await lesen(konto, `select alle_wochen from public.einschraenkungen`)).toEqual([{ alle_wochen: 3 }])
    expect(await lesen(konto, `select person_a from public.nicht_zusammen`)).toHaveLength(1)
    const upsert = `${REGEL_NEU} on conflict (person_id) do update set alle_wochen = excluded.alle_wochen, ab_woche = excluded.ab_woche, zusammenkunft = excluded.zusammenkunft`
    expect(await versuch(konto, upsert, [P_OHNE, A, 2, '2026-12-28', null])).toBeNull()
    expect(await versuch(konto, upsert, [P_OHNE, A, null, null, 'mid'])).toBeNull()
    expect(await regeln()).toContainEqual({ person_id: P_OHNE, alle_wochen: null, ab_woche: null, zusammenkunft: 'mid' })
    expect(await versuch(konto, `delete from public.einschraenkungen where person_id = $1`, [P_OHNE])).toBeNull()
    expect(await regeln()).toEqual([{ person_id: P_VERK, alle_wochen: 3, ab_woche: '2026-12-21', zusammenkunft: null }])
    // Dasselbe Paar noch einmal ist kein Fehler: Zwei Planer tragen es zugleich ein.
    const paar = geordnet(P_VERK, P_OHNE)
    expect(await versuch(konto, `${PAAR_NEU} on conflict (person_a, person_b) do update set congregation_id = excluded.congregation_id`, [A, ...paar])).toBeNull()
    expect(await versuch(konto, `delete from public.nicht_zusammen where person_a = $1 and person_b = $2`, paar)).toBeNull()
    expect(await paare()).toEqual([])
  })

  it.each([
    ['der Verkündiger, den es betrifft', VERKUENDIGER],
    ['der Gruppenaufseher', AUFSEHER],
    ['der Admin einer anderen Versammlung', ADMIN_B],
  ])('%s sieht nichts davon und ändert nichts daran', async (_wer, konto) => {
    for (const tabelle of ['einschraenkungen', 'nicht_zusammen']) {
      expect(await lesen(konto, `select * from public.${tabelle}`), tabelle).toEqual([])
      expect(await versuch(konto, `delete from public.${tabelle}`), tabelle).toBeNull()
    }
    expect(await versuch(konto, `update public.einschraenkungen set alle_wochen = 4`)).toBeNull()
    expect(await versuch(konto, REGEL_NEU, [P_GEHILFE, A, ...DREI])).toBe('42501')
    expect(await versuch(konto, PAAR_NEU, [A, ...geordnet(P_GEHILFE, P_VERK)])).toBe('42501')
    expect(await regeln()).toEqual([{ person_id: P_VERK, alle_wochen: 3, ab_woche: '2026-12-21', zusammenkunft: null }])
    expect(await paare()).toHaveLength(1)
  })

  it('ohne Anmeldung gibt es nicht einmal das Recht zu lesen', async () => {
    expect(await versuch(null, `select * from public.einschraenkungen`)).toBe('42501')
    expect(await versuch(null, `select * from public.nicht_zusammen`)).toBe('42501')
  })

  it('niemand verknüpft eine Person aus einer anderen Versammlung', async () => {
    expect(await versuch(ADMIN, REGEL_NEU, [P_B, A, ...DREI])).toBe('23503')
    expect(await versuch(ADMIN, PAAR_NEU, [A, ...geordnet(P_OHNE, P_B)])).toBe('23503')
    expect(await versuch(ADMIN_B, PAAR_NEU, [B, ...geordnet(P_OHNE, P_B)])).toBe('23503')
  })

  it('eine Regel ohne Grenze, eine unmögliche und ein Paar mit sich selbst oder verkehrt herum weist sie ab', async () => {
    expect(await versuch(PLANER, REGEL_NEU, [P_OHNE, A, null, null, null])).toBe('23514')
    expect(await versuch(PLANER, REGEL_NEU, [P_OHNE, A, null, null, 'fs'])).toBe('23514')
    // Ein Rhythmus braucht beides, die Zahl und die erste Woche — auch neben einem Tag.
    expect(await versuch(PLANER, REGEL_NEU, [P_OHNE, A, 3, null, 'mid'])).toBe('23514')
    expect(await versuch(PLANER, REGEL_NEU, [P_OHNE, A, null, '2026-12-21', 'mid'])).toBe('23514')
    // „Jede Woche" ist keine Einschränkung, und eine Woche beginnt am Montag.
    expect(await versuch(PLANER, REGEL_NEU, [P_OHNE, A, 1, '2026-12-21', null])).toBe('23514')
    expect(await versuch(PLANER, REGEL_NEU, [P_OHNE, A, 3, '2026-12-22', null])).toBe('23514')
    expect(await versuch(PLANER, PAAR_NEU, [A, P_OHNE, P_OHNE])).toBe('23514')
    // Verkehrt herum stünde dasselbe Paar zweimal da, und Aufheben träfe nur eines.
    const [a, b] = geordnet(P_GEHILFE, P_OHNE)
    expect(await versuch(PLANER, PAAR_NEU, [A, b, a])).toBe('23514')
    expect(await versuch(PLANER, PAAR_NEU, [A, a, b])).toBeNull()
  })

  it('mit der Person gehen ihre Einschränkungen und ihre Paare — auf welcher Seite sie auch steht', async () => {
    await db.query(PAAR_NEU, [A, ...geordnet(P_GEHILFE, P_VORGEMERKT)])
    await db.query(PAAR_NEU, [A, ...geordnet(P_VERK, P_VORGEMERKT)])
    await db.exec('set role postgres')
    await db.query(`delete from public.persons where id = $1`, [P_VERK])
    expect(await regeln()).toEqual([])
    const [a, b] = geordnet(P_GEHILFE, P_VORGEMERKT)
    expect(await paare()).toEqual([{ person_a: a, person_b: b }])
  })
})

describe('Der Planer pflegt die Personen', () => {
  it('legt eine Person an, ändert ihre Bereiche, ihre Familie und ihre Abwesenheiten', async () => {
    expect(await versuch(PLANER, `insert into public.persons (id, congregation_id, fn, ln) values ($1, $2, 'Nina', 'Neu')`, [P_NEU, A])).toBeNull()
    expect(await versuch(PLANER, `update public.persons set priv = '{"gebet": true}'::jsonb where id = $1`, [P_NEU])).toBeNull()
    const haushalt = '00000000-0000-4000-8000-0000000000d1'
    expect(await versuch(PLANER, `insert into public.households (id, congregation_id) values ($1, $2)`, [haushalt, A])).toBeNull()
    expect(await versuch(PLANER, `update public.persons set fam = $1 where id in ($2, $3)`, [haushalt, P_NEU, P_OHNE])).toBeNull()
    // Für eine andere Person eintragen — und wieder entfernen.
    expect(
      await versuch(PLANER, `insert into public.absences (congregation_id, user_id, person_id, from_date, to_date) values ($1, $2, $3, '2026-12-07', '2026-12-13')`, [A, PLANER, P_OHNE]),
    ).toBeNull()
    expect(await versuch(PLANER, `delete from public.absences where person_id = $1`, [P_OHNE])).toBeNull()
    const [person] = await stand(`select priv, fam from public.persons where id = $1`, [P_NEU])
    expect(person).toEqual({ priv: { gebet: true }, fam: haushalt })
    expect(await stand(`select id from public.absences`)).toEqual([])
  })

  it('Gegenprobe: Der Verkündiger legt keine Person an und trägt für niemand anderen eine Abwesenheit ein', async () => {
    expect(await versuch(VERKUENDIGER, `insert into public.persons (id, congregation_id, fn, ln) values ($1, $2, 'Nina', 'Neu')`, [P_NEU, A])).toBe('42501')
    expect(
      await versuch(VERKUENDIGER, `insert into public.absences (congregation_id, user_id, person_id, from_date, to_date) values ($1, $2, $3, '2026-12-07', '2026-12-13')`, [A, VERKUENDIGER, P_OHNE]),
    ).toBe('42501')
    // Ändern trifft keine Zeile — die Bereiche bleiben.
    expect(await versuch(VERKUENDIGER, `update public.persons set priv = '{"gebet": true}'::jsonb where id = $1`, [P_OHNE])).toBeNull()
    expect((await stand(`select priv from public.persons where id = $1`, [P_OHNE]))[0]?.priv).toEqual({})
  })

  it('entfernt eine Person ohne Konto', async () => {
    expect(await versuch(PLANER, `delete from public.persons where id = $1`, [P_OHNE])).toBeNull()
    expect(await stand(`select id from public.persons where id = $1`, [P_OHNE])).toEqual([])
  })

  it('sieht alle Mitglieder seiner Versammlung — daran erkennt die App, wer ein Konto hat', async () => {
    const zeilen = await lesen(PLANER, `select person_id from public.members order by person_id`)
    expect(zeilen.map((z) => z.person_id)).toEqual([P_ADMIN, P_PLANER, P_AUFSEHER, P_VERK])
    // Gegenprobe: Der Verkündiger sieht nur sich selbst.
    expect((await lesen(VERKUENDIGER, `select person_id from public.members`)).map((z) => z.person_id)).toEqual([P_VERK])
  })
})

describe('Rechte und Konten bleiben beim Admin', () => {
  it.each([
    ['das Admin-Recht', 'admin_vorgemerkt'],
    ['das Planer-Recht', 'zuteiler_vorgemerkt'],
  ])('der Planer merkt %s an keiner Person vor — auch nicht an sich selbst', async (_was, spalte) => {
    for (const person of [P_OHNE, P_PLANER]) {
      expect(await versuch(PLANER, `update public.persons set ${spalte} = true where id = $1`, [person])).toBe('42501')
    }
    expect(await stand(`select id from public.persons where ${spalte}`)).toEqual(spalte === 'admin_vorgemerkt' ? [{ id: P_VORGEMERKT }] : [])
  })

  it('…und nimmt keine Vormerkung zurück', async () => {
    expect(await versuch(PLANER, `update public.persons set admin_vorgemerkt = false where id = $1`, [P_VORGEMERKT])).toBe('42501')
    expect((await stand(`select admin_vorgemerkt from public.persons where id = $1`, [P_VORGEMERKT]))[0]?.admin_vorgemerkt).toBe(true)
  })

  it('…und legt keine Person mit vorgemerktem Recht an', async () => {
    expect(
      await versuch(PLANER, `insert into public.persons (id, congregation_id, fn, ln, admin_vorgemerkt) values ($1, $2, 'Nina', 'Neu', true)`, [P_NEU, A]),
    ).toBe('42501')
    expect(
      await versuch(PLANER, `insert into public.persons (id, congregation_id, fn, ln, zuteiler_vorgemerkt) values ($1, $2, 'Nina', 'Neu', true)`, [P_NEU, A]),
    ).toBe('42501')
    expect(await stand(`select id from public.persons where id = $1`, [P_NEU])).toEqual([])
  })

  it('ein Upsert, der ein bestehendes Recht unverändert mitschickt, geht durch — und ändert sonst, was er soll', async () => {
    // So kommt ein ganzer Datensatz über PostgREST an: als INSERT … ON CONFLICT.
    const upsert = `insert into public.persons (id, congregation_id, fn, ln, admin_vorgemerkt) values ($1, $2, 'Viktor', 'Vorgemerkt', true)
                    on conflict (id) do update set fn = excluded.fn, ln = excluded.ln, admin_vorgemerkt = excluded.admin_vorgemerkt, priv = '{"gebet": true}'::jsonb`
    expect(await versuch(PLANER, upsert, [P_VORGEMERKT, A])).toBeNull()
    expect((await stand(`select admin_vorgemerkt, priv from public.persons where id = $1`, [P_VORGEMERKT]))[0]).toEqual({ admin_vorgemerkt: true, priv: { gebet: true } })
  })

  it('Gegenprobe: Der Admin merkt Rechte vor und nimmt sie zurück', async () => {
    expect(await versuch(ADMIN, `update public.persons set admin_vorgemerkt = true, zuteiler_vorgemerkt = true where id = $1`, [P_OHNE])).toBeNull()
    expect(await versuch(ADMIN, `update public.persons set admin_vorgemerkt = false where id = $1`, [P_VORGEMERKT])).toBeNull()
    expect(await stand(`select id from public.persons where admin_vorgemerkt order by id`)).toEqual([{ id: P_OHNE }])
  })

  it.each([
    ['eines Verkündigers', P_VERK],
    ['des Admins', P_ADMIN],
    ['seine eigene', P_PLANER],
  ])('der Planer entfernt keine Person mit Konto — nicht die %s', async (_wer, person) => {
    expect(await versuch(PLANER, `delete from public.persons where id = $1`, [person])).toBe('42501')
    expect(await stand(`select id from public.persons where id = $1`, [person])).toEqual([{ id: person }])
    expect(await stand(`select user_id from public.members where person_id = $1`, [person])).toHaveLength(1)
  })

  it('Gegenprobe: Der Admin entfernt eine Person mit Konto', async () => {
    expect(await versuch(ADMIN, `delete from public.persons where id = $1`, [P_VERK])).toBeNull()
    expect(await stand(`select id from public.persons where id = $1`, [P_VERK])).toEqual([])
  })

  it('der Planer ändert kein Konto — weder Rechte noch Verknüpfung', async () => {
    // Die Zeile sieht er, ändern trifft sie nicht (`members_update`).
    expect(await versuch(PLANER, `update public.members set admin = true, person_id = null where user_id = $1`, [VERKUENDIGER])).toBeNull()
    expect(await versuch(PLANER, `delete from public.members where user_id = $1`, [VERKUENDIGER])).toBeNull()
    expect(await stand(`select admin, person_id from public.members where user_id = $1`, [VERKUENDIGER])).toEqual([{ admin: false, person_id: P_VERK }])
  })

  it('Gruppen, Dienste und die Versammlung ändert weiter nur der Admin', async () => {
    expect(await versuch(PLANER, `update public.groups set name = 'umbenannt' where id = $1`, [G1])).toBeNull()
    expect(await versuch(PLANER, `update public.congregations set name = 'umbenannt' where id = $1`, [A])).toBeNull()
    expect(await versuch(PLANER, `insert into public.services (congregation_id, key, name) values ($1, 'ton', 'Ton')`, [A])).toBe('42501')
    expect((await stand(`select name from public.groups where id = $1`, [G1]))[0]?.name).toBe('Gruppe 1')
    expect((await stand(`select name from public.congregations where id = $1`, [A]))[0]?.name).toBe('A')
  })

  it('ohne Anmeldung (Wartungsskripte mit dem Dienstschlüssel) prüft der Trigger nichts', async () => {
    // Der Personen-Neuaufbau aus New World Scheduler setzt Vormerkungen.
    await db.exec('set role postgres')
    await db.query(`update public.persons set admin_vorgemerkt = true where id = $1`, [P_OHNE])
    await db.query(`delete from public.persons where id = $1`, [P_VERK])
    expect(await stand(`select id from public.persons where id in ($1, $2) order by id`, [P_OHNE, P_VERK])).toEqual([{ id: P_OHNE }])
  })
})

describe('Wer die Gruppe wechselt, verliert sein Amt in der alten', () => {
  const aemter = async () =>
    (await stand(`select name, overseer_id, assistant_id from public.groups order by name`)).map((g) => [g.name, g.overseer_id, g.assistant_id])

  it('der Aufseher wechselt — die alte Gruppe steht ohne Aufseher da, ihr Gehilfe bleibt', async () => {
    expect(await versuch(PLANER, `update public.persons set grp = $1 where id = $2`, [G2, P_AUFSEHER])).toBeNull()
    expect(await aemter()).toEqual([
      ['Gruppe 1', null, P_GEHILFE],
      ['Gruppe 2', null, null],
    ])
  })

  it('der Gehilfe verlässt jede Gruppe — sein Amt endet, das des Aufsehers bleibt', async () => {
    expect(await versuch(PLANER, `update public.persons set grp = null where id = $1`, [P_GEHILFE])).toBeNull()
    expect(await aemter()).toEqual([
      ['Gruppe 1', P_AUFSEHER, null],
      ['Gruppe 2', null, null],
    ])
  })

  it('Gegenprobe: Ändert sich an der Person anderes als die Gruppe, bleiben die Ämter', async () => {
    expect(await versuch(PLANER, `update public.persons set priv = '{"gebet": true}'::jsonb, grp = $1 where id = $2`, [G1, P_AUFSEHER])).toBeNull()
    expect(await aemter()).toEqual([
      ['Gruppe 1', P_AUFSEHER, P_GEHILFE],
      ['Gruppe 2', null, null],
    ])
  })

  it('wer eine fremde Gruppe leitet und in genau sie wechselt, behält das Amt dort', async () => {
    // Ein Bestand gegen die Regel (der Aufseher von Gruppe 2 steht in Gruppe 1)
    // repariert sich damit — wie `aemterBeenden` in der App. Erst die Gruppe der
    // Person, dann das Amt: Andersherum beendete der Trigger es schon hier.
    await stand(`update public.persons set grp = $1 where id = $2`, [G1, P_OHNE])
    await stand(`update public.groups set overseer_id = $1 where id = $2`, [P_OHNE, G2])
    expect(await versuch(PLANER, `update public.persons set grp = $1 where id = $2`, [G2, P_OHNE])).toBeNull()
    expect(await aemter()).toEqual([
      ['Gruppe 1', P_AUFSEHER, P_GEHILFE],
      ['Gruppe 2', P_OHNE, null],
    ])
  })

  it('ebenso beim Admin — und in einer anderen Versammlung ändert sich nichts', async () => {
    expect(await versuch(ADMIN, `update public.persons set grp = $1 where id = $2`, [G2, P_GEHILFE])).toBeNull()
    expect(await aemter()).toEqual([
      ['Gruppe 1', P_AUFSEHER, null],
      ['Gruppe 2', null, null],
    ])
  })
})

/** Was einer Person ohne Anmeldung offensteht: Link, Einmal-Code, Kalender. */
const zugaengeAnlegen = async (person: string): Promise<void> => {
  await db.query(`insert into public.anmelde_links (person_id, congregation_id, token_hash, code_hash, gueltig_bis) values ($1, $2, $3, $4, '2099-01-01')`, [person, A, `t-${person}`, `c-${person}`])
  await db.query(`insert into public.anmelde_einmalcodes (person_id, congregation_id, code_hash, gueltig_bis) values ($1, $2, $3, '2099-01-01')`, [person, A, `e-${person}`])
  await db.query(`insert into public.kalender_abos (person_id, congregation_id, token_hash) values ($1, $2, $3)`, [person, A, `k-${person}`])
}
const zugaengeVon = async (person: string): Promise<number[]> => {
  const zahl = []
  for (const tabelle of ['anmelde_links', 'anmelde_einmalcodes', 'kalender_abos']) {
    zahl.push((await stand(`select 1 from public.${tabelle} where person_id = $1`, [person])).length)
  }
  return zahl
}

describe('Ein entferntes Konto kommt nicht zurück', () => {
  beforeEach(async () => {
    await zugaengeAnlegen(P_VERK)
    await zugaengeAnlegen(P_AUFSEHER)
  })

  it('entfernt der Admin ein Konto, enden Link, Zettel-Code und Kalender-Abo der Person — die der anderen bleiben', async () => {
    expect(await versuch(ADMIN, `delete from public.members where user_id = $1`, [VERKUENDIGER])).toBeNull()
    expect(await zugaengeVon(P_VERK)).toEqual([0, 0, 0])
    expect(await zugaengeVon(P_AUFSEHER)).toEqual([1, 1, 1])
  })

  it('auch wenn das Konto selbst gelöscht wird, etwa im Dashboard', async () => {
    await stand(`delete from auth.users where id = $1`, [VERKUENDIGER])
    expect(await zugaengeVon(P_VERK)).toEqual([0, 0, 0])
  })

  it('löscht der Admin eine Person, deren Konto seine App noch nicht kennt, geht das Konto mit', async () => {
    // Die App schickt nur das Löschen der Person — die Mitgliedschaft kennt sie nicht.
    expect(await versuch(ADMIN, `delete from public.persons where id = $1`, [P_VERK])).toBeNull()
    expect(await stand(`select user_id from public.members where user_id = $1`, [VERKUENDIGER])).toEqual([])
    expect(await stand(`select id from auth.users where id = $1`, [VERKUENDIGER])).toEqual([])
    expect(await stand(`select user_id from public.members where user_id = $1`, [AUFSEHER])).toHaveLength(1)
  })

  it('Gegenprobe: das eigene Konto bleibt, ohne Person — der letzte Admin geht nicht verloren', async () => {
    expect(await versuch(ADMIN, `delete from public.persons where id = $1`, [P_ADMIN])).toBeNull()
    expect(await stand(`select person_id, admin from public.members where user_id = $1`, [ADMIN])).toEqual([{ person_id: null, admin: true }])
    expect(await stand(`select id from auth.users where id = $1`, [ADMIN])).toHaveLength(1)
  })

  it('Gegenprobe: Ersetzt ein Wartungsskript die Personen mit dem Dienstschlüssel, bleiben die Konten', async () => {
    await db.exec('set role postgres')
    await db.query(`delete from public.persons where id = $1`, [P_VERK])
    expect(await stand(`select person_id from public.members where user_id = $1`, [VERKUENDIGER])).toEqual([{ person_id: null }])
  })
})

describe('Der Grund einer Abwesenheit bleibt verschlossen', () => {
  beforeEach(async () => {
    await db.query(`insert into public.absences (congregation_id, user_id, person_id, from_date, to_date, reason) values ($1, $2, $3, '2026-12-07', '2026-12-13', 'Krankenhaus')`, [A, VERKUENDIGER, P_VERK])
  })

  it('niemand hängt eine fremde Abwesenheit an sein Konto, um ihren Grund zu lesen', async () => {
    expect(await versuch(PLANER, `update public.absences set user_id = $1`, [PLANER])).toBe('42501')
    expect(await lesen(PLANER, `select reason from public.abwesenheit_gruende()`)).toEqual([])
    expect(await versuch(ADMIN, `update public.absences set from_date = '2026-12-08'`)).toBe('42501')
    // Gegenprobe: Wem sie gehört, liest den Grund, und löschen darf der Planer weiter.
    expect(await lesen(VERKUENDIGER, `select reason from public.abwesenheit_gruende()`)).toEqual([{ reason: 'Krankenhaus' }])
    expect(await versuch(PLANER, `delete from public.absences where person_id = $1`, [P_VERK])).toBeNull()
  })
})

describe('„Eingetragen von" bei den Anwesenden', () => {
  const EINTRAGEN = `insert into public.anwesenheit (congregation_id, woche, zusammenkunft, saal) values ($1, '2020-01-06', 'mid', $2)
                     on conflict (congregation_id, woche, zusammenkunft) do update set saal = excluded.saal`
  const vermerk = async () => (await stand(`select person_id, saal from public.anwesenheit`))[0]

  beforeEach(async () => {
    await db.exec('delete from public.anwesenheit')
    expect(await versuch(PLANER, EINTRAGEN, [A, 40])).toBeNull()
  })

  it('wird die Person gelöscht, die eingetragen hat, steht nicht der Löschende darunter', async () => {
    await stand(`delete from public.members where user_id = $1`, [PLANER])
    expect(await versuch(ADMIN, `delete from public.persons where id = $1`, [P_PLANER])).toBeNull()
    expect(await vermerk()).toEqual({ person_id: null, saal: 40 })
  })

  it('dieselbe Zahl noch einmal lässt den Vermerk, und niemand setzt einen fremden Namen darunter', async () => {
    expect(await versuch(ADMIN, EINTRAGEN, [A, 40])).toBeNull()
    expect(await vermerk()).toEqual({ person_id: P_PLANER, saal: 40 })
    expect(await versuch(ADMIN, `update public.anwesenheit set person_id = $1`, [P_VERK])).toBeNull()
    expect(await vermerk()).toEqual({ person_id: P_PLANER, saal: 40 })
  })

  it('Gegenprobe: Eine neue Zahl trägt ein, wer sie geschrieben hat', async () => {
    expect(await versuch(ADMIN, EINTRAGEN, [A, 41])).toBeNull()
    expect(await vermerk()).toEqual({ person_id: P_ADMIN, saal: 41 })
  })
})

describe('Ein Trolley-Termin nach entzogenem Recht', () => {
  const TERMIN = `insert into public.trolley_termine (id, congregation_id, trolley_id, datum, von, bis, person_id) values ('r1', $1, 't1', '2027-01-04', '10:00', '11:00', $2)`

  beforeEach(async () => {
    await db.exec('set role postgres')
    await db.exec('delete from public.trolleys')
    await db.query(`insert into public.trolleys (id, congregation_id, name) values ('t1', $1, 'T')`, [A])
  })

  it('lässt sich aus einer Sicherung zurückspielen — der Dienstschlüssel schreibt ihn', async () => {
    await db.exec('set role postgres')
    await db.query(TERMIN, [A, P_OHNE])
    expect(await stand(`select person_id from public.trolley_termine`)).toEqual([{ person_id: P_OHNE }])
  })

  it('Gegenprobe: Schriebe ein angemeldetes Konto, prüfte die Datenbank das Recht', async () => {
    // Heute schreibt keines selbst (keine Richtlinie); die Probe öffnet sie kurz.
    await db.exec('set role postgres')
    await db.exec('create policy probe on public.trolley_termine for insert with check (true)')
    try {
      expect(await versuch(ADMIN, TERMIN, [A, P_OHNE])).toBe('23514')
    } finally {
      await db.exec('set role postgres')
      await db.exec('drop policy probe on public.trolley_termine')
    }
  })
})
