import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

/**
 * **Eine Sicherung von vor einer Migration geht zurück** (8. November 2026).
 *
 * Die Rückspielprobe schrieb jede Tabelle mit `select *`: Eine Spalte, die eine
 * Migration seither angelegt hat, kam als NULL an statt mit ihrem Standardwert.
 * So scheiterte die Probe nach E4 an jeder vorhandenen Sicherung
 * (`persons.admin_vorgemerkt`, `not null`) — das echte Zurückspielen über
 * PostgREST, das nur die mitgelieferten Spalten schreibt, wäre durchgegangen.
 *
 * Hier eine kleine Sicherung, wie sie vor E4 aussah: Personen und Konten ohne
 * die neuen Spalten, mit dem Recht unter `planner`. Gefahren wird das Skript
 * selbst, als eigener Prozess — wie der Betreiber es aufruft.
 */

const REPO = path.resolve(import.meta.dirname, '..')
const CONG = '00000000-0000-4000-8000-000000000001'
const KONTO = '00000000-0000-4000-8000-0000000000a1'
const PERSON = '00000000-0000-4000-8000-0000000000c3'

const VOR_E4 = {
  erstellt: '2026-11-08T12:00:00.000Z',
  konten: [{ id: KONTO, email: `${PERSON}@konten.invalid`, created_at: '2026-11-01T00:00:00.000Z' }],
  tabellen: {
    congregations: [{ id: CONG, name: 'Probe' }],
    persons: [{ id: PERSON, congregation_id: CONG, fn: 'Probe', ln: 'Eins', planner_vorgemerkt: true }],
    members: [{ user_id: KONTO, congregation_id: CONG, person_id: PERSON, planner: true, zuteiler: false, email: '' }],
  },
}

/** Die Probe als eigener Prozess über diese Sicherung. */
function probe(sicherung: unknown): void {
    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'rueckspielprobe-'))
    const datei = path.join(ordner, 'sicherung.json')
    fs.writeFileSync(datei, JSON.stringify(sicherung))
    try {
      const lauf = spawnSync(process.execPath, ['scripts/rueckspielprobe.mjs', datei], { cwd: REPO, encoding: 'utf8' })
      expect(lauf.stderr).toBe('')
      expect(lauf.stdout).toContain('Alle Tabellen gleich.')
      expect(lauf.status).toBe(0)
    } finally {
      fs.rmSync(ordner, { recursive: true, force: true })
    }
}

describe('rueckspielprobe — eine Sicherung von vor E4', () => {
  it('geht zurück: Fehlt eine Spalte in der Sicherung, gilt ihr Standardwert', () => {
    probe(VOR_E4)
  }, 120_000)
})

/**
 * **Was die Datenbank beim Einspielen selbst schreibt.** Zu jeder offenen
 * Absage legt ein Trigger die Zeile in `absagen` an, und beim Nachtragen der
 * Gruppe nimmt ein anderer das Amt in einer fremden Gruppe. Die Probe
 * vergleicht dort die Werte — zurückgekommen ist, was in der Sicherung steht.
 */
describe('rueckspielprobe — eine offene Absage', () => {
  const GRUPPE = '00000000-0000-4000-8000-0000000000d4'
  const zusage = (n: number, task_key: string) => ({
    id: `00000000-0000-4000-8000-0000000000e${n}`, congregation_id: CONG, user_id: KONTO, task_key, status: 'verhindert',
  })
  const person = { id: PERSON, congregation_id: CONG, fn: 'Probe', ln: 'Eins' }

  it('geht zurück — mit dem Zeitpunkt und dem Vermerk „gemeldet" der Sicherung, ohne eine Absage, die sie nicht führt', () => {
    probe({
      ...VOR_E4,
      tabellen: {
        congregations: VOR_E4.tabellen.congregations,
        persons: [{ ...person, grp: null }],
        members: [{ user_id: KONTO, congregation_id: CONG, person_id: PERSON, admin: true, email: '' }],
        confirmations: [zusage(1, '2099-01-05|mid|gebet'), zusage(2, '2099-01-05|mid|lesung')],
        absagen: [
          {
            congregation_id: CONG, person_id: PERSON, task_key: '2099-01-05|mid|gebet', woche: '2099-01-05',
            created_at: '2026-11-01T10:00:00+00:00', gemeldet_am: '2026-11-01T11:00:00+00:00',
          },
        ],
      },
    })
  }, 120_000)

  it('ein Amt außerhalb der eigenen Gruppe bleibt, wie gesichert', () => {
    probe({
      ...VOR_E4,
      tabellen: {
        congregations: VOR_E4.tabellen.congregations,
        persons: [{ ...person, grp: GRUPPE }],
        groups: [
          { id: GRUPPE, congregation_id: CONG, name: 'Gruppe 1', position: 0 },
          { id: '00000000-0000-4000-8000-0000000000d5', congregation_id: CONG, name: 'Gruppe 2', position: 1, overseer_id: PERSON },
        ],
      },
    })
  }, 120_000)
})
