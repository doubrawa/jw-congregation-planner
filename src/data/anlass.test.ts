import { describe, expect, it } from 'vitest'
import { anlassArt, setAnlass, setAnlassTermin } from './anlass'
import { mahlStelle } from './gedaechtnismahl'
import { LABEL_DIENSTVORTRAG, TITEL_DIENSTVORTRAG, isSong } from './helpers'
import { istAusgefallen, abweichung } from './helpers'
import { setAbweichung } from './meeting-edit'
import type { Meeting, PartItem, Week } from './types'

/**
 * T64 — der Anlass der Woche.
 *
 * Aufgefallen war: Der Kreisaufseher-Schalter stand im Panel **einer**
 * Zusammenkunft, änderte aber **beide**. Daraus die Regel, die hier geprüft
 * wird — ein Bedienelement gehört auf die Ebene, die es verändert.
 *
 * Zwei Eigenschaften sind dabei die eigentliche Substanz und stehen deshalb
 * jeweils in einem eigenen Block:
 *
 * 1. **Der Anlass steht in einem Feld.** `co`/`mem` sind seine Wirkungen und
 *    machen für sich allein keinen Anlass aus.
 * 2. **Der Anlass schlägt vor, die Zusammenkunft entscheidet.** Seine Wirkungen
 *    bleiben eigene Felder und danach bedienbar.
 */

/** Woche wie aus dem Import — Bibelstudium unter der Woche, WT-Studium am Wochenende. */
function makeWeek(): Week {
  const mid: Meeting = {
    date: '7.–13. September',
    end: 'Ende ca. 20:45',
    sections: [
      {
        label: 'UNSER LEBEN ALS CHRIST',
        farbe: 'wein',
        items: [
          {
            iid: 'a2',
            num: 7,
            title: 'Versammlungsbibelstudium',
            meta: '30 Min.',
            mins: 30,
            names: [
              { name: 'A. Leiter', pid: 'p1', rolle: 'Leiter', bereichsKey: 'studium' },
              { name: 'B. Leser', pid: 'p2', rolle: 'Leser', bereichsKey: 'leser' },
            ],
          },
        ],
      },
    ],
    helpers: {},
  }
  const we: Meeting = {
    date: '7.–13. September',
    end: 'Ende ca. 11:45',
    sections: [
      { label: 'ÖFFENTLICHER VORTRAG', farbe: 'petrol', items: [{ iid: 'b1', title: 'Thema', meta: '30 Min.', mins: 30, names: [] }] },
      {
        label: 'WACHTTURM-STUDIUM',
        farbe: 'wein',
        items: [
          { iid: 'b2', title: 'Artikel', meta: 'Studienartikel 28 · 60 Min.', mins: 60,
            names: [
              { name: 'A. Leiter', pid: 'p1', rolle: 'Leiter', bereichsKey: 'studium' },
              { name: 'B. Leser', pid: 'p2', rolle: 'Leser', bereichsKey: 'leser' },
            ] },
        ],
      },
      { label: 'ABSCHLUSS', farbe: 'neutral', items: [{ iid: 'b3', title: 'Schlussworte', names: [] }] },
    ],
    helpers: {},
  }
  return { range: '7.–13. September', book: '', start: '2026-09-07', mid, we }
}

/** Element an einer Position — mit Ansage statt Nicht-Null-Zusatz (T42). */
function bei<T>(arr: readonly T[] | undefined, i: number): T {
  const x = arr?.[i]
  if (x === undefined) throw new Error(`kein Element an Position ${i}`)
  return x
}
const eine = (ws: Week[]): Week => bei(ws, 0)

describe('anlassArt: der Anlass steht in seinem Feld', () => {
  it('liest das Feld', () => {
    const w: Week = { ...makeWeek(), anlass: { art: 'kongress', von: '2026-10-16', bis: '2026-10-18' } }
    expect(anlassArt(w)).toBe('kongress')
  })

  it('die Wirkung allein (`co`) ist kein Anlass', () => {
    // Sie entsteht nur zusammen mit `anlass` (`setAnlass`) — für sich genommen
    // sagt sie nichts über die Woche.
    expect(anlassArt({ ...makeWeek(), co: true })).toBeUndefined()
  })

  it('ohne Feld: kein Anlass', () => {
    expect(anlassArt(makeWeek())).toBeUndefined()
    expect(anlassArt(undefined)).toBeUndefined()
  })
})

describe('Kreisaufseher: der Anlass baut das Programm um', () => {
  const an = () => setAnlass([makeWeek()], 0, 'co')

  it('setzt den Anlass **und** seine Wirkung — beide Zusammenkünfte', () => {
    const w = eine(an())
    expect(anlassArt(w)).toBe('co')
    expect(w.co).toBe(true)
    // Unter der Woche: Dienstvortrag statt Bibelstudium …
    expect((bei(bei(w.mid.sections, 0).items, 0) as PartItem).title).toBe(TITEL_DIENSTVORTRAG)
    // … und am Wochenende die eigene Sektion mit dem Schlussvortrag.
    expect(w.we.sections.some((s) => s.label === LABEL_DIENSTVORTRAG)).toBe(true)
  })

  it('und nimmt beim Wechsel auf „kein Anlass" alles zurück', () => {
    const zurueck = setAnlass(an(), 0, null)
    const w = eine(zurueck)
    expect(anlassArt(w)).toBeUndefined()
    expect(w.co).toBe(false)
    expect((bei(bei(w.mid.sections, 0).items, 0) as PartItem).title).toBe('Versammlungsbibelstudium')
    expect(w.we.sections.some((s) => s.label === LABEL_DIENSTVORTRAG)).toBe(false)
  })

  it('samt der Zuteilungen des ersetzten Punktes', () => {
    // Das ist der Grund, warum zurücknehmen nicht wegwerfen heißt (T62).
    const zurueck = setAnlass(an(), 0, null)
    const vbs = bei(bei(eine(zurueck).mid.sections, 0).items, 0) as PartItem
    expect(vbs.names.map((n) => n.name)).toEqual(['A. Leiter', 'B. Leser'])
  })
})

describe('Kongress: beide Zusammenkünfte entfallen', () => {
  const an = () => setAnlass([makeWeek()], 0, 'kongress')

  it('streicht beide — nicht nur die gerade offene', () => {
    // Der Kern des Befunds: eine Aussage über die Woche wirkt auf beide.
    const w = eine(an())
    expect(istAusgefallen(w, 'mid')).toBe(true)
    expect(istAusgefallen(w, 'we')).toBe(true)
  })

  it('nimmt den Strich beim Aufheben wieder zurück', () => {
    const zurueck = setAnlass(an(), 0, null)
    expect(istAusgefallen(eine(zurueck), 'mid')).toBe(false)
    expect(istAusgefallen(eine(zurueck), 'we')).toBe(false)
  })

  it('lässt Verlegung und Grund des Planers dabei stehen', () => {
    // Die hat er selbst gesetzt; sie gehören nicht dem Anlass.
    let ws = setAbweichung([makeWeek()], 0, 'mid', { wd: 3, reason: 'Saal belegt' })
    ws = setAnlass(ws, 0, 'kongress')
    ws = setAnlass(ws, 0, null)
    expect(abweichung(eine(ws), 'mid')?.wd).toBe(3)
    expect(abweichung(eine(ws), 'mid')?.reason).toBe('Saal belegt')
  })

  it('der Anlass schlägt vor, die Zusammenkunft entscheidet', () => {
    // Fällt der Kongress nur aufs Wochenende, schaltet der Planer die
    // Zusammenkunft unter der Woche wieder an — der Anlass bleibt.
    const ws = setAbweichung(an(), 0, 'mid', { cancelled: undefined })
    expect(istAusgefallen(eine(ws), 'mid')).toBe(false)
    expect(istAusgefallen(eine(ws), 'we')).toBe(true)
    expect(anlassArt(eine(ws))).toBe('kongress')
  })
})

/**
 * Hier nur, **welche** Zusammenkunft das Gedächtnismahl trifft und was beim
 * Ändern und Aufheben geschieht. Der Abend selbst — Programm, Dienste, was
 * liegen bleibt — steht in `gedaechtnismahl.test.ts`.
 */
describe('Gedächtnismahl: der Abend tritt an die Stelle einer Zusammenkunft', () => {
  const am = (von: string): Week => eine(setAnlassTermin(setAnlass([makeWeek()], 0, 'mem'), 0, { von }))

  it('setzt den Anlass', () => {
    const w = eine(setAnlass([makeWeek()], 0, 'mem'))
    expect(anlassArt(w)).toBe('mem')
  })

  it('ersetzt ohne Datum noch keine Zusammenkunft', () => {
    // Beim bloßen Anhaken steht der Termin noch gar nicht fest — und ohne ihn
    // ist nicht bekannt, welche Zusammenkunft verdrängt wird.
    expect(mahlStelle(eine(setAnlass([makeWeek()], 0, 'mem')))).toBeNull()
  })

  /*
    Welche Zusammenkunft weicht, hängt am Datum — das hat der Betreiber am
    8.8.2026 klargestellt: „wenn unter der Woche fällt diese Zusammenkunft aus,
    wenn am Wochenende dann die Zusammenkunft am Wochenende".

    **Nach Kategorie, nicht nach Tagesgleichheit.** Hier stand zuerst die
    engere Regel — es entfiel die Zusammenkunft, deren *Tag* mit dem Mahl
    zusammenfiel. Beim Zuschnitt von T65 an jw.org nachgemessen und widerlegt:
    Das Arbeitsheft lässt die ganze Woche aus, sobald das Mahl auf einen
    Werktag fällt (Ausgabe März/April 2026, Mahl Donnerstag, 2. April — die
    Wochenseite fehlt), und lässt sie stehen, wenn es aufs Wochenende fällt
    (März/April 2024, Mahl Sonntag, 24. März — alle Seiten da). Der Herausgeber
    entscheidet das für alle Versammlungen zugleich; ihre Zusammenkunftstage
    kennt er gar nicht. Deshalb braucht diese Regel sie auch nicht — auch die
    Versammlung, die dienstags zusammenkommt, hat in der Woche mit dem Mahl am
    Donnerstag kein Programm.
  */
  it.each([
    ['2026-03-31', 'mid'], // Dienstag
    ['2026-04-02', 'mid'], // Donnerstag
    ['2026-04-03', 'mid'], // Freitag — die Grenze liegt zwischen ihm …
    ['2026-04-04', 'we'], // … und Samstag, nicht erst bei Sonntag
    ['2026-04-05', 'we'], // Sonntag
  ])('am %s steht er an der Stelle „%s"', (von, stelle) => {
    expect(mahlStelle(am(von))).toBe(stelle)
  })

  it('er fällt nicht aus — er findet statt, und die andere Zusammenkunft auch', () => {
    const w = am('2026-03-31')
    expect(istAusgefallen(w, 'mid')).toBe(false)
    expect(istAusgefallen(w, 'we')).toBe(false)
  })

  it('eine Korrektur des Datums stellt ihn um; die erste Zusammenkunft kommt zurück', () => {
    // Sonst stünde er nach „erst Dienstag, dann Sonntag" zweimal da.
    let ws = setAnlassTermin(setAnlass([makeWeek()], 0, 'mem'), 0, { von: '2026-03-31' })
    ws = setAnlassTermin(ws, 0, { von: '2026-04-05' })
    expect(mahlStelle(eine(ws))).toBe('we')
    expect(eine(ws).mid).toEqual(makeWeek().mid)
  })

  it('und das Aufheben des Anlasses bringt die Woche zurück, wie sie war', () => {
    const ws = setAnlassTermin(setAnlass([makeWeek()], 0, 'mem'), 0, { von: '2026-03-31' })
    expect(eine(setAnlass(ws, 0, null))).toEqual(makeWeek())
  })

  /*
   * **Was der Planer selbst gesetzt hat, bleibt seins.** Hat er die andere
   * Zusammenkunft gestrichen (Saal belegt), rührt das Mahl diesen Strich nicht
   * an — weder eine neue Uhrzeit noch ein neuer Tag noch das Aufheben.
   */
  it.each([
    ['eine neue Uhrzeit', (ws: Week[]) => setAnlassTermin(ws, 0, { zeit: '19:30' })],
    ['ein neuer Tag in derselben Zusammenkunft', (ws: Week[]) => setAnlassTermin(ws, 0, { von: '2026-04-02' })],
    ['das Aufheben des Anlasses', (ws: Week[]) => setAnlass(ws, 0, null)],
  ])('%s lässt den Strich des Planers an der anderen stehen', (_was, tun) => {
    const mahl = setAnlassTermin(setAnlass([makeWeek()], 0, 'mem'), 0, { von: '2026-03-31' })
    const ws = tun(setAbweichung(mahl, 0, 'we', { cancelled: true, reason: 'Saal belegt' }))
    expect(eine(ws).dev?.we).toEqual({ cancelled: true, reason: 'Saal belegt' })
  })

  it('die Verlegung der verdrängten Zusammenkunft ruht und kommt mit ihr zurück', () => {
    let ws = setAbweichung([makeWeek()], 0, 'mid', { wd: 3, reason: 'Saal belegt' })
    ws = setAnlassTermin(setAnlass(ws, 0, 'mem'), 0, { von: '2026-03-31', zeit: '19:45' })
    // Solange der Abend dort steht, gilt sein Tag.
    expect(eine(ws).dev?.mid).toEqual({ wd: 2, time: '19:45' })
    expect(eine(setAnlass(ws, 0, null)).dev?.mid).toEqual({ wd: 3, reason: 'Saal belegt' })
  })

  /*
   * Früher gespeicherte Wochen tragen nur den Strich: `dev[…].cancelled`,
   * ohne Abend. Der Abend entsteht mit der ersten Angabe zu ihm (Uhrzeit, Ort),
   * und der Strich gehört dann niemandem mehr.
   */
  describe('eine Woche von früher, in der die Zusammenkunft nur gestrichen ist', () => {
    const frueher = (): Week => ({
      ...makeWeek(),
      anlass: { art: 'mem', von: '2026-03-31', bis: '2026-03-31' },
      dev: { mid: { cancelled: true } },
    })

    it('bekommt ihren Abend mit der Uhrzeit, und er findet statt', () => {
      const ws = setAnlassTermin([frueher()], 0, { zeit: '19:30' })
      expect(mahlStelle(eine(ws))).toBe('mid')
      expect(istAusgefallen(eine(ws), 'mid')).toBe(false)
    })

    it('und nach dem Aufheben findet die Zusammenkunft wieder statt — mit und ohne Abend', () => {
      const ohneAbend = setAnlass([frueher()], 0, null)
      const mitAbend = setAnlass(setAnlassTermin([frueher()], 0, { zeit: '19:30' }), 0, null)
      for (const ws of [ohneAbend, mitAbend]) expect(istAusgefallen(eine(ws), 'mid')).toBe(false)
    })
  })

  it('wechselt sauber vom Kreisaufseher herüber — der Umbau wird zurückgenommen', () => {
    const ws = setAnlass(setAnlass([makeWeek()], 0, 'co'), 0, 'mem')
    expect(anlassArt(eine(ws))).toBe('mem')
    expect(eine(ws).co).toBe(false)
    expect(eine(ws).we.sections.some((s) => s.label === LABEL_DIENSTVORTRAG)).toBe(false)
  })

  it('und zum Kongress hinüber: Beide Zusammenkünfte entfallen, die verdrängte ist wieder da', () => {
    const mahl = setAnlassTermin(setAnlass([makeWeek()], 0, 'mem'), 0, { von: '2026-03-31' })
    const w = eine(setAnlass(mahl, 0, 'kongress'))
    expect(w.mid).toEqual(makeWeek().mid)
    expect(istAusgefallen(w, 'mid') && istAusgefallen(w, 'we')).toBe(true)
  })

  it('nennt jw.org den Tag schon, steht er mit dem Anhaken da', () => {
    const w: Week = { ...makeWeek(), start: '2027-03-22' }
    const mit = eine(setAnlass([w], 0, 'mem'))
    expect(mit.anlass).toEqual({ art: 'mem', von: '2027-03-22', bis: '2027-03-22' })
    expect(mahlStelle(mit)).toBe('mid') // Montag
  })
})

describe('Termin: „bis" wird vorbelegt', () => {
  const kongress = () => setAnlass([makeWeek()], 0, 'kongress')

  it('übernimmt beim Eintragen von „von" denselben Wert', () => {
    // Der eintägige Kreiskongress braucht damit keine zweite Eingabe — und
    // beide Werte sind trotzdem gefüllt: nirgends der Sonderfall „kein Ende".
    const ws = setAnlassTermin(kongress(), 0, { von: '2026-10-17' })
    expect(eine(ws).anlass?.von).toBe('2026-10-17')
    expect(eine(ws).anlass?.bis).toBe('2026-10-17')
  })

  it('überschreibt ein späteres Ende **nicht**', () => {
    // Eine Korrektur des Anfangs darf die Eingabe des Planers nicht verwerfen.
    let ws = setAnlassTermin(kongress(), 0, { von: '2026-10-16' })
    ws = setAnlassTermin(ws, 0, { bis: '2026-10-18' })
    ws = setAnlassTermin(ws, 0, { von: '2026-10-15' })
    expect(eine(ws).anlass?.bis).toBe('2026-10-18')
  })

  it('zieht ein Ende **vor** dem neuen Anfang mit', () => {
    let ws = setAnlassTermin(kongress(), 0, { von: '2026-10-16' })
    ws = setAnlassTermin(ws, 0, { bis: '2026-10-18' })
    ws = setAnlassTermin(ws, 0, { von: '2026-10-20' })
    expect(eine(ws).anlass?.bis).toBe('2026-10-20')
  })

  it('das Gedächtnismahl trägt Datum und Uhrzeit', () => {
    let ws = setAnlass([makeWeek()], 0, 'mem')
    ws = setAnlassTermin(ws, 0, { von: '2026-04-01', zeit: '19:30' })
    expect(eine(ws).anlass).toEqual({ art: 'mem', von: '2026-04-01', bis: '2026-04-01', zeit: '19:30' })
  })

  it('und der Ort steht dabei, ohne Leerzeichen am Rand; leer fehlt er', () => {
    const mit = setAnlassTermin(kongress(), 0, { ort: ' Stadthalle Nordheim ' })
    expect(eine(mit).anlass?.ort).toBe('Stadthalle Nordheim')
    expect(eine(setAnlassTermin(mit, 0, { ort: '  ' })).anlass).toEqual({ art: 'kongress' })
  })

  it('ohne Anlass gibt es nichts zu terminieren', () => {
    const ws = [makeWeek()]
    expect(setAnlassTermin(ws, 0, { von: '2026-10-17' })).toBe(ws)
  })
})

describe('Ränder', () => {
  it('eine Woche, die es nicht gibt, ändert nichts', () => {
    const ws = [makeWeek()]
    expect(setAnlass(ws, 7, 'kongress')).toBe(ws)
    expect(setAnlassTermin(ws, 7, { von: '2026-10-17' })).toBe(ws)
  })

  it('derselbe Anlass noch einmal gesetzt ist keine Änderung', () => {
    // Sonst liefe der Umbau ein zweites Mal — und ersetzte den Dienstvortrag
    // durch sich selbst, mit dem Original als Verlust.
    const ws = setAnlass([makeWeek()], 0, 'co')
    expect(setAnlass(ws, 0, 'co')).toBe(ws)
  })

  it('„kein Anlass" auf einer Woche ohne Anlass ebenso', () => {
    const ws = [makeWeek()]
    expect(setAnlass(ws, 0, null)).toBe(ws)
  })

  it('lässt die Lieder der umgebauten Sektion unangetastet', () => {
    const w = eine(setAnlass([makeWeek()], 0, 'co'))
    const sec = w.we.sections.find((s) => s.label === LABEL_DIENSTVORTRAG)
    expect(sec?.items.filter(isSong)).toHaveLength(0)
  })
})

describe('Kongress wieder abwählen — ein früherer Ausfall bleibt', () => {
  it('was vorher ausfiel, fällt weiter aus; nur der Strich des Kongresses geht', () => {
    const vorher = setAbweichung([makeWeek()], 0, 'mid', { cancelled: true, reason: 'Saal belegt' })
    const kongress = setAnlassTermin(setAnlass(vorher, 0, 'kongress'), 0, { von: '2026-09-12' })
    const weg = setAnlass(kongress, 0, null)
    expect(weg[0]!.dev).toEqual(vorher[0]!.dev)
  })

  it('Gegenprobe: ohne früheren Ausfall finden nach dem Abwählen beide statt', () => {
    const weg = setAnlass(setAnlass([makeWeek()], 0, 'kongress'), 0, null)
    expect(istAusgefallen(weg[0], 'mid')).toBe(false)
    expect(istAusgefallen(weg[0], 'we')).toBe(false)
  })
})

describe('Gedächtnismahl — ein Abend, kein Zeitraum', () => {
  it('den Tag früher legen verschiebt ihn, statt einen Zeitraum zu bilden', () => {
    const spaet = setAnlassTermin(setAnlass([makeWeek()], 0, 'mem'), 0, { von: '2026-09-12' })
    const frueh = setAnlassTermin(spaet, 0, { von: '2026-09-10' })
    expect(frueh[0]!.anlass).toMatchObject({ von: '2026-09-10', bis: '2026-09-10' })
  })

  it('Gegenprobe: beim Kongress bleibt das spätere Ende', () => {
    const k = setAnlassTermin(setAnlass([makeWeek()], 0, 'kongress'), 0, { von: '2026-09-11', bis: '2026-09-13' })
    expect(setAnlassTermin(k, 0, { von: '2026-09-10' })[0]!.anlass?.bis).toBe('2026-09-13')
  })
})
