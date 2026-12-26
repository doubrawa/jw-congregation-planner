#!/usr/bin/env node
/**
 * Versammlung zurücksetzen und Stammdaten frisch einspielen — vom Administrator,
 * **außerhalb der App**, in der Testphase (noch nicht in Produktion).
 *
 * Der Sinn: einen **sauberen, wiederholbaren Ausgangszustand** herstellen, ohne
 * die Anmeldung des Planers zu verlieren. Danach holt der Planer die
 * jw.org-Wochen in der App und spielt mit `wochenplanung-importieren.mjs` die
 * NWS-Zuteilungen ein. Weil die Personen aus **derselben** NWS-Quelle kommen wie
 * die Zuteilungen, treffen die Namen danach sauber — kein Abgleich-Problem
 * ([[wochenplanung-import]]).
 *
 * **Was erhalten bleibt:** die Versammlung, die Konten (`members`) samt
 * Planer-Recht, die Hilfsdienste (`services`) — und, das ist der Kern, **die
 * Verknüpfung deines Kontos mit deiner Person**. Der bisherige Personen-Import
 * stellte sie per E-Mail-Abgleich wieder her; das scheitert, sobald die
 * Anmelde-Adresse (dienstlich, `anna@example.com`) von der Personen-Mail
 * (privat, `anna.beispiel@example.org`) abweicht. Dieses Skript merkt die
 * Verknüpfung stattdessen über den **Personennamen** und stellt sie danach
 * wieder her — über die Konto-Id, unabhängig von der Adresse. (Konten aus dem
 * Anmelden per Link haben gar keine: `members.email` ist bei ihnen leer.)
 *
 * Ebenso die **Anmelde-Links** (T121, Phase 8): Wer einen Link oder Zettel
 * bekommen hat, meldet sich danach weiter damit an. Sie hängen an der Person,
 * gehen also mit ihr — und werden über den Namen auf die neue Person
 * zurückgeschrieben, wie die Konten. Nur wer im neuen Bestand fehlt, verliert
 * seinen.
 *
 * Ebenso, was nur in der App an Personen und Gruppen steht und das SQL nicht
 * kennt (`PERSON_ERHALTEN`, `GRUPPE_ERHALTEN`): die Vormerkungen für Admin und
 * Planer — ohne sie wäre nach dem Neuaufbau niemand Admin —, seit wann jemand
 * seine Bereiche hat, und die Gruppen ohne Reinigung. Ebenfalls über den Namen.
 *
 * Die **Abwesenheiten** sind hier bewusst dabei (ein Zurücksetzen setzt zurück),
 * lassen sich danach aber wiederholen: `abwesenheiten-importieren.mjs` holt sie
 * aus denselben NWS-Daten zurück. Der reine Personen-Neuaufbau
 * (`build-personen-sql.mjs`) löscht sie dagegen **nicht** mehr.
 *
 * **Was gelöscht wird:** alle Wochen, Bestätigungen, Mitteilungen, Abwesenheiten,
 * Push-Abos, materialisierten Treffpunkte (`fs_weeks`), Erinnerungs-Logs, das
 * Versand-Tagebuch (`assignment_log`) — und
 * die Personen und Gruppen, die anschließend aus dem Personen-Import-SQL mit
 * ihren festen IDs neu angelegt werden. Den SQL erzeugt
 * `nws-export/build-personen-sql.mjs` frisch aus den NWS-Daten (`--sql` unten).
 * Die Person deines Kontos wird dabei nicht dupliziert: sie bekommt dieselbe
 * feste ID wie im Import, und deine Konto-Verknüpfung zeigt danach darauf.
 *
 * **Bricht ein Lauf ab**, holt derselbe Aufruf alles nach: Was über das Löschen
 * hinweg gerettet wird, liegt bis zum Ende in Dateien neben dem SQL
 * (`<sql>.<versammlung>.*.json`, die Marke `.offen` seit dem Löschen). Darin
 * steht nur, was die Tabellen haben — bei den Links die Prüfsummen. Deshalb
 * gehört das SQL samt diesen Dateien nicht in den Projektordner.
 *
 * ---------------------------------------------------------------- Aufruf ----
 *
 *   node scripts/versammlung-zuruecksetzen.mjs \
 *     --sql C:\DATA\Claude\nws-export\import-live-personen.sql \
 *     [--cong <congregation-id>] [--wirklich]
 *
 * **Die Eingabe steht immer ausdrücklich da** (`--sql`), und geschrieben wird
 * nur mit `--wirklich`: Ohne (oder mit `--trocken`) sagt das Skript, was es
 * täte.
 *
 * **Nichts vorher setzen.** Die Projekt-URL holt sich das Skript aus
 * `.env.local` (`VITE_SUPABASE_URL`), und nach dem Schlüssel fragt es, wenn
 * keiner in der Umgebung steht — verdeckt, mit dem Link aufs Dashboard daneben.
 * Wer `SUPABASE_SECRET_KEY` gesetzt hat, wird nicht gefragt.
 *
 * **Immer zuerst ohne `--wirklich` ausführen.** Der Service-Role-Key umgeht RLS und darf nie ins Repo.
 */

import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { STANDARD_DIENSTE } from './versammlung-anlegen.mjs'
import { alsSkript, argumente, gleichnamige, personDisplayName, restKlient, versammlungHolen, zugangsdaten } from './gemeinsam.mjs'
import { zielGeprueft } from './sicherung.mjs'

/* ===================== Kuratierte Daten aus dem SQL lesen ================= */

/**
 * Werte einer `values (…)`-Liste in Token zerlegen. Erkennt einfache
 * Anführungszeichen-Strings (mit `''`-Escape), `(select …)`-Ausdrücke,
 * `true`/`false`/`null` und Zahlen; ein `::jsonb`/`::text`-Cast nach einem String
 * gehört noch zum Wert. Reine Funktion.
 */
export function werteTokens(s) {
  const out = []
  let i = 0
  while (i < s.length) {
    while (i < s.length && (s[i] === ' ' || s[i] === ',')) i++
    if (i >= s.length) break
    if (s[i] === "'") {
      i++
      let str = ''
      while (i < s.length) {
        if (s[i] === "'" && s[i + 1] === "'") { str += "'"; i += 2; continue }
        if (s[i] === "'") { i++; break }
        str += s[i++]
      }
      if (s.slice(i, i + 2) === '::') while (i < s.length && s[i] !== ',') i++ // Cast überspringen
      out.push(str)
    } else if (s[i] === '(') {
      let depth = 0
      const start = i
      while (i < s.length) {
        if (s[i] === '(') depth++
        else if (s[i] === ')') { depth--; if (depth === 0) { i++; break } }
        i++
      }
      out.push({ expr: s.slice(start, i) }) // z. B. (select id from congregations …)
    } else {
      const start = i
      while (i < s.length && s[i] !== ',') i++
      const w = s.slice(start, i).trim()
      out.push(w === 'null' ? null : w === 'true' ? true : w === 'false' ? false : Number(w))
    }
  }
  return out
}

/**
 * Eine `insert into public.<tabelle> (cols) values (vals);`-Zeile parsen.
 *
 * @returns {{ tabelle: string, obj: Record<string, unknown> } | null}
 */
export function parseInsert(zeile) {
  const m = /^insert into public\.(\w+) \(([^)]+)\) values \((.+)\);\s*$/.exec(zeile.trim())
  if (!m) return null
  const cols = m[2].split(',').map((c) => c.trim())
  const vals = werteTokens(m[3])
  const obj = {}
  cols.forEach((c, i) => { obj[c] = vals[i] })
  return { tabelle: m[1], obj }
}

/**
 * Gruppen, Personen und Aufseher/Gehilfe-Zuordnung aus dem kuratierten SQL.
 * `congregation_id` (dort ein `(select …)`) wird nicht übernommen — die echte Id
 * setzt der Aufrufer. `priv` wird zu einem Objekt geparst. Reine Funktion.
 */
export function parseKuratiert(sql) {
  const groups = []
  const persons = []
  const ovas = []
  for (const zeile of sql.split('\n')) {
    const ins = parseInsert(zeile)
    if (ins?.tabelle === 'groups') {
      groups.push({ id: ins.obj.id, name: ins.obj.name, position: ins.obj.position })
    } else if (ins?.tabelle === 'persons') {
      const o = ins.obj
      persons.push({
        id: o.id, fn: o.fn, ln: o.ln, role: o.role, female: o.female,
        priv: JSON.parse(o.priv), grp: o.grp ?? null, fam: o.fam ?? null,
      })
    } else {
      const ov = /update public\.groups set overseer_id = '([^']+)', assistant_id = '([^']+)' where id = '([^']+)'/.exec(zeile.trim())
      if (ov) ovas.push({ groupId: ov[3], overseer_id: ov[1], assistant_id: ov[2] })
    }
  }
  return { groups, persons, ovas }
}

/* ===================== Ausführung ======================================== */

/**
 * Was ein Zurücksetzen mit welcher Tabelle macht — **drei** Listen, die
 * zusammen jede Tabelle mit `congregation_id` aus `supabase/schema.sql`
 * abdecken müssen. `versammlung-zuruecksetzen.test.ts` hält das nach.
 *
 * Ohne diese Probe muss sich jede neue Tabelle hier von selbst eintragen, und
 * `assignment_log` hat das nicht getan: Das Versand-Tagebuch überlebte jedes
 * Zurücksetzen mit Schlüsseln auf Wochen, die es nicht mehr gab.
 *
 * Die dritte Liste ist kein Formalismus. `persons` und `groups` standen erst
 * bei den behaltenen, obwohl sie gelöscht werden — damit hätte die Probe genau
 * die Lücke nicht mehr gesehen, gegen die sie geschrieben ist: Fiele ihr
 * eigener Löschschritt heraus, wäre sie weiter grün.
 */

/** Tabellen, die dieses Skript vollständig leert (Reihenfolge egal). */
export const LEEREN = [
  'confirmations', 'notifications', 'absences', 'weeks',
  'push_subscriptions', 'fs_weeks', 'reminder_log', 'assignment_log',
  // Die Gruppenbesuche (T120) gingen mit den Gruppen ohnehin per Kaskade —
  // ausdrücklich hier, weil sie Planung sind wie die Wochen, nicht Stammdaten.
  'gruppenbesuche',
  // Die vorgemerkten Vorträge (T122) ebenso: Planung aus dem Vortragsplan —
  // nach dem Zurücksetzen übernimmt ihn der Planer neu.
  'vortraege',
  // Und die vorgemerkten Termine der Versammlung (T242) — für Wochen, die noch
  // kommen; nach dem Zurücksetzen merkt der Planer sie neu vor.
  'anlaesse',
  // Die Trolley-Termine (T121) ebenso: Verabredungen, keine Stammdaten.
  'trolley_termine',
  // Und die Weiteren Pläne (Phase 5) — die Einträge zuerst, sie zeigen auf die Pläne.
  'plan_eintraege',
  'plaene',
  // Die Absagen (T126) gehören zu den Wochen, die hier gehen.
  'absagen',
  // Und die Anwesenden (T152) — gezählt in Wochen, die hier gehen.
  'anwesenheit',
  // Und offene Tausch-Anfragen (T153) — zu Plätzen in Wochen, die hier gehen.
  'tausch_anfragen',
  // Und das „Nein, danke" auf Ersatzgesuche (1.11.2026) — ebenso.
  'abgelehnte_gesuche',
  // Und die Einmal-Codes fürs nächste Gerät — sie gelten Minuten, und
  // die Personen, an denen sie hängen, kommen hier neu.
  'anmelde_einmalcodes',
  // Und die Kalender-Abos — sie hängen an den Personen, die hier mit neuen
  // Ids kommen. Wer abonniert hatte, holt sich im Profil einen neuen Link;
  // der alte bekommt bis dahin 404.
  'kalender_abos',
  // Und die Planer-Notizen — sie hängen an den Personen, die hier gehen
  // (eine Kaskade nähme sie ohnehin mit), und gelten dem alten Bestand.
  'planer_notizen',
  // Und die Einschränkungen für „Automatisch" — aus demselben Grund.
  'einschraenkungen',
  'nicht_zusammen',
  // Fehlermeldungen von den Geräten (T171): Sie zeigen auf einen Bildschirm in
  // einem Bestand, den dieses Skript gerade wegräumt. Ein Fehler von vorher
  // sagt über den neuen Stand nichts.
  'geraete_fehler',
]

/** Gelöscht **und** im selben Lauf aus dem SQL neu angelegt (feste IDs). */
export const NEU_ANGELEGT = ['persons', 'groups', 'households']

/** Was stehen bleibt — je Tabelle mit Begründung. */
export const BEHALTEN = {
  members: 'die Konten samt Planer-Recht — der Sinn des Skripts',
  services: 'die Hilfsdienste der Versammlung (werden nur angelegt, wenn keine da sind)',
  fs_rules: 'der Treffpunkt-Grundplan — er beschreibt die Versammlung, nicht eine Woche',
  trolleys: 'die Trolleys der Versammlung — wie der Grundplan Sache der Versammlung',
  anmelde_links: 'ausgegebene Links und Zettel (T121, Phase 8) — gelten nach dem Zurücksetzen weiter',
}

/**
 * Tabellen, die eine **Kaskade** leert, obwohl sie unter `BEHALTEN` stehen —
 * je mit der Stelle, die sie über das Löschen hinüberrettet.
 *
 * `fs_rules.grp` zeigt per Fremdschlüssel auf `groups` und ist `on delete
 * cascade` (schema.sql). Dieses Skript löscht alle Gruppen und legt sie aus
 * dem SQL neu an — dazwischen nimmt die Datenbank jede Gruppen-Regel mit.
 * „Behalten" stimmte damit nur für den Versammlungstreffpunkt (`grp is null`),
 * und gemerkt hätte es niemand: Der Grundplan steht in den Einstellungen, und
 * dort fehlt danach schlicht etwas.
 *
 * Die Probe in `versammlung-zuruecksetzen.test.ts` liest diese Liste gegen
 * `schema.sql`: Jede Kaskade auf eine Tabelle aus `NEU_ANGELEGT` muss hier
 * stehen oder in `LEEREN` — sonst verschwindet beim nächsten Fremdschlüssel
 * wieder etwas stillschweigend.
 */
export const KASKADIERT = {
  fs_rules: 'Gruppen-Treffpunkte hängen an groups — gesichert und wieder eingespielt',
  anmelde_links: 'hängen an persons — über den Personennamen gesichert und der neuen Person zurückgeschrieben',
}

/**
 * **Jede Spalte von `persons` und `groups` ist zugeordnet** — aus dem SQL, über
 * das Löschen hinweg erhalten (mit ihrer Vorgabe) oder von der Datenbank neu
 * gesetzt. `versammlung-zuruecksetzen.test.ts` hält das gegen `schema.sql`: Eine
 * neue Spalte fällt sonst beim Zurücksetzen still auf ihre Vorgabe.
 */
export const PERSON_AUS_DEM_SQL = ['id', 'congregation_id', 'fn', 'ln', 'role', 'female', 'priv', 'grp', 'fam']
export const PERSON_ERHALTEN = { admin_vorgemerkt: false, zuteiler_vorgemerkt: false, priv_seit: {} }
export const PERSON_NEU = ['created_at']
export const GRUPPE_AUS_DEM_SQL = ['id', 'congregation_id', 'name', 'position', 'overseer_id', 'assistant_id']
export const GRUPPE_ERHALTEN = { ohne_reinigung: false }
export const GRUPPE_NEU = ['created_at']

/** Die Zeilen, die etwas anderes als die Vorgabe tragen — je `name` mit diesen Spalten. */
export function erhalteneWerte(zeilen, vorgaben, nameVon) {
  return zeilen
    .filter((z) => Object.entries(vorgaben).some(([c, v]) => z[c] != null && !isDeepStrictEqual(z[c], v)))
    .map((z) => ({ name: nameVon(z), ...Object.fromEntries(Object.entries(vorgaben).map(([c, v]) => [c, z[c] ?? v])) }))
}

/** Die erhaltenen Spalten einer neuen Zeile: die gemerkten Werte, sonst die Vorgaben. */
function erhalten(gemerkt, name, vorgaben) {
  const da = gemerkt.find((g) => g.name === name)
  return Object.fromEntries(Object.entries(vorgaben).map(([c, v]) => [c, da?.[c] ?? v]))
}

/** Ein Tag je Bereich gilt nur für Bereiche, die die Person hat. */
const nurAktive = (privSeit, priv) => Object.fromEntries(Object.entries(privSeit).filter(([bereich]) => priv[bereich]))

/**
 * **Was über das Löschen hinweg gerettet wird**, einmal auf der Platte gehalten.
 *
 * Gilt nach keinem Abbruch: die Datenbank — ein bewusst gelöstes Konto bleibt
 * gelöst, und eine liegengebliebene Datei verschwindet. Nach einem Abbruch
 * (`abgebrochen`: gelöscht wurde schon) kommt aus der Datei dazu, was die
 * Datenbank nicht mehr kennt (`inDb`: die Schlüssel, die sie noch hat).
 */
export function gemerkt(datei, ausDb, { abgebrochen, schluessel, inDb = new Set(ausDb.map(schluessel)), schreiben }) {
  const alt = abgebrochen && fs.existsSync(datei) ? JSON.parse(fs.readFileSync(datei, 'utf8')) : []
  const nachgeholt = alt.filter((e) => !inDb.has(schluessel(e)))
  const alle = [...nachgeholt, ...ausDb]
  if (schreiben) {
    if (alle.length) fs.writeFileSync(datei, JSON.stringify(alle, null, 2))
    else fs.rmSync(datei, { force: true })
  }
  return { alle, nachgeholt: nachgeholt.length }
}

/**
 * Die Anmelde-Links auf den **Personennamen** umschreiben, bevor die Personen
 * gelöscht werden — und hinterher zurück auf die neuen Ids. Derselbe Weg wie
 * bei den Konto-Verknüpfungen: Die Ids kommen frisch aus dem SQL.
 */
export function linksAufNamen(links, nameNachId) {
  return links
    .filter((l) => nameNachId.has(l.person_id))
    .map(({ person_id, congregation_id: _cong, ...rest }) => ({ ...rest, personName: nameNachId.get(person_id) }))
}

/** … und zurück: je Link die Zeile für die neue Person; wer fehlt, steht in `verloren`. */
export function linksAufIds(links, idNachName, congregationId) {
  const zeilen = []
  const verloren = []
  for (const { personName, ...rest } of links) {
    const pid = idNachName.get(personName)
    if (pid) zeilen.push({ ...rest, person_id: pid, congregation_id: congregationId })
    else verloren.push(personName)
  }
  return { zeilen, verloren }
}

/**
 * Die Gruppen-Regeln auf die **Gruppennamen** umschreiben, bevor die Gruppen
 * gelöscht werden — und hinterher zurück auf die neuen Ids.
 *
 * Über den Namen, nicht über die Id: Dieselbe Entscheidung wie bei den
 * Konto-Verknüpfungen eine Bildschirmhöhe weiter oben. Die Ids kommen frisch
 * aus dem SQL und sind zwar meist dieselben, aber das ist eine Eigenschaft des
 * Erzeugers, keine Zusage. Der Name ist das, was der Planer wiedererkennt.
 *
 * Eine Regel, deren Gruppe es im neuen Bestand nicht mehr gibt, kommt **nicht**
 * zurück — sie hätte niemanden mehr, für den sie gilt. Der Aufrufer bekommt sie
 * getrennt und nennt sie.
 */
export function regelnAufNamen(regeln, gruppenNachId) {
  return regeln
    .filter((r) => r.grp != null)
    .map(({ grp, ...rest }) => ({ ...rest, gruppenName: gruppenNachId.get(grp) ?? null }))
    .filter((r) => r.gruppenName !== null)
}

/** Umkehrung: Gruppennamen → neue Ids. Ohne Gruppe bleibt die Regel zurück. */
export function regelnAufIds(gesichert, idNachGruppenName) {
  const wieder = []
  const verloren = []
  for (const { gruppenName, ...rest } of gesichert) {
    const grp = idNachGruppenName.get(gruppenName)
    if (grp) wieder.push({ ...rest, grp })
    else verloren.push(gruppenName)
  }
  return { wieder, verloren: [...new Set(verloren)] }
}

/** Exportiert und mit der Aufrufzeile als Parameter — für `schema-probe.test.ts`. */
export async function main(argv = process.argv.slice(2)) {
  const arg = argumente(argv)
  const sqlPfad = typeof arg.sql === 'string' ? arg.sql : ''
  if (!sqlPfad || !fs.existsSync(sqlPfad)) {
    console.error(sqlPfad ? `Die Datei ${sqlPfad} gibt es nicht.` : 'Welche Personen? --sql <Datei> fehlt.')
    console.error('Aufruf: node scripts/versammlung-zuruecksetzen.mjs --sql <personen.sql> [--cong <id>] [--wirklich]')
    process.exit(2)
  }
  // Neben dem SQL entstehen Dateien mit Namen und Prüfsummen — nie im Repo.
  try {
    zielGeprueft(path.dirname(sqlPfad))
  } catch {
    console.error(`${sqlPfad} liegt im Projektordner. Das Repo ist öffentlich — die Datei und was daneben entsteht gehören nicht hinein.`)
    process.exit(2)
  }
  const trocken = Boolean(arg.trocken) || !arg.wirklich
  const { url, key } = await zugangsdaten()
  const kuratiert = parseKuratiert(fs.readFileSync(sqlPfad, 'utf8'))
  if (kuratiert.persons.length === 0) {
    console.error(`Keine Personen im SQL gefunden (${sqlPfad}). Falscher Pfad?`)
    process.exit(1)
  }

  /*
   * **Gleichnamige abweisen, bevor irgendetwas gelöscht ist** (T110).
   *
   * Vor- und Nachname sind je Versammlung eindeutig (`persons_name_eindeutig`).
   * Ein SQL mit zwei „Paul Beispiel" darin ließe sich also gar nicht einspielen
   * — nur merkt man das erst beim Sammel-`insert`, und da sind die alten
   * Personen schon gelöscht. Was dann dasteht, ist eine leere Versammlung und
   * eine Fehlermeldung von PostgreSQL, in der die Namen nicht vorkommen.
   *
   * Deshalb hier, vor dem ersten Schreibzugriff, und mit den Namen. Behoben
   * wird es in der Quelle: NWS-Vornamen ergänzen („Paul sen."), dann
   * `build-personen-sql.mjs` neu laufen lassen.
   */
  const doppelt = gleichnamige(kuratiert.persons)
  if (doppelt.length > 0) {
    console.error(`\n${doppelt.length}× derselbe Name im SQL (${sqlPfad}):\n`)
    for (const liste of doppelt) {
      const namen = liste[0] ? personDisplayName(liste[0].fn, liste[0].ln) : ''
      console.error(`  ${namen} — ${liste.length} Personen: ${liste.map((p) => p.id).join(', ')}`)
    }
    console.error(
      '\nVor- und Nachname müssen je Versammlung eindeutig sein. In NWS den Vornamen\n' +
        'ergänzen (z. B. „Paul sen.") und build-personen-sql.mjs neu laufen lassen.\n' +
        'Es wurde nichts gelöscht und nichts geschrieben.\n',
    )
    process.exit(1)
  }

  const rest = restKlient(url, key)

  const cong = (await versammlungHolen(rest, arg)).id

  /*
   * **Erst alles lesen, dann etwas löschen** — und zwar nebeneinander.
   *
   * Die fünf Abfragen hängen nicht voneinander ab; nacheinander waren es fünf
   * Umläufe, bevor der erste Löschbefehl überhaupt hinausging. Als ein Block
   * gelesen steht auch beieinander, was dieses Skript über das Löschen hinweg
   * retten muss: die Konto-Verknüpfungen, die Anmelde-Links und der Grundplan
   * der Gruppen.
   */
  const [dbPersonen, members, dbLinks, services, dbGruppen, alleRegeln] = await Promise.all([
    rest(`persons?select=id,fn,ln,admin_vorgemerkt,zuteiler_vorgemerkt,priv_seit&congregation_id=eq.${cong}`),
    rest(`members?select=user_id,email,person_id&congregation_id=eq.${cong}`),
    rest(
      `anmelde_links?select=person_id,congregation_id,token_hash,code_hash,gueltig_bis,erstellt_at,gesendet_at,benutzt_at&congregation_id=eq.${cong}`,
    ),
    rest(`services?select=key&congregation_id=eq.${cong}`),
    rest(`groups?select=id,name,ohne_reinigung&congregation_id=eq.${cong}`),
    rest(`fs_rules?select=*&congregation_id=eq.${cong}`),
  ])

  /*
   * Alles, was mit den Personen und Gruppen geht und zurücksoll, wird auf den
   * Namen umgeschrieben und in Dateien neben dem SQL gehalten, bevor etwas
   * gelöscht ist (`gemerkt`). Der Dateiname trägt die Versammlung — die
   * Testversammlung nimmt dasselbe SQL.
   *
   * Bei den Gruppen-Treffpunkten: siehe `KASKADIERT`.
   */
  const datei = (art) => `${sqlPfad}.${cong}.${art}`
  const marke = datei('offen') // steht seit dem Löschen bis zum Ende
  const abgebrochen = dbPersonen.length === 0 || fs.existsSync(marke)
  const gemerkteArten = [] // was am Ende wieder weg muss
  const merken = (art, ausDb, schluessel, inDb) => {
    gemerkteArten.push(art)
    return gemerkt(datei(art), ausDb, { abgebrochen, schluessel, inDb, schreiben: !trocken })
  }
  const nameVon = (p) => personDisplayName(p.fn, p.ln)
  const nameNachId = new Map(dbPersonen.map((p) => [p.id, nameVon(p)]))
  const gruppenNachId = new Map(dbGruppen.map((g) => [g.id, g.name]))

  const konten = merken(
    'members.json',
    members
      .filter((m) => m.person_id && nameNachId.has(m.person_id))
      .map((m) => ({ userId: m.user_id, email: m.email, personName: nameNachId.get(m.person_id) })),
    (v) => v.userId || v.email,
  )
  const verknuepfungen = konten.alle
  const { alle: links, nachgeholt: linksNachgeholt } = merken('links.json', linksAufNamen(dbLinks, nameNachId), (l) => l.personName)
  const { alle: gruppenRegeln, nachgeholt: regelnNachgeholt } = merken(
    'fsrules.json',
    regelnAufNamen(alleRegeln, gruppenNachId),
    (r) => r.id,
  )
  const { alle: personenWerte } = merken(
    'personen.json',
    erhalteneWerte(dbPersonen, PERSON_ERHALTEN, nameVon),
    (p) => p.name,
    new Set(nameNachId.values()),
  )
  const { alle: gruppenWerte } = merken(
    'gruppen.json',
    erhalteneWerte(dbGruppen, GRUPPE_ERHALTEN, (g) => g.name),
    (g) => g.name,
    new Set(gruppenNachId.values()),
  )
  if (konten.nachgeholt) console.log(`(${konten.nachgeholt} Konto-Verknüpfung(en) aus vorherigem Lauf übernommen — er brach ab.)`)
  if (linksNachgeholt) console.log(`(${linksNachgeholt} Anmelde-Link(s) aus vorherigem Lauf übernommen — er brach ab.)`)
  if (regelnNachgeholt) console.log(`(${regelnNachgeholt} Gruppen-Treffpunkt(e) aus vorherigem Lauf übernommen — er brach ab.)`)
  // Erhaltene Werte, für die es im SQL niemanden mehr gibt.
  const sqlNamen = new Set(kuratiert.persons.map(nameVon))
  const vormerkungVerloren = personenWerte
    .filter((p) => (p.admin_vorgemerkt || p.zuteiler_vorgemerkt) && !sqlNamen.has(p.name))
    .map((p) => p.name)

  console.log(`Versammlung:  ${cong}`)
  console.log(`Löschen:      ${LEEREN.join(', ')}, groups, persons`)
  console.log(`Anlegen:      ${kuratiert.persons.length} Personen, ${kuratiert.groups.length} Gruppen`)
  console.log(`Konten:       ${members.length} (${verknuepfungen.length} Verknüpfung(en) über den Namen erhalten)`)
  for (const v of verknuepfungen) console.log(`              ${v.email || v.userId} → ${v.personName}`)
  if (links.length) console.log(`Links:        ${links.length} ausgegebene, gelten danach weiter`)
  console.log(`Dienste:      ${services.length ? `${services.length} vorhanden, bleiben` : 'keine → Standard anlegen'}`)
  if (gruppenRegeln.length) {
    console.log(`Treffpunkte:  ${gruppenRegeln.length} Gruppen-Regel(n) gesichert, werden wieder eingespielt`)
  }
  const vorgemerkt = personenWerte.filter((p) => p.admin_vorgemerkt || p.zuteiler_vorgemerkt).length
  if (vorgemerkt) console.log(`Vormerkungen: ${vorgemerkt} Person(en) für Admin oder Planer vorgemerkt, bleiben es`)

  if (trocken) {
    // Prüfen, ob jede erhaltene Verknüpfung im kuratierten Bestand landet.
    const namen = new Set(kuratiert.persons.map((p) => personDisplayName(p.fn, p.ln)))
    for (const v of verknuepfungen) {
      if (!namen.has(v.personName)) console.log(`  ! ${v.personName} fehlt im SQL — Konto bliebe unverknüpft.`)
    }
    // Dasselbe für die Gruppen-Treffpunkte: Eine Gruppe, die es im SQL nicht
    // mehr gibt, nimmt ihre Regel mit — das soll man vorher sehen.
    const { verloren } = regelnAufIds(gruppenRegeln, new Map(kuratiert.groups.map((g) => [g.name, g.id])))
    for (const name of verloren) {
      console.log(`  ! Gruppe „${name}" fehlt im SQL — ihr Treffpunkt ginge verloren.`)
    }
    for (const name of linksAufIds(links, new Map(kuratiert.persons.map((p) => [personDisplayName(p.fn, p.ln), p.id])), cong).verloren) {
      console.log(`  ! ${name} fehlt im SQL — der Link dieser Person ginge verloren.`)
    }
    for (const name of vormerkungVerloren) console.log(`  ! ${name} fehlt im SQL — die Vormerkung für Admin oder Planer ginge verloren.`)
    console.log('\nProbelauf: nichts geschrieben — zum Schreiben derselbe Aufruf mit --wirklich.')
    return
  }

  // 1) Transaktionale Daten leeren
  for (const t of LEEREN) {
    await rest(`${t}?congregation_id=eq.${cong}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
  }
  // Ab hier gilt nach einem Abbruch auch, was in den Dateien steht.
  fs.writeFileSync(marke, '')
  // 2) Personen (nullt per FK groups.overseer/assistant und members.person_id),
  //    dann Gruppen und Haushalte — die Haushalte zuletzt, denn bis hierher
  //    zeigt `persons.fam` noch auf sie.
  await rest(`persons?congregation_id=eq.${cong}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
  await rest(`groups?congregation_id=eq.${cong}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
  await rest(`households?congregation_id=eq.${cong}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })

  // 3) Gruppen, Haushalte und Personen frisch anlegen (feste IDs aus dem SQL)
  await rest('groups', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(kuratiert.groups.map((g) => ({
      id: g.id, congregation_id: cong, name: g.name, position: g.position,
      ...erhalten(gruppenWerte, g.name, GRUPPE_ERHALTEN),
    }))),
  })
  /*
   * Die Gruppen-Treffpunkte zurück — sofort nach den Gruppen, an denen sie
   * hängen (siehe `KASKADIERT`). Vorher als Zeile unmöglich: Der
   * Fremdschlüssel `fs_rules.grp` zeigt auf eine Gruppe, die es noch nicht
   * gibt.
   *
   * `upsert` statt `insert`: Der Versammlungstreffpunkt (`grp is null`) hat die
   * Kaskade überlebt und steht noch da. Träfe ein Lauf nach einem Teilabbruch
   * auf eine Regel, die schon zurückgeschrieben ist, wiese ein reines `insert`
   * den ganzen Sammelaufruf wegen des Primärschlüssels ab.
   */
  const { wieder, verloren } = regelnAufIds(
    gruppenRegeln,
    new Map(kuratiert.groups.map((g) => [g.name, g.id])),
  )
  if (wieder.length) {
    await rest('fs_rules', {
      method: 'POST',
      headers: { Prefer: 'return=minimal,resolution=merge-duplicates' },
      body: JSON.stringify(wieder.map((r) => ({ ...r, congregation_id: cong }))),
    })
  }

  // Die Haushalte stehen im Personen-SQL nicht als eigene Zeilen — dort ist ein
  // Haushalt nur die gemeinsame Id in `fam`. Seit er eine eigene Tabelle hat
  // (T105, mit Fremdschlüssel), muss er **vor** den Personen dastehen; sonst
  // weist die Datenbank jede Person mit Familie ab. Abgeleitet wird er aus
  // genau den Ids, die das SQL vergibt — erfunden wird nichts.
  const haushalte = [...new Set(kuratiert.persons.map((p) => p.fam).filter(Boolean))]
  if (haushalte.length) {
    await rest('households', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(haushalte.map((id) => ({ id, congregation_id: cong }))),
    })
  }
  await rest('persons', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(kuratiert.persons.map((p) => {
      const werte = erhalten(personenWerte, nameVon(p), PERSON_ERHALTEN)
      return {
        id: p.id, congregation_id: cong, fn: p.fn, ln: p.ln, role: p.role,
        female: p.female, priv: p.priv, grp: p.grp, fam: p.fam,
        ...werte, priv_seit: nurAktive(werte.priv_seit, p.priv),
      }
    })),
  })
  // 4) Aufseher/Gehilfe setzen
  for (const o of kuratiert.ovas) {
    await rest(`groups?id=eq.${o.groupId}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ overseer_id: o.overseer_id, assistant_id: o.assistant_id }),
    })
  }

  // 5) Konto→Person-Verknüpfung über den Namen wiederherstellen — über die
  //    Konto-Id. Nicht über die Adresse: Konten aus dem Anmelden per Link haben
  //    keine (`members.email` leer), und `email=eq.` träfe dann **alle** auf
  //    einmal, jedes zuletzt mit der Person des letzten.
  const idNachName = new Map(kuratiert.persons.map((p) => [personDisplayName(p.fn, p.ln), p.id]))
  let verknuepft = 0
  const unverknuepft = []
  // Gezählt wird, was getroffen hat: Ein Konto aus der Sicherung, das es nicht
  // mehr gibt, zählte bis zum 16.10.2026 als „erhalten".
  const ohneKonto = []
  for (const v of verknuepfungen) {
    const pid = idNachName.get(v.personName)
    if (!pid) { unverknuepft.push(v.personName); continue }
    // Eine Sicherung aus einem Lauf vor dem Umbau kennt nur die Adresse.
    const konto = v.userId ? `user_id=eq.${encodeURIComponent(v.userId)}` : `email=eq.${encodeURIComponent(v.email)}`
    if (!v.userId && !v.email) { unverknuepft.push(v.personName); continue }
    const getroffen = await rest(`members?${konto}&congregation_id=eq.${cong}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ person_id: pid }),
    })
    if (Array.isArray(getroffen) && getroffen.length > 0) verknuepft++
    else ohneKonto.push(v.personName)
  }

  // Die Anmelde-Links zeigen wieder auf ihre Person (siehe `linksAufNamen`).
  const { zeilen: linkZeilen, verloren: linksVerloren } = linksAufIds(links, idNachName, cong)
  if (linkZeilen.length) {
    await rest('anmelde_links', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(linkZeilen) })
  }

  // 6) Hilfsdienste sicherstellen (nur, wenn gar keine da sind)
  if (services.length === 0) {
    await rest('services', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(STANDARD_DIENSTE.map((d, i) => ({
        congregation_id: cong, key: d.key, name: d.name, count: d.count, groups: d.groups, position: i,
      }))),
    })
  }

  console.log(
    `\nFertig. ${kuratiert.persons.length} Personen, ${kuratiert.groups.length} Gruppen angelegt; ` +
      `${verknuepft} Konto-Verknüpfung(en) erhalten` +
      `${linkZeilen.length ? `, ${linkZeilen.length} Anmelde-Link(s) gelten weiter` : ''}.`,
  )
  if (unverknuepft.length) console.log(`Unverknüpft (Name nicht im SQL): ${unverknuepft.join(', ')}`)
  if (ohneKonto.length) console.log(`Unverknüpft (Konto nicht mehr da): ${ohneKonto.join(', ')}`)
  if (vormerkungVerloren.length) console.log(`Vormerkung für Admin/Planer verloren — Person nicht mehr im SQL: ${vormerkungVerloren.join(', ')}`)
  if (linksVerloren.length) console.log(`Link verloren — Person nicht mehr im SQL: ${linksVerloren.join(', ')}`)
  if (wieder.length) console.log(`${wieder.length} Gruppen-Treffpunkt(e) wieder eingespielt.`)
  if (verloren.length) {
    console.log(`Treffpunkt verloren — Gruppe nicht mehr im SQL: ${verloren.join(', ')}`)
  }
  // Erst jetzt weg: Bis hierher waren die Dateien die einzige Kopie. Die Marke
  // zuletzt — ohne sie gilt wieder die Datenbank.
  for (const art of [...gemerkteArten, 'offen']) fs.rmSync(datei(art), { force: true })
  /*
   * **Die Übergabeliste — vollständig.**
   *
   * Hier standen zwei der vier Schritte. Was dieses Skript leert, holt niemand
   * von selbst zurück: Die Abwesenheiten (`absences`) und die Treffpunkt-Wochen
   * (`fs_weeks`) stehen in `LEEREN`, ihre Importe aber in keiner Anleitung —
   * und so lief der Neuaufbau vom 17. September 2026 ohne sie durch. Gemerkt
   * hat es niemand: Die App plant dann gegen einen leeren Kalender und teilt
   * Verreiste ein.
   */
  console.log('\nNächste Schritte — alle fünf, sonst fehlt etwas:')
  // Die Abwesenheiten vor den Wochen (18.10.2026): Mit jeder Woche kommt der
  // feste Leiter des Wachtturm-Studiums hinein — oder, wo er fehlt, sein Vertreter.
  console.log('  1. node scripts/abwesenheiten-importieren.mjs --abwesenheiten <docx> --personen <csv>   (gelöscht, kommt aus NWS wieder)')
  console.log('  2. jw.org-Wochen holen (scripts/wochen-importieren.mjs oder „Holen" in der App)')
  console.log('  3. node scripts/wochenplanung-importieren.mjs --wochenuebersicht <docx> --personen <csv>   (Zuteilungen, Hilfsdienste, Reinigung)')
  console.log('  4. node scripts/treffpunkte-importieren.mjs --wochenuebersicht <docx> --personen <csv>   (die Leiter der Treffpunkte)')
  // Zuletzt: Der Vortragsplan ist führend und überschreibt, was Schritt 3 aus
  // NWS an Rednern, Themen und Liedern eingetragen hat (T122).
  console.log('  5. Vortragsplan in der App übernehmen          (Planung › Vortragsplan; die Vormerkungen sind gelöscht)')
  console.log('Die Skripte zuerst mit --trocken. Statt der Exporte geht --daten <ordner mit den NWS-Tabellen>.')
}

alsSkript(import.meta.url, main)
