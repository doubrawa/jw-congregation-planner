/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '../../src/app/context'
import { reducer } from '../../src/app/reducer'
import { setAnlass, setAnlassTermin } from '../../src/data/anlass'
import { deriveMyTasks } from '../../src/data/planung/aufgaben'
import type { Meeting, Person } from '../../src/data/types'
import { BLAETTER, demoZustand, entwicklerStart, parseDebugHash, type Blatt } from './demo-start'
import { DEMO_ADMIN, DEMO_PERSONS } from './testdaten'
import { ENTWICKLER_HEUTE, uhrAusHash, uhrStellen } from './uhr'

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-shot')
})
afterEach(() => vi.useRealTimers())

describe('demoZustand – der Bestand der Tests und der Entwicklerseite', () => {
  it('liefert die erfundenen Daten, ohne Datenbank — und ohne eigenen Datenstand', () => {
    // Bis zum 2.10.2026 hieß der Stand hier `demo`, und die App verhielt sich
    // an acht Stellen anders. Jetzt `ready` wie nach dem Laden; was ein Konto
    // braucht, bleibt mangels `userId` weg.
    const s = demoZustand()
    expect(s.dataStatus).toBe('ready')
    expect(s.userId).toBeNull()
    expect(s.congregationId).toBeNull()
    expect(s.persons).toBe(DEMO_PERSONS)
    expect(s.weeks.length).toBeGreaterThan(0)
    expect(s.admin).toBe(DEMO_ADMIN)
  })

  it('bindet die Namen an Personen wie der echte Ladevorgang — ein Namensvetter auf Zeit nimmt niemandem etwas', () => {
    /*
     * Gemessen am 1.10.2026 im Demo-Modus: „Manfred Albrecht" Feld für Feld auf
     * „Thomas Lindner" umbenannt und zurück — danach standen alle Aufgaben
     * Lindners bei Albrecht. Die Demo-Wochen trugen nur Namen, und eine
     * Umbenennung traf dann jeden Platz dieses Namens. Im Betrieb bindet
     * `pidsNachtragen` beim Laden; der Demo-Bestand tut es beim Start.
     */
    const s0 = demoZustand()
    const finde = (fn: string, ln: string) => s0.persons.find((p) => p.fn === fn && p.ln === ln)!
    const lindner = finde('Thomas', 'Lindner')
    const albrecht = finde('Manfred', 'Albrecht')
    const aufgaben = (s: AppState, p: Person) =>
      deriveMyTasks(s.weeks, s.services, `${p.fn} ${p.ln}`, {}, s.congregation.times, p.id).length
    const leitet = (s: AppState, name: string) => s.fsWeeks.flat().filter((i) => i.leader === name).length
    const vorher = {
      lindner: aufgaben(s0, lindner),
      albrecht: aufgaben(s0, albrecht),
      lindnerTreffpunkte: leitet(s0, 'Thomas Lindner'),
    }
    expect(vorher.lindner, 'Lindner hat im Bestand gar keine Aufgabe — der Fall prüft nichts').toBeGreaterThan(0)
    expect(vorher.lindnerTreffpunkte, 'Lindner leitet keinen Treffpunkt — der Fall prüft nichts').toBeGreaterThan(0)

    let s = s0
    for (const patch of [{ fn: 'Thomas' }, { ln: 'Lindner' }, { fn: 'Manfred' }, { ln: 'Albrecht' }]) {
      s = reducer(s, { type: 'updatePerson', id: albrecht.id, patch })
    }
    expect(aufgaben(s, lindner)).toBe(vorher.lindner)
    expect(aufgaben(s, albrecht)).toBe(vorher.albrecht)
    expect(leitet(s, 'Thomas Lindner')).toBe(vorher.lindnerTreffpunkte)
  })
})

describe('Die Woche des Gedächtnismahls (T243)', () => {
  it('steht in den Testdaten genau so da, wie die App sie anlegt', () => {
    const [, , , demo] = demoZustand().weeks
    const { memData, dev: _dev, anlass, ...rest } = demo!
    // Dieselbe Woche vor dem Anlass: das Wochenende wieder an seiner Stelle.
    const vorher = { ...rest, we: memData!.verdraengt! }
    const nachher = setAnlassTermin(setAnlass([vorher], 0, 'mem'), 0, { von: anlass!.von, zeit: anlass!.zeit, ort: anlass!.ort })[0]!
    expect(nachher.anlass).toEqual(anlass)
    expect(nachher.dev).toEqual(demo!.dev)
    expect(nachher.memData).toEqual(memData)
    // Programm und Felder gleich — in den Testdaten stehen dazu Lieder, Namen und zwei Dienste.
    const bau = (m: Meeting) => m.sections.map((s) => [s.label, s.farbe, s.items.map((i) => ('title' in i ? [i.title.replace(/ \d+/, ''), i.names.map((n) => [n.rolle, n.bereichsKey, n.male])] : []))])
    const ohneDienste = (m: Meeting) => bau(m).filter(([label]) => label !== 'HILFSDIENSTE')
    expect(JSON.stringify(ohneDienste(demo!.we))).toBe(JSON.stringify(ohneDienste(nachher.we)))
    expect(demo!.we.sections.map((s) => s.label)).toEqual(nachher.we.sections.map((s) => s.label))
    expect(demo!.we.end).toBe(nachher.we.end)
  })
})

describe('entwicklerStart – was der Hash der Entwicklerseite verlangt', () => {
  it('w= öffnet die genannte Woche — eine, die es nicht gibt, lässt die erste stehen', () => {
    expect(entwicklerStart('#s=planen&tab=we&w=4')).toMatchObject({ week: 3, tab: 'we' })
    expect(entwicklerStart('#s=planen&tab=edit&w=4')).toMatchObject({ week: 3, tab: 'edit' })
    expect(entwicklerStart('#s=planen&w=40').week).toBe(entwicklerStart('#s=planen').week)
    expect(entwicklerStart('#s=planen&w=0').week).toBe(entwicklerStart('#s=planen').week)
  })

  it('ohne Hash: Start-Bildschirm, angemeldet ist niemand — also keine eigenen Aufgaben', () => {
    const s = entwicklerStart('')
    expect(s.dataStatus).toBe('ready')
    expect(s.screen).toBe('start')
    expect(s.personId).toBeNull()
    expect(s.myTasks).toEqual([])
    expect(s.terminGewaehlt).toBe(false)
  })

  it('mit me=: „Meine Aufgaben" abgeleitet wie nach dem Laden — nicht fest vorgegeben', () => {
    /*
     * Bis zum 2.10.2026 standen hier im Demo-Modus feste Aufgaben, die mit den
     * Wochen nichts zu tun hatten. Jetzt rechnet die Seite wie der Betrieb —
     * und damit auch gegen heute. Gerechnet wird deshalb mit der Uhr der Seite.
     */
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(ENTWICKLER_HEUTE)
    const s = entwicklerStart('#s=aufgaben&me=p9')
    const simon = DEMO_PERSONS.find((p) => p.id === 'p9')!
    const erwartet = deriveMyTasks(s.weeks, s.services, `${simon.fn} ${simon.ln}`, s.confirmations, s.congregation.times, simon.id)
    expect(erwartet.length, 'Simon hat im Bestand keine Aufgabe — der Fall prüft nichts').toBeGreaterThan(0)
    for (const aufgabe of erwartet) {
      expect(s.myTasks.map((t) => t.id), aufgabe.id).toContain(aufgabe.id)
    }
    // Er hat noch nirgends zugesagt (DEMO_UNBESTAETIGT) — das Blatt läge also
    // bereit, beim Start bleibt es aber zu.
    expect(s.myTasks.every((t) => t.status === 'offen')).toBe(true)
    expect(s.confirmOpen).toBe(false)
  })

  /** Was ein Blatt offen hält — je Wert von `blatt=` ein Feld des Zustands. */
  const offen: Record<Blatt, (s: AppState) => unknown> = {
    aufgabe: (s) => s.myTaskId,
    absage: (s) => s.absageId,
    tausch: (s) => s.tauschId,
    s89: (s) => s.s89,
    zuteilen: (s) => s.slotSel,
    leiter: (s) => s.slotSel,
    sprache: (s) => s.langSheetOpen,
    uebernehmen: (s) => s.uebernehmen,
    notizen: (s) => s.autoErgebnis,
    offen: (s) => s.autoErgebnis?.offen.length,
  }
  /** Die Hashes, mit denen die Laufzeit-Messung die Blätter öffnet (`scripts/laufzeit-auftraege.mjs`). */
  const HASH: Record<Blatt, string> = {
    aufgabe: '#s=aufgaben&pl=0&me=p9',
    absage: '#s=aufgaben&pl=0&me=p9',
    tausch: '#s=aufgaben&pl=0&me=p12',
    s89: '#s=aufgaben&pl=0&me=p9',
    zuteilen: '#s=planen&tab=mid&me=p9',
    leiter: '#s=planen&tab=fs&w=3',
    sprache: '#s=einstellungen',
    uebernehmen: '#s=freie&pl=0&me=p9',
    notizen: '#s=planen&tab=mid',
    offen: '#s=planen&tab=mid',
  }

  it.each(BLAETTER)('blatt=%s öffnet sein Blatt — mit dem Bestand und der Uhr der Seite (T173)', (blatt) => {
    // Bliebe es zu, mäße die Laufzeit-Messung still den Bildschirm darunter.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(ENTWICKLER_HEUTE)
    expect(offen[blatt](entwicklerStart(HASH[blatt]))).toBeFalsy()
    expect(offen[blatt](entwicklerStart(`${HASH[blatt]}&blatt=${blatt}`))).toBeTruthy()
  })

  it('ein unbekanntes Blatt übergeht der Hash', () => {
    expect(parseDebugHash('#s=start&blatt=gibtsnicht')?.blatt).toBeUndefined()
  })

  it('liest s/l/c/t/p aus dem Hash', () => {
    // `c=` darf den deutschen Namen tragen — geführt wird der jw.org-Code.
    const s = entwicklerStart('#s=programm&l=en&c=Englisch&t=dunkel&p=p9')
    expect(s.screen).toBe('programm')
    expect(s.lang).toBe('en')
    expect(s.congLang).toBe('en')
    expect(s.theme).toBe('dunkel')
    expect(s.selectedPersonId).toBe('p9')
  })

  it('me=<Person> meldet jemanden an — p= wählt nur aus', () => {
    /*
     * Zwei verschiedene Dinge, die sich leicht verwechseln: `p` ist die im
     * Personen-Screen **ausgewählte** Person, `me` die **angemeldete**. Nur an
     * `me` hängt, was persönlich ist — der DU-Chip, „Deine Einträge" und die
     * Treffpunkte der eigenen Predigtdienstgruppe.
     */
    const s = entwicklerStart('#s=programm&p=p1&me=p9')
    expect(s.personId).toBe('p9')
    expect(s.selectedPersonId).toBe('p1')
    expect(entwicklerStart('#s=programm&p=p1').personId).toBeNull()
  })

  it('tab und pl (Rechte) steuern Reiter und Rolle für Doku-Screenshots', () => {
    const s = entwicklerStart('#s=planen&tab=fs&pl=0')
    expect(s.tab).toBe('fs')
    expect(s.admin).toBe(false) // pl=0 → Verkündiger-Ansicht
    // Ein gewählter Reiter springt beim ersten Navigieren nicht weg.
    expect(s.terminGewaehlt).toBe(true)
    expect(entwicklerStart('#s=planen&pl=1').admin).toBe(true)
  })

  it('fb=<Bereich> wählt den Reiter im Predigtdienst (T120) — nur bekannte Bereiche', () => {
    expect(entwicklerStart('#s=planen&tab=fs&fb=gruppenbesuche').fsBereich).toBe('gruppenbesuche')
    expect(entwicklerStart('#s=planen&tab=fs&fb=grundplan').fsBereich).toBe('grundplan')
    expect(entwicklerStart('#s=programm&tab=fs&fb=trolleys').fsBereich).toBe('trolleys')
    expect(entwicklerStart('#s=planen&tab=fs&fb=quatsch').fsBereich).toBe('treffpunkte')
  })

  it('die Seite bringt Gruppenbesuche mit — der Testbestand der Tests nicht', () => {
    // Die Tests laufen mit der echten Uhr; Besuche im gemeinsamen Bestand
    // machten jede Ansicht des Predigtdienstes vom Kalender abhängig.
    expect(entwicklerStart('').gruppenbesuche.length).toBeGreaterThan(0)
    expect(demoZustand().gruppenbesuche).toEqual([])
  })

  it('ebenso die Trolleys, samt Aufgabenbereich — der Testbestand nicht', () => {
    const seite = entwicklerStart('')
    expect(seite.trolleys.length).toBeGreaterThan(0)
    expect(seite.trolleyTermine.length).toBeGreaterThan(0)
    expect(seite.persons.find((p) => p.id === 'p9')?.priv.zeugnis).toBe(true)
    const tests = demoZustand()
    expect(tests.trolleys).toEqual([])
    expect(tests.trolleyTermine).toEqual([])
    expect(tests.persons.some((p) => p.priv.zeugnis)).toBe(false)
  })

  it('ebenso die Weiteren Pläne — und tab=wp öffnet ihr Thema (T120, Phase 5)', () => {
    const seite = entwicklerStart('#s=programm&tab=wp')
    expect(seite.tab).toBe('wp')
    expect(seite.plaene.length).toBeGreaterThan(0)
    expect(seite.planEintraege.length).toBeGreaterThan(0)
    expect(demoZustand().plaene).toEqual([])
  })

  it('fs=<Faktor> setzt die Schriftgröße — nur Stufen der Skala', () => {
    expect(entwicklerStart('#s=profil&fs=1.45').fontScale).toBe(1.45)
    expect(entwicklerStart('#s=profil&fs=1.1').fontScale).toBe(1) // nicht auf der Skala
  })

  it('shot=1 schaltet den Screenshot-Modus ein (data-shot am <html>)', () => {
    entwicklerStart('#s=start&shot=1')
    expect(document.documentElement.dataset.shot).toBe('1')
  })
})

describe('parseDebugHash', () => {
  it('stale=<Stunden> täuscht einen so alten Offline-Stand vor', () => {
    const jetzt = Date.UTC(2026, 9, 2, 12)
    expect(parseDebugHash('#s=programm&stale=5', jetzt)?.staleAt).toBe(jetzt - 5 * 3600_000)
  })

  it('ohne stale bleibt der Stand aktuell, ein leerer Hash ist gar keiner', () => {
    expect(parseDebugHash('#s=programm')?.staleAt).toBeUndefined()
    expect(parseDebugHash('')).toBeNull()
    expect(parseDebugHash('#')).toBeNull()
  })
})

describe('uhrStellen – die Uhr der Entwicklerseite', () => {
  it('stellt Date.now, new Date() und Date() — alles andere am Datum bleibt', () => {
    const echt = Date
    const zurueck = uhrStellen(ENTWICKLER_HEUTE)
    try {
      expect(Math.abs(Date.now() - ENTWICKLER_HEUTE.getTime())).toBeLessThan(5_000)
      expect(Math.abs(new Date().getTime() - ENTWICKLER_HEUTE.getTime())).toBeLessThan(5_000)
      expect(Date()).toContain('Sep 07 2026')
      // Feste Zeitpunkte, Rechnen und Prüfen gehen wie immer.
      expect(new Date(0).getTime()).toBe(0)
      expect(new Date(2026, 9, 2).getMonth()).toBe(9)
      expect(Date.UTC(2026, 0, 1)).toBe(echt.UTC(2026, 0, 1))
      expect(new Date()).toBeInstanceOf(echt)
      expect(new echt(1) instanceof Date).toBe(true)
    } finally {
      zurueck()
    }
    expect(Date).toBe(echt)
  })

  it('`uhr=` stellt einen anderen Tag, 9 Uhr — Unsinn lässt die gewöhnliche Uhr stehen', () => {
    expect(uhrAusHash('#s=auswertung&uhr=2026-10-12')).toEqual(new Date(2026, 9, 12, 9, 0))
    expect(uhrAusHash('#s=auswertung')).toBeNull()
    expect(uhrAusHash('#uhr=12.10.2026')).toBeNull()
    expect(uhrAusHash('#uhr=2026-10-45')).toBeNull()
    // Mit Uhrzeit — für die Anwesenden, die erst ab Beginn der Zusammenkunft zählen (T152).
    expect(uhrAusHash('#uhr=2026-09-08T19:30')).toEqual(new Date(2026, 8, 8, 19, 30))
    expect(uhrAusHash('#uhr=2026-09-08T25:00')).toBeNull()
  })

  it('die Zeit läuft von dort weiter — sonst stünden Toasts und Zähler still', async () => {
    const zurueck = uhrStellen(ENTWICKLER_HEUTE)
    try {
      const vorher = Date.now()
      await new Promise((fertig) => setTimeout(fertig, 25))
      expect(Date.now()).toBeGreaterThan(vorher)
    } finally {
      zurueck()
    }
  })
})
