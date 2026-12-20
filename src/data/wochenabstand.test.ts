import { describe, expect, it } from 'vitest'
import { emptyQualifications } from './helpers'
import { fensterJeWoche, lastFenster, lastJeZusammenkunft, partWorkload, wochenAbstand, workloadOf } from './auslastung'
import type { Meeting, Person, Week } from './types'

/**
 * Wochen zählen, nicht Einträge (T36).
 *
 * `LOAD_RADIUS = 2` hieß „±2 **Einträge**". Solange die Wochen lückenlos
 * aufeinanderfolgen, ist das dasselbe. Fehlt eine — Kongresswoche, eine nie
 * importierte Woche —, rechnet die Fairness-Logik über einen anderen Zeitraum
 * als den, den das Sheet daneben behauptet („Aufgaben in 5 Wochen: 2").
 *
 * Die Wochen hier stehen bewusst mit **Lücke**: Positionen 0,1,2 tragen die
 * Startdaten 1., 8. und **22.** Juni — zwischen den beiden letzten fehlt eine
 * Woche, genau wie nach einem Kongress.
 */

const PERSON: Person = {
  id: 'p1', fn: 'A.', ln: 'B.', role: 'verkuendiger',
  priv: emptyQualifications(),
}

function meeting(mitAufgabe: boolean): Meeting {
  return {
    date: '',
    end: '',
    sections: mitAufgabe
      ? [{ label: 'SCHÄTZE', farbe: 'petrol', items: [{ iid: 'w1', title: 'Punkt', names: [{ name: 'Anna Beispiel', pid: 'p1', bereichsKey: 'bibellesung' }] }] }]
      : [],
    helpers: {},
  }
}

function woche(start: string, mitAufgabe: boolean): Week {
  return { range: start, book: '', start, mid: meeting(mitAufgabe), we: meeting(false) }
}

describe('wochenAbstand', () => {
  it('misst in Wochen am Startdatum, nicht an der Position', () => {
    expect(wochenAbstand(woche('2026-06-01', false), woche('2026-06-08', false))).toBe(1)
    // Zwei Einträge nebeneinander, aber zwei Wochen auseinander.
    expect(wochenAbstand(woche('2026-06-08', false), woche('2026-06-22', false))).toBe(2)
    // Der Betrag: Wochen lassen sich in beliebiger Reihenfolge planen.
    expect(wochenAbstand(woche('2026-06-22', false), woche('2026-06-08', false))).toBe(2)
  })

  it('überbrückt den Jahreswechsel und die Sommerzeit', () => {
    expect(wochenAbstand(woche('2026-12-28', false), woche('2027-01-04', false))).toBe(1)
    // Ende März springt die Uhr — die Differenz ist dann keine glatte Woche
    // mehr in Millisekunden, gerundet aber sehr wohl.
    expect(wochenAbstand(woche('2026-03-23', false), woche('2026-03-30', false))).toBe(1)
  })
})

/*
 * Die Zahl im Zuteilungs-Blatt und die Auto-Zuteilung rechneten einmal mit
 * `slice` nach Position, die Quadrate daneben (bis T121) nach Datum. Bei
 * lückenlosen Wochen ist das dasselbe; fehlt eine, las der Planer eine Zahl,
 * nach der nicht sortiert worden war — genau der Fehler, den T36 an den
 * Quadraten schon behoben hatte. Seither gibt es nur noch dieses eine Fenster:
 * `lastFenster` für die Wahl, `lastJeZusammenkunft` für die Anzeige (T237,
 * T238).
 */
describe('lastFenster: das eine Fenster der Auslastung', () => {
  const mitLuecke = [
    woche('2026-06-01', false),
    woche('2026-06-08', true),
    woche('2026-06-22', false), // der 15. Juni fehlt
    woche('2026-06-29', false),
  ]

  it('überspringt die fehlende Woche, statt eine ältere hereinzuholen', () => {
    // Fenster um den 22. Juni: 15. Juni gibt es nicht, also bleiben 22. und 29.
    // Nach Position hätte es den 8. Juni mitgezählt — zwei Wochen entfernt.
    expect(lastFenster(mitLuecke, 2, 1).map((w) => w.start)).toEqual(['2026-06-22', '2026-06-29'])
  })

  it('die Aufgabe vom 8. Juni zählt um den 22. nicht mit — sie liegt zwei Wochen zurück', () => {
    // Die Zahl der Punkte im Zuteilungs-Blatt. Nach Position stünde hier eine
    // Aufgabe „vorige Woche", die es so nicht gab.
    expect(workloadOf(lastFenster(mitLuecke, 2, 1), PERSON)).toBe(0)
    expect(workloadOf(lastFenster(mitLuecke, 1, 1), PERSON)).toBe(1)
  })

  it('bei lückenlosen Wochen bleibt es beim vollen Fenster', () => {
    const dicht = [woche('2026-06-01', false), woche('2026-06-08', true), woche('2026-06-15', false)]
    expect(lastFenster(dicht, 1, 1).map((w) => w.start)).toEqual([
      '2026-06-01', '2026-06-08', '2026-06-15',
    ])
  })
})

/*
 * Die Anzeige im Zuteilungs-Blatt zeigt jede Zusammenkunft des Fensters an
 * ihrem Platz (T238): je Woche, links die älteste, in der Mitte die geplante,
 * darin unter der Woche vor dem Wochenende. Rückte eine fehlende Woche
 * zusammen, stünde die Aufgabe vom 8. Juni als „vorige Woche" neben dem 22. —
 * und eine Woche, die nie geholt wurde, sähe aus wie eine ohne Aufgabe.
 */
describe('lastJeZusammenkunft: die Anzeige je Zusammenkunft', () => {
  const mitLuecke = [
    woche('2026-06-01', false),
    woche('2026-06-08', true),
    woche('2026-06-22', false), // der 15. Juni fehlt
    woche('2026-06-29', false),
  ]
  const ANNA = { name: 'Anna Beispiel', pid: 'p1' }

  it('die fehlende Woche behält ihren Platz und heißt null — nicht zwei leere Zusammenkünfte', () => {
    // Um den 22. Juni: 15. (fehlt), 22., 29.
    expect(fensterJeWoche(mitLuecke, 2, 1).map((w) => w?.start)).toEqual([undefined, '2026-06-22', '2026-06-29'])
    expect(lastJeZusammenkunft(fensterJeWoche(mitLuecke, 2, 1), PERSON, 'gesamt')).toEqual([null, [0, 0], [0, 0]])
    // Um den 8. Juni: 1., 8. (mit Aufgabe unter der Woche), 15. (fehlt).
    expect(lastJeZusammenkunft(fensterJeWoche(mitLuecke, 1, 1), PERSON, 'gesamt')).toEqual([[0, 0], [1, 0], null])
  })

  it('die Aufgabe steht an ihrer Zusammenkunft: zwei Wochen vor dem 22., unter der Woche', () => {
    // Mit dem vollen Radius liegt der 8. Juni am Rand des Fensters um den 22.
    expect(lastJeZusammenkunft(fensterJeWoche(mitLuecke, 2), PERSON, 'gesamt')).toEqual([[1, 0], null, [0, 0], [0, 0], null])
    // Gegenprobe: Dieselbe Aufgabe am Wochenende steht rechts in ihrer Woche.
    const amWochenende: Week = { ...woche('2026-06-08', false), we: meeting(true) }
    expect(lastJeZusammenkunft([amWochenende], PERSON, 'gesamt')).toEqual([[0, 1]])
  })

  it('eine Zusammenkunft, die ausfällt, heißt „aus" — ihre stehengebliebene Aufgabe zählt nicht', () => {
    const ausfall: Week = { ...woche('2026-06-08', true), dev: { mid: { cancelled: true } } }
    expect(lastJeZusammenkunft([ausfall], PERSON, 'gesamt')).toEqual([['aus', 0]])
    // Gegenprobe: Findet sie statt, zählt die Aufgabe.
    expect(lastJeZusammenkunft([woche('2026-06-08', true)], PERSON, 'gesamt')).toEqual([[1, 0]])
  })

  it('„aufgaben" lässt die Hilfsdienste weg, „gesamt" zählt sie mit', () => {
    // Um den 8. Juni: am 1. ein Programmpunkt, am 8. ein Mikrofon-Dienst, der 15. fehlt.
    const mitDienst = woche('2026-06-08', false)
    mitDienst.mid.helpers = { mik: [ANNA] }
    const fenster = fensterJeWoche([woche('2026-06-01', true), mitDienst], 1, 1)
    expect(lastJeZusammenkunft(fenster, PERSON, 'gesamt')).toEqual([[1, 0], [1, 0], null])
    expect(lastJeZusammenkunft(fenster, PERSON, 'aufgaben')).toEqual([[1, 0], [0, 0], null])
  })

  it('zusammengezählt ist es die Last derselben Art über das ganze Fenster — auch mit einer Zusammenkunft, die ausfällt', () => {
    const summe = (wochen: ReturnType<typeof lastJeZusammenkunft>) =>
      wochen.flatMap((w) => w ?? []).reduce<number>((s, last) => s + (last === 'aus' ? 0 : last), 0)
    const mitDienst: Week[] = mitLuecke.map((w) => ({ ...w, we: { ...w.we, helpers: { mik: [ANNA] } } }))
    // Am 29. Juni fällt das Wochenende aus: Sein Dienst steht noch da, zählt aber auf keiner Seite.
    mitDienst[3] = { ...mitDienst[3]!, dev: { we: { cancelled: true } } }
    for (let wi = 0; wi < mitDienst.length; wi++) {
      const fenster = fensterJeWoche(mitDienst, wi)
      const im = `Woche ${mitDienst[wi]!.start}`
      expect(summe(lastJeZusammenkunft(fenster, PERSON, 'gesamt')), im).toBe(workloadOf(lastFenster(mitDienst, wi), PERSON))
      expect(summe(lastJeZusammenkunft(fenster, PERSON, 'aufgaben')), im).toBe(partWorkload(lastFenster(mitDienst, wi), PERSON))
    }
    // Positivkontrolle: Die beiden Arten unterscheiden sich hier wirklich — sonst bewiese der Vergleich nichts.
    expect(workloadOf(lastFenster(mitDienst, 1), PERSON)).toBeGreaterThan(partWorkload(lastFenster(mitDienst, 1), PERSON))
  })
})

/*
 * Hier stand bis T81 die Serie („3 Wochen in Folge"), deren Lauf über
 * `wochenAbstand` bei einer fehlenden Woche brechen musste. Die Meldung ist
 * gestrichen; was `wochenAbstand` heute noch trägt — das Ladefenster und die
 * Quadrate des Personen-Sheets — steht oben und bleibt geprüft.
 */
