/**
 * **Der Abend des Gedächtnismahls** (T243) — sein Programm, seine Dienste und
 * wie er in die Woche kommt.
 *
 * Das Arbeitsheft hat für ihn keine Seite, und der Import bringt nur das Datum
 * mit. Der Abend selbst entsteht deshalb hier: Lied und Gebet, die Ansprache,
 * die beiden Gebete für Brot und Wein, das Herumreichen der Symbole, zum
 * Schluss wieder Lied und Gebet (Zuschnitt des Betreibers).
 *
 * **Er tritt an die Stelle der Zusammenkunft, die er verdrängt** (`mid` oder
 * `we`), statt als dritte danebenzustehen: So laufen Aufgaben, Zusagen,
 * Erinnerungen, Kalender, Druck und Anwesende wie bei jeder anderen, auch in
 * den Edge Functions. Was er ersetzt, bleibt in `memData` liegen und kommt
 * zurück, wenn der Anlass wieder geht.
 *
 * **Die Hilfsdienste der anderen Tage gelten nicht.** Welche Ordner es braucht,
 * hängt am Ort — Türordner, Garderobe —, und Mikrofone gibt es keine. Der
 * Planer legt die Dienste des Abends deshalb selbst an, jeden mit seiner Zahl
 * an Plätzen. Es sind Punkte eines eigenen Abschnitts (`mahldienste`), keine
 * `helpers`: Die gehören zu den eingestellten Diensten, mit Bereich, Tausch und
 * freien Plätzen.
 *
 * **Geplant wird von Hand.** Die Automatik lässt den Abend aus (`tabsImUmfang`).
 */

import { istMahlProgramm, MAHL_MINUTEN, versatzAbMontag } from '../../supabase/functions/_shared/planung.ts'
import { neueItemId } from '../../supabase/functions/_shared/zuteilungen.ts'
import { LABEL_ABSCHLUSS, LABEL_EROEFFNUNG, LABEL_GEDAECHTNISMAHL, LABEL_MAHLDIENSTE } from './constants'
import { nachDienstnamen } from './dienste'
import { isSong, istArt, istAusgefallen, klonWoche, MEETING_TABS, programmPlaetze, ROLE_OWN_SPEAKER } from './helpers'
import { wdAusVersatz } from './meeting-dates'
import { closingSongNr, endeAusStartzeit, openingSongNr } from './meeting-edit'
import type { Abweichung, Meeting, MeetingKey, PartItem, SlotAssignment, SlotSelection, Week } from './types'

/** Der Punkt, dessen Platzzahl der Planer einstellt. */
export const TITEL_SYMBOLE = 'Symbole herumreichen'
/** So viele Brüder reichen die Symbole herum, solange nichts anderes eingestellt ist. */
const SYMBOLE_PLAETZE = 4
/** Mehr Plätze hat kein Punkt des Abends — auch nicht in einer gemieteten Halle. */
export const MAHL_PLAETZE_HOECHSTENS = 20

/**
 * Dienste, die sich zum Antippen anbieten — kanonisch deutsch, angezeigt in der
 * Sprache des Lesers. Alles andere schreibt der Planer selbst.
 */
export const MAHL_DIENST_VORSCHLAEGE = ['Türordner', 'Garderobe', 'Parkplatz', 'Ton / Video'] as const

/**
 * Die nächsten Termine, wie jw.org sie auf seiner Seite zum Gedächtnismahl
 * nennt. Sie füllen das Datumsfeld vor, mehr nicht: Für ein Jahr, das hier
 * fehlt, trägt der Planer den Tag selbst ein, und der Import liest ihn ohnehin
 * aus dem Arbeitsheft.
 */
export const MAHL_TERMINE: readonly string[] = ['2027-03-22', '2028-04-09']

/** Ist diese Zusammenkunft der Abend des Gedächtnismahls? */
export function istMahlAbend(meeting: Meeting | undefined): boolean {
  return istMahlProgramm(meeting?.sections)
}

/**
 * **Wird in dieser Zusammenkunft reihum zugeteilt?** Nur dort wählt die
 * Automatik, und nur diese Zusammenkünfte sagen, wer wie lange nicht dran war.
 *
 * Eine ausgefallene hat keine Zuteilungen — ihre ruhen nur. Und das
 * Gedächtnismahl plant niemand reihum: Der ganze Abend wird einmal im Jahr von
 * Hand besetzt (Betreiber); wer dort betet, ist an den anderen Tagen deshalb
 * nicht später dran.
 */
export function reihumGeplant(week: Week | undefined, tab: MeetingKey): boolean {
  return !istAusgefallen(week, tab) && !istMahlAbend(week?.[tab])
}

/**
 * **Welche Zusammenkunft das Mahl an diesem Tag verdrängt** — die unter der
 * Woche, wenn es auf Montag bis Freitag fällt, sonst die am Wochenende; `null`
 * ohne gültiges Datum.
 *
 * **Nicht die, deren Tag mit dem Mahl zusammenfällt.** Das Arbeitsheft lässt die
 * Woche des Mahls vollständig aus, sobald es auf einen Werktag fällt —
 * gemessen an der Ausgabe März/April 2026 (Mahl Donnerstag, 2. April; die
 * Wochenseite fehlt) gegen März/April 2024 (Sonntag, 24. März; alle Seiten da).
 * Diese Entscheidung trifft der Herausgeber für alle Versammlungen zugleich,
 * ohne ihre Zusammenkunftstage zu kennen: Wer dienstags zusammenkommt, hat für
 * den 2. April kein Programm und kommt also auch nicht zusammen.
 */
export function verdraengteZusammenkunft(iso: string | undefined): MeetingKey | null {
  const versatz = iso ? wochentagVersatz(iso) : null
  if (versatz === null) return null
  return versatz <= 4 ? 'mid' : 'we' // 0 = Montag … 6 = Sonntag
}

/**
 * Tage nach Montag (0–6) für ein ISO-Datum — `null`, wenn es keines ist.
 *
 * **Gerechnet, nicht über `Date` gelesen.** `new Date('2026-03-31')` ist
 * Mitternacht UTC; in westlichen Zeitzonen ist das lokal noch der Vortag, und
 * `getDay()` läge um eins daneben — verdrängt würde die falsche Zusammenkunft.
 * Der Fehler wäre in Mitteleuropa nie aufgefallen, auch keinem Test. Die Formel
 * (nach Sakamoto) kennt keine Zeitzone.
 */
function wochentagVersatz(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const jahr = Number(m[1])
  const monat = Number(m[2])
  const tag = Number(m[3])
  if (monat < 1 || monat > 12 || tag < 1 || tag > 31) return null
  const versatzImJahr = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4]
  const j = monat < 3 ? jahr - 1 : jahr
  const sonntagBasiert =
    (j + Math.floor(j / 4) - Math.floor(j / 100) + Math.floor(j / 400) + (versatzImJahr[monat - 1] ?? 0) + tag) % 7
  return versatzAbMontag(sonntagBasiert)
}

/* ---- Das Programm ---------------------------------------------------------- */

/** Der leere Abend: das Programm, noch ohne Dienste. */
function neuerAbend(): Meeting {
  const platz = (rest: Omit<SlotAssignment, 'name'> = {}): SlotAssignment => ({ name: '', ...rest })
  const punkt = (title: string, names: SlotAssignment[]): PartItem => ({ iid: neueItemId(), title, names })
  const gebet = { bereichsKey: 'gebet' }
  return {
    date: '',
    end: '',
    // Die Sprachvarianten der Woche tragen das Programm, das hier verdrängt ist —
    // ihre Titel dürfen sich nicht darüberlegen (`localizedWeek`).
    umgebaut: true,
    sections: [
      {
        label: LABEL_EROEFFNUNG,
        kind: 'eroeffnung',
        farbe: 'neutral',
        items: [punkt('Lied · Gebet', [platz({ rolle: 'Vorsitz', bereichsKey: 'vorsitzWe' }), platz({ rolle: 'Gebet', ...gebet })])],
      },
      {
        label: LABEL_GEDAECHTNISMAHL,
        kind: 'gedaechtnismahl',
        farbe: 'wein',
        items: [
          // Meist ein Bruder der Versammlung; ein Gastredner geht wie beim öffentlichen Vortrag als Freitext.
          punkt('Ansprache', [platz({ rolle: ROLE_OWN_SPEAKER, bereichsKey: 'vortrag' })]),
          punkt('Gebet für das Brot', [platz(gebet)]),
          punkt('Gebet für den Wein', [platz(gebet)]),
          punkt(TITEL_SYMBOLE, Array.from({ length: SYMBOLE_PLAETZE }, () => platz({ male: true }))),
        ],
      },
      { label: LABEL_ABSCHLUSS, kind: 'abschluss', farbe: 'neutral', items: [punkt('Lied · Gebet', [platz({ rolle: 'Gebet', ...gebet })])] },
      { label: LABEL_MAHLDIENSTE, kind: 'mahldienste', farbe: 'neutral2', items: [] },
    ],
    helpers: {},
  }
}

/** Die Punkte eines Abschnitts, ohne Lieder. */
function punkteVon(meeting: Meeting, art: 'gedaechtnismahl' | 'mahldienste'): PartItem[] {
  const section = meeting.sections.find((s) => istArt(s, art))
  return (section?.items ?? []).filter((it): it is PartItem => !isSong(it))
}

/** Die Dienste des Abends, in der Folge, in der sie dazukamen. */
export function mahlDienste(meeting: Meeting): PartItem[] {
  return punkteVon(meeting, 'mahldienste')
}

/** Dieselben alphabetisch in der Sprache des Lesers — so zeigt sie jede Liste, wie die übrigen Hilfsdienste. */
export function mahlDiensteAlphabetisch(meeting: Meeting, tu: (text: string) => string, locale: string): PartItem[] {
  return nachDienstnamen(mahlDienste(meeting), (item) => ({ name: tu(item.title), kennung: item.iid }), locale)
}

/** Der Punkt „Symbole herumreichen" — seine Platzzahl ist einstellbar. */
export function mahlSymbole(meeting: Meeting): PartItem | undefined {
  return punkteVon(meeting, 'gedaechtnismahl').find((it) => it.title === TITEL_SYMBOLE)
}

/** Gehört der gewählte Platz zu „Symbole herumreichen"? */
export function istSymbolePlatz(meeting: Meeting, sel: SlotSelection): boolean {
  if (sel.kind !== 'part') return false
  const symbole = mahlSymbole(meeting)
  return symbole !== undefined && meeting.sections[sel.si]?.items[sel.ii] === symbole
}

/**
 * So wenige Plätze kann ein Punkt haben: bis zum letzten besetzten, mindestens
 * einen. Ein „−" nimmt nur leere Plätze weg — wer eingeteilt ist, wird im Plan
 * ausgetragen, wo es ihm auch gesagt wird.
 */
export function mindestPlaetze(item: PartItem): number {
  let n = item.names.length
  while (n > 1 && !item.names[n - 1]?.name) n--
  return Math.max(n, 1)
}

/* ---- Einrichten ------------------------------------------------------------ */

/**
 * Den Abend der Woche `wi` ändern. `tun` bekommt die Kopie und sagt, ob es etwas
 * geändert hat; sonst kommt dieselbe Liste zurück — daran erkennt `persist`,
 * dass es nichts zu schreiben gibt.
 */
function imAbend(weeks: Week[], wi: number, tun: (meeting: Meeting) => boolean): Week[] {
  const tab = mahlStelle(weeks[wi])
  const next = tab ? klonWoche(weeks, wi) : null
  const meeting = tab ? next?.[wi]?.[tab] : undefined
  return next && meeting && tun(meeting) ? next : weeks
}

/** An welcher Stelle der Woche der Abend steht — `null` in jeder anderen Woche. */
export function mahlStelle(week: Week | undefined): MeetingKey | null {
  return week ? (MEETING_TABS.find((tab) => istMahlAbend(week[tab])) ?? null) : null
}

/** Die Platzzahl eines Dienstes oder der Symbole setzen — nie unter die besetzten. */
export function setMahlPlaetze(weeks: Week[], wi: number, iid: string, anzahl: number): Week[] {
  return imAbend(weeks, wi, (meeting) => {
    const item = [mahlSymbole(meeting), ...mahlDienste(meeting)].find((it) => it?.iid === iid)
    if (!item) return false
    const n = Math.min(Math.max(anzahl, mindestPlaetze(item)), MAHL_PLAETZE_HOECHSTENS)
    if (n === item.names.length) return false
    // Ein neuer Platz verlangt, was die anderen verlangen (Symbole: nur Brüder).
    const male = item.names[0]?.male
    while (item.names.length < n) item.names.push({ name: '', ...(male ? { male } : {}) })
    item.names.length = n
    return true
  })
}

/** Einen Dienst anlegen. Gibt es ihn schon, bekommt er einen Platz mehr. */
export function mahlDienstHinzu(weeks: Week[], wi: number, titel: string): Week[] {
  const title = titel.trim()
  if (!title) return weeks
  const tab = mahlStelle(weeks[wi])
  const meeting = tab ? weeks[wi]?.[tab] : undefined
  const da = meeting && mahlDienste(meeting).find((it) => it.title.toLocaleLowerCase() === title.toLocaleLowerCase())
  if (da) return setMahlPlaetze(weeks, wi, da.iid, da.names.length + 1)
  return imAbend(weeks, wi, (m) => {
    const section = m.sections.find((s) => istArt(s, 'mahldienste'))
    section?.items.push({ iid: neueItemId(), title, names: [{ name: '' }] })
    return section !== undefined
  })
}

/** Einen Dienst streichen, mit seinen Plätzen. */
export function mahlDienstWeg(weeks: Week[], wi: number, iid: string): Week[] {
  return imAbend(weeks, wi, (meeting) => {
    const section = meeting.sections.find((s) => istArt(s, 'mahldienste'))
    const i = section?.items.findIndex((it) => !isSong(it) && it.iid === iid) ?? -1
    if (!section || i < 0) return false
    section.items.splice(i, 1)
    return true
  })
}

/* ---- In die Woche und wieder heraus ---------------------------------------- */

/**
 * **Den Abend dort stehen haben, wo sein Datum ihn hinstellt** — nach jeder
 * Änderung am Termin des Anlasses. Er wird eingesetzt, wechselt mit einem neuen
 * Tag die Stelle und trägt Tag und Uhrzeit. Ohne Datum steht er nirgends: Erst
 * mit ihm ist bekannt, welche Zusammenkunft er verdrängt.
 *
 * Ohne eingetragene Uhrzeit bleibt sie leer (`''`) — die der verdrängten
 * Zusammenkunft wäre geraten.
 *
 * `gestrichen`: Die Woche hatte ihren Tag, aber noch keinen Abend, und der
 * Anlass ließ die Zusammenkunft nur ausfallen. Dieser Strich gehört ihr nicht
 * und geht mit.
 */
export function mahlAbgleichen(week: Week, gestrichen = false): Week {
  const von = week.anlass?.von
  const tab = week.anlass?.art === 'mem' ? verdraengteZusammenkunft(von) : null
  const versatz = von ? wochentagVersatz(von) : null
  if (!tab || versatz === null) return mahlHerausnehmen(week)
  let w = week
  if (w.memData?.tab && w.memData.tab !== tab) w = mahlHerausnehmen(w)
  if (w.memData?.tab !== tab) w = einsetzen(w, tab, gestrichen)
  const time = w.anlass?.zeit ?? ''
  return {
    ...w,
    dev: { ...w.dev, [tab]: { wd: wdAusVersatz(versatz), time } },
    [tab]: { ...w[tab], end: endeAusStartzeit(time, '', MAHL_MINUTEN) },
  }
}

/** Den Abend an diese Stelle setzen; was dort stand, bleibt in `memData` liegen. */
function einsetzen(week: Week, tab: MeetingKey, gestrichen: boolean): Week {
  const { cancelled, ...rest } = week.dev?.[tab] ?? {}
  const dev: Abweichung = { ...rest, ...(cancelled && !gestrichen ? { cancelled } : {}) }
  return {
    ...week,
    [tab]: week.memData?.abend ?? neuerAbend(),
    memData: {
      tab,
      verdraengt: week[tab],
      ...(Object.keys(dev).length > 0 ? { verdraengtDev: dev } : {}),
    },
  }
}

/**
 * Den Abend aus der Woche nehmen: Die verdrängte Zusammenkunft kommt mit ihren
 * Zuteilungen zurück. Ein Abend, an dem schon geplant ist, ruht in `memData` —
 * wer das Gedächtnismahl nur versehentlich abwählt, findet ihn wieder.
 */
export function mahlHerausnehmen(week: Week): Week {
  const { tab, verdraengt, verdraengtDev } = week.memData ?? {}
  if (!tab || !verdraengt) return week
  const abend = week[tab]
  const { [tab]: _termin, ...andere } = week.dev ?? {}
  const dev = verdraengtDev ? { ...andere, [tab]: verdraengtDev } : andere
  const { memData: _weg, ...ohne } = week
  return {
    ...ohne,
    [tab]: verdraengt,
    dev: Object.keys(dev).length > 0 ? dev : undefined,
    ...(istBegonnen(abend) ? { memData: { abend } } : {}),
  }
}

/** Steht an dem Abend schon etwas, das verloren ginge? */
function istBegonnen(abend: Meeting): boolean {
  return (
    [...programmPlaetze(abend)].some(({ slot }) => slot.name) ||
    mahlDienste(abend).length > 0 ||
    mahlSymbole(abend)?.names.length !== SYMBOLE_PLAETZE ||
    openingSongNr(abend) !== '' ||
    closingSongNr(abend) !== ''
  )
}
