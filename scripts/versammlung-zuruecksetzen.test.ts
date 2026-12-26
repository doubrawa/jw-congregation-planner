import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { argumente, gleichnamige, personDisplayName as displayName } from './gemeinsam.mjs'
import { type Aufruf, befunde, type Bestand, fahre, tabelleVon, tabellenRuempfe } from './schema-attrappe'
import { tabellenAusSchema } from './sicherung.mjs'
import {
  BEHALTEN,
  GRUPPE_AUS_DEM_SQL,
  GRUPPE_ERHALTEN,
  GRUPPE_NEU,
  KASKADIERT,
  LEEREN,
  linksAufIds,
  linksAufNamen,
  main,
  NEU_ANGELEGT,
  parseInsert,
  parseKuratiert,
  PERSON_AUS_DEM_SQL,
  PERSON_ERHALTEN,
  PERSON_NEU,
  regelnAufIds,
  regelnAufNamen,
  werteTokens,
} from './versammlung-zuruecksetzen.mjs'

/**
 * Das Reset-Skript ist destruktiv und läuft mit dem Service-Role-Key — geprüft
 * ist deshalb alles, was **entscheidet**, was angelegt wird: das Zerlegen der
 * kuratierten SQL-Zeilen. Ein Fehler darin legte falsche Stammdaten an, und das
 * fiele erst beim Planen auf. `main` fährt unten gegen die Attrappe: was einen
 * Lauf und einen abgebrochenen übersteht.
 */

const PERSON_ZEILE =
  "insert into public.persons (id, congregation_id, fn, ln, dn, role, female, tel, mail, absent, priv, grp, fam) values " +
  "('70add09f-c724-459f-9b7e-0148f51359a2', (select id from public.congregations limit 1), 'Max', 'Mustermann', '', " +
  "'aeltester', false, '', 'max.mustermann@example.org', '{}', '{\"vortrag\":true,\"svc:mik\":true}'::jsonb, " +
  "'dfab64ae-4dad-42c3-96b3-5ff664447db9', 'f9834992-aa33-4a43-a7bc-f3b7dcbff419');"

const GRUPPE_ZEILE =
  "insert into public.groups (id, congregation_id, name, position) values " +
  "('74af963f-fb80-4604-b776-0da94c213311', (select id from public.congregations limit 1), 'Gruppe 1', 0);"

describe('werteTokens', () => {
  it('zerlegt Strings, (select …), bool und den ::jsonb-Cast', () => {
    const t = werteTokens("'a', (select id from x limit 1), 'b', false, '{}', '{\"k\":true}'::jsonb, null")
    expect(t[0]).toBe('a')
    expect(t[1]).toEqual({ expr: '(select id from x limit 1)' })
    expect(t[2]).toBe('b')
    expect(t[3]).toBe(false)
    expect(t[4]).toBe('{}')
    expect(t[5]).toBe('{"k":true}') // Cast ::jsonb abgeschnitten, String bleibt
    expect(t[6]).toBeNull()
  })

  it('behandelt verdoppelte Anführungszeichen als Apostroph', () => {
    expect(werteTokens("'O''Brien'")[0]).toBe("O'Brien")
  })
})

describe('parseInsert', () => {
  it('liest eine Personenzeile spaltengenau', () => {
    const ins = parseInsert(PERSON_ZEILE)
    expect(ins!.tabelle).toBe('persons')
    expect(ins!.obj.fn).toBe('Max')
    expect(ins!.obj.ln).toBe('Mustermann')
    expect(ins!.obj.role).toBe('aeltester')
    expect(ins!.obj.female).toBe(false)
    expect(ins!.obj.grp).toBe('dfab64ae-4dad-42c3-96b3-5ff664447db9')
    expect(ins!.obj.fam).toBe('f9834992-aa33-4a43-a7bc-f3b7dcbff419')
  })

  it('gibt für Nicht-Insert-Zeilen null', () => {
    expect(parseInsert('commit;')).toBeNull()
    expect(parseInsert("update public.groups set overseer_id = 'x' where id = 'y';")).toBeNull()
  })
})

describe('parseKuratiert', () => {
  const SQL = [
    GRUPPE_ZEILE,
    PERSON_ZEILE,
    "insert into public.persons (id, congregation_id, fn, ln, dn, role, female, tel, mail, absent, priv, grp, fam) values " +
      "('0279161b-80c9-4d0f-8500-f54c8dd62a9a', (select id from public.congregations limit 1), 'Björn', 'Grünbeispiel', '', " +
      "'dienstamtgehilfe', false, '', 'b.gruenbeispiel@example.org', '{}', '{\"gebet\":true}'::jsonb, '7e11d338-7108-4114-94ab-b5dd413c0217', null);",
    "update public.groups set overseer_id = 'fffabbc7-a7c4-41d4-a116-e1ef8a5c338f', assistant_id = '01b5d280-c831-4b67-8bae-00e88d775441' where id = '74af963f-fb80-4604-b776-0da94c213311';",
    'commit;',
  ].join('\n')

  it('trennt Gruppen, Personen und Aufseher/Gehilfe', () => {
    const k = parseKuratiert(SQL)
    expect(k.groups).toEqual([{ id: '74af963f-fb80-4604-b776-0da94c213311', name: 'Gruppe 1', position: 0 }])
    expect(k.persons).toHaveLength(2)
    expect(k.persons[0]!.priv).toEqual({ vortrag: true, 'svc:mik': true }) // JSON geparst
    expect(k.persons[1]!.fam).toBeNull() // null-Feld bleibt null, nicht "null"
    expect(k.persons[1]!.ln).toBe('Grünbeispiel') // Umlaut unversehrt
    expect(k.ovas).toEqual([{
      groupId: '74af963f-fb80-4604-b776-0da94c213311',
      overseer_id: 'fffabbc7-a7c4-41d4-a116-e1ef8a5c338f',
      assistant_id: '01b5d280-c831-4b67-8bae-00e88d775441',
    }])
  })
})

describe('displayName', () => {
  it('ist Vor- und Nachname, getrimmt', () => {
    expect(displayName('Björn', 'Grünbeispiel')).toBe('Björn Grünbeispiel')
    // Namensgleiche trennt seit T110 ein Zusatz am Vornamen, kein zweites Feld.
    expect(displayName('Paul sen.', 'Beispiel')).toBe('Paul sen. Beispiel')
    expect(displayName('', 'Beispiel')).toBe('Beispiel')
  })
})

/**
 * **Gleichnamige im SQL halten das Zurücksetzen an** (T110), bevor der erste
 * Löschbefehl hinausgeht: Der Index `persons_name_eindeutig` würde den
 * Sammel-`insert` ohnehin abweisen — nur wären die alten Personen dann schon
 * weg, und in der Meldung von PostgreSQL stünde kein Name.
 */
describe('gleichnamige', () => {
  const p = (id: string, fn: string, ln: string) => ({ id, fn, ln })

  it('meldet je Namen die betroffenen Personen', () => {
    const doppelt = gleichnamige([
      p('a', 'Paul', 'Beispiel'),
      p('b', 'Paul', 'Beispiel'),
      p('c', 'Anna', 'Berg'),
    ])
    expect(doppelt.map((liste) => liste.map((x: { id: string }) => x.id))).toEqual([['a', 'b']])
  })

  it('vergleicht wie die App: Schreibweise und Leerzeichen zählen nicht', () => {
    expect(gleichnamige([p('a', 'Paul', 'Beispiel'), p('b', 'paul  ', ' BEISPIEL')])).toHaveLength(1)
  })

  it('Akzente unterscheiden — Müller und Muller dürfen zwei Menschen sein', () => {
    expect(gleichnamige([p('a', 'Anna', 'Müller'), p('b', 'Anna', 'Muller')])).toEqual([])
  })

  it('Namenlose zählen nicht mit', () => {
    expect(gleichnamige([p('a', '', ''), p('b', '', ' ')])).toEqual([])
  })

  it('ein eindeutiger Bestand meldet nichts', () => {
    expect(gleichnamige([p('a', 'Paul', 'Beispiel'), p('b', 'Paul sen.', 'Beispiel')])).toEqual([])
  })
})

describe('argumente', () => {
  it('liest --schlüssel Wert und --flagge', () => {
    expect(argumente(['--sql', 'x.sql', '--trocken'])).toEqual({ sql: 'x.sql', trocken: true })
  })
})

/**
 * **Die Liste, in die sich jede neue Tabelle selbst eintragen musste.**
 *
 * `LEEREN` zählt auf, was ein Zurücksetzen leert. Sie wuchs von Hand mit dem
 * Schema mit — und blieb einmal zurück: `assignment_log` kam mit T99 dazu und
 * fehlte hier. Das Versand-Tagebuch überlebte damit jedes Zurücksetzen, mit
 * Schlüsseln auf Wochen, die es nicht mehr gab; „Plan senden" hätte Plätze für
 * gemeldet gehalten, die es nicht mehr gibt.
 *
 * Diese Probe schließt die Lücke von der anderen Seite: Sie liest `schema.sql`
 * und verlangt, dass **jede** Tabelle mit `congregation_id` in genau einer der
 * drei Listen steht — geleert, gelöscht-und-neu-angelegt, oder behalten mit
 * Begründung. Wer eine Tabelle anlegt, wird hierher geführt und muss sich
 * entscheiden.
 *
 * **Und sie prüft das Skript, nicht nur seine Listen.** Eine Liste, die nur
 * mit sich selbst verglichen wird, beweist nichts: `persons` stand erst bei den
 * behaltenen, obwohl es gelöscht wird — fiele sein Löschschritt heraus, wäre
 * die Probe grün geblieben. Deshalb wird unten am Quelltext nachgesehen, dass
 * jede Tabelle aus `NEU_ANGELEGT` dort auch wirklich gelöscht wird.
 */
describe('Zurücksetzen lässt keine Tabelle aus', () => {
  const dir = import.meta.dirname
  const schema = readFileSync(join(dir, '..', 'supabase', 'schema.sql'), 'utf8')
  const skript = readFileSync(join(dir, 'versammlung-zuruecksetzen.mjs'), 'utf8')

  /** Jede Tabelle, deren create-table-Block eine `congregation_id` enthält. */
  const mitVersammlung = [...tabellenRuempfe(schema)]
    .filter(([, block]) => /^\s*congregation_id\s/m.test(block))
    .map(([name]) => name)

  it('die Probe greift überhaupt', () => {
    expect(mitVersammlung.length).toBeGreaterThan(10)
    expect(NEU_ANGELEGT.length).toBeGreaterThan(0)
  })

  it('jede Tabelle steht in genau einer der drei Listen', () => {
    const behandelt = [...LEEREN, ...NEU_ANGELEGT, ...Object.keys(BEHALTEN)]
    expect(mitVersammlung.filter((t) => !behandelt.includes(t))).toEqual([])
    const mehrfach = behandelt.filter((t, i) => behandelt.indexOf(t) !== i)
    expect(mehrfach, 'Tabelle steht auf mehreren Listen').toEqual([])
  })

  it('die Listen nennen nur Tabellen, die es gibt', () => {
    const da = new Set(mitVersammlung)
    const alle = [...LEEREN, ...NEU_ANGELEGT, ...Object.keys(BEHALTEN)]
    expect(alle.filter((t) => !da.has(t))).toEqual([])
  })

  it('was neu angelegt wird, löscht das Skript auch wirklich', () => {
    // Der eigene Löschschritt steht außerhalb der `LEEREN`-Schleife (die
    // Reihenfolge zählt: erst persons, dann groups, wegen der Fremdschlüssel).
    const fehlt = NEU_ANGELEGT.filter(
      (t) => !new RegExp(`rest\\(\`${t}\\?congregation_id`).test(skript),
    )
    expect(fehlt, 'steht in NEU_ANGELEGT, wird aber nicht gelöscht').toEqual([])
  })

  /**
   * **Was eine Kaskade mitnimmt, steht auf keiner der drei Listen.**
   *
   * Die Proben darüber lesen die Listen und das Skript — beide sagen nichts
   * darüber, was die **Datenbank** beim Löschen von sich aus mitlöscht.
   * `fs_rules` stand unter `BEHALTEN` („der Grundplan beschreibt die
   * Versammlung"), und das stimmte auch, solange es ein JSONB-Blob ohne
   * Fremdschlüssel war. Seit die Regel eine Zeile mit `grp → groups (on delete
   * cascade)` ist, nahm das Löschen der Gruppen jeden Gruppen-Treffpunkt mit:
   * „behalten" galt nur noch für `grp is null`, und gemerkt hätte es niemand.
   *
   * Diese Probe schließt die Lücke von der Datenbank her: Zeigt eine Tabelle
   * per `on delete cascade` auf eine, die dieses Skript **löscht**, dann muss
   * sie entweder selbst geleert werden (`LEEREN`/`NEU_ANGELEGT`) oder in
   * `KASKADIERT` stehen — also jemanden haben, der sie hinüberrettet.
   */
  it('jede Kaskade auf eine gelöschte Tabelle ist bedacht', () => {
    // `constraint … foreign key (spalte, congregation_id) references
    // public.<ziel> (…) on delete cascade` — je Treffer die Quelltabelle aus
    // dem umgebenden create-table-Block und das Ziel.
    const betroffen = new Set<string>()
    for (const [quelle, block] of tabellenRuempfe(schema)) {
      for (const [, ziel] of block.matchAll(
        /references\s+public\.(\w+)\s*\([^)]*\)\s*on delete cascade/g,
      )) {
        if (quelle && ziel && NEU_ANGELEGT.includes(ziel) && quelle !== ziel) betroffen.add(quelle)
      }
    }

    // Ohne Treffer prüfte die Probe nichts — fs_rules → groups muss sie finden.
    expect([...betroffen], 'keine Kaskade erkannt').toContain('fs_rules')

    const ungedeckt = [...betroffen].filter(
      (t) => !LEEREN.includes(t) && !NEU_ANGELEGT.includes(t) && !(t in KASKADIERT),
    )
    expect(
      ungedeckt,
      'wird von einer Kaskade geleert, steht aber unter BEHALTEN ohne Rettung',
    ).toEqual([])
  })

  it('was gerettet wird, spielt das Skript auch wirklich zurück', () => {
    // Dieselbe Strenge wie bei NEU_ANGELEGT: Eine Liste, die nur mit sich
    // selbst verglichen wird, beweist nichts. Fiele der POST heraus, bliebe
    // die Probe oben grün und die Regeln wären trotzdem weg.
    const fehlt = Object.keys(KASKADIERT).filter((t) => !skript.includes(`rest('${t}'`))
    expect(fehlt, 'steht in KASKADIERT, wird aber nie zurückgeschrieben').toEqual([])
  })
})

/**
 * Das Sichern und Zurückholen selbst — über den **Gruppennamen**, weil die Ids
 * frisch aus dem SQL kommen (dieselbe Entscheidung wie bei den Konten).
 */
describe('Gruppen-Treffpunkte über das Zurücksetzen retten', () => {
  const GRUPPEN = new Map([
    ['g1', 'Gruppe 1'],
    ['g2', 'Gruppe 2'],
  ])
  const REGELN = [
    { id: 'r1', grp: null, wd: 6, time: '09:00', place: 'Saal', monthly: 0, skip_cong: false },
    { id: 'r2', grp: 'g1', wd: 6, time: '09:30', place: 'Markt', monthly: 0, skip_cong: true },
    { id: 'r3', grp: 'g2', wd: 3, time: '18:00', place: 'Park', monthly: 1, skip_cong: false },
  ]

  it('der Versammlungstreffpunkt wird nicht gesichert — ihn trifft die Kaskade nicht', () => {
    // `grp is null`: Der zusammengesetzte Fremdschlüssel greift dort gar nicht,
    // die Zeile überlebt das Löschen der Gruppen von selbst. Sie mitzusichern
    // hieße, sie hinterher ein zweites Mal zu schreiben.
    expect(regelnAufNamen(REGELN, GRUPPEN).map((r: { id: string }) => r.id)).toEqual(['r2', 'r3'])
  })

  it('die Regel trägt statt der Id den Namen ihrer Gruppe', () => {
    const gesichert = regelnAufNamen(REGELN, GRUPPEN)
    expect(gesichert[0]).toEqual({
      id: 'r2', wd: 6, time: '09:30', place: 'Markt', monthly: 0, skip_cong: true,
      gruppenName: 'Gruppe 1',
    })
    expect(gesichert[0]).not.toHaveProperty('grp')
  })

  it('zurück auf die neuen Ids — auch wenn das SQL andere vergibt', () => {
    const gesichert = regelnAufNamen(REGELN, GRUPPEN)
    const neu = new Map([['Gruppe 1', 'neu-1'], ['Gruppe 2', 'neu-2']])
    const { wieder, verloren } = regelnAufIds(gesichert, neu)
    expect(wieder.map((r) => [r.id, r.grp])).toEqual([['r2', 'neu-1'], ['r3', 'neu-2']])
    expect(wieder[0]).not.toHaveProperty('gruppenName')
    expect(verloren).toEqual([])
  })

  it('eine Gruppe, die es nicht mehr gibt, nimmt ihren Treffpunkt mit — und wird genannt', () => {
    // Nicht stillschweigend: Die Regel hätte niemanden mehr, für den sie gilt,
    // aber der Betreiber soll erfahren, dass da etwas war.
    const gesichert = regelnAufNamen(REGELN, GRUPPEN)
    const { wieder, verloren } = regelnAufIds(gesichert, new Map([['Gruppe 1', 'neu-1']]))
    expect(wieder.map((r) => r.id)).toEqual(['r2'])
    expect(verloren).toEqual(['Gruppe 2'])
  })

  it('eine Regel ohne auffindbare Gruppe fällt schon beim Sichern heraus', () => {
    // Verwaiste Zeile (theoretisch unmöglich, der Fremdschlüssel verhindert
    // sie) — sie darf keinen `gruppenName: null` in die Sidecar-Datei tragen.
    const verwaist = [{ id: 'r9', grp: 'weg', wd: 1, time: '19:00', place: '', monthly: 0, skip_cong: false }]
    expect(regelnAufNamen(verwaist, GRUPPEN)).toEqual([])
  })
})

describe('Anmelde-Links über das Zurücksetzen (T121, Phase 8)', () => {
  const LINK = { person_id: 'p-alt', congregation_id: 'c1', token_hash: 't', code_hash: 'c', gueltig_bis: '2026-10-07T09:00:00Z' }

  it('auf den Namen umgeschrieben — ohne die alte Id und ohne Versammlung', () => {
    const namen = new Map([['p-alt', 'Anna Beispiel']])
    expect(linksAufNamen([LINK, { ...LINK, person_id: 'unbekannt' }], namen)).toEqual([
      { token_hash: 't', code_hash: 'c', gueltig_bis: '2026-10-07T09:00:00Z', personName: 'Anna Beispiel' },
    ])
  })

  it('und zurück an die neue Id — wer im neuen Bestand fehlt, verliert seinen Link und wird genannt', () => {
    const links = [
      { token_hash: 't1', code_hash: 'c1', gueltig_bis: 'x', personName: 'Anna Beispiel' },
      { token_hash: 't2', code_hash: 'c2', gueltig_bis: 'x', personName: 'Fehlt Hier' },
    ]
    const { zeilen, verloren } = linksAufIds(links, new Map([['Anna Beispiel', 'p-neu']]), 'c1')
    expect(zeilen).toEqual([{ token_hash: 't1', code_hash: 'c1', gueltig_bis: 'x', person_id: 'p-neu', congregation_id: 'c1' }])
    expect(verloren).toEqual(['Fehlt Hier'])
  })
})

describe('jede Spalte von persons und groups ist zugeordnet', () => {
  const tabellen = tabellenAusSchema(readFileSync(join(import.meta.dirname, '..', 'supabase', 'schema.sql'), 'utf8'))
  it.each([
    ['persons', [...PERSON_AUS_DEM_SQL, ...Object.keys(PERSON_ERHALTEN), ...PERSON_NEU]],
    ['groups', [...GRUPPE_AUS_DEM_SQL, ...Object.keys(GRUPPE_ERHALTEN), ...GRUPPE_NEU]],
  ])('%s: aus dem SQL, erhalten oder neu — eine neue Spalte fiele sonst still auf ihre Vorgabe', (name, genannt) => {
    const spalten = [...tabellen.find((t: { name: string }) => t.name === name)!.spalten]
    expect([...genannt].sort()).toEqual(spalten.sort())
  })
})

describe('ein Lauf von main', () => {
  const k = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const [C, G, P1, P2, ALT1, ALT2, ALTG, U1] = [k(1), k(2), k(3), k(4), k(5), k(6), k(7), k(8)]
  const person = (id: string, ln: string, priv: string) =>
    `insert into public.persons (id, congregation_id, fn, ln, role, female, priv, grp, fam) values ('${id}', (select 1), 'Probe', '${ln}', 'verkuendiger', false, '${priv}'::jsonb, '${G}', null);`
  const SQL = [
    `insert into public.groups (id, congregation_id, name, position) values ('${G}', (select 1), 'Gruppe 1', 0);`,
    person(P1, 'Eins', '{"gebet":true}'),
    person(P2, 'Zwei', '{}'),
  ].join('\n')
  const BESTAND: Bestand = {
    congregations: [{ id: C }],
    persons: [
      { id: ALT1, congregation_id: C, fn: 'Probe', ln: 'Eins', admin_vorgemerkt: true, zuteiler_vorgemerkt: false, priv_seit: { gebet: '2026-12-02', leser: '2026-12-03' } },
      { id: ALT2, congregation_id: C, fn: 'Probe', ln: 'Zwei', admin_vorgemerkt: false, zuteiler_vorgemerkt: true, priv_seit: {} },
    ],
    groups: [{ id: ALTG, congregation_id: C, name: 'Gruppe 1', ohne_reinigung: true }],
    members: [{ user_id: U1, congregation_id: C, email: '', person_id: ALT1, admin: true }],
    anmelde_links: [
      { person_id: ALT2, congregation_id: C, token_hash: 't', code_hash: 'c', gueltig_bis: '2027-01-01T00:00:00+00:00', erstellt_at: '2026-12-01T00:00:00+00:00', gesendet_at: null, benutzt_at: null },
    ],
  }

  const mitSql = async <T>(tun: (sql: string, ordner: string) => Promise<T>): Promise<T> => {
    const ordner = mkdtempSync(join(tmpdir(), 'zuruecksetzen-'))
    const sql = join(ordner, 'personen.sql')
    writeFileSync(sql, SQL)
    try {
      return await tun(sql, ordner)
    } finally {
      rmSync(ordner, { recursive: true, force: true })
    }
  }
  const lauf = (argv: string[], bestand: Bestand, stoerung?: (a: Aufruf) => { status: number } | undefined) =>
    fahre(() => main(argv).catch(() => undefined), { bestand, ...(stoerung ? { stoerung } : {}) })
  const beiPost = (tabelle: string) => (a: Aufruf) => (a.method === 'POST' && tabelleVon(a) === tabelle ? { status: 503 } : undefined)

  /** Was die Datenbank beim Löschen der Personen mitnimmt — die Attrappe kennt keine Kaskaden. */
  const wieDieDatenbank = (t: Bestand): Bestand => ({
    ...t,
    anmelde_links: [],
    members: (t.members ?? []).map((m) => ({ ...m, person_id: null })),
  })

  const geprueft = (t: Bestand) => {
    const nach = (id: string) => t.persons!.find((p) => p.id === id)
    expect(nach(P1)).toMatchObject({ admin_vorgemerkt: true, zuteiler_vorgemerkt: false, priv_seit: { gebet: '2026-12-02' } })
    expect(nach(P1)!.priv_seit).not.toHaveProperty('leser') // den Bereich hat sie nicht mehr
    expect(nach(P2)).toMatchObject({ admin_vorgemerkt: false, zuteiler_vorgemerkt: true })
    expect(t.groups!.find((g) => g.id === G)).toMatchObject({ ohne_reinigung: true })
    expect(t.anmelde_links!.filter((l) => l.person_id === P2)).toHaveLength(1)
    expect(t.members![0]).toMatchObject({ person_id: P1 })
  }

  it('Vormerkungen für Admin und Planer, „seit wann" und Gruppen ohne Reinigung bleiben', async () => {
    await mitSql(async (sql) => {
      const { tabellen, aufrufe } = await lauf(['--sql', sql, '--wirklich'], BESTAND)
      expect(befunde(aufrufe)).toEqual([])
      // Die Attrappe legt die neuen Zeilen neben nichts: die alten sind gelöscht.
      geprueft(tabellen)
    })
  })

  it.each(['persons', 'anmelde_links', 'services'])(
    'bricht der Lauf beim Schreiben von %s ab, holt der zweite alles nach — auch die Links',
    async (tabelle) => {
      await mitSql(async (sql, ordner) => {
        const erster = await lauf(['--sql', sql, '--wirklich'], BESTAND, beiPost(tabelle))
        expect(readdirSync(ordner).length, 'Gemerktes liegt neben dem SQL').toBeGreaterThan(1)
        const zweiter = await lauf(['--sql', sql, '--wirklich'], wieDieDatenbank(erster.tabellen))
        geprueft(zweiter.tabellen)
        expect(readdirSync(ordner), 'nach dem Lauf weg').toEqual(['personen.sql'])
      })
    },
  )

  it('ohne --wirklich wird nichts geschrieben, weder in die Datenbank noch auf die Platte', async () => {
    await mitSql(async (sql, ordner) => {
      const { aufrufe, ausgabe } = await lauf(['--sql', sql], BESTAND)
      expect(aufrufe.filter((a) => a.method !== 'GET')).toEqual([])
      expect(ausgabe.join('\n')).toContain('mit --wirklich')
      expect(readdirSync(ordner)).toEqual(['personen.sql'])
    })
  })

  it('ohne --sql rät es keine Datei', async () => {
    await expect(fahre(() => main(['--wirklich']), { bestand: BESTAND })).rejects.toThrow(/process\.exit\(2\)/)
  })
})
