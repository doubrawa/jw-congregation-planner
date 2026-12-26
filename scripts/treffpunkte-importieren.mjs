#!/usr/bin/env node
/**
 * Treffpunkte aus New World Scheduler → Versammlung.app.
 *
 * **Was dieses Skript tut — und was nicht.** Der **Grundplan** (welche
 * Treffpunkte es regelmäßig gibt: Wochentag, Zeit, Ort, Gruppe) bleibt Sache
 * des Planers; er steht in den Einstellungen und wird hier **nicht angefasst**.
 * Dieses Skript bringt das, was NWS zusätzlich führt und was sich Woche für
 * Woche ändert: **wer leitet**. Dazu Termine, die im Grundplan gar nicht
 * vorkommen (Pioniertag, „Großer Treffpunkt", ein einzelner Nachmittag) — die
 * legt es als Treffpunkt **nur für diese Woche** an, genau wie „Für diese Woche
 * hinzufügen" im Planen-Tab.
 *
 * Am Ende gibt es einen Vorschlag aus, welche Grundplan-Regeln zu den
 * NWS-Terminen passen würden. Nur zum Vergleich — eingetragen wird er nicht.
 *
 * **Zuordnung.** Über den Montag der Woche (wie beim Wochenplanungs-Import) und
 * darin über **Wochentag + Uhrzeit**. Trifft ein NWS-Termin einen Treffpunkt
 * des Grundplans, bekommt der seinen Leiter; trifft er keinen, entsteht ein
 * eigener. Wochen ohne jw.org-Import bleiben unberührt und werden gemeldet:
 * Die App hängt ihre Treffpunkt-Wochen an die Programmwochen, eine Zeile ohne
 * Woche läse niemand.
 *
 * **Gruppen kennt NWS nicht.** Ein NWS-Termin trägt Ort und Leiter, aber keine
 * Predigtdienstgruppe. Alles Importierte ist deshalb ein
 * **Versammlungstreffpunkt** (`grp: null`, wie in der App). Gruppentreffpunkte
 * legt die Gruppe selbst an — ihr Aufseher darf das in der App —, und der Import
 * lässt sie in Ruhe: Er schreibt nur in Plätze, deren Wochentag und Uhrzeit er
 * trifft, und bevorzugt dabei immer den Versammlungstreffpunkt.
 *
 * Bis zum 26.9.2026 schrieb er dafür `grp: ''` — die Kennung von vor dem
 * Datenmodell-Umbau (18.9.2026). Seither erkennt die App den
 * Versammlungstreffpunkt nur an `null` (`fsVisible`, `treffpunktTitel`): Ein
 * importierter Treffpunkt stand ohne Titel da, und Verkündiger bekamen ihn gar
 * nicht zu sehen. Umgekehrt fand der Import den Versammlungstreffpunkt des
 * Grundplans nicht mehr, sobald zur selben Zeit ein Gruppentreffpunkt lag — er
 * meldete „mehrdeutig". Was frühere Läufe so angelegt haben, führt der nächste
 * Lauf nach.
 *
 * **Der Leiter** wird über die stabile Id an die App-Person gebunden
 * (`uuid5("person:<NWS-ID>")`), nicht über den Namen — siehe `nws-personen.mjs`.
 * Ein NWS-Termin **ohne** Leiter löscht nie einen bereits zugeteilten: Ein
 * fehlender Wert ist keine Aussage, und die Zuteilung wäre weg, ohne dass es
 * jemandem auffiele.
 *
 * **Zweimal laufen lassen schadet nicht.** Ein selbst angelegter Treffpunkt
 * trägt eine aus der NWS-Kennung abgeleitete Id; beim zweiten Lauf wird
 * derselbe Termin wiedergefunden statt ein zweites Mal angelegt.
 *
 * **Höchstens ein Jahr zurück** (T125, 16.10.2026), wie die Zuteilungen der
 * Zusammenkünfte: Ältere NWS-Termine kommen nicht hinein (`aufbewahrtAb` in
 * `src/data/aufbewahrung.ts`).
 *
 * ---------------------------------------------------------------- Aufruf ----
 *
 *   node scripts/treffpunkte-importieren.mjs \
 *     --daten C:\DATA\Claude\nws-export\MyData-decrypted \
 *     [--cong <congregation-id>] [--nur-leere] [--trocken]
 *
 *   node scripts/treffpunkte-importieren.mjs \
 *     --wochenuebersicht "<…> November 2026 Wochenübersicht.docx,<…> Dezember 2026 Wochenübersicht.docx" \
 *     --personen "<…> NWS Desktop Personen (N).csv" \
 *     [--cong <congregation-id>] [--nur-leere] [--trocken]
 *
 * **Aus den Exporten** (seit NWS sich nicht mehr entschlüsseln lässt, 20.10.2026):
 * die Tabelle „Predigtdienst" der Wochenübersicht (`treffpunkteAusUebersicht`),
 * der Leiter über die Personenliste an seine NWS-Id und von dort an die
 * App-Person. Der Export schreibt die Uhrzeit ohne Vor- oder Nachmittag;
 * welche gemeint ist, sagt der Grundplan (`uhrzeitAufloesen`). Eine NWS-Kennung
 * führt er nicht — an ihre Stelle tritt der Termin selbst, Tag und Uhrzeit.
 *
 * **Nichts vorher setzen.** Die Projekt-URL holt sich das Skript aus
 * `.env.local` (`VITE_SUPABASE_URL`), und nach dem Schlüssel fragt es, wenn
 * keiner in der Umgebung steht — verdeckt, mit dem Link aufs Dashboard daneben.
 * Wer `SUPABASE_SECRET_KEY` gesetzt hat, wird nicht gefragt.
 *
 * `--nur-leere` füllt nur unbesetzte Treffpunkte; ohne die Flagge gewinnt NWS
 *               auch über einen bereits eingetragenen Leiter.
 * `--trocken`   zeigt nur, was geschähe, und schreibt nichts.
 *
 * Der **Service-Role-Key** umgeht RLS und darf niemals in die App oder ins
 * Repository. Personenbezogene Daten — Ausgaben nicht einchecken.
 */

import {
  alsSkript,
  appCodeBereit,
  argumente,
  fsSort,
  ladeTabellen,
  personDisplayName,
  restKlient,
  versammlungHolen,
  WOCHENTAG_NAMEN,
  wocheSchreiben,
  zugangsdaten,
} from './gemeinsam.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { csvLesen, docxDokument, exportNamensAufloeser, monatAusDateiname, tagNach, treffpunkteAusUebersicht, uhrzeitAufloesen } from './nws-exporte.mjs'
import { lebend, nameAufloeser, nurDatum, personIdAufloeser } from './nws-personen.mjs'
import { mondayOf, uuid5 } from './wochenplanung-importieren.mjs'

/* ===================== NWS lesen ========================================== */

/**
 * NWS-Wochentag eines ISO-Datums in der Zählung der App (0 = So … 6 = Sa,
 * `FsInstance.wd`). Über UTC-Mittag gerechnet, damit keine Zeitzone einen Tag
 * verschiebt — derselbe Kniff wie in `mondayOf`.
 */
export function wochentag(iso) {
  return new Date(`${iso}T12:00:00Z`).getUTCDay()
}

/**
 * Die Treffpunkte aus `FieldServiceMeetings` — je Zeile ein Termin.
 *
 * Feldbelegung (an diesem Datenbestand abgelesen):
 *   `a` Datum + Uhrzeit · `g` Ort (→ `FieldServiceLocations.a`) ·
 *   `h` Leiter (Personen-Referenz; **-2 = offen**) · `i` freier Zusatz
 *   („Pioniertag", „Großer Treffpunkt") · `t` Gebiete, `o` ungenutzt.
 *
 * Ein Ort, den NWS nicht gesetzt hat (`g` fehlt oder -1), kommt als leerer
 * String heraus — der Aufrufer entscheidet, was dann dasteht. Reine Funktion.
 */
export function sammleTreffpunkte(meetings, locations) {
  const ortVon = new Map(lebend(locations).map((l) => [l.ID, (l.a ?? '').trim()]))
  const out = []
  for (const m of lebend(meetings)) {
    const datum = nurDatum(m.a)
    const zeit = typeof m.a === 'string' ? m.a.slice(11, 16) : ''
    if (!datum || !/^\d{2}:\d{2}$/.test(zeit)) continue
    out.push({
      nwsId: m.ID,
      datum,
      zeit,
      montag: mondayOf(datum),
      wd: wochentag(datum),
      ort: ortVon.get(m.g) ?? '',
      etikett: typeof m.i === 'string' ? m.i.trim() : '',
      // -2 steht in NWS für „niemand zugeteilt"; -1 kommt bei Orten vor. Alles
      // Negative ist keine Person.
      leiterRef: typeof m.h === 'number' && m.h >= 0 ? m.h : null,
    })
  }
  return out.sort((a, b) => `${a.datum}${a.zeit}`.localeCompare(`${b.datum}${b.zeit}`))
}

/**
 * Die Treffpunkte aus den Exporten (Wochenübersicht) in der Form von
 * `sammleTreffpunkte`. Die Uhrzeit entscheidet der Grundplan
 * (`uhrzeitAufloesen`); `nachTageszeit` zählt die Termine, bei denen er es
 * nicht konnte. Der Leiter bleibt Text (`leiterRef`) — gebunden wird er über die
 * Personenliste.
 *
 * Statt der NWS-Kennung, die der Export nicht führt, steht der Termin selbst in
 * `nwsId`: Tag und Uhrzeit. Ein zweiter Lauf trifft so denselben Treffpunkt
 * wieder, statt ihn neu anzulegen. Steht eine Woche in zwei Dateien, gilt die
 * spätere.
 */
export function treffpunkteAusExporten(dateien, regeln) {
  const jeWoche = new Map()
  for (const { name, xml } of dateien) {
    const datum = monatAusDateiname(name)
    if (!datum) throw new Error(`${name}: Monat und Jahr fehlen im Dateinamen („… November 2026 Wochenübersicht.docx").`)
    const neu = new Map()
    for (const t of treffpunkteAusUebersicht(xml, datum)) neu.set(t.montag, [...(neu.get(t.montag) ?? []), t])
    for (const [montag, termine] of neu) jeWoche.set(montag, termine)
  }
  let nachTageszeit = 0
  const vergeben = new Map()
  const treffpunkte = []
  for (const t of [...jeWoche.values()].flat()) {
    const { zeit, quelle } = uhrzeitAufloesen(t.zeitRoh, t.wd, regeln)
    if (quelle === 'tageszeit') nachTageszeit++
    // Zwei Termine zur selben Zeit am selben Tag: der zweite mit eigener Kennung.
    const termin = `export:${t.datum}T${zeit}`
    const n = (vergeben.get(termin) ?? 0) + 1
    vergeben.set(termin, n)
    treffpunkte.push({
      nwsId: n > 1 ? `${termin}#${n}` : termin,
      datum: t.datum,
      zeit,
      montag: t.montag,
      wd: t.wd,
      ort: t.ort,
      etikett: t.etikett,
      leiterRef: t.leiter,
    })
  }
  treffpunkte.sort((a, b) => `${a.datum}${a.zeit}`.localeCompare(`${b.datum}${b.zeit}`))
  return { treffpunkte, nachTageszeit }
}

/** Termine je Programmwoche (Montag → Termine, nach Datum/Zeit sortiert). */
export function nachWoche(treffpunkte) {
  const m = new Map()
  for (const tp of treffpunkte) {
    if (!m.has(tp.montag)) m.set(tp.montag, [])
    m.get(tp.montag).push(tp)
  }
  return m
}

/* ===================== Auf die App-Woche verteilen ======================== */

/**
 * Kennung eines selbst angelegten Treffpunkts — **aus der NWS-Kennung**
 * abgeleitet statt zufällig.
 *
 * Die App vergibt hier `x${crypto.randomUUID()}` (FsPlan). Für einen Import
 * wäre das falsch: Beim zweiten Lauf stünde derselbe Termin ein zweites Mal da.
 * Das `x` vorn folgt der Form der App — ein Regel-Treffpunkt trägt `r…`, ein
 * von Hand angelegter `x…`.
 */
export function manuelleKennung(nwsId) {
  return `x${uuid5(`fs-meeting:${nwsId}`)}`
}

/** So viele Termine zur selben Zeit am selben Tag zählt `ausExportAngelegt` durch (`#2`, `#3` … in `treffpunkteAusExporten`). */
const GLEICHZEITIG_HOECHSTENS = 9

/**
 * Hat ein **früherer Import aus den Exporten** diesen Treffpunkt angelegt? Seine
 * Kennung ist dann `manuelleKennung` aus seinem eigenen Tag und seiner Uhrzeit
 * (`treffpunkteAusExporten`). Ein Treffpunkt aus der App trägt eine zufällige
 * Kennung und trifft das nie; einer, dessen Zeit jemand in der App geändert
 * hat, auch nicht mehr — er gehört dann dem Planer.
 */
export function ausExportAngelegt(inst, montag) {
  if (!inst.manual) return false
  const termin = `export:${tagNach(montag, (inst.wd + 6) % 7)}T${inst.time}`
  for (let n = 1; n <= GLEICHZEITIG_HOECHSTENS; n++) {
    if (inst.id === manuelleKennung(n > 1 ? `${termin}#${n}` : termin)) return true
  }
  return false
}

/**
 * Gilt dieser Treffpunkt der ganzen Versammlung? In der App heißt das
 * `grp: null`; `''` steht noch in dem, was frühere Läufe dieses Skripts angelegt
 * haben (siehe Kopf). Eine Gruppe ist es in keinem der beiden Fälle — deren
 * Kennung ist eine uuid.
 */
export function istVersammlungstreffpunkt(inst) {
  return !inst.grp
}

/**
 * Der Platz, in den ein NWS-Termin gehört — oder `null` (keiner) bzw.
 * `'mehrdeutig'`.
 *
 * Gesucht wird in dieser Reihenfolge:
 *   1. **derselbe Termin aus einem früheren Lauf** (Kennung aus der NWS-Id),
 *   2. der Versammlungstreffpunkt aus dem Grundplan an diesem Wochentag und
 *      dieser Uhrzeit,
 *   3. ein sonstiger Versammlungstreffpunkt (z. B. ein früher importierter),
 *   4. der einzige Treffpunkt, der überhaupt passt.
 *
 * Bleiben mehrere Gruppentreffpunkte übrig und kein einziger für die
 * Versammlung, ist die Zuordnung offen: NWS trägt keine Gruppe, jede Wahl wäre
 * geraten. Dann lieber melden. Reine Funktion.
 */
export function passenderPlatz(insts, tp, belegt = new Set()) {
  const kennung = manuelleKennung(tp.nwsId)
  const wieder = insts.find((i) => i.id === kennung)
  if (wieder) return wieder
  const passend = insts.filter(
    (i) => i.wd === tp.wd && i.time === tp.zeit && !belegt.has(i.id) && i.id !== kennung,
  )
  const vers = passend.filter(istVersammlungstreffpunkt)
  const ausRegel = vers.find((i) => i.ruleId)
  if (ausRegel) return ausRegel
  if (vers[0]) return vers[0]
  if (passend.length === 1) return passend[0]
  return passend.length > 1 ? 'mehrdeutig' : null
}

/**
 * Eine Treffpunkt-Woche mit den NWS-Terminen füllen; liefert die neue Liste und
 * einen Bericht. Reine Funktion — `insts` bleibt unangetastet.
 *
 * `bind(ref)` löst eine Personen-Referenz zu `{ name, pid? }` auf (leerer Name =
 * offen). `standardOrt` steht in einem selbst angelegten Treffpunkt, wenn NWS
 * keinen Ort führt — wie in der App der Saal der Versammlung.
 *
 * `geaendert` sagt, ob die Woche geschrieben werden muss. Die Antwort gehört
 * hierher und nicht zum Aufrufer: Dort stand „Leiter gesetzt oder angelegt",
 * und ein nachgeführter Treffpunkt mit demselben Leiter ging verloren — die
 * Liste war richtig, geschrieben wurde sie nie.
 *
 * `veraltet(inst)` (aus den Exporten: `ausExportAngelegt`): Was ein früherer
 * Lauf angelegt hat und NWS in dieser Woche nicht mehr führt, geht — dort ist
 * die Kennung Tag und Uhrzeit, ein verlegter Termin also ein neuer, und der alte
 * stünde sonst samt Leiter daneben. Mit `nurLeere` bleibt einer mit Leiter.
 */
export function verteileFsWoche(insts, treffpunkte, bind, opt = {}) {
  const { nurLeere = false, standardOrt = '', veraltet = () => false } = opt
  const next = insts.map((i) => ({ ...i }))
  const z = { gesetzt: 0, angelegt: 0, nachgefuehrt: 0, offen: 0, geschuetzt: 0, mehrdeutig: 0, ohnePid: 0, entfernt: 0 }
  const belegt = new Set()
  // Der Zusatz aus NWS („Pioniertag") steht mit im Ort — die App hat kein
  // eigenes Feld dafür, und ohne ihn sähe der Termin aus wie jeder andere.
  const ortVon = (tp) => [tp.ort, tp.etikett].filter(Boolean).join(' · ') || standardOrt

  for (const tp of treffpunkte) {
    const { name, pid } = bind(tp.leiterRef)
    const platz = passenderPlatz(next, tp, belegt)
    if (platz === 'mehrdeutig') { z.mehrdeutig++; continue }

    if (!platz) {
      // Ein Termin, den der Grundplan nicht kennt: nur für diese Woche.
      const neu = {
        id: manuelleKennung(tp.nwsId),
        ruleId: null,
        grp: null,
        wd: tp.wd,
        time: tp.zeit,
        place: ortVon(tp),
        leader: name,
        manual: true,
      }
      if (pid) neu.lpid = pid
      else if (name) z.ohnePid++
      next.push(neu)
      belegt.add(neu.id)
      z.angelegt++
      if (!name) z.offen++
      continue
    }

    belegt.add(platz.id)
    // Einen Treffpunkt, den dieser Import selbst angelegt hat, führt er auch
    // nach: Verschiebt NWS ihn auf einen anderen Tag oder eine andere Zeit,
    // stünde sonst beim nächsten Lauf der alte Termin daneben. Das trägt nur
    // mit der NWS-Kennung aus den entschlüsselten Tabellen; aus den Exporten
    // ist die Kennung Tag und Uhrzeit selbst — dort räumt `veraltet` den alten
    // ab. Was aus dem Grundplan kommt, bleibt unberührt — dort entscheidet der
    // Planer.
    //
    // Dazu gehört die Art: Frühere Läufe schrieben `grp: ''`, die App erkennt
    // den Versammlungstreffpunkt nur an `null` (siehe Kopf).
    if (platz.manual && platz.id === manuelleKennung(tp.nwsId)) {
      const ort = ortVon(tp)
      if (platz.wd !== tp.wd || platz.time !== tp.zeit || platz.place !== ort || platz.grp !== null) {
        platz.wd = tp.wd
        platz.time = tp.zeit
        platz.place = ort
        platz.grp = null
        z.nachgefuehrt++
      }
    }
    // Ein leerer NWS-Leiter ist keine Aussage — er löscht nichts.
    if (!name) { z.offen++; continue }
    if (nurLeere && platz.leader) { z.geschuetzt++; continue }
    if (platz.leader === name && platz.lpid === pid) continue
    platz.leader = name
    if (pid) platz.lpid = pid
    else { delete platz.lpid; z.ohnePid++ }
    // Der importierte Leiter ist eine Person der Versammlung, kein Freitext
    // (T63). Bliebe die Marke stehen, zählte die Leitung in keiner Auslastung
    // und in keiner Aufgabenliste mit.
    delete platz.lext
    z.gesetzt++
  }

  const bleibt = next.filter((i) => belegt.has(i.id) || !veraltet(i) || (nurLeere && i.leader))
  z.entfernt = next.length - bleibt.length
  bleibt.sort(fsSort)
  return { insts: bleibt, ...z, geaendert: z.gesetzt + z.angelegt + z.nachgefuehrt + z.entfernt > 0 }
}

/* ===================== Grundplan-Vorschlag ================================ */

/**
 * Aus den NWS-Terminen ablesen, welche **Regeln** dahinterstecken könnten:
 * gleicher Wochentag + gleiche Uhrzeit + gleicher Ort. Kommt ein Muster in
 * (fast) jeder Woche vor, sieht es nach einer wöchentlichen Regel aus; liegt es
 * immer im selben Abschnitt des Monats, nach „N-ter Wochentag im Monat".
 *
 * Ausdrücklich nur ein **Vorschlag zum Vergleich** — der Grundplan bleibt beim
 * Planer. Reine Funktion.
 */
export function grundplanVorschlag(treffpunkte) {
  const muster = new Map()
  for (const tp of treffpunkte) {
    const key = `${tp.wd}|${tp.zeit}|${tp.ort}`
    if (!muster.has(key)) muster.set(key, { wd: tp.wd, zeit: tp.zeit, ort: tp.ort, tage: [] })
    muster.get(key).tage.push(tp.datum)
  }
  const wochen = new Set(treffpunkte.map((tp) => tp.montag)).size
  return [...muster.values()]
    .map((m) => {
      const nte = new Set(m.tage.map((d) => Math.ceil(Number(d.slice(8, 10)) / 7)))
      const monatlich = m.tage.length >= 2 && nte.size === 1 ? [...nte][0] : 0
      return {
        ...m,
        anzahl: m.tage.length,
        monatlich,
        woechentlich: wochen > 0 && m.tage.length >= wochen * 0.75,
        text:
          `${WOCHENTAG_NAMEN[m.wd]} ${m.zeit}` +
          (m.ort ? ` · ${m.ort}` : '') +
          ` — ${m.tage.length}×` +
          (monatlich ? ` (immer ${monatlich}. ${WOCHENTAG_NAMEN[m.wd]} im Monat)` : ''),
      }
    })
    .sort((a, b) => b.anzahl - a.anzahl)
}

/* ============================= Ausführung ================================= */

/** Exportiert für `nws-staende-vereinen.mjs`: Vereint wird genau, was die Importe lesen. */
export const TABELLEN = {
  persons: 'Persons_7.5.json',
  meetings: 'FieldServiceMeetings_7.5.json',
  locations: 'FieldServiceLocations_7.5.json',
}

/** Exportiert und mit der Aufrufzeile als Parameter — für `schema-probe.test.ts`. */
export async function main(argv = process.argv.slice(2)) {
  const arg = argumente(argv)
  const liste = (wert) => (typeof wert === 'string' ? wert.split(',').map((s) => s.trim()).filter(Boolean) : null)
  const exporte = liste(arg.wochenuebersicht)
  if (arg.wochenuebersicht && (!exporte?.length || typeof arg.personen !== 'string')) {
    console.error('Zur Wochenübersicht gehören die Dateien und die Personenliste: --wochenuebersicht "<a.docx>,<b.docx>" --personen "<Personen.csv>"')
    process.exit(2)
  }
  const datenDir = typeof arg.daten === 'string' ? arg.daten : null
  if (!exporte && !datenDir) {
    console.error('Woher die Treffpunkte kommen, muss dastehen: --wochenuebersicht "<a.docx>,<b.docx>" --personen "<Personen.csv>" oder --daten <ordner mit den NWS-Tabellen>.')
    process.exit(2)
  }
  const { url, key } = await zugangsdaten()
  const nurLeere = Boolean(arg['nur-leere'])
  const rest = restKlient(url, key)

  // Aus dem entschlüsselten NWS-Bestand nur ohne Exporte — beides zu mischen
  // hieße, zwei Stände derselben Termine nebeneinander zu legen.
  const tabellen = exporte ? null : ladeTabellen(datenDir, TABELLEN)
  const congRow = await versammlungHolen(rest, arg, 'id,hall')
  const cong = congRow.id
  // Ort eines selbst angelegten Treffpunkts, wenn NWS keinen führt — wie in der
  // App die Vorgabe „Saal dieser Versammlung", nicht das deutsche Wort.
  const standardOrt = congRow.hall ?? ''

  // Personen: Anzeigename wie in der App, gefunden über die stabile Id.
  const personen = await rest(`persons?select=id,fn,ln&congregation_id=eq.${cong}`)
  const appById = new Map(personen.map((p) => [p.id, personDisplayName(p.fn, p.ln)]))
  const fehlendePersonen = new Set()
  // Kein App-Treffer: Der Leiter steht in NWS, aber (noch) nicht in der App.
  // Dann nur der Name — die App bindet ihn beim Laden an eine eindeutig
  // passende Person (`fsLeiterBinden`), sobald es sie gibt.
  const nurName = (roh) => {
    if (roh) fehlendePersonen.add(roh)
    return { name: roh ?? '' }
  }

  let treffpunkte
  let bind
  if (exporte) {
    const regeln = await rest(`fs_rules?select=wd,time&congregation_id=eq.${cong}`)
    const { idZu } = exportNamensAufloeser(csvLesen(fs.readFileSync(arg.personen, 'utf8')))
    const aus = treffpunkteAusExporten(exporte.map((pfad) => ({ name: path.basename(pfad), xml: docxDokument(pfad) })), regeln)
    treffpunkte = aus.treffpunkte
    if (aus.nachTageszeit) console.log(`Uhrzeit nach der Tageszeit, nicht am Grundplan entschieden: ${aus.nachTageszeit} Termine.`)
    bind = (text) => {
      if (!text) return { name: '' }
      const nwsId = idZu(text)
      const id = nwsId ? uuid5(`person:${nwsId}`) : null
      const name = id ? appById.get(id) : undefined
      return name ? { name, pid: id } : nurName(text)
    }
  } else {
    const personIdOf = personIdAufloeser(tabellen.persons)
    const nwsNameOf = nameAufloeser(tabellen.persons)
    treffpunkte = sammleTreffpunkte(tabellen.meetings, tabellen.locations)
    bind = (ref) => {
      if (ref == null) return { name: '' }
      const id = personIdOf(ref)
      const name = id ? appById.get(id) : undefined
      return name ? { name, pid: id } : nurName(nwsNameOf(ref))
    }
  }
  const jeWoche = nachWoche(treffpunkte)
  console.log(`NWS: ${treffpunkte.length} Treffpunkte in ${jeWoche.size} Wochen.`)

  // Wechselt ein Leiter, verfällt die Zusage seines Vorgängers — dieselbe Regel
  // wie in der App (`fsVerwaisteZusagen`, siehe `wocheSchreiben`). Wie weit
  // zurück, ebenso (T125).
  appCodeBereit()
  const [{ fsVerwaisteZusagen }, { aufbewahrtAb, VERTEILUNG_WOCHEN }] = await Promise.all([
    import('../src/data/fs.ts'),
    import('../src/data/aufbewahrung.ts'),
  ])
  const ab = aufbewahrtAb(VERTEILUNG_WOCHEN)

  const wochen = await rest(`weeks?select=start&congregation_id=eq.${cong}&start=gte.${ab}`)
  const bekannteWochen = new Set(wochen.map((w) => w.start))
  // Mit dem Stand: Geschrieben wird nur, solange die Woche noch so dasteht (`wocheSchreiben`).
  const fsRows = await rest(`fs_weeks?select=start,data,updated_at&congregation_id=eq.${cong}&start=gte.${ab}`)
  const fsNachStart = new Map(fsRows.map((r) => [r.start, r.data ?? []]))
  const fsStand = new Map(fsRows.map((r) => [r.start, r.updated_at]))
  console.log(`App: ${personen.length} Personen, ${wochen.length} Programmwochen, ${fsRows.length} Treffpunkt-Wochen ab ${ab}.`)

  const summe = { gesetzt: 0, angelegt: 0, nachgefuehrt: 0, offen: 0, geschuetzt: 0, mehrdeutig: 0, ohnePid: 0, entfernt: 0 }
  const geschrieben = []
  let ohneWoche = 0
  let zuAlt = 0
  for (const [montag, tps] of [...jeWoche].sort((a, b) => a[0].localeCompare(b[0]))) {
    // Älter als ein Jahr: gar nicht erst hinein (T125).
    if (montag < ab) { zuAlt++; continue }
    if (!bekannteWochen.has(montag)) { ohneWoche++; continue }
    const vorher = fsNachStart.get(montag) ?? []
    // Aus den Exporten führt NWS jeden Termin der Woche — was ein früherer
    // Export-Lauf angelegt hat und jetzt fehlt, ist verlegt oder gestrichen.
    const veraltet = exporte ? (inst) => ausExportAngelegt(inst, montag) : undefined
    const z = verteileFsWoche(vorher, tps, bind, { nurLeere, standardOrt, veraltet })
    for (const k of Object.keys(summe)) summe[k] += z[k]
    if (z.geaendert) {
      const verfallen = fsVerwaisteZusagen(vorher, z.insts, montag)
      geschrieben.push({ montag, insts: z.insts, stand: fsStand.get(montag) ?? null, z, verfallen })
    }
  }
  const verfallen = geschrieben.reduce((n, g) => n + g.verfallen.length, 0)

  console.log(
    `\nLeiter gesetzt: ${summe.gesetzt}` +
    ` · Treffpunkte angelegt: ${summe.angelegt}` +
    ` · nachgeführt: ${summe.nachgefuehrt}` +
    ` · in NWS offen: ${summe.offen}` +
    (summe.entfernt ? ` · entfernt (NWS führt sie nicht mehr): ${summe.entfernt}` : ''),
  )
  if (summe.geschuetzt) console.log(`--nur-leere hat ${summe.geschuetzt} besetzte Treffpunkte geschützt.`)
  if (summe.mehrdeutig) console.log(`! ${summe.mehrdeutig} Termine passten auf mehrere Gruppentreffpunkte — nicht zugeordnet.`)
  if (summe.ohnePid) console.log(`Leiter ohne App-Person (nur Name gesetzt): ${summe.ohnePid}`)
  if (ohneWoche) console.log(`Wochen ohne jw.org-Import übersprungen: ${ohneWoche}`)
  if (zuAlt) console.log(`Älter als ein Jahr (vor ${ab}), nicht übernommen: ${zuAlt} NWS-Wochen`)
  if (fehlendePersonen.size) {
    console.log('\nNWS-Leiter ohne App-Person (Personen neu importieren?):')
    console.log(`  ${[...fehlendePersonen].sort().join(', ')}`)
  }

  console.log('\nGrundplan-Vorschlag (nur zum Vergleich, wird NICHT eingetragen):')
  for (const v of grundplanVorschlag(treffpunkte)) {
    console.log(`  ${v.woechentlich ? 'wöchentlich ' : '            '}${v.text}`)
  }

  if (arg.trocken) {
    console.log(`\n--trocken: nichts geschrieben (${geschrieben.length} Wochen wären betroffen).`)
    for (const g of geschrieben.slice(0, 5)) {
      console.log(`  ${g.montag}: ${g.z.gesetzt} Leiter, ${g.z.angelegt} angelegt, ${g.z.nachgefuehrt} nachgeführt, ${g.z.entfernt} entfernt`)
    }
    if (verfallen) console.log(`  ${verfallen} Zusagen fielen weg — der Treffpunkt bekäme einen anderen Leiter.`)
    return
  }

  // Die Woche und die verfallenen Zusagen in einer Transaktion — wie in der
  // App. Ohne Stand legt der Aufruf die Woche an.
  for (const g of geschrieben) {
    await wocheSchreiben(rest, { tabelle: 'fs_weeks', cong, start: g.montag, stand: g.stand, data: g.insts, verfallen: g.verfallen })
  }
  console.log(`\nGeschrieben: ${geschrieben.length} Treffpunkt-Wochen aktualisiert.`)
  if (verfallen) console.log(`${verfallen} Zusagen gelöscht — ihr Treffpunkt hat einen anderen Leiter.`)
}

alsSkript(import.meta.url, main)
