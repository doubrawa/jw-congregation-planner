/**
 * **Zeilen der Datenbank ↔ App-Objekte** — für die Tabellen, die auch die
 * Wartungsskripte lesen: Personen, Abwesenheiten, Einschränkungen,
 * Grundplan-Regeln, Gruppenbesuche, vorgemerkte Vorträge und Termine.
 *
 * Eine eigene Datei ohne Supabase-Client (5.10.2026): `daten/` hängt an
 * `supabase.ts` und damit an `import.meta.env` — außerhalb von Vite lädt es
 * nicht. Die Skripte laden diese Umsetzer über `appCodeBereit`
 * (`scripts/gemeinsam.mjs`) und bauen damit dieselben Objekte wie die App,
 * statt sie nachzubauen.
 */

import { ROLE_ORDER } from '../data/constants'
import { personenPaar } from '../data/einschraenkungen'
import { normalizePriv } from '../data/namensbindung'
import { kurzeZeit } from '../../supabase/functions/_shared/planung.ts'
import type { AnwesendFeld, Anwesenheit } from '../data/anwesenheit'
import type { TauschAnfrage } from '../data/tausch'
import type {
  Absence,
  AnlassArt,
  Einschraenkungen,
  FsRule,
  Gruppenbesuch,
  MeetingKey,
  Person,
  Qualifications,
  Role,
  WannRegel,
} from '../data/types'
import type { VorgemerkterAnlass } from '../data/vorgemerkte-anlaesse'
import type { VorgemerkterVortrag } from '../data/vortragsplan'

/* ---- Row-Typen (Spalten aus supabase/schema.sql) ------------------------ */

export interface PersonRow {
  id: string
  fn: string
  ln: string
  admin_vorgemerkt: boolean
  /** Fehlt, solange `schema.sql` vom 4.10.2026 nicht eingespielt ist. */
  zuteiler_vorgemerkt?: boolean
  role: string
  female: boolean
  priv: Qualifications
  /** Fehlt in Sicherungen von vor der Migration `bereich-seit` (1.12.2026). */
  priv_seit?: Record<string, string> | null
  grp: string | null
  fam: string | null
}

/**
 * Eine Abwesenheit — von Datum bis Datum, am Wochenindex hängt nichts. Die
 * Skripte lesen sie seit dem 18.10.2026 mit: Der feste Studienleiter kommt nur
 * in eine Woche, in der er da ist (`festenWtLeiterEintragen`).
 */
export interface AbsenceRow {
  id: string
  person_id: string | null
  user_id: string | null // NULL = importiert (kein Konto dahinter)
  from_date: string
  to_date: string
  reason: string
}

/** Wann „Automatisch" eine Person einteilen darf — höchstens eine Zeile je Person, nie eine leere. */
export interface EinschraenkungRow {
  person_id: string
  /** Nur alle so viele Wochen, ab der Woche mit dem Montag `ab_woche` — beide oder keines. */
  alle_wochen: number | null
  ab_woche: string | null
  zusammenkunft: MeetingKey | null
}

/** Zwei Personen, die „Automatisch" nie zusammen einteilt — die kleinere Id zuerst. */
export interface NichtZusammenRow {
  person_a: string
  person_b: string
}

/** Eine Grundplan-Regel der Treffpunkte — seit T105 eine Zeile statt JSONB. */
export interface FsRuleRow {
  id: string
  grp: string | null
  wd: number
  time: string
  place: string
  monthly: number
  skip_cong: boolean
  aus: string[] | null
}

/** Ein Gruppenbesuch des Dienstaufsehers (T120) — eine Zeile je Besuch. */
export interface GruppenbesuchRow {
  id: string
  woche: string
  grp: string
  person_id: string | null
}

/** Ein vorgemerkter öffentlicher Vortrag (T122) — eine Zeile je Woche. */
export interface VortragRow {
  id: string
  woche: string
  redner: string
  versammlung: string
  eigener: boolean
  person_id: string | null
  thema: string
  lied: string
}

/** Ein vorgemerkter Termin der Versammlung (T242) — eine Zeile je Woche. */
export interface AnlassRow {
  id: string
  woche: string
  art: AnlassArt
  von: string | null
  bis: string | null
  zeit: string
  ort: string
}

export const asRole = (r: string): Role => (ROLE_ORDER.includes(r as Role) ? (r as Role) : 'verkuendiger')

/* ---- Mapper Row ↔ App ---------------------------------------------------- */

export function personFromRow(r: PersonRow): Person {
  return {
    id: r.id,
    fn: r.fn,
    ln: r.ln,
    adminVorgemerkt: r.admin_vorgemerkt || undefined,
    zuteilerVorgemerkt: r.zuteiler_vorgemerkt || undefined,
    role: asRole(r.role),
    female: r.female || undefined,
    priv: normalizePriv(r.priv),
    ...(r.priv_seit && Object.keys(r.priv_seit).length > 0 ? { privSeit: r.priv_seit } : {}),
    grp: r.grp ?? null,
    fam: r.fam ?? null,
  }
}

export function personToRow(p: Person, congregationId: string) {
  return {
    id: p.id,
    congregation_id: congregationId,
    fn: p.fn,
    ln: p.ln,
    admin_vorgemerkt: Boolean(p.adminVorgemerkt),
    zuteiler_vorgemerkt: Boolean(p.zuteilerVorgemerkt),
    role: p.role,
    female: Boolean(p.female),
    priv: p.priv,
    priv_seit: p.privSeit ?? {},
    grp: p.grp ?? null,
    fam: p.fam ?? null,
  }
}

export function absenceFromRow(r: AbsenceRow): Absence {
  return {
    id: r.id,
    personId: r.person_id,
    userId: r.user_id,
    from: r.from_date,
    to: r.to_date,
    reason: r.reason,
  }
}

/** Beide Tabellen zusammen, wie die App sie führt. */
export function einschraenkungenFromRows(
  regeln: readonly EinschraenkungRow[],
  paare: readonly NichtZusammenRow[],
): Einschraenkungen {
  const wann = regeln.map((r): [string, WannRegel] => [
    r.person_id,
    {
      ...(r.alle_wochen && r.ab_woche && { wochen: { alle: r.alle_wochen, ab: r.ab_woche } }),
      ...(r.zusammenkunft && { tab: r.zusammenkunft }),
    },
  ])
  return { wann: Object.fromEntries(wann), nichtZusammen: paare.map((p) => personenPaar(p.person_a, p.person_b)) }
}

export function wannRegelToRow(personId: string, regel: WannRegel, congregationId: string) {
  return {
    person_id: personId,
    congregation_id: congregationId,
    alle_wochen: regel.wochen?.alle ?? null,
    ab_woche: regel.wochen?.ab ?? null,
    zusammenkunft: regel.tab ?? null,
  }
}

/**
 * Eine Grundplan-Regel: `grp` ist in der Datenbank `null` für den
 * Versammlungstreffpunkt, und dieselbe Bedeutung trägt sie in der App — dort
 * stand dafür lange der leere String.
 */
export function fsRuleFromRow(r: FsRuleRow): FsRule {
  return {
    id: r.id,
    grp: r.grp,
    wd: r.wd,
    time: kurzeZeit(r.time, '00:00'),
    place: r.place,
    monthly: r.monthly,
    skipCong: r.skip_cong,
    ...(r.aus?.length ? { aus: r.aus } : {}),
  }
}

export function fsRuleToRow(r: FsRule, congregationId: string) {
  return {
    id: r.id,
    congregation_id: congregationId,
    grp: r.grp,
    wd: r.wd,
    time: r.time,
    place: r.place,
    monthly: r.monthly,
    skip_cong: r.skipCong,
    aus: r.aus ?? [],
  }
}

export function gruppenbesuchFromRow(r: GruppenbesuchRow): Gruppenbesuch {
  return { id: r.id, woche: r.woche, grp: r.grp, pid: r.person_id }
}

export function gruppenbesuchToRow(b: Gruppenbesuch, congregationId: string) {
  return { id: b.id, congregation_id: congregationId, woche: b.woche, grp: b.grp, person_id: b.pid }
}

export function vortragFromRow(r: VortragRow): VorgemerkterVortrag {
  return {
    id: r.id,
    woche: r.woche,
    redner: r.redner,
    versammlung: r.versammlung,
    eigener: r.eigener,
    pid: r.person_id,
    thema: r.thema,
    lied: r.lied,
  }
}

/** Leere Spalten fehlen im Objekt — so steht ein Anlass auch an der Woche (`setAnlassTermin`). */
export function anlassFromRow(r: AnlassRow): VorgemerkterAnlass {
  return {
    id: r.id,
    woche: r.woche,
    art: r.art,
    ...(r.von ? { von: r.von } : {}),
    ...(r.bis ? { bis: r.bis } : {}),
    ...(r.zeit ? { zeit: r.zeit } : {}),
    ...(r.ort ? { ort: r.ort } : {}),
  }
}

/** Die Anwesenden einer Zusammenkunft (T152) — Spalten wie in `anwesenheit`. */
export interface AnwesenheitRow {
  woche: string
  zusammenkunft: MeetingKey
  saal: number | null
  video: number | null
  person_id: string | null
}

export function anwesenheitFromRow(r: AnwesenheitRow): Anwesenheit {
  return { woche: r.woche, tab: r.zusammenkunft, saal: r.saal, video: r.video, pid: r.person_id }
}

/** Eine offene Tausch-Anfrage (T153) — geschrieben nur von der Edge Function `tauschen`. */
export interface TauschAnfrageRow {
  id: string
  von_person: string
  an_person: string
  gibt_ab: string
  nimmt: string
  bis: string
}

export function tauschAnfrageFromRow(r: TauschAnfrageRow): TauschAnfrage {
  return { id: r.id, von: r.von_person, an: r.an_person, gibtAb: r.gibt_ab, nimmt: r.nimmt, bis: r.bis }
}

/**
 * Nur die genannten Zahlen: Was nicht mitgeht, lässt das Upsert in der
 * Datenbank stehen, und eine neue Zeile bekommt dort `null`. Ohne `person_id`:
 * Wer einträgt, setzt die Datenbank (`anwesenheit_vermerken`).
 */
export function anwesenheitToRow(a: Anwesenheit, congregationId: string, felder: readonly AnwesendFeld[]) {
  return {
    congregation_id: congregationId,
    woche: a.woche,
    zusammenkunft: a.tab,
    ...Object.fromEntries(felder.map((f) => [f, a[f]])),
  }
}

export function vortragToRow(v: VorgemerkterVortrag, congregationId: string) {
  return {
    id: v.id,
    congregation_id: congregationId,
    woche: v.woche,
    redner: v.redner,
    versammlung: v.versammlung,
    eigener: v.eigener,
    person_id: v.pid,
    thema: v.thema,
    lied: v.lied,
  }
}

export function anlassToRow(a: VorgemerkterAnlass, congregationId: string) {
  return {
    id: a.id,
    congregation_id: congregationId,
    woche: a.woche,
    art: a.art,
    von: a.von ?? null,
    bis: a.bis ?? null,
    zeit: a.zeit ?? '',
    ort: a.ort ?? '',
  }
}
