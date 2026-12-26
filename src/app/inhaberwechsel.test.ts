/**
 * **Ein Platz bekommt einen anderen — was nimmt das Schreiben der Woche mit?**
 *
 * Reducer, `persist` und die Schreibschicht sind die echten, nur der
 * Supabase-Client ist nachgebaut: Er merkt sich, was hinausging, und scheitert
 * auf Wunsch. Was hier im Zustand fehlt, steht in der Datenbank — die Lage, in
 * der jemand zusagt, nachdem der Planer geladen hat.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Aufruf {
  name: string
  body: Record<string, unknown>
}
const netz = vi.hoisted(() => ({
  rpc: [] as Aufruf[],
  functions: [] as Aufruf[],
  /** So viele der nächsten Wochen-Schreibvorgänge scheitern am Netz. */
  ohneNetz: 0,
}))

vi.mock('../lib/supabase', () => {
  const kette: Record<string, unknown> = {}
  for (const f of ['upsert', 'insert', 'update', 'delete', 'eq', 'in', 'select']) kette[f] = () => kette
  kette.then = (weiter: (antwort: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(weiter)
  return {
    supabase: {
      from: () => kette,
      rpc: async (name: string, body: Record<string, unknown>) => {
        netz.rpc.push({ name, body })
        if (name.endsWith('_speichern') && netz.ohneNetz > 0) {
          netz.ohneNetz--
          return { data: null, error: { message: 'TypeError: Failed to fetch' } }
        }
        return { data: [{ stand: `s${netz.rpc.length}` }], error: null }
      },
      functions: {
        invoke: async (name: string, { body }: { body: Record<string, unknown> }) => {
          netz.functions.push({ name, body })
          return { data: {}, error: null }
        },
      },
    },
  }
})

import { demoZustand } from '../../tests/testdaten/demo-start'
import { syncAuxSlots } from '../data/aux-class'
import { fsTaskKey } from '../data/fs'
import { displayName } from '../data/helpers'
import { allePlaetze, auswahlFuer, platzKey, type Platz } from '../data/plaetze'
import { sentKey } from '../data/planung/schluessel'
import type { Person, SlotSelection } from '../data/types'
import { schreibenAbwarten } from '../lib/schreiben-unterwegs'
import type { AppAction, AppState, HydratePayload } from './context'
import { ausstehendesSchreiben, persist } from './persist'
import { reducer } from './reducer'

const MONTAG = '2026-09-07'

let zustand: AppState

/** Wie der Provider: erst der Reducer, dann `persist`. */
function tun(action: AppAction): void {
  const vorher = zustand
  zustand = reducer(vorher, action)
  persist(vorher, zustand, action)
}

/** Alles Geschriebene ist angekommen, samt dem, was daran hing. */
async function angekommen(): Promise<void> {
  ausstehendesSchreiben()
  await schreibenAbwarten()
  await schreibenAbwarten()
}

const zuteilen = (slotSel: SlotSelection, person: Person | null): void => {
  zustand = { ...zustand, slotSel }
  tun({ type: 'assign', name: person ? displayName(person) : '', ...(person ? { pid: person.id } : {}) })
}

/** Welche Zusagen die Schreibvorgänge der ersten Woche mitnehmen. */
const verfallen = (funktion = 'woche_speichern'): string[] =>
  netz.rpc.filter((r) => r.name === funktion && r.body.p_start === MONTAG).flatMap((r) => r.body.p_verfallen as string[])

const entzuege = (): string[] =>
  netz.functions
    .filter((f) => f.name === 'send-plan' && f.body.action === 'entzug')
    .flatMap((f) => (f.body.entzuege as { name: string }[]).map((z) => z.name))

/** Der erste besetzte Platz dieser Art in der ersten Woche unter der Woche. */
function besetzter(passt: (p: Platz) => boolean): { platz: Platz; key: string; sel: SlotSelection } {
  for (const platz of allePlaetze(zustand.weeks[0]!.mid, zustand.services)) {
    if (!platz.slot?.pid || !passt(platz)) continue
    return { platz, key: platzKey(platz, MONTAG, 'mid'), sel: auswahlFuer(platz, 0, 'mid') }
  }
  throw new Error('kein solcher Platz in den Testdaten')
}

/** Jemand, der in der ersten Woche an keinem Platz und keinem Treffpunkt steht. */
function unbeteiligt(...ausser: Person[]): Person {
  const text = JSON.stringify([zustand.weeks[0], zustand.fsWeeks[0]])
  const p = zustand.persons.find((x) => !text.includes(`"${x.id}"`) && !ausser.includes(x))
  if (!p) throw new Error('niemand frei in den Testdaten')
  return p
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-05T09:00:00'))
  netz.ohneNetz = 0
  const start = demoZustand()
  zustand = {
    ...start,
    congregationId: 'c1',
    userId: 'u1',
    admin: true,
    dataStatus: 'ready',
    staleAt: null,
    confirmations: {},
    sentLog: {},
    // Eine Woche mit allen Platzsorten: Klasse und Ratgeber besetzt.
    auxClass: true,
    weeks: syncAuxSlots(start.weeks, true),
  }
  // Der Bündler ist ein Modul-Zustand: mit einem Laden beginnt jede Probe leer.
  persist(zustand, zustand, { type: 'hydrate', payload: {} as HydratePayload })
  await angekommen()
  netz.rpc.length = 0
  netz.functions.length = 0
})
afterEach(() => vi.useRealTimers())

describe('Eine Zusage, von der dieser Planer nichts weiß', () => {
  const ARTEN: [string, (p: Platz) => boolean][] = [
    ['Hauptsaal', (p) => p.art === 'programm' && !p.aux],
    ['Zusätzliche Klasse', (p) => p.art === 'programm' && p.aux],
    ['Ratgeber', (p) => p.art === 'ratgeber'],
    ['Hilfsdienst', (p) => p.art === 'helper' && !p.svc.groups],
  ]

  it.each(ARTEN)('%s: Umteilen nimmt sie mit der Woche hinaus — sonst erbte sie der Neue', async (_art, passt) => {
    // Klasse und Ratgeber sind in den Testdaten leer: erst jemanden einteilen.
    if (![...allePlaetze(zustand.weeks[0]!.mid, zustand.services)].some((p) => p.slot?.pid && passt(p))) {
      const leer = [...allePlaetze(zustand.weeks[0]!.mid, zustand.services)].find(passt)!
      zuteilen(auswahlFuer(leer, 0, 'mid'), unbeteiligt())
      await angekommen()
      netz.rpc.length = 0
    }
    const { key, sel } = besetzter(passt)
    zuteilen(sel, unbeteiligt())
    await angekommen()
    expect(verfallen()).toEqual([key])
  })

  it('ebenso, wenn der Platz leer wird — und wenn ihn danach jemand bekommt', async () => {
    const { key, sel } = besetzter((p) => p.art === 'programm')
    zuteilen(sel, null)
    await angekommen()
    expect(verfallen()).toEqual([key])
    netz.rpc.length = 0
    zuteilen(sel, unbeteiligt())
    await angekommen()
    expect(verfallen()).toEqual([key])
  })

  it('Treffpunkt: Ein neuer Leiter nimmt sie mit — auch, wo vorher keiner stand', async () => {
    const inst = zustand.fsWeeks[0]!.find((i) => i.leader)!
    const sel: SlotSelection = { kind: 'fs', wi: 0, instId: inst.id, label: '', priv: null, groups: false }
    const key = fsTaskKey(MONTAG, inst.id)
    zuteilen(sel, unbeteiligt())
    await angekommen()
    expect(verfallen('treffpunkte_speichern')).toEqual([key])
    zuteilen(sel, null)
    await angekommen()
    netz.rpc.length = 0
    zuteilen(sel, unbeteiligt())
    await angekommen()
    expect(verfallen('treffpunkte_speichern')).toEqual([key])
  })

  /*
   * Die Gegenprobe: Die Woche ändert sich, der Inhaber nicht. Nähme das
   * Schreiben hier eine Zusage mit, wäre sie verloren, und niemand wüsste davon.
   */
  it('ändert sich an der Woche etwas anderes, verfällt nichts', async () => {
    const { platz } = besetzter((p) => p.art === 'programm')
    const person = zustand.persons.find((p) => p.id === platz.slot!.pid)!
    tun({ type: 'updatePerson', id: person.id, patch: { ln: 'Neuname' } })
    tun({ type: 'setAbweichung', tab: 'mid', patch: { grund: 'Renovierung' } } as unknown as AppAction)
    await angekommen()
    expect(netz.rpc.some((r) => r.name === 'woche_speichern' && r.body.p_start === MONTAG)).toBe(true)
    expect(verfallen()).toEqual([])
    expect(verfallen('treffpunkte_speichern')).toEqual([])
  })

  it('schaltet der Admin die Klasse ab und wieder an, behalten ihre Schüler die Zusage', async () => {
    const leer = [...allePlaetze(zustand.weeks[0]!.mid, zustand.services)].find((p) => p.art === 'programm' && p.aux)!
    zuteilen(auswahlFuer(leer, 0, 'mid'), unbeteiligt())
    await angekommen()
    netz.rpc.length = 0
    tun({ type: 'setAuxClass', on: false } as unknown as AppAction)
    tun({ type: 'setAuxClass', on: true } as unknown as AppAction)
    await angekommen()
    expect(verfallen()).not.toContain(platzKey(leer, MONTAG, 'mid'))
  })

  it('verdrängt das Gedächtnismahl die Zusammenkunft und gibt sie zurück, verfällt nichts', async () => {
    tun({ type: 'setAnlass', art: 'mem' })
    tun({ type: 'setAnlass', art: null })
    await angekommen()
    expect(zustand.weeks[0]!.mid.helpers).toEqual(demoZustand().weeks[0]!.mid.helpers)
    expect(verfallen()).toEqual([])
  })
})

describe('Das Schreiben der Woche scheitert am Netz', () => {
  /** A hat zugesagt; der Planer gibt den Platz an B, und das Netz ist weg. */
  async function umgeteiltOhneNetz() {
    const { platz, key, sel } = besetzter((p) => p.art === 'programm')
    const a = zustand.persons.find((p) => p.id === platz.slot!.pid)!
    zustand = {
      ...zustand,
      confirmations: { [key]: 'bestätigt' },
      sentLog: { [sentKey(key, displayName(a))]: '2026-09-01T08:00:00Z' },
    }
    const b = unbeteiligt()
    netz.ohneNetz = 1
    zuteilen(sel, b)
    await angekommen()
    expect(entzuege()).toEqual([])
    return { a, b, key, sel }
  }
  /** Eine andere Änderung an derselben Woche — sie nimmt die ganze Woche mit. */
  const andereAenderung = (): void => {
    const { sel } = besetzter((p) => p.art === 'helper' && !p.svc.groups)
    zuteilen(sel, unbeteiligt())
  }

  it('geht die Woche mit der nächsten Änderung doch hinaus, erfährt A es — einmal', async () => {
    const { a } = await umgeteiltOhneNetz()
    andereAenderung()
    await angekommen()
    expect(entzuege()).toEqual([displayName(a)])
    andereAenderung()
    await angekommen()
    expect(entzuege()).toEqual([displayName(a)])
  })

  /*
   * Der Alltag am Handy zwischen zwei Netzen: Ein Schreiben hängt und
   * scheitert, währenddessen sind die nächsten derselben Woche schon eingereiht.
   * Das erste, das gelingt, trägt alle Änderungen hinaus.
   */
  it.each([1, 2])('auch, wenn das nächste Schreiben schon eingereiht war, als dieses scheiterte (%i ohne Netz)', async (ohneNetz) => {
    const plaetze = [...allePlaetze(zustand.weeks[0]!.mid, zustand.services)]
      .filter((p) => p.art === 'programm' && !p.aux && p.slot.pid)
      .slice(0, ohneNetz + 1)
    const keys = plaetze.map((p) => platzKey(p, MONTAG, 'mid')).sort()
    const namen = plaetze.map((p) => p.slot!.name).sort()
    zustand = { ...zustand, sentLog: Object.fromEntries(plaetze.map((p) => [sentKey(platzKey(p, MONTAG, 'mid'), p.slot!.name), 'x'])) }
    netz.ohneNetz = ohneNetz
    // `unbeteiligt` liest den Stand von jetzt: Jeder Platz bekommt jemand anderen.
    for (const p of plaetze) zuteilen(auswahlFuer(p, 0, 'mid'), unbeteiligt())
    await angekommen()
    expect(netz.rpc).toHaveLength(ohneNetz + 1)
    expect([...(netz.rpc.at(-1)!.body.p_verfallen as string[])].sort()).toEqual(keys)
    expect(entzuege().sort()).toEqual(namen)
  })

  it('auch, wenn dazwischen noch ein Schreiben scheitert', async () => {
    const { a } = await umgeteiltOhneNetz()
    netz.ohneNetz = 1
    andereAenderung()
    await angekommen()
    expect(entzuege()).toEqual([])
    andereAenderung()
    await angekommen()
    expect(entzuege()).toEqual([displayName(a)])
  })

  it('bekommt A den Platz zurück, hört er nichts — erst, wenn ihn dann doch jemand anderes bekommt', async () => {
    const { a, b, sel } = await umgeteiltOhneNetz()
    zuteilen(sel, a)
    await angekommen()
    expect(entzuege()).toEqual([])
    zuteilen(sel, unbeteiligt(b))
    await angekommen()
    expect(entzuege()).toEqual([displayName(a)])
  })

  it('nach einem Neuladen gilt der geladene Stand: niemand hört etwas, keine Zusage verfällt', async () => {
    const { key } = await umgeteiltOhneNetz()
    persist(zustand, zustand, { type: 'hydrate', payload: {} as HydratePayload })
    netz.rpc.length = 0
    andereAenderung()
    await angekommen()
    expect(entzuege()).toEqual([])
    expect(verfallen()).not.toContain(key)
  })

  it('scheitert ein Schreiben erst, nachdem neu geladen wurde, bleibt von ihm nichts liegen', async () => {
    const { platz, key, sel } = besetzter((p) => p.art === 'programm')
    zustand = { ...zustand, confirmations: { [key]: 'bestätigt' } }
    const geladen = zustand
    netz.ohneNetz = 1
    zuteilen(sel, unbeteiligt())
    // Das Laden kommt dem Fehlschlag zuvor und bringt A wieder auf den Platz.
    persist(zustand, geladen, { type: 'hydrate', payload: {} as HydratePayload })
    zustand = geladen
    await angekommen()
    netz.rpc.length = 0
    andereAenderung()
    await angekommen()
    expect(platz.slot!.pid).toBeTruthy()
    expect(verfallen()).not.toContain(key)
    expect(entzuege()).toEqual([])
  })
})

describe('Eine hier entstandene Mitteilung', () => {
  const gemeldet = (): number => netz.rpc.filter((r) => r.name === 'notify_planners').length

  it('geht einmal an alle, die planen — als gelesen markiert nicht noch einmal', async () => {
    const [letzte] = zustand.weeks.slice(-1)
    tun({ type: 'addImportedWeek', week: { ...letzte!, start: '2027-01-04' } } as unknown as AppAction)
    await angekommen()
    expect(gemeldet()).toBe(1)
    tun({ type: 'mitteilungGelesen', id: zustand.notifs[0]!.id })
    tun({ type: 'markAllRead' })
    await angekommen()
    expect(gemeldet()).toBe(1)
  })
})
