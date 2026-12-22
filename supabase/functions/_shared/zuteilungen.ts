/**
 * Wer ist in einer Woche eingeteilt, und wie heißt sein Platz?
 *
 * Diese Datei beantwortet die Frage **einmal** für alle, die sie stellen:
 * `send-reminders` (täglich, „wer hat noch nicht bestätigt?") und `send-plan`
 * (auf Knopfdruck, „wer muss von seiner Zuteilung erfahren?"). Beide brauchen
 * dieselbe Aufzählung über dieselben vier Platzsorten und dieselben
 * Aufgaben-Schlüssel — eine zweite Abschrift war schon einmal die Ursache
 * eines Fehlers, bei dem eine ganze Platzsorte still übergangen wurde
 * (B8/T40, und derselbe Griff in `alle-plaetze.test.ts`).
 *
 * Was hier **nicht** hingehört: der Versand selbst. Wer wann was bekommt, ist
 * die Entscheidung der jeweiligen Function.
 */
import {
  istAusgefallenFuer,
  istMahlProgramm,
  type MeetingTimes,
  ortDerZusammenkunft,
  rolleMitHerkunft,
  SKIP_ROLE,
  terminDerWoche,
  terminText,
  terminVorbei,
  zuteilungsLabel,
  type Abweichungen,
} from './planung.ts'
import { makeTr } from './i18n/translate.ts'
import { LOCALE_JE_CODE } from './i18n/locales.ts'
import { fsKey, helferKey, punktKey, ratgeberKey } from './aufgaben-schluessel.ts'

/* ---- Datenmodell (Teilmengen der Client-Typen aus src/data/types.ts) ---- */

export interface Slot {
  name?: string
  /** Person-Id der Zuteilung — stabile Identität statt Name-Match. */
  pid?: string
  rolle?: string
  /** Aufgabenbereich, den der Platz verlangt (`QualificationKey` im Client). */
  bereichsKey?: string
  /** Nur ein Bruder kann den Platz übernehmen. */
  male?: boolean
}

/** Ein Treffpunkt einer Woche (FsInstance im Client). */
export interface FsInstance {
  id: string
  grp?: string
  wd: number
  time?: string
  place?: string
  leader?: string
  /** Person-Id des Leiters. */
  lpid?: string
  /**
   * Leiter ist Freitext (auswaertig, in der Regel der Kreisaufseher) — er hat
   * kein Konto und bekommt keine Erinnerung. Ohne dieses Feld faende der
   * Namensweg unten einen gleichnamigen Bruder und erinnerte **ihn** an eine
   * Leitung, die er gar nicht hat.
   */
  lext?: boolean
}

/** Lied zwischen Programmpunkten — traegt keine Zuteilung. */
export interface SongItem {
  song: string
}

export interface PartItem {
  /**
   * Stabile Kennung des Programmpunkts — Grundlage des Aufgaben-Schluessels.
   *
   * **Pflichtfeld, und das ist der Punkt.** Sie entsteht dort, wo der Punkt
   * entsteht: beim Import (`parse.ts`) und beim Einfuegen von Hand
   * (`meeting-edit.ts` im Client). Damit gibt es keinen Programmpunkt ohne
   * Kennung, und der Aufgaben-Schluessel hat nur noch **eine** Form.
   */
  iid: string
  /** Laufende Nummer des Punkts, wie das Arbeitsheft ihn zählt — nicht jeder trägt eine. */
  num?: number
  title?: string
  names?: Slot[]
  /** Zweite Platzreihe der Zusaetzlichen Klasse (jw.org S-38, Absatz 27). */
  aux?: Slot[]
}

export type Item = SongItem | PartItem

/**
 * Neue stabile Kennung fuer einen Programmpunkt — **genau acht Zeichen**.
 *
 * Kurz und ohne `|`, weil der Aufgaben-Schluessel daran zerlegt wird.
 * `crypto.randomUUID` gaebe es auch, waere aber 36 Zeichen lang fuer eine
 * Kennung, die nur innerhalb **einer** Zusammenkunft eindeutig sein muss —
 * Woche und Zusammenkunft stehen im Schluessel ohnehin davor.
 *
 * **Die Schleife ist kein Zierrat.** `Math.random().toString(36).slice(2, 10)`
 * allein hat keine Laengengarantie: Eine Zufallszahl mit wenigen signifikanten
 * Stellen ergibt eine kuerzere Zeichenkette, bei `Math.random() === 0` sogar
 * die leere. Gemessen an 3 Mio. Ziehungen: kuerzeste 6 Zeichen, 23 kuerzer als
 * acht. Eine leere Kennung ergaebe den Schluessel `<woche>|mid|part||0`, und
 * zwei solche Punkte derselben Zusammenkunft teilten sich eine Bestaetigung —
 * wer fuer den einen zusagt, gaelte auch fuer den anderen als bestaetigt.
 * Solange die Kennung ein Feld unter mehreren war, kostete das nichts; als
 * alleiniger Schluessel traegt sie die ganze Zuordnung.
 *
 * Steht hier und nicht im Client, weil beide Seiten Punkte anlegen: der Import
 * laeuft in der Edge Function, das Einfuegen von Hand im Browser.
 */
export function neueItemId(): string {
  let id = ''
  while (id.length < 8) id += Math.random().toString(36).slice(2)
  return id.slice(0, 8)
}

export interface Section {
  /**
   * Kanonisch deutsche Überschrift („ERÖFFNUNG", „ABSCHLUSS", …). Sie
   * entscheidet mit, wie eine Zuteilung benannt wird (`zuteilungsLabel`).
   */
  label?: string
  /** Die Art des Abschnitts (`eroeffnung`, …), wie der Client sie speichert — im Altbestand fehlt sie. */
  kind?: string
  items?: Item[]
}

/** Hilfsdienst-Platz: `{ name, pid? }`, oder `null` fuer einen offenen Platz. */
export type HelperEntry = { name?: string; pid?: string } | null

export interface Meeting {
  date?: string
  sections?: Section[]
  helpers?: Record<string, HelperEntry[]>
  /** Ratgeber der Zusaetzlichen Klasse (eine Zuteilung je Zusammenkunft). */
  auxRatgeber?: Slot
}

export interface Week {
  start?: string
  mid?: Meeting
  we?: Meeting
  /** Abweichungen dieser Woche — verlegter Tag, andere Uhrzeit, Ausfall (T30). */
  dev?: Abweichungen
  /** Der Anlass der Woche — gebraucht wird der Ort des Gedächtnismahls (`ortDerZusammenkunft`). */
  anlass?: { art?: string; ort?: string }
}

export interface ServiceRow {
  key: string
  name: string
  count: number
  groups: boolean
}

export interface SubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
  /** App-Sprache des Geraets; null → Deutsch. */
  lang: string | null
}

/* ---- Plätze lesen -------------------------------------------------------- */

/** Name eines Hilfsdienst-Platzes; '' = unbesetzt. */
function helperName(entry: HelperEntry | undefined): string {
  return entry?.name ?? ''
}

/** Person-Id eines Hilfsdienst-Platzes, wo eine Person dahintersteht. */
function helperPid(entry: HelperEntry | undefined): string | undefined {
  return entry?.pid
}

/**
 * Schlüssel im Versand-Tagebuch: Platz **und** Name, durch ein Leerzeichen
 * getrennt.
 *
 * Der Name gehört dazu, weil ein Platz die Person wechseln kann: Teilt der
 * Planer um, ist es ein anderer Schlüssel — die neue Person zählt als noch
 * nicht benachrichtigt.
 *
 * **Zweitschrift beachten:** `sentKey` in `src/data/planung/schluessel.ts` bildet
 * denselben Schlüssel für die Anzeige im Planen-Screen. Laufen die beiden
 * auseinander, zeigt der Knopf eine Zahl an, die nach dem Drücken nicht auf
 * null geht — und niemand sieht, woran es liegt. `edge-parity.test.ts` hält
 * sie zusammen; genau dieser Trenner war schon einmal auf beiden Seiten
 * verschieden.
 */
export function tagebuchSchluessel(taskKey: string, name: string): string {
  return `${taskKey} ${name}`
}

export interface Pending {
  name: string
  /**
   * Person-Id, wo die Zuteilung eine trägt. Zugeordnet wird darüber und erst
   * ersatzweise über den Anzeigenamen: zwei Personen desselben Namens bekamen
   * sonst gegenseitig die Erinnerungen des anderen.
   */
  pid?: string
  label: string
  /**
   * Aufgaben-Schlüssel des Platzes — derselbe, unter dem die Bestätigung
   * steht.
   *
   * Er wurde hier immer schon gebildet (zum Nachschlagen im
   * Bestätigungs-Bestand), aber nicht herausgegeben. Er wird an zwei Stellen
   * gebraucht: `notifications.task_key` macht aus der Mitteilung eine, auf der
   * man gleich bestätigen kann, und das Versand-Tagebuch merkt sich damit,
   * welcher Platz schon gemeldet wurde.
   */
  key: string
  /** Ein Hilfsdienst-Platz — `label` ist dann der Name des Dienstes (`inDienstFolge`). */
  dienst?: true
  /** Die Nummer des Programmpunkts (`PartItem.num`), wo er eine trägt — das Kalender-Abo nennt sie. */
  num?: number
}

/** Eine Treffpunkt-Leitung: Tag als Versatz ab Montag, Termin als Text, Uhrzeit und Ort einzeln. */
type FsLeitung = Pending & { offset: number; datum: string; zeit: string; ort: string }

/**
 * Unbestätigte Treffpunkt-Leitungen einer Woche.
 *
 * Zweite Datenquelle (`fs_weeks`), die hier lange gar nicht gelesen wurde: ein
 * zugeteilter Treffpunkt-Leiter bekam nie eine Erinnerung und konnte nichts
 * bestätigen — er erfuhr von seiner Einteilung nur beim Nachschauen.
 *
 * Der Wochentag steht am Treffpunkt selbst (`wd`, 0=So … 6=Sa), nicht in den
 * Zusammenkunftszeiten; als Versatz ab Montag gerechnet wie im Client
 * (`fsTag`). task_key `fs|<Montag>|<instId>` — dieselbe Form wie dort (T66:
 * vorn steht die **Kennung** der Woche, nicht mehr ihre Position).
 *
 * Mit leerer `conf` sind es alle Leitungen der Woche — so fragt das
 * Kalender-Abo, das dazu Uhrzeit (`zeit`) und Ort (`ort`) braucht.
 */
export function pendingOfFsWeek(
  woche: string,
  insts: FsInstance[],
  conf: Map<string, string>,
): FsLeitung[] {
  const out: FsLeitung[] = []
  for (const inst of insts) {
    if (!inst?.leader || inst.lext) continue
    const key = fsKey(woche, inst.id)
    if (conf.has(key)) continue
    const offset = ((inst.wd ?? 1) + 6) % 7
    out.push({
      name: inst.leader,
      pid: inst.lpid,
      label: FS_LEITER,
      key,
      offset,
      zeit: inst.time ?? '',
      ort: inst.place ?? '',
      datum: fsTerminText(woche, offset, inst.time ?? '', inst.place ?? ''),
    })
  }
  return out
}

/**
 * Unbestätigte Zuteilungen; task_key-Schema wie punktKey/helferKey.
 *
 * Der Schlüssel hat **eine** Form: Montag der Woche, Zusammenkunft, Raum,
 * Kennung des Punkts, Platz. Weder die Woche noch der Punkt werden über eine
 * Ordnungszahl angesprochen — die Woche nicht mehr seit T66, der Punkt nicht
 * mehr, seit der Import jedem Punkt seine Kennung mitgibt (`PartItem.iid`).
 */
export function pendingOfMeeting(
  woche: string,
  tab: 'mid' | 'we',
  meeting: Meeting,
  services: readonly ServiceRow[],
  conf: Map<string, string>,
): Pending[] {
  const out: Pending[] = []
  const sections = meeting.sections ?? []
  const mahl = istMahlProgramm(sections)
  for (const section of sections) {
    for (const item of section.items ?? []) {
      if ('song' in item) continue
      /*
       * **Ohne Kennung wird nicht erinnert.**
       *
       * `PartItem.iid` ist Pflichtfeld — aber hier kommt rohes JSON aus der
       * Datenbank, und dort kann kein Typ etwas erzwingen. Fehlte die Kennung,
       * lautete der Schlüssel `<woche>|mid|part|undefined|0`; die Bestätigung
       * des Eingeteilten steht unter einem anderen, und er bekäme dieselbe
       * Erinnerung Tag für Tag, ohne dass jemand die Ursache sähe.
       *
       * Lieber gar nicht erinnern und es in die Logs schreiben: Eine fehlende
       * Erinnerung merkt der Planer, eine endlose merkt niemand.
       */
      if (!item.iid) {
        console.error(`[zuteilungen] Punkt ohne Kennung (${woche}|${tab}): "${item.title ?? ''}"`)
        continue
      }
      // Hauptsaal ("part") und Zusätzliche Klasse ("aux") — gleichwertige
      // Zuteilungen mit eigenen Schlüsseln; ohne die zweite Runde bliebe die
      // halbe Klasse ohne Erinnerung. Ob es eine Klasse gibt, sagt der
      // Ratgeber-Platz (wie hatAuxKlasse im Client): die Namen der Klasse
      // bleiben beim Ausschalten stehen, erinnert wird dann aber nicht mehr.
      const raeume: Array<['part' | 'aux', Slot[]]> = [['part', item.names ?? []]]
      if (meeting.auxRatgeber) raeume.push(['aux', item.aux ?? []])
      for (const [abschnitt, names] of raeume) {
        for (const [ni, slot] of names.entries()) {
          if (!slot.name || SKIP_ROLE.test(slot.rolle ?? '')) continue
          // Schlüssel über die stabile Kennung des Punkts — derselbe Erzeuger,
          // den der Client unter dem Namen `punktKey` kennt.
          const key = punktKey(woche, tab, item.iid, ni, abschnitt === 'aux')
          if (conf.has(key)) continue
          out.push({
            name: slot.name,
            pid: slot.pid,
            // Dieselbe Regel wie in der Aufgabenliste des Clients: in
            // ERÖFFNUNG/ABSCHLUSS trägt die Rolle allein, sonst Titel · Rolle.
            label: zuteilungsLabel(section.label ?? '', item.title ?? 'Zuteilung', rolleMitHerkunft(slot), mahl),
            // Derselbe Schlüssel, unter dem auch der Client die Bestätigung ablegt.
            key,
            ...(item.num ? { num: item.num } : {}),
          })
        }
      }
    }
  }
  // Ratgeber der Zusätzlichen Klasse: eine Zuteilung je Zusammenkunft.
  const ratgeber = meeting.auxRatgeber
  const ratKey = ratgeberKey(woche, tab)
  if (ratgeber?.name && !conf.has(ratKey)) {
    out.push({
      name: ratgeber.name,
      pid: ratgeber.pid,
      label: ratgeber.rolle ?? 'Ratgeber',
      key: ratKey,
    })
  }
  for (const svc of services) {
    if (svc.groups) continue
    const arr = meeting.helpers?.[svc.key] ?? []
    for (let pos = 0; pos < svc.count; pos++) {
      const name = helperName(arr[pos])
      if (!name) continue // unbesetzter Platz
      const key = helferKey(woche, tab, svc.key, pos)
      if (conf.has(key)) continue
      out.push({ name, pid: helperPid(arr[pos]), label: svc.name, key, dienst: true })
    }
  }
  return out
}

/**
 * **Was „Plan senden" für eine Woche verschickt** — die noch unbestätigten,
 * noch anstehenden Plätze, jeder mit seiner fertigen Zeile.
 *
 * Stand bis T95 als Schleife im Handler von `send-plan` und war damit nur über
 * einen ganzen Aufruf zu prüfen. Die Gegenprobe gegen die Vorschau des Clients
 * (`offeneMeldungen`, `edge-parity.test.ts`) verglich deshalb nur die
 * Aufzählung darunter — nicht die Ausschlüsse, die hier obendrauf kommen. Genau
 * dort kam einer hinzu: **Was vorbei ist, geht nicht mehr hinaus.** Am
 * Donnerstag eine Nachricht über den Dienstag zu schicken, hilft niemandem, und
 * der Knopf zählte dann eine andere Menge als die Planungs-Karte daneben.
 *
 * Tagesgenau wie im Client: am Tag der Zusammenkunft zählt sie noch. `heuteUTC`
 * liefert `heuteUtc` (planung.ts) — der Kalendertag des Planers, soweit er
 * glaubhaft ist.
 */
export function offeneDerWoche(
  weekStart: string,
  week: Week,
  fsInsts: FsInstance[],
  services: ServiceRow[],
  conf: Map<string, string>,
  zeiten: MeetingTimes,
  heuteUTC: number,
): Array<Pending & { eintrag: Eintrag }> {
  const offen: Array<Pending & { eintrag: Eintrag }> = []
  for (const tab of ['mid', 'we'] as const) {
    const meeting = week[tab]
    if (!meeting) continue
    // Entfällt die Zusammenkunft, gibt es nichts mitzuteilen (T30).
    if (istAusgefallenFuer(week.dev, tab)) continue
    const { versatz: offset, zeit } = terminDerWoche(zeiten, tab, weekStart, week.dev)
    // Vorbei ist sie am Tag danach — und dann braucht es keine Nachricht mehr.
    if (terminVorbei(weekStart, offset, heuteUTC)) continue
    // Der Termin trägt die Verlegung bereits in sich: steht sie zur Planzeit
    // fest, nennt die Nachricht von vornherein den richtigen Tag.
    const datum = terminText(weekStart, offset, meeting.date, zeit, ortDerZusammenkunft(week, tab))
    for (const pend of pendingOfMeeting(weekStart, tab, meeting, services, conf)) {
      offen.push({ ...pend, eintrag: eintragVon(pend, datum) })
    }
  }
  for (const pend of pendingOfFsWeek(weekStart, fsInsts, conf)) {
    // Jeder Treffpunkt hat seinen eigenen Tag.
    if (terminVorbei(weekStart, pend.offset, heuteUTC)) continue
    // Termin und Bezeichnung stehen fertig in der Aufzählung — beim Treffpunkt
    // trägt der Termin den Ort (siehe `FS_LEITER`).
    offen.push({ ...pend, eintrag: { datum: pend.datum, label: pend.label } })
  }
  return offen
}

/* ---- Texte --------------------------------------------------------------- */

/**
 * Eine Zeile der Mitteilung — **in zwei Hälften**, nicht als fertiger Satz.
 *
 * Beide sind kanonisch deutsch, und beide müssen einzeln durch den Übersetzer:
 * `datum` („Dienstag, 8. September · 19:00") und `label`
 * („Versammlungsbibelstudium · Leiter"). Zusammengefügt ginge das nicht — der
 * Fragment-Übersetzer zerlegt an „ · ", und in „…19:00: Bibellesung" steckte
 * das „19:00: Bibellesung" dann als ein einziges, unbekanntes Stück.
 *
 * Die **Glocke** bekommt sie weiterhin deutsch zusammengesetzt: Mitteilungen
 * stehen kanonisch in der Datenbank und werden erst beim Anzeigen übersetzt.
 */
export interface Eintrag {
  datum: string
  label: string
  /** Ein Hilfsdienst: Mehrere desselben Termins stehen alphabetisch (`inDienstFolge`). */
  dienst?: true
}

/** Die Zeile eines Platzes zu seinem Termin. */
export function eintragVon(pend: Pending, datum: string): Eintrag {
  return { datum, label: pend.label, dienst: pend.dienst }
}

/** Kanonisch deutsch — so steht die Zeile in der Glocke. */
export const kanonisch = (e: Eintrag): string => `${e.datum}: ${e.label}`

/**
 * **Wie zwei Dienstnamen zueinander stehen** — die Regel jeder Liste der
 * Dienste, in der App (`diensteAlphabetisch`) wie in den Nachrichten
 * (`inDienstFolge`): alphabetisch nach den Regeln der Sprache, Zahlen nach
 * ihrem Wert („Ordner 2" vor „Ordner 10"). Beide Namen schon übersetzt.
 */
export function dienstNamenFolge(a: string, b: string, locale: string | undefined): number {
  return a.localeCompare(b, locale, { numeric: true })
}

/**
 * **Mehrere Hilfsdienste desselben Termins alphabetisch** — nach dem Namen in
 * der Sprache, in der die Nachricht hinausgeht (`tr`), wie jede Liste der App
 * (`useDienste` im Client). Sortiert wird erst hier, beim Text: Dieselbe
 * Nachricht geht je Abo in einer anderen Sprache hinaus, und „Ton / Video" vor
 * „Mikrofone" stimmt auf Englisch („Audio / video", „Microphones"), auf
 * Deutsch nicht.
 *
 * Alles andere bleibt, wo es steht: die Termine in ihrer Folge, das Programm
 * vor den Diensten. Umgestellt werden nur Läufe aufeinanderfolgender Dienste
 * mit demselben Termin — so kommen sie aus `pendingOfMeeting`.
 */
export function inDienstFolge<T>(
  liste: readonly T[],
  eintrag: (t: T) => Eintrag,
  tr: (s: string) => string,
  lang: string,
): T[] {
  const locale = LOCALE_JE_CODE[lang] ?? LOCALE_JE_CODE.de
  const name = (t: T): string => tr(eintrag(t).label)
  const nachName = (a: T, b: T): number => dienstNamenFolge(name(a), name(b), locale)
  /** Gehört `t` zum Lauf, den `erster` beginnt — ein Dienst desselben Termins? */
  const imLauf = (t: T, erster: Eintrag): boolean => {
    const e = eintrag(t)
    return Boolean(e.dienst) && e.datum === erster.datum
  }
  const out = [...liste]
  for (let von = 0; von < out.length; ) {
    const erster = eintrag(out[von]!)
    let bis = von + 1
    if (erster.dienst) while (bis < out.length && imLauf(out[bis]!, erster)) bis++
    out.splice(von, bis - von, ...out.slice(von, bis).sort(nachName))
    von = bis
  }
  return out
}

/**
 * **Der Rumpf einer Nachricht an eine Person** — ihre Zeilen in der Sprache von
 * `tr`, die Dienste eines Termins alphabetisch. Ohne `tr` kanonisch deutsch, so
 * steht er in der Glocke.
 */
export function rumpfVon(eintraege: readonly Eintrag[], tr: (s: string) => string = (s) => s, lang = 'de'): string {
  return inDienstFolge(eintraege, (e) => e, tr, lang)
    .map((e) => uebersetzt(e, tr))
    .join(' · ')
}

/**
 * Dieselbe Zeile in der Sprache eines Push-Abos.
 *
 * **Warum das überhaupt hier passiert.** Ein Push ist fertiger Text, sobald er
 * das Gerät erreicht — der Service Worker zeigt `title` und `body` unverändert
 * an (`public/sw.js`), und die App ist dabei gar nicht beteiligt. Der Titel
 * wurde deshalb längst übersetzt; der Rumpf ging bis zum 28.8.2026 kanonisch
 * deutsch hinaus. Ein koreanischer Verkündiger las einen koreanischen Titel
 * über einer deutschen Zeile.
 *
 * Möglich wurde es, indem der Fragment-Übersetzer nach `_shared/` gezogen ist —
 * **dieselbe** Datei, die der Client benutzt, keine zweite Abschrift.
 */
export const uebersetzt = (e: Eintrag, tr: (s: string) => string): string =>
  `${tr(e.datum)}: ${tr(e.label)}`

/**
 * Ein Übersetzer je Sprache, einmal gebaut.
 *
 * `makeTr` stellt bei jedem Aufruf ein paar Dutzend reguläre Ausdrücke
 * zusammen; bei hundert Empfängern in derselben Sprache wäre das hundertmal
 * dieselbe Arbeit.
 */
export function uebersetzerFuer(): (lang: string | null) => (s: string) => string {
  const gebaut = new Map<string, (s: string) => string>()
  return (lang) => {
    const code = lang ?? 'de'
    let tr = gebaut.get(code)
    if (!tr) {
      tr = makeTr(code)
      gebaut.set(code, tr)
    }
    return tr
  }
}

/**
 * „Treffpunkt-Leiter" — die Bezeichnung eines Treffpunkt-Platzes, kanonisch
 * deutsch.
 *
 * **Ohne den Ort.** Hier stand einmal `Treffpunkt-Leiter · <Ort>`, während der
 * Client den Ort in den *Termin* schrieb — dieselbe Auskunft in zwei
 * Reihenfolgen, je nachdem, ob die Nachricht aus der Function oder aus dem
 * Browser kam. Der Ort gehört zum Termin: Er beantwortet „wo und wann", nicht
 * „was". So steht es auch in „Meine Aufgaben", und nur so liest der Empfänger
 * in Erinnerung, Zuteilung und Entzug dreimal dasselbe.
 *
 * Der Client bindet diese Konstante mit ein (`src/data/plan-versand.ts`) —
 * eine zweite Abschrift war genau der Grund, aus dem die beiden auseinander
 * liefen.
 */
export const FS_LEITER = 'Treffpunkt-Leiter'

/**
 * Termin eines Treffpunkts: „Samstag, 12. September · 09:30 · Bahnhof".
 *
 * Gegenstück zu `fsTerminText` im Client (`src/data/fs.ts`) — dieselbe Form,
 * dieselbe Reihenfolge, leere Teile fallen heraus. Der Tag kommt hier aus der
 * Wochenkennung plus Versatz statt aus einem fertigen `Date`, weil die Function
 * nur die Zeile aus `fs_weeks` vor sich hat. `edge-parity.test.ts` vergleicht
 * die beiden an denselben Eingaben.
 */
export function fsTerminText(
  woche: string,
  offset: number,
  zeit: string,
  ort: string,
): string {
  return terminText(woche, offset, undefined, zeit, ort)
}

/**
 * Abos eines Nutzers nach Sprache gruppieren — je Gruppe geht ein eigener
 * Versand hinaus, weil der Text beim Verschicken feststeht.
 *
 * Ohne Abos bleibt eine leere deutsche Gruppe übrig: dann wird nichts
 * verschickt (keine Empfänger), die Vorschau des Probelaufs zeigt den Eintrag
 * aber weiterhin an.
 */
export function nachSprache(subs: SubscriptionRow[]): Array<[string, SubscriptionRow[]]> {
  if (subs.length === 0) return [['de', []]]
  const nach = new Map<string, SubscriptionRow[]>()
  for (const s of subs) {
    const lang = s.lang ?? 'de'
    nach.set(lang, [...(nach.get(lang) ?? []), s])
  }
  return [...nach]
}
