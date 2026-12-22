/*
 * Echtes Kalenderdatum einer Zusammenkunft aus dem ISO-Wochenstart plus dem
 * Wochentag-Versatz der jeweiligen Zusammenkunft. Bewusst dieselbe Logik wie
 * supabase/functions/send-reminders/index.ts (dort für die Erinnerungen), hier
 * für den Countdown-Chip der persönlichen Aufgaben.
 *
 * `week.start` ist der Montag der Woche (nur bei jw.org-importierten Wochen
 * gesetzt); Demo-/Vorlagen-Wochen haben keins → kein Countdown.
 */
import { ortDerZusammenkunft, zeitDerWoche } from '../../supabase/functions/_shared/planung.ts'
import { abweichung, istAusgefallen, MEETING_TABS } from './helpers'
import type { MeetingKey, MeetingTimes, Week } from './types'

/**
 * Wochentag (0 = Sonntag … 6 = Samstag) → Tage nach Montag.
 *
 * Die eine Umrechnung zwischen den beiden Zählungen, die es hier gibt: Ein
 * Wochentag steht überall als Zahl (`FsRule.wd`, `Abweichung.wd`,
 * `MeetingTime.wd`), gerechnet wird ab dem Montag der Woche (`Week.start`).
 *
 * Hier standen stattdessen vier Tabellen und drei reguläre Ausdrücke: Kürzel →
 * Versatz, deutscher Name → Versatz (samt „Sonnabend"), die erste Uhrzeit in
 * einem Text, der erste Wochentag in einem Text. Sie lasen Tag und Uhrzeit aus
 * **Anzeigetexten** zurück — aus der Regelzeit der Versammlung („Di 19:00 · So
 * 10:00") und aus dem `date`-Feld der Zusammenkunft. Beide Quellen tragen
 * inzwischen Werte: die Versammlung vier Spalten, die Woche ihre `Abweichung`.
 */
export function versatzAbMontag(wd: number): number {
  return (wd + 6) % 7
}

/** Die Gegenrichtung: Tage nach Montag → Wochentag (0 = Sonntag … 6 = Samstag). */
export function wdAusVersatz(versatz: number): number {
  return (versatz + 1) % 7
}

/** Datum als lokales ISO („2026-09-08") — nicht über toISOString, das ist UTC. */
export function isoDay(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0')
  const t = `${d.getDate()}`.padStart(2, '0')
  return `${d.getFullYear()}-${m}-${t}`
}

/**
 * ISO-Datum → lokaler Mittag (kein Tagesversatz durch Zeitzonen).
 *
 * **Nur für vollständige Daten** („2026-09-08"). Was fehlt, wird nicht zum
 * ungültigen Datum: Aus `''` wird der 1.1.1900, aus „2026-09" der
 * 1. September (nachgemessen am 16.10.2026, Review, Daten B6 — bis dahin
 * versprach dieser Kommentar das Gegenteil). Ein ungültiges Datum wäre
 * ehrlicher, risse aber jeden Aufrufer mit, der gleich formatiert — `Intl`
 * wirft dann; ein leeres Datumsfeld zeigte keinen Tag mehr, sondern die
 * Fehlerseite. Wochen ohne `start` gibt es nicht (Prüfung in schema.sql).
 */
export function fromIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y ?? NaN, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0)
}

/**
 * Wochentag-Versatz dieser einen Zusammenkunft: ab Montag gezählt.
 *
 * Zwei Quellen, in dieser Rangfolge:
 *  1. eine **Abweichung** dieser Woche (`week.dev`, T30) — der Planer hat den
 *     Tag ausdrücklich verlegt, etwa weil sich mehrere Versammlungen einen
 *     Saal teilen und eine davon Dienstwoche hat;
 *  2. der Rhythmus der Versammlung (Einstellungen) — **der dieser Woche**
 *     (`regelzeit`): Wechselt die Versammlung zum Jahresanfang den Tag, gilt
 *     davor der alte und danach der neue.
 *
 * Dazwischen stand eine dritte: der Wochentag, den das `date`-Feld der
 * Zusammenkunft **anzeigt**. Sie galt Alt-Datensätzen, die das Gedächtnismahl
 * und die Kongresswoche als Text trugen; seit T30 sagt eine `Abweichung`
 * dasselbe als Wert, und importierte Wochen zeigen dort ohnehin nur die
 * Wochenspanne.
 *
 * Diese Regel gehört an EINE Stelle: der Countdown rechnete sie früher nicht
 * mit, Zeitleiste und Abwesenheitsprüfung schon, und dann nannten Erinnerung
 * und Anzeige verschiedene Tage.
 */
export function meetingOffset(week: Week, tab: MeetingKey, zeiten: MeetingTimes): number {
  // `?? `, nicht `||`: der Sonntag ist die 0.
  return versatzAbMontag(abweichung(week, tab)?.wd ?? regelzeit(zeiten, tab, week.start).wd)
}

/**
 * Uhrzeit dieser einen Zusammenkunft — Abweichung vor Rhythmus, gleiche
 * Rangfolge wie beim Tag.
 */
export function meetingTime(week: Week, tab: MeetingKey, zeiten: MeetingTimes): string {
  return abweichung(week, tab)?.time ?? regelzeit(zeiten, tab, week.start).time
}

/**
 * **Der Rhythmus der Versammlung in dieser Woche**: Wochentag und Uhrzeit der
 * Zusammenkunft, ohne Abweichung der Woche.
 *
 * `zeiten[tab].wd` allein ist nur die Grundzeit — was vor dem ersten Wechsel
 * gilt (`MeetingTime.spaeter`). Wer den Tag einer Woche braucht, fragt hier
 * oder über `meetingOffset`/`meetingTime`; die Functions fragen dieselbe
 * Funktion (`zeitDerWoche`). `tests/zeit-je-woche.test.ts` hält das fest.
 */
export function regelzeit(zeiten: MeetingTimes, tab: MeetingKey, woche: string | undefined): { wd: number; time: string } {
  return zeitDerWoche(zeiten[tab], woche)
}

/**
 * Kalendertag einer Zusammenkunft: der Montag der Woche (`Week.start`, T66)
 * plus Wochentag-Versatz.
 *
 * Einzige Stelle, an der aus „Woche + Zusammenkunft" ein Datum wird —
 * Zeitleiste, Abwesenheiten, Countdown und Anzeige leiten alle hierher ab.
 * Bis zum 25.9.2026 gab es daneben einen Rückfall „Montag der Woche 0 plus
 * `wi` Wochen" für Wochen ohne Startdatum; die gibt es nicht, jede Woche ist
 * ihre Kalenderwoche.
 */
export function meetingDate(week: Week, tab: MeetingKey, zeiten: MeetingTimes): Date {
  const tag = fromIso(week.start)
  tag.setDate(tag.getDate() + meetingOffset(week, tab, zeiten))
  return tag
}

/** Der Montag der Woche, in der ein Tag liegt (beide ISO). */
export function montagVon(datum: string): string {
  const tag = fromIso(datum)
  tag.setDate(tag.getDate() - versatzAbMontag(tag.getDay()))
  return isoDay(tag)
}

/**
 * **Ab welcher Woche eine Änderung am Bestand wirkt** — der Montag der
 * laufenden Woche. Was der Grundplan, eine entfernte Gruppe oder der Schalter
 * der Zusätzlichen Klasse ändern, gilt von dort an. Vergangenes bleibt, wie es
 * war: Es hat so stattgefunden, und die Auswertung zählt es.
 */
export function wirktAb(heute = new Date()): string {
  return montagVon(isoDay(heute))
}

/** Liegt die Woche mit dieser Kennung vor `ab`? Ohne Kennung (Vorlagen, Proben) nie. */
export function wocheDavor(kennung: string | undefined, ab: string): boolean {
  return Boolean(ab && kennung && kennung < ab)
}

/**
 * Der Montag `wochen` Wochen nach `start` — als ISO-Datum, über UTC gerechnet:
 * Ein Montag plus sieben Tage ist wieder ein Montag, gleich in welcher
 * Zeitzone. Das Fenster der Auslastung und die Proben bauen daraus Kennungen.
 */
export function montagNach(start: string, wochen: number): string {
  return tagNach(start, wochen * 7)
}

/**
 * **Ganze Wochen von Montag `a` bis Montag `b`** (beide ISO), mit Vorzeichen —
 * das Gegenstück zu `montagNach`, über UTC gerechnet. Eine Stelle für den
 * Abstand zweier Wochen: Die Auslastung (`wochenAbstand`, `wochenVersatz`,
 * `laufendeWoche`) und die Auswertung rechneten ihn bis zum 17.10.2026 je für
 * sich. Ohne lesbares Datum `NaN` — den Rückfall wählt der Aufrufer.
 */
export function wochenZwischen(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / (7 * 864e5))
}

/**
 * **Die Nummer der Kalenderwoche** zu ihrem Montag (ISO 8601: Die Woche gehört
 * zu dem Jahr, in dem ihr Donnerstag liegt). Ein Jahr hat 52 oder 53 Wochen,
 * und nach der 53. kommt die 1. — zwei ungerade nacheinander. Ohne lesbares
 * Datum `NaN`.
 */
export function kalenderwoche(montag: string): number {
  const donnerstag = Date.parse(montag) + 3 * 864e5
  const jahresanfang = Date.UTC(new Date(donnerstag).getUTCFullYear(), 0, 1)
  return Math.floor((donnerstag - jahresanfang) / (7 * 864e5)) + 1
}

/**
 * Der Tag `tage` Tage nach `datum` (ISO), über UTC gerechnet — ohne
 * Sommerzeitsprung. Stand bis zum 3.10.2026 als Abschrift in den Weiteren
 * Plänen und als `setDate`-Rechnung in den Gruppenbesuchen.
 */
export function tagNach(datum: string, tage: number): string {
  return isoVonKalendertag(Date.parse(datum) + tage * 864e5)
}

/**
 * Ein Kalendertag in der Kodierung von `kalendertagMs` (UTC-Mitternacht, so
 * trägt ihn auch `MyTask.at`) als ISO-Datum — über UTC gelesen, damit kein
 * Zeitzonenversatz den Tag verschiebt.
 */
export function isoVonKalendertag(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/**
 * Der Monat `monate` Monate nach `monat` („2026-10") — über die Ziffern, ohne
 * Zeitzone. Stand bis zum 5.10.2026 zweimal da: als `Date`-Rechnung in den
 * Gruppenbesuchen und über die Ziffern in den Weiteren Plänen.
 */
export function monatNach(monat: string, monate = 1): string {
  const zaehler = Number(monat.slice(0, 4)) * 12 + Number(monat.slice(5, 7)) - 1 + monate
  return `${Math.floor(zaehler / 12)}-${String((zaehler % 12) + 1).padStart(2, '0')}`
}

/**
 * Ist dieser Tag (ISO) um? Für Termine ohne Woche — Vorträge, Pläne; das
 * Gegenstück zu `fsTagVorbei`. Stand bis zum 3.10.2026 dreimal gleich da
 * (`ozVorbei`, `vaVorbei`, `planVorbei`).
 */
export function tagVorbei(datum: string, heute = new Date()): boolean {
  return istVorbei(kalendertagMs(fromIso(datum)), heute)
}

/**
 * UTC-Zeitstempel (ms) des Zusammenkunftstags — `null`, wenn die Kennung der
 * Woche kein Datum ist (Proben). Auf Mitternacht UTC normalisiert — der
 * Countdown zählt ganze Kalendertage, keine Uhrzeiten.
 */
export function meetingDateMs(week: Week, tab: MeetingKey, zeiten: MeetingTimes): number | null {
  const start = Date.parse(week.start)
  if (Number.isNaN(start)) return null
  return start + meetingOffset(week, tab, zeiten) * 864e5
}

/**
 * Kanonisch deutsche Namen — das Format, in dem Programmdaten gespeichert
 * werden; übersetzt wird erst bei der Anzeige (i18n/translate.ts).
 */
const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
const MONATE = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
]

/** „Dienstag, 8. September" — die Schreibweise der Wochendaten. */
export function deutschesDatum(d: Date): string {
  return `${WOCHENTAGE[versatzAbMontag(d.getDay())]}, ${d.getDate()}. ${MONATE[d.getMonth()]}`
}

/**
 * Termin einer Zusammenkunft als Text, kanonisch deutsch:
 * „Dienstag, 8. September · 19:00".
 *
 * Importierte Wochen tragen im `date`-Feld nur die **Wochenspanne**
 * („7.–13. September") — die Überschrift der jw.org-Seite nennt weder Jahr
 * noch Wochentag noch Uhrzeit. Genau das stand bis hierher in „Meine
 * Aufgaben", im S-89-Formular und im Erinnerungstext: eine Woche statt eines
 * Termins.
 *
 * Gerechnet wird aus Startdatum, Wochentag und Uhrzeit. Wo das Gedächtnismahl
 * nicht im Saal ist, steht der Ort dahinter (`ortDerZusammenkunft`) — wie
 * `terminText` in den Functions.
 */
export function meetingDateText(week: Week, tab: MeetingKey, zeiten: MeetingTimes): string {
  const tagText = deutschesDatum(meetingDate(week, tab, zeiten))
  return [tagText, meetingTime(week, tab, zeiten), ortDerZusammenkunft(week, tab)].filter(Boolean).join(' · ')
}

/**
 * UTC-Zeitstempel des letzten Tages (Sonntag) einer Woche. Bewusst kein
 * Zusammenkunftstag: gefragt ist das Ende der Kalenderwoche.
 */
export function weekEndMs(weekStartISO: string | undefined): number | null {
  if (!weekStartISO) return null
  const start = Date.parse(weekStartISO)
  return Number.isNaN(start) ? null : start + 6 * 864e5
}

/**
 * **Der örtliche Kalendertag als Zahl** — UTC-Mitternacht des Tages, den `d`
 * hier gerade zeigt.
 *
 * Die eine Kodierung, in der die App Tage vergleicht: `meetingDateMs` legt einen
 * Termin darauf, `MyTask.at` trägt sie, `istVorbei` misst daran. Sie stand in
 * fünf Abschriften da (Countdown, Datumswähler, Treffpunkt-Aufgaben, „vorbei",
 * „nächste Zusammenkunft"), und zweimal lag eine davon schon daneben — in UTC
 * statt aus den örtlichen Bestandteilen, eine Stunde nach Mitternacht einen Tag
 * zu früh. Eine Stelle, damit „heute" überall am selben Moment umspringt.
 */
export function kalendertagMs(d: Date): number {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Ganze Tage von `a` bis `b` (negativ, wenn `b` früher liegt). */
export function tageZwischen(a: Date, b: Date): number {
  return Math.round((kalendertagMs(b) - kalendertagMs(a)) / 864e5)
}

/**
 * Index der Woche, in die `heute` fällt — oder −1.
 *
 * Maßgeblich ist das Startdatum der Woche. Ein gespeichertes Kennzeichen
 * (`current`, bis zum 25.9.2026) setzte nur der Demo-Datensatz, und es wurde
 * nie nachgeführt: Nach dem Login stand die Anwendung deshalb auf der
 * ältesten geladenen Woche, und der Chip „AKTUELLE WOCHE" erschien nie.
 */
export function currentWeekIndex(weeks: readonly Week[], heute = new Date()): number {
  for (let i = 0; i < weeks.length; i++) {
    const iso = weeks[i]?.start
    if (!iso) continue
    const abstand = tageZwischen(fromIso(iso), heute)
    if (abstand >= 0 && abstand < 7) return i
  }
  return -1
}

/**
 * Ist dieser Termin vorbei? **Tagesgenau** — vorbei ist er ab dem Tag danach
 * (T77).
 *
 * Dieselbe Körnung wie bei `naechsteZusammenkunft` und aus demselben Grund: Die
 * Anfangszeit steht in den Einstellungen, aber wann eine Zusammenkunft *zu Ende*
 * ist, weiß niemand. Eine Aufgabe, die um 20:47 aus der Liste fällt, wäre
 * geraten — am Tag danach ist sie unstrittig vorbei.
 *
 * `at` fehlt bei einem Treffpunkt ohne brauchbare Wochen-Kennung (Proben): Der
 * liegt nirgends im Kalender, also ist dort nichts vorbei.
 */
export function istVorbei(at: number | null | undefined, heute = new Date()): boolean {
  if (at == null) return false
  return at < kalendertagMs(heute)
}

/**
 * Die **nächste** Zusammenkunft: Woche und Reiter — oder `null`, wenn keine zu
 * finden ist (keine Woche trägt ein Startdatum, alle Termine liegen zurück,
 * oder alles fällt aus).
 *
 * „Nächste" heißt: der früheste Termin, der **heute oder später** liegt. Der
 * laufende Tag zählt mit — wer am Sonntagvormittag hereinschaut, will den
 * Sonntag sehen und nicht schon die kommende Woche. Genauer als auf den Tag
 * wird bewusst nicht gerechnet: Die Anfangszeit steht zwar in den
 * Einstellungen, wann eine Zusammenkunft *vorbei* ist, weiß aber niemand — ein
 * Umspringen um 20:47 wäre geraten.
 *
 * Was hier zusammenkommt und einzeln nicht reicht:
 *  - **Woche und Reiter gehören zusammen.** Am Sonntagabend ist die nächste
 *    Zusammenkunft die der Folgewoche; der Reiter allein spränge dann auf einen
 *    Termin, der schon vorbei ist.
 *  - **Entfallenes ist nichts, was ansteht** (T30): Kongresswochen und die
 *    Woche des Gedächtnismahls werden übersprungen.
 *  - **Der Wochentag steht nicht fest.** Er kommt je Versammlung aus den
 *    Einstellungen und kann in einer einzelnen Woche abweichen — `meetingDateMs`
 *    kennt beide Quellen; hier wird nichts geraten.
 *
 * Gesucht wird über **alle** Wochen und in jeder über beide Zusammenkünfte, nicht
 * die erste passende genommen: In der Woche des Gedächtnismahls liegt der
 * Sondertermin auch mal vor dem der Wochenmitte.
 */
export function naechsteZusammenkunft(
  weeks: readonly Week[],
  zeiten: MeetingTimes,
  heute = new Date(),
): { wi: number; tab: MeetingKey } | null {
  const heuteMs = kalendertagMs(heute)
  let beste: { wi: number; tab: MeetingKey; ms: number } | null = null
  for (let wi = 0; wi < weeks.length; wi++) {
    const week = weeks[wi]
    if (!week) continue
    for (const tab of MEETING_TABS) {
      if (istAusgefallen(week, tab)) continue
      const ms = meetingDateMs(week, tab, zeiten)
      if (ms === null || ms < heuteMs) continue
      if (!beste || ms < beste.ms) beste = { wi, tab, ms }
    }
  }
  return beste ? { wi: beste.wi, tab: beste.tab } : null
}
