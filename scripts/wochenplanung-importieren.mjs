#!/usr/bin/env node
/**
 * Wochenplanung aus New World Scheduler → Versammlung.app.
 *
 * **Was dieses Skript tut — und was nicht.** Das Programm einer Woche
 * (Abschnitte, Lieder, Titel, Zeitrahmen, Schriftstellen, Übersetzungen) kommt
 * bei uns **von jw.org** über „Nächste Woche importieren"; nur dort steht es
 * amtlich und in jeder Sprache. New World Scheduler kennt dasselbe Programm,
 * trägt aber zusätzlich die **Zuteilungen** — wer Vorsitz hat, betet, den
 * Vortrag hält, den Schülerteil macht … Dieses Skript nimmt genau die
 * Zuteilungen und spielt sie **auf die bereits importierten jw.org-Wochen**.
 *
 * Es baut also keine Wochen; es füllt die offenen Plätze bestehender. Wochen
 * ohne jw.org-Import bleiben unberührt (und werden gemeldet). Damit gilt
 * weiterhin [[an-jw-org-messen]]: die Struktur ist die amtliche, wir erfinden
 * keine.
 *
 * **Höchstens ein Jahr zurück** (T125, 16.10.2026): Was vor dem Montag vor einem
 * Jahr liegt, kommt nicht hinein — die App lädt es nicht, und die Datenbank
 * räumt es (`aufbewahrtAb` in `src/data/aufbewahrung.ts`). Gemeldet wird, wie
 * viele NWS-Wochen deshalb draußen blieben.
 *
 * **Zuordnung.** Alles hängt am Montag der Programmwoche. NWS datiert die
 * Zusammenkunft unter der Woche auf den Montag, das Wochenende auf den Samstag
 * (= Montag + 5) — beides wird auf den Montag der Woche zurückgerechnet, den
 * `weeks.start` trägt. Personen werden über den **Anzeigenamen** an die
 * `pid` (Person-Id) der App gebunden; beide Seiten stammen aus denselben
 * NWS-Stammdaten, die Namen sind identisch. Namensgleichheit ist Absicht (die
 * App bindet Zuteilungen selbst so) — Dubletten werden gemeldet, nicht geraten.
 *
 * **Feste Programmplätze** werden gefüllt: Vorsitz, Gebete, Vortrag/Geistige
 * Schätze/Bibellesung, Schülerteile (mit Partner), „Leben als Christ",
 * Versammlungsbibelstudium (Leiter/Leser), Ratgeber; am Wochenende Vorsitz,
 * Wachtturm-Leser, öffentlicher Vortrag (Redner + Thema, wenn vorhanden) und
 * die Lieder. Die Zusätzliche Klasse (Ratgeber) kommt nur aus den Tabellen; was
 * die Exporte dort führen, wird gezählt gemeldet.
 *
 * **Der Redner des öffentlichen Vortrags** bekommt die Rolle wie in der App: Ist
 * er eine Person der App, „Redner" (mit Aufgabe, Zusage und Mitteilung), sonst
 * „Gastredner" samt seiner Versammlung.
 *
 * **Der Leiter des Wachtturm-Studiums** steht in NWS nicht je Woche, sondern
 * als Einstellung der Versammlung — bis zum 18.10.2026 blieb sein Platz
 * deshalb offen. Jetzt kommt er aus den festen Rollen der App (Personen ›
 * Aufgabenbereiche › Feste Rollen): der feste Leiter, ist er abwesend oder am
 * Wochenende schon eingeteilt, sein Vertreter. Dieselbe Regel wie beim Holen
 * einer Woche (`festenWtLeiterEintragen`), nach den NWS-Zuteilungen — wer dort
 * schon Vorsitz hat, leitet nicht auch noch. Besetzt wird nur ein leerer Platz,
 * auch ohne `--nur-leere`: NWS weiß über ihn nichts, was einen Namen
 * überschreiben dürfte.
 *
 * **Hilfsdienste** (NWS „Duties") werden ebenfalls gefüllt, personenbasiert und
 * je Zusammenkunft (NWS datiert sie wie die Programme: Mo = Mitte, Sa =
 * Wochenende). Die sechs NWS-Dienste bilden 1:1 auf die App-Dienste ab —
 * Saalordner→`saal`, Türordner→`ord`, Rundgangsordner→`rund`, Mikrofone→`mik`,
 * Audio/Video→`ton`, Zoomordner→`zoom` (an deinem Datensatz verifiziert). Mehr
 * Eingeteilte, als der Dienst in der App Plätze hat, werden nicht geschrieben,
 * sondern gemeldet: Die App zeigte sie nicht. Die
 * **Reinigung** wird als Gruppen-Rotation in `rein` gesetzt: NWS teilt sie einer
 * Felddienstgruppe zu („PDG-N"), die auf die App-Gruppe „Gruppe N" abgebildet
 * wird (der Name steht ohne pid im Slot, wie bei jeder Gruppen-Rotation). „Dienst
 * 7" (ohne App-Pendant), Garten und Instandhaltung werden nur gezählt gemeldet.
 *
 * **Zwei Quellen.** Die entschlüsselten NWS-Tabellen (`--daten`) oder die
 * Exporte, die NWS selbst schreibt: die **Wochenübersicht** eines Monats (docx)
 * und die **Personenliste** (CSV), über die jeder Name an seine NWS-Id und damit
 * an die App-Person kommt (`nws-exporte.mjs`). Die Exporte sind der Weg, seit
 * NWS seine Daten nicht mehr offen entschlüsselbar ablegt; sie tragen keine
 * Liednummern, das Programm behält also seine Lieder.
 *
 * **Geschrieben wird nur, was sich ändert.** Steht in einer Woche schon genau
 * das, was NWS führt, bleibt sie unberührt — jedes Schreiben höbe ihren Stand,
 * und ein Planer, der sie gerade offen hat, träfe beim Speichern auf einen
 * Konflikt. `--trocken` nennt Platz für Platz, was sich ändern würde.
 *
 * ---------------------------------------------------------------- Aufruf ----
 *
 *   node scripts/wochenplanung-importieren.mjs \
 *     --daten C:\DATA\Claude\nws-export\MyData-decrypted \
 *     [--cong <congregation-id>] [--nur-leere] [--trocken]
 *
 *   node scripts/wochenplanung-importieren.mjs \
 *     --wochenuebersicht "<…> November 2026 Wochenübersicht.docx,<…> Dezember 2026 Wochenübersicht.docx" \
 *     --personen "<…> NWS Desktop Personen (N).csv" \
 *     [--leben-und-dienst "<…> November 2026 Programm der Leben-und-Dienst-Zusammenkunft.docx,<…>"] \
 *     [--cong <id>] [--nur-leere] [--trocken]
 *
 * Monat und Jahr einer Wochenübersicht stehen in ihrem Dateinamen, so wie NWS
 * ihn vergibt. Das Programm der Leben-und-Dienst-Zusammenkunft liefert nur den
 * Tag unter der Woche — ohne es bleibt ein verlegter Tag (Kreisaufseher:
 * Dienstag) unbemerkt.
 *
 * **Aus den Exporten kommt auch der Ablauf** von „Unser Leben als Christ"
 * (`ablaufAngleichen`): eingeschobene Punkte, eigene Themen, Minuten, das Thema
 * des Dienstvortrags — und die Woche des Kreisaufsehers, die NWS als solche
 * führt, bekommt in der App ihren Anlass. Der Ablauf folgt NWS auch mit
 * `--nur-leere`, wie die Liednummern.
 *
 * **Nichts vorher setzen.** Die Projekt-URL holt sich das Skript aus
 * `.env.local` (`VITE_SUPABASE_URL`), und nach dem Schlüssel fragt es, wenn
 * keiner in der Umgebung steht — verdeckt, mit dem Link aufs Dashboard daneben.
 * Wer `SUPABASE_SECRET_KEY` gesetzt hat, wird nicht gefragt.
 *
 * `--trocken`  zeigt nur, was geschähe, und schreibt nichts.
 * `--nur-leere` füllt nur offene Plätze; ohne die Flagge gewinnt NWS auch über
 *              bereits gesetzte Namen. Die Flagge schützt **Zuteilungen** —
 *              Liednummern gehören zur Programmstruktur und folgen immer NWS.
 *
 * Übersprungen wird, was der Planer selbst entschieden hat: Wochen mit
 * Gedächtnismahl oder Kongress und einzeln gestrichene Zusammenkünfte. NWS
 * kennt beides nicht und teilte sonst ins Leere. Die Woche des Kreisaufsehers
 * nur, wenn App und NWS sie nicht übereinstimmend als solche führen. Ebenso
 * eine Woche, für die NWS kein Programm führt (im Export ein leeres Gerüst,
 * etwa beim Kongress): Eingeteilt ist dort niemand.
 *
 * Der **Service-Role-Key** umgeht RLS und darf niemals in die App oder ins
 * Repository. Personenbezogene Daten — Ausgaben nicht einchecken.
 */

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  alleZeilen,
  alsSkript,
  appCodeBereit,
  argumente,
  ladeTabellen,
  personDisplayName,
  restKlient,
  versammlungHolen,
  wocheSchreiben,
  WOCHENTAG_NAMEN,
  zugangsdaten,
} from './gemeinsam.mjs'
import {
  csvLesen,
  docxDokument,
  exportNamensAufloeser,
  monatAusDateiname,
  tageAusLebenUndDienst,
  wochenAusUebersicht,
} from './nws-exporte.mjs'

/* ===================== Stabile Identität (uuid5) ========================== */

/**
 * Deterministische uuid5 (RFC 4122) — **dieselbe Ableitung wie der
 * Personen-Generator** (`build-personen-sql.mjs`): die App-Person trägt
 * `uuid5("person:<NWS-ID>")` als `id`. Darüber lässt sich eine NWS-Person
 * eindeutig ihrer App-Person zuordnen, auch wenn zwei denselben Anzeigenamen
 * tragen (Dublette „Paul Beispiel"). Namespace und Eingabeform müssen exakt zum
 * Generator passen, sonst stimmt die id nicht.
 */
const UUID_NS = '6ba7b810-9dad-11d1-80b4-00c04fd430c8'
export function uuid5(name) {
  const ns = Buffer.from(UUID_NS.replace(/-/g, ''), 'hex')
  const h = createHash('sha1').update(ns).update(name, 'utf8').digest()
  h[6] = (h[6] & 0x0f) | 0x50 // Version 5
  h[8] = (h[8] & 0x3f) | 0x80 // Variante
  const s = h.subarray(0, 16).toString('hex')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`
}

/* ===================== NWS-Aufzählungen (aus der Assembly) ================= */

/** PartTypes-Index der Zuteilungen unter der Woche (CLMAssignment.c). */
export const PART = {
  Chairman: 0, OpeningPrayer: 1, ClosingPrayer: 2, TreasuresTalk: 3, SpiritualGems: 4,
  AuxCounselor: 5, BibleReading: 6, Apply1: 7, Apply2: 8, Apply3: 9, Apply4: 10,
  Apply1Assistant: 11, Apply2Assistant: 12, Apply3Assistant: 13, Apply4Assistant: 14,
  Living1: 15, Living2: 16, CBS: 17, CBSReader: 18, Unknown: 19, Living3: 20,
}
/** AssignmentTypes am Wochenende (Assignment.a). */
export const ASG = {
  LocalPublicTalk: 0, AwayPublicTalk: 1, Chairman: 2, WatchtowerReader: 3,
  CustomWeekend1: 4, CustomWeekend2: 5, FieldServiceConductor: 6, CustomFieldService: 7,
  Hospitality: 8, PublicWitnessing: 9,
}

/**
 * Die Rollen des Redners am Vortragsplatz, wie die App sie kennt
 * (`ROLE_OWN_SPEAKER`, `ROLE_GUEST_SPEAKER`). An `Gastredner` hängt, dass es
 * weder Zusage noch Mitteilung gibt.
 */
export const REDNER_ROLLE = { eigen: 'Redner', gast: 'Gastredner' }

/**
 * NWS-Dienst (Duty1..6) → App-Dienstschlüssel. An diesem Datensatz verifiziert
 * (Audio/Video = Duty5, Zoomordner = Duty6). Duty7+ hat kein App-Pendant.
 */
export const DUTY_KEY = { 1: 'saal', 2: 'eingang', 3: 'rund', 4: 'mik', 5: 'ton', 6: 'zoom' }

/**
 * DutyType (Duty.c) → { key, pos } oder { skip }. Die Dienste liegen ab 28 in
 * Zweierschritten (Position 1/2 je Dienst): `Duty = ⌊(c-28)/2⌋+1`,
 * `pos = (c-28) mod 2 + 1`. Reinigung/Garten/Instandhaltung/Benutzerdefiniert
 * tragen eigene Bereiche und werden übersprungen (Reinigung ist gruppenbasiert,
 * in der App eine Rotation).
 */
export function dutySlot(c) {
  if ((c >= 13 && c <= 16) || (c >= 24 && c <= 27)) return { skip: 'reinigung' }
  if (c >= 48 && c <= 51) return { skip: 'instandhaltung' }
  if (c >= 52 && c <= 55) return { skip: 'garten' }
  if (c === 56) return { skip: 'custom' }
  const auf = (duty, pos) => (DUTY_KEY[duty] ? { key: DUTY_KEY[duty], pos } : { skip: 'dienst7' })
  // DutyTypes-Enum (an der NWS-Assembly abgelesen): Duty1–3 je 2 Positionen
  // (28–33), **Duty4 (Mikrofone) VIER** (34–37), Duty5–9 je 2 (38–47). Der Sprung
  // bei Duty4 ist der Grund, warum ⌊(c-28)/2⌋ ab c=36 falsch läge (mik3→ton usw.).
  if (c >= 28 && c <= 33) return auf(Math.floor((c - 28) / 2) + 1, ((c - 28) % 2) + 1)
  if (c >= 34 && c <= 37) return auf(4, c - 33) // Mikrofone P1–P4
  if (c >= 38 && c <= 47) return auf(Math.floor((c - 38) / 2) + 5, ((c - 38) % 2) + 1)
  return { skip: 'unbekannt' }
}

/** Zusammenkunft, zu der ein NWS-Dienst gehört: Mo → Mitte, Sa/So → Wochenende. */
export function meetingOfDuty(iso) {
  const wd = new Date(`${nurDatum(iso)}T12:00:00Z`).getUTCDay()
  if (wd === 1) return 'mid'
  if (wd === 6 || wd === 0) return 'we'
  return null
}

/** Anzeige-Name je Dienstschlüssel (für den Zuordnungs-Bericht). */
export const DIENST_ANZEIGE = {
  saal: 'Saalordner', eingang: 'Türordner', rund: 'Rundgangsordner',
  mik: 'Mikrofone', ton: 'Audio/Video', zoom: 'Zoomordner', rein: 'Reinigung',
}
/**
 * Muster, an dem der passende **App-Dienst** über seinen Namen erkannt wird.
 * Nötig, weil in der App angelegte Dienste keinen festen Schlüssel (`rund`)
 * tragen, sondern `svc-<uuid>` — dann greift der Name.
 */
const DIENST_MUSTER = {
  saal: /saalordner|\bsaal/i,
  eingang: /eingangsordner|türordner|\btür/i,
  rund: /rundgang/i,
  mik: /mikrofon/i,
  ton: /\bton\b|audio|video/i,
  zoom: /zoom/i,
  rein: /reinig/i,
}

/**
 * Kanonischer Dienstschlüssel (saal/ord/…) → tatsächlicher `services.key` der
 * Versammlung. Bevorzugt den festen Schlüssel; sonst über den Namen (App-Dienste
 * mit `svc-<uuid>`). Ein Dienst wird höchstens einmal vergeben. Reine Funktion.
 *
 * @returns {Record<string, string>}
 */
export function dienstZuordnung(services) {
  const map = {}
  const belegt = new Set()
  for (const kanon of Object.keys(DIENST_MUSTER)) {
    let s = services.find((x) => x.key === kanon)
    if (!s) s = services.find((x) => !belegt.has(x.key) && DIENST_MUSTER[kanon].test(x.name ?? ''))
    if (s) { map[kanon] = s.key; belegt.add(s.key) }
  }
  return map
}

/* ============================= Datum ====================================== */

/**
 * Reines Datum aus einem NWS-Wert. NWS schreibt den Tag mal ohne, mal mit
 * Uhrzeit („2026-08-10", „2026-08-10T00:00:00", in den Sicherungen bis April
 * 2026 auch mit „Z"), nie verschoben (gemessen 18.10.2026).
 *
 * Steht hier und nicht mehr in `nws-personen.mjs` (das es weiterreicht), weil
 * auch `mondayOf` es braucht: Mit angehängter Uhrzeit stieg der Import dort mit
 * „Invalid time value" aus.
 */
export function nurDatum(wert) {
  return typeof wert === 'string' ? wert.slice(0, 10) : ''
}

/** Montag (ISO) der Woche, in der `iso` liegt. NWS-Wochenende (Sa) → dieser Montag. */
export function mondayOf(iso) {
  const d = new Date(`${nurDatum(iso)}T12:00:00Z`)
  const shift = (d.getUTCDay() + 6) % 7 // Mo=0 … So=6
  d.setUTCDate(d.getUTCDate() - shift)
  return d.toISOString().slice(0, 10)
}

/* ===================== NWS-Wochen einsammeln ============================== */

const lebend = (arr) => arr.filter((x) => !x.Deleted)

/**
 * Rohzuteilungen je Programmwoche aus den entschlüsselten NWS-Tabellen.
 * `nwsNameOf(ref)` löst eine Personen-Referenz (mid **oder** volle ID) zum
 * NWS-Anzeigenamen auf. Ergebnis: Map Montag → { mid, we }; jeder Platz ist ein
 * Name (String) oder `null` (keine Zuteilung). Reine Funktion.
 *
 * @param {(id: number) => string | null} [groupNameOf]
 */
export function sammleNwsWochen(t, nwsNameOf, groupNameOf = () => null) {
  const wochen = new Map()
  const holen = (montag) => {
    let w = wochen.get(montag)
    if (!w) {
      w = {
        mid: {
          chairman: null, openingPrayer: null, closingPrayer: null, auxCounselor: null,
          treasuresTalk: null, spiritualGems: null, bibleReading: null,
          apply: [], living: [], cbs: null, cbsReader: null, helpers: {}, cleaning: null,
        },
        we: {
          chairman: null, watchtowerReader: null, speaker: null,
          openingSong: null, closingSong: null, helpers: {}, cleaning: null,
        },
      }
      wochen.set(montag, w)
    }
    return w
  }

  // --- Zusammenkunft unter der Woche (CLMAssignments, datiert auf Montag) ---
  for (const a of lebend(t.clmAssignments ?? [])) {
    const montag = mondayOf(a.a)
    const w = holen(montag).mid
    const name = nwsNameOf(a.b)
    if (a.e) continue // e = Schulungsraum (Zusätzliche Klasse) → Hauptsaal unberührt lassen
    switch (a.c ?? PART.Chairman) {
      case PART.Chairman: w.chairman = name; break
      case PART.OpeningPrayer: w.openingPrayer = name; break
      case PART.ClosingPrayer: w.closingPrayer = name; break
      case PART.AuxCounselor: w.auxCounselor = name; break
      case PART.TreasuresTalk: w.treasuresTalk = name; break
      case PART.SpiritualGems: w.spiritualGems = name; break
      case PART.BibleReading: w.bibleReading = name; break
      case PART.CBS: w.cbs = name; break
      case PART.CBSReader: w.cbsReader = name; break
      case PART.Apply1: setPaar(w.apply, 0, 'student', name); break
      case PART.Apply2: setPaar(w.apply, 1, 'student', name); break
      case PART.Apply3: setPaar(w.apply, 2, 'student', name); break
      case PART.Apply4: setPaar(w.apply, 3, 'student', name); break
      case PART.Apply1Assistant: setPaar(w.apply, 0, 'assistant', name); break
      case PART.Apply2Assistant: setPaar(w.apply, 1, 'assistant', name); break
      case PART.Apply3Assistant: setPaar(w.apply, 2, 'assistant', name); break
      case PART.Apply4Assistant: setPaar(w.apply, 3, 'assistant', name); break
      case PART.Living1: w.living[0] = name; break
      case PART.Living2: w.living[1] = name; break
      case PART.Living3: w.living[2] = name; break
      default: break
    }
  }

  // --- Wochenende: Lieder aus WeekendMeetingSchedules (datiert auf Samstag) ---
  for (const s of lebend(t.weekendSchedules ?? [])) {
    const w = holen(mondayOf(s.d)).we
    if (s.i != null) w.openingSong = s.i
    if (s.f != null) w.closingSong = s.f
  }
  // --- Wochenende: Zuteilungen (Assignments, datiert auf Samstag) ---
  for (const a of lebend(t.assignments ?? [])) {
    if (!a.dt) continue
    const w = holen(mondayOf(a.dt)).we
    switch (a.a ?? ASG.LocalPublicTalk) {
      case ASG.Chairman: w.chairman = a.e || nwsNameOf(a.b); break
      case ASG.WatchtowerReader: w.watchtowerReader = a.e || nwsNameOf(a.b); break
      case ASG.LocalPublicTalk:
        w.speaker = {
          name: a.e || nwsNameOf(a.b), external: Boolean(a.e),
          herkunft: a.d || null, theme: a.g || null, number: a.f || null,
        }
        break
      default: break
    }
  }

  // --- Hilfsdienste (Duties): Mo → Mitte, Sa → Wochenende, je Position -------
  for (const du of lebend(t.duties ?? [])) {
    const mk = meetingOfDuty(du.a)
    if (!mk) continue
    const slot = dutySlot(du.c ?? -1)
    if (du.d === 1) {
      // Gruppenzuteilung: nur die Reinigung geht als Gruppen-Rotation in `rein`.
      // (13/14/15/16 = Zwischen-/Wöchentliche Reinigung; tragen dieselbe Gruppe.)
      if (slot.skip === 'reinigung') holen(mondayOf(du.a))[mk].cleaning = groupNameOf(du.b)
      continue
    }
    if (slot.skip) continue
    const helpers = holen(mondayOf(du.a))[mk].helpers
    const arr = (helpers[slot.key] ??= [])
    arr[slot.pos - 1] = nwsNameOf(du.b)
  }

  return wochen
}

function setPaar(arr, i, feld, name) {
  if (!arr[i]) arr[i] = { student: null, assistant: null }
  arr[i][feld] = name
}

/* ===================== Namen → App-Personen auflösen ====================== */

/**
 * Aus den NWS-Rohnamen (String|null) werden aufgelöste Plätze
 * `{ name, pid? }|null`. `bind(name)` liefert `{ name, pid }` für eine bekannte
 * Person, sonst `{ name }` (externer Redner) — und `null` bleibt `null`.
 */
export function loeseWoche(w, bind) {
  const b = (n) => (n == null ? null : bind(n))
  // Der Kreisaufseher ist ein Gast: Sein Name bleibt Text, wie bei einem
  // Gastredner. Er hält beide Vorträge der Woche — den unter der Woche, den NWS
  // ihm zuteilt, und den Schlussvortrag am Wochenende, den die Woche des
  // Kreisaufsehers erst mitbringt (`setDienstwoche`) und NWS nicht eigens führt.
  const kreisaufseher = w.mid.kreisaufseher ? { name: w.mid.kreisaufseher } : null
  return {
    mid: {
      kreisaufseher,
      chairman: b(w.mid.chairman), openingPrayer: b(w.mid.openingPrayer),
      closingPrayer: b(w.mid.closingPrayer), auxCounselor: b(w.mid.auxCounselor),
      treasuresTalk: b(w.mid.treasuresTalk), spiritualGems: b(w.mid.spiritualGems),
      bibleReading: b(w.mid.bibleReading), cbs: b(w.mid.cbs), cbsReader: b(w.mid.cbsReader),
      apply: w.mid.apply.map((p) => ({ student: b(p?.student), assistant: b(p?.assistant) })),
      living: w.mid.living.map(b),
      helpers: loeseHelpers(w.mid.helpers, b, w.mid.cleaning),
    },
    we: {
      kreisaufseher,
      chairman: b(w.we.chairman), watchtowerReader: b(w.we.watchtowerReader),
      speaker: w.we.speaker ? { ...bindSpeaker(w.we.speaker, bind) } : null,
      openingSong: w.we.openingSong, closingSong: w.we.closingSong,
      helpers: loeseHelpers(w.we.helpers, b, w.we.cleaning),
    },
  }
}

/**
 * Hilfsdienst-Namen (String|null) → aufgelöste Plätze `{name,pid?}|null`. Die
 * Reinigung (`cleaning`) ist eine Gruppen-Rotation: der Gruppenname steht ohne
 * pid im `rein`-Slot — nicht über `bind`, denn er meint keine Person.
 */
function loeseHelpers(helpers, b, cleaning) {
  const out = {}
  for (const [key, arr] of Object.entries(helpers)) {
    out[key] = arr.map((n) => (n == null ? null : b(n)))
  }
  if (cleaning) out.rein = [{ name: cleaning }]
  return out
}

function bindSpeaker(sp, bind) {
  // Extern (Freitext) oder ohne auflösbaren Namen → nicht binden; sonst Person.
  const gebunden = sp.external || !sp.name ? { name: sp.name ?? '' } : bind(sp.name)
  return { ...gebunden, herkunft: sp.herkunft, theme: sp.theme, number: sp.number }
}

/* ===================== Slots einer Woche füllen =========================== */

/** Programmpunkte eines Abschnitts (ohne Lied-Zeilen). */
export function partItems(section) {
  return (section?.items ?? []).filter((it) => Array.isArray(it.names))
}
const byFarbe = (m, farbe) => m.sections.find((s) => s.farbe === farbe)

/** Schlusslied-Nummer in einen Titel setzen („… · Lied · …" → „… · Lied 151 · …"). */
export function mitLiedNummer(title, nr) {
  if (nr == null) return title
  const atoms = title.split(' · ')
  const i = atoms.findIndex((a) => a === 'Lied' || a.startsWith('Lied '))
  if (i < 0) return title
  atoms[i] = `Lied ${nr}`
  return atoms.join(' · ')
}

/**
 * Einen Platz setzen. `val` = `{ name, pid? }` oder `null`. Liefert, ob gesetzt
 * wurde (für den Bericht). `nurLeere` lässt bereits besetzte Plätze in Ruhe.
 * Rolle/Bereich/Geschlecht des Slots bleiben unangetastet.
 */
export function setSlot(names, idx, val, zaehler, nurLeere) {
  if (!val || !val.name) return false
  const slot = names?.[idx]
  if (!slot) { zaehler.fehlplatz++; return false }
  return setSlotObj(slot, val, zaehler, nurLeere)
}

/**
 * Dasselbe auf einem Platz-**Objekt**. Der Ratgeber der Zusätzlichen Klasse
 * steht als einziger Platz nicht in einer Namensliste, sondern direkt in
 * `meeting.auxRatgeber` — er soll aber denselben Regeln folgen: `nurLeere`
 * achten und eine alte `pid` löschen, wenn NWS keine mitbringt (sonst trüge der
 * neue Name die Id der vorigen Person, und `gehoertZu` zählte die Aufgabe der
 * falschen Person zu).
 */
export function setSlotObj(slot, val, zaehler, nurLeere) {
  if (!val || !val.name) return false
  if (nurLeere && slot.name) return false
  slot.name = val.name
  if (val.pid != null) slot.pid = val.pid
  else delete slot.pid
  zaehler.gesetzt++
  if (val.pid == null) zaehler.ohnePid++
  return true
}

/**
 * Hilfsdienst-Plätze in `meeting.helpers` eintragen — kanonisch wie der Reducer
 * (`assignSlot`): Array mit `{name:''}` bis zur Position auffüllen, dann setzen.
 *
 * `keyMap` bildet den kanonischen Dienstschlüssel (saal/ord/…) auf den echten
 * `services.key` der Versammlung ab (siehe `dienstZuordnung`). Fehlt die
 * Abbildung, gibt es keinen App-Dienst für diesen NWS-Dienst — die Plätze werden
 * dann NICHT geschrieben (die App würde sie ohnehin nicht anzeigen) und gezählt.
 * Ohne `keyMap` (Tests) gilt der Schlüssel unverändert.
 *
 * `anzahl` (Schlüssel → Platzzahl des Dienstes): Was dahinter läge, zeigte die
 * App nicht, hielte die Person aber für beschäftigt. Es wird nicht geschrieben,
 * sondern in `zaehler.ueberPlatzzahl` gesammelt.
 */
export function verteileHelpers(meeting, helpers, zaehler, nurLeere, keyMap, anzahl) {
  meeting.helpers ??= {}
  for (const [key, arr] of Object.entries(helpers)) {
    const zielKey = keyMap ? keyMap[key] : key
    if (!zielKey) {
      const offen = arr.filter((v) => v && v.name).length
      if (offen) zaehler.helferOhneDienst = (zaehler.helferOhneDienst ?? 0) + offen
      continue
    }
    let ziel = meeting.helpers[zielKey]
    const plaetze = anzahl?.[zielKey] ?? Infinity
    const zuViele = arr.filter((v, pos) => pos >= plaetze && v && v.name).length
    if (zuViele) (zaehler.ueberPlatzzahl ??= []).push({ key: zielKey, plaetze, zuViele })
    arr.forEach((val, pos) => {
      if (!val || !val.name || pos >= plaetze) return
      if (!ziel) ziel = meeting.helpers[zielKey] = []
      while (ziel.length <= pos) ziel.push({ name: '' })
      if (nurLeere && ziel[pos].name) return
      ziel[pos] = val.pid != null ? { name: val.name, pid: val.pid } : { name: val.name }
      zaehler.helfer++
      if (val.pid == null) zaehler.helferOhnePid++
    })
  }
}

/** Zuteilungen der Zusammenkunft unter der Woche in `meeting` eintragen. */
export function verteileMitte(meeting, mid, zaehler, nurLeere, keyMap, anzahl) {
  const s = meeting.sections
  const eroeffnung = s[0]
  const abschluss = s[s.length - 1]
  const openNames = partItems(eroeffnung)[0]?.names
  setSlot(openNames, 0, mid.chairman, zaehler, nurLeere)
  setSlot(openNames, 1, mid.openingPrayer, zaehler, nurLeere)
  setSlot(partItems(abschluss)[0]?.names, 0, mid.closingPrayer, zaehler, nurLeere)

  const schaetze = partItems(byFarbe(meeting, 'petrol') ?? {})
  if (schaetze.length) {
    setSlot(schaetze[0].names, 0, mid.treasuresTalk, zaehler, nurLeere)
    const letzte = schaetze[schaetze.length - 1]
    setSlot(letzte.names, 0, mid.bibleReading, zaehler, nurLeere)
    const gems = schaetze.find((p, i) => i > 0 && p !== letzte)
    if (gems) setSlot(gems.names, 0, mid.spiritualGems, zaehler, nurLeere)
  }

  const dienst = partItems(byFarbe(meeting, 'gold') ?? {})
  dienst.forEach((p, i) => {
    const paar = mid.apply[i]
    if (!paar) return
    setSlot(p.names, 0, paar.student, zaehler, nurLeere)
    if (p.names.length > 1) setSlot(p.names, 1, paar.assistant, zaehler, nurLeere)
  })

  const leben = partItems(byFarbe(meeting, 'wein') ?? {})
  if (leben.length) {
    // Der letzte Punkt: das Bibelstudium — in der Woche des Kreisaufsehers sein
    // Dienstvortrag, mit einem Platz und ohne Leser.
    const vbs = leben[leben.length - 1]
    setSlot(vbs.names, 0, mid.cbs ?? mid.kreisaufseher, zaehler, nurLeere)
    if (vbs.names.length > 1) setSlot(vbs.names, 1, mid.cbsReader, zaehler, nurLeere)
    leben.slice(0, -1).forEach((p, k) => setSlot(p.names, 0, mid.living[k], zaehler, nurLeere))
  }

  // Ratgeber nur eintragen, wenn die Woche eine Zusätzliche Klasse führt.
  if (mid.auxCounselor && meeting.auxRatgeber !== undefined) {
    setSlotObj(meeting.auxRatgeber, mid.auxCounselor, zaehler, nurLeere)
  }

  verteileHelpers(meeting, mid.helpers, zaehler, nurLeere, keyMap, anzahl)
}

/** Eigener Redner (mit `pid`) ohne Versammlung, sonst Gast mit seiner. */
function rednerRolle(platz, redner) {
  const eigen = redner.pid != null
  platz.rolle = eigen ? REDNER_ROLLE.eigen : REDNER_ROLLE.gast
  if (!eigen && redner.herkunft) platz.herkunft = redner.herkunft
  else delete platz.herkunft
}

/** Zuteilungen des Wochenendes in `meeting` eintragen. */
export function verteileWochenende(meeting, we, zaehler, nurLeere, keyMap, anzahl) {
  const s = meeting.sections
  const eroeffnung = s[0]
  const abschluss = s[s.length - 1]
  const openItem = partItems(eroeffnung)[0]
  setSlot(openItem?.names, 0, we.chairman, zaehler, nurLeere)
  // Liednummern sind keine Zuteilung, sondern Programmstruktur — sie folgen
  // deshalb auch bei `--nur-leere` immer NWS. (Die Flagge schützt Namen, die
  // der Planer gesetzt hat; ein Lied hat er nicht „vergeben".)
  if (openItem && we.openingSong != null) openItem.title = mitLiedNummer(openItem.title, we.openingSong)

  const vortrag = partItems(byFarbe(meeting, 'petrol') ?? {})[0]
  if (vortrag && we.speaker) {
    // Das Thema gehört zum Redner — es wird nur mitgeschrieben, wenn auch sein
    // Name gesetzt wurde. Sonst stünde bei `--nur-leere` das NWS-Thema über dem
    // Redner, den der Planer selbst eingetragen hat.
    const gesetzt = setSlot(vortrag.names, 0, we.speaker, zaehler, nurLeere)
    // Die Rolle gehört zur Person: Steht sie schon da, richtet sie sich auch bei
    // `--nur-leere` — daran hängen Aufgabe, Zusage und Mitteilung.
    const platz = vortrag.names[0]
    if (platz && (gesetzt || (we.speaker.pid != null && platz.pid === we.speaker.pid))) {
      rednerRolle(platz, we.speaker)
    }
    if (gesetzt && we.speaker.theme) vortrag.title = we.speaker.theme
  }

  const wt = partItems(byFarbe(meeting, 'wein') ?? {})
  if (wt.length) setSlot(wt[wt.length - 1].names, 1, we.watchtowerReader, zaehler, nurLeere)

  // Der Schlussvortrag des Kreisaufsehers — die goldene Sektion gibt es nur in seiner Woche.
  const schlussvortrag = partItems(byFarbe(meeting, 'gold') ?? {})[0]
  if (schlussvortrag) setSlot(schlussvortrag.names, 0, we.kreisaufseher, zaehler, nurLeere)

  const schlussItem = partItems(abschluss)[0]
  if (schlussItem && we.closingSong != null) {
    schlussItem.title = mitLiedNummer(schlussItem.title, we.closingSong)
  }

  verteileHelpers(meeting, we.helpers, zaehler, nurLeere, keyMap, anzahl)
}

/**
 * Eine ganze Woche (jsonb `data`) mit NWS-Zuteilungen füllen; liefert Bericht.
 *
 * **Eine gestrichene Zusammenkunft bleibt leer.** NWS kennt den Ausfall nicht
 * und teilt weiter zu; die Namen lägen unsichtbar in den Daten und träten
 * hervor, sobald der Planer den Strich zurücknimmt — der löscht nur
 * `cancelled`, nicht die Zuteilungen. Sonderwochen (Anlass) fängt schon
 * `main()` ab; hier geht es um einzeln gestrichene Zusammenkünfte, deren Grund
 * kein Anlass der Woche ist („Saal belegt").
 */
export function verteileWoche(data, gebunden, nurLeere, keyMap, anzahl) {
  const zaehler = { gesetzt: 0, ohnePid: 0, fehlplatz: 0, helfer: 0, helferOhnePid: 0, helferOhneDienst: 0, gestrichen: 0, ueberPlatzzahl: [] }
  const faelltAus = (tab) => {
    if (!data.dev?.[tab]?.cancelled) return false
    zaehler.gestrichen++
    return true
  }
  if (data.mid && !faelltAus('mid')) verteileMitte(data.mid, gebunden.mid, zaehler, nurLeere, keyMap, anzahl)
  for (const z of zaehler.ueberPlatzzahl) z.tab = 'mid'
  if (data.we && !faelltAus('we')) verteileWochenende(data.we, gebunden.we, zaehler, nurLeere, keyMap, anzahl)
  for (const z of zaehler.ueberPlatzzahl) z.tab ??= 'we'
  return zaehler
}

/**
 * **Den Ablauf von „Unser Leben als Christ" an NWS angleichen** (3.11.2026).
 *
 * In diesem Abschnitt ändert eine Versammlung ihr Programm: Sie schiebt einen
 * Punkt ein („Kreiskongress Wiederholung"), gibt einem Punkt des Arbeitshefts
 * ihr eigenes Thema, kürzt Minuten, und in der Woche des Kreisaufsehers steht
 * sein Vortrag mit eigenem Thema an der Stelle des Bibelstudiums. Bis hierher kam
 * davon nichts an — ein eingeschobener Punkt fiel samt seinem Bruder still weg.
 *
 * Geändert wird mit den Funktionen, mit denen der Planer den Abschnitt
 * bearbeitet (`app`: `lacAdd`, `lacTitel`, `lacMinuten`, `setPartThema` aus
 * `meeting-edit.ts`): Sie spiegeln jede Änderung in die Sprachvarianten, ziehen
 * das Ende nach und vermerken den Umbau. Hineingereicht, weil dieses Modul ohne
 * App-Code laden soll (Tests, `--daten`).
 *
 * **Zugeordnet wird über die Nummer** (`programmPunkt`): Eine NWS-Zeile mit
 * Nummer ist der Punkt des Arbeitshefts mit dieser Nummer (`num`). Eine ohne
 * nimmt den nächsten Punkt, den keine spätere Zeile beansprucht — einen Punkt des
 * Hefts mit eigenem Thema —, sonst ist sie eingeschoben. Eingeschoben wird wie in
 * der App vor dem Bibelstudium bzw. dem Dienstvortrag; steht der Punkt in NWS
 * weiter vorn oder fehlt ein Punkt des Hefts, passt der Ablauf nicht (`fehler`).
 * Was nur in der App steht (ein eigener Punkt ohne Nummer), bleibt und wird
 * genannt.
 *
 * `ablauf` leer: NWS führt den Abschnitt in dieser Woche nicht — nichts zu tun.
 *
 * Liefert die Woche und `reihe`: für jeden Punkt des Abschnitts außer dem
 * letzten den Index in `living`, dessen Bruder ihn hält (−1: keiner) — die
 * Zuteilung folgt damit dem Punkt, nicht seiner Stelle. Reine Funktion.
 */
export function ablaufAngleichen(data, ablauf, app) {
  if (!ablauf?.length) return { data, reihe: null, nurApp: [] }
  const si = data.mid.sections.findIndex((s) => app.istArt(s, 'lac'))
  if (si < 0) return { fehler: 'in der App fehlt der Abschnitt „Unser Leben als Christ"' }
  let weeks = [data]
  const teile = () => partItems(weeks[0].mid.sections[si])
  const istVbs = (t) => t.names.some((n) => n.bereichsKey === 'leser') && !app.istCoPunkt(t)
  const benannt = (t) => (t.num != null ? `Punkt ${t.num} („${t.title}")` : `„${t.title}"`)

  const T = teile()
  const plan = []
  const nurApp = []
  let p = 0
  for (const [j, z] of ablauf.entries()) {
    let k
    if (z.art === 'ka') k = T.findIndex((t, i) => i >= p && app.istCoPunkt(t))
    else if (z.art === 'vbs') k = T.findIndex((t, i) => i >= p && istVbs(t))
    else if (z.nr != null) k = T.findIndex((t, i) => i >= p && t.num === z.nr)
    else {
      const t = T[p]
      const spaeter = new Set(ablauf.slice(j + 1).map((x) => x.nr).filter((n) => n != null))
      const amEnde = t && (istVbs(t) || app.istCoPunkt(t))
      if (t && !amEnde && !(t.num != null && spaeter.has(t.num))) k = p
      else if (amEnde) {
        plan.push({ zeile: z, neu: true })
        continue
      } else {
        return { fehler: t ? `„${z.titel}" steht in NWS vor ${benannt(t)} — eingeschoben wird vor dem Bibelstudium` : `„${z.titel}" steht in NWS hinter dem Bibelstudium` }
      }
    }
    if (k < 0) {
      const was = z.art === 'ka' ? 'der Dienstvortrag' : z.art === 'vbs' ? 'das Bibelstudium' : `Punkt ${z.nr} („${z.titel}")`
      return { fehler: `${was} steht in NWS, aber nicht an dieser Stelle in der App` }
    }
    for (const t of T.slice(p, k)) {
      if (t.num != null) return { fehler: `${benannt(t)} fehlt in NWS` }
      nurApp.push(t.title)
    }
    plan.push({ zeile: z, iid: T[k].iid, umbenennen: z.art === 'teil' && z.nr == null })
    p = k + 1
  }
  for (const t of T.slice(p)) {
    if (t.num != null) return { fehler: `${benannt(t)} fehlt in NWS` }
    nurApp.push(t.title)
  }

  const stelle = (iid) => weeks[0].mid.sections[si].items.findIndex((x) => !app.isSong(x) && x.iid === iid)
  for (const schritt of plan) {
    const z = schritt.zeile
    if (schritt.neu) {
      const bisher = new Set(teile().map((t) => t.iid))
      weeks = app.lacAdd(weeks, 0, 'mid', si, z.titel)
      schritt.iid = teile().find((t) => !bisher.has(t.iid))?.iid
      if (!schritt.iid) return { fehler: `ein Punkt ohne Titel ist in NWS eingeschoben` }
    }
    const ii = stelle(schritt.iid)
    const item = weeks[0].mid.sections[si].items[ii]
    if (z.art === 'ka' && z.titel && z.titel !== app.TITEL_DIENSTVORTRAG && app.themaVon(item.title, app.TITEL_DIENSTVORTRAG) !== z.titel) {
      weeks = app.setPartThema(weeks, 0, 'mid', si, ii, app.TITEL_DIENSTVORTRAG, z.titel)
    } else if (schritt.umbenennen) {
      weeks = app.lacTitel(weeks, 0, 'mid', si, ii, z.titel)
    }
    if (z.min != null) weeks = app.lacMinuten(weeks, 0, 'mid', si, ii, z.min)
  }

  const inLiving = new Map()
  for (const s of plan.filter((x) => x.zeile.art === 'teil')) inLiving.set(s.iid, inLiving.size)
  const reihe = teile().slice(0, -1).map((t) => inLiving.get(t.iid) ?? -1)
  return { data: weeks[0], reihe, nurApp }
}

/**
 * Die Brüder unter „Unser Leben als Christ" in der Folge der App-Punkte, so wie
 * `verteileMitte` sie Stelle für Stelle liest — nach der `reihe` aus
 * `ablaufAngleichen`. Ohne `reihe` bleibt die Folge aus NWS.
 */
export function livingNachReihe(living, reihe) {
  return reihe ? reihe.map((j) => (j >= 0 ? (living[j] ?? null) : null)) : living
}

/** Anzeige der Anlässe (`AnlassArt`) im Bericht. */
const ANLASS_ANZEIGE = { co: 'Kreisaufseher', mem: 'Gedächtnismahl', kongress: 'Kongress' }

/**
 * Was ein Import an einer Woche ändert, Platz für Platz — für den Bericht des
 * Trockenlaufs. Verglichen werden Namen samt Person-Id, Rolle samt Versammlung, Titel und Minuten der
 * Programmpunkte (das Vortragsthema, die Liednummern), die Hilfsdienste, dazu
 * der Ablauf: ein neuer Anlass, ein verlegter Tag, Punkte, die dazukommen oder
 * wegfallen. Punkte werden über ihre Kennung (`iid`) einander zugeordnet, nicht
 * über ihre Stelle — ein eingeschobener verschiebt die übrigen. Reine Funktion.
 */
export function wochenUnterschiede(vorher, nachher) {
  const out = []
  const wer = (s) => (s?.name ? s.name : '—')
  const anders = (a, b) => (a?.name ?? '') !== (b?.name ?? '') || (a?.pid ?? null) !== (b?.pid ?? null)
  const rolle = (s) => [s?.rolle, s?.herkunft].filter(Boolean).join(' · ') || '—'
  const anlass = (w) => ANLASS_ANZEIGE[w?.anlass?.art] ?? w?.anlass?.art ?? '—'
  if (anlass(vorher) !== anlass(nachher)) out.push({ tab: 'woche', punkt: 'Anlass', platz: 'Art', alt: anlass(vorher), neu: anlass(nachher) })
  const tag = (w, tab) => (w?.dev?.[tab]?.wd != null ? WOCHENTAG_NAMEN[w.dev[tab].wd] : '—')
  for (const tab of ['mid', 'we']) {
    const a = vorher?.[tab]
    const b = nachher?.[tab]
    if (!a || !b) continue
    if (tag(vorher, tab) !== tag(nachher, tab)) out.push({ tab, punkt: 'Zusammenkunft', platz: 'verlegt auf', alt: tag(vorher, tab), neu: tag(nachher, tab) })
    // Ohne Kennung (Proben, Altbestand) die Stelle.
    const kennung = (it, si, ii) => it.iid ?? `@${si}:${ii}`
    const alte = new Map()
    ;(a.sections ?? []).forEach((sec, si) => (sec.items ?? []).forEach((it, ii) => Array.isArray(it.names) && alte.set(kennung(it, si, ii), it)))
    const gesehen = new Set()
    ;(b.sections ?? []).forEach((sec, si) => {
      ;(sec.items ?? []).forEach((it, ii) => {
        if (!Array.isArray(it.names)) return
        const k = kennung(it, si, ii)
        gesehen.add(k)
        const alt = alte.get(k)
        if (!alt) {
          out.push({ tab, punkt: it.title, platz: 'Punkt', alt: '—', neu: it.mins != null ? `neu, ${it.mins} Min.` : 'neu' })
          it.names.forEach((s, ni) => s?.name && out.push({ tab, punkt: it.title, platz: s.rolle || `Platz ${ni + 1}`, alt: '—', neu: wer(s) }))
          return
        }
        if (alt.title !== it.title) out.push({ tab, punkt: alt.title, platz: 'Titel', alt: alt.title, neu: it.title })
        if ((alt.mins ?? null) !== (it.mins ?? null)) out.push({ tab, punkt: it.title, platz: 'Minuten', alt: String(alt.mins ?? '—'), neu: String(it.mins ?? '—') })
        const plaetze = Math.max(alt.names?.length ?? 0, it.names.length)
        for (let ni = 0; ni < plaetze; ni++) {
          const s = it.names[ni]
          const vorig = alt.names?.[ni]
          if (vorig && s && rolle(vorig) !== rolle(s)) out.push({ tab, punkt: it.title, platz: 'Rolle', alt: rolle(vorig), neu: rolle(s) })
          if (!anders(vorig, s)) continue
          out.push({ tab, punkt: it.title, platz: (s ?? vorig)?.rolle || `Platz ${ni + 1}`, alt: wer(vorig), neu: s ? wer(s) : 'entfällt' })
        }
      })
    })
    for (const [k, it] of alte) if (!gesehen.has(k)) out.push({ tab, punkt: it.title, platz: 'Punkt', alt: 'da', neu: 'entfällt' })
    if (anders(a.auxRatgeber, b.auxRatgeber)) out.push({ tab, punkt: 'Zusätzliche Klasse', platz: 'Ratgeber', alt: wer(a.auxRatgeber), neu: wer(b.auxRatgeber) })
    for (const key of new Set([...Object.keys(a.helpers ?? {}), ...Object.keys(b.helpers ?? {})])) {
      const la = a.helpers?.[key] ?? []
      const lb = b.helpers?.[key] ?? []
      for (let i = 0; i < Math.max(la.length, lb.length); i++) {
        if (anders(la[i], lb[i])) out.push({ tab, punkt: `Hilfsdienst ${key}`, platz: `Platz ${i + 1}`, alt: wer(la[i]), neu: wer(lb[i]) })
      }
    }
  }
  return out
}

/**
 * Die NWS-Wochen aus den Exporten (Wochenübersicht + Personenliste) — dieselbe
 * Zwischenform wie `sammleNwsWochen`. Ein Name kommt über die Personenliste an
 * seine NWS-Id und über `uuid5("person:<ID>")` an die App-Person (`appById`:
 * App-Id → Anzeigename); wer dort fehlt, behält seinen Namen aus dem Export.
 * Jede Woche trägt dazu ihre `besonderheit` laut NWS („Kreisaufseher").
 * `uebersprungen.zweiterRaum`: Montag → Zuteilungen der Zusätzlichen Klasse,
 * die nicht übernommen werden.
 *
 * `nwsNamen` sind die Namen der NWS-Personen, für die Meldung, wer in der App
 * fehlt.
 */
export function wochenAusExporten(dateien, personenZeilen, appById) {
  const { idZu, namen: nwsNamen } = exportNamensAufloeser(personenZeilen)
  const person = (text) => {
    const id = idZu(text)
    return id ? (appById.get(uuid5(`person:${id}`)) ?? null) : null
  }
  const wochen = new Map()
  let dienste = 0
  const zweiterRaum = {}
  for (const { name, xml } of dateien) {
    const datum = monatAusDateiname(name)
    if (!datum) throw new Error(`${name}: Monat und Jahr fehlen im Dateinamen („… November 2026 Wochenübersicht.docx").`)
    const { wochen: neu, uebersprungen } = wochenAusUebersicht(xml, { ...datum, person })
    for (const [montag, w] of neu) wochen.set(montag, w)
    dienste += uebersprungen.dienste
    Object.assign(zweiterRaum, uebersprungen.zweiterRaum)
  }
  return { wochen, nwsNamen, uebersprungen: { dienste, zweiterRaum } }
}

/* ============================= Ausführung ================================= */

/** Exportiert für `nws-staende-vereinen.mjs`: Vereint wird genau, was die Importe lesen. */
export const TABELLEN = {
  persons: 'Persons_7.5.json',
  clmAssignments: 'CLMAssignments_7.5.json',
  weekendSchedules: 'WeekendMeetingSchedules_7.5.json',
  assignments: 'Assignments_7.5.json',
  duties: 'Duties_7.5.json',
  fieldServiceGroups: 'FieldServiceGroups_7.5.json',
}

/**
 * NWS-Namensauflösung: mid **und** volle ID → Anzeigename.
 *
 * Ist `appById` (App-Person-`id` → Anzeigename) gegeben, wird die Person zuerst
 * über ihre **stabile id** gesucht (`uuid5("person:<NWS-ID>")`, wie sie der
 * Generator vergibt) und deren App-Anzeigename genommen. Das löst
 * Namensdubletten, die der bloße NWS-Name nicht eindeutig träfe: „Paul Beispiel"
 * steht in der App als „Paul Beispiel (2)" — über den Namen allein findet der
 * Import keinen Treffer, über die id schon. Ohne `appById` (Tests, kein
 * App-Kontext) bleibt der rohe NWS-Name.
 *
 * Getrimmt: NWS-Anzeigenamen tragen vereinzelt ein Leerzeichen am Ende, das
 * sonst den Abgleich mit der App-Person verfehlt („Anna Beispiel “).
 *
 * @param {Map<string, string> | null} [appById]
 */
export function nwsNamensAufloeser(persons, appById = null) {
  const m = new Map()
  for (const p of persons) {
    const roh = (p.d || `${p.a ?? ''} ${p.b ?? ''}`).trim()
    const appName = appById && p.ID != null ? appById.get(uuid5(`person:${p.ID}`)) : undefined
    const name = appName ?? roh
    if (p.mid != null) m.set(p.mid, name)
    if (p.ID != null) m.set(p.ID, name)
  }
  return (ref) => m.get(ref) || null
}

/** Menge aller NWS-Anzeigenamen (lebende Personen) — für die Fehlmeldung. */
export function nwsPersonenNamen(persons) {
  return new Set(lebend(persons).map((p) => (p.d || `${p.a ?? ''} ${p.b ?? ''}`).trim()))
}

/**
 * NWS-Felddienstgruppe (ID) → App-Gruppenname „Gruppe N". Die NWS-Gruppen heißen
 * „PDG-N …" (z. B. „PDG-3 Anna Beispiel"); N ist die App-Gruppennummer (mit dem
 * Betreiber bestätigt: PDG-1…6 = Gruppe 1…6).
 */
export function gruppenNamensAufloeser(fieldServiceGroups) {
  const m = new Map()
  for (const g of lebend(fieldServiceGroups ?? [])) {
    const nr = /PDG-(\d+)/.exec(g.a ?? '')
    if (nr) m.set(g.ID, `Gruppe ${nr[1]}`)
  }
  return (id) => m.get(id) || null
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
  const lebenUndDienst = liste(arg['leben-und-dienst'])
  if (arg['leben-und-dienst'] && (!lebenUndDienst?.length || !exporte)) {
    console.error('--leben-und-dienst "<a.docx>,<b.docx>" gehört zur Wochenübersicht (--wochenuebersicht, --personen).')
    process.exit(2)
  }
  const datenDir = typeof arg.daten === 'string' ? arg.daten : null
  if (!exporte && !datenDir) {
    console.error('Woher die Zuteilungen kommen, muss dastehen: --wochenuebersicht "<a.docx>,<b.docx>" --personen "<Personen.csv>" oder --daten <ordner mit den NWS-Tabellen>.')
    process.exit(2)
  }
  const { url, key } = await zugangsdaten()
  const nurLeere = Boolean(arg['nur-leere'])
  const rest = restKlient(url, key)

  // 1) Versammlung + App-Personen ZUERST — die NWS→App-Namensauflösung braucht
  //    sie, um Dubletten über die stabile id aufzulösen (siehe unten). Ganze
  //    Zeilen: Der feste Studienleiter steht in den Bereichen (`priv`), und wann
  //    er fehlt, sagen die Abwesenheiten und die Zeiten der Versammlung.
  const tabellen = exporte ? null : ladeTabellen(datenDir, TABELLEN)
  // Mit den Wechseln der Regelzeit (`zeiten_ab`): Ohne sie gälte nach einem
  // Wechsel der alte Tag, und jede Woche danach bekäme eine Abweichung.
  const versammlung = await versammlungHolen(rest, arg, 'id,mid_wd,mid_time,we_wd,we_time,zeiten_ab')
  const cong = versammlung.id
  // Die Abwesenheiten seitenweise (`alleZeilen`): Über 1000 Zeilen schnitte
  // PostgREST still ab, und der feste Leiter käme in eine Woche, in der er fehlt.
  const [personen, abwesenheiten] = await Promise.all([
    rest(`persons?select=*&congregation_id=eq.${cong}`),
    alleZeilen(rest, `absences?select=*&congregation_id=eq.${cong}&order=from_date,id`),
  ])
  const nachName = new Map()
  const appById = new Map() // id → Anzeigename, für die id-basierte Auflösung
  for (const p of personen) {
    const n = personDisplayName(p.fn, p.ln)
    if (!nachName.has(n)) nachName.set(n, [])
    nachName.get(n).push({ id: p.id, name: n })
    appById.set(p.id, n)
  }

  // 2) NWS-Zuteilungen einsammeln — Namen über die id an die App-Person gebunden.
  let nwsWochen
  let nwsNamen
  let ausExporten = null
  const tageMitte = new Map()
  if (exporte) {
    ausExporten = wochenAusExporten(
      exporte.map((pfad) => ({ name: path.basename(pfad), xml: docxDokument(pfad) })),
      csvLesen(fs.readFileSync(arg.personen, 'utf8')),
      appById,
    )
    nwsWochen = ausExporten.wochen
    nwsNamen = ausExporten.nwsNamen
    // Der Tag der Zusammenkunft unter der Woche steht nur im Programm der
    // Leben-und-Dienst-Zusammenkunft: Montag → Tag.
    for (const pfad of lebenUndDienst ?? []) {
      for (const tag of tageAusLebenUndDienst(docxDokument(pfad))) tageMitte.set(mondayOf(tag), tag)
    }
  } else {
    const nwsNameOf = nwsNamensAufloeser(tabellen.persons, appById)
    const groupNameOf = gruppenNamensAufloeser(tabellen.fieldServiceGroups)
    nwsWochen = sammleNwsWochen(tabellen, nwsNameOf, groupNameOf)
    nwsNamen = nwsPersonenNamen(tabellen.persons)
  }
  console.log(`NWS: ${nwsWochen.size} Programmwochen mit Zuteilungen.`)
  const dubletten = new Set()
  const fehlendePersonen = new Set()
  const unbekannteNamen = new Set()
  const bind = (roh) => {
    const name = (roh ?? '').trim()
    if (!name) return { name: '' } // kein auflösbarer Name → offener Slot
    const treffer = nachName.get(name)
    if (!treffer || treffer.length === 0) {
      // Kein Treffer: eine NWS-Person, die (noch) nicht in der App steht — oder
      // ein Name, den auch NWS nicht als Person führt. Gastredner kommen hier
      // nicht an (`bindSpeaker`); im Export ist ein solcher Name ein Lesefehler,
      // in den NWS-Tabellen ein Freitext-Eintrag. Beides soll der Bericht nennen.
      if (nwsNamen.has(name)) fehlendePersonen.add(name)
      else unbekannteNamen.add(name)
      return { name }
    }
    if (treffer.length > 1) { dubletten.add(name); return { name } } // mehrdeutig → nur Name
    return { name: treffer[0].name, pid: treffer[0].id }
  }

  // Welche Plätze den Inhaber wechseln, rechnet die App selbst — deren Zusagen
  // verfallen (siehe `wocheSchreiben`). Wie weit zurück, ebenso (T125), und
  // wer das Wachtturm-Studium leitet.
  appCodeBereit()
  const [{ changedSlotKeys }, { festenWtLeiterEintragen }, helpers, { aufbewahrtAb, VERTEILUNG_WOCHEN }, zeilen, { zeitenAus, zeitDerWoche }, { gleicherInhalt }, bearbeiten, { setAnlass }] =
    await Promise.all([
      import('../src/data/planung/zuteilen.ts'),
      import('../src/data/planung/automatik.ts'),
      import('../src/data/helpers.ts'),
      import('../src/data/aufbewahrung.ts'),
      import('../src/lib/zeilen.ts'),
      import('../supabase/functions/_shared/planung.ts'),
      import('../supabase/functions/_shared/gleicher-inhalt.ts'),
      import('../src/data/meeting-edit.ts'),
      import('../src/data/anlass.ts'),
    ])
  const { MEETING_TABS } = helpers
  // Den Ablauf ändern dieselben Funktionen wie in der App (`ablaufAngleichen`).
  const app = { ...helpers, ...bearbeiten }
  const ab = aufbewahrtAb(VERTEILUNG_WOCHEN)
  const appPersonen = personen.map(zeilen.personFromRow)
  const appAbwesenheiten = abwesenheiten.map(zeilen.absenceFromRow)
  const zeiten = zeitenAus(versammlung)

  // Mit dem Stand: Geschrieben wird nur, solange die Woche noch so dasteht (`wocheSchreiben`).
  const wochen = await rest(`weeks?select=start,data,updated_at&congregation_id=eq.${cong}&start=gte.${ab}`)
  const nachStart = new Map(wochen.map((w) => [w.start, w]))
  console.log(`App: ${personen.length} Personen, ${wochen.length} importierte Wochen ab ${ab}.`)

  // Hilfsdienst-Zuordnung: NWS-Dienst → tatsächlicher App-Dienst. In der App
  // angelegte Dienste tragen `svc-<uuid>` statt fester Schlüssel — ohne diese
  // Zuordnung landeten ihre Zuteilungen in einem Schlüssel, den kein Dienst zeigt.
  // `count` und `groups` für die Plätze der Hilfsdienste (`changedSlotKeys`).
  const services = await rest(`services?select=key,name,count,groups&congregation_id=eq.${cong}&order=position`)
  const keyMap = dienstZuordnung(services)
  const anzahl = Object.fromEntries(services.map((s) => [s.key, s.count]))
  console.log('\nHilfsdienst-Zuordnung (NWS → App):')
  for (const kanon of Object.keys(DIENST_ANZEIGE)) {
    const k = keyMap[kanon]
    const s = k ? services.find((x) => x.key === k) : null
    console.log(`  ${DIENST_ANZEIGE[kanon].padEnd(16)} → ${s ? `${s.name} [${k}]` : '— kein App-Dienst, Plätze bleiben ungeschrieben'}`)
  }

  // 3) Woche für Woche füllen
  let getroffen = 0, ohneWoche = 0, sonder = 0, gestrichen = 0, zuAlt = 0, unveraendert = 0
  let gesetzt = 0, ohnePid = 0, fehlplatz = 0, helfer = 0, helferOhnePid = 0, helferOhneDienst = 0
  let wtLeiter = 0, wtVertreter = 0
  const geschrieben = []
  const ohneAnlass = []
  const ohneProgramm = []
  const passtNicht = []
  const nurInDerApp = []
  const zuViele = []
  for (const [montag, roh] of [...nwsWochen].sort((a, b) => a[0].localeCompare(b[0]))) {
    // Älter als ein Jahr: gar nicht erst hinein (T125).
    if (montag < ab) { zuAlt++; continue }
    const zeile = nachStart.get(montag)
    if (!zeile) { ohneWoche++; continue }
    // Ein Anlass baut den Ablauf um: beim Kreisaufseher der Dienstvortrag statt
    // des Bibelstudiums, beim Gedächtnismahl fällt eine Zusammenkunft aus, beim
    // Kongress die Woche. Die Woche des Kreisaufsehers führt NWS selbst
    // („Kreisaufseher" in der Wochenübersicht) und teilt sie zu — die übernimmt
    // der Import samt Anlass (3.11.2026; bis dahin blieb sie dem Planer). Die
    // anderen Anlässe kennt NWS nicht, und führt nur eine Seite die Woche als
    // die des Kreisaufsehers, passt nichts zusammen: Dort plant der Planer.
    // Geprüft wird wie `anlassArt()` in der App.
    const art = zeile.data.anlass?.art
    const kreisaufseher = roh.besonderheit === 'Kreisaufseher'
    if (art && !(art === 'co' && kreisaufseher)) { sonder++; continue }
    if (roh.besonderheit && !kreisaufseher) { ohneAnlass.push(`${montag} „${roh.besonderheit}"`); continue }
    // Ohne Programm (der Kongress) teilt NWS nichts zu — und am leeren Gerüst
    // ließe sich der Ablauf nicht angleichen. Keine Aussage über diese Woche.
    if (roh.ohneProgramm) { ohneProgramm.push(montag); continue }
    // Der Stand davor sagt, wer einen Platz verliert und was sich am Ablauf
    // ändert. Mit dem Montag, den `festenWtLeiterEintragen` unten dazugibt:
    // Sonst zählte ein Blob ohne `start` bei jedem Lauf als geändert.
    const vorher = structuredClone({ ...zeile.data, start: montag })
    let data = kreisaufseher && !art ? setAnlass([zeile.data], 0, 'co')[0] : zeile.data
    // Der Tag folgt NWS: verlegt, wo NWS die Zusammenkunft an einem anderen Tag
    // hält (in der Woche des Kreisaufsehers am Dienstag), sonst der Rhythmus —
    // der dieser Woche, denn die Regelzeit kann zu einem Montag wechseln.
    const tag = tageMitte.get(montag)
    if (tag) {
      const wd = new Date(`${tag}T12:00:00Z`).getUTCDay()
      const soll = wd === zeitDerWoche(zeiten.mid, montag).wd ? undefined : wd
      if (data.dev?.mid?.wd !== soll) data = bearbeiten.setAbweichung([data], 0, 'mid', { wd: soll })[0]
    }
    const angeglichen = ablaufAngleichen(data, roh.mid.ablauf, app)
    if (angeglichen.fehler) { passtNicht.push(`${montag}: ${angeglichen.fehler}`); continue }
    data = angeglichen.data
    if (angeglichen.nurApp.length) nurInDerApp.push(`${montag}: ${angeglichen.nurApp.map((t) => `„${t}"`).join(', ')}`)
    getroffen++
    const gebunden = loeseWoche(roh, bind)
    // Die Brüder unter „Unser Leben als Christ" gehen an ihren Punkt, nicht an seine Stelle.
    gebunden.mid.living = livingNachReihe(gebunden.mid.living, angeglichen.reihe)
    const z = verteileWoche(data, gebunden, nurLeere, keyMap, anzahl)
    for (const u of z.ueberPlatzzahl) {
      const dienst = services.find((s) => s.key === u.key)?.name ?? u.key
      zuViele.push(`${montag} · ${u.tab === 'mid' ? 'Mitte' : 'Wochenende'} · ${dienst}: ${u.zuViele} mehr als die Platzzahl ${u.plaetze}`)
    }
    gesetzt += z.gesetzt; ohnePid += z.ohnePid; fehlplatz += z.fehlplatz; gestrichen += z.gestrichen
    helfer += z.helfer; helferOhnePid += z.helferOhnePid; helferOhneDienst += z.helferOhneDienst
    // Nach den NWS-Zuteilungen: Wer dort schon eingeteilt ist, leitet nicht.
    // Den Montag aus der Spalte, wie beim Laden der App: Der Blob muss ihn
    // nicht tragen, und ohne ihn fände sich keine Abwesenheit zur Woche.
    const wt = festenWtLeiterEintragen({ ...data, start: montag }, appPersonen, appAbwesenheiten, zeiten)
    zeile.data = wt.week
    wtLeiter += wt.eingetragen.length
    wtVertreter += wt.eingetragen.filter((p) => !p.priv.wtLeiter).length
    // Nur, was sich ändert (siehe Kopf): „gesetzt" zählt auch einen Platz, auf
    // dem schon dieselbe Person stand.
    if (gleicherInhalt(vorher, zeile.data)) { unveraendert++; continue }
    const verfallen = MEETING_TABS.flatMap((tab) =>
      vorher[tab] && zeile.data[tab] ? changedSlotKeys(vorher[tab], zeile.data[tab], services, montag, tab) : [],
    )
    geschrieben.push({
      montag, stand: zeile.updated_at, data: zeile.data, verfallen, unterschiede: wochenUnterschiede(vorher, zeile.data),
    })
  }

  // Übersprungene Dienste zählen (Dienst 7/Garten/…) — zur Einordnung. Die
  // Reinigung wird importiert und daher hier NICHT als übersprungen gezählt.
  const uebersprungen = ausExporten?.uebersprungen.dienste ? { benutzerdefiniert: ausExporten.uebersprungen.dienste } : {}
  for (const du of (tabellen?.duties ?? []).filter((x) => !x.Deleted)) {
    const s = dutySlot(du.c ?? -1)
    if (du.d === 1) {
      if (s.skip && s.skip !== 'reinigung') uebersprungen[s.skip] = (uebersprungen[s.skip] ?? 0) + 1
    } else if (s.skip) {
      uebersprungen[s.skip] = (uebersprungen[s.skip] ?? 0) + 1
    }
  }

  console.log(`\nGetroffene Wochen: ${getroffen} (davon schon auf dem Stand von NWS: ${unveraendert}) · ohne jw.org-Import: ${ohneWoche} · Sonderwochen übersprungen: ${sonder}`)
  if (ohneAnlass.length) {
    console.log(`  ! Laut NWS besonders, ohne Gegenstück in der App — nicht übernommen: ${ohneAnlass.join(' · ')}. Diese Wochen plant der Planer.`)
  }
  if (ohneProgramm.length) {
    console.log(`  Ohne Programm in NWS (etwa ein Kongress) — nicht übernommen: ${ohneProgramm.join(', ')}`)
  }
  if (passtNicht.length) {
    console.log(`  ! Ablauf von „Unser Leben als Christ" passt nicht zu NWS — Woche nicht übernommen:`)
    for (const p of passtNicht) console.log(`    ${p}`)
  }
  if (nurInDerApp.length) {
    console.log(`  Eigene Punkte, die nur in der App stehen (bleiben): ${nurInDerApp.join(' · ')}`)
  }
  if (zuAlt) console.log(`Älter als ein Jahr (vor ${ab}), nicht übernommen: ${zuAlt} NWS-Wochen`)
  if (gestrichen) console.log(`Gestrichene Zusammenkünfte übersprungen: ${gestrichen}`)
  console.log(`Programmplätze gesetzt: ${gesetzt} (ohne pid/extern: ${ohnePid}) · Slots fehlten: ${fehlplatz}`)
  console.log(`Hilfsdienst-Plätze gesetzt: ${helfer} (ohne pid: ${helferOhnePid})`)
  if (helferOhneDienst) console.log(`  ! ${helferOhneDienst} Hilfsdienst-Plätze ohne passenden App-Dienst — nicht geschrieben (siehe Zuordnung oben).`)
  if (zuViele.length) {
    console.log('  ! Platzzahl prüfen — nicht geschrieben, weil der Dienst weniger Plätze hat:')
    for (const z of zuViele) console.log(`    ${z}`)
  }
  const nebenraum = Object.entries(ausExporten?.uebersprungen.zweiterRaum ?? {})
  if (nebenraum.length) {
    const n = nebenraum.reduce((summe, [, zahl]) => summe + zahl, 0)
    console.log(`  ! Zusätzliche Klasse: ${n} Zuteilungen aus den Exporten nicht übernommen (Wochen ${nebenraum.map(([w]) => w).join(', ')}); auch den Ratgeber liest der Import dort nicht. In der App eintragen.`)
  }
  console.log(`Leiter des Wachtturm-Studiums eingetragen: ${wtLeiter} (davon Vertreter: ${wtVertreter})`)
  // Hat niemand eine der festen Rollen, bleibt der Platz in jeder Woche offen —
  // das soll auffallen, statt still auszubleiben (etwa: Personen nicht neu erzeugt).
  if (!appPersonen.some((p) => p.priv.wtLeiter || p.priv.wtVertreter)) {
    console.log('  ! Niemand hat die feste Rolle „Wachtturm-Studium-Leiter" oder „Vertreter" — der Platz bleibt offen.')
  }
  const skips = Object.entries(uebersprungen).map(([k, n]) => `${k}: ${n}`).join(' · ')
  if (skips) console.log(`Dienste ohne Import (nur gezählt): ${skips}`)
  if (dubletten.size) console.log(`Mehrdeutige Namen (nur Name, keine pid): ${[...dubletten].join(', ')}`)
  if (fehlendePersonen.size) {
    console.log(`\nNWS-Personen ohne App-Konto (nur Name gesetzt — Personen neu importieren?):`)
    console.log(`  ${[...fehlendePersonen].sort().join(', ')}`)
  }
  if (unbekannteNamen.size) {
    console.log(`\nNamen, die weder eine App-Person noch die NWS-Personenliste treffen (als Freitext gesetzt):`)
    console.log(`  ${[...unbekannteNamen].sort().join(', ')}`)
  }

  const verfallen = geschrieben.reduce((n, g) => n + g.verfallen.length, 0)
  if (arg.trocken) {
    const n = geschrieben.length
    console.log(`\n--trocken: nichts geschrieben. ${n === 0 ? 'Keine Woche würde sich ändern.' : n === 1 ? 'Eine Woche würde sich ändern:' : `${n} Wochen würden sich ändern:`}`)
    const ZK = { woche: 'Woche', mid: 'Mitte', we: 'Wochenende' }
    for (const g of geschrieben) {
      console.log(`\n  ${g.montag}`)
      for (const u of g.unterschiede) console.log(`    ${ZK[u.tab]} · ${u.punkt} · ${u.platz}: ${u.alt} → ${u.neu}`)
    }
    if (verfallen) {
      console.log(`\n  ${verfallen} ${verfallen === 1 ? 'Platz ändert seine' : 'Plätze ändern ihre'} Besetzung — wo dort eine Zusage steht, fiele sie weg.`)
    }
    return
  }

  // 4) Zurückschreiben (nur veränderte Wochen), mit den Zusagen der Plätze,
  //    die den Inhaber wechseln, in einer Transaktion — wie in der App.
  for (const g of geschrieben) {
    await wocheSchreiben(rest, { cong, start: g.montag, stand: g.stand, data: g.data, verfallen: g.verfallen })
  }
  console.log(`\nGeschrieben: ${geschrieben.length} Wochen aktualisiert.`)
  if (verfallen) console.log(`Zusagen an ${verfallen} geänderten Plätzen gelöscht (wo es welche gab).`)
}

alsSkript(import.meta.url, main)
