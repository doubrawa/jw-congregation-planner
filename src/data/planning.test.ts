import { describe, expect, it } from 'vitest'
import { ohneMarken } from '../i18n/translate'
import { meetingDateText } from './meeting-dates'
import { buildAbsences, KEINE_ABWESENHEIT } from './absence'
import { syncAuxSlots } from './aux-class'
import {
  buildDemoWeeks,
  buildImportWeek,
  CONGREGATION,
  DEMO_ABSENCES,
  DEMO_PERSONS,
  DEMO_SERVICES,
} from '../../tests/testdaten/testdaten'
import { displayName, isGuestRole, isSong, rolleMitHerkunft } from './helpers'
import { helperWorkload, partWorkload, workloadOf } from './auslastung'
import { itemMinutes, lacAdd, lacMinuten, lacMove, lacRemove, shiftEnd } from './meeting-edit'
import { aufgabenBezeichnung, deriveMyTasks, deriveSubstituteReqs } from './planung/aufgaben'
import { autoAssignMeeting, tabsImUmfang, zuteilbarePlaetze } from './planung/automatik'
import { weekConflicts } from './planung/konflikte'
import { openSlotLabels, countOpenSlots } from './planung/offen'
import { alleS89DerWoche, buildS89ForSlot } from './planung/s89'
import { assignmentsInMeeting, changedSlotKeys, assignSlot, slotValue } from './planung/zuteilen'
import { helferKey, punktKey } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { emptyQualifications } from './helpers'
import type { Meeting, MeetingSlotSelection, PartItem, Person, Section, Service, Week } from './types'
import { STANDARD_ZEITEN } from './vorgaben'

/** Vor allen Wochen der Testdaten: Vorbei ist dann keine Zusammenkunft. */
const VOR_DER_WOCHE = new Date('2026-09-01T12:00:00')
import { privSetzen } from './helpers'

/** Person, die nur über ihren Namen zugeordnet wird (Slots ohne pid). */
function alsPerson(name: string): Person {
  return {
    id: `test-${name}`, fn: name, ln: '', role: 'verkuendiger', female: false,
    priv: emptyQualifications(),
  }
}


/** Namen aller belegten Slots eines Meetings (Programmpunkte + Hilfsdienste). */
function assignedNames(week: ReturnType<typeof buildDemoWeeks>[number], tab: 'mid' | 'we'): string[] {
  const names: string[] = []
  for (const section of week[tab].sections) {
    for (const item of section.items) {
      if (isSong(item)) continue
      for (const slot of item.names) if (slot.name) names.push(slot.name)
    }
  }
  for (const arr of Object.values(week[tab].helpers)) for (const s of arr) if (s.name) names.push(s.name)
  return names
}

const lacSectionIndex = (sections: Section[]) =>
  sections.findIndex((s) => s.label === 'UNSER LEBEN ALS CHRIST')

describe('openSlotLabels (Banner unbesetzter Zuteilungen)', () => {
  const services: Service[] = [
    { key: 'mik', name: 'Mikrofone', count: 2, groups: false },
    { key: 'rein', name: 'Reinigung', count: 1, groups: true },
  ]
  const meeting: Meeting = {
    date: '',
    end: '',
    sections: [
      {
        label: 'X',
        farbe: 'petrol',
        items: [
          { song: 'Lied 1' },
          { iid: 'i48',
            num: 7,
            title: 'Versammlungsbibelstudium',
            meta: '',
            names: [{ name: 'Wer Da', rolle: 'Leiter' }, { name: '', rolle: 'Leser' }],
          },
          { iid: 'i47', num: 4, title: 'Gespräche beginnen', meta: '', names: [{ name: '', rolle: 'Partner' }] },
        ],
      },
    ],
    helpers: { mik: [], rein: [] },
  }

  it('listet offene Programmpunkte (Rolle getrennt) und Hilfsdienste gebündelt', () => {
    const open = openSlotLabels(meeting, services)
    // Titel und Rolle stehen als zwei Felder da, nicht als ein String: der Titel
    // kommt aus der Sprache der Versammlung, die Rolle aus der des Lesers.
    expect(open).toEqual([
      { text: 'Versammlungsbibelstudium', lang: 'p', rolle: 'Leser', n: 1 },
      { text: 'Gespräche beginnen', lang: 'p', rolle: 'Partner', n: 1 },
      { text: 'Mikrofone', lang: 'u', n: 2 },
      { text: 'Reinigung', lang: 'u', n: 1 },
    ])
  })

  it('in ERÖFFNUNG/ABSCHLUSS trägt die Rolle allein — ohne Lied und Einleitende Worte', () => {
    const eroeffnung: Meeting = {
      ...meeting,
      sections: [
        {
          label: 'ERÖFFNUNG',
          farbe: 'neutral',
          items: [
            { iid: 'i46',
              title: 'Lied 27 · Gebet · Einleitende Worte',
              meta: '',
              names: [{ name: '', rolle: 'Vorsitz' }, { name: '', rolle: 'Gebet' }],
            },
          ],
        },
      ],
      helpers: {},
    }
    expect(openSlotLabels(eroeffnung, [])).toEqual([
      { text: 'Vorsitz', lang: 'u', n: 1 },
      { text: 'Gebet', lang: 'u', n: 1 },
    ])
  })

  it('voll besetzt → leer', () => {
    const filled: Meeting = {
      ...meeting,
      sections: [
        {
          label: 'X',
          farbe: 'petrol',
          items: [{ iid: 'i45', num: 1, title: 'T', meta: '', names: [{ name: 'Wer Da' }] }],
        },
      ],
      helpers: { mik: [{ name: 'A' }, { name: 'B' }], rein: [{ name: 'Gruppe 1' }] },
    }
    expect(openSlotLabels(filled, services)).toHaveLength(0)
  })
})

describe('changedSlotKeys (Bestätigungs-Abräumung bei Neuzuteilung)', () => {
  it('liefert genau die task_keys geänderter Programmpunkt- und Hilfsdienst-Slots', () => {
    const weeks = buildDemoWeeks()
    const before = weeks[0]!.mid
    const after = structuredClone(before)
    // erster Nicht-Lied-Slot: Person tauschen
    const item = after.sections[0]!.items.find((i) => !isSong(i)) as PartItem
    item.names[0]!.name = 'Neue Person'
    // ein Hilfsdienst-Platz leeren
    after.helpers.mik = [{ name: '' }, ...(after.helpers.mik ?? []).slice(1)]
    const keys = changedSlotKeys(before, after, DEMO_SERVICES, '2026-09-07', 'mid')
    expect(keys).toContain(`2026-09-07|mid|part|${item.iid}|0`)
    expect(keys).toContain('2026-09-07|mid|helper|mik|0')
    expect(keys).toHaveLength(2)
  })

  it('ohne Änderung keine Keys', () => {
    const weeks = buildDemoWeeks()
    expect(changedSlotKeys(weeks[0]!.mid, weeks[0]!.mid, DEMO_SERVICES, '2026-09-07', 'mid')).toHaveLength(0)
  })

  it('ein Namensvetter mit anderer Person-Id ist ein Wechsel — er erbt die Zusage nicht', () => {
    // Am Namen gemessen sah das Umteilen von Paul Beispiel (p1) auf Paul Beispiel
    // (p2) nach gar nichts aus. Die Zusage blieb stehen, und die Ampel zeigte
    // den zweiten grün, obwohl ihn nie jemand gefragt hatte.
    const weeks = buildDemoWeeks()
    const before = structuredClone(weeks[0]!.mid)
    const item = before.sections[0]!.items.find((i) => !isSong(i)) as PartItem
    item.names[0] = { ...item.names[0]!, name: 'Paul Beispiel', pid: 'p1' }
    before.helpers.mik = [{ name: 'Paul Beispiel', pid: 'p1' }, ...(before.helpers.mik ?? []).slice(1)]
    const after = structuredClone(before)
    ;(after.sections[0]!.items.find((i) => !isSong(i)) as PartItem).names[0]!.pid = 'p2'
    after.helpers.mik![0]!.pid = 'p2'
    expect(changedSlotKeys(before, after, DEMO_SERVICES, '2026-09-07', 'mid').sort()).toEqual(
      ['2026-09-07|mid|helper|mik|0', `2026-09-07|mid|part|${item.iid}|0`].sort(),
    )
  })

  /*
    **Der Vorgänger wird über die Kennung gesucht, nicht über die Position.**

    Hier stand `prev.sections[si]?.items[ii]` — dieselbe Stelle in der Liste.
    Solange nur zugeteilt wurde, fiel das nicht auf; eine Aktion, die
    umsortiert **und** zuteilt, verglich damit zwei verschiedene Punkte und
    räumte die Zusage des falschen ab. Gefunden im Code-Review vom
    17. September 2026, als der Schlüssel längst über die Kennung ging.
  */
  it('umsortiert und umgeteilt zugleich: es trifft den richtigen Punkt', () => {
    const weeks = buildDemoWeeks()
    const before = structuredClone(weeks[0]!.mid)
    // Ein Abschnitt mit mindestens zwei Punkten — die ERÖFFNUNG hat nur einen.
    const si = before.sections.findIndex((s) => s.items.filter((i) => !isSong(i)).length >= 2)
    const punkte = before.sections[si]!.items.filter((i) => !isSong(i)) as PartItem[]
    const [a, b] = [punkte[0]!, punkte[1]!]
    a.names[0] = { ...a.names[0]!, name: 'Anna Alt', pid: 'pa' }
    b.names[0] = { ...b.names[0]!, name: 'Bert Berg', pid: 'pb' }

    // Die beiden Punkte tauschen die Plätze, und **nur** bei A wechselt die
    // Person. Über die Position gemessen sähe es aus, als hätten beide
    // gewechselt — und die Zusage von B verfiele ohne Grund.
    const after = structuredClone(before)
    const nach = after.sections[si]!.items as (PartItem | { song: string })[]
    const iA = nach.findIndex((i) => !isSong(i) && (i as PartItem).iid === a.iid)
    const iB = nach.findIndex((i) => !isSong(i) && (i as PartItem).iid === b.iid)
    ;[nach[iA], nach[iB]] = [nach[iB]!, nach[iA]!]
    ;(nach.find((i) => !isSong(i) && (i as PartItem).iid === a.iid) as PartItem).names[0]!.pid = 'pc'

    expect(changedSlotKeys(before, after, DEMO_SERVICES, '2026-09-07', 'mid')).toEqual([
      `2026-09-07|mid|part|${a.iid}|0`,
    ])
  })

  it('dieselbe Person, deren Id erst jetzt dasteht, ist kein Wechsel', () => {
    // Altdaten ohne Id, und beim erneuten Antippen kommt die Id dazu. Wer
    // zugesagt hatte, soll deshalb nicht erneut gefragt werden.
    const weeks = buildDemoWeeks()
    const before = structuredClone(weeks[0]!.mid)
    const after = structuredClone(before)
    ;(after.sections[0]!.items.find((i) => !isSong(i)) as PartItem).names[0]!.pid = 'p-neu'
    expect(changedSlotKeys(before, after, DEMO_SERVICES, '2026-09-07', 'mid')).toEqual([])
  })
})

describe('Sonderwochen (v3)', () => {
  const weeks = buildDemoWeeks()

  it('Woche 2 ist Kreisaufseher-Woche mit Dienstvortrag statt VBS', () => {
    expect(weeks[2]!.co).toBe(true)
    const lac = weeks[2]!.mid.sections[lacSectionIndex(weeks[2]!.mid.sections)]!
    const dv = lac.items.find((i) => !isSong(i) && i.title.startsWith('Demo-Studienartikel 2')) as PartItem
    expect(dv?.names[0]?.rolle).toBe('Kreisaufseher')
    expect(weeks[2]!.we.sections.map((s) => s.label)).toContain('DIENSTVORTRAG')
  })

  it('Woche 3 ist Gedächtnismahl-Woche (das Mahl am Samstagabend)', () => {
    expect(weeks[3]!.anlass?.art).toBe('mem')
    expect(weeks[3]!.we.sections.map((s) => s.label)).toContain('GEDÄCHTNISMAHL')
    expect(ohneMarken(meetingDateText(weeks[3]!, 'we', STANDARD_ZEITEN))).toBe('Samstag, 3. Oktober · 19:30 · Stadthalle Musterstadt')
  })
})

describe('Auto-Zuteilung', () => {
  it('überspringt Kreisaufseher-Slots', () => {
    const weeks = buildDemoWeeks()
    const lacSi = lacSectionIndex(weeks[2]!.mid.sections)
    const dvIi = weeks[2]!.mid.sections[lacSi]!.items.findIndex(
      (i) => !isSong(i) && (i as PartItem).title.startsWith('Demo-Studienartikel 2'),
    )
    ;(weeks[2]!.mid.sections[lacSi]!.items[dvIi] as PartItem).names[0]!.name = ''
    const { weeks: next } = autoAssignMeeting(weeks, 2, 'mid', DEMO_PERSONS, DEMO_SERVICES)
    const dv = next[2]!.mid.sections[lacSi]!.items[dvIi] as PartItem
    expect(dv.names[0]!.name).toBe('')
  })

  it('lässt Gastredner-Slots offen', () => {
    const weeks = buildDemoWeeks()
    // Öffentlichen Vortrag (Gastredner) leeren, dann Auto-Zuteilung
    ;(weeks[1]!.we.sections[1]!.items[0] as PartItem).names[0]!.name = ''
    const { weeks: next } = autoAssignMeeting(weeks, 1, 'we', DEMO_PERSONS, DEMO_SERVICES)
    const talk = next[1]!.we.sections[1]!.items[0] as PartItem
    expect(talk.names[0]!.name).toBe('')
  })

  it('wählt geringste Auslastung, nie Abwesende, keine Doppelbelegung', () => {
    const weeks = buildDemoWeeks()
    // Abschluss-Gebet der Woche 0 leeren und neu zuteilen
    const closeSi = weeks[0]!.mid.sections.length - 1
    ;(weeks[0]!.mid.sections[closeSi]!.items[0] as PartItem).names[0]!.name = ''
    const before = weeks.map((w) => structuredClone(w))
    const abwesend = buildAbsences(DEMO_ABSENCES, weeks, CONGREGATION.times)
    const { weeks: next, newly } = autoAssignMeeting(
      weeks, 0, 'mid', DEMO_PERSONS, DEMO_SERVICES, [], 'all', abwesend,
    )
    const names = assignedNames(next[0]!, 'mid').filter((n) => !n.startsWith('Gruppe'))
    expect(new Set(names).size).toBe(names.length) // keine Doppelbelegung
    // Ulrich Lang ist in Woche 0 abwesend → nie neu vergeben
    expect(newly).not.toContain('Ulrich Lang')
    // Originale Wochen unverändert (reine Funktion)
    expect(weeks).toEqual(before)
  })

  it('Reinigung rotiert mit der Kalenderwoche (mod 3), nicht mit der Position im Fenster', () => {
    const weeks = buildDemoWeeks()
    for (const w of weeks) w.mid.helpers.rein = []
    const gruppe = (ws: Week[], wi: number): string =>
      autoAssignMeeting(ws, wi, 'mid', DEMO_PERSONS, DEMO_SERVICES).weeks[wi]!.mid.helpers.rein![0]!.name
    // Drei aufeinanderfolgende Wochen, drei verschiedene Gruppen …
    expect(new Set([0, 1, 2].map((wi) => gruppe(weeks, wi))).size).toBe(3)
    // … und rutscht das Fenster weiter, bleibt die Woche bei ihrer Gruppe.
    expect(gruppe(weeks.slice(1), 0)).toBe(gruppe(weeks, 1))
  })

  it('nennt offen gebliebene, nicht besetzbare Slots (≠ „keine offen“)', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.zoom = [{ name: '' }] // Zoom-Ordner offen
    // Ohne verfügbare Person kann nichts besetzt werden: count 0, aber offene Plätze
    // (damit die UI „keine passende Person“ statt „keine offenen Zuteilungen“ zeigt).
    const { count, offen } = autoAssignMeeting(weeks, 0, 'mid', [], DEMO_SERVICES)
    expect(count).toBe(0)
    expect(offen.length).toBeGreaterThan(0)
  })
})

describe('offene Slots zählen', () => {
  it('zählt Programmpunkte und Hilfsdienst-Plätze', () => {
    const weeks = buildDemoWeeks()
    const before = countOpenSlots(weeks[0]!.mid, DEMO_SERVICES)
    ;(weeks[0]!.mid.sections[closeIdx(weeks)]!.items[0] as PartItem).names[0]!.name = ''
    expect(countOpenSlots(weeks[0]!.mid, DEMO_SERVICES)).toBe(before + 1)
  })
})

function closeIdx(weeks: ReturnType<typeof buildDemoWeeks>) {
  return weeks[0]!.mid.sections.length - 1
}

describe('„Unser Leben als Christ" bearbeiten', () => {
  const weeks = buildDemoWeeks()
  const si = lacSectionIndex(weeks[0]!.mid.sections)
  const gehIdx = weeks[0]!.mid.sections[si]!.items.findIndex(
    (i) => !isSong(i) && (i as PartItem).title.startsWith('Demoaufgabe 9'),
  )

  it('shiftEnd verschiebt die Endzeit (mit Stundenübergang)', () => {
    expect(shiftEnd('Ende ca. 20:45', 5)).toBe('Ende ca. 20:50')
    expect(shiftEnd('Ende ca. 20:45', -50)).toBe('Ende ca. 19:55')
  })

  it('lacMinuten setzt Minuten (5..45) und zieht das Ende nach', () => {
    const minuten = (ws: Week[]) => itemMinutes(ws[0]!.mid.sections[si]!.items[gehIdx] as PartItem)
    const w = lacMinuten(weeks, 0, 'mid', si, gehIdx, 20)
    expect(minuten(w)).toBe(20)
    expect(w[0]!.mid.end).toBe('Ende ca. 20:50')
    // Jede Minute ist einstellbar — bis zum 18.9.2026 ging nur jede fünfte.
    expect(minuten(lacMinuten(weeks, 0, 'mid', si, gehIdx, 19))).toBe(19)
    // Außerhalb der Grenzen wird geklemmt, statt abzulehnen: Das Eingabefeld
    // trägt dieselben Grenzen, ein Wert daneben kommt also aus einer Tastatur.
    expect(minuten(lacMinuten(weeks, 0, 'mid', si, gehIdx, 100))).toBe(45)
    expect(minuten(lacMinuten(weeks, 0, 'mid', si, gehIdx, 1))).toBe(5)
    // Unsinn lässt die Woche unangetastet, statt NaN zu speichern.
    expect(lacMinuten(weeks, 0, 'mid', si, gehIdx, Number.NaN)).toBe(weeks)
  })

  it('lacRemove entfernt den Punkt und kürzt das Ende', () => {
    const count = weeks[0]!.mid.sections[si]!.items.length
    const w = lacRemove(weeks, 0, 'mid', si, gehIdx)
    expect(w[0]!.mid.sections[si]!.items.length).toBe(count - 1)
    expect(w[0]!.mid.end).toBe('Ende ca. 20:30')
  })

  it('lacAdd fügt vor dem Versammlungsbibelstudium ein (+10 Min.)', () => {
    const w = lacAdd(weeks, 0, 'mid', si, 'Örtliche Hinweise')
    const items = w[0]!.mid.sections[si]!.items
    const insertedIdx = items.findIndex((i) => !isSong(i) && (i as PartItem).title === 'Örtliche Hinweise')
    const vbsIdx = items.findIndex(
      (i) => !isSong(i) && (i as PartItem).title.startsWith('Versammlungsbibelstudium'),
    )
    expect(insertedIdx).toBeGreaterThanOrEqual(0)
    expect(insertedIdx).toBeLessThan(vbsIdx)
    expect(w[0]!.mid.end).toBe('Ende ca. 20:55')
    expect(lacAdd(weeks, 0, 'mid', si, '   ')).toBe(weeks) // leerer Titel = unverändert
  })

  it('lacMove tauscht Nicht-Lied-Punkte, Nummern bleiben positionsfest', () => {
    const w = lacMove(weeks, 0, 'mid', si, gehIdx, 1)
    const items = (w[0]!.mid.sections[si]!.items.filter((i) => !isSong(i)) as PartItem[])
    expect(items[0]!.title.startsWith('Versammlungsbibelstudium')).toBe(true)
    expect(items[0]!.num).toBe(7)
    expect(items[1]!.num).toBe(8)
  })
})

describe('S-89-Nutzlast', () => {
  const weeks = buildDemoWeeks()

  it('parst Rahmen, Partner und Schulungspunkt aus einer Schulungsaufgabe', () => {
    const uid = weeks[0]!.mid.sections.findIndex((s) => s.label === 'UNS IM DIENST VERBESSERN')
    const ii = weeks[0]!.mid.sections[uid]!.items.findIndex(
      (i) => !isSong(i) && (i as PartItem).title === 'Gespräche beginnen' && (i.meta ?? '').includes('Informell'),
    )
    const s89 = buildS89ForSlot(weeks, {
      kind: 'part', wi: 0, tab: 'mid', si: uid, ii, ni: 0, priv: 'schulung', groups: false, label: '',
    }, STANDARD_ZEITEN)
    expect(s89?.partner).toBe('Markus Ernst')
    expect(s89?.type).toBe('Gespräche beginnen · Informell')
  })

  it('parst den Schulungspunkt der Bibellesung', () => {
    const pet = weeks[0]!.mid.sections.findIndex((s) => s.label === 'SCHÄTZE AUS GOTTES WORT')
    const ii = weeks[0]!.mid.sections[pet]!.items.findIndex(
      (i) => !isSong(i) && (i as PartItem).title.startsWith('Bibellesung'),
    )
    // Erkannt am Bereich des Platzes, nicht am Titel — `priv` trägt ihn.
    const s89 = buildS89ForSlot(weeks, {
      kind: 'part', wi: 0, tab: 'mid', si: pet, ii, ni: 0, priv: 'bibellesung', groups: false, label: '',
    }, STANDARD_ZEITEN)
    expect(s89?.point).toBe('th Lektion 2')
  })

  /*
    **Ohne Schüler kein Zettel.**

    Der S-89 gehört dem Schüler; der Gesprächspartner steht mit darauf und
    bekommt eine Abschrift. Ist nur der Partner zugeteilt — der Planer fängt
    dort an, oder der Schüler wird wieder entfernt —, fiel der Führername leer
    aus, und der Rückfall `leadName || current` setzte den **Partner** an die
    Stelle des Schülers: Der Zettel nannte dieselbe Person zweimal, und der
    Druckbogen legte ihn gleich zweimal aus.

    Der Rückfall bleibt, wofür er gedacht ist — die Bibellesung hat gar keinen
    `schulung`-Platz; der Fall darüber prüft ihn.
  */
  it('ohne zugeteilten Schüler gibt es keinen Zettel für den Partner allein', () => {
    const w = buildDemoWeeks()
    const uid = w[0]!.mid.sections.findIndex((s) => s.label === 'UNS IM DIENST VERBESSERN')
    const ii = w[0]!.mid.sections[uid]!.items.findIndex(
      (i) => !isSong(i) && (i as PartItem).names.some((n) => n.bereichsKey === 'schulungPartner'),
    )
    const punkt = w[0]!.mid.sections[uid]!.items[ii] as PartItem
    const fuehrer = punkt.names.find((n) => n.bereichsKey === 'schulung')!
    const partnerNi = punkt.names.findIndex((n) => n.bereichsKey === 'schulungPartner')
    fuehrer.name = '' // nur der Partner steht da
    delete fuehrer.pid
    const sel = {
      kind: 'part' as const, wi: 0, tab: 'mid' as const, si: uid, ii, ni: partnerNi,
      priv: 'schulungPartner', groups: false, label: '',
    }
    expect(buildS89ForSlot(w, sel, STANDARD_ZEITEN)).toBeNull()
    // Und der Druckbogen legt ihn erst recht nicht zweimal aus.
    expect(alleS89DerWoche(w, 0, STANDARD_ZEITEN).filter((z) => z.name === z.partner)).toEqual([])
  })

  it('mit Schüler steht der Zettel wieder da — und nennt beide', () => {
    // Gegenprobe: Ohne sie wäre die Zeile oben auch dann grün, wenn gar kein
    // Zettel mehr entstünde.
    const w = buildDemoWeeks()
    const uid = w[0]!.mid.sections.findIndex((s) => s.label === 'UNS IM DIENST VERBESSERN')
    const ii = w[0]!.mid.sections[uid]!.items.findIndex(
      (i) => !isSong(i) && (i as PartItem).names.some((n) => n.bereichsKey === 'schulungPartner'),
    )
    const punkt = w[0]!.mid.sections[uid]!.items[ii] as PartItem
    const partnerNi = punkt.names.findIndex((n) => n.bereichsKey === 'schulungPartner')
    const zettel = buildS89ForSlot(w, {
      kind: 'part', wi: 0, tab: 'mid', si: uid, ii, ni: partnerNi,
      priv: 'schulungPartner', groups: false, label: '',
    }, STANDARD_ZEITEN)
    expect(zettel?.name).toBeTruthy()
    expect(zettel?.partner).toBeTruthy()
    expect(zettel?.name).not.toBe(zettel?.partner)
  })

  it('liefert null für Nicht-Schulungsslots', () => {
    const s89 = buildS89ForSlot(weeks, {
      kind: 'part', wi: 0, tab: 'mid', si: 0, ii: 0, ni: 0, priv: 'vorsitzMid', groups: false, label: '',
    }, STANDARD_ZEITEN)
    expect(s89).toBeNull()
  })

  it('fällt die Zusammenkunft aus, druckt der Bogen keine Zettel (15.10.2026)', () => {
    // Kongress-Woche oder Gedächtnismahl an einem Werktag: Die Zuteilungen
    // ruhen nur (`eachAssignedSlot`), die Schulungsaufgaben finden nicht
    // statt. Bis dahin bot der Bogen ihre Zettel trotzdem zum Druck an.
    const w = buildDemoWeeks()
    expect(alleS89DerWoche(w, 0, STANDARD_ZEITEN).length).toBeGreaterThan(0)
    const aus = [{ ...w[0]!, dev: { mid: { cancelled: true } } }, ...w.slice(1)]
    expect(alleS89DerWoche(aus, 0, STANDARD_ZEITEN)).toEqual([])
  })
})

describe('Auslastung', () => {
  it('zählt Slots und Begleiter-Erwähnungen über alle Wochen', () => {
    const weeks = buildDemoWeeks()
    const lena = DEMO_PERSONS.find((p) => p.ln === 'Hoffmann')!
    // Lena Hoffmann: 2 Slots + 2× "mit Lena Hoffmann"
    expect(workloadOf(weeks, lena)).toBe(4)
  })

  it('trennt Aufgaben- von Hilfsdienst-Last', () => {
    const weeks = buildDemoWeeks()
    // Lena Hoffmann: nur Programmpunkte
    expect(partWorkload(weeks, alsPerson('Lena Hoffmann'))).toBe(4)
    expect(helperWorkload(weeks, alsPerson('Lena Hoffmann'))).toBe(0)
    // Claus Maier: überwiegend Ton — Hilfsdienste zählen nicht zur Aufgaben-Last
    expect(helperWorkload(weeks, alsPerson('Claus Maier'))).toBeGreaterThanOrEqual(3)
    expect(partWorkload(weeks, alsPerson('Claus Maier'))).toBeLessThan(helperWorkload(weeks, alsPerson('Claus Maier')))
    // Invariante: Gesamt = Aufgaben + Hilfsdienste
    expect(workloadOf(weeks, alsPerson('Claus Maier'))).toBe(
      partWorkload(weeks, alsPerson('Claus Maier')) + helperWorkload(weeks, alsPerson('Claus Maier')),
    )
  })
})

describe('deriveSubstituteReqs (Einspringen bei Hilfsdiensten)', () => {
  /** Ein Tag vor der Testwoche — sonst wäre alles vorbei, und jeder Gegenfall bliebe aus dem falschen Grund leer. */
  const VORHER = new Date('2026-09-01T08:00:00')
  const qualified = (svc: string): Person => ({
    id: 'meX', fn: 'Ersatz', ln: 'Person', role: 'dienstamtgehilfe', female: false,
    priv: { ...emptyQualifications(), [`svc:${svc}`]: true },
  })

  it('ein Platz hinter der verkleinerten Platzzahl wird nicht angeboten — davor schon', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'B. Bleibt' }, { name: 'A. Absager' }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 1)]: 'verhindert' as const }
    const mit = (count: number) => DEMO_SERVICES.map((s) => (s.key === 'ton' ? { ...s, count } : s))
    const frage = (count: number) =>
      deriveSubstituteReqs(weeks, mit(count), conf, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)
    expect(frage(1)).toHaveLength(0)
    expect(frage(2)).toHaveLength(1)
  })

  it('listet einen verhinderten Hilfsdienst, für den ich qualifiziert bin', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'A. Absager' }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }
    const reqs = deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)
    expect(reqs).toHaveLength(1)
    expect(reqs[0]).toMatchObject({ svc: 'ton', declinedBy: 'A. Absager', key: helferKey('2026-09-07', 'mid', 'ton', 0) })
  })

  it('nicht qualifiziert → kein Gesuch', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'A. Absager' }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('mik'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)).toHaveLength(0)
  })

  it('nur „verhindert" zählt (bestätigt/offen nicht)', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'A. Absager' }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'bestätigt' as const }
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)).toHaveLength(0)
  })

  it('nennt, was ich an dem Tag schon habe — vor dem Zusagen', () => {
    /*
     * Am laufenden Stand aufgefallen: Der Betreiber sagte zu und war an dem Tag
     * längst eingeteilt. Den Hinweis gab es, aber erst **hinterher** als Toast
     * („übernommen — aber …"). Wer es vorher weiß, entscheidet anders.
     */
    const weeks = buildDemoWeeks()
    const ich = qualified('ton')
    const mid = weeks[0]!.mid
    mid.helpers.ton = [{ name: 'A. Absager' }]
    mid.helpers.mik = [{ name: displayName(ich) }, { name: '' }] // ich habe schon Mikrofon
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }
    const reqs = deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, ich, STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)
    expect(reqs).toHaveLength(1)
    expect(reqs[0]?.schonHeute.map((a) => a.text)).toContain('Mikrofone')
  })

  it('ohne andere Zuteilung an dem Tag bleibt der Hinweis leer', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'A. Absager' }]
    const reqs = deriveSubstituteReqs(weeks, DEMO_SERVICES, {
      [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const,
    }, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)
    expect(reqs[0]?.schonHeute).toEqual([])
  })

  it('der gleichnamige Bruder ist nicht ich — sein Gesuch erreicht mich', () => {
    /*
      Bis T110 durften zwei Namen gleich sein; seither verbietet es der Index
      `persons_name_eindeutig`. Über den Namen verglichen galt die Absage des
      anderen als die eigene, und das Gesuch verschwand — bei dem, der ihn am
      ehesten vertreten könnte. Die Id entscheidet; der Name am Platz ist nur
      eine Abschrift.
    */
    const weeks = buildDemoWeeks()
    const ich = qualified('ton')
    weeks[0]!.mid.helpers.ton = [{ name: displayName(ich), pid: 'p-namensvetter' }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }

    const reqs = deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, ich, STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)
    expect(reqs, 'das Gesuch des Namensvetters galt als das eigene').toHaveLength(1)
    expect(reqs[0]?.declinedBy).toBe(displayName(ich))
  })

  it('eigener verhinderter Slot erscheint nicht als Einspringen-Gesuch', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'Ersatz Person' }] // = displayName(me)
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)).toHaveLength(0)
  })

  // Gegenfälle vom 31.10.2026 — jeder neben dem Fall, in dem das Gesuch kommt.
  it('nicht für einen Gruppendienst: Die Reinigung übernimmt eine Gruppe, keine Person', () => {
    const weeks = buildDemoWeeks()
    const conf = { [helferKey('2026-09-07', 'mid', 'rein', 0)]: 'verhindert' as const }
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('rein'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)).toEqual([])
  })

  it('nicht für eine Woche, die nicht geladen ist — und nicht für einen Dienst, den es nicht mehr gibt', () => {
    const weeks = buildDemoWeeks()
    const conf = {
      [helferKey('2099-01-05', 'mid', 'ton', 0)]: 'verhindert' as const,
      [helferKey('2026-09-07', 'mid', 'gibt-es-nicht', 0)]: 'verhindert' as const,
    }
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)).toEqual([])
  })

  it('nicht für den, der in der Woche abwesend ist — am Tag danach schon', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'A. Absager' }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }
    const ich = qualified('ton')
    const am = (from: string, to: string) => buildAbsences([{ id: 'a1', personId: ich.id, userId: null, from, to, reason: '' }], weeks, STANDARD_ZEITEN)
    // Die Zusammenkunft unter der Woche liegt am Dienstag, 8. September.
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, ich, STANDARD_ZEITEN, am('2026-09-08', '2026-09-08'), VORHER)).toEqual([])
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, ich, STANDARD_ZEITEN, am('2026-09-09', '2026-09-10'), VORHER)).toHaveLength(1)
  })

  /*
   * Dieselbe Regel wie beim Server (`uebernahmeHindernis`) — sonst böte die
   * App an, was `substitute` dann abweist.
   */
  it('nicht für gestern: Wer übernimmt, kommt zur Zusammenkunft', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'A. Absager' }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }
    const danach = new Date('2026-09-09T08:00:00')
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, danach)).toEqual([])
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, qualified('ton'), STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)).toHaveLength(1)
  })

  it('nicht, wer im selben Dienst schon steht — ein zweiter Platz brächte niemanden dazu', () => {
    const weeks = buildDemoWeeks()
    const ich = qualified('ton')
    weeks[0]!.mid.helpers.ton = [{ name: 'A. Absager' }, { name: displayName(ich), pid: ich.id }]
    const conf = { [helferKey('2026-09-07', 'mid', 'ton', 0)]: 'verhindert' as const }
    expect(deriveSubstituteReqs(weeks, DEMO_SERVICES, conf, ich, STANDARD_ZEITEN, KEINE_ABWESENHEIT, VORHER)).toEqual([])
  })
})

describe('Aufgaben-Ableitung (Produktionsmodus)', () => {
  const weeks = buildDemoWeeks()

  it('leitet die Aufgaben einer Person in Programmreihenfolge ab', () => {
    const tasks = deriveMyTasks(weeks, DEMO_SERVICES, 'Simon Krüger', {}, STANDARD_ZEITEN)
    // Woche 0: Schulungsaufgabe · Woche 1: Mikrofone (We) ·
    // Woche 2: Bibellesung · Woche 3: Türordner (Gedächtnismahl)
    // Über die zusammengefügte Form geprüft: Titel und Rolle stehen getrennt,
    // weil die Anzeige sie verschieden übersetzt (MyTask.rolle).
    expect(tasks.map(aufgabenBezeichnung)).toEqual([
      // „· Schüler", seit der Gesprächsteil beide Seiten beschriftet — der
      // Partner trug seine Rolle schon immer, der Schüler stand ohne da.
      'Gespräche beginnen · Schüler',
      'Mikrofone',
      'Bibellesung · Jer 38:1-13',
      'Gedächtnismahl · Türordner',
    ])
    expect(tasks[0]!.date).toBe('Dienstag, 8. September · 19:00')
    expect(tasks[0]!.s89?.partner).toBe('Markus Ernst')
    expect(tasks[1]!.s89).toBeNull()
    expect(tasks[2]!.s89?.point).toBe('th Lektion 10')
    expect(tasks.every((t) => t.status === 'offen')).toBe(true)
    expect(deriveMyTasks(weeks, DEMO_SERVICES, '', {}, STANDARD_ZEITEN)).toEqual([])
  })

  it('setzt at aus Wochenstart + Zusammenkunftstag (Countdown); ohne start null', () => {
    // Ohne Startdatum → kein Countdown. Seit T66 ist `start` verpflichtend;
    // der leere String ist die Form fuer „aus Altbestand, noch nicht
    // nachgetragen" (die Spalte `weeks.start` traegt es).
    const leer = weeks.map((w) => ({ ...w, start: '' }))
    const ohne = deriveMyTasks(leer, DEMO_SERVICES, 'Simon Krüger', {}, { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } })
    expect(ohne[0]!.at).toBeNull()

    // Mit ISO-Startdatum: Woche 0 Schulung liegt unter der Woche (Di = Mo + 1).
    const dated = weeks.map((w) => ({ ...w, start: '2026-09-07' })) // Montag
    const mit = deriveMyTasks(dated, DEMO_SERVICES, 'Simon Krüger', {}, { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } })
    expect(mit[0]!.at).toBe(Date.parse('2026-09-08')) // Dienstag (mid = Mo + 1)
    // Aufgabe 1 ist Mikrofone am Wochenende → So = Mo + 6 (alle Wochen teilen
    // hier denselben Start, geprüft wird der Wochenend-Versatz).
    expect(mit[1]!.at).toBe(Date.parse('2026-09-13'))
  })

  it('in ERÖFFNUNG/ABSCHLUSS trägt die Rolle allein', () => {
    // Der Titel benennt dort den ganzen Block („Lied 1 · Gebet · Einleitende
    // Worte"). Wer Vorsitz hat, las bisher drei Angaben, die ihn nichts
    // angehen, und seine eigene ganz am Ende.
    const tasks = deriveMyTasks(weeks, DEMO_SERVICES, 'Manfred Albrecht', {}, STANDARD_ZEITEN)
    expect(aufgabenBezeichnung(tasks[0]!)).toBe('Vorsitz')
    // Und zwar als Rolle, nicht als Titel — sie gehört in die Sprache des
    // Lesers, der Titel in die der Versammlung.
    expect(tasks[0]).toMatchObject({ title: '', rolle: 'Vorsitz' })
  })

  it('sonst steht die Rolle hinter dem Titel', () => {
    const w = buildDemoWeeks()
    const vbs = w[0]!.mid.sections
      .flatMap((s) => s.items)
      .find((it) => !isSong(it) && it.title.startsWith('Versammlungsbibelstudium')) as PartItem
    vbs.names[0]!.name = 'Manfred Albrecht'
    delete vbs.names[0]!.pid
    const tasks = deriveMyTasks(w, DEMO_SERVICES, 'Manfred Albrecht', {}, STANDARD_ZEITEN)
    expect(tasks.map(aufgabenBezeichnung)).toContain('Versammlungsbibelstudium · Leiter')
  })

  it('ordnet Aufgaben über pid zu — Namensgleiche sehen keine fremden Aufgaben', () => {
    const w = buildDemoWeeks()
    const part = w[0]!.mid.sections.flatMap((s) => s.items).find((it) => !isSong(it)) as PartItem
    part.names[0]!.name = 'Max Muster'
    part.names[0]!.pid = 'pMax'
    // Person mit passender pid sieht die Aufgabe; gleichnamige mit anderer pid nicht.
    expect(deriveMyTasks(w, DEMO_SERVICES, 'Max Muster', {}, STANDARD_ZEITEN, 'pMax').length).toBeGreaterThan(0)
    expect(deriveMyTasks(w, DEMO_SERVICES, 'Max Muster', {}, STANDARD_ZEITEN, 'pAndere')).toEqual([])
  })

  it('übernimmt den Status aus der ConfirmationMap', () => {
    const open = deriveMyTasks(weeks, DEMO_SERVICES, 'Simon Krüger', {}, STANDARD_ZEITEN)
    const conf = { [open[0]!.id]: 'bestätigt', [open[1]!.id]: 'verhindert' } as const
    const tasks = deriveMyTasks(weeks, DEMO_SERVICES, 'Simon Krüger', conf, STANDARD_ZEITEN)
    expect(tasks.map((t) => t.status)).toEqual(['bestätigt', 'verhindert', 'offen', 'offen'])
  })
})

describe('Auto-Zuteilung Schülerteile (Partner + Geschlecht)', () => {
  const qp = (o: Partial<Record<string, boolean>>): Person['priv'] =>
    ({
      vorsitzMid: false, vorsitzWe: false, vortrag: false, gebet: false, bibellesung: false,
      leser: false, schulung: false, schulungPartner: false, studium: false, treffpunkt: false,
      ...o,
    }) as Person['priv']
  const p = (id: string, fn: string, female: boolean, role: Person['role'], priv: Person['priv']): Person => ({
    id, fn, ln: 'T', role, female, priv, grp: null,
  })

  function scenario() {
    const base = buildDemoWeeks()[0]!
    const week = {
      ...base,
      mid: {
        ...base.mid,
        helpers: { ton: [{ name: 'Bruno T' }] }, // Bruder ist schon belegt → nicht mehr frei
        sections: [
          {
            label: 'UNS IM DIENST VERBESSERN',
            farbe: 'gold' as const,
            items: [
              { iid: 'g4', num: 4, title: 'Gespräche beginnen', meta: 'Von Haus zu Haus · 3 Min.', mins: 3, names: [
                { name: '', bereichsKey: 'schulung' },
                { name: '', rolle: 'Partner', bereichsKey: 'schulungPartner' },
              ] },
              { iid: 'g6', num: 6, title: 'Vortrag', meta: '5 Min.', mins: 5, names: [{ name: '', bereichsKey: 'schulung', male: true }] },
            ],
          },
        ],
      },
    }
    const persons: Person[] = [
      p('s1', 'Sara', true, 'verkuendiger', qp({ schulung: true })),
      p('s2', 'Sonja', true, 'verkuendiger', qp({ schulung: true })),
      p('b1', 'Bruno', false, 'verkuendiger', qp({ schulung: true, [serviceQualKeyTon()]: true })),
      p('e1', 'Emil', false, 'aeltester', qp({ schulung: true })),
    ]
    return { weeks: [week], persons }
  }
  // ton-Qualikey wie in der App
  function serviceQualKeyTon() { return 'svc:ton' }

  it('Gesprächsteil: Führer + Partner gleiches Geschlecht; Vortrag männlich; Ältester zuletzt', () => {
    const { weeks, persons } = scenario()
    const res = autoAssignMeeting(weeks!, 0, 'mid', persons, DEMO_SERVICES, [], 'parts')
    const gold = res.weeks[0]!.mid.sections[0]!.items as PartItem[]
    const lead = gold[0]!.names[0]!.name
    const partner = gold[0]!.names[1]!.name
    const talk = gold[1]!.names[0]!.name
    // Führer und Partner sind die beiden Schwestern (Bruno belegt, Emil = Malus)
    expect([lead, partner].sort()).toEqual(['Sara T', 'Sonja T'])
    // Vortrag geht an den einzigen freien Bruder (Emil), nie an eine Schwester
    expect(talk).toBe('Emil T')
  })

  /*
   * Der Test darüber hat keine Zähne — und das ist erst durch die
   * Mutationsprobe herausgekommen: Nimmt man die Geschlechtsprüfung aus der
   * Auto-Zuteilung heraus, bleibt er grün. In seinem Aufbau sind die beiden
   * Schwestern ohnehin die einzigen, die übrig bleiben (Bruno am Ton, Emil mit
   * Ältesten-Malus zum männlichen Vortrag); die Regel entscheidet dort gar
   * nichts, und was nichts entscheidet, kann man auch nicht messen.
   *
   * Hier entscheidet allein sie: Der Bruder ist der Unbelasteteste und gewönne
   * jeden Vergleich — er darf nur nicht.
   */
  describe('und zwar so, dass die Regel wirklich entscheidet', () => {
    /**
     * Vorgabe: Schwester A führt, Schwester B trägt eine Last, Bruder C hat
     * keine. Deshalb steht C beim Lastvergleich vorn und käme dran, sobald die
     * Geschlechtsprüfung fehlt.
     *
     * Die Last kommt aus dem **Wochenende** derselben Woche — es zählt in
     * dasselbe Auslastungs-Fenster, sperrt aber nicht den Dienstagabend
     * (`used` gilt je Zusammenkunft).
     */
    function partnerVorgabe(fuehrer: { female: boolean }) {
      const base = buildDemoWeeks()[0]!
      const week: Week = {
        ...base,
        mid: {
          ...base.mid,
          helpers: {},
          sections: [
            {
              label: 'UNS IM DIENST VERBESSERN',
              farbe: 'gold' as const,
              items: [
                { iid: 'i44',
                  num: 4, title: 'Gespräche beginnen', meta: 'Von Haus zu Haus · 3 Min.',
                  names: [
                    { name: '', bereichsKey: 'schulung' },
                    { name: '', rolle: 'Partner', bereichsKey: 'schulungPartner' },
                  ],
                },
              ],
            },
          ],
        },
        // Belastet den zweiten gleichgeschlechtlichen Kandidaten.
        we: { ...base.we, helpers: { ton: [{ name: 'Bea T', pid: 'b' }] }, sections: [] },
      }
      const persons: Person[] = [
        // Führt: als Einzige für „schulung" freigegeben, also nie strittig.
        p('a', 'Alex', fuehrer.female, 'verkuendiger', qp({ schulung: true })),
        // Gleiches Geschlecht wie der Führer, aber belastet.
        p('b', 'Bea', fuehrer.female, 'verkuendiger', qp({ schulungPartner: true, 'svc:ton': true })),
        // Anderes Geschlecht, unbelastet — gewönne ohne die Regel.
        p('c', 'Chris', !fuehrer.female, 'verkuendiger', qp({ schulungPartner: true })),
      ]
      return { weeks: [week], persons }
    }

    const partnerVon = (fuehrer: { female: boolean }): { lead: string; partner: string } => {
      const { weeks, persons } = partnerVorgabe(fuehrer)
      const res = autoAssignMeeting(weeks, 0, 'mid', persons, DEMO_SERVICES, [], 'parts')
      const item = (res.weeks[0]!.mid.sections[0]!.items as PartItem[])[0]!
      return { lead: item.names[0]!.name, partner: item.names[1]!.name }
    }

    it('Schwester führt → Schwester als Partnerin, obwohl der Bruder freier ist', () => {
      expect(partnerVon({ female: true })).toEqual({ lead: 'Alex T', partner: 'Bea T' })
    })

    it('Bruder führt → Bruder als Partner, obwohl die Schwester freier ist', () => {
      expect(partnerVon({ female: false })).toEqual({ lead: 'Alex T', partner: 'Bea T' })
    })
  })

  /*
   * Die Zusätzliche Klasse richtet sich nach IHREM Führer (T18). Der Befund
   * betraf das Zuteilungs-Sheet und wurde dort auch geprüft
   * (`kandidaten.test.ts`); die Auto-Zuteilung machte es von jeher richtig und
   * begründet es ausdrücklich im Quelltext — nur hielt sie nichts daran fest.
   */
  describe('Zusätzliche Klasse: der Partner folgt dem Führer IHRES Raums', () => {
    it('Klasse mit Schwester als Führerin bekommt keine männliche Begleitung', () => {
      const base = buildDemoWeeks()[0]!
      const week: Week = {
        ...base,
        mid: {
          ...base.mid,
          helpers: {},
          sections: [
            {
              label: 'UNS IM DIENST VERBESSERN',
              farbe: 'gold' as const,
              items: [
                { iid: 'i43',
                  num: 4, title: 'Gespräche beginnen', meta: 'Von Haus zu Haus · 3 Min.',
                  // Hauptsaal: Bruder führt. Klasse: Schwester führt.
                  names: [
                    { name: 'Mark T', pid: 'm', bereichsKey: 'schulung' },
                    { name: '', rolle: 'Partner', bereichsKey: 'schulungPartner' },
                  ],
                  aux: [
                    { name: 'Nora T', pid: 'n', bereichsKey: 'schulung' },
                    { name: '', rolle: 'Partner', bereichsKey: 'schulungPartner' },
                  ],
                },
              ],
            },
          ],
        },
      }
      const persons: Person[] = [
        p('m', 'Mark', false, 'verkuendiger', qp({ schulung: true })),
        p('n', 'Nora', true, 'verkuendiger', qp({ schulung: true })),
        // Zwei Brüder: einer für den Hauptsaal, einer bleibt übrig. Ohne die
        // Regel füllte er die Klasse — mit ihr kommt nur die Schwester infrage.
        p('r', 'Rolf', false, 'verkuendiger', qp({ schulungPartner: true })),
        p('s', 'Sven', false, 'verkuendiger', qp({ schulungPartner: true })),
        p('t', 'Tina', true, 'verkuendiger', qp({ schulungPartner: true })),
      ]
      // Die Klasse besteht nur, wenn die Woche sie trägt (auxRatgeber).
      const weeks = syncAuxSlots([week], true)
      const res = autoAssignMeeting(weeks, 0, 'mid', persons, DEMO_SERVICES, [], 'parts')
      const item = (res.weeks[0]!.mid.sections[0]!.items as PartItem[])[0]!
      expect(item.names[1]!.name, 'Hauptsaal: Bruder führt → Bruder').toMatch(/Rolf T|Sven T/)
      expect(item.aux?.[1]!.name, 'Klasse: Schwester führt → Schwester').toBe('Tina T')
    })
  })
})

/*
 * Ein Hilfsdienst hat so viele Plätze, wie eingestellt sind. Die Zahl steht in
 * `svc.count` und wird an fünf Stellen gelesen; die Auto-Zuteilung war die
 * einzige, an der niemand nachgezählt hat. Ein Lauf, der nur den ersten Platz
 * besetzt, hätte jede Woche das halbe Mikrofon-Team offen gelassen — und das
 * Banner „offene Zuteilungen" hätte es gemeldet, ohne dass jemand die Ursache
 * gesehen hätte.
 */
describe('Auto-Zuteilung: jeder Platz eines Hilfsdienstes', () => {
  const DIENSTE: Service[] = [
    { key: 'mik', name: 'Mikrofone', count: 3, groups: false },
    { key: 'ton', name: 'Ton', count: 1, groups: false },
  ]

  function helfer(n: number): Person[] {
    return Array.from({ length: n }, (_unused, i) => ({
      id: `h${i}`, fn: `H${i}`, ln: 'Helfer', role: 'verkuendiger' as const, female: false,
      mail: '',
      priv: { ...emptyQualifications(), 'svc:mik': true, 'svc:ton': true } as Person['priv'],
    }))
  }

  it('besetzt alle drei Mikrofon-Plätze, nicht nur den ersten', () => {
    const res = autoAssignMeeting([buildImportWeek()], 0, 'mid', helfer(6), DIENSTE, [], 'helpers')
    const mik = res.weeks[0]!.mid.helpers.mik ?? []
    expect(mik.filter((s) => s.name).length).toBe(3)
    // Und niemand steht doppelt: derselbe Dienst, drei verschiedene Personen.
    expect(new Set(mik.map((s) => s.name)).size).toBe(3)
  })

  it('zu wenige Qualifizierte → der Rest bleibt offen und wird gezählt', () => {
    const res = autoAssignMeeting([buildImportWeek()], 0, 'mid', helfer(2), DIENSTE, [], 'helpers')
    const mik = res.weeks[0]!.mid.helpers.mik ?? []
    expect(mik.filter((s) => s.name).length).toBe(2)
    expect(res.offen.length).toBeGreaterThan(0)
  })
})

describe('Konfliktprüfungen (Planen)', () => {
  /**
   * Die Kennung, unter der ein Konflikt geführt wird: die Person-Id, wo es eine
   * gibt, sonst `name:<Anzeigename>`. Sie steht im Konflikt, damit der Plan
   * genau die betroffene Zuteilung hervorheben kann (T76) — bei zwei
   * Namensgleichen leuchtete über den Namen auch die falsche auf.
   */
  const kennungFuer = (name: string): string =>
    DEMO_PERSONS.find((p) => displayName(p) === name)?.id ?? `name:${name}`

  it('erkennt Abwesende, die trotzdem eingeteilt sind', () => {
    // Ulrich Lang ist vom 7. bis 13.9. weg (DEMO_ABSENCES) — das ist Woche 0,
    // und dort ist er Eingangsordner (mid). Prüft zugleich, dass aus dem
    // gespeicherten Datum wieder die richtige Woche wird.
    const weeks = buildDemoWeeks()
    const abwesend = buildAbsences(DEMO_ABSENCES, weeks, CONGREGATION.times)
    const conflicts = weekConflicts(weeks, 0, DEMO_PERSONS, DEMO_SERVICES, undefined, abwesend)
    expect(conflicts).toContainEqual({ kind: 'absent', name: 'Ulrich Lang', kennung: kennungFuer('Ulrich Lang'), tab: 'mid' })
  })

  it('meldet niemanden abwesend, dessen Zeitraum die Woche nicht trifft', () => {
    const weeks = buildDemoWeeks()
    const abwesend = buildAbsences(DEMO_ABSENCES, weeks, CONGREGATION.times)
    // Woche 1 gehört Niklas Feld; Ulrich Lang darf dort nicht auftauchen.
    const conflicts = weekConflicts(weeks, 1, DEMO_PERSONS, DEMO_SERVICES, undefined, abwesend)
    expect(conflicts.some((c) => c.kind === 'absent' && c.name === 'Ulrich Lang')).toBe(false)
  })

  it('erkennt, wer zugleich im Hauptsaal und in der Zusätzlichen Klasse steht', () => {
    /*
      **Zwei Räume zur selben Zeit.**

      `meetingPartNames` zählt beide Räume zusammen, und der Kommentar dort
      nennt genau diesen Fall als den, den die Prüfung finden soll. Sie fand
      ihn nicht: Zwei Programmpunkte sind bewusst kein Konflikt (Vorsitz und
      Anfangsgebet) — und damit fiel auch der durch, der in beiden Räumen
      steht.

      Die Automatik verhindert es seit je (`autoassign.klasse.test.ts`), von
      Hand blieb es möglich. Erst die zweite Platzreihe hat den Fall überhaupt
      geschaffen.
    */
    const person: Person = {
      id: 'p-zwei', fn: 'Kim', ln: 'Sommer', role: 'verkuendiger',
      priv: emptyQualifications(),
    }
    const item = {
      iid: 'i1',
      title: 'Gespräche beginnen',
      names: [{ name: 'Kim Sommer', pid: 'p-zwei', bereichsKey: 'schulung' }],
    } as unknown as PartItem
    const roh = {
      range: '', book: '', start: '2026-09-07', 
      mid: { date: '', end: '', sections: [{ label: 'X', farbe: 'gold', items: [item] }], helpers: {} },
      we: { date: '', end: '', sections: [], helpers: {} },
    } as unknown as Week
    const week = syncAuxSlots([roh], true)[0]!
    const klassenPlatz = (week.mid.sections[0]!.items[0] as PartItem).aux![0]!
    klassenPlatz.name = 'Kim Sommer'
    klassenPlatz.pid = 'p-zwei'

    const conflicts = weekConflicts([week], 0, [person], [], 'mid')
    expect(conflicts).toEqual([
      { kind: 'double', name: 'Kim Sommer', kennung: 'p-zwei', tab: 'mid', count: 2 },
    ])
  })

  it('der Ratgeber kann nicht zugleich Schüler seiner eigenen Klasse sein', () => {
    /*
      Der Ratgeber begleitet die **ganze Reihe** seiner Klasse — er ist die
      eine Zuteilung, die jede andere im selben Raum ausschließt. Die Automatik
      hält das seit je ein (`used` kennt den Ratgeber-Platz), von Hand blieb es
      möglich: Der Ratgeber steht in der Ansicht **neben** dem Programm, nicht
      darin, und wer ihn dort einträgt, sieht die Klasse gerade nicht.

      Bis hierher meldete die Prüfung nichts: Zwei Programmpunkte sind bewusst
      kein Konflikt, und der Ratgeber ist einer davon.
    */
    const person: Person = {
      id: 'p-rat', fn: 'Rat', ln: 'Geber', role: 'aeltester',
      priv: emptyQualifications(),
    }
    const item = {
      iid: 'i1',
      title: 'Gespräche beginnen',
      names: [{ name: '', bereichsKey: 'schulung' }],
    } as unknown as PartItem
    const roh = {
      range: '', book: '', start: '2026-09-07', 
      mid: { date: '', end: '', sections: [{ label: 'X', farbe: 'gold', items: [item] }], helpers: {} },
      we: { date: '', end: '', sections: [], helpers: {} },
    } as unknown as Week
    const week = syncAuxSlots([roh], true)[0]!
    // Er steht als Ratgeber **und** als Schüler in derselben Klasse.
    week.mid.auxRatgeber = { name: 'Rat Geber', pid: 'p-rat', rolle: 'Ratgeber', bereichsKey: 'ratgeber' }
    const klassenPlatz = (week.mid.sections[0]!.items[0] as PartItem).aux![0]!
    klassenPlatz.name = 'Rat Geber'
    klassenPlatz.pid = 'p-rat'

    expect(weekConflicts([week], 0, [person], [], 'mid')).toEqual([
      { kind: 'double', name: 'Rat Geber', kennung: 'p-rat', tab: 'mid', count: 2 },
    ])
  })

  it('… und ebenso wenig zugleich im Hauptsaal stehen', () => {
    const person: Person = {
      id: 'p-rat', fn: 'Rat', ln: 'Geber', role: 'aeltester',
      priv: emptyQualifications(),
    }
    const item = {
      iid: 'i1',
      title: 'Gespräche beginnen',
      names: [{ name: 'Rat Geber', pid: 'p-rat', bereichsKey: 'schulung' }],
    } as unknown as PartItem
    const roh = {
      range: '', book: '', start: '2026-09-07', 
      mid: { date: '', end: '', sections: [{ label: 'X', farbe: 'gold', items: [item] }], helpers: {} },
      we: { date: '', end: '', sections: [], helpers: {} },
    } as unknown as Week
    const week = syncAuxSlots([roh], true)[0]!
    week.mid.auxRatgeber = { name: 'Rat Geber', pid: 'p-rat', rolle: 'Ratgeber', bereichsKey: 'ratgeber' }

    expect(weekConflicts([week], 0, [person], [], 'mid')).toHaveLength(1)
  })

  it('und der Hilfsdienst-Hinweis daneben bleibt bestehen', () => {
    /*
      Die beiden Meldungen sagen Verschiedenes: „ist n× in einer
      Zusammenkunft" nennt die Menge, „Aufgabe und Hilfsdienst zugleich" die
      Art — und der Planer löst beides unterschiedlich auf. Der neue
      Raumkonflikt stand in einem `else if` davor und verdrängte die zweite.
    */
    const person: Person = {
      id: 'p-zwei', fn: 'Kim', ln: 'Sommer', role: 'verkuendiger',
      priv: emptyQualifications(),
    }
    const item = {
      iid: 'i1',
      title: 'Gespräche beginnen',
      names: [{ name: 'Kim Sommer', pid: 'p-zwei', bereichsKey: 'schulung' }],
    } as unknown as PartItem
    const roh = {
      range: '', book: '', start: '2026-09-07', 
      mid: {
        date: '', end: '',
        sections: [{ label: 'X', farbe: 'gold', items: [item] }],
        helpers: { mik: [{ name: 'Kim Sommer', pid: 'p-zwei' }] },
      },
      we: { date: '', end: '', sections: [], helpers: {} },
    } as unknown as Week
    const week = syncAuxSlots([roh], true)[0]!
    // Zusätzlich in der Klasse — damit steht er in beiden Räumen.
    const klassenPlatz = (week.mid.sections[0]!.items[0] as PartItem).aux![0]!
    klassenPlatz.name = 'Kim Sommer'
    klassenPlatz.pid = 'p-zwei'

    const dienste: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 1, groups: false }]
    const arten = weekConflicts([week], 0, [person], dienste, 'mid').map((c) => c.kind)
    expect(arten, 'die Hilfsdienst-Warnung fiel weg').toContain('helperTask')
    expect(arten).toContain('double')
  })

  it('zwei Punkte im SELBEN Raum bleiben in Ordnung (Vorsitz und Gebet)', () => {
    // Die Gegenprobe: Der neue Hinweis darf nicht zum Dauerbrenner werden.
    const person: Person = {
      id: 'p-eins', fn: 'Vor', ln: 'Sitz', role: 'verkuendiger',
      priv: emptyQualifications(),
    }
    const item = {
      iid: 'i1',
      title: 'Lied · Gebet · Einleitende Worte',
      names: [
        { name: 'Vor Sitz', pid: 'p-eins', rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' },
        { name: 'Vor Sitz', pid: 'p-eins', rolle: 'Gebet', bereichsKey: 'gebet' },
      ],
    } as unknown as PartItem
    const week = {
      range: '', book: '', start: '2026-09-07', 
      mid: { date: '', end: '', sections: [{ label: 'ERÖFFNUNG', farbe: 'neutral', items: [item] }], helpers: {} },
      we: { date: '', end: '', sections: [], helpers: {} },
    } as unknown as Week

    expect(weekConflicts([week], 0, [person], [], 'mid')).toEqual([])
  })

  /* ---- Zur Zeit der Klasse, im selben Punkt, als Paar --------------------- */

  const leute = {
    anna: { id: 'p-anna', fn: 'Anna', ln: 'Acker', role: 'verkuendiger', female: true, priv: emptyQualifications() } as Person,
    bernd: { id: 'p-bernd', fn: 'Bernd', ln: 'Bauer', role: 'verkuendiger', priv: emptyQualifications() } as Person,
    carl: { id: 'p-carl', fn: 'Carl', ln: 'Christ', role: 'aeltester', priv: emptyQualifications() } as Person,
  }
  const am = (p: Person) => ({ name: `${p.fn} ${p.ln}`, pid: p.id })
  /**
   * Eine Zusammenkunft mit Vorsitz, einem Schülerteil (Führer + Partner) und
   * einem Vortrag danach — „Unser Leben als Christ", nicht neben der Klasse.
   */
  function mitKlasse(): Week {
    const roh = {
      range: '', book: '', start: '2026-09-07',
      mid: {
        date: '', end: '', helpers: {},
        sections: [
          { label: 'ERÖFFNUNG', farbe: 'neutral', items: [{ iid: 'e1', title: 'Lied · Gebet · Einleitende Worte', names: [{ name: '', rolle: 'Vorsitz', bereichsKey: 'vorsitzMid' }] }] },
          {
            label: 'UNS IM DIENST VERBESSERN', farbe: 'gold',
            items: [{ iid: 'g1', title: 'Gespräche beginnen', names: [{ name: '', bereichsKey: 'schulung' }, { name: '', rolle: 'Partner', bereichsKey: 'schulungPartner' }] }],
          },
          { label: 'UNSER LEBEN ALS CHRIST', farbe: 'rot', items: [{ iid: 'l1', title: 'Vortrag', names: [{ name: '', bereichsKey: 'leben' }] }] },
        ],
      },
      we: { date: '', end: '', sections: [], helpers: {} },
    } as unknown as Week
    return syncAuxSlots([roh], true)[0]!
  }
  const punkt = (w: Week, si: number) => w.mid.sections[si]!.items[0] as PartItem

  it('wer erst nach der Klasse im Hauptsaal einen Vortrag hält, steht nicht zur selben Zeit in zwei Räumen', () => {
    const w = mitKlasse()
    punkt(w, 1).aux![0] = { ...punkt(w, 1).aux![0]!, ...am(leute.carl) }
    punkt(w, 2).names[0] = { ...punkt(w, 2).names[0]!, ...am(leute.carl) }
    expect(weekConflicts([w], 0, Object.values(leute), [], 'mid')).toEqual([])
  })

  it('der Ratgeber mit einem Vortrag nach der Klasse ebenso', () => {
    const w = mitKlasse()
    w.mid.auxRatgeber = { ...w.mid.auxRatgeber!, ...am(leute.carl) }
    punkt(w, 2).names[0] = { ...punkt(w, 2).names[0]!, ...am(leute.carl) }
    expect(weekConflicts([w], 0, Object.values(leute), [], 'mid')).toEqual([])
  })

  it('der Vorsitz führt durch die Schülerteile — in der Klasse dazu stünde er doppelt', () => {
    const w = mitKlasse()
    punkt(w, 0).names[0] = { ...punkt(w, 0).names[0]!, ...am(leute.carl) }
    punkt(w, 1).aux![0] = { ...punkt(w, 1).aux![0]!, ...am(leute.carl) }
    expect(weekConflicts([w], 0, Object.values(leute), [], 'mid')).toEqual([
      { kind: 'double', name: 'Carl Christ', kennung: 'p-carl', tab: 'mid', count: 2 },
    ])
  })

  it('wer im selben Punkt Führer und Partner ist, steht doppelt da', () => {
    const w = mitKlasse()
    punkt(w, 1).names[0] = { ...punkt(w, 1).names[0]!, ...am(leute.bernd) }
    punkt(w, 1).names[1] = { ...punkt(w, 1).names[1]!, ...am(leute.bernd) }
    expect(weekConflicts([w], 0, Object.values(leute), [], 'mid')).toEqual([
      { kind: 'double', name: 'Bernd Bauer', kennung: 'p-bernd', tab: 'mid', count: 2 },
    ])
  })

  it('ein Paar, das nicht zueinander passt, nennt die Prüfung — mit beiden Namen', () => {
    const w = mitKlasse()
    punkt(w, 1).names[0] = { ...punkt(w, 1).names[0]!, ...am(leute.anna) }
    punkt(w, 1).names[1] = { ...punkt(w, 1).names[1]!, ...am(leute.bernd) }
    expect(weekConflicts([w], 0, Object.values(leute), [], 'mid')).toEqual([
      // Nur am Platz des Partners (`platz`) — sein Hilfsdienst steht nicht in Frage.
      { kind: 'partner', name: 'Bernd Bauer', kennung: 'p-bernd', tab: 'mid', zu: 'Anna Acker', platz: punktKey('2026-09-07', 'mid', 'g1', 1, false) },
    ])
  })

  it('aus demselben Haushalt passt das Paar — und die Klasse prüft ihr eigenes', () => {
    const w = mitKlasse()
    const familie = [{ ...leute.anna, fam: 'h1' }, { ...leute.bernd, fam: 'h1' }, leute.carl]
    punkt(w, 1).names[0] = { ...punkt(w, 1).names[0]!, ...am(leute.anna) }
    punkt(w, 1).names[1] = { ...punkt(w, 1).names[1]!, ...am(leute.bernd) }
    expect(weekConflicts([w], 0, familie, [], 'mid')).toEqual([])
    // In der Klasse dasselbe Paar ohne Haushalt: nur dort die Meldung.
    punkt(w, 1).aux![0] = { ...punkt(w, 1).aux![0]!, ...am(leute.anna) }
    punkt(w, 1).aux![1] = { ...punkt(w, 1).aux![1]!, ...am(leute.carl) }
    expect(weekConflicts([w], 0, familie, [], 'mid')).toEqual([
      // Anna steht in beiden Räumen — und Carl passt nicht zu ihr.
      { kind: 'double', name: 'Anna Acker', kennung: 'p-anna', tab: 'mid', count: 2 },
      { kind: 'partner', name: 'Carl Christ', kennung: 'p-carl', tab: 'mid', zu: 'Anna Acker', platz: punktKey('2026-09-07', 'mid', 'g1', 1, true) },
    ])
  })

  it('erkennt Helfer + Aufgabe am selben Tag (helperTask)', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'Manfred Albrecht' }] // ist schon Vorsitz (Programmpunkt) in derselben ZK
    const conflicts = weekConflicts(weeks, 0, DEMO_PERSONS, DEMO_SERVICES)
    expect(conflicts).toContainEqual({ kind: 'helperTask', name: 'Manfred Albrecht', kennung: kennungFuer('Manfred Albrecht'), tab: 'mid' })
  })

  it('erkennt zwei Hilfsdienste am selben Tag (double)', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [{ name: 'Xaver Testhelfer' }] // nur Hilfsdienste, kein Programmpunkt
    weeks[0]!.mid.helpers.mik = [{ name: 'Xaver Testhelfer' }, { name: '' }]
    const conflicts = weekConflicts(weeks, 0, DEMO_PERSONS, DEMO_SERVICES)
    expect(conflicts).toContainEqual({ kind: 'double', name: 'Xaver Testhelfer', kennung: 'name:Xaver Testhelfer', tab: 'mid', count: 2 })
  })

  it('Aufgabe und zwei Hilfsdienste: beide Meldungen, nicht nur eine (16.10.2026)', () => {
    // Die Doppelung der Hilfsdienste hing per `else` an der Hilfsdienst-Warnung:
    // Wer Vorsitz hatte und zugleich Ton und Mikrofon, bekam nur „Aufgabe und
    // Hilfsdienst" — die zwei Hilfsdienste fielen weg, obwohl der Kopf sagt,
    // dass die beiden Meldungen einander nicht ausschließen (Review, Daten F8).
    const weeks = buildDemoWeeks()
    const woche = weeks[0]!
    woche.mid.helpers.ton = [{ name: 'Manfred Albrecht' }] // ist schon Vorsitz
    woche.mid.helpers.mik = [{ name: 'Manfred Albrecht' }, { name: '' }]
    const conflicts = weekConflicts(weeks, 0, DEMO_PERSONS, DEMO_SERVICES)
    const kennung = kennungFuer('Manfred Albrecht')
    expect(conflicts).toContainEqual({ kind: 'helperTask', name: 'Manfred Albrecht', kennung, tab: 'mid' })
    expect(conflicts).toContainEqual({ kind: 'double', name: 'Manfred Albrecht', kennung, tab: 'mid', count: 2 })
  })

  it('meldet zwei Programmpunkte (z. B. Vorsitz + Anfangsgebet) NICHT als Konflikt', () => {
    const weeks = buildDemoWeeks()
    // ERÖFFNUNG-Programmpunkt: beide Slots (Vorsitz + Gebet) auf dieselbe Person.
    const opening = weeks[0]!.mid.sections[0]!.items[0] as PartItem
    opening.names[0]!.name = 'Doppel Aufgabe'
    opening.names[1]!.name = 'Doppel Aufgabe'
    const conflicts = weekConflicts(weeks, 0, DEMO_PERSONS, DEMO_SERVICES)
    expect(conflicts.some((c) => c.name === 'Doppel Aufgabe')).toBe(false)
  })

  it('mit tab=mid erscheinen keine Wochenend-Konflikte (und umgekehrt)', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.we.helpers.ton = [{ name: 'Nur Wochenende' }]
    weeks[0]!.we.helpers.mik = [{ name: 'Nur Wochenende' }, { name: '' }] // 2 Hilfsdienste am WE
    const mid = weekConflicts(weeks, 0, DEMO_PERSONS, DEMO_SERVICES, 'mid')
    expect(mid.some((c) => c.name === 'Nur Wochenende')).toBe(false)
    const we = weekConflicts(weeks, 0, DEMO_PERSONS, DEMO_SERVICES, 'we')
    expect(we).toContainEqual({ kind: 'double', name: 'Nur Wochenende', kennung: 'name:Nur Wochenende', tab: 'we', count: 2 })
  })

  it('meldet Wochen in Folge überhaupt nicht mehr (T81)', () => {
    /*
     * Bis T81 gab es hier die „Serie": drei Wochen am Stück eingeteilt = eine
     * Meldung. Sie ist gestrichen, weil sie in einer kleinen Versammlung fast
     * immer stand und die Meldungen daneben zudeckte. Dieser Test hält die
     * Streichung fest — er wird rot, sobald jemand die Serie zurückholt.
     *
     * Drei Wochen, dazu eine leere vierte: Die alte Prüfung meldete nur, wenn
     * die Serie kürzer war als der geladene Zeitraum. Ohne die vierte Woche
     * bliebe die Meldung also auch früher schon aus, und der Test prüfte nichts.
     */
    const weeks = buildDemoWeeks()
    for (const wi of [0, 1, 2]) (weeks[wi]!.mid.sections[0]!.items[0] as PartItem).names[0]!.name = 'R. Serie'
    ;(weeks[3]!.mid.sections[0]!.items[0] as PartItem).names[0]!.name = ''
    expect(weekConflicts(weeks, 1, [], DEMO_SERVICES).some((c) => c.name === 'R. Serie')).toBe(false)
  })

  it('meldet externe Redner und Gruppen-Rotation nicht', () => {
    // Woche 2: Kreisaufseher K. Wagner mehrfach, Reinigung als Gruppe
    const weeks = buildDemoWeeks()
    const conflicts = weekConflicts(weeks, 2, DEMO_PERSONS, DEMO_SERVICES)
    expect(conflicts.some((c) => c.name === 'K. Wagner')).toBe(false)
    expect(conflicts.some((c) => c.name.startsWith('Gruppe'))).toBe(false)
  })
})

describe('assignmentsInMeeting (Doppelbelegungs-Hinweis)', () => {
  const meeting: Meeting = {
    date: '',
    end: '',
    sections: [
      {
        label: 'ERÖFFNUNG',
        farbe: 'neutral',
        items: [{ iid: 'i42', title: 'Einleitende Worte', names: [{ name: 'A. Muster', rolle: 'Vorsitz' }] }],
      },
      {
        label: 'SCHÄTZE',
        farbe: 'petrol',
        items: [{ iid: 'i41', title: 'Nach geistigen Schätzen graben', names: [{ name: 'B. Test' }] }],
      },
    ],
    helpers: { mik: [{ name: 'A. Muster' }, { name: '' }], rein: [{ name: 'Gruppe 1' }] },
  }
  const services: Service[] = [
    { key: 'mik', name: 'Mikrofone', count: 2, groups: false },
    { key: 'rein', name: 'Reinigung', count: 1, groups: true },
  ]

  it('listet Rolle und Hilfsdienst einer Person am selben Tag', () => {
    const res = assignmentsInMeeting(meeting, alsPerson('A. Muster'), services)
    expect(res).toEqual([
      { text: 'Vorsitz', lang: 'u' },
      { text: 'Mikrofone', lang: 'u' },
    ])
  })

  it('nutzt den Titel, wenn der Slot keine Rolle hat', () => {
    expect(assignmentsInMeeting(meeting, alsPerson('B. Test'), services)).toEqual([
      { text: 'Nach geistigen Schätzen graben', lang: 'p' },
    ])
  })

  it('blendet den gerade bearbeiteten Slot aus', () => {
    // Bearbeitet wird der Mikrofon-Slot 0 → dieser darf nicht als „schon zugeteilt“ erscheinen
    const exclude = { kind: 'helper', wi: 0, tab: 'mid', svc: 'mik', pos: 0, label: '', priv: null, groups: false } as const
    expect(assignmentsInMeeting(meeting, alsPerson('A. Muster'), services, exclude)).toEqual([
      { text: 'Vorsitz', lang: 'u' },
    ])
  })

  it('liefert nichts für einen unbeteiligten Namen', () => {
    expect(assignmentsInMeeting(meeting, alsPerson('X. Fremd'), services)).toEqual([])
  })
})

describe('helperWorkload zählt nur bis zur eingestellten Platzzahl (T21)', () => {
  // Reduziert der Planer die Plätze, bleiben die Namen dahinter in den
  // Wochendaten stehen. Die Aufgabe verschwand dann aus „Meine Aufgaben",
  // zählte aber weiter als Last — die Auto-Zuteilung mied die Person weiterhin.
  const woche = (): Week => ({
    range: '',
    book: '', start: '2026-09-07',
    
    mid: { date: '', end: '', sections: [], helpers: { mik: [{ name: 'Anna' }, { name: 'Bert' }] } },
    we: { date: '', end: '', sections: [], helpers: {} },
  })
  const dienst = (count: number): Service => ({ key: 'mik', name: 'Mikrofone', count, groups: false })

  it('ohne services wie bisher alle Einträge', () => {
    expect(helperWorkload([woche()], alsPerson('Bert'))).toBe(1)
  })

  it('mit zwei Plätzen zählen beide', () => {
    expect(helperWorkload([woche()], alsPerson('Anna'), [dienst(2)])).toBe(1)
    expect(helperWorkload([woche()], alsPerson('Bert'), [dienst(2)])).toBe(1)
  })

  it('nach dem Kürzen auf einen Platz zählt der zweite nicht mehr', () => {
    expect(helperWorkload([woche()], alsPerson('Anna'), [dienst(1)])).toBe(1)
    expect(helperWorkload([woche()], alsPerson('Bert'), [dienst(1)])).toBe(0)
  })

  it('ein gelöschter Dienst zählt gar nicht mehr', () => {
    expect(helperWorkload([woche()], alsPerson('Anna'), [])).toBe(0)
  })
})

describe('Zuordnung über die Person-Id statt über den Namen', () => {
  /** Zwei verschiedene Personen mit identischem Anzeigenamen. */
  const a = alsPerson('Anton Muster')
  const b = { ...alsPerson('Anton Muster'), id: 'zwilling' }

  function wocheMitBeiden(): Week[] {
    const weeks = buildDemoWeeks()
    const item = weeks[0]!.mid.sections[0]!.items.find((x) => !isSong(x)) as PartItem
    item.names[0] = { ...item.names[0], name: 'Anton Muster', pid: a.id }
    item.names[1] = { ...item.names[1], name: 'Anton Muster', pid: b.id }
    return weeks
  }

  it('assignmentsInMeeting zeigt jedem nur die eigene Zuteilung', () => {
    // Über den Namen gesucht hätte jeder beide gesehen — und der Hinweis
    // „heute schon zugeteilt" hätte fälschlich gewarnt.
    const weeks = wocheMitBeiden()
    expect(assignmentsInMeeting(weeks[0]!.mid, a, DEMO_SERVICES)).toHaveLength(1)
    expect(assignmentsInMeeting(weeks[0]!.mid, b, DEMO_SERVICES)).toHaveLength(1)
  })

  it('weekConflicts meldet keine Doppelbelegung, wo zwei Personen stehen', () => {
    const weeks = wocheMitBeiden()
    // Beide sind Hilfsdienst-frei; über den Namen gezählt sähe es nach
    // „zweimal derselbe" aus.
    const doppelt = weekConflicts(weeks, 0, [a, b], DEMO_SERVICES, 'mid').filter(
      (c) => c.kind === 'double' || c.kind === 'helperTask',
    )
    expect(doppelt).toEqual([])
  })

  it('weekConflicts meldet nur den wirklich abwesenden der beiden', () => {
    const weeks = wocheMitBeiden()
    const abwesend = new Set([`${b.id}|0|mid`])
    const absent = weekConflicts(weeks, 0, [a, b], DEMO_SERVICES, 'mid', abwesend).filter(
      (c) => c.kind === 'absent',
    )
    expect(absent).toHaveLength(1)
  })
})

describe('Auto-Zuteilung unterscheidet Namensgleiche', () => {
  it('besetzt zwei Plätze mit zwei Gleichnamigen — nicht nur einen', () => {
    // `used` sperrt, wer in dieser Zusammenkunft schon dran ist. Über den
    // Namen geführt galten zwei verschiedene Personen als eine: der zweite
    // Platz blieb offen, obwohl jemand da war.
    const schueler = (id: string): Person => ({
      id, fn: 'Anton', ln: 'Muster', role: 'verkuendiger', female: false, 
      priv: { ...emptyQualifications(), schulung: true },
    })
    const zwillinge = [schueler('p-eins'), schueler('p-zwei')]
    const weeks = [buildImportWeek()]
    const { weeks: next } = autoAssignMeeting(weeks, 0, 'mid', zwillinge, [], [], 'parts')

    const besetzt = next[0]!.mid.sections
      .flatMap((s) => s.items.flatMap((it) => ('names' in it ? it.names : [])))
      .filter((n) => n.name)
    // Zwei Personen → zwei Plätze (Führer und Partner desselben Punktes).
    // Über den Namen geführt galten beide als eine: `used` sperrte nach dem
    // ersten Platz, und alles Weitere blieb offen.
    expect(besetzt.length).toBe(2)
    expect(new Set(besetzt.map((n) => n.pid))).toEqual(new Set(['p-eins', 'p-zwei']))
  })

  it('erkennt an einem schon belegten Platz die richtige der beiden Personen', () => {
    // Hier entscheidet der Auflöser: `used` wird aus den VORHANDENEN Slots
    // gefüllt. Löst er den belegten Platz über den Namen auf, landet die
    // falsche der beiden Personen darin — die schon Eingeteilte gilt als frei
    // und bekommt einen zweiten Platz, die andere bleibt außen vor.
    const schueler = (id: string): Person => ({
      id, fn: 'Anton', ln: 'Muster', role: 'verkuendiger', female: false, 
      priv: { ...emptyQualifications(), schulung: true },
    })
    const zwillinge = [schueler('p-eins'), schueler('p-zwei')]
    const weeks = [buildImportWeek()]
    // Ersten Schülerteil-Platz vorbelegen — ausdrücklich mit p-eins.
    for (const sec of weeks[0]!.mid.sections) {
      const treffer = sec.items.find(
        (it) => 'names' in it && it.names.some((n) => n.bereichsKey === 'schulung'),
      )
      if (!treffer || !('names' in treffer)) continue
      const slot = treffer.names.find((n) => n.bereichsKey === 'schulung')!
      slot.name = 'Anton Muster'
      slot.pid = 'p-eins'
      break
    }
    const { weeks: next } = autoAssignMeeting(weeks, 0, 'mid', zwillinge, [], [], 'parts')
    const besetzt = next[0]!.mid.sections
      .flatMap((sec) => sec.items.flatMap((it) => ('names' in it ? it.names : [])))
      .filter((n) => n.name)
    const proPerson = besetzt.reduce<Record<string, number>>((acc, n) => {
      acc[n.pid ?? '?'] = (acc[n.pid ?? '?'] ?? 0) + 1
      return acc
    }, {})
    expect(proPerson['p-eins'], JSON.stringify(proPerson)).toBe(1)
    expect(proPerson['p-zwei'], JSON.stringify(proPerson)).toBe(1)
  })
})

/*
 * Niemand kann zur selben Zeit in zwei Räumen sein.
 *
 * Die `used`-Menge wurde lange nur aus `item.names` gefüllt — dem Hauptsaal.
 * Wer von Hand in die Zusätzliche Klasse eingeteilt war, fehlte darin und bekam
 * vom nächsten Lauf zusätzlich einen Platz im Hauptsaal; dasselbe galt für
 * einen schon eingeteilten Ratgeber. Auffallen konnte es kaum: die Klasse steht
 * in der Ansicht neben dem Hauptsaal, nicht darin.
 */
describe('Auto-Zuteilung: beide Räume teilen sich die belegten Personen', () => {
  const vielseitig = (id: string): Person => {
    const priv = { ...emptyQualifications() } as unknown as Record<string, boolean>
    for (const k of Object.keys(priv)) privSetzen(priv, k, true)
    priv.ratgeber = true
    return {
      id, fn: 'V' + id, ln: 'N' + id, role: 'verkuendiger', female: false, 
      priv: priv as unknown as Person['priv'],
    }
  }

  /** Alle Plätze der Zusammenkunft, auf denen diese pid steht. */
  const belegungen = (week: Week, pid: string): string[] => {
    const m = week.mid
    const out: string[] = []
    if (m.auxRatgeber?.pid === pid) out.push('ratgeber')
    m.sections.forEach((s, si) =>
      s.items.forEach((item, ii) => {
        if (isSong(item)) return
        item.names.forEach((n, ni) => { if (n.pid === pid) out.push(`hauptsaal|${si}|${ii}|${ni}`) })
        ;(item.aux ?? []).forEach((n, ni) => { if (n.pid === pid) out.push(`klasse|${si}|${ii}|${ni}`) })
      }),
    )
    for (const [k, arr] of Object.entries(m.helpers)) {
      arr.forEach((n, i) => { if (n.pid === pid) out.push(`helfer|${k}|${i}`) })
    }
    return out
  }

  it('wer in der Zusätzlichen Klasse steht, bekommt keinen zweiten Platz', () => {
    const pool = [vielseitig('x'), vielseitig('a'), vielseitig('b')]
    let weeks = syncAuxSlots([buildImportWeek()], true)
    const ziel = weeks[0]!.mid.sections
      .flatMap((s) => s.items)
      .find((i) => !isSong(i) && (i.aux?.length ?? 0) > 0) as PartItem
    ziel.aux![0] = { ...ziel.aux![0]!, name: displayName(pool[0]!), pid: 'x' }

    weeks = autoAssignMeeting(weeks, 0, 'mid', pool, DEMO_SERVICES, [], 'all').weeks
    // Genau der eine Platz, den der Planer gesetzt hat — kein zweiter dazu.
    const wo = belegungen(weeks[0]!, 'x')
    expect(wo, wo.join(' + ')).toHaveLength(1)
    expect(wo[0]).toMatch(/^klasse\|/)
  })

  it('ein bereits eingeteilter Ratgeber bekommt keinen zweiten Platz', () => {
    const pool = [vielseitig('y'), vielseitig('a'), vielseitig('b')]
    let weeks = syncAuxSlots([buildImportWeek()], true)
    weeks[0]!.mid.auxRatgeber = {
      ...weeks[0]!.mid.auxRatgeber!, name: displayName(pool[0]!), pid: 'y',
    }
    weeks = autoAssignMeeting(weeks, 0, 'mid', pool, DEMO_SERVICES, [], 'all').weeks
    expect(belegungen(weeks[0]!, 'y')).toEqual(['ratgeber'])
  })
})

/*
 * Auch hier läuft jede Funktion die Kette Woche → Zusammenkunft → Abschnitt →
 * Punkt → Platz ab, und jedes Glied kann fehlen: eine Lücke im geladenen
 * Fenster (T35), ein Punkt, den die Kreisaufseher-Woche entfernt hat (T62),
 * eine Auswahl, die noch auf die alte Struktur zeigt. Vorher warf der Zugriff
 * — im Reducer, also mit der ganzen Ansicht im Schlepptau (T42).
 */
describe('Auswahl, die ins Leere zeigt', () => {
  const WEIT_DRAUSSEN = 99
  const teilAuswahl = (over: Record<string, unknown> = {}) =>
    ({
      kind: 'part' as const, wi: 0, tab: 'mid' as const, si: 0, ii: 0, ni: 0,
      priv: null, groups: false, label: 'X', ...over,
    })

  it('slotValue liefert "" statt zu werfen', () => {
    const weeks = buildDemoWeeks()
    expect(slotValue(weeks, teilAuswahl({ wi: WEIT_DRAUSSEN }))).toBe('')
    expect(slotValue(weeks, teilAuswahl({ si: WEIT_DRAUSSEN }))).toBe('')
    expect(slotValue(weeks, teilAuswahl({ ii: WEIT_DRAUSSEN }))).toBe('')
  })

  it('assignSlot gibt die Wochen unverändert zurück', () => {
    const weeks = buildDemoWeeks()
    expect(assignSlot(weeks, teilAuswahl({ wi: WEIT_DRAUSSEN }), 'Anna')).toBe(weeks)
    expect(assignSlot(weeks, teilAuswahl({ si: WEIT_DRAUSSEN }), 'Anna')).toBe(weeks)
    expect(assignSlot(weeks, teilAuswahl({ ni: WEIT_DRAUSSEN }), 'Anna')).toBe(weeks)
  })

  it('buildS89ForSlot liefert null statt zu werfen', () => {
    const weeks = buildDemoWeeks()
    expect(buildS89ForSlot(weeks, teilAuswahl({ wi: WEIT_DRAUSSEN }), STANDARD_ZEITEN)).toBeNull()
    expect(buildS89ForSlot(weeks, teilAuswahl({ si: WEIT_DRAUSSEN }), STANDARD_ZEITEN)).toBeNull()
  })

  it('autoAssignMeeting zählt null', () => {
    const weeks = buildDemoWeeks()
    const auto = autoAssignMeeting(weeks, WEIT_DRAUSSEN, 'mid', DEMO_PERSONS, DEMO_SERVICES)
    expect(auto.count).toBe(0)
    expect(auto.weeks).toBe(weeks)
  })

  it('weekConflicts auf eine Woche außerhalb meldet nichts', () => {
    const weeks = buildDemoWeeks()
    expect(weekConflicts(weeks, WEIT_DRAUSSEN, DEMO_PERSONS, DEMO_SERVICES)).toEqual([])
  })

  it('die vorhandene Stelle bleibt bedienbar — die Prüfung sperrt nichts zu', () => {
    const weeks = buildDemoWeeks()
    const sel = teilAuswahl({ si: 1, ii: 1 })
    const nach = assignSlot(weeks, sel, 'Anna Beispiel')
    expect(nach).not.toBe(weeks)
    expect(slotValue(nach, sel)).toBe('Anna Beispiel')
  })

  /*
   * **Dieselbe Besetzung noch einmal: dieselben Wochen** (16.10.2026). Wer im
   * Blatt dieselbe Person erneut antippte, bekam eine neue, gleiche Woche, und
   * die ging hinaus. Jedes Schreiben hebt ihren Stand; die nächste Änderung
   * eines anderen Planers an ihr galt dann als Konflikt.
   */
  it('dieselbe Person auf demselben Platz noch einmal ändert nichts — auch nicht die Referenz', () => {
    const sel = teilAuswahl({ si: 1, ii: 1 })
    const einmal = assignSlot(buildDemoWeeks(), sel, 'Anna Beispiel', undefined, 'p-anna')
    expect(assignSlot(einmal, sel, 'Anna Beispiel', undefined, 'p-anna')).toBe(einmal)
    // Eine andere Person, eine andere Id oder eine andere Rolle ist eine Änderung.
    expect(assignSlot(einmal, sel, 'Anna Beispiel', undefined, 'p-andere')).not.toBe(einmal)
    expect(assignSlot(einmal, sel, 'Anna Beispiel', 'Redner', 'p-anna')).not.toBe(einmal)
    const helfer: MeetingSlotSelection = { kind: 'helper', wi: 0, tab: 'mid', svc: 'mik', pos: 0, label: '', priv: null, groups: false }
    const mitHelfer = assignSlot(einmal, helfer, 'Bernd Beispiel', undefined, 'p-bernd')
    expect(assignSlot(mitHelfer, helfer, 'Bernd Beispiel', undefined, 'p-bernd')).toBe(mitHelfer)
  })
})

/*
  Die Heimatversammlung eines auswaertigen Redners stand als zweites Atom in
  `rolle` — mitten in dem Feld, ueber das `isGuestRole` und die
  Auto-Zuteilung entscheiden. Sie hat jetzt ihr eigenes Feld.

  Geprueft wird der ganze Weg: zuteilen, speichern, anzeigen — und dass eine
  Bestandswoche, die sie noch im Rollentext traegt, unveraendert weiterlaeuft.
*/
describe('Herkunft eines auswaertigen Redners', () => {
  const auswahl = {
    kind: 'part' as const, wi: 0, tab: 'we' as const, si: 1, ii: 0, ni: 0,
    priv: null, groups: false, label: 'X',
  }

  /** Der Redner-Platz der Wochenend-Vorlage. */
  const rednerPlatz = (weeks: ReturnType<typeof buildDemoWeeks>) => {
    const item = weeks[0]?.we.sections[1]?.items[0]
    return item && !isSong(item) ? item.names[0] : undefined
  }

  it('speichert Rolle und Herkunft getrennt', () => {
    const weeks = assignSlot(buildDemoWeeks(), auswahl, 'Gustav Gast', 'Gastredner', undefined, 'Vers. Nordheim')
    const slot = rednerPlatz(weeks)
    expect(slot?.name).toBe('Gustav Gast')
    expect(slot?.rolle).toBe('Gastredner')
    expect(slot?.herkunft).toBe('Vers. Nordheim')
  })

  it('zusammengesetzt ergibt sich derselbe Text wie zuvor', () => {
    const weeks = assignSlot(buildDemoWeeks(), auswahl, 'Gustav Gast', 'Gastredner', undefined, 'Vers. Nordheim')
    expect(rolleMitHerkunft(rednerPlatz(weeks))).toBe('Gastredner · Vers. Nordheim')
  })

  it('eine leere Herkunft loescht das Feld, statt es leer zu hinterlassen', () => {
    const mit = assignSlot(buildDemoWeeks(), auswahl, 'Gustav Gast', 'Gastredner', undefined, 'Nordheim')
    const ohne = assignSlot(mit, auswahl, 'Gustav Gast', 'Gastredner', undefined, '')
    expect(rednerPlatz(ohne)).not.toHaveProperty('herkunft')
    expect(rolleMitHerkunft(rednerPlatz(ohne))).toBe('Gastredner')
  })

  it('bleibt ein externer Platz — die Regel haengt an der Rolle, nicht am Anhang', () => {
    const weeks = assignSlot(buildDemoWeeks(), auswahl, 'Gustav Gast', 'Gastredner', undefined, 'Nordheim')
    expect(isGuestRole(rednerPlatz(weeks)?.rolle)).toBe(true)
  })

  it('eine Herkunft im Rollentext zaehlt nicht mehr — nur das eigene Feld', () => {
    // Die Demo-Woche trägt bereits eine Herkunft; erst leeren, dann den
    // zusammengesetzten Rollentext setzen — er darf keine daraus machen.
    const ohne = assignSlot(buildDemoWeeks(), auswahl, 'Gustav Gast', 'Gastredner', undefined, '')
    const weeks = assignSlot(ohne, auswahl, 'Gustav Gast', 'Gastredner · Vers. Nordheim')
    const slot = rednerPlatz(weeks)
    expect(slot?.herkunft).toBeUndefined()
    expect(rolleMitHerkunft(slot)).toBe('Gastredner')
    expect(isGuestRole(slot?.rolle)).toBe(true) // die Regel haengt an der Rolle
  })
})

/**
 * **Was „Automatisch" vorfindet** (T121, Phase 5c): die Plätze, die es füllt
 * und leert, und die Zusammenkünfte, auf die es wirkt. Das Blatt zählt damit,
 * der Reducer wirkt damit — beide müssen dieselbe Menge meinen.
 */
describe('zuteilbarePlaetze und tabsImUmfang', () => {
  const DIENST: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 2, groups: false }]
  const zusammenkunft = (): Meeting => ({
    date: '', end: '', helpers: { mik: [{ name: 'Bruno Berg' }] },
    sections: [{
      label: 'SCHÄTZE AUS GOTTES WORT', farbe: 'petrol',
      items: [
        { iid: 'z1', title: 'Schätze', meta: '', names: [{ name: 'Anton Abel' }] },
        { iid: 'z2', title: 'Perlen', meta: '', names: [{ name: '' }] },
        { iid: 'z3', title: 'Vortrag', meta: '', names: [{ name: 'Gerd Gast', rolle: 'Gastredner' }] },
      ],
    }],
  })

  it('zählt die Programmplätze ohne Gastredner — den füllt und leert „Automatisch" nie', () => {
    expect(zuteilbarePlaetze(zusammenkunft(), DIENST, 'parts')).toEqual({ besetzt: 1, gesamt: 2 })
  })

  it('zählt die Hilfsdienste nach der verlangten Zahl, auch die Lücken', () => {
    expect(zuteilbarePlaetze(zusammenkunft(), DIENST, 'helpers')).toEqual({ besetzt: 1, gesamt: 2 })
  })

  it('der Tag ist die gezeigte Zusammenkunft, die Woche sind beide', () => {
    const w = buildDemoWeeks()[0]!
    expect(tabsImUmfang(w, 'we', 'tag', STANDARD_ZEITEN, VOR_DER_WOCHE)).toEqual(['we'])
    expect(tabsImUmfang(w, 'we', 'woche', STANDARD_ZEITEN, VOR_DER_WOCHE)).toEqual(['mid', 'we'])
  })

  it('eine ausgefallene Zusammenkunft gehört nie dazu — auch nicht als gezeigte (T30)', () => {
    const w: Week = { ...buildDemoWeeks()[0]!, dev: { we: { cancelled: true } } }
    expect(tabsImUmfang(w, 'mid', 'woche', STANDARD_ZEITEN, VOR_DER_WOCHE)).toEqual(['mid'])
    expect(tabsImUmfang(w, 'we', 'tag', STANDARD_ZEITEN, VOR_DER_WOCHE)).toEqual([])
  })
})

describe('Der Ratgeber-Platz beim Zuteilen (31.10.2026)', () => {
  const RATGEBER: MeetingSlotSelection = { kind: 'ratgeber', wi: 0, tab: 'mid', priv: 'ratgeber', groups: false, label: '' }

  it('zugeteilt mit Kennung, dieselbe Besetzung gibt die Eingabe zurück, Austragen nimmt die Kennung mit', () => {
    const weeks = buildDemoWeeks()
    const mit = assignSlot(weeks, RATGEBER, 'Rat Geber', undefined, 'p-rat')
    expect(mit[0]!.mid.auxRatgeber).toMatchObject({ name: 'Rat Geber', pid: 'p-rat' })
    expect(slotValue(mit, RATGEBER)).toBe('Rat Geber')
    expect(assignSlot(mit, RATGEBER, 'Rat Geber', undefined, 'p-rat')).toBe(mit)
    const ohne = assignSlot(mit, RATGEBER, '', undefined, 'p-rat')
    expect(ohne[0]!.mid.auxRatgeber?.name).toBe('')
    expect(ohne[0]!.mid.auxRatgeber).not.toHaveProperty('pid')
    expect(slotValue(ohne, RATGEBER)).toBe('')
  })

  it('in einer Woche, die es nicht gibt, ändert sich nichts', () => {
    const weeks = buildDemoWeeks()
    expect(assignSlot(weeks, { ...RATGEBER, wi: 99 }, 'Rat Geber', undefined, 'p-rat')).toBe(weeks)
    expect(slotValue(weeks, { ...RATGEBER, wi: 99 })).toBe('')
  })

  it('ein nie besetzter Ratgeber ist leer — das Blatt öffnet ohne Namen, statt abzubrechen', () => {
    // Eine Woche ohne Zusätzliche Klasse hat gar keinen Ratgeber-Platz.
    const weeks = [{ ...structuredClone(buildImportWeek()), start: '2026-09-07' }]
    expect(weeks[0]!.mid.auxRatgeber).toBeUndefined()
    expect(slotValue(weeks, RATGEBER)).toBe('')
  })
})

/*
 * **Ein Hilfsdienst-Platz im Blatt.** Seine Position ist seine Kennung: An ihr
 * hängen der Aufgaben-Schlüssel (`…|helper|mik|1`), die Zusage und die
 * Erinnerung. Austragen leert den Platz — es rückt nichts nach.
 */
describe('Hilfsdienst-Plätze im Zuteilen-Blatt', () => {
  const helfer = (pos: number, svc = 'mik'): MeetingSlotSelection => ({ kind: 'helper', wi: 0, tab: 'mid', svc, pos, label: '', priv: null, groups: false })

  it('zeigt den gespeicherten Namen — hinter den gespeicherten Plätzen und bei unbekanntem Dienst einen leeren', () => {
    const weeks = assignSlot(buildDemoWeeks(), helfer(0), 'Bernd Beispiel', undefined, 'p-bernd')
    expect(slotValue(weeks, helfer(0))).toBe('Bernd Beispiel')
    expect(slotValue(weeks, helfer(7))).toBe('')
    expect(slotValue(weeks, helfer(0, 'unbekannt'))).toBe('')
  })

  it('Austragen leert den Platz an seiner Stelle, ohne Kennung — der Platz dahinter bleibt, wo er war', () => {
    let weeks = assignSlot(buildDemoWeeks(), helfer(0), 'Anna Beispiel', undefined, 'p-anna')
    weeks = assignSlot(weeks, helfer(1), 'Bernd Beispiel', undefined, 'p-bernd')
    const ohne = assignSlot(weeks, helfer(0), '')
    expect(ohne).not.toBe(weeks)
    expect(ohne[0]!.mid.helpers.mik?.[0]).toStrictEqual({ name: '' })
    expect(ohne[0]!.mid.helpers.mik?.[1]).toStrictEqual({ name: 'Bernd Beispiel', pid: 'p-bernd' })
  })

  it('ein Name ohne Person (Gast) steht ohne Kennung da', () => {
    const weeks = assignSlot(buildDemoWeeks(), helfer(0), 'Gast Platzhalter')
    expect(weeks[0]!.mid.helpers.mik?.[0]).toStrictEqual({ name: 'Gast Platzhalter' })
  })
})

describe('changedSlotKeys: ein neu eingefügter Punkt', () => {
  it('besetzt eingefügt ist ein geänderter Platz — leer eingefügt nicht', () => {
    // Ein eigener Punkt unter „Unser Leben als Christ", gleich mit Person: Für
    // ihn gab es vorher nichts, er zählt also als neu besetzt (Entzug, Zusagen,
    // „Plan senden" lesen daran ab). Ein leerer neuer Punkt ändert niemandem
    // etwas.
    const before = structuredClone(buildDemoWeeks()[0]!.mid)
    const after = structuredClone(before)
    const section = after.sections.find((s) => s.items.some((i) => !isSong(i)))!
    section.items.push(
      { iid: 'neu-besetzt', title: 'Demoaufgabe 98', meta: '10 Min.', mins: 10, names: [{ name: 'Anna Beispiel', pid: 'p-anna', bereichsKey: 'besprechung' }] },
      { iid: 'neu-leer', title: 'Demoaufgabe 99', meta: '10 Min.', mins: 10, names: [{ name: '', bereichsKey: 'besprechung' }] },
    )
    expect(changedSlotKeys(before, after, DEMO_SERVICES, '2026-09-07', 'mid')).toEqual(['2026-09-07|mid|part|neu-besetzt|0'])
  })
})
