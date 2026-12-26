import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { leerePostgres } from '../scripts/pglite-postgres.mjs'

/**
 * **Wer darf was an welcher Tabelle** — gemessen an einer echten Postgres, als
 * die Rolle, mit der PostgREST die App ausführt. Je Tabelle eine Zeile im
 * Bestand (die eines Dritten) und je Rolle vier Versuche: **l**esen,
 * **a**nlegen, ändern (**c**), lösch**en** (d). Jeder Versuch wird
 * zurückgerollt.
 *
 * Eine neue Tabelle ohne Eintrag hier ist rot: Sonst bliebe unbemerkt, wer an
 * sie herankommt.
 */

const SCHEMA = fs.readFileSync(path.join(import.meta.dirname, 'schema.sql'), 'utf8')

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const A = id(1) // die Versammlung
const B = id(2) // eine andere

// Konten, ihre Personen
const ADMIN = id(11)
const PLANER = id(12)
const AUFSEHER = id(13)
const VERK = id(14)
const DRITT = id(15)
const NEU = id(16)
const ADMIN_B = id(17)
const P_ADMIN = id(21)
const P_PLANER = id(22)
const P_AUFSEHER = id(23)
const P_VERK = id(24)
const P_DRITT = id(25)
const P_FREI = id(26)
const P_NEU = id(27)
const GRUPPE = id(31)
const GRUPPE_NEU = id(32)
const HAUS = id(33)
const HAUS_NEU = id(34)

/** Die Spalten der Reihenfolge nach: Admin, Planer, Gruppenaufseher, Verkündiger, Admin einer anderen Versammlung. */
const ROLLEN = [ADMIN, PLANER, AUFSEHER, VERK, ADMIN_B]

type Zeile = Record<string, unknown>
type Fall = {
  /** Die Zeile im Bestand; ihre `wo`-Spalten finden sie wieder. */
  da: Zeile
  wo: string[]
  /** Was angelegt werden soll. */
  neu: Zeile
  /** Die Spalte, die ein Ändern anfasst. */
  aendern: string
  /** Je Rolle vier Zeichen: `lacd`, `-` heißt abgewiesen oder keine Zeile. */
  darf: string
}

const sql = {
  anlegen: (t: string, z: Zeile) =>
    `insert into public.${t} (${Object.keys(z).join(', ')}) values (${Object.keys(z).map((_, i) => `$${i + 1}`).join(', ')})`,
  wo: (f: Fall) => f.wo.map((s, i) => `${s} = $${i + 1}`).join(' and '),
}

const MONTAG = '2027-01-04'
const MONTAG_2 = '2027-01-11'
/** Die Woche, in der der Verkündiger Saalordner ist. */
const SAALWOCHE = '2020-01-13'

const fall = (da: Zeile, wo: string[], neu: Zeile, aendern: string, darf: string): Fall => ({ da, wo, neu: { ...da, ...neu }, aendern, darf })

const glocke = (konto: string) => ({ congregation_id: A, user_id: konto, title: 'T' })
const abwesend = (konto: string, person: string) => ({ congregation_id: A, user_id: konto, person_id: person, from_date: MONTAG, to_date: MONTAG })
const push = (konto: string, n: number) => ({ congregation_id: A, user_id: konto, endpoint: `https://fcm.googleapis.com/${konto}/${n}`, p256dh: 'p', auth: 'a' })
const gesuch = (konto: string) => ({ congregation_id: A, user_id: konto, task_key: 'k', abgesagt_von: P_FREI })
const anfrage = (konto: string, person: string) => ({ congregation_id: A, von_user: konto, von_person: person, an_person: P_FREI, gibt_ab: 'a', nimmt: 'b', bis: '2027-02-01' })
const anwesend = (woche: string) => ({ congregation_id: A, woche, zusammenkunft: 'mid', saal: 1 })

/* Die häufigen Muster. */
const PLANEN = 'lacd lacd l--- l--- ----' // alle lesen, Admin und Planer schreiben
const ADMIN_SCHREIBT = 'lacd l--- l--- l--- ----'
const NUR_PLANER = 'lacd lacd ---- ---- ----'
const NIEMAND = '---- ---- ---- ---- ----' // nur die Dienstrolle

/** Eine Tabelle, je Schlüssel; „(eigene)" misst an einer Zeile des Verkündigers. */
const MATRIX: Record<string, Fall> = {
  congregations: fall({ id: A }, ['id'], { id: id(3), name: 'N' }, 'name', 'l-c- l--- l--- l--- ----'),
  members: fall({ user_id: DRITT }, ['user_id'], { user_id: NEU, congregation_id: A }, 'email', 'l-cd l--- ---- ---- ----'),
  persons: fall({ id: P_FREI }, ['id'], { id: P_NEU, congregation_id: A, fn: 'Nina', ln: 'Neu' }, 'fn', PLANEN),
  households: fall({ id: HAUS, congregation_id: A }, ['id'], { id: HAUS_NEU }, 'congregation_id', PLANEN),
  services: fall({ congregation_id: A, key: 'ton', name: 'Ton' }, ['congregation_id', 'key'], { key: 'licht' }, 'name', ADMIN_SCHREIBT),
  groups: fall({ id: GRUPPE }, ['id'], { id: GRUPPE_NEU, congregation_id: A, name: 'G' }, 'name', ADMIN_SCHREIBT),
  weeks: fall({ congregation_id: A, start: MONTAG, data: '{}' }, ['congregation_id', 'start'], { start: MONTAG_2 }, 'data', PLANEN),
  fs_weeks: fall({ congregation_id: A, start: MONTAG, data: '[]' }, ['congregation_id', 'start'], { start: MONTAG_2 }, 'data', 'lacd lacd lac- l--- ----'),
  fs_rules: fall({ id: 'f1', congregation_id: A, wd: 1, time: '10:00' }, ['id'], { id: 'f2' }, 'place', PLANEN),
  confirmations: fall({ congregation_id: A, user_id: DRITT, task_key: 'k', status: 'bestätigt' }, ['user_id'], { task_key: 'k2' }, 'status', 'l--d l--d l--- l--- ----'),
  'confirmations (eigene)': fall({ congregation_id: A, user_id: VERK, task_key: 'k', status: 'bestätigt' }, ['user_id'], { task_key: 'k2' }, 'status', 'l--d l--d l--- lacd ----'),
  absences: fall(abwesend(DRITT, P_DRITT), ['user_id'], { person_id: P_FREI }, 'from_date', 'la-d la-d l--- l--- ----'),
  'absences (eigene)': fall(abwesend(VERK, P_VERK), ['user_id'], { from_date: MONTAG_2, to_date: MONTAG_2 }, 'from_date', 'la-d la-d l--- la-d ----'),
  notifications: fall(glocke(DRITT), ['user_id'], {}, 'read', '-a-- ---- ---- ---- ----'),
  'notifications (eigene)': fall(glocke(VERK), ['user_id'], {}, 'read', '-a-- ---- ---- l-cd ----'),
  push_subscriptions: fall(push(DRITT, 1), ['user_id'], push(DRITT, 2), 'lang', NIEMAND),
  'push_subscriptions (eigene)': fall(push(VERK, 1), ['user_id'], push(VERK, 2), 'lang', '---- ---- ---- lacd ----'),
  reminder_log: fall({ congregation_id: A, user_id: DRITT, kind: 'self' }, ['user_id'], { kind: 'planner' }, 'kind', NIEMAND),
  assignment_log: fall({ congregation_id: A, task_key: 'k', name: 'N' }, ['task_key'], { task_key: 'k2' }, 'name', 'l--- l--- l--- l--- ----'),
  geraete_fehler: fall({ congregation_id: A, art: 'fehler', meldung: 'm' }, ['congregation_id'], {}, 'meldung', 'la-- -a-- -a-- -a-- ----'),
  anmelde_links: fall(
    { person_id: P_FREI, congregation_id: A, token_hash: 't', code_hash: 'c', gueltig_bis: '2099-01-01' },
    ['person_id'],
    { person_id: P_DRITT, token_hash: 't2', code_hash: 'c2' },
    'benutzt_at',
    'l--d ---- ---- ---- ----',
  ),
  anmelde_einmalcodes: fall({ person_id: P_FREI, congregation_id: A, code_hash: 'e', gueltig_bis: '2099-01-01' }, ['person_id'], { person_id: P_DRITT, code_hash: 'e2' }, 'code_hash', NIEMAND),
  anmelde_fehlversuche: fall({ ip: '192.0.2.1' }, ['ip'], { ip: '192.0.2.2' }, 'ip', NIEMAND),
  kalender_abos: fall({ person_id: P_FREI, congregation_id: A, token_hash: 'k' }, ['person_id'], { person_id: P_DRITT, token_hash: 'k2' }, 'sprache', NIEMAND),
  absagen: fall({ congregation_id: A, person_id: P_DRITT, task_key: 'k', woche: MONTAG }, ['task_key'], { task_key: 'k2' }, 'woche', 'l--- l--- ---- ---- ----'),
  abgelehnte_gesuche: fall(gesuch(DRITT), ['user_id'], { task_key: 'k2' }, 'task_key', NIEMAND),
  'abgelehnte_gesuche (eigene)': fall(gesuch(VERK), ['user_id'], { task_key: 'k2' }, 'task_key', '---- ---- ---- la-d ----'),
  tausch_anfragen: fall(anfrage(DRITT, P_DRITT), ['von_user'], { gibt_ab: 'c' }, 'bis', NIEMAND),
  'tausch_anfragen (eigene)': fall(anfrage(VERK, P_VERK), ['von_user'], { gibt_ab: 'c' }, 'bis', '---- ---- ---- l--- ----'),
  planer_notizen: fall({ person_id: P_FREI, congregation_id: A, notiz: 'n' }, ['person_id'], { person_id: P_DRITT }, 'notiz', NUR_PLANER),
  einschraenkungen: fall({ person_id: P_FREI, congregation_id: A, zusammenkunft: 'mid' }, ['person_id'], { person_id: P_DRITT }, 'zusammenkunft', NUR_PLANER),
  nicht_zusammen: fall({ congregation_id: A, person_a: P_DRITT, person_b: P_FREI }, ['person_a', 'person_b'], { person_a: P_VERK }, 'congregation_id', NUR_PLANER),
  plaene: fall({ id: 'p1', congregation_id: A, name: 'P', von: MONTAG, bis: MONTAG_2, entwurf: false }, ['id'], { id: 'p2' }, 'name', PLANEN),
  plan_eintraege: fall({ id: 'e1', congregation_id: A, plan_id: 'p1', datum: MONTAG }, ['id'], { id: 'e2', datum: MONTAG_2 }, 'datum', PLANEN),
  anlaesse: fall({ id: 'a1', congregation_id: A, woche: MONTAG, art: 'co' }, ['id'], { id: 'a2', woche: MONTAG_2 }, 'ort', PLANEN),
  gruppenbesuche: fall({ id: 'b1', congregation_id: A, woche: MONTAG, grp: GRUPPE }, ['id'], { id: 'b2', woche: MONTAG_2 }, 'woche', PLANEN),
  vortraege: fall({ id: 'v1', congregation_id: A, woche: MONTAG, redner: 'R' }, ['id'], { id: 'v2', woche: MONTAG_2 }, 'redner', NUR_PLANER),
  anwesenheit: fall(anwesend('2020-01-06'), ['woche'], { zusammenkunft: 'we' }, 'saal', PLANEN),
  'anwesenheit (eigene)': fall(anwesend(SAALWOCHE), ['woche'], { zusammenkunft: 'we' }, 'saal', 'lacd lacd l--- lac- ----'),
  trolleys: fall({ id: 't1', congregation_id: A, name: 'T' }, ['id'], { id: 't2' }, 'name', ADMIN_SCHREIBT),
  // `[23514]`: Dem fremden Admin antwortet schon der Trigger (`trolley_ohne_recht`, er sieht die Person nicht).
  trolley_termine: fall(
    { id: 'r1', congregation_id: A, trolley_id: 't1', datum: MONTAG, von: '10:00', bis: '11:00', person_id: P_FREI },
    ['id'],
    { id: 'r2', datum: MONTAG_2 },
    'gemeinsam',
    'l--- l--- l--- l--- -[23514]--',
  ),
}

/** Aufrufe an die Funktionen: je Rolle ✓ oder `-`, in derselben Reihenfolge und zuletzt ohne Anmeldung. */
const FUNKTIONEN: Record<string, { aufruf: string; darf: string }> = {
  woche_speichern: { aufruf: `select * from public.woche_speichern('${A}', '2027-03-01', null, '{}')`, darf: '✓✓----' },
  treffpunkte_speichern: { aufruf: `select * from public.treffpunkte_speichern('${A}', '2027-03-01', null, '[]')`, darf: '✓✓✓---' },
  persoenlich_bescheid: { aufruf: `select public.persoenlich_bescheid('k', 'N', true)`, darf: '✓✓--✓-' },
  kennwort_entfernen: { aufruf: `select public.kennwort_entfernen('${DRITT}')`, darf: '------' },
  anmelde_versuch: { aufruf: `select public.anmelde_versuch('192.0.2.9', 5, 50)`, darf: '------' },
  darf_anwesenheit: { aufruf: `select 1 where public.darf_anwesenheit('${SAALWOCHE}', 'mid')`, darf: '✓✓-✓✓-' },
}

type DB = {
  query: (sql: string, werte?: unknown[]) => Promise<{ rows: unknown[]; affectedRows?: number }>
  exec: (sql: string) => Promise<unknown>
  close: () => Promise<void>
}
let db: DB

/**
 * Als dieses Konto versuchen (`null`: ohne Anmeldung) und zurückrollen: der
 * Fehlercode, oder — ging es durch — ob eine Zeile gelesen, getroffen oder
 * angelegt wurde.
 */
async function roh(konto: string | null, anweisung: string, werte: unknown[] = []): Promise<boolean | string> {
  await db.exec('begin')
  try {
    await db.exec(`set request.jwt.claim.sub = '${konto ?? ''}'; set role ${konto ? 'authenticated' : 'anon'}`)
    const r = await db.query(anweisung, werte)
    return r.rows.length > 0 || (r.affectedRows ?? 0) > 0 || anweisung.startsWith('select public.')
  } catch (err) {
    return String((err as { code?: string }).code)
  } finally {
    await db.exec('rollback')
  }
}

/** Abgewiesen (42501) und „keine Zeile" zählen gleich; jeder andere Fehlercode steht da. */
async function versuch(konto: string | null, anweisung: string, werte: unknown[] = []): Promise<boolean | string> {
  const ergebnis = await roh(konto, anweisung, werte)
  return ergebnis === '42501' ? false : ergebnis
}

const zeichen = (ergebnis: boolean | string, ja: string): string => (typeof ergebnis === 'string' ? `[${ergebnis}]` : ergebnis ? ja : '-')

async function messen(konto: string | null, tabelle: string, f: Fall): Promise<string> {
  const t = tabelle.split(' ')[0]!
  const schluessel = f.wo.map((s) => f.da[s])
  return [
    zeichen(await versuch(konto, `select 1 from public.${t} where ${sql.wo(f)}`, schluessel), 'l'),
    zeichen(await versuch(konto, sql.anlegen(t, f.neu), Object.values(f.neu)), 'a'),
    zeichen(await versuch(konto, `update public.${t} set ${f.aendern} = ${f.aendern} where ${sql.wo(f)}`, schluessel), 'c'),
    zeichen(await versuch(konto, `delete from public.${t} where ${sql.wo(f)}`, schluessel), 'd'),
  ].join('')
}

/** Der Bestand aller Fälle — je Tabelle nacheinander, damit „(eigene)" nicht mit der fremden Zeile zusammenstößt. */
async function bestand(f: Fall, tabelle: string): Promise<void> {
  const t = tabelle.split(' ')[0]!
  // Die Zeilen, die schon die Grundausstattung legt.
  if (['congregations', 'members', 'persons', 'groups'].includes(t)) return
  await db.query(sql.anlegen(t, f.da), Object.values(f.da))
}

beforeAll(async () => {
  db = (await leerePostgres([SCHEMA])) as unknown as DB
  for (const [i, konto] of [ADMIN, PLANER, AUFSEHER, VERK, DRITT, NEU, ADMIN_B].entries()) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [konto, `k${i}@konten.invalid`])
  }
  await db.query(`insert into public.congregations (id, name) values ($1, 'A'), ($2, 'B')`, [A, B])
  for (const [i, person] of [P_ADMIN, P_PLANER, P_AUFSEHER, P_VERK, P_DRITT, P_FREI].entries()) {
    await db.query(`insert into public.persons (id, congregation_id, fn, ln, priv) values ($1, $2, 'Probe', $3, '{"zeugnis": true}')`, [person, A, `P${i}`])
  }
  await db.query(`insert into public.groups (id, congregation_id, name, overseer_id) values ($1, $2, 'Gruppe 1', $3)`, [GRUPPE, A, P_AUFSEHER])
  await db.query(
    `insert into public.members (user_id, congregation_id, person_id, admin, zuteiler) values
       ($1, $7, $8, true, false), ($2, $7, $9, false, true), ($3, $7, $10, false, false), ($4, $7, $11, false, false),
       ($5, $7, $12, false, false), ($6, $13, null, true, false)`,
    [ADMIN, PLANER, AUFSEHER, VERK, DRITT, ADMIN_B, A, P_ADMIN, P_PLANER, P_AUFSEHER, P_VERK, P_DRITT, B],
  )
  await db.query(`insert into public.weeks (congregation_id, start, data) values ($1, $2, $3)`, [
    A,
    SAALWOCHE,
    JSON.stringify({ mid: { helpers: { saal: [{ pid: P_VERK }] } }, we: { helpers: { zoom: [{ pid: P_VERK }] } } }),
  ])
}, 300_000)

afterAll(async () => {
  await db?.close()
})

/** Ein Fall mit seinem Bestand in einer eigenen Transaktion — danach ist die Tabelle wieder leer. */
async function mitBestand<T>(tabelle: string, f: Fall, tun: () => Promise<T>): Promise<T> {
  const t = tabelle.split(' ')[0]!
  if (t === 'plan_eintraege') await db.query(sql.anlegen('plaene', MATRIX.plaene!.da), Object.values(MATRIX.plaene!.da))
  if (t === 'trolley_termine') await db.query(sql.anlegen('trolleys', MATRIX.trolleys!.da), Object.values(MATRIX.trolleys!.da))
  await bestand(f, tabelle)
  try {
    return await tun()
  } finally {
    if (t === 'plan_eintraege') await db.exec('delete from public.plaene')
    if (t === 'trolley_termine') await db.exec('delete from public.trolleys')
    if (!['congregations', 'members', 'persons', 'groups', 'weeks'].includes(t)) await db.exec(`delete from public.${t}`)
    else if (t === 'weeks') await db.query(`delete from public.weeks where start <> $1`, [SAALWOCHE])
  }
}

describe('Die Rechte-Matrix', () => {
  it('nennt jede Tabelle — eine neue ohne Eintrag fällt hier auf', async () => {
    const { rows } = await db.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm') order by 1`,
    )
    const vorhanden = (rows as { relname: string }[]).map((r) => r.relname)
    const genannt = [...new Set(Object.keys(MATRIX).map((s) => s.split(' ')[0]!))].sort()
    expect(genannt).toEqual(vorhanden)
  })

  it.each(Object.entries(MATRIX))('%s', async (tabelle, f) => {
    await mitBestand(tabelle, f, async () => {
      const ist: string[] = []
      for (const konto of ROLLEN) ist.push(await messen(konto, tabelle, f))
      expect(ist.join(' ')).toBe(f.darf)
      // Ohne Anmeldung scheitert jeder Versuch mit „kein Recht" — nie „0 Zeilen".
      const t = tabelle.split(' ')[0]!
      const schluessel = f.wo.map((s) => f.da[s])
      for (const [anweisung, werte] of [
        [`select 1 from public.${t} where ${sql.wo(f)}`, schluessel],
        [sql.anlegen(t, f.neu), Object.values(f.neu)],
        [`update public.${t} set ${f.aendern} = ${f.aendern}`, []],
        [`delete from public.${t}`, []],
      ] as [string, unknown[]][]) {
        expect(await roh(null, anweisung, werte), anweisung).toBe('42501')
      }
    })
  })

  it('auch eine Tabelle, die erst später angelegt wird, bekommt ohne Anmeldung kein Recht', async () => {
    await db.exec('create table public.spaeter (n int)')
    try {
      expect(await roh(null, 'select 1 from public.spaeter')).toBe('42501')
      expect(await roh(null, 'insert into public.spaeter values (1)')).toBe('42501')
      // Gegenprobe: Angemeldet scheitert das Anlegen nicht am fehlenden Recht.
      expect(await versuch(ADMIN, 'insert into public.spaeter values (1)')).toBe(true)
    } finally {
      await db.exec('drop table public.spaeter')
    }
  })

  it.each(Object.entries(FUNKTIONEN))('Funktion %s', async (_name, { aufruf, darf }) => {
    let ist = ''
    for (const konto of [...ROLLEN, null]) ist += zeichen(await versuch(konto, aufruf), '✓')
    expect(ist).toBe(darf)
  })
})
