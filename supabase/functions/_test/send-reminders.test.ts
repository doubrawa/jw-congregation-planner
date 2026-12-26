/*
 * Tests der Edge Function `send-reminders` — Schwerpunkt auf dem, was NICHT
 * passieren darf. Die Function läuft täglich per Cron mit Service-Role und
 * verschickt echte Push-Nachrichten an die ganze Versammlung; ein Fehler hier
 * bedeutet Fehlalarm bei vielen Menschen (oder ausbleibende Erinnerungen).
 *
 * Aufbau wie substitute.test.ts: die echte index.ts wird geladen (Deno als
 * Global, fetch simuliert die REST-Schicht, web-push per Stub). Die Uhr ist
 * fest gestellt, damit die Terminberechnung deterministisch ist.
 *
 * SEND_PUSH und CRON_SECRET liest die Function beim Laden, deshalb wird das
 * Modul je Szenario mit passender Umgebung neu importiert (loadFn).
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { reset as resetPush, sent as sentPush } from './web-push.stub'
import { pushTexte, TITEL_TROLLEY } from '../send-reminders/texte.ts'
import { alsFreitext } from '../_shared/i18n/freitext.ts'
import { APP_LANGS } from '../../../src/i18n/langs'
import { makeTr } from '../../../src/i18n/translate'
import { filterWert, jsonRes, likeMuster, MAX_ROWS, nurSpalten, passtAufMuster, schreibZugriff } from './attrappe.ts'
import { type FsInstance, pendingOfFsWeek, pendingOfMeeting, type Week } from '../_shared/zuteilungen.ts'

/* ---- Fixture ------------------------------------------------------------- */

const SUPABASE_URL = 'https://test.supabase.co'
const SECRET = 'geheim'
const CONG = 'cong-1'

// Woche beginnt Montag 07.09.2026 → mid (Di) = 08.09., we (So) = 13.09.
const WEEK_START = '2026-09-07'
// „Heute" = 07.09. → mid in 1 Tag (= last), we in 6 Tagen (= repeat).
const TODAY = '2026-09-07T09:00:00Z'

const U_MAX = 'user-max' // Konto + Push-Abo → erreichbar
const U_NINA = 'user-nina' // Konto, aber KEIN Push-Abo → nicht erreichbar
const U_PLANER = 'user-planer'
// „Otto Ohnekonto" hat gar kein Konto → ebenfalls nicht erreichbar

/** Je Fall frisch aus `MEMBERS` — ein Fall darf ein Konto dazunehmen. */
let members: Array<{ user_id: string; person_id: string; admin: boolean; zuteiler?: boolean }>

const MEMBERS = [
  { user_id: U_MAX, person_id: 'p-max', admin: false },
  { user_id: U_NINA, person_id: 'p-nina', admin: false },
  { user_id: U_PLANER, person_id: 'p-planer', admin: true },
]

const PERSONS = [
  { id: 'p-max', fn: 'Max', ln: 'Mustermann' },
  { id: 'p-nina', fn: 'Nina', ln: 'Nolink' },
  { id: 'p-planer', fn: 'Paula', ln: 'Planer' },
]

const SERVICES = [
  { key: 'mikro', name: 'Mikrofone', count: 2, groups: false },
  { key: 'reinigung', name: 'Reinigung', count: 1, groups: true }, // Gruppen-Rotation
]

const SUBS = [{ id: 's1', user_id: U_MAX, endpoint: 'https://push.test/max', p256dh: 'k', auth: 'a' }]

/** Zusammenkunft mit allen Sonderfällen, die NICHT erinnert werden dürfen. */
function midMeeting(): unknown {
  return {
    date: 'Dienstag, 8. September · 19:00 · Königreichssaal',
    sections: [
      {
        items: [
          { song: 'Lied 1', title: 'LIED 1' }, // Lied → kein Slot
          { iid: 'schatz', title: 'Schatzgraben', names: [{ name: 'Max Mustermann', rolle: '' }] },
          { iid: 'vortrag', title: 'Vortrag', names: [{ name: 'Fremder Bruder', rolle: 'Gastredner' }] }, // extern
          { iid: 'bibel', title: 'Bibellesung', names: [{ name: 'Nina Nolink' }] },
          { iid: 'gespraech', title: 'Gespräch', names: [{ name: 'Otto Ohnekonto' }] },
          { iid: 'leer', title: 'Leerer Teil', names: [{ name: '' }] }, // unbesetzt
        ],
      },
    ],
    // Slot-Objekte wie im echten Datenmodell ({ name: '' } = offen)
    helpers: {
      mikro: [{ name: 'Max Mustermann' }, { name: '' }],
      reinigung: [{ name: 'Gruppe 1' }],
    },
  }
}

/**
 * Zusammenkunft, deren Plätze **Rollen** tragen — eigene Vorgabe, damit die
 * Beschriftungs-Tests die Positionen der gemeinsamen nicht verschieben.
 * Beide Plätze gehören Max: so bleibt die Planer-Meldung unberührt.
 */
function midMitRollen(): unknown {
  return {
    date: 'Dienstag, 8. September · 19:00 · Königreichssaal',
    sections: [
      {
        // Zusammengesetzter Block-Titel: Lied und Einleitende Worte gehören
        // niemandem. Wer hier steht, hat Vorsitz — das gehört in die Erinnerung.
        label: 'ERÖFFNUNG',
        items: [
          {
            iid: 'eroeffnung',
            title: 'Lied 27 · Gebet · Einleitende Worte',
            names: [{ name: 'Max Mustermann', rolle: 'Vorsitz' }],
          },
        ],
      },
      {
        label: 'UNSER LEBEN ALS CHRIST',
        items: [
          {
            iid: 'vbs',
            title: 'Versammlungsbibelstudium',
            names: [{ name: 'Max Mustermann', rolle: 'Leiter' }],
          },
        ],
      },
    ],
    helpers: {},
  }
}

/**
 * Zusammenkunft mit einer **Schriftstelle** im Titel — so legt der Import die
 * Bibellesung an („Bibellesung · Jer 38:1-13"). Eigene Vorgabe, damit die
 * übrigen Prüfungen ihre Positionen behalten.
 */
function midMitSchriftstelle(): unknown {
  return {
    date: 'Dienstag, 8. September · 19:00 · Königreichssaal',
    sections: [
      {
        label: 'SCHÄTZE AUS GOTTES WORT',
        items: [
          { iid: 'bibel-jer', title: 'Bibellesung · Jer 38:1-13', names: [{ name: 'Max Mustermann' }] },
        ],
      },
    ],
    helpers: {},
  }
}

/**
 * Zusammenkunft, deren einziger Platz einer Person **mit Id** gehört, die kein
 * Konto hat — und die einen Namensvetter mit Konto hat.
 */
function midMitNamensvetter(): unknown {
  return {
    date: 'Dienstag, 8. September · 19:00 · Königreichssaal',
    sections: [
      {
        label: 'SCHÄTZE AUS GOTTES WORT',
        items: [{ iid: 'bibel-id', title: 'Bibellesung', names: [{ name: 'Max Mustermann', pid: 'p-doppel' }] }],
      },
    ],
    helpers: {},
  }
}

/* ---- Simulierte Umgebung ------------------------------------------------- */

interface Write {
  method: string
  path: string
  body: unknown
  /** Der `Prefer`-Kopf — er sagt etwa, ob Dubletten stehen bleiben dürfen. */
  prefer?: string
}

let writes: Write[]
/** Die gelesenen Pfade — für die Prüfung des Wochenfensters. */
let leseWege: string[]
/*
  Die Kennung steht als **Spalte** neben dem Blob, nicht darin (T66) — und in
  diesen Vorgaben absichtlich NUR dort. Im Blob steht die Kennung nicht,
  bei alten Zeilen fehlt es; wer wieder danach greift, bekommt hier sofort eine
  Reihe roter Tests statt später einen stummen Ausfall des Versands.
*/
let weeks: { start: string; data: unknown }[]
let fsWeeks: { start: string; data: unknown }[]
let confirmations: { task_key: string; status: string }[]
/** Heutige Versand-Sperre (`reminder_log`); ohne Angabe gehört ein Eintrag zu `CONG`. */
let reminderLog: { user_id: string; kind: string; congregation_id?: string }[]
let subs: typeof SUBS
/** Die Dienste der Versammlung (`services`) — je Test überschreibbar. */
let dienste: typeof SERVICES
/** Personen der Versammlung — je Test überschreibbar (Namensvetter). */
let persons: typeof PERSONS
/** Erinnerungs-Einstellungen der Versammlung — je Test überschreibbar. */
let reminders: { first: number; last: number; repeat: boolean }
/** Die Wechsel der Regelzeit (`congregations.zeiten_ab`) — ohne Angabe keiner. */
let zeitenAb: Array<{ ab: string; tab: 'mid' | 'we'; wd: number; time: string }>
/** Trolleys (T121) und ihre Termine, wie sie in der Datenbank stehen. */
let trolleys: { id: string; name: string }[]
let trolleyTermine: { trolley_id: string; datum: string; von: string; bis: string; person_id: string; partner_id: string | null }[]
/**
 * Versand-Tagebuch: wem der Planer persönlich Bescheid gegeben hat — ohne
 * Angabe mit gesetztem `persoenlich_at`, mit `null` gemeldet, aber nicht
 * abgehakt.
 */
let bescheidGegeben: { task_key: string; name: string; person_id?: string | null; persoenlich_at?: string | null }[]
/**
 * Erinnert wird nur an Plätze, die „Plan senden" gemeldet hat. Ohne Angabe
 * steht jeder besetzte Platz der Wochen im Tagebuch, wie nach dem Senden —
 * damit die übrigen Fälle bei ihrer Sache bleiben. Aus, steht dort nur
 * `bescheidGegeben`.
 */
let allesGemeldet: boolean

/** Jeder besetzte Platz der Wochen, wie „Plan senden" ihn ins Tagebuch schreibt. */
function alleBesetzten(): { task_key: string; name: string }[] {
  const leer = new Map<string, string>()
  const versammlung = weeks.flatMap((w) =>
    (['mid', 'we'] as const).flatMap((tab) => {
      const m = (w.data as Week)[tab]
      return m ? pendingOfMeeting(w.start, tab, m, dienste, leer) : []
    }),
  )
  const treffpunkte = fsWeeks.flatMap((w) => pendingOfFsWeek(w.start, w.data as FsInstance[], leer))
  return [...versammlung, ...treffpunkte].map((p) => ({ task_key: p.key, name: p.name }))
}
/**
 * Tabellen, die es (noch) nicht gibt — das Schema ist nicht eingespielt.
 *
 * Ein Schalter **in** der Attrappe, kein eigenes `fetch` im Test: `loadFn`
 * setzt `fetch` bei jedem Lauf neu. Der Test „fehlt die Tabelle ganz" ersetzte
 * es bis zum 3.10.2026 vor dem Lauf, `loadFn` überschrieb es wieder, und die
 * Tabelle fehlte nie — ohne das `.catch` an `fs_weeks` blieben alle Tests grün.
 */
let fehlendeTabellen: Set<string>
/**
 * Eine zweite Versammlung **vor** der eigentlichen, deren Wochen-Abfrage mit
 * 503 scheitert — so, wie PostgREST bei einem Aussetzer antwortet.
 */
let kaputteVersammlung: boolean
const KAPUTT = 'cong-kaputt'
/** Eine zweite Versammlung **hinter** der eigentlichen — mit denselben Wochen und Konten. */
let zweiteVersammlung: boolean
const ZWEITE = 'cong-2'

const { writesTo } = schreibZugriff(() => writes)

const fakeFetch = async (
  input: unknown,
  init?: { method?: string; body?: unknown; headers?: Record<string, string> },
): Promise<Response> => {
  const url = String(input)
  const method = init?.method ?? 'GET'
  const path = url.slice(url.indexOf('/rest/v1/') + '/rest/v1/'.length)

  if (method !== 'GET') {
    writes.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined, prefer: init?.headers?.Prefer })
    return new Response(null, { status: 204 })
  }
  leseWege.push(path)
  // So antwortet PostgREST auf eine Tabelle, die es nicht gibt.
  if (fehlendeTabellen.has(path.split('?')[0]!)) return new Response('{"code":"PGRST205"}', { status: 404 })
  if (path.startsWith('congregations')) {
    return jsonRes([
      ...(kaputteVersammlung
        ? [{ id: KAPUTT, mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00', reminder_first: 7, reminder_last: 1, reminder_repeat: true }]
        : []),
      { id: CONG, mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00', zeiten_ab: zeitenAb, reminder_first: reminders.first, reminder_last: reminders.last, reminder_repeat: reminders.repeat },
      ...(zweiteVersammlung
        ? [{ id: ZWEITE, mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00', reminder_first: 7, reminder_last: 1, reminder_repeat: true }]
        : []),
    // Nur die verlangten Spalten: Fehlte `zeiten_ab` in der Abfrage, gälte nach
    // einem Wechsel still der alte Tag — hier fiele es auf.
    ].map((zeile) => nurSpalten([zeile], path)[0]))
  }
  if (path.startsWith('reminder_log')) {
    // Wie die Datenbank: die Versammlung wird ausgewertet, und mehr als
    // `MAX_ROWS` Zeilen kommen nicht.
    const cong = filterWert(path, 'congregation_id')
    return jsonRes(reminderLog.filter((z) => cong === null || (z.congregation_id ?? CONG) === cong).slice(0, MAX_ROWS))
  }
  if (path.startsWith('weeks')) {
    if (filterWert(path, 'congregation_id') === KAPUTT) return new Response('{"message":"upstream"}', { status: 503 })
    return jsonRes(weeks)
  }
  if (path.startsWith('fs_weeks')) return jsonRes(fsWeeks)
  if (path.startsWith('trolleys')) return jsonRes(trolleys)
  if (path.startsWith('trolley_termine')) {
    // Der Tag wird ausgewertet: Ohne den Filter käme gar nichts — ein fehlender
    // fiele so sofort auf.
    const tag = filterWert(path, 'datum')
    return jsonRes(trolleyTermine.filter((t) => t.datum === tag))
  }
  if (path.startsWith('assignment_log')) {
    // Wie die Datenbank: Präfixe und Haken-Filter werden ausgewertet, und mehr
    // als `MAX_ROWS` Zeilen kommen nicht — ohne Präfix fehlten dahinter still
    // die Haken der Wochen, um die es geht.
    const muster = likeMuster(path, 'task_key')
    const nurAbgehakt = /[?&]persoenlich_at=not\.is\.null/.test(path)
    const abgehakt = bescheidGegeben.map((z) => ({
      ...z,
      persoenlich_at: z.persoenlich_at === undefined ? '2026-09-01T10:00:00Z' : z.persoenlich_at,
    }))
    const nurGemeldet = (allesGemeldet ? alleBesetzten() : [])
      .filter((z) => !abgehakt.some((a) => a.task_key === z.task_key && a.name === z.name))
      .map((z) => ({ ...z, persoenlich_at: null }))
    const zeilen = [...nurGemeldet, ...abgehakt]
      .filter((z) => muster.length === 0 || muster.some((m) => passtAufMuster(z.task_key, m)))
      .filter((z) => !nurAbgehakt || z.persoenlich_at !== null)
    // Nur die verlangten Spalten: Eine vergessene (`person_id`) fiele sonst nicht auf.
    return jsonRes(nurSpalten(zeilen.slice(0, MAX_ROWS), path))
  }
  if (path.startsWith('confirmations')) {
    // Die Wochen-Präfixe werden ausgewertet: Ein Präfix, der danebenliegt,
    // ließe eine Zusage weg — und die bestätigte Zuteilung würde erinnert.
    // Ohne Filter bleibt es beim ganzen Bestand, wie in der Datenbank.
    const muster = likeMuster(path, 'task_key')
    if (muster.length === 0) return jsonRes(confirmations)
    return jsonRes(confirmations.filter((c) => muster.some((m) => passtAufMuster(c.task_key, m))))
  }
  if (path.startsWith('members')) return jsonRes(members)
  if (path.startsWith('persons')) return jsonRes(persons)
  if (path.startsWith('services')) return jsonRes(dienste)
  if (path.startsWith('push_subscriptions')) return jsonRes(subs)
  return jsonRes([])
}

interface Result {
  ok?: boolean
  dryRun?: boolean
  pushes?: number
  skipped?: number
  failed?: number
  notifications?: number
  preview?: { userId: string; title: string; body: string; url?: string }[]
}

/** Modul mit gegebener Umgebung frisch laden (Env wird beim Import gelesen). */
async function loadFn(extraEnv: Record<string, string> = {}): Promise<(req: Request) => Promise<Response>> {
  const env: Record<string, string> = {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    CRON_SECRET: SECRET,
    APP_URL: 'https://app.test/',
    ...extraEnv,
  }
  let captured: ((req: Request) => Promise<Response>) | undefined
  const g = globalThis as Record<string, unknown>
  g.Deno = {
    env: { get: (k: string) => env[k] },
    serve: (h: (req: Request) => Promise<Response>) => {
      captured = h
    },
  }
  g.fetch = fakeFetch
  vi.resetModules()
  await import('../send-reminders/index.ts')
  return captured as (req: Request) => Promise<Response>
}

function request(auth: string | null = `Bearer ${SECRET}`): Request {
  return new Request('https://fn.test/send-reminders', {
    method: 'POST',
    headers: auth ? { Authorization: auth } : {},
  })
}

/** Lauf mit gegebener Umgebung; liefert die geparste Antwort. */
async function run(extraEnv: Record<string, string> = {}): Promise<Result> {
  const handler = await loadFn(extraEnv)
  const res = await handler(request())
  return (await res.json()) as Result
}

const live = () => run({ SEND_PUSH: 'true', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' })

/** Erinnerung an einen bestimmten Nutzer aus der Vorschau. */
const previewFor = (r: Result, userId: string) => r.preview?.find((p) => p.userId === userId)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(TODAY))
  writes = []
  leseWege = []
  weeks = [{ start: WEEK_START, data: { mid: midMeeting() } }]
  fsWeeks = []
  confirmations = []
  reminderLog = []
  subs = [...SUBS]
  dienste = SERVICES
  members = [...MEMBERS]
  persons = [...PERSONS]
  reminders = { first: 7, last: 1, repeat: true }
  zeitenAb = []
  trolleys = []
  trolleyTermine = []
  bescheidGegeben = []
  allesGemeldet = true
  fehlendeTabellen = new Set()
  kaputteVersammlung = false
  zweiteVersammlung = false
  resetPush()
})

afterAll(() => {
  vi.useRealTimers()
})

/* ---- Tests --------------------------------------------------------------- */

describe('send-reminders: Zugang', () => {
  it('falsches Secret → 401, nichts gelesen oder geschrieben', async () => {
    const handler = await loadFn({ SEND_PUSH: 'true' })
    const res = await handler(request('Bearer falsch'))
    expect(res.status).toBe(401)
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('fehlender Authorization-Header → 401', async () => {
    const handler = await loadFn({ SEND_PUSH: 'true' })
    expect((await handler(request(null))).status).toBe(401)
    expect(sentPush).toEqual([])
  })

  it('fehlendes CRON_SECRET → 500, nicht etwa freier Zugang', async () => {
    // Die Function läuft mit `verify_jwt = false` (supabase/config.toml), die
    // Plattform prüft also nichts. Eine `if (CRON_SECRET && …)`-Konstruktion liesse bei fehlender
    // Konfiguration jeden durch — und der Dry-Run gibt die Vorschau ALLER
    // Versammlungen zurück.
    const stumm = vi.spyOn(console, 'error').mockImplementation(() => {})
    const handler = await loadFn({ SEND_PUSH: 'true', CRON_SECRET: '' })
    for (const auth of [null, 'Bearer irgendwas', `Bearer ${SECRET}`]) {
      const res = await handler(request(auth))
      expect(res.status).toBe(500)
    }
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
    stumm.mockRestore()
  })
})

describe('send-reminders: Dry-Run ist die sichere Voreinstellung', () => {
  it('ohne SEND_PUSH wird nichts gesendet und nichts geschrieben', async () => {
    const r = await run()
    expect(r.dryRun).toBe(true)
    expect(r.preview?.length).toBeGreaterThan(0) // Vorschau ja …
    expect(sentPush).toEqual([]) // … Versand nein
    expect(writes).toEqual([]) // keine Glocke, kein reminder_log, kein Löschen
  })

  it('SEND_PUSH nur „true" schaltet scharf — „1" reicht nicht', async () => {
    const r = await run({ SEND_PUSH: '1' })
    expect(r.dryRun).toBe(true)
    expect(writes).toEqual([])
  })
})

/*
 * Was in der Erinnerung steht. Bis 091eb9f stand dort für jede Zuteilung mit
 * Rolle nur „ · ": ein Refactoring hatte `${title} · ${rolle}` zu ` · `
 * verkürzt, die Platzhalter fielen weg. Aufgefallen ist es niemandem, weil
 * kein einziger Platz dieser Vorgaben eine Rolle trug — geprüft wurde bis
 * dahin nur, wer NICHT erinnert wird, nie, was der Erinnerte liest.
 */
describe('send-reminders: was in der Erinnerung steht', () => {
  /** Lauf gegen die Woche mit Rollen; liefert Max' Erinnerungstext. */
  const textFuerMax = async (): Promise<string> => {
    weeks = [{ start: WEEK_START, data: { mid: midMitRollen() } }]
    const r = await run()
    return (r.preview ?? []).filter((p) => p.userId === U_MAX).map((p) => p.body).join(' | ')
  }

  it('nennt in ERÖFFNUNG die Rolle allein — ohne Lied und Einleitende Worte', async () => {
    const text = await textFuerMax()
    expect(text).toContain('Vorsitz')
    expect(text).not.toContain('Lied 27')
    expect(text).not.toContain('Einleitende Worte')
  })

  it('nennt sonst Titel und Rolle', async () => {
    expect(await textFuerMax()).toContain('Versammlungsbibelstudium · Leiter')
  })

  it('lässt keine Erinnerung ohne Aufgabenbezeichnung hinaus', async () => {
    weeks = [{ start: WEEK_START, data: { mid: midMitRollen() } }]
    for (const p of (await run()).preview ?? []) {
      // „<Termin>:  · " — ein Doppelpunkt, dem nur ein Trenner folgt, heißt:
      // der Empfänger erfährt nicht, wofür er erinnert wird.
      expect(p.body, p.body).not.toMatch(/:\s*·/)
    }
  })
})

describe('send-reminders: wer NICHT erinnert wird', () => {
  it('Lieder, externe Redner und leere Slots erzeugen keine Erinnerung', async () => {
    const r = await run()
    const all = (r.preview ?? []).map((p) => p.body).join(' | ')
    expect(all).not.toMatch(/LIED/i)
    expect(all).not.toMatch(/Fremder Bruder|Vortrag/)
    expect(all).not.toMatch(/Leerer Teil/)
  })

  it('Gruppen-Dienste (Reinigung) lösen nichts aus', async () => {
    const r = await run()
    expect((r.preview ?? []).map((p) => p.body).join(' | ')).not.toMatch(/Reinigung/)
  })

  it('die Zusagen werden nur für die Wochen im Fenster gelesen — je Woche ihr Präfix (14.10.2026)', async () => {
    // Die ganze Tabelle sprengte nach gut einem halben Jahr die Zeilengrenze
    // von PostgREST (`max-rows`); was dahinter lag, fehlte still, und
    // erinnert wurde, wer längst zugesagt hatte.
    fsWeeks = [{ start: '2026-09-14', data: [] }]
    await run()
    const pfade = leseWege.filter((p) => p.startsWith('confirmations'))
    expect(pfade.length).toBeGreaterThan(0)
    for (const pfad of pfade) expect(likeMuster(pfad, 'task_key'), pfad).toHaveLength(1)
    expect(pfade.flatMap((p) => likeMuster(p, 'task_key')).sort()).toEqual([`${WEEK_START}|*`, 'fs|2026-09-14|*'])
  })

  it('bestätigte und verhinderte Zuteilungen lösen nichts aus', async () => {
    // Vorn steht die Kennung der Woche (T66), nicht mehr ihre Position.
    confirmations = [
      { task_key: `${WEEK_START}|mid|part|schatz|0`, status: 'bestätigt' }, // Max, Schatzgraben
      { task_key: `${WEEK_START}|mid|helper|mikro|0`, status: 'bestätigt' }, // Max, Mikrofone
      { task_key: `${WEEK_START}|mid|part|bibel|0`, status: 'verhindert' }, // Nina
    ]
    const r = await run()
    expect(previewFor(r, U_MAX)).toBeUndefined()
    expect(previewFor(r, U_NINA)).toBeUndefined()
  })

  it('vergangene Zusammenkünfte lösen nichts aus', async () => {
    vi.setSystemTime(new Date('2026-09-20T09:00:00Z')) // Woche liegt zurück
    const r = await run()
    expect(r.preview).toEqual([])
  })

  it('Tage ohne Fälligkeit lösen nichts aus (repeat: false)', async () => {
    // first=7, last=1, repeat=false → an Tag 6 ist nichts fällig.
    vi.setSystemTime(new Date('2026-09-02T09:00:00Z')) // mid in 6 Tagen
    const handler = await loadFn()
    // Versammlung ohne Wiederholung liefern
    const origFetch = globalThis.fetch
    ;(globalThis as Record<string, unknown>).fetch = async (i: unknown, init?: { method?: string }) => {
      if (String(i).includes('congregations')) {
        return jsonRes([
          { id: CONG, mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00', reminder_first: 7, reminder_last: 1, reminder_repeat: false },
        ])
      }
      return fakeFetch(i, init)
    }
    const r = (await (await handler(request())).json()) as Result
    ;(globalThis as Record<string, unknown>).fetch = origFetch
    expect(r.preview).toEqual([])
  })

  /*
   * **„Letzte Erinnerung" heißt letzte.**
   *
   * Geprüft wurde nur `days < first`, und damit deckte die Wiederholung auch
   * die Tage **nach** der letzten Erinnerung ab: Bei `7 · 1 · wiederholen` ging
   * am Tag der Zusammenkunft selbst (Tag 0 < 7) noch eine hinaus. Wer „1 Tag
   * vorher" einstellt, hat sich ausdrücklich gegen den Tag selbst entschieden —
   * dafür gibt es den eigenen Wert `last = 0`. Die Einstellung blieb also
   * folgenlos, ohne dass irgendwo etwas fehlschlug: Die Erinnerung kam ja an.
   *
   * Der Tag der Zusammenkunft ist der Fall, an dem es zählt: Wer am Morgen eine
   * Erinnerung für den Abend bekommt, kann nichts mehr ändern — genau deshalb
   * kann man diesen Tag abwählen.
   */
  describe('die Wiederholung deckt die Tage dazwischen ab — nicht die danach', () => {
    // mid liegt am Di 8.9.: der 8.9. ist Tag 0, der 7.9. Tag 1 (= last).
    const AM_TAG = '2026-09-08T09:00:00Z'

    it('am Tag der Zusammenkunft schweigt sie (last = 1)', async () => {
      vi.setSystemTime(new Date(AM_TAG))
      expect((await run()).preview).toEqual([])
    })

    it('mit „am Tag" (last = 0) kommt sie sehr wohl — die Einstellung wirkt', async () => {
      // Gegenprobe, damit der Test nicht bloß eine stumme Function prüft.
      reminders = { first: 7, last: 0, repeat: true }
      vi.setSystemTime(new Date(AM_TAG))
      expect(previewFor(await run(), U_MAX)).toBeDefined()
    })

    it('dazwischen kommt sie weiterhin', async () => {
      vi.setSystemTime(new Date('2026-09-04T09:00:00Z')) // mid in 4 Tagen
      expect(previewFor(await run(), U_MAX)).toBeDefined()
    })

    it('vor der ersten Erinnerung bleibt es still', async () => {
      vi.setSystemTime(new Date('2026-08-31T09:00:00Z')) // mid in 8 Tagen (> first)
      expect((await run()).preview).toEqual([])
    })

    it('an den beiden Haupttagen selbst kommt sie immer', async () => {
      for (const tag of ['2026-09-01T09:00:00Z', '2026-09-07T09:00:00Z']) {
        vi.setSystemTime(new Date(tag)) // 7 bzw. 1 Tag vorher
        expect(previewFor(await run(), U_MAX), tag).toBeDefined()
      }
    })
  })

  it('die Sperre hält auch neben tausend Einträgen anderer Versammlungen (16.10.2026)', async () => {
    // Bis dahin kam der ganze Tag aller Versammlungen in einer Abfrage — an
    // der Zeilengrenze fehlte Max' Eintrag, und er wurde noch einmal erinnert.
    const fremd = { user_id: 'user-fremd', kind: 'self', congregation_id: 'cong-fremd' }
    reminderLog = [...Array.from({ length: MAX_ROWS }, () => fremd), { user_id: U_MAX, kind: 'self' }]
    expect(previewFor(await run(), U_MAX)).toBeUndefined()
  })

  it('heute schon erinnert → übersprungen, kein zweiter Versand', async () => {
    reminderLog = [
      { user_id: U_MAX, kind: 'self' },
      { user_id: U_NINA, kind: 'self' },
      { user_id: U_PLANER, kind: 'planner' },
    ]
    const r = await live()
    expect(r.pushes).toBe(0)
    expect(sentPush).toEqual([])
    expect((r.skipped ?? 0)).toBeGreaterThan(0)
  })
})

/*
 * Bis zum 16.10.2026 stand der ganze Lauf in einem `try`: Scheiterte eine
 * Abfrage irgendeiner Versammlung, ging für **keine** etwas hinaus — der Cron
 * läuft einmal am Tag und wiederholt nicht.
 */
describe('send-reminders: eine Versammlung scheitert', () => {
  it('die übrigen werden trotzdem erinnert — und die Antwort sagt es mit 500', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      kaputteVersammlung = true
      const res = await (await loadFn({ SEND_PUSH: 'true', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }))(request())
      const r = (await res.json()) as Result & { fehlerVersammlungen?: number }
      expect(res.status).toBe(500)
      expect(r.fehlerVersammlungen).toBe(1)
      expect(r.pushes).toBeGreaterThan(0)
      expect(writesTo('notifications').length).toBeGreaterThan(0)
      expect(err).toHaveBeenCalledWith(`send-reminders (Versammlung ${KAPUTT}):`, expect.stringContaining('503'))
    } finally {
      err.mockRestore()
    }
  })

  it('ohne Ausfall ist die Antwort wie gewohnt', async () => {
    const res = await (await loadFn())(request())
    expect(res.status).toBe(200)
    expect(((await res.json()) as { fehlerVersammlungen?: number }).fehlerVersammlungen).toBe(0)
  })
})

describe('send-reminders: Planer-Meldung nur für nicht Erreichbare', () => {
  it('nennt Konto-ohne-Abo und Person-ohne-Konto, nicht die Erreichbaren', async () => {
    const r = await run()
    const planer = previewFor(r, U_PLANER)
    expect(planer?.title).toBe('Unbestätigte Zuteilungen (nicht erreichbar)')
    expect(planer?.body).toContain('Nina Nolink') // Konto, aber kein Push-Abo
    expect(planer?.body).toContain('Otto Ohnekonto') // gar kein Konto
    expect(planer?.body).not.toContain('Max Mustermann') // erreichbar
    expect(planer?.body).not.toContain('[object Object]') // Slot-Objekt sauber gelesen
  })

  it('sind alle erreichbar, gibt es keine Planer-Meldung', async () => {
    subs = [
      ...SUBS,
      { id: 's2', user_id: U_NINA, endpoint: 'https://push.test/nina', p256dh: 'k', auth: 'a' },
    ]
    // „Otto Ohnekonto" aus dem Programm nehmen → niemand mehr unerreichbar
    const week = weeks[0]!.data as { mid: { sections: { items: { names?: { name: string }[] }[] }[] } }
    week.mid.sections[0]!.items[4]!.names = [{ name: '' }]
    const r = await run()
    expect(previewFor(r, U_PLANER)).toBeUndefined()
  })

  it('wem der Planer schon persönlich Bescheid gegeben hat, der fehlt in ihr (14.10.2026)', async () => {
    // Der Haken „weiß Bescheid" zählt wie eine Zusage (T121, Entscheidung A).
    bescheidGegeben = [{ task_key: `${WEEK_START}|mid|part|gespraech|0`, name: 'Otto Ohnekonto' }]
    const planer = previewFor(await run(), U_PLANER)
    expect(planer?.body).toContain('Nina Nolink')
    expect(planer?.body).not.toContain('Otto Ohnekonto')
  })

  it('ein Haken an einem anderen Platz desselben Namens zählt nicht', async () => {
    bescheidGegeben = [{ task_key: `${WEEK_START}|mid|part|bibel|0`, name: 'Otto Ohnekonto' }]
    expect(previewFor(await run(), U_PLANER)?.body).toContain('Otto Ohnekonto')
  })

  it('gemeldet, aber nicht abgehakt, zählt nicht', async () => {
    bescheidGegeben = [{ task_key: `${WEEK_START}|mid|part|gespraech|0`, name: 'Otto Ohnekonto', persoenlich_at: null }]
    expect(previewFor(await run(), U_PLANER)?.body).toContain('Otto Ohnekonto')
  })

  it('der Haken zählt auch hinter tausend älteren (16.10.2026)', async () => {
    // Bis dahin kamen alle Haken der Versammlung, und an der Zeilengrenze
    // fehlten die späteren still — Otto stand wieder als „nicht erreichbar" da.
    const alt = { task_key: '2025-01-06|mid|part|gespraech|0', name: 'Otto Ohnekonto' }
    bescheidGegeben = [...Array.from({ length: MAX_ROWS }, () => alt), { task_key: `${WEEK_START}|mid|part|gespraech|0`, name: 'Otto Ohnekonto' }]
    expect(previewFor(await run(), U_PLANER)?.body).not.toContain('Otto Ohnekonto')
  })

  it('ist das Tagebuch nicht lesbar, fällt die Versammlung heute aus — woran erinnert werden darf, steht dort', async () => {
    fehlendeTabellen = new Set(['assignment_log'])
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    const handler = await loadFn()
    const res = await handler(request())
    const r = (await res.json()) as Result & { fehlerVersammlungen?: number }
    expect(res.status).toBe(500)
    expect(r.fehlerVersammlungen).toBe(1)
    expect(r.preview).toEqual([])
    fehler.mockRestore()
  })

  it('auch ein Planer bekommt sie — wer zuteilt, spricht die Unerreichbaren an (4.10.2026)', async () => {
    members = [...MEMBERS, { user_id: 'user-zuteiler', person_id: 'p-zut', admin: false, zuteiler: true }]
    subs = [...SUBS, { id: 's9', user_id: 'user-zuteiler', endpoint: 'https://push.test/zut', p256dh: 'k', auth: 'a' }]
    const r = await run()
    expect(previewFor(r, 'user-zuteiler')?.title).toBe('Unbestätigte Zuteilungen (nicht erreichbar)')
  })

  it('nur am letzten Erinnerungstag, nicht an Wiederholungstagen', async () => {
    vi.setSystemTime(new Date('2026-09-04T09:00:00Z')) // mid in 4 Tagen (repeat)
    const r = await run()
    expect(previewFor(r, U_PLANER)).toBeUndefined()
  })
})

describe('send-reminders: erinnert wird nur an Gemeldetes', () => {
  /*
   * Wer von einem Platz nichts erfahren hat — „Plan senden" lief noch nicht,
   * oder der Planer hat ihn danach neu besetzt —, soll ihn auch nicht
   * bestätigen müssen. Maßgeblich ist das Versand-Tagebuch: Platz **und**
   * Person, wie „Plan senden" sie eingetragen hat — die Id, wo eine dasteht.
   */
  const gemeldet = (task_key: string, name: string) => ({ task_key, name, persoenlich_at: null })
  beforeEach(() => {
    allesGemeldet = false
  })

  it('nichts gemeldet: keine Erinnerung, auch keine Meldung an die Planer', async () => {
    const r = await run()
    expect(r.preview).toEqual([])
  })

  it('erinnert an den gemeldeten Platz — und nur an ihn', async () => {
    bescheidGegeben = [gemeldet(`${WEEK_START}|mid|part|schatz|0`, 'Max Mustermann')]
    const body = previewFor(await run(), U_MAX)?.body ?? ''
    expect(body).toContain('Schatzgraben')
    // Sein Mikrofon-Platz steht nicht im Tagebuch.
    expect(body).not.toContain('Mikrofon')
  })

  it('nach dem Senden neu besetzt: gemeldet war der Vorgänger — erinnert wird niemand', async () => {
    bescheidGegeben = [gemeldet(`${WEEK_START}|mid|part|schatz|0`, 'Anna Vorher')]
    expect(previewFor(await run(), U_MAX)).toBeUndefined()
  })

  it('die Planer-Meldung „nicht erreichbar" nennt nur Gemeldetes', async () => {
    bescheidGegeben = [gemeldet(`${WEEK_START}|mid|part|bibel|0`, 'Nina Nolink')]
    const planer = previewFor(await run(), U_PLANER)?.body ?? ''
    expect(planer).toContain('Nina Nolink')
    expect(planer).not.toContain('Otto Ohnekonto')
  })

  it('ebenso die Treffpunkte', async () => {
    weeks = []
    const leiter = { id: 'i1', grp: '', wd: 3, time: '14:00', place: 'Saal', leader: 'Max Mustermann', lpid: 'p-max' }
    fsWeeks = [{ start: WEEK_START, data: [leiter] }]
    expect(previewFor(await run(), U_MAX)).toBeUndefined()
    bescheidGegeben = [gemeldet(`fs|${WEEK_START}|i1`, 'Max Mustermann')]
    expect(previewFor(await run(), U_MAX)?.body).toContain('Treffpunkt-Leiter')
  })

  describe('trägt der Platz eine Id, entscheidet sie', () => {
    const SCHATZ = `${WEEK_START}|mid|part|schatz|0`
    /** Die Woche mit nur dem einen Platz — er gehört `wer`. */
    const nurSchatz = (wer: { name: string; pid: string }) => [
      { start: WEEK_START, data: { mid: { date: '', helpers: {}, sections: [{ items: [{ iid: 'schatz', title: 'Schatzgraben', names: [wer] }] }] } } },
    ]

    /*
     * Im Platz steht der neue Name, im Tagebuch der, unter dem gemeldet wurde.
     * Über den Namen allein gälte er als nie gemeldet, und die Erinnerungen
     * blieben bis zum nächsten „Plan senden" aus.
     */
    it('nach dem Senden umbenannt: gemeldet war dieselbe Person — sie wird erinnert', async () => {
      persons = [{ id: 'p-max', fn: 'Max', ln: 'Neumann' }, ...PERSONS.slice(1)]
      weeks = nurSchatz({ name: 'Max Neumann', pid: 'p-max' })
      bescheidGegeben = [{ ...gemeldet(SCHATZ, 'Max Mustermann'), person_id: 'p-max' }]
      expect(previewFor(await run(), U_MAX)?.body).toContain('Schatzgraben')
    })

    it('… ebenso für die Planer-Meldung: Gemeldet nennt sie die Person, abgehakt nicht', async () => {
      persons = [{ id: 'p-nina', fn: 'Nina', ln: 'Neu' }, ...PERSONS.filter((p) => p.id !== 'p-nina')]
      weeks = nurSchatz({ name: 'Nina Neu', pid: 'p-nina' })
      bescheidGegeben = [{ task_key: SCHATZ, name: 'Nina Nolink', person_id: 'p-nina', persoenlich_at: null }]
      expect(previewFor(await run(), U_PLANER)?.body).toContain('Nina Neu')
      bescheidGegeben = [{ task_key: SCHATZ, name: 'Nina Nolink', person_id: 'p-nina' }]
      expect(previewFor(await run(), U_PLANER)).toBeUndefined()
    })

    it('Gegenprobe: gemeldet war ein anderer, auch unter demselben Namen — erinnert wird niemand', async () => {
      weeks = nurSchatz({ name: 'Max Mustermann', pid: 'p-max' })
      bescheidGegeben = [{ ...gemeldet(SCHATZ, 'Max Mustermann'), person_id: 'p-vorher' }]
      expect(previewFor(await run(), U_MAX)).toBeUndefined()
    })

    it('eine Zeile ohne Id gilt über den Namen', async () => {
      weeks = nurSchatz({ name: 'Max Mustermann', pid: 'p-max' })
      bescheidGegeben = [{ ...gemeldet(SCHATZ, 'Max Mustermann'), person_id: null }]
      expect(previewFor(await run(), U_MAX)?.body).toContain('Schatzgraben')
    })
  })
})

describe('send-reminders: was er schreibt, gelingt je Versammlung für sich', () => {
  it('ein Eintrag ins Versand-Tagebuch, der schon steht, verwirft die übrigen nicht', async () => {
    await live()
    const log = writes.filter((w) => w.path.startsWith('reminder_log'))
    expect(log.length).toBeGreaterThan(0)
    expect(log.every((w) => w.prefer?.includes('resolution=ignore-duplicates'))).toBe(true)
    // Ohne Konfliktziel nähme PostgREST den Primärschlüssel und verwürfe alles.
    expect(log.every((w) => w.path.includes('on_conflict=user_id,kind,sent_on'))).toBe(true)
  })

  it('Glocken und Tagebuch gehen je Versammlung hinaus — eine abgewiesene Zeile nimmt der anderen nichts', async () => {
    zweiteVersammlung = true
    await live()
    for (const tabelle of ['notifications', 'reminder_log']) {
      const stapel = writes
        .filter((w) => w.method === 'POST' && w.path.startsWith(tabelle))
        .map((w) => w.body as { congregation_id: string }[])
      expect(stapel, tabelle).toHaveLength(2)
      expect(stapel.map((zeilen) => new Set(zeilen.map((z) => z.congregation_id)).size), tabelle).toEqual([1, 1])
    }
  })
})

describe('send-reminders: Hilfsdienste erinnern (Slot-Objekte)', () => {
  // Regressionsschutz: helpers sind { name, pid }-Objekte, wurden aber als
  // Strings gelesen — dadurch bekam niemand je eine Hilfsdienst-Erinnerung und
  // der Planer sah "[object Object]".
  it('besetzter Platz erzeugt eine persönliche Erinnerung', async () => {
    const r = await run()
    expect(previewFor(r, U_MAX)?.body).toContain('Mikrofone')
  })

  it('ein Punkt ohne Kennung erinnert gar nicht — statt endlos', async () => {
    /*
      `PartItem.iid` ist Pflichtfeld, aber hier kommt rohes JSON aus der
      Datenbank: Ein Skript (`.mjs`, ungetypt) oder eine von Hand geschriebene
      Zeile kann einen Punkt ohne Kennung enthalten. Ohne den Griff hieße der
      Schlüssel `<woche>|mid|part|undefined|0` — die Bestätigung des
      Eingeteilten stünde unter einem anderen, und er bekäme dieselbe
      Erinnerung Tag für Tag. Eine fehlende Erinnerung merkt der Planer, eine
      endlose merkt niemand.
    */
    const week = weeks[0]!.data as { mid: { sections: { items: Record<string, unknown>[] }[] } }
    const punkt = week.mid.sections[0]!.items.find((i) => i.iid === 'schatz')!
    delete punkt.iid
    const r = await run()
    const alle = (r.preview ?? []).map((p) => p.body).join(' | ')
    expect(alle).not.toContain('Schatzgraben')
    expect(alle).not.toContain('undefined')
  })

  it('unbesetzter Platz erzeugt nichts', async () => {
    const all = (await run()).preview?.map((p) => p.body).join(' | ') ?? ''
    // Position 1 der Mikrofone ist { name: '' } → nur EIN Mikrofone-Eintrag
    expect(all.match(/Mikrofone/g)).toHaveLength(1)
  })

})

/*
 * **Zwei Hilfsdienste am selben Abend stehen alphabetisch** — in der Sprache
 * des Geräts, wie jede Liste der App. Angelegt sind sie umgekehrt, die
 * Schlüssel ebenso: Weder die Folge des Anlegens noch die der Schlüssel ergäbe
 * die richtige. Max ist erreichbar (persönliche Erinnerung), Nina nicht (sie
 * steht in der Meldung an die Planer).
 */
describe('send-reminders: mehrere Hilfsdienste eines Abends stehen alphabetisch', () => {
  const abo = (id: string, lang: string) => ({ id, user_id: U_MAX, endpoint: `https://push.test/${id}`, p256dh: 'k', auth: 'a', lang })

  beforeEach(() => {
    dienste = [
      { key: 'a', name: 'Ton / Video', count: 2, groups: false },
      { key: 'b', name: 'Mikrofone', count: 2, groups: false },
    ]
    weeks = [{
      start: WEEK_START,
      data: {
        mid: {
          date: 'Dienstag, 8. September · 19:00 · Königreichssaal',
          sections: [],
          helpers: {
            a: [{ name: 'Max Mustermann' }, { name: 'Nina Nolink' }],
            b: [{ name: 'Max Mustermann' }, { name: 'Nina Nolink' }],
          },
        },
      },
    }]
    subs = [abo('s-de', 'de'), abo('s-en', 'en')]
  })

  /** Steht jedes Wort im Text, und in dieser Reihenfolge? */
  const inFolge = (text: string | undefined, ...woerter: string[]): boolean => {
    const stellen = woerter.map((w) => text?.indexOf(w) ?? -1)
    return stellen.every((s, i) => s >= 0 && (i === 0 || s > stellen[i - 1]!))
  }

  it('im Push je Sprache nach dem Namen in dieser Sprache', async () => {
    const max = (await run()).preview?.filter((p) => p.userId === U_MAX) ?? []
    expect(max.map((p) => p.title).sort()).toEqual([pushTexte('de').erinnerung, pushTexte('en').erinnerung].sort())
    const rumpf = (lang: 'de' | 'en') => max.find((p) => p.title === pushTexte(lang).erinnerung)?.body
    expect(inFolge(rumpf('de'), 'Mikrofone', 'Ton / Video')).toBe(true)
    expect(inFolge(rumpf('en'), 'Audio / video', 'Microphones')).toBe(true)
  })

  it('in der Glocke und in der Meldung an die Planer ebenso', async () => {
    await live()
    const glocke = (wer: string) =>
      writesTo('notifications').flatMap((w) => w.body as { user_id: string; body: string }[]).find((z) => z.user_id === wer)?.body
    expect(inFolge(glocke(U_MAX), 'Mikrofone', 'Ton / Video')).toBe(true)
    // Nina erreicht nichts: Ihre beiden Dienste stehen bei den Planern.
    expect(inFolge(glocke(U_PLANER), 'Mikrofone', 'Ton / Video')).toBe(true)
  })
})

describe('send-reminders: abweichender Termin (Gedächtnismahl)', () => {
  // Eine Gedächtnismahl-Woche trägt ihren echten Termin im date-Feld. Der
  // Versand rechnete stattdessen mit dem Rhythmus aus den Einstellungen und
  // erinnerte deshalb an einem anderen Tag als Anzeige und Zeitleiste.
  // Verlegt wird über die Abweichung der Woche (T30) — bis zum 18.9.2026 stand
  // der Termin als Text im `date`-Feld und wurde von dort zurückgelesen.
  const aufSamstag = () => {
    const w = weeks[0]!.data as { dev?: Record<string, { wd: number; time: string }> }
    w.dev = { mid: { wd: 6, time: '19:30' } }
  }

  // Unterschieden wird an der Glocke: die gibt es nur an den Haupttagen
  // (first/last), dazwischen läuft nur die Wiederholung per Push. Damit lässt
  // sich zeigen, WELCHEN Tag der Versand für die Zusammenkunft hält.
  it('Haupttag ist der Tag vor dem eigenen Termin (Freitag)', async () => {
    aufSamstag()
    vi.setSystemTime(new Date('2026-09-11T09:00:00Z')) // last = 1 → Freitag
    expect((await live()).notifications).toBeGreaterThan(0)
  })

  it('der Tag vor dem regulären Dienstag ist es nicht mehr', async () => {
    aufSamstag()
    vi.setSystemTime(new Date('2026-09-07T09:00:00Z')) // wäre „Dienstag minus 1"
    expect((await live()).notifications).toBe(0) // nur Wiederholung
  })

  it('Gegenprobe ohne eigenen Termin: dann gilt wieder der Dienstag', async () => {
    vi.setSystemTime(new Date('2026-09-07T09:00:00Z'))
    expect((await live()).notifications).toBeGreaterThan(0)
  })

  it('die Erinnerung nennt Abend, Uhrzeit und Ort — die der anderen Zusammenkunft bleibt ohne Ort (T243)', async () => {
    const abend = (name: string) => ({
      sections: [{ label: 'GEDÄCHTNISMAHL', items: [{ iid: 'brot', title: 'Gebet für das Brot', names: [{ name }] }] }],
      helpers: {},
    })
    weeks = [{ start: WEEK_START, data: { we: abend('Max Mustermann'), dev: { we: { wd: 6, time: '19:30' } }, anlass: { art: 'mem', ort: 'Stadthalle' } } }]
    vi.setSystemTime(new Date('2026-09-11T09:00:00Z'))
    expect(previewFor(await run(), U_MAX)?.body).toBe('Samstag, 12. September · 19:30 · Stadthalle: Gedächtnismahl · Gebet für das Brot')
    // Gegenprobe: Der Ort gehört dem Abend, nicht der Woche.
    weeks = [{ start: WEEK_START, data: { mid: midMitRollen(), we: abend('Nina Nolink'), anlass: { art: 'mem', ort: 'Stadthalle' } } }]
    vi.setSystemTime(new Date('2026-09-07T09:00:00Z'))
    expect(previewFor(await run(), U_MAX)?.body).not.toContain('Stadthalle')
  })
})

describe('send-reminders: die Regelzeit wechselt zu einem Montag (13.11.2026)', () => {
  // Die Versammlung trifft sich ab einer Woche an einem anderen Tag
  // (`congregations.zeiten_ab`). Erinnert wird am Tag vor der Zusammenkunft —
  // also vor dem Tag, der **in dieser Woche** gilt. Unterschieden wird wie beim
  // Gedächtnismahl an der Glocke: Die gibt es nur an den Haupttagen.
  const MONTAG = '2026-09-07T09:00:00Z' // der Tag vor dem bisherigen Dienstag
  const FREITAG = '2026-09-11T09:00:00Z' // der Tag vor dem neuen Samstag

  it('ab dieser Woche am Samstag: Haupttag ist der Freitag, nicht mehr der Montag', async () => {
    zeitenAb = [{ ab: WEEK_START, tab: 'mid', wd: 6, time: '19:30' }]
    vi.setSystemTime(new Date(FREITAG))
    expect((await live()).notifications).toBeGreaterThan(0)
    writes = []
    vi.setSystemTime(new Date(MONTAG))
    expect((await live()).notifications).toBe(0)
  })

  it('der Text nennt den neuen Termin', async () => {
    zeitenAb = [{ ab: WEEK_START, tab: 'mid', wd: 6, time: '19:30' }]
    vi.setSystemTime(new Date(FREITAG))
    expect(previewFor(await run(), U_MAX)?.body).toContain('Samstag, 12. September · 19:30')
  })

  it('Gegenprobe: Ein Wechsel erst ab der nächsten Woche lässt diese beim Dienstag', async () => {
    zeitenAb = [{ ab: '2026-09-14', tab: 'mid', wd: 6, time: '19:30' }]
    vi.setSystemTime(new Date(MONTAG))
    expect((await live()).notifications).toBeGreaterThan(0)
    writes = []
    vi.setSystemTime(new Date(FREITAG))
    expect((await live()).notifications).toBe(0)
  })

  it('Gegenprobe: Der Wechsel der anderen Zusammenkunft verschiebt diese nicht', async () => {
    zeitenAb = [{ ab: WEEK_START, tab: 'we', wd: 6, time: '19:30' }]
    vi.setSystemTime(new Date(MONTAG))
    expect((await live()).notifications).toBeGreaterThan(0)
  })
})

/*
 * Ausgefallene Zusammenkunft (T30). Die Regel selbst (`istAusgefallenFuer`)
 * war geprüft, ihre **Anwendung** hier nicht: Die Mutationsprobe konnte
 * `if (istAusgefallenFuer(...)) continue` ersatzlos streichen, ohne dass ein
 * einziger Test rot wurde. Es ist derselbe Zuschnitt wie bei den vier
 * Platzsorten — die zentrale Regel steht, der Aufrufer ist vergessen.
 *
 * Wirkung im Betrieb: Erinnerungen an einen Abend, an dem niemand kommt, und
 * die Planer-Meldung „nicht erreichbar" gleich hinterher.
 */
describe('send-reminders: die ausgefallene Zusammenkunft erinnert nicht (T30)', () => {
  /** Woche mit beiden Zusammenkünften; `mid` fällt aus, `we` findet statt. */
  const midFaelltAus = (): void => {
    weeks = [
      {
        start: WEEK_START,
        data: {
          mid: midMeeting(),
          we: {
            date: 'Sonntag, 13. September · 10:00 · Königreichssaal',
            sections: [{ items: [{ iid: 'vortrag', title: 'Öffentlicher Vortrag', names: [{ name: 'Max Mustermann' }] }] }],
            helpers: {},
          },
          dev: { mid: { cancelled: true, reason: 'Kongress in Nürnberg' } },
        },
      },
    ]
  }

  it('kein Wort über die ausgefallene Zusammenkunft', async () => {
    midFaelltAus()
    const texte = ((await run()).preview ?? []).map((p) => p.body).join(' | ')
    expect(texte).not.toContain('Dienstag')
  })

  it('die andere Zusammenkunft derselben Woche bleibt unberührt', async () => {
    // Sonst hätte man den Ausfall auch dadurch „bestanden", dass die ganze
    // Woche stumm bleibt — und das wäre der umgekehrte Fehler.
    midFaelltAus()
    const texte = ((await run()).preview ?? []).map((p) => p.body).join(' | ')
    expect(texte).toContain('Sonntag')
  })

  it('niemand wird den Planern als „nicht erreichbar" gemeldet', async () => {
    // Nina (Konto ohne Abo) und Otto (ohne Konto) stehen nur in der
    // ausgefallenen Zusammenkunft. Ohne die Regel bekämen die Planer am
    // letzten Erinnerungstag eine Liste zum persönlichen Nachfassen — für
    // einen Abend, den es nicht gibt.
    midFaelltAus()
    const anPlaner = ((await run()).preview ?? []).filter((p) => p.userId === U_PLANER)
    expect(anPlaner).toEqual([])
  })

  it('Gegenprobe: ohne Ausfall wird für dieselbe Woche erinnert', async () => {
    midFaelltAus()
    const w = weeks[0]!.data as { dev?: unknown }
    delete w.dev
    const texte = ((await run()).preview ?? []).map((p) => p.body).join(' | ')
    expect(texte).toContain('Dienstag')
  })
})

describe('send-reminders: Termin statt Wochenspanne im Text', () => {
  it('rechnet den Tag, wenn die Woche nur ihre Spanne trägt', async () => {
    // Importierte Wochen tragen im date-Feld die Überschrift der jw.org-Seite:
    // „7.–13. September" — weder Jahr noch Wochentag noch Uhrzeit. Genau das
    // stand vorher in der Erinnerung.
    const w = weeks[0]!.data as { mid: { date: string } }
    w.mid.date = '7.–13. September'
    const r = await run()
    expect(previewFor(r, U_MAX)?.body).toContain('Dienstag, 8. September · 19:00')
    expect(previewFor(r, U_MAX)?.body).not.toContain('7.–13.')
  })

  it('eine verlegte Zusammenkunft nennt den verlegten Termin', async () => {
    // Der Termin stand bis zum 18.9.2026 als Text im `date`-Feld und wurde von
    // dort zurückgelesen; jetzt sagt ihn die Abweichung der Woche (T30).
    const w = weeks[0]!.data as { dev?: Record<string, { wd: number; time: string }> }
    w.dev = { mid: { wd: 6, time: '19:30' } }
    vi.setSystemTime(new Date('2026-09-11T09:00:00Z'))
    expect(previewFor(await run(), U_MAX)?.body).toContain('Samstag, 12. September · 19:30')
  })
})

describe('send-reminders: Scharfbetrieb als Gegenprobe', () => {
  it('sendet, schreibt Glocke und Versand-Tagebuch, Deep-Links gesetzt', async () => {
    const r = await live()
    expect(r.dryRun).toBe(false)
    expect(sentPush.length).toBeGreaterThan(0)
    // Nur Max hat ein Abo → nur an ihn geht ein echter Push.
    expect(sentPush.every((p) => p.endpoint === 'https://push.test/max')).toBe(true)
    expect(JSON.parse(sentPush[0]!.payload).url).toBe('https://app.test/#go=aufgaben')

    const notifs = writesTo('notifications').find((w) => w.method === 'POST')?.body as {
      user_id: string
      type: string
    }[]
    expect(notifs.some((n) => n.user_id === U_MAX && n.type === 'erinnerung')).toBe(true)
    expect(writesTo('reminder_log')[0]?.body).toBeDefined()
    // Wartung: alte Mitteilungen werden im selben Lauf gelöscht
    expect(writesTo('notifications').some((w) => w.method === 'DELETE')).toBe(true)
  })

  it('Glocke nur an Haupttagen — an Wiederholungstagen nur Push', async () => {
    vi.setSystemTime(new Date('2026-09-04T09:00:00Z')) // mid in 4 Tagen → repeat
    const r = await live()
    expect(r.pushes).toBeGreaterThan(0)
    expect(r.notifications).toBe(0)
  })
})

/*
 * **Die Zahl am App-Symbol** (T184): Die Erinnerung bringt mit, wie viele
 * Zuteilungen der Empfänger noch beantworten muss — so bleibt die Zahl auch
 * bei geschlossener App auf dem Stand.
 */
describe('send-reminders: die Zahl am App-Symbol (T184)', () => {
  const zahl = () => (JSON.parse(sentPush[0]!.payload) as { zahl?: number }).zahl

  it('Max hat Vorsitz und Leitung offen — die Erinnerung bringt 2 mit', async () => {
    weeks = [{ start: WEEK_START, data: { mid: midMitRollen() } }]
    await live()
    expect(zahl()).toBe(2)
  })

  it('Gegenprobe: Was er zugesagt hat, zählt nicht mehr', async () => {
    weeks = [{ start: WEEK_START, data: { mid: midMitRollen() } }]
    confirmations = [{ task_key: `${WEEK_START}|mid|part|eroeffnung|0`, status: 'bestätigt' }]
    await live()
    expect(zahl()).toBe(1)
  })
})

/*
 * **Trolley morgen** (T121, Phase 7): Am Vortag eines Trolley-Termins
 * erinnert die App beide — ohne Zusage, ohne Wiederholung, ohne Meldung an
 * die Planer. „Heute" ist Montag, 7. September; morgen der Dienstag.
 */
describe('send-reminders: Trolley morgen (T121)', () => {
  const termin = (patch: Partial<(typeof trolleyTermine)[number]> = {}) => ({
    trolley_id: 'tr3',
    datum: '2026-09-08',
    von: '09:00:00',
    bis: '11:00:00',
    person_id: 'p-max',
    partner_id: 'p-nina' as string | null,
    ...patch,
  })
  const TAG = 'Dienstag, 8. September · 09:00–11:00'

  beforeEach(() => {
    weeks = [] // nur die Trolleys sollen erinnern
    trolleys = [{ id: 'tr3', name: 'Trolley 3' }]
  })

  it('am Vortag erinnert sie beide — jeder liest, mit wem', async () => {
    trolleyTermine = [termin()]
    const r = await run()
    const max = previewFor(r, U_MAX)
    expect(max?.title).toBe(pushTexte('de').trolley)
    expect(max?.body).toContain('Nina Nolink')
    expect(max?.body).toContain(TAG)
    expect(max?.body).toContain('Trolley 3')
    expect(previewFor(r, U_NINA)?.body).toContain('Max Mustermann')
  })

  it('wer allein steht, liest Trolley, Tag und Zeit — ohne Namen', async () => {
    trolleyTermine = [termin({ partner_id: null })]
    const r = await run()
    expect(previewFor(r, U_MAX)?.body).toBe(makeTr('de')(`${alsFreitext('Trolley 3')} · ${TAG}`))
    expect(previewFor(r, U_NINA)).toBeUndefined()
  })

  it('nur morgen — heute und übermorgen nicht', async () => {
    trolleyTermine = [termin({ datum: '2026-09-07' }), termin({ datum: '2026-09-09' })]
    expect(previewFor(await run(), U_MAX)).toBeUndefined()
    // Gegenprobe: Der Termin selbst ist es nicht — morgen kommt sie.
    trolleyTermine = [termin()]
    expect(previewFor(await run(), U_MAX)).toBeDefined()
  })

  it('Glocke kanonisch deutsch und eine eigene Sperre je Person („trolley")', async () => {
    trolleyTermine = [termin()]
    await live()
    const glocke = writesTo('notifications')
      .filter((w) => w.method === 'POST')
      .flatMap((w) => (Array.isArray(w.body) ? w.body : [w.body])) as Record<string, unknown>[]
    expect(glocke).toEqual([
      expect.objectContaining({ user_id: U_MAX, type: 'erinnerung', title: TITEL_TROLLEY, body: `${alsFreitext('Nina Nolink')} · ${alsFreitext('Trolley 3')} · ${TAG}` }),
      expect.objectContaining({ user_id: U_NINA, title: TITEL_TROLLEY, body: `${alsFreitext('Max Mustermann')} · ${alsFreitext('Trolley 3')} · ${TAG}` }),
    ])
    const sperre = writesTo('reminder_log').flatMap((w) => (Array.isArray(w.body) ? w.body : [w.body])) as Record<string, unknown>[]
    expect(sperre).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ user_id: U_MAX, kind: 'trolley' }),
        expect.objectContaining({ user_id: U_NINA, kind: 'trolley' }),
      ]),
    )
  })

  it('heute schon an den Trolley erinnert → nicht noch einmal; die Sperre der Aufgaben zählt dafür nicht', async () => {
    trolleyTermine = [termin()]
    reminderLog = [{ user_id: U_MAX, kind: 'trolley' }]
    expect(previewFor(await run(), U_MAX)).toBeUndefined()
    reminderLog = [{ user_id: U_MAX, kind: 'self' }]
    expect(previewFor(await run(), U_MAX)?.title).toBe(pushTexte('de').trolley)
  })

  it('wer kein Konto hat, bekommt nichts — und die Planer erfahren davon nichts', async () => {
    persons = [...PERSONS, { id: 'p-otto', fn: 'Otto', ln: 'Ohnekonto' }]
    trolleyTermine = [termin({ person_id: 'p-otto', partner_id: null })]
    const r = await run()
    expect(r.preview ?? []).toEqual([])
    expect(previewFor(r, U_PLANER)).toBeUndefined()
  })

  it.each(['trolleys', 'trolley_termine'])('fehlt %s, laufen die Zusammenkünfte weiter', async (tabelle) => {
    weeks = [{ start: WEEK_START, data: { mid: midMeeting() } }]
    trolleyTermine = [termin()]
    fehlendeTabellen.add(tabelle)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const r = await run()
      expect(r.ok).toBe(true)
      const max = r.preview?.filter((p) => p.userId === U_MAX) ?? []
      expect(max.map((p) => p.body).join(' ')).toContain('Schatzgraben')
      expect(max.some((p) => p.title === pushTexte('de').trolley)).toBe(false)
      expect(log).toHaveBeenCalledWith(expect.stringContaining('trolley_termine/trolleys nicht lesbar'))
    } finally {
      log.mockRestore()
    }
  })
})

describe('send-reminders: Treffpunkte', () => {
  // Treffpunkte stehen in fs_weeks, einer zweiten Tabelle mit derselben
  // Wochen-Kennung wie weeks. Die Function las sie gar nicht: ein zugeteilter
  // Leiter bekam nie eine Erinnerung und konnte nichts bestätigen.
  const montag = (patch: Record<string, unknown> = {}) => ({
    start: WEEK_START,
    data: [
      { id: 'i1', grp: '', wd: 1, time: '14:00', place: 'Königreichssaal', leader: 'Max Mustermann', lpid: 'p-max', ...patch },
    ],
  })

  it('erinnert den Leiter am fälligen Tag — Ort im Termin, nicht in der Bezeichnung', async () => {
    // Woche beginnt Mo 07.09., wd 1 = Montag = heute → days 0 … also nicht
    // fällig (last = 1). Mittwoch (wd 3) liegt 2 Tage weg → repeat.
    //
    // **Der Ort gehört zum Termin.** Hier stand einmal
    // `Treffpunkt-Leiter · Nebenraum` bei ortlosem Termin, während der Client
    // in „Meine Aufgaben" und im Entzug den Ort in den Termin schrieb —
    // dieselbe Auskunft in zwei Reihenfolgen, je nachdem, woher die Nachricht
    // kam. Deshalb hier der **ganze** Satz und nicht nur ein `toContain`: Nur
    // so fällt eine wieder abweichende Reihenfolge auf.
    fsWeeks = [montag({ wd: 3, place: 'Nebenraum' })]
    const body = previewFor(await run(), U_MAX)?.body ?? ''
    // Die Zeile steht als letzte im Rumpf — als Ganzes geprüft, nicht als
    // Teilzeichenkette: Ein `toContain` überstünde ein angehängtes
    // „ · Nebenraum" hinter der Bezeichnung, und genau das war der Fehler.
    expect(body.endsWith('Mittwoch, 9. September · 14:00 · Nebenraum: Treffpunkt-Leiter')).toBe(
      true,
    )
    // Und der Ort steht **einmal** da, nicht zweimal.
    expect(body.split('Nebenraum')).toHaveLength(2)
  })

  it('ohne Ort bleibt der Termin sauber — kein „ · " am Ende', async () => {
    // Der Rand, an dem die zwei Fassungen einmal auseinanderliefen: Ein
    // Treffpunkt ohne Ort endete auf einem hängenden Trenner.
    fsWeeks = [montag({ wd: 3, place: '' })]
    const body = previewFor(await run(), U_MAX)?.body ?? ''
    expect(body).toContain('Mittwoch, 9. September · 14:00: Treffpunkt-Leiter')
  })

  it('rechnet mit dem Wochentag des Treffpunkts, nicht mit dem der Zusammenkunft', async () => {
    // Samstag (wd 6) ist 5 Tage weg → repeat; die Zusammenkunft am Dienstag
    // hätte einen ganz anderen Termin ergeben.
    fsWeeks = [montag({ wd: 6 })]
    expect(previewFor(await run(), U_MAX)?.body).toContain('Samstag, 12. September')
  })

  it('die Fälligkeit hängt am Tag des Treffpunkts, nicht am Zusammenkunftstag', async () => {
    // Zweite Woche (ab Mo 14.09.). Der Treffpunkt liegt auf dem Montag, also
    // genau 7 Tage weg = `first` → erste Erinnerung fällig. Rechnete die
    // Function stattdessen mit dem Dienstag der Zusammenkunft, wären es 8 Tage
    // und es käme gar nichts — der Leiter bekäme seine erste Erinnerung nie.
    weeks = [
      { start: WEEK_START, data: { mid: midMeeting() } },
      { start: '2026-09-14', data: {} },
    ]
    fsWeeks = [{ start: '2026-09-14', data: [{ id: 'i9', grp: '', wd: 1, time: '14:00', place: 'Saal', leader: 'Max Mustermann', lpid: 'p-max' }] }]
    expect(previewFor(await run(), U_MAX)?.body).toContain('Montag, 14. September')
  })

  it('eine bestätigte Leitung löst nichts aus', async () => {
    fsWeeks = [montag({ wd: 3 })]
    // Seit T66 trägt der Schlüssel vorn die Kennung der Woche, nicht ihre
    // Position — `fs|2026-09-07|i1` statt `fs|0|i1`.
    confirmations = [{ task_key: `fs|${WEEK_START}|i1`, status: 'bestätigt' }]
    expect(previewFor(await run(), U_MAX)?.body ?? '').not.toContain('Treffpunkt-Leiter')
  })

  it('ein offener Treffpunkt löst nichts aus', async () => {
    fsWeeks = [montag({ wd: 3, leader: '', lpid: undefined })]
    expect(previewFor(await run(), U_MAX)?.body ?? '').not.toContain('Treffpunkt-Leiter')
  })

  it('… und ohne Bestätigung wird weiter erinnert', async () => {
    fsWeeks = [montag({ wd: 3, id: 'i1' })]
    expect(previewFor(await run(), U_MAX)?.body ?? '').toContain('Treffpunkt-Leiter')
  })

  /*
    Der Treffpunkt braucht die Zusammenkunft nicht mehr. Bis T66 holte sich der
    Versand das Datum über die gleiche **Positionsnummer** aus `weeks` — fehlte
    dort das `start`, fiel die Erinnerung aus, obwohl mit dem Treffpunkt selbst
    alles in Ordnung war. Jetzt trägt die Zeile ihre eigene Kennung; ohne die
    gibt es nichts zu terminieren, und nur das bleibt als Bedingung.
  */
  it('ohne eigene Kennung kein Termin und keine Erinnerung', async () => {
    // Die Spalte ist `not null` — hier steht sie trotzdem leer, weil die
    // Function rohes REST-JSON liest und daran nicht zerbrechen darf.
    fsWeeks = [{ ...montag({ wd: 3 }), start: '' }]
    expect(previewFor(await run(), U_MAX)?.body ?? '').not.toContain('Treffpunkt-Leiter')
  })

  it('eine Woche ohne Zusammenkunfts-Zeile hält den Treffpunkt nicht auf', async () => {
    weeks = []
    fsWeeks = [montag({ wd: 3 })]
    expect(previewFor(await run(), U_MAX)?.body ?? '').toContain('Treffpunkt-Leiter')
  })

  it('fehlt die Tabelle ganz, laufen die Zusammenkünfte weiter', async () => {
    // Migration nicht eingespielt → REST antwortet mit Fehler. Der Lauf darf
    // deshalb nicht abbrechen, sonst bekäme die ganze Versammlung nichts.
    fehlendeTabellen.add('fs_weeks')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const r = await run()
      expect(r.ok).toBe(true)
      expect(previewFor(r, U_MAX)?.body).toContain('Schatzgraben') // Zusammenkunft erinnert weiter
      // Und die Tabelle hat wirklich gefehlt — das Protokoll sagt es.
      expect(log).toHaveBeenCalledWith(expect.stringContaining('fs_weeks nicht lesbar'))
    } finally {
      log.mockRestore()
    }
  })

  it('ordnet über die Person-Id zu, nicht über den Namen', async () => {
    // Der Leiter heißt wie jemand anderes; die Id zeigt auf Max.
    fsWeeks = [montag({ wd: 3, leader: 'Nina Nolink', lpid: 'p-max' })]
    const body = previewFor(await run(), U_MAX)?.body ?? ''
    expect(body).toContain('Treffpunkt-Leiter')
    expect(previewFor(await run(), U_NINA)?.body ?? '').not.toContain('Treffpunkt-Leiter')
  })

  it('ohne Id (Altdaten) zählt weiter der Name', async () => {
    fsWeeks = [montag({ wd: 3, leader: 'Max Mustermann', lpid: undefined })]
    expect(previewFor(await run(), U_MAX)?.body).toContain('Treffpunkt-Leiter')
  })
})

/**
 * **Was von einer Erinnerung in der Sprache des Lesers ankommt — und was nicht.**
 *
 * Eine Push-Nachricht ist fertiger Text, sobald sie das Gerät erreicht: Anders
 * als die Glocke in der App lässt sie sich beim Anzeigen nicht mehr übersetzen.
 * Der Service Worker zeigt `title` und `body` unverändert an
 * (`public/sw.js`).
 *
 * Der **Titel** wird deshalb serverseitig übersetzt, je Abo (`push_subscriptions.lang`
 * — die Sprache hängt am Gerät, nicht am Nutzer). `texte.test.ts` prüft die
 * Vollständigkeit dieser Tabelle. Was dort nicht steht: ob der Versand sie auch
 * wirklich benutzt, und was mit dem **Rumpf** geschieht.
 */
describe('send-reminders: die Sprache am Push-Abo', () => {
  const abo = (id: string, lang: string | null) => ({
    id, user_id: U_MAX, endpoint: `https://push.test/${id}`, p256dh: 'k', auth: 'a', lang,
  })

  it('der Titel steht in der Sprache des Geräts', async () => {
    subs = [abo('s-uk', 'uk')]
    const p = previewFor(await run(), U_MAX)
    expect(p?.title).toBe(pushTexte('uk').erinnerung)
    expect(p?.title).not.toBe(pushTexte('de').erinnerung)
  })

  it('zwei Geräte in zwei Sprachen bekommen zwei Nachrichten', async () => {
    // Die Sprache gehört zum Abo. Wer die App auf dem Handy ukrainisch und am
    // Tablet englisch nutzt, soll auf jedem Gerät seine Sprache lesen — ein
    // Versand je Sprache, nicht einer für den Nutzer.
    subs = [abo('s-uk', 'uk'), abo('s-en', 'en'), abo('s-uk2', 'uk')]
    const titel = (await run()).preview?.filter((p) => p.userId === U_MAX).map((p) => p.title) ?? []
    expect(titel.sort()).toEqual([pushTexte('en').erinnerung, pushTexte('uk').erinnerung].sort())
  })

  it('ein Abo ohne Sprache bekommt Deutsch', async () => {
    subs = [abo('s-alt', null)]
    expect(previewFor(await run(), U_MAX)?.title).toBe(pushTexte('de').erinnerung)
  })

  /*
    Am 15.10.2026 sind 22 App-Sprachen entfallen. Ein Abo kann eine davon noch
    tragen — dann geht die Erinnerung ganz deutsch hinaus, nicht gemischt: Bis
    dahin lieferte der Intl-Weg das Datum auf Koreanisch, die Bruchstücke auf
    Englisch, den Titel auf Deutsch.
  */
  it('ein Abo mit einer entfallenen Sprache bekommt Deutsch — Titel und Rumpf', async () => {
    subs = [abo('s-alt', 'ko')]
    const alt = previewFor(await run(), U_MAX)
    subs = [abo('s-de', 'de')]
    const deutsch = previewFor(await run(), U_MAX)
    expect(alt?.title).toBe(deutsch?.title)
    expect(alt?.body).toBe(deutsch?.body)
  })

  /**
   * **Der Rumpf spricht dieselbe Sprache wie der Titel.**
   *
   * Bis zum 28.8.2026 tat er das nicht: Der Titel wurde je Abo übersetzt, der
   * Rumpf ging kanonisch deutsch hinaus — ein koreanischer Verkündiger las
   * einen koreanischen Titel über einer deutschen Zeile (damals gemessen; seit
   * dem 15.10.2026 prüft es Ukrainisch). Grund war eine
   * Trennung, keine Absicht: Der Fragment-Übersetzer lag im Client-Bündel, und
   * die Edge-Laufzeit kommt nicht an `src/` heran.
   *
   * Er liegt jetzt in `_shared/i18n/` — **dieselbe** Datei, die der Client
   * benutzt, keine zweite Abschrift (siehe den Kopf von `translate.ts`).
   */
  it('der Rumpf kommt in der Sprache des Geräts', async () => {
    subs = [abo('s-uk', 'uk')]
    const ukrainisch = previewFor(await run(), U_MAX)
    subs = [abo('s-de', 'de')]
    const deutsch = previewFor(await run(), U_MAX)

    expect(ukrainisch?.body, 'der Rumpf ist leer — dann prüft das hier nichts').toBeTruthy()
    expect(ukrainisch?.title).not.toBe(deutsch?.title)
    expect(ukrainisch?.body).not.toBe(deutsch?.body)
    // Kein deutscher Wochentag, kein deutscher Monat mehr.
    expect(ukrainisch?.body).not.toMatch(/Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag/)
    expect(ukrainisch?.body).not.toMatch(/Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember/)
    // Die deutsche Fassung dagegen sehr wohl — sonst prüfte die Zeile darüber
    // nur, dass irgendetwas anders ist.
    expect(deutsch?.body).toMatch(/^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), /)
  })

  it('die Uhrzeit und die Struktur bleiben, wie sie sind', async () => {
    // Übersetzt werden Wochentag, Monat und die Rollen — nicht die Uhrzeit und
    // nicht die Trennzeichen. Sonst stünde in der Erinnerung eine andere Zeit
    // als in der App.
    subs = [abo('s-uk', 'uk')]
    const p = previewFor(await run(), U_MAX)
    expect(p?.body).toContain('19:00')
    expect(p?.body).toContain(': ')
  })

  it('jedes Stück des Rumpfs wird übersetzt, keins bleibt deutsch hängen', async () => {
    /*
      Der Rumpf entsteht aus zwei **Hälften** je Zeile: Termin und Bezeichnung.
      Zusammengefügt ließe er sich gar nicht übersetzen — der Zerleger trennt an
      „ · ", und „…19:00: Bibellesung" wäre dann ein einziges, unbekanntes
      Stück. Genau das prüft diese Zeile: Kommt jemand auf die Idee, erst zu
      verbinden und dann zu übersetzen, bleibt der mittlere Teil deutsch.
    */
    subs = [abo('s-uk', 'uk')]
    const p = previewFor(await run(), U_MAX)
    const teile = (p?.body ?? '').split(' · ')
    expect(teile.length, 'nur ein Stück — dann prüft das hier nichts').toBeGreaterThan(1)
    for (const teil of teile) {
      expect(teil, `„${teil}" blieb deutsch`).not.toMatch(
        /Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag/,
      )
    }
  })

  it('auch der Buchname einer Schriftstelle', async () => {
    /*
      Die Bibellesung heißt „Bibellesung · Jer 38:1-13" — eine Schriftstelle im
      Titel. Ihre Buchnamen liegen in einem eigenen Modul, das der Client erst
      bei Bedarf nachlädt; hier gibt es kein „bei Bedarf", die Erinnerung
      entsteht in einem Zug. Ohne das Nachladen bliebe ausgerechnet der
      Buchname als einziges Stück deutsch stehen.

      Kapitel und Verse bleiben unangetastet — ein verschobener Vers wäre
      schlimmer als ein deutscher Buchname.
    */
    weeks = [{ start: WEEK_START, data: { mid: midMitSchriftstelle() } }]
    subs = [abo('s-uk', 'uk')]
    const body = previewFor(await run(), U_MAX)?.body ?? ''
    expect(body, `Rumpf: ${body}`).not.toContain('Jer ')
    expect(body).toContain('38:1-13')
  })

  it('zwei Geräte in zwei Sprachen bekommen zwei verschiedene Rümpfe', async () => {
    subs = [abo('s-uk', 'uk'), abo('s-ar', 'ar')]
    const rumpfe = (await run()).preview?.filter((p) => p.userId === U_MAX).map((p) => p.body) ?? []
    expect(rumpfe).toHaveLength(2)
    expect(rumpfe[0]).not.toBe(rumpfe[1])
  })

  it('die Glocke bleibt kanonisch deutsch — sie wird beim Anzeigen übersetzt', async () => {
    /*
      Die andere Hälfte derselben Regel, und sie darf sich **nicht** ändern:
      Eine Mitteilung steht kanonisch deutsch in der Datenbank; welche Sprache
      der Leser eingestellt hat, entscheidet sich erst beim Anzeigen
      (`tu` in `NotificationsPanel`). Wer sie hier mitübersetzte, legte die
      Sprache eines *Geräts* auf einen Datensatz fest, den alle Geräte lesen.
    */
    subs = [abo('s-uk', 'uk')]
    await live()
    const notifs = writesTo('notifications')
      .filter((w) => w.method === 'POST')
      .flatMap((w) => (w.body as { body?: string }[]).map((n) => n.body ?? ''))
    expect(notifs.length).toBeGreaterThan(0)
    expect(notifs.join(' ')).toMatch(/^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), /)
  })
})

/**
 * **Die Glocke wird beim Anzeigen übersetzt — also muss sie übersetzbar sein.**
 *
 * Anders als der Push steht eine Mitteilung kanonisch deutsch in der Datenbank
 * und geht erst in der App durch `tu` (`NotificationsPanel`). Das ist der
 * bessere Weg — er kommt ohne serverseitige Wörterbücher aus —, aber er hat
 * eine Bedingung: **Jedes Stück, das der Versand schreibt, muss im
 * Fragment-Wörterbuch stehen.** Sonst steht es in jeder anderen Sprache deutsch da, ohne
 * dass irgendwo ein Fehler entsteht.
 *
 * Genau so blieb „vor 3 Std." monatelang unübersetzt: Im Wörterbuch stand
 * ausgerechnet „vor 2 Std." — weil diese eine Zeichenkette in den Testdaten
 * vorkam. Die Wörterbücher waren aus den eigenen Vorgaben gefüllt worden statt
 * aus dem, was der Code erzeugt.
 *
 * Deshalb nimmt diese Prüfung **nicht** eine Liste erwarteter Texte, sondern
 * das, was die Function in diesem Lauf tatsächlich schreibt.
 */
describe('send-reminders: was in der Glocke steht, ist übersetzbar', () => {
  /** Alle Mitteilungs-Rümpfe eines scharfen Laufs. */
  async function rumpfe(): Promise<string[]> {
    await live()
    return writesTo('notifications')
      .filter((w) => w.method === 'POST')
      .flatMap((w) => (w.body as { body?: string }[]).map((n) => n.body ?? ''))
      .filter(Boolean)
  }

  /** Ein Atom, das kein Eigenname ist — Namen werden nie übersetzt. */
  const NAMEN = ['Max Mustermann', 'Nina Nolink', 'Otto Ohnekonto', 'Fremder Bruder']
  const uebersetzbar = (atom: string) =>
    atom !== '' && !NAMEN.includes(atom) && !/^\d{1,2}:\d{2}$/.test(atom)

  it('der Lauf schreibt überhaupt Mitteilungen', async () => {
    // Sonst liefe die Prüfung darunter über eine leere Liste.
    const alle = await rumpfe()
    expect(alle.length).toBeGreaterThan(0)
  })

  it.each(APP_LANGS.map((l) => l.code).filter((c) => c !== 'de'))(
    '%s: jedes Stück des Rumpfs wird übersetzt',
    async (code) => {
      const tr = makeTr(code)
      const deutsch: string[] = []
      let geprueft = 0
      for (const rumpf of await rumpfe()) {
        // Die Glocke zeigt `tu(notif.text)` — genau dieser Aufruf, mit
        // demselben Zerlegen an „ · " und „: ".
        for (const teil of rumpf.split(/ · |: /)) {
          const atom = teil.trim()
          if (!uebersetzbar(atom)) continue
          geprueft++
          if (tr(atom) === atom) deutsch.push(atom)
        }
      }
      // Der Titel des Programmpunkts steht in der Sprache der **Versammlung**
      // und ist keine Übersetzungslücke — hier ist er frei erfunden
      // („Schatzgraben") und bleibt naturgemäß stehen.
      const erwartetOffen = ['Schatzgraben', 'Bibellesung', 'Gespräch', 'Leerer Teil', 'Vortrag']
      const echteLuecken = deutsch.filter((a) => !erwartetOffen.includes(a))
      // Ohne diese Zahl bliebe unbemerkt, wenn das Zerlegen ins Leere liefe und
      // die Prüfung gar nichts ansieht.
      expect(geprueft, `${code}: nichts zu prüfen`).toBeGreaterThan(3)
      expect(echteLuecken, `${code}: ${[...new Set(echteLuecken)].join(', ')}`).toEqual([])
    },
  )

  it('die erwartet offenen Stücke sind wirklich nur die Programmtitel', async () => {
    /*
      Ausnahmelisten wachsen, wenn niemand hinsieht. Diese hier darf nur Titel
      enthalten, die die Vorgabe oben selbst erfindet — käme ein echter
      Fachbegriff hinein, wäre die Lücke damit stillgelegt statt behoben.
    */
    const titelDerVorgabe = ['Schatzgraben', 'Bibellesung', 'Gespräch', 'Leerer Teil', 'Vortrag']
    const roh = JSON.stringify(midMeeting())
    for (const titel of titelDerVorgabe) expect(roh, titel).toContain(titel)
  })
})

/**
 * **Ein Lauf, in dem nichts ankommt, darf nicht wie Ruhe aussehen.**
 *
 * `zustellen` zählt die abgewiesenen Zustellungen seit je; die Zahl wurde hier
 * als einziger der drei Functions weggeworfen. Ein Lauf ohne VAPID-Schlüssel
 * — der Betreiber schaltet `SEND_PUSH` ein und vergisst die Schlüssel —
 * antwortete deshalb mit `ok: true, pushes: 0`, also genau so wie ein Tag, an
 * dem nichts anstand. Die Glocken-Zeilen entstehen dabei trotzdem; sie sind
 * der Teil, der bleibt.
 */
describe('send-reminders: der Bericht sagt, was nicht ankam', () => {
  it('ohne VAPID-Schlüssel: keine Sendung, aber die Zahl steht da', async () => {
    const r = await run({ SEND_PUSH: 'true' }) // Schlüssel fehlen absichtlich
    expect(r.dryRun).toBe(false)
    expect(r.pushes).toBe(0)
    expect(r.failed, 'abgewiesene Zustellungen').toBeGreaterThan(0)
    // Und es ging wirklich nichts hinaus.
    expect(sentPush).toEqual([])
    // Die Glocke bleibt: sie hängt nicht am Push.
    expect(r.notifications).toBeGreaterThan(0)
  })

  it('mit Schlüsseln bleibt die Zahl auf null', async () => {
    // Gegenprobe: Ohne sie wäre der Fall oben auch dann grün, wenn `failed`
    // schlicht immer hochgezählt würde.
    const r = await live()
    expect(r.pushes).toBeGreaterThan(0)
    expect(r.failed).toBe(0)
  })
})

/**
 * **Die Id entscheidet, nicht der Name** — auch dann, wenn sie zu niemandem
 * führt.
 *
 * `userOf` fiel bisher auch dann auf den Namen zurück, wenn der Platz eine `pid`
 * trug: `(pend.pid ? userByPerson.get(pend.pid) : undefined) ?? userByName.get(…)`.
 * Der Kommentar darüber sagt seit je etwas anderes — der Namensweg sei „der
 * Rückfall für Altdaten **ohne** Id". Trägt der Platz eine Id und hat die
 * gemeinte Person kein Konto, ist die Antwort „nicht erreichbar" und nicht
 * „dann eben der Namensvetter".
 *
 * `idAufloeser` im Client zieht dieselbe Grenze ausdrücklich: Eine unbekannte
 * Id ergibt `undefined`, nie einen Namenstreffer.
 */
describe('send-reminders: die Id entscheidet, nicht der Name', () => {
  beforeEach(() => {
    // Zwei Brüder desselben Namens: einer mit Konto (p-max), einer ohne.
    persons = [...PERSONS, { id: 'p-doppel', fn: 'Max', ln: 'Mustermann' }]
    weeks = [{ start: WEEK_START, data: { mid: midMitNamensvetter() } }]
  })

  it('der Namensvetter mit Konto bekommt die Erinnerung nicht', async () => {
    const r = await run()
    expect(
      previewFor(r, U_MAX),
      'Max bekam die Erinnerung seines Namensvetters',
    ).toBeUndefined()
  })

  it('stattdessen erfahren die Planer, wen sie persönlich erinnern müssen', async () => {
    // Der Preis des alten Rückfalls war nicht nur die falsche Nachricht: Wer als
    // „erreichbar" galt, fiel aus der Liste der Unerreichbaren — und damit
    // erfuhr niemand, dass der Bruder ohne Konto nichts weiß.
    const r = await run()
    const anPlaner = previewFor(r, U_PLANER)
    expect(anPlaner, 'Planer-Meldung fehlt').toBeDefined()
    expect(anPlaner!.body).toContain('Max Mustermann')
  })

  it('ohne Id bleibt der Namensweg — dafür ist er da', async () => {
    // Gegenprobe: Ein Platz ohne `pid` (Altdaten, Hilfsdienste) findet sein
    // Konto weiterhin über den Namen.
    weeks = [
      {
        start: WEEK_START,
        data: {
          mid: {
            date: 'Dienstag, 8. September · 19:00 · Königreichssaal',
            sections: [
              {
                label: 'SCHÄTZE AUS GOTTES WORT',
                items: [{ iid: 'bibel-name', title: 'Bibellesung', names: [{ name: 'Max Mustermann' }] }],
              },
            ],
            helpers: {},
          },
        },
      },
    ]
    const r = await run()
    expect(previewFor(r, U_MAX), 'Namensweg ohne Id verloren').toBeDefined()
  })
})

/**
 * **Der Lauf holt nur die Wochen, die er ansehen muss.**
 *
 * `dueKind` schweigt für alles, was vorbei ist, und für alles, was weiter weg
 * liegt als die spätere Erinnerungsgrenze. Geholt wurde trotzdem **jede Woche
 * der Versammlung** — täglich, fuer jede Versammlung, mitsamt dem vollen
 * JSONB-Blob.
 *
 * Das ist nicht nur Verschwendung: Greift je eine Zeilengrenze, schneidet
 * `order=start.asc` die **jüngsten** Zeilen ab — also genau die, um die es
 * geht. Die Erinnerungen blieben aus, und im Protokoll stände ein
 * erfolgreicher Lauf.
 */
describe('send-reminders: das Wochenfenster', () => {
  /** Die Grenzen aus dem gelesenen Pfad — als echte Daten, nicht als Text. */
  const fenster = (tabelle: string): { von: string; bis: string } => {
    const weg = leseWege.find((w) => w.startsWith(`${tabelle}?`))
    expect(weg, `keine Abfrage auf ${tabelle}`).toBeDefined()
    const von = /start=gte\.([0-9-]+)/.exec(weg ?? '')?.[1]
    const bis = /start=lte\.([0-9-]+)/.exec(weg ?? '')?.[1]
    expect(von, `${tabelle} ohne untere Grenze`).toBeDefined()
    expect(bis, `${tabelle} ohne obere Grenze`).toBeDefined()
    return { von: von!, bis: bis! }
  }

  it('beide Wochen-Tabellen werden eingegrenzt', async () => {
    await run()
    for (const tabelle of ['weeks', 'fs_weeks']) {
      const { von, bis } = fenster(tabelle)
      expect(von < bis, `${tabelle}: Fenster verkehrt herum`).toBe(true)
    }
  })

  it('die Woche, an die erinnert wird, liegt drin — eine ein Jahr alte nicht', async () => {
    // `first` ist 7: Die Woche, die in sieben Tagen beginnt, muss geholt werden.
    await run()
    const { von, bis } = fenster('weeks')
    expect(WEEK_START >= von && WEEK_START <= bis, 'die eigene Woche fällt heraus').toBe(true)
    expect('2025-09-01' >= von, 'eine ein Jahr alte Woche wird noch geholt').toBe(false)
  })

  it('eine späte erste Erinnerung weitet das Fenster mit', async () => {
    // Sonst schnitte die Grenze genau das weg, was die Einstellung verlangt.
    reminders = { first: 21, last: 1, repeat: false }
    await run()
    const { bis } = fenster('weeks')
    // Heute ist der 7.9.; 21 Tage weiter ist der 28.9.
    expect(bis >= '2026-09-28', `obere Grenze ${bis} deckt „21 Tage vorher" nicht`).toBe(true)
  })
})

/**
 * **Ein Treffpunkt erinnert nur an seinen fälligen Tagen** — dieselbe Regel wie
 * bei den Zusammenkünften (`dueKind`), aber an seinem eigenen Tag. Ohne
 * Wiederholung sind das genau `first` und `last` Tage vorher; dazwischen
 * schweigt der Lauf. Ging ein nicht fälliger Treffpunkt trotzdem durch, bekäme
 * der Leiter jeden Morgen dieselbe Push-Nachricht.
 */
describe('send-reminders: ein Treffpunkt außerhalb seiner Erinnerungstage', () => {
  const treffpunkt = (wd: number) => ({
    start: WEEK_START,
    data: [{ id: 'i1', grp: '', wd, time: '14:00', place: 'Saal', leader: 'Max Mustermann', lpid: 'p-max' }],
  })

  it('drei Tage vorher, ohne Wiederholung: keine Erinnerung an die Leitung', async () => {
    reminders = { first: 7, last: 1, repeat: false }
    fsWeeks = [treffpunkt(4)] // Donnerstag, 10.9. — heute ist Montag, 7.9.
    const r = await run()
    // Positivkontrolle: Der Lauf erinnert Max heute sehr wohl — an die Zusammenkunft am Dienstag.
    expect(previewFor(r, U_MAX)?.body).toContain('Schatzgraben')
    expect(previewFor(r, U_MAX)?.body).not.toContain('Treffpunkt-Leiter')
  })

  it('Gegenprobe: einen Tag vorher (`last`) erinnert sie', async () => {
    reminders = { first: 7, last: 1, repeat: false }
    fsWeeks = [treffpunkt(2)] // Dienstag, 8.9.
    expect(previewFor(await run(), U_MAX)?.body).toContain('Dienstag, 8. September · 14:00 · Saal: Treffpunkt-Leiter')
  })
})

describe('send-reminders: scheitert schon die Liste der Versammlungen', () => {
  it('antwortet die Function 500 — ohne Pfad und Rumpf von PostgREST, und sendet nichts', async () => {
    // Anders als bei einer einzelnen Versammlung gibt es hier nichts, was der
    // Lauf auslassen könnte: Ohne die Liste weiß er von keiner.
    fehlendeTabellen.add('congregations')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const handler = await loadFn({ SEND_PUSH: 'true', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' })
      const res = await handler(request())
      expect(res.status).toBe(500)
      const text = await res.text()
      expect(JSON.parse(text)).toEqual({ error: 'server-error' })
      expect(text).not.toContain('congregations')
      expect(text).not.toContain('PGRST')
      expect(log).toHaveBeenCalledWith('send-reminders:', expect.stringContaining('PGRST205'))
      expect(writes).toEqual([])
      expect(sentPush).toEqual([])
    } finally {
      log.mockRestore()
    }
  })
})
