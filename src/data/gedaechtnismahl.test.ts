import { describe, expect, it } from 'vitest'
import { ohneMarken } from '../i18n/translate'
import { offeneDerWoche } from '../../supabase/functions/_shared/zuteilungen.ts'
import { STANDARD_ZEITEN } from './vorgaben'
import { KEINE_EINSCHRAENKUNGEN } from './einschraenkungen'
import { buildAbsences } from './absence'
import { setAnlass, setAnlassTermin } from './anlass'
import { anwesenheitJeMonat, mahlAnwesenheit, type Anwesenheit } from './anwesenheit'
import { helperWorkload, lastJeZusammenkunft, partWorkload } from './auslastung'
import { auswerten, personBild } from './auswertung'
import { syncAuxSlots } from './aux-class'
import { dienstAusWochenEntfernen, gruppeInWochenUmbenennen } from './dienste'
import {
  istMahlAbend,
  MAHL_PLAETZE_HOECHSTENS,
  mahlDienste,
  mahlDienstHinzu,
  mahlDiensteAlphabetisch,
  mahlDienstWeg,
  mahlStelle,
  mahlSymbole,
  setMahlPlaetze,
} from './gedaechtnismahl'
import { displayName, emptyQualifications, isSong, normalizeChairKeys, rolleMitHerkunft, serviceQualKey } from './helpers'
import { meetingDateText } from './meeting-dates'
import { closingSongNr, endenNachziehen, openingSongNr, setClosingSong, setOpeningSong } from './meeting-edit'
import { dropPersonPid, renameInWeeks } from './namensbindung'
import { allePlaetze, platzKey } from './plaetze'
import { entzogeneZuteilungen } from './plan-versand'
import { aufgabenBezeichnung, deriveMyTasks } from './planung/aufgaben'
import { autoAssignMeeting, platzRang, tabsImUmfang } from './planung/automatik'
import { weekConflicts } from './planung/konflikte'
import { countOpenSlots, openSlotLabels } from './planung/offen'
import { sentKey } from './planung/schluessel'
import { assignmentsInMeeting, assignSlot } from './planung/zuteilen'
import type { Meeting, PartItem, Person, Service, Week } from './types'
import { makeTr } from '../i18n/translate'

/**
 * **Der Abend des Gedächtnismahls** (T243). An welcher Stelle der Woche er
 * steht, prüft `anlass.test.ts`; hier geht es um den Abend selbst: was in ihm
 * vorkommt, welche Dienste er hat, was liegen bleibt und wo er **nicht**
 * mitzählt.
 */

const MONTAG = '2027-03-22'
/** Vor der Woche: Vorbei ist dann keine Zusammenkunft. */
const VOR_DER_WOCHE = new Date('2027-03-01T12:00:00')
const MIK: Service & { groups: boolean } = { key: 'mik', name: 'Mikrofone', count: 2, groups: false }

const person = (id: string, fn: string, ln: string, priv: Partial<Person['priv']> = {}): Person => ({
  id,
  fn,
  ln,
  role: 'aeltester',
  priv: { ...emptyQualifications(), ...priv },
})
const TIMO = person('p-timo', 'Timo', 'Tür', { gebet: true, vorsitzWe: true, vortrag: true, [serviceQualKey('mik')]: true })
const GERD = person('p-gerd', 'Gerd', 'Gebet', { gebet: true })

const punkt = (iid: string, title: string, names: PartItem['names']): PartItem => ({ iid, title, names })

/** Eine Woche mit besetzter Zusammenkunft unter der Woche, samt Sprachvariante. */
function woche(start = MONTAG): Week {
  const mid: Meeting = {
    date: '',
    end: 'Ende ca. 20:45',
    sections: [
      {
        label: 'ERÖFFNUNG',
        kind: 'eroeffnung',
        farbe: 'neutral',
        items: [punkt('m1', 'Lied 12 · Gebet · Einleitende Worte', [{ name: 'Timo Tür', pid: 'p-timo', rolle: 'Vorsitz', bereichsKey: 'vorsitz' }])],
      },
    ],
    helpers: { mik: [{ name: 'Gerd Gebet', pid: 'p-gerd' }] },
  }
  const we: Meeting = {
    date: '',
    end: 'Ende ca. 11:45',
    sections: [{ label: 'ERÖFFNUNG', kind: 'eroeffnung', farbe: 'neutral', items: [punkt('w1', 'Lied · Gebet', [{ name: '', rolle: 'Vorsitz', bereichsKey: 'vorsitzWe' }])] }],
    helpers: {},
  }
  const variante = { range: 'March 22-28', book: '', mid: structuredClone(mid), we: structuredClone(we) }
  return { range: '22.–28. März', book: '', start, mid, we, alt: { en: variante } }
}

/** Dieselbe Woche mit dem Gedächtnismahl am Montag, 19:45 Uhr, in der Stadthalle. */
const mitMahl = (): Week[] => setAnlassTermin(setAnlass([woche()], 0, 'mem'), 0, { von: MONTAG, zeit: '19:45', ort: 'Stadthalle Nordheim' })
const abend = (ws: Week[]): Meeting => ws[0]!.mid
const dienst = (ws: Week[], titel: string): PartItem => mahlDienste(abend(ws)).find((d) => d.title === titel)!
const stelle = (ws: Week[], titel: string): { si: number; ii: number } => {
  for (const [si, s] of abend(ws).sections.entries()) {
    const ii = s.items.findIndex((it) => !isSong(it) && it.title === titel)
    if (ii >= 0) return { si, ii }
  }
  throw new Error(`kein Punkt „${titel}"`)
}
/** Eine Person auf einen Platz des Abends setzen — wie über das Zuteilen-Blatt. */
const setzen = (ws: Week[], titel: string, p: Person, ni = 0): Week[] =>
  assignSlot(ws, { kind: 'part', wi: 0, tab: 'mid', ...stelle(ws, titel), ni, label: titel, priv: null, groups: false }, displayName(p), undefined, p.id)

describe('Das Programm des Abends', () => {
  it('Lied und Gebet, Ansprache, zwei Dankgebete, die Symbole, wieder Lied und Gebet', () => {
    const zeilen = abend(mitMahl()).sections.flatMap((s) =>
      s.items.map((it) => (isSong(it) ? '' : `${s.label}: ${it.title} [${it.names.map((n) => rolleMitHerkunft(n) ?? '–').join(', ')}]`)),
    )
    expect(zeilen).toEqual([
      'ERÖFFNUNG: Lied · Gebet [Vorsitz, Gebet]',
      'GEDÄCHTNISMAHL: Ansprache [Redner]',
      'GEDÄCHTNISMAHL: Gebet für das Brot [–]',
      'GEDÄCHTNISMAHL: Gebet für den Wein [–]',
      'GEDÄCHTNISMAHL: Symbole herumreichen [–, –, –, –]',
      'ABSCHLUSS: Lied · Gebet [Gebet]',
    ])
  })

  it('jeder Punkt hat seine eigene Kennung — daran hängen Zusagen und Erinnerungen', () => {
    const kennungen = abend(mitMahl()).sections.flatMap((s) => s.items.map((it) => (isSong(it) ? '' : it.iid)))
    expect(new Set(kennungen).size).toBe(kennungen.length)
    expect(kennungen.every(Boolean)).toBe(true)
  })

  it('der Vorsitz verlangt überall den Bereich vom Wochenende — auch unter der Woche und nach dem Laden', () => {
    const verlangt = (ws: Week[], tab: 'mid' | 'we') => (ws[0]![tab].sections[0]!.items[0] as PartItem).names[0]!.bereichsKey
    const geladen = normalizeChairKeys(mitMahl())
    expect([verlangt(mitMahl(), 'mid'), verlangt(geladen, 'mid')]).toEqual(['vorsitzWe', 'vorsitzWe'])
    // Gegenprobe: In einer gewöhnlichen Woche rückt er nach der Zusammenkunft.
    expect(verlangt(normalizeChairKeys([woche()]), 'mid')).toBe('vorsitzMid')
  })

  it('er trägt seinen Tag, seine Uhrzeit und seinen Ort — und dauert eine Stunde', () => {
    const [week] = mitMahl()
    expect(ohneMarken(meetingDateText(week!, 'mid', STANDARD_ZEITEN))).toBe('Montag, 22. März · 19:45 · Stadthalle Nordheim')
    expect(week!.mid.end).toBe('Ende ca. 20:45')
    // Der Ort gilt dem Abend, nicht der anderen Zusammenkunft der Woche.
    expect(meetingDateText(week!, 'we', STANDARD_ZEITEN)).not.toContain('Stadthalle')
  })

  it('ohne eingetragene Uhrzeit steht keine da — die der Zusammenkunft wäre geraten', () => {
    const [week] = setAnlassTermin(setAnlass([woche()], 0, 'mem'), 0, { von: MONTAG })
    expect(ohneMarken(meetingDateText(week!, 'mid', STANDARD_ZEITEN))).toBe('Montag, 22. März')
    expect(week!.mid.end).toBe('')
  })

  it('die Lieder sind Felder des Abends; die Sprachvariante der verdrängten Zusammenkunft bleibt, wie sie ist', () => {
    const vorher = woche().alt
    const ws = setClosingSong(setOpeningSong(mitMahl(), 0, '25', 'mid'), 0, '18', 'mid')
    expect([openingSongNr(abend(ws)), closingSongNr(abend(ws))]).toEqual(['25', '18'])
    expect(ws[0]!.alt).toEqual(vorher)
  })
})

describe('Die Dienste des Abends legt der Planer fest', () => {
  it('am Anfang gibt es keinen — auch nicht die eingestellten der anderen Tage', () => {
    const ws = mitMahl()
    expect(mahlDienste(abend(ws))).toEqual([])
    expect([...allePlaetze(abend(ws), [MIK])].filter((p) => p.art === 'helper')).toEqual([])
    // Gegenprobe: Am Wochenende derselben Woche gibt es sie.
    expect([...allePlaetze(ws[0]!.we, [MIK])].filter((p) => p.art === 'helper')).toHaveLength(2)
  })

  it('anlegen, denselben noch einmal: ein Platz mehr, kein zweiter Eintrag', () => {
    let ws = mahlDienstHinzu(mitMahl(), 0, ' Türordner ')
    ws = mahlDienstHinzu(ws, 0, 'türordner')
    expect(mahlDienste(abend(ws)).map((d) => [d.title, d.names.length])).toEqual([['Türordner', 2]])
  })

  it('streichen nimmt nur diesen Dienst', () => {
    const ws = mahlDienstHinzu(mahlDienstHinzu(mitMahl(), 0, 'Türordner'), 0, 'Garderobe')
    expect(mahlDienste(abend(mahlDienstWeg(ws, 0, dienst(ws, 'Türordner').iid))).map((d) => d.title)).toEqual(['Garderobe'])
  })

  it('jede Liste zeigt sie alphabetisch — in der Sprache des Lesers, gespeichert bleibt die Folge des Anlegens', () => {
    const ws = ['Türordner', 'Parkplatz', 'Garderobe'].reduce((w, titel) => mahlDienstHinzu(w, 0, titel), mitMahl())
    const namen = (lang: 'de' | 'en', locale: string) => mahlDiensteAlphabetisch(abend(ws), makeTr(lang), locale).map((d) => makeTr(lang)(d.title))
    expect(namen('de', 'de-DE')).toEqual(['Garderobe', 'Parkplatz', 'Türordner'])
    expect(namen('en', 'en-US')).toEqual(['Cloakroom', 'Door attendant', 'Parking'])
    expect(mahlDienste(abend(ws)).map((d) => d.title)).toEqual(['Türordner', 'Parkplatz', 'Garderobe'])
  })

  it('die Zahl der Plätze sinkt nur bis zum letzten besetzten, und sie hat ein Ende', () => {
    let ws = mahlDienstHinzu(mitMahl(), 0, 'Türordner')
    const { iid } = dienst(ws, 'Türordner')
    ws = setMahlPlaetze(ws, 0, iid, 4)
    ws = setzen(ws, 'Türordner', TIMO, 1)
    ws = setMahlPlaetze(ws, 0, iid, 1)
    expect(dienst(ws, 'Türordner').names.map((n) => n.name)).toEqual(['', 'Timo Tür'])
    expect(dienst(setMahlPlaetze(ws, 0, iid, 500), 'Türordner').names).toHaveLength(MAHL_PLAETZE_HOECHSTENS)
  })

  it('auch die Symbole: ein Platz mehr verlangt wie die anderen einen Bruder', () => {
    const ws = mitMahl()
    const mehr = setMahlPlaetze(ws, 0, mahlSymbole(abend(ws))!.iid, 5)
    expect(mahlSymbole(abend(mehr))!.names).toHaveLength(5)
    expect(mahlSymbole(abend(mehr))!.names.every((n) => n.male)).toBe(true)
  })

  it('was nichts ändert, gibt dieselbe Liste zurück — sonst schriebe das Speichern umsonst', () => {
    const ws = mahlDienstHinzu(mitMahl(), 0, 'Türordner')
    const { iid } = dienst(ws, 'Türordner')
    expect(mahlDienstHinzu(ws, 0, '  ')).toBe(ws)
    expect(mahlDienstWeg(ws, 0, 'gibt-es-nicht')).toBe(ws)
    expect(setMahlPlaetze(ws, 0, iid, 1)).toBe(ws)
    // Und ohne Abend gibt es nichts zu ändern.
    const ohne = [woche()]
    expect(mahlDienstHinzu(ohne, 0, 'Türordner')).toBe(ohne)
  })
})

describe('Was liegen bleibt', () => {
  it('ein begonnener Abend geht mit dem Anlass nicht verloren — er kommt mit ihm zurück', () => {
    const geplant = setzen(mahlDienstHinzu(mitMahl(), 0, 'Türordner'), 'Türordner', TIMO)
    const normal = setAnlass(geplant, 0, null)
    // Die Woche ist wieder die alte …
    expect(normal[0]!.mid).toEqual(woche().mid)
    expect(mahlStelle(normal[0])).toBeNull()
    // … und wer sich vertippt hat, findet den Abend wieder, samt Zuteilung.
    const zurueck = setAnlassTermin(setAnlass(normal, 0, 'mem'), 0, { von: MONTAG })
    expect(dienst(zurueck, 'Türordner').names[0]).toMatchObject({ name: 'Timo Tür', pid: 'p-timo' })
  })

  it('ein unberührter Abend hinterlässt nichts', () => {
    expect(setAnlass(mitMahl(), 0, null)[0]).toEqual(woche())
  })

  it('eine Umbenennung erreicht auch die Zusammenkunft, die gerade beiseiteliegt', () => {
    const ws = renameInWeeks(mitMahl(), 'p-timo', 'Timo Tür', 'Timo Tor')
    const platz = (w: Week[]) => (w[0]!.mid.sections[0]!.items[0] as PartItem).names[0]
    expect(platz(setAnlass(ws, 0, null))).toMatchObject({ name: 'Timo Tor', pid: 'p-timo' })
    // Eine gelöschte Person hinterlässt dort keine Id ins Leere.
    expect(platz(setAnlass(dropPersonPid(ws, 'p-timo'), 0, null))).not.toHaveProperty('pid')
  })

  it('neue Zeiten, die Zusätzliche Klasse, umbenannte Gruppen und gestrichene Dienste ebenso', () => {
    const REIN: Service = { key: 'rein', name: 'Reinigung', count: 1, groups: true }
    const start = woche()
    start.mid.helpers.rein = [{ name: 'Gruppe 1' }]
    const mahl = setAnlassTermin(setAnlass([start], 0, 'mem'), 0, { von: MONTAG, zeit: '19:45' })
    const zurueck = (ws: Week[]) => setAnlass(ws, 0, null)[0]!.mid
    const frueher = { ...STANDARD_ZEITEN, mid: { ...STANDARD_ZEITEN.mid, time: '18:30' } }
    expect(zurueck(endenNachziehen(mahl, STANDARD_ZEITEN, frueher)).end).toBe('Ende ca. 20:15')
    expect(zurueck(syncAuxSlots(mahl, true)).auxRatgeber).toMatchObject({ name: '' })
    expect(zurueck(gruppeInWochenUmbenennen(mahl, [REIN], 'Gruppe 1', 'Nord')).helpers.rein).toEqual([{ name: 'Nord' }])
    expect(zurueck(dienstAusWochenEntfernen(mahl, 'mik')).helpers).toEqual({ rein: [{ name: 'Gruppe 1' }] })
    // Der Abend selbst bleibt dabei, wie er ist.
    for (const ws of [endenNachziehen(mahl, STANDARD_ZEITEN, frueher), syncAuxSlots(mahl, true)]) expect(abend(ws)).toBe(abend(mahl))
    // Und was nichts ändert, gibt dieselbe Liste zurück — sonst schriebe das Speichern umsonst.
    expect(endenNachziehen(mahl, STANDARD_ZEITEN, STANDARD_ZEITEN)).toBe(mahl)
    expect(syncAuxSlots(mahl, false)).toBe(mahl)
  })

  /*
   * Wer von seiner Aufgabe weiß, dem hat hier niemand etwas genommen: Die
   * Zusammenkunft ruht wie eine ausgefallene, und mit ihr die Zusagen. Sonst
   * bekäme, kaum steht der Tag des Gedächtnismahls da, jeder „Zuteilung
   * zurückgezogen" — und nach einem Versehen wären alle Zusagen fort.
   */
  it('niemand bekommt „zurückgezogen" — weder die Verdrängten noch, wer am Abend dran war', () => {
    const entzug = (vorher: Week, nachher: Week) => {
      const gemeldet = [...allePlaetze(vorher.mid, [MIK])].flatMap((p) =>
        p.slot?.name ? [sentKey(platzKey(p, MONTAG, 'mid'), p.slot.name)] : [],
      )
      expect(gemeldet.length).toBeGreaterThan(0)
      return entzogeneZuteilungen({
        vorher, nachher, services: [MIK], zeiten: STANDARD_ZEITEN, confirmations: {},
        sentLog: Object.fromEntries(gemeldet.map((k) => [k, '2027-03-01T10:00:00Z'])), heute: new Date(2027, 2, 1),
      })
    }
    const geplant = setzen(mahlDienstHinzu(mitMahl(), 0, 'Türordner'), 'Türordner', TIMO)
    expect(entzug(woche(), mitMahl()[0]!)).toEqual([])
    expect(entzug(geplant[0]!, setAnlass(geplant, 0, null)[0]!)).toEqual([])
    // Gegenprobe: Wer am Abend selbst ausgetragen wird, erfährt es.
    const ausgetragen = assignSlot(geplant, { kind: 'part', wi: 0, tab: 'mid', ...stelle(geplant, 'Türordner'), ni: 0, label: '', priv: null, groups: false }, '')
    expect(entzug(geplant[0]!, ausgetragen[0]!).map((z) => z.name)).toEqual(['Timo Tür'])
  })

  it('und auch den ruhenden Abend', () => {
    const ruht = setAnlass(setzen(mitMahl(), 'Ansprache', TIMO), 0, null)
    const umbenannt = renameInWeeks(ruht, 'p-timo', 'Timo Tür', 'Timo Tor')
    expect(JSON.stringify(umbenannt[0]!.memData)).toContain('Timo Tor')
    expect(JSON.stringify(umbenannt[0]!.memData)).not.toContain('Timo Tür')
  })
})

describe('Geplant wird von Hand', () => {
  const abwesend = buildAbsences([], [woche()], STANDARD_ZEITEN)

  it('„Automatisch" lässt den Abend aus — die andere Zusammenkunft der Woche nicht', () => {
    const ws = mitMahl()
    expect(tabsImUmfang(ws[0], 'mid', 'tag', STANDARD_ZEITEN, VOR_DER_WOCHE)).toEqual([])
    expect(tabsImUmfang(ws[0], 'mid', 'woche', STANDARD_ZEITEN, VOR_DER_WOCHE)).toEqual(['we'])
    const lauf = autoAssignMeeting(ws, 0, 'mid', [TIMO, GERD], [MIK], [], 'all', abwesend)
    expect(lauf.count).toBe(0)
    expect(lauf.weeks).toBe(ws)
  })

  it('und es gibt keinen Vorschlag', () => {
    const ws = mitMahl()
    const sel = { kind: 'part', wi: 0, tab: 'mid', ...stelle(ws, 'Gebet für das Brot'), ni: 0, label: '', priv: 'gebet', groups: false } as const
    expect(platzRang(ws, sel, [TIMO, GERD], [MIK], [], abwesend, KEINE_EINSCHRAENKUNGEN).rangfolge).toEqual([])
    // Gegenprobe: am Wochenende derselben Woche schon.
    const we = { ...sel, tab: 'we', si: 0, ii: 0, priv: 'vorsitzWe' } as const
    expect(platzRang(ws, we, [TIMO, GERD], [MIK], [], abwesend, KEINE_EINSCHRAENKUNGEN).rangfolge.map((p) => p.id)).toEqual(['p-timo'])
  })
})

describe('Aufgaben und offene Plätze', () => {
  const geplant = (): Week[] => {
    let ws = mahlDienstHinzu(mitMahl(), 0, 'Türordner')
    ws = setzen(ws, 'Türordner', TIMO)
    ws = setzen(ws, 'Gebet für das Brot', TIMO)
    return assignSlot(ws, { kind: 'part', wi: 0, tab: 'mid', si: 0, ii: 0, ni: 0, label: '', priv: 'vorsitzWe', groups: false }, 'Gerd Gebet', undefined, 'p-gerd')
  }

  it('jede Aufgabe sagt, dass sie zum Gedächtnismahl gehört, und wo es ist', () => {
    const aufgaben = (p: Person) => deriveMyTasks(geplant(), [MIK], displayName(p), {}, STANDARD_ZEITEN, p.id)
    expect(aufgaben(TIMO).map(aufgabenBezeichnung)).toEqual(['Gedächtnismahl · Gebet für das Brot', 'Gedächtnismahl · Türordner'])
    expect(aufgaben(GERD).map(aufgabenBezeichnung)).toEqual(['Gedächtnismahl · Vorsitz'])
    expect(ohneMarken(aufgaben(GERD)[0]!.date)).toBe('Montag, 22. März · 19:45 · Stadthalle Nordheim')
  })

  it('die Functions sagen dasselbe — in Erinnerung und „Plan gesendet"', () => {
    const [week] = geplant()
    const server = offeneDerWoche(MONTAG, week!, [], [MIK], new Map(), STANDARD_ZEITEN, Date.UTC(2027, 2, 1))
    const client = [TIMO, GERD].flatMap((p) =>
      deriveMyTasks([week!], [MIK], displayName(p), {}, STANDARD_ZEITEN, p.id).map((a) => `${a.id} ${aufgabenBezeichnung(a)} ${a.date}`),
    )
    expect(server.map((p) => `${p.key} ${p.label} ${p.eintrag.datum}`).sort()).toEqual(client.sort())
  })

  it('gleiche Plätze eines Punkts stehen einmal da, mit ihrer Zahl', () => {
    const offen = openSlotLabels(abend(geplant()), [MIK])
    expect(offen.map((o) => [o.text, o.rolle ?? '', o.n])).toEqual([
      ['Gebet', '', 1],
      ['Ansprache', 'Redner', 1],
      ['Gebet für den Wein', '', 1],
      ['Symbole herumreichen', '', 4],
      ['Gebet', '', 1],
    ])
    // Die Summe ist die Zahl über der Liste.
    expect(offen.reduce((n, o) => n + o.n, 0)).toBe(countOpenSlots(abend(geplant()), [MIK]))
  })

  it('die Dienste stehen in der Sprache des Lesers, das Programm in der der Versammlung', () => {
    const ws = mahlDienstHinzu(geplant(), 0, 'Garderobe')
    const sprache = (text: string) => openSlotLabels(abend(ws), [MIK]).find((o) => o.text === text)?.lang
    expect([sprache('Garderobe'), sprache('Symbole herumreichen')]).toEqual(['u', 'p'])
    expect(assignmentsInMeeting(abend(ws), TIMO, [MIK])).toEqual([
      { text: 'Gebet für das Brot', lang: 'p' },
      { text: 'Türordner', lang: 'u' },
    ])
    // Auch in „Meine Aufgaben": Der Dienst ist die Rolle, der Abend der Titel.
    expect(deriveMyTasks(ws, [MIK], displayName(TIMO), {}, STANDARD_ZEITEN, TIMO.id)[1]).toMatchObject({ title: 'Gedächtnismahl', rolle: 'Türordner' })
  })
})

describe('Was der Abend zählt und was nicht', () => {
  it('ein Dienst neben einer Aufgabe oder einem zweiten Dienst ist ein Konflikt, wie an den anderen Tagen', () => {
    const konflikte = (ws: Week[]) => weekConflicts(ws, 0, [TIMO, GERD], [MIK], 'mid').map((c) => c.kind)
    const dienste = mahlDienstHinzu(mahlDienstHinzu(mitMahl(), 0, 'Türordner'), 0, 'Garderobe')
    const tuer = setzen(dienste, 'Türordner', TIMO)
    expect(konflikte(tuer)).toEqual([])
    expect(konflikte(setzen(tuer, 'Ansprache', TIMO))).toEqual(['helperTask'])
    expect(konflikte(setzen(tuer, 'Garderobe', TIMO))).toEqual(['double'])
    // Zwei Programmpunkte sind keiner: Wer betet, reicht oft auch die Symbole herum.
    expect(konflikte(setzen(setzen(dienste, 'Gebet für das Brot', GERD), 'Symbole herumreichen', GERD))).toEqual([])
  })

  it('nicht in der Auslastung: Wer dort betet oder an der Tür steht, ist an den anderen Tagen nicht später dran', () => {
    const ws = setzen(setzen(mahlDienstHinzu(mitMahl(), 0, 'Türordner'), 'Türordner', TIMO), 'Gebet für das Brot', TIMO)
    expect(partWorkload(ws, TIMO)).toBe(0)
    expect(helperWorkload(ws, TIMO, [MIK])).toBe(0)
    // Das Zuteilen-Blatt zeigt dieselbe Zahl: Der Abend findet statt und zählt null.
    expect(lastJeZusammenkunft(ws, TIMO, 'gesamt', [MIK])).toEqual([[0, 0]])
    // Gegenprobe: An einem gewöhnlichen Abend zählt derselbe Name.
    const gewoehnlich = woche()
    gewoehnlich.mid.helpers.mik = [{ name: displayName(TIMO), pid: TIMO.id }]
    expect(helperWorkload([gewoehnlich], TIMO, [MIK])).toBe(1)
  })

  it('nicht in der Auswertung: Er sagt nichts darüber, wen die Planung übersieht', () => {
    const ws = setzen(mitMahl(), 'Gebet für das Brot', GERD)
    const lauf = (weeks: Week[]) =>
      auswerten({
        weeks,
        fsWeeks: [[]],
        persons: [TIMO, GERD],
        services: [MIK],
        abwesend: buildAbsences([], weeks, STANDARD_ZEITEN),
        heute: '2027-05-03',
      }).grundlage
    // Es bleibt das Wochenende; die verdrängte Zusammenkunft zählt so wenig wie der Abend.
    expect(lauf(ws).einteilungen).toEqual([])
    expect(lauf([woche()]).einteilungen.length).toBeGreaterThan(0)
  })

  it('auch im Jahr einer Person nicht: kein leeres Feld, und wer fehlte, fehlte nicht', () => {
    const weg = [{ id: 'a1', personId: 'p-gerd', userId: null, from: MONTAG, to: '2027-03-28', reason: '' }]
    const bild = (weeks: Week[]) => {
      const abwesend = buildAbsences(weg, weeks, STANDARD_ZEITEN)
      const { grundlage } = auswerten({ weeks, fsWeeks: [[]], persons: [TIMO, GERD], services: [MIK], abwesend, heute: '2027-05-03' })
      return personBild(grundlage, weeks, [TIMO, GERD], abwesend, 'p-gerd', { fsWeeks: [[]], zeiten: STANDARD_ZEITEN })!
    }
    const felder = (weeks: Week[]) => bild(weeks).wochen.find((w) => w.start === MONTAG)?.felder
    expect(felder(mitMahl())).toMatchObject({ mid: 'ausgefallen', we: 'abwesend' })
    // Gegenprobe: Ohne das Gedächtnismahl fehlt er an beiden Tagen.
    expect(bild([woche()]).abwesend - bild(mitMahl()).abwesend).toBe(1)
  })

  it('bei den Anwesenden steht er für sich, nicht im Durchschnitt des Monats', () => {
    const ws = mitMahl()
    const zahl = (tab: 'mid' | 'we', saal: number): Anwesenheit => ({ woche: MONTAG, tab, saal, video: null, pid: null })
    const liste = [zahl('mid', 180), zahl('we', 90)]
    const heute = new Date(2027, 3, 15)
    const [maerz] = anwesenheitJeMonat(liste, ws, STANDARD_ZEITEN, '2027-03-01', '2027-03-01', heute)
    expect(maerz!.je.mid.anzahl).toBe(0)
    expect(maerz!.je.we).toMatchObject({ anzahl: 1, schnitt: 90 })
    expect(mahlAnwesenheit(liste, ws, STANDARD_ZEITEN, heute)).toEqual([{ tag: MONTAG, woche: MONTAG, tab: 'mid', gesamt: 180 }])
    // Ohne Zahl fehlt sie dort, nicht in der Liste des Monats …
    const ohne = anwesenheitJeMonat([zahl('we', 90)], ws, STANDARD_ZEITEN, '2027-03-01', '2027-03-01', heute)
    expect(ohne[0]!.je.mid.fehlt).toEqual([])
    expect(mahlAnwesenheit([], ws, STANDARD_ZEITEN, heute)[0]!.gesamt).toBeNull()
    // … und vorher gibt es nichts zu zählen.
    expect(mahlAnwesenheit([], ws, STANDARD_ZEITEN, new Date(2027, 2, 22))).toEqual([])
  })
})

it('erkannt wird der Abend an seinem Abschnitt, nicht am Anlass der Woche', () => {
  const [week] = mitMahl()
  expect([istMahlAbend(week!.mid), istMahlAbend(week!.we)]).toEqual([true, false])
  expect(istMahlAbend(undefined)).toBe(false)
})
