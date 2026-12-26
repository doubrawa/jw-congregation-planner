import { afterAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { makeTr } from '../../../src/i18n/translate'
import type { Befund } from '../import-week/befunde.ts'

/*
 * Tests der Edge Function `import-week` — der Teil, der bis T65 ohne Aufbau
 * dastand: **die Wochen-Ermittlung**. Die Bausteine (Parser, Studienausgabe,
 * Gedächtnismahl) haben je eigene Tests; ungeprüft blieb ihr Zusammenspiel —
 * welche Woche `discoverWeeks` findet, welche der Handler daraufhin baut oder
 * holt, und was passiert, wenn eine Seite fehlt.
 *
 * Aufbau wie send-reminders.test.ts: die echte index.ts wird geladen, `Deno`
 * steht als Global bereit und fängt den Handler ab, `fetch` liefert erfundene
 * Seiten. Die Uhr steht fest — `discoverWeeks` geht nicht weiter zurück als bis
 * zum Montag vor einem Jahr und rät keine Ausgabe, die noch nicht erschienen ist.
 *
 * **Kein übernommener jw.org-Inhalt.** Die Seiten unten tragen die *gemessene
 * Struktur* (Pfadform der Wochenseiten, weiches Trennzeichen im
 * Leseprogramm-Pfad, Tagesüberschrift vor „GEDÄCHTNISMAHL", farbige
 * Sektions-Überschriften) und sonst eine erfundene Sprache — dieselbe Linie
 * wie FIXTURE_XX in parse.test.ts.
 */

const BASE = 'https://www.jw.org'
const SLUG = 'maerz-april-2026-mwb'
const PFAD = `/de/bibliothek/jw-arbeitsheft/${SLUG}`

/** „Heute" — im März 2026, damit die Ausgabe März/April nicht verworfen wird. */
const HEUTE = '2026-03-02T09:00:00Z'

/**
 * Die acht Wochenseiten der Ausgabe. Gemessen ist hier die **Lücke**: zwischen
 * 23.–29. März und 6.–12. April fehlt 30. März – 5. April, weil das
 * Gedächtnismahl auf einen Donnerstag fällt.
 */
const WOCHEN_SLUGS = [
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-2-8-März-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-9-15-März-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-16-22-März-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-23-29-März-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-6-12-April-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-13-19-April-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-20-26-April-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-27-April-3-Mai-2026',
]

/**
 * Die Ausgabe davor — **im Index steht sie nicht**, wie bei jw.org jede
 * ältere (gemessen am 18.10.2026: Der Index führt acht Ausgaben,
 * `september-oktober-2025-mwb` antwortet ohne Eintrag). Die Suche baut ihren
 * Slug selbst (`hefte.ts`). Ihre letzte Woche reicht in den März hinein.
 */
const ALT_SLUG = 'januar-februar-2026-mwb'
const ALT_WOCHEN_SLUGS = [
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-16-22-Februar-2026',
  'Programm-für-die-Leben-und-Dienst-Zusammenkunft-23-Februar-1-März-2026',
]
const ALT_SEITE = `<html><body>
  ${ALT_WOCHEN_SLUGS.map((s) => `<a href="/de/bibliothek/jw-arbeitsheft/${ALT_SLUG}/${s}/">Woche</a>`).join('\n')}
</body></html>`

/** Im Pfad steckt ein weiches Trennzeichen (U+00AD) — genau wie bei jw.org. */
const LESE_SLUG = 'Bibellese­programm-für-das-Gedächtnismahl-2026'

const INDEX_SEITE = `<html><body>
  <a href="/de/bibliothek/jw-arbeitsheft/${SLUG}/">Ausgabe</a>
  <a href="/de/bibliothek/jw-arbeitsheft/januar-februar-2025-mwb/">Alte Ausgabe</a>
</body></html>`

const ausgabenSeite = (mitLeseprogramm: boolean): string => `<html><body>
  ${WOCHEN_SLUGS.map((s) => `<a href="${PFAD}/${s}/">Woche</a>`).join('\n')}
  ${mitLeseprogramm ? `<a href="${PFAD}/${LESE_SLUG}/">Leseprogramm</a>` : ''}
</body></html>`

/** Leseprogramm in gemessener Form: Tagesüberschriften, eine mit dem Mahl. */
const leseSeite = (kopf: string): string => `<html><body>
  <h1>Frei erfundene Überschrift</h1>
  <h2>MITTWOCH, 1. APRIL</h2>
  <p>Blindtext.</p>
  <h2>${kopf}</h2>
  <p><strong>GEDÄCHTNISMAHL</strong> (NACH SONNENUNTERGANG)</p>
</body></html>`

/**
 * Der „Lesen in"-Umschalter, wie ihn die deutsche Seite trägt: je Sprache eine
 * Option mit `value` (Code) und `data-url` (Pfad derselben Woche). Genau
 * daran hängt der ganze fremdsprachige Import — es gibt keinen zweiten Weg zur
 * Übersetzung einer Wochenseite.
 */
const umschalter = (slug: string, codes: string[], fremd?: { code: string; url: string }): string =>
  [...codes, ...(fremd ? [fremd.code] : [])]
    .map((c) =>
      c === fremd?.code
        ? `<option value="${c}" data-url="${fremd.url}"></option>`
        : `<option value="${c}" data-url="/${c}/bibliothek/jw-arbeitsheft/${SLUG}/${slug}/"></option>`,
    )
    .join('')

/* ---- Wachtturm-Studienausgabe -------------------------------------------- */

/*
 * Die Studienausgabe erscheint rund zwei Monate vor der Behandlung; für die
 * Woche ab 2. März 2026 kommen Januar 2026 und Dezember 2025 infrage
 * (`studyIssueSlugs`). Genommen wird hier die erste.
 *
 * **Die Übersichtsseite wird immer deutsch geholt**, auch für eine spanische
 * Versammlung — und das ist keine Nachlässigkeit, sondern die Voraussetzung
 * dafür, dass die Woche überhaupt gefunden wird: `studySynopses` liest den
 * Termin der Karte über eine **deutsche** Monatstabelle und über `\d`. Auf
 * einer arabischen Übersichtsseite („٧-١٣ سبتمبر") trifft beides nicht, und der
 * Artikel bliebe stumm aus. In die Zielsprache geht es erst über den
 * „Lesen in"-Umschalter der Artikelseite.
 */
const STUDIE_SLUG = 'wachtturm-studienausgabe-januar-2026'
/** Die zweite infrage kommende Ausgabe (`studyIssueSlugs`: drei Monate vorher). */
const STUDIE_SLUG_DAVOR = 'wachtturm-studienausgabe-dezember-2025'
const STUDIE_ARTIKEL_PFAD = '/de/bibliothek/zeitschriften/artikel-de'

/**
 * Je Wochenseite eine Karte, damit die Übersicht zu jeder gefundenen Woche
 * passt. Die erste Karte trägt **kein** Datum — das ist die Kopf-Karte „DER
 * WACHTTURM", an der die Paarung schon einmal um eins verrutscht ist.
 */
const STUDIE_UEBERSICHT = `<html><body>
  <div class="synopsis card">
    <p class="contextTitle">DER WACHTTURM</p>
  </div>
  ${WOCHEN_SLUGS.map((slug) => {
    const t = slug.split('Zusammenkunft-')[1] ?? ''
    const m = /^(\d+)-(\d+)-([A-Za-zäöü]+)-(\d{4})$/.exec(t)
    const kreuz = /^(\d+)-([A-Za-zäöü]+)-(\d+)-([A-Za-zäöü]+)-(\d{4})$/.exec(t)
    const kopf = m
      ? `${m[1]}.-${m[2]}. ${m[3]} ${m[4]}`
      : kreuz
        ? `${kreuz[1]}. ${kreuz[2]}–${kreuz[3]}. ${kreuz[4]} ${kreuz[5]}`
        : t
    return `<div class="synopsis card">
    <p class="contextTitle">${kopf}</p>
    <h2><a href="${STUDIE_ARTIKEL_PFAD}">Erfundener Studientitel</a></h2>
  </div>`
  }).join('\n')}
  <div class="synopsis card">
    <p class="contextTitle">30. März–5. April 2026</p>
    <h2><a href="${STUDIE_ARTIKEL_PFAD}">Erfundener Studientitel</a></h2>
  </div>
</body></html>`

/**
 * Eine Übersicht, die nur die Kopf-Karte trägt — die Ausgabe gibt es, den
 * Artikel für die gesuchte Woche aber nicht darin.
 */
const UEBERSICHT_OHNE_KARTEN = `<html><body>
  <div class="synopsis card">
    <p class="contextTitle">DER WACHTTURM</p>
  </div>
</body></html>`

/**
 * Artikelseite. Der Umschalter steht wie auf der Wochenseite als
 * `<option value data-url>`; die Lieder tragen das MEPS-Symbol `pub-sjj`.
 */
const studieArtikel = (code: string, lieder = 2): string => `<html><body>
  ${['es', 'en', 'fr'].map((c) => `<option value="${c}" data-url="/${c}/artikel-es"></option>`).join('')}
  <h1 data-pid="1">[${code}] Studientitel</h1>
  ${lieder >= 1 ? `<a class="pub-sjj" href="#">[${code}] Lied 100</a>` : ''}
  <a class="pub-nwt" href="#">Keine Liednummer</a>
  ${lieder >= 2 ? `<a class="pub-sjj" href="#">[${code}] Lied 200</a>` : ''}
</body></html>`

/**
 * Wochenseite in erfundener Sprache — die Struktur ist das Gemessene. Mit
 * `zusatz` steht unter „SERVO XI" ein zweiter Punkt (siehe `Seiten.zusatz`).
 */
const wochenSeite = (kopf: string, schalter = '', zusatz = false): string => `<article>${schalter}
  <h1 data-pid="1" class="du-color--textSubdued">${kopf}</h1>
  <h2 data-pid="2" class="du-fontSize--base">QORBLA 13-15</h2>
  <h3 data-pid="3" class="x"><span class="dc-icon--music"></span> Xylo 12 qi Preku | Vorqi Blen (1 vim)</h3>
  <h2 data-pid="4" class="du-color--teal-700">XORBI SATO</h2>
  <h3 data-pid="5" class="du-color--teal-700">1. Prva Vorbo</h3>
  <p data-pid="6">(10 vim)</p>
  <h2 data-pid="18" class="du-color--gold-700">SERVO XI</h2>
  <h3 data-pid="19" class="du-color--gold-700">4. Konvo Beg</h3>
  <p data-pid="20">(3 vim) DOMO XI DOMO.</p>${zusatz ? `
  <h3 data-pid="21" class="du-color--gold-700">5. Nova Afero</h3>
  <p data-pid="22">(2 vim) Frob.</p>` : ''}
  <h2 data-pid="25" class="du-color--maroon-600">VIVO KRISTO</h2>
  <h3 data-pid="27" class="du-color--maroon-600">7. Loka Diskuto</h3>
  <p data-pid="28">(15 vim) Diskuto.</p>
  <h3 data-pid="47" class="x"><span class="dc-icon--music"></span> Finvorbo (3 vim) | Xylo 61 qi Preku</h3>
</article>`

/* ---- Netz-Attrappe -------------------------------------------------------- */

interface Seiten {
  /** Steht die Leseprogramm-Seite auf der Ausgabenseite? */
  leseprogramm: boolean
  /** Tagesüberschrift vor „GEDÄCHTNISMAHL". */
  memKopf: string
  /** Antwortet die Leseprogramm-Seite mit einem Fehler? */
  leseKaputt: boolean
  /** Sprachen, die der „Lesen in"-Umschalter dieser Woche anbietet. */
  sprachen: string[]
  /** Liefert die Studienausgabe eine Übersicht samt Artikel? (Vorgabe: nein) */
  studie?: boolean
  /**
   * In welcher der beiden infrage kommenden Ausgaben die Karte der Woche
   * steht — ohne Angabe in der ersten (Januar), sonst erst in der zweiten
   * (Dezember) oder in keiner. Die erste gibt es dann trotzdem, nur ohne Karte.
   */
  studieKarte?: 'zweite' | 'keine'
  /** Wie viele Lieder der Studienartikel nennt (Vorgabe: zwei). */
  lieder?: number
  /**
   * Sprachcode, für den der Umschalter eine **fremde, absolute** Adresse
   * ausweist statt eines jw.org-Pfads. jw.org tut das heute nicht — aber der
   * Umschalter ist fremdes Markup, und was darin steht, entscheidet nicht
   * dieses Projekt. Der Fall gehört deshalb geprüft.
   */
  fremdeVariante?: { code: string; url: string }
  /**
   * Der Umschalter mit einfach angeführten Attributen (`value='es'`) — so
   * schreibt jw.org ab Januar 2027 schon die Liederbuch-Links.
   */
  einfach?: boolean
  /** Antwortet die Seite des Studienartikels nicht (503)? */
  artikelWeg?: boolean
  /** Antwortet die ältere Ausgabe (`ALT_SLUG`) nicht mehr? */
  altFehlt?: boolean
  /**
   * Sprachen, deren Fassung einen Punkt mehr trägt als die deutsche — sie
   * gliedert sich anders, und Plätze wie Texte gehen nach der Stelle.
   */
  zusatz?: string[]
}

let seiten: Seiten
let geholt: string[]
/** Das Protokoll der Function: Befunde schreibt sie dort auf Deutsch hin. */
let warnung: MockInstance<typeof console.warn>

/* ---- Zugang (Sitzung, Mitgliedschaft, Dienstschlüssel) -------------------- */

const SUPABASE_URL = 'https://test.supabase.co'
const SECRET = 'sb_secret_test'
const SERVICE_ROLE = 'service-role-test'
const UMGEBUNG: Record<string, string> = {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE,
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }),
}

/**
 * So melden sich die Wartungsskripte (`funktionsKopf`) — der Weg ohne Sitzung
 * und ohne weiteren Netzaufruf. Alle Fälle, die nicht den Zugang selbst prüfen,
 * nehmen ihn, damit `geholt` nur die Seiten von jw.org zeigt.
 */
const ZUGANG: Record<string, string> = { apikey: SECRET, Authorization: `Bearer ${SECRET}` }

/** Sitzungen, die `/auth/v1/user` kennt (Authorization → Nutzer), und deren Mitgliedschaften. */
const SITZUNGEN: Record<string, string> = { 'Bearer mitglied-jwt': 'u-mitglied', 'Bearer fremd-jwt': 'u-fremd' }
const MITGLIEDSCHAFTEN: Record<string, Array<{ congregation_id: string }>> = {
  'u-mitglied': [{ congregation_id: 'c1' }],
  'u-fremd': [],
}

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  geholt.push(url)
  const text = (t: string) => Promise.resolve(new Response(t, { status: 200 }))
  const weg = () => Promise.resolve(new Response('nein', { status: 404 }))

  if (url === `${SUPABASE_URL}/auth/v1/user`) {
    const nutzer = SITZUNGEN[new Headers(init?.headers).get('Authorization') ?? '']
    return Promise.resolve(
      nutzer ? new Response(JSON.stringify({ id: nutzer }), { status: 200 }) : new Response('nein', { status: 401 }),
    )
  }
  if (url.startsWith(`${SUPABASE_URL}/rest/v1/members`)) {
    const nutzer = decodeURIComponent(/user_id=eq\.([^&]+)/.exec(url)?.[1] ?? '')
    return Promise.resolve(new Response(JSON.stringify(MITGLIEDSCHAFTEN[nutzer] ?? []), { status: 200 }))
  }

  if (url === `${BASE}/de/bibliothek/jw-arbeitsheft/`) return text(INDEX_SEITE)
  if (url === `${BASE}${PFAD}/`) return text(ausgabenSeite(seiten.leseprogramm))
  if (url === `${BASE}/de/bibliothek/jw-arbeitsheft/${ALT_SLUG}/`) return seiten.altFehlt ? weg() : text(ALT_SEITE)
  if (url.includes(encodeURI(LESE_SLUG)) || url.includes(LESE_SLUG)) {
    return seiten.leseKaputt ? weg() : text(leseSeite(seiten.memKopf))
  }
  // Fremdsprachige Fassung derselben Woche (Pfad aus dem Umschalter).
  const variante = new RegExp(`^${BASE}/([a-z-]+)/bibliothek/jw-arbeitsheft/`).exec(url)
  if (variante && variante[1] !== 'de') {
    const code = variante[1]!
    if (!seiten.sprachen.includes(code)) return weg()
    const w = [...WOCHEN_SLUGS, ...ALT_WOCHEN_SLUGS].find((x) => url.includes(x))
    return w ? text(wochenSeite(`[${code}] ${w}`, '', seiten.zusatz?.includes(code))) : weg()
  }
  const woche = [...WOCHEN_SLUGS, ...ALT_WOCHEN_SLUGS].find((s) => url.includes(s))
  if (woche) {
    // Kopfzeile aus dem Slug, in der **gemessenen** Form der h1: innerhalb
    // eines Monats „23.-29. März" (mit Bindestrich, den der Parser zum
    // Halbgeviertstrich macht), über den Monatswechsel „27. April–3. Mai".
    const t = woche.split('Zusammenkunft-')[1] ?? ''
    const m = /^(\d+)-(\d+)-([A-Za-zäöü]+)-\d{4}$/.exec(t)
    const kreuz = /^(\d+)-([A-Za-zäöü]+)-(\d+)-([A-Za-zäöü]+)-\d{4}$/.exec(t)
    const kopf = m ? `${m[1]}.-${m[2]}. ${m[3]}` : kreuz ? `${kreuz[1]}. ${kreuz[2]}–${kreuz[3]}. ${kreuz[4]}` : t
    const schalter = umschalter(woche, seiten.sprachen, seiten.fremdeVariante)
    return text(wochenSeite(kopf, seiten.einfach ? schalter.replace(/"/g, "'") : schalter))
  }
  // Wachtturm-Studienausgabe: Übersichtsseite und Artikel (siehe STUDIE).
  if (seiten.studie) {
    if (url === `${BASE}/de/bibliothek/zeitschriften/${STUDIE_SLUG}/`) {
      return text(seiten.studieKarte ? UEBERSICHT_OHNE_KARTEN : STUDIE_UEBERSICHT)
    }
    if (url === `${BASE}/de/bibliothek/zeitschriften/${STUDIE_SLUG_DAVOR}/` && seiten.studieKarte === 'zweite') {
      return text(STUDIE_UEBERSICHT)
    }
    if (url === `${BASE}${STUDIE_ARTIKEL_PFAD}`) return seiten.artikelWeg ? Promise.resolve(new Response('weg', { status: 503 })) : text(studieArtikel('de', seiten.lieder))
    const artikelVariante = new RegExp(`^${BASE}/([a-z-]+)/artikel-es$`).exec(url)
    if (artikelVariante) {
      const code = artikelVariante[1] ?? ''
      return seiten.sprachen.includes(code) ? text(studieArtikel(code, seiten.lieder)) : weg()
    }
  }
  // Sonstige Studienausgaben: nicht vorhanden → applyStudy lässt die Vorlage stehen.
  return weg()
}

/* ---- Function laden ------------------------------------------------------- */

async function loadFn(): Promise<(req: Request) => Promise<Response>> {
  let captured: ((req: Request) => Promise<Response>) | undefined
  const g = globalThis as Record<string, unknown>
  g.Deno = {
    serve: (h: (req: Request) => Promise<Response>) => { captured = h },
    env: { get: (k: string) => UMGEBUNG[k] },
  }
  g.fetch = fakeFetch
  vi.resetModules() // leert zugleich den Seiten-Cache der Function
  await import('../import-week/index.ts')
  return captured as (req: Request) => Promise<Response>
}

interface Antwort {
  week?: {
    range: string
    book: string
    start?: string
    lang?: string
    anlass?: { art: string; von: string }
    mid: { sections: unknown[] }
    we: { sections: { label: string }[] }
    alt?: Record<string, { range: string; mid: { sections: Array<{ items: Array<{ names?: unknown[] }> }> }; we: { sections: unknown[] } }>
  }
  befunde?: Befund[]
  error?: string
  /** HTTP-Status der Antwort — nur `hole()` setzt ihn. */
  status?: number
}

async function hole(body: Record<string, unknown> = {}): Promise<Antwort> {
  const handler = await loadFn()
  const res = await handler(new Request('https://fn.test/import-week', {
    method: 'POST',
    headers: ZUGANG,
    body: JSON.stringify(body),
  }))
  // Der Status gehört zur Antwort: „ist ein Fehler" heißt 404, nicht
  // irgendein Fehlschlag. Ohne ihn zählte auch ein Absturz als richtige Absage.
  return { ...((await res.json()) as Antwort), status: res.status }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(HEUTE))
  seiten = {
    leseprogramm: true, memKopf: 'DONNERSTAG, 2. APRIL', leseKaputt: false,
    sprachen: ['en', 'es', 'fr'],
  }
  geholt = []
  warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
  warnung.mockClear()
})

afterAll(() => {
  vi.useRealTimers()
})

describe('import-week: die gewöhnliche Woche', () => {
  it('liefert die nächste Woche nach `after`', async () => {
    const { week } = await hole({ after: '2026-03-02' })
    expect(week?.start).toBe('2026-03-09')
    expect(week?.range).toBe('9.–15. März')
    expect(week?.lang).toBe('de')
  })

  it('`start` holt genau diese Woche', async () => {
    const { week } = await hole({ start: '2026-04-20' })
    expect(week?.start).toBe('2026-04-20')
  })

  it('ohne `after` die laufende Woche — am Montag wie am Sonntag (16.10.2026)', async () => {
    // Sonntags kam bis dahin die nächste: Die Grenze lag auf dem eigenen
    // Montag, und gesucht wird dahinter. Die App sagt bei „Holen" die
    // laufende an (`naechsteHolWoche`).
    expect((await hole({})).week?.start).toBe('2026-03-02')
    vi.setSystemTime(new Date('2026-03-08T21:00:00Z'))
    expect((await hole({})).week?.start).toBe('2026-03-02')
  })

  it('eine Woche, die es nicht gibt, ist ein 404 mit Meldung', async () => {
    const { week, error } = await hole({ start: '2026-04-21' }) // kein Montag
    expect(week).toBeUndefined()
    expect(error).toContain('2026-04-21')
  })

  it('nach der letzten Woche des Hefts kommt keine — nicht die letzte noch einmal', async () => {
    // Die zweite Lieferung überschrieb im Client die schon geplante Woche.
    const res = await hole({ after: '2099-01-05' }) as Antwort & { ende?: boolean }
    expect(res.week).toBeUndefined()
    expect(res.status).toBe(404)
    expect(res.ende).toBe(true)
  })

  it('der erste Import ohne `after` bekommt die letzte Woche, solange die neue Ausgabe fehlt', async () => {
    // Gegenstück zum Fall darüber: Ohne `after` gibt es noch keine Woche, die
    // überschrieben werden könnte. Am Montag, dem 4. Mai, ist Mai/Juni noch
    // nicht erschienen — eine neue Versammlung bekommt dann die letzte Woche
    // des Hefts statt gar keiner.
    vi.setSystemTime(new Date('2026-05-04T09:00:00Z'))
    const { week, status } = await hole({})
    expect(status).toBe(200)
    expect(week?.start).toBe('2026-04-27')
  })

  it('trägt keinen Anlass', async () => {
    const { week } = await hole({ after: '2026-03-02' })
    expect(week?.anlass).toBeUndefined()
  })
})

/*
  Ein Neuaufbau holt die Wochen des vergangenen Jahres (18.10.2026), damit die
  Auswertung (T126) nicht leer beginnt. Gesucht wird deshalb ab der Ausgabe der
  gefragten Woche — auch einer, die der Index nicht mehr nennt —, und nicht ab
  dem heutigen Monat. Die Einzelheiten der Suche prüft `hefte.test.ts`; hier
  geht es darum, dass die Function `after` und `start` dorthin weitergibt.
*/
describe('import-week: Wochen aus der Vergangenheit', () => {
  it('`after` in der Vergangenheit liefert die Woche aus einer Ausgabe, die der Index nicht mehr nennt', async () => {
    const { week } = await hole({ after: '2026-02-09' })
    expect(week?.start).toBe('2026-02-16')
    expect(week?.range).toBe('16.–22. Februar')
    expect(geholt).toContain(`${BASE}/de/bibliothek/jw-arbeitsheft/${ALT_SLUG}/`)
  })

  it('`start` ebenso', async () => {
    const { week } = await hole({ start: '2026-02-23' })
    expect(week?.start).toBe('2026-02-23')
  })

  it('am Sonntag, dem 1. März, holt „Holen" die laufende Woche — nicht schon die nächste', async () => {
    // Die App fragt nach der Vorwoche (`holenNach`). Bis zum 18.10.2026 zählte
    // hier der heutige Monat, und die Ausgabe Januar/Februar fiel aus der
    // Suche — mit ihr die Woche ab 23. Februar.
    vi.setSystemTime(new Date('2026-03-01T10:00:00Z'))
    const { week } = await hole({ after: '2026-02-16' })
    expect(week?.start).toBe('2026-02-23')
  })

  it('antwortet die ältere Ausgabe nicht mehr, springt die Woche — der Import bricht nicht ab', async () => {
    // `wochen-importieren.mjs` meldet den Sprung als Lücke und endet mit Code 1.
    seiten.altFehlt = true
    const { week, status } = await hole({ after: '2026-02-09' })
    expect(status).toBe(200)
    expect(week?.start).toBe('2026-03-02')
  })

  it('älter als ein Jahr liefert sie nicht und fragt jw.org gar nicht erst danach', async () => {
    // „Heute" ist der 2. März 2026, der Montag vor einem Jahr der 3. März 2025.
    // Der Index nennt noch Januar/Februar 2025 — angefragt wird sie trotzdem nicht.
    const res = await hole({ start: '2025-01-06' })
    expect(res.status).toBe(404)
    expect(res.week).toBeUndefined()
    expect(geholt.some((u) => u.includes('januar-februar-2025-mwb'))).toBe(false)
    expect(geholt.some((u) => /-2024-mwb\//.test(u))).toBe(false)
  })
})

/*
  Der Kern von T65. Zwischen 23.–29. März und 6.–12. April liegt keine
  Wochenseite — weil das Mahl auf einen Donnerstag fällt und die Zusammenkunft
  unter der Woche damit entfällt. Die Woche wird gebaut, nicht geholt.
*/
describe('import-week: die Woche des Gedächtnismahls', () => {
  it('schließt die Lücke — mit Kennung, Anlass und Datum', async () => {
    const { week } = await hole({ after: '2026-03-23' })
    expect(week?.start).toBe('2026-03-30')
    expect(week?.anlass).toEqual({ art: 'mem', von: '2026-04-02' })
  })

  it('ihr Wochenende ist die übliche Vorlage — es findet statt', async () => {
    const { week } = await hole({ after: '2026-03-23' })
    expect(week?.we.sections.map((s) => s.label)).toEqual([
      'ERÖFFNUNG', 'ÖFFENTLICHER VORTRAG', 'WACHTTURM-STUDIUM', 'ABSCHLUSS',
    ])
  })

  it('ihre Zusammenkunft unter der Woche bleibt leer', async () => {
    // Es gibt kein Programm — nicht „noch nicht", sondern gar keins.
    const { week } = await hole({ after: '2026-03-23' })
    expect(week?.mid.sections).toEqual([])
    expect(week?.book).toBe('')
  })

  it('ihr Kopf trägt den Monatswechsel aus', async () => {
    const { week } = await hole({ after: '2026-03-23' })
    expect(week?.range).toBe('30. März–5. April')
  })

  it('holt für sie **keine** Wochenseite', async () => {
    await hole({ after: '2026-03-23' })
    expect(geholt.some((u) => u.includes('Zusammenkunft-30'))).toBe(false)
  })

  it('und die Woche danach geht ganz normal weiter', async () => {
    const { week } = await hole({ after: '2026-03-30' })
    expect(week?.start).toBe('2026-04-06')
    expect(week?.anlass).toBeUndefined()
  })

  it('auch über `start` ist sie erreichbar', async () => {
    const { week } = await hole({ start: '2026-03-30' })
    expect(week?.start).toBe('2026-03-30')
    expect(week?.anlass?.art).toBe('mem')
  })

  it('ihr Wochenende bekommt das Wachtturm-Studium — eine Wochenseite fehlt, der Artikel nicht', async () => {
    // Die Zusammenkunft am Wochenende findet statt (das Mahl ist am
    // Donnerstag), und die Studienausgabe führt ihren Artikel wie jeden
    // anderen. Ohne ihn stünde nur diese eine Woche mit leerer Vorlage da.
    seiten.studie = true
    const { week } = await hole({ after: '2026-03-23', lang: 'de' })
    expect(week?.anlass?.art).toBe('mem') // Positivkontrolle: die gebaute Woche
    const wt = JSON.stringify(week?.we ?? {})
    expect(wt).toContain('[de] Studientitel')
    expect(wt).toContain('[de] Lied 100')
    expect(wt).toContain('Lied 200')
  })
})

/*
  Der Gegenfall, gemessen an der Ausgabe März/April 2024: Fällt das Mahl aufs
  Wochenende, läuft die Zusammenkunft unter der Woche normal — die Seite ist
  da, und es fehlt nichts. Die Woche bekommt trotzdem ihren Anlass.
*/
describe('import-week: Mahl am Wochenende — keine Lücke', () => {
  beforeEach(() => {
    // Sonntag, 15. März 2026 liegt in der Woche 9.–15. März, die es gibt.
    seiten.memKopf = 'SONNTAG, 15. MÄRZ'
  })

  it('legt keine zusätzliche Woche an', async () => {
    const { week } = await hole({ after: '2026-03-09' })
    expect(week?.start).toBe('2026-03-16') // 9.–15. gab es schon, nächste ist 16.
  })

  it('markiert die vorhandene Woche mit dem Anlass', async () => {
    const { week } = await hole({ start: '2026-03-09' })
    expect(week?.start).toBe('2026-03-09')
    expect(week?.anlass).toEqual({ art: 'mem', von: '2026-03-15' })
    // Und sie behält ihr Programm — sie wurde geholt, nicht gebaut.
    expect(week?.mid.sections.length).toBeGreaterThan(0)
  })

  /*
    **Eine Zusicherung bleibt hier ungeprüft, und zwar nachweislich:** das
    frühe `return` in `mitGedaechtnismahl`, das eine zusätzliche Woche
    verhindert, wenn es die schon gibt. Nimmt man es heraus, steht die Woche
    zweimal in der Liste — beide mit demselben Startdatum. `Array#sort` ist
    stabil, der echte Eintrag wurde zuerst hinzugefügt und bleibt vorn, und
    jede Auswahl (`find`) trifft damit weiterhin ihn. Der Doppeleintrag ist
    durch die Schnittstelle der Function nicht zu sehen.

    Festgehalten statt stillschweigend hingenommen: Fiele die Stabilität der
    Sortierung je weg, wäre es plötzlich sichtbar — dann käme die **gebaute**
    Woche statt der geholten, also eine ohne Programm unter der Woche.
  */
})

describe('import-week: fehlt das Datum des Mahls, fällt seine Woche trotzdem nicht aus', () => {
  /*
    Die Seiten stehen lückenhaft da, und ohne Datum sagt nichts, warum. Eine
    übersprungene Woche holte „Holen" nie wieder: Die App sucht nach der
    spätesten geladenen. Also kommt sie gebaut und mit dem Hinweis.
  */
  const faelle: [string, () => void][] = [
    ['die Leseprogramm-Seite antwortet nicht', () => { seiten.leseKaputt = true }],
    ['das Datum ist unlesbar', () => { seiten.memKopf = 'DONNERSTAG, 2. GRUMBEL' }],
    ['die Ausgabe verlinkt kein Leseprogramm', () => { seiten.leseprogramm = false }],
  ]
  it.each(faelle)('%s: die Woche kommt, ohne Anlass, mit Befund', async (_, stelle) => {
    stelle()
    const { week, befunde, status } = await hole({ after: '2026-03-23' })
    expect(status).toBe(200)
    expect(week?.start).toBe('2026-03-30')
    expect(week?.anlass).toBeUndefined()
    expect(week?.mid.sections).toEqual([])
    expect(week?.we.sections.length).toBeGreaterThan(0)
    expect(befunde).toEqual([{ art: 'ohne-seite' }])
  })

  it('Gegenprobe: mit Datum kein Befund', async () => {
    const { befunde } = await hole({ after: '2026-03-23' })
    expect(befunde).toEqual([])
  })

  it('wer vor dem Übernehmen später erneut holt, bekommt sie mit Anlass', async () => {
    seiten.leseKaputt = true
    expect((await hole({ after: '2026-03-23' })).week?.anlass).toBeUndefined()
    seiten.leseKaputt = false
    expect((await hole({ after: '2026-03-23' })).week?.anlass).toEqual({ art: 'mem', von: '2026-04-02' })
  })

  it('und die Woche danach geht normal weiter', async () => {
    seiten.leseKaputt = true
    const { week, befunde } = await hole({ after: '2026-03-30' })
    expect(week?.start).toBe('2026-04-06')
    expect(befunde).not.toContainEqual({ art: 'ohne-seite' })
  })
})

describe('import-week: antwortet der Studienartikel nicht, kommt die Woche trotzdem', () => {
  beforeEach(() => {
    seiten.studie = true
    seiten.artikelWeg = true
  })

  it('Holen gelingt, die Vorlage steht, und der Befund sagt es', async () => {
    const { week, befunde, status } = await hole({ after: '2026-03-02' })
    expect(status).toBe(200)
    expect(week?.start).toBe('2026-03-09')
    expect(JSON.stringify(week?.we)).toContain('(Studienartikel eintragen)')
    expect(befunde).toContainEqual({ art: 'studienartikel' })
  })

  it('ebenso in der Woche des Gedächtnismahls', async () => {
    const { week, befunde, status } = await hole({ after: '2026-03-23' })
    expect(status).toBe(200)
    expect(week?.start).toBe('2026-03-30')
    expect(befunde).toEqual([{ art: 'studienartikel' }])
  })

  it('Gegenprobe: ein noch nicht erschienener Artikel ist kein Befund', async () => {
    seiten.studieKarte = 'keine'
    const { befunde } = await hole({ after: '2026-03-02' })
    expect(befunde).not.toContainEqual({ art: 'studienartikel' })
  })
})

/**
 * **Der fremdsprachige Import** — der Weg, den jede Versammlung geht, deren
 * Sprache nicht Deutsch ist.
 *
 * Er hängt an genau einem Anker: dem „Lesen in"-Umschalter auf der deutschen
 * Wochenseite. Es gibt keinen zweiten Weg zur übersetzten Fassung — die Pfade
 * lassen sich nicht aus dem deutschen ableiten, weil der Slug übersetzt ist.
 * Fällt der Anker weg, importiert jede nichtdeutsche Versammlung ab dann nur
 * noch Deutsch, ohne Fehlermeldung.
 *
 * Die zweite Regel hier ist die **Kulanz**: eine Woche, die es in der
 * Versammlungssprache nicht gibt, ist ein Fehler (der Planer bekäme sonst
 * stillschweigend deutsches Programm). Eine *zusätzliche* Programmsprache, die
 * fehlt, ist keiner — sie wird still übersprungen, und die Woche kommt trotzdem.
 */
describe('import-week: in der Sprache der Versammlung', () => {
  it('holt die übersetzte Fassung über den Umschalter, nicht die deutsche', async () => {
    const { week } = await hole({ after: '2026-03-02', lang: 'es' })
    expect(week?.lang).toBe('es')
    expect(geholt.some((u) => u.startsWith(`${BASE}/es/bibliothek/jw-arbeitsheft/`))).toBe(true)
  })

  it('auch mit einfach angeführtem Umschalter (16.10.2026)', async () => {
    // Ohne das fände keine fremdsprachige Versammlung mehr ihre Woche, sobald
    // jw.org den Umschalter so schreibt wie schon die Liederbuch-Links.
    seiten.einfach = true
    const { week } = await hole({ after: '2026-03-02', lang: 'es' })
    expect(week?.lang).toBe('es')
    expect(geholt.some((u) => u.startsWith(`${BASE}/es/bibliothek/jw-arbeitsheft/`))).toBe(true)
  })

  it('Deutsch braucht den Umweg nicht', async () => {
    await hole({ after: '2026-03-02', lang: 'de' })
    expect(geholt.some((u) => u.startsWith(`${BASE}/de/bibliothek/`) && u.includes('März'))).toBe(true)
    expect(geholt.some((u) => /\/(es|en|fr)\/bibliothek\//.test(u))).toBe(false)
  })

  it('fehlt die Woche in dieser Sprache, ist das ein Fehler — kein stiller Rückfall', async () => {
    /*
      Sonst bekäme eine spanische Versammlung deutsches Programm, ohne dass
      irgendwo stünde, warum.

      **Die Zusicherung war zu weit.** Hier stand `expect(error).toContain('es')`
      — und „es" steckt in „Adresse". Nimmt man die Absage heraus, läuft der
      Import mit `loc = null` weiter und stirbt eine Zeile später an
      „Adresse ausserhalb von jw.org"; `week` blieb leer, der Fehlertext traf
      zufällig, und der Test blieb grün. Die Mutationsprobe hat es gefunden
      (`import-sprache-kein-rueckfall`), 125 von 126 Regeln waren bewacht.

      Geprüft wird jetzt die Absage selbst: Status 404 und der Sprachcode in
      Klammern, wie ihn nur diese eine Meldung schreibt.
    */
    seiten.sprachen = ['en']
    const res = (await hole({ after: '2026-03-02', lang: 'es' })) as Antwort & { code?: string }
    expect(res.week).toBeUndefined()
    expect(res.status).toBe(404)
    expect(res.error).toMatch(/\(es\)/)
    // Den Satz zeigt die App nicht — sie liest den Code und sagt es in der
    // Sprache des Lesers (T121, Phase 10).
    expect(res.code).toBe('sprache-fehlt')
  })

  it('das ISO-Startdatum bleibt sprachunabhängig — daran hängt jede Kennung', async () => {
    const de = await hole({ after: '2026-03-02', lang: 'de' })
    const es = await hole({ after: '2026-03-02', lang: 'es' })
    expect(es.week?.start).toBe(de.week?.start)
  })
})

/**
 * **Der Wachtturm-Studienartikel: deutsch gesucht, in der Zielsprache geholt.**
 *
 * Die Studienausgabe ist die zweite Quelle des Imports, und sie geht einen
 * anderen Weg als die Wochenseite. Der Grund steht bei `STUDIE_UEBERSICHT`:
 * `studySynopses` findet die richtige Karte über eine **deutsche**
 * Monatstabelle und über `\d` — auf einer arabischen oder japanischen
 * Übersichtsseite trifft beides nicht.
 *
 * Diese Verabredung stand bisher nur als Satz im Quelltext. Wer die
 * Übersichtsseite eines Tages „konsequent" lokalisiert, macht damit den
 * Wachtturm-Titel für jede fremdsprachige Versammlung stumm leer — ohne Fehler,
 * ohne Hinweis, und nur am Wochenende sichtbar.
 */
describe('import-week: die Studienausgabe wird deutsch angesteuert', () => {
  const studienUrls = () => geholt.filter((u) => u.includes('/bibliothek/zeitschriften/'))

  it('die Übersicht wird auch für eine spanische Versammlung deutsch geholt', async () => {
    seiten.studie = true
    await hole({ after: '2026-03-02', lang: 'es' })
    const uebersicht = studienUrls().filter((u) => u.includes('wachtturm-studienausgabe'))
    expect(uebersicht.length, 'keine Studienausgabe angefragt').toBeGreaterThan(0)
    for (const u of uebersicht) expect(u).toContain('/de/bibliothek/zeitschriften/')
    expect(uebersicht.some((u) => /\/(es|en|fr)\/bibliothek/.test(u))).toBe(false)
  })

  it('der Artikel selbst kommt in der Sprache der Versammlung', async () => {
    seiten.studie = true
    const { week } = await hole({ after: '2026-03-02', lang: 'es' })
    const wt = JSON.stringify(week?.we ?? {})
    // Titel und Lied vor dem Studium tragen die Sprachmarke der Artikelseite …
    expect(wt).toContain('[es] Studientitel')
    expect(wt).toContain('[es] Lied 100')
    expect(wt).not.toContain('[de] Studientitel')
    // … das **Schlusslied** dagegen nicht: Es wird in den kanonisch deutschen
    // Abschluss-Titel der Wochenend-Vorlage eingesetzt, und dorthin übernimmt
    // `mitLiedNummer` bewusst nur die **Zahl**. Ein lokalisiertes „سرود ۱۵۱"
    // liefe durch keine Übersetzung mehr; „Lied 200" schon.
    expect(wt).toContain('Lied 200')
    expect(wt).not.toContain('[es] Lied 200')
  })

  it('ohne Sprachfassung des Artikels bleibt die Vorlage stehen', async () => {
    // Der Artikel ist neuer als die Übersetzung — dann lieber die leere
    // Vorlage („Studienartikel eintragen") als ein deutscher Titel mitten im
    // italienischen Programm. Die Wochenseite gibt es auf Italienisch, der
    // Artikel bietet nur Spanisch, Englisch und Französisch an.
    //
    // Bis zum 31.10.2026 fuhr dieser Fall Englisch — das bietet der Artikel
    // an. Geprüft war damit der Gegenfall (der Artikel kommt übersetzt), und
    // der Rückweg zur Vorlage lief in keinem Test.
    seiten.studie = true
    seiten.sprachen = ['it']
    const { week } = await hole({ after: '2026-03-02', lang: 'it' })
    // Positivkontrolle: Die Woche kam, und zwar in der italienischen Fassung.
    expect(week?.lang).toBe('it')
    expect(week?.range).toContain('[it]')
    const wt = JSON.stringify(week?.we ?? {})
    expect(wt).toContain('(Studienartikel eintragen)')
    expect(wt).not.toContain('Studientitel')
    expect(wt).not.toContain('Lied 100')
    expect(wt).not.toContain('Lied 200')
  })

  it('steht der Artikel erst in der zweiten infrage kommenden Ausgabe, wird er dort gefunden', async () => {
    // Die Studienausgabe erscheint rund zwei Monate vor der Behandlung,
    // manchmal drei. Fehlt die Woche in der ersten, endet die Suche nicht.
    seiten.studie = true
    seiten.studieKarte = 'zweite'
    const { week } = await hole({ after: '2026-03-02', lang: 'de' })
    expect(JSON.stringify(week?.we ?? {})).toContain('[de] Studientitel')
    expect(studienUrls().filter((u) => u.includes('wachtturm-studienausgabe'))).toEqual([
      `${BASE}/de/bibliothek/zeitschriften/${STUDIE_SLUG}/`,
      `${BASE}/de/bibliothek/zeitschriften/${STUDIE_SLUG_DAVOR}/`,
    ])
  })

  it('steht er in keiner, bleibt die Vorlage — die Woche kommt trotzdem', async () => {
    seiten.studie = true
    seiten.studieKarte = 'keine'
    const { week, status } = await hole({ after: '2026-03-02', lang: 'de' })
    expect(status).toBe(200)
    expect(week?.start).toBe('2026-03-09')
    expect(JSON.stringify(week?.we ?? {})).toContain('(Studienartikel eintragen)')
  })

  it('nennt der Artikel nur ein Lied, ist es das vor dem Studium — ein Schlusslied wird nicht erfunden', async () => {
    // Das letzte Lied ist das Schlusslied — aber nur, wenn es ein zweites gibt.
    // Sonst stünde das Lied vor dem Studium auch im Abschluss.
    seiten.studie = true
    seiten.lieder = 1
    const { week } = await hole({ after: '2026-03-02', lang: 'de' })
    const abschnitte = (week?.we.sections ?? []) as unknown as Array<{ kind?: string; items: Array<{ song?: string; title?: string }> }>
    const wt = abschnitte.find((s) => s.kind === 'wtStudium')
    expect(wt?.items[0]?.song).toBe('[de] Lied 100')
    expect(wt?.items[1]?.title).toBe('[de] Studientitel')
    const abschluss = abschnitte.find((s) => s.kind === 'abschluss')
    expect(abschluss?.items[0]?.title).toBe('Schlussworte · Lied · Gebet')
  })

  it('auf Deutsch braucht der Artikel keinen Umweg', async () => {
    seiten.studie = true
    await hole({ after: '2026-03-02', lang: 'de' })
    expect(geholt.some((u) => /\/(es|en|fr)\/artikel-es$/.test(u))).toBe(false)
  })
})

describe('import-week: weitere Programmsprachen als Varianten', () => {
  it('holt jede gewünschte Sprache mit und hängt sie an die Woche', async () => {
    const { week } = await hole({ after: '2026-03-02', lang: 'de', altLangs: ['en', 'fr'] })
    expect(Object.keys(week?.alt ?? {}).sort()).toEqual(['en', 'fr'])
  })

  it('die Primärsprache wird nicht als eigene Variante mitgeholt', async () => {
    const { week } = await hole({ after: '2026-03-02', lang: 'es', altLangs: ['es', 'en'] })
    expect(Object.keys(week?.alt ?? {})).toEqual(['en'])
  })

  it('eine fehlende Zusatzsprache wird still übersprungen — die Woche kommt trotzdem', async () => {
    seiten.sprachen = ['en']
    const { week } = await hole({ after: '2026-03-02', lang: 'de', altLangs: ['en', 'fr'] })
    expect(week?.start).toBe('2026-03-09')
    expect(Object.keys(week?.alt ?? {})).toEqual(['en'])
  })

  it('eine Variante trägt nur Texte — keine Zuteilungs-Plätze', async () => {
    // `localizedWeek` übernimmt aus einer Variante ohnehin nur Texte; stünden
    // dort Plätze, sähe es aus, als brächte sie eine eigene Struktur mit.
    const { week } = await hole({ after: '2026-03-02', lang: 'de', altLangs: ['en'] })
    const abschnitte = week?.alt?.en?.mid.sections ?? []
    expect(abschnitte.length).toBeGreaterThan(0)
    for (const s of abschnitte) {
      for (const item of s.items) {
        if ('names' in item) expect(item.names).toEqual([])
      }
    }
  })

  it('höchstens vier — die Abrufe gegenüber jw.org bleiben überschaubar', async () => {
    seiten.sprachen = ['en', 'es', 'fr', 'it', 'pt', 'nl']
    const { week } = await hole({
      after: '2026-03-02', lang: 'de', altLangs: ['en', 'es', 'fr', 'it', 'pt', 'nl'],
    })
    expect(Object.keys(week?.alt ?? {})).toHaveLength(4)
  })

  it('die Sprachen laufen nebeneinander, nicht hintereinander', async () => {
    /*
     * Jede Variante braucht zwei Abrufe: die Wochenseite und den
     * Studienartikel. Nacheinander sind das bei vier Sprachen acht Runden
     * gegen jw.org — jede rund eine halbe Sekunde, und alle gegen das
     * Zeitbudget dieser Function.
     *
     * Messbar ist das an der **Reihenfolge** der Abrufe: Laufen die Sprachen
     * nebeneinander, sind beide Wochenseiten draußen, bevor der erste
     * Studienartikel drankommt. Nacheinander käme die zweite Wochenseite erst
     * nach dem ersten Artikel.
     */
    seiten.studie = true
    seiten.sprachen = ['en', 'fr']
    await hole({ after: '2026-03-02', lang: 'de', altLangs: ['en', 'fr'] })

    const stelle = (muster: RegExp): number => geholt.findIndex((u) => muster.test(u))
    const frSeite = stelle(/\/fr\/bibliothek\/jw-arbeitsheft\//)
    const enArtikel = stelle(/\/en\/artikel-es$/)
    expect(frSeite, 'die französische Wochenseite wurde gar nicht geholt').toBeGreaterThan(-1)
    expect(enArtikel, 'der englische Studienartikel wurde gar nicht geholt').toBeGreaterThan(-1)
    expect(frSeite).toBeLessThan(enArtikel)
  })

  it('ohne Zusatzsprachen entsteht gar kein `alt`-Feld', async () => {
    const { week } = await hole({ after: '2026-03-02', lang: 'de' })
    expect(week?.alt).toBeUndefined()
  })

  it('die Gedächtnismahl-Woche bekommt keine Varianten — es gibt keine Seite dazu', async () => {
    const { week } = await hole({ after: '2026-03-23', lang: 'de', altLangs: ['en'] })
    expect(week?.anlass?.art).toBe('mem')
    expect(week?.alt).toBeUndefined()
  })

  /**
   * **Die einzige Woche, die die App selbst schreibt** — und deshalb die
   * einzige, deren Texte auch für eine fremdsprachige Versammlung kanonisch
   * deutsch dastehen.
   *
   * Für die Gedächtnismahl-Woche druckt der Herausgeber kein Arbeitsheft; es
   * gibt keine Seite, aus der sich ein Wochenkopf holen ließe. `wochenSpanne`
   * baut ihn deshalb aus dem Datum — auf Deutsch, wie jede Vorlage in diesem
   * Projekt. Übersetzt wird er erst bei der Anzeige (`tp`).
   *
   * Wer das nicht weiß, „behebt" hier irgendwann den vermeintlichen Fehler und
   * schreibt den Kopf lokalisiert in die Daten. Dann läuft er durch keinen
   * Übersetzer mehr — und steht für jede andere Programmsprache derselben
   * Versammlung in der falschen.
   */
  it('die Gedächtnismahl-Woche steht kanonisch deutsch da — auch auf Spanisch', async () => {
    const { week } = await hole({ after: '2026-03-23', lang: 'es' })
    expect(week?.anlass?.art).toBe('mem')
    expect(week?.lang).toBe('es')
    // Der Kopf ist deutsch …
    expect(week?.range).toMatch(/März|April/)
    // … und genau deshalb übersetzbar. Ohne diese Zeile bliebe offen, ob das
    // Deutsche eine Absicht ist oder eine Lücke.
    expect(makeTr('es')(week?.range ?? '')).not.toBe(week?.range)
    expect(makeTr('ru')(week?.range ?? '')).not.toBe(week?.range)
  })
})

/**
 * **Was der Parser nicht kennt, reist mit der Woche** (31.10.2026). Bis dahin
 * rät er still: Ein neuer Punkt bekam einen geratenen Platz, und erst wer die
 * Woche plante, konnte es merken. Jetzt nennt die Antwort die Stellen
 * (`befunde`), das Blatt „Programm holen" zeigt sie, und das Protokoll sagt es
 * dem Betreiber auf Deutsch.
 *
 * Die Wochenseite hier ist so gebaut, dass der Parser ihren Punkt unter
 * „SERVO XI" nicht kennt — „DOMO XI DOMO" ist keine Form, die er versteht.
 */
describe('import-week: Befunde reisen mit der Woche', () => {
  /**
   * Der unbekannte Punkt — mit der Kennung, die er in der Woche trägt, die
   * hinausgeht: Daran markiert ihn der Plan nach dem Übernehmen (Review Nr. 4,
   * 1.11.2026). Gesucht über den Titel, den er dort hat.
   */
  const unbekannt = (week: Antwort['week']): Befund => {
    const punkte = (week?.mid.sections ?? []) as Array<{ items: Array<{ iid?: string; title?: string }> }>
    const iid = punkte.flatMap((s) => s.items).find((i) => i.title === 'Konvo Beg')?.iid ?? '(fehlt)'
    return { art: 'unbekannt', nr: 4, iid, titel: 'Konvo Beg', form: 'DOMO XI DOMO' }
  }
  const gliederungen = (befunde: Befund[] = []) => befunde.filter((b) => b.art === 'gliederung').map((b) => b.sprache)

  it('der unbekannte Punkt steht in der Antwort und im Protokoll', async () => {
    const { week, befunde } = await hole({ after: '2026-03-02' })
    expect(week?.start).toBe('2026-03-09')
    expect(befunde).toContainEqual(unbekannt(week))
    expect(String(warnung.mock.calls[0]?.[1])).toContain('Punkt 4 „Konvo Beg": Form „DOMO XI DOMO"')
  })

  it('für eine spanische Versammlung prüft die deutsche Fassung die Form — wie sie die Plätze liefert', async () => {
    const { week, befunde } = await hole({ after: '2026-03-02', lang: 'es' })
    expect(week?.lang).toBe('es')
    // Die Kennung der spanischen Woche — die deutsche geht nicht hinaus.
    expect(befunde).toContainEqual(unbekannt(week))
    // Gleich gegliedert wie die deutsche: kein Befund dazu.
    expect(gliederungen(befunde)).toEqual([])
  })

  it('gliedert sich die Fassung der Versammlung anders, sagt die Antwort es', async () => {
    seiten.zusatz = ['es']
    const { befunde } = await hole({ after: '2026-03-02', lang: 'es' })
    expect(befunde).toContainEqual(expect.objectContaining({ art: 'gliederung', sprache: 'es' }))
  })

  it('ebenso bei einer weiteren Programmsprache — die Variante bleibt trotzdem dabei', async () => {
    seiten.zusatz = ['fr']
    const { week, befunde } = await hole({ after: '2026-03-02', lang: 'de', altLangs: ['en', 'fr'] })
    expect(Object.keys(week?.alt ?? {}).sort()).toEqual(['en', 'fr'])
    // Nur die abweichende Sprache, nicht die gleich gegliederte.
    expect(gliederungen(befunde)).toEqual(['fr'])
  })

  it('die Woche des Gedächtnismahls ist gebaut, nicht geparst — sie meldet nichts', async () => {
    const { week, befunde } = await hole({ after: '2026-03-23' })
    expect(week?.anlass?.art).toBe('mem')
    expect(befunde).toEqual([])
    expect(warnung).not.toHaveBeenCalled()
  })
})

describe('import-week: Netz und Aufruf', () => {
  it('dieselbe Seite wird nicht zweimal geholt (Zwischenspeicher)', async () => {
    const handler = await loadFn()
    const einmal = async () =>
      await handler(new Request('https://fn.test/import-week', {
        method: 'POST', headers: ZUGANG, body: JSON.stringify({ after: '2026-03-02' }),
      }))
    await einmal()
    const nachErstem = geholt.length
    geholt = []
    await einmal()
    // Der zweite Lauf kommt mit deutlich weniger Abrufen aus als der erste.
    expect(geholt.length).toBeLessThan(nachErstem)
  })

  it('ein Vorab-Aufruf des Browsers (OPTIONS) wird beantwortet, ohne etwas zu holen', async () => {
    const handler = await loadFn()
    geholt = []
    const res = await handler(new Request('https://fn.test/import-week', { method: 'OPTIONS' }))
    expect(res.status).toBe(200)
    expect(geholt).toEqual([])
  })

  it('ein Aufruf ohne JSON-Rumpf stürzt nicht ab, sondern sucht die nächste Woche', async () => {
    const handler = await loadFn()
    const res = await handler(new Request('https://fn.test/import-week', { method: 'POST', headers: ZUGANG }))
    expect([200, 404]).toContain(res.status)
  })
})

describe('import-week: geholt wird nur bei jw.org', () => {
  /*
   * Diese Function holt Seiten aus dem Netz, und sie stand offen: `verify_jwt`
   * lässt den öffentlichen Schlüssel durch, der per Design im Bundle liegt (seit
   * dem 1.10.2026 prüft sie selbst, wer fragt — siehe „wer Wochen holen darf").
   * Wer die Adresse bestimmen konnte, hatte damit einen Boten in der
   * Supabase-Umgebung —
   * `http://10.0.0.5:8080/` ist von dort erreichbar, von außen nicht, und der
   * zurückgereichte Fehlertext verriet, ob und wie dort etwas antwortet.
   *
   * Zwei Schlösser, beide hier geprüft: Das `url`-Feld gibt es nicht mehr
   * (kein Aufrufer hat es je geschickt), und `fetchText` lässt als einzige
   * Engstelle nur https://www.jw.org durch.
   */
  const FREMD = 'http://169.254.169.254/latest/meta-data/'

  /** Adressen, die nicht zu jw.org gehören — muss immer leer sein. */
  const fremdeAbrufe = (): string[] => geholt.filter((u) => !u.startsWith(`${BASE}/`))

  it('ein `url` im Rumpf wird nicht geholt — die Woche kommt aus dem Arbeitsheft', async () => {
    const { week } = await hole({ url: FREMD, after: '2026-03-02' })
    // Die Anfrage läuft ganz normal durch: das Feld ist schlicht wirkungslos.
    expect(week?.start).toBe('2026-03-09')
    expect(fremdeAbrufe()).toEqual([])
    expect(geholt).toContain(`${BASE}/de/bibliothek/jw-arbeitsheft/`)
  })

  it.each([
    ['fremder Host', 'https://evil.example/x'],
    ['internes Netz', 'http://10.0.0.5:8080/'],
    ['Metadaten-Dienst', FREMD],
    ['lokale Datei', 'file:///etc/passwd'],
    ['unverschlüsselt, aber jw.org', 'http://www.jw.org/de/'],
    ['täuschender Host', 'https://www.jw.org.evil.example/de/'],
  ])('%s wird nie abgerufen, auch nicht als `url`', async (_name, url) => {
    await hole({ url, after: '2026-03-02' })
    expect(geholt).not.toContain(url)
    expect(fremdeAbrufe()).toEqual([])
  })

  it('auch eine fremde Adresse aus dem „Lesen in"-Umschalter wird nicht geholt', async () => {
    // Der zweite Weg: nicht der Aufrufer bestimmt die Adresse, sondern das
    // Markup der geholten Seite. Deshalb sitzt die Prüfung in `fetchText` und
    // nicht beim Auswerten des Rumpfes.
    seiten.fremdeVariante = { code: 'xx', url: FREMD }
    const { week, error } = await hole({ after: '2026-03-02', lang: 'xx' })
    expect(fremdeAbrufe()).toEqual([])
    // Die Sprache gilt als nicht verfügbar; eine Woche entsteht nicht.
    expect(week).toBeUndefined()
    expect(error).toBeTruthy()
  })

  it('eine fremde Adresse als Sprachvariante lässt die Woche unbeschadet', async () => {
    // Varianten sind Beiwerk: Fällt eine weg, steht die Woche trotzdem.
    seiten.fremdeVariante = { code: 'xx', url: FREMD }
    const { week } = await hole({ after: '2026-03-02', altLangs: ['xx', 'en'] })
    expect(fremdeAbrufe()).toEqual([])
    expect(Object.keys(week?.alt ?? {})).toEqual(['en'])
  })

  it('jw.org ohne „www" ist jw.org — die Sperre trifft fremde Hosts, nicht diesen', async () => {
    // Gegenprobe zu den Fällen oben: Wer die Prüfung auf `www.` verengt,
    // verlöre eine Sprachfassung, deren Umschalter die kurze Adresse nennt.
    const kurz = `https://jw.org/xx/bibliothek/jw-arbeitsheft/${SLUG}/${WOCHEN_SLUGS[1]}/`
    seiten.fremdeVariante = { code: 'xx', url: kurz }
    const { status } = await hole({ after: '2026-03-02', lang: 'xx' })
    expect(geholt).toContain(kurz)
    expect(status).toBe(200)
  })

  it('der Fehlertext verrät den Abruf nicht', async () => {
    // Vorher stand in der Antwort `HTTP 404 bei <Adresse>` — genau das machte
    // den Boten nützlich: Er sagte, ob dort etwas antwortet und mit welchem
    // Status. Der Text gehört in die Logs, nicht zum Aufrufer.
    const handler = await loadFn()
    seiten.leseprogramm = false
    const res = await handler(new Request('https://fn.test/import-week', {
      method: 'POST',
      headers: ZUGANG,
      body: JSON.stringify({ start: 'kein-datum' }),
    }))
    const { error } = (await res.json()) as Antwort
    expect(error ?? '').not.toContain('http')
    expect(error ?? '').not.toMatch(/HTTP \d{3}/)
  })
})

describe('import-week: wer Wochen holen darf', () => {
  /*
   * Gemessen am 1.10.2026 gegen die deployte Function: Mit dem öffentlichen
   * Publishable-Key — er steht in jedem ausgelieferten Bündel — kam ohne
   * Anmeldung `200` und eine ganze Woche. `verify_jwt` lässt ihn durch, und
   * die Function prüfte nichts selbst. Das README versprach „nur eingeloggte
   * Mitglieder". Jetzt dürfen es Mitglieder (die App) und Wartungsskripte mit
   * Secret-Schlüssel — und eine Absage kommt, bevor jw.org gefragt wird.
   */
  const ruf = async (kopf: Record<string, string>): Promise<Response> => {
    const handler = await loadFn()
    return handler(new Request('https://fn.test/import-week', {
      method: 'POST',
      headers: kopf,
      body: JSON.stringify({ after: '2026-03-02' }),
    }))
  }
  const jwAbrufe = (): string[] => geholt.filter((u) => u.startsWith(`${BASE}/`))
  const PUBLISHABLE = 'sb_publishable_test'

  it('ohne Anmeldung nicht — 401, und jw.org wird gar nicht erst gefragt', async () => {
    const res = await ruf({})
    expect(res.status).toBe(401)
    expect(jwAbrufe()).toEqual([])
  })

  it('mit dem öffentlichen Publishable-Key allein ebenso wenig', async () => {
    const res = await ruf({ apikey: PUBLISHABLE, Authorization: `Bearer ${PUBLISHABLE}` })
    expect(res.status).toBe(401)
    expect(jwAbrufe()).toEqual([])
  })

  it('angemeldet, aber ohne Mitgliedschaft nicht — 403', async () => {
    const res = await ruf({ apikey: PUBLISHABLE, Authorization: 'Bearer fremd-jwt' })
    expect(res.status).toBe(403)
    expect(jwAbrufe()).toEqual([])
  })

  it('ein Mitglied darf — so ruft die App', async () => {
    const res = await ruf({ apikey: PUBLISHABLE, Authorization: 'Bearer mitglied-jwt' })
    expect(res.status).toBe(200)
    expect(((await res.json()) as Antwort).week?.start).toBe('2026-03-09')
  })

  it('ein Wartungsskript mit Secret-Schlüssel darf — ohne Sitzung und ohne Rückfrage', async () => {
    const res = await ruf({ apikey: SECRET, Authorization: `Bearer ${SECRET}` })
    expect(res.status).toBe(200)
    expect(geholt.some((u) => u.startsWith(SUPABASE_URL))).toBe(false)
  })

  it('auch mit dem alten Service-Role-Schlüssel', async () => {
    const res = await ruf({ apikey: SERVICE_ROLE, Authorization: `Bearer ${SERVICE_ROLE}` })
    expect(res.status).toBe(200)
  })

  it('ein fremder Secret-Schlüssel zählt nicht — und der Dienstschlüssel nur im apikey-Kopf', async () => {
    expect((await ruf({ apikey: 'sb_secret_falsch' })).status).toBe(401)
    // In `Authorization` stehen Sitzungen; dort öffnet der Schlüssel nichts.
    expect((await ruf({ apikey: PUBLISHABLE, Authorization: `Bearer ${SECRET}` })).status).toBe(401)
  })
})
