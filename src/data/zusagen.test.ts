import { describe, expect, it } from 'vitest'
import type { Conflict } from './planung/konflikte'
import { sentKey } from './planung/schluessel'
import type {
  ConfirmationMap,
  Meeting,
  MeetingKey,
  NachrichtLog,
  PartItem,
  PersoenlichLog,
  SentLog,
  Service,
  SlotAssignment,
  Week,
} from './types'
import { naechsteErinnerung, ohneKontoJePerson, VIELE_ABSAGEN_AB, zusagenDerWoche, zusagenImBlick } from './zusagen'

/**
 * **Die Zusagen der Woche** (T121, Phase 5g, `GRueckmeldungen`): Nach „Plan
 * senden" sieht der Planer, was zu klären ist, wer noch nicht zugesagt hat und
 * wer schon. Jeder Platz steht dabei in **derselben Lage wie im Plan** — eine
 * eigene Einteilung nennte über kurz oder lang „zugesagt", was der Plan rot
 * zeigt.
 */

const MONTAG = '2026-09-07'
/** Dienstag 8.9. und Sonntag 13.9. */
const ZEITEN = { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } }
/** Montagmorgen: Noch ist nichts vorbei. */
const MONTAG_FRUEH = new Date(2026, 8, 7, 8, 0)

const DIENSTE: Service[] = [
  { key: 'mik', name: 'Mikrofone', count: 2, groups: false },
  // Gruppen-Rotation: gehört keiner Person, hat nichts zu bestätigen.
  { key: 'rein', name: 'Reinigung', count: 1, groups: true },
]

const punkt = (titel: string, name: string): PartItem => ({ iid: `i-${titel}`, title: titel, mins: 5, names: [{ name, rolle: '' }] })

function zusammenkunft(items: PartItem[], helpers: Record<string, { name: string }[]> = {}): Meeting {
  return { date: '', end: '', sections: [{ label: 'SCHÄTZE AUS GOTTES WORT', kind: 'schatz', items }], helpers } as unknown as Meeting
}

/**
 * Dienstag: Anna hat zugesagt, Carl abgesagt, Dora wartet (Nachricht ist
 * draußen); am Mikrofon Emil (noch nicht gesendet) und Fritz (abwesend). Die
 * Reinigung hat eine Gruppe. Sonntag: Gustav betet und wartet.
 */
const WOCHE = {
  range: '7.–13. September',
  book: '',
  start: MONTAG,
  mid: zusammenkunft([punkt('Bibellesung', 'Anna Test'), punkt('Gespräche beginnen', 'Carl Test'), punkt('Interesse fördern', 'Dora Test')], {
    mik: [{ name: 'Emil Test' }, { name: 'Fritz Test' }],
    rein: [{ name: 'Gruppe 1' }],
  }),
  we: zusammenkunft([punkt('Gebet', 'Gustav Test')]),
} as unknown as Week

const key = (tab: MeetingKey, titel: string) => `${MONTAG}|${tab}|part|i-${titel}|0`
const CONFIRMATIONS: ConfirmationMap = { [key('mid', 'Bibellesung')]: 'bestätigt', [key('mid', 'Gespräche beginnen')]: 'verhindert' }
const GUSTAV = sentKey(key('we', 'Gebet'), 'Gustav Test')
const SENT: SentLog = {
  [sentKey(key('mid', 'Interesse fördern'), 'Dora Test')]: '2026-09-06T20:00:00Z',
  [GUSTAV]: '2026-09-06T20:00:00Z',
}
/** Gustav hat kein Konto: Die Nachricht hat ihn nicht erreicht, gesagt hat es ihm noch niemand. */
const PERSOENLICH: PersoenlichLog = { [GUSTAV]: null }
const FRITZ_ABWESEND: Conflict = { kind: 'absent', name: 'Fritz Test', kennung: 'Fritz Test', tab: 'mid' } as Conflict
const konfliktVon = (_tab: MeetingKey, slot: SlotAssignment) => (slot.name === 'Fritz Test' ? FRITZ_ABWESEND : undefined)

const zusagen = (over: { week?: Week; heute?: Date; persoenlich?: PersoenlichLog; nachrichten?: NachrichtLog } = {}) =>
  zusagenDerWoche({
    week: over.week ?? WOCHE,
    services: DIENSTE,
    confirmations: CONFIRMATIONS,
    sentLog: SENT,
    persoenlich: over.persoenlich ?? PERSOENLICH,
    nachrichten: over.nachrichten ?? {},
    zeiten: ZEITEN,
    konfliktVon,
    heute: over.heute ?? MONTAG_FRUEH,
  })
const lagen = (liste: ReturnType<typeof zusagen>) => Object.fromEntries(liste.map((p) => [p.slot.name, p.lage]))

describe('Die Zusagen der Woche', () => {
  it('jeder Platz in seiner Lage wie im Plan: zugesagt, Problem (abgesagt, abwesend), wartet', () => {
    expect(lagen(zusagen())).toEqual({
      'Anna Test': 'voll',
      'Carl Test': 'problem',
      'Dora Test': 'wartet',
      'Emil Test': 'wartet',
      'Fritz Test': 'problem',
      'Gustav Test': 'wartet',
    })
  })

  it('ein Problem nennt seinen Konflikt — ohne Konflikt ist es die Absage', () => {
    const liste = zusagen()
    expect(liste.find((p) => p.slot.name === 'Fritz Test')?.konflikt).toBe(FRITZ_ABWESEND)
    expect(liste.find((p) => p.slot.name === 'Carl Test')?.konflikt).toBeUndefined()
  })

  it('wann die Nachricht hinausging, steht aus dem Versand-Tagebuch dabei — sonst noch nicht', () => {
    const liste = zusagen()
    expect(liste.find((p) => p.slot.name === 'Dora Test')?.gesendet).toBe('2026-09-06T20:00:00Z')
    expect(liste.find((p) => p.slot.name === 'Emil Test')?.gesendet).toBeNull()
  })

  it('wer kein Konto hat, ist erkannt — mit dem Haken des Planers, sobald er es ihm gesagt hat', () => {
    const gustav = (persoenlich?: PersoenlichLog) => zusagen({ persoenlich }).find((p) => p.slot.name === 'Gustav Test')
    expect(gustav()?.ohneKonto).toEqual({ bescheid: null, nachricht: null })
    expect(gustav({ [GUSTAV]: '2026-09-07T08:00:00Z' })?.ohneKonto).toEqual({ bescheid: '2026-09-07T08:00:00Z', nachricht: null })
    // Wer ein Konto hat, steht nicht im Verzeichnis — er wartet auf die Nachricht.
    expect(zusagen().find((p) => p.slot.name === 'Dora Test')?.ohneKonto).toBeUndefined()
  })

  it('wann der Planer ihm die Nachricht geschickt hat, steht dabei — der Haken bleibt offen (T241)', () => {
    const gustav = zusagen({ nachrichten: { [GUSTAV]: '2026-09-07T07:30:00Z' } }).find((p) => p.slot.name === 'Gustav Test')
    expect(gustav?.ohneKonto).toEqual({ bescheid: null, nachricht: '2026-09-07T07:30:00Z' })
    expect(gustav?.lage).toBe('wartet')
  })

  it('Hilfsdienste sind als solche erkannt — dort sucht die App nach einer Absage selbst Ersatz', () => {
    const liste = zusagen()
    expect(liste.filter((p) => p.hilfsdienst).map((p) => p.slot.name)).toEqual(['Emil Test', 'Fritz Test'])
  })

  it('eine Gruppe am Dienst hat nichts zu bestätigen und fehlt', () => {
    expect(zusagen().map((p) => p.slot.name)).not.toContain('Gruppe 1')
  })

  it('was vorbei ist, fehlt: am Mittwoch nur noch der Sonntag', () => {
    const mittwoch = new Date(2026, 8, 9, 12, 0)
    expect(zusagen({ heute: mittwoch }).map((p) => p.slot.name)).toEqual(['Gustav Test'])
  })

  it('eine ausgefallene Zusammenkunft fehlt', () => {
    const aus = { ...WOCHE, dev: { we: { cancelled: true } } } as unknown as Week
    expect(zusagen({ week: aus }).map((p) => p.slot.name)).not.toContain('Gustav Test')
  })

  it('ein Konflikt, der nur einen Platz trifft, macht nur diesen Platz zum Problem — er kommt mit dessen Schlüssel', () => {
    // Wie das unpassende Paar: Steht dieselbe Person auf zwei Plätzen, gilt er
    // nur an einem. Ohne Schlüssel fände die Frage den Konflikt gar nicht.
    const doppelt = {
      ...WOCHE,
      mid: zusammenkunft([punkt('Gespräche beginnen', 'Hans Test'), punkt('Interesse fördern', 'Hans Test')]),
    } as unknown as Week
    const nurHier = key('mid', 'Gespräche beginnen')
    const paar = { kind: 'partner', name: 'Hans Test', kennung: 'Hans Test', tab: 'mid', zu: 'Ida Test', platz: nurHier } as Conflict
    const liste = zusagenDerWoche({
      week: doppelt, services: DIENSTE, confirmations: {}, sentLog: {}, persoenlich: {}, nachrichten: {}, zeiten: ZEITEN, heute: MONTAG_FRUEH,
      konfliktVon: (_tab, _slot, k) => (k === paar.platz ? paar : undefined),
    })
    expect(liste.filter((p) => p.tab === 'mid').map((p) => [p.key, p.lage])).toEqual([
      [nurHier, 'problem'],
      [key('mid', 'Interesse fördern'), 'wartet'],
    ])
  })
})

/**
 * **Wann die nächste Erinnerung von selbst hinausgeht** — der tägliche Lauf
 * startet um 08:00 UTC (`ERINNERUNG_STUNDE_UTC`) und erinnert nach dem
 * Rhythmus der Versammlung. Gerechnet wird mit der Woche vom 7. September:
 * Dienstag, 8., und Sonntag, 13. Die Uhrzeiten stehen in UTC, damit der Test in
 * jeder Zeitzone dieselben Tage meint.
 */
describe('Die nächste Erinnerung', () => {
  const tag = (d: number) => Date.UTC(2026, 8, d)
  const TERMINE = [tag(8), tag(13)]
  /** Die Voreinstellung: eine Woche vorher und am Vortag (`STANDARD_ERINNERUNGEN`). */
  const RHYTHMUS = { first: 7, last: 1, repeat: false }
  const um = (d: number, stundeUtc: number) => new Date(Date.UTC(2026, 8, d, stundeUtc))

  it('vor dem Lauf von heute ist es heute — der Dienstag ist morgen, der Vortag also heute', () => {
    expect(naechsteErinnerung(TERMINE, RHYTHMUS, um(7, 7))).toBe(tag(7))
  })

  it('nach dem Lauf von heute ist es der nächste fällige Tag — der Vortag des Sonntags', () => {
    expect(naechsteErinnerung(TERMINE, RHYTHMUS, um(7, 9))).toBe(tag(12))
  })

  it('mit Wiederholung schon morgen: Die Tage zwischen erster und letzter Erinnerung zählen mit', () => {
    expect(naechsteErinnerung(TERMINE, { ...RHYTHMUS, repeat: true }, um(7, 9))).toBe(tag(8))
  })

  it('ist auch der Vortag vorbei, kommt keine mehr — außer die Versammlung erinnert am Tag selbst', () => {
    expect(naechsteErinnerung(TERMINE, RHYTHMUS, um(12, 9))).toBeNull()
    expect(naechsteErinnerung(TERMINE, { ...RHYTHMUS, last: 0 }, um(12, 9))).toBe(tag(13))
  })

  it('ohne wartende Plätze gibt es keine', () => {
    expect(naechsteErinnerung([], RHYTHMUS, um(7, 7))).toBeNull()
  })
})

/*
 * **Zusagen im Blick** (T226; im Entwurf „Wer braucht einen Anruf?"):
 * Betreiber zum Entwurf: „Unbestätigt, bald fällig, Mehrere Absagen" — und die
 * Überschrift „etwas weniger aggressiv". Dieselbe Woche wie oben, die Personen
 * mit Kennung.
 */
describe('Zusagen im Blick', () => {
  const mitKennung = (): Week => {
    const w = structuredClone(WOCHE)
    const kennung = (n: { name: string; pid?: string }) => Object.assign(n, { pid: n.name.split(' ')[0]!.toLowerCase() })
    for (const tab of ['mid', 'we'] as const) for (const s of w[tab].sections) for (const i of s.items) (i as PartItem).names.forEach(kennung)
    for (const liste of Object.values(w.mid.helpers)) liste.forEach(kennung)
    return w
  }
  const blick = (over: { heute?: Date; absagen?: Map<string, number> } = {}) =>
    zusagenImBlick({
      weeks: [mitKennung()],
      services: DIENSTE,
      confirmations: CONFIRMATIONS,
      sentLog: SENT,
      persoenlich: PERSOENLICH,
      zeiten: ZEITEN,
      konfliktVon: (_wi, tab, slot) => konfliktVon(tab, slot),
      heute: over.heute ?? MONTAG_FRUEH,
      absagenJePerson: over.absagen ?? new Map(),
    })

  it('wer eine gesendete Zuteilung noch nicht bestätigt hat — nicht, wer zugesagt, abgesagt hat oder fehlt, noch nichts bekam oder ohne Konto ist', () => {
    // Anna zugesagt, Carl abgesagt, Fritz abwesend, Emil nichts gesendet, Gustav ohne Konto: nur Dora.
    expect(blick().map((z) => [z.pid, z.offen.map((o) => o.platz.slot.name), z.absagen])).toEqual([['dora', ['Dora Test'], 0]])
  })

  it('nur die nächsten sieben Tage: Dienstag in sieben Tagen noch nicht, in sechs schon', () => {
    expect(blick({ heute: new Date(2026, 8, 1, 9, 0) })).toEqual([])
    expect(blick({ heute: new Date(2026, 8, 2, 9, 0) }).map((z) => z.pid)).toEqual(['dora'])
  })

  it('was vorbei ist, fehlt — am Mittwoch steht der Dienstag nicht mehr da', () => {
    expect(blick({ heute: new Date(2026, 8, 9, 9, 0) })).toEqual([])
  })

  it('dreimal oder öfter abgesagt im Jahr — zweimal noch nicht; wer noch zusagen muss, steht zuerst', () => {
    expect(VIELE_ABSAGEN_AB).toBe(3)
    const absagen = new Map([['carl', 3], ['emil', 2], ['dora', 4]])
    expect(blick({ absagen }).map((z) => [z.pid, z.offen.length, z.absagen])).toEqual([
      ['dora', 1, 4],
      ['carl', 0, 3],
    ])
  })
})

/**
 * **Eine Nachricht je Person** (T241): Wer ohne Konto am Dienstag und am Sonntag
 * dran ist, steht einmal da und bekommt beides in einem Text.
 */
describe('Ohne Konto, je Person', () => {
  /** Dora hat drei Aufgaben (Dienstag im Programm und am Mikrofon, Sonntag), Gustav eine. */
  const mehrfach = {
    ...WOCHE,
    mid: zusammenkunft([punkt('Interesse fördern', 'Dora Test')], { mik: [{ name: 'Dora Test' }] }),
    we: zusammenkunft([punkt('Gebet', 'Gustav Test'), punkt('Bibellesung', 'Dora Test')]),
  } as unknown as Week
  const DORA = [
    sentKey(key('mid', 'Interesse fördern'), 'Dora Test'),
    sentKey(`${MONTAG}|mid|helper|mik|0`, 'Dora Test'),
    sentKey(key('we', 'Bibellesung'), 'Dora Test'),
  ]
  const personen = (nachrichten: NachrichtLog = {}) =>
    ohneKontoJePerson(
      zusagen({ week: mehrfach, persoenlich: { [GUSTAV]: null, ...Object.fromEntries(DORA.map((z) => [z, null])) }, nachrichten }),
    )

  it('jede Person einmal, mit allen ihren Aufgaben, in der Folge der Woche', () => {
    expect(personen().map((p) => [p.name, p.plaetze.length])).toEqual([
      ['Dora Test', 3],
      ['Gustav Test', 1],
    ])
  })

  it('zwei Personen mit demselben Namen bleiben zwei — unterschieden über die Id', () => {
    const gleich = {
      ...WOCHE,
      mid: zusammenkunft([
        { ...punkt('Bibellesung', 'Dora Test'), names: [{ name: 'Dora Test', pid: 'd1', rolle: '' }] },
        { ...punkt('Interesse fördern', 'Dora Test'), names: [{ name: 'Dora Test', pid: 'd2', rolle: '' }] },
      ]),
      we: zusammenkunft([]),
    } as unknown as Week
    const persoenlich = { [sentKey(key('mid', 'Bibellesung'), 'Dora Test')]: null, [sentKey(key('mid', 'Interesse fördern'), 'Dora Test')]: null }
    expect(ohneKontoJePerson(zusagen({ week: gleich, persoenlich })).map((p) => p.pid)).toEqual(['d1', 'd2'])
  })

  it('„geschickt" heißt: über alle Aufgaben — kam danach eine dazu, fehlt sie noch', () => {
    const [erste, zweite, dritte] = DORA as [string, string, string]
    const zeit = '2026-09-07T07:30:00Z'
    expect(personen({ [erste]: zeit, [zweite]: zeit, [dritte]: zeit })[0]?.nachricht).toBe(zeit)
    expect(personen({ [erste]: zeit, [zweite]: zeit })[0]?.nachricht).toBeNull()
    // Gingen sie einzeln hinaus, weiß die Person erst seit der letzten alles.
    const spaeter = '2026-09-07T09:15:00Z'
    expect(personen({ [erste]: spaeter, [zweite]: zeit, [dritte]: zeit })[0]?.nachricht).toBe(spaeter)
    expect(personen()[0]?.nachricht).toBeNull()
  })
})
