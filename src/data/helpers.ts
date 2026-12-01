/**
 * Kleine, screenübergreifend genutzte Helfer rund ums Datenmodell.
 * Regeln stammen aus der Prototyp-Logik (docs/design-handoff).
 */

import {
  artVonLabel,
  BRUDER_BEREICHE,
  LABEL_DIENSTVORTRAG,
  type SectionKind,
  QUALIFICATION_ORDER,
  WT_ROLE_ORDER,
} from './constants'
// Dieselbe Tabelle, die `i18n/langs.ts` weiterreicht — direkt aus der unteren
// Schicht geholt, damit das Datenmodell nicht an der Oberfläche hängt.
import { LOCALES } from '../../supabase/functions/_shared/i18n/locales.ts'
import { ersteZahl } from './ziffern'
import type { Abweichung, Group, Meeting, MeetingKey,
  MeetingTab, PartItem, Person, ProgramItem, QualificationKey, Qualifications, Section,
  SlotAssignment, SongItem, Week } from './types'

export function isSong(item: ProgramItem): item is SongItem {
  return 'song' in item
}

/**
 * Zerlegt einen zusammengesetzten ERÖFFNUNG/ABSCHLUSS-Titel (` · `-getrennt, z. B.
 * „Lied 138 · Gebet" oder „Schlussworte · Lied 76 · Gebet") in den Lied-Teil und
 * den Rest. Das Lied ist das einzige Atom mit einer Nummer — Gebet/Einleitende
 * Worte/Schlussworte tragen keine (sprachunabhängig, funktioniert auch für
 * übersetzte Titel). Ohne Nummern-Atom: `song` null, `rest` = Titel unverändert.
 * Nur auf ERÖFFNUNG/ABSCHLUSS anwenden (dort ist das Nummern-Atom eindeutig das
 * Lied; bei anderen Punkten könnten Schriftstellen Ziffern enthalten).
 */
export function splitOpeningSong(title: string): { song: string | null; rest: string } {
  const atoms = title.split(' · ')
  // Ziffern jeder Schrift: „الترنيمة ٢٥" ist ebenso das Lied wie „Lied 25".
  const idx = atoms.findIndex((a) => ersteZahl(a) !== null)
  const treffer = idx < 0 ? undefined : atoms[idx]
  if (treffer === undefined) return { song: null, rest: title }
  return { song: treffer.trim(), rest: atoms.filter((_, i) => i !== idx).join(' · ') }
}

/**
 * **Das Lied, wie es im Kopf eines Abschnitts steht: nur „Lied 129"** — das
 * Liedthema nie (Betreiber 18.10.2026: „das Lied-Thema brauchen wir nie").
 *
 * Das Lied des Wachtturm-Studiums bringt der Import aus dem Studienartikel mit,
 * samt Thema und in der Schreibweise des Artikels („LIED 129", dahinter das
 * Thema des Liedes; `songs` in import-week/study.ts); am Handy ragte es über
 * die Karte hinaus. Die Lieder aus dem Arbeitsheft stehen schon als „Lied 12" in den
 * Daten. Mit Nummer wird jedes zur kanonischen Form, die `tpw` übersetzt wie die
 * übrigen („Song 129"); ohne Nummer — der Platzhalter „Lied", solange der
 * Artikel fehlt — bleibt es, wie es ist.
 */
export function liedImKopf(song: string): string {
  const nr = ersteZahl(song)
  return nr === null ? song : `Lied ${nr}`
}

/**
 * Zerlegt die Meta-Zeile eines Punkts in die **Dauer** und den Rest:
 * („Von Haus zu Haus · 3 Min.", 3) → „3 Min." und „Von Haus zu Haus". Die
 * Ansicht stellt die Dauer neben den Titel (T121).
 *
 * Erkannt wird sie an der **Zahl aus den Daten** (`mins`), nicht an ihrer
 * Schreibweise: „3 Min.", „3 分" und „٣ دق" sind dieselbe Dauer, und die Zahl
 * aus dem Anzeigetext zurückzulesen war schon einmal der Fehler (T32). Geteilt
 * wird an ` · ` — so setzt der Import die Zeile zusammen, und so zerlegt sie
 * der Übersetzer wieder.
 *
 * Tragen zwei Teile dieselbe Zahl („3 Min. · lmd Lektion 3", „Studienartikel
 * 30 · 30 Min."), gewinnt der kürzere: Die Dauer ist Zahl und Einheit, eine
 * Quelle nennt dazu ihr Werk.
 *
 * Passt kein Teil, bleibt die Zeile ganz — die Dauer steht dann im Rest, wie
 * bisher, statt verloren zu gehen.
 */
export function dauerAbtrennen(meta: string, mins: number | undefined): { dauer: string | null; rest: string } {
  const teile = meta.split(' · ')
  let beste: { index: number; teil: string } | undefined
  for (const [index, teil] of teile.entries()) {
    if (ersteZahl(teil) === mins && (!beste || teil.length < beste.teil.length)) beste = { index, teil }
  }
  if (!beste) return { dauer: null, rest: meta }
  const { index: weg, teil: dauer } = beste
  return { dauer, rest: teile.filter((_, index) => index !== weg).join(' · ') }
}

/**
 * Gruppen-Id, deren Aufseher (ov) oder Gehilfe (as) die Person ist — sonst null.
 * Grundlage der Treffpunkt-Planungsrechte für Gruppenaufseher.
 *
 * **Höchstens eine** (Betreiber, 14.10.2026): Jeder gehört genau einer Gruppe
 * an, und wer eine leitet, gehört ihr an — „man leitet auch keine Gruppe, in
 * der man nicht ist". Die App hält das an zwei Stellen fest: Zur Wahl stehen
 * nur die Mitglieder der Gruppe (`amtKandidaten`), und ein Gruppenwechsel
 * beendet das Amt (`aemterBeenden`). Deshalb genügt hier `find`.
 */
export function overseerGroup(groups: readonly Group[], personId: string | null): string | null {
  if (!personId) return null
  return groups.find((g) => g.overseerId === personId || g.assistantId === personId)?.id ?? null
}

/** Die beiden Ämter einer Predigtdienstgruppe — die Felder an `Group`. */
export type GruppenAmt = 'overseerId' | 'assistantId'

/**
 * Wer ein Amt übernehmen kann: Aufseher die Ältesten und Dienstamtgehilfen,
 * Gehilfe jeder Bruder, der Verkündiger ist — „Keine" tragen inaktive Schüler.
 */
const AMT_MOEGLICH: Record<GruppenAmt, (p: Person) => boolean> = {
  overseerId: (p) => p.role === 'aeltester' || p.role === 'dienstamtgehilfe',
  assistantId: (p) => !p.female && p.role !== 'keine',
}

/**
 * **Wer in dieser Gruppe Aufseher oder Gehilfe werden kann** — nur ihre
 * Mitglieder. So leitet niemand zwei Gruppen und keiner eine, in der er nicht
 * ist; in New World Scheduler hängt das Amt ohnehin an der Person und ihrer
 * Gruppe. Bis zum 14.10.2026 stand jeder Älteste der Versammlung zur Wahl.
 *
 * Wer das Amt hat, bleibt dabei, auch wenn er nicht mehr passt — etwa nach
 * einem Wechsel der Rolle: Ein Auswahlfeld ohne seinen Wert zeigte „—",
 * während er die Gruppe weiter plant. Eine neue Liste, in der Reihenfolge von
 * `persons` — wer sie sortiert, ändert `persons` nicht.
 */
export function amtKandidaten(persons: readonly Person[], gruppe: Group, amt: GruppenAmt): Person[] {
  return persons.filter((p) => p.id === gruppe[amt] || (p.grp === gruppe.id && AMT_MOEGLICH[amt](p)))
}

/**
 * **Ein Amt besetzen** — als Patch für beide Ämter der Gruppe. Niemand ist
 * beides: Wird der Gehilfe Aufseher, rückt er auf, und sein Platz als Gehilfe
 * wird frei (und umgekehrt). So geht es oft, wenn ein Aufseher geht.
 */
export function amtBesetzen(gruppe: Pick<Group, GruppenAmt>, amt: GruppenAmt, personId: string | null): Pick<Group, GruppenAmt> {
  const ohne = (id: string | null): string | null => (personId !== null && id === personId ? null : id)
  return amt === 'overseerId'
    ? { overseerId: personId, assistantId: ohne(gruppe.assistantId) }
    : { overseerId: ohne(gruppe.overseerId), assistantId: personId }
}

/**
 * **Die Ämter einer Person enden** — wenn sie geht und wenn sie die Gruppe
 * wechselt (Betreiber, 14.10.2026: „Endet automatisch"). In der alten Gruppe
 * steht danach niemand, bis der Admin einen neuen wählt. Gruppen ohne ihr Amt
 * behalten ihre Referenz; gespeichert wird, was sich geändert hat.
 *
 * `bleibt` ist die Gruppe, der sie jetzt angehört: Dort darf sie Aufseher oder
 * Gehilfe bleiben. Wer gegen die Regel eine fremde Gruppe leitet und in genau
 * sie wechselt, repariert damit den Bestand — und behält das Amt.
 */
export function aemterBeenden(groups: Group[], personId: string, bleibt: string | null = null): Group[] {
  const leitet = (g: Group): boolean => g.id !== bleibt && (g.overseerId === personId || g.assistantId === personId)
  const ohne = (id: string | null): string | null => (id === personId ? null : id)
  if (!groups.some(leitet)) return groups
  return groups.map((g) => (leitet(g) ? { ...g, overseerId: ohne(g.overseerId), assistantId: ohne(g.assistantId) } : g))
}

/** Die beiden Vorsitz-Bereiche, die je Zusammenkunft umzuschlüsseln sind. */
const CHAIR_KEYS = new Set(['vorsitzMid', 'vorsitzWe'])

/**
 * Setzt den Bereichs-Schlüssel des Vorsitz-Slots je nach Zusammenkunft:
 * unter der Woche → `vorsitzMid`, Wochenende → `vorsitzWe`. So verlangt jeder
 * Slot genau die passende Qualifikation. Idempotent und referenz-erhaltend
 * (unveränderte Wochen behalten ihre Referenz).
 *
 * Gebraucht, weil eine Woche ihre Zusammenkunft wechseln kann: Eine verlegte
 * Wochenend-Zusammenkunft bringt ihre Plätze mit, und der Vorsitz verlangt
 * dann die andere Qualifikation.
 */
export function normalizeChairKeys(weeks: Week[]): Week[] {
  let anyChanged = false
  const next = weeks.map((week) => {
    const mid = chairMeeting(week.mid, 'vorsitzMid')
    const we = chairMeeting(week.we, 'vorsitzWe')
    if (mid === week.mid && we === week.we) return week
    anyChanged = true
    return { ...week, mid, we }
  })
  return anyChanged ? next : weeks
}

function chairMeeting(meeting: Meeting, key: 'vorsitzMid' | 'vorsitzWe'): Meeting {
  let changed = false
  const sections = meeting.sections.map((section) => ({
    ...section,
    items: section.items.map((item) => {
      if (isSong(item)) return item
      let itemChanged = false
      const names = item.names.map((slot) => {
        if (istVorsitz(slot) && slot.bereichsKey !== key) {
          itemChanged = true
          return { ...slot, bereichsKey: key }
        }
        return slot
      })
      if (!itemChanged) return item
      changed = true
      return { ...item, names }
    }),
  }))
  return changed ? { ...meeting, sections } : meeting
}

/** Listen-/Kopf-Label: voller Name, sonst Em-Dash-Platzhalter für Namenlose. */
export function personLabel(p: Person): string {
  return displayName(p) || '—'
}

/**
 * Name in der **Personenliste**: „Nachname, Vorname" — dieselbe Reihenfolge,
 * nach der die Liste sortiert ist (`personCompare`). Vorher stand dort
 * „Vorname Nachname"; für den Leser sprang die Liste damit scheinbar
 * willkürlich, weil der sichtbare erste Buchstabe nichts mit der Sortierung zu
 * tun hatte.
 *
 * Nur für Listen. Überall sonst bleibt der volle Name in Leserichtung — dort
 * ist er Anrede, nicht Sortierschlüssel.
 */
export function listName(p: Person): string {
  return [p.ln, p.fn].filter(Boolean).join(', ') || personLabel(p)
}

/**
 * Frische Qualifikations-Map mit allen festen Programm-Bereichen auf `false` —
 * einzige Quelle der Standard-Bereiche (neue Person, normalizePriv). Dynamische
 * Hilfsdienst-Bereiche (`svc:<key>`) kommen erst durch Zuweisung hinzu.
 */
export function emptyQualifications(): Qualifications {
  const priv: Qualifications = {}
  for (const key of QUALIFICATION_ORDER) priv[key] = false
  return priv
}

/**
 * Ein Bereich, dessen Schlüssel erst zur Laufzeit feststeht — ein
 * Hilfsdienst-Bereich (`svc:<key>`) oder ein aus den Daten gelesener Name.
 *
 * **Die einzige Stelle, an der ein freier String auf `Qualifications` trifft.**
 * Der Typ lässt neben den festen Feldern nur `svc:${string}` zu; vorher stand
 * dort eine Indexsignatur über alle Zeichenketten, und die hob die Prüfung der
 * festen Felder mit auf (`priv.vorsitzMitte = true` war gültig und wirkungslos).
 * Die Umdeutung hier ist der Preis dafür — einmal, benannt, mit dem Wissen,
 * dass ein unbekannter Schlüssel schlicht `false` ergibt.
 */
export function privWert(priv: Qualifications, key: string): boolean {
  return Boolean((priv as unknown as Record<string, boolean | undefined>)[key])
}

/** Gegenstück zu `privWert`: setzt einen Bereich, dessen Schlüssel erst zur Laufzeit feststeht. */
export function privSetzen(priv: Qualifications, key: string, on: boolean): void {
  ;(priv as unknown as Record<string, boolean | undefined>)[key] = on
}

/**
 * Ein ausgeschalteter Bereich (T226): an welchem Tag, und welchen Tag er bis
 * dahin hatte — `null`: keinen, er stammte von vor dem 1.12.2026.
 */
export interface BereichWeg {
  tag: string
  seit: string | null
}

/**
 * **Seit wann eine Person ihre Bereiche hat** (`Person.privSeit`, T226): Kommt
 * ein Bereich dazu, gilt er ab `heute`; fällt er weg, fällt sein Tag mit.
 * Einen Bereich, den sie schon hatte, behält sie mit seinem Tag — oder ohne,
 * wenn er von vor dieser Buchführung stammt. Wurde er heute erst ausgeschaltet
 * (`weg`, `bereicheWegMerken`), bekommt er seinen alten Tag zurück: Ein
 * versehentliches Aus und Ein machte ihn sonst neu, und die Person fiele aus
 * „Wen haben wir übersehen?".
 */
export function bereicheSeit(
  vorher: Qualifications,
  nachher: Qualifications,
  seit: Readonly<Record<string, string>> | undefined,
  heute: string,
  weg: Readonly<Record<string, BereichWeg>> = {},
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, an] of Object.entries(nachher as unknown as Record<string, boolean | undefined>)) {
    if (!an) continue
    const heuteWeg = weg[key]?.tag === heute ? weg[key] : undefined
    const tag = privWert(vorher, key) ? (seit?.[key] ?? null) : heuteWeg ? heuteWeg.seit : heute
    if (tag !== null) out[key] = tag
  }
  return out
}

/**
 * Die Bereiche, die eine Änderung ausschaltet, mit dem Tag, den sie hatten —
 * zu den heute schon ausgeschalteten (`weg`); ältere fallen heraus.
 * `bereicheSeit` gibt ihn zurück, wenn derselbe Bereich heute wieder angeht.
 */
export function bereicheWegMerken(
  vorher: Qualifications,
  nachher: Qualifications,
  seit: Readonly<Record<string, string>> | undefined,
  heute: string,
  weg: Readonly<Record<string, BereichWeg>> = {},
): Record<string, BereichWeg> {
  const out: Record<string, BereichWeg> = Object.fromEntries(Object.entries(weg).filter(([, w]) => w.tag === heute))
  for (const [key, an] of Object.entries(vorher as unknown as Record<string, boolean | undefined>)) {
    if (an && !privWert(nachher, key)) out[key] = { tag: heute, seit: seit?.[key] ?? null }
  }
  return out
}

/**
 * Der Name einer Person: „Vorname Nachname" (getrimmt), leer bei Namenlosen.
 *
 * **Es gibt keinen zweiten.** Bis zum 21. September 2026 konnte ein Feld `dn`
 * ihn überschreiben — nötig, weil zwei Personen denselben Namen tragen
 * konnten und der Name in jeder Zuteilung neben der `pid` steht. Seit T110
 * sind Vor- und Nachname **je Versammlung eindeutig** (`namensSchluessel`, in
 * der App geprüft und in der Datenbank per Index erzwungen); wer zweimal
 * gleich heißt, bekommt einen Zusatz am Vornamen („Paul sen."). Damit ist der
 * Umweg überflüssig, und der Name hat wieder genau eine Form.
 *
 * Zuteilungen in den Wochen tragen diesen String neben der `pid` —
 * maßgeblich für die Zuordnung ist die Id (`gehoertZu`), der Name ist Anzeige
 * und Rückfall für Plätze ohne Id (Hilfsdienste, Freitext, Import).
 */
export function displayName(p: Pick<Person, 'fn' | 'ln'>): string {
  return `${p.fn} ${p.ln}`.trim()
}

/**
 * Der Name einer Person nach ihrer Kennung — leer, wenn es sie nicht (mehr)
 * gibt. Bis zum 30.10.2026 lag er bei den Trolleys, und Anwesenheit und
 * Tauschen schrieben ihn je für sich noch viermal ab.
 */
export function nameVon(persons: readonly Pick<Person, 'id' | 'fn' | 'ln'>[], pid: string | null): string {
  const p = pid ? persons.find((x) => x.id === pid) : undefined
  return p ? displayName(p) : ''
}

/**
 * **Wann zwei Namen derselbe sind** — der Vergleichsschlüssel hinter der
 * Eindeutigkeit (T110). Leer heißt „zählt nicht mit": Eine frisch angelegte
 * Person hat noch keinen Namen, und zwei Namenlose sind keine Dublette.
 *
 * Verglichen wird der **angezeigte** Name, nicht das Feldpaar. „Anna Lisa" +
 * „Meier" und „Anna" + „Lisa Meier" stehen überall als dieselbe Zeichenkette
 * und ordnen an jedem Platz ohne `pid` derselben Person zu — genau das soll
 * die Regel verhindern, also sind sie hier gleich.
 *
 * Nicht beachtet werden **Groß-/Kleinschreibung** und **mehrfache
 * Leerzeichen**: „paul  mayer" ist derselbe Mensch wie „Paul Beispiel", und ein
 * verrutschter Doppelklick auf die Leertaste darf keine zweite Person
 * rechtfertigen. **Akzente sehr wohl:** Müller und Muller können zwei
 * verschiedene Menschen sein, und wer sie zusammenwürfe, verböte einen
 * zulässigen Namen.
 *
 * Dieselbe Rechnung steht als Ausdruck im eindeutigen Index
 * (`persons_name_eindeutig` in `schema.sql`) — die Prüfung hier ist die
 * freundliche Auskunft am Feld, der Index die Zusicherung. Sie können in
 * Randfällen auseinanderliegen (`lower()` folgt der Sortierung der Datenbank,
 * `toLowerCase()` der von JavaScript); dann weist die Datenbank den Schreib-
 * vorgang ab, und das meldet die App als Schreibfehler.
 */
export function namensSchluessel(p: Pick<Person, 'fn' | 'ln'>): string {
  return displayName(p).replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Trägt eine **andere** Person in dieser Versammlung schon denselben Namen?
 *
 * Gibt sie zurück, nicht bloß `true`: Die Meldung am Feld soll sagen, wen es
 * schon gibt — sonst sucht der Planer in einer Liste von dreihundert Namen.
 * Die Person selbst ist nie ihre eigene Dublette (sonst ließe sich eine
 * gespeicherte Person nicht mehr bearbeiten).
 */
export function namensDublette(
  persons: readonly Person[],
  person: Pick<Person, 'id' | 'fn' | 'ln'>,
): Person | undefined {
  const schluessel = namensSchluessel(person)
  if (!schluessel) return undefined
  return persons.find((p) => p.id !== person.id && namensSchluessel(p) === schluessel)
}

/**
 * **Hat die Person gar keinen Namen?** — weder Vor- noch Nachnamen, auch nicht
 * aus Leerzeichen. Einen solchen nehmen „Person anlegen" und „Person
 * bearbeiten" nicht an (T121). Eine namenlose Person aus älterer Zeit steht als
 * „—" in der Liste und lässt sich dort entfernen; still verworfen wird sie seit
 * der Phase 6b nicht mehr.
 */
export function isNameless(p: Pick<Person, 'fn' | 'ln'>): boolean {
  return !`${p.fn}${p.ln}`.trim()
}

/** Initialen für Avatare: "SK"; leerer Datensatz → "–". */
export function initials(p: Person): string {
  return ((p.fn[0] ?? '') + (p.ln[0] ?? '')).toUpperCase() || '–'
}

/**
 * **Die Personenliste sortiert in der Sprache des Lesers**, nicht immer
 * deutsch (U8/V8).
 *
 * Hier stand fest `'de'`. Für die meisten Schriften macht das keinen sichtbaren
 * Unterschied — die Wurzel-Sortierung greift ohnehin —, für einige der
 * App-Sprachen aber sehr wohl: Polnisch stellt Ł hinter L, Rumänisch Ș hinter
 * S, Türkisch Ç hinter C und trennt ı von i; deutsch stehen sie jeweils beim
 * Grundbuchstaben (nachgemessen mit `Intl.Collator` am 16.10.2026). Der Leser
 * fand einen Namen dann nicht dort, wo er ihn sucht.
 *
 * Die Sprache kommt **als Parameter**, nicht aus einem Modulzustand: Diese
 * Datei ist die untere Schicht und kennt den Zustand nicht. Wer sie aufruft,
 * hat ihn — und der Prüfstand hält fest, dass ihn auch jeder mitgibt
 * (`sortiert-in-der-lesersprache.test.ts`).
 *
 * `sensitivity: 'base'` bleibt: Groß-/Kleinschreibung und Akzente sollen die
 * Reihenfolge nicht bestimmen, sonst stünde „Öhler" weit weg von „Ohler".
 */
export function personCompare(a: Person, b: Person, lang: string): number {
  const locale = LOCALES[lang as keyof typeof LOCALES] ?? lang
  return (
    a.ln.localeCompare(b.ln, locale, { sensitivity: 'base' }) ||
    a.fn.localeCompare(b.fn, locale, { sensitivity: 'base' })
  )
}

/*
 * Hier stand `duplicateDisplayNames` — die Warnung „DOPPELTE ANZEIGENAMEN"
 * oben in der Personenliste. Sie ist mit T110 entfallen, weil es nichts mehr
 * zu warnen gibt: Ein doppelter Name lässt sich seither gar nicht mehr
 * speichern (`namensDublette` am Feld, `persons_name_eindeutig` in der
 * Datenbank). Eine Warnung vor einem Zustand, den das Schema ausschließt,
 * wäre toter Text — und Zustände, die die Datenbank verbietet, meldet man
 * nicht, man verhindert sie.
 */

/**
 * Feste Rollen, die mehr als eine Person trägt — samt diesen Personen.
 *
 * „Fester Wachtturm-Studium-Leiter; der Vertreter springt bei Abwesenheit ein"
 * — beides ist der Sache nach **eine** Person. Zwei gesetzte Schalter blieben
 * bisher folgenlos und unbemerkt (F7): die Auto-Zuteilung greift sich dann
 * irgendeinen, und der Planer sieht nirgends, dass die Rolle doppelt vergeben
 * ist.
 *
 * **Die Personen, nicht bloß ihre Zahl** (4.10.2026). Bis dahin nannte die
 * Warnung über der Personenliste nur „· 2 Personen", und der Filter kannte die
 * festen Rollen nicht: Der Planer musste jedes infrage kommende Detail öffnen,
 * um die beiden zu finden. Jetzt stehen sie mit Namen da, ein Tipp öffnet ihr
 * Detail.
 *
 * Die Reihenfolge der Eingabe bleibt erhalten — sortiert übergibt der Aufrufer
 * (wie bei `ohneGruppe`).
 */
export function doppelteFesteRollen(
  persons: readonly Person[],
): Array<{ key: QualificationKey; personen: Person[] }> {
  return WT_ROLE_ORDER.map((key) => ({
    key,
    personen: persons.filter((p) => p.priv[key]),
  })).filter(({ personen }) => personen.length >= 2)
}

/**
 * Personen, die zu einer Predigtdienstgruppe gehören müssten, aber keiner
 * zugeordnet sind.
 *
 * „Jeder Verkündiger gehört zu einer Gruppe" — und daran hängt mehr, als die
 * Liste zeigt: Einen Gruppentreffpunkt zeigt das Programm nur den Mitgliedern
 * seiner Gruppe (`fsVisible`). Wer ohne Gruppe dasteht, sieht keinen, und
 * niemand merkt es. Genau so kam es nach dem Löschen einer Gruppe: Ihre
 * Mitglieder verloren still die Zuordnung, ohne dass es irgendwo stand.
 *
 * - **Rolle „Keine" ausgenommen.** Sie ist für Schüler ohne Verkündiger-Status
 *   gedacht (siehe `isPlainPublisher`), und die gehören zu keiner Gruppe. Eine
 *   Warnung, die sich nicht beheben lässt, lernt man zu übersehen — dann auch
 *   dort, wo sie stimmt.
 * - **Ein Verweis ins Leere zählt als keine Gruppe.** Die Auswahl im
 *   Personen-Detail zeigt dann ebenfalls „—".
 * - **Ohne angelegte Gruppen gibt es nichts zu melden.** Dann arbeitet die
 *   Versammlung (noch) nicht mit Gruppen, und zuordnen ließe sich ohnehin
 *   nichts. Dieselbe Grenze zieht der Gruppen-Filter der Personenliste.
 *
 * Die Reihenfolge der Eingabe bleibt erhalten — sortiert übergibt der Aufrufer.
 */
export function ohneGruppe(persons: readonly Person[], groups: readonly Group[]): Person[] {
  if (groups.length === 0) return []
  const vorhanden = new Set(groups.map((g) => g.id))
  return persons.filter((p) => p.role !== 'keine' && !(p.grp && vorhanden.has(p.grp)))
}

/**
 * **Die Gruppen, die reinigen** — in ihrer Reihenfolge, ohne die aus der
 * Reinigung genommenen (`Group.ohneReinigung`). Die eine Quelle für die
 * Rotation der Automatik, für die Wahl beim Zuteilen und für die Weiteren
 * Pläne (Reihe und Wahl, `gruppenVerteilen`): Läsen sie die Gruppen je für
 * sich, böte ein Blatt eine Gruppe an, die „Automatisch" überspringt.
 */
export function reinigungsGruppen(groups: readonly Group[]): Group[] {
  return groups.filter((g) => !g.ohneReinigung)
}

/**
 * Bereichs-Key eines Hilfsdienstes. Jeder Dienst hat genau einen Bereich, der
 * aus seinem Key abgeleitet wird — so entsteht mit jedem neuen Dienst
 * automatisch ein Schalter im Personen-Detail. Der Präfix hält die dynamischen
 * Dienst-Bereiche von den festen Programm-Bereichen getrennt.
 */
export function serviceQualKey(serviceKey: string): string {
  return `svc:${serviceKey}`
}

/**
 * Was außer dem Bereich selbst zu ihm berechtigt: Ein Gesprächsführer
 * (`schulung`) darf auch als Partner einspringen — daher deckt der
 * Partner-Slot beide Bereiche ab. `isQualified` und `qualifiziertSeit` lesen
 * beide hier.
 */
const AUCH_DURCH: Readonly<Record<string, string>> = { schulungPartner: 'schulung' }

/**
 * Qualifikationsprüfung; unbekannte Bereichs-Keys gelten als nicht erfüllt.
 * Bewusst KEINE Geschlechts-Sperre: welche Bereiche eine Schwester übernimmt
 * (z. B. wenn Brüder fehlen), entscheiden allein die Schalter im
 * Personen-Detail.
 */
export function isQualified(p: Person, priv: string): boolean {
  const auch = AUCH_DURCH[priv]
  return privWert(p.priv, priv) || (auch !== undefined && privWert(p.priv, auch))
}

/**
 * **Seit wann eine Person einen der Bereiche hat** (`Person.privSeit`, T226):
 * der früheste Tag der Schalter, die ihn ihr geben — beim Partner auch der des
 * Gesprächsführers (`isQualified`). `null`, sobald einer davon keinen Tag hat:
 * Er stammt von vor dem 1.12.2026, die Person hat den Bereich schon länger.
 * Ohne einen der Bereiche ebenfalls `null`.
 */
export function qualifiziertSeit(p: Person, bereiche: readonly string[]): string | null {
  let frueh: string | null = null
  for (const bereich of bereiche) {
    for (const schalter of [bereich, AUCH_DURCH[bereich]]) {
      if (schalter === undefined || !privWert(p.priv, schalter)) continue
      const tag = p.privSeit?.[schalter]
      if (tag === undefined) return null
      if (frueh === null || tag < frueh) frueh = tag
    }
  }
  return frueh
}

/**
 * Ist dieser Bereich bei dieser Person auffällig — also einer, der fachlich
 * Brüdern vorbehalten ist, gesetzt bei einer Schwester?
 *
 * Nur ein Hinweis, keine Sperre: `isQualified` prüft weiterhin allein die
 * Schalter (siehe dort). Der Hinweis existiert, weil ein versehentlich
 * gesetzter Schalter sonst stumm bleibt — die Auto-Zuteilung nimmt ihn ernst
 * und teilt zum Gebet oder Vorsitz ein, ohne dass irgendwo etwas aufgefallen
 * wäre (F4).
 */
export function istBruderBereichBeiSchwester(person: Person, priv: string): boolean {
  return Boolean(person.female) && BRUDER_BEREICHE.has(priv as QualificationKey)
}

/**
 * Darf `cand` als Gesprächspartner zu `lead` eingeteilt werden? Die Anweisungen
 * verlangen dasselbe Geschlecht **oder** Familienangehörige — beides prüft
 * diese Funktion (die Haushalte stehen in `Person.fam`). Die Regel ist hier
 * gekapselt, damit sie nur an EINER Stelle steht. Ohne zugeteilten Führer
 * (leer) keine Einschränkung.
 */
export function partnerGenderOk(lead: Person | undefined, cand: Person): boolean {
  if (!lead) return true
  if (Boolean(lead.female) === Boolean(cand.female)) return true
  // Familienangehörige (gleicher Haushalt) dürfen auch geschlechtsübergreifend
  // Partner sein (z. B. Ehepaar, Vater/Tochter) — jw.org-Anweisung.
  return Boolean(lead.fam) && lead.fam === cand.fam
}

/** Der Platz, der zu einem Platz des Paars gehört: Führer ↔ Partner. */
const GEGENUEBER: Readonly<Record<string, string>> = { schulung: 'schulungPartner', schulungPartner: 'schulung' }

/**
 * **Wer zum anderen Platz des Paars passt** — Gesprächsführer und -partner
 * eines Schülerteils, in **beiden** Richtungen (`partnerGenderOk` ist
 * symmetrisch). Steht der Partner schon da, muss der Führer zu ihm passen, wie
 * umgekehrt. Für die Automatik, den Vorschlag und das Blatt dieselbe Regel.
 *
 * `plaetze` sind die Plätze desselben Raums — die Zusätzliche Klasse richtet
 * sich nicht nach dem Hauptsaal. Ohne Gegenüber, oder wo es niemand aus der
 * Versammlung ist, gilt keine Einschränkung.
 */
export function passtZumPaar(
  plaetze: readonly SlotAssignment[],
  platz: SlotAssignment | undefined,
  persons: readonly Person[],
): (p: Person) => boolean {
  const gegenArt = platz?.bereichsKey ? GEGENUEBER[platz.bereichsKey] : undefined
  if (!gegenArt) return () => true
  const gegenPlatz = plaetze.find((n) => n !== platz && n.bereichsKey === gegenArt)
  // Über `gehoertZu`, nicht über den Namen: Bei zwei Gleichnamigen
  // verschiedenen Geschlechts entschiede sonst die Reihenfolge der Liste.
  const gegenueber = gegenPlatz?.name ? persons.find((p) => gehoertZu(gegenPlatz, p)) : undefined
  return (p) => partnerGenderOk(gegenueber, p)
}

/** Ist das der Platz des Vorsitzes? Über die Rolle oder den Bereich (`normalizeChairKeys`). */
export function istVorsitz(slot: SlotAssignment): boolean {
  return slot.rolle === 'Vorsitz' || (slot.bereichsKey != null && CHAIR_KEYS.has(slot.bereichsKey))
}

/** Andere Personen im selben Haushalt (Familienangehörige). */
export function familyMembers(persons: Person[], person: Person): Person[] {
  if (!person.fam) return []
  return persons.filter((p) => p.id !== person.id && p.fam === person.fam)
}

/**
 * `memberId` in den Haushalt von `id` aufnehmen: beide teilen sich danach
 * dieselbe Familien-Id (bestehende bevorzugt, sonst neu). Symmetrisch — die
 * Familienzugehörigkeit ist damit von beiden Seiten sichtbar.
 */
export function linkFamily(persons: Person[], id: string, memberId: string): Person[] {
  if (id === memberId) return persons
  const a = persons.find((p) => p.id === id)
  const b = persons.find((p) => p.id === memberId)
  if (!a || !b) return persons
  const hid = a.fam || b.fam || crypto.randomUUID()
  const next = persons.map((p) => (p.id === id || p.id === memberId ? { ...p, fam: hid } : p))
  // Verlässt B dabei seinen alten Haushalt, gilt dort dasselbe wie beim Lösen:
  // Bleibt nur einer übrig, ist es keiner mehr. Bis zum 16.10.2026 blieb er
  // allein darin stehen.
  return b.fam && b.fam !== hid ? einzelnenAufloesen(next, b.fam) : next
}

/** `memberId` aus dem Haushalt lösen; bleibt nur eine Person übrig, wird auch die gelöst. */
export function unlinkFamily(persons: Person[], memberId: string): Person[] {
  const m = persons.find((p) => p.id === memberId)
  if (!m?.fam) return persons
  return einzelnenAufloesen(
    persons.map((p) => (p.id === memberId ? { ...p, fam: null } : p)),
    m.fam,
  )
}

/** Ein Haushalt aus nur einer Person ist keiner — sie verliert die Familien-Id. */
function einzelnenAufloesen(persons: Person[], hid: string): Person[] {
  const rest = persons.filter((p) => p.fam === hid)
  return rest.length <= 1 ? persons.map((p) => (p.fam === hid ? { ...p, fam: null } : p)) : persons
}

/**
 * Kein Ältester/Dienstamtgehilfe — Pool für Gesprächsteile.
 *
 * Bewusst negativ formuliert: `verkuendiger` und `keine` gehören beide dazu
 * (die Rolle `keine` gerade deshalb, weil sie für Schüler ohne
 * Verkündiger-Status gedacht ist), und eine künftige Rolle fällt nicht
 * stillschweigend aus dem Pool.
 */
export function isPlainPublisher(p: Person): boolean {
  return p.role !== 'aeltester' && p.role !== 'dienstamtgehilfe'
}

/**
 * Hat diese Zusammenkunft eine Zusätzliche Klasse?
 *
 * Erkennungsmerkmal ist der Ratgeber-Platz: „Für jede zusätzliche Klasse soll
 * ein befähigter Ratgeber zur Verfügung stehen" (S-38, Absatz 27) — die App
 * gibt jeder Klasse diesen Platz, und ohne ihn gibt es keine. Damit steht die
 * Antwort in den Wochendaten selbst, und jeder Leser (Planen, Programm,
 * Ausdruck, Zählung, Auto-Zuteilung, Erinnerungen) kommt zum selben Ergebnis.
 *
 * Der Versammlungsschalter `state.auxClass` ist die Eingabe, nicht die
 * Wahrheit: er schreibt diese Marke über `syncAuxSlots` in die Wochen. Wer ihn
 * daneben selbst auswertet, bekommt eine zweite Antwort — genau daran hing der
 * Fehler, dass das Programm nach dem Ausschalten weiter beide Räume zeigte.
 *
 * Steht hier und nicht in aux-class.ts, weil `partWorkload` sie braucht und
 * helpers.ts jenes Modul nicht importieren darf (Zyklus); aux-class.ts
 * exportiert sie weiter.
 */
export function hatAuxKlasse(meeting: Meeting): boolean {
  return meeting.auxRatgeber != null
}

/**
 * Die Räume, in denen diese Zusammenkunft stattfindet: nur der Hauptsaal
 * (`false`) — oder Hauptsaal und Zusätzliche Klasse (`true`).
 */
export function raeume(meeting: Meeting): boolean[] {
  return hatAuxKlasse(meeting) ? [false, true] : [false]
}

/** Plätze eines Punkts — Hauptsaal oder Zusätzliche Klasse. */
export function slotsOf(item: PartItem, aux: boolean): SlotAssignment[] {
  return aux ? (item.aux ?? []) : item.names
}

/** Ein Programmpunkt-Platz mit seiner vollständigen Adresse. */
export interface ProgrammPlatz {
  slot: SlotAssignment
  section: Section
  si: number
  item: PartItem
  ii: number
  ni: number
  /** Zusätzliche Klasse statt Hauptsaal. */
  aux: boolean
}

/**
 * Jeder Programmpunkt-Platz dieser Zusammenkunft — beide Räume, mit Adresse.
 *
 * Diese vier Ebenen (Abschnitt → Punkt → Lied überspringen → Raum → Platz)
 * standen an elf Stellen abgeschrieben da, und das ist der Grund für
 * `alle-plaetze.test.ts`: „Seither ist derselbe Fehler viermal passiert: eine
 * Funktion wurde erweitert, die nächste nicht." Vergessen wurde dabei jedes Mal
 * dasselbe — die zweite Platzreihe der Zusätzlichen Klasse.
 *
 * Wer hier durchläuft, kann sie nicht mehr übersehen. Die Adresse kommt mit,
 * weil die Aufrufer sie brauchen: der Bestätigungs-Schlüssel hängt am Pfad
 * (`si`/`ii`/`ni`), und `aux` unterscheidet die beiden Reihen.
 *
 * Steht hier und nicht in `aux-class.ts`, wohin es fachlich gehörte: dieses
 * Modul ist die untere Schicht, und `partWorkload` weiter unten braucht den
 * Durchlauf ebenfalls. `aux-class.ts` reicht ihn weiter.
 *
 * Lieder tragen keine Plätze und kommen deshalb gar nicht erst vor.
 */
export function* programmPlaetze(meeting: Meeting): Generator<ProgrammPlatz> {
  for (const [si, section] of meeting.sections.entries()) {
    for (const [ii, item] of section.items.entries()) {
      if (isSong(item)) continue
      for (const aux of raeume(meeting)) {
        for (const [ni, slot] of slotsOf(item, aux).entries()) {
          yield { slot, section, si, item, ii, ni, aux }
        }
      }
    }
  }
}

/**
 * Neue stabile Kennung für einen Programmpunkt (`PartItem.iid`, T37).
 *
 * **Eine Definition für beide Seiten**: Der Import vergibt die Kennung in der
 * Edge Function, das Einfügen von Hand im Browser. Sie liegt deshalb bei der
 * geteilten Struktur und wird hier nur weitergereicht.
 */
export { neueItemId } from '../../supabase/functions/_shared/zuteilungen.ts'

/* ---- Sonderwochen: wenn eine Zusammenkunft von der Regel abweicht (T30) ---- */

/**
 * Die beiden Zusammenkünfte einer Woche, in fester Reihenfolge.
 *
 * Bis hierher stand vielerorts `[week.mid, week.we]` — eine Liste von
 * Zusammenkünften ohne ihre Kennung. Wer wissen will, ob eine davon entfällt,
 * braucht aber die Kennung. Deshalb wird jetzt über die Kennungen gelaufen und
 * die Zusammenkunft daraus geholt.
 */
export const MEETING_TABS: readonly MeetingKey[] = ['mid', 'we']

/**
 * Die Gruppe, die jemand als **Gruppenaufseher** betreut — `null`, wenn keine.
 * Es ist höchstens eine, und zwar seine eigene (`overseerGroup`).
 *
 * Ein Admin ist nie Gruppenaufseher: er plant ohnehin alles, und die
 * Einschränkung auf eine Gruppe wäre dann falsch. Genau diese Verbindung stand
 * an vier Stellen ausgeschrieben (Reducer, Navigation, Einstellungen, Planen) —
 * sie entscheidet, welche Ansichten es gibt und was darin zu sehen ist. Wer sie
 * an einer Stelle ändert und die anderen übersieht, zeigt einen Bildschirm an,
 * den der Reducer gleich wieder abweist.
 */
export function aufseherGruppe(
  admin: boolean,
  groups: readonly Group[],
  personId: string | null,
): string | null {
  return admin ? null : overseerGroup(groups, personId)
}

/**
 * Anzeigename → Personen-Id, **ohne** die mehrdeutigen.
 *
 * Tragen zwei Personen denselben Anzeigenamen, wird der Name gar nicht erst
 * aufgenommen: Aus ihm ist nicht zu erkennen, wer gemeint ist, und eine
 * geratene Zuordnung schriebe die Aufgabe der falschen Person zu. Lieber kein
 * Fremdschlüssel als ein falscher — der Name bleibt dann Text, und der Planer
 * entscheidet.
 *
 * Diese Regel stand einmal in mehreren Fassungen nebeneinander. Sie
 * entscheidet, wem eine Aufgabe gehört; eine davon zu ändern und die anderen zu
 * übersehen, hieße zwei Antworten auf dieselbe Frage. Heute fragen beide
 * Datenquellen dieselbe Funktion (`pidsNachtragen`, `fsLeiterBinden`).
 */
export function eindeutigeNamen(
  persons: readonly Person[],
  name: (p: Person) => string = displayName,
): Map<string, string> {
  const nachName = new Map<string, string>()
  const doppelt = new Set<string>()
  for (const p of persons) {
    const n = name(p)
    if (nachName.has(n)) doppelt.add(n)
    nachName.set(n, p.id)
  }
  for (const d of doppelt) nachName.delete(d) // mehrdeutig → nicht zuordnen
  return nachName
}

/**
 * Nur die Woche `wi` tief kopieren — die übrigen behalten ihre Referenz.
 *
 * Bis hierher klonte jede einzelne Änderung (ein Name, fünf Minuten, ein Lied)
 * den **ganzen** geladenen Jahrgang: bis zu 52 Wochen, jede mitsamt ihren
 * Sprachvarianten (`Week.alt`). Bezahlt wurde das bei jedem Tippen im
 * Zuteilungs-Blatt.
 *
 * Der zweite Gewinn wiegt schwerer als der erste: Weil die unberührten Wochen
 * ihre Referenz behalten, erkennt `persist.ts` an genau dieser Referenz, welche
 * Woche wirklich zu schreiben ist — vorher sahen alle 52 verändert aus.
 *
 * `null`, wenn es die Woche nicht gibt; der Aufrufer gibt dann seine Eingabe
 * unverändert zurück. Das Gegenstück für die Treffpunkte heißt `patchWeek`
 * (`fs.ts`) und tut dasselbe.
 */
export function klonWoche(weeks: Week[], wi: number): Week[] | null {
  const woche = weeks[wi]
  if (!woche) return null
  const next = weeks.slice()
  next[wi] = structuredClone(woche)
  return next
}

/**
 * **Die neue Liste — oder die alte, wenn sich kein Eintrag geändert hat.**
 * Aus demselben Grund wie bei `klonWoche`: `persist.ts` erkennt an der
 * Referenz, was zu schreiben ist; eine gleiche, aber neue Liste schriebe ohne
 * Änderung. Für `map` und `filter`, deren unberührte Einträge sie selbst
 * bleiben. Stand bis zum 16.10.2026 fünfmal als `xs.some(…) ? xs.map(…) : xs`
 * im Reducer (Review, App #8).
 */
export function neuWennGeaendert<T>(alt: T[], neu: T[]): T[] {
  return neu.length === alt.length && neu.every((x, i) => x === alt[i]) ? alt : neu
}

/**
 * Abweichung dieser einen Zusammenkunft, falls es eine gibt.
 *
 * `cancelled` heißt: **Es kommt niemand zusammen** (Kongresswoche, abgesagte
 * Zusammenkunft, die vom Gedächtnismahl verdrängte).
 */
export function abweichung(week: Week | undefined, tab: MeetingKey): Abweichung | undefined {
  return week?.dev?.[tab]
}

/**
 * View-Tab auf eine Zusammenkunft eingrenzen.
 *
 * Zwei der vier Tabs sind keine: „Treffpunkte" ('fs', eigene Datenquelle) und
 * „Bearbeiten" ('edit', die Wochen-Ansicht aus T64). Beide fallen auf die
 * Zusammenkunft unter der Woche zurück — die Meeting-Aktionen werden dort ohnehin
 * nie ausgelöst, aber der Rückfall muss irgendwo stehen.
 *
 * Diese eine Stelle löst drei Abschriften ab (reducer, persist, Bausteine). Sie
 * waren alle als `tab === 'fs' ? 'mid' : tab` geschrieben — ein Muster, das beim
 * vierten Tab still falsch geworden wäre, hätte `MeetingTab` es nicht erzwungen.
 */
export function mtab(tab: MeetingTab): MeetingKey {
  return istZusammenkunft(tab) ? tab : 'mid'
}

/**
 * Ist der Reiter eine Zusammenkunft — und nicht Treffpunkte, Bearbeiten,
 * Weitere Pläne oder Zusagen? Für Stellen, an denen der Rückfall von `mtab`
 * falsch wäre: Dort stünden sonst die Zahlen des Dienstags.
 */
export function istZusammenkunft(tab: MeetingTab): tab is MeetingKey {
  return tab === 'mid' || tab === 'we'
}

/**
 * Entfällt diese Zusammenkunft in dieser Woche — findet also gar nichts statt?
 *
 * Eine ausgefallene Zusammenkunft trägt **nirgends** etwas bei: keine offenen
 * Plätze, keine Aufgaben, keine Erinnerungen, keine Auslastung, keine
 * Konflikte. Die Zuteilungen bleiben trotzdem stehen — wird der Ausfall
 * zurückgenommen, ist die Planung wieder da. Verwaist ist dabei nichts: sie
 * zählt nur so lange nicht, wie die Zusammenkunft nicht stattfindet.
 *
 * Nicht zu verwechseln mit der Gedächtnismahl-Woche: dort wird der reguläre
 * Ablauf **ersetzt**, nicht gestrichen (siehe `abweichung`).
 */
export function istAusgefallen(week: Week | undefined, tab: MeetingKey): boolean {
  return abweichung(week, tab)?.cancelled === true
}

/** Grund der Abweichung, in den Worten des Planers ("" = keiner genannt). */
export function abweichungsGrund(week: Week | undefined, tab: MeetingKey): string {
  return abweichung(week, tab)?.reason ?? ''
}

/** Weicht diese Zusammenkunft überhaupt ab — Tag, Uhrzeit oder Ausfall? */
export function weichtAb(week: Week | undefined, tab: MeetingKey): boolean {
  const a = abweichung(week, tab)
  // `wd != null`: der Sonntag ist die 0 und darf nicht als „kein Tag" gelten.
  return Boolean(a && (a.cancelled || a.wd != null || a.time))
}

/**
 * Die erste Zusammenkunft nach der Woche `wi`, die stattfindet — in der
 * Reihenfolge der Wochen, je Woche unter der Woche vor dem Wochenende. Für die
 * Kongresswoche: am Bildschirm der Weg dorthin, auf dem Monatsbogen der Satz.
 *
 * Nicht zu verwechseln mit `naechsteZusammenkunft` (meeting-dates.ts), die vom
 * heutigen Tag aus sucht. Bis zum 16.10.2026 hießen beide so (Review, Daten B4).
 */
export function ersteZusammenkunftNach(
  weeks: readonly Week[],
  wi: number,
): { wi: number; tab: MeetingKey; week: Week } | null {
  for (let i = wi + 1; i < weeks.length; i++) {
    const week = weeks[i]
    const tab = MEETING_TABS.find((key) => !istAusgefallen(week, key))
    if (week && tab) return { wi: i, tab, week }
  }
  return null
}

/* ---- Wer den öffentlichen Vortrag hält (Rollen-Vokabular) ---- */

/**
 * Rollen, die von **außen** kommen: kein Bestätigungs-Flow, keine Erinnerung,
 * keine Anrechnung auf die Auslastung, und die Auto-Zuteilung lässt sie stehen.
 */
const SKIP_ROLE = /Gastredner|Kreisaufseher/

/** Externer Redner-Slot (Gastredner/Kreisaufseher) — Freitext statt Person. */
export function isGuestRole(rolle: string | undefined): boolean {
  return Boolean(rolle && SKIP_ROLE.test(rolle))
}

/**
 * Der öffentliche Vortrag, gehalten von einem Bruder der **eigenen**
 * Versammlung (T29). Steht mit Absicht nicht in `SKIP_ROLE`: dadurch bekommt er
 * ohne jede weitere Sonderregel `pid`, Aufgabe, Bestätigung, Erinnerung und
 * Anrechnung — all das hängt bereits an `isGuestRole`.
 *
 * Kein erfundener Begriff: `translate-data.ts` übersetzt „Redner" seit jeher in
 * allen 33 Fremdsprachen.
 */
export const ROLE_OWN_SPEAKER = 'Redner'

/** Voreinstellung des Vortragsplatzes aus dem Import: auswärtiger Redner. */
export const ROLE_GUEST_SPEAKER = 'Gastredner'

/**
 * Der Kreisaufseher (T62) — oder die Begleitung, die er schult.
 *
 * Steht wie `Gastredner` in `SKIP_ROLE`: kein Bestätigungs-Flow, keine
 * Erinnerung, keine Anrechnung auf die Auslastung, keine Auto-Zuteilung. Der
 * Platz nimmt Freitext, denn **wer** die Aufgabe hält, steht nicht fest: der
 * Kreisaufseher bringt manchmal jemanden mit, den er schult, und die
 * Begleitung kann jede der drei Aufgaben übernehmen (Dienstvortrag,
 * öffentlicher Vortrag, Schlussvortrag). Ein Haken, der die Woche mit seinem
 * Namen füllt, wäre deshalb regelmäßig falsch.
 */
export const ROLE_CIRCUIT = 'Kreisaufseher'

/**
 * **Ein Punkt des Kreisaufsehers** (Dienst- oder Schlussvortrag, T62)? Erkannt
 * am Rollen-Platz, nicht am Titel: Der Titel ist Anzeigetext, die Rolle
 * kanonisch. Sein Titel ist ein fester Begriff mit dem Thema dahinter — gesetzt
 * wird nur das Thema (`setPartThema`), umbenannt wird er nicht.
 */
export function istCoPunkt(item: PartItem): boolean {
  return item.names.some((n) => n.rolle === ROLE_CIRCUIT)
}

/**
 * Titel des Dienstvortrags in der Kreisaufseher-Woche. Fester Begriff, in
 * `translate-data.ts` in allen 34 Sprachen gemessen; das Thema kommt als
 * zweites Atom dahinter („Dienstvortrag · <Thema>"), wie bei
 * „Bibellesung · Jer 32:6-18".
 */
export const TITEL_DIENSTVORTRAG = 'Dienstvortrag'

/**
 * Titel des Schlussvortrags am Wochenende (T64).
 *
 * **Bis T64 stand hier nur „Vortrag"**, und das aus gutem Grund: Nachgesehen
 * worden war in zwei jw.org-Artikeln, die das Wort auf Deutsch verwenden
 * (g20010608, g20020608), in allen dort verfügbaren 47 bzw. 48 Sprachen — dort
 * wird es umschrieben („discorso conclusivo", „the day's final discourse",
 * „Końcowy punkt programu"), und zwar in derselben Sprache zwischen beiden
 * Artikeln verschieden. In *jenem* Zusammenhang ist es deutsche
 * Fließtext-Prosa, kein Programmbegriff.
 *
 * **Der Betreiber hat am 8.8.2026 eine bessere Quelle beigebracht**, und sie
 * zeigt, warum die alte Suche leer ausging: Sie hat am falschen Ort gesucht.
 * Gemeint ist nicht „der letzte Vortrag eines Kongresstages", sondern der
 * **abschließende Dienstvortrag des Kreisaufsehers** — und der hat sehr wohl
 * einen festen Begriff: „Concluding Service Talk", „Discurso de servicio
 * final", „Końcowe przemówienie służbowe". 18 Sprachen sind damit gemessen.
 *
 * Die übrigen 15 tragen in `translate-data.ts` ihr eigenes, gemessenes
 * „Vortrag" — dort einzeln als Rückfall markiert und in
 * `translate-data.test.ts` als geschlossene Liste festgehalten, damit auffällt,
 * wenn jw.org nachliefert.
 */
export const TITEL_SCHLUSSVORTRAG = 'Schlussvortrag'

/**
 * Überschrift des Abschnitts, in dem der Schlussvortrag am Wochenende steht.
 *
 * Er bekam bis T64 keinen: `setDienstwoche` hängte ihn an die Punkte des
 * Wachtturm-Studiums, sodass unter dessen Überschrift ein zweiter Punkt stand,
 * der keiner ist. Der v3-Prototyp hatte dafür längst eine eigene Sektion in
 * **Gold** vorgesehen — die Farbe ist am Wochenende frei (dort nur neutral,
 * petrol, wein), in allen elf Schemata tokenisiert und inhaltlich richtig: Gold
 * ist unter der Woche die Farbe von „Uns im Dienst verbessern", und ein
 * Dienstvortrag ist dieselbe Tonart.
 *
 * Das Etikett steht in `translate-data.ts` in allen 33 Sprachen gemessen
 * bereit — vorbereitet für genau diese Sektion, nur nie benutzt.
 */
export { LABEL_DIENSTVORTRAG }

/**
 * Basis-Rolle: das erste Atom — `"Gastredner · Vers. Nordheim"` → `"Gastredner"`.
 *
 * Die Herkunft steht seit T105 in ihrem eigenen Feld (`herkunft`); über die
 * Rolle entscheiden nur noch Regeln. Dass hier trotzdem am Mittelpunkt geteilt
 * wird, ist die **eine** nachsichtige Stelle für eine Rolle mit angehängtem
 * Atom — dieselbe Regel führt `_shared/planung.ts` für die Edge Functions, und
 * `edge-parity.test.ts` hält beide zusammen.
 */
export function rolleBasis(rolle: string | undefined): string {
  // `split` liefert immer mindestens ein Element; der Index-Zugriff weiß das nicht.
  return (rolle ?? '').split(' · ')[0] ?? ''
}

/**
 * Heimatversammlung eines Redners — aus ihrem eigenen Feld.
 *
 * Sie stand einmal als zweites Atom **in** `rolle`
 * (`"Gastredner · Vers. Nordheim"`), und `herkunftVon` las beide Formen. Ein
 * Versammlungsname ist aber kein Teil einer Rolle: Über die Rolle entscheiden
 * `isGuestRole` und die Auto-Zuteilung, die Herkunft wird nur angezeigt.
 */
export function herkunftVon(slot: Zuteilung | undefined): string {
  return slot?.herkunft ?? ''
}

/**
 * Rolle und Herkunft als **ein** Text — die Form, in der eine Zuteilung
 * angezeigt und in Erinnerungen genannt wird.
 *
 * Getrennt gespeichert, zusammengesetzt gezeigt: gespeichert entscheidet nur
 * die Rolle über Regeln, gezeigt gehört die Versammlung dazu.
 */
export function rolleMitHerkunft(slot: Zuteilung | undefined): string | undefined {
  const basis = rolleBasis(slot?.rolle)
  if (!basis) return slot?.rolle
  const her = herkunftVon(slot)
  return her ? `${basis} · ${her}` : basis
}

/**
 * Ist das der Redner-Platz des öffentlichen Vortrags — gleich ob eigener oder
 * auswärtiger?
 *
 * Nicht dasselbe wie `isGuestRole`: **dieser** Test öffnet im Zuteilungs-Sheet
 * die Freitext-Felder und muss deshalb auch beim eigenen Redner zutreffen.
 * Sonst gäbe es keinen Weg zurück — einmal auf „eigener Redner" gestellt,
 * bliebe der Platz es für immer.
 */
export function isSpeakerRole(rolle: string | undefined): boolean {
  return isGuestRole(rolle) || rolleBasis(rolle) === ROLE_OWN_SPEAKER
}

/**
 * Block-Abschnitte: Eröffnung und Abschluss. Dort benennt der Titel den ganzen
 * Block („Lied 27 · Gebet · Einleitende Worte"), nicht die einzelne Aufgabe —
 * Lied und Einleitende Worte gehören zur Programmstruktur; wer hier eingeteilt
 * ist, hat Vorsitz oder Gebet. Deshalb trägt dort die Rolle allein.
 */
const BLOCK_ARTEN = new Set<SectionKind>(['eroeffnung', 'abschluss'])

/**
 * Beschriftung einer Zuteilung als **ein** String.
 *
 * So gebraucht sie die Erinnerung: dort steht kein Übersetzer dazwischen, der
 * Text geht kanonisch deutsch hinaus und wird beim Anzeigen übersetzt. Die
 * Oberfläche dagegen zeigt die beiden Hälften getrennt — der Titel gehört in
 * die Sprache der Versammlung, die Rolle in die des Lesers (`MyTask.rolle`,
 * `OpenSlot.rolle`, zusammengesetzt in `aufgabenLabel`). Sie entscheidet
 * deshalb mit `istBlockSektion` selbst, ob der Titel danebengehört, und fügt
 * die Hälften erst beim Anzeigen zusammen. Diese Funktion hält dieselbe Regel
 * in der Form fest, die die Edge Function braucht, und `edge-parity.test.ts`
 * hält beide Fassungen zusammen.
 *
 * Ein zweiter Baustein stand hier bis T104: `eigeneRolle` unterdrückte die
 * Begleiter-Beschriftung „mit A. Hoffmann". Die gibt es nicht mehr — der
 * Gesprächspartner hat seinen eigenen Platz und darauf die Rolle „Partner".
 *
 * Regel:
 *  - Ohne Rolle trägt der Titel des Programmpunkts („Bibellesung · Jer 44:24-30").
 *  - Mit Rolle steht sie dahinter („Versammlungsbibelstudium · Leiter").
 *  - In ERÖFFNUNG/ABSCHLUSS steht **nur** die Rolle: der Titel benennt dort den
 *    ganzen Block. Wer Vorsitz hat, las bisher „Lied 27 · Gebet · Einleitende
 *    Worte · Vorsitz" — drei Angaben, die ihn nichts angehen, und seine eigene
 *    ganz am Ende.
 * Die Zusammenkunft ist der Zusammenhang: „Leiter" ist darin eindeutig, denn
 * Versammlungsbibelstudium und Wachtturm-Studium liegen in verschiedenen.
 *
 * **Zweitschrift beachten:** `supabase/functions/_shared/planung.ts` trägt
 * dieselbe Regel für die Edge Functions (eigene Laufzeit, kein Zugriff auf
 * `src/`). Ändert sich hier etwas, gehört es dort mitgezogen — getrennte
 * Kopien einer Regel waren hier schon zweimal die Fehlerursache (B8/T40).
 */
export function zuteilungsLabel(
  sectionLabel: string,
  title: string,
  rolle: string | undefined,
): string {
  const r = rolle ?? ''
  if (!r) return title
  return istBlockAbschnitt(sectionLabel) ? r : `${title} · ${r}`
}

/** Benennt der Titel dieses Abschnitts den Block statt die Aufgabe? */
export function istBlockAbschnitt(sectionLabel: string): boolean {
  const art = artVonLabel(sectionLabel)
  return art != null && BLOCK_ARTEN.has(art)
}

/**
 * Art eines Abschnitts: das gespeicherte Feld, sonst aus dem kanonischen Namen.
 *
 * Der Rückfall ist kein Notbehelf, sondern der Übergang: Wochen, die vor dem
 * Feld gespeichert wurden, tragen es nicht, und ihr Name ist kanonisch deutsch
 * (übersetzt wird erst bei der Anzeige). Wer fragt, muss den Unterschied nicht
 * kennen.
 */
export function abschnittsArt(section: Section): SectionKind | undefined {
  return section.kind ?? artVonLabel(section.label)
}

/** Ist dieser Abschnitt von der genannten Art? */
export function istArt(section: Section, art: SectionKind): boolean {
  return abschnittsArt(section) === art
}

/**
 * Block-Abschnitt (Eröffnung/Abschluss) — dort benennt der Titel den ganzen
 * Block, deshalb trägt die Rolle allein.
 *
 * Wie `istBlockAbschnitt`, nur mit dem Abschnitt statt seinem Namen: hier ist
 * das gespeicherte Feld verfügbar und hat Vorrang. Die Namensfassung bleibt für
 * `zuteilungsLabel`, das dieselbe Frage in der Edge Function beantworten muss
 * und dort nur den Namen hat (`edge-parity.test.ts`).
 */
export function istBlockSektion(section: Section): boolean {
  const art = abschnittsArt(section)
  return art != null && BLOCK_ARTEN.has(art)
}

/** Was eine Zuteilung über ihren Inhaber verrät — Slot, Ratgeber, Hilfsdienst. */
export interface Zuteilung {
  name?: string
  pid?: string
  /** Nur Programmpunkt-Slots; entscheidet über den Namens-Rückfall (s. u.). */
  rolle?: string
  /** Heimatversammlung eines auswärtigen Redners (nur Anzeige). */
  herkunft?: string
}

/**
 * Gehört diese Zuteilung dieser Person?
 *
 * **Die einzige Stelle, an der das entschieden wird.** Vorher verglich jede
 * Zähl-, Konflikt- und Anzeigefunktion für sich selbst — die einen über die
 * Person-Id, die anderen über den Anzeigenamen. Zwei Personen desselben Namens
 * teilten sich dadurch eine Auslastung, sahen gegenseitig ihre Aufgaben und
 * lösten füreinander Konflikte aus.
 *
 * Rangfolge: die **Id** entscheidet, sobald die Zuteilung eine trägt. Nur
 * Altdaten (vor `pid` gespeichert) und Gruppen-Rotationen haben keine — dort
 * bleibt der Anzeigename der einzige Anhalt.
 *
 * Wichtig ist die Richtung: hat die Zuteilung eine Id, wird **nicht** auf den
 * Namen zurückgefallen. Sonst zählte eine Zuteilung, die ausdrücklich Person A
 * meint, auch für die gleichnamige Person B mit.
 *
 * **Externe Redner sind vom Namens-Rückfall ausgenommen** (bei T29 aufgefallen).
 * Ein Gastredner steht als Freitext im Slot und hat naturgemäß keine `pid` —
 * heißt er zufällig wie ein Bruder der eigenen Versammlung, zählte dessen
 * Auslastung mit und er galt als „heute schon zugeteilt". Dass Namen je
 * Versammlung eindeutig sind (T110), hilft hier nicht: der Gast steht in keiner
 * Personenliste. Für ihn ist der Name kein schwächerer Anhalt, sondern gar
 * keiner — er meint jemanden, den diese Versammlung nicht kennt.
 */
export function gehoertZu(zuteilung: Zuteilung | undefined, person: Person): boolean {
  return gehoertZuKennung(zuteilung, person.id, displayName(person))
}

/**
 * Dieselbe Regel für Aufrufer, die die Person nur als Id und Anzeigename
 * kennen (`deriveMyTasks`, `deriveMyFsTasks`). Die Regel steht damit an
 * **einer** Stelle — davor trug jede dieser Ableitungen ihre eigene Abschrift,
 * und die wichen ab (eine Zuteilung mit Id, deren Person unbekannt ist, fiel
 * dort auf den Namen zurück).
 */
export function gehoertZuKennung(
  zuteilung: Zuteilung | undefined,
  personId: string | undefined,
  personName: string,
): boolean {
  if (!zuteilung?.name) return false
  if (zuteilung.pid) return zuteilung.pid === personId
  return !isGuestRole(zuteilung.rolle) && zuteilung.name === personName
}

/**
 * Auflöser Zuteilung → Person-Id.
 *
 * Die Strichlisten der Auto-Zuteilung zählen je Person, nicht je Name. Damit
 * eine Person nicht unter zwei Schlüsseln auftaucht — einmal als Id aus neuen
 * Zuteilungen, einmal als Name aus Altdaten —, werden beide Formen hier auf
 * **eine** Id gebracht.
 *
 * Wen keine Person trägt (externer Redner, Gruppen-Rotation, gelöschte
 * Person), bekommt `undefined` und fällt aus der Rechnung — richtig so: eine
 * Auslastung hat nur, wer zugeteilt werden kann.
 *
 * **Der externe Redner ist dabei kein Sonderfall, sondern dieselbe Regel wie
 * in `gehoertZu`** — und stand hier lange nur im Kommentar. Ein Gastredner
 * steht als Freitext im Slot und hat naturgemäß keine `pid`; der Name fiel
 * damit auf die Personenliste zurück und traf einen gleichnamigen Bruder der
 * eigenen Versammlung. Der zählte dann fremde Last (`assignmentDistance`) und
 * galt in `autoAssignMeeting` als „an diesem Tag schon eingeteilt" — war der
 * Vortrag von außen vergeben, blieb sein Namensvetter am selben Wochenende
 * unbesetzbar, ohne Hinweis. Für einen Gast ist der Name kein schwächerer
 * Anhalt, sondern gar keiner: er meint jemanden, den diese Versammlung nicht
 * kennt.
 *
 * Der Namensweg ist eindeutig, weil Vor- und Nachname je Versammlung
 * eindeutig sind (`persons_name_eindeutig`, T110). Stünde ein Name doch
 * zweimal da, löst er niemanden auf, statt den Letzten zu raten
 * (`eindeutigeNamen`, seit dem 16.10.2026 — vorher eine eigene Abschrift).
 */
export function idAufloeser(persons: readonly Person[]): (z: Zuteilung | undefined) => string | undefined {
  const nachId = new Set(persons.map((p) => p.id))
  const nachName = eindeutigeNamen(persons)
  return (z) => {
    if (!z?.name) return undefined
    if (z.pid) return nachId.has(z.pid) ? z.pid : undefined
    return isGuestRole(z.rolle) ? undefined : nachName.get(z.name)
  }
}

/**
 * Zwei Besetzungen desselben Platzes — dieselbe Person?
 *
 * Die Id entscheidet, sobald **beide** Seiten eine tragen; sonst der Name. Ein
 * halbseitiger Vergleich (eine Seite mit Id, die andere ohne) fiele sonst auf
 * „ungleich" und meldete einen Wechsel, wo nur eine Id nachgetragen wurde.
 *
 * **Eine Regel für drei Fragen:** Wurde jemandem ein Platz genommen
 * (`entzogeneZuteilungen`)? Verfällt eine Zusage beim Umteilen
 * (`changedSlotKeys`, `fsVerwaisteZusagen`)? Stand sie vorher an zwei
 * Stellen, liefen die Antworten auseinander: Die Nachricht „Zuteilung
 * zurückgezogen" ging hinaus, während die Zusage am Platz stehen blieb.
 */
export function dieselbePerson(a: { name: string; pid?: string }, b: { name: string; pid?: string }): boolean {
  return a.pid && b.pid ? a.pid === b.pid : a.name === b.name
}

/**
 * **Die Zeiten zur Wahl — samt der, die gilt.** Steht eine krumme
 * Bestandszeit nicht im Raster (ein Treffpunkt aus dem NWS-Import um 9:40),
 * zeigte das Auswahlfeld sonst die erste Zeit an statt der geltenden — React
 * wählt still die erste Option, wenn keine passt. Für die Zusammenkünfte
 * (`timeOptions`) und die Treffpunkte (`ZeitWahl`) dieselbe Regel; bis zum
 * 15.10.2026 kannten sie nur die Zusammenkünfte.
 */
export function zeitenZurWahl(raster: readonly string[], aktuell: string): string[] {
  return raster.includes(aktuell) ? [...raster] : [...raster, aktuell].sort()
}
