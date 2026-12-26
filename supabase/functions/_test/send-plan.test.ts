/*
 * Tests der Edge Function `send-plan` — „Plan senden" (T99).
 *
 * Sie ist die Stelle, an der die eingeteilte Person überhaupt von ihrer
 * Zuteilung erfährt. Bis dahin ging die Mitteilung „Zuteilung gesendet" an die
 * **Planer**, nicht an sie; sie erfuhr es frühestens über die zeitliche
 * Erinnerung, also `first` Tage vor der Zusammenkunft.
 *
 * Zwei Sorten von Fehlern kosten hier etwas, und beide sind still:
 *
 *  - **zu wenig**: Ein Platz wird übergangen, und jemand steht am Dienstag
 *    ahnungslos da. Nichts schlägt fehl — es geht nur eine Nachricht weniger
 *    hinaus.
 *  - **zu viel**: Wer schon Bescheid weiß, bekommt es noch einmal. Nach zwei
 *    Nachbesserungen hat die ganze Versammlung dieselbe Nachricht dreimal.
 *
 * Dazu die Sicherheitsgrenze: Die Function läuft mit der Service-Role und darf
 * deshalb nur einem **Planer** der eigenen Versammlung gehorchen.
 *
 * Aufbau wie substitute.test.ts: die echte index.ts wird geladen (`Deno` als
 * Global, `fetch` simuliert Auth und REST, web-push per Stub).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { reset as resetPush, sent as sentPush } from './web-push.stub'
import { TITEL_ENTZUG, TITEL_ZUTEILUNG } from '../send-plan/texte.ts'
import { pushTexte, TITEL_ERINNERUNG } from '../send-reminders/texte.ts'
import {
  filterWert,
  jsonRes,
  likeMuster,
  nurSpalten,
  ohneFragment,
  passtAufMuster,
  schreibZugriff,
} from './attrappe.ts'

/* ---- Fixture ------------------------------------------------------------- */

const SUPABASE_URL = 'https://test.supabase.co'
const CONG = 'cong-1'
const WOCHE = '2026-09-07' // Montag; mid = Di 8.9., we = So 13.9.
const ARCHIV = '2026-08-31' // die Woche davor — vorbei, nie zu lesen
const SVC = 'mikro'

const U_PLANER = 'user-planer'
const U_ANNA = 'user-anna'
const U_BERND = 'user-bernd'
const U_FREMD = 'user-fremd' // Planer einer ANDEREN Versammlung
const U_MITGLIED = 'user-mitglied' // Mitglied ohne Planer-Recht
const U_AUFSEHER = 'user-aufseher' // leitet Gruppe g1, kein Planer
const U_ZUTEILER = 'user-zuteiler' // Planer (4.10.2026): teilt zu und sendet, ist nicht Admin
const U_TIM_A = 'user-tim-a' // zwei Konten, ein Anzeigename
const U_TIM_B = 'user-tim-b'
/** Mitglied, dessen Konto (noch) mit keiner Person verknüpft ist — kein Planer. */
const U_OHNE_PERSON = 'user-ohne-person'

const MEMBERS = [
  { user_id: U_PLANER, person_id: 'p-planer', admin: true, congregation_id: CONG },
  { user_id: U_ANNA, person_id: 'p-anna', admin: false, congregation_id: CONG },
  { user_id: U_BERND, person_id: 'p-bernd', admin: false, congregation_id: CONG },
  { user_id: U_MITGLIED, person_id: 'p-mit', admin: false, congregation_id: CONG },
  { user_id: U_AUFSEHER, person_id: 'p-aufseher', admin: false, congregation_id: CONG },
  { user_id: U_ZUTEILER, person_id: 'p-zut', admin: false, zuteiler: true, congregation_id: CONG },
  { user_id: U_FREMD, person_id: 'p-fremd', admin: true, congregation_id: 'cong-2' },
  { user_id: U_TIM_A, person_id: 'p-tim-a', admin: false, congregation_id: CONG },
  // ZULETZT: Über den Namen gewinnt der letzte Eintrag. Am Namen allein landete
  // die Nachricht für Tim A also immer hier bei Tim B.
  { user_id: U_TIM_B, person_id: 'p-tim-b', admin: false, congregation_id: CONG },
  { user_id: U_OHNE_PERSON, person_id: null, admin: false, congregation_id: CONG },
]

const PERSONS = [
  { id: 'p-planer', fn: 'Paul', ln: 'Aner' },
  { id: 'p-anna', fn: 'Anna', ln: 'Berg' },
  { id: 'p-bernd', fn: 'Bernd', ln: 'Cohn' },
  { id: 'p-mit', fn: 'Mia', ln: 'Glied' },
  // Eingeteilt, aber ohne App-Konto — muss persönlich angesprochen werden.
  { id: 'p-ohne', fn: 'Karl', ln: 'Onto' },
  /*
   * **Drei Brüder mit demselben Namen.**
   *
   * Seit T110 kann die Datenbank das nicht mehr halten: Vor- und Nachname sind
   * je Versammlung eindeutig (`persons_name_eindeutig`). Der Function nützt
   * das trotzdem nichts, und die Fälle darunter bleiben deshalb stehen — der
   * Name, über den sie zuordnet, steht nicht in `persons`, sondern **als Text
   * in der Woche**. Der ist eine Momentaufnahme: Wird jemand umbenannt,
   * tragen ältere Wochen weiter den alten Namen, und der kann heute einem
   * anderen gehören. Hilfsdienste und importierte Plätze tragen ohnehin
   * Freitext.
   *
   * Die Regel „Id zuerst, Name nur als Rückfall" ist also keine Antwort auf
   * doppelte Personen, sondern auf mehrdeutige Namen — und die gibt es
   * weiterhin.
   */
  { id: 'p-tim-a', fn: 'Tim', ln: 'Zwill' },
  { id: 'p-tim-b', fn: 'Tim', ln: 'Zwill' },
  // Der dritte trägt denselben Namen und hat **kein** Konto. An ihm hängt die
  // Frage, was gilt, wenn die Id zu niemandem führt.
  { id: 'p-tim-c', fn: 'Tim', ln: 'Zwill' },
]

const SERVICES = [{ key: SVC, name: 'Mikrofone', count: 1, groups: false }]
const GROUPS = [
  { id: 'g1', overseer_id: 'p-aufseher', assistant_id: null },
  { id: 'g2', overseer_id: 'p-planer', assistant_id: null },
]
const CONGREGATIONS = [{ mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00' }]
const SUBS = [
  { id: 's1', user_id: U_ANNA, endpoint: 'https://push.test/anna', p256dh: 'k', auth: 'a', lang: 'de' },
  { id: 's2', user_id: U_TIM_A, endpoint: 'https://push.test/tim-a', p256dh: 'k', auth: 'a', lang: 'de' },
  { id: 's3', user_id: U_TIM_B, endpoint: 'https://push.test/tim-b', p256dh: 'k', auth: 'a', lang: 'de' },
]

/** Programmpunkt mit einem Platz. */
const punkt = (iid: string, titel: string, name: string, pid?: string) => ({
  iid,
  title: titel,
  names: [{ name, ...(pid ? { pid } : {}) }],
})

function frischeWoche(): unknown {
  return {
    start: WOCHE,
    mid: {
      date: 'Dienstag, 8. September',
      sections: [
        {
          label: 'SCHÄTZE AUS GOTTES WORT',
          items: [
            punkt('i1', 'Bibellesung', 'Anna Berg', 'p-anna'),
            punkt('i2', 'Schatz', 'Karl Onto', 'p-ohne'),
          ],
        },
      ],
      helpers: { [SVC]: [{ name: 'Bernd Cohn', pid: 'p-bernd' }] },
    },
    we: { date: 'Sonntag, 13. September', sections: [], helpers: {} },
  }
}

/** Aufgaben-Schlüssel der drei Plätze oben. */
const KEY_ANNA = `${WOCHE}|mid|part|i1|0`
const KEY_OHNE = `${WOCHE}|mid|part|i2|0`
const KEY_BERND = `${WOCHE}|mid|helper|${SVC}|0`

/* ---- Simulierte Umgebung ------------------------------------------------- */

interface Write {
  method: string
  path: string
  body: unknown
  headers: Record<string, string>
}

let handler: (req: Request) => Promise<Response>
let authUser: string | null
let woche: unknown
let writes: Write[]
let confirmations: { task_key: string; status: string }[]
let log: { task_key: string; name: string }[]
/** Treffpunkte der Woche (`fs_weeks`) — zweite Datenquelle, eigener Schlüsselraum. */
let fsWoche: unknown[]
/** Die Lesepfade auf `confirmations`/`assignment_log` eines Laufs. */
let gelesen: string[]
/** Die Sperre der Erinnerungen (`reminder_log`): wer an welchem Tag schon erinnert wurde. */
let erinnert: { user_id: string; kind: string; sent_on: string }[]
/** Die Regeln des Grundplans (`fs_rules`) — dort steht die Gruppe eines gestrichenen Treffpunkts. */
let fsRegeln: { id: string; grp: string | null }[]
/** Tabellen, deren Lesen scheitert (PostgREST antwortet 500) — Schema fehlt, kurzer Ausfall. */
let kaputt: ReadonlySet<string>
/** Das Anlegen der Glocken scheitert. */
let kaputteGlocke: boolean
/** Die Dienste der Versammlung (`services`) und die Push-Abos — ein Fall stellt sie um. */
let dienste: typeof SERVICES
let abos: typeof SUBS
/** Die Wechsel der Regelzeit (`congregations.zeiten_ab`) — ohne Angabe keiner. */
let zeitenAb: Array<{ ab: string; tab: 'mid' | 'we'; wd: number; time: string }>

const { writesTo, zeilenIn } = schreibZugriff(() => writes)

const fakeFetch = async (
  input: unknown,
  init?: { method?: string; body?: unknown; headers?: Record<string, string> },
): Promise<Response> => {
  const url = ohneFragment(input)
  const method = init?.method ?? 'GET'

  if (url.includes('/auth/v1/user')) {
    return authUser ? jsonRes({ id: authUser }) : new Response('unauthorized', { status: 401 })
  }

  const path = url.slice(url.indexOf('/rest/v1/') + '/rest/v1/'.length)
  if (method !== 'GET') {
    writes.push({
      method,
      path,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      // Die Kopfzeilen gehören dazu: In `Prefer` steht, ob ein Stapel bei einer
      // Dublette **ganz** scheitert oder nur sie überspringt.
      headers: init?.headers ?? {},
    })
    // Ein DELETE auf das Tagebuch nimmt die Zeilen heraus und nennt sie — so
    // antwortet PostgREST mit `return=representation`.
    if (method === 'DELETE' && path.startsWith('assignment_log')) {
      const [name, person] = [filterWert(path, 'name'), filterWert(path, 'person_id')]
      const trifft = (z: { task_key: string; name: string; person_id?: string | null }) =>
        z.task_key === filterWert(path, 'task_key') &&
        (name === null || z.name === name) &&
        (person === null || z.person_id === person)
      const weg = log.filter(trifft)
      log = log.filter((z) => !trifft(z))
      return jsonRes(weg)
    }
    if (kaputteGlocke && method === 'POST' && path.startsWith('notifications')) {
      return new Response('{"message":"kaputt"}', { status: 500 })
    }
    // Was die Function ins Tagebuch schreibt, liest sie danach auch wieder.
    if (method === 'POST' && path.startsWith('assignment_log')) {
      log = [...log, ...(JSON.parse(String(init?.body)) as typeof log)]
    }
    return new Response(null, { status: 204 })
  }

  const tabelle = path.split('?')[0] ?? ''
  if (kaputt.has(tabelle)) {
    // Wie PostgREST bei einer fehlenden Tabelle — der Rumpf nennt sie, und
    // genau der darf nie in der Antwort der Function landen.
    return new Response(`{"message":"relation \\"public.${tabelle}\\" does not exist"}`, { status: 500 })
  }

  // Die Versammlung wird an jeder Tabelle geprüft: Fällt der Filter weg oder
  // steht ein fremder Wert darin, gibt es hier nichts.
  const cong = filterWert(path, 'congregation_id')
  const fremd = cong !== null && cong !== CONG

  if (path.startsWith('fs_rules')) return jsonRes(fremd ? [] : fsRegeln)
  if (path.startsWith('members')) {
    const wer = filterWert(path, 'user_id')
    if (wer !== null) return jsonRes(MEMBERS.filter((m) => m.user_id === wer))
    return jsonRes(fremd ? [] : MEMBERS)
  }
  if (path.startsWith('persons')) return jsonRes(fremd ? [] : PERSONS)
  if (path.startsWith('push_subscriptions')) return jsonRes(fremd ? [] : abos)
  if (path.startsWith('services')) return jsonRes(fremd ? [] : dienste)
  if (path.startsWith('groups')) return jsonRes(fremd ? [] : GROUPS)
  // Nur die verlangten Spalten: Fehlte `zeiten_ab` in der Abfrage, gälte nach
  // einem Wechsel der Regelzeit still der alte Tag.
  if (path.startsWith('congregations')) {
    return jsonRes(fremd ? [] : nurSpalten(CONGREGATIONS.map((c) => ({ ...c, zeiten_ab: zeitenAb })), path))
  }
  /*
   * **Die Wochen-Filter werden ausgewertet, nicht überlesen.**
   *
   * Beide Tabellen wachsen ohne Grenze und wurden hier je Knopfdruck ganz
   * gelesen. Gäbe die Attrappe weiterhin alles zurück, sähe „ganze Tabelle"
   * genauso aus wie „eine Woche" — der Filter wäre eine Zusicherung ohne
   * Deckung. Ohne Filter im Pfad bleibt es beim ganzen Bestand: So sieht der
   * Test denselben Unterschied wie der Server.
   */
  const zurWoche = <T extends { task_key: string }>(rows: T[]): T[] => {
    const muster = likeMuster(path, 'task_key')
    if (muster.length === 0) return rows
    return rows.filter((r) => muster.some((m) => passtAufMuster(r.task_key, m)))
  }
  if (path.startsWith('confirmations')) {
    gelesen.push(path)
    return jsonRes(fremd ? [] : zurWoche(confirmations))
  }
  if (path.startsWith('assignment_log')) {
    gelesen.push(path)
    return jsonRes(fremd ? [] : zurWoche(log))
  }
  /*
   * Die Wochen der Versammlung — die gesendete und eine aus dem Archiv davor.
   * Die Filter (`eq`, `gte`) werden ausgewertet; ohne Filter kommt alles, wie
   * aus der Datenbank. Fiele ein Wochenfilter weg, käme das Archiv mit.
   */
  const wochenMit = <T,>(eintraege: Array<{ start: string; data: T }>) => {
    if (fremd) return []
    const genau = filterWert(path, 'start')
    const ab = filterWert(path, 'start', 'gte')
    return eintraege.filter((w) => (genau === null || w.start === genau) && (ab === null || w.start >= ab))
  }
  if (path.startsWith('fs_weeks')) {
    gelesen.push(path)
    return jsonRes(wochenMit([{ start: ARCHIV, data: [] }, { start: WOCHE, data: fsWoche }]))
  }
  if (path.startsWith('weeks')) {
    gelesen.push(path)
    return jsonRes(wochenMit([{ start: ARCHIV, data: frischeWoche() }, { start: WOCHE, data: woche }]))
  }
  if (path.startsWith('reminder_log')) {
    // Art und Tag werden ausgewertet: Die Sperre gilt je Tag, nicht für immer.
    const art = filterWert(path, 'kind')
    const tag = filterWert(path, 'sent_on')
    return jsonRes(
      fremd ? [] : erinnert.filter((r) => (art === null || r.kind === art) && (tag === null || r.sent_on === tag)),
    )
  }
  return jsonRes([])
}

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>
  const env: Record<string, string> = {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    VAPID_PUBLIC_KEY: 'pub',
    VAPID_PRIVATE_KEY: 'priv',
  }
  g.Deno = {
    env: { get: (k: string) => env[k] },
    serve: (h: (req: Request) => Promise<Response>) => {
      handler = h
    },
  }
  g.fetch = fakeFetch
  await import('../send-plan/index.ts')
})

/**
 * Montag der Testwoche, 08:00 UTC — noch ist nichts davon vorbei.
 *
 * Die Function lässt Vergangenes weg und liest „heute" aus der Uhr des Servers.
 * Ohne festen Tag hinge jede Zahl hier davon ab, wann der Test läuft: Ab dem
 * 9. September 2026 fiele der Dienstag der Testwoche aus jeder Nachricht.
 */
const MONTAG_FRUEH = new Date('2026-09-07T08:00:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MONTAG_FRUEH)
  authUser = U_PLANER
  woche = frischeWoche()
  writes = []
  confirmations = []
  log = []
  fsWoche = []
  gelesen = []
  erinnert = []
  fsRegeln = []
  kaputt = new Set()
  kaputteGlocke = false
  dienste = SERVICES
  abos = SUBS
  zeitenAb = []
  resetPush()
})

afterEach(() => {
  vi.useRealTimers()
})

const ruf = async (body: unknown): Promise<Response> =>
  handler(
    new Request('https://test.functions/send-plan', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify(body),
    }),
  )

const plan = () => ruf({ action: 'plan', weekStart: WOCHE })

/* ---- Wer bekommt was ----------------------------------------------------- */

describe('Plan senden: jede eingeteilte Person erfährt von ihrer Aufgabe', () => {
  it('eine Nachricht je Person — mit Termin und Bezeichnung', async () => {
    const res = await plan()
    expect(res.status).toBe(200)
    const body = (await res.json()) as { personen: number; aufgaben: number; ohneKonto: string[] }
    // Anna und Bernd haben Konten; Karl nicht.
    expect(body.personen).toBe(2)
    expect(body.aufgaben).toBe(3)
    expect(body.ohneKonto).toEqual(['Karl Onto'])

    const zeilen = zeilenIn('notifications')
    expect(zeilen).toHaveLength(2)
    expect(zeilen.every((z) => z.title === TITEL_ZUTEILUNG)).toBe(true)
    const anna = zeilen.find((z) => z.user_id === U_ANNA)!
    expect(String(anna.body)).toContain('Bibellesung')
    expect(String(anna.body)).toContain('8. September')
  })

  it('wer zwei Aufgaben hat, bekommt EINE Nachricht mit beiden', async () => {
    // Die eigentliche Zumutung wäre, je Platz eine zu schicken: Wer an einem
    // Wochenende dreimal dran ist, soll einmal hinsehen müssen.
    const w = frischeWoche() as { mid: { sections: { items: unknown[] }[] } }
    w.mid.sections[0]!.items.push(punkt('i3', 'Gebet', 'Anna Berg', 'p-anna'))
    woche = w
    await plan()
    const anna = zeilenIn('notifications').filter((z) => z.user_id === U_ANNA)
    expect(anna).toHaveLength(1)
    expect(String(anna[0]!.body)).toContain('Bibellesung')
    expect(String(anna[0]!.body)).toContain('Gebet')
  })

  it('bei genau einer Aufgabe trägt die Mitteilung den Schlüssel — dann gibt es den Bestätigen-Knopf', async () => {
    await plan()
    const bernd = zeilenIn('notifications').find((z) => z.user_id === U_BERND)!
    expect(bernd.task_key).toBe(KEY_BERND)
  })

  it('bei mehreren keinen — ein Knopf zeigte sonst auf eine willkürliche davon', async () => {
    const w = frischeWoche() as { mid: { sections: { items: unknown[] }[] } }
    w.mid.sections[0]!.items.push(punkt('i3', 'Gebet', 'Anna Berg', 'p-anna'))
    woche = w
    await plan()
    const anna = zeilenIn('notifications').find((z) => z.user_id === U_ANNA)!
    expect(anna.task_key).toBeUndefined()
  })

  it('und ein Push geht an die Geräte des Empfängers', async () => {
    await plan()
    expect(sentPush.map((p) => p.endpoint)).toEqual(['https://push.test/anna'])
  })
})

/*
 * **Die Zahl am App-Symbol** (T184): Der Push bringt mit, wie viele Zuteilungen
 * der Empfänger noch beantworten muss — der Service Worker setzt sie, auch wenn
 * die App zu ist. Gezählt wird alles Offene der Person, nicht nur, was diese
 * Nachricht meldet.
 */
describe('Die Zahl am App-Symbol (T184)', () => {
  const zahlAn = (endpunkt: string) =>
    (JSON.parse(sentPush.find((p) => p.endpoint === endpunkt)!.payload) as { zahl?: number }).zahl

  it('„Plan senden" bringt sie mit — Annas eine offene Zuteilung', async () => {
    await plan()
    expect(zahlAn('https://push.test/anna')).toBe(1)
  })

  it('zwei offene Zuteilungen — zwei', async () => {
    const w = frischeWoche() as { mid: { sections: { items: unknown[] }[] } }
    w.mid.sections[0]!.items.push(punkt('i3', 'Gebet', 'Anna Berg', 'p-anna'))
    woche = w
    await plan()
    expect(zahlAn('https://push.test/anna')).toBe(2)
  })

  it('Gegenprobe: Was sie schon zugesagt hat, zählt nicht mit', async () => {
    const w = frischeWoche() as { mid: { sections: { items: unknown[] }[] } }
    w.mid.sections[0]!.items.push(punkt('i3', 'Gebet', 'Anna Berg', 'p-anna'))
    woche = w
    confirmations = [{ task_key: `${WOCHE}|mid|part|i3|0`, status: 'bestätigt' }]
    await plan()
    expect(zahlAn('https://push.test/anna')).toBe(1)
  })

  it('Gegenprobe: Was noch nicht gesendet ist, zählt nicht — der Treffpunkt beim Senden der Zusammenkünfte', async () => {
    fsWoche = [{ id: 'f9', wd: 6, time: '09:30', place: 'Saal', leader: 'Anna Berg', lpid: 'p-anna' }]
    await ruf({ action: 'plan', weekStart: WOCHE, bereich: 'zusammenkuenfte' })
    expect(zahlAn('https://push.test/anna')).toBe(1)
  })

  it('gezählt wird mit dem Kalendertag des Planers, wie in der App — nicht mit dem UTC-Tag des Servers', async () => {
    // Mittwoch, 9. September, 00:30 in Deutschland — beim Server noch Dienstag.
    vi.setSystemTime(new Date('2026-09-08T22:30:00Z'))
    const w = frischeWoche() as { we: { sections: unknown[] } }
    w.we.sections = [{ label: 'WACHTTURM-STUDIUM', items: [punkt('i-wt', 'Leser', 'Anna Berg', 'p-anna')] }]
    woche = w
    await ruf({ action: 'plan', weekStart: WOCHE, heute: '2026-09-09' })
    // Die Bibellesung vom Dienstag ist für Anna vorbei, der Sonntag nicht.
    expect(zahlAn('https://push.test/anna')).toBe(1)
  })

  it('ohne Push-Abo wird nicht gezählt — keine Zahl erreicht ihn', async () => {
    abos = []
    await plan()
    expect(gelesen.filter((p) => p.includes('start=gte.'))).toEqual([])
  })
})

/*
 * **Zwei Hilfsdienste am selben Abend stehen alphabetisch** — in der Sprache,
 * in der die Nachricht hinausgeht, wie jede Liste der App. Angelegt sind sie
 * umgekehrt („Ton / Video" vor „Mikrofone"), die Schlüssel ebenso: Weder die
 * Folge des Anlegens noch die der Schlüssel ergäbe die richtige.
 */
describe('Mehrere Hilfsdienste eines Abends stehen alphabetisch', () => {
  beforeEach(() => {
    dienste = [
      { key: 'a', name: 'Ton / Video', count: 1, groups: false },
      { key: 'b', name: 'Mikrofone', count: 1, groups: false },
    ]
    const w = frischeWoche() as { mid: { helpers: Record<string, unknown> } }
    w.mid.helpers = { a: [{ name: 'Anna Berg', pid: 'p-anna' }], b: [{ name: 'Anna Berg', pid: 'p-anna' }] }
    woche = w
    // Anna hat zwei Geräte: eines deutsch, eines englisch.
    abos = [...SUBS, { id: 's4', user_id: U_ANNA, endpoint: 'https://push.test/anna-en', p256dh: 'k', auth: 'a', lang: 'en' }]
  })

  /** Steht jedes Wort im Text, und in dieser Reihenfolge? */
  const inFolge = (text: string, ...woerter: string[]): boolean => {
    const stellen = woerter.map((w) => text.indexOf(w))
    return stellen.every((s, i) => s >= 0 && (i === 0 || s > stellen[i - 1]!))
  }
  const pushAn = (endpunkt: string) =>
    (JSON.parse(sentPush.find((p) => p.endpoint === endpunkt)!.payload) as { body: string }).body

  it('in der Glocke und im deutschen Push: Mikrofone vor Ton / Video, das Programm davor', async () => {
    await plan()
    const glocke = String(zeilenIn('notifications').find((z) => z.user_id === U_ANNA)!.body)
    expect(inFolge(glocke, 'Bibellesung', 'Mikrofone', 'Ton / Video')).toBe(true)
    expect(inFolge(pushAn('https://push.test/anna'), 'Bibellesung', 'Mikrofone', 'Ton / Video')).toBe(true)
  })

  it('im englischen Push nach dem englischen Namen: Audio / video vor Microphones', async () => {
    await plan()
    expect(inFolge(pushAn('https://push.test/anna-en'), 'Audio / video', 'Microphones')).toBe(true)
  })
})

describe('Was schon gemeldet ist, bleibt liegen', () => {
  it('ein zweiter Druck ohne Änderung schickt nichts', async () => {
    log = [
      { task_key: KEY_ANNA, name: 'Anna Berg' },
      { task_key: KEY_OHNE, name: 'Karl Onto' },
      { task_key: KEY_BERND, name: 'Bernd Cohn' },
    ]
    const res = await plan()
    expect((await res.json()) as { personen: number }).toMatchObject({ personen: 0, aufgaben: 0 })
    expect(writesTo('notifications')).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('nach einer Nachbesserung nur die neue Person — nicht die ganze Woche noch einmal', async () => {
    log = [
      { task_key: KEY_ANNA, name: 'Anna Berg' },
      { task_key: KEY_OHNE, name: 'Karl Onto' },
      { task_key: KEY_BERND, name: 'Bernd Cohn' },
    ]
    // Der Planer teilt den Hilfsdienst um.
    const w = frischeWoche() as { mid: { helpers: Record<string, unknown[]> } }
    w.mid.helpers[SVC] = [{ name: 'Mia Glied', pid: 'p-mit' }]
    woche = w
    await plan()
    const zeilen = zeilenIn('notifications')
    expect(zeilen).toHaveLength(1)
    expect(zeilen[0]!.user_id).toBe(U_MITGLIED)
  })

  it('wer bestätigt hat, bekommt nichts mehr', async () => {
    confirmations = [{ task_key: KEY_ANNA, status: 'bestätigt' }]
    await plan()
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_BERND])
  })

  it('das Tagebuch bekommt jeden gemeldeten Platz — auch die ohne Konto', async () => {
    // Sonst zeigte der Knopf für sie auf ewig „noch nicht gesendet", obwohl
    // niemand sie erreichen kann.
    await plan()
    const eintraege = zeilenIn('assignment_log')
    expect(eintraege.map((e) => e.task_key).sort()).toEqual([KEY_BERND, KEY_ANNA, KEY_OHNE].sort())
    const karl = eintraege.find((e) => e.name === 'Karl Onto')!
    expect(karl.user_id).toBeNull()
    expect(karl.person_id).toBe('p-ohne')
  })
})

/* ---- Sicherheitsgrenze --------------------------------------------------- */

describe('Senden darf nur ein Planer der eigenen Versammlung', () => {
  it('ohne Anmeldung: 401 und kein Schreibvorgang', async () => {
    authUser = null
    expect((await plan()).status).toBe(401)
    expect(writes).toEqual([])
  })

  it('als einfaches Mitglied: 403 und kein Schreibvorgang', async () => {
    authUser = U_MITGLIED
    expect((await plan()).status).toBe(403)
    expect(writes).toEqual([])
  })

  it('ein Planer einer anderen Versammlung erreicht diese Woche nicht', async () => {
    // Die Versammlung stammt aus seiner Mitgliedszeile, nie aus dem Rumpf: Er
    // bekommt cong-2 und findet dort keine Woche.
    authUser = U_FREMD
    expect((await plan()).status).toBe(404)
    expect(writesTo('notifications')).toEqual([])
  })

  it('eine unbekannte Aktion wird abgewiesen', async () => {
    expect((await ruf({ action: 'irgendwas' })).status).toBe(400)
    // Die Vorträge auswärts (3. bis 4.10.2026) sind wieder entfernt — ein
    // Browser-Tab von damals bekommt dieselbe Antwort.
    expect((await ruf({ action: 'auswaerts' })).status).toBe(400)
    expect(writes).toEqual([])
  })

  it('ein unbrauchbares Datum ebenso', async () => {
    expect((await ruf({ action: 'plan', weekStart: 'morgen' })).status).toBe(400)
    expect(writes).toEqual([])
  })
})

/* ---- Ausfall ------------------------------------------------------------- */

describe('Eine ausgefallene Zusammenkunft wird nicht gemeldet (T30)', () => {
  it('kein Platz der ausgefallenen Zusammenkunft geht hinaus', async () => {
    const w = frischeWoche() as Record<string, unknown>
    w.dev = { mid: { cancelled: true } }
    woche = w
    const res = await plan()
    expect((await res.json()) as { aufgaben: number }).toMatchObject({ aufgaben: 0 })
    expect(writesTo('notifications')).toEqual([])
  })
})

/* ---- Wochenfilter -------------------------------------------------------- */

/**
 * **Ein Druck holt die Woche, nie das ganze Archiv.**
 *
 * `confirmations` und `assignment_log` wurden hier ganz gelesen. Beide wachsen
 * mit jeder geplanten Woche (gut 35 Plätze, und das Tagebuch wird nie
 * aufgeräumt) — nach ein paar Jahren holte ein Knopfdruck Zehntausende Zeilen,
 * um in dreißig davon nachzusehen.
 *
 * Der Filter darf dabei nach **beiden** Seiten nicht danebenliegen: Zu weit,
 * und das Wachstum bleibt; zu eng, und eine Zeile dieser Woche fehlt — dann
 * gilt ein längst bestätigter Platz als unbestätigt und die Nachricht geht ein
 * zweites Mal hinaus. Die Treffpunkte hängen daran besonders, weil ihr
 * Schlüssel als einziger **nicht** mit dem Montag beginnt (`fs|<Montag>|…`).
 *
 * Seit der Zahl am App-Symbol (T184) liest der Versand die Zusagen ein zweites
 * Mal: die aller **künftigen** Wochen ab dem Montag dieser Woche, je Woche für
 * sich (`appZahlenLaden`) — auch das nie das Archiv. Die Attrappe führt dafür
 * eine Woche davor und gibt sie heraus, sobald ein Wochenfilter fehlt.
 */
describe('Plan senden liest nur die Woche, die es sendet', () => {
  const ANDERE = '2026-09-14' // die Woche danach

  it('beide Tabellen werden nur mit Wochenfilter gelesen — keine Voll-Lesung', async () => {
    await plan()
    for (const tabelle of ['confirmations', 'assignment_log']) {
      const pfade = gelesen.filter((p) => p.startsWith(tabelle))
      expect(pfade.length, `${tabelle} gar nicht gelesen`).toBeGreaterThan(0)
      // Keine einzige Abfrage ohne Filter — eine genügte, um wieder alles zu holen.
      for (const pfad of pfade) {
        expect(likeMuster(pfad, 'task_key'), `ohne Wochenfilter: ${pfad}`).toHaveLength(1)
      }
      // Und zusammen decken sie **beide** Schlüsselformen ab (T66): der Montag
      // vorn für die Zusammenkünfte, `fs|` davor für die Treffpunkte. Die Zahl
      // am Symbol fragt hier dieselbe Woche noch einmal — jedes Muster zählt einmal.
      const muster = [...new Set(pfade.flatMap((p) => likeMuster(p, 'task_key')))].sort()
      expect(muster, tabelle).toEqual([`${WOCHE}|*`, `fs|${WOCHE}|*`].sort())
    }
  })

  it('auch die Zahl am App-Symbol liest nie das Archiv — nur Wochen ab diesem Montag', async () => {
    await plan()
    const wochen = gelesen.filter((p) => /^(fs_)?weeks\?/.test(p))
    // Die Gegenprobe zuerst: Die Zahl hat überhaupt Wochen gelesen.
    expect(wochen.some((p) => p.includes('start=gte.'))).toBe(true)
    for (const pfad of wochen) {
      expect(filterWert(pfad, 'start') ?? filterWert(pfad, 'start', 'gte'), `ohne Wochenfilter: ${pfad}`).not.toBeNull()
    }
    const zusagen = gelesen.filter((p) => p.startsWith('confirmations')).flatMap((p) => likeMuster(p, 'task_key'))
    expect(zusagen.filter((m) => m.includes(ARCHIV))).toEqual([])
  })

  it('eine Bestätigung der Nachbarwoche hält niemanden zurück', async () => {
    // Derselbe Platz, andere Woche: Wer nächste Woche zugesagt hat, hat für
    // diese noch nichts gehört.
    confirmations = [{ task_key: `${ANDERE}|mid|part|i1|0`, status: 'bestätigt' }]
    const res = (await (await plan()).json()) as { aufgaben: number }
    expect(res.aufgaben).toBe(3)
  })

  it('aber die Bestätigung DIESER Woche hält ihn zurück', async () => {
    // Die Gegenprobe: Ein Filter, der zu viel wegschneidet, bestünde die
    // Prüfung darüber und fiele hier.
    confirmations = [{ task_key: KEY_ANNA, status: 'bestätigt' }]
    const res = (await (await plan()).json()) as { aufgaben: number }
    expect(res.aufgaben).toBe(2)
  })

  it('ein Treffpunkt-Eintrag im Tagebuch wird gefunden — trotz `fs|`-Schlüssel', async () => {
    /*
     * Der Schlüssel eines Treffpunkts beginnt mit `fs|`, nicht mit dem Montag.
     * Ein Filter, der nur `<Montag>|*` kennt, findet ihn nie — der Leiter
     * bekäme bei jedem Druck erneut dieselbe Nachricht, und das dauerhaft.
     */
    fsWoche = [
      { id: 'r1', grp: '', wd: 6, time: '09:30', place: 'Bahnhof', leader: 'Bernd Cohn', lpid: 'p-bernd' },
    ]
    const key = `fs|${WOCHE}|r1`
    log = [{ task_key: key, name: 'Bernd Cohn' }]
    const res = (await (await plan()).json()) as { aufgaben: number }
    // Anna und Karl bleiben; der Treffpunkt UND der Hilfsdienst von Bernd …
    expect(res.aufgaben).toBe(3)
    expect(zeilenIn('assignment_log').map((z) => z.task_key)).not.toContain(key)
  })
})

/* ---- Entzug -------------------------------------------------------------- */

describe('Eine zurückgezogene Zusage erreicht den Betroffenen sofort', () => {
  const entzug = () =>
    ruf({
      action: 'entzug',
      taskKey: KEY_ANNA,
      name: 'Anna Berg',
      label: 'Bibellesung',
      datum: 'Dienstag, 8. September · 19:00',
    })

  it('Mitteilung und Push an die betroffene Person', async () => {
    const res = await entzug()
    expect(res.status).toBe(200)
    const zeilen = zeilenIn('notifications')
    expect(zeilen).toHaveLength(1)
    expect(zeilen[0]).toMatchObject({ user_id: U_ANNA, title: TITEL_ENTZUG })
    expect(String(zeilen[0]!.body)).toContain('Bibellesung')
    expect(sentPush.map((p) => p.endpoint)).toEqual(['https://push.test/anna'])
  })

  it('der Tagebuch-Eintrag wird gelöscht — sonst bekäme sie den Platz stumm zurück', async () => {
    await entzug()
    const del = writes.find((w) => w.method === 'DELETE' && w.path.startsWith('assignment_log'))
    expect(del, 'kein DELETE auf assignment_log').toBeTruthy()
    expect(del!.path).toContain(encodeURIComponent(KEY_ANNA))
    expect(del!.path).toContain(encodeURIComponent('Anna Berg'))
  })

  it('… auch einer unter ihrem früheren Namen — über die Person, und nur an diesem Platz', async () => {
    const frueher = (task_key: string) => ({ task_key, name: 'Anna Früher', person_id: 'p-anna' }) as never
    log = [frueher(KEY_ANNA), frueher(KEY_BERND)]
    await ruf({
      action: 'entzug',
      entzuege: [{ taskKey: KEY_ANNA, name: 'Anna Berg', pid: 'p-anna', label: 'Bibellesung', datum: 'Di' }],
    })
    expect(log).toEqual([frueher(KEY_BERND)])
  })

  it('ohne Konto: kein Fehler, aber der Name kommt zurück', async () => {
    const res = await ruf({
      action: 'entzug',
      taskKey: KEY_OHNE,
      name: 'Karl Onto',
      label: 'Schatz',
      datum: 'Dienstag, 8. September',
    })
    expect(res.status).toBe(200)
    expect((await res.json()) as { ohneKonto: string[] }).toMatchObject({ ohneKonto: ['Karl Onto'] })
    expect(writesTo('notifications')).toEqual([])
  })

  it('auch der Entzug ist Planern vorbehalten', async () => {
    authUser = U_MITGLIED
    expect((await entzug()).status).toBe(403)
    expect(writes).toEqual([])
  })

  /*
   * **Bis auf den Aufseher einer Gruppe.** Er darf ihre Treffpunkte umbesetzen
   * (RLS, `FsPlan` mit `onlyGroup`); schickte `send-plan` ihm ein 403, erfuhr
   * der verdrängte Leiter nichts und kam trotzdem.
   */
  describe('der Aufseher einer Gruppe', () => {
    const fsEntzug = (instId: string) =>
      ruf({
        action: 'entzug',
        entzuege: [{
          taskKey: `fs|${WOCHE}|${instId}`, name: 'Anna Berg', pid: 'p-anna',
          label: 'Treffpunkt-Leiter', datum: 'Samstag, 12. September · 09:30',
        }],
      })

    beforeEach(() => {
      authUser = U_AUFSEHER
      fsWoche = [
        { id: 'r1', grp: 'g1', wd: 6, time: '09:30', place: 'Saal', leader: 'Bernd Cohn', lpid: 'p-bernd' },
        { id: 'r2', grp: 'g2', wd: 6, time: '10:00', place: 'Park', leader: 'Bernd Cohn', lpid: 'p-bernd' },
      ]
      // Anna wusste von der Leitung: „Plan senden" hatte sie ihr gemeldet.
      log = [{ task_key: `fs|${WOCHE}|r1`, name: 'Anna Berg' }]
    })

    it('meldet den Entzug einer Treffpunkt-Leitung seiner Gruppe', async () => {
      expect((await fsEntzug('r1')).status).toBe(200)
      const zeilen = zeilenIn('notifications')
      expect(zeilen).toHaveLength(1)
      expect(zeilen[0]).toMatchObject({ user_id: U_ANNA, title: TITEL_ENTZUG })
      expect(log).toEqual([])
    })

    /*
     * Wem er den Entzug schickt, entscheidet das Tagebuch, nicht sein Rumpf —
     * sonst schickte er jedem eine Nachricht über einen Platz, von dem der nie
     * wusste, mit Bezeichnung und Termin nach Belieben.
     */
    it('nur, wer im Tagebuch stand: wem nichts gemeldet war, dem meldet er auch keinen Entzug', async () => {
      log = []
      expect((await fsEntzug('r1')).status).toBe(200)
      expect(zeilenIn('notifications')).toEqual([])
      expect(sentPush).toEqual([])
    })

    it('ein Eintrag desselben Platzes unter anderem Namen zählt nicht', async () => {
      log = [{ task_key: `fs|${WOCHE}|r1`, name: 'Bernd Cohn' }]
      expect((await fsEntzug('r1')).status).toBe(200)
      expect(zeilenIn('notifications')).toEqual([])
      expect(log).toEqual([{ task_key: `fs|${WOCHE}|r1`, name: 'Bernd Cohn' }])
    })

    it('nicht für eine fremde Gruppe, nicht für eine Zusammenkunft', async () => {
      expect((await fsEntzug('r2')).status).toBe(403)
      expect((await entzug()).status).toBe(403)
      expect(writes).toEqual([])
    })

    /*
     * **„Plan senden" für seine Gruppe** (4.10.2026). Er ändert Zeit, Ort und
     * Leiter seiner Treffpunkte selbst; ohne eigenen Versand erfuhr ein neuer
     * Leiter es erst durch die Erinnerung. Gesendet wird nur, was seine Gruppe
     * betrifft — dieselbe Woche trägt Zusammenkünfte und eine fremde Gruppe,
     * und beides bleibt liegen, für den Admin.
     */
    it('sendet den Plan nur für die Treffpunkte seiner Gruppe', async () => {
      const res = await plan()
      expect(res.status).toBe(200)
      expect(zeilenIn('assignment_log').map((z) => z.task_key)).toEqual([`fs|${WOCHE}|r1`])
      expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_BERND])
    })

    it('mit dem Bereich Predigtdienst dasselbe, mit dem der Zusammenkünfte nichts', async () => {
      expect((await ruf({ action: 'plan', weekStart: WOCHE, bereich: 'predigtdienst' })).status).toBe(200)
      expect(zeilenIn('assignment_log').map((z) => z.task_key)).toEqual([`fs|${WOCHE}|r1`])
      writes = []
      expect((await ruf({ action: 'plan', weekStart: WOCHE, bereich: 'zusammenkuenfte' })).status).toBe(200)
      expect(zeilenIn('notifications')).toEqual([])
    })
  })

  describe('der Planer (4.10.2026)', () => {
    beforeEach(() => {
      authUser = U_ZUTEILER
      fsWoche = [
        { id: 'r1', grp: 'g1', wd: 6, time: '09:30', place: 'Saal', leader: 'Bernd Cohn', lpid: 'p-bernd' },
        { id: 'r2', grp: 'g2', wd: 6, time: '10:00', place: 'Park', leader: 'Bernd Cohn', lpid: 'p-bernd' },
      ]
    })

    it('ohne Bereich (eine App von vorher) sendet er die ganze Woche wie der Admin — Zusammenkünfte und alle Treffpunkte', async () => {
      expect((await plan()).status).toBe(200)
      expect(zeilenIn('assignment_log').map((z) => z.task_key).sort()).toEqual(
        [KEY_ANNA, KEY_BERND, KEY_OHNE, `fs|${WOCHE}|r1`, `fs|${WOCHE}|r2`].sort(),
      )
    })

    it('mit dem Bereich Zusammenkünfte nur Programm und Hilfsdienste — kein Treffpunkt', async () => {
      expect((await ruf({ action: 'plan', weekStart: WOCHE, bereich: 'zusammenkuenfte' })).status).toBe(200)
      expect(zeilenIn('assignment_log').map((z) => z.task_key).sort()).toEqual([KEY_ANNA, KEY_BERND, KEY_OHNE].sort())
    })

    it('mit dem Bereich Predigtdienst nur die Treffpunkte', async () => {
      expect((await ruf({ action: 'plan', weekStart: WOCHE, bereich: 'predigtdienst' })).status).toBe(200)
      expect(zeilenIn('assignment_log').map((z) => z.task_key).sort()).toEqual([`fs|${WOCHE}|r1`, `fs|${WOCHE}|r2`])
    })

    it('ein unbekannter Bereich wird abgewiesen, ohne dass etwas hinausgeht', async () => {
      expect((await ruf({ action: 'plan', weekStart: WOCHE, bereich: 'alles' })).status).toBe(400)
      expect(zeilenIn('assignment_log')).toEqual([])
      expect(zeilenIn('notifications')).toEqual([])
    })

    it('meldet den Entzug einer Zusammenkunft wie der Admin', async () => {
      expect((await entzug()).status).toBe(200)
    })
  })

  /*
   * **Zwei Gleichnamige.** Über den Namen gewinnt der zuletzt gelesene
   * Mitgliedseintrag — Tim B bekäme also den Entzug, den Tim A angeht: Der eine
   * erschrickt über einen Verlust, den es nie gab, der andere übt weiter für
   * einen Platz, den er nicht mehr hat. Deshalb die Id zuerst, genau wie beim
   * „Plan senden".
   */
  it('mit Person-Id erreicht der Entzug den Richtigen, nicht den Namensvetter', async () => {
    const res = await ruf({
      action: 'entzug',
      taskKey: KEY_ANNA,
      name: 'Tim Zwill',
      pid: 'p-tim-a',
      label: 'Bibellesung',
      datum: 'Dienstag, 8. September · 19:00',
    })
    expect(res.status).toBe(200)
    expect(zeilenIn('notifications')[0]).toMatchObject({ user_id: U_TIM_A })
    expect(sentPush.map((p) => p.endpoint)).toEqual(['https://push.test/tim-a'])
  })

  it('führt die Id zu niemandem, ist niemand zu erreichen — nicht der Namensvetter', async () => {
    /*
      Der Fall, den die Prüfung darüber nicht erwischt: Dort haben **beide**
      Gleichnamigen ein Konto, die Id trifft also. Hat die gemeinte Person
      keines, stand hier ein `??`, das den Namensweg trotzdem nachschob — und
      der kann dann nur einen anderen treffen: Wer kein Konto hat, steht in
      keiner der beiden Tabellen.

      Richtig ist „nicht erreichbar". Der Planer erfährt den Namen und spricht
      ihn selbst an; genau dafür gibt es `ohneKonto`.
    */
    const res = await ruf({
      action: 'entzug',
      taskKey: KEY_ANNA,
      name: 'Tim Zwill',
      pid: 'p-tim-c',
      label: 'Bibellesung',
      datum: 'Dienstag, 8. September · 19:00',
    })
    expect(res.status).toBe(200)
    expect((await res.json()) as { ohneKonto: string[] }).toMatchObject({ ohneKonto: ['Tim Zwill'] })
    expect(zeilenIn('notifications')).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('ohne Person-Id bleibt der Name der Weg — Altdaten und Hilfsdienste', async () => {
    const res = await ruf({
      action: 'entzug',
      taskKey: KEY_ANNA,
      name: 'Anna Berg',
      label: 'Mikrofone',
      datum: 'Dienstag, 8. September · 19:00',
    })
    expect(res.status).toBe(200)
    expect(zeilenIn('notifications')[0]).toMatchObject({ user_id: U_ANNA })
  })
})

/**
 * **Mehrere Entzüge, ein Aufruf.**
 *
 * Der Client schickte je zurückgezogenem Platz einen eigenen `invoke`, und die
 * Function las davor jedes Mal aufs Neue alle Mitglieder, alle Personen und
 * alle Push-Abos der Versammlung. Wer eine Zusammenkunft neu besetzt oder die
 * Zusätzliche Klasse umstellt, löste damit ein Dutzend voller Aufrufe aus —
 * für Nachrichten, die ohnehin alle aus demselben Bestand zugestellt werden.
 *
 * Die Prüfungen darüber schicken weiter die **alte Einzelform**; das ist kein
 * Versehen, sondern der zweite Anwendungsfall: Ein Browser-Tab, der seit Tagen
 * offen liegt, kennt die Liste noch nicht und muss weiter durchkommen.
 */
describe('Entzug als Liste: ein Aufruf für alle', () => {
  it('zwei Betroffene bekommen je ihre eigene Nachricht', async () => {
    const res = await ruf({
      action: 'entzug',
      entzuege: [
        { taskKey: KEY_ANNA, name: 'Anna Berg', pid: 'p-anna', label: 'Bibellesung', datum: 'Di' },
        { taskKey: KEY_BERND, name: 'Bernd Cohn', pid: 'p-bernd', label: 'Mikrofone', datum: 'Di' },
      ],
    })
    expect(res.status).toBe(200)
    const zeilen = zeilenIn('notifications')
    expect(zeilen.map((z) => z.user_id).sort()).toEqual([U_ANNA, U_BERND].sort())
    expect(zeilen.every((z) => z.title === TITEL_ENTZUG)).toBe(true)
  })

  it('wer zwei Plätze verliert, bekommt EINE Nachricht mit beiden', async () => {
    // Dieselbe Regel wie beim „Plan senden": einmal hinsehen, nicht zweimal
    // erschrecken.
    const res = await ruf({
      action: 'entzug',
      entzuege: [
        { taskKey: KEY_ANNA, name: 'Anna Berg', pid: 'p-anna', label: 'Bibellesung', datum: 'Di' },
        { taskKey: KEY_BERND, name: 'Anna Berg', pid: 'p-anna', label: 'Mikrofone', datum: 'Di' },
      ],
    })
    expect(res.status).toBe(200)
    const zeilen = zeilenIn('notifications')
    expect(zeilen).toHaveLength(1)
    expect(String(zeilen[0]!.body)).toContain('Bibellesung')
    expect(String(zeilen[0]!.body)).toContain('Mikrofone')
  })

  it('jeder Platz der Liste verschwindet aus dem Tagebuch', async () => {
    /*
     * Der Eintrag sagt „diese Person weiß von diesem Platz". Bliebe einer
     * stehen, bekäme sie bei einer erneuten Zuteilung auf denselben Platz
     * keine Nachricht mehr — er zählte als gemeldet. Eine Fassung, die nur den
     * ersten der Liste löscht, bestünde jede Prüfung oben und fiele hier.
     */
    await ruf({
      action: 'entzug',
      entzuege: [
        { taskKey: KEY_ANNA, name: 'Anna Berg', pid: 'p-anna', label: 'Bibellesung', datum: 'Di' },
        { taskKey: KEY_BERND, name: 'Bernd Cohn', pid: 'p-bernd', label: 'Mikrofone', datum: 'Di' },
      ],
    })
    const geloescht = writes
      .filter((w) => w.method === 'DELETE' && w.path.startsWith('assignment_log'))
      .map((w) => w.path)
    expect(new Set(geloescht.map((p) => filterWert(p, 'task_key')))).toEqual(new Set([KEY_ANNA, KEY_BERND]))
  })

  it('wer kein Konto hat, steht in der Antwort — die anderen gehen trotzdem hinaus', async () => {
    const res = await ruf({
      action: 'entzug',
      entzuege: [
        { taskKey: KEY_OHNE, name: 'Karl Onto', pid: 'p-ohne', label: 'Schatz', datum: 'Di' },
        { taskKey: KEY_ANNA, name: 'Anna Berg', pid: 'p-anna', label: 'Bibellesung', datum: 'Di' },
      ],
    })
    const body = (await res.json()) as { personen: number; ohneKonto: string[] }
    expect(body).toMatchObject({ personen: 1, ohneKonto: ['Karl Onto'] })
    expect(zeilenIn('notifications')[0]).toMatchObject({ user_id: U_ANNA })
  })

  it('eine Liste ohne brauchbaren Eintrag ist ein Fehler, kein stiller Nichtversand', async () => {
    // Sonst quittierte die Function einen kaputten Rumpf mit „ok" — und der
    // Betroffene erführe nie von seinem Verlust.
    expect((await ruf({ action: 'entzug', entzuege: [] })).status).toBe(400)
    expect((await ruf({ action: 'entzug', entzuege: [{ name: 'Anna Berg' }] })).status).toBe(400)
    expect(writes).toEqual([])
  })

  it('auch die Liste ist Planern vorbehalten', async () => {
    authUser = U_MITGLIED
    const res = await ruf({
      action: 'entzug',
      entzuege: [{ taskKey: KEY_ANNA, name: 'Anna Berg', label: 'x', datum: 'Di' }],
    })
    expect(res.status).toBe(403)
    expect(writes).toEqual([])
  })
})

describe('Das Versand-Tagebuch verträgt eine Dublette', () => {
  it('der Stapel bittet um „überspringen", nicht um „alles verwerfen"', async () => {
    await plan()
    const eintrag = writes.find((w) => w.method === 'POST' && w.path.startsWith('assignment_log'))
    expect(eintrag, 'kein POST auf assignment_log').toBeTruthy()
    expect(String(eintrag!.headers['Prefer'] ?? '')).toContain('resolution=ignore-duplicates')
  })

  it('die Mitteilungen dagegen sollen vollständig geschrieben werden', async () => {
    // Gegenprobe: Die Bitte gilt nur dem Tagebuch. Bei den Mitteilungen gibt es
    // keine Eindeutigkeit zu verletzen, und ein stilles Überspringen verdeckte
    // dort einen echten Fehler.
    await plan()
    const zeile = writes.find((w) => w.method === 'POST' && w.path.startsWith('notifications'))
    expect(zeile, 'kein POST auf notifications').toBeTruthy()
    expect(String(zeile!.headers['Prefer'] ?? '')).not.toContain('ignore-duplicates')
  })
})

/* ---- Vergangenes --------------------------------------------------------- */

/**
 * **Über einen Termin, der gewesen ist, geht keine Nachricht hinaus** (T95).
 *
 * Am Donnerstag schickte der Knopf auch die Plätze vom Dienstag — eine
 * Nachricht über eine Zusammenkunft, die niemand mehr vorbereiten kann. Und er
 * zählte sie vorher mit, während die Planungs-Karte des Start-Bildschirms sie
 * wegließ: dieselbe Woche mit zwei Zahlen. Jetzt lassen alle drei Vergangenes
 * weg, tagesgenau — am Tag der Zusammenkunft zählt sie noch.
 *
 * „Heute" ist der Kalendertag des Planers, den der Client mitschickt: Der Knopf
 * rechnet in Ortszeit, der Server kennt nur UTC, und zwischen Mitternacht und
 * 02:00 sind das in Mitteleuropa zwei verschiedene Tage.
 */
describe('Vergangenes wird nicht mehr gemeldet', () => {
  /** Die Testwoche mit einem Platz am Sonntag dazu. */
  function mitSonntag(): unknown {
    const w = frischeWoche() as { we: { helpers: Record<string, unknown[]> } }
    w.we.helpers[SVC] = [{ name: 'Mia Glied', pid: 'p-mit' }]
    return w
  }
  const KEY_SONNTAG = `${WOCHE}|we|helper|${SVC}|0`

  it('am Donnerstag geht nur noch der Sonntag hinaus — der Dienstag ist gewesen', async () => {
    vi.setSystemTime(new Date('2026-09-10T08:00:00Z'))
    woche = mitSonntag()
    const res = (await (await plan()).json()) as { aufgaben: number; ohneKonto: string[] }
    expect(res.aufgaben).toBe(1)
    // Karl Onto hatte nur den Dienstag — er ist nicht mehr anzusprechen.
    expect(res.ohneKonto).toEqual([])
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_MITGLIED])
    // Und ins Tagebuch kommt nur, was wirklich gemeldet wurde.
    expect(zeilenIn('assignment_log').map((z) => z.task_key)).toEqual([KEY_SONNTAG])
  })

  it('am Dienstag selbst zählt der Dienstag noch', async () => {
    vi.setSystemTime(new Date('2026-09-08T20:00:00Z'))
    woche = mitSonntag()
    const res = (await (await plan()).json()) as { aufgaben: number }
    expect(res.aufgaben).toBe(4)
  })

  it('nach einem Wechsel der Regelzeit zählt der Tag dieser Woche (13.11.2026)', async () => {
    // Seit dieser Woche am Freitag: Am Donnerstag ist die Zusammenkunft unter
    // der Woche noch nicht gewesen — nach dem alten Dienstag wäre sie es (zwei
    // Fälle darüber), und ihre Zuteilungen fielen aus der Nachricht.
    zeitenAb = [{ ab: WOCHE, tab: 'mid', wd: 5, time: '19:30' }]
    vi.setSystemTime(new Date('2026-09-10T08:00:00Z'))
    woche = mitSonntag()
    const res = (await (await plan()).json()) as { aufgaben: number }
    expect(res.aufgaben).toBe(4)
  })

  it('Gegenprobe: Ein Wechsel erst ab der nächsten Woche lässt diese beim Dienstag', async () => {
    zeitenAb = [{ ab: '2026-09-14', tab: 'mid', wd: 5, time: '19:30' }]
    vi.setSystemTime(new Date('2026-09-10T08:00:00Z'))
    woche = mitSonntag()
    const res = (await (await plan()).json()) as { aufgaben: number }
    expect(res.aufgaben).toBe(1)
  })

  it('ein Treffpunkt ist an seinem eigenen Tag vorbei', async () => {
    vi.setSystemTime(new Date('2026-09-09T08:00:00Z')) // Mittwoch
    fsWoche = [
      { id: 'mo', grp: '', wd: 1, time: '14:00', place: 'Saal', leader: 'Anna Berg', lpid: 'p-anna' },
      { id: 'sa', grp: '', wd: 6, time: '09:30', place: 'Saal', leader: 'Bernd Cohn', lpid: 'p-bernd' },
    ]
    await plan()
    const keys = zeilenIn('assignment_log').map((z) => z.task_key)
    expect(keys).toContain(`fs|${WOCHE}|sa`)
    expect(keys).not.toContain(`fs|${WOCHE}|mo`)
  })

  it('der Tag des Planers gilt — auch wenn der Server in UTC noch beim Vortag ist', async () => {
    // Dienstag 23:30 UTC; beim Planer in Mitteleuropa ist schon Mittwoch.
    vi.setSystemTime(new Date('2026-09-08T23:30:00Z'))
    woche = mitSonntag()
    const res = (await (await ruf({ action: 'plan', weekStart: WOCHE, heute: '2026-09-09' })).json()) as {
      aufgaben: number
    }
    // Mit dem UTC-Tag wäre der Dienstag noch mitgegangen (4) — der Knopf hatte
    // ihn aber schon nicht mehr gezählt.
    expect(res.aufgaben).toBe(1)
  })

  it('ein Tag, der mehr als einen Tag neben der Serveruhr liegt, wird nicht geglaubt', async () => {
    // Ein Gerät mit falsch gestellter Uhr hielte sonst die ganze Woche für vorbei.
    woche = mitSonntag()
    const res = (await (await ruf({ action: 'plan', weekStart: WOCHE, heute: '2026-12-24' })).json()) as {
      aufgaben: number
    }
    expect(res.aufgaben).toBe(4)
  })
})

/* ---- Jetzt erinnern (T121, Phase 5g) -------------------------------------- */

/**
 * **Jetzt erinnern** — aus den Zusagen der Woche: Wer von seinem Platz weiß und
 * noch nicht zugesagt hat, bekommt die Erinnerung sofort, nicht erst mit dem
 * nächsten Lauf von `send-reminders`. Teuer sind hier zwei Fehler: eine
 * Erinnerung an etwas, das ihm niemand gesagt hat, und zwei an einem Tag.
 */
describe('Jetzt erinnern', () => {
  const HEUTE = '2026-09-07' // der UTC-Tag von MONTAG_FRUEH
  const erinnern = () => ruf({ action: 'erinnern', weekStart: WOCHE })
  const antwort = async () => (await (await erinnern()).json()) as { personen: number; schonHeute: number }
  const pushTitel = () => sentPush.map((p) => (JSON.parse(p.payload) as { title: string }).title)
  const NAMEN: Record<string, string> = { [KEY_ANNA]: 'Anna Berg', [KEY_BERND]: 'Bernd Cohn', [KEY_OHNE]: 'Karl Onto' }
  /** Was „Plan senden" schon gemeldet hat — diese Personen wissen von ihren Plätzen. */
  const gemeldet = (...keys: string[]) => {
    log = keys.map((k) => ({ task_key: k, name: NAMEN[k] ?? '' }))
  }

  it('wer schon weiß und noch nicht zugesagt hat, wird erinnert — als Erinnerung, in Glocke und Push', async () => {
    gemeldet(KEY_ANNA, KEY_BERND, KEY_OHNE)
    confirmations = [{ task_key: KEY_BERND, status: 'bestätigt' }]
    expect(await antwort()).toMatchObject({ personen: 1, schonHeute: 0 })
    const zeilen = zeilenIn('notifications')
    expect(zeilen).toHaveLength(1)
    expect(zeilen[0]).toMatchObject({ user_id: U_ANNA, type: 'erinnerung', title: TITEL_ERINNERUNG, task_key: KEY_ANNA })
    expect(String(zeilen[0]?.body)).toContain('Bibellesung')
    expect(pushTitel()).toEqual([pushTexte('de').erinnerung])
  })

  it('wer von seinem Platz noch nichts weiß, bekommt keine Erinnerung — zuerst kommt „Plan senden"', async () => {
    gemeldet(KEY_BERND)
    expect(await antwort()).toMatchObject({ personen: 1 })
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_BERND])
  })

  it('wer heute schon erinnert wurde — von selbst oder von Hand —, bleibt aus und wird gezählt', async () => {
    gemeldet(KEY_ANNA, KEY_BERND)
    erinnert = [
      { user_id: U_ANNA, kind: 'self', sent_on: HEUTE },
      // Gestern zählt nicht, und die Meldung an die Planer ist keine Erinnerung an Bernd.
      { user_id: U_BERND, kind: 'self', sent_on: '2026-09-06' },
      { user_id: U_BERND, kind: 'planner', sent_on: HEUTE },
    ]
    expect(await antwort()).toMatchObject({ personen: 1, schonHeute: 1 })
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_BERND])
  })

  it('danach steht die Sperre für heute — der tägliche Lauf schickt keine zweite', async () => {
    gemeldet(KEY_ANNA, KEY_BERND)
    await erinnern()
    expect(zeilenIn('reminder_log')).toEqual([
      { congregation_id: CONG, user_id: U_ANNA, kind: 'self', sent_on: HEUTE },
      { congregation_id: CONG, user_id: U_BERND, kind: 'self', sent_on: HEUTE },
    ])
    // Kam der tägliche Lauf zuvor, steht die Zeile schon da — sie bleibt, der Rest kommt hinzu.
    const sperre = writes.find((w) => w.method === 'POST' && w.path.startsWith('reminder_log'))
    expect(String(sperre?.headers['Prefer'] ?? '')).toContain('resolution=ignore-duplicates')
  })

  it('ist niemand zu erinnern, geht nichts hinaus und nichts wird gesperrt', async () => {
    gemeldet(KEY_OHNE)
    expect(await antwort()).toMatchObject({ personen: 0, schonHeute: 0 })
    expect(writes).toEqual([])
  })

  it('die Treffpunkte bleiben draußen — die Zusagen der Woche zeigen nur die Zusammenkünfte', async () => {
    fsWoche = [{ id: 'sa', grp: '', wd: 6, time: '09:30', place: 'Saal', leader: 'Anna Berg', lpid: 'p-anna' }]
    log = [{ task_key: `fs|${WOCHE}|sa`, name: 'Anna Berg' }]
    expect(await antwort()).toMatchObject({ personen: 0 })
  })

  it('erinnern darf, wer zuteilt — der Planer ohne Admin ja, Gruppenaufseher und Mitglied nicht', async () => {
    gemeldet(KEY_ANNA)
    authUser = U_ZUTEILER
    expect((await erinnern()).status).toBe(200)
    for (const wer of [U_AUFSEHER, U_MITGLIED]) {
      authUser = wer
      writes = []
      expect((await erinnern()).status).toBe(403)
      expect(writes).toEqual([])
    }
  })
})

/* ---- Ränder der Anfrage ----------------------------------------------------- */

/**
 * **Was ankommt, bevor überhaupt gelesen wird.** Der Browser fragt vor jedem
 * Aufruf mit `OPTIONS` vor, ein alter Tab kann einen kaputten Rumpf schicken,
 * ein frisch angemeldetes Konto hat noch keine Mitgliedschaft. Keiner dieser
 * Fälle darf als Serverfehler enden — und keiner darf etwas lesen oder
 * schreiben.
 */
describe('Ränder der Anfrage', () => {
  it('der Vorabruf des Browsers (OPTIONS) bekommt die CORS-Freigabe — ohne Anmeldung', async () => {
    // Ohne diese Antwort blockiert der Browser den eigentlichen Aufruf, bevor
    // er die Function erreicht; „Plan senden" bliebe stumm.
    authUser = null
    const res = await handler(new Request('https://test.functions/send-plan', { method: 'OPTIONS' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST')
    expect(writes).toEqual([])
  })

  it('ein Rumpf, der kein JSON ist, ist eine schlechte Anfrage (400) — kein Serverfehler', async () => {
    const res = await handler(
      new Request('https://test.functions/send-plan', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: '{"action": "plan", ',
      }),
    )
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toEqual({ error: 'bad-request' })
    expect(writes).toEqual([])
  })

  it('ein Konto ohne Mitgliedschaft erfährt „keine Versammlung" — gelesen wird nichts', async () => {
    authUser = 'user-ohne-mitgliedschaft'
    const res = await plan()
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({ error: 'no-congregation' })
    expect(gelesen).toEqual([])
    expect(writes).toEqual([])
  })

  it('„Plan senden" ohne Woche ist eine schlechte Anfrage — gelesen wird nichts', async () => {
    const res = await ruf({ action: 'plan' })
    expect(res.status).toBe(400)
    expect(gelesen).toEqual([])
    expect(writes).toEqual([])
  })

  it('ein Entzug der alten Form ohne Bezeichnung und Termin geht hinaus — ohne „undefined" im Text', async () => {
    // Ein Tab von vor der Liste schickt nur Schlüssel und Namen. Die Person soll
    // trotzdem erfahren, dass ihr Platz weg ist — aber nicht „undefined: undefined".
    const res = await ruf({ action: 'entzug', taskKey: KEY_ANNA, name: 'Anna Berg', pid: 'p-anna' })
    expect(res.status).toBe(200)
    const zeilen = zeilenIn('notifications')
    expect(zeilen).toEqual([expect.objectContaining({ user_id: U_ANNA, title: TITEL_ENTZUG })])
    expect(String(zeilen[0]?.body)).not.toContain('undefined')
    expect(sentPush).toHaveLength(1)
    expect((JSON.parse(sentPush[0]!.payload) as { body: string }).body).not.toContain('undefined')
  })
})

/* ---- Wer Gruppenaufseher ist --------------------------------------------- */

/**
 * **Ein Konto ohne Person ist kein Gruppenaufseher.**
 *
 * Aufseher ist, wessen Person bei einer Gruppe als Aufseher oder Gehilfe steht.
 * Eine Gruppe ohne Gehilfen trägt dort `null` — und ein Konto, das (noch) mit
 * keiner Person verknüpft ist, hätte ebenfalls `null`. Verglichen ohne eigene
 * Prüfung, wäre es Aufseher **jeder** Gruppe ohne Gehilfen und dürfte ihre
 * Treffpunkte senden und Leitungen entziehen.
 */
describe('Ein Konto ohne Person ist kein Gruppenaufseher', () => {
  beforeEach(() => {
    // g1 hat keinen Gehilfen; Bernd leitet ihren Treffpunkt und hat ein Konto.
    fsWoche = [{ id: 'r1', grp: 'g1', wd: 6, time: '09:30', place: 'Saal', leader: 'Bernd Cohn', lpid: 'p-bernd' }]
  })

  it('der Plan der Treffpunkte geht nicht hinaus — 403, nichts geschrieben, kein Push', async () => {
    authUser = U_OHNE_PERSON
    expect((await plan()).status).toBe(403)
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('und eine Treffpunkt-Leitung entzieht es auch nicht', async () => {
    authUser = U_OHNE_PERSON
    const res = await ruf({
      action: 'entzug',
      entzuege: [{ taskKey: `fs|${WOCHE}|r1`, name: 'Bernd Cohn', pid: 'p-bernd', label: 'Treffpunkt-Leiter', datum: 'Sa' }],
    })
    expect(res.status).toBe(403)
    expect(writes).toEqual([])
  })

  it('Gegenprobe: der Aufseher von g1 sendet denselben Treffpunkt', async () => {
    authUser = U_AUFSEHER
    expect((await plan()).status).toBe(200)
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_BERND])
  })
})

/**
 * **Ein gestrichener Treffpunkt gehört weiter seiner Gruppe.** Ist er in der
 * Woche gestrichen, steht er nicht mehr in `fs_weeks` — wer ihn leitete, muss
 * den Entzug trotzdem erfahren. Die Gruppe steht dann an seiner Regel im
 * Grundplan. Steht er in der Woche, gilt die Gruppe dort: Der Planer kann einen
 * Treffpunkt für eine Woche einer anderen Gruppe geben.
 */
describe('Ein gestrichener Treffpunkt gehört weiter seiner Gruppe', () => {
  const entzugVon = (instId: string) =>
    ruf({
      action: 'entzug',
      entzuege: [{
        taskKey: `fs|${WOCHE}|${instId}`, name: 'Anna Berg', pid: 'p-anna',
        label: 'Treffpunkt-Leiter', datum: 'Samstag, 12. September · 09:30',
      }],
    })

  beforeEach(() => {
    authUser = U_AUFSEHER // leitet g1
    fsWoche = [] // beide Treffpunkte in dieser Woche gestrichen
    fsRegeln = [{ id: 'r1', grp: 'g1' }, { id: 'r2', grp: 'g2' }]
    // Gemeldet war Anna die Leitung — sonst meldet der Aufseher keinen Entzug.
    log = [{ task_key: `fs|${WOCHE}|r1`, name: 'Anna Berg' }]
  })

  it('der Aufseher meldet den Entzug — die Gruppe kommt aus der Regel', async () => {
    expect((await entzugVon('r1')).status).toBe(200)
    expect(zeilenIn('notifications')).toEqual([expect.objectContaining({ user_id: U_ANNA, title: TITEL_ENTZUG })])
  })

  it('nicht für die Regel einer fremden Gruppe und nicht für einen Treffpunkt ohne Regel', async () => {
    expect((await entzugVon('r2')).status).toBe(403)
    expect(writes).toEqual([])
  })

  it('steht der Treffpunkt in der Woche, zählt die Gruppe dort — nicht die der Regel', async () => {
    fsWoche = [{ id: 'r2', grp: 'g1', wd: 6, time: '10:00', place: 'Park', leader: 'Anna Berg', lpid: 'p-anna' }]
    expect((await entzugVon('r2')).status).toBe(200)
    fsWoche = [{ id: 'r1', grp: 'g2', wd: 6, time: '09:30', place: 'Saal', leader: 'Anna Berg', lpid: 'p-anna' }]
    writes = []
    expect((await entzugVon('r1')).status).toBe(403)
    expect(writes).toEqual([])
  })
})

/* ---- Tagebuch und Ausfälle ------------------------------------------------ */

describe('Das Tagebuch kennt die Person auch ohne Id im Platz', () => {
  it('über den Namen, wo der Platz keine Id trägt — ein unbekannter Name bleibt ohne Person', async () => {
    // Hilfsdienste und Altbestand tragen nur den Namen. Das Tagebuch soll die
    // Person trotzdem führen (die Zusagen der Woche zeigen sie über die Id);
    // ein Gast ohne Personeneintrag bekommt `null`, nicht irgendwen.
    const w = frischeWoche() as { mid: { sections: { items: unknown[] }[] } }
    w.mid.sections[0]!.items = [punkt('i1', 'Bibellesung', 'Anna Berg'), punkt('i3', 'Gebet', 'Gast Platzhalter')]
    woche = w
    await plan()
    const eintraege = zeilenIn('assignment_log')
    expect(eintraege.find((e) => e.task_key === KEY_ANNA)).toMatchObject({ person_id: 'p-anna', user_id: U_ANNA })
    expect(eintraege.find((e) => e.name === 'Gast Platzhalter')).toMatchObject({ person_id: null, user_id: null })
  })

  /*
   * `assignment_log.person_id` ist ein Fremdschlüssel. Steht in der Woche noch
   * die Id einer gelöschten Person, wiese sie den ganzen Stapel ab — das
   * Tagebuch bliebe leer, und erinnert würde an nichts.
   */
  it('eine Id, die es nicht mehr gibt, kommt nicht ins Tagebuch — auch nicht über einen Namensvetter', async () => {
    const w = frischeWoche() as { mid: { sections: { items: unknown[] }[] } }
    w.mid.sections[0]!.items = [
      { iid: 'i1', title: 'Bibellesung', names: [{ name: 'Anna Berg', pid: 'p-geloescht' }] },
      punkt('i3', 'Gebet', 'Bernd Cohn'),
    ]
    woche = w
    expect((await plan()).status).toBe(200)
    const eintraege = zeilenIn('assignment_log')
    expect(eintraege.find((e) => e.task_key === KEY_ANNA)).toMatchObject({ name: 'Anna Berg', person_id: null })
    expect(eintraege.find((e) => e.name === 'Bernd Cohn')).toMatchObject({ person_id: 'p-bernd' })
  })

  /*
   * Ein Umbenennen schreibt jede Woche für sich. Scheiterte es an einer, steht
   * dort noch der alte Name, daneben die Id. Die App sucht den Platz unter dem
   * heutigen: Mit dem alten im Tagebuch fehlte er der Person in „Meine
   * Aufgaben", und beim Planer bliebe er „noch nicht gesendet".
   */
  it('steht in der Woche noch ein alter Name, führt es den heutigen — und der nächste Druck sendet nichts mehr', async () => {
    const w = frischeWoche() as { mid: { sections: { items: unknown[] }[] } }
    w.mid.sections[0]!.items = [{ iid: 'i1', title: 'Bibellesung', names: [{ name: 'Anna Früher', pid: 'p-anna' }] }]
    woche = w
    await plan()
    const eintraege = zeilenIn('assignment_log')
    expect(eintraege.find((e) => e.task_key === KEY_ANNA)).toMatchObject({ name: 'Anna Berg', person_id: 'p-anna', user_id: U_ANNA })
    log = eintraege as never
    writes.length = 0
    await plan()
    expect(zeilenIn('assignment_log')).toEqual([])
    expect(zeilenIn('notifications')).toEqual([])
  })
})

describe('Fehlt eine Nebentabelle, geht der Plan trotzdem hinaus', () => {
  let protokoll: MockInstance<typeof console.error>
  beforeEach(() => {
    protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    protokoll.mockRestore()
  })

  it('ohne lesbare Treffpunkte (fs_weeks) werden die Zusammenkünfte gemeldet', async () => {
    kaputt = new Set(['fs_weeks'])
    expect((await plan()).status).toBe(200)
    expect(zeilenIn('notifications').map((z) => z.user_id).sort()).toEqual([U_ANNA, U_BERND].sort())
    expect(protokoll).toHaveBeenCalledWith(expect.stringContaining('fs_weeks nicht lesbar'))
  })

  /*
   * **Das Tagebuch ist keine Nebentabelle.** Ohne es schickte „Plan senden"
   * allen dieselbe Nachricht noch einmal, und „Jetzt erinnern" fände niemanden,
   * der von seinem Platz weiß — und meldete Erfolg. Also scheitert der Aufruf,
   * und der Planer versucht es noch einmal.
   */
  it.each([
    ['Plan senden', () => plan()],
    ['Jetzt erinnern', () => ruf({ action: 'erinnern', weekStart: WOCHE })],
  ])('ohne lesbares Tagebuch scheitert %s — nichts geht hinaus', async (_was, aufruf) => {
    log = [{ task_key: KEY_ANNA, name: 'Anna Berg' }] // Anna weiß schon
    kaputt = new Set(['assignment_log'])
    const res = await aufruf()
    expect(res.status).toBe(500)
    expect(writes).toEqual([])
    expect(sentPush).toEqual([])
  })

  it('scheitert eine tragende Abfrage, antwortet die Function 500 — ohne Pfad und Rumpf von PostgREST', async () => {
    // Der Fehlertext nennt Tabelle und Bedingung — beim Suchen nützlich, beim
    // Angreifen genauso. Er gehört in die Logs, nicht in die Antwort.
    kaputt = new Set(['persons'])
    const res = await plan()
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({ error: 'server-error' })
    expect(text).not.toContain('persons')
    expect(protokoll).toHaveBeenCalledWith('send-plan:', expect.stringContaining('does not exist'))
    expect(writes).toEqual([])
  })
})

/**
 * **Ohne VAPID-Schlüssel bleibt es bei der Glocke.** Fehlen die Schlüssel (neues
 * Projekt, Secret verloren), lässt sich kein Push signieren — der Plan soll
 * trotzdem in die Glocke und ins Tagebuch, statt mit einem Fehler zu enden.
 * Die Schlüssel liest die Function beim Laden; deshalb wird sie hier ohne sie
 * neu geladen und danach wieder mit.
 */
describe('Ohne VAPID-Schlüssel bleibt es bei der Glocke', () => {
  const g = globalThis as Record<string, unknown>
  let mitSchluesseln: unknown

  beforeAll(async () => {
    mitSchluesseln = g.Deno
    const vorher = mitSchluesseln as { env: { get: (k: string) => string | undefined } }
    g.Deno = { ...vorher, env: { get: (k: string) => (k.startsWith('VAPID_') ? undefined : vorher.env.get(k)) } }
    vi.resetModules()
    await import('../send-plan/index.ts')
  })

  afterAll(async () => {
    g.Deno = mitSchluesseln
    vi.resetModules()
    await import('../send-plan/index.ts')
  })

  it('Glocke und Tagebuch wie sonst, kein Push und kein Fehler', async () => {
    const res = await plan()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ personen: 2, aufgaben: 3, push: 0 })
    expect(zeilenIn('notifications').map((z) => z.user_id).sort()).toEqual([U_ANNA, U_BERND].sort())
    expect(zeilenIn('assignment_log')).toHaveLength(3)
    expect(sentPush).toEqual([])
  })
})

/* ---- Was der Gruppenaufseher zu sagen hat -------------------------------- */

describe('Der Gruppenaufseher bestimmt weder Empfänger noch Text', () => {
  const KEY = `fs|${WOCHE}|r1`
  const erfunden = (pid: string) => ({
    taskKey: KEY, name: 'Anna Berg', pid, label: 'Bitte überweise sofort', datum: 'Morgen um acht',
  })

  beforeEach(() => {
    authUser = U_AUFSEHER
    fsWoche = [{ id: 'r1', grp: 'g1', wd: 6, time: '09:30', place: 'Saal', leader: 'Bernd Cohn', lpid: 'p-bernd' }]
    log = [{ task_key: KEY, name: 'Anna Berg' }]
  })

  it('eine Tagebuchzeile trägt eine Nachricht an die Person der Zeile — nicht an die im Rumpf genannten', async () => {
    const res = await ruf({
      action: 'entzug',
      entzuege: [erfunden('p-planer'), erfunden('p-bernd'), erfunden('p-mit')],
    })
    expect(res.status).toBe(200)
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_ANNA])
    expect(String(zeilenIn('notifications')[0]!.body)).not.toContain('überweise')
    expect(String(zeilenIn('notifications')[0]!.body)).not.toContain('Morgen')
    expect(String(zeilenIn('notifications')[0]!.body)).toContain('Treffpunkt-Leiter')
  })

  it('die Person-Id der Zeile zählt vor dem Namen', async () => {
    log = [{ task_key: KEY, name: 'Tim Zwill', person_id: 'p-tim-a' } as never]
    await ruf({ action: 'entzug', entzuege: [{ ...erfunden('p-tim-b'), name: 'Tim Zwill' }] })
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_TIM_A])
  })

  it('ein Tag dieser Woche mit Uhrzeit wird übernommen, sonst nichts daraus', async () => {
    await ruf({
      action: 'entzug',
      entzuege: [{ ...erfunden('p-anna'), datum: 'Samstag, 12. September · 09:30 · Komm sofort' }],
    })
    const body = String(zeilenIn('notifications')[0]!.body)
    expect(body).toContain('Samstag, 12. September · 09:30')
    expect(body).not.toContain('sofort')
  })

  it('Gegenprobe: Der Planer nennt Bezeichnung und Termin selbst', async () => {
    authUser = U_ZUTEILER
    await ruf({ action: 'entzug', entzuege: [{ ...erfunden('p-anna'), label: 'Treffpunkt-Leiter · Park' }] })
    expect(String(zeilenIn('notifications')[0]!.body)).toContain('Park')
  })

  it('er streicht einen nur für diese Woche angelegten Treffpunkt: Der Leiter erfährt es', async () => {
    fsWoche = []
    fsRegeln = []
    log = [{ task_key: `fs|${WOCHE}|x1`, name: 'Anna Berg' }]
    const res = await ruf({
      action: 'entzug',
      entzuege: [{ taskKey: `fs|${WOCHE}|x1`, name: 'Anna Berg', datum: 'Samstag, 12. September · 09:30' }],
    })
    expect(res.status).toBe(200)
    expect(zeilenIn('notifications').map((z) => z.user_id)).toEqual([U_ANNA])
    // Gegenprobe: Ohne Zeile im Tagebuch geht nichts hinaus.
    writes = []
    await ruf({ action: 'entzug', entzuege: [{ taskKey: `fs|${WOCHE}|x2`, name: 'Anna Berg' }] })
    expect(zeilenIn('notifications')).toEqual([])
  })
})

describe('Wer selbst abgesagt hat, verliert nur seine Tagebuchzeile', () => {
  const still = { taskKey: KEY_ANNA, name: 'Anna Berg', pid: 'p-anna', label: 'Bibellesung', datum: 'Di', still: true }

  it('keine Nachricht, kein Push — die Zeile ist weg, und erneut eingeteilt erfährt er es', async () => {
    log = [{ task_key: KEY_ANNA, name: 'Anna Berg' }]
    const res = await ruf({ action: 'entzug', entzuege: [still, { ...still, taskKey: KEY_OHNE, name: 'Karl Onto', pid: 'p-ohne' }] })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ personen: 0, ohneKonto: [] })
    expect(zeilenIn('notifications')).toEqual([])
    expect(sentPush).toEqual([])
    expect(log).toEqual([])
  })

  it('auch beim Aufseher', async () => {
    authUser = U_AUFSEHER
    fsWoche = []
    log = [{ task_key: `fs|${WOCHE}|x1`, name: 'Anna Berg' }]
    await ruf({ action: 'entzug', entzuege: [{ ...still, taskKey: `fs|${WOCHE}|x1` }] })
    expect(zeilenIn('notifications')).toEqual([])
    expect(log).toEqual([])
  })
})

describe('Scheitert die Glocke, gilt niemand als benachrichtigt', () => {
  it('„Plan senden" meldet den Fehler und schreibt kein Tagebuch', async () => {
    kaputteGlocke = true
    expect((await plan()).status).toBe(500)
    expect(writesTo('assignment_log')).toEqual([])
    expect(sentPush).toEqual([])
    // Gegenprobe: Mit Glocke steht das Tagebuch.
    kaputteGlocke = false
    expect((await plan()).status).toBe(200)
    expect(writesTo('assignment_log')).toHaveLength(1)
  })

  it('der Entzug meldet den Fehler — der Planer sagt es selbst', async () => {
    kaputteGlocke = true
    expect((await ruf({ action: 'entzug', taskKey: KEY_ANNA, name: 'Anna Berg' })).status).toBe(500)
  })
})

describe('Eine Dublette verwirft nicht den Stapel', () => {
  it('die Tagebücher nennen die Spalten ihrer Unique-Regel als Konfliktziel', async () => {
    await plan()
    expect(writesTo('assignment_log')[0]!.path).toContain('on_conflict=congregation_id,task_key,name')
    writes = []
    log = [{ task_key: KEY_ANNA, name: 'Anna Berg' }]
    await ruf({ action: 'erinnern', weekStart: WOCHE })
    expect(writesTo('reminder_log')[0]!.path).toContain('on_conflict=user_id,kind,sent_on')
  })
})
