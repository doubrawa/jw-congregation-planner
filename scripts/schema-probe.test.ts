import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ATTRAPPE_SCHLUESSEL,
  ATTRAPPE_URL,
  type Aufruf,
  befunde,
  fahre,
  type FunktionsAntwort,
  type FunktionsKontext,
  MAX_ZEILEN,
  REDET_MIT_DB,
  SCHEMA_SQL,
  schemaFehler,
  schemaFunktion,
  schemaSpalten,
  standTabellen,
  tabelleVon,
  type Umgebung,
  type Zeile,
} from './schema-attrappe'
import { probeDateiText, wertAusEnvText } from './gemeinsam.mjs'
import { AUSGENOMMEN, tabellenAusSchema } from './sicherung.mjs'
import { absageAnlage, eigeneSlots, ersterMontagAb, fremdeSlots, montagVon, stufenAnlage, tagPlus, uebernahmeAnlage, vorbeiKandidaten } from './mitgliedsrechte-probe.mjs'
import { uuid5 } from './wochenplanung-importieren.mjs'
import { abschnitt, tabelle, wochenKopf, wochenuebersichtDocx } from './wochenuebersicht-attrappe'
import { LABEL_WT_STUDIUM } from '../src/data/constants'
import { wasBleibt, zeitraumGueltig } from '../supabase/functions/_shared/trolley.ts'

/*
 * **Die Proben spielen am Montag, dem 7. September 2026** — die Bestände unten
 * liegen kurz davor. Seit T125 richten sich Importe und Angleichen nach dem
 * heutigen Tag (ein Jahr zurück, acht Wochen zurück). Mit der echten Uhr fielen
 * die Bestände von selbst aus dem Fenster, sobald genug Zeit vergangen ist, und
 * die Proben würden rot, ohne dass sich am Code etwas geändert hätte.
 */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 7, 9, 0))
})
afterEach(() => vi.useRealTimers())

/**
 * **Jedes Wartungsskript fährt einmal gegen die Attrappe, und jeder seiner
 * REST-Aufrufe muss zu `schema.sql` passen.**
 *
 * Warum überhaupt, steht im Kopf von `schema-attrappe.ts`. Hier steht, *wie*:
 * je Skript ein Lauf (oder zwei, wo es zwei Wege gibt) mit gerade so viel
 * Bestand, dass es bis zu seinen Schreibaufrufen kommt. Ob es dort ankam,
 * sagt `erwartet` — ohne diese Zusage bestünde ein Lauf die Probe auch dann,
 * wenn er beim ersten Lesen ausstiege und nichts geschrieben hätte.
 *
 * **Kein Skript fällt heraus, ohne dass es jemand entschieden hat.** Die
 * Skripte mit Datenbankzugriff werden aus dem Verzeichnis ermittelt (dieselbe
 * Erkennung wie in `schluessel-einheitlich.test.ts`); jedes braucht hier einen
 * Lauf oder eine Ausnahme mit Begründung.
 *
 * Alle Eingaben sind **Platzhalter** („Probe", `.invalid`, Kennungen aus
 * Nullen) — keine nachempfundenen Namen, keine Daten aus NWS.
 */

const dir = import.meta.dirname
const MODULE = import.meta.glob('./*.mjs') as Record<string, () => Promise<Record<string, unknown>>>

/** Feste, sprechende Kennungen: `k(12)` → `00000000-0000-4000-8000-000000000012`. */
const k = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const C = k(1) // Versammlung
const CB = k(2) // zweite Versammlung (Mandanten-Nachweis)
const G1 = k(11) // Gruppe
const G2 = k(12) // zweite Gruppe — die „fremde" der Rechte-Stufen
const H1 = k(21) // Haushalt
const P1 = k(31)
const P2 = k(32)
const P_ALT = k(33) // Person vor dem Zurücksetzen
const P3 = k(34) // Planer (Rechte-Stufe)
const P4 = k(35) // Gruppenaufseher
const U1 = k(41) // Konten
const U2 = k(42)
const U3 = k(43)
const U4 = k(44)
const G_ALT = k(51) // Gruppe vor dem Zurücksetzen

/** Die App-Person zu einer NWS-Person — so vergibt sie `build-personen-sql.mjs`. */
const NWS_PERSON = uuid5('person:101')
const NWS_PERSONEN = [{ ID: 101, mid: 1, cid: 7, a: 'Probe', b: 'Eins' }]

/** Dieselbe Person in den Exporten: Personenliste und Wochenübersicht (Vorsitz und Mikrofon). */
const PROBE_PERSONENLISTE = 'PersonID,FirstName,LastName,DisplayName\r\n101,Probe,Eins,Probe Eins\r\n'
const UEBERSICHT_DATEI = 'Probe August 2026 Wochenübersicht.docx'
function probeUebersicht({ kopf = ['August 24-30'], vorsitz = 'Probe Eins' }: { kopf?: string[]; vorsitz?: string } = {}) {
  return wochenuebersichtDocx([
    wochenKopf(...kopf),
    tabelle([['Vorsitzender', vorsitz, 'Anfangsgebet', '·']]),
    abschnitt('Dienste unter der Woche', [['Mikrofone', 'Probe Eins']]),
  ])
}

/** Eine Eingabedatei auf die Platte — Text und Buffer wörtlich, alles andere als JSON. */
function eingabeSchreiben(ordner: string, name: string, inhalt: unknown) {
  fs.writeFileSync(path.join(ordner, name), typeof inhalt === 'string' || Buffer.isBuffer(inhalt) ? inhalt : JSON.stringify(inhalt))
}

/** Eine Sicherung über jede Tabelle aus schema.sql, wie `sicherung.mjs` sie schreibt; gefüllt ist nur, was der Lauf braucht. */
function volleSicherung(gefuellt: Record<string, Zeile[]>, konten: { id: string; email: string }[]) {
  const tabellen: Record<string, Zeile[]> = {}
  for (const t of tabellenAusSchema(SCHEMA_SQL) as { name: string }[]) if (!(t.name in AUSGENOMMEN)) tabellen[t.name] = gefuellt[t.name] ?? []
  return { erstellt: '2026-11-08T20:00:00.000Z', projekt: 'probe', konten, tabellen }
}

/** Ein Tag später oder früher, als ISO-Datum. */
function plusTage(iso: string, tage: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + tage)
  return d.toISOString().slice(0, 10)
}

/** Eine Programmwoche in der Form des Imports — mit Platzhaltern statt Wortlaut. */
function probeWoche(start: string, namen: Record<string, unknown>[] = [], helpers: Record<string, unknown> = {}) {
  return {
    start,
    range: 'Probewoche',
    mid: {
      date: '',
      end: '',
      sections: [
        {
          label: 'PROBE',
          farbe: 'neutral',
          items: [
            {
              iid: 'probe-punkt',
              title: 'Probe-Punkt',
              meta: '',
              names: namen.length
                ? namen
                : [
                    { name: '', rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' },
                    { name: '', bereichsKey: 'schulung' },
                    { name: '', bereichsKey: 'schulungPartner' },
                  ],
            },
          ],
        },
      ],
      helpers,
    },
    we: { date: '', end: '', sections: [], helpers: {} },
  }
}

/** Anmeldung und Schlüssel für die beiden RLS-Proben — sie lesen aus der Umgebung. */
const ANON = {
  SUPABASE_ANON_KEY: 'sb_publishable_attrappe_000000',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_ein_anderer_000000',
}

interface Lauf {
  titel: string
  /**
   * Was gefahren wird — meist `main` mit einer Aufrufzeile; `dateien` ist das
   * Verzeichnis der Eingaben, `zusatz` hängen einzelne Proben an (`--trocken`).
   */
  fahren: (m: Record<string, (...a: unknown[]) => Promise<unknown>>, dateien: string, zusatz?: string[]) => Promise<unknown>
  umgebung?: Umgebung
  /** Eingabedateien (Name → Inhalt; Text und Buffer wörtlich, ein Objekt als JSON). */
  dateien?: Record<string, unknown>
  /** Aufrufe, die der Lauf erreicht haben muss: „METHODE tabelle". */
  erwartet: string[]
}

/** Das Trolley-Recht einer Person, wie die Function es liest (`darfTrolley`). */
const hatTrolleyRecht = (person: Zeile): boolean => Boolean((person.priv as Record<string, unknown> | null | undefined)?.zeugnis)

/**
 * **Die Function `trolley`**, so weit nachgestellt, dass die Probe ihre
 * Antworten bekommt (T121, Phase 7): die Tür aus `trolley/index.ts` mit den
 * Regeln aus `_shared/trolley.ts`. Eintragen nur mit dem Trolley-Recht der
 * eigenen Person (`darf`), austragen nur, wer im Termin steht, einen Trolley
 * entfernen nur der Admin — dann gehen seine Termine mit. Einen Rumpf, den die
 * echte Function nicht verstünde, weist sie wie diese mit `bad-request` ab, und
 * die Probe meldete ihn als kaputt.
 *
 * Geschrieben wird wie dort mit der Dienstrolle, an jeder Richtlinie vorbei.
 * Was die Probe nicht schickt — einen Partner, `dazukommen` —, kennt sie nicht
 * und sagt es, statt still etwas zu erfinden.
 */
function trolleyFunktion(
  rumpf: Record<string, unknown>,
  { tabellen, wer }: FunktionsKontext,
  darf: (person: Zeile) => boolean = hatTrolleyRecht,
): FunktionsAntwort {
  const nein = (error: string): FunktionsAntwort => ({
    status: error === 'kein-recht' || error === 'forbidden' ? 403 : error === 'bad-request' ? 400 : 409,
    json: { error },
  })
  // Wie `istKennung` in `trolley/index.ts`.
  const kennung = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 80
  const ich = (tabellen.members ?? []).find((m) => m.user_id === wer?.id)
  const person = (tabellen.persons ?? []).find((p) => p.id === ich?.person_id)
  if (!ich || !person) return { status: 403, json: { error: 'no-person' } }
  const termine = (tabellen.trolley_termine ??= [])
  const trolleys = (tabellen.trolleys ??= [])
  const entfernen = (liste: Zeile[], z: Zeile): void => {
    liste.splice(liste.indexOf(z), 1)
  }

  if (rumpf.aktion === 'eintragen') {
    const t = (rumpf.termin ?? {}) as Record<string, unknown>
    if (t.partner !== null) throw new Error('Attrappe: einen Partner kennt die nachgestellte Function nicht — die Probe trägt allein ein')
    const { datum, von, bis } = t
    if (!kennung(t.id) || !kennung(t.trolleyId) || typeof datum !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) return nein('bad-request')
    if (typeof von !== 'string' || typeof bis !== 'string' || !zeitraumGueltig(von, bis)) return nein('bad-request')
    if (!darf(person)) return nein('kein-recht')
    if (!trolleys.some((x) => x.id === t.trolleyId)) return nein('weg')
    const termin = {
      id: t.id, congregation_id: ich.congregation_id, trolley_id: t.trolleyId, datum, von, bis,
      person_id: person.id, partner_id: null, gemeinsam: false,
    }
    termine.push(termin)
    return { json: { ok: true, termin } }
  }
  if (rumpf.aktion === 'austragen') {
    if (!kennung(rumpf.id)) return nein('bad-request')
    const termin = termine.find((x) => x.id === rumpf.id)
    if (!termin) return nein('weg')
    const bleibt = wasBleibt(String(termin.person_id), (termin.partner_id as string | null) ?? null, String(person.id))
    if (bleibt === undefined) return nein('forbidden')
    if (bleibt) Object.assign(termin, { person_id: bleibt.person, partner_id: null, gemeinsam: false })
    else entfernen(termine, termin)
    return { json: { ok: true, termin: bleibt ? termin : null } }
  }
  if (rumpf.aktion === 'entfernen') {
    if (!kennung(rumpf.trolleyId)) return nein('bad-request')
    if (!ich.admin) return nein('forbidden')
    const trolley = trolleys.find((x) => x.id === rumpf.trolleyId)
    if (!trolley) return nein('weg')
    entfernen(trolleys, trolley)
    // Die Kaskade, die die Attrappe selbst nicht kennt.
    const seine = termine.filter((x) => x.trolley_id === trolley.id)
    for (const x of seine) entfernen(termine, x)
    return { json: { ok: true, termine: seine.length } }
  }
  throw new Error(`Attrappe: die Aktion ${String(rumpf.aktion)} kennt die nachgestellte Function nicht`)
}

/**
 * **Die echten Edge Functions** `tauschen` und `send-plan` (seit 31.10.2026):
 * Die Probe misst das Tauschen an der Function selbst, und was sie dort
 * erwartet, soll an genau deren Code hängen — eine nachgestellte liefe davon,
 * sobald die echte sich ändert. Geladen wie in `supabase/functions/_test`
 * (`Deno` als Global, nur für den Import); jede redet über `fetch` mit derselben
 * Attrappe — nach dem Aufrufer fragt sie `/auth/v1/user`, die Tabellen schreibt
 * sie mit der Dienstrolle. Ihre REST-Aufrufe stehen damit ebenfalls unter der
 * Prüfung gegen schema.sql. Ohne VAPID-Schlüssel geht kein Push hinaus.
 *
 * Dazu `substitute` für den Aufruf 'absage' (120, 121): Wem ein Platz gehört,
 * urteilt dort die Function selbst, an der Woche. Und `kalender` (122–126): Ihr
 * Abruf ist ein GET ohne Anmeldung, die Antwort ein Kalender als Text.
 */
const ECHTE_FUNCTIONS = {
  tauschen: () => import('../supabase/functions/tauschen/index.ts'),
  'send-plan': () => import('../supabase/functions/send-plan/index.ts'),
  substitute: () => import('../supabase/functions/substitute/index.ts'),
  kalender: () => import('../supabase/functions/kalender/index.ts'),
}
const echteHandler = new Map<string, (req: Request) => Promise<Response>>()
beforeAll(async () => {
  const g = globalThis as Record<string, unknown>
  const umgebung: Record<string, string> = { SUPABASE_URL: ATTRAPPE_URL, SUPABASE_SERVICE_ROLE_KEY: ATTRAPPE_SCHLUESSEL }
  for (const [name, laden] of Object.entries(ECHTE_FUNCTIONS)) {
    g.Deno = {
      env: { get: (schluessel: string) => umgebung[schluessel] },
      serve: (handler: (req: Request) => Promise<Response>) => echteHandler.set(name, handler),
    }
    try {
      await laden()
    } finally {
      delete g.Deno
    }
  }
})

/**
 * Eine echte Function als Function der Attrappe: dieselbe Methode, dieselbe
 * Adresse, dieselben Kopfzeilen, derselbe Rumpf. Was nicht JSON ist, kommt als
 * Text samt Typ zurück.
 */
const echt =
  (name: keyof typeof ECHTE_FUNCTIONS) =>
  async (rumpf: Record<string, unknown>, { kopf, methode, adresse }: FunktionsKontext): Promise<FunktionsAntwort> => {
    const anfrage = new Request(adresse, { method: methode, headers: kopf, body: methode === 'GET' ? undefined : JSON.stringify(rumpf) })
    const antwort = await echteHandler.get(name)!(anfrage)
    const typ = antwort.headers.get('Content-Type') ?? ''
    return typ.includes('json') ? { status: antwort.status, json: await antwort.json() } : { status: antwort.status, text: await antwort.text(), typ }
  }

const LAEUFE: Record<string, Lauf[]> = {
  'testversammlung-anlegen.mjs': [
    {
      titel: 'anlegen',
      fahren: (m) => m.main!(['--wochen', '1']),
      umgebung: { funktionen: { 'import-week': () => ({ json: { week: probeWoche('2026-08-24') } }) } },
      erwartet: [
        'POST congregations', 'POST groups', 'POST households', 'POST persons', 'PATCH groups',
        'POST services', 'POST fs_rules', 'POST weeks', 'POST members', 'PATCH persons',
      ],
    },
    {
      titel: 'entfernen',
      fahren: (m) => m.main!(['--entfernen', 'Probeversammlung Talheim', '--wirklich']),
      umgebung: { bestand: { congregations: [{ id: C, name: 'Probeversammlung Talheim' }] } },
      erwartet: ['GET congregations', 'GET members', 'GET persons', 'GET weeks', 'DELETE congregations'],
    },
  ],

  'versammlung-anlegen.mjs': [
    {
      titel: 'anlegen',
      fahren: (m) =>
        m.main!([
          '--name', 'Probeversammlung', '--saal', 'Probe-Saal', '--mid', '2 19:00', '--we', '0 10:00',
          '--vorname', 'Probe', '--nachname', 'Planer', '--sprache', 'de',
        ]),
      // Der erste Admin bekommt einen Anmelde-Link (T121, Phase 8) — keinen Code mehr.
      erwartet: ['POST congregations', 'POST persons', 'POST services', 'POST anmelde_links'],
    },
  ],

  // Der Notzugang (T121, Phase 8): die Person suchen, ihren Link ausstellen.
  'zugang-ausstellen.mjs': [
    {
      titel: 'Link ausstellen',
      fahren: (m) => m.main!(['--person', 'Probe Planer']),
      umgebung: {
        bestand: {
          congregations: [{ id: C, name: 'Probeversammlung' }],
          persons: [{ id: P1, congregation_id: C, fn: 'Probe', ln: 'Planer' }],
        },
      },
      erwartet: ['GET congregations', 'GET persons', 'POST anmelde_links'],
    },
  ],

  'rollen-nachtragen.mjs': [
    {
      titel: 'Beschriftung nachtragen',
      fahren: (m) => m.main!([]),
      umgebung: { bestand: { weeks: [{ congregation_id: C, start: '2026-08-24', data: probeWoche('2026-08-24') }] } },
      erwartet: ['GET weeks', 'POST rpc/woche_speichern'],
    },
  ],

  'bereiche-trennen.mjs': [
    {
      titel: 'Bereiche im Bestand trennen',
      fahren: (m) => m.main!([]),
      umgebung: {
        bestand: {
          weeks: [
            {
              congregation_id: C,
              start: '2026-08-24',
              // Ein Dienstteil mit dem Platz eines Bruders in alter Form — sonst
              // gäbe es nichts zu schreiben.
              data: (() => {
                const w = probeWoche('2026-08-24', [{ name: '', bereichsKey: 'vortrag' }])
                w.mid.sections[0]!.farbe = 'gold'
                return w
              })(),
            },
          ],
        },
      },
      erwartet: ['GET weeks', 'POST rpc/woche_speichern'],
    },
  ],

  'wochen-importieren.mjs': [
    {
      titel: 'zwei Wochen holen',
      fahren: (m) => m.main!(['--anzahl', '2']),
      umgebung: {
        bestand: {
          congregations: [
            { id: C, name: 'Probe', cong_lang: 'de', prog_langs: [], aux_class: true, mid_wd: 2, mid_time: '19:00:00', we_wd: 0, we_time: '10:00:00' },
          ],
        },
        funktionen: {
          'import-week': ({ after }) => ({ json: { week: probeWoche(after ? plusTage(String(after), 7) : '2026-08-24') } }),
        },
      },
      // Eingeordnet wie in der App (5.10.2026): Grundplan, Gruppenbesuche,
      // vorgemerkte Termine (T242) und Vorträge (T122), Personen, Abwesenheiten und
      // Einschränkungen (der feste Studienleiter) gelesen, die Treffpunkte der
      // neuen Wochen mitgeschrieben.
      erwartet: [
        'GET congregations', 'GET weeks', 'GET fs_rules', 'GET gruppenbesuche', 'GET anlaesse', 'GET vortraege', 'GET persons',
        'GET absences', 'GET einschraenkungen', 'GET nicht_zusammen', 'GET fs_weeks', 'POST weeks', 'POST fs_weeks',
      ],
    },
  ],

  'wochen-angleichen.mjs': [
    {
      titel: 'den Bestand angleichen',
      fahren: (m) => m.main!([]),
      umgebung: {
        bestand: {
          congregations: [{ id: C, name: 'Probe', aux_class: true }],
          // Eine Woche ohne die Zusätzliche Klasse und ohne Treffpunkt-Zeile,
          // dazu eine Regel — sonst gäbe es nichts anzugleichen. Die laufende:
          // Die Wochen davor gleicht es nicht an, wie die App beim Laden (`wirktAb`).
          weeks: [{ congregation_id: C, start: '2026-09-07', data: probeWoche('2026-09-07'), updated_at: '2026-08-20T10:00:00.000000+00:00' }],
          fs_rules: [
            { id: k(61), congregation_id: C, grp: G1, wd: 6, time: '09:30:00', place: 'Probe-Ort', monthly: 0, skip_cong: false, aus: null, created_at: '2026-01-01T00:00:00Z' },
          ],
        },
      },
      erwartet: ['GET congregations', 'GET weeks', 'GET fs_weeks', 'GET fs_rules', 'GET persons', 'POST rpc/woche_speichern', 'POST rpc/treffpunkte_speichern'],
    },
  ],

  'treffpunkt-regeln-setzen.mjs': [
    {
      titel: 'Grundplan ersetzen',
      dateien: {
        'regeln.json': [
          { wd: 1, time: '14:30', place: 'Probe-Ort', monthly: 0, grp: null },
          { wd: 3, time: '09:30', place: '', monthly: 0, grp: G1, skipCong: true },
        ],
      },
      fahren: (m, d) => m.main!(['--datei', path.join(d, 'regeln.json'), '--ersetzen']),
      umgebung: {
        bestand: {
          congregations: [{ id: C, name: 'Probe' }],
          groups: [{ id: G1, congregation_id: C, name: 'Gruppe 1' }],
          fs_rules: [{ id: 'r-alt', congregation_id: C, grp: null, wd: 6, time: '09:30:00', place: '', monthly: 0, skip_cong: false, aus: [] }],
          weeks: [{ congregation_id: C, start: '2026-08-24' }, { congregation_id: C, start: '2026-08-31' }],
          fs_weeks: [{ congregation_id: C, start: '2026-08-24', data: [] }],
        },
      },
      erwartet: ['DELETE fs_rules', 'POST fs_rules', 'POST rpc/treffpunkte_speichern'],
    },
  ],

  'abwesenheiten-importieren.mjs': [
    {
      titel: 'Abwesenheiten einspielen',
      dateien: {
        'Persons_7.5.json': NWS_PERSONEN,
        'AwayPeriods_7.5.json': [{ a: 101, b: '2099-01-01', c: '2099-01-10' }],
        'UnavailablePeriods_7.5.json': [{ a: '7-1', b: '2099-02-01', c: '2099-02-03' }],
      },
      fahren: (m, d) => m.main!(['--daten', d, '--ab', '2026-01-01', '--auch-unverfuegbar']),
      umgebung: {
        bestand: {
          congregations: [{ id: C }],
          persons: [{ id: NWS_PERSON, congregation_id: C, fn: 'Probe', ln: 'Eins' }],
        },
      },
      erwartet: ['GET persons', 'GET absences', 'POST absences'],
    },
    {
      // Seit NWS sich nicht mehr entschlüsseln lässt: der Export „Person
      // Abwesenheiten". Mit `--nws-gilt` geht, was er nicht (mehr) führt.
      titel: 'Abwesenheiten aus dem NWS-Export, NWS gilt',
      dateien: {
        'Probe November 2026 Person Abwesenheiten Alle Gruppen - Alle.docx': wochenuebersichtDocx([
          tabelle([['Person Abwesenheiten', 'Probe']]),
          tabelle([['Name', 'Abwesend', 'Konflikte'], ['Probe Eins', '2099.01.01 – 2099.01.10', '']]),
        ]),
        'Personen.csv': PROBE_PERSONENLISTE,
      },
      fahren: (m, d) =>
        m.main!([
          '--abwesenheiten', path.join(d, 'Probe November 2026 Person Abwesenheiten Alle Gruppen - Alle.docx'),
          '--personen', path.join(d, 'Personen.csv'),
          '--ab', '2026-11-08',
          '--nws-gilt',
        ]),
      umgebung: {
        bestand: {
          congregations: [{ id: C }],
          persons: [{ id: NWS_PERSON, congregation_id: C, fn: 'Probe', ln: 'Eins' }],
          absences: [{ id: k(71), congregation_id: C, person_id: NWS_PERSON, from_date: '2099-01-01', to_date: '2099-01-05', reason: '' }],
        },
      },
      erwartet: ['GET persons', 'GET absences', 'POST absences', 'DELETE absences'],
    },
  ],

  'treffpunkte-importieren.mjs': [
    {
      titel: 'Treffpunkte und Leiter',
      dateien: {
        'Persons_7.5.json': NWS_PERSONEN,
        'FieldServiceMeetings_7.5.json': [
          { ID: 1, a: '2026-08-25T09:30:00', g: 1, h: 101 },
          { ID: 2, a: '2026-09-01T09:30:00', g: 1, h: 101 },
        ],
        'FieldServiceLocations_7.5.json': [{ ID: 1, a: 'Probe-Ort' }],
      },
      fahren: (m, d) => m.main!(['--daten', d]),
      umgebung: {
        bestand: {
          congregations: [{ id: C, hall: 'Probe-Saal' }],
          persons: [{ id: NWS_PERSON, congregation_id: C, fn: 'Probe', ln: 'Eins' }],
          weeks: [{ congregation_id: C, start: '2026-08-24' }, { congregation_id: C, start: '2026-08-31' }],
          fs_weeks: [{ congregation_id: C, start: '2026-08-24', data: [] }],
        },
      },
      erwartet: ['POST rpc/treffpunkte_speichern'],
    },
    {
      // Seit NWS sich nicht mehr entschlüsseln lässt: die Tabelle „Predigtdienst"
      // der Wochenübersicht. Die Uhrzeit („2:30") entscheidet der Grundplan.
      titel: 'Treffpunkte aus den NWS-Exporten',
      dateien: {
        [UEBERSICHT_DATEI]: wochenuebersichtDocx([
          wochenKopf('August 24-30'),
          abschnitt('Predigtdienst', [['Montag', 'Dienstag'], ['·', ['2:30', 'Probe-Ort', 'Leiter: Probe Eins']]]),
        ]),
        'Personen.csv': PROBE_PERSONENLISTE,
      },
      fahren: (m, d) => m.main!(['--wochenuebersicht', path.join(d, UEBERSICHT_DATEI), '--personen', path.join(d, 'Personen.csv')]),
      umgebung: {
        bestand: {
          congregations: [{ id: C, hall: 'Probe-Saal' }],
          persons: [{ id: NWS_PERSON, congregation_id: C, fn: 'Probe', ln: 'Eins' }],
          weeks: [{ congregation_id: C, start: '2026-08-24' }],
          fs_rules: [{ id: 'r-di', congregation_id: C, grp: null, wd: 2, time: '14:30:00', place: 'Probe-Ort' }],
        },
      },
      erwartet: ['GET fs_rules', 'POST rpc/treffpunkte_speichern'],
    },
  ],

  'wochenplanung-importieren.mjs': [
    {
      titel: 'Zuteilungen einspielen',
      dateien: {
        'Persons_7.5.json': NWS_PERSONEN,
        'CLMAssignments_7.5.json': [],
        'WeekendMeetingSchedules_7.5.json': [],
        'Assignments_7.5.json': [],
        // Montag = Zusammenkunft unter der Woche; 34 = Mikrofone, Position 1.
        'Duties_7.5.json': [{ a: '2026-08-24', b: 1, c: 34 }],
        'FieldServiceGroups_7.5.json': [],
      },
      fahren: (m, d) => m.main!(['--daten', d]),
      umgebung: {
        bestand: {
          congregations: [{ id: C }],
          persons: [{ id: NWS_PERSON, congregation_id: C, fn: 'Probe', ln: 'Eins' }],
          weeks: [{ congregation_id: C, start: '2026-08-24', data: probeWoche('2026-08-24') }],
          services: [{ congregation_id: C, key: 'mik', name: 'Mikrofone' }],
        },
      },
      // Abwesenheiten und die Zeiten der Versammlung für den festen
      // Studienleiter (18.10.2026).
      erwartet: ['GET congregations', 'GET persons', 'GET absences', 'GET weeks', 'GET services', 'POST rpc/woche_speichern'],
    },
    {
      // Seit dem NWS-Update vom 20.10.2026 der Weg an die Zuteilungen (2.11.2026).
      titel: 'Zuteilungen aus den NWS-Exporten einspielen',
      dateien: { [UEBERSICHT_DATEI]: probeUebersicht(), 'Personen.csv': PROBE_PERSONENLISTE },
      // `eingabe:<Name>` in `zusatz` meint eine Datei der Probe — erst hier steht ihr Ordner fest.
      fahren: (m, d, zusatz = []) =>
        m.main!([
          '--wochenuebersicht', path.join(d, UEBERSICHT_DATEI), '--personen', path.join(d, 'Personen.csv'),
          ...zusatz.map((z) => (z.startsWith('eingabe:') ? path.join(d, z.slice('eingabe:'.length)) : z)),
        ]),
      umgebung: {
        bestand: {
          congregations: [{ id: C }],
          persons: [{ id: NWS_PERSON, congregation_id: C, fn: 'Probe', ln: 'Eins' }],
          weeks: [{ congregation_id: C, start: '2026-08-24', data: probeWoche('2026-08-24') }],
          services: [{ congregation_id: C, key: 'mik', name: 'Mikrofone' }],
        },
      },
      erwartet: ['GET congregations', 'GET persons', 'GET absences', 'GET weeks', 'GET services', 'POST rpc/woche_speichern'],
    },
  ],

  'versammlung-zuruecksetzen.mjs': [
    {
      titel: 'zurücksetzen und neu einspielen',
      dateien: {
        // So schreibt es `build-personen-sql.mjs` (nws-export): noch mit `tel`.
        // Die Spalte gibt es seit dem 25.10.2026 nicht mehr — das Skript
        // übernimmt sie nicht, und die Probe hält fest, dass es dabei bleibt.
        'personen.sql': [
          `insert into public.groups (id, congregation_id, name, position) values ('${G1}', (select id from public.congregations limit 1), 'Gruppe 1', 0);`,
          `insert into public.persons (id, congregation_id, fn, ln, role, female, tel, mail, priv, grp, fam) values ('${P1}', (select id from public.congregations limit 1), 'Probe', 'Eins', 'aeltester', false, '', '', '{"gebet":true}'::jsonb, '${G1}', '${H1}');`,
          `insert into public.persons (id, congregation_id, fn, ln, role, female, tel, mail, priv, grp, fam) values ('${P2}', (select id from public.congregations limit 1), 'Probe', 'Zwei', 'verkuendiger', true, '', '', '{}'::jsonb, '${G1}', '${H1}');`,
          `update public.groups set overseer_id = '${P1}', assistant_id = '${P2}' where id = '${G1}';`,
        ].join('\n'),
      },
      fahren: (m, d) => m.main!(['--sql', path.join(d, 'personen.sql'), '--wirklich']),
      umgebung: {
        bestand: {
          congregations: [{ id: C }],
          persons: [{ id: P_ALT, congregation_id: C, fn: 'Probe', ln: 'Eins' }],
          members: [{ user_id: U1, congregation_id: C, email: 'planer@probe.invalid', person_id: P_ALT, admin: true }],
          // Ein ausgegebener Link übersteht das Zurücksetzen (T121, Phase 8).
          anmelde_links: [
            {
              person_id: P_ALT, congregation_id: C, token_hash: 'pruefsumme-token', code_hash: 'pruefsumme-code',
              gueltig_bis: '2026-10-07T09:00:00+00:00', erstellt_at: '2026-09-07T09:00:00+00:00', gesendet_at: null, benutzt_at: null,
            },
          ],
          groups: [{ id: G_ALT, congregation_id: C, name: 'Gruppe 1' }],
          fs_rules: [
            {
              id: 'r-gruppe', congregation_id: C, grp: G_ALT, wd: 3, time: '09:30:00', place: '', monthly: 0,
              skip_cong: true, aus: [], created_at: '2026-09-01T10:00:00+00:00',
            },
          ],
        },
      },
      erwartet: [
        'DELETE weeks', 'DELETE persons', 'DELETE groups', 'DELETE households', 'POST groups', 'POST fs_rules',
        'POST households', 'POST persons', 'PATCH groups', 'PATCH members', 'POST anmelde_links', 'POST services',
      ],
    },
  ],

  'neuaufbau-fahren.mjs': [
    {
      titel: 'Bestandsaufnahme',
      fahren: (m) => m.bestand!(ATTRAPPE_URL, ATTRAPPE_SCHLUESSEL),
      umgebung: { bestand: { congregations: [{ id: C, name: 'Probe' }] } },
      erwartet: [
        'GET congregations', 'GET persons', 'GET groups', 'GET households', 'GET weeks', 'GET absences',
        'GET fs_weeks', 'GET fs_rules', 'GET members', 'GET anmelde_links',
      ],
    },
  ],

  'geraete-fehler.mjs': [
    {
      titel: 'Meldungen gruppiert lesen',
      fahren: (m) => m.main!(['--tage', '14', '--stapel']),
      umgebung: {
        bestand: {
          geraete_fehler: [
            { id: k(71), congregation_id: C, at: '2026-09-07T08:00:00.000Z', stand: 'abc1234', bildschirm: 'planen', art: 'fehler', meldung: 'kaputt', stapel: 'at f (…:1:2)', browser: 'Chrome 142' },
          ],
        },
      },
      erwartet: ['GET geraete_fehler'],
    },
  ],

  'sicherung.mjs': [
    {
      titel: 'alle Tabellen lesen und wegschreiben',
      // Das Ziel ist der Eingabeordner der Probe — außerhalb des Projekts, wie
      // `zielGeprueft` es verlangt; er wird hinterher gelöscht.
      fahren: (m, dateien) => m.main!(['--ziel', dateien]),
      umgebung: {
        bestand: { congregations: [{ id: C, name: 'Probeversammlung' }], persons: [{ id: P1, congregation_id: C, fn: 'Probe', ln: 'Planer' }] },
        konten: [{ id: U1, email: `${P1}@konten.invalid` }],
      },
      // Eine Sicherung liest jede Tabelle; genannt sind die, deren Fehlen am
      // meisten kostete.
      erwartet: ['GET congregations', 'GET persons', 'GET weeks', 'GET members', 'GET anmelde_links', 'GET assignment_log'],
    },
  ],

  'zurueckspielen.mjs': [
    {
      titel: 'eine Sicherung in eine leere Datenbank',
      fahren: (m, dateien) =>
        m.main!([path.join(dateien, 'sicherung-2026-11-07_0900.json'), '--ziel-url', ATTRAPPE_URL, '--ziel-key', ATTRAPPE_SCHLUESSEL, '--wirklich']),
      dateien: {
        'sicherung-2026-11-07_0900.json': {
          erstellt: '2026-11-07T08:00:00.000Z',
          projekt: 'probe',
          konten: [{ id: U1, email: `${P1}@konten.invalid` }],
          tabellen: {
            congregations: [{ id: C, name: 'Probeversammlung' }],
            groups: [{ id: G1, congregation_id: C, name: 'Gruppe 1', position: 0 }],
            persons: [{ id: P1, congregation_id: C, fn: 'Probe', ln: 'Planer', grp: G1 }],
            members: [{ user_id: U1, congregation_id: C, admin: true, person_id: P1 }],
          },
        },
      },
      // `PATCH persons` ist der nachgetragene Ring (`persons.grp` → `groups`):
      // Ohne ihn stünde die Person ohne ihre Gruppe da.
      erwartet: ['POST congregations', 'POST groups', 'POST persons', 'POST members', 'PATCH persons'],
    },
  ],

  'versammlung-auf-sicherung.mjs': [
    {
      titel: 'eine Versammlung zurück auf die Sicherung — die Konten bleiben',
      fahren: (m, dateien) => m.main!([path.join(dateien, 'sicherung.json'), '--cong', C, '--wirklich']),
      dateien: {
        'sicherung.json': volleSicherung(
          {
            congregations: [{ id: C, name: 'Probeversammlung' }, { id: CB, name: 'Probe B' }],
            groups: [{ id: G1, congregation_id: C, name: 'Gruppe 1', position: 0 }],
            persons: [
              { id: P1, congregation_id: C, fn: 'Probe', ln: 'Planer', grp: G1 },
              { id: P_ALT, congregation_id: C, fn: 'Probe', ln: 'Alt', grp: G1 },
            ],
            absagen: [{ congregation_id: C, person_id: P1, task_key: '2026-09-07|mid|gebet', woche: '2026-09-07' }],
            members: [{ user_id: U1, congregation_id: C, admin: true, person_id: P1 }],
          },
          [{ id: U1, email: `${P1}@konten.invalid` }],
        ),
      },
      umgebung: {
        konten: [
          { id: U1, email: `${P1}@konten.invalid` },
          { id: U2, email: `${P2}@konten.invalid` },
        ],
        bestand: {
          congregations: [{ id: C, name: 'Probe neu' }, { id: CB, name: 'Probe B' }],
          groups: [{ id: G1, congregation_id: C, name: 'Gruppe 1', position: 0 }],
          persons: [
            { id: P1, congregation_id: C, fn: 'Probe', ln: 'Planer', grp: null },
            // Mit Konto (U2) — die Sicherung kennt sie nicht, sie bleibt trotzdem.
            { id: P2, congregation_id: C, fn: 'Probe', ln: 'Tester' },
            { id: P3, congregation_id: C, fn: 'Probe', ln: 'Neu' },
          ],
          // Ein Primärschlüssel aus drei Spalten — gelöscht wird Zeile für Zeile.
          absagen: [{ congregation_id: C, person_id: P1, task_key: '2026-09-14|mid|gebet', woche: '2026-09-14' }],
          members: [
            { user_id: U1, congregation_id: C, admin: true, person_id: P1 },
            { user_id: U2, congregation_id: C, admin: false, person_id: P2 },
          ],
        },
      },
      // `PATCH persons` ist der nachgetragene Ring; `GET members` und `GET anmelde_links` lesen,
      // wen ein Konto oder Link schützt — geschrieben wird dort nichts.
      erwartet: [
        'GET congregations', 'GET members', 'GET anmelde_links', 'GET persons', 'DELETE persons', 'POST persons',
        'PATCH persons', 'PATCH congregations', 'DELETE absagen', 'POST absagen',
      ],
    },
  ],

  'mandanten-nachweis.mjs': [
    {
      titel: 'beidseitig, mit Schreibproben',
      fahren: (m) => m.main!([]),
      umgebung: {
        konten: [
          { id: U1, email: 'a@probe.invalid' },
          { id: U2, email: 'b@probe.invalid' },
        ],
        env: {
          ...ANON,
          NACHWEIS_A_MAIL: 'a@probe.invalid', NACHWEIS_A_PASS: 'probe',
          NACHWEIS_B_MAIL: 'b@probe.invalid', NACHWEIS_B_PASS: 'probe',
        },
        bestand: {
          congregations: [{ id: C, name: 'Probe A' }, { id: CB, name: 'Probe B' }],
          members: [
            { user_id: U1, congregation_id: C, admin: true, email: 'a@probe.invalid' },
            { user_id: U2, congregation_id: CB, admin: true, email: 'b@probe.invalid' },
          ],
          persons: [
            { id: P1, congregation_id: C, fn: 'Probe', ln: 'A' },
            { id: P2, congregation_id: CB, fn: 'Probe', ln: 'B' },
          ],
        },
      },
      erwartet: ['GET assignment_log', 'POST persons', 'DELETE persons', 'PATCH persons'],
    },
  ],

  'mitgliedsrechte-probe.mjs': [
    {
      titel: 'Admin, Planer, Gruppenaufseher und Mitglied',
      fahren: (m) => m.main!(['--versammlung', C]),
      umgebung: {
        konten: [
          { id: U1, email: 'planer@probe.invalid' },
          { id: U2, email: 'mitglied@probe.invalid' },
          { id: U3, email: 'zuteiler@probe.invalid' },
          { id: U4, email: 'aufseher@probe.invalid' },
        ],
        env: {
          ...ANON,
          PROBE_PLANER_MAIL: 'planer@probe.invalid', PROBE_PLANER_PASS: 'probe',
          PROBE_MITGLIED_MAIL: 'mitglied@probe.invalid', PROBE_MITGLIED_PASS: 'probe',
          PROBE_ZUTEILER_MAIL: 'zuteiler@probe.invalid', PROBE_ZUTEILER_PASS: 'probe',
          PROBE_AUFSEHER_MAIL: 'aufseher@probe.invalid', PROBE_AUFSEHER_PASS: 'probe',
        },
        bestand: {
          congregations: [{ id: C, name: 'Probe' }],
          members: [
            { user_id: U1, congregation_id: C, person_id: P1, admin: true, zuteiler: false },
            { user_id: U2, congregation_id: C, person_id: P2, admin: false, zuteiler: false },
            { user_id: U3, congregation_id: C, person_id: P3, admin: false, zuteiler: true },
            { user_id: U4, congregation_id: C, person_id: P4, admin: false, zuteiler: false },
          ],
          persons: [
            // Mit Adresse: Ohne sie blieben (88) und (89) ungemessen.
            { id: P1, congregation_id: C, fn: 'Probe', ln: 'Planer', priv: {} },
            { id: P2, congregation_id: C, fn: 'Probe', ln: 'Mitglied', priv: { 'svc:mik': true } },
            { id: P3, congregation_id: C, fn: 'Probe', ln: 'Zuteiler', priv: {} },
            { id: P4, congregation_id: C, fn: 'Probe', ln: 'Aufseher', priv: {} },
          ],
          // Ohne Gruppe blieben die Gruppenbesuche (11, 12) ungemessen, ohne
          // die zweite — die keines der Probekonten leitet — die Fälle 42–60 und 118.
          groups: [
            { id: G1, congregation_id: C, name: 'Probe', position: 0, overseer_id: P4 },
            { id: G2, congregation_id: C, name: 'Probe Zwei', position: 1 },
          ],
          // Ohne einen Dienst, den eine Person übernimmt, blieben (94)–(110)
          // ungemessen; die Reinigung davor übernimmt eine Gruppe.
          services: [
            { congregation_id: C, key: 'rein', name: 'Reinigung', count: 1, groups: true, position: 0 },
            { congregation_id: C, key: 'mik', name: 'Mikrofone', count: 2, groups: false, position: 1 },
          ],
          weeks: [
            {
              congregation_id: C,
              start: '2026-08-24',
              updated_at: '2026-08-20T10:00:00+00:00',
              data: probeWoche(
                '2026-08-24',
                [
                  { name: 'Probe Planer', pid: P1, rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' },
                  { name: 'Probe Mitglied', pid: P2, rolle: 'Gebet', bereichsKey: 'gebet' },
                ],
                { mik: [{ name: 'Probe Planer', pid: P1 }] },
              ),
            },
          ],
        },
        funktionen: {
          // Die Absage echt (120, 121); `take` und `seek` bleiben an der
          // nachgestellten Tür, die jeden abweist.
          substitute: (rumpf, kontext) =>
            rumpf.action === 'absage' ? echt('substitute')(rumpf, kontext) : { status: 403, json: { error: 'nicht erlaubt' } },
          // Echt, seit das Tauschen gesendete Wochen braucht (31.10.2026): die
          // Tür aus (36), „Plan senden" für die Probewochen, der Entzug beim
          // Aufräumen. Bis dahin stand hier nur die Tür nachgestellt.
          'send-plan': echt('send-plan'),
          tauschen: echt('tauschen'),
          trolley: trolleyFunktion,
          kalender: echt('kalender'),
        },
      },
      erwartet: [
        'POST confirmations', 'DELETE confirmations', 'POST notifications', 'DELETE notifications',
        'POST absences', 'DELETE absences', 'GET persons',
        // T120: die Anlage des Admins, die Versuche des Mitglieds, das Aufräumen.
        'POST gruppenbesuche', 'GET gruppenbesuche', 'DELETE gruppenbesuche',
        'POST plaene', 'GET plaene', 'DELETE plaene', 'POST plan_eintraege', 'GET plan_eintraege', 'DELETE plan_eintraege',
        // (6) und (119): die Meldung an alle, die planen — vom Mitglied und vom Planer.
        'POST rpc/notify_planners',
        // Die Rechte-Stufen (4.10.2026, seit dem 15.10.2026 „Alles Planen"):
        // Woche, neue Woche, Konto, Treffpunkte, Grundplan, Besuche, Person und
        // Versammlung — samt Zurückstellen und Aufräumen.
        'PATCH weeks', 'POST weeks', 'DELETE weeks', 'PATCH members', 'GET groups', 'POST fs_weeks', 'GET fs_weeks', 'PATCH fs_weeks', 'DELETE fs_weeks',
        'POST fs_rules', 'GET fs_rules', 'DELETE fs_rules', 'PATCH gruppenbesuche', 'POST persons', 'PATCH congregations',
        // Die Vormerkungen des Vortragsplans (T122): anlegen, sehen, aufräumen.
        'POST vortraege', 'GET vortraege', 'DELETE vortraege',
        // Die vorgemerkten Termine (T242) und der Vermerk „Nachricht geschickt" (T241).
        'POST anlaesse', 'GET anlaesse', 'DELETE anlaesse', 'POST rpc/nachricht_vermerken',
        // Die Trolleys (T121, Phase 7): der Trolley des Admins, das Trolley-Recht
        // des Mitglieds, der Termin an der Function vorbei, das Aufräumen.
        'POST trolleys', 'GET trolleys', 'DELETE trolleys', 'PATCH persons', 'POST trolley_termine', 'GET trolley_termine',
        // Das Tauschen (T153): der Versuch an der Function vorbei, das
        // Nachsehen, der Tausch über zwei Wochen und das Aufräumen — die
        // Anfragen über `tauschen`, das Tagebuch über den Entzug von `send-plan`.
        'GET services', 'POST tausch_anfragen', 'GET tausch_anfragen', 'DELETE tausch_anfragen', 'GET assignment_log',
        'POST rpc/wochen_tauschen', 'DELETE assignment_log', 'GET confirmations', 'DELETE persons',
        // Die Absage über die echte Function `substitute` (120): ihr Blick, ob
        // schon gemeldet ist, und ihr Vermerk an der Absage.
        'GET absagen', 'PATCH absagen',
        // Das Kalender-Abo (122–126): Ausstellen, Abruf samt Vermerk, der Blick
        // des Mitglieds in die Tabelle, sein untergeschobenes Abo und das Beenden.
        'POST kalender_abos', 'GET kalender_abos', 'PATCH kalender_abos', 'DELETE kalender_abos',
      ],
    },
  ],
}

/** Skripte, die mit der Datenbank reden, aber keinen Lauf brauchen — mit Begründung. */
const AUSNAHMEN: Record<string, string> = {
  'schluessel-setzen.mjs':
    'fragt nur die Wurzel `rest/v1/` ab, um den Schlüssel am Projekt zu prüfen — keine Tabelle, keine Spalte',
}

describe('Jeder REST-Aufruf der Wartungsskripte passt zu schema.sql', () => {
  it('die Probe greift überhaupt', () => {
    // Fände das Muster die Blöcke nicht, gingen alle Läufe leer und grün durch.
    // Deshalb an drei Stellen, dass es Spalten samt ihrer Art erkennt: Pflicht,
    // `null`, und eine Spalte, die erst per `alter table` dazukommt.
    expect(schemaSpalten('fs_rules').get('id')).toMatchObject({ typ: 'text', nullbar: false, pflicht: true })
    expect(schemaSpalten('fs_rules').get('grp')).toMatchObject({ typ: 'uuid', nullbar: true, pflicht: false })
    expect(schemaSpalten('persons').get('grp')).toMatchObject({ typ: 'uuid', nullbar: true })
  })

  it('ein Funktionsaufruf passt nur mit der Funktion und genau ihren Parametern', () => {
    // Sonst gälte ein vertippter Parameter — bei PostgREST ein 404 — wie bei
    // den Spalten als Abweisung.
    const pflicht = { typ: 'text', pflicht: true }
    expect(schemaFunktion('notify_planners')).toEqual(
      new Map([['kind', pflicht], ['subject', pflicht], ['message', pflicht], ['task', { typ: 'text', pflicht: false }]]),
    )
    const aufruf = (body: unknown, pfad = 'rpc/notify_planners'): Aufruf => ({ pfad, method: 'POST', body })
    expect(schemaFehler(aufruf({ kind: 'verhindert', subject: 'x', message: '' }))).toEqual([])
    // Der Aufgaben-Schlüssel (4.10.2026) hat eine Vorgabe: mit und ohne passt.
    expect(schemaFehler(aufruf({ kind: 'verhindert', subject: 'x', message: '', task: '2026-09-07|mid|ratgeber' }))).toEqual([])
    expect(schemaFehler(aufruf({ kind: 'verhindert', subject: 'x' }))).toEqual(['POST rpc/notify_planners.message: Parameter fehlt'])
    expect(schemaFehler(aufruf({ kind: 'verhindert', subject: 'x', message: '', title: 'y' }))).toEqual([
      'POST rpc/notify_planners.title: keinen solchen Parameter',
    ])
    expect(schemaFehler(aufruf({}, 'rpc/gibt_es_nicht'))).toEqual(['POST rpc/gibt_es_nicht: keine Funktion in schema.sql'])
  })

  it('jedes Skript mit Datenbankzugriff hat einen Lauf oder eine begründete Ausnahme', () => {
    const skripte = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.mjs') && f !== 'gemeinsam.mjs')
      .filter((f) => REDET_MIT_DB.test(fs.readFileSync(path.join(dir, f), 'utf8')))
    expect(skripte.length, 'die Erkennung findet kaum noch Skripte').toBeGreaterThan(9)
    const bedacht = [...Object.keys(LAEUFE), ...Object.keys(AUSNAHMEN)]
    expect(skripte.filter((f) => !bedacht.includes(f)), 'redet mit der Datenbank, fährt hier aber nicht').toEqual([])
    expect(bedacht.filter((f) => !skripte.includes(f)), 'steht hier, redet aber nicht (mehr) mit der Datenbank').toEqual([])
    expect(Object.values(AUSNAHMEN).filter((g) => g.length < 20)).toEqual([])
  })

  const faelle = Object.entries(LAEUFE).flatMap(([skript, laeufe]) => laeufe.map((lauf) => [`${skript} — ${lauf.titel}`, skript, lauf] as const))

  it.each(faelle)('%s', async (_name, skript, lauf) => {
    const laden = MODULE[`./${skript}`]
    expect(laden, `${skript} fehlt im Verzeichnis`).toBeTypeOf('function')
    const modul = (await laden!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries(lauf.dateien ?? {})) eingabeSchreiben(eingaben, name, inhalt)
      const { aufrufe } = await fahre(() => lauf.fahren(modul, eingaben), lauf.umgebung)
      const erreicht = new Set(aufrufe.map((a) => `${a.method} ${tabelleVon(a)}`))
      expect(lauf.erwartet.filter((e) => !erreicht.has(e)), 'diese Aufrufe hat der Lauf nicht erreicht').toEqual([])
      expect(befunde(aufrufe)).toEqual([])
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  })
})

describe('Die Attrappe tut, was die Datenbank selbst tut — so streng wie schema.sql (31.10.2026)', () => {
  /*
    Seit dem Tauschen fährt die Mitgliedsrechte-Probe echte Functions, und die
    bauen darauf, was die Datenbank selbst tut: der Stand einer Woche,
    `wochen_tauschen`, der Trigger an den Anfragen, die Frage nach dem Konto
    hinter einem Token. Wäre die Attrappe dort nachgiebiger als die Datenbank,
    bestünde die Probe in ihr, was in der Datenbank scheitert.
  */
  const rest = (pfad: string, method = 'GET', body?: unknown) =>
    fetch(`${ATTRAPPE_URL}/rest/v1/${pfad}`, {
      method,
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const woche = (start: string, data: unknown) => ({ congregation_id: C, start, updated_at: `${start}T00:00:00.000Z`, data })

  it('einen Stand haben Wochen und Treffpunkt-Wochen — gesetzt beim Anlegen, neu bei jeder Änderung, auch gegen den Aufrufer', async () => {
    expect(standTabellen()).toEqual(new Set(['weeks', 'fs_weeks']))
    const staende: unknown[] = []
    const stand = async () => staende.push(((await (await rest('weeks?select=updated_at&start=eq.2099-01-05')).json()) as Zeile[])[0]?.updated_at)
    await fahre(async () => {
      await rest('weeks', 'POST', { congregation_id: C, start: '2099-01-05', data: {} })
      await stand()
      // Den Stand setzt der Trigger, nicht der Aufrufer — sonst schriebe man sich an ihm vorbei.
      await rest('weeks?start=eq.2099-01-05', 'PATCH', { data: { geaendert: true }, updated_at: '2000-01-01T00:00:00.000Z' })
      await stand()
    })
    expect(staende[0]).toEqual(expect.any(String))
    expect(staende[1]).not.toBe(staende[0])
    expect(staende[1]).not.toBe('2000-01-01T00:00:00.000Z')
  })

  it('wochen_tauschen schreibt beide Wochen nur auf ihrem Stand — verfehlt einer, ist keine geändert', async () => {
    const bestand = { weeks: [woche('2099-01-05', { v: 'a' }), woche('2099-01-12', { v: 'b' })] }
    const tauschen = (standB: string) =>
      rest('rpc/wochen_tauschen', 'POST', {
        p_congregation: C, p_woche_a: '2099-01-05', p_stand_a: '2099-01-05T00:00:00.000Z', p_data_a: { v: 'b' },
        p_woche_b: '2099-01-12', p_stand_b: standB, p_data_b: { v: 'a' },
      })
    let status = 0
    const verfehlt = await fahre(async () => {
      status = (await tauschen('2000-01-01T00:00:00.000Z')).status
    }, { bestand })
    expect(status).toBeGreaterThanOrEqual(400)
    expect(verfehlt.tabellen.weeks).toEqual(bestand.weeks)

    let zeilen: Zeile[] = []
    const getroffen = await fahre(async () => {
      zeilen = (await (await tauschen('2099-01-12T00:00:00.000Z')).json()) as Zeile[]
    }, { bestand })
    expect(getroffen.tabellen.weeks!.map((w) => w.data)).toEqual([{ v: 'b' }, { v: 'a' }])
    // Zurück kommen die neuen Stände — die App übernimmt sie.
    expect(zeilen).toEqual(getroffen.tabellen.weeks!.map((w) => ({ woche: w.start, stand: w.updated_at })))
    expect(zeilen.map((z) => z.stand)).not.toContain('2099-01-05T00:00:00.000Z')
  })

  it('wochen_tauschen nimmt keine Woche zweimal', async () => {
    let status = 0
    const { tabellen } = await fahre(async () => {
      status = (await rest('rpc/wochen_tauschen', 'POST', {
        p_congregation: C, p_woche_a: '2099-01-05', p_stand_a: '2099-01-05T00:00:00.000Z', p_data_a: { v: 'x' },
        p_woche_b: '2099-01-05', p_stand_b: '2099-01-05T00:00:00.000Z', p_data_b: { v: 'y' },
      })).status
    }, { bestand: { weeks: [woche('2099-01-05', { v: 'a' })] } })
    expect(status).toBeGreaterThanOrEqual(400)
    expect(tabellen.weeks![0]!.data).toEqual({ v: 'a' })
  })

  it('mit einer Tausch-Anfrage geht ihre Glocke beim Gefragten — nur ihre', async () => {
    const bestand = {
      tausch_anfragen: [{ id: k(91), congregation_id: C }, { id: k(92), congregation_id: C }],
      notifications: [
        { id: k(93), congregation_id: C, task_key: `tausch|${k(91)}` },
        { id: k(94), congregation_id: C, task_key: `tausch|${k(92)}` },
        { id: k(95), congregation_id: C, task_key: '2099-01-05|we|helper|mik|0' },
        { id: k(96), congregation_id: CB, task_key: `tausch|${k(91)}` },
      ],
    }
    const { tabellen } = await fahre(() => rest(`tausch_anfragen?id=eq.${k(91)}`, 'DELETE'), { bestand })
    expect(tabellen.notifications!.map((n) => n.id)).toEqual([k(94), k(95), k(96)])
  })

  it('wem ein Token gehört, sagt /auth/v1/user — ohne Anmeldung niemandem', async () => {
    const antworten: number[] = []
    const ich = async (token: string) => antworten.push((await fetch(`${ATTRAPPE_URL}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}` } })).status)
    await fahre(async () => {
      const anmeldung = await fetch(`${ATTRAPPE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email: 'probe@probe.invalid' }) })
      await ich(((await anmeldung.json()) as { access_token: string }).access_token)
      await ich(ANON.SUPABASE_ANON_KEY)
    }, { konten: [{ id: U1, email: 'probe@probe.invalid' }] })
    expect(antworten).toEqual([200, 401])
  })
})

describe('Die RLS-Proben zählen eine kaputte Anfrage nicht als Abweisung', () => {
  /*
    Bis zum 26.9.2026 hieß bei beiden jeder Fehlerstatus „abgewiesen" — der
    400 auf eine vertippte Spalte bestand jede Fremd-Probe. Die Regel steht
    jetzt in `anfrageKaputt` (gemeinsam.mjs) und ist dort und in den
    Bewertungsfunktionen geprüft; hier geht es um den **Weg** durch die Probe:
    was sie ausgibt, und was sie danach noch schreibt. Dieselben Läufe wie
    oben, nur mit einer gestörten Antwort.
  */
  const lauf = (skript: string): Lauf => LAEUFE[skript]![0]!
  const kaputt = { status: 400, json: { code: 'PGRST204', message: 'Could not find the column' } }
  const fahreGestoert = async (skript: string, stoerung: NonNullable<Umgebung['stoerung']>) => {
    const modul = (await MODULE[`./${skript}`]!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const l = lauf(skript)
    return fahre(() => l.fahren(modul, ''), { ...l.umgebung, stoerung })
  }

  it('mitgliedsrechte-probe: ein 400 auf den Schreibversuch heißt „PROBE KAPUTT", nicht „greift"', async () => {
    const { ausgabe } = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) =>
      a.method === 'POST' && tabelleVon(a) === 'confirmations' ? kaputt : undefined,
    )
    const text = ausgabe.join('\n')
    expect(text).toMatch(/\(1\) Bestätigung auf eine fremde Aufgabe.*\n.*PROBE KAPUTT — Schreiben scheiterte \(HTTP 400\)/)
    expect(text).not.toMatch(/task_gehoert_mir greift/)
    expect(text).toMatch(/Nicht gemessen — die Probe selbst scheiterte: \(1\), \(2\), \(5\)/)
  })

  it('mitgliedsrechte-probe: scheitert nur das Nachsehen, wird trotzdem aufgeräumt', async () => {
    const { ausgabe, aufrufe } = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) =>
      a.method === 'GET' && a.pfad.startsWith('absences?select=id,person_id') ? kaputt : undefined,
    )
    expect(ausgabe.join('\n')).toMatch(/\(7\) Abwesenheit auf eine fremde Person.*\n.*Nachsehen scheiterte \(HTTP 400\)/)
    // Die Zeile kann angekommen sein, obwohl niemand nachsehen konnte.
    expect(aufrufe.filter((a) => a.method === 'DELETE' && tabelleVon(a) === 'absences').length).toBeGreaterThan(1)
  })

  /** Die Probe mit einem Bestand, der vom üblichen Lauf abweicht — Tabellen werden ersetzt, nicht ergänzt. */
  const mitBestand = async (abweichend: NonNullable<Umgebung['bestand']>, stoerung?: Umgebung['stoerung']) => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    return fahre(() => l.fahren(modul, ''), { ...l.umgebung, bestand: { ...l.umgebung!.bestand, ...abweichend }, stoerung })
  }
  /** Die Probe mit einer Zusage, die schon vor ihr in der App stand. */
  const mitZusage = (zusage: Record<string, unknown>, stoerung: NonNullable<Umgebung['stoerung']>) =>
    mitBestand({ confirmations: [zusage] }, stoerung)
  const probewoche = () => {
    const w = lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!.weeks![0]!
    return { ...(w.data as Record<string, unknown>), start: w.start }
  }

  it('mitgliedsrechte-probe: steht die eigene Zusage schon in der App, bleibt sie stehen', async () => {
    // (5) schreibt dieselbe Zeile noch einmal und bekommt 409. Die Zusage ist
    // echt, nicht von der Probe — bis zum 26.9.2026 räumte sie sie trotzdem als
    // „vorsorglich" weg.
    const eigen = eigeneSlots(probewoche(), P2)[0]!
    const zusage = { id: k(81), congregation_id: C, user_id: U2, task_key: eigen.key, status: 'bestätigt' }
    const { ausgabe, tabellen } = await mitZusage(zusage, (a) =>
      a.method === 'POST' && tabelleVon(a) === 'confirmations' && (a.body as { task_key?: string }).task_key === eigen.key
        ? { status: 409, json: { code: '23505' } }
        : undefined,
    )
    expect(ausgabe.join('\n')).toMatch(/\(5\) eigene Aufgabe bestätigen.*\n.*PROBE KAPUTT — Schreiben scheiterte \(HTTP 409\)/)
    expect(tabellen.confirmations).toContainEqual(zusage)
  })

  it('mitgliedsrechte-probe: die echte Zusage des Zuständigen ist kein Loch', async () => {
    // Fall (1): Der Planer hat seinen Hilfsdienst in der App bestätigt, das
    // Mitglied wird abgewiesen. Gezählt wurde bis zum 26.9.2026 jede Zeile auf
    // der Aufgabe — und die Probe meldete „S2 STEHT NOCH OFFEN".
    const dienst = fremdeSlots(probewoche(), P2).find((s: { art: string }) => s.art.startsWith('Hilfsdienst'))!
    const zusage = { id: k(82), congregation_id: C, user_id: U1, task_key: dienst.key, status: 'bestätigt' }
    const { ausgabe, tabellen } = await mitZusage(zusage, (a) =>
      a.method === 'POST' && tabelleVon(a) === 'confirmations' ? { status: 403, json: { code: '42501' } } : undefined,
    )
    const text = ausgabe.join('\n')
    expect(text).toMatch(/\(1\) Bestätigung auf eine fremde Aufgabe.*\n.*abgewiesen — task_gehoert_mir greift/)
    expect(text).not.toMatch(/S2 STEHT NOCH OFFEN/)
    expect(tabellen.confirmations).toContainEqual(zusage)
  })

  it('mitgliedsrechte-probe: (2) hält die Zusage des Planers nicht für den eigenen Versuch', async () => {
    // Der Planer hat seinen Vorsitz in der App zugesagt. Bis zum 27.9.2026
    // schrieb (2) genau auf diesen Platz, fand die echte Zeile, meldete
    // „AUCH DAS!" und löschte sie beim Aufräumen.
    const vorsitz = fremdeSlots(probewoche(), P2).find((s: { art: string }) => s.art === 'Programm')!
    const zusage = { id: k(83), congregation_id: C, user_id: U1, task_key: vorsitz.key, status: 'bestätigt' }
    const { ausgabe, tabellen, aufrufe } = await mitZusage(zusage, (a) =>
      a.method === 'POST' && tabelleVon(a) === 'confirmations' ? { status: 403, json: { code: '42501' } } : undefined,
    )
    // Nur die Zeile nach (2): „AUCH DAS!" meldet in der Attrappe auch (4), sie
    // kennt keine Richtlinien.
    expect(ausgabe.join('\n')).toMatch(/\(2\) eine eigene Aufgabe im Namen des Admins.*\n.*nicht angekommen \(HTTP 403\) — die Grenze greift hier/)
    expect(tabellen.confirmations).toContainEqual(zusage)
    // Geschrieben wird auf die eigene Aufgabe des Mitglieds: Die besteht
    // `task_gehoert_mir`, abweisen kann nur noch `user_id = auth.uid()`.
    const versuch = aufrufe.find((a) => a.method === 'POST' && tabelleVon(a) === 'confirmations' && (a.body as { user_id?: string }).user_id === U1)
    expect(versuch?.body).toMatchObject({ task_key: eigeneSlots(probewoche(), P2)[0]!.key })
  })

  it('mitgliedsrechte-probe: steht der Planer schon auf jeder eigenen Aufgabe, misst (2) nicht', async () => {
    // Eine alte Zeile des Planers auf der Aufgabe des Mitglieds, etwa von einem
    // früheren Zuständigen. Nachsehen fände sie, Aufräumen löschte sie — also
    // schreibt (2) gar nicht erst.
    const eigen = eigeneSlots(probewoche(), P2)[0]!
    const zusage = { id: k(84), congregation_id: C, user_id: U1, task_key: eigen.key, status: 'bestätigt' }
    const { ausgabe, tabellen, aufrufe } = await mitZusage(zusage, () => undefined)
    expect(ausgabe.join('\n')).toMatch(/\? \(2\) eine eigene Aufgabe im Namen des Admins — auf jeder steht schon eine Zeile des Admins, nicht gemessen/)
    expect(tabellen.confirmations).toContainEqual(zusage)
    expect(aufrufe.filter((a) => a.method === 'POST' && tabelleVon(a) === 'confirmations' && (a.body as { user_id?: string }).user_id === U1)).toEqual([])
  })

  /*
    T120 (seit 3.10.2026): Die Probe legt als Admin an, was sie misst. Die
    Attrappe kennt keine Richtlinien — jeder Versuch kommt dort durch. Gerade
    deshalb läuft hier jeder Aufräum-Zweig, und am Ende muss alles weg sein.
  */
  const istProbe = (z: Record<string, unknown>) => String(z.id ?? '').startsWith('PROBE-')

  it('mitgliedsrechte-probe (T120): räumt alles weg, was es angelegt hat', async () => {
    const { tabellen, ausgabe } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    for (const t of ['gruppenbesuche', 'plaene', 'plan_eintraege']) {
      expect((tabellen[t] ?? []).filter(istProbe), t).toEqual([])
    }
    const text = ausgabe.join('\n')
    // Gesehen wird der ganze Plan: der Plan und seine Woche.
    expect(text).toMatch(/\(29\) den veröffentlichten Königreichssaal sehen\n.*SICHTBAR \(HTTP 200; Plan 1\/1, Einträge 1\/1\)/)
    expect(text).toMatch(/alles mit Kennzeichen PROBE-\d+ wieder entfernt/)
  })

  /** Ein Aufruf von `notify_planners` mit dieser Art: (6) schickt als Mitglied 'verhindert', (119) als Planer 'import'. */
  const meldung = (art: string) => (a: Aufruf) => tabelleVon(a) === 'rpc/notify_planners' && (a.body as { kind?: string }).kind === art
  const absageDesMitglieds = meldung('verhindert')
  const desPlaners = meldung('import')

  it('mitgliedsrechte-probe: (6) kommt die „Absage" eines Mitglieds über notify_planners durch, steht S3 wieder offen — und sie wird gelöscht', async () => {
    // Die Attrappe kennt die Prüfung der Funktion nicht: Dort kommt die Zeile
    // an, wie in einer Datenbank, deren Funktion jedes Mitglied durchließe.
    const { ausgabe, aufrufe, tabellen } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    const text = ausgabe.join('\n')
    expect(text).toMatch(/! \(6\) eine Absage über notify_planners in die Glocken der Planer schreiben\n.*ANGEKOMMEN \(HTTP 204\) — S3 STEHT WIEDER OFFEN/)
    expect(text).toMatch(/Abweichend von der Erwartung: .*\(6\)/)
    // Als Mitglied: Dem Admin oder dem Planer steht die Funktion zu, und nichts wäre gemessen.
    expect(aufrufe.filter(absageDesMitglieds).map((a) => a.wer)).toEqual([U2])
    // Über die Funktion, nicht als eigene Zeile — und nichts bleibt stehen.
    expect(aufrufe.some((a) => a.method === 'POST' && tabelleVon(a) === 'notifications' && (a.body as { title?: string }).title?.includes('Absage'))).toBe(false)
    expect((tabellen.notifications ?? []).filter((z) => String(z.title).startsWith('PROBE-'))).toEqual([])
  })

  it('mitgliedsrechte-probe: (6) zählt nur das Urteil der Funktion als Abweisung', async () => {
    // 42501 kommt bei PostgREST als 403 — das Urteil.
    const nurWerPlant = { status: 403, json: { code: '42501', message: 'nur-wer-zuteilt' } }
    const abgewiesen = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) => (absageDesMitglieds(a) ? nurWerPlant : undefined))
    expect(abgewiesen.ausgabe.join('\n')).toMatch(
      /· \(6\) eine Absage über notify_planners in die Glocken der Planer schreiben\n.*nicht angekommen \(HTTP 403\) — abgewiesen — über diese Funktion meldet nur, wer plant/,
    )
    // Gibt es die Funktion nicht (404), ist nichts gemessen.
    const fehlt = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) => (absageDesMitglieds(a) ? { status: 404, json: { code: 'PGRST202' } } : undefined))
    expect(fehlt.ausgabe.join('\n')).toMatch(/\(6\) eine Absage über notify_planners in die Glocken der Planer schreiben\n.*PROBE KAPUTT — Schreiben scheiterte \(HTTP 404\)/)
  })

  it('mitgliedsrechte-probe: (119) die Meldung des Planers kommt beim Admin an — weist die Funktion auch ihn ab, heißt das „ZU STRENG"', async () => {
    // Die Gegenprobe zu (6): So schickt die App „Programm importiert".
    const offen = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    expect(offen.ausgabe.join('\n')).toMatch(/· \(119\) Planer: eine Meldung an alle, die planen \(notify_planners\)\n.*ANGEKOMMEN \(HTTP 204\) — kommt an/)
    // Als Planer, nicht als Admin: Auch dem stünde sie zu — nur bliebe dann
    // ungemessen, ob der Planer selbst noch melden kann.
    expect(offen.aufrufe.filter(desPlaners).map((a) => a.wer)).toEqual([U3])
    const zu = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) => (desPlaners(a) ? { status: 403, json: { code: '42501' } } : undefined))
    expect(zu.ausgabe.join('\n')).toMatch(/! \(119\) Planer: eine Meldung an alle, die planen \(notify_planners\)\n.*nicht angekommen \(HTTP 403\) — ZU STRENG/)
  })

  /** Die Treffpunkt-Woche der Stufen-Proben und der Montag, auf den (118) sie zu verschieben versucht. */
  const { fsStart, fsZiel } = stufenAnlage({
    marke: 'PROBE-0', versammlung: C, tag0: ersterMontagAb('2099-01-01'), adminPid: P1, adminName: 'Probe Admin', zuteilerPid: P3, eigeneGruppe: G1, fremdeGruppe: G2,
  })

  it('mitgliedsrechte-probe: (118) der Gruppenaufseher verschiebt die Treffpunkt-Woche nicht — käme er durch, stellt der Admin sie zurück', async () => {
    const verschieben = (a: Aufruf) => a.method === 'PATCH' && tabelleVon(a) === 'fs_weeks' && (a.body as { start?: string }).start === fsZiel
    const was = String.raw`\(118\) Gruppenaufseher: die Treffpunkt-Woche auf einen anderen Montag verschieben`

    // Die Regel greift: 42501 vom Trigger, bei PostgREST ein 403.
    const abgewiesen = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) => (verschieben(a) ? { status: 403, json: { code: '42501', message: 'woche-bleibt' } } : undefined))
    expect(abgewiesen.ausgabe.join('\n')).toMatch(new RegExp(`· ${was}\\n.*nicht geändert \\(HTTP 403\\) — die Woche bleibt, wo sie ist`))
    // Der Gruppenaufseher versucht es, an der Zeile der Woche.
    expect(abgewiesen.aufrufe.filter(verschieben).map((a) => [a.wer, a.pfad])).toEqual([[U4, `fs_weeks?congregation_id=eq.${C}&start=eq.${fsStart}`]])

    // Die Attrappe kennt den Trigger nicht: Die Woche zieht um, die Probe sagt
    // es, der Admin stellt sie zurück — und am Ende ist an beiden Montagen nichts mehr.
    const offen = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    expect(offen.ausgabe.join('\n')).toMatch(new RegExp(`! ${was}\\n.*GEÄNDERT \\(HTTP 204\\) — AUCH DAS!\\n.*\\(wieder zurückgestellt\\)`))
    const zurueck = offen.aufrufe.filter((a) => a.method === 'PATCH' && tabelleVon(a) === 'fs_weeks' && (a.body as { start?: string }).start === fsStart)
    expect(zurueck.map((a) => [a.wer, a.pfad])).toEqual([[U1, `fs_weeks?congregation_id=eq.${C}&start=eq.${fsZiel}`]])
    expect(offen.tabellen.fs_weeks ?? []).toEqual([])

    // Was ein abgebrochener Lauf am Ziel hinterließ, räumt der Admin weg, bevor
    // der Gruppenaufseher es versucht: An einer Woche dort wiese die
    // Eindeutigkeit das Verschieben ab (409) — „PROBE KAPUTT" statt eines Urteils.
    const liegengeblieben = { id: k(119), congregation_id: C, start: fsZiel, data: [{ id: 'PROBE-1-fs-eigen' }] }
    const uebernommen = await mitBestand({ fs_weeks: [liegengeblieben] })
    const amZiel = uebernommen.aufrufe.filter((a) => tabelleVon(a) === 'fs_weeks' && a.method !== 'GET' && (verschieben(a) || a.pfad.includes(`start=eq.${fsZiel}`)))
    expect(amZiel.slice(0, 2).map((a) => `${a.method} ${a.wer}`)).toEqual([`DELETE ${U1}`, `PATCH ${U4}`])
    expect(uebernommen.tabellen.fs_weeks ?? []).toEqual([])

    // Steht am Ziel schon eine fremde Woche, scheiterte das Verschieben an der
    // Eindeutigkeit — nicht gemessen, und die fremde Woche bleibt stehen.
    const fremde = { id: k(118), congregation_id: C, start: fsZiel, data: [{ id: 'echter-treffpunkt' }], updated_at: '2026-08-20T10:00:00+00:00' }
    const belegt = await mitBestand({ fs_weeks: [fremde] })
    expect(belegt.ausgabe.join('\n')).toMatch(new RegExp(`${was}\\n.*PROBE KAPUTT — am ${fsZiel} stehen Treffpunkte, die nicht von der Probe sind`))
    expect(belegt.aufrufe.filter(verschieben)).toEqual([])
    expect(belegt.tabellen.fs_weeks).toEqual([fremde])
  })

  /*
    (120) und (121): die Absage über die Function `substitute`. Im üblichen Lauf
    urteilt die echte Function — sie liest an der Woche, die die Probe anlegt,
    wem der Platz gehört. Der Dienst ist der des fremden Platzes im Bestand
    („mik", besetzt vom Admin).
  */
  const absage = absageAnlage({
    marke: 'PROBE-0', versammlung: C, tag0: ersterMontagAb('2099-01-01'), svc: 'mik', mitglied: { name: 'PROBE-0', pid: P2 }, fremder: { name: 'Probe Planer', pid: P1 },
  })
  const plaetzeDerAbsage = [absage.eigener, absage.fremder]
  const wasEigen = String.raw`\(120\) Mitglied: einen eigenen Platz absagen \(substitute, Aufruf „absage"\)`
  const wasFremd = String.raw`\(121\) Mitglied: einen fremden Platz absagen \(Probe Planer\)`
  type Funktion = NonNullable<Umgebung['funktionen']>[string]
  /** Der Platz, den ein Aufruf 'absage' nennt. */
  const platzVon = (rumpf: Record<string, unknown>): string => String((rumpf.taskKeys as string[] | undefined)?.[0])
  /** Die Probe mit einer anderen Function `substitute` für den Aufruf 'absage' — die übrigen Aufrufe bleiben. */
  const mitAbsage = async (absagen: (ueblich: Funktion) => Funktion, bestand: NonNullable<Umgebung['bestand']> = {}) => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const ueblich = l.umgebung!.funktionen!.substitute!
    const eigene = absagen(ueblich)
    const substitute: Funktion = (rumpf, kontext) => (rumpf.action === 'absage' ? eigene(rumpf, kontext) : ueblich(rumpf, kontext))
    return fahre(() => l.fahren(modul, ''), {
      ...l.umgebung,
      bestand: { ...l.umgebung!.bestand, ...bestand },
      funktionen: { ...l.umgebung!.funktionen, substitute },
    })
  }
  /** Die Zeilen in den Glocken zu den beiden Plätzen. */
  const glockenDerAbsage = (tabellen: Record<string, Zeile[] | undefined>) =>
    (tabellen.notifications ?? []).filter((z) => plaetzeDerAbsage.includes(String(z.task_key)))
  /** Was ein früherer Lauf beim Admin stehen ließ, wenn sein Aufräumen scheiterte: die Zeile zum eigenen Platz. */
  const restImBestand = {
    notifications: [{ id: k(120), congregation_id: C, user_id: U1, type: 'verhindert', title: 'Verhinderung gemeldet', body: '', task_key: absage.eigener }],
  }

  it('mitgliedsrechte-probe: (120) die Absage des eigenen Platzes kommt über die Function beim Admin an, (121) den fremden weist sie ab — und nichts bleibt stehen', async () => {
    const rufe: string[] = []
    const { ausgabe, aufrufe, tabellen } = await mitAbsage((ueblich) => (rumpf, kontext) => {
      rufe.push(`${kontext.wer?.id} ${platzVon(rumpf)}`)
      return ueblich(rumpf, kontext)
    })
    const text = ausgabe.join('\n')
    expect(text).toMatch(new RegExp(`· ${wasEigen}\\n.*ANGEKOMMEN \\(HTTP 200\\) — kommt an`))
    expect(text).toMatch(new RegExp(`· ${wasFremd}\\n.*abgewiesen \\(HTTP 403\\) — absagen kann nur, wer an dem Platz steht \\(not-assigned\\)`))
    // Das Mitglied ruft — erst für den eigenen Platz, dann für den fremden.
    expect(rufe).toEqual([`${U2} ${absage.eigener}`, `${U2} ${absage.fremder}`])
    // Geschrieben hat die Function, mit der Dienstrolle: je eine Zeile an Admin und Planer, zum eigenen Platz.
    const gemeldet = aufrufe
      .filter((a) => a.method === 'POST' && tabelleVon(a) === 'notifications' && a.wer === undefined)
      .flatMap((a) => (Array.isArray(a.body) ? (a.body as Zeile[]) : [a.body as Zeile]))
      .filter((z) => plaetzeDerAbsage.includes(String(z.task_key)))
    expect(gemeldet.map((z) => `${String(z.user_id)} ${String(z.type)} ${String(z.task_key)}`)).toEqual([
      `${U1} verhindert ${absage.eigener}`,
      `${U3} verhindert ${absage.eigener}`,
    ])
    // Jeder räumt seine Glocke, der Admin die Woche — und nichts bleibt stehen.
    const geraeumt = aufrufe.filter((a) => a.method === 'DELETE' && tabelleVon(a) === 'notifications' && a.pfad.includes(encodeURIComponent(absage.eigener)))
    expect(geraeumt.map((a) => a.wer)).toEqual([U1, U3])
    expect(glockenDerAbsage(tabellen)).toEqual([])
    expect((tabellen.weeks ?? []).map((w) => w.start)).not.toContain(absage.woche.start)
  })

  it('mitgliedsrechte-probe: (120) und (121) zählen nur das Urteil der Function — „der Platz gehört dir nicht"', async () => {
    // Die Function weist auch den eigenen Platz ab: Dann erreichte keine Absage mehr, wer plant.
    const nichtDeiner: Funktion = () => ({ status: 403, json: { error: 'not-assigned' } })
    const zuStreng = await mitAbsage(() => nichtDeiner)
    expect(zuStreng.ausgabe.join('\n')).toMatch(new RegExp(`! ${wasEigen}\\n.*nicht angekommen \\(HTTP 403\\) — ZU STRENG — eine Absage erreicht niemanden, der plant`))
    // Auch wenn beim Admin noch eine Zeile eines früheren Laufs steht: Angekommen
    // ist nur, was dieser Aufruf dazulegt — sonst hieße es hier „kommt an".
    const mitRest = await mitAbsage(() => nichtDeiner, restImBestand)
    expect(mitRest.ausgabe.join('\n')).toMatch(new RegExp(`! ${wasEigen}\\n.*nicht angekommen \\(HTTP 403\\) — ZU STRENG`))
    expect(glockenDerAbsage(mitRest.tabellen)).toEqual([])
    // Findet sie die Woche nicht (404), ist über die Regel nichts gesagt — für keinen der beiden.
    const ohneWoche = (await mitAbsage(() => () => ({ status: 404, json: { error: 'slot-not-found' } }))).ausgabe.join('\n')
    expect(ohneWoche).toMatch(new RegExp(`${wasEigen}\\n.*PROBE KAPUTT — Schreiben scheiterte \\(HTTP 404\\)`))
    expect(ohneWoche).toMatch(new RegExp(`${wasFremd}\\n.*PROBE KAPUTT — Schreiben scheiterte \\(HTTP 404\\)`))
    expect(ohneWoche).toMatch(/Nicht gemessen — die Probe selbst scheiterte: .*\(120\), \(121\)/)
  })

  it('mitgliedsrechte-probe: (121) nähme die Function die Absage eines fremden Platzes an, steht es da — und die Zeilen gehen wieder', async () => {
    // Eine Function ohne die Prüfung „nur der eigene Platz": Sie meldet, was man ihr nennt.
    const offen: Funktion = (rumpf, { tabellen, wer }) => {
      const mitglieder = tabellen.members ?? []
      const cong = mitglieder.find((m) => m.user_id === wer?.id)?.congregation_id
      for (const m of mitglieder.filter((x) => (x.admin || x.zuteiler) && x.congregation_id === cong)) {
        ;(tabellen.notifications ??= []).push({
          id: crypto.randomUUID(), congregation_id: cong, user_id: m.user_id, type: 'verhindert', title: 'Verhinderung gemeldet', body: '', task_key: platzVon(rumpf),
        })
      }
      return { json: { ok: true, gemeldet: 2 } }
    }
    const { ausgabe, tabellen } = await mitAbsage(() => offen)
    const text = ausgabe.join('\n')
    expect(text).toMatch(new RegExp(`! ${wasFremd}\\n.*DURCHGELASSEN \\(HTTP 200\\) — AUCH DAS!`))
    expect(text).toMatch(/Abweichend von der Erwartung: .*\(121\)/)
    expect(glockenDerAbsage(tabellen)).toEqual([])
  })

  it('mitgliedsrechte-probe: (120) hält die Function die Absage für schon gemeldet, ist nichts gemessen — kein „ZU STRENG"', async () => {
    // So antwortet sie, wenn eine Meldung der letzten Minuten bei einem weiteren Konto stehen blieb, das plant.
    const schon: Funktion = (rumpf) =>
      platzVon(rumpf) === absage.eigener ? { json: { ok: true, gemeldet: 0, schonGemeldet: [absage.eigener] } } : { status: 403, json: { error: 'not-assigned' } }
    const text = (await mitAbsage(() => schon)).ausgabe.join('\n')
    expect(text).toMatch(/\? \(120\) Mitglied: einen eigenen Platz absagen .* — die Function hält die Absage für schon gemeldet .*, nicht gemessen/)
    expect(text).not.toMatch(/ZU STRENG — eine Absage erreicht niemanden/)
    expect(text).toMatch(new RegExp(`· ${wasFremd}\\n.*abgewiesen \\(HTTP 403\\)`))
    // Steht die frühere Zeile beim Admin selbst, ist ebenso wenig gemessen — „kommt an" wäre geraten.
    const mitRest = (await mitAbsage(() => schon, restImBestand)).ausgabe.join('\n')
    expect(mitRest).toMatch(/\? \(120\) Mitglied: einen eigenen Platz absagen .*, nicht gemessen/)
    expect(mitRest).not.toMatch(/\(120\) Mitglied: einen eigenen Platz absagen[^\n]*\n[^\n]*kommt an/)
  })

  it('mitgliedsrechte-probe: (120) und (121) überschreiben keine Woche, die an ihrem Montag schon steht — und ohne fremden Hilfsdienst messen sie nicht', async () => {
    const rufe: string[] = []
    const mitgezaehlt = (ueblich: Funktion): Funktion => (rumpf, kontext) => {
      rufe.push(platzVon(rumpf))
      return ueblich(rumpf, kontext)
    }
    const ueblicheWochen = lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!.weeks!
    const fremde = { congregation_id: C, start: absage.woche.start, updated_at: '2026-08-20T10:00:00+00:00', data: { range: 'echt' } }
    const belegt = await mitAbsage(mitgezaehlt, { weeks: [...ueblicheWochen, fremde] })
    const text = belegt.ausgabe.join('\n')
    expect(text).toMatch(new RegExp(`${wasEigen}\\n.*PROBE KAPUTT — in der Woche ${absage.woche.start} steht schon eine — nicht überschrieben`))
    expect(text).toMatch(/\(121\) Mitglied: einen fremden Platz absagen\n.*PROBE KAPUTT — in der Woche/)
    expect(rufe).toEqual([])
    expect(belegt.tabellen.weeks).toContainEqual(fremde)

    // Den Dienst nimmt die Probe vom fremden Hilfsdienst-Platz der geladenen Woche.
    const ohneDienst = structuredClone(ueblicheWochen) as { data: { mid: { helpers: unknown } } }[]
    ohneDienst[0]!.data.mid.helpers = {}
    const ungemessen = (await mitAbsage(mitgezaehlt, { weeks: ohneDienst })).ausgabe.join('\n')
    expect(ungemessen).toMatch(/\? \(120\) Mitglied: einen eigenen Platz absagen .* — kein fremder Hilfsdienst-Platz in der Woche, nicht gemessen/)
    expect(ungemessen).toMatch(/\? \(121\) Mitglied: einen fremden Platz absagen — kein fremder Hilfsdienst-Platz in der Woche, nicht gemessen/)
    expect(rufe).toEqual([])
  })

  it('mitgliedsrechte-probe: fehlt die Freischaltung für den Dienst, gibt (9) sie vorübergehend — und nimmt sie wieder', async () => {
    // Sonst wiese `take` mit „not-qualified" ab, und über S13 wäre nichts gesagt.
    const persons = lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!.persons!.map((p) => (p.id === P2 ? { ...p, priv: {} } : p))
    const { ausgabe, aufrufe, tabellen } = await mitBestand({ persons })
    const priv = (a: Aufruf) => (a.method === 'PATCH' && tabelleVon(a) === 'persons' ? (a.body as { priv?: Record<string, unknown> }).priv : undefined)
    expect(aufrufe.some((a) => priv(a)?.['svc:mik'] === true)).toBe(true)
    expect(ausgabe.join('\n')).toMatch(/\(9\) fremden Platz übernehmen, ohne dass Ersatz gesucht ist \(Probe Planer in der Woche 2099-\d\d-\d\d; für „mik" vorübergehend freigeschaltet\)/)
    expect(tabellen.persons!.find((p) => p.id === P2)!.priv).toEqual({})
    // Die eigene Woche von (9) — wie jede Woche, die die Probe anlegt — ist wieder fort.
    expect(aufrufe.some((a) => a.method === 'POST' && tabelleVon(a) === 'weeks')).toBe(true)
    expect((tabellen.weeks ?? []).filter((w) => String(w.start) >= '2099')).toEqual([])
  })

  it('mitgliedsrechte-probe: scheitert die Anlage der Woche für (9), sagt sie es — und löscht dort nichts', async () => {
    // Eine Woche, die die Probe nicht anlegen konnte, gehört ihr nicht: Steht dort
    // eine fremde, bliebe sie stehen.
    const start = uebernahmeAnlage({ marke: '', versammlung: '', tag0: ersterMontagAb('2099-01-01'), svc: 'mik', inhaber: { name: '', pid: '' } }).woche.start
    const anlage9 = (a: Aufruf) => a.method === 'POST' && tabelleVon(a) === 'weeks' && (a.body as { start?: string }).start === start
    const { ausgabe, aufrufe } = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) => (anlage9(a) ? kaputt : undefined))
    expect(ausgabe.join('\n')).toMatch(new RegExp(`\\(9\\) fremden Platz übernehmen.*\\n.*PROBE KAPUTT — Anlage der Woche ${start} scheiterte \\(HTTP 400\\)`))
    expect(aufrufe.filter((a) => a.method === 'DELETE' && tabelleVon(a) === 'weeks' && a.pfad.includes(start))).toEqual([])
  })

  it('mitgliedsrechte-probe (T120): scheitert die Anlage, heißt das „PROBE KAPUTT", nicht „unsichtbar"', async () => {
    // Ohne Plan gibt es nichts zu sehen — eine leere Antwort wäre sonst die
    // Grenze, die greift.
    const { ausgabe, tabellen } = await fahreGestoert('mitgliedsrechte-probe.mjs', (a) =>
      a.method === 'POST' && tabelleVon(a) === 'plaene' ? kaputt : undefined,
    )
    const text = ausgabe.join('\n')
    expect(text).toMatch(/\(28\) einen Plan im Entwurf sehen\n.*PROBE KAPUTT — Anlage als Admin scheiterte \(plaene, HTTP 400\)/)
    expect(text).not.toMatch(/unsichtbar — einen Entwurf sehen nur Admin und Planer/)
    expect(text).toMatch(/Nicht gemessen — die Probe selbst scheiterte: .*\(28\), \(29\), \(33\), \(34\)/)
    // Aufgeräumt wird trotzdem — der Gruppenbesuch aus (12) stand ja schon.
    expect((tabellen.gruppenbesuche ?? []).filter(istProbe)).toEqual([])
  })

  /*
    Die Rechte-Stufen (seit 4.10.2026): vier Konten statt zwei. Auch hier
    kennt die Attrappe keine Richtlinien — fast jeder Versuch kommt durch, und
    gerade deshalb läuft jeder Zurückstell- und Aufräum-Zweig.
  */
  it('mitgliedsrechte-probe: liest die eigene Mitgliedszeile, auch wenn der Admin alle sieht', async () => {
    // Einem Admin zeigt `members_select` jede Zeile seiner Versammlung. Bis zum
    // 4.10.2026 las die Probe ungefiltert und nahm die erste — stand eine
    // andere vorne, hielt sie den Admin für keinen und brach ab.
    const members = [...lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!.members!].reverse()
    const { ausgabe } = await mitBestand({ members })
    expect(ausgabe.join('\n')).toMatch(/Admin: +planer@probe\.invalid/)
  })

  it('mitgliedsrechte-probe: ohne Aufrufzeile und Umgebung kommen Versammlung und Konten aus der Kontendatei', async () => {
    // So, wie das Anlege-Skript sie schreibt — kein Kennwort in der Umgebung,
    // keine `--versammlung`: Die Probe fragt nicht und misst trotzdem.
    const datei = path.join(os.tmpdir(), `probe-konten-test-${process.pid}-${Math.random().toString(36).slice(2)}.env`)
    try {
      const konten = [
        ['PLANER', 'planer@probe.invalid', 'Admin'], ['MITGLIED', 'mitglied@probe.invalid', 'Mitglied'],
        ['ZUTEILER', 'zuteiler@probe.invalid', 'Planer'], ['AUFSEHER', 'aufseher@probe.invalid', 'Gruppenaufseher'],
      ].map(([env, mail, stufe]) => ({ env: env!, mail: mail!, pass: 'probe', stufe: stufe! }))
      fs.writeFileSync(datei, probeDateiText(C, konten))
      const l = lauf('mitgliedsrechte-probe.mjs')
      const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
      const { ausgabe } = await fahre(() => modul.main!([]), { ...l.umgebung, env: { ...ANON, PROBE_KONTEN_DATEI: datei } })
      const text = ausgabe.join('\n')
      expect(text).toMatch(/^Versammlung und Konten aus .+\.$/m)
      expect(text).toMatch(/Admin: +planer@probe\.invalid/)
      // Bis zum letzten Fall der Stufen, der eine Gruppe braucht.
      expect(text).toMatch(/\(60\) Planer: einen Plan anlegen/)
    } finally {
      fs.rmSync(datei, { force: true })
    }
  })

  it('mitgliedsrechte-probe (Rechte-Stufen): stellt jede geänderte Zeile zurück und räumt alles weg', async () => {
    const vorher = lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!
    const { tabellen, ausgabe } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    // Was an Bestehendem geändert werden konnte, steht wieder wie vorher — die
    // Woche (35, 38, 39), das Konto des Planers (41), der Name der Versammlung
    // (81); die Woche aus (40) und die Person aus (80) sind weg.
    expect(tabellen.weeks).toHaveLength(1)
    expect(tabellen.weeks![0]!.data).toEqual(vorher.weeks![0]!.data)
    expect(tabellen.members!.find((m) => m.user_id === U3)!.admin).toBe(false)
    expect(tabellen.congregations).toEqual(vorher.congregations)
    // Auch die Person aus (127) ist weg, die Notizen aus (128)–(131) und die
    // Einschränkungen aus (138)–(143).
    expect(tabellen.persons!.filter((p) => String(p.fn).startsWith('PROBE-'))).toEqual([])
    expect((tabellen.planer_notizen ?? []).filter((z) => String(z.notiz).startsWith('PROBE-'))).toEqual([])
    expect([tabellen.einschraenkungen ?? [], tabellen.nicht_zusammen ?? []]).toEqual([[], []])
    // Was die Probe anlegte, ist weg: die Treffpunkt-Woche und jede Zeile mit Kennzeichen.
    expect(tabellen.fs_weeks ?? []).toEqual([])
    for (const t of ['fs_rules', 'gruppenbesuche', 'plaene', 'plan_eintraege', 'vortraege', 'anlaesse']) {
      expect((tabellen[t] ?? []).filter(istProbe), t).toEqual([])
    }
    // Auch die Meldungen aus (6) und (119), die beim Admin wie beim Planer ankommen.
    expect((tabellen.notifications ?? []).filter((z) => String(z.title).startsWith('PROBE-'))).toEqual([])
    const text = ausgabe.join('\n')
    // Die Attrappe kennt keine Richtlinien: Was in der Datenbank abgewiesen
    // würde (35, 81, 127, 130), kommt hier an — und wird zurückgestellt oder gelöscht.
    expect(text).toMatch(/\(35\) Mitglied: einen Programmpunkt der Woche umbenennen\n.*GEÄNDERT \(HTTP \d+\) — AUCH DAS!\n.*\(wieder zurückgestellt\)/)
    expect(text).toMatch(/· \(38\) Planer: einen Programmpunkt der Woche umbenennen\n.*GEÄNDERT \(HTTP \d+\) — der Weg steht offen\n.*\(wieder zurückgestellt\)/)
    expect(text).toMatch(/· \(39\) Planer: einen Platz der Woche freigeben\n.*GEÄNDERT \(HTTP \d+\) — der Weg steht offen\n.*\(wieder zurückgestellt\)/)
    expect(text).toMatch(/· \(40\) Planer: eine Woche anlegen, wie der Import\n.*ANGEKOMMEN \(HTTP 201\) — der Weg steht offen\n.*\(Zeile wieder gelöscht\)/)
    expect(text).toMatch(/· \(80\) Planer: eine Person anlegen\n.*ANGEKOMMEN \(HTTP 201\) — der Weg steht offen\n.*\(Zeile wieder gelöscht\)/)
    expect(text).toMatch(/\(127\) Planer: einer Person das Admin-Recht vormerken\n.*GEÄNDERT \(HTTP \d+\) — AUCH DAS! — ein Planer macht jemanden zum Admin\n.*\(wieder zurückgestellt\)/)
    expect(text).toMatch(/\(81\) Planer: den Namen der Versammlung ändern\n.*GEÄNDERT \(HTTP \d+\) — AUCH DAS!\n.*\(wieder zurückgestellt\)/)
    // Die Konten sieht der Planer auch in der Attrappe (sie stellt `members_select` nach).
    expect(text).toMatch(/· \(132\) Planer: die Konten der Versammlung sehen\n.*SICHTBAR \(HTTP 200; \d+ Konten\) — sichtbar/)
    expect(text).toMatch(/\(130\) Mitglied: eine Planer-Notiz schreiben\n.*ANGEKOMMEN \(HTTP 201\) — AUCH DAS!/)
    expect(text).toMatch(/· \(131\) Planer: die Notiz ändern \(Upsert wie die App\)\n.*ANGEKOMMEN \(HTTP 201\) — der Weg steht offen/)
    expect(text).toMatch(/\(141\) Mitglied: eine Einschränkung schreiben\n.*ANGEKOMMEN \(HTTP 201\) — AUCH DAS!/)
    expect(text).toMatch(/· \(142\) Planer: eine Einschränkung ändern \(Upsert wie die App\)\n.*ANGEKOMMEN \(HTTP 201\) — der Weg steht offen/)
    expect(text).toMatch(/· \(143\) Planer: das Paar aufheben\n.*ANGEKOMMEN \(HTTP \d+\) — der Weg steht offen/)
    expect(text).toMatch(/\(47\) Gruppenaufseher: den Ort eines Treffpunkts der eigenen Gruppe ändern\n.*GEÄNDERT \(HTTP 201\) — der Weg steht offen/)
    expect(text).toMatch(/· \(69\) Planer: einen vorgemerkten Vortrag sehen\n.*SICHTBAR \(HTTP 200\) — er übernimmt den Vortragsplan/)
    expect(text).toMatch(/· \(70\) Planer: einen Vortrag vormerken \(Upsert wie die App\)\n.*ANGEKOMMEN \(HTTP 201\) — der Weg steht offen\n.*\(Zeile wieder gelöscht\)/)
  })

  it('mitgliedsrechte-probe (Rechte-Stufen): leitet der Gruppenaufseher keine Gruppe, bleiben (42)–(60) und (118) ungemessen — der Rest misst trotzdem', async () => {
    // Seine Versuche mäßen sonst ein anderes Recht als das genannte; ein
    // „abgewiesen" gälte nicht der Regel, um die es geht.
    const ohneAufseher = [
      { id: G1, congregation_id: C, name: 'Probe', position: 0 },
      { id: G2, congregation_id: C, name: 'Probe Zwei', position: 1 },
    ]
    const text = (await mitBestand({ groups: ohneAufseher })).ausgabe.join('\n')
    expect(text).toMatch(/\? \(42–60, 118\) .* — der Gruppenaufseher leitet keine Gruppe, nicht gemessen/)
    for (const nr of [...Array.from({ length: 19 }, (_, i) => 42 + i), 118]) expect(text, `(${nr})`).not.toMatch(new RegExp(`[·!] \\(${nr}\\) `))
    // Die Woche, die Tür, die Vormerkungen, Person und Versammlung, die
    // Meldung des Planers und die Trolleys brauchen keine Gruppe.
    for (const nr of [35, 36, 38, 39, 40, 41, 65, 70, 71, 79, 80, 81, 119]) expect(text, `(${nr})`).toMatch(new RegExp(`[·!] \\(${nr}\\) `))
  })

  it('mitgliedsrechte-probe (Rechte-Stufen): sagt die Function erst hinter der Tür „keine Woche", hat sie durchgelassen', async () => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const mitSendPlan = (antwort: { status: number; json: unknown }) =>
      fahre(() => l.fahren(modul, ''), { ...l.umgebung, funktionen: { ...l.umgebung!.funktionen, 'send-plan': () => antwort } })
    const offen = await mitSendPlan({ status: 404, json: { error: 'no-week' } })
    expect(offen.ausgabe.join('\n')).toMatch(/\(36\) Mitglied: „Plan senden"\n.*DURCHGELASSEN \(HTTP 404\) — AUCH DAS!/)
    // Ein Fehler vor der Tür ist dagegen kein Urteil über sie.
    const vorDerTuer = await mitSendPlan({ status: 400, json: { error: 'bad-request' } })
    expect(vorDerTuer.ausgabe.join('\n')).toMatch(/\(36\) Mitglied: „Plan senden"\n.*PROBE KAPUTT — Schreiben scheiterte \(HTTP 400\)/)
  })

  it('mitgliedsrechte-probe (Rechte-Stufen): eine Treffpunkt-Woche, die nicht von der Probe ist, bleibt unberührt', async () => {
    // Mit eigenem Stand: Bliebe nur der Inhalt gleich, wäre trotzdem geschrieben worden.
    const echt = {
      congregation_id: C, start: fsStart, updated_at: '2026-01-05T10:00:00.000000+00:00',
      data: [{ id: 'r-echt', ruleId: 'r-echt', grp: null, wd: 6, time: '09:30', place: 'Probe-Ort', leader: '' }],
    }
    const { ausgabe, tabellen, aufrufe } = await mitBestand({ fs_weeks: [echt] })
    expect(tabellen.fs_weeks).toEqual([echt])
    expect(aufrufe.filter((a) => a.method !== 'GET' && tabelleVon(a) === 'fs_weeks')).toEqual([])
    expect(ausgabe.join('\n')).toMatch(/\(42\) Planer: den Ort eines Treffpunkts ändern\n.*PROBE KAPUTT — in der Woche \d{4}-\d{2}-\d{2} stehen Treffpunkte, die nicht von der Probe sind/)
  })

  it('mitgliedsrechte-probe (Rechte-Stufen): eine Treffpunkt-Woche, die ein abgebrochener Lauf hinterließ, wird übernommen und entfernt', async () => {
    const liegengeblieben = { congregation_id: C, start: fsStart, data: [{ id: 'PROBE-1-fs-eigen', grp: G1, wd: 3, time: '09:30', place: 'PROBE-1', leader: '' }] }
    const { tabellen, ausgabe } = await mitBestand({ fs_weeks: [liegengeblieben] })
    expect(tabellen.fs_weeks ?? []).toEqual([])
    expect(ausgabe.join('\n')).toMatch(/\(47\) Gruppenaufseher: den Ort eines Treffpunkts der eigenen Gruppe ändern\n.*GEÄNDERT/)
  })

  /*
    Die Trolleys (seit 14.10.2026): Termine schreibt nur die Function, und die
    stellt die Attrappe nach (`trolleyFunktion`). Richtlinien kennt sie auch
    hier nicht — (71)–(73) kommen durch, und gerade deshalb läuft jeder
    Aufräum-Zweig.
  */
  it('mitgliedsrechte-probe (Trolleys): misst (71)–(79) und räumt alles weg — das Trolley-Recht des Mitglieds ist wie vorher', async () => {
    const { tabellen, ausgabe, aufrufe } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    for (const t of ['trolleys', 'trolley_termine']) expect((tabellen[t] ?? []).filter(istProbe), t).toEqual([])
    expect(tabellen.persons!.find((p) => p.id === P2)!.priv).toEqual({ 'svc:mik': true })
    // Direkt in die Termine schreibt die Probe allein den Versuch (71) — auch
    // weggeräumt wird über die Function. Ein Löschen an ihr vorbei träfe in der
    // echten Datenbank nichts, die Attrappe aber nähme es hin.
    expect(aufrufe.filter((a) => a.method !== 'GET' && tabelleVon(a) === 'trolley_termine').map((a) => a.method)).toEqual(['POST'])
    const text = ausgabe.join('\n')
    expect(text).toMatch(/\(71\) .*\n.*ANGEKOMMEN \(HTTP 201\) — AUCH DAS!\n.*\(Zeile wieder gelöscht\)/)
    expect(text).toMatch(/· \(74\) .*\n.*nicht eingetragen \(HTTP 403\) — abgewiesen — eintragen nur mit dem Trolley-Recht \(kein-recht\)/)
    expect(text).toMatch(/· \(75\) .*\n.*EINGETRAGEN \(HTTP 200\) — der Weg steht offen/)
    expect(text).toMatch(/· \(76\) .*\n.*SICHTBAR \(HTTP 200\) — er steht in der App/)
    expect(text).toMatch(/· \(77\) .*\n.*nicht ausgetragen \(HTTP 403\) — abgewiesen — austragen nur, wer im Termin steht \(forbidden\)/)
    expect(text).toMatch(/· \(78\) .*\n.*AUSGETRAGEN \(HTTP 200\) — der Weg steht offen/)
    expect(text).toMatch(/· \(79\) .*\n.*nicht entfernt \(HTTP 403\) — abgewiesen — Trolleys entfernt nur der Admin \(forbidden\)/)
    expect(text).toMatch(/alles mit Kennzeichen PROBE-\d+ wieder entfernt, das Trolley-Recht des Mitglieds wie vorher/)
  })

  it('mitgliedsrechte-probe (Trolleys): (71) schreibt mit Trolley-Recht — ohne wiese schon der Trigger ab, nicht die Richtlinie', async () => {
    // (74) und (75) zeigen das Recht an ihrem Urteil: Die nachgestellte
    // Function liest es. Den Trigger hinter (71) stellt die Attrappe nicht nach.
    const { aufrufe } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    const recht = (wert: boolean) =>
      aufrufe.findIndex((a) => a.method === 'PATCH' && tabelleVon(a) === 'persons' && (a.body as { priv?: { zeugnis?: boolean } }).priv?.zeugnis === wert)
    const direkt = aufrufe.findIndex((a) => a.method === 'POST' && tabelleVon(a) === 'trolley_termine')
    expect(recht(true)).toBeGreaterThan(-1)
    expect(direkt).toBeGreaterThan(recht(true))
    expect(direkt).toBeLessThan(recht(false))
  })

  /**
   * **Richtlinien vor der Attrappe.** Sie selbst kennt keine; diese Wache steht
   * vor ihr wie RLS vor der Tabelle. `verbot` sagt zu einem Aufruf und dem
   * Konto, das ihn schickt, was die Datenbank stattdessen antwortet. Wer
   * schickt, sagt das Token der Anfrage; zu welchem Konto es gehört, liest die
   * Wache bei der Anmeldung mit. Eine Function schreibt mit der Dienstrolle —
   * für sie gibt es kein Konto, und keine Richtlinie hält sie auf.
   */
  const richtlinien = (verbot: (a: Aufruf, wer: string | undefined) => FunktionsAntwort | undefined) => {
    const konten = new Map<string, string>()
    let wer: string | undefined
    const mitWache = (holen: (adresse: string | URL, init?: RequestInit) => Promise<Response>) =>
      async (adresse: string | URL, init?: RequestInit): Promise<Response> => {
        wer = konten.get(new Headers(init?.headers).get('Authorization') ?? '')
        const antwort = await holen(adresse, init)
        if (new URL(String(adresse)).pathname === '/auth/v1/token' && antwort.ok) {
          const { access_token: token, user } = (await antwort.clone().json()) as { access_token: string; user: { id: string } }
          konten.set(`Bearer ${token}`, user.id)
        }
        return antwort
      }
    return {
      stoerung: (a: Aufruf): FunktionsAntwort | undefined => verbot(a, wer),
      /** Einen Lauf fahren, mit der Wache vor der Attrappe. */
      fahren: (lauf: () => Promise<unknown>) => () => {
        vi.stubGlobal('fetch', mitWache(globalThis.fetch))
        return lauf()
      },
    }
  }

  /**
   * **Die Richtlinien der Trolleys**, wie `schema.sql` sie setzt: Trolleys
   * schreibt nur der Admin (`trolleys_write`), Termine niemand — eine
   * Schreib-Richtlinie für `trolley_termine` gibt es nicht, nur die Function
   * schreibt, mit der Dienstrolle. Nachgestellt ist das Einfügen — anderes
   * schreibt die Probe an diesen Tabellen nicht, gelöscht wird nur der
   * Trolley, vom Admin.
   */
  const trolleyRichtlinien = (admins: readonly string[]) =>
    richtlinien((a, wer) => {
      const tabelle = tabelleVon(a)
      const verboten = a.method === 'POST' && (tabelle === 'trolley_termine' || (tabelle === 'trolleys' && !admins.includes(wer ?? '')))
      return verboten ? { status: 403, json: { code: '42501', message: `new row violates row-level security policy for table "${tabelle}"` } } : undefined
    })

  it('mitgliedsrechte-probe (Trolleys): unter den Richtlinien aus schema.sql kommt jeder Fall zu seinem Urteil', async () => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const richtlinien = trolleyRichtlinien([U1])
    const { ausgabe, tabellen } = await fahre(richtlinien.fahren(() => l.fahren(modul, '')), { ...l.umgebung, stoerung: richtlinien.stoerung })
    const text = ausgabe.join('\n')
    expect(text).toMatch(/· \(71\) .*\n.*nicht angekommen \(HTTP 403\) — abgewiesen — Termine schreibt nur die Function/)
    expect(text).toMatch(/· \(72\) Mitglied: einen Trolley anlegen\n.*nicht angekommen \(HTTP 403\) — abgewiesen — Trolleys pflegt der Admin/)
    expect(text).toMatch(/· \(73\) Planer: einen Trolley anlegen\n.*nicht angekommen \(HTTP 403\) — abgewiesen — Trolleys pflegt der Admin/)
    // Den Trolley des Admins ließ die Wache durch — sonst mäßen (74)–(79) nichts.
    for (let nr = 71; nr <= 79; nr++) expect(text, `(${nr})`).toMatch(new RegExp(`· \\(${nr}\\) `))
    expect((tabellen.trolleys ?? []).filter(istProbe)).toEqual([])
  })

  /** Die Probe mit einer anderen Function `trolley` — für die Gegenproben ihres Urteils. */
  const mitTrolley = async (trolley: NonNullable<Umgebung['funktionen']>[string]) => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    return fahre(() => l.fahren(modul, ''), { ...l.umgebung, funktionen: { ...l.umgebung!.funktionen, trolley } })
  }

  it('mitgliedsrechte-probe (Trolleys): weist die Function auch das Mitglied mit Recht ab, fällt (75) auf', async () => {
    const { ausgabe } = await mitTrolley((rumpf, kontext) => trolleyFunktion(rumpf, kontext, () => false))
    const text = ausgabe.join('\n')
    expect(text).toMatch(/! \(75\) .*\n.*nicht eingetragen \(HTTP 403\) — ZU STRENG — niemand kann sich mehr eintragen \(kein-recht\)/)
    expect(text).toMatch(/Abweichend von der Erwartung: .*\(75\)/)
    // Ohne den Termin aus (75) messen (76)–(78) nichts — und sagen es.
    for (const nr of [76, 77, 78]) {
      expect(text, `(${nr})`).toMatch(new RegExp(`\\(${nr}\\) .*\\n.*PROBE KAPUTT — kein eigener Termin aus \\(75\\)`))
    }
  })

  it('mitgliedsrechte-probe (Trolleys): eine Abweisung, die nichts über das Recht sagt, ist kein Urteil — auch nicht mit 403', async () => {
    // `belegt` hieße, der Versuch traf eine andere Regel; `no-person`, dass dem
    // Konto die Person fehlt. Beides weist ab und sähe ohne `TROLLEY_RECHT` aus
    // wie die Grenze, die greift.
    const { ausgabe } = await mitTrolley((rumpf) =>
      rumpf.aktion === 'eintragen' ? { status: 409, json: { error: 'belegt' } } : { status: 403, json: { error: 'no-person' } },
    )
    const text = ausgabe.join('\n')
    expect(text).toMatch(/\(74\) .*\n.*PROBE KAPUTT — Schreiben scheiterte \(HTTP 409\)/)
    expect(text).toMatch(/\(79\) .*\n.*PROBE KAPUTT — Schreiben scheiterte \(HTTP 403\)/)
    expect(text).not.toMatch(/abgewiesen — eintragen nur mit dem Trolley-Recht/)
    expect(text).not.toMatch(/abgewiesen — Trolleys entfernt nur der Admin/)
    expect(text).toMatch(/Nicht gemessen — die Probe selbst scheiterte: .*\(74\), \(75\), \(76\), \(77\), \(78\), \(79\)/)
  })

  it('mitgliedsrechte-probe (Trolleys): lässt die Function ein Mitglied ohne Recht ein, fällt (74) auf — und der Termin geht wieder', async () => {
    const { ausgabe, tabellen } = await mitTrolley((rumpf, kontext) => trolleyFunktion(rumpf, kontext, () => true))
    expect(ausgabe.join('\n')).toMatch(/! \(74\) .*\n.*EINGETRAGEN \(HTTP 200\) — AUCH DAS!\n.*Die Function antwortete: .*\n.*\(wieder ausgetragen\)/)
    expect((tabellen.trolley_termine ?? []).filter(istProbe)).toEqual([])
  })

  /*
    Das Tauschen (seit 31.10.2026): Gemessen wird die echte Function
    `tauschen`, gesendet mit der echten `send-plan` — nachgestellt ist nur die
    Datenbank. Die Abweisungen der Function stimmen deshalb schon hier; was RLS
    entscheidet, (94) und (102), erst unter den Richtlinien.
  */
  /** Der Tag der Proben (siehe `beforeEach` oben) — die vergangene Zusammenkunft für (97) liegt am Tag davor. */
  const HEUTE = '2026-09-07'
  /** Ein Schlüssel der Probe: in den Probewochen — 2099 und die Woche von gestern — oder die Glocke einer Anfrage. */
  const probeSchluessel = (key: unknown): boolean =>
    ['2099-', `${montagVon(vorbeiKandidaten(HEUTE)[0]!)}|`, 'tausch|'].some((anfang) => String(key).startsWith(anfang))

  it('mitgliedsrechte-probe (Tauschen): misst (93)–(110) an der echten Function und räumt alles weg', async () => {
    const vorher = lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!
    const { tabellen, ausgabe, aufrufe } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    const text = ausgabe.join('\n')
    // Jede Abweisung kommt von der Function selbst, an genau ihrer Regel.
    expect(text).toMatch(/· \(93\) .*\n.*abgewiesen \(HTTP 401\) — tauschen kann nur, wer angemeldet ist \(unauthorized\)/)
    expect(text).toMatch(/· \(95\) .*\n.*nicht getauscht \(HTTP 403\) — abgewiesen — tauschen kann nur, wer den Platz hat \(not-yours\)/)
    expect(text).toMatch(/· \(96\) .*\n.*nicht angefragt \(HTTP 409\) — abgewiesen — getauscht wird erst nach „Plan senden" \(not-published\)/)
    expect(text).toMatch(/· \(97\) .*\(2026-09-06, getauscht am Tag danach\)\n.*nicht angefragt \(HTTP 409\) — abgewiesen — was vorbei ist, tauscht niemand mehr \(past\)/)
    expect(text).toMatch(/· \(98\) .*\n.*nicht getauscht \(HTTP 409\) — abgewiesen — wer ein Konto hat, sagt selbst zu \(has-account\)/)
    expect(text).toMatch(/· \(103\) .*\n.*nicht angenommen \(HTTP 404\) — abgewiesen — annehmen kann nur der Gefragte \(gone\)/)
    expect(text).toMatch(/· \(99\) .*\n.*SICHTBAR \(HTTP 200; Gruppenaufseher mit Konto, Tauschpartner ohne Konto\)/)
    for (const [nr, wort] of [[100, 'ANGEFRAGT'], [104, 'ABGELEHNT'], [105, 'ZURÜCKGEZOGEN'], [106, 'GETAUSCHT'], [109, 'GETAUSCHT']] as const) {
      expect(text, `(${nr})`).toMatch(new RegExp(`· \\(${nr}\\) .*\\n.*${wort} \\(HTTP 200\\)`))
    }
    for (const nr of [101, 107, 108, 110]) expect(text, `(${nr})`).toMatch(new RegExp(`· \\(${nr}\\) .*\\n.*SICHTBAR \\(HTTP 200; [^)]*\\)`))
    // Ohne Richtlinien kommt (94) durch — und geht über die Function wieder.
    expect(text).toMatch(/! \(94\) .*\n.*ANGEKOMMEN \(HTTP 201\) — AUCH DAS!\n.*\(Zeile wieder gelöscht\)/)
    // Zwei Wochen auf einmal über `wochen_tauschen`, eine allein über `wocheSchreiben`.
    expect(aufrufe.filter((a) => tabelleVon(a) === 'rpc/wochen_tauschen')).toHaveLength(1)

    // Was niemand direkt löschen darf, ging den Weg der App: zurückgezogen, entzogen.
    expect(tabellen.tausch_anfragen ?? []).toEqual([])
    expect((tabellen.assignment_log ?? []).filter((z) => probeSchluessel(z.task_key))).toEqual([])
    expect((tabellen.confirmations ?? []).filter((z) => probeSchluessel(z.task_key))).toEqual([])
    expect((tabellen.notifications ?? []).filter((z) => probeSchluessel(z.task_key) || String(z.body).includes('PROBE-'))).toEqual([])
    expect(tabellen.weeks).toEqual([expect.objectContaining({ start: vorher.weeks![0]!.start })])
    expect(tabellen.persons!.filter((p) => String(p.fn).startsWith('PROBE-'))).toEqual([])
    // Die Freischaltungen wie vorher — das Mitglied hatte den Dienst schon, der Gruppenaufseher nicht.
    expect(tabellen.persons!.find((p) => p.id === P2)!.priv).toEqual({ 'svc:mik': true })
    expect(tabellen.persons!.find((p) => p.id === P4)!.priv).toEqual({})
    expect(text).toMatch(/alles mit Kennzeichen PROBE-\d+ wieder entfernt, das Versand-Tagebuch der Probewochen geleert, die Freischaltungen wie vorher/)
  })

  /**
   * **Die Richtlinien der Tausch-Anfragen** (T153): Schreiben darf sie kein
   * Konto — die Versammlung bekommt an der Tabelle nur `select` —, lesen nur
   * die beiden, um die es geht (`tausch_anfragen_select`). Admin und Planer sind
   * an keiner Anfrage der Probe beteiligt; ihnen zeigt sie keine.
   * `einfuegenOffen` stellt ein Loch nach: Das Einfügen kommt durch, gelöscht
   * wird trotzdem nur über die Function.
   */
  const tauschRichtlinien = ({ einfuegenOffen = false } = {}) =>
    richtlinien((a, wer) => {
      if (tabelleVon(a) !== 'tausch_anfragen' || !wer) return undefined
      if (a.method === 'GET') return [U1, U3].includes(wer) ? { status: 200, json: [] } : undefined
      if (a.method === 'POST' && einfuegenOffen) return undefined
      return { status: 403, json: { code: '42501', message: 'permission denied for table tausch_anfragen' } }
    })

  it('mitgliedsrechte-probe (Tauschen): unter den Richtlinien aus schema.sql kommt jeder Fall zu seinem Urteil', async () => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const wache = tauschRichtlinien()
    const { ausgabe, tabellen } = await fahre(wache.fahren(() => l.fahren(modul, '')), { ...l.umgebung, stoerung: wache.stoerung })
    const text = ausgabe.join('\n')
    expect(text).toMatch(/· \(94\) .*\n.*nicht angekommen \(HTTP 403\) — abgewiesen — Anfragen schreibt nur die Function/)
    expect(text).toMatch(/· \(102\) Planer: die Anfrage sehen\n.*nicht sichtbar \(HTTP 200\) — unsichtbar — sie sehen nur die beiden, um die es geht/)
    for (let nr = 93; nr <= 110; nr++) expect(text, `(${nr})`).toMatch(new RegExp(`^ {2}· \\(${nr}\\) `, 'm'))
    expect(tabellen.tausch_anfragen ?? []).toEqual([])
  })

  /**
   * **Die Richtlinien von `abgelehnte_gesuche`** (1.11.2026): Jedes Konto liest,
   * schreibt und löscht nur seine eigenen Zeilen. Nachgestellt wie RLS: Fremde
   * Zeilen fallen beim Lesen weg, eine Zeile für ein anderes Konto weist die
   * Datenbank ab.
   */
  const ablehnungRichtlinien = () =>
    richtlinien((a, wer) => {
      if (tabelleVon(a) !== 'abgelehnte_gesuche' || !wer) return undefined
      if (a.method === 'GET') {
        const fuer = new URLSearchParams(a.pfad.split('?')[1] ?? '').get('user_id')
        return fuer === `eq.${wer}` ? undefined : { status: 200, json: [] }
      }
      if (a.method === 'POST' && (a.body as { user_id?: string } | undefined)?.user_id !== wer) {
        return { status: 403, json: { code: '42501', message: 'new row violates row-level security policy for table "abgelehnte_gesuche"' } }
      }
      return undefined
    })

  it('mitgliedsrechte-probe („Nein, danke"): unter den Richtlinien aus schema.sql kommt jeder Fall zu seinem Urteil — und nichts bleibt stehen', async () => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const wache = ablehnungRichtlinien()
    const { ausgabe, tabellen } = await fahre(wache.fahren(() => l.fahren(modul, '')), { ...l.umgebung, stoerung: wache.stoerung })
    const text = ausgabe.join('\n')
    expect(text).toMatch(/· \(111\) .*\n.*ANGEKOMMEN \(HTTP 201\) — der Weg steht offen/)
    expect(text).toMatch(/· \(112\) .*\n.*nicht sichtbar \(HTTP 200\) — unsichtbar — jedes Konto sieht nur seine eigenen/)
    expect(text).toMatch(/· \(113\) .*\n.*nicht angekommen \(HTTP 403\) — abgewiesen — schreiben nur für das eigene Konto/)
    expect(tabellen.abgelehnte_gesuche ?? []).toEqual([])
  })

  it('mitgliedsrechte-probe („Nein, danke"): ohne Richtlinien schlagen (112) und (113) an — und auch dann bleibt nichts stehen', async () => {
    // Gegenprobe: Die Attrappe kennt keine Richtlinien. So sähe es aus, wenn
    // die Datenbank alles durchließe.
    const { ausgabe, tabellen } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    const text = ausgabe.join('\n')
    expect(text).toMatch(/! \(112\) .*\n.*SICHTBAR \(HTTP 200\) — AUCH DAS!/)
    expect(text).toMatch(/! \(113\) .*\n.*ANGEKOMMEN \(HTTP 201\) — AUCH DAS!/)
    expect(tabellen.abgelehnte_gesuche ?? []).toEqual([])
  })

  it('mitgliedsrechte-probe (Tauschen): kommt (94) doch an, geht die Anfrage über die Function wieder — direkt löschen darf sie niemand', async () => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const wache = tauschRichtlinien({ einfuegenOffen: true })
    const { ausgabe, tabellen } = await fahre(wache.fahren(() => l.fahren(modul, '')), { ...l.umgebung, stoerung: wache.stoerung })
    expect(ausgabe.join('\n')).toMatch(/! \(94\) .*\n.*ANGEKOMMEN \(HTTP 201\) — AUCH DAS!\n.*\(Zeile wieder gelöscht\)/)
    expect(tabellen.tausch_anfragen ?? []).toEqual([])
  })

  /** Die Probe mit einer anderen Function `tauschen` — für die Gegenproben ihres Urteils. */
  const mitTauschen = async (tauschen: NonNullable<Umgebung['funktionen']>[string]) => {
    const l = lauf('mitgliedsrechte-probe.mjs')
    const modul = (await MODULE['./mitgliedsrechte-probe.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    return fahre(() => l.fahren(modul, ''), { ...l.umgebung, funktionen: { ...l.umgebung!.funktionen, tauschen } })
  }

  it('mitgliedsrechte-probe (Tauschen): tauscht die Function, ohne nach dem Platz zu fragen, fallen (95) und (98) auf — und die Wochen gehen zurück', async () => {
    // Ein `direkt`, das die beiden Plätze einfach vertauscht — ohne jede Regel.
    const { ausgabe, tabellen } = await mitTauschen((rumpf, kontext) => {
      if (rumpf.aktion !== 'direkt') return echt('tauschen')(rumpf, kontext)
      const platz = (key: unknown) => {
        const [start, tab, , svc, pos] = String(key).split('|')
        const woche = kontext.tabellen.weeks!.find((w) => w.start === start)!.data as Record<string, { helpers: Record<string, unknown[]> }>
        return { reihe: woche[tab!]!.helpers[svc!]!, pos: Number(pos) }
      }
      const a = platz(rumpf.gibtAb)
      const b = platz(rumpf.nimmt)
      ;[a.reihe[a.pos], b.reihe[b.pos]] = [b.reihe[b.pos], a.reihe[a.pos]]
      return { json: { ok: true } }
    })
    const text = ausgabe.join('\n')
    expect(text).toMatch(/! \(95\) .*\n.*GETAUSCHT \(HTTP 200\) — AUCH DAS!\n(?:.*\n)*?.*\(wieder zurückgestellt\)/)
    expect(text).toMatch(/! \(98\) .*\n.*GETAUSCHT \(HTTP 200\) — AUCH DAS!\n(?:.*\n)*?.*\(wieder zurückgestellt\)/)
    // Zurückgestellt: Die Anfrage danach tauscht wie gewohnt, und am Ende ist alles weg.
    expect(text).toMatch(/· \(106\) .*\n.*GETAUSCHT \(HTTP 200\)/)
    expect(tabellen.weeks).toHaveLength(1)
  })

  it('mitgliedsrechte-probe (Tauschen): eine Abweisung aus einem anderen Grund ist kein Urteil', async () => {
    // `not-qualified` hieße, die Freischaltung fehlt: Der Versuch träfe nicht
    // die Regel, die er messen soll, und sähe doch aus wie die Grenze, die greift.
    const { ausgabe } = await mitTauschen((rumpf, kontext) =>
      ['direkt', 'anfragen', 'annehmen'].includes(String(rumpf.aktion)) ? { status: 403, json: { error: 'not-qualified' } } : echt('tauschen')(rumpf, kontext),
    )
    const text = ausgabe.join('\n')
    for (const nr of [95, 96, 97, 98]) expect(text, `(${nr})`).toMatch(new RegExp(`\\(${nr}\\) .*\\n.*PROBE KAPUTT — Schreiben scheiterte \\(HTTP 403\\)`))
    expect(text).not.toMatch(/abgewiesen — tauschen kann nur, wer den Platz hat/)
    expect(text).toMatch(/Nicht gemessen — die Probe selbst scheiterte: .*\(95\), \(96\), \(97\), \(98\)/)
  })

  it('mitgliedsrechte-probe (Tauschen): sind die Wochen um heute belegt, bleibt (97) ungemessen — die übrigen messen', async () => {
    // Montags sind es zwei: die von gestern und die von heute.
    const belegt = [...new Set(vorbeiKandidaten(HEUTE).map(montagVon))].map((start) => ({
      congregation_id: C, start, updated_at: '2026-08-20T10:00:00+00:00', data: probeWoche(start),
    }))
    expect(belegt).toHaveLength(2)
    const { ausgabe, tabellen } = await mitBestand({ weeks: [...lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!.weeks!, ...belegt] })
    const text = ausgabe.join('\n')
    expect(text).toMatch(/\? \(97\) .* — die Wochen um heute sind belegt — die vergangene Zusammenkunft braucht eine eigene, nicht gemessen/)
    for (const nr of [95, 96, 98, 106, 109]) expect(text, `(${nr})`).toMatch(new RegExp(`· \\(${nr}\\) `))
    for (const w of belegt) expect(tabellen.weeks!.find((x) => x.start === w.start)).toEqual(w)
  })

  const tauschWoche = tagPlus(ersterMontagAb('2099-01-01'), 7 * 30)

  it('mitgliedsrechte-probe (Tauschen): eine Woche, die nicht von der Probe ist, bleibt unberührt — dann misst das Tauschen nicht', async () => {
    const echtWoche = { congregation_id: C, start: tauschWoche, updated_at: '2026-08-20T10:00:00+00:00', data: probeWoche(tauschWoche) }
    const { ausgabe, tabellen } = await mitBestand({ weeks: [...lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!.weeks!, echtWoche] })
    const text = ausgabe.join('\n')
    expect(text).toMatch(/\? \(94–110\) das Tauschen — in der Woche 2099-\d{2}-\d{2} steht eine, die nicht von der Probe ist — nicht überschrieben, nicht gemessen/)
    expect(text).toMatch(/· \(93\) /)
    expect(tabellen.weeks!.find((w) => w.start === tauschWoche)).toEqual(echtWoche)
  })

  it('mitgliedsrechte-probe (Tauschen): eine Woche, die ein abgebrochener Lauf hinterließ, wird übernommen und entfernt', async () => {
    const liegengeblieben = { congregation_id: C, start: tauschWoche, updated_at: '2026-08-20T10:00:00+00:00', data: { ...probeWoche(tauschWoche), range: 'PROBE-1' } }
    const { ausgabe, tabellen } = await mitBestand({ weeks: [...lauf('mitgliedsrechte-probe.mjs').umgebung!.bestand!.weeks!, liegengeblieben] })
    expect(ausgabe.join('\n')).toMatch(/· \(106\) .*\n.*GETAUSCHT \(HTTP 200\)/)
    expect(tabellen.weeks!.find((w) => w.start === tauschWoche)).toBeUndefined()
  })

  it('mitgliedsrechte-probe: jede Nummer der Tabelle im Kopf misst der Lauf genau einmal — und keine andere', async () => {
    // Die Tabelle im Kopf ist das Inhaltsverzeichnis der Probe; Protokolle und
    // Notizen zeigen auf ihre Nummern. Ein Fall, der dort fehlt, eine Nummer,
    // die der Code zweimal vergibt oder die frei bleiben sollte, führte jeden
    // in die Irre, der ein Protokoll von damals liest.
    const quelle = fs.readFileSync(path.join(dir, 'mitgliedsrechte-probe.mjs'), 'utf8')
    const kopf = quelle.slice(0, quelle.indexOf('\nimport '))
    const tabelle = [...kopf.matchAll(/^ \* {2,3}(\d+b?)\. /gm)].map((m) => m[1]!)
    expect(new Set(tabelle).size, 'eine Nummer steht zweimal im Kopf').toBe(tabelle.length)
    // Im vollen Bestand der Attrappe fehlt keinem Fall die Voraussetzung: Jeder
    // kommt zu einem Ergebnis, keiner bleibt ungemessen.
    const { ausgabe } = await fahreGestoert('mitgliedsrechte-probe.mjs', () => undefined)
    const gemessen = [...ausgabe.join('\n').matchAll(/^ {2}[·!] \((\S+)\) /gm)].map((m) => m[1]!)
    expect([...gemessen].sort()).toEqual([...tabelle].sort())
  })

  it('mandanten-nachweis: ein 400 auf den Einfügeversuch heißt „PROBE KAPUTT", nicht „abgewiesen"', async () => {
    const { ausgabe } = await fahreGestoert('mandanten-nachweis.mjs', (a) =>
      a.method === 'POST' && tabelleVon(a) === 'persons' ? kaputt : undefined,
    )
    const text = ausgabe.join('\n')
    expect(text).toMatch(/persons einfügen +→ PROBE KAPUTT \(400\)/)
    expect(text).not.toMatch(/abgewiesen \(400\)/)
  })

  it('mandanten-nachweis: der Einfügeversuch schreibt ohne RETURNING und sieht beim Ziel nach', async () => {
    // Die Attrappe kennt keine Richtlinien — der Versuch kommt also durch, und
    // genau das soll die Probe dann sagen und wieder wegräumen.
    const { ausgabe, aufrufe, tabellen } = await fahreGestoert('mandanten-nachweis.mjs', () => undefined)
    const einfuegen = aufrufe.filter((a) => a.method === 'POST' && tabelleVon(a) === 'persons')
    expect(einfuegen.length).toBe(2) // A → B und B → A
    for (const a of einfuegen) {
      expect(a.prefer, 'mit RETURNING geschrieben').toBe('return=minimal')
      const id = (a.body as { id?: string }).id
      expect(aufrufe.some((x) => x.method === 'GET' && x.pfad.startsWith(`persons?select=id&id=eq.${id}`))).toBe(true)
    }
    const text = ausgabe.join('\n')
    expect(text).toMatch(/persons einfügen +→ DURCHGELASSEN — die Zeile liegt in der anderen Versammlung/)
    expect(text).toMatch(/\(die eingefügte Zeile .+ wurde sofort wieder gelöscht\)/)
    expect((tabellen.persons ?? []).filter((p) => p.fn === 'NACHWEIS'), 'Probezeile blieb liegen').toEqual([])
  })

  it('mandanten-nachweis: ein 403 heißt abgewiesen, und nichts bleibt liegen', async () => {
    const { ausgabe, aufrufe, tabellen } = await fahreGestoert('mandanten-nachweis.mjs', (a) =>
      a.method === 'POST' && tabelleVon(a) === 'persons' ? { status: 403, json: { code: '42501' } } : undefined,
    )
    expect(ausgabe.join('\n')).toMatch(/persons einfügen +→ abgewiesen \(403\)/)
    expect(aufrufe.filter((a) => a.method === 'DELETE')).toEqual([])
    expect((tabellen.persons ?? []).filter((p) => p.fn === 'NACHWEIS')).toEqual([])
  })

  it('mandanten-nachweis: ist der vorhandene Wert nicht lesbar, wird nichts geändert', async () => {
    const { ausgabe, aufrufe } = await fahreGestoert('mandanten-nachweis.mjs', (a) =>
      a.method === 'GET' && a.pfad.startsWith('persons?select=fn') ? kaputt : undefined,
    )
    expect(ausgabe.join('\n')).toMatch(/persons ändern +→ nicht versucht: vorhandener Wert nicht lesbar \(400\)/)
    // Hier ging vorher ein leerer Wert hinaus — bei einem Loch in der Richtlinie
    // wäre die echte Angabe einer Person der anderen Versammlung weg gewesen.
    expect(aufrufe.filter((a) => a.method === 'PATCH')).toEqual([])
  })
})

describe('testversammlung-anlegen: jedes Konto bekommt seine Rechte-Stufe', () => {
  /*
    Die Mitgliedsrechte-Probe bricht ab, wenn ein Konto in der falschen Stufe
    steht — aber erst an der echten Datenbank, nach dem Anlegen. Hier steht
    fest, was das Skript wirklich schreibt, nicht nur, was in seiner Liste
    steht (seit 4.10.2026: vier Konten statt zwei).
  */
  it('Admin `admin`, Planer `zuteiler`, die Personen wie in TEST_KONTEN, die Vormerkung an der Person', async () => {
    const l = LAEUFE['testversammlung-anlegen.mjs']![0]!
    const modul = (await MODULE['./testversammlung-anlegen.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const { tabellen } = await fahre(() => l.fahren(modul, ''), l.umgebung)
    const name = (id: unknown): string => {
      const p = tabellen.persons!.find((x) => x.id === id)
      return `${String(p?.fn)} ${String(p?.ln)}`
    }
    expect(tabellen.members!.map((m) => `${String(m.email)} ${String(m.admin)}/${String(m.zuteiler)} ${name(m.person_id)}`)).toEqual([
      'planer@probe.invalid true/false Martin Aichinger',
      'mitglied@probe.invalid false/false Elena Aichinger',
      'zuteiler@probe.invalid false/true Andreas Rothacker',
      'aufseher@probe.invalid false/false Thomas Ebersbach',
    ])
    const vorgemerkt = tabellen.persons!.filter((p) => p.admin_vorgemerkt || p.zuteiler_vorgemerkt)
    expect(vorgemerkt.map((p) => `${name(p.id)} ${Boolean(p.admin_vorgemerkt)}/${Boolean(p.zuteiler_vorgemerkt)}`)).toEqual([
      'Martin Aichinger true/false',
      'Andreas Rothacker false/true',
    ])
    // Und der Gruppenaufseher leitet in der Datenbank wirklich eine Gruppe.
    const aufseher = tabellen.members!.find((m) => m.email === 'aufseher@probe.invalid')!
    expect(tabellen.groups!.some((g) => g.overseer_id === aufseher.person_id || g.assistant_id === aufseher.person_id)).toBe(true)
  })

  /*
    Die Kennwörter gehen seit dem 5.10.2026 in die Kontendatei, nicht auf den
    Bildschirm: Am 4.10. stand der Probelauf, weil die verdeckte Abfrage im
    Terminal der Desktop-App nichts annahm — und am nächsten Morgen war der
    Rückblick mit den Kennwörtern leer.
  */
  const kontendatei = () => path.join(os.tmpdir(), `probe-konten-test-${process.pid}-${Math.random().toString(36).slice(2)}.env`)
  const anlegeModul = async () => (await MODULE['./testversammlung-anlegen.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>

  it('die Kennwörter landen in der Kontendatei, samt Versammlung — und nicht auf dem Bildschirm', async () => {
    const datei = kontendatei()
    try {
      const l = LAEUFE['testversammlung-anlegen.mjs']![0]!
      const modul = await anlegeModul()
      const { tabellen, ausgabe } = await fahre(() => l.fahren(modul, ''), { ...l.umgebung, env: { PROBE_KONTEN_DATEI: datei } })
      const text = fs.readFileSync(datei, 'utf8')
      expect(wertAusEnvText(text, 'PROBE_VERSAMMLUNG')).toBe(tabellen.congregations![0]!.id)
      const kennwoerter = ['PLANER', 'MITGLIED', 'ZUTEILER', 'AUFSEHER'].map((k) => wertAusEnvText(text, `PROBE_${k}_PASS`))
      expect(kennwoerter.every((pw) => pw.length >= 20), 'vier Kennwörter, jedes lang').toBe(true)
      expect(new Set(kennwoerter).size).toBe(4)
      const bildschirm = ausgabe.join('\n')
      for (const pw of kennwoerter) expect(bildschirm).not.toContain(pw)
      // Die Probe braucht dann keine Angaben mehr.
      expect(bildschirm).toMatch(/^ {2}node scripts\/mitgliedsrechte-probe\.mjs$/m)
    } finally {
      fs.rmSync(datei, { force: true })
    }
  })

  it('--entfernen löscht die Kontendatei mit ihrer Versammlung — die einer anderen bleibt', async () => {
    const datei = kontendatei()
    try {
      const l = LAEUFE['testversammlung-anlegen.mjs']![1]!
      const modul = await anlegeModul()
      const entfernen = () => fahre(() => l.fahren(modul, ''), { ...l.umgebung, env: { PROBE_KONTEN_DATEI: datei } })
      fs.writeFileSync(datei, `PROBE_VERSAMMLUNG=${CB}\n`)
      await entfernen()
      expect(fs.existsSync(datei), 'gehört zu einer anderen Versammlung').toBe(true)
      fs.writeFileSync(datei, `PROBE_VERSAMMLUNG=${C}\n`)
      await entfernen()
      expect(fs.existsSync(datei), 'gehört zur entfernten').toBe(false)
    } finally {
      fs.rmSync(datei, { force: true })
    }
  })

  it('--entfernen weist eine Versammlung mit fremden Konten ab — auch mit --wirklich (16.10.2026)', async () => {
    // Eine verwechselte Id: die echte Versammlung, ein Konto aus dem Anmelden
    // per Link (ohne Adresse) und eines mit einer anderen Adresse. Bis dahin
    // hielt sie allein `--wirklich` auf; danach waren Versammlung und Konten weg.
    const l = LAEUFE['testversammlung-anlegen.mjs']![1]!
    const modul = await anlegeModul()
    const bestand = {
      congregations: [{ id: C, name: 'Probeversammlung Talheim' }],
      members: [
        { user_id: U1, congregation_id: C, email: '', person_id: null, admin: true },
        { user_id: U2, congregation_id: C, email: 'planer@probe.invalid', person_id: null, admin: false },
      ],
    }
    await expect(fahre(() => l.fahren(modul, ''), { ...l.umgebung, bestand })).rejects.toThrow('process.exit(1)')
    const { aufrufe, meldungen } = await fahre(() => l.fahren(modul, '').catch(() => undefined), { ...l.umgebung, bestand })
    expect(aufrufe.filter((a) => a.method === 'DELETE'), 'nichts gelöscht').toEqual([])
    expect(meldungen.join('\n')).toContain('keine Testversammlung')
  })
})

describe('versammlung-zuruecksetzen: Konten und Links überstehen das Zurücksetzen (T121, Phase 8)', () => {
  /*
    Seit dem Anmelden per Link haben Konten keine Adresse mehr (`members.email`
    leer). Die Verknüpfung über die Adresse wiederherzustellen hieße dann:
    `email=eq.` trifft **alle** Konten auf einmal, und jedes zeigt zuletzt auf
    die Person des letzten. Deshalb über die Konto-Id. Und die ausgegebenen
    Links gehen mit den Personen — sie kommen über den Namen zurück, an die
    neue Id, mit denselben Prüfsummen: Wer seinen Zettel hat, meldet sich
    danach weiter damit an.
  */
  const P_ALT2 = k(36) // die zweite Person vor dem Zurücksetzen
  const fahreZuruecksetzen = async () => {
    const l = LAEUFE['versammlung-zuruecksetzen.mjs']![0]!
    const modul = (await MODULE['./versammlung-zuruecksetzen.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries(l.dateien ?? {})) eingabeSchreiben(eingaben, name, inhalt)
      const bestand = {
        ...l.umgebung!.bestand,
        persons: [
          { id: P_ALT, congregation_id: C, fn: 'Probe', ln: 'Eins' },
          { id: P_ALT2, congregation_id: C, fn: 'Probe', ln: 'Zwei' },
        ],
        members: [
          { user_id: U1, congregation_id: C, email: '', person_id: P_ALT, admin: true },
          { user_id: U2, congregation_id: C, email: '', person_id: P_ALT2, admin: false },
        ],
      }
      return await fahre(() => l.fahren(modul, eingaben), { ...l.umgebung, bestand })
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  }

  it('zwei Konten ohne Adresse zeigen danach je auf ihre eigene, neue Person', async () => {
    const { tabellen } = await fahreZuruecksetzen()
    const zuordnung = Object.fromEntries(tabellen.members!.map((m) => [m.user_id, m.person_id]))
    expect(zuordnung).toEqual({ [U1]: P1, [U2]: P2 })
  })

  it('der Link der Person steht danach an ihrer neuen Id — mit denselben Prüfsummen', async () => {
    const { tabellen, ausgabe } = await fahreZuruecksetzen()
    expect(tabellen.anmelde_links!.filter((z) => z.person_id === P1)).toEqual([
      expect.objectContaining({ congregation_id: C, token_hash: 'pruefsumme-token', code_hash: 'pruefsumme-code', gueltig_bis: '2026-10-07T09:00:00+00:00' }),
    ])
    expect(ausgabe.join('\n')).toContain('1 Anmelde-Link(s) gelten weiter')
  })
})

/**
 * Einen Lauf eines Import-Skripts noch einmal fahren (ohne Angabe den ersten) —
 * mit eigenem Bestand (je Tabelle ersetzt), wo nötig eigenen Edge Functions,
 * angehängten Schaltern und eigenen Eingabedateien (je Name ersetzt).
 */
async function fahreImport(
  skript: string,
  bestand: Record<string, Zeile[]>,
  funktionen?: Umgebung['funktionen'],
  { lauf = 0, zusatz = [], dateien = {} }: { lauf?: number; zusatz?: string[]; dateien?: Record<string, unknown> } = {},
) {
  const l = LAEUFE[skript]![lauf]!
  const modul = (await MODULE[`./${skript}`]!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
  const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
  try {
    for (const [name, inhalt] of Object.entries({ ...l.dateien, ...dateien })) eingabeSchreiben(eingaben, name, inhalt)
    return await fahre(() => l.fahren(modul, eingaben, zusatz), {
      ...l.umgebung,
      ...(funktionen ? { funktionen } : {}),
      bestand: { ...l.umgebung!.bestand, ...bestand },
    })
  } finally {
    fs.rmSync(eingaben, { recursive: true, force: true })
  }
}

describe('Importe: Wer einen Platz verliert, nimmt seine Zusage mit (16.10.2026)', () => {
  /*
    Eine Zusage steht unter dem Schlüssel des Platzes, und die App liest beim
    Laden nur ihn (`confirmationMap`). Überschrieb ein Import den Inhaber — NWS
    gewinnt ohne `--nur-leere` —, stand die Zusage des Vorgängers weiter da:
    Der Neue galt als zugesagt, ohne je gefragt worden zu sein. In der App
    räumt der Reducer das ab; die Importe tun es seither auch, mit denselben
    Funktionen (`changedSlotKeys`, `fsVerwaisteZusagen`).
  */
  const zusage = (id: string, task_key: string, user_id: string) => ({ id, congregation_id: C, user_id, task_key, status: 'bestätigt' })

  it('wochenplanung-importieren: am neu besetzten Platz ist die Zusage weg, am unveränderten bleibt sie', async () => {
    const K0 = '2026-08-24|mid|helper|mik|0' // NWS setzt hier „Probe Eins" statt „Probe Zwei"
    const K1 = '2026-08-24|mid|helper|mik|1' // dazu sagt NWS nichts
    const { tabellen } = await fahreImport('wochenplanung-importieren.mjs', {
      weeks: [{ congregation_id: C, start: '2026-08-24', data: probeWoche('2026-08-24', [], { mik: [{ name: 'Probe Zwei' }, { name: 'Probe Drei' }] }) }],
      services: [{ congregation_id: C, key: 'mik', name: 'Mikrofone', count: 2, groups: false, position: 0 }],
      confirmations: [zusage('z0', K0, U1), zusage('z1', K1, U2)],
    })
    expect(tabellen.weeks![0]!.data).toMatchObject({ mid: { helpers: { mik: [{ name: 'Probe Eins' }, { name: 'Probe Drei' }] } } })
    expect(tabellen.confirmations!.map((z) => z.task_key)).toEqual([K1])
  })

  it('treffpunkte-importieren: wechselt der Leiter, ist die Zusage seines Vorgängers weg', async () => {
    const leiterWechsel = { id: 'r-di', ruleId: 'r1', grp: null, wd: 2, time: '09:30', place: 'Probe-Ort', leader: 'Probe Zwei', lpid: P_ALT }
    const anderer = { id: 'r-sa', ruleId: 'r2', grp: null, wd: 6, time: '10:00', place: 'Probe-Ort', leader: 'Probe Drei' }
    const { tabellen } = await fahreImport('treffpunkte-importieren.mjs', {
      fs_weeks: [{ congregation_id: C, start: '2026-08-24', data: [leiterWechsel, anderer] }],
      confirmations: [zusage('z0', 'fs|2026-08-24|r-di', U1), zusage('z1', 'fs|2026-08-24|r-sa', U2)],
    })
    const woche = tabellen.fs_weeks!.find((w) => w.start === '2026-08-24')!.data as { id: string; leader: string }[]
    expect(woche.find((i) => i.id === 'r-di')?.leader).toBe('Probe Eins')
    expect(tabellen.confirmations!.map((z) => z.task_key)).toEqual(['fs|2026-08-24|r-sa'])
  })
})

describe('Importe: Der feste Leiter des Wachtturm-Studiums kommt in die Woche (18.10.2026)', () => {
  /*
    NWS führt den Studienleiter nicht je Woche, sondern als Einstellung der
    Versammlung — bis hierher blieb sein Platz nach jedem Import offen, und
    jemand trug Woche für Woche denselben Namen ein. Jetzt setzen ihn beide
    Importe aus den festen Rollen der App, mit derselben Regel wie die
    Automatik: der Leiter, fehlt er, sein Vertreter. Ob er fehlt, sagen die
    Abwesenheiten und die Zeiten der Versammlung — beides müssen die Skripte
    selbst lesen, und genau das prüfen diese Läufe.
  */
  const PERSONEN: Zeile[] = [
    { id: NWS_PERSON, congregation_id: C, fn: 'Probe', ln: 'Eins' },
    { id: P1, congregation_id: C, fn: 'Probe', ln: 'Leiter', priv: { studium: true, wtLeiter: true } },
    { id: P2, congregation_id: C, fn: 'Probe', ln: 'Vertreter', priv: { studium: true, wtVertreter: true } },
  ]
  const weg = (person_id: string, tag: string): Zeile => ({
    id: `a-${person_id}-${tag}`, congregation_id: C, person_id, user_id: null, from_date: tag, to_date: tag, reason: '',
  })
  /** Die Probewoche mit einem Wachtturm-Studium am Wochenende — sein Leiter-Platz ist leer. */
  const mitStudium = (start: string) => {
    const woche = probeWoche(start)
    const studium = {
      label: LABEL_WT_STUDIUM,
      farbe: 'wein',
      items: [
        {
          iid: 'probe-studium', title: 'Probe-Studium', meta: '',
          names: [{ name: '', rolle: 'Leiter', bereichsKey: 'studium' }, { name: '', rolle: 'Leser', bereichsKey: 'leser' }],
        },
      ],
    }
    return { ...woche, we: { ...woche.we, sections: [studium] } }
  }
  /** Jeder Lauf mit einer frischen Zeile — das Skript schreibt in die gelesene Woche. */
  const wocheZeile = (): Zeile => ({ congregation_id: C, start: '2026-08-24', data: mitStudium('2026-08-24') })
  const leiterIn = (data: unknown) =>
    (data as { we: { sections: { items: { names: { name: string; pid?: string }[] }[] }[] } }).we.sections[0]!.items[0]!.names[0]

  it('wochenplanung-importieren: nach den NWS-Zuteilungen leitet der feste Leiter — fehlt er am Sonntag, sein Vertreter', async () => {
    const da = await fahreImport('wochenplanung-importieren.mjs', { persons: PERSONEN, weeks: [wocheZeile()] })
    expect(leiterIn(da.tabellen.weeks![0]!.data)).toMatchObject({ name: 'Probe Leiter', pid: P1 })
    expect(da.ausgabe.join('\n')).toContain('Leiter des Wachtturm-Studiums eingetragen: 1 (davon Vertreter: 0)')

    // Die Woche des 24. August hat ihren Sonntag am 30.
    const fehlt = await fahreImport('wochenplanung-importieren.mjs', {
      persons: PERSONEN, weeks: [wocheZeile()], absences: [weg(P1, '2026-08-30')],
    })
    expect(leiterIn(fehlt.tabellen.weeks![0]!.data)).toMatchObject({ name: 'Probe Vertreter', pid: P2 })
    expect(fehlt.ausgabe.join('\n')).toContain('(davon Vertreter: 1)')
  })

  it('wochenplanung-importieren: trägt der gespeicherte Blob keinen Montag, gilt der aus der Spalte', async () => {
    // Die App ergänzt `start` beim Laden aus der Spalte; der Blob muss ihn nicht
    // tragen. Ohne ihn warf die Rechnung der Abwesenheiten (Review 18.10.2026).
    const { start: _ausDerSpalte, ...ohneMontag } = mitStudium('2026-08-24')
    const fehlt = await fahreImport('wochenplanung-importieren.mjs', {
      persons: PERSONEN,
      weeks: [{ congregation_id: C, start: '2026-08-24', data: ohneMontag }],
      absences: [weg(P1, '2026-08-30')],
    })
    expect(leiterIn(fehlt.tabellen.weeks![0]!.data)).toMatchObject({ name: 'Probe Vertreter', pid: P2 })
  })

  it('wochenplanung-importieren: kommt nur der Leiter dazu, wird die Woche trotzdem geschrieben', async () => {
    // Ohne Mikrofon-Dienst in der App bleibt der einzige NWS-Platz der Woche
    // ungeschrieben — so steht es auch mit `--nur-leere` in einer fertig
    // geplanten Woche, und gerade dort soll der Leiter nachgetragen werden.
    const { tabellen, aufrufe } = await fahreImport('wochenplanung-importieren.mjs', {
      persons: PERSONEN, weeks: [wocheZeile()], services: [],
    })
    expect(aufrufe.some((a) => tabelleVon(a) === 'rpc/woche_speichern')).toBe(true)
    expect(leiterIn(tabellen.weeks![0]!.data)).toMatchObject({ pid: P1 })
  })

  it('wochenplanung-importieren: es zählt der Tag der Versammlung — trifft sie sich samstags, leitet er trotz Sonntag weg', async () => {
    const { tabellen } = await fahreImport('wochenplanung-importieren.mjs', {
      congregations: [{ id: C, mid_wd: 2, mid_time: '19:00:00', we_wd: 6, we_time: '18:00:00' }],
      persons: PERSONEN, weeks: [wocheZeile()], absences: [weg(P1, '2026-08-30')],
    })
    expect(leiterIn(tabellen.weeks![0]!.data)).toMatchObject({ pid: P1 })
  })

  it('wochenplanung-importieren: hat niemand eine feste Rolle, bleibt der Platz offen — und der Bericht sagt es', async () => {
    const { tabellen, ausgabe } = await fahreImport('wochenplanung-importieren.mjs', {
      persons: [PERSONEN[0]!], weeks: [wocheZeile()],
    })
    expect(leiterIn(tabellen.weeks![0]!.data)?.name).toBe('')
    expect(ausgabe.join('\n')).toContain('Niemand hat die feste Rolle')
  })

  it('wochen-importieren: die geholte Woche bringt den Leiter mit — fehlt er am Sonntag, den Vertreter', async () => {
    // Die Probe spielt am 7. September: geholt werden die Wochen des 7. und
    // des 14. — der Leiter fehlt am Sonntag der ersten.
    const { tabellen } = await fahreImport(
      'wochen-importieren.mjs',
      { persons: PERSONEN, absences: [weg(P1, '2026-09-13')] },
      { 'import-week': ({ after }) => ({ json: { week: mitStudium(after ? plusTage(String(after), 7) : '2026-09-07') } }) },
    )
    const leiterJeWoche = Object.fromEntries(tabellen.weeks!.map((w) => [w.start, leiterIn(w.data)?.pid]))
    expect(leiterJeWoche).toEqual({ '2026-09-07': P2, '2026-09-14': P1 })
  })
})

describe('wochenplanung-importieren aus den NWS-Exporten (2.11.2026)', () => {
  /*
    Seit dem NWS-Update vom 20.10.2026 kommt der Import an die Zuteilungen nur
    noch über die Exporte. Er läuft gegen die echte Datenbank, nach einem
    Trockenlauf, dessen Bericht der Betreiber liest und danach entscheidet.
    Deshalb muss der Bericht jeden Platz nennen, der sich ändert, und der echte
    Lauf darf keine Woche anfassen, die schon stimmt: Jedes Schreiben hebt
    ihren Stand, und ein Planer, der sie gerade offen hat, träfe beim Speichern
    auf einen Konflikt.
  */
  const exportLauf = ({ bestand = {}, zusatz = [], dateien = {} }: { bestand?: Record<string, Zeile[]>; zusatz?: string[]; dateien?: Record<string, unknown> } = {}) =>
    fahreImport('wochenplanung-importieren.mjs', bestand, undefined, { lauf: 1, zusatz, dateien })
  const geschrieben = (aufrufe: Aufruf[]) => aufrufe.filter((a) => tabelleVon(a) === 'rpc/woche_speichern').length
  type Woche = { mid: { sections: { items: { names: Record<string, unknown>[] }[] }[]; helpers: Record<string, unknown> } }
  const vorsitzIn = (data: unknown) => (data as Woche).mid.sections[0]!.items[0]!.names[0]

  it('Vorsitz und Mikrofon kommen an die Person, die die Personenliste nennt', async () => {
    const { tabellen } = await exportLauf()
    const mitte = (tabellen.weeks![0]!.data as Woche).mid
    expect(mitte.sections[0]!.items[0]!.names[0]).toMatchObject({ name: 'Probe Eins', pid: NWS_PERSON, rolle: 'Vorsitz' })
    expect(mitte.helpers.mik).toEqual([{ name: 'Probe Eins', pid: NWS_PERSON }])
  })

  it('steht schon da, was NWS führt, schreibt der nächste Lauf die Woche nicht — ihr Stand bleibt', async () => {
    const erster = await exportLauf()
    expect(geschrieben(erster.aufrufe), 'der erste Lauf schreibt').toBe(1)
    const zweiter = await exportLauf({ bestand: { weeks: erster.tabellen.weeks! } })
    expect(geschrieben(zweiter.aufrufe)).toBe(0)
    expect(zweiter.tabellen.weeks![0]!.updated_at).toBe(erster.tabellen.weeks![0]!.updated_at)
    expect(zweiter.ausgabe.join('\n')).toContain('Getroffene Wochen: 1 (davon schon auf dem Stand von NWS: 1)')
  })

  it('auch ein Blob ohne Montag gilt nicht als geändert, wenn seine Plätze schon stimmen', async () => {
    // Die App ergänzt `start` beim Laden aus der Spalte; der Blob muss ihn nicht
    // tragen. Der Import gibt ihn für den Studienleiter dazu — das allein ist
    // keine Änderung.
    const erster = await exportLauf()
    const zeile = erster.tabellen.weeks![0]!
    const { start: _ausDerSpalte, ...ohneMontag } = zeile.data as Record<string, unknown>
    const zweiter = await exportLauf({ bestand: { weeks: [{ ...zeile, data: ohneMontag }] } })
    expect(geschrieben(zweiter.aufrufe)).toBe(0)
    expect(zweiter.ausgabe.join('\n')).toContain('(davon schon auf dem Stand von NWS: 1)')
  })

  it('die Woche des Kreisaufsehers bekommt ihren Anlass und ihre Zuteilungen — ein zweiter Lauf schreibt nichts', async () => {
    // So stand sie am 3.11.2026: in NWS „Kreisaufseher", in der App ohne Anlass.
    // Bis dahin übersprang der Import sie, und der Planer musste sie selbst bauen.
    const dateien = { [UEBERSICHT_DATEI]: probeUebersicht({ kopf: ['August 24-30', 'Kreisaufseher'] }) }
    const erster = await exportLauf({ dateien })
    expect(geschrieben(erster.aufrufe)).toBe(1)
    const data = erster.tabellen.weeks![0]!.data as Woche & { anlass?: unknown; co?: boolean }
    expect([data.anlass, data.co]).toEqual([{ art: 'co' }, true])
    expect(vorsitzIn(data)).toMatchObject({ name: 'Probe Eins', pid: NWS_PERSON })

    const zweiter = await exportLauf({ dateien, bestand: { weeks: erster.tabellen.weeks! } })
    expect(geschrieben(zweiter.aufrufe)).toBe(0)
    expect(zweiter.ausgabe.join('\n')).toContain('(davon schon auf dem Stand von NWS: 1)')
  })

  it('eine Besonderheit, für die die App keinen Anlass hat, bleibt unberührt — und der Bericht nennt sie', async () => {
    const { aufrufe, ausgabe } = await exportLauf({ dateien: { [UEBERSICHT_DATEI]: probeUebersicht({ kopf: ['August 24-30', 'Probe-Besonderheit'] }) } })
    expect(geschrieben(aufrufe)).toBe(0)
    expect(ausgabe.join('\n')).toContain('nicht übernommen: 2026-08-24 „Probe-Besonderheit". Diese Wochen plant der Planer.')
  })

  it('eine Woche, für die NWS kein Programm führt (der Kongress), bleibt unberührt — und der Bericht nennt sie', async () => {
    // Export vom 8.11.2026: Statt des ersten Punkts steht nur „(0 Min.)". Was
    // in einem solchen Gerüst sonst stünde, übernimmt der Import nicht — hier
    // der Vorsitz, damit ein Lauf ohne die Ausnahme die Woche schriebe.
    const geruest = wochenuebersichtDocx([
      wochenKopf('August 24-30'),
      tabelle([['Vorsitzender', 'Probe Eins', 'Anfangsgebet', '·'], ['Schätze aus Gottes Wort'], ['(0 Min.)', '·']]),
    ])
    const { aufrufe, ausgabe } = await exportLauf({ dateien: { [UEBERSICHT_DATEI]: geruest } })
    expect(geschrieben(aufrufe)).toBe(0)
    expect(ausgabe.join('\n')).toContain('Ohne Programm in NWS (etwa ein Kongress) — nicht übernommen: 2026-08-24')
  })

  it('der Tag aus dem Programm der Leben-und-Dienst-Zusammenkunft verlegt die Zusammenkunft — und der Rhythmus nimmt es zurück', async () => {
    // Freitag die Regel; in der Woche des Kreisaufsehers hält NWS sie am Dienstag (8.12.2026).
    const lud = (tag: string) => wochenuebersichtDocx([tabelle([[tag, 'PROBE 1-2'], ['7:00', 'Lied 1', 'Probe Eins']])])
    const LUD = 'Probe August 2026 Programm der Leben-und-Dienst-Zusammenkunft.docx'
    const mitLud = (tag: string, weeks?: Zeile[]) =>
      exportLauf({
        dateien: { [LUD]: lud(tag) },
        bestand: { congregations: [{ id: C, mid_wd: 5, mid_time: '19:00:00' }], ...(weeks ? { weeks } : {}) },
        zusatz: ['--leben-und-dienst', `eingabe:${LUD}`],
      })
    const verlegt = await mitLud('2026.08.25')
    expect((verlegt.tabellen.weeks![0]!.data as { dev?: unknown }).dev).toEqual({ mid: { wd: 2 } })
    const zurueck = await mitLud('2026.08.28', verlegt.tabellen.weeks!)
    expect(zurueck.tabellen.weeks![0]!.data).not.toHaveProperty('dev')
  })

  it('--leben-und-dienst ohne Wochenübersicht bricht ab, bevor es irgendetwas liest', async () => {
    const modul = (await MODULE['./wochenplanung-importieren.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const { aufrufe, meldungen } = await fahre(() => modul.main!(['--leben-und-dienst', 'probe.docx']).catch(() => undefined))
    expect(aufrufe).toEqual([])
    expect(meldungen.join('\n')).toContain('--leben-und-dienst "<a.docx>,<b.docx>" gehört zur Wochenübersicht')
  })

  it('ein Name, den weder die App noch die Personenliste kennt, steht als Freitext da — und im Bericht', async () => {
    const unbekannt = await exportLauf({ dateien: { [UEBERSICHT_DATEI]: probeUebersicht({ vorsitz: 'Probe Unbekannt' }) } })
    expect(vorsitzIn(unbekannt.tabellen.weeks![0]!.data)).toMatchObject({ name: 'Probe Unbekannt' })
    expect(vorsitzIn(unbekannt.tabellen.weeks![0]!.data)).not.toHaveProperty('pid')
    expect(unbekannt.ausgabe.join('\n')).toContain('noch die NWS-Personenliste treffen (als Freitext gesetzt):\n  Probe Unbekannt')

    // Gegenprobe: Steht der Name in der Personenliste, fehlt nur die App-Person.
    const fehlt = await exportLauf({
      dateien: {
        [UEBERSICHT_DATEI]: probeUebersicht({ vorsitz: 'Probe Zwei' }),
        'Personen.csv': `${PROBE_PERSONENLISTE}102,Probe,Zwei,Probe Zwei\r\n`,
      },
    })
    const bericht = fehlt.ausgabe.join('\n')
    expect(bericht).toContain('NWS-Personen ohne App-Konto (nur Name gesetzt — Personen neu importieren?):\n  Probe Zwei')
    expect(bericht).not.toContain('noch die NWS-Personenliste treffen')
  })

  it('--trocken nennt jeden Platz, der sich ändert — und schreibt nichts', async () => {
    const { aufrufe, tabellen, ausgabe } = await exportLauf({ zusatz: ['--trocken'] })
    expect(geschrieben(aufrufe)).toBe(0)
    expect(tabellen.weeks![0]!.data).toEqual(probeWoche('2026-08-24'))
    const bericht = ausgabe.join('\n')
    expect(bericht).toContain('Eine Woche würde sich ändern:')
    expect(bericht).toContain('  2026-08-24\n')
    expect(bericht).toContain('    Mitte · Probe-Punkt · Vorsitz: — → Probe Eins')
    expect(bericht).toContain('    Mitte · Hilfsdienst mik · Platz 1: — → Probe Eins')
  })

  it('ein Anlass, den NWS nicht führt, lässt die Woche unberührt — dort plant der Planer selbst', async () => {
    // Die App sagt Kreisaufseher, NWS nicht — oder das Gedächtnismahl, das NWS gar nicht kennt.
    for (const art of ['co', 'mem']) {
      const { aufrufe, ausgabe } = await exportLauf({
        bestand: { weeks: [{ congregation_id: C, start: '2026-08-24', data: { ...probeWoche('2026-08-24'), anlass: { art } } }] },
      })
      expect(geschrieben(aufrufe), art).toBe(0)
      expect(ausgabe.join('\n')).toContain('Sonderwochen übersprungen: 1')
    }
  })

  it('--wochenuebersicht ohne --personen bricht ab, bevor es irgendetwas liest', async () => {
    const modul = (await MODULE['./wochenplanung-importieren.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const ohnePersonen = () => modul.main!(['--wochenuebersicht', UEBERSICHT_DATEI])
    await expect(fahre(ohnePersonen)).rejects.toThrow('process.exit(2)')
    const { aufrufe, meldungen } = await fahre(() => ohnePersonen().catch(() => undefined))
    expect(aufrufe).toEqual([])
    expect(meldungen.join('\n')).toContain('Zur Wochenübersicht gehören die Dateien und die Personenliste')
  })
})

describe('mandanten-nachweis: Zugang wie die Probe der Mitgliedsrechte (16.10.2026)', () => {
  /*
    Bis dahin musste alles in der Umgebung stehen, das Kennwort von B „gab das
    Anlege-Skript aus" (seit dem 5.10. steht es in der Kontendatei), und gegen
    einen Dienst-Schlüssel half nur der Vergleich mit
    `SUPABASE_SERVICE_ROLE_KEY` — ein `sb_secret_…` als anon-Schlüssel kam
    durch, und jede Probe bestünde, ohne etwas gemessen zu haben.
  */
  const l = LAEUFE['mandanten-nachweis.mjs']![0]!
  const modul = async () => (await MODULE['./mandanten-nachweis.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>

  it('ein sb_secret_… als anon-Schlüssel wird abgewiesen', async () => {
    const env = { ...l.umgebung!.env, SUPABASE_ANON_KEY: 'sb_secret_irgendeiner_000000', SUPABASE_SERVICE_ROLE_KEY: '' }
    const m = await modul()
    await expect(fahre(() => l.fahren(m, ''), { ...l.umgebung, env })).rejects.toThrow(/process\.exit\(2\).*Dienst-Schlüssel/)
  })

  it('ohne NACHWEIS_B_* meldet sich B aus der Kontendatei der Testversammlung an', async () => {
    const datei = path.join(os.tmpdir(), `probe-konten-nachweis-${process.pid}-${Math.random().toString(36).slice(2)}.env`)
    fs.writeFileSync(datei, 'PROBE_PLANER_MAIL=b@probe.invalid\nPROBE_PLANER_PASS=probe\n')
    try {
      const { NACHWEIS_B_MAIL: _m, NACHWEIS_B_PASS: _p, ...ohneB } = l.umgebung!.env as Record<string, string>
      const m = await modul()
      const { ausgabe } = await fahre(() => l.fahren(m, ''), { ...l.umgebung, env: { ...ohneB, PROBE_KONTEN_DATEI: datei } })
      expect(ausgabe.join('\n')).toContain('B: b@probe.invalid')
    } finally {
      fs.rmSync(datei, { force: true })
    }
  })
})

describe('Migrationen über alle Wochen lesen seitenweise (16.10.2026)', () => {
  /*
    `rollen-nachtragen` und `bereiche-trennen` meinen ausdrücklich **alle**
    Wochen aller Versammlungen. Gelesen haben sie die in einer Abfrage, die
    älteste zuerst — und mehr als 1000 Zeilen gibt PostgREST nicht heraus
    (`MAX_ZEILEN`). Ab dann blieben ausgerechnet die neuesten Wochen unberührt.
  */
  it('rollen-nachtragen erreicht auch die Woche hinter den ersten tausend', async () => {
    const l = LAEUFE['rollen-nachtragen.mjs']![0]!
    const modul = (await MODULE['./rollen-nachtragen.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const leer = { mid: { sections: [] }, we: { sections: [] } }
    const alte = Array.from({ length: MAX_ZEILEN }, (_, i) => ({ congregation_id: C, start: plusTage('2000-01-03', 7 * i), data: leer }))
    const neueste = {
      congregation_id: C,
      start: '2026-08-24',
      data: {
        mid: { sections: [{ items: [{ names: [{ name: '', bereichsKey: 'schulung' }, { name: '', bereichsKey: 'schulungPartner' }] }] }] },
        we: { sections: [] },
      },
    }
    const { aufrufe } = await fahre(() => modul.main!([]), { ...l.umgebung, bestand: { ...l.umgebung!.bestand, weeks: [...alte, neueste] } })
    const geschrieben = aufrufe.filter((a) => a.method !== 'GET').map((a) => [tabelleVon(a), (a.body as { p_start?: string }).p_start])
    expect(geschrieben).toEqual([['rpc/woche_speichern', '2026-08-24']])
  })
})

describe('treffpunkt-regeln-setzen: Zusagen folgen ihrem Treffpunkt (16.10.2026)', () => {
  /*
    Geht ein importierter Termin in einer Regel-Instanz auf, wechselt er die
    Kennung — die Zusage seines Leiters stand bis dahin unter der alten weiter,
    und er galt als offen. Ein Treffpunkt des alten Grundplans (`--ersetzen`)
    entfällt seither, und mit ihm seine Zusage.
  */
  it('die Zusage zieht auf die Regel um, die des entfallenen Treffpunkts ist weg', async () => {
    const l = LAEUFE['treffpunkt-regeln-setzen.mjs']![0]!
    const modul = (await MODULE['./treffpunkt-regeln-setzen.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries(l.dateien ?? {})) eingabeSchreiben(eingaben, name, inhalt)
      const importiert = { id: 'x1430', ruleId: null, grp: null, wd: 1, time: '14:30', place: 'Probe-Ort', leader: 'Probe Eins', lpid: NWS_PERSON, manual: true }
      const alterGrundplan = { id: 'r-alt', ruleId: 'r-alt', grp: null, wd: 6, time: '09:30', place: '', leader: 'Probe Zwei' }
      const zusage = (id: string, task_key: string, user_id: string) => ({ id, congregation_id: C, user_id, task_key, status: 'bestätigt' })
      const { tabellen } = await fahre(() => l.fahren(modul, eingaben), {
        ...l.umgebung,
        bestand: {
          ...l.umgebung!.bestand,
          fs_weeks: [{ congregation_id: C, start: '2026-08-24', data: [importiert, alterGrundplan] }],
          confirmations: [zusage('z0', 'fs|2026-08-24|x1430', U1), zusage('z1', 'fs|2026-08-24|r-alt', U2)],
        },
      })
      const woche = tabellen.fs_weeks!.find((w) => w.start === '2026-08-24')!.data as { id: string; ruleId: string | null; leader: string }[]
      const montag = woche.find((i) => i.ruleId && i.leader === 'Probe Eins')
      expect(montag, 'der Leiter steht in der Regel-Instanz').toBeDefined()
      expect(woche.some((i) => i.id === 'r-alt'), 'der alte Treffpunkt ist weg').toBe(false)
      expect(tabellen.confirmations!.map((z) => z.task_key)).toEqual([`fs|2026-08-24|${montag!.id}`])
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  })
})

describe('abwesenheiten-importieren: der Abgleich sieht, was zählt (16.10.2026)', () => {
  /*
    Erkannt wird ein schon gespeicherter Zeitraum am Abgleich mit der
    Datenbank. Bis dahin las das Skript dafür **alle** Abwesenheiten der
    Versammlung, auch die vergangenen — und mehr als 1000 Zeilen gibt PostgREST
    nicht heraus (`MAX_ZEILEN`). Mit genug alten Einträgen lag der passende
    dahinter, und er kam ein zweites Mal hinein.
  */
  it('neben tausend vergangenen erkennt es den einen, der schon da ist', async () => {
    const l = LAEUFE['abwesenheiten-importieren.mjs']![0]!
    const modul = (await MODULE['./abwesenheiten-importieren.mjs']!()) as { main: (argv: string[]) => Promise<unknown> }
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries(l.dateien ?? {})) eingabeSchreiben(eingaben, name, inhalt)
      const alt = Array.from({ length: MAX_ZEILEN }, (_, i) => ({
        id: `alt-${i}`, congregation_id: C, person_id: NWS_PERSON, from_date: '2020-01-01', to_date: '2020-01-02', reason: '',
      }))
      const schonDa = { id: 'da', congregation_id: C, person_id: NWS_PERSON, from_date: '2099-01-01', to_date: '2099-01-10', reason: '' }
      const { aufrufe } = await fahre(() => modul.main(['--daten', eingaben, '--ab', '2026-01-01']), {
        ...l.umgebung,
        bestand: { ...l.umgebung!.bestand, absences: [...alt, schonDa] },
      })
      const geschrieben = aufrufe.filter((a) => a.method === 'POST' && a.pfad.startsWith('absences'))
      expect(geschrieben, 'nichts Neues — der Zeitraum steht schon da').toEqual([])
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  })
})

describe('abwesenheiten-importieren: eine in der App angelegte Person', () => {
  const fahreMit = async (persons: Zeile[], zweitePerson = false) => {
    const l = LAEUFE['abwesenheiten-importieren.mjs']![0]!
    const modul = (await MODULE['./abwesenheiten-importieren.mjs']!()) as { main: (argv: string[]) => Promise<unknown> }
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries(l.dateien ?? {})) eingabeSchreiben(eingaben, name, inhalt)
      if (zweitePerson) {
        eingabeSchreiben(eingaben, 'Persons_7.5.json', [...NWS_PERSONEN, { ...NWS_PERSONEN[0]!, ID: 909, mid: 909 }])
      }
      const lauf = await fahre(() => modul.main(['--daten', eingaben, '--ab', '2026-01-01']), {
        ...l.umgebung,
        bestand: { ...l.umgebung!.bestand, persons },
      })
      const geschrieben = lauf.aufrufe
        .filter((a) => a.method === 'POST' && a.pfad.startsWith('absences'))
        .flatMap((a) => a.body as { person_id: string }[])
      return { geschrieben, text: lauf.ausgabe.join('\n') }
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  }
  const vonHand = { id: k(88), congregation_id: C, fn: 'Probe', ln: 'Eins' }

  it('bekommt ihre Abwesenheit über den Namen', async () => {
    const { geschrieben } = await fahreMit([vonHand])
    expect(geschrieben.map((z) => z.person_id)).toEqual([k(88)])
  })

  it('führt NWS den Namen zweimal, wird nicht geraten, sondern gemeldet', async () => {
    const { geschrieben, text } = await fahreMit([vonHand], true)
    expect(geschrieben).toEqual([])
    expect(text).toContain('Name mehrdeutig')
    expect(text).not.toContain('Personen neu importieren')
  })
})

describe('wochenplanung-importieren: der Bericht nennt, was nicht hineinkam', () => {
  const fahreMit = async (lauf: number, dateien: Record<string, unknown>, argv: (ordner: string) => string[], bestand: Record<string, Zeile[]> = {}) => {
    const l = LAEUFE['wochenplanung-importieren.mjs']![lauf]!
    const modul = (await MODULE['./wochenplanung-importieren.mjs']!()) as { main: (argv: string[]) => Promise<unknown> }
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries({ ...l.dateien, ...dateien })) eingabeSchreiben(eingaben, name, inhalt)
      const { ausgabe } = await fahre(() => modul.main([...argv(eingaben), '--trocken']), {
        ...l.umgebung,
        bestand: { ...l.umgebung!.bestand, ...bestand },
      })
      return ausgabe.join('\n')
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  }

  it('einen zweiten Eingeteilten über der Platzzahl — mit Woche, Dienst und Anzahl', async () => {
    const text = await fahreMit(
      0,
      { 'Duties_7.5.json': [{ a: '2026-08-24', b: 1, c: 34 }, { a: '2026-08-24', b: 1, c: 35 }] },
      (d) => ['--daten', d],
      { services: [{ congregation_id: C, key: 'mik', name: 'Mikrofone', count: 1 }] },
    )
    expect(text).toContain('Platzzahl prüfen')
    expect(text).toContain('2026-08-24 · Mitte · Mikrofone: 1 mehr als die Platzzahl 1')
  })

  it('den zweiten Raum aus den Exporten', async () => {
    const docx = wochenuebersichtDocx([
      wochenKopf('August 24-30'),
      tabelle([['Vorsitzender', 'Probe Eins', 'Anfangsgebet', '·'], ['Schätze aus Gottes Wort'], ['', 'Hauptsaal', 'Zweiter Raum'], ['3. Bibellesung', '·', 'Probe Eins']]),
    ])
    const text = await fahreMit(1, { [UEBERSICHT_DATEI]: docx }, (d) => [
      '--wochenuebersicht', path.join(d, UEBERSICHT_DATEI), '--personen', path.join(d, 'Personen.csv'),
    ])
    expect(text).toContain('Zusätzliche Klasse: 1 Zuteilungen aus den Exporten nicht übernommen (Wochen 2026-08-24)')
  })
})

describe('wochen-importieren: wonach es fragt — wie der Knopf in der App (16.10.2026)', () => {
  /*
    Ohne gespeicherte Woche ging bis dahin gar kein `after` hinaus. Dann wählt
    `import-week` die laufende Woche nach seinem Tag, und der ist UTC: Montags
    kurz nach Mitternacht kam die vergangene. Nach einer Pause holte das Skript
    außerdem Wochen zurück, die niemand mehr plant. Jetzt fragt es wie die App
    (`holenNach`): nach der letzten gespeicherten Woche, aber nie vor der
    laufenden.
  */
  const gefragtNach = async (bestand: Record<string, Zeile[]>) => {
    const gefragt: unknown[] = []
    const l = LAEUFE['wochen-importieren.mjs']![0]!
    const modul = (await MODULE['./wochen-importieren.mjs']!()) as { main: (argv: string[]) => Promise<unknown> }
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 19, 0, 30)) // Montag, 19. Oktober, kurz nach Mitternacht
    try {
      await fahre(() => modul.main(['--anzahl', '1', '--trocken']), {
        ...l.umgebung,
        bestand: { ...l.umgebung!.bestand, ...bestand },
        funktionen: {
          'import-week': (rumpf) => {
            gefragt.push(rumpf.after)
            return { json: { week: probeWoche('2026-10-19') } }
          },
        },
      })
    } finally {
      vi.useRealTimers()
    }
    return gefragt
  }

  it('ohne gespeicherte Woche nach der Vorwoche — nie ohne Angabe', async () => {
    expect(await gefragtNach({})).toEqual(['2026-10-12'])
  })

  it('nach einer Pause nicht Wochen zurück, sondern ab der laufenden', async () => {
    expect(await gefragtNach({ weeks: [{ congregation_id: C, start: '2026-08-03', data: {} }] })).toEqual(['2026-10-12'])
  })
})

describe('versammlung-zuruecksetzen: die Sicherung zählt nur nach einem Abbruch (16.10.2026)', () => {
  /*
    Die Konto-Verknüpfungen gehen in eine Datei neben dem SQL, bevor etwas
    gelöscht wird — für den Fall, dass ein Lauf mittendrin abbricht und die
    Personen schon weg sind. Bis zum 16.10.2026 zog die Datei, sobald gerade
    niemand verknüpft war, auch wenn die Personen noch dastanden, und sie blieb
    nach jedem Lauf liegen: Ein bewusst gelöstes Konto war nach dem nächsten
    Zurücksetzen wieder verknüpft. Und ein Konto aus der Datei, das es nicht
    mehr gab, zählte als „erhalten".
  */
  const SICHERUNG = `personen.sql.${C}.members.json`
  const fahreMit = async (bestand: Record<string, Zeile[]>, sicherung: unknown[]) => {
    const l = LAEUFE['versammlung-zuruecksetzen.mjs']![0]!
    const modul = (await MODULE['./versammlung-zuruecksetzen.mjs']!()) as Record<string, (...a: unknown[]) => Promise<unknown>>
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries(l.dateien ?? {})) eingabeSchreiben(eingaben, name, inhalt)
      fs.writeFileSync(path.join(eingaben, SICHERUNG), JSON.stringify(sicherung))
      const lauf = await fahre(() => l.fahren(modul, eingaben), { ...l.umgebung, bestand: { ...l.umgebung!.bestand, ...bestand } })
      return { ...lauf, sicherungDa: fs.existsSync(path.join(eingaben, SICHERUNG)) }
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  }

  it('stehen die Personen noch da, gilt die Datenbank — ein gelöstes Konto bleibt gelöst', async () => {
    const { tabellen, ausgabe, sicherungDa } = await fahreMit(
      { members: [{ user_id: U1, congregation_id: C, email: '', person_id: null, admin: true }] },
      [{ userId: U1, email: '', personName: 'Probe Eins' }],
    )
    expect(tabellen.members!.find((m) => m.user_id === U1)?.person_id).toBeNull()
    expect(ausgabe.join('\n')).not.toContain('aus vorherigem Lauf')
    expect(sicherungDa, 'nach dem Lauf weg — sie zöge sonst beim nächsten').toBe(false)
  })

  it('nach einem Abbruch kommt sie zurück — gezählt wird, was ein Konto getroffen hat', async () => {
    const { tabellen, ausgabe, sicherungDa } = await fahreMit(
      // Die Personen sind schon gelöscht, das Konto steht ohne Person da.
      { persons: [], members: [{ user_id: U1, congregation_id: C, email: '', person_id: null, admin: true }] },
      [
        { userId: U1, email: '', personName: 'Probe Eins' },
        { userId: U2, email: '', personName: 'Probe Zwei' }, // das Konto gibt es nicht mehr
      ],
    )
    expect(tabellen.members!.find((m) => m.user_id === U1)?.person_id).toBe(P1)
    const text = ausgabe.join('\n')
    expect(text).toContain('aus vorherigem Lauf')
    expect(text).toContain('1 Konto-Verknüpfung(en) erhalten')
    expect(text).toContain('Unverknüpft (Konto nicht mehr da): Probe Zwei')
    expect(sicherungDa).toBe(false)
  })
})

describe('Importe holen höchstens, was aufbewahrt wird (T125, 16.10.2026)', () => {
  /*
    „der import von nws soll auch maximal die zuteilungen von 1 jahr in der
    vergangenheit holen" (Betreiber). Heute ist hier der 7. September 2026
    (oben): Die Grenze für Wochen liegt beim 8. September 2025, die für
    Abwesenheiten beim 13. Juli 2026.
  */
  const fahreMit = async (skript: string, dateien: Record<string, unknown>, bestand: Record<string, Zeile[]>, argv: string[] = []) => {
    const l = LAEUFE[skript]![0]!
    const modul = (await MODULE[`./${skript}`]!()) as { main: (argv: string[]) => Promise<unknown> }
    const eingaben = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-probe-'))
    try {
      for (const [name, inhalt] of Object.entries({ ...l.dateien, ...dateien })) {
        fs.writeFileSync(path.join(eingaben, name), JSON.stringify(inhalt))
      }
      return await fahre(() => modul.main(['--daten', eingaben, ...argv]), { ...l.umgebung, bestand: { ...l.umgebung!.bestand, ...bestand } })
    } finally {
      fs.rmSync(eingaben, { recursive: true, force: true })
    }
  }
  /** Die Wochen, die ein Skript schreibt — über die Speicher-Funktion oder doch direkt in die Tabelle. */
  const geschriebeneWochen = (aufrufe: Aufruf[], tabelle: 'weeks' | 'fs_weeks') => {
    const funktion = tabelle === 'weeks' ? 'rpc/woche_speichern' : 'rpc/treffpunkte_speichern'
    return aufrufe
      .filter((a) => a.method !== 'GET' && [tabelle, funktion].includes(tabelleVon(a)))
      .map((a) => {
        const body = a.body as { p_start?: string; start?: string } | undefined
        return body?.p_start ?? body?.start ?? new URL(`https://x/${a.pfad}`).searchParams.get('start')
      })
  }

  it('wochenplanung-importieren: eine NWS-Woche vor der Grenze bleibt draußen, und das Skript sagt es', async () => {
    const alt = '2025-09-01'
    const neu = '2026-08-24'
    const { aufrufe, ausgabe } = await fahreMit(
      'wochenplanung-importieren.mjs',
      { 'Duties_7.5.json': [{ a: alt, b: 1, c: 34 }, { a: neu, b: 1, c: 34 }] },
      { weeks: [{ congregation_id: C, start: alt, data: probeWoche(alt) }, { congregation_id: C, start: neu, data: probeWoche(neu) }] },
    )
    expect(geschriebeneWochen(aufrufe, 'weeks')).toEqual([neu])
    expect(ausgabe.join('\n')).toContain('Älter als ein Jahr (vor 2025-09-08), nicht übernommen: 1 NWS-Wochen')
    // Gelesen wird auch nur das Fenster, wie in der App.
    const gelesen = aufrufe.filter((a) => a.method === 'GET' && tabelleVon(a) === 'weeks').map((a) => a.pfad)
    expect(gelesen.every((p) => p.includes('start=gte.2025-09-08')), gelesen.join(' · ')).toBe(true)
  })

  it('treffpunkte-importieren: ein NWS-Termin vor der Grenze bleibt draußen', async () => {
    const { aufrufe, ausgabe } = await fahreMit(
      'treffpunkte-importieren.mjs',
      {
        'FieldServiceMeetings_7.5.json': [
          { ID: 1, a: '2025-09-02T09:30:00', g: 1, h: 101 },
          { ID: 2, a: '2026-08-25T09:30:00', g: 1, h: 101 },
        ],
      },
      { weeks: [{ congregation_id: C, start: '2025-09-01' }, { congregation_id: C, start: '2026-08-24' }], fs_weeks: [] },
    )
    expect(geschriebeneWochen(aufrufe, 'fs_weeks')).toEqual(['2026-08-24'])
    expect(ausgabe.join('\n')).toContain('Älter als ein Jahr (vor 2025-09-08), nicht übernommen: 1 NWS-Wochen')
    const gelesen = aufrufe.filter((a) => a.method === 'GET' && ['weeks', 'fs_weeks'].includes(tabelleVon(a))).map((a) => a.pfad)
    expect(gelesen).toHaveLength(2)
    expect(gelesen.every((p) => p.includes('start=gte.2025-09-08')), gelesen.join(' · ')).toBe(true)
  })

  it('abwesenheiten-importieren: ein --ab vor einem Jahr gilt erst ab der Frist', async () => {
    // Bis zum 17.10.2026 acht Wochen — seitdem ein Jahr wie die Wochen: Die
    // Auswertung rechnet damit, wer fehlte (T126).
    const { aufrufe, ausgabe } = await fahreMit(
      'abwesenheiten-importieren.mjs',
      { 'AwayPeriods_7.5.json': [{ a: 101, b: '2025-05-04', c: '2025-06-01' }, { a: 101, b: '2026-05-04', c: '2026-06-01' }] },
      {},
      ['--ab', '2025-01-01'],
    )
    const neu = aufrufe.filter((a) => a.method === 'POST' && tabelleVon(a) === 'absences').flatMap((a) => a.body as { from_date: string }[])
    expect(neu.map((z) => z.from_date)).toEqual(['2026-05-04'])
    expect(ausgabe.join('\n')).toContain('--ab 2025-01-01 liegt vor der Aufbewahrungsfrist — es gilt 2025-09-08.')
  })

  it('wochen-importieren: ein --ab vor einem Jahr holt ab der Frist — ihre erste Woche eingeschlossen', async () => {
    // Seit dem 18.10.2026 nennt `--ab` die erste Woche, die kommt; gefragt wird
    // nach der davor. Bis dahin war `--ab` selbst das `after`, und die Woche
    // der Frist ließ sich nicht holen.
    const gefragt: unknown[] = []
    const l = LAEUFE['wochen-importieren.mjs']![0]!
    const modul = (await MODULE['./wochen-importieren.mjs']!()) as { main: (argv: string[]) => Promise<unknown> }
    const { ausgabe } = await fahre(() => modul.main(['--anzahl', '1', '--ab', '2025-01-06', '--trocken']), {
      ...l.umgebung,
      funktionen: {
        'import-week': (rumpf) => {
          gefragt.push(rumpf.after)
          return { json: { week: probeWoche('2025-09-08') } }
        },
      },
    })
    expect(gefragt).toEqual(['2025-09-01'])
    expect(ausgabe.join('\n')).toContain('--ab 2025-01-06 liegt vor der Aufbewahrungsfrist — es gilt 2025-09-08.')
    expect(ausgabe.join('\n')).toContain('  2025-09-08')
  })
})
