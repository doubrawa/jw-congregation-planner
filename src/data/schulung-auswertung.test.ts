import { describe, expect, it } from 'vitest'
import { buildImportWeek, DEMO_SERVICES } from '../../tests/testdaten/testdaten'
import { KEINE_ABWESENHEIT, type AbsenceSet } from './absence'
import { grundlage, JAHR_WOCHEN, zeitfenster } from './auswertung'
import { emptyQualifications, isSong, privSetzen } from './helpers'
import { tagNach } from './meeting-dates'
import { schuelerListen, schuelerteileVon } from './schulung-auswertung'
import type { Meeting, MeetingTimes, PartItem, Person, Week } from './types'

/**
 * **Schulungsaufgaben im Blick** (T226): Wer am längsten keinen Teil hatte —
 * mit der letzten Lektion und dem Partner —, in zwei Listen; und je Person alle
 * Teile des Jahres. Betreiber zum Entwurf: „Letzte Lektion und Partner,
 * Doppelte Lektion markieren, Bibellesung getrennt, Alle Lektionen des Jahres".
 */

const HEUTE = '2026-09-09' // ein Mittwoch; die laufende Woche beginnt am 7.9.
const MONTAG = '2026-09-07'
/** Unter der Woche dienstags — in der laufenden Woche also schon vorbei. */
const ZEITEN: MeetingTimes = { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } }

function person(id: string, bereiche: string[], extra: Partial<Person> = {}): Person {
  const priv = emptyQualifications()
  for (const b of bereiche) privSetzen(priv, b, true)
  return { id, fn: id, ln: 'Test', role: 'verkuendiger', priv, ...extra }
}

/** Montag der `n`-ten Woche vor der laufenden (1 = letzte Woche, -1 = nächste). */
const start = (vorWochen: number): string => tagNach(MONTAG, -7 * vorWochen)

function woche(vorWochen: number): Week {
  const w = structuredClone(buildImportWeek())
  w.start = start(vorWochen)
  return w
}

/** Die Wochen vor `n` bis vor 1 — Index `i` ist die Woche vor `n - i`. */
const wochen = (n: number): Week[] => Array.from({ length: n }, (_, i) => woche(n - i))

const name = (p: Person) => ({ name: `${p.fn} ${p.ln}`, pid: p.id })

/** `p` als Schüler im `nth` Punkt mit Schulungsplatz, auf Wunsch mit Partner und Lektion. */
function schueler(meeting: Meeting, nth: number, p: Person, partner?: Person, punkt?: string): void {
  const items = meeting.sections.flatMap((s) => s.items).filter((i): i is PartItem => !isSong(i) && i.names.some((n) => n.bereichsKey === 'schulung'))
  const item = items[nth]!
  Object.assign(item.names.find((n) => n.bereichsKey === 'schulung')!, name(p))
  if (partner) Object.assign(item.names.find((n) => n.bereichsKey === 'schulungPartner')!, name(partner))
  if (punkt !== undefined) item.meta = `5 Min. · ${punkt}`
}

/** `p` liest die Bibel, auf Wunsch mit dieser Lektion. */
function bibellesung(meeting: Meeting, p: Person, punkt?: string): void {
  const item = meeting.sections.flatMap((s) => s.items).find((i): i is PartItem => !isSong(i) && i.names.some((n) => n.bereichsKey === 'bibellesung'))!
  Object.assign(item.names[0]!, name(p))
  if (punkt !== undefined) item.meta = `4 Min. · ${punkt}`
}

const grund = (weeks: Week[], persons: Person[], abwesend: AbsenceSet = KEINE_ABWESENHEIT, heute = HEUTE) =>
  grundlage({ weeks, persons, services: DEMO_SERVICES, abwesend, fenster: zeitfenster(weeks, JAHR_WOCHEN, heute) })

describe('Schulungsaufgaben im Blick', () => {
  const anna = person('anna', ['schulung', 'schulungPartner'], { female: true })
  const berta = person('berta', ['schulung', 'schulungPartner'], { female: true })
  const carla = person('carla', ['schulung'], { female: true })
  const bruno = person('bruno', ['bibellesung'])
  const alle = [anna, berta, carla, bruno]
  // Zehn Wochen: anna vor 8 (Lektion 3, mit berta), berta vor 2 (Lektion 5, mit anna), bruno liest vor 5.
  const zehn = (): Week[] => {
    const weeks = wochen(10)
    schueler(weeks[2]!.mid, 0, anna, berta, 'lmd Lektion 3')
    schueler(weeks[8]!.mid, 1, berta, anna, 'lmd Lektion 5')
    bibellesung(weeks[5]!.mid, bruno, 'th Lektion 7')
    return weeks
  }

  it('je Schüler das letzte Mal mit Lektion und Partner — wer noch keinen Teil hatte zuerst, dann wer am längsten wartet', () => {
    const weeks = zehn()
    const liste = schuelerListen(weeks, alle, grund(weeks, alle), ZEITEN).schulung
    expect(liste.map((z) => [z.pid, z.teile, z.zuletzt && z.wartend])).toEqual([
      ['carla', 0, null],
      ['anna', 1, 8],
      ['berta', 1, 2],
    ])
    expect(liste[1]!.zuletzt).toEqual({
      start: start(8),
      liste: 'schulung',
      titel: 'Gespräche beginnen',
      punkt: 'lmd Lektion 3',
      partner: { pid: 'berta', name: 'berta Test' },
      doppelt: false,
      geplant: false,
    })
  })

  it('wer nur alle vier Wochen kann, wartet nur in seinen — eine andere mit weniger Wochen steht dann vor ihr', () => {
    const weeks = zehn()
    const g = grundlage({
      weeks, persons: alle, services: DEMO_SERVICES, abwesend: KEINE_ABWESENHEIT, fenster: zeitfenster(weeks, JAHR_WOCHEN, HEUTE),
      einschraenkungen: { wann: { anna: { wochen: { alle: 8, ab: start(8) } } }, nichtZusammen: [] },
    })
    expect(schuelerListen(weeks, alle, g, ZEITEN).schulung.map((z) => [z.pid, z.zuletzt && z.wartend])).toEqual([['carla', null], ['berta', 2], ['anna', 1]])
  })

  it('die Bibellesung ist eine eigene Liste — wer nur dort dran war, steht nicht bei den Schulungsaufgaben', () => {
    const weeks = zehn()
    const g = grund(weeks, alle)
    expect(schuelerListen(weeks, alle, g, ZEITEN).bibellesung.map((z) => [z.pid, z.zuletzt?.punkt])).toEqual([['bruno', 'th Lektion 7']])
    expect(schuelerListen(weeks, alle, g, ZEITEN).schulung.map((z) => z.pid)).not.toContain('bruno')
  })

  it('eine Lektion zum zweiten Mal im Jahr ist markiert — beim ersten Mal nicht', () => {
    const weeks = zehn()
    schueler(weeks[6]!.mid, 2, anna, berta, 'lmd Lektion 3')
    const g = grund(weeks, alle)
    expect(schuelerListen(weeks, alle, g, ZEITEN).schulung.find((z) => z.pid === 'anna')?.zuletzt).toMatchObject({ start: start(4), doppelt: true })
    // Die Person: alle Teile, der neueste zuerst — nur der zweite ist markiert.
    expect(schuelerteileVon(weeks, g, 'anna', ZEITEN).map((t) => [t.start, t.punkt, t.doppelt])).toEqual([
      [start(4), 'lmd Lektion 3', true],
      [start(8), 'lmd Lektion 3', false],
    ])
  })

  it('ohne Lektion im Arbeitsheft steht der Teil ohne — und zählt nicht als dieselbe Lektion', () => {
    const weeks = zehn()
    schueler(weeks[6]!.mid, 0, anna, berta, '')
    schueler(weeks[7]!.mid, 0, anna, berta, '')
    const teile = schuelerteileVon(weeks, grund(weeks, alle), 'anna', ZEITEN)
    expect(teile.map((t) => [t.punkt, t.doppelt])).toEqual([
      ['', false],
      ['', false],
      ['lmd Lektion 3', false],
    ])
  })

  it('abwesende Wochen zählen nicht als Warten', () => {
    const weeks = zehn()
    // anna fehlte vier der acht Wochen nach ihrem Teil (Index 3 bis 6), in beiden Zusammenkünften.
    const weg = new Set([3, 4, 5, 6].flatMap((wi) => [`anna|${wi}|mid`, `anna|${wi}|we`]))
    expect(schuelerListen(weeks, alle, grund(weeks, alle, weg), ZEITEN).schulung.find((z) => z.pid === 'anna')?.wartend).toBe(4)
  })

  it('wer schon einen Teil geplant hat, steht hinten — mit der Woche', () => {
    const weeks = zehn()
    const naechste = woche(-1)
    schueler(naechste.mid, 0, carla, anna, 'lmd Lektion 1')
    const mit = [...weeks, woche(0), naechste]
    const liste = schuelerListen(mit, alle, grund(mit, alle), ZEITEN).schulung
    expect(liste.map((z) => [z.pid, z.geplant])).toEqual([
      ['anna', null],
      ['berta', null],
      ['carla', start(-1)],
    ])
    // Geplant ist kein gehaltener Teil.
    expect(liste.at(-1)).toMatchObject({ teile: 0, zuletzt: null })
  })

  it('neu dabei: ohne Teil, mit dem Tag, seit dem die Person den Bereich hat', () => {
    const weeks = zehn()
    const dora = person('dora', ['schulung'], { female: true, privSeit: { schulung: '2026-09-02' } })
    const liste = schuelerListen(weeks, [...alle, dora], grund(weeks, [...alle, dora]), ZEITEN).schulung
    expect(liste.find((z) => z.pid === 'dora')).toMatchObject({ teile: 0, zuletzt: null, seit: '2026-09-02' })
    // Ohne Tag weiß die App es nicht.
    expect(liste.find((z) => z.pid === 'carla')?.seit).toBeNull()
  })

  /*
   * Review 1.12.2026: Die Liste nahm den ersten Tag, den sie bei einem ihrer
   * Bereiche fand. Ein langjähriger Schüler, der den Vortrag neu dazubekam,
   * stand als „neu dabei" da, mit zwei Wochen Wartezeit statt fünfzehn.
   */
  it('ein alter Schüler mit einem neuen Bereich der Liste ist nicht „neu dabei" — er wartet seit seinem letzten Teil', () => {
    const weeks = zehn()
    const alt = person('alt', ['schulung', 'schulungVortrag'], { privSeit: { schulungVortrag: start(1) } })
    schueler(weeks[1]!.mid, 2, alt, undefined, 'lmd Lektion 9')
    const zeile = schuelerListen(weeks, [...alle, alt], grund(weeks, [...alle, alt]), ZEITEN).schulung.find((z) => z.pid === 'alt')
    expect(zeile).toMatchObject({ seit: null, wartend: 9, zuletzt: { start: start(9) } })
    // Gegenprobe: Hat er beide Bereiche erst neu, gilt der frühere Tag — seine
    // Woche zählt mit, bis in die laufende.
    const neu = person('neu', ['schulung', 'schulungVortrag'], { privSeit: { schulung: start(3), schulungVortrag: start(1) } })
    expect(schuelerListen(weeks, [...alle, neu], grund(weeks, [...alle, neu]), ZEITEN).schulung.find((z) => z.pid === 'neu')).toMatchObject({
      seit: start(3),
      wartend: 4,
      zuletzt: null,
    })
  })

  /*
   * Review 1.12.2026: Mit dem Aufräumen zählte die Liste ab dem Tag des Bereichs,
   * wenn der nach dem letzten Teil lag — „Am längsten ohne Teil" heißt aber: seit
   * dem letzten Teil.
   */
  it('hatte jemand einen Teil, bevor sein Bereich einen Tag bekam, wartet er seit dem Teil', () => {
    const weeks = zehn()
    const dora = person('dora', ['schulung'], { female: true, privSeit: { schulung: start(3) } })
    schueler(weeks[2]!.mid, 2, dora, anna, 'lmd Lektion 2')
    expect(schuelerListen(weeks, [...alle, dora], grund(weeks, [...alle, dora]), ZEITEN).schulung.find((z) => z.pid === 'dora')?.wartend).toBe(8)
  })

  it('wer den Bereich hat, aber das ganze Jahr fehlte, steht nicht da', () => {
    const weeks = zehn()
    const emil = person('emil', ['schulung'])
    const weg = new Set(weeks.flatMap((_, wi) => [`emil|${wi}|mid`, `emil|${wi}|we`]))
    const liste = schuelerListen(weeks, [...alle, emil], grund(weeks, [...alle, emil], weg), ZEITEN).schulung
    expect(liste.map((z) => z.pid)).not.toContain('emil')
    // Gegenprobe: carla, die da war und keinen Teil hatte, steht da.
    expect(liste.map((z) => z.pid)).toContain('carla')
  })

  it('ein Teil der laufenden Woche ist ab dem Tag nach der Zusammenkunft gehalten, nicht mehr geplant', () => {
    const weeks = [...zehn(), woche(0)]
    schueler(weeks[10]!.mid, 0, carla, anna, 'lmd Lektion 9')
    const am = (heute: string) => {
      const g = grund(weeks, alle, KEINE_ABWESENHEIT, heute)
      return {
        zeile: schuelerListen(weeks, alle, g, ZEITEN).schulung.find((z) => z.pid === 'carla')!,
        teil: schuelerteileVon(weeks, g, 'carla', ZEITEN)[0]!,
      }
    }
    // Mittwoch: Der Dienstag ist vorbei. Gezählt wird die Woche erst ab Montag.
    const danach = am(HEUTE)
    expect(danach.teil.geplant).toBe(false)
    expect(danach.zeile).toMatchObject({ geplant: null, wartend: 0, teile: 0, zuletzt: { start: MONTAG } })
    // Gegenprobe: Am Dienstag selbst steht der Teil noch aus.
    const amTag = am('2026-09-08')
    expect(amTag.teil.geplant).toBe(true)
    expect(amTag.zeile).toMatchObject({ geplant: MONTAG, zuletzt: null })
    // Nach einer Verlegung auf Donnerstag zählt deren Tag.
    weeks[10]!.dev = { mid: { wd: 4, time: '19:00' } }
    expect(am(HEUTE).teil.geplant).toBe(true)
  })

  it('wer den Bereich nicht mehr hat, steht mit seinem Teil da, zählt aber nicht als „mit dem Bereich"', () => {
    const ohne = person('dora', [])
    const weeks = zehn()
    schueler(weeks[4]!.mid, 0, ohne)
    const liste = schuelerListen(weeks, [...alle, ohne], grund(weeks, [...alle, ohne]), ZEITEN).schulung
    expect(liste.map((z) => [z.pid, z.hat])).toContainEqual(['dora', false])
    expect(liste.filter((z) => z.hat).map((z) => z.pid).sort()).toEqual(['anna', 'berta', 'carla'])
  })
})
