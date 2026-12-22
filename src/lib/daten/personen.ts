/**
 * Personen, Haushalte, Abwesenheiten, Planer-Notizen und Einschränkungen
 * schreiben — und welche Spalten von `persons` und `absences` die App lesen darf.
 */

import { begrenzt } from '../../data/einschraenkungen'
import type { Absence, Person, PersonenPaar, PlanerNotizen, WannRegel } from '../../data/types'
import { supabase } from '../supabase'
import { personToRow, wannRegelToRow } from '../zeilen'
import { run, zeileSchreiben } from './schreibweg'

/**
 * Die Spalten von `persons` und `absences`, die die App lädt — wie
 * `CONG_SPALTEN` **ausdrücklich**: Der Grund einer Abwesenheit ist für die
 * Versammlung gesperrt und kommt über `abwesenheit_gruende`, nur zu dem, dem
 * die App ihn zeigt. `spaltenrechte.test.ts` misst beide Listen an den
 * Mappern und am Schema.
 */
export const PERSON_SPALTEN = 'id, fn, ln, admin_vorgemerkt, zuteiler_vorgemerkt, role, female, priv, priv_seit, grp, fam'
export const ABWESENHEIT_SPALTEN = 'id, person_id, user_id, from_date, to_date'

/**
 * Eine Person schreiben — neu ganz, sonst nur, was sich gegenüber `vorher`
 * geändert hat (`zeileSchreiben`).
 *
 * Das Upsert der neuen liest jede Spalte, die es schreibt: PostgREST macht
 * daraus `on conflict (id) do update set x = excluded.x`, und dafür verlangt
 * Postgres das Leserecht an der Spalte — auch beim Admin. `personToRow`
 * schreibt deshalb nur Spalten der Freigabe in `schema.sql`.
 */
export function savePerson(congregationId: string, person: Person, vorher?: Person): void {
  const db = supabase
  if (!db) return
  zeileSchreiben(personToRow(person, congregationId), vorher && personToRow(vorher, congregationId), {
    ganz: (zeile) => db.from('persons').upsert(zeile),
    spalten: (spalten) => db.from('persons').update(spalten).eq('id', person.id),
  })
}

export function deletePersonRow(id: string): void {
  if (!supabase) return
  void run(supabase.from('persons').delete().eq('id', id))
}

/** Schreibt nur die Gruppen-Zuordnung (grp) einer Person zurück. */
export function savePersonGroup(person: Person): void {
  if (!supabase) return
  void run(supabase.from('persons').update({ grp: person.grp ?? null }).eq('id', person.id))
}

/**
 * Haushalt anlegen (falls neu) und die beteiligten Personen darauf setzen.
 *
 * **Nacheinander, und das ist der Grund für diese Funktion.** Der Haushalt ist
 * eine eigene Zeile, auf die `persons.fam` per Fremdschlüssel zeigt;
 * ginge die Person vor ihm hinaus, wiese die Datenbank sie ab. Alle übrigen
 * Schreibwege hier sind bewusst „abschicken und weitergehen" — dieser eine hat
 * eine Reihenfolge, also steht sie an einer Stelle.
 *
 * An den Personen geht nur `fam` hinaus, je Haushalt eine Anfrage. Was sonst
 * an ihnen wartet, schreibt ihr eigener Weg (`savePerson`).
 */
export function saveFamily(congregationId: string, haushalt: string, personen: Person[]): void {
  if (!supabase) return
  const client = supabase
  void run(
    (async () => {
      const { error } = await client
        .from('households')
        .upsert({ id: haushalt, congregation_id: congregationId })
      if (error) return { error }
      const jeHaushalt = new Map<string | null, string[]>()
      for (const p of personen) jeHaushalt.set(p.fam ?? null, [...(jeHaushalt.get(p.fam ?? null) ?? []), p.id])
      for (const [fam, ids] of jeHaushalt) {
        const { error: fehler } = await client.from('persons').update({ fam }).in('id', ids)
        if (fehler) return { error: fehler }
      }
      return { error: null }
    })(),
  )
}

/**
 * Haushalt löschen — die Personen darin verlieren ihre `fam` über den
 * Fremdschlüssel (`on delete set null`), ohne dass sie eigens geschrieben
 * werden müssten.
 */
export function deleteHouseholdRow(id: string): void {
  if (!supabase) return
  void run(supabase.from('households').delete().eq('id', id))
}

/**
 * Abwesenheit anlegen.
 *
 * Ersteller und betroffene Person kommen **aus dem Datensatz**, nicht von
 * außen: Der Planer trägt Abwesenheiten im Personen-Detail auch für **andere**
 * ein. Aus dem angemeldeten Konto gefüllt, landete die Zeile auf seiner Person
 * statt auf der gemeinten, und niemand sähe es. Ein Datensatz, der beide
 * Angaben schon trägt, darf sie nicht ein zweites Mal übergeben bekommen.
 */
export function saveAbsence(congregationId: string, absence: Absence): void {
  if (!supabase) return
  void run(
    supabase.from('absences').insert({
      id: absence.id,
      congregation_id: congregationId,
      user_id: absence.userId,
      person_id: absence.personId,
      from_date: absence.from,
      to_date: absence.to,
      reason: absence.reason,
    }),
  )
}

export function deleteAbsenceRow(id: string): void {
  if (!supabase) return
  void run(supabase.from('absences').delete().eq('id', id))
}

/** Eine Zeile aus `planer_notizen`, wie sie geladen wird. */
export interface PlanerNotizRow {
  person_id: string
  notiz: string
}

/** Die geladenen Zeilen als Person-Id → Notiz. */
export function planerNotizenAus(zeilen: readonly PlanerNotizRow[]): PlanerNotizen {
  return Object.fromEntries(zeilen.map((z) => [z.person_id, z.notiz]))
}

/**
 * Die Planer-Notiz einer Person schreiben — eine leere entfernt die Zeile:
 * Die Datenbank kennt keine leere Notiz, und „keine" ist keine Zeile.
 */
export function savePlanerNotiz(congregationId: string, personId: string, notiz: string): void {
  if (!supabase) return
  void run(
    notiz
      ? supabase.from('planer_notizen').upsert({ person_id: personId, congregation_id: congregationId, notiz }, { onConflict: 'person_id' })
      : supabase.from('planer_notizen').delete().eq('person_id', personId),
  )
}

/**
 * Wann „Automatisch" eine Person einteilen darf — eine Regel ohne Grenze
 * entfernt die Zeile: Die Datenbank kennt keine leere.
 */
export function saveWannRegel(congregationId: string, personId: string, regel: WannRegel): void {
  if (!supabase) return
  void run(
    begrenzt(regel)
      ? supabase.from('einschraenkungen').upsert(wannRegelToRow(personId, regel, congregationId), { onConflict: 'person_id' })
      : supabase.from('einschraenkungen').delete().eq('person_id', personId),
  )
}

/** Zwei Personen nie zusammen einteilen (`an`) — oder die Trennung aufheben. */
export function saveNichtZusammen(congregationId: string, [person_a, person_b]: PersonenPaar, an: boolean): void {
  if (!supabase) return
  void run(
    an
      ? supabase
          .from('nicht_zusammen')
          .upsert({ congregation_id: congregationId, person_a, person_b }, { onConflict: 'person_a,person_b' })
      : supabase.from('nicht_zusammen').delete().eq('person_a', person_a).eq('person_b', person_b),
  )
}
