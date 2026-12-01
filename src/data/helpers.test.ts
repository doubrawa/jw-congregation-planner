import { describe, expect, it } from 'vitest'
import {
  bereicheSeit,
  bereicheWegMerken,
  dauerAbtrennen,
  displayName,
  ersteZusammenkunftNach,
  namensDublette,
  namensSchluessel,
  familyMembers,
  gehoertZu,
  idAufloeser,
  splitOpeningSong,
  initials,
  isPlainPublisher,
  isQualified,
  isSong,
  liedImKopf,
  linkFamily,
  listName,
  neuWennGeaendert,
  normalizeChairKeys,
  partnerGenderOk,
  personCompare,
  personLabel,
  qualifiziertSeit,
  serviceQualKey,
  unlinkFamily,
} from './helpers'
import { partWorkload, tieHash, workloadOf } from './auslastung'
import { buildDemoWeeks } from '../../tests/testdaten/testdaten'
import type { PartItem, Person, Qualifications, SongItem, Week } from './types'

import { emptyQualifications } from './helpers'

/** Person, die nur über ihren Namen zugeordnet wird (Slots ohne pid). */
function alsPerson(name: string): Person {
  return {
    id: `test-${name}`, fn: name, ln: '', role: 'verkuendiger', female: false,
    priv: emptyQualifications(),
  }
}


function priv(overrides: Record<string, boolean> = {}): Qualifications {
  return {
    vorsitzMid: false,
    vorsitzWe: false,
    vortrag: false,
    gebet: false,
    bibellesung: false,
    leser: false,
    schulung: false,
    schulungPartner: false,
    studium: false,
    treffpunkt: false,
    ...overrides,
  }
}

function person(patch: Partial<Person>): Person {
  return {
    id: 'x',
    fn: 'Simon',
    ln: 'Krüger',
    role: 'verkuendiger',
    priv: priv(),
    ...patch,
  }
}

describe('Schülerteil-Qualifikation & Partner-Geschlecht', () => {
  it('isQualified: schulungPartner deckt schulung UND schulungPartner ab', () => {
    const fuehrer = person({ priv: priv({ schulung: true }) })
    const nurPartner = person({ priv: priv({ schulungPartner: true }) })
    const keiner = person({ priv: priv() })
    expect(isQualified(fuehrer, 'schulungPartner')).toBe(true) // Führer darf auch Partner
    expect(isQualified(nurPartner, 'schulungPartner')).toBe(true)
    expect(isQualified(keiner, 'schulungPartner')).toBe(false)
    expect(isQualified(nurPartner, 'schulung')).toBe(false) // aber nicht Führer
  })

  it('partnerGenderOk: gleiches Geschlecht; ohne Führer keine Einschränkung', () => {
    const bruder = person({ female: false })
    const schwester = person({ female: true })
    expect(partnerGenderOk(bruder, person({ female: false }))).toBe(true)
    expect(partnerGenderOk(bruder, person({ female: true }))).toBe(false)
    expect(partnerGenderOk(schwester, person({ female: true }))).toBe(true)
    expect(partnerGenderOk(undefined, person({ female: true }))).toBe(true)
  })

  it('partnerGenderOk: Familienangehörige dürfen geschlechtsübergreifend', () => {
    const mann = person({ id: 'm', female: false, fam: 'h1' })
    const frau = person({ id: 'f', female: true, fam: 'h1' })
    const fremde = person({ id: 'x', female: true, fam: 'h2' })
    expect(partnerGenderOk(mann, frau)).toBe(true) // gleicher Haushalt
    expect(partnerGenderOk(mann, fremde)).toBe(false) // anderer Haushalt
    expect(partnerGenderOk(person({ female: false }), person({ female: true }))).toBe(false) // ohne fam
  })
})

describe('Familien-/Haushaltszugehörigkeit', () => {
  const ps = () => [
    person({ id: 'a', fn: 'Anna' }),
    person({ id: 'b', fn: 'Ben' }),
    person({ id: 'c', fn: 'Cara' }),
  ]

  it('linkFamily gibt beiden dieselbe (neue) Familien-Id; symmetrisch sichtbar', () => {
    const next = linkFamily(ps(), 'a', 'b')
    const a = next.find((p) => p.id === 'a')!
    const b = next.find((p) => p.id === 'b')!
    expect(a.fam).toBeTruthy()
    expect(a.fam).toBe(b.fam)
    expect(familyMembers(next, a).map((p) => p.id)).toEqual(['b'])
    expect(familyMembers(next, b).map((p) => p.id)).toEqual(['a'])
  })

  it('linkFamily nimmt einen Dritten in den bestehenden Haushalt auf', () => {
    let next = linkFamily(ps(), 'a', 'b')
    next = linkFamily(next, 'a', 'c')
    const ids = next.filter((p) => p.fam === next.find((q) => q.id === 'a')!.fam).map((p) => p.id)
    expect(ids.sort()).toEqual(['a', 'b', 'c'])
  })

  it('linkFamily: wer den Haushalt wechselt, lässt keinen Ein-Personen-Haushalt zurück (16.10.2026)', () => {
    // A allein in H1 (mit D), B und C in H2. „B zur Familie von A" ließ C bis
    // dahin allein in H2 zurück.
    const mitD = [...ps(), person({ id: 'd', fn: 'Dora' })]
    let next = linkFamily(mitD, 'a', 'd')
    next = linkFamily(next, 'b', 'c')
    next = linkFamily(next, 'a', 'b')
    const fam = (id: string) => next.find((p) => p.id === id)!.fam
    expect(fam('b')).toBe(fam('a'))
    expect(fam('c')).toBeNull()
    // Gegenprobe: Bleiben im alten Haushalt zwei, bleibt er bestehen.
    let drei = linkFamily([...mitD, person({ id: 'e', fn: 'Emil' })], 'a', 'e') // H1: A, E
    drei = linkFamily(drei, 'b', 'c')
    drei = linkFamily(drei, 'b', 'd') // H2: B, C, D
    drei = linkFamily(drei, 'a', 'b') // B wechselt nach H1
    const famDrei = (id: string) => drei.find((p) => p.id === id)!.fam
    expect(famDrei('b')).toBe(famDrei('a'))
    expect(famDrei('c')).not.toBeNull()
    expect(famDrei('c')).toBe(famDrei('d'))
  })

  it('idAufloeser: ein doppelter Name löst niemanden auf, statt den Letzten zu raten (16.10.2026)', () => {
    // Doppelte Namen verbietet die Datenbank (T110); stünde einer doch da, wäre
    // die Last sonst still dem Zweiten zugerechnet worden.
    const anna = person({ id: 'a', fn: 'Anna', ln: 'Alt' })
    const zweite = person({ id: 'b', fn: 'Anna', ln: 'Alt' })
    expect(idAufloeser([anna, zweite])({ name: 'Anna Alt' })).toBeUndefined()
    // Gegenprobe: allein wird sie gefunden — und die Id entscheidet immer.
    expect(idAufloeser([anna])({ name: 'Anna Alt' })).toBe('a')
    expect(idAufloeser([anna, zweite])({ name: 'Anna Alt', pid: 'b' })).toBe('b')
  })

  it('unlinkFamily löst eine Person; ein verbleibender Rest wird auch gelöst', () => {
    const two = linkFamily(ps(), 'a', 'b')
    const next = unlinkFamily(two, 'b')
    expect(next.find((p) => p.id === 'b')!.fam).toBeNull()
    // Nur noch a im Haushalt → auch a wird gelöst (Haushalt mit 1 ist sinnlos)
    expect(next.find((p) => p.id === 'a')!.fam).toBeNull()
  })

  it('linkFamily mit sich selbst oder mit einer Person, die es nicht (mehr) gibt: alles bleibt — kein Haushalt aus einer Person', () => {
    const personen = ps()
    expect(linkFamily(personen, 'a', 'a')).toBe(personen)
    expect(linkFamily(personen, 'a', 'weg')).toBe(personen)
    expect(linkFamily(personen, 'weg', 'a')).toBe(personen)
  })

  it('unlinkFamily für jemanden ohne Haushalt (oder ohne Person): dieselbe Liste — es gibt nichts zu speichern', () => {
    const personen = ps()
    expect(unlinkFamily(personen, 'a')).toBe(personen)
    expect(unlinkFamily(personen, 'weg')).toBe(personen)
  })

  it('isPlainPublisher: Verkündiger und Rolle „keine", nicht Ältester/DAG', () => {
    expect(isPlainPublisher(person({ role: 'verkuendiger' }))).toBe(true)
    // Rolle „keine" ist für Schüler ohne Verkündiger-Status — sie gehört in den
    // Pool, nicht in den Malus-Rang der Ältesten/Dienstamtgehilfen.
    expect(isPlainPublisher(person({ role: 'keine' }))).toBe(true)
    expect(isPlainPublisher(person({ role: 'aeltester' }))).toBe(false)
    expect(isPlainPublisher(person({ role: 'dienstamtgehilfe' }))).toBe(false)
  })
})

describe('Name einer Person', () => {
  it('displayName ist der volle Name', () => {
    expect(displayName(person({}))).toBe('Simon Krüger')
  })

  it('Namensgleiche unterscheidet ein Zusatz am Vornamen, kein zweites Feld', () => {
    // Bis T110 stand dafür ein eigener Anzeigename daneben („Paul Beispiel 1").
    expect(displayName(person({ fn: 'Paul sen.', ln: 'Beispiel' }))).toBe('Paul sen. Beispiel')
  })

  it('leere Felder ergeben keinen Leerzeichen-Rest', () => {
    expect(displayName(person({ fn: '', ln: '' }))).toBe('')
  })

  it('initials aus Vor- und Nachname; leer → Platzhalter', () => {
    expect(initials(person({}))).toBe('SK')
    expect(initials(person({ fn: '', ln: '' }))).toBe('–')
  })
})

/**
 * **Im Kopf eines Abschnitts steht das Lied nur mit seiner Nummer** (Betreiber
 * 18.10.2026: „das Lied-Thema brauchen wir nie"). Das Lied des
 * Wachtturm-Studiums kommt aus dem Studienartikel samt Thema, in der
 * Schreibweise des Artikels („LIED 129 …"); am Handy ragte es über die Karte
 * hinaus. Die Themen hier sind Platzhalter.
 */
describe('liedImKopf', () => {
  it('das Lied des Wachtturm-Studiums steht ohne sein Thema da', () => {
    expect(liedImKopf('LIED 129 Demo-Liedthema')).toBe('Lied 129')
  })

  it('auch aus einer Sprachvariante — die Übersetzung macht daraus wieder das Lied der Sprache', () => {
    expect(liedImKopf('SONG 129 Demo song theme')).toBe('Lied 129')
  })

  it('auch mit den Ziffern einer anderen Schrift', () => {
    expect(liedImKopf('الترنيمة ١٢٩ Demo')).toBe('Lied 129')
  })

  it('ein Lied aus dem Arbeitsheft bleibt, wie es ist', () => {
    expect(liedImKopf('Lied 12')).toBe('Lied 12')
  })

  it('ohne Nummer — der Platzhalter, solange der Artikel fehlt — bleibt es stehen', () => {
    expect(liedImKopf('Lied')).toBe('Lied')
  })
})

describe('splitOpeningSong', () => {
  it('zieht das Lied aus dem Eröffnungs-Sammeltitel (Lied zuerst)', () => {
    expect(splitOpeningSong('Lied 1 · Gebet · Einleitende Worte')).toEqual({
      song: 'Lied 1',
      rest: 'Gebet · Einleitende Worte',
    })
  })

  it('zieht das Lied aus dem Abschluss-Sammeltitel (Lied in der Mitte)', () => {
    expect(splitOpeningSong('Schlussworte · Lied 76 · Gebet')).toEqual({
      song: 'Lied 76',
      rest: 'Schlussworte · Gebet',
    })
  })

  it('funktioniert sprachunabhängig (übersetzter Titel mit Nummer)', () => {
    expect(splitOpeningSong('Song 138 · Prayer')).toEqual({ song: 'Song 138', rest: 'Prayer' })
  })

  it('auch mit den Ziffern einer anderen Schrift', () => {
    // `/\d/` kennt nur westliche Ziffern — das Lied blieb im Sammeltitel stehen.
    expect(splitOpeningSong('الترنيمة ٢٥ · صلاة')).toEqual({ song: 'الترنيمة ٢٥', rest: 'صلاة' })
  })

  it('ohne Nummern-Atom bleibt der Titel unverändert', () => {
    expect(splitOpeningSong('Schlussworte · Gebet')).toEqual({
      song: null,
      rest: 'Schlussworte · Gebet',
    })
  })
})

/**
 * **Die Dauer neben dem Titel** (T121): Die Ansicht stellt sie in eine eigene
 * Spalte. Welcher Teil der Meta-Zeile sie ist, sagt die Zahl aus den Daten
 * (`mins`) — nicht ihre Schreibweise, die in jeder Sprache anders aussieht.
 */
describe('dauerAbtrennen', () => {
  it('trennt die Dauer vom Rahmen', () => {
    expect(dauerAbtrennen('Von Haus zu Haus · 3 Min.', 3)).toEqual({ dauer: '3 Min.', rest: 'Von Haus zu Haus' })
  })

  it('und von der Quelle dahinter', () => {
    expect(dauerAbtrennen('4 Min. · th Lektion 2', 4)).toEqual({ dauer: '4 Min.', rest: 'th Lektion 2' })
  })

  it('steht nur die Dauer da, bleibt kein Rest', () => {
    expect(dauerAbtrennen('10 Min.', 10)).toEqual({ dauer: '10 Min.', rest: '' })
  })

  it('erkennt sie an der Zahl, nicht an der Stellung — die Quelle darf vorn stehen', () => {
    expect(dauerAbtrennen('Studienartikel 28 · 60 Min.', 60)).toEqual({ dauer: '60 Min.', rest: 'Studienartikel 28' })
  })

  it('tragen zwei Teile dieselbe Zahl, ist der kürzere die Dauer', () => {
    // Die Woche des Kreisaufsehers kürzt das Studium auf 30 Minuten — beim
    // 30. Studienartikel stehen zwei Dreißiger in der Zeile.
    expect(dauerAbtrennen('Studienartikel 30 · 30 Min.', 30)).toEqual({ dauer: '30 Min.', rest: 'Studienartikel 30' })
    expect(dauerAbtrennen('3 Min. · lmd Lektion 3', 3)).toEqual({ dauer: '3 Min.', rest: 'lmd Lektion 3' })
  })

  it('in jeder Schrift', () => {
    expect(dauerAbtrennen('من بيت إلى بيت · ٣ دق', 3)).toEqual({ dauer: '٣ دق', rest: 'من بيت إلى بيت' })
  })

  it('ohne Zahl in den Daten bleibt die Zeile ganz', () => {
    expect(dauerAbtrennen('Von Haus zu Haus · 3 Min.', undefined)).toEqual({ dauer: null, rest: 'Von Haus zu Haus · 3 Min.' })
  })

  it('passt die Zahl zu keinem Teil, geht nichts verloren', () => {
    expect(dauerAbtrennen('Von Haus zu Haus · 3 Min.', 5)).toEqual({ dauer: null, rest: 'Von Haus zu Haus · 3 Min.' })
    expect(dauerAbtrennen('', 5)).toEqual({ dauer: null, rest: '' })
  })
})

/**
 * **Wann zwei Namen derselbe sind** (T110) — die Regel, an der die
 * Eindeutigkeit hängt. Sie steht so auch im Index `persons_name_eindeutig`;
 * geht eine der beiden Seiten auseinander, weist die Datenbank einen Namen ab,
 * den die App durchgelassen hat.
 */
describe('namensSchluessel', () => {
  const key = (fn: string, ln: string): string => namensSchluessel({ fn, ln })

  it('ist derselbe ungeachtet der Groß-/Kleinschreibung', () => {
    expect(key('paul', 'BEISPIEL')).toBe(key('Paul', 'Beispiel'))
  })

  it('zieht mehrfache Leerzeichen zusammen und schneidet den Rand ab', () => {
    expect(key('  Paul ', ' Beispiel  ')).toBe(key('Paul', 'Beispiel'))
    expect(key('Paul  ', '  Beispiel')).toBe('paul beispiel')
  })

  it('unterscheidet Akzente — Müller und Muller dürfen zwei Menschen sein', () => {
    expect(key('Anna', 'Müller')).not.toBe(key('Anna', 'Muller'))
  })

  it('ist leer, solange gar kein Name dasteht', () => {
    expect(key('', '')).toBe('')
    expect(key('   ', '  ')).toBe('')
  })

  it('richtet sich nach dem angezeigten Namen, nicht nach dem Feldpaar', () => {
    // Beide stehen überall als „Anna Lisa Meier" und ordneten an jedem Platz
    // ohne pid derselben Person zu — also sind sie hier dieselbe.
    expect(key('Anna Lisa', 'Meier')).toBe(key('Anna', 'Lisa Meier'))
  })
})

describe('namensDublette', () => {
  it('findet die andere Person, die schon so heißt', () => {
    const list = [
      person({ id: 'a', fn: 'Paul', ln: 'Beispiel' }),
      person({ id: 'c', fn: 'Simon', ln: 'Krüger' }),
    ]
    expect(namensDublette(list, { id: 'b', fn: 'paul', ln: 'Beispiel  ' })?.id).toBe('a')
  })

  it('niemand ist seine eigene Dublette — sonst ließe sich niemand bearbeiten', () => {
    const list = [person({ id: 'a', fn: 'Paul', ln: 'Beispiel' })]
    expect(namensDublette(list, { id: 'a', fn: 'Paul', ln: 'Beispiel' })).toBeUndefined()
  })

  it('der Zusatz am Vornamen löst die Namensgleichheit auf', () => {
    const list = [person({ id: 'a', fn: 'Paul', ln: 'Beispiel' })]
    expect(namensDublette(list, { id: 'b', fn: 'Paul sen.', ln: 'Beispiel' })).toBeUndefined()
  })

  it('zwei Namenlose sind keine Dublette', () => {
    const list = [person({ id: 'a', fn: '', ln: '' })]
    expect(namensDublette(list, { id: 'b', fn: '', ln: '' })).toBeUndefined()
  })

})

describe('personCompare (alphabetisch: Nachname, dann Vorname)', () => {
  it('sortiert nach Nachname mit deutscher Kollation (Umlaute einsortiert)', () => {
    const list = [person({ ln: 'Zimmer' }), person({ ln: 'Öhler' }), person({ ln: 'Adler' })]
    expect(list.sort((a, b) => personCompare(a, b, 'de')).map((p) => p.ln)).toEqual(['Adler', 'Öhler', 'Zimmer'])
  })

  it('bei gleichem Nachnamen entscheidet der Vorname', () => {
    const list = [person({ fn: 'Sven', ln: 'Keller' }), person({ fn: 'Anna', ln: 'Keller' })]
    expect(list.sort((a, b) => personCompare(a, b, 'de')).map((p) => p.fn)).toEqual(['Anna', 'Sven'])
  })
})

/**
 * T75. Die Liste ist nach `personCompare` sortiert — also nach dem Nachnamen.
 * Angezeigt wurde „Vorname Nachname", und damit hatte der sichtbare erste
 * Buchstabe nichts mit der Reihenfolge zu tun.
 */
describe('listName (Anzeige in der Personenliste)', () => {
  it('zeigt „Nachname, Vorname" — in der Reihenfolge, nach der sortiert wird', () => {
    expect(listName(person({ fn: 'Simon', ln: 'Krüger' }))).toBe('Krüger, Simon')
  })

  it('sortiert und angezeigt beginnen mit demselben Wort', () => {
    const list = [person({ fn: 'Sven', ln: 'Zimmer' }), person({ fn: 'Anna', ln: 'Adler' })]
    const gezeigt = list.sort((a, b) => personCompare(a, b, 'de')).map(listName)
    expect(gezeigt).toEqual(['Adler, Anna', 'Zimmer, Sven'])
    expect(gezeigt.map((n) => n[0])).toEqual(['A', 'Z']) // aufsteigend, wie gelesen
  })

  it('der Zusatz gegen Namensgleichheit steht beim Vornamen, also hinten', () => {
    expect(listName(person({ fn: 'Paul sen.', ln: 'Beispiel' }))).toBe('Beispiel, Paul sen.')
  })

  it('halbe und leere Datensätze fallen nicht auseinander', () => {
    expect(listName(person({ fn: 'Anna', ln: '' }))).toBe('Anna')
    expect(listName(person({ fn: '', ln: 'Adler' }))).toBe('Adler')
    expect(listName(person({ fn: '', ln: '' }))).toBe('—')
  })

  it('anderswo bleibt der volle Name in Leserichtung', () => {
    // personLabel ist die Anrede (Detail-Kopf, Familien-Chips) — dort wäre
    // „Krüger, Simon" falsch.
    expect(personLabel(person({ fn: 'Simon', ln: 'Krüger' }))).toBe('Simon Krüger')
  })
})

describe('Seit wann eine Person ihre Bereiche hat (T226)', () => {
  const priv = (...an: string[]): Qualifications => {
    const q = emptyQualifications() as unknown as Record<string, boolean>
    for (const k of an) q[k] = true
    return q as unknown as Qualifications
  }

  it('ein neuer Bereich gilt ab heute; ein alter behält seinen Tag — oder bleibt ohne, wenn er von davor stammt', () => {
    const vorher = priv('gebet', 'leser')
    expect(bereicheSeit(vorher, priv('gebet', 'leser', 'svc:ton'), { leser: '2026-11-03' }, '2026-12-01')).toEqual({
      leser: '2026-11-03',
      'svc:ton': '2026-12-01',
    })
  })

  it('fällt ein Bereich weg, fällt sein Tag mit — kommt er wieder, zählt er neu', () => {
    const ohne = bereicheSeit(priv('gebet', 'leser'), priv('gebet'), { leser: '2026-11-03' }, '2026-12-01')
    expect(ohne).toEqual({})
    expect(bereicheSeit(priv('gebet'), priv('gebet', 'leser'), ohne, '2026-12-08')).toEqual({ leser: '2026-12-08' })
  })

  /*
   * Review 1.12.2026: Die Schalter wirken sofort. Wer einen Bereich aus Versehen
   * aus- und gleich wieder einschaltet, stand ab heute als neu darin da — und
   * fiel aus „Wen haben wir übersehen?".
   */
  it('am selben Tag aus und wieder an: der alte Tag gilt wieder — oder wieder keiner', () => {
    const vorher = priv('gebet', 'leser')
    const seit = { leser: '2026-11-03' }
    const weg = bereicheWegMerken(vorher, priv(), seit, '2026-12-01')
    expect(weg).toEqual({ gebet: { tag: '2026-12-01', seit: null }, leser: { tag: '2026-12-01', seit: '2026-11-03' } })
    expect(bereicheSeit(priv(), vorher, {}, '2026-12-01', weg)).toEqual({ leser: '2026-11-03' })
    // Gegenprobe: Erst am nächsten Tag wieder an — dann ist er neu.
    expect(bereicheSeit(priv(), vorher, {}, '2026-12-02', weg)).toEqual({ gebet: '2026-12-02', leser: '2026-12-02' })
    // Was von gestern ist, vergisst die nächste Änderung.
    expect(bereicheWegMerken(priv('gebet'), priv(), {}, '2026-12-02', weg)).toEqual({ gebet: { tag: '2026-12-02', seit: null } })
  })

  /*
   * Review 1.12.2026: Ein neuer Schüler mit nur „Schulung" stand sofort unter
   * „Noch nie dran: Partner" — den Partner gibt auch die Schulung
   * (`isQualified`), sein Tag stand aber nur an der Schulung.
   */
  it('qualifiziertSeit: der früheste Tag der Schalter, die den Bereich geben — ohne Tag bei einem davon keiner', () => {
    const mit = (an: string[], privSeit: Record<string, string>): Person => person({ priv: priv(...an), privSeit })
    expect(qualifiziertSeit(mit(['schulung'], { schulung: '2026-11-20' }), ['schulungPartner'])).toBe('2026-11-20')
    expect(qualifiziertSeit(mit(['schulung', 'schulungPartner'], { schulung: '2026-11-20' }), ['schulungPartner'])).toBeNull()
    expect(qualifiziertSeit(mit(['schulung', 'schulungVortrag'], { schulungVortrag: '2026-11-30' }), ['schulung', 'schulungVortrag'])).toBeNull()
    expect(
      qualifiziertSeit(mit(['schulung', 'schulungVortrag'], { schulung: '2026-11-25', schulungVortrag: '2026-11-30' }), ['schulung', 'schulungVortrag']),
    ).toBe('2026-11-25')
    // Ohne den Bereich gibt es keinen Tag — auch wenn noch einer da steht.
    expect(qualifiziertSeit(mit([], { gebet: '2026-11-20' }), ['gebet'])).toBeNull()
    // Gegenprobe: Der Partner gibt keine Schulung.
    expect(qualifiziertSeit(mit(['schulungPartner'], { schulungPartner: '2026-11-20' }), ['schulung'])).toBeNull()
  })
})

describe('Rollen & Qualifikation', () => {
  it('isQualified prüft nur den Schalter — keine Geschlechts-Sperre', () => {
    const sister = person({ female: true, priv: priv({ 'svc:mik': true }) })
    expect(isQualified(sister, 'svc:mik')).toBe(true)
    expect(isQualified(sister, 'svc:ton')).toBe(false) // Schalter aus
    expect(isQualified(sister, 'unbekannt')).toBe(false) // unbekannter Bereich
  })

  it('serviceQualKey präfixt Dienst-Bereiche', () => {
    expect(serviceQualKey('ton')).toBe('svc:ton')
  })
})


describe('workloadOf hält sich an die Platzgrenze der Dienste', () => {
  // Verkleinert der Planer einen Dienst, bleiben die Namen dahinter stehen
  // (`gespeicherteHelfer`) — als Last zählen sie nicht mehr. Bis T121 stand
  // daneben eine zweite Rechnung für die Quadrate im Zuteilungs-Blatt, und
  // dieselbe Zeile zeigte „frei" und ein belegtes Quadrat.
  const dienste = [{ key: 'ton', name: 'Ton', count: 1, qual: false }]

  function wochenMitZweitemTon(): ReturnType<typeof buildDemoWeeks> {
    const weeks = buildDemoWeeks()
    // Platz 0 gehört jemand anderem, Platz 1 liegt hinter `count: 1`.
    weeks[1]!.mid.helpers.ton = [{ name: 'Erste Person' }, { name: 'Zweite Person' }]
    return weeks
  }

  it('zählt einen Platz hinter svc.count nicht als Belegung', () => {
    expect(workloadOf(wochenMitZweitemTon(), alsPerson('Zweite Person'), dienste)).toBe(0)
  })

  it('ohne services zählt weiter alles', () => {
    expect(workloadOf(wochenMitZweitemTon(), alsPerson('Zweite Person'))).toBe(1)
  })

  it('der belegte Platz innerhalb der Grenze zählt weiterhin', () => {
    expect(workloadOf(wochenMitZweitemTon(), alsPerson('Erste Person'), dienste)).toBe(1)
  })
})

describe('tieHash (gemeinsamer Tie-Break)', () => {
  it('mischt nach: benachbarte Schlüssel liegen nicht benachbart', () => {
    // Ohne Avalanche bestimmt der Namensteil die hohen Bits und die Woche nur
    // die niedrigsten — dann ist die Rangfolge in JEDER Woche dieselbe.
    const a = tieHash('Anton Muster|0|1')
    const b = tieHash('Anton Muster|1|1')
    expect(Math.abs(a - b)).toBeGreaterThan(0xffffff)
  })

  it('ist stabil (gleicher Schlüssel, gleicher Wert)', () => {
    expect(tieHash('Anton Muster|3|1')).toBe(tieHash('Anton Muster|3|1'))
  })
})

describe('gehoertZu — wem eine Zuteilung gehört', () => {
  const anton = person({ id: 'p1', fn: 'Anton', ln: 'Muster' })
  const zwilling = person({ id: 'p2', fn: 'Anton', ln: 'Muster' }) // gleicher Anzeigename

  it('die Id entscheidet, sobald die Zuteilung eine trägt', () => {
    const slot = { name: 'Anton Muster', pid: 'p1' }
    expect(gehoertZu(slot, anton)).toBe(true)
    expect(gehoertZu(slot, zwilling)).toBe(false)
  })

  it('fällt NICHT auf den Namen zurück, wenn eine fremde Id dasteht', () => {
    // Sonst zählte eine Zuteilung, die ausdrücklich p1 meint, auch für p2 mit.
    expect(gehoertZu({ name: 'Anton Muster', pid: 'p1' }, zwilling)).toBe(false)
  })

  it('ohne Id (Altdaten) zählt der Anzeigename — für beide Gleichnamigen', () => {
    // Diese Zweideutigkeit kann keine Auflösung beheben; deshalb sind Vor- und
    // Nachname seit T110 je Versammlung eindeutig (`persons_name_eindeutig`).
    const alt = { name: 'Anton Muster' }
    expect(gehoertZu(alt, anton)).toBe(true)
    expect(gehoertZu(alt, zwilling)).toBe(true)
  })

  it('ein leerer Platz gehört niemandem', () => {
    expect(gehoertZu({ name: '' }, anton)).toBe(false)
    expect(gehoertZu(undefined, anton)).toBe(false)
    expect(gehoertZu({ name: '', pid: 'p1' }, anton)).toBe(false)
  })
})

describe('Auslastung zählt je Person, nicht je Name', () => {
  const anton = person({ id: 'p1', fn: 'Anton', ln: 'Muster' })
  const zwilling = person({ id: 'p2', fn: 'Anton', ln: 'Muster' })

  function wocheMitBeiden(): ReturnType<typeof buildDemoWeeks> {
    const weeks = buildDemoWeeks()
    const item = weeks[0]!.mid.sections[0]!.items.find((x) => !isSong(x)) as PartItem
    // Zwei Plätze, zwei verschiedene Personen — mit identischem Anzeigenamen.
    item.names[0] = { ...item.names[0], name: 'Anton Muster', pid: 'p1' }
    item.names[1] = { ...item.names[1], name: 'Anton Muster', pid: 'p2' }
    return weeks
  }

  it('zwei Gleichnamige teilen sich keine Strichliste', () => {
    // Über den Namen gezählt hätten beide je 2 — und die Auto-Zuteilung
    // stellte beide doppelt so weit hinten an, wie es stimmt.
    const weeks = wocheMitBeiden()
    expect(partWorkload(weeks, anton)).toBe(1)
    expect(partWorkload(weeks, zwilling)).toBe(1)
  })

  it('auch Hilfsdienste zählen je Person', () => {
    const weeks = buildDemoWeeks()
    weeks[0]!.mid.helpers.ton = [
      { name: 'Anton Muster', pid: 'p1' },
      { name: 'Anton Muster', pid: 'p2' },
    ]
    const dienste = [{ key: 'ton', name: 'Ton', count: 2, qual: false }]
    expect(workloadOf(weeks, anton, dienste)).toBe(1)
    expect(workloadOf(weeks, zwilling, dienste)).toBe(1)
  })
})

/**
 * **Die alte Liste, wenn sich nichts geändert hat** (Review, App #8): Der
 * Reducer räumt beim Löschen einer Person oder Gruppe Besuche, Vorträge,
 * Trolley-Termine und Plan-Einträge ab — und wo nichts abzuräumen war, muss die
 * Liste dieselbe bleiben. `persist.ts` erkennt an der Referenz, was zu
 * schreiben ist.
 */
describe('neuWennGeaendert', () => {
  const a = { id: 'a', pid: 'p1' }
  const b = { id: 'b', pid: 'p2' }

  it('ohne Änderung die alte Liste — map wie filter', () => {
    const alt = [a, b]
    expect(neuWennGeaendert(alt, alt.map((x) => (x.pid === 'weg' ? { ...x, pid: null } : x)))).toBe(alt)
    expect(neuWennGeaendert(alt, alt.filter((x) => x.pid !== 'weg'))).toBe(alt)
  })

  it('mit Änderung die neue — ein geänderter Eintrag oder einer weniger', () => {
    const alt = [a, b]
    const geaendert = alt.map((x) => (x.pid === 'p2' ? { ...x, pid: null } : x))
    expect(neuWennGeaendert(alt, geaendert)).toBe(geaendert)
    const kuerzer = alt.filter((x) => x.pid !== 'p1')
    expect(neuWennGeaendert(alt, kuerzer)).toBe(kuerzer)
  })
})

/**
 * **Der Vorsitz verlangt die Qualifikation seiner Zusammenkunft** — unter der
 * Woche `vorsitzMid`, am Wochenende `vorsitzWe` (läuft bei jedem Laden). Eine
 * verlegte Zusammenkunft bringt ihre Plätze mit; ohne Umschlüsseln verlangte
 * der Vorsitz danach die falsche, und die Automatik nähme jemanden, der nur den
 * anderen Vorsitz führt. Bis zum 31.10.2026 lief nur der Fall, in dem schon
 * alles stimmte.
 */
describe('normalizeChairKeys', () => {
  const lied: SongItem = { song: 'Lied 1' } as SongItem
  const lesung: PartItem = { iid: 'i2', title: 'Demoaufgabe 2', names: [{ name: 'Bernd Beispiel', bereichsKey: 'bibellesung' }] }
  const woche = (midKey: string | undefined, weKey: string | undefined): Week => ({
    range: '', book: '', start: '2026-09-07',
    mid: {
      date: '', end: '', helpers: {},
      sections: [{ label: 'X', farbe: 'gold', items: [lied, { iid: 'i1', title: 'Einleitende Worte', names: [{ name: 'Anna Beispiel', rolle: 'Vorsitz', ...(midKey ? { bereichsKey: midKey } : {}) }] }, lesung] }],
    },
    we: {
      date: '', end: '', helpers: {},
      sections: [{ label: 'Y', farbe: 'petrol', items: [{ iid: 'i3', title: 'Demoaufgabe 3', names: [{ name: 'Max Mustermann', ...(weKey ? { bereichsKey: weKey } : { rolle: 'Vorsitz' }) }] }] }],
    },
  })
  const schluessel = (w: Week) => [
    (w.mid.sections[0]!.items[1] as PartItem).names[0]!.bereichsKey,
    (w.we.sections[0]!.items[0] as PartItem).names[0]!.bereichsKey,
  ]

  it('der verlegte Vorsitz bekommt den Schlüssel seiner Zusammenkunft — auch einer ohne Schlüssel', () => {
    // Unter der Woche steht der Vorsitz vom Wochenende, am Wochenende einer ohne Bereich.
    const [neu] = normalizeChairKeys([woche('vorsitzWe', undefined)])
    expect(schluessel(neu!)).toEqual(['vorsitzMid', 'vorsitzWe'])
    // Was kein Vorsitz ist, bleibt dasselbe Objekt — auch das Lied.
    expect(neu!.mid.sections[0]!.items[0]).toBe(lied)
    expect(neu!.mid.sections[0]!.items[2]).toBe(lesung)
  })

  it('stimmt schon alles, bleiben Woche und Liste dieselben — und eine geänderte Woche ändert die andere nicht', () => {
    const richtig = woche('vorsitzMid', 'vorsitzWe')
    const liste = [richtig]
    expect(normalizeChairKeys(liste)).toBe(liste)
    const gemischt = normalizeChairKeys([richtig, woche('vorsitzWe', 'vorsitzWe')])
    expect(gemischt[0]).toBe(richtig)
    expect(schluessel(gemischt[1]!)).toEqual(['vorsitzMid', 'vorsitzWe'])
  })
})

/**
 * **Wohin der Weg aus einer Woche ohne Zusammenkunft führt** (Kongresswoche):
 * zur ersten, die stattfindet — unter der Woche vor dem Wochenende, über
 * Wochen hinweg, in denen beide ausfallen.
 */
describe('ersteZusammenkunftNach', () => {
  it('die nächste Woche unter der Woche — fällt die aus, ihr Wochenende', () => {
    const weeks = buildDemoWeeks()
    expect(ersteZusammenkunftNach(weeks, 0)).toMatchObject({ wi: 1, tab: 'mid' })
    weeks[1]!.dev = { mid: { cancelled: true } }
    expect(ersteZusammenkunftNach(weeks, 0)).toMatchObject({ wi: 1, tab: 'we' })
  })

  it('fallen in der Folgewoche beide aus (wieder ein Kongress), ist es die Woche danach — hinter der letzten keine', () => {
    const weeks = buildDemoWeeks()
    weeks[1]!.dev = { mid: { cancelled: true }, we: { cancelled: true } }
    expect(ersteZusammenkunftNach(weeks, 0)).toMatchObject({ wi: 2, tab: 'mid', week: weeks[2] })
    expect(ersteZusammenkunftNach(weeks, weeks.length - 1)).toBeNull()
  })
})
