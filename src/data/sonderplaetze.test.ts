import { describe, expect, it } from 'vitest'
import { KEINE_ABWESENHEIT } from './absence'
import { KEINE_EINSCHRAENKUNGEN } from './einschraenkungen'
import { lastJeZusammenkunft, partWorkload } from './auslastung'
import { bedarfJeBereich, engpaesse } from './bedarf'
import { emptyQualifications, isSong, privSetzen } from './helpers'
import { autoAssignMeeting, platzRang } from './planung/automatik'
import { assignmentsInMeeting } from './planung/zuteilen'
import { kandidaten, type KandidatenDaten } from '../planen/kandidaten'
import { DE } from '../i18n/de'
import type { Meeting, PartSlotSelection, Person, RatgeberSlotSelection, Week } from './types'

/**
 * **Plätze mit eigener Regel** (Review vom 16.10.2026): was dem Vorsitz folgt,
 * der Leiter des Wachtturm-Studiums, der Platz des Kreisaufsehers und der
 * Ratgeber der Zusätzlichen Klasse.
 *
 * Die Automatik kannte die Regeln, die übrigen Fragesteller nicht: Bedarf,
 * Zuteilen-Blatt und die Hinweise „heute schon dran" behandelten diese Plätze
 * wie jeden anderen. Jede Probe hier beschreibt, was vorher falsch zu sehen
 * war. Das Angebot freier Plätze prüfen `offene-plaetze.test.ts` und
 * `substitute-fill.test.ts`.
 */

const person = (id: string, female: boolean, ...bereiche: string[]): Person => {
  const priv = emptyQualifications()
  for (const b of bereiche) privSetzen(priv, b, true)
  return { id, fn: id, ln: 'Test', role: female ? 'verkuendiger' : 'aeltester', female, priv }
}

const VORSITZ = person('vorsitz', false, 'vorsitzMid')
const ZWEITER = person('zweiter', false, 'vorsitzMid')

const leer = (): Meeting => ({ date: '', end: '', sections: [], helpers: {} })
const woche = (mid: Meeting, we: Meeting = leer()): Week => ({ range: '', book: '', start: '2026-09-07', mid, we })

/**
 * Ein Dienstag nach dem Arbeitsheft ab Januar 2027: Eröffnung mit Vorsitz und
 * Gebet, unter „Uns im Dienst verbessern" eine Besprechung und der „Vortrag des
 * Vorsitzenden" (`ministryNames` im Import legt ihn als Platz „Vorsitz" an).
 */
function dienstag(vorsitz?: Person): Meeting {
  const besetzt = vorsitz ? { name: `${vorsitz.fn} ${vorsitz.ln}`, pid: vorsitz.id } : { name: '' }
  return {
    date: '', end: '', helpers: {},
    sections: [
      { label: 'ERÖFFNUNG', kind: 'eroeffnung', farbe: 'neutral', items: [
        { iid: 'e1', title: 'Lied 1 und Gebet · Einleitende Worte', names: [
          { ...besetzt, rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' },
          { name: '', rolle: 'Gebet', bereichsKey: 'gebet' },
        ] },
      ] },
      { label: 'UNS IM DIENST VERBESSERN', kind: 'dienst', farbe: 'gold', items: [
        { iid: 'd1', title: 'Platzhalter-Besprechung', names: [{ name: '', bereichsKey: 'besprechung' }] },
        { iid: 'd2', title: 'Platzhalter-Dienst', names: [{ name: '', rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' }] },
      ] },
    ],
  }
}

const platz = (si: number, ii: number, ni: number, priv: string): PartSlotSelection => ({
  kind: 'part', wi: 0, tab: 'mid', si, ii, ni, priv, groups: false, label: '',
})
const VORSITZ_PLATZ = platz(0, 0, 0, 'vorsitzMid')
const GEBET = platz(0, 0, 1, 'gebet')
const BESPRECHUNG = platz(1, 0, 0, 'besprechung')
const VORTRAG = platz(1, 1, 0, 'vorsitzMid')
const RATGEBER: RatgeberSlotSelection = { kind: 'ratgeber', wi: 0, tab: 'mid', priv: 'ratgeber', groups: false, label: '' }

/** Setzt eine Person auf einen Platz, wie es der Planer von Hand täte. */
function setze(meeting: Meeting, si: number, ii: number, ni: number, p: Person): void {
  const item = meeting.sections[si]?.items[ii]
  if (!item || isSong(item)) throw new Error('kein Programmpunkt')
  item.names[ni] = { ...item.names[ni]!, name: `${p.fn} ${p.ln}`, pid: p.id }
}

const ZEITEN = { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } }
const daten = (weeks: Week[], persons: Person[]): KandidatenDaten => ({
  weeks, persons, lang: 'de', groups: [], services: [], fsWeeks: [], absences: [],
  einschraenkungen: KEINE_EINSCHRAENKUNGEN,
  congregation: { name: 'Test', hall: 'Saal', times: ZEITEN },
})
const liste = (weeks: Week[], persons: Person[], sel: PartSlotSelection | RatgeberSlotSelection) =>
  kandidaten(daten(weeks, persons), sel, KEINE_ABWESENHEIT, DE, (s) => s)

describe('Was dem Vorsitz folgt — Anfangsgebet und Vortrag des Vorsitzenden', () => {
  it('der Bedarf zählt es nicht mit: Wo nur einer den Vorsitz kann, ist das kein Engpass', () => {
    // Bis zum 16.10.2026 zählte der Vortrag als zweiter Bedarf „Vorsitz" und
    // das Anfangsgebet als Bedarf „Gebet" — „nicht besetzbar" in jeder Woche.
    const mid = dienstag()
    const bedarf = bedarfJeBereich(mid, [])
    expect(bedarf.get('vorsitzMid')).toBe(1)
    expect(bedarf.has('gebet')).toBe(false)
    expect(engpaesse(mid, [], [VORSITZ, person('besprecher', false, 'besprechung')], KEINE_ABWESENHEIT, 0, 'mid')).toEqual([])
  })

  it('daran ist der Vorsitz kein „heute schon dran" — an jedem anderen Platz schon', () => {
    const mid = dienstag(VORSITZ)
    expect(assignmentsInMeeting(mid, VORSITZ, [], VORTRAG)).toEqual([])
    expect(assignmentsInMeeting(mid, VORSITZ, [], GEBET)).toEqual([])
    // Gegenprobe: Die Besprechung folgt dem Vorsitz nicht.
    expect(assignmentsInMeeting(mid, VORSITZ, [], BESPRECHUNG)).toHaveLength(1)
  })

  it('das Zuteilen-Blatt schlägt den Vorsitzenden vor und stellt ihn nach oben', () => {
    // Bis dahin schlug es niemanden vor, und der Richtige stand als „heute
    // schon dran" unter einem zweiten Vorsitzenden.
    const kandidatenListe = liste([woche(dienstag(VORSITZ))], [ZWEITER, VORSITZ], VORTRAG)
    expect(kandidatenListe.map((c) => c.key)).toEqual(['vorsitz', 'zweiter'])
    expect(kandidatenListe[0]).toMatchObject({ vorschlag: true, today: [] })
  })

  it('… und folgt dabei der Person am Vorsitz, nicht der Rangfolge', () => {
    // Nach der Rangfolge käme „vorsitz" zuerst (Name), am Vorsitz steht „zweiter".
    const w = woche(dienstag(ZWEITER))
    expect(platzRang([w], VORTRAG, [VORSITZ, ZWEITER], [], [], KEINE_ABWESENHEIT, KEINE_EINSCHRAENKUNGEN).rangfolge.map((p) => p.id)).toEqual(['zweiter'])
  })

  /*
   * Für die Auslastung ist der Vorsitz samt allem, was ihm folgt, eine Aufgabe
   * (T239) — wie in der Auswertung. Einzeln gezählt trug ein Vorsitz zwei oder
   * drei Aufgaben: Die Auslastung im Zuteilen-Blatt zeigte beim Vorsitzenden
   * mehrere Punkte, und „Automatisch" schonte ihn bei allem anderen.
   */
  it('für die Auslastung sind Vorsitz, Anfangsgebet und Vortrag des Vorsitzenden eine Aufgabe', () => {
    const BESPRECHER = person('besprecher', false, 'besprechung')
    const { weeks } = autoAssignMeeting([woche(dienstag())], 0, 'mid', [VORSITZ, BESPRECHER], [])
    // Die Automatik hat ihm Gebet und Vortrag gegeben — drei Plätze, eine Aufgabe.
    expect(weeks[0]!.mid.sections[0]!.items[0]).toMatchObject({ names: [{ pid: 'vorsitz' }, { pid: 'vorsitz' }] })
    expect(weeks[0]!.mid.sections[1]!.items[1]).toMatchObject({ names: [{ pid: 'vorsitz' }] })
    expect(partWorkload(weeks, VORSITZ)).toBe(1)
    expect(lastJeZusammenkunft(weeks, VORSITZ, 'aufgaben')).toEqual([[1, 0]])
    expect(partWorkload(weeks, BESPRECHER)).toBe(1)
    // Gegenprobe: Die Besprechung folgt dem Vorsitz nicht — hält er sie auch, sind es zwei.
    setze(weeks[0]!.mid, 1, 0, 0, VORSITZ)
    expect(partWorkload(weeks, VORSITZ)).toBe(2)
  })

  it('beim Vorsitz selbst ist, was ihm folgt, kein „heute schon dran" — die Besprechung schon', () => {
    const mid = dienstag(VORSITZ)
    setze(mid, 0, 0, 1, VORSITZ) // Anfangsgebet
    setze(mid, 1, 1, 0, VORSITZ) // Vortrag des Vorsitzenden
    expect(assignmentsInMeeting(mid, VORSITZ, [], VORSITZ_PLATZ)).toEqual([])
    // Auch bei dem, der das Gebet hat und Vorsitzender würde: Es bildete mit dem Vorsitz die Einheit.
    const mitGebet = dienstag(VORSITZ)
    setze(mitGebet, 0, 0, 1, ZWEITER)
    expect(assignmentsInMeeting(mitGebet, ZWEITER, [], VORSITZ_PLATZ)).toEqual([])
    // Gegenprobe: Die Besprechung folgt dem Vorsitz nicht.
    setze(mid, 1, 0, 0, VORSITZ)
    expect(assignmentsInMeeting(mid, VORSITZ, [], VORSITZ_PLATZ)).toHaveLength(1)
  })

  it('im Blatt des Vorsitzes rutscht, wer das Gebet hat, nicht zu denen, die schon dran sind', () => {
    // Mit dem Vorsitz wäre sein Gebet eine Aufgabe. Hinge die Stufe trotzdem am
    // „heute schon dran", stünde er unter dem, der die Besprechung hält.
    const DRITTER = person('dritter', false, 'vorsitzMid')
    const BETER = person('beter', false, 'vorsitzMid')
    const mid = dienstag(VORSITZ)
    setze(mid, 0, 0, 1, BETER)
    setze(mid, 1, 0, 0, DRITTER) // die Besprechung
    const kandidatenListe = liste([woche(mid)], [DRITTER, VORSITZ, BETER, ZWEITER], VORSITZ_PLATZ)
    // Der Vorsitzende selbst fehlt: Gefragt ist, wer übernimmt.
    expect(kandidatenListe.map((c) => c.key)).toEqual(['zweiter', 'beter', 'dritter'])
    expect(kandidatenListe.find((c) => c.key === 'beter')?.today).toEqual([])
    // Gegenprobe: Wer am selben Tag die Besprechung hält, steht als „heute schon dran" da.
    expect(kandidatenListe.find((c) => c.key === 'dritter')?.today).toHaveLength(1)
  })

  it('hat ein anderer das Anfangsgebet, ist es dessen Aufgabe', () => {
    const mid = dienstag(VORSITZ)
    setze(mid, 0, 0, 1, ZWEITER)
    expect(partWorkload([woche(mid)], VORSITZ)).toBe(1)
    expect(partWorkload([woche(mid)], ZWEITER)).toBe(1)
  })

  it('„Automatisch" wählt danach: Wer den Vorsitz hatte, steht nicht hinter dem, der zwei Besprechungen hatte', () => {
    // Zwei, die die Besprechung halten dürfen. A hatte vor zwei Wochen den
    // Vorsitz samt Gebet und Vortrag, B in beiden Wochen die Besprechung.
    // Geplant wird die Besprechung der dritten Woche.
    const A = person('a', false, 'vorsitzMid', 'besprechung')
    const B = person('b', false, 'besprechung')
    const erste = dienstag(A)
    setze(erste, 0, 0, 1, A)
    setze(erste, 1, 1, 0, A)
    setze(erste, 1, 0, 0, B)
    const zweite = dienstag()
    setze(zweite, 1, 0, 0, B)
    const weeks = [
      { ...woche(erste), start: '2026-08-24' },
      { ...woche(zweite), start: '2026-08-31' },
      { ...woche(dienstag()), start: '2026-09-07' },
    ]
    const sel = { ...BESPRECHUNG, wi: 2 }
    expect(platzRang(weeks, sel, [A, B], [], [], KEINE_ABWESENHEIT, KEINE_EINSCHRAENKUNGEN).rangfolge.map((p) => p.id)).toEqual(['a', 'b'])
    // Gegenprobe: Hält A in der zweiten Woche statt B die Besprechung, hat er
    // zwei Aufgaben und B eine — dann ist B vorn.
    setze(weeks[1]!.mid, 1, 0, 0, A)
    expect(platzRang(weeks, sel, [A, B], [], [], KEINE_ABWESENHEIT, KEINE_EINSCHRAENKUNGEN).rangfolge.map((p) => p.id)).toEqual(['b', 'a'])
  })
})

/**
 * **Am Wochenende liest der Vorsitzende den Wachtturm** (T131, Betreiber am
 * 18.10.2026: „ja das ist bei uns so" — in NWS las er an 25 von 26
 * Wochenenden). Fest für jede Versammlung, wie das Anfangsgebet: Die
 * Automatik setzt ihn ein, der Bedarf zählt den Leser nicht eigens, das
 * Zuteilen-Blatt schlägt ihn vor. Von Hand bleibt jeder andere Leser möglich.
 */
describe('Am Wochenende liest der Vorsitzende den Wachtturm (T131)', () => {
  // Wer den Vorsitz hat, darf auch lesen — sonst böte ihn das Blatt nicht an.
  const VORSITZ_WE = person('vorsitzwe', false, 'vorsitzWe', 'leser')
  const LEITER = person('leiter', false, 'studium')
  const LESER = person('leser', false, 'leser')

  /** Ein Sonntag nach der Vorlage des Imports: Eröffnung, Wachtturm-Studium. */
  function sonntag(vorsitz?: Person, leiter?: Person): Meeting {
    const wer = (p?: Person) => (p ? { name: `${p.fn} ${p.ln}`, pid: p.id } : { name: '' })
    return {
      date: '', end: '', helpers: {},
      sections: [
        { label: 'ERÖFFNUNG', kind: 'eroeffnung', farbe: 'neutral', items: [
          { iid: 'e1', title: 'Lied · Gebet', names: [
            { ...wer(vorsitz), rolle: 'Vorsitz', bereichsKey: 'vorsitzWe' },
            { name: '', rolle: 'Gebet', bereichsKey: 'gebet' },
          ] },
        ] },
        { label: 'WACHTTURM-STUDIUM', kind: 'wtStudium', farbe: 'wein', items: [
          { iid: 'w1', title: 'Platzhalter-Studienartikel', names: [
            { ...wer(leiter), rolle: 'Leiter', bereichsKey: 'studium' },
            { name: '', rolle: 'Leser', bereichsKey: 'leser' },
          ] },
        ] },
      ],
    }
  }
  const LESER_PLATZ: PartSlotSelection = { ...platz(1, 0, 1, 'leser'), tab: 'we' }
  const leserIn = (m: Meeting) => m.sections[1]!.items[0]!

  it('die Automatik setzt den Vorsitzenden als Leser ein — nicht den, der sonst lesen dürfte', () => {
    const { weeks } = autoAssignMeeting([woche(leer(), sonntag())], 0, 'we', [VORSITZ_WE, LEITER, LESER], [])
    const we = weeks[0]!.we
    const leser = leserIn(we)
    if (isSong(leser)) throw new Error('kein Programmpunkt')
    expect(we.sections[0]!.items[0]).toMatchObject({ names: [{ pid: 'vorsitzwe' }, { pid: 'vorsitzwe' }] })
    expect(leser.names[1]).toMatchObject({ pid: 'vorsitzwe', name: 'vorsitzwe Test' })
  })

  it('der Bedarf zählt den Leser nicht eigens — und das Zuteilen-Blatt sagt nicht „heute schon dran"', () => {
    const we = sonntag(VORSITZ_WE, LEITER)
    expect(bedarfJeBereich(we, []).has('leser')).toBe(false)
    expect(assignmentsInMeeting(we, VORSITZ_WE, [], LESER_PLATZ)).toEqual([])
  })

  it('das Zuteilen-Blatt schlägt den Vorsitzenden vor — einen anderen Leser kann der Planer trotzdem wählen', () => {
    const kandidatenListe = liste([woche(leer(), sonntag(VORSITZ_WE, LEITER))], [LESER, VORSITZ_WE], LESER_PLATZ)
    expect(kandidatenListe[0]).toMatchObject({ key: 'vorsitzwe', vorschlag: true })
    expect(kandidatenListe.map((c) => c.key)).toContain('leser')
  })

  it('leitet der Vorsitzende das Studium selbst, liest ein anderer — Automatik, Bedarf und Blatt sehen es gleich', () => {
    // Von Hand eingetragen: Vorsitz und Leiter sind derselbe Bruder.
    const we = sonntag(VORSITZ_WE, VORSITZ_WE)
    const w = woche(leer(), we)
    const { weeks, offen } = autoAssignMeeting([w], 0, 'we', [VORSITZ_WE, LESER], [])
    const leser = leserIn(weeks[0]!.we)
    if (isSong(leser)) throw new Error('kein Programmpunkt')
    expect(leser.names[1]).toMatchObject({ pid: 'leser' })
    expect(offen).toEqual([])
    // Der Bedarf zählt den Leser wie jeden Platz …
    expect(bedarfJeBereich(we, []).get('leser')).toBe(1)
    // … das Blatt schlägt vor wie sonst, nicht den Vorsitzenden …
    expect(platzRang([w], LESER_PLATZ, [VORSITZ_WE, LESER], [], [], KEINE_ABWESENHEIT, KEINE_EINSCHRAENKUNGEN).rangfolge.map((p) => p.id)).toEqual(['leser'])
    // … und bei ihm stehen Vorsitz und Leitung als „heute schon dran".
    expect(assignmentsInMeeting(we, VORSITZ_WE, [], LESER_PLATZ)).toHaveLength(2)
  })

  it('für die Auslastung sind Vorsitz, Gebet und Lesen eine Aufgabe — leitet er das Studium selbst, ist die Leitung eine eigene', () => {
    const { weeks } = autoAssignMeeting([woche(leer(), sonntag())], 0, 'we', [VORSITZ_WE, LEITER, LESER], [])
    expect(partWorkload(weeks, VORSITZ_WE)).toBe(1)
    expect(lastJeZusammenkunft(weeks, VORSITZ_WE, 'aufgaben')).toEqual([[0, 1]])
    // Gegenprobe: Leitet der Vorsitzende das Studium selbst, liest ein anderer —
    // Vorsitz samt Gebet und die Leitung sind zwei Aufgaben, das Lesen ist die des Lesers.
    const selbst = autoAssignMeeting([woche(leer(), sonntag(VORSITZ_WE, VORSITZ_WE))], 0, 'we', [VORSITZ_WE, LESER], [])
    expect(partWorkload(selbst.weeks, VORSITZ_WE)).toBe(2)
    expect(partWorkload(selbst.weeks, LESER)).toBe(1)
  })

  it('Gegenprobe: Der Leser im Versammlungsbibelstudium unter der Woche folgt dem Vorsitz nicht', () => {
    const mid: Meeting = {
      ...dienstag(VORSITZ),
      sections: [
        ...dienstag(VORSITZ).sections,
        { label: 'UNSER LEBEN ALS CHRIST', kind: 'lac', farbe: 'wein', items: [
          { iid: 'l1', title: 'Versammlungsbibelstudium', names: [
            { name: '', rolle: 'Leiter', bereichsKey: 'studium' },
            { name: '', rolle: 'Leser', bereichsKey: 'leser' },
          ] },
        ] },
      ],
    }
    expect(bedarfJeBereich(mid, []).get('leser')).toBe(1)
    const { weeks } = autoAssignMeeting([woche(mid)], 0, 'mid', [VORSITZ, LESER], [])
    const studium = weeks[0]!.mid.sections[2]!.items[0]!
    if (isSong(studium)) throw new Error('kein Programmpunkt')
    expect(studium.names[1]).toMatchObject({ pid: 'leser' })
  })
})

describe('Der Leiter des Wachtturm-Studiums', () => {
  const sonntag = (): Meeting => ({
    date: '', end: '', helpers: {},
    sections: [{ label: 'WACHTTURM-STUDIUM', kind: 'wtStudium', farbe: 'wein', items: [
      { iid: 'w1', title: 'Platzhalter-Studienartikel', names: [
        { name: '', rolle: 'Leiter', bereichsKey: 'studium' },
        { name: '', rolle: 'Leser', bereichsKey: 'leser' },
      ] },
    ] }],
  })

  it('zählt einmal als offen, wenn ihn niemand leiten kann — nicht zweimal', () => {
    // Schritt 1 sucht ihn zuerst; fand er niemanden, versuchte es Schritt 2
    // noch einmal mit denselben Bewerbern und zählte ihn ein zweites Mal.
    const leser = person('leser', false, 'leser')
    expect(autoAssignMeeting([woche(leer(), sonntag())], 0, 'we', [leser], []).offen).toHaveLength(1)
    // Gegenprobe: Mit einem, der das Studium leitet, bleibt nichts offen.
    const leiter = person('leiter', false, 'studium')
    expect(autoAssignMeeting([woche(leer(), sonntag())], 0, 'we', [leser, leiter], []).offen).toEqual([])
  })
})

describe('Der Platz des Kreisaufsehers — nur sein Name als Freitext', () => {
  const mitRednerPlatz = (rolle: string): Meeting => ({
    ...leer(),
    sections: [{ label: 'UNSER LEBEN ALS CHRIST', kind: 'lac', farbe: 'wein', items: [
      { iid: 'k1', title: 'Dienstvortrag', names: [{ name: '', rolle, bereichsKey: 'vortrag' }] },
    ] }],
  })
  const SEL: PartSlotSelection = { ...platz(0, 0, 0, 'vortrag'), guest: true }
  const AELTESTER = person('aeltester', false)

  it('das Zuteilen-Blatt bietet keine Person an (16.10.2026)', () => {
    // Bis dahin standen dort die Ältesten und Dienstamtgehilfen wie am
    // Redner-Platz: Ein Tipp machte den Platz zum „Redner", Entfernen danach
    // zum „Gastredner" — der Punkt des Kreisaufsehers war aus der Woche weg.
    expect(liste([woche(mitRednerPlatz('Kreisaufseher'))], [AELTESTER], SEL)).toEqual([])
    // Gegenprobe: Am Platz eines Gastredners bleibt die Liste.
    expect(liste([woche(mitRednerPlatz('Gastredner'))], [AELTESTER], SEL).map((c) => c.key)).toEqual(['aeltester'])
  })
})

describe('Der Ratgeber der Zusätzlichen Klasse — nur Brüder', () => {
  const mitRatgeber = (): Meeting => ({
    ...leer(),
    auxRatgeber: { name: '', rolle: 'Ratgeber', bereichsKey: 'ratgeber', male: true },
  })
  // Eine Schwester mit versehentlich gesetztem Bereich: Den Schalter an der
  // Person setzt der Admin von Hand, der Platz trägt `male`.
  const SCHWESTER = person('schwester', true, 'ratgeber')
  const BRUDER = person('bruder', false, 'ratgeber')

  it('die Automatik nimmt keine Schwester', () => {
    const allein = autoAssignMeeting([woche(mitRatgeber())], 0, 'mid', [SCHWESTER], [])
    expect(allein.weeks[0]!.mid.auxRatgeber?.pid).toBeUndefined()
    expect(allein.offen).toHaveLength(1)
    const beide = autoAssignMeeting([woche(mitRatgeber())], 0, 'mid', [SCHWESTER, BRUDER], [])
    expect(beide.weeks[0]!.mid.auxRatgeber?.pid).toBe('bruder')
  })

  it('das Zuteilen-Blatt bietet sie nicht an und schlägt sie nicht vor', () => {
    const w = woche(mitRatgeber())
    expect(liste([w], [SCHWESTER, BRUDER], RATGEBER).map((c) => c.key)).toEqual(['bruder'])
    expect(platzRang([w], RATGEBER, [SCHWESTER, BRUDER], [], [], KEINE_ABWESENHEIT, KEINE_EINSCHRAENKUNGEN).rangfolge.map((p) => p.id)).toEqual(['bruder'])
  })

  it('der eigene Ratgeber-Platz ist dort kein „heute schon dran"', () => {
    const mid = mitRatgeber()
    mid.auxRatgeber = { ...mid.auxRatgeber!, name: 'bruder Test', pid: 'bruder' }
    expect(assignmentsInMeeting(mid, BRUDER, [], RATGEBER)).toEqual([])
    // Gegenprobe: An jedem anderen Platz steht er als Ratgeber dabei.
    expect(assignmentsInMeeting(mid, BRUDER, [])).toHaveLength(1)
  })
})
