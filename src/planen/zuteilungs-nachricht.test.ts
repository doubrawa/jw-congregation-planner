import { describe, expect, it } from 'vitest'
import { buildDemoWeeks } from '../../tests/testdaten/testdaten'
import { deriveMyTasks } from '../data/planung/aufgaben'
import type { MeetingTimes, MyTask, Service } from '../data/types'
import { APP_LANGS } from '../i18n/langs'
import { dict, loadOverlay } from '../i18n/ui'
import { zuteilungsNachricht } from './zuteilungs-nachricht'

/**
 * **Die Nachricht an jemanden ohne Konto** (T241). Er sieht die App nicht — was
 * nicht im Text steht, weiß er nicht: wann, was, und bei einer Schulungsaufgabe
 * alles, was sonst auf dem S-89 steht.
 */

const ZEITEN: MeetingTimes = { mid: { wd: 2, time: '19:00' }, we: { wd: 0, time: '10:00' } }
const DIENSTE: Service[] = [{ key: 'mik', name: 'Mikrofone', count: 2, groups: false }]

/** Eine Aufgabe, wie „Meine Aufgaben" sie ableitet. */
const aufgabe = (over: Partial<MyTask>): MyTask => ({ id: 'k', title: '', date: 'Dienstag, 8. September · 19:00', status: 'offen', s89: null, ...over })

const DIENST = aufgabe({ rolle: 'Mikrofone', date: 'Sonntag, 13. September · 10:00' })
const GESPRAECH = aufgabe({
  title: 'Gespräche beginnen',
  rolle: 'Schüler',
  s89: {
    name: 'Elke Brandt', partner: 'Lena Hoffmann', date: 'Dienstag, 8. September · 19:00',
    type: 'Gespräche beginnen · Von Haus zu Haus', point: 'lmd Lektion 1', aux: false,
  },
})

describe('Der Text der Nachricht', () => {
  it('nennt Termin und Dienst — kurz genug für einen Chat', async () => {
    expect(await zuteilungsNachricht('Elke', [DIENST], 'de')).toBe(
      'Hallo Elke,\n\ndu bist eingeteilt:\n\nSonntag, 13. September · 10:00\nMikrofone\n\nKannst du das übernehmen? Gib mir bitte kurz Bescheid.',
    )
  })

  it('mehrere Aufgaben stehen in einer Nachricht, je mit ihrem Termin', async () => {
    const text = await zuteilungsNachricht('Elke', [GESPRAECH, DIENST], 'de')
    expect(text.match(/Hallo/g)).toHaveLength(1)
    expect(text).toContain('lmd Lektion 1\nSchüler: Elke Brandt\nPartner: Lena Hoffmann\n\nSonntag, 13. September · 10:00\nMikrofone\n')
  })

  it('eine Schulungsaufgabe trägt Rahmen, Lektion und beide Namen — für Schüler und Partner derselbe Text', async () => {
    const schueler = await zuteilungsNachricht('Elke', [GESPRAECH], 'de')
    expect(schueler).toContain('Gespräche beginnen · Von Haus zu Haus\nlmd Lektion 1\nSchüler: Elke Brandt\nPartner: Lena Hoffmann')
    const partner = await zuteilungsNachricht('Elke', [{ ...GESPRAECH, rolle: 'Partner' }], 'de')
    expect(partner).toBe(schueler)
  })

  it('wer in der Zusätzlichen Klasse dran ist, erfährt es — im Hauptsaal steht nichts', async () => {
    const klasse = { ...GESPRAECH, s89: { ...GESPRAECH.s89!, aux: true } }
    expect(await zuteilungsNachricht('Elke', [klasse], 'de')).toContain(dict('de').auxKlasse)
    expect(await zuteilungsNachricht('Elke', [GESPRAECH], 'de')).not.toContain(dict('de').auxKlasse)
  })

  it('aus einer echten Woche: die Bibellesung nennt ihre Lektion, keinen Partner', async () => {
    const weeks = buildDemoWeeks()
    const lesung = weeks
      .flatMap((w) => w.mid.sections)
      .flatMap((s) => s.items)
      .flatMap((it) => ('names' in it ? it.names : []))
      .find((n) => n.bereichsKey === 'bibellesung' && n.name)!
    const task = deriveMyTasks(weeks, DIENSTE, lesung.name, {}, ZEITEN, lesung.pid).find((a) => a.s89)!
    const text = await zuteilungsNachricht('Probe', [task], 'de')
    expect(text).toContain('Bibellesung')
    expect(text).toContain(task.s89!.point)
    expect(text).not.toContain('Partner:')
    expect(text).not.toMatch(/undefined|null|\{\w+\}/)
  })
})

describe('In der Sprache der Versammlung', () => {
  it('kommt mit Termin, Rolle und Anrede — das Wörterbuch lädt sie selbst nach', async () => {
    // Zuerst, solange das polnische Wörterbuch noch nicht geladen ist: Sonst
    // stünde still der englische Rückfall da.
    const text = await zuteilungsNachricht('Elke', [DIENST], 'pl')
    expect(text).toContain('Elke')
    expect(text).toContain('września')
    expect(text).not.toContain('September')
    expect(text).not.toContain('Hallo')
  })

  it('jede Sprache trägt Anrede und Aufgaben, die Aufgaben als eigenen Absatz', async () => {
    await Promise.all(APP_LANGS.map(({ code }) => loadOverlay(code)))
    for (const { code } of APP_LANGS) {
      const vorlage = dict(code).zuteilungNachricht
      expect(vorlage, code).toContain('{name}')
      expect(vorlage, code).toContain('\n\n{aufgaben}\n\n')
      expect(await zuteilungsNachricht('Elke', [GESPRAECH, DIENST], code), code).not.toMatch(/\{\w+\}/)
      if (code !== 'de') expect(vorlage, `${code}: noch deutsch oder englisch`).not.toBe(code === 'en' ? dict('de').zuteilungNachricht : dict('en').zuteilungNachricht)
    }
  })

  it('mit mehreren Aufgaben spricht sie auf Persisch und Türkisch nicht von einer', async () => {
    const zwei = [GESPRAECH, DIENST]
    expect(await zuteilungsNachricht('Elke', zwei, 'fa')).not.toContain('این وظیفه')
    expect(await zuteilungsNachricht('Elke', zwei, 'tr')).not.toContain('şu görev ')
  })
})
