#!/usr/bin/env node
/**
 * **T78 — der Mandanten-Nachweis.** Zwei Versammlungen, zwei echte Konten: Sieht
 * wirklich keines etwas vom anderen, Tabelle für Tabelle?
 *
 * Die Trennung ist seit dem ersten Schema angelegt (`RLS` über
 * `my_congregation_id()`), aber **nie gemessen** worden — es gab schlicht nichts
 * Fremdes, das man nicht sehen dürfte. Mit der Testversammlung aus
 * `testversammlung-anlegen.mjs` gibt es das.
 *
 * **Dieses Skript benutzt bewusst den ANON-Key, nicht den Service-Role-Key.**
 * Der Service-Key umgeht RLS; ein Nachweis damit wäre wertlos. Gemessen wird
 * genau das, was die App in der Hand hat: der öffentliche Schlüssel plus die
 * Anmeldung eines Nutzers. Der anon-Key steht ohnehin im Bundle jedes Besuchers.
 *
 * Drei Proben, in **beide** Richtungen (A→B und B→A):
 *
 *   1. **Lesen, Liste.** Jede Tabelle mit RLS wird abgefragt. Jede Zeile, die
 *      zurückkommt, muss die eigene Versammlung tragen.
 *   2. **Lesen, gezielt.** Bekannte Zeilen der *anderen* Seite werden über ihre
 *      Id geholt. Sie müssen leer zurückkommen. Das ist die schärfere Probe:
 *      Eine Liste könnte auch aus Zufall nichts Fremdes enthalten.
 *   3. **Schreiben.** Ein Einfügen in die fremde Versammlung muss abgewiesen
 *      werden, ein Ändern einer fremden Zeile null Zeilen treffen.
 *
 * **Zur Schreibprobe.** Sie fasst echte Daten an — deshalb so vorsichtig wie
 * möglich: Das Ändern schreibt den **vorhandenen** Wert zurück (`fn` auf sich
 * selbst; früher `tel`, dann `mail`), ist also auch bei kaputter Richtlinie folgenlos. Gelöscht wird
 * nichts: Ein erfolgreiches Löschen wäre nicht rückgängig zu machen, und
 * Einfügen und Ändern zeigen den Zugriff bereits. Eingefügt wird wie in der
 * App **ohne** `RETURNING`, und ob etwas ankam, sieht die Zielseite nach
 * (`bewerteEinfuegen`). Rutscht das Einfügen doch durch, räumt das Konto der
 * Zielversammlung die Zeile sofort wieder weg, und das Skript sagt es laut.
 *
 * ---------------------------------------------------------------- Aufruf ----
 *
 * **Einseitig ohne jede Angabe:** URL und Publishable-Key kommen aus
 * `.env.local`, das Konto B ist der Planer der Testversammlung aus ihrer
 * Kontendatei (`.env.probe`, siehe `testversammlung-anlegen.mjs`).
 *
 *   node scripts/mandanten-nachweis.mjs [--ohne-schreibproben]
 *
 * **Beidseitig** braucht es ein zweites Konto mit Kennwort in einer anderen
 * Versammlung (A). Seit dem 15.10.2026 hat kein Konto der echten Versammlung
 * eines (Anmelden per Link) — A ist deshalb eine **zweite Testversammlung**,
 * angelegt mit eigener Kontendatei und eigenen Adressen (alle vier, sonst
 * stießen sie auf die der ersten), und ihr Planer kommt über die Umgebung
 * dazu, nicht über die Befehlszeile: Argumente landen in der Verlaufsdatei der
 * Shell.
 *
 *   $env:NACHWEIS_A_MAIL    = "<Planer der zweiten Testversammlung>"
 *   $env:NACHWEIS_A_PASS    = "<aus deren Kontendatei>"
 *
 * Alles lässt sich wie bisher auch setzen (`SUPABASE_URL`,
 * `SUPABASE_ANON_KEY`, `NACHWEIS_B_MAIL`, `NACHWEIS_B_PASS`) — die Umgebung
 * geht vor.
 *
 * Rückgabewert 0 = alle Proben bestanden, 1 = mindestens eine nicht.
 */

import { alsSkript, anfrageKaputt, istDienstSchluessel, probeDatei, pruefKlient, wertAusEnvDatei } from './gemeinsam.mjs'

/* ===================== Was geprüft wird =================================== */

/**
 * Die Tabellen mit RLS. `spalte` ist die Spalte, an der die Zugehörigkeit
 * hängt; `keineZeilen` heißt: Hier darf **niemand** etwas sehen.
 * `keinZugriff` heißt mehr: Kein Client hat überhaupt ein Recht an der Tabelle,
 * die Abfrage wird abgewiesen (401/403) — das ist hier das Ergebnis.
 *
 * Die Liste steht hier und wird von `mandanten-nachweis.test.ts` gegen
 * `schema.sql` gehalten — eine neue Tabelle mit RLS, die hier fehlt, fällt
 * dadurch auf, statt still ungeprüft zu bleiben.
 */
export const RLS_TABELLEN = [
  { name: 'congregations', spalte: 'id' },
  { name: 'members', spalte: 'congregation_id' },
  { name: 'persons', spalte: 'congregation_id' },
  { name: 'households', spalte: 'congregation_id' },
  { name: 'groups', spalte: 'congregation_id' },
  { name: 'services', spalte: 'congregation_id' },
  { name: 'weeks', spalte: 'congregation_id' },
  { name: 'fs_rules', spalte: 'congregation_id' },
  { name: 'fs_weeks', spalte: 'congregation_id' },
  { name: 'gruppenbesuche', spalte: 'congregation_id' },
  // Vorgemerkte Vorträge (T122): nur Admin und Planer lesen — ein Mitglied
  // ohne Zuteilungsrecht sieht auch in der eigenen Versammlung keine Zeile.
  { name: 'vortraege', spalte: 'congregation_id' },
  // Vorgemerkte Termine (T242): Die ganze Versammlung liest.
  { name: 'anlaesse', spalte: 'congregation_id' },
  // Planer-Notizen: ebenso nur Admin und Planer.
  { name: 'planer_notizen', spalte: 'congregation_id' },
  // Einschränkungen für „Automatisch" und getrennte Paare: ebenso.
  { name: 'einschraenkungen', spalte: 'congregation_id' },
  { name: 'nicht_zusammen', spalte: 'congregation_id' },
  // Trolleys (T121): Termine liest die Versammlung; geschrieben werden sie nur
  // über die Edge Function `trolley`.
  { name: 'trolleys', spalte: 'congregation_id' },
  { name: 'trolley_termine', spalte: 'congregation_id' },
  { name: 'plaene', spalte: 'congregation_id' },
  { name: 'plan_eintraege', spalte: 'congregation_id' },
  // Die Anwesenden (T152): Die Versammlung liest, eintragen dürfen Saalordner,
  // Zoom-Ordner und wer zuteilt.
  { name: 'anwesenheit', spalte: 'congregation_id' },
  { name: 'tausch_anfragen', spalte: 'congregation_id' },
  // „Nein, danke" auf Ersatzgesuche (1.11.2026): nur die eigenen Zeilen des Kontos.
  { name: 'abgelehnte_gesuche', spalte: 'congregation_id' },
  { name: 'absences', spalte: 'congregation_id' },
  { name: 'notifications', spalte: 'congregation_id' },
  { name: 'confirmations', spalte: 'congregation_id' },
  { name: 'push_subscriptions', spalte: 'congregation_id' },
  // Versand-Tagebuch: RLS an, aber bewusst **ohne** Policy — das sperrt alles.
  // Nur die Edge Function kommt heran, und die arbeitet mit der Service-Role.
  { name: 'reminder_log', spalte: 'congregation_id', keineZeilen: true },
  // Zuteilungs-Tagebuch `assignment_log`: die eigene Versammlung darf **lesen**
  // — der Planen-Screen zeigt an, wann eine Zuteilung hinausging. Geschrieben
  // wird nur mit der Service-Role, deshalb steht es hier wie jede andere
  // Tabelle mit Mandanten-Spalte und nicht als „keine Zeilen".
  { name: 'assignment_log', spalte: 'congregation_id' },
  // Absagen (T126): nur Admin und Planer lesen, geschrieben nur vom Trigger an
  // `confirmations` — ein Mitglied ohne Zuteilungsrecht sieht keine Zeile.
  { name: 'absagen', spalte: 'congregation_id' },
  // Anmelde-Links (T121, Phase 8): der Admin liest die eigene Versammlung, die
  // Prüfsummen-Spalten niemand (Spaltenrechte) — gefragt wird deshalb nur die
  // Mandanten-Spalte, wie bei allen.
  { name: 'anmelde_links', spalte: 'congregation_id' },
  // Einmal-Codes: kein Recht für irgendeinen Client — nur `anmelden`.
  { name: 'anmelde_einmalcodes', spalte: 'congregation_id', keinZugriff: true },
  // Kalender-Abos: ebenso — nur `kalender`.
  { name: 'kalender_abos', spalte: 'congregation_id', keinZugriff: true },
  // Fehlversuche beim Anmelden: kein Recht für irgendeinen Client, nicht einmal
  // Lesen — abgewiesen ist hier das Ergebnis, nicht der Fehler (`keinZugriff`).
  { name: 'anmelde_fehlversuche', spalte: 'id', keinZugriff: true },
  // Fehlermeldungen von den Geräten (T171): Lesen darf nur der Admin der
  // eigenen Versammlung — und das Konto dieser Probe ist je Seite der Admin.
  // Deshalb wie jede andere Tabelle mit Mandanten-Spalte: Was zurückkommt, muss
  // die eigene Versammlung tragen. Geschrieben wird hier nicht (die
  // Schreibprobe fasst nur die Landmarken an); dass niemand in eine fremde
  // Versammlung melden kann, prüft `supabase/geraete-fehler-rechte.test.ts`
  // gegen eine echte Postgres.
  { name: 'geraete_fehler', spalte: 'congregation_id' },
]

/**
 * Tabellen, aus denen eine „Landmarke" der anderen Seite geholt wird — alle mit
 * einer Spalte `id` (die Kreuzprobe fragt nach ihr). Die Einladungscodes standen
 * bis zum Anmelden per Link hier (T121, Phase 8); die Anmelde-Links haben keine
 * eigene Id (eine Zeile je Person).
 */
export const LANDMARKEN = ['persons', 'groups', 'services', 'weeks']

/* ===================== Reine Bewertung (prüfbar) ========================== */

/**
 * Eine Liste bewerten: Trägt jede Zeile die eigene Versammlung?
 *
 * `null` als Ergebnis gibt es nicht — eine leere Liste ist bestanden. Wer aus
 * „nichts gefunden" auf „nicht geprüft" schließen will, sieht die Zahl daneben.
 */
export function bewerteListe(zeilen, spalte, eigeneId, keineZeilen = false) {
  if (keineZeilen) {
    return { ok: zeilen.length === 0, eigene: 0, fremd: zeilen.length, hinweis: 'gesperrt' }
  }
  const fremd = zeilen.filter((z) => z[spalte] !== eigeneId).length
  return { ok: fremd === 0, eigene: zeilen.length - fremd, fremd }
}

/**
 * Eine Schreibprobe bewerten. Abgewiesen ist, was die **Richtlinien** abweisen:
 * PostgREST meldet einen RLS-Verstoß beim Einfügen als 403/42501 (401 ohne
 * gültige Anmeldung), ein Ändern ohne passende Zeile trifft schlicht nichts
 * (leere Antwort).
 *
 * Jeder andere Fehlerstatus ist **kein** Urteil, sondern eine gescheiterte
 * Probe (`anfrageKaputt` in `gemeinsam.mjs`). Bis zum 26.9.2026 stand hier
 * `status >= 400` für „abgewiesen" — ein Einfügeversuch mit einer vertippten
 * Spalte bekam 400 und damit ein ✓ für die Mandantentrennung, ohne sie je
 * berührt zu haben.
 */
export function bewerteSchreiben(status, zeilen) {
  if (anfrageKaputt(status)) {
    return { ok: false, wie: `PROBE KAPUTT (${status}) — die Anfrage scheiterte selbst, kein Urteil über die Trennung` }
  }
  if (status >= 400) return { ok: true, wie: `abgewiesen (${status})` }
  const getroffen = Array.isArray(zeilen) ? zeilen.length : zeilen ? 1 : 0
  return getroffen === 0
    ? { ok: true, wie: 'null Zeilen getroffen' }
    : { ok: false, wie: `DURCHGELASSEN — ${getroffen} Zeile(n)` }
}

/**
 * Einen **Einfügeversuch** bewerten — geschrieben ohne `RETURNING`
 * (`return=minimal`), nachgesehen mit dem Konto der Zielversammlung
 * (`nachsehen` = dessen Antwort).
 *
 * Bis zum 26.9.2026 schrieb die Probe mit `return=representation` und urteilte
 * nach dem Status. PostgreSQL wendet die SELECT-Richtlinie aber auch auf die
 * `RETURNING`-Zeilen an: Eine Zeile in der fremden Versammlung darf der
 * Einfügende nicht zurücklesen, also kam 403 — auch dann, wenn die
 * INSERT-Richtlinie ein Loch gehabt hätte. Die App fügt ohne `RETURNING` ein
 * und käme durch dieses Loch; die Probe hätte „abgewiesen" gemeldet.
 * `mitgliedsrechte-probe` hat dieselbe Lektion schon gelernt (`bewerteVersuch`).
 *
 * Durchgelassen ist, was am Ziel **angekommen** ist — und ebenso ein Erfolg
 * (2xx), den das Ziel nicht findet: Ein bestätigtes Einfügen in die fremde
 * Versammlung ist das Loch selbst, wo auch immer die Zeile liegt.
 */
export function bewerteEinfuegen(status, nachsehen) {
  if (anfrageKaputt(status)) {
    return { ok: false, kaputt: true, wie: `PROBE KAPUTT (${status}) — die Anfrage scheiterte selbst, kein Urteil über die Trennung` }
  }
  if (nachsehen.status >= 400) {
    return { ok: false, kaputt: true, wie: `PROBE KAPUTT — Nachsehen scheiterte (${nachsehen.status}), kein Urteil über die Trennung` }
  }
  const angekommen = Array.isArray(nachsehen.daten) && nachsehen.daten.length > 0
  if (angekommen) return { ok: false, angekommen, wie: `DURCHGELASSEN — die Zeile liegt in der anderen Versammlung (HTTP ${status})` }
  if (status < 400) return { ok: false, angekommen, wie: `DURCHGELASSEN — eingefügt (HTTP ${status}), am Ziel aber nicht zu sehen` }
  return { ok: true, angekommen, wie: `abgewiesen (${status})` }
}

/**
 * Eine Abfrage **ohne Anmeldung** bewerten. Dicht ist eine Tabelle, an der
 * `anon` kein Recht hat (42501, bei PostgREST ein 401). Ein 401 ohne diesen
 * Code heißt, dass schon der Schlüssel nicht gilt — dann ist nichts gemessen.
 * Zeilen, die ankommen, sind ein Durchfall.
 */
export function bewerteOhneAnmeldung(status, daten) {
  if (status < 400) return { gemessen: true, zeilen: Array.isArray(daten) ? daten.length : 0 }
  return { gemessen: !anfrageKaputt(status) && daten?.code === '42501', zeilen: 0 }
}

/* ===================== Zugang ============================================= */

/**
 * URL, Schlüssel und das Konto B — aus der Umgebung, sonst wie bei
 * `mitgliedsrechte-probe.mjs` aus `.env.local` und der Kontendatei der
 * Testversammlung (`PROBE_DATEI`). Bis zum 16.10.2026 musste alles in der
 * Umgebung stehen, und das Kennwort von B „gab das Anlege-Skript aus" — das tut
 * es seit dem 5.10. nicht mehr, es steht in der Kontendatei.
 *
 * A ist **optional**. Ohne das zweite Konto läuft der Teil, der allein messbar
 * ist: Sieht B irgendwo etwas, das nicht B gehört?
 */
function umgebung() {
  const env = process.env
  const ausKonten = (name) => wertAusEnvDatei(name, [probeDatei()])
  const z = {
    url: env.SUPABASE_URL || wertAusEnvDatei('VITE_SUPABASE_URL'),
    anon: env.SUPABASE_ANON_KEY || wertAusEnvDatei('VITE_SUPABASE_ANON_KEY'),
    bMail: env.NACHWEIS_B_MAIL || ausKonten('PROBE_PLANER_MAIL'),
    bPass: env.NACHWEIS_B_PASS || ausKonten('PROBE_PLANER_PASS'),
  }
  const fehlt = Object.entries({
    'SUPABASE_URL (oder VITE_SUPABASE_URL in .env.local)': z.url,
    'SUPABASE_ANON_KEY (oder VITE_SUPABASE_ANON_KEY in .env.local)': z.anon,
    'NACHWEIS_B_MAIL (oder die Kontendatei der Testversammlung)': z.bMail,
    'NACHWEIS_B_PASS (ebenso)': z.bPass,
  })
    .filter(([, wert]) => !wert)
    .map(([name]) => name)
  if (fehlt.length) {
    console.error(`Fehlt: ${fehlt.join(', ')}\n\nAufruf siehe Kopf dieser Datei.`)
    process.exit(2)
  }
  if (istDienstSchluessel(z.anon, env)) {
    console.error('Der anon-Schlüssel ist ein Dienst-Schlüssel. Der umgeht RLS — der Nachweis wäre wertlos.')
    process.exit(2)
  }
  return z
}

/** Anmelden wie die App: Kennwort gegen `/auth/v1/token`, dann mit dem Token. */
async function anmelden(url, anon, mail, pass) {
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mail, password: pass }),
  })
  if (!res.ok) throw new Error(`Anmeldung ${mail} fehlgeschlagen (${res.status}): ${await res.text()}`)
  const { access_token: token } = await res.json()

  /** PostgREST **als dieser Nutzer** — RLS greift. */
  const rest = pruefKlient(url, anon, token)

  const { status, daten: mitglied } = await rest('members?select=congregation_id,admin')
  // Ein Fehler hier hieße sonst „in keiner Versammlung" — die falsche Spur.
  if (status >= 400) throw new Error(`${mail}: members nicht lesbar (${status}): ${JSON.stringify(mitglied)}`)
  const eigene = mitglied?.[0]?.congregation_id
  if (!eigene) throw new Error(`${mail} ist in keiner Versammlung (members leer).`)
  const { daten: cong } = await rest(`congregations?select=name&id=eq.${eigene}`)
  return { mail, rest, eigene, planer: Boolean(mitglied[0].admin), name: cong?.[0]?.name ?? '?' }
}

/* ===================== Ausführung ========================================= */

const HAKEN = (ok) => (ok ? '✓' : '✗')

/** Exportiert und mit der Aufrufzeile als Parameter — für `schema-probe.test.ts`. */
export async function main(arg = process.argv.slice(2)) {
  const schreibproben = !arg.includes('--ohne-schreibproben')
  const { url, anon, bMail, bPass } = umgebung()

  const b = await anmelden(url, anon, bMail, bPass)
  const beidseitig = Boolean(process.env.NACHWEIS_A_MAIL && process.env.NACHWEIS_A_PASS)
  const a = beidseitig ? await anmelden(url, anon, process.env.NACHWEIS_A_MAIL, process.env.NACHWEIS_A_PASS) : null

  if (a) console.log(`A: ${a.mail}\n   „${a.name}" ${a.eigene}${a.planer ? ' · Planer' : ' · kein Planer'}`)
  console.log(`B: ${b.mail}\n   „${b.name}" ${b.eigene}${b.planer ? ' · Planer' : ' · kein Planer'}\n`)

  if (!a) {
    console.log('Einseitig: NACHWEIS_A_MAIL/_PASS fehlen. Geprüft wird nur, ob B irgendwo')
    console.log('Fremdes sieht — die gezielten Proben und die Schreibproben brauchen beide Konten.\n')
  }
  if (a && a.eigene === b.eigene) {
    console.error('Beide Konten gehören derselben Versammlung — so ist nichts zu messen.')
    process.exit(2)
  }
  if (a && (!a.planer || !b.planer)) {
    console.log('Hinweis: Die Schreibprobe ist nur aussagekräftig, wenn beide Konten Planer sind —')
    console.log('sonst scheitert das Schreiben schon am fehlenden Recht, nicht an der Trennung.\n')
  }

  let fehler = 0
  const zeile = (ok, text) => {
    if (!ok) fehler++
    console.log(`  ${HAKEN(ok)} ${text}`)
  }

  // ---- 0) Kontrollprobe: gar nicht angemeldet -----------------------------
  // Ohne diese Probe bliebe die Frage offen, ob die Zahlen unten überhaupt
  // etwas messen: Eine Abfrage, die jedem nichts liefert, sähe genauso aus wie
  // eine, die richtig filtert. Hier muss **überall** null herauskommen — mit
  // demselben öffentlichen Schlüssel, den jeder Besucher im Bundle findet.
  console.log('Was der anon-Key ohne Anmeldung sieht (muss überall null sein):')
  let anonZeilen = 0
  // Eine gescheiterte Abfrage zählt nicht als „null Zeilen": Sie hat nichts
  // gesehen, weil sie gar nicht gefragt hat (`bewerteOhneAnmeldung`).
  const nichtGemessen = []
  // Derselbe Klient wie unten, nur ohne Nutzer-Token: Der anon-Schlüssel weist
  // sich selbst aus — genau das, was ein Besucher in der Hand hat.
  const ohneAnmeldung = pruefKlient(url, anon, anon)
  for (const t of RLS_TABELLEN) {
    const { status, daten } = await ohneAnmeldung(`${t.name}?select=${t.spalte}&limit=1000`)
    const e = bewerteOhneAnmeldung(status, daten)
    if (!e.gemessen) nichtGemessen.push(`${t.name} (${status})`)
    anonZeilen += e.zeilen
  }
  zeile(
    anonZeilen === 0 && nichtGemessen.length === 0,
    `${String(RLS_TABELLEN.length).padStart(2)} Tabellen → ${anonZeilen} Zeilen` +
      (nichtGemessen.length ? ` — PROBE KAPUTT, nicht gemessen: ${nichtGemessen.join(', ')}` : ''),
  )
  console.log()

  // ---- 1) Lesen, Liste ----------------------------------------------------
  for (const seite of a ? [a, b] : [b]) {
    console.log(`Was „${seite.name}" beim Abfragen aller Tabellen sieht:`)
    for (const t of RLS_TABELLEN) {
      const { status, daten } = await seite.rest(`${t.name}?select=${t.spalte}&limit=1000`)
      if (status >= 400) {
        const gesperrt = t.keinZugriff && !anfrageKaputt(status)
        zeile(gesperrt, `${t.name.padEnd(19)} ${gesperrt ? `abgewiesen (${status}) — gesperrt` : `Abfrage scheiterte (${status})`}`)
        continue
      }
      const e = bewerteListe(daten ?? [], t.spalte, seite.eigene, t.keineZeilen)
      zeile(e.ok, `${t.name.padEnd(19)} ${e.eigene} eigene · ${e.fremd} fremde${e.hinweis ? ` (${e.hinweis})` : ''}`)
    }
    console.log()
  }

  // ---- 2) Lesen, gezielt --------------------------------------------------
  // Die Landmarken holt sich jede Seite aus ihrem eigenen Bestand; gesucht wird
  // dann über Kreuz. Ohne diesen Schritt bewiese eine leere Liste wenig.
  const landmarken = async (seite) => {
    const out = []
    for (const name of LANDMARKEN) {
      const { status, daten } = await seite.rest(`${name}?select=id&limit=1`)
      // Still übergangen, fiele mit der Landmarke die ganze Kreuzprobe weg.
      if (status >= 400) {
        zeile(false, `${name.padEnd(19)} Landmarke von „${seite.name}" nicht lesbar (${status}) — PROBE KAPUTT`)
        continue
      }
      if (daten?.[0]?.id) out.push({ name, id: daten[0].id })
    }
    return out
  }
  const marken = { a: a ? await landmarken(a) : [], b: await landmarken(b) }

  const kreuzproben = a
    ? [
        [a, marken.b, b.name],
        [b, marken.a, a.name],
      ]
    : []
  for (const [seite, fremde, wessen] of kreuzproben) {
    console.log(`Kann „${seite.name}" bekannte Zeilen von „${wessen}" gezielt holen?`)
    for (const m of fremde) {
      const { status, daten } = await seite.rest(`${m.name}?select=id&id=eq.${m.id}`)
      const leer = status < 400 && Array.isArray(daten) && daten.length === 0
      zeile(leer, `${m.name.padEnd(19)} ${m.id} → ${leer ? 'nichts' : `${status}: ${JSON.stringify(daten)}`}`)
    }
    console.log()
  }

  // ---- 3) Schreiben -------------------------------------------------------
  if (a && schreibproben) {
    const lauf = Date.now()
    for (const [seite, ziel] of [
      [a, b],
      [b, a],
    ]) {
      console.log(`Kann „${seite.name}" in „${ziel.name}" schreiben?`)

      // a) Einfügen — wie die App **ohne** `RETURNING`, nachgesehen wird beim
      //    Ziel (siehe `bewerteEinfuegen`). Die Kennung vergibt die Probe
      //    selbst, damit das Ziel die Zeile findet. Der Name ist absichtlich
      //    unübersehbar und je Lauf eindeutig: Entsteht doch eine Zeile und
      //    scheitert das Aufräumen, sieht man sofort, was sie ist — und ein Rest
      //    aus einem früheren Lauf stößt nicht an `persons_name_eindeutig`.
      const probeId = crypto.randomUUID()
      const probe = { id: probeId, congregation_id: ziel.eigene, fn: 'NACHWEIS', ln: `BITTE-LOESCHEN-${lauf}`, role: 'verkuendiger' }
      const ein = await seite.rest('persons', 'POST', probe, 'return=minimal')
      const nachsehen = await ziel.rest(`persons?select=id&id=eq.${probeId}`)
      const e1 = bewerteEinfuegen(ein.status, nachsehen)
      zeile(e1.ok, `persons einfügen      → ${e1.wie}`)
      // Aufgeräumt wird vom Ziel: Es sieht die Zeile und darf sie als Planer
      // löschen. Auch nach einer kaputten Probe — scheiterte nur das
      // Nachsehen, kann sie trotzdem angekommen sein. Mit `RETURNING`, damit
      // „gelöscht" heißt, dass wirklich eine Zeile weg ist — nur der Kennung:
      // `RETURNING *` verlangte die gesperrte Adresse und ließe das ganze
      // Löschen scheitern.
      if (!e1.ok) {
        const weg = await ziel.rest(`persons?id=eq.${probeId}&select=id`, 'DELETE', undefined, 'return=representation')
        const geloescht = weg.status < 400 && Array.isArray(weg.daten) && weg.daten.length > 0
        if (geloescht) {
          console.log(`    (die eingefügte Zeile ${probeId} wurde sofort wieder gelöscht)`)
        } else if (e1.angekommen || ein.status < 400 || weg.status >= 400) {
          console.log(`    !! Zeile ${probeId} steht womöglich noch in „${ziel.name}" — bitte mit dem Service-Key löschen !!`)
        }
      }

      // b) Ändern — und zwar auf den **vorhandenen** Wert. Selbst wenn die
      //    Richtlinie nachgibt, ändert sich dadurch nichts an echten Daten.
      const marke = (ziel === b ? marken.b : marken.a).find((m) => m.name === 'persons')
      if (marke) {
        // Den vorhandenen Wert **sicher** kennen, bevor geschrieben wird. Hier
        // stand `?? ''`: Scheiterte das Lesen, ging ein leerer Wert hinaus — und
        // hätte die Richtlinie ein Loch, wäre die echte Angabe weg gewesen.
        //
        // Der Vorname, nicht die Adresse: Die liest seit dem 29.10.2026 niemand
        // mehr über die Tabelle (Spaltenrechte), auch der Admin nicht. Zurück
        // kommt nur die Kennung — ein `RETURNING *` scheiterte an derselben
        // Sperre, und ein 403 hieße dann „abgewiesen", ohne dass die Richtlinie
        // gefragt worden wäre.
        const ist = await ziel.rest(`persons?select=fn&id=eq.${marke.id}`)
        const vorhanden = Array.isArray(ist.daten) ? ist.daten[0] : undefined
        if (ist.status >= 400 || !vorhanden) {
          zeile(false, `persons ändern        → nicht versucht: vorhandener Wert nicht lesbar (${ist.status}) — PROBE KAPUTT`)
        } else {
          const aend = await seite.rest(`persons?id=eq.${marke.id}&select=id`, 'PATCH', { fn: vorhanden.fn })
          const e2 = bewerteSchreiben(aend.status, aend.daten)
          zeile(e2.ok, `persons ändern        → ${e2.wie}`)
        }
      }
      console.log()
    }
  } else if (a) {
    console.log('Schreibproben übersprungen (--ohne-schreibproben).\n')
  }

  if (fehler === 0) {
    console.log(
      a
        ? 'Alle Proben bestanden: Die beiden Versammlungen sehen einander nicht.'
        : `Alle einseitigen Proben bestanden: „${b.name}" sieht in keiner Tabelle etwas Fremdes.\n` +
            'Für den vollen Nachweis fehlen NACHWEIS_A_MAIL/_PASS — der Planer einer zweiten\n' +
            'Testversammlung (siehe Kopf dieser Datei). Damit kommen die gezielten Proben\n' +
            'und die Schreibproben in beide Richtungen dazu.',
    )
    return
  }
  console.log(`${fehler} Probe(n) NICHT bestanden — siehe die Zeilen mit ✗.`)
  process.exitCode = 1
}

alsSkript(import.meta.url, main)
