#!/usr/bin/env node
/**
 * Abwesenheiten aus New World Scheduler → Versammlung.app.
 *
 * **Warum es dieses Skript gibt.** Die Abwesenheiten standen bisher nur in NWS.
 * In die App kam nie eine — es gab schlicht keinen Weg dorthin —, und der
 * Personen-Neuaufbau (`build-personen-sql.mjs`) löschte die von Hand erfassten
 * obendrein mit. Die Planung liest `absences` aber versammlungsweit: Wer
 * verreist ist, soll gar nicht erst eingeteilt werden. Ohne diesen Import
 * plant die App also gegen einen leeren Kalender.
 *
 * **Zwei Quellen.** Der Export „Person Abwesenheiten" (docx, seit 8.11.2026 —
 * NWS lässt sich seit dem 20.10. nicht mehr entschlüsseln) mit der
 * Personenliste (CSV), über die jeder Name an seine NWS-Id kommt. Er nennt jede
 * Abwesenheit, die ab seinem Monat endet; mit `--nws-gilt` wird deshalb auch
 * gelöscht, was in diesem Fenster nur in der App steht (`nurInDerApp`). Oder
 * die entschlüsselten Tabellen (`--daten`):
 *
 * `AwayPeriods` — NWS' „Abwesend"-Zeiträume (Person, von, bis).
 * Daneben führt NWS `UnavailablePeriods` („nicht verfügbar"): fachlich etwas
 * anderes (jemand ist da, kann aber keine Aufgabe übernehmen), für die Planung
 * jedoch dieselbe Folge. Die App kennt nur einen Begriff, deshalb sind sie mit
 * `--auch-unverfuegbar` zusätzlich einzulesen — voreingestellt aus, weil in
 * diesem Bestand fast alle davon Vergangenheit sind.
 *
 * **Person statt Konto.** Eine Abwesenheit gehört der Person; das Konto
 * (`user_id`) bleibt **leer** — der Import hat keinen Ersteller, und die
 * meisten Verkündiger haben gar kein Konto. Das setzt eine `absences`-Tabelle
 * mit `person_id` und nullbarer `user_id` voraus
 * (user_id NULL-bar + Schreibrecht über die eigene Person). Ohne sie weist die
 * Datenbank jede Zeile ab; das Skript sagt dann genau das.
 *
 * Trüge der Import ersatzweise das Konto des Planers ein, stünden dessen „Deine
 * Einträge" voll mit den Abwesenheiten der ganzen Versammlung.
 *
 * **Zuordnung.** Über die stabile Id: Die App-Person trägt
 * `uuid5("person:<NWS-ID>")` (so vergibt sie `build-personen-sql.mjs`). Damit
 * trifft auch eine Namensdublette die richtige Person. Eine in der App von Hand
 * angelegte Person trägt diese Id nicht; sie wird über den Namen gefunden, wenn
 * er eindeutig ist (`personenFinder`). Wer in der App fehlt oder mehrdeutig
 * ist, wird gemeldet und übersprungen — nie geraten.
 *
 * **Zweimal laufen lassen schadet nicht.** Vorhandene Zeilen werden an
 * (Person, von, bis) erkannt und übersprungen; das gilt auch für Einträge, die
 * jemand selbst in der App erfasst hat.
 *
 * **Überlappendes wird zusammengefasst.** NWS behält beim Ändern die alte Zeile
 * (`10.–30.08.` neben `10.–31.08.`) und kennt Zeiträume, die ganz in einem
 * anderen liegen. Was sich überschneidet oder lückenlos anschließt, kommt als
 * **eine** Abwesenheit in die App — siehe `verschmelzeZeitraeume`.
 *
 * ---------------------------------------------------------------- Aufruf ----
 *
 *   node scripts/abwesenheiten-importieren.mjs \
 *     --abwesenheiten "<…> November 2026 Person Abwesenheiten Alle Gruppen - Alle.docx" \
 *     --personen "<…> NWS Desktop Personen (N).csv" \
 *     [--cong <congregation-id>] [--ab 2026-11-08] [--nws-gilt] [--trocken]
 *
 *   node scripts/abwesenheiten-importieren.mjs \
 *     --daten C:\DATA\Claude\nws-export\MyData-decrypted \
 *     [--cong <congregation-id>] [--ab 2026-08-22] [--auch-unverfuegbar] [--trocken]
 *
 * `--nws-gilt` löscht, was der Export nicht führt (nur mit `--abwesenheiten`) —
 * was jemand in der App eingetragen hat, erst mit `--auch-eingetragene`.
 *
 * **Nichts vorher setzen.** Die Projekt-URL holt sich das Skript aus
 * `.env.local` (`VITE_SUPABASE_URL`), und nach dem Schlüssel fragt es, wenn
 * keiner in der Umgebung steht — verdeckt, mit dem Link aufs Dashboard daneben.
 * Wer `SUPABASE_SECRET_KEY` gesetzt hat, wird nicht gefragt.
 *
 * `--ab`      früheste Bis-Datum, das noch importiert wird (Vorgabe: heute).
 *             Vergangenes bleibt sonst draußen — an der Planung ändert es
 *             nichts; nur die Auswertung (T126) rechnet damit, wer fehlte.
 *             Früher als ein Jahr zurück geht es nicht (T125): Danach räumt
 *             die Datenbank Abwesenheiten (bis zum 17.10.2026 acht Wochen).
 * `--trocken` zeigt nur, was geschähe, und schreibt nichts.
 *
 * Der **Service-Role-Key** umgeht RLS und darf niemals in die App oder ins
 * Repository. Personenbezogene Daten — Ausgaben nicht einchecken.
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  alsSkript,
  appCodeBereit,
  argumente,
  ladeTabellen,
  nichtVorDerFrist,
  restKlient,
  versammlungHolen,
  zugangsdaten,
} from './gemeinsam.mjs'
import { abwesenheitenAusExport, csvLesen, docxDokument, exportNamensAufloeser, monatAusDateiname, namensForm } from './nws-exporte.mjs'
import { lebend, nameAufloeser, nurDatum, personIdAufloeser } from './nws-personen.mjs'
import { uuid5 } from './wochenplanung-importieren.mjs'

/* ===================== NWS lesen ========================================== */

/**
 * Zeiträume aus einer NWS-Tabelle (AwayPeriods/UnavailablePeriods) einsammeln:
 * `a` = Person, `b` = von, `c` = bis. Gelöschte fallen weg — ihre Daten stehen
 * nur noch im `log`-Text, und was jemand gelöscht hat, will er nicht zurück.
 *
 * Verdrehte Zeiträume (bis vor von) kommen als `verdreht` heraus statt still
 * korrigiert zu werden: Sie bedeuten in NWS nichts Bestimmtes, und ein geratener
 * Zeitraum sperrt eine Person für Wochen. Reine Funktion.
 */
export function sammleZeitraeume(rows, herkunft) {
  const out = []
  const verdreht = []
  for (const r of lebend(rows ?? [])) {
    const von = nurDatum(r.b)
    const bis = nurDatum(r.c)
    if (!r.a || !von || !bis) continue
    if (bis < von) { verdreht.push({ ref: r.a, von, bis, herkunft }); continue }
    out.push({ ref: r.a, von, bis, herkunft })
  }
  return { zeitraeume: out, verdreht }
}

/* ===================== Abgleich mit der App =============================== */

/** Schlüssel einer Abwesenheit: dieselbe Person, dieselben zwei Daten. */
export function abwSchluessel(personId, von, bis) {
  return `${personId}|${von}|${bis}`
}

/** Der Tag nach `iso` (ISO). Für „schließt lückenlos an". */
function tagDanach(iso) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Zeiträume **einer Person** zusammenfassen: Was sich überschneidet oder
 * lückenlos aneinander anschließt, ist eine Abwesenheit.
 *
 * **Warum das sein muss.** NWS behält beim Ändern die alte Zeile. Im Livebestand
 * stand eine ganze Familie mit `10.08.→30.08.` (Zeitstempel Januar) **und**
 * `10.08.→31.08.` (ein Tag drangehängt, Zeitstempel Ende Januar), beide lebend.
 * Dazu kommen Zeiträume, die ganz in einem anderen liegen (`01.–28.12.` und
 * `11.–21.12.`, sogar mit demselben Zeitstempel). Ohne Zusammenfassen stünden
 * zwei fast gleiche Einträge in der App — beim Betroffenen unter „Deine
 * Einträge", und niemand wüsste, welcher gilt.
 *
 * **Warum die Vereinigung und nicht „die neuere gewinnt".** Abwesend ist ein
 * Ja/Nein je Tag; zwei überlappende Zeiträume können nichts Verschiedenes
 * behaupten. Die Vereinigung ist die einzige Lesart, die keinen Tag verliert —
 * am Zeitstempel zu entscheiden hieße raten, welche Zeile die gepflegte ist
 * (bei den enthaltenen Zeiträumen ist er sogar identisch).
 *
 * Deterministisch: dieselbe Quelle ergibt denselben Zeitraum, ein zweiter Lauf
 * findet ihn also als „schon vorhanden" wieder. Reine Funktion.
 */
export function verschmelzeZeitraeume(liste) {
  const sortiert = [...liste].sort((a, b) => a.von.localeCompare(b.von) || a.bis.localeCompare(b.bis))
  const out = []
  for (const z of sortiert) {
    const letzter = out[out.length - 1]
    if (letzter && z.von <= tagDanach(letzter.bis)) {
      if (z.bis > letzter.bis) letzter.bis = z.bis
      letzter.verschmolzen = (letzter.verschmolzen ?? 0) + 1
      continue
    }
    out.push({ ...z })
  }
  return out
}

/**
 * **NWS-Referenz → App-Person.** Zuerst über die stabile Id (`personIdOf`).
 * Trägt keine Person sie, zählt der Name — nur unter den App-Personen, deren Id
 * zu keiner NWS-Person gehört (in der App angelegt), und nur, wenn NWS den
 * Namen höchstens einmal führt. Sonst steht er in `mehrdeutig`.
 *
 * `nwsPersonen`: je Person `{ id (App-Id aus der NWS-Id), namen }`. Reine Funktion.
 */
export function personenFinder({ personIdOf, nameOf, appPersonen, nwsPersonen }) {
  const schluessel = (text) => namensForm(text).toLowerCase()
  const appIds = new Set(appPersonen.map((p) => p.id))
  const nwsIds = new Set(nwsPersonen.map((p) => p.id))
  const nachName = (liste) => {
    const out = new Map()
    for (const [name, id] of liste) {
      const k = schluessel(name)
      if (!k) continue
      if (!out.has(k)) out.set(k, new Set())
      out.get(k).add(id)
    }
    return out
  }
  const eigene = nachName(appPersonen.filter((p) => !nwsIds.has(p.id)).map((p) => [`${p.fn ?? ''} ${p.ln ?? ''}`, p.id]))
  const inNws = nachName(nwsPersonen.flatMap((p) => p.namen.map((n) => [n, p.id])))
  const mehrdeutig = new Set()
  const finde = (ref) => {
    const id = personIdOf(ref)
    if (id && appIds.has(id)) return id
    const name = nameOf(ref)
    const k = schluessel(name ?? '')
    const treffer = eigene.get(k)
    if (!treffer) return id
    if (treffer.size > 1 || (inNws.get(k)?.size ?? 0) > 1) {
      mehrdeutig.add(name)
      return id
    }
    return [...treffer][0]
  }
  return { finde, mehrdeutig }
}

/**
 * Was tatsächlich einzufügen ist.
 *
 * `vorhanden` sind die Schlüssel der schon gespeicherten Abwesenheiten (auch
 * die von Hand erfassten), `appIds` die Personen, die es in der App gibt.
 *
 * Der Reihe nach — und diese Reihenfolge ist Absicht:
 *
 *   1. `ohnePerson` — NWS-Person ohne App-Person (Zuzug, noch nicht importiert).
 *   2. **zusammenfassen** je Person (siehe `verschmelzeZeitraeume`). Vor dem
 *      Datumsfilter, denn ein vergangener Zeitraum kann einen laufenden
 *      verlängern (`01.–05.08.` + `06.–30.08.` = eine Abwesenheit bis Ende).
 *   3. `vergangen` — endet vor `ab`; ändert an der Planung nichts mehr.
 *   4. `doppelt` — steht schon da (aus einem früheren Lauf oder von Hand).
 */
export function planeImport(zeitraeume, vorhanden, appIds, personIdOf, ab) {
  const zaehler = { vergangen: 0, ohnePerson: 0, doppelt: 0, verschmolzen: 0 }
  const fehlende = new Set()

  const jePerson = new Map()
  for (const z of zeitraeume) {
    const personId = personIdOf(z.ref)
    if (!personId || !appIds.has(personId)) {
      zaehler.ohnePerson++
      fehlende.add(z.ref)
      continue
    }
    // Nach der **App-Person** gruppieren, nicht nach der NWS-Referenz: Dieselbe
    // Person kommt je nach Quelltabelle als volle ID oder als „<cid>-<mid>"
    // daher — nach der rohen Referenz stünden ihre Zeiträume in zwei Töpfen und
    // überlappten sich fröhlich weiter.
    if (!jePerson.has(personId)) jePerson.set(personId, [])
    jePerson.get(personId).push({ ...z, personId })
  }

  const neu = []
  const gesehen = new Set(vorhanden)
  // Jeder Zeitraum, den NWS ab `ab` führt — neu oder schon gespeichert. Was in
  // der App außerhalb davon steht, kennt NWS nicht (`nurInDerApp`).
  const nws = new Set()
  for (const liste of jePerson.values()) {
    for (const z of verschmelzeZeitraeume(liste)) {
      zaehler.verschmolzen += z.verschmolzen ?? 0
      if (z.bis < ab) { zaehler.vergangen++; continue }
      const key = abwSchluessel(z.personId, z.von, z.bis)
      nws.add(key)
      if (gesehen.has(key)) { zaehler.doppelt++; continue }
      gesehen.add(key)
      neu.push({ ref: z.ref, personId: z.personId, von: z.von, bis: z.bis, herkunft: z.herkunft })
    }
  }
  neu.sort((a, b) => a.von.localeCompare(b.von))
  return { neu, ...zaehler, fehlende: [...fehlende], nws }
}

/**
 * **Was nur in der App steht** — gespeicherte Abwesenheiten, die NWS so nicht
 * (mehr) führt: eine ältere Fassung eines Zeitraums, den NWS seither geändert
 * hat, oder einer, den NWS gelöscht hat (Betreiber 8.11.2026: „die nws exporte
 * zählen, wenn es abweichungen gibt").
 *
 * Nur mit dem Export: Er nennt **jede** Abwesenheit ab seinem Monat — die
 * entschlüsselten Tabellen nicht, NWS räumt dort Beendetes ab. Und nur, was in
 * sein Fenster fällt (endet ab `fensterAb`), bei Personen, die er führt
 * (`gelistet`): Was davor endete oder wen er nicht kennt, darüber sagt er
 * nichts. Reine Funktion.
 *
 * **Was in der App eingetragen wurde, ist nicht dabei** (`user_id` gesetzt —
 * der Import trägt es nie ein): Ein Urlaub, den jemand selbst gemeldet hat,
 * kennt NWS nicht, und gelöscht teilte die Planung ihn wieder ein. Nur mit
 * `auchEingetragene` (Aufruf: `--auch-eingetragene`).
 */
export function nurInDerApp(vorhandenRows, nws, gelistet, fensterAb, { auchEingetragene = false } = {}) {
  return vorhandenRows.filter(
    (r) =>
      r.person_id &&
      (auchEingetragene || !r.user_id) &&
      gelistet.has(r.person_id) &&
      r.to_date >= fensterAb &&
      !nws.has(abwSchluessel(r.person_id, r.from_date, r.to_date)),
  )
}

/* ============================= Ausführung ================================= */

/** Exportiert für `nws-staende-vereinen.mjs`: Vereint wird genau, was die Importe lesen. */
export const TABELLEN = {
  persons: 'Persons_7.5.json',
  awayPeriods: 'AwayPeriods_7.5.json',
  unavailablePeriods: 'UnavailablePeriods_7.5.json',
}

/** Heute als ISO-Datum (lokal, nicht UTC — „ab wann" ist eine Kalenderfrage). */
export function heuteISO(jetzt = new Date()) {
  const j = jetzt.getFullYear()
  const m = String(jetzt.getMonth() + 1).padStart(2, '0')
  const t = String(jetzt.getDate()).padStart(2, '0')
  return `${j}-${m}-${t}`
}

/**
 * Die Zeiträume aus dem Export „Person Abwesenheiten" — dieselbe Form wie
 * `sammleZeitraeume`, die Referenz ist die NWS-`PersonID` aus der Personenliste
 * (ein Name, den sie nicht trifft, bleibt als `?Name` stehen und wird gemeldet).
 * Dazu `gelistet`: jede App-Person, die der Export führt, auch ohne
 * Abwesenheit, `refs`: alle Personen des Exports, und `beginn`: der erste Tag seines Monats — was davor endete,
 * nennt er nicht.
 */
export function ausExport({ name, xml }, personenZeilen) {
  const datum = monatAusDateiname(name)
  if (!datum) throw new Error(`${name}: Monat und Jahr fehlen im Dateinamen („November 2026 Person Abwesenheiten …docx").`)
  const { personen, zeitraeume } = abwesenheitenAusExport(xml)
  const { idZu } = exportNamensAufloeser(personenZeilen)
  const ref = (n) => idZu(n) ?? `?${n}`
  const namen = new Map()
  for (const n of personen) namen.set(ref(n), n)
  return {
    zeitraeume: zeitraeume.map((z) => ({ ref: ref(z.name), von: z.von, bis: z.bis, herkunft: 'abwesend' })),
    personIdOf: (r) => (r.startsWith('?') ? null : uuid5(`person:${r}`)),
    nameOf: (r) => namen.get(r) ?? null,
    refs: [...namen.keys()],
    gelistet: new Set(personen.map(idZu).filter(Boolean).map((id) => uuid5(`person:${id}`))),
    beginn: `${datum.jahr}-${String(datum.monat).padStart(2, '0')}-01`,
  }
}

/** Exportiert und mit der Aufrufzeile als Parameter — für `schema-probe.test.ts`. */
export async function main(argv = process.argv.slice(2)) {
  const arg = argumente(argv)
  const exportDatei = typeof arg.abwesenheiten === 'string' ? arg.abwesenheiten : null
  if (arg.abwesenheiten !== undefined && (!exportDatei || typeof arg.personen !== 'string')) {
    console.error('Zum Export gehören die Datei und die Personenliste: --abwesenheiten "<…Person Abwesenheiten….docx>" --personen "<Personen.csv>"')
    process.exit(2)
  }
  if (arg['nws-gilt'] && !exportDatei) {
    console.error('--nws-gilt gehört zum Export (--abwesenheiten): Nur er nennt jede Abwesenheit ab seinem Monat.')
    process.exit(2)
  }
  if (arg['auch-eingetragene'] && !arg['nws-gilt']) {
    console.error('--auch-eingetragene gehört zu --nws-gilt: Ohne es wird nichts gelöscht.')
    process.exit(2)
  }
  const datenDir = typeof arg.daten === 'string' ? arg.daten : null
  if (!exportDatei && !datenDir) {
    console.error('Woher die Abwesenheiten kommen, muss dastehen: --abwesenheiten "<…Person Abwesenheiten….docx>" --personen "<Personen.csv>" oder --daten <ordner mit den NWS-Tabellen>.')
    process.exit(2)
  }
  const { url, key } = await zugangsdaten()
  appCodeBereit()
  const { aufbewahrtAb, VERTEILUNG_WOCHEN } = await import('../src/data/aufbewahrung.ts')
  const ab = nichtVorDerFrist(typeof arg.ab === 'string' ? arg.ab : heuteISO(), aufbewahrtAb(VERTEILUNG_WOCHEN))
  const rest = restKlient(url, key)

  // Aus den entschlüsselten NWS-Tabellen nur ohne Export — beides zu mischen
  // hieße, zwei Stände derselben Zeiträume nebeneinander zu legen.
  let zeitraeume, verdreht, personIdOf, nameOf, quellen
  let export_ = null
  let nwsPersonen
  if (exportDatei) {
    const personenZeilen = csvLesen(fs.readFileSync(arg.personen, 'utf8'))
    export_ = ausExport({ name: path.basename(exportDatei), xml: docxDokument(exportDatei) }, personenZeilen)
    nwsPersonen = personenZeilen.map((z) => ({
      id: uuid5(`person:${String(z.PersonID ?? '').trim()}`),
      namen: [`${z.FirstName ?? ''} ${z.LastName ?? ''}`, z.DisplayName ?? ''],
    }))
    ;({ zeitraeume, personIdOf, nameOf } = export_)
    verdreht = zeitraeume.filter((z) => z.bis < z.von)
    zeitraeume = zeitraeume.filter((z) => z.bis >= z.von)
    quellen = 1
  } else {
    const tabellen = ladeTabellen(datenDir, TABELLEN)
    const gelesen = [sammleZeitraeume(tabellen.awayPeriods, 'abwesend')]
    if (arg['auch-unverfuegbar']) {
      gelesen.push(sammleZeitraeume(tabellen.unavailablePeriods, 'nicht verfügbar'))
    }
    zeitraeume = gelesen.flatMap((q) => q.zeitraeume)
    verdreht = gelesen.flatMap((q) => q.verdreht)
    personIdOf = personIdAufloeser(tabellen.persons)
    nameOf = nameAufloeser(tabellen.persons)
    nwsPersonen = lebend(tabellen.persons).map((p) => ({ id: uuid5(`person:${p.ID}`), namen: [p.d || `${p.a ?? ''} ${p.b ?? ''}`] }))
    quellen = gelesen.length
  }
  const cong = (await versammlungHolen(rest, arg)).id

  const personen = await rest(`persons?select=id,fn,ln&congregation_id=eq.${cong}`)
  const appIds = new Set(personen.map((p) => p.id))
  // Nur, was einem neuen Eintrag gleichen kann: Jeder endet frühestens `ab`.
  // Bis zum 16.10.2026 kamen alle Abwesenheiten der Versammlung, auch die
  // vergangenen — und ab 1000 Zeilen schneidet PostgREST still ab (Supabase
  // „Max rows"). Was dahinter lag, sah der Abgleich nicht, und es kam doppelt.
  const vorhandenRows = await rest(
    `absences?select=id,person_id,user_id,from_date,to_date&congregation_id=eq.${cong}&to_date=gte.${ab}`,
  )
  const vorhanden = new Set(
    vorhandenRows
      .filter((r) => r.person_id)
      .map((r) => abwSchluessel(r.person_id, r.from_date, r.to_date)),
  )

  const { finde, mehrdeutig } = personenFinder({ personIdOf, nameOf, appPersonen: personen, nwsPersonen })
  const plan = planeImport(zeitraeume, vorhanden, appIds, finde, ab)
  // Die Meldung gilt den Abwesenheiten — vor `gelistet`, das auch nach Personen ohne fragt.
  const nichtZugeordnet = [...mehrdeutig].sort()
  const gelistet = export_ && new Set([...export_.gelistet, ...export_.refs.map(finde)])
  // Das Fenster des Exports: ab seinem Monat, nie vor `ab`. Gezeigt wird alles,
  // was nur in der App steht; gelöscht nur mit --nws-gilt, und was jemand in der
  // App eingetragen hat, erst mit --auch-eingetragene.
  const fensterAb = export_ && ab < export_.beginn ? export_.beginn : ab
  const entfernen = export_ ? nurInDerApp(vorhandenRows, plan.nws, gelistet, fensterAb, { auchEingetragene: true }) : []

  console.log(`NWS: ${zeitraeume.length} Zeiträume (${export_ ? 'Export' : `Quellen: ${quellen}`}).`)
  console.log(`App: ${personen.length} Personen, ${vorhanden.size} Abwesenheiten bis ${ab} oder später bereits gespeichert.`)
  console.log(
    `\nEinzufügen: ${plan.neu.length}` +
    ` · zusammengefasst: ${plan.verschmolzen}` +
    ` · vergangen (endet vor ${ab}): ${plan.vergangen}` +
    ` · schon vorhanden: ${plan.doppelt}` +
    ` · ohne App-Person: ${plan.ohnePerson}`,
  )
  if (verdreht.length) {
    console.log(`! ${verdreht.length} Zeiträume mit „bis" vor „von" — übersprungen:`)
    for (const v of verdreht.slice(0, 5)) console.log(`    ${nameOf(v.ref) ?? v.ref}: ${v.von} → ${v.bis}`)
  }
  const ohneTreffer = plan.fehlende.map((r) => nameOf(r) ?? `#${r}`).filter((n) => !mehrdeutig.has(n))
  if (ohneTreffer.length) {
    console.log('\nNWS-Personen ohne App-Person (in der App anlegen und erneut laufen lassen):')
    console.log(`  ${ohneTreffer.sort().join(', ')}`)
  }
  if (nichtZugeordnet.length) {
    console.log('\n! Name mehrdeutig, nicht zugeordnet — die Abwesenheiten in der App eintragen:')
    console.log(`  ${nichtZugeordnet.join(', ')}`)
  }

  for (const e of plan.neu.slice(0, 10)) {
    console.log(`  + ${nameOf(e.ref) ?? e.personId}: ${e.von} → ${e.bis} (${e.herkunft})`)
  }
  if (plan.neu.length > 10) console.log(`  … und ${plan.neu.length - 10} weitere`)

  const loeschbar = (r) => Boolean(arg['nws-gilt']) && (Boolean(arg['auch-eingetragene']) || !r.user_id)
  const loeschen = entfernen.filter(loeschbar)
  if (export_) {
    const appName = new Map(personen.map((p) => [p.id, `${p.fn} ${p.ln}`.trim()]))
    const eingetragen = entfernen.filter((r) => r.user_id).length
    console.log(
      `\nNur in der App (endet ab ${fensterAb}, NWS führt die Person): ${entfernen.length}` +
        (eingetragen ? `, davon in der App eingetragen: ${eingetragen}` : '') +
        (!entfernen.length ? '' : arg['nws-gilt'] ? ` — gelöscht werden ${loeschen.length}` : ' — bleiben; mit --nws-gilt gelöscht'),
    )
    for (const r of entfernen) {
      const wie = r.user_id ? ` (in der App eingetragen${loeschbar(r) ? '' : ' — bleibt, löschen mit --auch-eingetragene'})` : ''
      console.log(`  − ${appName.get(r.person_id) ?? r.person_id}: ${r.from_date} → ${r.to_date}${wie}`)
    }
  }

  if (arg.trocken) {
    console.log('\n--trocken: nichts geschrieben.')
    return
  }
  if (plan.neu.length === 0 && loeschen.length === 0) {
    console.log('\nNichts zu tun.')
    return
  }
  if (plan.neu.length === 0) {
    await abwesenheitenLoeschen(rest, cong, loeschen)
    return
  }

  // In einem Rutsch — PostgREST nimmt ein Array. `user_id` bleibt leer: siehe
  // Kopf dieser Datei (`absences.person_id` muss es geben).
  try {
    await rest('absences', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(
        plan.neu.map((e) => ({
          congregation_id: cong,
          user_id: null,
          person_id: e.personId,
          from_date: e.von,
          to_date: e.bis,
          reason: '',
        })),
      ),
    })
  } catch (err) {
    const text = String(err instanceof Error ? err.message : err)
    if (/user_id/.test(text) && /null/i.test(text)) {
      console.error(
        '\nDie Datenbank verlangt noch einen Ersteller (user_id).\n' +
        'Bitte zuerst supabase/schema.sql ausführen.',
      )
      process.exit(1)
    }
    throw err
  }
  console.log(`\nGeschrieben: ${plan.neu.length} Abwesenheiten eingefügt.`)
  // Erst nach dem Einfügen: Schlägt es fehl, ist auch nichts gelöscht.
  await abwesenheitenLoeschen(rest, cong, loeschen)
}

/** So viele Kennungen je Aufruf — ein `in.(…)` bleibt damit unter der Längengrenze einer Adresse. */
const BUENDEL = 100

/** Die Abwesenheiten, die NWS nicht (mehr) führt, nach ihrer Kennung löschen. */
async function abwesenheitenLoeschen(rest, cong, zeilen) {
  if (!zeilen.length) return
  for (let i = 0; i < zeilen.length; i += BUENDEL) {
    const kennungen = zeilen.slice(i, i + BUENDEL).map((r) => r.id)
    await rest(`absences?congregation_id=eq.${cong}&id=in.(${kennungen.join(',')})`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    })
  }
  console.log(`Gelöscht: ${zeilen.length} Abwesenheiten, die NWS nicht (mehr) führt.`)
}

alsSkript(import.meta.url, main)
