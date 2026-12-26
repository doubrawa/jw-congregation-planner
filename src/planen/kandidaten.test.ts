import { describe, expect, it } from 'vitest'
import { KEINE_ABWESENHEIT, buildAbsences } from '../data/absence'
import { KEINE_EINSCHRAENKUNGEN } from '../data/einschraenkungen'
import { setAnlass, setAnlassTermin } from '../data/anlass'
import { mahlDienstHinzu } from '../data/gedaechtnismahl'
import { syncAuxSlots } from '../data/aux-class'
import { emptyQualifications } from '../data/helpers'
import { autoAssignMeeting } from '../data/planung/automatik'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import { DE } from '../i18n/de'
import { kandidaten, type KandidatenDaten } from './kandidaten'
import type { Absence, FsInstance, PartItem, Person, Qualifications, Service, SlotSelection, Week } from '../data/types'
import { privSetzen } from '../data/helpers'
import { zahlBinden } from '../i18n/zahl-binden'

/**
 * Die Auswahlliste des Zuteilungs-Sheets war der wichtigste ungetestete Code
 * der App: Filter, Geschlechtsregeln, Auslastung und Sortierung lagen mitten
 * im JSX. Genau dort blieb unbemerkt, dass der Gesprächsführer immer im
 * Hauptsaal gesucht wurde — auch für einen Platz der Zusätzlichen Klasse.
 */

const priv = (...keys: string[]): Qualifications => {
  const q = emptyQualifications()
  for (const k of keys) privSetzen(q, k, true)
  return q
}

function person(id: string, fn: string, ln: string, female: boolean, ...q: string[]): Person {
  return { id, fn, ln, role: 'verkuendiger', female, priv: priv(...q), grp: null }
}

const BRUDER_A = person('b1', 'Anton', 'Alt', false, 'schulung', 'schulungPartner')
const BRUDER_B = person('b2', 'Bernd', 'Brand', false, 'schulung', 'schulungPartner')
const SCHWESTER_C = person('s1', 'Clara', 'Cohn', true, 'schulung', 'schulungPartner')
const SCHWESTER_D = person('s2', 'Dora', 'Dietz', true, 'schulung', 'schulungPartner')

const PERSONEN = [BRUDER_A, BRUDER_B, SCHWESTER_C, SCHWESTER_D]
const DIENSTE: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 2, groups: false }]

/** Schülerteil mit Führer- und Partner-Platz, in beiden Räumen. */
function wocheMitKlasse(fuehrerHaupt: string, fuehrerKlasse: string): Week {
  const item: PartItem = { iid: 'i75',
    title: 'Gespräche beginnen',
    names: [
      { name: fuehrerHaupt, bereichsKey: 'schulung' },
      { name: '', rolle: 'Partner', bereichsKey: 'schulungPartner' },
    ],
  }
  const w: Week = {
    range: '',
    book: '', start: '2026-09-07',
    
    mid: { date: '', end: '', sections: [{ label: 'X', farbe: 'gold', items: [item] }], helpers: {} },
    we: { date: '', end: '', sections: [], helpers: {} },
  }
  const an = syncAuxSlots([w], true)[0]!
  const auxItem = an.mid.sections[0]!.items[0] as PartItem
  auxItem.aux![0]!.name = fuehrerKlasse
  return an
}

/** Dienstag 19 Uhr, Sonntag 10 Uhr — daran misst die Abwesenheit. */
const ZEITEN = { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } }

function daten(weeks: Week[], persons = PERSONEN, absences: Absence[] = []): KandidatenDaten {
  return {
    weeks,
    persons,
    lang: 'de',
    groups: [],
    services: DIENSTE,
    fsWeeks: [],
    absences,
    einschraenkungen: KEINE_EINSCHRAENKUNGEN,
    congregation: { name: 'Test', hall: 'Saal', times: ZEITEN },
  }
}

const partnerSlot = (aux: boolean): SlotSelection => ({
  kind: 'part',
  wi: 0,
  tab: 'mid',
  si: 0,
  ii: 0,
  ni: 1,
  aux: aux || undefined,
  priv: 'schulungPartner',
  groups: false,
  label: 'Gespräche beginnen',
})

const namen = (sel: SlotSelection, state: KandidatenDaten) =>
  kandidaten(state, sel, KEINE_ABWESENHEIT, DE, (s) => s).map((c) => c.name)

/** Wer zur Wahl steht, ohne die Reihenfolge — für die Fragen des Filters. */
const wer = (sel: SlotSelection, state: KandidatenDaten) => namen(sel, state).sort()

describe('Gesprächspartner richtet sich nach dem Führer DESSELBEN Raums', () => {
  // Hauptsaal: Bruder führt → nur Brüder als Partner.
  // Zusätzliche Klasse: Schwester führt → nur Schwestern.
  const state = daten([wocheMitKlasse('Anton Alt', 'Clara Cohn')])

  it('Hauptsaal folgt dem Hauptsaal-Führer', () => {
    expect(wer(partnerSlot(false), state)).toEqual(['Anton Alt', 'Bernd Brand'])
  })

  it('Zusätzliche Klasse folgt IHREM Führer, nicht dem des Hauptsaals', () => {
    // Vorher stand hier dieselbe Liste wie oben — die Klasse richtete sich
    // nach dem falschen Raum.
    expect(wer(partnerSlot(true), state)).toEqual(['Clara Cohn', 'Dora Dietz'])
  })

  it('und andersherum genauso', () => {
    const gedreht = daten([wocheMitKlasse('Clara Cohn', 'Anton Alt')])
    expect(wer(partnerSlot(false), gedreht)).toEqual(['Clara Cohn', 'Dora Dietz'])
    expect(wer(partnerSlot(true), gedreht)).toEqual(['Anton Alt', 'Bernd Brand'])
  })
})

/*
 * **Die Regel gilt in beiden Richtungen.** Steht der Partner schon da, muss der
 * Führer zu ihm passen — sonst bot das Blatt zur Schwester als Partnerin einen
 * Bruder als Führer an, nur weil der Führer-Platz zuletzt besetzt wurde.
 */
describe('Gesprächsführer richtet sich nach dem schon eingeteilten Partner', () => {
  /** Der Führer-Platz offen, der Partner besetzt — in beiden Räumen mit derselben Person. */
  function mitPartner(partner: Person): KandidatenDaten {
    const w = wocheMitKlasse('', '')
    const item = w.mid.sections[0]!.items[0] as PartItem
    item.names[1] = { ...item.names[1]!, name: `${partner.fn} ${partner.ln}`, pid: partner.id }
    return daten([w])
  }
  const fuehrerSlot: SlotSelection = {
    kind: 'part', wi: 0, tab: 'mid', si: 0, ii: 0, ni: 0, priv: 'schulung', groups: false, label: 'Gespräche beginnen',
  }

  it('zur Partnerin nur Schwestern als Führerin', () => {
    expect(wer(fuehrerSlot, mitPartner(SCHWESTER_D))).toEqual(['Clara Cohn', 'Dora Dietz'])
  })

  it('zum Partner nur Brüder', () => {
    expect(wer(fuehrerSlot, mitPartner(BRUDER_B))).toEqual(['Anton Alt', 'Bernd Brand'])
  })

  it('aus demselben Haushalt auch geschlechtsübergreifend', () => {
    const ehemann = { ...BRUDER_A, fam: 'h1' }
    const ehefrau = { ...SCHWESTER_D, fam: 'h1' }
    const s = { ...mitPartner(ehefrau), persons: [ehemann, BRUDER_B, SCHWESTER_C, ehefrau] }
    expect(wer(fuehrerSlot, s)).toEqual(['Anton Alt', 'Clara Cohn', 'Dora Dietz'])
  })
})

  it('der Führer wird über seine Id erkannt, nicht über seinen Namen', () => {
    /*
      Zwei Gleichnamige verschiedenen Geschlechts — bis T110 möglich, seither
      verbietet es der Index `persons_name_eindeutig`. Am Namen allein
      entschied die **Reihenfolge der Personenliste**, wer als Führer gilt:
      Steht die Schwester vorn, bekam der Bruder Schwestern als
      Gesprächspartnerinnen vorgeschlagen.

      Der Platz trägt eine `pid`, sobald ihn jemand zugeteilt hat. `gehoertZu`
      ist die Stelle, an der „gehört dieser Platz dieser Person?" entschieden
      wird — hier stand eine vierte Fassung derselben Frage.
    */
    const w = wocheMitKlasse('Anton Alt', 'Clara Cohn')
    const fuehrer = (w.mid.sections[0]!.items[0] as PartItem).names[0]!
    fuehrer.pid = BRUDER_A.id
    // Die Namensvetterin steht VOR ihm — `find` über den Namen träfe sie.
    const schwesterAlt = person('s9', 'Anton', 'Alt', true, 'schulung', 'schulungPartner')
    const s = daten([w], [schwesterAlt, ...PERSONEN])

    expect(wer(partnerSlot(false), s)).toEqual(['Anton Alt', 'Bernd Brand'])
  })

describe('Kandidatenliste allgemein', () => {
  const state = daten([wocheMitKlasse('Anton Alt', 'Clara Cohn')])

  it('filtert nach Qualifikation', () => {
    const ohne = person('x1', 'Egon', 'Ernst', false) // gar nichts qualifiziert
    const s = daten([wocheMitKlasse('Anton Alt', 'Clara Cohn')], [...PERSONEN, ohne])
    expect(namen(partnerSlot(false), s)).not.toContain('Egon Ernst')
  })

  it('auch wo die Automatik nicht wählt, steht oben, wer am wenigsten hat — nicht, wer im Alphabet vorn steht', () => {
    // Am Redner-Platz schlägt sie niemanden vor. Anton hält in der Vorwoche den
    // Vorsitz, Bernd hielt vor vier Wochen einen Vortrag, Carl vor sechs.
    const ALLE = [
      person('x4', 'Dieter', 'Dietz', false),
      person('x2', 'Bernd', 'Brand', false),
      person('x3', 'Carl', 'Cohn', false),
      person('x1', 'Anton', 'Alt', false),
    ].map((p): Person => ({ ...p, role: 'aeltester' }))
    const woche: Week = {
      range: '', book: '', start: '2026-09-07',
      mid: { date: '', end: '', sections: [], helpers: {} },
      we: {
        date: '', end: '', helpers: {},
        sections: [{ label: 'X', farbe: 'petrol', items: [{ iid: 'i81', title: 'Thema', names: [{ name: '', rolle: 'Gastredner', bereichsKey: 'vortrag' }] }] }],
      },
    }
    /** Dieselbe Woche an einem anderen Montag, der Platz besetzt. */
    const frueher = (start: string, wer: string, bereichsKey: string, rolle = 'Redner'): Week => {
      const w = { ...structuredClone(woche), start }
      ;(w.we.sections[0]!.items[0] as PartItem).names[0] = { name: wer, rolle, bereichsKey }
      return w
    }
    const redner: SlotSelection = { kind: 'part', wi: 3, tab: 'we', si: 0, ii: 0, ni: 0, priv: 'vortrag', groups: false, guest: true, label: 'Thema' }
    const state = daten(
      [frueher('2026-07-27', 'Carl Cohn', 'vortrag'), frueher('2026-08-10', 'Bernd Brand', 'vortrag'), frueher('2026-08-31', 'Anton Alt', 'vorsitzWe', 'Vorsitz'), woche],
      ALLE,
    )
    expect(namen(redner, state)).toEqual(['Dieter Dietz', 'Carl Cohn', 'Bernd Brand', 'Anton Alt'])
    expect(kandidaten(state, redner, KEINE_ABWESENHEIT, DE, (s) => s).some((c) => c.vorschlag)).toBe(false)
  })

  it('wer den Platz schon hat, steht nicht zur Wahl — ein Gleichnamiger mit eigener Id schon', () => {
    const w = wocheMitKlasse('', '')
    const partner = (w.mid.sections[0]!.items[0] as PartItem).names[1]!
    Object.assign(partner, { name: 'Bernd Brand', pid: BRUDER_B.id })
    const namensvetter = { ...BRUDER_B, id: 'b2-zwei' }
    const keys = kandidaten(daten([w], [...PERSONEN, namensvetter]), partnerSlot(false), KEINE_ABWESENHEIT, DE, (x) => x).map((c) => c.key)
    expect(keys).not.toContain(BRUDER_B.id)
    expect(keys).toContain('b2-zwei')
  })

  it('schiebt Abwesende stabil ans Ende, ohne sie zu entfernen', () => {
    const weeks = [wocheMitKlasse('Anton Alt', 'Clara Cohn')]
    weeks[0]!.start = '2026-09-07'
    const abw: Absence[] = [
      { id: 'a1', personId: BRUDER_A.id, userId: 'u', from: '2026-09-07', to: '2026-09-09', reason: '' },
    ]
    const s = daten(weeks, PERSONEN, abw)
    const set = buildAbsences(abw, weeks, ZEITEN)
    const liste = kandidaten(s, { ...partnerSlot(false), priv: null } as SlotSelection, set, DE, (x) => x)
    expect(liste.map((c) => c.name).at(-1)).toBe('Anton Alt')
    const anton = liste.find((c) => c.name === 'Anton Alt')
    expect(anton?.absent).toBe(true)
    // Mit ihrem Zeitraum — das Blatt nennt ihn („abwesend 7.–9. September").
    expect(anton?.abwesenheit?.id).toBe('a1')
  })

  it('meldet den Führer als „schon heute zugeteilt"', () => {
    const liste = kandidaten(state, partnerSlot(false), KEINE_ABWESENHEIT, DE, (x) => x)
    expect(liste.find((c) => c.name === 'Anton Alt')?.today.length).toBe(1)
    expect(liste.find((c) => c.name === 'Bernd Brand')?.today).toEqual([])
  })

  it('erkennt den Führer der Klasse ebenfalls als zugeteilt (T17)', () => {
    const liste = kandidaten(state, partnerSlot(true), KEINE_ABWESENHEIT, DE, (x) => x)
    expect(liste.find((c) => c.name === 'Clara Cohn')?.today.length).toBe(1)
  })

  it('„An diesem Tag schon" nennt mehrere Hilfsdienste alphabetisch — nicht in der Folge des Anlegens', () => {
    const w = wocheMitKlasse('', '')
    w.mid.helpers = { a: [{ name: 'Bernd Brand', pid: BRUDER_B.id }], b: [{ name: 'Bernd Brand', pid: BRUDER_B.id }] }
    const s: KandidatenDaten = {
      ...daten([w]),
      services: [
        { key: 'a', name: 'Ton / Video', count: 1, groups: false },
        { key: 'b', name: 'Mikrofone', count: 1, groups: false },
      ],
    }
    const bernd = kandidaten(s, partnerSlot(false), KEINE_ABWESENHEIT, DE, (x) => x).find((c) => c.key === BRUDER_B.id)
    expect(bernd?.today.map((z) => z.text)).toEqual(['Mikrofone', 'Ton / Video'])
  })
})

/**
 * **Ein Platz nur für Brüder** (Schülervortrag, `male` aus dem Import):
 * `isQualified` prüft bewusst kein Geschlecht — welche Bereiche eine Schwester
 * übernimmt, entscheiden die Schalter. Die Sperre ist der Platz selbst. Eine
 * Schwester mit versehentlich gesetztem Bereich stünde sonst zur Wahl, und
 * ein Tipp teilte sie zum Vortrag ein. Bis zum 31.10.2026 lief diese Regel der
 * Liste in keinem Test (den Ratgeber prüft `sonderplaetze.test.ts`).
 */
describe('Ein Platz nur für Brüder — keine Schwester, auch nicht mit dem Bereich', () => {
  const BRUDER = person('vb', 'Viktor', 'Vogt', false, 'schulungVortrag')
  const SCHWESTER = person('vs', 'Vera', 'Voss', true, 'schulungVortrag')
  const woche = (nurBrueder: boolean): Week => ({
    range: '', book: '', start: '2026-09-07',
    mid: {
      date: '', end: '', helpers: {},
      sections: [{ label: 'X', farbe: 'gold', items: [{ iid: 'i90', title: 'Demoaufgabe 4', names: [{ name: '', bereichsKey: 'schulungVortrag', ...(nurBrueder ? { male: true } : {}) }] }] }],
    },
    we: { date: '', end: '', sections: [], helpers: {} },
  })
  const vortrag: SlotSelection = { kind: 'part', wi: 0, tab: 'mid', si: 0, ii: 0, ni: 0, priv: 'schulungVortrag', groups: false, label: 'Demoaufgabe 4' }

  it('der Schülervortrag bietet nur den Bruder an', () => {
    expect(wer(vortrag, daten([woche(true)], [BRUDER, SCHWESTER]))).toEqual(['Viktor Vogt'])
  })

  it('Gegenprobe: Ohne die Marke am Platz entscheidet allein der Bereich — dann steht sie da', () => {
    expect(wer(vortrag, daten([woche(false)], [BRUDER, SCHWESTER]))).toEqual(['Vera Voss', 'Viktor Vogt'])
  })
})

/**
 * **„Am anderen Tag schon dran" zählt nur, wenn der andere Tag stattfindet.**
 * Fällt das Wochenende aus (Kongress, T30), ruhen seine Zuteilungen; sie
 * neben der Person zu nennen, hielte den Planer von jemandem ab, der frei ist.
 */
describe('Der andere Tag der Woche', () => {
  const woche = (wochenendeFaelltAus: boolean): Week => {
    const w = wocheMitKlasse('', '')
    w.we = {
      date: '', end: '', helpers: {},
      sections: [{ label: 'Y', farbe: 'petrol', items: [{ iid: 'i91', title: 'Demoaufgabe 5', names: [{ name: 'Anton Alt', pid: BRUDER_A.id, bereichsKey: 'schulung' }] }] }],
    }
    if (wochenendeFaelltAus) w.dev = { we: { cancelled: true } }
    return w
  }
  const anton = (w: Week) => kandidaten(daten([w]), partnerSlot(false), KEINE_ABWESENHEIT, DE, (s) => s).find((c) => c.key === BRUDER_A.id)!

  it('findet das Wochenende statt, steht sein Platz dort neben ihm', () => {
    const [dort, ...weitere] = anton(woche(false)).andereTage
    expect(dort?.aufgaben).toEqual([expect.objectContaining({ text: expect.stringContaining('Demoaufgabe 5') })])
    expect(dort?.datum.getDate(), 'der Sonntag dieser Woche').toBe(13)
    expect(weitere).toEqual([])
  })

  it('fällt es aus, steht dort nichts', () => {
    expect(anton(woche(true)).andereTage).toEqual([])
  })
})

/**
 * **Nach dem stillen Nachladen kann der Platz fort sein.** Scheitert ein
 * Schreibvorgang an einem Konflikt, lädt die App still nach; das Blatt bleibt
 * offen, solange seine Woche da ist (`slotSel` im Reducer). Hat ein anderer
 * Planer den Punkt oder Treffpunkt inzwischen entfernt, zeigt die Auswahl ins
 * Leere — die Liste darf daran nicht abstürzen (zuteilen lässt sich dort
 * ohnehin nichts mehr, `assignSlot`).
 */
describe('Ein Platz, den es nach dem Nachladen nicht mehr gibt', () => {
  it('ein entfernter Programmpunkt: die Qualifizierten stehen da — ohne Geschlechtsregel, denn es gibt keinen Führer mehr', () => {
    const state = daten([wocheMitKlasse('Anton Alt', 'Clara Cohn')])
    const fort: SlotSelection = { ...partnerSlot(false), ii: 5 } as SlotSelection
    expect(wer(fort, state)).toEqual(['Anton Alt', 'Bernd Brand', 'Clara Cohn', 'Dora Dietz'])
  })
})

/**
 * **Der Redner-Platz: nach Stellung, nicht nach Bereich** (Betreiber,
 * 4.10.2026).
 *
 * Den öffentlichen Vortrag am Sonntag kann jeder Älteste und Dienstamtgehilfe
 * halten. Eingeteilt wird er ohnehin von Hand — ein eigener Bereich wäre Pflege
 * ohne Nutzen, und `vortrag` meint seither nur noch den Vortrag unter „Schätze
 * aus Gottes Wort". Ob ein Platz ein Redner-Platz ist, sagt `sel.guest`
 * (`isSpeakerRole`, gesetzt in `MeetingSection`).
 */
describe('Redner-Platz: Älteste und Dienstamtgehilfen, ohne Bereich', () => {
  const ALT: Person = { ...person('a1', 'Albert', 'Ahrens', false), role: 'aeltester' }
  const DAG: Person = { ...person('d1', 'Detlef', 'Dorn', false), role: 'dienstamtgehilfe' }
  // Hat den Bereich des Platzes, ist aber Verkündiger.
  const VERK = person('v1', 'Viktor', 'Vogt', false, 'vortrag')
  const ALLE = [ALT, DAG, VERK]

  /** Ein Punkt mit dem Bereich `vortrag` — wie der Vortragsplatz aus dem Import. */
  const woche: Week = {
    range: '', book: '', start: '2026-09-07',
    mid: { date: '', end: '', sections: [], helpers: {} },
    we: {
      date: '', end: '', helpers: {},
      sections: [{ label: 'X', farbe: 'petrol', items: [{ iid: 'i80', title: 'Thema', names: [{ name: '', rolle: 'Gastredner', bereichsKey: 'vortrag' }] }] }],
    },
  }
  const platz = (guest: boolean): SlotSelection => ({
    kind: 'part', wi: 0, tab: 'we', si: 0, ii: 0, ni: 0, priv: 'vortrag', groups: false, guest, label: 'Thema',
  })

  it('am Redner-Platz stehen die Ältesten und Dienstamtgehilfen — auch ohne den Bereich', () => {
    expect(wer(platz(true), daten([woche], ALLE))).toEqual(['Albert Ahrens', 'Detlef Dorn'])
  })

  it('Gegenprobe: derselbe Bereich an einem gewöhnlichen Platz fragt weiter den Bereich', () => {
    expect(namen(platz(false), daten([woche], ALLE))).toEqual(['Viktor Vogt'])
  })
})

describe('Am Gedächtnismahl (T243)', () => {
  // Alphabetisch stünde der Verkündiger Alt vorn; Stellung und Amt drehen die Folge.
  const leute = [
    { ...BRUDER_A, role: 'verkuendiger' as const },
    { ...BRUDER_B, role: 'dienstamtgehilfe' as const },
    { ...person('b3', 'Emil', 'Ernst', false), role: 'aeltester' as const },
    SCHWESTER_C,
  ]
  const abend = mahlDienstHinzu(setAnlassTermin(setAnlass([wocheMitKlasse('', '')], 0, 'mem'), 0, { von: '2026-09-10' }), 0, 'Türordner')
  const platz = (label: string, titel: string): SlotSelection => {
    const { sections } = abend[0]!.mid
    const si = sections.findIndex((s) => s.label === label)
    const ii = sections[si]!.items.findIndex((it) => 'title' in it && it.title === titel)
    return { kind: 'part', wi: 0, tab: 'mid', si, ii, ni: 0, label: '', priv: null, groups: false }
  }
  const liste = (sel: SlotSelection) => kandidaten(daten(abend, leute), sel, KEINE_ABWESENHEIT, DE, (s) => s)

  it('die Symbole: nur Brüder, Älteste und Dienstamtgehilfen zuerst — und kein „Vorschlag"', () => {
    const l = liste(platz('GEDÄCHTNISMAHL', 'Symbole herumreichen'))
    expect(l.map((c) => c.name)).toEqual(['Bernd Brand', 'Emil Ernst', 'Anton Alt'])
    expect(l.some((c) => c.vorschlag)).toBe(false)
  })

  it('ein Dienst des Abends steht allen offen — wer an dem Tag schon dran ist, steht unten', () => {
    const sel = platz('HILFSDIENSTE', 'Türordner')
    expect(liste(sel).map((c) => c.name).sort()).toEqual(['Anton Alt', 'Bernd Brand', 'Clara Cohn', 'Emil Ernst'])
    const mitSymbolen = structuredClone(abend)
    const symbole = platz('GEDÄCHTNISMAHL', 'Symbole herumreichen')
    if (symbole.kind !== 'part') throw new Error('kein Programmpunkt')
    ;(mitSymbolen[0]!.mid.sections[symbole.si]!.items[symbole.ii] as PartItem).names[0] = { name: 'Anton Alt', pid: BRUDER_A.id }
    expect(namen(sel, daten(mitSymbolen, leute)).at(-1)).toBe('Anton Alt')
  })
})

/*
  **Einschränkungen in der Liste**: Wen „Automatisch" überginge, steht unter
  allen, die sie nähme — aber über den Abwesenden, denn wählen lässt er sich.
  Warum, sagt die Zeile; ist jemand abwesend oder an dem Tag schon dran, zählt
  das, denn dann käme er auch ohne die Einschränkung nicht in Frage.
*/
describe('Wer eingeschränkt ist', () => {
  // Montag, 7.9.2026: KW 37.
  const [ANTON, BERND, CARL, DIRK] = [
    person('m1', 'Anton', 'Alt', false, 'svc:mik'),
    person('m2', 'Bernd', 'Brand', false, 'svc:mik'),
    person('m3', 'Carl', 'Cohn', false, 'svc:mik'),
    person('m4', 'Dirk', 'Dietz', false, 'svc:mik'),
  ] as const
  const MIK: SlotSelection = { kind: 'helper', wi: 0, tab: 'mid', svc: 'mik', pos: 0, label: '', priv: 'svc:mik', groups: false }
  const woche = (mik: { name: string; pid?: string }[] = []): Week => ({
    range: '', book: '', start: '2026-09-07',
    mid: { date: '', end: '', sections: [], helpers: { mik } },
    we: { date: '', end: '', sections: [], helpers: {} },
  })
  const liste = (w: Week, einschraenkungen: KandidatenDaten['einschraenkungen'], absences: Absence[] = [], sel = MIK) => {
    const d = { ...daten([w], [ANTON, BERND, CARL, DIRK], absences), einschraenkungen }
    return kandidaten(d, sel, buildAbsences(absences, [w], ZEITEN), DE, (s) => s)
  }

  /** Wer in der KW 37 nicht kann: alle zwei Wochen, erst ab der nächsten. */
  const NICHT_JETZT = { alle: 2, ab: '2026-09-14' }

  it('steht unter den Verfügbaren und über den Abwesenden — mit dem Grund', () => {
    const c = liste(woche(), { wann: { m1: { wochen: NICHT_JETZT } }, nichtZusammen: [] }, [
      { id: 'a', personId: 'm2', userId: null, from: '2026-09-07', to: '2026-09-09', reason: '' },
    ])
    expect(c.map((k) => k.name).slice(-2)).toEqual(['Anton Alt', 'Bernd Brand'])
    expect(c.find((k) => k.key === 'm1')).toMatchObject({ absent: false, vorschlag: false, hindernisse: [{ art: 'wochen', wochen: NICHT_JETZT }] })
    // Der Vorschlag ist nicht der Eingeschränkte.
    expect(c[0]).toMatchObject({ vorschlag: true, hindernisse: [] })
    expect(c[0]!.key).not.toBe('m1')
  })

  it('auch der andere Tag und eine getrennte Person sind Gründe — bei ihr steht, was sie hier schon hat', () => {
    const c = liste(woche([{ name: '' }, { name: 'Dirk Dietz', pid: 'm4' }]), { wann: { m1: { tab: 'we' } }, nichtZusammen: [['m3', 'm4']] })
    expect(c.find((k) => k.key === 'm1')?.hindernisse).toEqual([{ art: 'tag', tab: 'we' }])
    expect(c.find((k) => k.key === 'm3')?.hindernisse).toMatchObject([{ art: 'nichtZusammen', personId: 'm4', aufgaben: [{ text: 'Mikrofone' }] }])
    // Dirk ist an dem Abend schon dran: Er steht über den Eingeschränkten.
    expect(c.slice(0, 2).map((k) => k.key)).toEqual(['m2', 'm4'])
    expect(c.slice(2).map((k) => k.key).sort()).toEqual(['m1', 'm3'])
  })

  it('auch unter den Eingeschränkten, den schon Eingeteilten und den Abwesenden steht oben, wer weniger hat', () => {
    // Je Stufe zwei, und der im Alphabet Vordere hatte in der Vorwoche schon die Mikrofone.
    const leute = ['Anton', 'Bernd', 'Carl', 'Dirk', 'Egon', 'Fritz'].map((fn, i) => person(`n${i}`, fn, 'Probe', false, 'svc:mik', 'svc:ton'))
    const [ANTON2, , CARL2, , EGON2] = leute
    const jetzt = woche()
    jetzt.mid.helpers = { mik: [], ton: [{ name: 'Carl Probe', pid: 'n2' }, { name: 'Dirk Probe', pid: 'n3' }] }
    const vorher = { ...woche(), start: '2026-08-31' }
    vorher.mid.helpers = { mik: [ANTON2, CARL2, EGON2].map((p) => ({ name: `${p!.fn} Probe`, pid: p!.id })) }
    const absences: Absence[] = ['n4', 'n5'].map((personId) => ({ id: personId, personId, userId: null, from: '2026-09-07', to: '2026-09-09', reason: '' }))
    const dienste: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 3, groups: false }, { key: 'ton', name: 'Ton / Video', count: 2, groups: false }]
    const weeks = [vorher, jetzt]
    const d = {
      ...daten(weeks, leute, absences),
      services: dienste,
      einschraenkungen: { wann: { n0: { tab: 'we' as const }, n1: { tab: 'we' as const } }, nichtZusammen: [] },
    }
    const reihenfolge = kandidaten(d, { ...MIK, wi: 1 } as SlotSelection, buildAbsences(absences, weeks, ZEITEN), DE, (s) => s).map((c) => c.name)
    expect(reihenfolge).toEqual(['Dirk Probe', 'Carl Probe', 'Bernd Probe', 'Anton Probe', 'Fritz Probe', 'Egon Probe'])
  })

  it('wer auf dem Platz steht, trennt niemanden davon — er würde abgelöst', () => {
    const c = liste(woche([{ name: 'Dirk Dietz', pid: 'm4' }]), { wann: {}, nichtZusammen: [['m3', 'm4']] })
    expect(c.find((k) => k.key === 'm3')?.hindernisse).toEqual([])
  })

  it('am Treffpunkt zählt nur die Woche, und er steht über den Abwesenden', () => {
    const leiter = [ANTON, BERND, CARL].map((p) => ({ ...p, priv: priv('treffpunkt') }))
    const absences: Absence[] = [{ id: 'a', personId: 'm2', userId: null, from: '2026-09-07', to: '2026-09-13', reason: '' }]
    const d: KandidatenDaten = {
      ...daten([woche()], leiter, absences),
      fsWeeks: [[{ id: 't1', grp: null, wd: 6, time: '09:30', place: 'Saal', leader: '' } as FsInstance]],
      einschraenkungen: { wann: { m1: { wochen: NICHT_JETZT, tab: 'mid' } }, nichtZusammen: [['m1', 'm3']] },
    }
    const c = kandidaten(d, { kind: 'fs', wi: 0, instId: 't1', label: '', priv: 'treffpunkt', groups: false }, buildAbsences(absences, d.weeks, ZEITEN), DE, (s) => s)
    expect(c.map((k) => [k.key, k.hindernisse])).toEqual([['m3', []], ['m1', [{ art: 'wochen', wochen: NICHT_JETZT }]], ['m2', []]])
  })
})

/*
  **Wer nach fester Regel auf einen Platz kommt**, steht dort zur Wahl, auch ohne
  den Aufgabenbereich: der feste Studienleiter, und der Vorsitzende an allem, was
  ihm folgt. „Automatisch" setzt beide dorthin. Fehlten sie im Blatt, gäbe es
  dort keinen Vorschlag — und blieb der Platz wegen einer Einschränkung offen,
  hieß es danach „Dafür kommt niemand infrage".
*/
describe('Wer nach fester Regel auf den Platz kommt', () => {
  const bruder = (id: string, fn: string, ...bereiche: string[]): Person => ({ ...person(id, fn, 'Probe', false), priv: priv(...bereiche), role: 'aeltester' })
  const LARS = { ...bruder('b-lars', 'Lars'), priv: { ...priv(), wtLeiter: true } }
  const CARL = bruder('b-carl', 'Carl', 'vorsitzWe', 'vorsitzMid')
  const PAUL = bruder('b-paul', 'Paul', 'gebet', 'studium', 'leser')
  /** Wer an diesem Sonntag nicht kann: alle zwei Wochen, erst ab der nächsten. */
  const NICHT_JETZT = { alle: 2, ab: '2026-09-14' }
  /** Sonntag der KW 37: Vorsitz und Anfangsgebet, Wachtturm-Studium mit Leiter und Leser. */
  const sonntag = (besetzt: { vorsitz?: Person; gebet?: Person; leser?: Person } = {}): Week => {
    const an = (p: Person | undefined) => (p ? { name: `${p.fn} ${p.ln}`, pid: p.id } : { name: '' })
    const punkt = (iid: string, names: PartItem['names']): PartItem => ({ iid, title: iid, names })
    return {
      range: '', book: '', start: '2026-09-07',
      mid: { date: '', end: '', sections: [], helpers: {} },
      we: {
        date: '', end: '', helpers: {},
        sections: [
          { label: 'ERÖFFNUNG', kind: 'eroeffnung', farbe: 'neutral', items: [punkt('i-auf', [{ ...an(besetzt.vorsitz), rolle: 'Vorsitz', bereichsKey: 'vorsitzWe' }, { ...an(besetzt.gebet), rolle: 'Gebet', bereichsKey: 'gebet' }])] },
          { label: 'WACHTTURM-STUDIUM', kind: 'wtStudium', farbe: 'wein', items: [punkt('i-wt', [{ name: '', rolle: 'Leiter', bereichsKey: 'studium' }, { ...an(besetzt.leser), rolle: 'Leser', bereichsKey: 'leser' }])] },
        ],
      },
    }
  }
  const platz = (si: number, ni: number, p: string): SlotSelection => ({ kind: 'part', wi: 0, tab: 'we', si, ii: 0, ni, label: '', priv: p, groups: false })
  const [VORSITZ, GEBET, LEITER, LESER] = [platz(0, 0, 'vorsitzWe'), platz(0, 1, 'gebet'), platz(1, 0, 'studium'), platz(1, 1, 'leser')]
  const liste = (sel: SlotSelection, w: Week, einschraenkungen: KandidatenDaten['einschraenkungen'] = KEINE_EINSCHRAENKUNGEN, absences: Absence[] = []) =>
    kandidaten({ ...daten([w], [LARS, CARL, PAUL], absences), einschraenkungen }, sel, buildAbsences(absences, [w], ZEITEN), DE, (s) => s)

  it('der feste Studienleiter ohne „Studium leiten" ist an seinem Platz der Vorschlag — an keinem anderen steht er', () => {
    expect(liste(LEITER, sonntag()).map((k) => [k.name, k.vorschlag])).toEqual([['Lars Probe', true], ['Paul Probe', false]])
    expect(liste(LESER, sonntag()).map((k) => k.name)).not.toContain('Lars Probe')
  })

  it('ist er eingeschränkt, steht er mit seinem Grund da, statt zu fehlen', () => {
    const c = liste(LEITER, sonntag(), { wann: { 'b-lars': { wochen: NICHT_JETZT } }, nichtZusammen: [] })
    expect(c.map((k) => [k.name, k.vorschlag, k.hindernisse.length])).toEqual([['Paul Probe', true, 0], ['Lars Probe', false, 1]])
  })

  it('der Vorsitzende ist am Anfangsgebet und beim Lesen der Vorschlag — auch ohne diese Bereiche, und keins davon zählt ihm als Doppel', () => {
    const w = sonntag({ vorsitz: CARL, leser: CARL })
    expect(liste(GEBET, w)[0]).toMatchObject({ name: 'Carl Probe', vorschlag: true, today: [] })
    expect(liste(LESER, sonntag({ vorsitz: CARL, gebet: CARL }))[0]).toMatchObject({ name: 'Carl Probe', vorschlag: true, today: [] })
    // Wer nur betet, ist nicht der Vorsitzende: Beim Lesen wäre es sein zweiter Platz.
    expect(liste(LESER, sonntag({ gebet: PAUL })).find((k) => k.key === 'b-paul')?.today).toHaveLength(1)
  })

  it('die Zeile sagt, warum er oben steht, auch mit mehr Aufgaben als alle anderen', () => {
    expect(liste(LEITER, sonntag())[0]).toMatchObject({ name: 'Lars Probe', einordnung: DE.privWtLeiter })
    expect(liste(GEBET, sonntag({ vorsitz: CARL }))[0]).toMatchObject({ name: 'Carl Probe', einordnung: 'Vorsitz' })
    // Gegenprobe: Am Platz ohne feste Regel steht nichts.
    expect(liste(VORSITZ, sonntag()).map((k) => k.einordnung)).toEqual([undefined])
  })

  it('nach dem festen Leiter kommt sein Vertreter — ihn nähme die Automatik als Nächsten', () => {
    // Der Vertreter hatte in der Vorwoche schon das Studium, Paul noch nichts.
    const VERTRETER = { ...bruder('b-vera', 'Veit', 'studium'), priv: { ...priv('studium'), wtVertreter: true } }
    const vorwoche = { ...sonntag(), start: '2026-08-31' }
    const leiterDort = (vorwoche.we.sections[1]!.items[0] as PartItem).names[0]!
    Object.assign(leiterDort, { name: 'Veit Probe', pid: VERTRETER.id })
    const personen = [PAUL, VERTRETER, LARS]
    const s = daten([vorwoche, sonntag()], personen)
    const l = kandidaten(s, { ...LEITER, wi: 1 } as SlotSelection, KEINE_ABWESENHEIT, DE, (x) => x)
    expect(l.map((k) => [k.name, k.einordnung])).toEqual([['Lars Probe', DE.privWtLeiter], ['Veit Probe', DE.privWtVertreter], ['Paul Probe', undefined]])
    // Gegenprobe am Ergebnis der Automatik: Ohne Lars nimmt sie Veit, nicht Paul.
    const ohneLars = autoAssignMeeting([vorwoche, sonntag()], 1, 'we', [PAUL, VERTRETER], []).weeks[1]!
    expect((ohneLars.we.sections[1]!.items[0] as PartItem).names[0]).toMatchObject({ pid: VERTRETER.id })
  })

  it('hat der Planer einen Eingeschränkten zum Vorsitzenden gemacht, hält ihn dort nichts mehr auf — er ist schon da', () => {
    const c = liste(GEBET, sonntag({ vorsitz: CARL }), { wann: { 'b-carl': { wochen: NICHT_JETZT } }, nichtZusammen: [] })
    expect(c[0]).toMatchObject({ name: 'Carl Probe', vorschlag: true, hindernisse: [] })
  })

  it('ist der Vorsitzende inzwischen abwesend, schlägt ihn das Blatt für nichts mehr vor', () => {
    const weg: Absence[] = [{ id: 'a', personId: 'b-carl', userId: null, from: '2026-09-12', to: '2026-09-14', reason: '' }]
    expect(liste(GEBET, sonntag({ vorsitz: CARL }), KEINE_EINSCHRAENKUNGEN, weg).filter((k) => k.vorschlag)).toEqual([])
  })

  it('„nicht zusammen mit" sagt auch am Vorsitz und am Gebet, was der andere hat', () => {
    const getrennt = { wann: {}, nichtZusammen: [['b-carl', 'b-paul']] as const }
    const grund = (sel: SlotSelection, w: Week, wer: string) => liste(sel, w, getrennt).find((k) => k.key === wer)?.hindernisse
    expect(grund(GEBET, sonntag({ vorsitz: CARL }), 'b-paul')).toEqual([{ art: 'nichtZusammen', personId: 'b-carl', aufgaben: [{ text: 'Vorsitz', lang: 'u' }] }])
    expect(grund(VORSITZ, sonntag({ gebet: PAUL }), 'b-carl')).toEqual([{ art: 'nichtZusammen', personId: 'b-paul', aufgaben: [{ text: 'Gebet', lang: 'u' }] }])
  })
})

describe('Rollen-Beschriftung der Kandidaten', () => {
  /**
   * Die Rolle kommt aus dem UI-Wörterbuch (`ROLE_KEY` → Dict), nicht mehr aus
   * dem Fragment-Übersetzer. Der Unterschied ist nicht kosmetisch: FRAG fällt
   * bei einer Lücke stumm auf Deutsch zurück und wird von keiner
   * Vollständigkeitsprüfung erfasst — der Rollen-Chip im Personen-Detail stand
   * dann in der Fremdsprache und die Zeile darunter auf Deutsch, für dieselbe
   * Person auf demselben Bildschirm.
   *
   * Die weibliche Form ist zugleich gestrichen (Betreiber-Entscheid
   * 15.8.2026): Sie hing als deutsches `+ "in"` im Code und war damit in den
   * übrigen 33 Sprachen ohnehin nie richtig.
   */
  const AELTESTER: Person = { ...BRUDER_A, id: 'b9', fn: 'Ernst', ln: 'Egger', role: 'aeltester' }

  // Leerer Führerplatz: dann entfällt die Geschlechtsregel des Partner-Slots
  // und beide stehen zur Wahl (siehe geschlechtsPruefung).
  const rollen = (personen: Person[]) =>
    kandidaten(daten([wocheMitKlasse('', '')], personen), partnerSlot(false), KEINE_ABWESENHEIT, DE, (s) => s)
      .map((c) => [c.name, c.sub.split(' · ')[0]])

  it('nimmt das Wörterbuch-Label der Rolle', () => {
    expect(rollen([SCHWESTER_C, AELTESTER])).toEqual([
      ['Clara Cohn', DE.rolleVerk],
      ['Ernst Egger', DE.rolleAeltester],
    ])
  })

  it('Schwestern tragen keine weibliche Form mehr', () => {
    expect(rollen([SCHWESTER_C])).toEqual([['Clara Cohn', 'Verkündiger']])
  })
})

/*
 * Der Treffpunkt-Zweig derselben Funktion. Er war der einzige der drei, den
 * kein Test je aufrief — aufgefallen beim Lesen der Abdeckung (T67), nicht
 * beim Benutzen: Er tut ja etwas, nur eben ungeprüft. Und er hat eigene
 * Regeln, die den beiden anderen gerade nicht gleichen — „schon heute" meint
 * hier den Wochentag DIESES Treffpunkts, und die Abwesenheit wird an seinem
 * Datum gemessen, nicht an der Zusammenkunft.
 */
describe('Treffpunkt-Leiter: eigene Liste, eigene Regeln', () => {
  const LEITER_E = person('l1', 'Emil', 'Ernst', false, 'treffpunkt')
  const LEITER_F = person('l2', 'Frida', 'Falk', true, 'treffpunkt')
  const OHNE = person('l3', 'Gustav', 'Gross', false, 'schulung')

  /** Zwei Treffpunkte am Montag, einer am Mittwoch. */
  const TREFFPUNKTE: FsInstance[] = [
    { id: 'a', ruleId: null, grp: null, wd: 1, time: '09:00', place: 'Saal', leader: '' },
    { id: 'b', ruleId: null, grp: null, wd: 1, time: '14:00', place: 'Park', leader: '' },
    { id: 'c', ruleId: null, grp: null, wd: 3, time: '09:00', place: 'Halle', leader: '' },
  ]

  /** Eine Woche ohne Programm — nur ihr Montag zählt, daran hängt der Tag des Treffpunkts. */
  const leer = (start: string) =>
    ({
      range: '', start, book: '',
      mid: { date: '', end: '', sections: [], helpers: {} },
      we: { date: '', end: '', sections: [], helpers: {} },
    }) as unknown as Week

  /** Die Treffpunkte liegen in der Woche ab Montag, 7.9.2026. */
  function fsDaten(instanzen = TREFFPUNKTE, absences: Absence[] = []): KandidatenDaten {
    return { ...daten([leer('2026-09-07')], [LEITER_E, LEITER_F, OHNE], absences), fsWeeks: [instanzen] }
  }

  const fsSlot = (instId: string): SlotSelection => ({
    kind: 'fs', wi: 0, instId, label: 'Treffpunkt', priv: 'treffpunkt', groups: false,
  })

  const liste = (instId: string, state: KandidatenDaten) =>
    kandidaten(state, fsSlot(instId), KEINE_ABWESENHEIT, DE, (s) => s)

  it('nur treffpunkt-Qualifizierte', () => {
    expect(liste('a', fsDaten()).map((c) => c.name).sort()).toEqual(['Emil Ernst', 'Frida Falk'])
  })

  it('oben der Vorschlag, den „Automatisch" nähme, darunter wer öfter geleitet hat — mit der Zahl und wann zuletzt', () => {
    const LEITER_H = person('l4', 'Hans', 'Horn', false, 'treffpunkt')
    const leitet = (id: string, leader: string, lpid: string) => ({ ...TREFFPUNKTE[0]!, id, leader, lpid })
    const s: KandidatenDaten = {
      ...daten([leer('2026-08-24'), leer('2026-08-31'), leer('2026-09-07'), leer('2026-09-28')], [LEITER_E, LEITER_F, LEITER_H, OHNE]),
      fsWeeks: [
        [leitet('v1', 'Emil Ernst', 'l1'), { ...leitet('v2', 'Hans Horn', 'l4'), wd: 3 }],
        [leitet('v3', 'Emil Ernst', 'l1')],
        TREFFPUNKTE,
        [leitet('v4', 'Hans Horn', 'l4')],
      ],
    }
    const l = kandidaten(s, { ...fsSlot('a'), wi: 2 } as SlotSelection, KEINE_ABWESENHEIT, DE, (x) => x)
    expect(l.map((c) => [c.name, c.vorschlag, c.leitungen, c.zuletzt, c.wieder])).toEqual([
      ['Frida Falk', true, 0, undefined, undefined],
      // Hans leitet auch in drei Wochen wieder. Das steht nur da, wenn es näher
      // liegt als das letzte Mal: Erst dann entscheidet es.
      ['Hans Horn', false, 1, 2, undefined],
      ['Emil Ernst', false, 2, 1, undefined],
    ])
    s.fsWeeks[3] = []
    s.weeks[3] = leer('2026-09-14')
    s.fsWeeks[3] = [leitet('v4', 'Hans Horn', 'l4')]
    expect(kandidaten(s, { ...fsSlot('a'), wi: 2 } as SlotSelection, KEINE_ABWESENHEIT, DE, (x) => x)[1]).toMatchObject({ name: 'Hans Horn', zuletzt: 2, wieder: 1 })
  })

  it('am Gruppentreffpunkt geht die eigene Gruppe vor — die Zeile nennt sie', () => {
    const gruppe = (id: string, name: string) => ({ id, name, overseerId: null, assistantId: null })
    const s: KandidatenDaten = {
      ...fsDaten([{ ...TREFFPUNKTE[0]!, grp: 'g2' }]),
      groups: [gruppe('g1', 'Gruppe 1'), gruppe('g2', 'Gruppe 2')],
      persons: [{ ...LEITER_E, grp: 'g1' }, { ...LEITER_F, grp: 'g2' }],
    }
    expect(liste('a', s).map((c) => [c.name, c.einordnung])).toEqual([['Frida Falk', 'Gruppe 2'], ['Emil Ernst', 'Gruppe 1']])
    // Gegenprobe: Am Treffpunkt der Versammlung zählt die Gruppe nicht und steht nicht da.
    const alle = liste('a', { ...s, fsWeeks: [TREFFPUNKTE] })
    expect(alle.map((c) => c.einordnung)).toEqual([undefined, undefined])
  })

  it('„schon heute" nennt den anderen Treffpunkt desselben Wochentags', () => {
    const belegt = TREFFPUNKTE.map((i) => (i.id === 'b' ? { ...i, leader: 'Emil Ernst' } : i))
    const l = liste('a', fsDaten(belegt))
    // Wer an dem Tag schon leitet, steht unter denen, die frei sind.
    expect(l.map((c) => c.name)).toEqual(['Frida Falk', 'Emil Ernst'])
    expect(l[1]!.today.map((h) => h.text)).toEqual([`14:00 · ${DE.fsVers}`])
  })

  it('„schon heute" in Persisch: die Uhrzeit in den Ziffern der Sprache, wie im Kopf des Blatts', () => {
    const belegt = TREFFPUNKTE.map((i) => (i.id === 'b' ? { ...i, leader: 'Emil Ernst' } : i))
    const emil = liste('a', { ...fsDaten(belegt), lang: 'fa' }).find((c) => c.key === 'l1')
    expect(emil?.today.map((h) => h.text)).toEqual([`${ziffernDerSprache('14:00', 'fa')} · ${DE.fsVers}`])
  })

  it('ein Treffpunkt an einem ANDEREN Wochentag zählt nicht dazu', () => {
    // Wer am Mittwoch leitet, ist am Montag frei — sonst sperrte eine Leitung
    // die ganze Woche.
    // Er steht aber hinter denen, die noch gar nicht leiten, und die Zeile sagt warum.
    const belegt = TREFFPUNKTE.map((i) => (i.id === 'c' ? { ...i, leader: 'Emil Ernst' } : i))
    const l = liste('a', fsDaten(belegt))
    expect(l.map((c) => c.name)).toEqual(['Frida Falk', 'Emil Ernst'])
    expect(l[1]!.today).toEqual([])
    expect(l[1]!.andereTage.map((a) => [a.datum.getDate(), a.aufgaben[0]?.text])).toEqual([[9, `09:00 · ${DE.fsVers}`]])
  })

  it('wer den Treffpunkt schon leitet, steht nicht zur Wahl', () => {
    const belegt = TREFFPUNKTE.map((i) => (i.id === 'a' ? { ...i, leader: 'Emil Ernst' } : i))
    expect(liste('a', fsDaten(belegt)).map((c) => c.name)).toEqual(['Frida Falk'])
    // Gegenprobe: Steht der Name als Freitext da, ist es jemand anderes.
    const gast = TREFFPUNKTE.map((i) => (i.id === 'a' ? { ...i, leader: 'Emil Ernst', lext: true } : i))
    expect(liste('a', fsDaten(gast)).map((c) => c.key)).toContain('l1')
  })

  it('abwesend am Tag DIESES Treffpunkts, nicht irgendwann in der Woche', () => {
    // Die Woche beginnt Montag, 7.9.2026; der Mittwochs-Treffpunkt liegt am 9.9.
    const nurMittwoch: Absence[] = [
      { id: 'u', personId: 'l1', userId: '', from: '2026-09-09', to: '2026-09-09', reason: '' },
    ]
    const state = fsDaten(TREFFPUNKTE, nurMittwoch)
    expect(liste('a', state).find((c) => c.key === 'l1')?.absent, 'Montag').toBe(false)
    const mittwoch = liste('c', state).find((c) => c.key === 'l1')
    expect(mittwoch?.absent, 'Mittwoch').toBe(true)
    expect(mittwoch?.abwesenheit?.id).toBe('u')
  })

  it('bei einer Lücke im Bestand zählt der Tag DIESER Woche, nicht der aus der Position', () => {
    /*
     * **Zwei Antworten auf dieselbe Frage.** „Ist die Person am Tag dieses
     * Treffpunkts abwesend?" beantwortete das Konfliktbanner über den Montag
     * der Woche (`fsWeekConflicts`), das Kandidatenblatt aber über „Montag der
     * Woche 0 plus wi Wochen". Ohne Lücke im Bestand ist das dasselbe — fehlt
     * eine Woche, liegen beide sieben Tage auseinander, und der Planer sah im
     * Banner eine Abwesenheit, die die Liste daneben nicht kannte.
     *
     * Hier steht in Position 1 der 21.9. (der 14. fehlt). Der Montags-
     * Treffpunkt liegt also am 21., nicht am 14.
     */
    const state: KandidatenDaten = {
      ...daten([], [LEITER_E, LEITER_F, OHNE]),
      weeks: [leer('2026-09-07'), leer('2026-09-21')],
      fsWeeks: [[], TREFFPUNKTE],
      absences: [
        { id: 'u', personId: 'l1', userId: '', from: '2026-09-21', to: '2026-09-21', reason: '' },
      ],
    }
    const sel: SlotSelection = {
      kind: 'fs', wi: 1, instId: 'a', label: 'Treffpunkt', priv: 'treffpunkt', groups: false,
    }
    const emil = kandidaten(state, sel, KEINE_ABWESENHEIT, DE, (s) => s).find((c) => c.key === 'l1')
    expect(emil?.absent, 'Montag der Woche 1 ist der 21.9.').toBe(true)
  })

  it('ein Freitext-Leiter macht seinen Namensvetter nicht „schon heute" dran', () => {
    // Wer als Freitext dasteht, ist nicht diese Person — er heißt nur so
    // (`fsLeiterZuteilung`).
    const gast = TREFFPUNKTE.map((i) => (i.id === 'b' ? { ...i, leader: 'Emil Ernst', lext: true } : i))
    expect(liste('a', fsDaten(gast)).find((c) => c.key === 'l1')?.today).toEqual([])
  })

  it('über die Id: Ein Gleichnamiger leitet nicht, was der andere leitet', () => {
    // Trägt der Treffpunkt die Id des Leiters, entscheidet sie (`gehoertZu`);
    // am Namen allein galt sein Namensvetter als „schon heute dran".
    const fremd = TREFFPUNKTE.map((i) => (i.id === 'b' ? { ...i, leader: 'Emil Ernst', lpid: 'l-anderer' } : i))
    expect(liste('a', fsDaten(fremd)).find((c) => c.key === 'l1')?.today).toEqual([])
    // Gegenprobe: mit seiner eigenen Id ist er dran — auch wenn der Name anders geschrieben steht.
    const eigen = TREFFPUNKTE.map((i) => (i.id === 'b' ? { ...i, leader: 'E. Ernst', lpid: 'l1' } : i))
    expect(liste('a', fsDaten(eigen)).find((c) => c.key === 'l1')?.today.map((h) => h.text)).toEqual([`14:00 · ${DE.fsVers}`])
  })

  it('ohne die Punkte der Zusammenkünfte — Treffpunkte zählt die Automatik anders', () => {
    // Die Punkte zeigen die Zusammenkunfts-Last (`lastJeZusammenkunft`);
    // Treffpunkte zählen ausdrücklich nicht hinein (`fsLast`). Punkte
    // daneben behaupteten hier etwas, das die Wahl nicht trägt.
    const emil = liste('a', fsDaten()).find((c) => c.key === 'l1')
    expect(emil?.lastJeZusammenkunft).toBeUndefined()
    expect(emil?.leitungen).toBe(0)
    expect(emil?.sub).toBe(DE.rolleVerk)
  })

  it('Abwesende bleiben in der Liste, rutschen aber ans Ende', () => {
    const emilWeg: Absence[] = [
      { id: 'u', personId: 'l1', userId: '', from: '2026-09-07', to: '2026-09-07', reason: '' },
    ]
    expect(liste('a', fsDaten(TREFFPUNKTE, emilWeg)).map((c) => c.name)).toEqual([
      'Frida Falk',
      'Emil Ernst',
    ])
  })

  it('ist der Treffpunkt nach dem stillen Nachladen fort, stürzt die Liste nicht ab — ohne seinen Tag gibt es kein „abwesend" und kein „schon heute"', () => {
    // Gegenprobe ist der Fall darüber: Mit Treffpunkt rutscht Emil ans Ende.
    const belegt = TREFFPUNKTE.map((i) => (i.id === 'b' ? { ...i, leader: 'Emil Ernst' } : i))
    const emilWeg: Absence[] = [{ id: 'u', personId: 'l1', userId: '', from: '2026-09-07', to: '2026-09-07', reason: '' }]
    expect(liste('fort', fsDaten(belegt, emilWeg)).map((c) => [c.name, c.absent, c.today])).toEqual([
      ['Emil Ernst', false, []],
      ['Frida Falk', false, []],
    ])
  })
})

describe('Gruppen-Slots liefern Gruppen statt Personen', () => {
  it('Reinigung o. Ä.', () => {
    const state: KandidatenDaten = {
      ...daten([wocheMitKlasse('Anton Alt', 'Clara Cohn')]),
      services: [{ key: 'rein', name: 'Reinigung', count: 1, groups: true }],
      groups: [{ id: 'g1', name: 'Gruppe 1', overseerId: BRUDER_A.id, assistantId: null }],
    }
    const sel: SlotSelection = {
      kind: 'helper',
      wi: 0,
      tab: 'mid',
      svc: 'rein',
      pos: 0,
      priv: null,
      groups: true,
      label: 'Reinigung',
    }
    const liste = kandidaten(state, sel, KEINE_ABWESENHEIT, DE, (x) => x)
    expect(liste.map((c) => c.assignName)).toEqual(['Gruppe 1'])
    // Die Zeile nennt den Aufseher und die Größe der Gruppe; Punkte gibt es
    // nicht — die Reinigung rotiert.
    expect(liste[0]!.sub).toBe(zahlBinden(`Anton Alt · ${DE.mitgliederN.replace('{n}', '0')}`))
    expect(liste[0]!.lastJeZusammenkunft).toBeUndefined()
  })

  it('ohne angelegte Gruppen bleibt die Liste leer — das Sheet zeigt dafür einen Hinweis', () => {
    // Die Auto-Zuteilung trägt in diesem Fall trotzdem „Gruppe 1…3" ein
    // (feste Dreizahl in planung/waehler.ts). Dass hier nichts zur Auswahl steht, ist
    // der Anlass für den Hinweis im Zuteilungs-Sheet: sonst sieht der Planer
    // eine Zuteilung, die er nicht ändern kann, und keinen Grund dafür.
    const state: KandidatenDaten = {
      ...daten([wocheMitKlasse('Anton Alt', 'Clara Cohn')]),
      groups: [],
    }
    const sel: SlotSelection = {
      kind: 'helper', wi: 0, tab: 'mid', svc: 'rein', pos: 0,
      priv: null, groups: true, label: 'Reinigung',
    }
    expect(kandidaten(state, sel, KEINE_ABWESENHEIT, DE, (x) => x)).toEqual([])
  })

  it('eine aus der Reinigung genommene Gruppe steht nicht zur Wahl — wie eine Person ohne den Bereich', () => {
    // Der Admin hat Gruppe 2 im Blatt der Reinigung abgeschaltet (18.10.2026).
    // „Automatisch" überspringt sie; böte das Blatt sie an, teilte man sie von
    // Hand eben doch ein.
    const gruppe = (n: number, ohneReinigung?: boolean) => ({
      id: `g${n}`, name: `Gruppe ${n}`, overseerId: null, assistantId: null, ohneReinigung,
    })
    const state: KandidatenDaten = {
      ...daten([wocheMitKlasse('Anton Alt', 'Clara Cohn')]),
      services: [{ key: 'rein', name: 'Reinigung', count: 1, groups: true }],
      groups: [gruppe(1), gruppe(2, true), gruppe(3)],
    }
    const sel: SlotSelection = {
      kind: 'helper', wi: 0, tab: 'mid', svc: 'rein', pos: 0,
      priv: null, groups: true, label: 'Reinigung',
    }
    const keys = (s: KandidatenDaten) => kandidaten(s, sel, KEINE_ABWESENHEIT, DE, (x) => x).map((c) => c.key).sort()
    expect(keys(state)).toEqual(['g1', 'g3'])
    // Wieder hineingenommen steht sie wieder da.
    expect(keys({ ...state, groups: [gruppe(1), gruppe(2, false), gruppe(3)] })).toEqual(['g1', 'g2', 'g3'])
  })

  it('oben steht als Vorschlag die Gruppe, die „Automatisch" einteilt, darunter die nächsten der Reihe — ohne die, die den Platz hat', () => {
    const gruppen = [1, 2, 3].map((n) => ({ id: `g${n}`, name: `Gruppe ${n}`, overseerId: null, assistantId: null }))
    const rein: Service = { key: 'rein', name: 'Reinigung', count: 1, groups: true }
    const sel: SlotSelection = { kind: 'helper', wi: 0, tab: 'mid', svc: 'rein', pos: 0, priv: null, groups: true, label: 'Reinigung' }
    for (const start of ['2026-09-07', '2026-09-14', '2026-09-21']) {
      const week = { ...wocheMitKlasse('', ''), start }
      const state: KandidatenDaten = { ...daten([week]), services: [rein], groups: gruppen }
      const automatisch = autoAssignMeeting([week], 0, 'mid', [], [rein], gruppen).weeks
      const name = automatisch[0]!.mid.helpers.rein![0]!.name
      const l = kandidaten(state, sel, KEINE_ABWESENHEIT, DE, (x) => x)
      expect(l.map((c) => c.vorschlag), start).toEqual([true, false, false])
      expect(l[0]!.name, start).toBe(name)
      // Danach die Reihe entlang: Auf Gruppe 3 folgt Gruppe 1.
      expect(l[1]!.name, start).toBe(`Gruppe ${(Number(name.at(-1)) % 3) + 1}`)
      // Hat sie den Platz, bleiben die anderen — vorgeschlagen wird dann niemand.
      const besetzt = kandidaten({ ...state, weeks: automatisch }, sel, KEINE_ABWESENHEIT, DE, (x) => x)
      expect(besetzt.map((c) => [c.name, c.vorschlag]), start).toEqual(l.slice(1).map((c) => [c.name, false]))
    }
  })
})

/**
 * **„zuletzt vor …" ist die Zahl, nach der sortiert wird** — an einem
 * Hilfsdienst die in diesem Dienst, am Gespräch die letzte Aufgabe überhaupt.
 * Zeigte die Zeile am Gespräch den Bereich, stünde wieder „vor 2 Wochen" über
 * „vor 8 Wochen".
 */
describe('„zuletzt" sagt, was an diesem Platz zählt', () => {
  const [ANNA, BEA] = [person('w1', 'Anna', 'Alt', true, 'schulung', 'schulungPartner', 'svc:mik'), person('w2', 'Bea', 'Brand', true, 'schulung', 'schulungPartner', 'svc:mik')] as const
  const gespraech = (start: string, fuehrt?: Person, partner?: Person): Week => {
    const an = (p: Person | undefined) => (p ? { name: `${p.fn} ${p.ln}`, pid: p.id } : { name: '' })
    return {
      range: '', book: '', start,
      mid: { date: '', end: '', helpers: {}, sections: [{ label: 'X', farbe: 'gold', items: [{ iid: start, title: 'Gespräch', names: [{ ...an(fuehrt), bereichsKey: 'schulung' }, { ...an(partner), rolle: 'Partner', bereichsKey: 'schulungPartner' }] }] }] },
      we: { date: '', end: '', sections: [], helpers: {} },
    }
  }
  // Anna führte vor acht Wochen und war vor drei Partnerin; Bea führte vor vier.
  const weeks = [gespraech('2026-07-13', ANNA), gespraech('2026-08-10', BEA), gespraech('2026-08-17', undefined, ANNA), gespraech('2026-09-07')]
  weeks[0]!.we.helpers = { mik: [{ name: 'Bea Brand', pid: BEA.id }] }
  const liste = (sel: SlotSelection) =>
    kandidaten(daten(weeks, [ANNA, BEA]), sel, KEINE_ABWESENHEIT, DE, (s) => s).map((c) => [c.name, c.zuletzt])

  it('am Gespräch: Bea wartet länger, auch wenn Anna länger nicht geführt hat', () => {
    expect(liste({ kind: 'part', wi: 3, tab: 'mid', si: 0, ii: 0, ni: 0, label: '', priv: 'schulung', groups: false })).toEqual([['Bea Brand', 4], ['Anna Alt', 3]])
  })

  it('am Hilfsdienst: der Dienst selbst — Anna hatte die Mikrofone noch nie', () => {
    expect(liste({ kind: 'helper', wi: 3, tab: 'mid', svc: 'mik', pos: 0, label: '', priv: 'svc:mik', groups: false })).toEqual([['Anna Alt', undefined], ['Bea Brand', 8]])
  })
})

/**
 * **Aufseher und Gehilfe der reinigenden Gruppe** bekommen einen Hilfsdienst nur
 * als letzte Wahl. Ohne den Grund stünde jemand ohne eine einzige Aufgabe unter
 * lauter Leuten mit mehreren.
 */
describe('Wer reinigt, steht am Hilfsdienst hinten — und die Zeile sagt warum', () => {
  const [AUFSEHER, ANDERER] = [person('r1', 'Anton', 'Alt', false, 'svc:mik', 'bibellesung'), person('r2', 'Bernd', 'Brand', false, 'svc:mik', 'bibellesung')] as const
  const dienste: Service[] = [...DIENSTE, { key: 'rein', name: 'Reinigung', count: 1, groups: true }]
  const groups = [{ id: 'g1', name: 'Gruppe 1', overseerId: 'r1', assistantId: null }, { id: 'g2', name: 'Gruppe 2', overseerId: null, assistantId: null }]
  const woche = (reinigt: string, start = '2026-09-07'): Week => ({
    range: '', book: '', start,
    mid: { date: '', end: '', sections: [], helpers: { mik: [], rein: [{ name: reinigt }] } },
    we: { date: '', end: '', sections: [], helpers: {} },
  })
  const vorwoche = (): Week => ({ ...woche('', '2026-08-31'), mid: { date: '', end: '', sections: [], helpers: { mik: [{ name: 'Bernd Brand', pid: 'r2' }] } } })
  const MIK: SlotSelection = { kind: 'helper', wi: 1, tab: 'mid', svc: 'mik', pos: 0, label: '', priv: 'svc:mik', groups: false }
  const liste = (reinigt: string, dev?: Week['dev']) =>
    kandidaten(
      { ...daten([vorwoche(), { ...woche(reinigt), dev }], [AUFSEHER, ANDERER]), services: dienste, groups },
      MIK, KEINE_ABWESENHEIT, DE, (s) => (s === 'Reinigung' ? 'Cleaning' : s.replace('Gruppe', 'Group')),
    ).map((c) => [c.name, c.einordnung])

  it('mit Dienst und Gruppe in der Sprache des Lesers', () => {
    expect(liste('Gruppe 1')).toEqual([['Bernd Brand', undefined], ['Anton Alt', 'Cleaning: Group 1']])
  })

  it('Gegenprobe: Reinigt eine andere Gruppe, steht er mit weniger Aufgaben oben, ohne Zusatz', () => {
    expect(liste('Gruppe 2')).toEqual([['Anton Alt', undefined], ['Bernd Brand', undefined]])
  })

  it('fällt die Zusammenkunft aus, reinigt niemand', () => {
    expect(liste('Gruppe 1', { mid: { cancelled: true } })).toEqual([['Anton Alt', undefined], ['Bernd Brand', undefined]])
  })
})
