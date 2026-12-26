import type { Befund } from '../../supabase/functions/import-week/befunde.ts'
import type { ZeitWechsel } from '../../supabase/functions/_shared/planung.ts'
import type { SectionKind } from './constants'

export type { ZeitWechsel }
/**
 * Datenmodell — abgeleitet aus dem Design-Handoff (State-Referenz der
 * Prototyp-Logikklasse, siehe docs/design-handoff/README.md → "State").
 *
 * Verbindlich sind Modell und Regeln; die Demo-Daten (Namen, Wochen) im
 * Prototyp sind Platzhalter. Im Prototyp sind `names` Tupel
 * `[name, rolle, bereichsKey]` — hier als Objekt modelliert (idiomatischer);
 * beim Portieren der Demo-Daten entsprechend umformen.
 */

/** Eine der beiden Paletten in styles/tokens.css — so steht sie in `data-theme`. */
export type FarbModus = 'hell' | 'dunkel'

/**
 * Darstellung (Profil → Darstellung), seit dem neuen Design (T121): hell,
 * dunkel oder wie das Gerät (`auto`). Reihenfolge der Auswahl in THEME_LIST
 * (constants.ts). Bis zum 12.10.2026 waren es elf Farbschemata.
 */
export type Theme = FarbModus | 'auto'

/**
 * App-Sprache (UI). Programm-Inhalte nutzen separat die Versammlungssprache.
 * ~30 weltweit/in Europa relevante Sprachen; DE ist die Basis, alle anderen
 * überschreiben (fehlt eine Übersetzung, fällt die App auf Englisch zurück).
 * RTL-Sprachen (Arabisch etc.) folgen separat (brauchen dir="rtl"-Layout).
 */
/**
 * Die App-Sprachen. Seit dem 15.10.2026 zwölf statt 34: die meistgesprochenen
 * in Deutschland, dazu Französisch und Spanisch (Entscheid des Betreibers,
 * damit weniger zu übersetzen ist).
 */
export type Lang =
  | 'de' | 'en' | 'es' | 'fr' | 'it' | 'pl' | 'ru' | 'uk' | 'ro' | 'tr'
  | 'ar' | 'fa' // RTL-Sprachen (Rechts-nach-links)

/**
 * Sichtbare Bereiche. `planen`, `personen` und `einstellungen` nur für Planer
 * (und Gruppenaufseher, eingeschränkt). `planung` ist die Seite aller Wochen
 * (T121, Phase 10, Entwurf `GWochen`) — für den, der zuteilt.
 */
export type Screen =
  | 'login'
  | 'start'
  | 'programm'
  | 'aufgaben'
  | 'freie'
  | 'mitteilungen'
  | 'planen'
  | 'planung'
  | 'wochen'
  | 'auswertung'
  | 'personen'
  | 'einstellungen'
  | 'profil'

/** Tatsächliche Zusammenkunft (Meeting-Daten): unter der Woche | am Wochenende. */
export type MeetingKey = 'mid' | 'we'

/**
 * Ansicht-Tab in Programm/Planen: eine Zusammenkunft (MeetingKey), die
 * „Zusammenkünfte für den Predigtdienst" ('fs', eigene Datenquelle fsWeeks)
 * oder die Bearbeiten-Ansicht der Woche ('edit', nur im Planen und nur für
 * Planer — T64).
 *
 * Seit T120 (Phase 5) dazu die **Weiteren Pläne** ('wp'), ein eigenes Thema
 * ohne Woche wie der Predigtdienst. Die **Redner auswärts** ('va') standen vom
 * 3. bis 4.10.2026 als Reiter neben Dienstag und Sonntag; sie sind wieder
 * entfernt.
 *
 * Seit T121 (Phase 5g) die **Zusagen** der Woche ('zusagen', Entwurf
 * `GRueckmeldungen`): wie „Woche einrichten" eine Unteransicht des Plans, nur
 * im Planen und nur für den, der zuteilt.
 *
 * Vier der sechs Werte sind also **keine** Zusammenkunft. Wer aus einem Tab eine
 * Zusammenkunft braucht, geht durch `mtab()` (app/persist.ts) bzw. verengt
 * selbst — der Compiler erzwingt das, weil `MeetingTab` nicht auf `MeetingKey`
 * zuweisbar ist.
 */
export type MeetingTab = MeetingKey | 'fs' | 'edit' | 'wp' | 'zusagen'

/**
 * Ein **Thema** des Hauptmenüs (T120): Zusammenkünfte, Predigtdienst oder —
 * seit Phase 5 — Weitere Pläne.
 *
 * Kein eigener Bildschirm, sondern eine Sicht auf `programm`/`planen`: Das
 * Thema ergibt sich aus dem Reiter (`themaVon`, rechte.ts), der Schalter
 * Ansehen/Planen aus dem Bildschirm. So bleiben die Push-Links
 * (`#go=planen`), die Sprünge der Planungs-Karte und die Rechteprüfung, wie sie
 * sind — nur die Navigation fragt nach dem Thema.
 */
export type Thema = 'zusammenkuenfte' | 'predigtdienst' | 'weitere'

/**
 * Ein **weiterer Plan** (T120, Phase 5): eine Ankündigung ohne Zuteilung —
 * niemand bestätigt, niemand wird erinnert. Es gibt eine Art: den
 * **Königreichssaal**, je Woche eine Predigtdienstgruppe (od Kap. 11 Abs. 10:
 * „Im Allgemeinen wechseln sich die Predigtdienstgruppen mit der
 * Saalreinigung ab"). Die zweite Vorlage, „Familien reihum", gab es vom 3. bis
 * 4.10.2026.
 *
 * Er beginnt als Entwurf; erst veröffentlicht sieht ihn die Versammlung
 * (`plan_sichtbar` in schema.sql).
 */
export interface WeitererPlan {
  /** Vom Client vergeben (`p<uuid>`). */
  id: string
  /** Die Worte des Planers — unübersetzt, wie der Grund einer Verlegung. */
  name: string
  /** Erster und letzter Tag (ISO). */
  von: string
  bis: string
  entwurf: boolean
  /**
   * Wie oft die Gruppe wechselt (4.10.2026, Betreiber: „den Takt soll wählbar
   * sein"). Fehlt er, gilt `woche` — so legt die Datenbank jeden älteren Plan
   * an (`plaene.takt`), und so steht er in einer Momentaufnahme von davor.
   */
  takt?: PlanTakt
}

/** Takt eines weiteren Plans: je Woche oder je Kalendermonat eine Gruppe. */
export type PlanTakt = 'woche' | 'monat'

/**
 * Ein Eintrag eines weiteren Plans: wer in einer Woche oder einem Monat dran
 * ist, je nach Takt des Plans — `datum` ist der Montag bzw. der Monatserste.
 * Eine Gruppe **oder** eine Person; ohne beide ist die Spanne offen.
 *
 * Person und „ausgelassen" kamen am 31.10.2026 dazu (Betreiber: „einzelne
 * Personen einzuplanen und nicht nur Gruppen … Wochen/Monate auslassen können
 * durch Löschen"). Fehlen sie — eine Momentaufnahme von davor —, gilt keine
 * Person und nicht ausgelassen, wie bei `WeitererPlan.takt`.
 */
export interface PlanEintrag {
  id: string
  planId: string
  datum: string
  grp: string | null
  /** Statt einer Gruppe eine Person (`Person.id`); `null`, wenn sie gelöscht wurde. */
  pid?: string | null
  /** Ausgelassen: Die Spanne gehört nicht mehr zum Plan — weder Gruppe noch Person. */
  aus?: boolean
}

/**
 * Was im Predigtdienst gerade zu sehen ist (T120): die Treffpunkte der Woche,
 * die Gruppenbesuche des Dienstaufsehers (Phase 2) oder der Grundplan. Der
 * Grundplan stand bis dahin in den Einstellungen; er gehört aber zum Thema, und
 * der Gruppenaufseher kam nur seinetwegen überhaupt in die Einstellungen.
 *
 * Grundplan gibt es nur beim Planen; beim Ansehen gilt er als „Treffpunkte".
 * Die Trolleys (T121, Phase 7) gibt es umgekehrt nur beim Ansehen: Für sie
 * plant niemand, man trägt sich selbst ein.
 */
export type FsBereich = 'treffpunkte' | 'gruppenbesuche' | 'trolleys' | 'grundplan'

/**
 * Ein **Besuch des Dienstaufsehers** bei einer Predigtdienstgruppe (T120,
 * Phase 2).
 *
 * Gemessen am Buch „Organisiert, Jehovas Willen zu tun", Kap. 5 Abs. 36: Der
 * Dienstaufseher besucht jeden Monat an einem Wochenende eine andere Gruppe und
 * leitet dann die Zusammenkünfte für den Predigtdienst. Ein Besuch ist deshalb
 * eine **Woche** (ihr Montag, wie `Week.start`) und eine Gruppe — der Besucher
 * wird Leiter ihrer Treffpunkte in dieser Woche. Zusage, Erinnerung und „Plan
 * senden" laufen dann über den Treffpunkt wie bei jedem anderen Leiter; der
 * Besuch selbst ist keine Aufgabe.
 *
 * Eine Zeile je Besuch (`gruppenbesuche`), kein Blob — dieselbe Lehre wie beim
 * Grundplan (`saveFsRules`): Zwei Planer überschrieben sich sonst gegenseitig,
 * und Gruppe und Person wären keine Fremdschlüssel.
 */
export interface Gruppenbesuch {
  /** Vom Client vergeben (`b<uuid>`), wie die Regel-Ids des Grundplans. */
  id: string
  /** Montag der Besuchswoche (`Week.start`) — auch für Wochen, die noch nicht geladen sind. */
  woche: string
  /** Die besuchte Gruppe (`Group.id`). */
  grp: string
  /** Der Besucher (`Person.id`); `null`, wenn die Person gelöscht wurde. */
  pid: string | null
}

/**
 * Ein **Trolley** der Versammlung (T121, Phase 7) — mit dem Ort, an dem man ihn
 * abholt. „Man steht mit dem Trolley ja nur 15 Minuten an einem Platz": Wo
 * man mit ihm steht, plant niemand; geplant wird, wann er unterwegs ist
 * (`TrolleyTermin`).
 */
export interface Trolley {
  /** Vom Client vergeben (`t<uuid>`). */
  id: string
  name: string
  /** Wo man ihn abholt („Depot", „Königreichssaal"). */
  ort: string
  /** Freiwillig, etwa „Schlüssel im Fach neben der Bühne". */
  hinweis: string
}

/**
 * Ein **Trolley-Termin**: ein Trolley, ein Tag, eine Zeit, eine oder zwei
 * Personen. Niemand teilt zu, niemand sagt zu — wer sich einträgt, hat sich
 * verabredet. Geschrieben wird er nur über die Edge Function `trolley`
 * (`lib/trolley.ts`), die dem Partner Bescheid sagt.
 */
export interface TrolleyTermin {
  /** Vom Client vergeben (`r<uuid>`). */
  id: string
  trolleyId: string
  /** Der Tag (ISO). */
  datum: string
  /** Frei von 6 bis 22 Uhr in halben Stunden (`TROLLEY_ZEITEN`). */
  von: string
  bis: string
  /** Wer eingetragen hat — oder geblieben ist, als der andere ging. */
  pid: string
  /** Der Partner; `null` heißt „Partner gesucht". */
  partner: string | null
  /** `pid` hat beide eingetragen („Jonas hat euch beide eingetragen"). Gilt nur mit Partner. */
  gemeinsam: boolean
}

/**
 * Regeltermin **einer** Zusammenkunft: Wochentag als Zahl (0 = Sonntag …
 * 6 = Samstag, wie `Date#getDay()` und `FsRule.wd`) und Uhrzeit als „19:00".
 */
export interface MeetingTime {
  wd: number
  time: string
  /**
   * **Was ab einer späteren Woche gilt** (13.11.2026), nach `ab` aufsteigend:
   * Ab dem Montag eines Wechsels gilt er, bis zum nächsten. `wd` und `time`
   * darüber sind die Grundzeit — was vor dem ersten Wechsel gilt.
   *
   * Bis dahin hatte eine Zusammenkunft genau eine Zeit für jede Woche zugleich:
   * Ein Wechsel zum Jahresanfang ließ sich nicht vorbereiten, und jede Änderung
   * datierte auch die vergangenen Wochen um.
   *
   * **Nie direkt lesen**, wo es um eine Woche geht: `regelzeit`,
   * `meetingOffset` und `meetingTime` (meeting-dates.ts) fragen für die Woche.
   * Fehlt das Feld, gab es nie einen Wechsel.
   */
  spaeter?: readonly ZeitWechsel[]
}

/**
 * Der Rhythmus der Versammlung — beide Zusammenkünfte, und damit die Grundlage
 * jedes Datums in dieser App: Erinnerungen, Countdown, „Meine Aufgaben",
 * S-89-Formular.
 *
 * Er stand bis zum 17. September 2026 als **ein Anzeigetext** in der Datenbank
 * („Di 19:00 · So 10:00") und wurde an drei Stellen mit drei verschiedenen
 * regulären Ausdrücken zurückgelesen — der erste Treffer war die Zusammenkunft
 * unter der Woche, der zweite das Wochenende. Dass aus Anzeigetext keine Werte
 * zurückgelesen werden, steht in dieser Datei dreimal (T30, T32, T33); an der
 * eigenen Regelzeit galt es als einziges nicht.
 */
export type MeetingTimes = Record<MeetingKey, MeetingTime>

/** Stammdaten der Versammlung (Einstellungen → VERSAMMLUNG). */
export interface Congregation {
  name: string
  hall: string
  times: MeetingTimes
}

/* ---- Zusammenkünfte für den Predigtdienst ("Treffpunkte") ---- */

/**
 * Grundplan-Regel eines Treffpunkts (regelmäßige Zeit/Ort). Aus den Regeln
 * werden pro Woche die konkreten Instanzen (FsInstance) erzeugt.
 */
export interface FsRule {
  id: string
  /**
   * Gruppentreffpunkt (Group.id) oder **null** = Versammlungstreffpunkt (alle).
   *
   * Hier stand dafür der leere String. Eine zweite Art, „nichts" zu sagen —
   * `Person.grp` sagt es seit jeher mit `null`, und die Datenbank kennt nur
   * diese eine. Ein Verweis ohne Ziel ist `null`.
   */
  grp: string | null
  wd: number // JS-Wochentag 0=So … 6=Sa
  time: string // "09:30"
  place: string
  monthly: number // 0 = jede Woche; 1..4 = N-ter Wochentag im Monat
  skipCong: boolean // Gruppen-Regel entfällt, wenn am selben Tag ein Versammlungstreffpunkt ist
  /**
   * Wochen (Montage, `Week.start`), in denen die Regel **ausgesetzt** ist — der
   * Planer hat ihren Treffpunkt dort entfernt. In der Woche allein hielt das
   * nicht: `regenFsWeeks` baut die Wochen beim Laden und bei jeder
   * Grundplan-Änderung aus den Regeln neu.
   */
  aus?: string[]
}

/** Konkreter Treffpunkt einer Woche (aus einer Regel materialisiert oder manuell). */
export interface FsInstance {
  id: string // Regel-Id (aus dem Grundplan) oder "x<zeit>" (nur für diese Woche)
  ruleId: string | null
  grp: string | null // null = Versammlungstreffpunkt; sonst Group.id — wie FsRule.grp
  wd: number
  time: string
  place: string
  leader: string // zugeteilter Leiter ("" = offen)
  lpid?: string // Person-Id des Leiters — stabile Identität statt Name-Match.
  //             Wie `SlotAssignment.pid`; fehlt bei Freitext und Gruppen.
  /**
   * Der Leiter ist **Freitext**: jemand außerhalb der Versammlung, in der Regel
   * der Kreisaufseher. Entspricht dem Gastredner aus T29.
   *
   * Warum ein eigenes Feld und nicht einfach „keine `lpid`": Die fehlende Id
   * heißt schon etwas anderes — ein Name, dessen Person noch zu finden ist.
   * `fsLeiterBinden` hängt jedem eindeutig passenden Namen beim Laden die
   * Person an; ein Freitext-Leiter, der zufällig wie ein Bruder der Versammlung
   * heißt, würde damit stillschweigend zu ihm — mit Auslastung, „Meine
   * Aufgaben" und Erinnerungen. T29 hat denselben Fehler an der ersten
   * Datenquelle behoben und dort die **Rolle** in den Platz geschrieben,
   * statt sich auf die fehlende `pid` zu verlassen; hier ist es dieses Flag.
   */
  lext?: boolean
  manual?: boolean // nur für diese Woche hinzugefügt (kein Grundplan)
}

/** Rolle einer Person (steuert Sichtbarkeit/Rechte). `keine` = kein Verkündiger
 * (z. B. inaktive Schüler, die nur Schülerteile haben). */
export type Role = 'aeltester' | 'dienstamtgehilfe' | 'verkuendiger' | 'keine'

/**
 * Aufgabenbereiche einer Person (Toggles im Personen-Detail).
 * true = qualifiziert für diese Art Slot.
 *
 * Zwei Sorten von Bereichen:
 *  - **fest**: die Bereichs-Keys der Programm-Slots (`vorsitz` … `studium`).
 *    `wtLeiter`/`wtVertreter` sind keine Slot-Keys, sondern kennzeichnen den
 *    fixen Wachtturm-Studium-Leiter bzw. seinen Vertreter (siehe planung/vorsitz.ts).
 *  - **dynamisch**: je konfiguriertem Hilfsdienst genau ein Bereich mit dem Key
 *    `svc:<dienstKey>` (siehe `serviceQualKey`). Ein neuer Hilfsdienst bringt so
 *    automatisch einen eigenen Schalter im Personen-Detail mit.
 *
 * Alle Felder sind optional lesbar (`boolean | undefined`): Ein Bereich, den
 * niemand angetippt hat, steht gar nicht im gespeicherten Objekt.
 */
export interface FesteBereiche {
  vorsitzMid?: boolean // Vorsitz unter der Woche
  vorsitzWe?: boolean // Vorsitz am Wochenende
  /**
   * Der Vortrag unter „Schätze aus Gottes Wort". Seit dem 4.10.2026 nur noch
   * er: Besprechungen haben ihren eigenen Bereich (`besprechung`), die Vorträge
   * der Schüler auch (`schulungVortrag`), und den öffentlichen Vortrag am
   * Sonntag hält, wer Ältester oder Dienstamtgehilfe ist — ohne Bereich.
   */
  vortrag?: boolean
  /**
   * Besprechungen leiten (4.10.2026): „Nach geistigen Schätzen graben", die
   * Besprechungen unter „Uns im Dienst verbessern" und die Punkte unter
   * „Unser Leben als Christ" außer dem Versammlungsbibelstudium.
   */
  besprechung?: boolean
  gebet?: boolean
  bibellesung?: boolean // Bibellesung (Schätze aus Gottes Wort)
  leser?: boolean // Leser (Versammlungsbibelstudium / Wachtturm-Studium)
  schulung?: boolean // Schulungsaufgaben: Gesprächsführer (auch Schwestern)
  schulungPartner?: boolean // nur als Gesprächspartner im Schülerteil (nicht Führer)
  schulungVortrag?: boolean // Schulungsaufgaben · Vortrag — Vortrag eines Schülers (Brüder), 4.10.2026
  studium?: boolean // Studium leiten
  treffpunkt?: boolean // Treffpunkte leiten (Zusammenkünfte für den Predigtdienst)
  /**
   * Mit dem Trolley gehen (T121, Phase 7; bis dahin das öffentliche
   * Zeugnisgeben mit Stand und Schicht — der Schlüssel ist geblieben). Wer
   * diesen Bereich hat, trägt sich selbst ein, auf Wunsch mit einem Partner,
   * der ihn ebenso hat (`data/trolleys.ts`). Kein Brüder-Bereich — Schwestern
   * nehmen teil.
   */
  zeugnis?: boolean
  ratgeber?: boolean // Ratgeber der Zusätzlichen Klasse (Anweisungen S-38, Absatz 27)
  wtLeiter?: boolean // fester Wachtturm-Studium-Leiter
  wtVertreter?: boolean // Vertreter, wenn der Leiter abwesend ist
}

/**
 * Die **festen** Bereichs-Keys — abgeleitet, nicht abgeschrieben.
 *
 * Hier stand dieselbe Liste ein zweites Mal als Union daneben. Zwei Listen
 * derselben Namen sind eine Verabredung, an die sich jede künftige Änderung
 * erinnern muss; `keyof` macht daraus eine Ableitung, die nicht vergessen
 * werden kann.
 */
export type QualificationKey = keyof FesteBereiche

/**
 * Die gespeicherten Bereiche: die festen plus je Hilfsdienst einer.
 *
 * Die Schreibweise der dynamischen Hälfte ist Absicht. Hier stand
 * `[serviceKey: string]: boolean | undefined` — eine Indexsignatur über
 * **alle** Zeichenketten, und damit war die Prüfung der festen Felder
 * aufgehoben: `priv.vorsitzMitte = true` war ein gültiger Ausdruck, der nie
 * etwas bewirkt hätte. Das Muster `svc:${string}` lässt genau die Schlüssel zu,
 * die `serviceQualKey` bildet.
 *
 * Steht der Schlüssel erst zur Laufzeit fest, führt der Weg über `privWert` /
 * `privSetzen` (helpers.ts) — die einzige Stelle, an der ein freier String auf
 * dieses Objekt trifft.
 */
export type Qualifications = FesteBereiche & {
  [serviceKey: `svc:${string}`]: boolean | undefined
}

export interface Person {
  id: string
  /**
   * Vor- und Nachname. **Zusammen eindeutig je Versammlung** (T110) — geprüft
   * am Feld (`namensDublette`) und erzwungen vom Index
   * `persons_name_eindeutig`. Wer zweimal gleich heißt, bekommt einen Zusatz
   * am Vornamen („Paul sen."), statt wie früher einen abweichenden
   * Anzeigenamen daneben.
   *
   * Der Grund für die Härte: Der Name steht in jeder Zuteilung neben der
   * `pid`, und an jedem Platz **ohne** Id (Hilfsdienste, Freitext, Import,
   * `mein_anzeigename()` in den Rechten) ordnet er allein zu. Solange er
   * doppelt sein konnte, war genau das die Lücke.
   */
  fn: string // Vorname
  ln: string // Nachname
  role: Role
  female?: boolean // Schwester — steuert Partner-Zuordnung im Schülerteil und
  //                  die Brüder-Bereiche (Vorsitz, Gebet, Vortrag …)
  priv: Qualifications
  /**
   * **Seit wann die Person einen Bereich hat** (T226): Bereich → Tag (ISO).
   * Gesetzt, wenn ein Bereich dazukommt (`bereicheSeit`); wer ihn erst neu
   * hat, konnte vorher nicht eingeteilt werden, und die Auswertung zählt ihn
   * erst ab da. Bereiche von vor dem 1. Dezember 2026 haben keinen Tag.
   */
  privSeit?: Readonly<Record<string, string>>
  grp?: string | null // Predigtdienstgruppe (Group.id) oder null = keine
  /**
   * Haushalt (Familie): Personen mit derselben Id gehören zusammen, und daran
   * hängt die Gesprächspartner-Regel im Schülerteil. null = keiner.
   *
   * Die Id gehört einer Zeile in `households` — sie war bis zum 17. September
   * 2026 eine frei vergebene UUID in einer Textspalte **ohne Gegenstelle**. Ein
   * Tippfehler ergab damit einen stillen Ein-Personen-Haushalt, und ausräumen
   * konnte ihn niemand, weil es nichts gab, worauf man hätte zeigen können.
   */
  fam?: string | null
  /**
   * **Vormerkung** des Admin-Rechts, nicht das Recht selbst.
   *
   * Bei der ersten Anmeldung übernimmt sie die Function `anmelden` in das
   * Konto (`Member.admin`), damit jemand das Recht gleich hat. Wirksam ist
   * allein `Member.admin` — daran hängt
   * `ist_admin()` in der Datenbank und `state.admin` in der App; der
   * Schalter im Personen-Detail zeigt deshalb das Konto an, sobald es eines
   * gibt (`PrivToggle`).
   *
   * Vormerkung und Recht hießen bis zum 17. September 2026 gleich. Ein Name
   * für zwei verschiedene Tatsachen — und genau daran ist es einmal
   * verwechselt worden: Der Personen-Neuaufbau aus New World Scheduler
   * schreibt die Vormerkung nicht mit, also stand sie bei allen auf `false`,
   * und der Bildschirm zeigte dem Betreiber „Admin: aus", während er Admin war.
   */
  adminVorgemerkt?: boolean
  /**
   * Vormerkung des **Planer**-Rechts (4.10.2026) — derselbe Weg wie beim
   * Admin: bei der ersten Anmeldung ins Konto (`Member.zuteiler`).
   */
  zuteilerVorgemerkt?: boolean
}

/**
 * **Die Planer-Notizen**: Person-Id → ein freier Hinweis, den das Zuteilen
 * unter ihrem Namen zeigt („Fährt nur mit dem Bus").
 *
 * Nicht an der `Person`, weil die ganze Versammlung die Personen liest; die
 * Notizen lesen nur Admin und Planer (`planer_notizen`, RLS) — bei allen
 * anderen bleibt die Liste leer. Eine Person ohne Notiz hat keinen Eintrag,
 * nie einen leeren.
 */
export type PlanerNotizen = Readonly<Record<string, string>>

/** So lang darf eine Planer-Notiz sein — dieselbe Grenze prüft die Datenbank. */
export const PLANER_NOTIZ_MAX = 500

/**
 * **Nur alle so viele Wochen** (`alle`, mindestens zwei), gezählt ab der Woche
 * mit dem Montag `ab` — davor noch gar nicht.
 */
export interface WochenRhythmus {
  alle: number
  ab: string
}

/**
 * Wann „Automatisch" eine Person einteilen darf. Was fehlt, begrenzt nicht:
 * ohne `wochen` in jeder Woche, ohne `tab` an beiden Tagen.
 */
export interface WannRegel {
  wochen?: WochenRhythmus
  /** Nur die Zusammenkunft unter der Woche oder nur die am Wochenende. */
  tab?: MeetingKey
}

/** Zwei Personen (`Person.id`), die kleinere Id zuerst — wie in der Datenbank. */
export type PersonenPaar = readonly [string, string]

/**
 * **Die Einschränkungen**, an die sich „Automatisch" hält: wann es jemanden
 * einteilen darf, und wen nie zusammen. Von Hand geht es trotzdem.
 *
 * Nicht an der `Person`, aus demselben Grund wie die Planer-Notizen: Die ganze
 * Versammlung liest die Personen, die Einschränkungen nur Admin und Planer
 * (`einschraenkungen`, `nicht_zusammen`, RLS). Bei allen anderen bleiben sie leer.
 */
export interface Einschraenkungen {
  /** Person-Id → wann. Wer keine Regel hat, hat keinen Eintrag, nie einen leeren. */
  wann: Readonly<Record<string, WannRegel>>
  /** Von diesen beiden ist in einer Zusammenkunft höchstens einer eingeteilt. */
  nichtZusammen: readonly PersonenPaar[]
}

/**
 * Predigtdienstgruppe. Jeder Verkündiger gehört zu höchstens einer Gruppe mit
 * einem Aufseher (`ov`) und einem Gehilfen (`as`) — beides Person-IDs oder null.
 * Die Reinigung rotiert über die Gruppen (Wochenindex mod Anzahl); die Wochen
 * speichern weiterhin den Namens-String ("Gruppe N"), damit alte Daten gültig
 * bleiben.
 */
export interface Group {
  id: string
  name: string // z. B. "Gruppe 1"
  overseerId: string | null // Aufseher (Person.id)
  assistantId: string | null // Gehilfe (Person.id)
  /**
   * **Aus der Reinigung genommen** (18.10.2026): Die Gruppe reinigt nicht —
   * die Rotation überspringt sie, und beim Zuteilen steht sie nicht zur Wahl
   * (`reinigungsGruppen`). Gilt für jeden Gruppen-Dienst (`Service.groups`);
   * es gibt nur die eine Rotation. Ebenso für die Weiteren Pläne
   * (Königreichssaal): Reihum verteilt werden sie ohne diese Gruppe.
   * Geschaltet wird im Blatt der Reinigung, wie die Freigabe eines Dienstes
   * bei der Person — nur dass hier eine Gruppe an- und abgeschaltet wird. Ohne
   * Angabe reinigt sie, auch jede neue.
   */
  ohneReinigung?: boolean
}

/** Farb-/Bereichslogik der Panels (wie im Arbeitsheft). */
export type SectionColor =
  | 'neutral' // Eröffnung / Abschluss
  | 'petrol' // Schätze aus Gottes Wort
  | 'gold' // Uns im Dienst verbessern
  | 'wein' // Unser Leben als Christ
  | 'neutral2' // Hilfsdienste

/** Ein zugeteilter Name auf einem Programmpunkt. Leerer Name = offener Slot. */
export interface SlotAssignment {
  name: string // Anzeigename (Cache); bei pid aus der Person abgeleitet/gepflegt
  pid?: string // Person-Id der Zuteilung — stabile Identität (statt Name-Match).
  //            Fehlt bei externen Rednern (Gastredner/Kreisaufseher).
  rolle?: string // Rollenlabel: Vorsitz, Gebet, Leiter, Leser, Partner …
  /**
   * Heimatversammlung eines auswärtigen Redners.
   *
   * Stand einmal als zweites Atom **in** `rolle`
   * (`"Gastredner · Vers. Nordheim"`), also mitten in dem Feld, über das
   * `isGuestRole` und die Auto-Zuteilung entscheiden. Ein Versammlungsname ist
   * aber kein Teil einer Rolle: er trägt keine Regel, er wird nur angezeigt.
   *
   * `herkunftVon` liest sie, `rolleMitHerkunft` setzt beide fürs Anzeigen
   * wieder zusammen.
   */
  herkunft?: string
  bereichsKey?: QualificationKey | string // nötige Qualifikation für den Slot
  male?: boolean // Slot nur männlich besetzbar (z. B. Schülerteil-Vortrag)
}

/** Lied zwischen Programmpunkten (zentriert, kursiv) — eigene Zeile. */
export interface SongItem {
  song: string // z. B. "Lied 128"
}

/** Regulärer Programmpunkt. */
export interface PartItem {
  /**
   * Stabile Kennung dieses Programmpunkts (T37).
   *
   * Die Bestätigungen hingen einmal an der **Position**:
   * `"60|mid|part|2|1|0"` — Woche, Zusammenkunft, Abschnitt, *laufende Nummer
   * im Abschnitt*, Platz. Das ist die Ursache einer ganzen Reihe von Problemen:
   *
   *  - **T16**: ein eingefügter oder gelöschter LAC-Punkt verschiebt alle
   *    folgenden. Die Bestätigungen blieben an der alten Zahl kleben, der
   *    nachfolgende Punkt erbte eine fremde — und der eigentliche galt wieder
   *    als offen und wurde erneut erinnert. Dagegen musste eigens eine
   *    Umbenennungs-Mechanik gebaut werden (`shiftPartConfirmations`,
   *    `swapPartConfirmations`).
   *  - **T35**: der Wochen-Index *ist* die Position in der Datenbank, weil er
   *    im Schlüssel steckt.
   *
   * Mit einer eigenen Kennung folgt die Bestätigung dem **Punkt**, nicht seinem
   * Platz in der Liste. Verschieben, Einfügen und Löschen lassen sie in Ruhe.
   *
   * **Pflichtfeld**, und deshalb gibt es den Aufgaben-Schlüssel nur in einer
   * Form. Die Kennung entsteht dort, wo der Punkt entsteht: beim Import
   * (`parse.ts`) und beim Einfügen von Hand (`meeting-edit.ts`). Sie war eine
   * Zeit lang optional und wurde beim Laden nachgetragen — dafür musste der
   * Ladevorgang in die Datenbank zurückschreiben, mitten in die Arbeit des
   * Planers hinein.
   */
  iid: string
  num?: number // laufende Nummer (kursiv, Bereichsfarbe)
  title: string
  meta?: string // Dauer / Quelle / Rahmen, z. B. "Von Haus zu Haus · 3 Min."
  /**
   * Dauer in Minuten — die *Zahl*, nicht ihre Schreibweise.
   *
   * `meta` ist Anzeigetext in der Sprache der Wochenseite: „3 Min.“, „3 分“,
   * „Dak. 3“, „٣ دق“. Die Minuten daraus zurückzulesen war der Fehler (T32) —
   * die Minuten-Knöpfe im Planen-Screen erschienen dadurch außerhalb des
   * Deutschen gar nicht erst. Der Import legt die Zahl hier ab.
   *
   * Optional, weil nicht jeder Punkt eine Dauer hat: Lieder, Gebete und die
   * Eröffnung ohne Zeitklammer tragen keine.
   */
  mins?: number
  names: SlotAssignment[] // Zuteilungen im Hauptsaal
  /**
   * Dieselben Plätze noch einmal für die Zusätzliche Klasse — nur bei
   * Schülerteilen. Struktur identisch zu `names`.
   *
   * Bewusst ein zweites Feld statt weiterer Einträge in `names`: die
   * Bestätigungs-Schlüssel, das S-89-Formular und die Partner-Regeln greifen
   * über den Index in `names` zu. Angehängte Plätze würden all das verschieben.
   *
   * Ob die Klasse gerade besteht, sagt NICHT dieses Feld — es bleibt beim
   * Ausschalten stehen, damit die Planung erhalten bleibt. Die Antwort gibt
   * `hatAuxKlasse(meeting)`.
   */
  aux?: SlotAssignment[]
}

export type ProgramItem = SongItem | PartItem

/**
 * Ein Hilfsdienst-Platz (Mikrofon, Ton, Ordner …). Wie beim Programm-Slot ist
 * `pid` die stabile Identität; sie fehlt bei der Reinigungs-Rotation (dort
 * steht im Namen „Gruppe N") und bei Namen, die zu keiner eindeutigen Person
 * gehören. `{ name: '' }` = offener Platz.
 */
export interface HelperSlot {
  name: string
  pid?: string
}

export interface Section {
  label: string // Caps-Label, z. B. "SCHÄTZE AUS GOTTES WORT"
  /**
   * Was dieser Abschnitt **ist** — der Logik-Schlüssel neben dem Anzeigetext.
   *
   * Optional, weil Wochen aus der Zeit davor ihn nicht tragen; `abschnittsArt`
   * fällt für die auf den kanonischen Namen zurück. Derselbe Weg, den
   * `PartItem.iid` (T37) für die Programmpunkte schon gegangen ist.
   */
  kind?: SectionKind
  farbe: SectionColor
  items: ProgramItem[]
}

export interface Meeting {
  date: string // z. B. "Dienstag, 8. September · 19:00 · Königreichssaal"
  end: string // "Ende ca. 20:45"
  sections: Section[]
  helpers: Record<string, HelperSlot[]> // dienstKey -> Plätze ({ name: '' } = offen)
  /**
   * Ratgeber der Zusätzlichen Klasse (nur Zusammenkunft unter der Woche).
   * Einer je Zusammenkunft, nicht je Programmpunkt: er begleitet die ganze
   * Klasse.
   *
   * Dieses Feld ist zugleich die Marke „hier gibt es eine Zusätzliche Klasse"
   * — für jede soll ein Ratgeber da sein (S-38, Absatz 27), also trägt jede
   * diesen Platz, und ohne ihn gibt es keine. Siehe `hatAuxKlasse`.
   */
  auxRatgeber?: SlotAssignment
  /**
   * **Diese Zusammenkunft ist nicht mehr die von jw.org.**
   *
   * Gesetzt, sobald der Planer am Ablauf selbst etwas geändert hat: einen
   * eigenen Punkt angelegt, einen gelöscht, einen verschoben, die
   * Kreisaufseher-Woche eingerichtet. Die Sprachvarianten (`Week.alt`) ziehen
   * bei jeder dieser Änderungen mit — und bekommen die Marke deshalb ebenso,
   * aber nur, wenn sie den Ablauf bis dahin mitgetragen haben: Eine Variante,
   * die erst nach einem Umbau dazukam, bekommt sie nie (`umbauMerken`).
   *
   * Sie beantwortet genau eine Frage, und zwar in `localizedWeek`: **Darf diese
   * Variante die Titel setzen?** Eine Variante, die erst später nachgeholt
   * wurde (eine Programmsprache kam nach dem Import dazu, `missingVariants`),
   * kommt frisch von jw.org und weiß von alldem nichts. Bis hierher verglich
   * die Prüfung nur die **Anzahl** der Punkte — und eine ganz gewöhnliche
   * Handlung hebt die auf: einen Punkt löschen und einen eigenen anlegen. Dann
   * stimmt die Zahl wieder, die Punkte sind aber andere, und der Leser der
   * zweiten Sprache bekam fremde Titel über seine Zuteilungen gelegt.
   *
   * Die Marke bleibt stehen, auch wenn eine Änderung später zurückgenommen
   * wird. Der Preis ist bekannt und klein: Für diese eine Woche zeigt eine
   * **nachträglich** hinzugefügte Sprache den Ablauf in der
   * Versammlungssprache — genau der Rückfall, den die Prüfung ohnehin schon
   * vorsieht. Der Preis der Gegenrichtung wäre ein falsches Programm.
   */
  umgebaut?: true
}

/**
 * Abweichung **einer** Zusammenkunft von der Regel (T30).
 *
 * Der Anlass ist praktisch: mehrere Versammlungen teilen sich oft einen
 * Königreichssaal. Hat eine davon Dienstwoche, muss eine **andere** ihren Tag
 * verlegen, weil man sich abstimmen muss. Eine Sonderwoche verschiebt also
 * Tag und Uhrzeit, sie ändert nicht bloß den Ablauf — und es gibt Gründe, die
 * einen Ausfall rechtfertigen (Kongress, Gedächtnismahl).
 *
 * Deshalb **kein** Satz einzelner Schalter je Sonderfall, sondern eine Aussage:
 * *diese Zusammenkunft weicht ab*. Die bekannten Fälle sind Ausprägungen davon.
 *
 * Bewusst ein eigenes Feld statt eines Eintrags in `Meeting.date`: dort steht
 * **Anzeigetext** in der Sprache der Wochenseite. Aus Anzeigetext Werte
 * zurückzulesen war schon zweimal der Fehler (T32 die Minuten, T33 das Lied).
 * `Meeting.date` bleibt als Quelle bestehen — es trägt den Termin einer Woche
 * mit eigenem Datum —, hat aber den niedrigeren Rang.
 */
export interface Abweichung {
  /**
   * Verlegter Wochentag als Zahl (0 = Sonntag … 6 = Samstag), wie `FsRule.wd`
   * und `Date#getDay()`. Fehlt = der Tag der Regel.
   *
   * Hier stand der ausgeschriebene deutsche Name („Donnerstag"), und daneben
   * gab es die Zahl (`FsRule.wd`), das Kürzel („Do", in der Regelzeit der
   * Versammlung) und den Versatz ab Montag — vier Schreibweisen für einen
   * Wochentag, samt Tabellen, die zwischen ihnen übersetzten (eine davon
   * musste „Sonnabend" kennen). Der Name gehört in die Anzeige, und dort
   * entsteht er aus der Zahl in der Sprache des Lesers.
   *
   * **Nie auf Wahrheit prüfen**: der Sonntag ist die 0. `wd != null` fragen.
   */
  wd?: number
  /** Abweichende Uhrzeit, „19:00". */
  time?: string
  /** Die Zusammenkunft entfällt in dieser Woche. */
  cancelled?: boolean
  /**
   * Grund, vom Planer frei formuliert („Kongress in Nürnberg", „Saal belegt —
   * Dienstwoche der Nachbarversammlung").
   *
   * Bleibt unübersetzt: es sind die Worte des Planers, wie ein Name oder ein
   * Vortragsthema. Genau deshalb ist er zugleich der einzige Text im Banner,
   * für den nichts erfunden werden musste.
   */
  reason?: string
}

/**
 * Was der Besuch des Kreisaufsehers am Programm verändert hat (T62).
 *
 * Der Ablauf wird beim Einschalten **in den Daten umgebaut**, nicht bei der
 * Anzeige abgeleitet. Der Grund ist die Reichweite: an einer abgeleiteten Woche
 * müssten `countOpenSlots`, `weekConflicts`, `deriveMyTasks`, die
 * Auto-Zuteilung, das S-89-Formular **und die Edge Functions** vorbeikommen —
 * letztere lesen rohes JSONB und müssten die Ableitung ein zweites Mal
 * enthalten. Genau daraus entstand B8. Umgebaute Daten sehen dagegen alle
 * gleich.
 *
 * Umbauen heißt aber nicht wegwerfen: was ersetzt wurde, steht hier, damit das
 * Zurücknehmen es wiederfindet — samt seiner Zuteilungen.
 */
export interface Dienstwoche {
  /** Das ersetzte Versammlungsbibelstudium (unter der Woche). */
  midOrig?: PartItem
  /** Das ungekürzte Wachtturm-Studium (60 Min., mit Leser). */
  weOrig?: PartItem
  /** Kennung des eingefügten Schlussvortrags — damit er beim Zurücknehmen verschwindet. */
  weVortragIid?: string
  /**
   * Titel des ersetzten Bibelstudiums **je Sprachvariante**, und die Meta-Zeile
   * des ungekürzten Studiums ebenso.
   *
   * Die Varianten tragen ihre eigenen Texte; `localizedWeek` übernimmt sie bei
   * der Anzeige. Ohne diese beiden Ablagen käme der Punkt beim Zurücknehmen nur
   * kanonisch-deutsch wieder, und die englische Fassung zeigte weiter „60 Min."
   * für ein Studium, das längst wieder 60 dauert — beides hat der Test gefunden.
   */
  midOrigAlt?: Record<string, string>
  weOrigAlt?: Record<string, string>
  /** Meta-Zeile und Dauer des ersetzten Bibelstudiums je Sprachvariante. */
  midOrigAltDauer?: Record<string, Pick<PartItem, 'meta' | 'mins'>>
}

/**
 * Ein weiterer Termin der Woche (T63) — **eine allgemeine Art, keine Sammlung
 * Sonderfälle.**
 *
 * Der Anlass kam vom Betreiber: Zur Dienstwoche gehört mehr als die beiden
 * Zusammenkünfte — eine Pionierbesprechung, eine Besprechung mit
 * Dienstamtgehilfen und Ältesten, je zu einem eigenen Zeitpunkt. Gebaut sind
 * daraus nicht zwei feste Termine, sondern **einer, den es beliebig oft gibt**;
 * dieselbe Entscheidung wie bei der `Abweichung` (T30), und aus demselben
 * Grund: Der nächste Anlass braucht dann keinen neuen Bau.
 *
 * **Reine Ankündigung** (Entscheidung des Betreibers, 17.8.2026): kein
 * Bearbeiter, keine Bestätigung, keine Erinnerung, keine Ersatzsuche — und
 * kein Teilnehmerkreis, alle sehen alles. Deshalb fasst der Termin die
 * Aufgaben-Maschinerie an keiner Stelle an, und er trägt auch keinen
 * `task_key`.
 */
export interface Termin {
  id: string
  /**
   * Die Bezeichnung, vom Planer frei formuliert („Pionierbesprechung",
   * „Ältestenbesprechung", „Saalreinigung").
   *
   * Bleibt **unübersetzt** — es sind seine Worte, wie der Grund einer
   * `Abweichung`, ein Name oder ein Vortragsthema. Genau deshalb kommt die
   * Bedienung ohne einen erfundenen Fachbegriff aus.
   */
  title: string
  /** Wochentag als Zahl (0 = Sonntag … 6 = Samstag) — wie `Abweichung.wd`. */
  wd?: number
  /** Uhrzeit, „19:00". */
  time?: string
  /** Ort, Freitext („Königreichssaal") — wie `FsInstance.place`. */
  place?: string
}

/**
 * Anlässe, die eine ganze Woche prägen (T64).
 *
 * Alle drei sind Aussagen über die **Woche**, nicht über eine Zusammenkunft —
 * das ist das Aufnahmekriterium. „Saal belegt", „Kongress der
 * Nachbarversammlung" und alles Übrige sind keine Anlässe, sondern Gründe: sie
 * stehen als Freitext bei der betroffenen Zusammenkunft (`Abweichung.reason`).
 */
export type AnlassArt = 'co' | 'mem' | 'kongress'

/** Anlass der Woche samt Termin (T64). */
export interface Anlass {
  art: AnlassArt
  /**
   * Beginn, ISO-Datum. Beim Gedächtnismahl der Abend, beim Kongress der erste
   * Tag. Beim Kreisaufseher-Besuch ohne Bedeutung (er füllt die ganze Woche).
   */
  von?: string
  /**
   * Ende, ISO-Datum — nur beim Kongress. Wird beim Eintragen von `von` mit
   * demselben Wert **vorbelegt**, damit der eintägige Kreiskongress keine
   * zweite Eingabe braucht und trotzdem beide Werte gefüllt sind: so gibt es
   * nirgends den Sonderfall „kein Ende".
   */
  bis?: string
  /** Uhrzeit „19:30" — nur beim Gedächtnismahl (es beginnt nach Sonnenuntergang). */
  zeit?: string
  /**
   * Wo das Gedächtnismahl oder der Kongress ist, in den Worten des Planers —
   * fehlt, solange niemand ihn eingetragen hat. Beim Gedächtnismahl steht er
   * an jeder Aufgabe des Abends (`ortDerZusammenkunft`).
   */
  ort?: string
  /**
   * Nur beim Kongress: welche Zusammenkünfte schon ausfielen, als er gesetzt
   * wurde. Sie bleiben gestrichen, wenn er wieder geht.
   */
  zuvorAus?: MeetingKey[]
}

/**
 * **Was der Abend des Gedächtnismahls in dieser Woche ersetzt** (T243).
 *
 * Der Abend steht an der Stelle der Zusammenkunft, die er verdrängt (`mid` oder
 * `we`) — so laufen Aufgaben, Zusagen, Erinnerungen, Kalender und Druck ohne
 * eine dritte Zusammenkunft. Geht der Anlass wieder, kommt die verdrängte
 * zurück, mit ihren Zuteilungen und ihrer Abweichung (wie `coData`).
 */
export interface MahlStand {
  /** An welcher Stelle der Abend steht — fehlt, solange er ruht. */
  tab?: MeetingKey
  /** Die verdrängte Zusammenkunft und ihre Abweichung, wie sie davor waren. */
  verdraengt?: Meeting
  verdraengtDev?: Abweichung
  /**
   * Der geplante Abend, solange die Woche ein anderer Anlass prägt: Wer das
   * Gedächtnismahl versehentlich abwählt, verlöre sonst die Planung des ganzen
   * Abends.
   */
  abend?: Meeting
}

export interface Week {
  range: string // z. B. "7.–13. September"
  book: string // Bibelbuch (kursiv)
  /**
   * **Die Kennung der Woche** (T66): ihr Montag als ISO-Datum, „2026-09-07".
   *
   * Nicht die Position im Array — die war bis T66 zugleich Kennung, mit allem,
   * was daran hing (`task_key`, Platzhalter für nicht geladene Wochen, jede
   * Einfügung in der Mitte). Eine Woche *ist* ihre Kalenderwoche; der Index
   * sagt seither nur noch, was vor was kommt.
   *
   * **Immer Montag**, und das ist keine gewählte Konvention: jw.org definiert
   * die Programmwoche selbst als Montag bis Sonntag — „2.–8. März 2026", und
   * der 2. März ist ein Montag —, in jeder Sprache. Wo der Wochenanfang aus der
   * Sprache abgeleitet wird (`Intl.Locale#getWeekInfo()`), gehört das in die
   * Anzeige eines Kalenders, nie in die Bildung eines Schlüssels.
   */
  start: string
  lang?: string // jw.org-Sprachcode, in dem der Import geholt wurde (Herkunft)
  co?: boolean // Besuch des Kreisaufsehers (Chip, Dienstvortrag statt VBS)
  /**
   * Was der Kreisaufseher-Besuch am Programm verändert hat (T62) — nur
   * gesetzt, solange `co` gilt. Gefragt wird nie direkt danach; `setDienstwoche`
   * baut um und wieder zurück.
   */
  coData?: Dienstwoche
  /**
   * **Anlass der Woche** (T64) — was diese Woche besonders macht, samt Termin.
   *
   * Er ist die *Ursache*; `co` und `dev[…].cancelled` sind seine *Wirkungen*
   * und bleiben eigene Felder. Das hat zwei Gründe, und beide sind hart:
   *
   * 1. **Die Edge Functions lesen rohes JSONB.** Würde der Anlass die
   *    Wirkungen ersetzen, müssten `send-reminders` und `substitute` die
   *    Ableitung ein zweites Mal enthalten — genau daraus entstand B8, und
   *    genau deshalb baut T62 den Ablauf in den Daten um statt ihn abzuleiten.
   * 2. **Nicht jeder Ausfall hat einen Anlass.** „Saal belegt" streicht eine
   *    einzelne Zusammenkunft, ist aber kein Anlass der Woche (siehe
   *    `AnlassArt`): solche Gründe stehen als Freitext bei der betroffenen
   *    Zusammenkunft. Ohne eigenes `cancelled` wäre der Fall nicht abbildbar.
   *
   * **Es gibt keinen Rückfall auf `co`.** `anlassArt()` liest allein dieses
   * Feld; bis zum 25.9.2026 (`030012b`) las es die Wirkungen mit. `co` setzt
   * nur, wer auch den Anlass setzt (`setAnlass`); eine Woche mit `co` ohne
   * `anlass` ist also kein Altbestand, sondern ein Fehler. Hier stand bis zum
   * 1.10.2026 noch das Gegenteil, und die Demo-Daten trugen genau diesen
   * Fehler: Ihrer Gedächtnismahl- und Kreisaufseher-Woche fehlte der Chip.
   *
   * Das Gedächtnismahl wirkt über sein Datum: Der Abend tritt an die Stelle der
   * Zusammenkunft, die er verdrängt (`memData`, `setAnlassTermin`). In einer
   * Woche, die vor dieser Regel gespeichert wurde, ist sie nur gestrichen
   * (`dev[…].cancelled`), bis jemand am Termin etwas ändert.
   */
  anlass?: Anlass
  /** Was der Abend des Gedächtnismahls ersetzt — nur mit diesem Anlass (`gedaechtnismahl.ts`). */
  memData?: MahlStand
  /**
   * Weitere Termine dieser Woche (T63) — Pionierbesprechung,
   * Ältestenbesprechung, was sonst ansteht.
   */
  termine?: Termin[]
  /**
   * Abweichungen je Zusammenkunft (T30) — verlegter Tag, andere Uhrzeit,
   * Ausfall, Grund. Fehlt bei allen Wochen, die der Regel folgen. Gefragt wird
   * nie direkt, sondern über die Helfer in `helpers.ts` (`istAusgefallen`,
   * `abweichungsGrund`, `weichtAb`).
   */
  dev?: Partial<Record<MeetingKey, Abweichung>>
  mid: Meeting // Unter der Woche
  we: Meeting // Wochenende
  /**
   * Sprachvarianten derselben Woche (jw.org-Sprachcode → Texte desselben
   * Programms). Beim Import mitgeholt („Weitere Programmsprachen"); die Anzeige
   * übernimmt daraus nur die Texte — Zuteilungen, Flags und Struktur bleiben
   * kanonisch (siehe localizedWeek in data/localize.ts).
   */
  alt?: Record<string, WeekVariant>
  /**
   * **Was der Import in dieser Woche geraten hat** (T163) — die Befunde aus
   * `import-week/befunde.ts`, die das Blatt „Programm holen" zeigt.
   *
   * Bis zum 1.11.2026 lebten sie nur in diesem Blatt: Nach dem Übernehmen
   * zeigte nichts mehr, welche Plätze geraten waren, und „Übernehmen und
   * zuteilen" besetzte sie gleich (Review Nr. 4). Jetzt kommen sie mit der
   * Woche in die Datenbank. Der Plan zeigt sie über der Zusammenkunft unter der
   * Woche und markiert die betroffenen Punkte (`iid`), bis ein Planer „Geprüft"
   * wählt (`heftBefundeGeprueft`). Eine später nachgeholte Sprache bringt ihre
   * eigene Gliederung mit (`mergeWeekAlt`).
   *
   * Fehlt, wo es nichts zu prüfen gibt — gemessen an 320 Wochenseiten: überall.
   */
  befunde?: Befund[]
}

/**
 * Eine Sprachvariante — **kein** ganzer `Week`.
 *
 * Hier stand `Record<string, Week>`, und der Typ behauptete damit dreierlei,
 * was nie galt: dass eine Variante ihre eigene Kennung, ihren eigenen Anlass
 * und ihre eigenen Abweichungen haben kann, dass sie Zuteilungen trägt — und
 * dass sie selbst wieder Varianten hat, beliebig tief. Was `localizedWeek`
 * tatsächlich übernimmt, ist genau das hier: die beiden Überschriften und die
 * Texte der Zusammenkünfte.
 *
 * Die Zusammenkunft bleibt eine ganze `Meeting`: Ihre Struktur muss der
 * kanonischen gleichen, sonst legten sich fremde Titel über einen anderen
 * Ablauf — und `umgebaut` gehört dazu, weil genau daran geprüft wird
 * (`mergeMeeting`). Die Plätze darin sind leer; `stripVariant` im Import räumt
 * sie ab.
 */
export interface WeekVariant {
  range: string
  book: string
  mid: Meeting
  we: Meeting
}

/**
 * Hilfsdienst (Einstellungen). Konfiguriert Anzahl der Slots.
 *
 * Jeder Dienst besitzt genau einen Aufgabenbereich — abgeleitet aus `key`
 * (`serviceQualKey`), nicht gespeichert. Ausnahme: Dienste mit `groups`
 * rotieren Gruppen statt Personen und brauchen daher keinen Bereich.
 */
export interface Service {
  key: string
  name: string
  count: number // 1..6
  groups?: boolean // Gruppen-Rotation (Reinigung: "Gruppe 1–3")
}

/**
 * Abwesenheit einer Person (Von–Bis als Datum).
 *
 * Wird versammlungsweit geladen, nicht nur die eigene: die Planung muss wissen,
 * wer fehlt. `userId` bleibt daneben stehen, damit „Deine Einträge" im
 * persönlichen Bereich auch dann die eigenen zeigt, wenn das Konto noch keiner
 * Person zugeordnet ist (`personId` null).
 *
 * Umgekehrt gibt es seit dem NWS-Import Einträge ohne Konto (`userId` null),
 * die nur über `personId` jemandem gehören — siehe dort.
 */
export interface Absence {
  id: string
  personId: string | null // verknüpfte Person — nur damit zählt sie für die Planung
  /**
   * Ersteller — oder `null` bei importierten Einträgen: Ein
   * Import kennt die Person, nicht das Konto, und die meisten Verkündiger haben
   * gar keines. Für die Planung zählt ohnehin nur `personId`; `userId`
   * entscheidet allein, wessen „Deine Einträge" den Eintrag zeigt.
   */
  userId: string | null
  from: string // ISO-Datum
  to: string // ISO-Datum
  reason: string // optional
}

/**
 * **Eine Absage** (T126, 17.10.2026): wer welchen Platz abgesagt hat. In
 * `confirmations` verschwindet sie, sobald der Platz neu besetzt ist; hier
 * bleibt sie ein Jahr — für die Auswertung. Lesen dürfen nur Admin und Planer,
 * geschrieben wird sie vom Trigger an `confirmations`.
 *
 * Die Woche steckt im Schlüssel. Die Spalte `woche` der Tabelle braucht nur die
 * Datenbank (Ladefenster, Aufräumen); geladen wird sie seit dem 17.10.2026
 * nicht mehr.
 */
export interface Absage {
  personId: string
  /** Der Schlüssel des Platzes (`_shared/aufgaben-schluessel.ts`), samt Woche. */
  taskKey: string
}

/* ---- Mitglieder & Anmelde-Links (Produktionsmodus) ---- */

/**
 * Ein Konto der Versammlung (Konto ↔ Person); die Liste aller sehen Admin und
 * Planer (`members_select`), jeder andere nur das eigene.
 *
 * **Zwei Rechte:** `admin` — der Admin, er darf alles; `zuteiler` — der
 * Planer, er plant alles und pflegt die Personen wie der Admin, nur
 * Einstellungen, Rechte und Konten nicht.
 * Der Admin hat das Planer-Recht ohnehin (`rechteVon(…).zuteilen`).
 */
export interface Member {
  userId: string
  email: string
  personId: string | null
  admin: boolean
  zuteiler: boolean
}

/**
 * **Der Anmelde-Link einer Person** (T121, Phase 8; nur Admins sehen ihn) —
 * was die App davon weiß: wann er ausgestellt wurde, bis wann er gilt, ob er
 * per E-Mail hinausging und ob schon jemand damit hereinkam. Link und Code
 * selbst kennt nur, wer sie bekam: In der Datenbank stehen sie als Prüfsumme,
 * und die liest die App nicht (Spaltenrechte).
 *
 * Eine Zeile je Person — ein neuer Link ersetzt den alten samt Zettel.
 */
export interface AnmeldeLink {
  personId: string
  /** ISO-Zeitpunkt; danach meldet er niemanden mehr an. */
  gueltigBis: string
  erstelltAt: string
  /** Wann die E-Mail damit hinausging — `null`: nur ausgestellt (Zettel, eigenes Mail-Programm). */
  gesendetAt: string | null
  /** Wann zuletzt jemand damit hereinkam. */
  benutztAt: string | null
}

/* ---- Persönliche Aufgaben & Bestätigungs-Flow ---- */

/** Status einer dem Nutzer zugeteilten Aufgabe. */
export type TaskStatus = 'offen' | 'bestätigt' | 'verhindert'

/** Ausgefülltes S-89-Formular („Aufgabe in der Leben-und-Dienst-Zusammenkunft“). */
export interface S89Payload {
  name: string
  partner: string // Gesprächspartner/in (leer = kein Partner)
  date: string // "Di, 8. September · 19:00"
  type: string // Aufgabe inkl. Rahmen ("Gespräche beginnen · Informell")
  point: string // Schulungspunkt ("lmd Lektion 1" / "th Lektion 10"), leer möglich
  /** Durchzuführen in der Zusätzlichen Klasse statt im Hauptsaal. */
  aux?: boolean
  /** Wie `MyTask.lesersprache`: Datum, Aufgabe und Punkt in der Sprache des Lesers. */
  lesersprache?: true
}

/** Eine dem eingeloggten Nutzer zugeteilte Aufgabe (persönlicher Bereich). */
export interface MyTask {
  id: string
  /**
   * Titel des Programmpunkts, **Versammlungssprache** („Gespräche beginnen") —
   * leer, wo die Rolle allein trägt (Eröffnung/Abschluss, Ratgeber,
   * Hilfsdienste).
   */
  title: string
  /**
   * Rolle, Ratgeber-Bezeichnung oder Dienstname — **App-Sprache**, also die des
   * Lesers, und deshalb ein eigenes Feld.
   *
   * Beides in einen String zu fügen ging lange gut und war trotzdem falsch: die
   * Aufgabenliste schickte den ganzen Titel durch `tp` (Versammlungssprache),
   * und „Vorsitz" stand damit in der Sprache der Versammlung, während der Rest
   * des Bildschirms in der des Lesers war. `useT` sagt es ausdrücklich:
   * „tu(name) … Namen/Rollen/Zeiten in App-Sprache". Zusammengesetzt wird erst
   * beim Anzeigen (`aufgabenLabel`).
   */
  rolle?: string
  date: string // "Di, 8. September · ca. 19:35"
  /**
   * Der Tag der Aufgabe als **UTC-Mitternacht** — ein Kalendertag, keine
   * Uhrzeit. `null`, wo es keinen gibt (Demo- und Vorlagenwochen).
   *
   * Die Kodierung gehört zur Zusage: `relativeDayLabel` und `istVorbei` lesen
   * daraus den Kalendertag, und beide vergleichen ihn mit **heute**, örtlich
   * gerechnet. Ein Zeitpunkt mitten am Tag (etwa Ortsmittag) sähe daneben aus
   * wie derselbe Tag — bis auf die Stunden nach Mitternacht, in denen der
   * UTC-Tag noch der gestrige ist. Genau daran liefen die beiden Quellen
   * auseinander: `meetingDateMs` liefert UTC-Mitternacht, `deriveMyFsTasks`
   * lieferte den Ortsmittag.
   */
  at?: number | null
  status: TaskStatus
  s89: S89Payload | null // Schulungsaufgabe → S-89 anzeigbar
  /**
   * Die Woche liegt als Variante in der Sprache des Lesers vor (`Week.alt`):
   * Titel und Datum gehören dann in **seine** Sprache, wie im Programm
   * (`useProgWeeks`), nicht in die der Versammlung. Gesetzt von
   * `withDerivedTasks`, gelesen über `aufgabenTp`.
   */
  lesersprache?: true
}

/**
 * Eine bereits bestehende Zuteilung einer Person in einer Zusammenkunft — für
 * den Doppelbelegungs-Hinweis im Zuteilungs-Sheet und im Ersatzgesuch.
 * `lang` steuert die Übersetzung bei der Anzeige: 'u' = App-Sprache
 * (Rollen/Dienstnamen), 'p' = Versammlungssprache (Programmpunkt-Titel).
 */
export interface MeetingAssignment {
  text: string
  lang: 'u' | 'p'
}

/**
 * Offenes Ersatzgesuch für einen Hilfsdienst: Der Bearbeiter hat „verhindert"
 * gemeldet; qualifizierte Personen (gleicher Dienst) können einspringen. Rein
 * abgeleitet (planung/aufgaben.ts deriveSubstituteReqs), nicht gespeichert.
 */
export interface SubstituteReq {
  key: string // Hilfsdienst-task_key
  svc: string // Dienst-Key
  title: string // Dienstname (Anzeige über tu)
  date: string
  at?: number | null // UTC-ms des Zusammenkunftstags → Countdown
  declinedBy: string // Anzeigename der Person, die nicht kann
  /**
   * Was der Leser an diesem Tag schon hat (Programmpunkte + Hilfsdienste).
   *
   * Der Hinweis stand bisher **hinterher** im Toast („übernommen — aber du hast
   * an dem Tag schon etwas"). Das ist die falsche Reihenfolge: Wer es vorher
   * weiß, entscheidet anders. Dieselbe Angabe zeigt das Zuteilungs-Sheet dem
   * Planer schon lange neben jedem Namen (`sheetSchonHeute`).
   */
  schonHeute: MeetingAssignment[]
  /** Wie `MyTask.lesersprache`: das Datum in der Sprache des Lesers. */
  lesersprache?: true
  /**
   * Vom Konto mit „Nein, danke" beantwortet (`abgelehnte-gesuche.ts`):
   * Das Blatt beim Öffnen legt es nicht mehr vor, unter „Freie Plätze" steht
   * es weiter.
   */
  abgelehnt?: true
}

/**
 * Bestätigungs-Status je Aufgabe (Produktionsmodus). Schlüssel = stabiler
 * Slot-Pfad (die Erzeuger in `_shared/aufgaben-schluessel.ts`); nur bestätigt/verhindert werden
 * gespeichert — fehlender Eintrag bedeutet „offen“.
 */
export type ConfirmationMap = Record<string, TaskStatus>

/**
 * Versand-Tagebuch: `sentKey(task_key, name)` → Zeitpunkt der Meldung (ISO).
 *
 * Was hier steht, hat die eingeteilte Person schon erfahren — „Plan senden"
 * überspringt es. Geschrieben wird ausschließlich serverseitig
 * (`send-plan`); der Client liest es nur zweierlei: ob ein Platz
 * schon gemeldet wurde (`offeneMeldungen`, beschriftet den Knopf) und wann für
 * die Woche zuletzt etwas hinausging (`zuletztGesendet`).
 */
export type SentLog = Record<string, string>

/**
 * **Persönlich zu sagen** (T121, Phase 5g): die Zeilen des Versand-Tagebuchs
 * ohne Konto — `sentKey(task_key, name)` → wann der Planer abgehakt hat, dass
 * er selbst Bescheid gesagt hat (ISO), oder `null`, solange nicht. Erreicht hat
 * diese Personen keine Nachricht; „gemeldet" sind sie nur, damit „Plan senden"
 * nicht ewig auf sie zeigt.
 */
export type PersoenlichLog = Record<string, string | null>

/**
 * **Nachricht geschickt** (T241): an welchen Zeilen ohne Konto der Planer die
 * fertige Nachricht geteilt oder kopiert hat — `sentKey(task_key, name)` → wann
 * (ISO). Ohne Eintrag: noch nicht. Der Haken in `PersoenlichLog` kommt erst mit
 * der Antwort.
 */
export type NachrichtLog = Record<string, string>

/** Erinnerungs-Einstellungen (Einstellungen → ERINNERUNGEN). */
export interface Reminders {
  first: number // erste Erinnerung: N Tage vorher (1..21)
  last: number // letzte Erinnerung: N Tage vorher (0..7, 0 = am Tag)
  repeat: boolean // täglich wiederholen, bis bestätigt
  // Hier stand bis T99 `onAssign`: „beim Zuteilen sofort eine Mitteilung".
  // Sie ging an die **Planer**, nicht an den Zugeteilten — an ihre Stelle ist
  // „Plan senden" getreten.
}

/* ---- Zuteilungs-Sheet (Planen) ---- */

interface SlotSelectionBase {
  wi: number // Wochenindex
  tab: MeetingKey
  /**
   * Sheet-Titel — der Programmpunkt, **Versammlungssprache**
   * („Bibellesung · Jer 32:6-18"); beim Ratgeber leer, dort setzt das Blatt
   * Raum und Rolle selbst.
   */
  label: string
  /**
   * Die Rolle hinter dem Titel („Leser") — kanonisch, übersetzt beim Anzeigen
   * in die **App-Sprache**, wie überall bei Rollen (`MyTask.rolle`,
   * `OpenSlot.rolle`). Getrennt, weil ein einzelner Übersetzer für Titel und
   * Rolle nicht stimmen kann. Den Raum („Zusätzliche Klasse") setzt das Blatt
   * aus `aux`.
   */
  labelRolle?: string
  priv: QualificationKey | string | null // nötige Qualifikation (null = alle)
  groups: boolean // Gruppen-Rotation (Reinigung): Kandidaten sind Gruppe 1–3
}

/** Slot eines Programmpunkts (Section/Item/Name-Index). */
export interface PartSlotSelection extends SlotSelectionBase {
  kind: 'part'
  si: number
  ii: number
  ni: number
  guest?: boolean // externer Redner (Gastredner/Kreisaufseher): Freitext statt Personenliste
  /**
   * Platz in der Zusätzlichen Klasse statt im Hauptsaal (PartItem.aux).
   * Bewusst ein Zusatz zur bestehenden Auswahl statt einer eigenen Art: das
   * Zuteilungs-Sheet, die Konfliktprüfung und das S-89-Formular arbeiten
   * dadurch unverändert weiter.
   */
  aux?: boolean
}

/** Slot eines Hilfsdienstes (Dienst-Key + Position). */
export interface HelperSlotSelection extends SlotSelectionBase {
  kind: 'helper'
  svc: string
  pos: number
}

/** Leiter-Slot eines Treffpunkts (Zusammenkunft für den Predigtdienst). */
export interface FsSlotSelection {
  kind: 'fs'
  wi: number // Wochenindex
  instId: string // FsInstance.id
  label: string
  labelRolle?: string
  priv: QualificationKey | string | null
  groups: boolean
}

/**
 * Ratgeber-Platz der Zusätzlichen Klasse. Eigene Art, weil er an der
 * Zusammenkunft hängt und nicht an einem Programmpunkt — er hat also weder
 * Sektions- noch Punkt-Index.
 */
export interface RatgeberSlotSelection extends SlotSelectionBase {
  kind: 'ratgeber'
  tab: MeetingKey
}

export type SlotSelection =
  | PartSlotSelection
  | HelperSlotSelection
  | FsSlotSelection
  | RatgeberSlotSelection

/** Slot einer echten Zusammenkunft (Programmpunkt, Hilfsdienst oder Ratgeber). */
export type MeetingSlotSelection =
  | PartSlotSelection
  | HelperSlotSelection
  | RatgeberSlotSelection

export type NotificationType =
  | 'zuteilung' // Neue Zuteilung
  | 'erinnerung' // Erinnerung
  | 'gesendet' // Zuteilung(en) gesendet
  | 'import' // Programm importiert
  | 'verhindert' // Verhinderung gemeldet (an Koordinator)
  | 'anmeldung' // Ein Gerät hat sich mit dem Zugang des Kontos angemeldet

export interface Notification {
  id: string
  type: NotificationType
  title: string
  text: string
  /**
   * Zeitpunkt der Entstehung, ISO. **Kein fertiger Satz.**
   *
   * Hier stand bis zum 13. August 2026 `time: string` mit einem beim Laden
   * gebauten deutschen Text („vor 2 Std."). Übersetzt werden konnte der nur
   * über eine feste Liste von Zeichenketten — und die deckte genau die
   * Stundenzahl ab, die zufällig in den Testdaten stand. Die Form wird jetzt
   * beim Anzeigen gebildet (`relativeZeit` in i18n/zeit.ts).
   */
  at: string
  read: boolean
  taskId?: string // verknüpfte MyTask → Inline-„Bestätigen“ in der Mitteilung
  /**
   * In dieser App gerade entstanden und noch nicht verteilt. Aus der Datenbank
   * geladene Mitteilungen tragen das Kennzeichen nie — daran erkennt persist.ts,
   * was an die Planer zu schicken ist, ohne eine Liste von Aktionen zu pflegen.
   */
  local?: true
}
