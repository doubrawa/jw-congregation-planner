/*
 * Negativtests der Edge Function `substitute` — die serverseitige
 * Sicherheitsgrenze des Ersatz-Features.
 *
 * Warum hier und nicht in src/: Wochen und Bestätigungen darf per RLS nur der
 * Planer schreiben, die Function umgeht das mit der Service-Role. Damit ist sie
 * die einzige Stelle, an der ein Verkündiger fremde Daten ändern könnte —
 * geprüft wird deshalb vor allem, was NICHT gehen darf.
 *
 * Getestet wird die echte index.ts (so wie deployt): `Deno` wird als Global
 * bereitgestellt, `fetch` simuliert Auth- und REST-Endpunkt, web-push ersetzt
 * ein Stub (test.alias in vite.config.ts). Jeder verweigerte Aufruf muss
 * zusätzlich schreibfrei bleiben — ein 403 nützt nichts, wenn vorher schon
 * gespeichert wurde.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { alsFreitext } from '../_shared/i18n/freitext.ts'
import { reset as resetPush, sent as sentPush } from './web-push.stub'
import { APP_LANGS } from '../../../src/i18n/langs'
import { makeTr } from '../../../src/i18n/translate'
import { dict, NOTIF_TITLE_KEY, loadOverlay } from '../../../src/i18n/ui'
import { erfuelltVergleiche, filterWert, jsonRes, MAX_ROWS, nurSpalten, ohneFragment, schreibZugriff } from './attrappe.ts'
import { parseGoAbschnitt, parseGoTarget } from '../../../src/app/deeplink'
import { TITEL_GESUCHT } from '../substitute/texte.ts'

/* ---- Fixture ------------------------------------------------------------- */

const SUPABASE_URL = 'https://test.supabase.co'
const CONG = 'cong-1'
/** Kennung der Woche, um die es geht (T66): ihr Montag. */
const WI = '2026-09-07'
const SVC = 'mikro'
/** Hilfsdienst-Slot, um den es geht: `woche|tab|helper|svc|pos`. */
const KEY = `${WI}|mid|helper|${SVC}|0`

const U_ME = 'user-me' // qualifiziert, springt ein
const U_ORIG = 'user-orig' // steht im Slot und sagt ab
const U_UNQUAL = 'user-unqual' // Mitglied, aber nicht für den Dienst qualifiziert
const U_NOPERSON = 'user-noperson' // Konto ohne verknüpfte Person
const U_ABSENT = 'user-absent' // qualifiziert, aber in dieser Woche abwesend
const U_ADMIN = 'user-admin' // Admin: sucht den Ersatz
/** Planer (4.10.2026): teilt zu, ist nicht Admin — und sucht wie der Admin den Ersatz. */
const U_ZUTEILER = 'user-zuteiler'
const U_FOREIGN = 'user-foreign' // Mitglied einer ANDEREN Versammlung
const U_ORIG_ZWILL = 'user-orig-zwill' // heißt wie der Absagende und kann denselben Dienst

const QUAL = { [`svc:${SVC}`]: true }

const MEMBERS = [
  { user_id: U_ME, person_id: 'p-me', admin: false, congregation_id: CONG },
  { user_id: U_ORIG, person_id: 'p-orig', admin: false, congregation_id: CONG },
  { user_id: U_UNQUAL, person_id: 'p-unqual', admin: false, congregation_id: CONG },
  { user_id: U_NOPERSON, person_id: null, admin: false, congregation_id: CONG },
  { user_id: U_ABSENT, person_id: 'p-absent', admin: false, congregation_id: CONG },
  { user_id: U_ADMIN, person_id: 'p-admin', admin: true, congregation_id: CONG },
  { user_id: U_ZUTEILER, person_id: null, admin: false, zuteiler: true, congregation_id: CONG },
  { user_id: U_ORIG_ZWILL, person_id: 'p-orig-zwill', admin: false, congregation_id: CONG },
]

const PERSONS = [
  /*
    Ein Namensvetter der Ursprungsperson, **vor** ihr in der Liste. Er trägt
    dieselbe Qualifikation und hat ein eigenes Konto — beides gehört zum Fall:

     - Wer den Eingeteilten über den **Namen** sucht, findet zuerst ihn.
     - Wer den Absagenden über den Namen **ausnimmt**, nimmt ihn mit heraus —
       und damit den, der am ehesten einspringen könnte.

    Kein Push-Abo, damit die Zustell-Prüfungen ihre Endpunkte behalten.
  */
  { id: 'p-orig-zwill', fn: 'Otto', ln: 'Riginal', priv: QUAL },
  { id: 'p-me', fn: 'Ich', ln: 'Selbst', priv: QUAL },
  { id: 'p-orig', fn: 'Otto', ln: 'Riginal', priv: QUAL },
  { id: 'p-unqual', fn: 'Uwe', ln: 'Nqual', priv: {} },
  { id: 'p-absent', fn: 'Anna', ln: 'Bwesend', priv: QUAL },
  { id: 'p-admin', fn: 'Paul', ln: 'Aner', priv: {} },
  // qualifiziert, hat aber gar kein Konto → kann nicht benachrichtigt werden
  { id: 'p-noacct', fn: 'Karl', ln: 'Onto', priv: QUAL },
]

/**
 * `count`: So viele Plätze hat der Dienst — die Absage zählt sie auf
 * (`pendingOfMeeting`), ohne ihn fände sie keinen. Der zweite ist frei („fill").
 */
const SERVICES = [{ key: SVC, name: 'Mikrofone', count: 2 }]

const CONGREGATIONS = [{ mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00' }]

/**
 * Abwesenheit als Zeitraum (nicht mehr als Wochenindex): die Zusammenkunft der
 * Woche liegt am Dienstag, 8.9.2026 — Anna ist vom 7. bis 9.9. weg.
 */
const ABSENCES = [{ person_id: 'p-absent', from_date: '2026-09-07', to_date: '2026-09-09' }]
const SUBS = [{ user_id: U_ME, endpoint: 'https://push.test/me', p256dh: 'k', auth: 'a' }]

/**
 * Die Woche so, wie der Import sie anlegt.
 *
 * **Im `date`-Feld steht die Wochenspanne, kein Termin** — die
 * jw.org-Überschrift nennt weder Wochentag noch Uhrzeit (`date: range` in
 * parse.ts). Hier stand einmal „Di, 8. Sep · 19:00", also ein fertiger Termin
 * in einer Schreibweise, die die App nirgends erzeugt. Damit sah der Test
 * einen Wert, den es im Betrieb nicht gibt — und deckte zu, dass die Function
 * das Feld ungeprüft übernahm: Ihre Meldungen nannten die ganze Woche statt
 * des Tages. Der Termin muss aus `start` + Wochentag + Uhrzeit gerechnet
 * werden, genau wie in `send-reminders` und `send-plan`.
 */
function freshWeek(): unknown {
  return {
    start: '2026-09-07',
    mid: { date: '7.–13. September', helpers: { [SVC]: [{ name: 'Otto Riginal', pid: 'p-orig' }] } },
    we: { date: '7.–13. September', helpers: {} },
  }
}

/** Der Termin, den die Woche oben bedeutet: Montag + „Di 19:00". */
const TERMIN = 'Dienstag, 8. September · 19:00'

/*
 * Namen gehen als **gekennzeichneter Freitext** hinaus (`_shared/i18n/freitext.ts`):
 * Die Glocke übersetzt beim Anzeigen jedes „ · "-Atom, und sehr viele
 * Bibelbücher heißen wie ein Vorname. Der Rumpf trägt die Marke deshalb schon
 * hier — sie ist unsichtbar und wird beim Anzeigen wieder abgenommen.
 */

/* ---- Simulierte Umgebung ------------------------------------------------- */

interface Write {
  method: string
  path: string
  body: unknown
}

let handler: (req: Request) => Promise<Response>
let authUser: string | null
let week: unknown
/** Stand der Woche (`updated_at`) — jede Änderung, auch die eines anderen, rückt ihn weiter. */
let stand: string
let writes: Write[]
/** Vorhandene `verhindert`-Zeilen (Tabelle confirmations). */
let absagen: { user_id: string; task_key: string }[]
/** Wird einmal ausgeführt, nachdem die Woche gelesen wurde (Wettlauf). */
let konkurrent: (() => void) | null
/** Versand-Tagebuch (`assignment_log`): ohne Eintrag ist der Plan nicht gesendet. */
let versandLog: string[]
/** Die Abwesenheiten der Versammlung (Tabelle absences), je Fall frisch aus `ABSENCES`. */
let absences: { person_id: string | null; from_date: string; to_date: string }[]
/** Tabellen, deren Lesen scheitert (PostgREST antwortet 500). */
let kaputt: ReadonlySet<string>
/** Die Wechsel der Regelzeit (`congregations.zeiten_ab`) — ohne Angabe keiner. */
let zeitenAb: Array<{ ab: string; tab: 'mid' | 'we'; wd: number; time: string }>

/** Alle schreibenden REST-Aufrufe (PATCH/POST/DELETE) dieses Testlaufs. */
const { writesTo } = schreibZugriff(() => writes)

/** Name, der aktuell im simulierten Slot der Datenbank steht (null = keiner). */
function gespeicherterName(): string | null {
  const w = week as { mid?: { helpers?: Record<string, { name?: string }[]> } }
  return w.mid?.helpers?.[SVC]?.[0]?.name ?? null
}

/** Die Glocken, wie sie nach den Schreibzugriffen dieses Laufs dastehen — gefiltert nach Platz und Titel. */
function glockenZeilen(filter: string): { task_key?: string; title: string; body: string }[] {
  const passt = (z: { task_key?: string; title: string }, path: string): boolean =>
    (filterWert(path, 'task_key') === null || z.task_key === filterWert(path, 'task_key')) &&
    (filterWert(path, 'title') === null || z.title === filterWert(path, 'title'))
  let zeilen: { task_key?: string; title: string; body: string }[] = []
  for (const w of writes) {
    if (!w.path.startsWith('notifications')) continue
    if (w.method === 'POST') zeilen.push(...(w.body as typeof zeilen))
    if (w.method === 'DELETE') zeilen = zeilen.filter((z) => !passt(z, w.path))
  }
  return zeilen.filter((z) => passt(z, filter))
}

const fakeFetch = async (input: unknown, init?: { method?: string; body?: unknown }): Promise<Response> => {
  const url = ohneFragment(input)
  const method = init?.method ?? 'GET'

  // Auth: löst das JWT des Aufrufers auf.
  if (url.includes('/auth/v1/user')) {
    return authUser ? jsonRes({ id: authUser }) : new Response('unauthorized', { status: 401 })
  }

  const path = url.slice(url.indexOf('/rest/v1/') + '/rest/v1/'.length)
  if (method !== 'GET') {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    writes.push({ method, path, body })
    // Bedingtes PATCH auf weeks nachbilden: die Bedingung `updated_at=eq.<Stand>`
    // darf nur greifen, solange die Woche auf diesem Stand ist. Ohne diese
    // Auswertung könnte der Vergleiche-und-Tausche im Test nie fehlschlagen.
    if (method === 'PATCH' && path.startsWith('weeks')) {
      if (filterWert(path, 'updated_at') !== stand) return jsonRes([]) // jemand war schneller
      week = (body as { data: unknown }).data
      stand = `${stand}+1`
      return jsonRes([{ updated_at: stand }])
    }
    return new Response(null, { status: 204 })
  }

  const tabelle = path.split('?')[0] ?? ''
  if (kaputt.has(tabelle)) {
    return new Response(`{"message":"relation \\"public.${tabelle}\\" does not exist"}`, { status: 500 })
  }

  // Die Versammlung wird an JEDER Tabelle geprüft: Fällt der Filter weg oder
  // steht ein fremder Wert darin, gibt es hier nichts. Vorher nahm die Function
  // die Kennung aus dem Anfrage-Rumpf — dann arbeitete sie mit dem, was der
  // Aufrufer behauptete, statt mit dem, wo er Mitglied ist.
  const cong = filterWert(path, 'congregation_id')
  const fremd = cong !== null && cong !== CONG

  if (path.startsWith('members')) {
    const wer = filterWert(path, 'user_id')
    if (wer !== null) return jsonRes(MEMBERS.filter((m) => m.user_id === wer))
    return jsonRes(fremd ? [] : MEMBERS)
  }
  if (path.startsWith('notifications')) return jsonRes(fremd ? [] : glockenZeilen(path))
  if (path.startsWith('services')) return jsonRes(fremd ? [] : SERVICES)
  if (path.startsWith('persons')) {
    // Fragt die Function nach einer Person, bekommt sie die — nicht den
    // Namensvetter, der in der Liste vor ihr steht.
    const id = filterWert(path, 'id')
    return jsonRes(fremd ? [] : PERSONS.filter((p) => id === null || p.id === id))
  }
  if (path.startsWith('push_subscriptions')) return jsonRes(fremd ? [] : SUBS)
  // Nur die verlangten Spalten: Fehlte `zeiten_ab` in der Abfrage, gälte nach
  // einem Wechsel der Regelzeit still der alte Tag.
  if (path.startsWith('congregations')) return jsonRes(nurSpalten(CONGREGATIONS.map((c) => ({ ...c, zeiten_ab: zeitenAb })), path))
  if (path.startsWith('absences')) {
    // Wie die Datenbank: nur, was die Datumsfilter durchlassen, und höchstens
    // `MAX_ROWS` Zeilen.
    const zeilen = (fremd ? [] : absences).filter((a) => erfuelltVergleiche(a, path, ['from_date', 'to_date']))
    return jsonRes(zeilen.slice(0, MAX_ROWS))
  }
  if (path.startsWith('assignment_log')) return jsonRes(fremd ? [] : versandLog.map((task_key) => ({ task_key })))
  if (path.startsWith('confirmations')) {
    const wer = filterWert(path, 'user_id')
    const aufgabe = filterWert(path, 'task_key')
    let rows = fremd ? [] : absagen
    if (wer !== null) rows = rows.filter((a) => a.user_id === wer)
    if (aufgabe !== null) rows = rows.filter((a) => a.task_key === aufgabe)
    return jsonRes(rows)
  }
  if (path.startsWith('weeks')) {
    // Die eine Woche, wenn der Filter auf `start` sie durchlässt — ganz ohne
    // Filter keine: Ein vergessener fiele sonst nicht auf.
    const trifft = /[?&]start=(eq|gte|lte)\./.test(path) && erfuelltVergleiche({ start: WI }, path, ['start'])
    // Antwort steht mit dem Serialisieren fest; danach darf der Konkurrent den
    // Slot ändern. Genau dieses Zeitfenster — zwischen Lesen und Schreiben —
    // ist der Fall, den die Bedingung beim Schreiben abfangen muss.
    // Mit `start`-Spalte, wie die Datenbank sie seit T66 führt: die Kennung
    // steht neben dem Blob. Stand hier lange nur `data`, und die Function las
    // sie aus dem Blob — der Tag der Zusammenkunft (und damit die
    // Abwesenheitsprüfung) hing dadurch an einem Feld, das jederzeit wegfallen
    // kann. Ohne die Spalte hier bliebe der Fehler unbemerkt.
    const antwort = jsonRes(trifft ? [{ start: WI, data: week, updated_at: stand }] : []) // andere Woche → gibt es nicht
    if (trifft && konkurrent) {
      // Der Konkurrent schreibt — und rückt damit den Stand weiter, wie die
      // Datenbank bei jedem Schreiben.
      konkurrent()
      konkurrent = null
      stand = `${stand}+fremd`
    }
    return antwort
  }
  return jsonRes([])
}

/**
 * Umgebung der Function. VAPID bewusst leer: pushen() steigt dann früh aus, es
 * geht in den meisten Blöcken um Autorisierung, nicht um den Versand. Auf
 * Modulebene, damit der Block zum Push-Ziel (T109) die Function einmal mit
 * Schlüsseln neu laden kann.
 */
const env: Record<string, string> = {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
}

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>
  g.Deno = {
    env: { get: (k: string) => env[k] },
    serve: (h: (req: Request) => Promise<Response>) => {
      handler = h
    },
  }
  g.fetch = fakeFetch
  await import('../substitute/index.ts') // ruft Deno.serve → setzt handler
})

beforeEach(() => {
  // Die Uhr des Servers vor der Testwoche: Mit der echten wäre sie vorbei, und
  // „heute" aus der App glaubt er nur bis auf einen Tag (`heuteUtc`).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${HEUTE}T10:00:00Z`) })
  authUser = U_ME
  week = freshWeek()
  stand = '2026-09-01T10:00:00.000000+00:00'
  writes = []
  // Ausgangslage für „take": Otto steht im Slot und hat abgesagt. Ohne eine
  // solche Absage gibt es nichts zu übernehmen — genau das prüft die Function
  // jetzt (siehe „Einspringen setzt ein Gesuch voraus").
  absagen = [{ user_id: U_ORIG, task_key: KEY }]
  konkurrent = null
  versandLog = []
  absences = [...ABSENCES]
  kaputt = new Set()
  zeitenAb = []
  resetPush()
})

afterEach(() => {
  vi.useRealTimers()
})

/** Ruft die Function so auf, wie es die App tut. */
function call(body: unknown, opts?: { auth?: string | null }): Promise<Response> {
  if (opts && 'auth' in opts) authUser = opts.auth ?? null
  return handler(
    new Request('https://fn.test/substitute', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}

/** Der Kalendertag des Geräts, wie die App ihn mitschickt — vor der Testwoche. */
const HEUTE = '2026-09-01'

const take = (extra?: Record<string, unknown>) => ({
  action: 'take',
  congregationId: CONG,
  taskKey: KEY,
  heute: HEUTE,
  ...extra,
})

/**
 * Name im Hilfsdienst-Slot, so wie er GESPEICHERT wurde — gelesen aus dem
 * PATCH-Body. Das lokale Fixture taugt dafür nicht: die Function arbeitet auf
 * der JSON-Kopie aus der simulierten Antwort, eine Prüfung darauf könnte gar
 * nicht fehlschlagen. Ohne PATCH (= abgelehnt) gibt es null.
 */
function savedSlotName(): string | null {
  const body = writesTo('weeks').find((w) => w.method === 'PATCH')?.body as
    | { data: { mid: { helpers: Record<string, { name?: string }[]> } } }
    | undefined
  return body?.data.mid.helpers[SVC]![0]?.name ?? null
}

/** Die Function neu laden — sie liest ihre Umgebung beim Laden (`Deno.serve` setzt `handler` neu). */
async function neuLaden(): Promise<void> {
  vi.resetModules()
  await import('../substitute/index.ts')
}

/**
 * Für die Fälle des umgebenden Blocks **mit** VAPID-Schlüsseln und diesen
 * Abos: `pushen()` stellt dann wirklich zu (an den Stub). Danach wieder ohne —
 * die übrigen Blöcke prüfen Rechte, nicht den Versand.
 */
function mitVersand(...abos: (typeof SUBS)[number][]): void {
  beforeAll(async () => {
    env.VAPID_PUBLIC_KEY = 'pub'
    env.VAPID_PRIVATE_KEY = 'priv'
    SUBS.push(...abos)
    await neuLaden()
  })
  afterAll(async () => {
    delete env.VAPID_PUBLIC_KEY
    delete env.VAPID_PRIVATE_KEY
    for (const abo of abos) SUBS.splice(SUBS.indexOf(abo), 1)
    await neuLaden()
  })
}

/** Was beim Gerät `endpoint` ankam — oder nichts. */
function zustellungAn(endpoint: string): { title: string; body: string; url: string; tag?: string } | undefined {
  const p = sentPush.find((s) => s.endpoint === endpoint)
  return p ? (JSON.parse(p.payload) as { title: string; body: string; url: string; tag?: string }) : undefined
}

/* ---- Tests --------------------------------------------------------------- */

describe('substitute: Authentifizierung', () => {
  it('ohne gültiges JWT → 401, kein Schreibzugriff', async () => {
    const res = await call(take(), { auth: null })
    expect(res.status).toBe(401)
    await expect(res.json()).resolves.toEqual({ error: 'unauthorized' })
    expect(writes).toEqual([])
  })

  it('Nutzer einer anderen Versammlung → 403, Slot unverändert', async () => {
    const res = await call(take(), { auth: U_FOREIGN })
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'forbidden' })
    expect(writes).toEqual([])
    expect(savedSlotName()).toBeNull() // Slot wurde nie überschrieben
  })
})

describe('substitute: der Aufruf „fill" hat seinen eigenen Weg (4.10.2026)', () => {
  it('der Schlüssel kommt dort an — und ein Fremder wird abgewiesen, ohne zu schreiben', async () => {
    // Über den Weg der drei Einspring-Aufrufe endete derselbe Aufruf mit 400:
    // Die Aktion kennen sie nicht. Ein 403 heißt: `fuellen.ts` hat ihn bekommen.
    const res = await call({ action: 'fill', taskKey: `${WI}|mid|helper|${SVC}|1` }, { auth: U_FOREIGN })
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'forbidden' })
    expect(writes).toEqual([])
  })

  it('ohne Anmeldung bleibt es bei 401 — die Prüfung steht vor jeder Weiche', async () => {
    const res = await call({ action: 'fill', taskKey: `${WI}|mid|part|k1|0` }, { auth: null })
    expect(res.status).toBe(401)
    expect(writes).toEqual([])
  })

  describe('„heute" ist der Tag des Geräts (5.10.2026)', () => {
    // Die Zusammenkunft der Woche ist Dienstag, 8.9., 19:00. Um 00:30 Uhr
    // Ortszeit am Mittwoch ist es in UTC noch Dienstag, 22:30 — dort gälte sie
    // als heute, und ihr freier Platz ließe sich noch übernehmen.
    const PLATZ = `${WI}|mid|helper|${SVC}|1`
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-08T22:30:00Z') })
      versandLog = [`${WI}|mid|part|kx|0`] // der Plan ist gesendet
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('nennt das Gerät schon Mittwoch, ist die Zusammenkunft vorbei — 409, nichts geschrieben', async () => {
      const res = await call({ action: 'fill', taskKey: PLATZ, heute: '2026-09-09' })
      expect(await res.json()).toEqual({ error: 'past' })
      expect(res.status).toBe(409)
      expect(writes).toEqual([])
    })

    it('Gegenprobe: ohne Angabe gilt der UTC-Tag, und sie ist es noch nicht', async () => {
      const res = await call({ action: 'fill', taskKey: PLATZ })
      expect((await res.json()).error).not.toBe('past')
    })
  })
})

describe('substitute: ungültige Anfragen', () => {
  it('Aufgaben-Key wird abgelehnt — nur Hilfsdienste laufen über diese Function', async () => {
    // Programmpunkte teilt der Planer zu; ein Aufgaben-Key (6 Teile, „part")
    // darf hier nicht durchkommen.
    const res = await call(take({ taskKey: `${WI}|mid|part|0|1|0` }))
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toEqual({ error: 'bad-request' })
    expect(writes).toEqual([])
  })

  it.each([
    ['unbekannte Aktion', { action: 'delete' }],
    ['leerer taskKey', { taskKey: '' }],
    ['taskKey mit unbekanntem Tab', { taskKey: `${WI}|xx|helper|${SVC}|0` }],
  ])('%s → 400, kein Schreibzugriff', async (_name, extra) => {
    const res = await call(take(extra))
    expect(res.status).toBe(400)
    expect(writes).toEqual([])
  })

  it('kein JSON-Body → 400 statt Absturz', async () => {
    const res = await handler(
      new Request('https://fn.test/substitute', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt' },
        body: 'kein json',
      }),
    )
    expect(res.status).toBe(400)
    expect(writes).toEqual([])
  })
})

describe('substitute: die Versammlung kommt nicht aus dem Rumpf', () => {
  /*
   * Der gemessene Missbrauch: `congregationId` ging ungeprüft in jeden
   * REST-Pfad. Ein angehängtes `#` machte beim URL-Parser alles Folgende zum
   * Fragment — und Fragmente werden nicht gesendet. Aus
   *   weeks?congregation_id=eq.X#&start=eq.…&…->>name=eq."Otto"
   * wurde beim Server
   *   weeks?congregation_id=eq.X
   * Das PATCH verlor damit Woche UND Vergleiche-und-Tausche und überschrieb
   * JEDE Woche der Versammlung; die beiden DELETEs verloren ihren task_key und
   * räumten sämtliche Bestätigungen und Mitteilungen ab. Alles mit
   * Service-Role, also an RLS vorbei, und alles für ein einfaches Mitglied.
   *
   * Die Function liest die Versammlung jetzt aus der eigenen Mitgliedszeile.
   * Der Rumpfwert ist damit wirkungslos — das prüfen die drei Fälle hier.
   */
  const boese = `${CONG}#`

  it('ein angehängtes # bleibt wirkungslos — die Übernahme läuft normal', async () => {
    const res = await call(take({ congregationId: boese }))
    expect(res.status).toBe(200)
    expect(savedSlotName()).toBe('Ich Selbst')
  })

  it('kein Pfad verliert seine Filter — jeder Schreibzugriff bleibt eng', async () => {
    await call(take({ congregationId: boese }))

    const patch = writesTo('weeks').find((w) => w.method === 'PATCH')!
    // Die Woche und ihr gelesener Stand müssen im Pfad ankommen, sonst trifft
    // das PATCH mehr als die eine Woche — oder überschreibt, was ein anderer
    // inzwischen geschrieben hat.
    expect(patch.path).toContain(`start=eq.${WI}`)
    expect(filterWert(patch.path, 'updated_at')).not.toBeNull()

    // Beide DELETEs nennen die Aufgabe. Ohne diesen Filter löschen sie die
    // Bestätigungen bzw. Mitteilungen der ganzen Versammlung.
    for (const w of writes.filter((x) => x.method === 'DELETE')) {
      expect(w.path, `DELETE ohne task_key: ${w.path}`).toContain('task_key=eq.')
    }
  })

  it('eine fremde Versammlung im Rumpf ändert nichts — gearbeitet wird in der eigenen', async () => {
    // Früher entschied dieser Wert, welche Zeilen die Function anfasst.
    const res = await call(take({ congregationId: 'cong-fremd' }))
    expect(res.status).toBe(200)
    expect(savedSlotName()).toBe('Ich Selbst')
    // Gegenprobe: Die genannte Versammlung taucht nirgends auf — weder in
    // einem Pfad noch in einer geschriebenen Zeile.
    for (const w of writes) {
      expect(w.path, w.path).not.toContain('cong-fremd')
      expect(JSON.stringify(w.body ?? null), w.path).not.toContain('cong-fremd')
      // Filternde Pfade (PATCH/DELETE) grenzen auf die eigene Versammlung ein;
      // die POSTs tragen sie stattdessen in jeder Zeile.
      if (w.method !== 'POST') expect(w.path).toContain(`congregation_id=eq.${CONG}`)
      else {
        const rows = w.body as { congregation_id: string }[]
        for (const r of rows) expect(r.congregation_id).toBe(CONG)
      }
    }
  })
})

describe('substitute: Einspringen setzt ein Gesuch voraus', () => {
  /*
   * Bisher genügten Mitgliedschaft und Qualifikation. Wer einen Hilfsdienst
   * kann, konnte sich damit in JEDEN Platz dieses Dienstes schreiben: den
   * Eingeteilten verdrängen, dessen Bestätigung löschen und ihm und allen
   * Planern „Ersatz gefunden" schicken — ohne dass je jemand abgesagt hätte.
   * Die App bietet den Knopf zwar nur bei offenen Gesuchen an, aber ein Knopf
   * ist keine Rechteprüfung.
   */
  it('ohne Absage → 409, der Slot behält die ursprüngliche Person', async () => {
    absagen = []
    const res = await call(take())
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'not-sought' })
    expect(gespeicherterName()).toBe('Otto Riginal')
    expect(savedSlotName()).toBeNull() // nichts umgeschrieben
  })

  it('ohne Absage wird auch nichts gelöscht und niemand benachrichtigt', async () => {
    absagen = []
    await call(take())
    // Der eigentliche Schaden lag nicht im Slot, sondern hier: fremde
    // Bestätigung weg, fremde Mitteilungen weg, falsche Push an die Planer.
    expect(writesTo('confirmations')).toEqual([])
    expect(writesTo('notifications')).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('eine Absage zu einer ANDEREN Aufgabe zählt nicht', async () => {
    // Sonst genügte irgendeine offene Absage in der Versammlung, um sich in
    // jeden beliebigen Platz zu schreiben.
    absagen = [{ user_id: U_ORIG, task_key: `${WI}|we|helper|${SVC}|0` }]
    const res = await call(take())
    expect(res.status).toBe(409)
    expect(savedSlotName()).toBeNull()
  })

  it('ein leerer Slot lässt sich nicht übernehmen', async () => {
    // Einspringen setzt voraus, dass jemand da war. Für einen leeren Platz
    // gibt es niemanden, der abgesagt haben könnte — er gehört dem Planer.
    const w = week as { mid: { helpers: Record<string, unknown[]> } }
    w.mid.helpers[SVC]![0] = {}
    const res = await call(take())
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'not-sought' })
    expect(writes).toEqual([])
  })

  it('mit Absage geht es — sonst prüfte hier nichts mehr etwas', async () => {
    absagen = [{ user_id: U_ORIG, task_key: KEY }]
    const res = await call(take())
    expect(res.status).toBe(200)
    expect(savedSlotName()).toBe('Ich Selbst')
  })
})

describe('substitute: Slot muss existieren', () => {
  it.each([
    ['Position außerhalb der Liste', `${WI}|mid|helper|${SVC}|7`],
    ['unbekannter Dienst', `${WI}|mid|helper|gibtsnicht|0`],
    ['Zusammenkunft ohne diesen Dienst', `${WI}|we|helper|${SVC}|0`],
    ['Woche, die es nicht gibt', `2026-12-28|mid|helper|${SVC}|0`],
  ])('%s → 404, kein Schreibzugriff', async (_name, taskKey) => {
    const res = await call(take({ taskKey }))
    expect(res.status).toBe(404)
    await expect(res.json()).resolves.toEqual({ error: 'slot-not-found' })
    expect(writes).toEqual([])
  })
})

describe('substitute: Einspringen nur mit Qualifikation', () => {
  it('nicht qualifiziert → 403, Slot behält die ursprüngliche Person', async () => {
    const res = await call(take(), { auth: U_UNQUAL })
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'not-qualified' })
    expect(writes).toEqual([])
    expect(savedSlotName()).toBeNull() // nichts umgeschrieben
    expect(sentPush).toEqual([])
  })

  it('Konto ohne verknüpfte Person → 403', async () => {
    const res = await call(take(), { auth: U_NOPERSON })
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'not-qualified' })
    expect(writes).toEqual([])
  })

  it('Planer ohne Qualifikation darf ebenfalls nicht einspringen', async () => {
    // Planer-Rechte gelten fürs Zuteilen, nicht fürs Selbst-Eintragen.
    const res = await call(take(), { auth: U_ADMIN })
    expect(res.status).toBe(403)
    expect(writes).toEqual([])
  })

  it('schon selbst eingetragen → idempotent, kein zweiter Schreibzugriff', async () => {
    const w = week as { mid: { helpers: Record<string, { name?: string; pid?: string }[]> } }
    w.mid.helpers[SVC]![0] = { name: 'Ich Selbst', pid: 'p-me' }
    const res = await call(take())
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ ok: true, already: true })
    expect(writes).toEqual([])
  })
})

describe('substitute: seek benachrichtigt nur die richtigen Personen', () => {
  it('weder den Absagenden noch Unqualifizierte, Abwesende oder Kontolose', async () => {
    const res = await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ ok: true, notified: 2 })

    const rows = writesTo('notifications')[0]?.body as { user_id: string }[]
    // Der gleichnamige Bruder ist **nicht** der Absagende: Er kann denselben
    // Dienst und wird gefragt (siehe `istAbsager`).
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([U_ME, U_ORIG_ZWILL]))
    // Gegenprobe: niemand aus den ausgeschlossenen Gruppen ist dabei.
    const got = new Set(rows.map((r) => r.user_id))
    for (const u of [U_ORIG, U_UNQUAL, U_ABSENT, U_ADMIN]) expect(got.has(u)).toBe(false)
  })

  /*
   * Verlegte Zusammenkunft (T30): Die Abwesenheit gilt einem **Tag**, nicht
   * einer Woche. Die Ersatzsuche rechnete den Tag lange mit einer eigenen
   * Fassung des Wochentag-Versatzes aus, die die Abweichung nicht kannte —
   * sie prüfte also den regulären Dienstag, während die Zusammenkunft am
   * Freitag stattfand. Anna (7.–9.9. weg) galt damit als verhindert, obwohl
   * sie am 11.9. längst wieder da ist.
   */
  it('eine ausgefallene Zusammenkunft wird abgewiesen — niemand wird gesucht', async () => {
    // Entfällt die Zusammenkunft (T30), gibt es nichts zu vertreten. Die App
    // zeigt solche Aufgaben gar nicht an; hier landet nur, wer den Ausfall
    // noch nicht gesehen hat.
    const w = week as { dev?: Record<string, { cancelled: boolean }> }
    w.dev = { mid: { cancelled: true } }
    const res = await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'meeting-cancelled' })
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('rechnet mit dem verlegten Tag, nicht mit dem regulären', async () => {
    const w = week as { dev?: Record<string, { wd: number }> }
    w.dev = { mid: { wd: 5 } } // Freitag, 11.9. — nach Annas Abwesenheit
    const res = await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    const rows = writesTo('notifications')[0]?.body as { user_id: string }[]
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([U_ME, U_ABSENT, U_ORIG_ZWILL]))
  })

  /*
   * Die Abwesenheiten werden nie aufgeräumt, und PostgREST liefert je Abfrage
   * höchstens `max-rows` Zeilen — still. Bis zum 16.10.2026 las die Ersatzsuche
   * die der ganzen Versammlung: Hinter tausend älteren fehlte Annas, und sie
   * bekam „Ersatz gesucht", obwohl sie an dem Tag weg ist.
   */
  it('wer am Tag fehlt, wird auch hinter tausend älteren Abwesenheiten nicht gefragt (16.10.2026)', async () => {
    const alt = { person_id: 'p-unqual', from_date: '2025-01-06', to_date: '2025-01-10' }
    absences = [...Array.from({ length: MAX_ROWS }, () => alt), ...ABSENCES]
    const res = await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    const rows = writesTo('notifications')[0]?.body as { user_id: string }[]
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([U_ME, U_ORIG_ZWILL]))
  })

  it('eine Abwesenheit, die vor dem Tag beginnt und nach ihm endet, zählt', async () => {
    absences = [{ person_id: 'p-absent', from_date: '2026-08-24', to_date: '2026-09-30' }]
    const res = await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    const rows = writesTo('notifications')[0]?.body as { user_id: string }[]
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([U_ME, U_ORIG_ZWILL]))
  })
})

describe('substitute: seek darf nur auslösen, wen es angeht', () => {
  const seek = { action: 'seek', congregationId: CONG, taskKey: KEY }

  it('Fremder ohne eigene Absage → 403, niemand wird angepingt', async () => {
    // Sonst könnte jedes Mitglied für jeden beliebigen Slot behaupten lassen,
    // die eingeteilte Person könne nicht — per Push an alle Qualifizierten.
    const res = await call(seek, { auth: U_UNQUAL })
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'forbidden' })
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('auch ein Planer nicht — Zuteilen ist etwas anderes als Absagen', async () => {
    const res = await call(seek, { auth: U_ADMIN })
    expect(res.status).toBe(403)
    expect(writes).toEqual([])
  })

  it('die eingeteilte Person darf', async () => {
    const res = await call(seek, { auth: U_ORIG })
    expect(res.status).toBe(200)
  })

  it('wer abgesagt hat und inzwischen ersetzt ist, darf nicht — er spricht nicht für den Neuen', async () => {
    absagen = [{ user_id: U_UNQUAL, task_key: KEY }]
    const res = await call(seek, { auth: U_UNQUAL })
    expect(res.status).toBe(403)
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('der Namensvetter darf NICHT — der Platz trägt eine Id', async () => {
    /*
      **Id vor Name, auch hier.** Der Slot nennt `pid: 'p-orig'`; damit ist
      entschieden, wem er gehört, und der Anzeigename ist kein Anhalt mehr
      (`gehoertZu` in helpers.ts: „hat die Zuteilung eine Id, wird **nicht** auf
      den Namen zurückgefallen").

      Hier stand ein Oder — `slot.pid === id || slot.name === name`. Der
      Namensvetter kam damit durch und konnte für einen fremden Platz an alle
      Qualifizierten der Versammlung schicken lassen, „Otto Riginal kann
      nicht". Zwei Zeilen tiefer hält `istAbsager` die Regel längst richtig
      herum; die beiden widersprachen sich in derselben Funktion.
    */
    const res = await call(seek, { auth: U_ORIG_ZWILL })
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'forbidden' })
    expect(sentPush).toEqual([])
  })

  it('… ohne Id bleibt der Name der Anhalt — Altbestand geht weiter', async () => {
    // Gegenprobe: Die Absicherung darf den Weg nicht ganz zumauern. Wochen aus
    // der Zeit vor `pid` tragen nur einen Namen, und dort ist er alles, was es
    // gibt.
    week = {
      start: '2026-09-07',
      mid: { date: '7.–13. September', helpers: { [SVC]: [{ name: 'Otto Riginal' }] } },
      we: { date: '7.–13. September', helpers: {} },
    }
    const res = await call(seek, { auth: U_ORIG })
    expect(res.status).toBe(200)
  })
})

describe('substitute: „Doch bestätigen" zieht das Gesuch zurück (withdraw)', () => {
  const withdraw = { action: 'withdraw', taskKey: KEY }

  it('der Eingeteilte räumt „Ersatz gesucht" aus allen Glocken — und sonst nichts', async () => {
    /*
      Bis zum 25.9.2026 räumte nur `take` diese Zeilen (T86). Wer abgesagt
      hatte und doch konnte, ließ das Gesuch bei allen Angepingten stehen: Wer
      darauf tippte, fand einen Platz, der längst wieder besetzt war (T118).
    */
    const res = await call(withdraw, { auth: U_ORIG })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ ok: true, withdrawn: true })
    expect(writes.map((w) => [w.method, w.path.split('?')[0]])).toEqual([['DELETE', 'notifications']])
    const pfad = writes[0]!.path
    expect(filterWert(pfad, 'congregation_id')).toBe(CONG)
    expect(filterWert(pfad, 'task_key')).toBe(KEY)
    expect(filterWert(pfad, 'title')).toBe(TITEL_GESUCHT)
    expect(sentPush).toEqual([])
  })

  it('die Bestätigungen und die Woche bleiben unangetastet', async () => {
    // Das „bestätigt" schreibt der Client selbst (RLS erlaubt die eigene
    // Zeile); die Function nimmt nur die Gesuche in fremden Glocken zurück.
    await call(withdraw, { auth: U_ORIG })
    expect(writesTo('confirmations')).toEqual([])
    expect(writesTo('weeks')).toEqual([])
  })

  it('ein Fremder ohne eigene Absage → 403, nichts gelöscht', async () => {
    // Sonst könnte jedes Mitglied ein fremdes Gesuch beenden — und der Platz
    // bliebe unbesetzt, ohne dass es noch jemand sähe.
    const res = await call(withdraw, { auth: U_UNQUAL })
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'forbidden' })
    expect(writes).toEqual([])
  })

  it('wer abgesagt hat und inzwischen ersetzt ist, beendet das Gesuch des Neuen nicht', async () => {
    absagen = [{ user_id: U_UNQUAL, task_key: KEY }]
    const res = await call(withdraw, { auth: U_UNQUAL })
    expect(res.status).toBe(403)
    expect(writes).toEqual([])
  })
})

describe('substitute: zwei Übernahmen gleichzeitig', () => {
  it('der Zweite bekommt 409 und löscht nichts', async () => {
    // Zwischen Lesen und Schreiben trägt sich jemand anderes ein. Ohne
    // Bedingung beim Schreiben hätte der Zweite den Ersten überschrieben —
    // und mit `DELETE confirmations?task_key=…` dessen Bestätigung gelöscht.
    konkurrent = () => {
      const w = week as { mid: { helpers: Record<string, { name?: string; pid?: string }[]> } }
      w.mid.helpers[SVC]![0] = { name: 'Karl Onto', pid: 'p-noacct' }
    }
    const res = await call(take())
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'slot-taken' })
    // Der Slot gehört weiterhin dem Ersten …
    expect(gespeicherterName()).toBe('Karl Onto')
    // … und seine Bestätigung ist unangetastet.
    expect(writesTo('confirmations')).toEqual([])
    expect(writesTo('notifications')).toEqual([])
  })

  it('ohne Wettlauf schreibt die Übernahme wie bisher durch', async () => {
    const res = await call(take())
    expect(res.status).toBe(200)
    expect(gespeicherterName()).toBe('Ich Selbst')
  })

  it('ändert der Admin dieselbe Woche zwischen Lesen und Schreiben, bleibt seine Änderung stehen (14.10.2026)', async () => {
    // Bis zum 14.10.2026 hing die Bedingung nur am Namen in diesem einen
    // Platz: Die Übernahme schrieb die ganze gelesene Woche zurück — samt dem
    // alten Stand jedes anderen Platzes, den der Admin gerade besetzt hatte.
    type Wochenstand = { we: { helpers: Record<string, { name?: string }[]> } }
    konkurrent = () => {
      ;(week as Wochenstand).we.helpers[SVC] = [{ name: 'Paul Aner' }]
    }
    const res = await call(take())
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'slot-taken' })
    expect((week as Wochenstand).we.helpers[SVC]?.[0]?.name).toBe('Paul Aner')
    expect(gespeicherterName()).toBe('Otto Riginal')
    expect(writesTo('confirmations')).toEqual([])
  })
})

describe('substitute: Positivfall als Gegenprobe', () => {
  // Ohne diesen Test könnten alle Negativtests bestehen, obwohl die Function
  // gar nichts tut (z. B. weil das Fixture nicht greift).
  it('qualifiziertes Mitglied übernimmt: Slot umgeschrieben, Bestätigung gesetzt', async () => {
    const vorher = stand
    const res = await call(take())
    expect(res.status).toBe(200)
    // Mit beiden Ständen (15.10.2026): Der Client übernimmt den neuen, wenn der
    // alte seiner war — sonst meldete seine nächste Änderung derselben Woche
    // einen Konflikt, den es nicht gab.
    await expect(res.json()).resolves.toEqual({ ok: true, taken: true, woche: WI, vorher, stand: `${vorher}+1` })
    expect(savedSlotName()).toBe('Ich Selbst')

    expect(writesTo('weeks')[0]?.method).toBe('PATCH')
    // alte Bestätigung weg, eigene „bestätigt" gesetzt
    expect(writesTo('confirmations').map((w) => w.method)).toEqual(['DELETE', 'POST'])
    const conf = writesTo('confirmations')[1]?.body as { user_id: string; status: string }[]
    expect(conf[0]).toMatchObject({ user_id: U_ME, status: 'bestätigt' })
    // Die Suche ist beendet: „Ersatz gesucht" verschwindet aus den Glocken
    // aller Qualifizierten (T86) — vorher blieb die Zeile stehen, obwohl es
    // nichts mehr zu übernehmen gab.
    expect(writesTo('notifications').map((w) => w.method)).toEqual(['DELETE', 'POST'])
    expect(writesTo('notifications')[0]?.path).toContain('task_key=eq.')
    expect(writesTo('notifications')[0]?.path).toContain('Ersatz')
    // Ursprungsperson, Admin und Planer werden informiert — wer zuteilt, sucht
    // auch den Ersatz (4.10.2026).
    const rows = writesTo('notifications')[1]?.body as { user_id: string }[]
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([U_ORIG, U_ADMIN, U_ZUTEILER]))
  })
})

/*
 * **Einspringen nach derselben Regel, nach der die App anbietet**
 * (`uebernahmeHindernis`). `take` prüfte nur den Bereich: Wer an dem Tag
 * abwesend war, wer schon auf dem anderen Platz desselben Dienstes stand oder
 * wer für gestern tippte, kam durch — die App hätte ihm das Gesuch gar nicht
 * gezeigt.
 */
describe('substitute: take prüft, was die App beim Anbieten prüft', () => {
  it('wer an dem Tag abwesend ist → 409 absent, nichts geschrieben', async () => {
    const res = await call(take(), { auth: U_ABSENT })
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'absent' })
    expect(writes).toEqual([])
  })

  it('wer schon auf dem anderen Platz des Dienstes steht → 403 not-offered', async () => {
    ;(week as { mid: { helpers: Record<string, unknown[]> } }).mid.helpers[SVC]!.push({ name: 'Ich Selbst', pid: 'p-me' })
    const res = await call(take())
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'not-offered' })
    expect(writes).toEqual([])
  })

  it('für eine Zusammenkunft, die vorbei ist → 409 past', async () => {
    vi.setSystemTime(new Date('2026-09-09T10:00:00Z'))
    const res = await call(take({ heute: '2026-09-09' }))
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'past' })
    expect(writes).toEqual([])
  })

  it('nach einem Wechsel der Regelzeit zählt der Tag dieser Woche (13.11.2026)', async () => {
    // Seit dieser Woche am Donnerstag: Am Mittwoch ist die Zusammenkunft noch
    // nicht vorbei — nach dem alten Dienstag wäre sie es (Fall darüber).
    zeitenAb = [{ ab: WI, tab: 'mid', wd: 4, time: '19:30' }]
    vi.setSystemTime(new Date('2026-09-09T10:00:00Z'))
    const res = await call(take({ heute: '2026-09-09' }))
    expect(res.status).toBe(200)
  })

  it('ein zweiter Aufruf nach dem eigenen Übernehmen: nichts zu tun — über die Id, nicht den Namen', async () => {
    ;(week as { mid: { helpers: Record<string, unknown[]> } }).mid.helpers[SVC]![0] = { name: 'Ich Selbst (alt)', pid: 'p-me' }
    const res = await call(take())
    await expect(res.json()).resolves.toEqual({ ok: true, already: true })
    expect(writes).toEqual([])
  })
})

describe('substitute: seek erreicht, wer übernehmen dürfte', () => {
  it('wer schon auf dem anderen Platz des Dienstes steht, bekommt das Gesuch nicht', async () => {
    const vorher = await call({ action: 'seek', taskKey: KEY }, { auth: U_ORIG })
    const alle = ((await vorher.json()) as { notified: number }).notified
    writes = []
    ;(week as { mid: { helpers: Record<string, unknown[]> } }).mid.helpers[SVC]!.push({ name: 'Ich Selbst', pid: 'p-me' })
    const res = await call({ action: 'seek', taskKey: KEY }, { auth: U_ORIG })
    const zeilen = (writesTo('notifications').find((w) => w.method === 'POST')?.body ?? []) as { user_id: string }[]
    expect(zeilen.map((z) => z.user_id)).not.toContain(U_ME)
    expect(((await res.json()) as { notified: number }).notified).toBe(alle - 1)
  })
})

/**
 * **Wer verdrängt wurde, erfährt es — über die Id, nicht über den Namen.**
 *
 * Der Slot trägt eine `pid`; gesucht wurde die Ursprungsperson trotzdem mit
 * `persons.find((p) => displayName(p) === originalName)`. Gibt es einen
 * Namensvetter, entschied die Reihenfolge der Personenliste, wer die Nachricht
 * bekommt — und wenn der Vetter kein Konto hat, bekam sie **niemand**: Der
 * Eingeteilte verlor seinen Platz, ohne es zu erfahren.
 *
 * Dieselbe Grenze wie in `send-plan`, `send-reminders` und `idAufloeser`: Trägt
 * die Zuteilung eine Id, gilt sie — der Name ist dann kein schwächerer Anhalt,
 * sondern keiner.
 */
describe('substitute: die Id entscheidet, wer verdrängt wurde', () => {
  it('„Ersatz gefunden" erreicht den Eingeteilten, nicht den Namensvetter', async () => {
    await call(take())
    const rows = writesTo('notifications')[1]?.body as { user_id: string }[]
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([U_ORIG, U_ADMIN, U_ZUTEILER]))
  })
})

describe('substitute: Meldungen sind übersetzbar (T24)', () => {
  // Titel und Rumpf waren fest deutsch und dynamisch — sie konnten weder über
  // NOTIF_TITLE_KEY noch über den Fragment-Übersetzer laufen. Glocke UND Push
  // erschienen deshalb in allen 33 Sprachen deutsch.
  it('Glocken-Titel ist der feste, kanonisch deutsche Schlüssel', async () => {
    await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    const rows = writesTo('notifications')[0]?.body as
      { title: string; body: string; task_key?: string }[]
    expect(rows[0]!.title).toBe('Ersatz gesucht') // ohne Dienstnamen
    // Rumpf nur aus ' · '-Atomen, die der Fragment-Übersetzer erledigt.
    expect(rows[0]!.body).toBe(`Mikrofone · ${TERMIN} · ${alsFreitext('Otto Riginal')}`)
    // Die Zeile weiß, worum es geht — sonst ließe sie sich
    // später weder aufräumen noch als abgelaufen erkennen.
    expect(rows[0]!.task_key).toBe(KEY)
  })

  it('nennt den Termin, nicht die Wochenspanne', async () => {
    /*
      Importierte Wochen tragen im `date`-Feld die Überschrift der
      jw.org-Seite: „7.–13. September" — weder Wochentag noch Uhrzeit (B4).
      Genau das stand vorher in beiden Meldungen dieser Function, während die
      App daneben „Dienstag, 8. September · 19:00" zeigte. Wer „Ersatz gesucht"
      bekam, wusste damit nicht, ob es um die Zusammenkunft unter der Woche
      oder die am Wochenende geht.

      Gegenstück zu „send-reminders: Termin statt Wochenspanne im Text".
    */
    await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    const rows = writesTo('notifications')[0]?.body as { body: string }[]
    expect(rows[0]!.body).toContain(TERMIN)
    expect(rows[0]!.body).not.toContain('7.–13.')
  })

  it('dasselbe beim Einspringen', async () => {
    await call(take())
    // [0] ist das Aufräumen der Suche (DELETE), [1] die neue Mitteilung.
    const rows = writesTo('notifications')[1]?.body as { title: string; body: string }[]
    expect(rows[0]!.title).toBe('Ersatz gefunden')
    expect(rows[0]!.body).toBe(`Mikrofone · ${TERMIN} · ${alsFreitext('Ich Selbst')}`)
  })

  /*
   * **„Übersetzbar" ist eine Behauptung — hier wird sie gemessen.**
   *
   * Die beiden Prüfungen oben halten die Form fest: fester Titel, Rumpf aus
   * ' · '-Atomen. Ob der Fragment-Übersetzer diese Atome auch **kennt**, stand
   * darin nicht. Genau daran hing die Sache schon einmal: Die Wörterbücher
   * waren aus den eigenen Vorgaben gefüllt worden statt aus dem, was der Code
   * erzeugt — „vor 2 Std." war übersetzt, „vor 3 Std." nicht.
   *
   * Deshalb läuft der tatsächlich geschriebene Rumpf hier durch **jede** andere
   * App-Sprache, Atom für Atom, so wie die Glocke ihn zeigt.
   */
  it.each(APP_LANGS.map((l) => l.code).filter((c) => c !== 'de'))(
    '%s: jedes Atom des Rumpfs wird übersetzt',
    async (code) => {
      await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
      const rows = writesTo('notifications')[0]?.body as { title: string; body: string }[]
      const tr = makeTr(code)
      // „Otto Riginal" ist ein Name und bleibt; „19:00" ist eine Uhrzeit.
      const NAME = 'Otto Riginal'
      const atome = (rows[0]?.body ?? '').split(' · ').filter((a) => a && a !== NAME && !/^\d/.test(a))
      expect(atome.length, `${code}: nichts zu prüfen`).toBeGreaterThan(1)
      const deutsch = atome.filter((a) => tr(a) === a)
      expect(deutsch, `${code}: ${deutsch.join(', ')}`).toEqual([])
    },
  )

  beforeAll(async () => {
    // Ohne Nachladen liefert `dict()` den EN-Rückfall: Der Titel wäre dann
    // englisch statt koreanisch — und der Vergleich „nicht deutsch" ginge
    // trotzdem durch. Genau dieser stille Rückfall ließ 92 Schlüssel
    // monatelang englisch dastehen.
    await Promise.all(APP_LANGS.map(({ code }) => loadOverlay(code)))
  })

  it.each(APP_LANGS.map((l) => l.code).filter((c) => c !== 'de'))(
    '%s: und der Titel findet seinen Wörterbuch-Schlüssel',
    async (code) => {
      // Die Glocke übersetzt den Titel nicht über den Fragment-Übersetzer,
      // sondern über NOTIF_TITLE_KEY — eine zweite Zuordnung, die mit dem
      // Wortlaut der Function übereinstimmen muss.
      await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
      const rows = writesTo('notifications')[0]?.body as { title: string }[]
      const key = NOTIF_TITLE_KEY[rows[0]?.title ?? '']
      expect(key, `kein Schlüssel für „${rows[0]?.title}"`).toBeDefined()
      const text = dict(code)[key as keyof ReturnType<typeof dict>]
      expect(text, `${code}/${key}`).toBeTruthy()
      expect(text, `${code}/${key} blieb deutsch`).not.toBe(dict('de')[key as keyof ReturnType<typeof dict>])
    },
  )
})

/*
 * **Wohin ein Klick auf die Meldung führt** (T109).
 *
 * „Ersatz gesucht" soll beim Bereich Einspringen landen — dort steht das
 * Gesuch, und nur dort lässt es sich übernehmen. „Ersatz gefunden" dagegen
 * führt zu den Aufgaben wie bisher: Es gibt nichts mehr zu übernehmen.
 *
 * Gelesen wird der Link mit dem Parser der App (`src/app/deeplink.ts`) — das
 * ist der Gleichlauf: Die Function baut genau den Link, den der Client
 * versteht. Ein Tippfehler im Zusatz fiele sonst nirgends auf, der Klick
 * öffnete die Seite einfach oben.
 */
describe('substitute: der Klick auf „Ersatz gesucht" landet beim Einspringen', () => {
  const ABO_ORIG = { user_id: U_ORIG, endpoint: 'https://push.test/orig', p256dh: 'k', auth: 'a' }
  const ziele = () => sentPush.map((p) => (JSON.parse(p.payload) as { url: string }).url)

  // Otto bekommt ein Abo, damit auch „Ersatz gefunden" einen Push erzeugt.
  mitVersand(ABO_ORIG)

  it('„Ersatz gesucht" führt zum Bereich Einspringen auf „Freie Plätze"', async () => {
    // Der Push nennt noch „Meine Aufgaben", wo das Einspringen bis zum
    // 24.10.2026 stand (T134); die App führt ihn weiter (`deeplink.ts`).
    const res = await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    expect(ziele()).toHaveLength(1) // nur ich habe ein Abo unter den Gefragten
    const [ziel] = ziele()
    expect(parseGoTarget(ziel!)).toBe('freie')
    expect(parseGoAbschnitt(ziel!)).toBe('einspringen')
  })

  it('der Rumpf kommt in der Sprache des Geräts an, nicht kanonisch deutsch', async () => {
    // Bis zum 26.9.2026 übersetzte der Versand nur den Titel: Unter „Substitute
    // needed" stand „Mikrofone · Dienstag, 8. September · 19:00". Die Glocke
    // übersetzt beim Anzeigen, der Push nicht mehr — dort zählt, was ankommt.
    const ABO_EN = { user_id: U_ME, endpoint: 'https://push.test/me-en', p256dh: 'k', auth: 'a', lang: 'en' }
    SUBS.push(ABO_EN)
    try {
      const res = await call({ action: 'seek', congregationId: CONG, taskKey: KEY }, { auth: U_ORIG })
      expect(res.status).toBe(200)
      expect(zustellungAn(ABO_EN.endpoint)).toMatchObject({
        title: 'Substitute needed',
        body: 'Microphones · Tuesday, September 8 · 19:00 · Otto Riginal',
      })
      // Das Abo ohne Sprache bleibt deutsch — aber ohne die unsichtbaren
      // Freitext-Marken um den Namen.
      expect(zustellungAn('https://push.test/me')?.body).toBe(`Mikrofone · ${TERMIN} · Otto Riginal`)
    } finally {
      SUBS.splice(SUBS.indexOf(ABO_EN), 1)
    }
  })

  it('„Ersatz gefunden" führt zu den Aufgaben, ohne Sprung — zu übernehmen gibt es nichts mehr', async () => {
    const res = await call(take())
    expect(res.status).toBe(200)
    expect(ziele()).toHaveLength(1) // Otto; der Planer hat kein Abo
    const [ziel] = ziele()
    expect(parseGoTarget(ziel!)).toBe('aufgaben')
    expect(parseGoAbschnitt(ziel!)).toBeNull()
  })
})

/*
 * **Mehrere Absagen, ein Push je Planer** (Betreiber, 14.11.2026). Wer eine
 * Abwesenheit einträgt, sagt alles darin in einem Aufruf ab (`absage.ts`).
 * Hier durch die echte index.ts: Der Versand (`pushen`) übersetzt die
 * Sammelmeldung je Gerät, Termin und Aufgabe für sich.
 */
describe('substitute: mehrere Absagen, ein Push je Planer', () => {
  const ABO_ADMIN = { user_id: U_ADMIN, endpoint: 'https://push.test/admin', p256dh: 'k', auth: 'a', lang: 'en' }
  const ABO_ZUTEILER = { user_id: U_ZUTEILER, endpoint: 'https://push.test/zuteiler', p256dh: 'k', auth: 'a' }
  const LESUNG = `${WI}|mid|part|k3|0`
  const BESPRECHUNG = `${WI}|mid|part|k4|0`

  mitVersand(ABO_ADMIN, ABO_ZUTEILER)

  beforeEach(() => {
    // Otto steht an zwei Programmpunkten und am Mikrofon.
    week = {
      start: WI,
      mid: {
        date: '7.–13. September',
        sections: [
          { label: 'SCHÄTZE AUS GOTTES WORT', items: [
            { iid: 'k3', title: 'Bibellesung', names: [{ name: 'Otto Riginal', pid: 'p-orig', bereichsKey: 'bibellesung' }] },
            { iid: 'k4', title: 'Platzhalter-Besprechung', names: [{ name: 'Otto Riginal', pid: 'p-orig', bereichsKey: 'besprechung' }] },
          ] },
        ],
        helpers: { [SVC]: [{ name: 'Otto Riginal', pid: 'p-orig' }] },
      },
      we: { date: '7.–13. September', helpers: {} },
    }
  })

  it('je Platz eine Zeile in der Glocke, je Gerät ein Push — in seiner Sprache, der Name vorn', async () => {
    const res = await call({ action: 'absage', taskKeys: [LESUNG, BESPRECHUNG, KEY], heute: HEUTE }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ ok: true, gemeldet: 2 })
    const zeilen = writesTo('notifications').flatMap((w) => w.body as { user_id: string; task_key: string }[])
    expect(zeilen.map((z) => `${z.task_key} ${z.user_id}`).sort()).toEqual(
      [LESUNG, BESPRECHUNG, KEY].flatMap((k) => [`${k} ${U_ADMIN}`, `${k} ${U_ZUTEILER}`]).sort(),
    )
    // Zwei Geräte, zwei Zustellungen — nicht je Platz eine. Der Hilfsdienst fehlt
    // darin: Dort sucht die App selbst Ersatz.
    expect(sentPush.map((p) => p.endpoint).sort()).toEqual([ABO_ADMIN.endpoint, ABO_ZUTEILER.endpoint].sort())
    expect(zustellungAn(ABO_ADMIN.endpoint)).toMatchObject({
      title: 'Can’t take part',
      body: 'Otto Riginal — Tuesday, September 8 · 19:00: Bible Reading · Tuesday, September 8 · 19:00: Platzhalter-Besprechung',
      tag: LESUNG,
    })
    expect(zustellungAn(ABO_ZUTEILER.endpoint)).toMatchObject({
      title: 'Verhinderung gemeldet',
      body: `Otto Riginal — ${TERMIN}: Bibellesung · ${TERMIN}: Platzhalter-Besprechung`,
    })
  })

  it('eine ältere App meldet je Platz mit `taskKey` — das geht weiter', async () => {
    const res = await call({ action: 'absage', taskKey: LESUNG, heute: HEUTE }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    expect(zustellungAn(ABO_ZUTEILER.endpoint)?.body).toBe(`Bibellesung · ${TERMIN} · Otto Riginal`)
  })
})

/* ---- Ränder ---------------------------------------------------------------- */

describe('substitute: Ränder der Anfrage', () => {
  it('der Vorabruf des Browsers (OPTIONS) bekommt die CORS-Freigabe — ohne Anmeldung', async () => {
    // Ohne diese Antwort blockiert der Browser „Ich springe ein", bevor der
    // Aufruf die Function erreicht.
    const res = await handler(new Request('https://fn.test/substitute', { method: 'OPTIONS' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(writes).toEqual([])
  })

  it('„fill" ohne Schlüssel ist eine schlechte Anfrage — nichts geschrieben', async () => {
    const res = await call({ action: 'fill' })
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toEqual({ error: 'bad-request' })
    expect(writes).toEqual([])
  })

  it('scheitert eine Abfrage, antwortet die Function 500 — ohne Pfad und Rumpf von PostgREST', async () => {
    kaputt = new Set(['persons'])
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const res = await call({ action: 'seek', taskKey: KEY }, { auth: U_ORIG })
      expect(res.status).toBe(500)
      const text = await res.text()
      expect(JSON.parse(text)).toEqual({ error: 'server-error' })
      expect(text).not.toContain('persons')
      expect(protokoll).toHaveBeenCalledWith('substitute:', expect.stringContaining('does not exist'))
      expect(writes).toEqual([])
    } finally {
      protokoll.mockRestore()
    }
  })
})

/**
 * **Kann niemand einspringen, geht auch nichts hinaus.** Alle, die den Dienst
 * können, fehlen an dem Tag. Dann gibt es niemanden zu fragen — und keine
 * leere Mitteilungs-Anfrage an die Datenbank. Die Gegenprobe ohne diese
 * Abwesenheiten steht oben („weder den Absagenden noch …": zwei Gefragte).
 */
describe('substitute: Gesuch ohne möglichen Vertreter', () => {
  it('niemand gefragt, keine Mitteilung, kein Push — die Antwort sagt 0', async () => {
    absences.push(
      { person_id: 'p-me', from_date: '2026-09-08', to_date: '2026-09-08' },
      { person_id: 'p-orig-zwill', from_date: '2026-09-01', to_date: '2026-09-30' },
    )
    const res = await call({ action: 'seek', taskKey: KEY }, { auth: U_ORIG })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ ok: true, notified: 0 })
    expect(writesTo('notifications')).toEqual([])
    expect(sentPush).toEqual([])
  })
})

/**
 * **Wer verdrängt wurde, wenn der Platz keine brauchbare Id trägt.**
 *
 * Trägt der Platz keine Id (Altbestand), ist der Name der Weg zur Person. Trägt
 * er eine, die ins Leere führt (Person gelöscht), ist niemand zu erreichen —
 * dann gerade **nicht** über den Namen: Der fände einen Namensvetter
 * (`p-orig-zwill` steht vor `p-orig`) und schickte ihm „Ersatz gefunden" für
 * einen Platz, den er nie hatte.
 */
describe('substitute: „Ersatz gefunden" ohne brauchbare Id im Platz', () => {
  const rows = () => (writesTo('notifications').find((w) => w.method === 'POST')?.body ?? []) as { user_id: string }[]

  it('Altbestand ohne Id: der Verdrängte wird über den Namen gefunden', async () => {
    week = {
      start: '2026-09-07',
      mid: { date: '7.–13. September', helpers: { [SVC]: [{ name: 'Anna Bwesend' }] } },
      we: { date: '7.–13. September', helpers: {} },
    }
    absagen = [{ user_id: U_ABSENT, task_key: KEY }]
    const res = await call(take())
    expect(res.status).toBe(200)
    expect(new Set(rows().map((r) => r.user_id))).toEqual(new Set([U_ABSENT, U_ADMIN, U_ZUTEILER]))
  })

  it('Id einer gelöschten Person: niemand hat dort abgesagt — nichts zu übernehmen, auch nicht über den Namen', async () => {
    week = {
      start: '2026-09-07',
      mid: { date: '7.–13. September', helpers: { [SVC]: [{ name: 'Otto Riginal', pid: 'p-geloescht' }] } },
      we: { date: '7.–13. September', helpers: {} },
    }
    const res = await call(take())
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'not-sought' })
    expect(writes).toEqual([])
  })
})

describe('substitute: ein inzwischen gelöschter Dienst', () => {
  it('die Meldung nennt seinen Schlüssel statt nichts — Termin und Name bleiben', async () => {
    // Zwischen Zuteilen und Absagen kann der Admin den Dienst entfernt haben;
    // die Woche trägt den Platz noch. Ohne Rückfall fehlte das erste Atom, und
    // die Gefragten läsen nur einen Termin und einen Namen.
    const dienst = SERVICES.splice(0, 1)
    try {
      const res = await call({ action: 'seek', taskKey: KEY }, { auth: U_ORIG })
      expect(res.status).toBe(200)
      const zeilen = writesTo('notifications')[0]?.body as { body: string }[]
      expect(zeilen[0]?.body.startsWith(`${SVC} · ${TERMIN} · `)).toBe(true)
    } finally {
      SERVICES.unshift(...dienst)
    }
  })
})

describe('substitute: die Absage des Vorgängers nimmt niemandem den Platz weg', () => {
  const neuBesetzt = (slot: { name: string; pid?: string }): void => {
    ;(week as { mid: { helpers: Record<string, unknown[]> } }).mid.helpers[SVC] = [slot]
  }

  it.each([
    ['mit Person-Id', { name: 'Paul Aner', pid: 'p-admin' }],
    ['ohne Id, über den Namen', { name: 'Paul Aner' }],
  ])('der Planer hat neu eingeteilt (%s): Ottos alte Absage zählt nicht', async (_, slot) => {
    neuBesetzt(slot)
    const res = await call(take())
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toEqual({ error: 'not-sought' })
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
  })

  it.each([
    ['mit Person-Id', { name: 'Paul Aner', pid: 'p-admin' }],
    ['ohne Id, über den Namen', { name: 'Paul Aner' }],
  ])('Gegenprobe (%s): sagt der Neue selbst ab, geht das Einspringen', async (_, slot) => {
    neuBesetzt(slot)
    absagen = [{ user_id: U_ORIG, task_key: KEY }, { user_id: U_ADMIN, task_key: KEY }]
    expect((await call(take())).status).toBe(200)
    expect(savedSlotName()).toBe('Ich Selbst')
  })
})

describe('substitute: ein Platz hinter der verkleinerten Platzzahl wird nicht vergeben', () => {
  const HINTEN = `${WI}|mid|helper|${SVC}|1`
  const zweiPlaetze = (): void => {
    ;(week as { mid: { helpers: Record<string, unknown[]> } }).mid.helpers[SVC] = [
      { name: 'Uwe Nqual', pid: 'p-unqual' },
      { name: 'Otto Riginal', pid: 'p-orig' },
    ]
    absagen = [{ user_id: U_ORIG, task_key: HINTEN }]
  }
  const mitPlatzzahl = async (count: number, lauf: () => Promise<void>): Promise<void> => {
    const vorher = SERVICES[0]!.count
    SERVICES[0]!.count = count
    try {
      await lauf()
    } finally {
      SERVICES[0]!.count = vorher
    }
  }

  it.each([
    ['take', U_ME],
    ['seek', U_ORIG],
  ])('%s → 404, nichts geschrieben und niemand benachrichtigt', async (action, wer) => {
    zweiPlaetze()
    await mitPlatzzahl(1, async () => {
      const res = await call({ action, taskKey: HINTEN, heute: HEUTE }, { auth: wer })
      expect(res.status).toBe(404)
      await expect(res.json()).resolves.toEqual({ error: 'slot-not-found' })
      expect(writes).toEqual([])
      expect(sentPush).toEqual([])
    })
  })

  it('zurückziehen geht weiter — es räumt nur auf', async () => {
    zweiPlaetze()
    await mitPlatzzahl(1, async () => {
      expect((await call({ action: 'withdraw', taskKey: HINTEN }, { auth: U_ORIG })).status).toBe(200)
    })
  })

  it('Gegenprobe: bei zwei Plätzen ist derselbe zu übernehmen', async () => {
    zweiPlaetze()
    expect((await call(take({ taskKey: HINTEN }))).status).toBe(200)
  })
})

describe('substitute: wer eingesprungen ist, löst im Versand-Tagebuch den Verdrängten ab', () => {
  it('er steht mit Person und Konto darin — auch wenn seine Zusage später verfällt, weiß er vom Platz', async () => {
    expect((await call(take())).status).toBe(200)
    const [eintrag] = writesTo('assignment_log')
    expect(eintrag?.method).toBe('POST')
    // Ohne die Spalten der Eindeutigkeit verwürfe eine schon stehende Zeile den Eintrag.
    expect(eintrag?.path).toBe('assignment_log?on_conflict=congregation_id,task_key,name')
    expect(eintrag?.body).toEqual([
      { congregation_id: CONG, task_key: KEY, name: 'Ich Selbst', person_id: 'p-me', user_id: U_ME },
    ])
  })

  it('an dem Platz bleibt nur seine Zeile — sonst meldete „Plan senden" den Verdrängten nach dem Zurückteilen nie', async () => {
    expect((await call(take())).status).toBe(200)
    // Erst nach der neuen Zeile: Dazwischen darf die Woche nicht als ungesendet gelten.
    expect(writesTo('assignment_log').map((w) => w.method)).toEqual(['POST', 'DELETE'])
    const pfad = writesTo('assignment_log')[1]!.path
    expect(filterWert(pfad, 'congregation_id')).toBe(CONG)
    expect(filterWert(pfad, 'task_key')).toBe(KEY)
    // Alle außer seiner: In der Woche kann der Verdrängte noch unter einem alten Namen stehen.
    expect(filterWert(pfad, 'name', 'neq')).toBe('Ich Selbst')
    expect(filterWert(pfad, 'name')).toBeNull()
  })

  it('Gegenprobe: eine abgewiesene Übernahme lässt das Tagebuch stehen', async () => {
    absagen = []
    await call(take())
    expect(writesTo('assignment_log')).toEqual([])
  })
})

describe('substitute: „Ersatz gesucht" geht je offenem Gesuch einmal hinaus', () => {
  mitVersand({ user_id: U_ORIG_ZWILL, endpoint: 'https://push.test/zwill', p256dh: 'k', auth: 'a' })
  const seek = { action: 'seek', taskKey: KEY }
  const gesuche = (): number => writesTo('notifications').filter((w) => w.method === 'POST').length

  it('ein zweiter Aufruf schickt weder Glocke noch Push', async () => {
    await call(seek, { auth: U_ORIG })
    const zugestellt = sentPush.length
    expect(zugestellt).toBeGreaterThan(0)
    const res = await call(seek, { auth: U_ORIG })
    await expect(res.json()).resolves.toEqual({ ok: true, notified: 0 })
    expect(gesuche()).toBe(1)
    expect(sentPush).toHaveLength(zugestellt)
  })

  it('nach „Doch bestätigen" sucht eine neue Absage wieder', async () => {
    await call(seek, { auth: U_ORIG })
    await call({ action: 'withdraw', taskKey: KEY }, { auth: U_ORIG })
    await call(seek, { auth: U_ORIG })
    expect(gesuche()).toBe(2)
  })

  it('ein stehengebliebenes Gesuch des Vorgängers hält das des Neuen nicht auf', async () => {
    await call(seek, { auth: U_ORIG })
    ;(week as { mid: { helpers: Record<string, unknown[]> } }).mid.helpers[SVC] = [{ name: 'Paul Aner', pid: 'p-admin' }]
    await call(seek, { auth: U_ADMIN })
    expect(gesuche()).toBe(2)
  })

  it.each([
    ['nach der Zusammenkunft', '2026-09-10', 0],
    ['am Tag selbst', '2026-09-08', 1],
  ])('%s (%s): %i-mal gesucht', async (_, tag, mal) => {
    vi.setSystemTime(new Date(`${tag}T10:00:00Z`))
    expect((await call(seek, { auth: U_ORIG })).status).toBe(200)
    expect(gesuche()).toBe(mal)
  })
})

describe('substitute: der Absage-Push nennt das Bibelbuch in der Sprache des Geräts', () => {
  mitVersand({ user_id: U_ADMIN, endpoint: 'https://push.test/admin', p256dh: 'k', auth: 'a', lang: 'en' } as (typeof SUBS)[number])

  it('„Jeremiah", nicht „Jeremia"', async () => {
    week = {
      start: '2026-09-07',
      mid: {
        date: '7.–13. September',
        sections: [{ label: 'SCHÄTZE AUS GOTTES WORT', items: [{ iid: 'k3', title: 'Bibellesung · Jeremia 32:6-18', names: [{ name: 'Ich Selbst', pid: 'p-me' }] }] }],
        helpers: {},
      },
      we: { date: '7.–13. September', sections: [], helpers: {} },
    }
    await call({ action: 'absage', taskKeys: [`${WI}|mid|part|k3|0`], heute: HEUTE })
    expect(zustellungAn('https://push.test/admin')?.body).toContain('Jeremiah 32:6-18')
  })
})
