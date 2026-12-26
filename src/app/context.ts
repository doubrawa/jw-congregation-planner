/**
 * App-Context: State-Form, Actions und der useApp()-Hook.
 * Der Provider (Reducer + Effekte) liegt in store.tsx.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type Dispatch,
} from 'react'
import type { Befund } from '../../supabase/functions/import-week/befunde.ts'
import type { Ansicht } from '../data/ansicht'
import type { Anwesenheit } from '../data/anwesenheit'
import type { BereichWeg } from '../data/helpers'
import type { Tausch, TauschAnfrage } from '../data/tausch'
import type { FontScale } from '../data/constants'
import type { OffenerPlatz } from '../data/offene-plaetze'
import type { AssignScope, Umfang } from '../data/planung/automatik'
import type { AutoErgebnis } from '../data/planung/auto-ergebnis'
import type { AutoGesetzt } from '../data/planung/auto-zurueck'
import type { VorgemerkterAnlass } from '../data/vorgemerkte-anlaesse'
import type { VorgemerkterVortrag, Vortragsplan } from '../data/vortragsplan'
import type { Belegung } from '../data/weitere-plaene'
import type { AbgelehnteGesuche } from '../lib/abgelehnte-gesuche'
import type { Abschnitt } from './deeplink'
import type {
  Anlass,
  AnlassArt,
  AnmeldeLink,
  Abweichung,
  Absage,
  Absence,
  Congregation,
  ConfirmationMap,
  FsBereich,
  Einschraenkungen,
  FsInstance,
  FsRule,
  Group,
  Gruppenbesuch,
  PlanEintrag,
  Trolley,
  TrolleyTermin,
  WeitererPlan,
  Lang,
  MeetingKey,
  MeetingTab,
  Member,
  MyTask,
  Notification,
  Person,
  PlanerNotizen,
  Reminders,
  S89Payload,
  Screen,
  NachrichtLog,
  PersoenlichLog,
  SentLog,
  Service,
  SlotSelection,
  SubstituteReq,
  Termin,
  Thema,
  Theme,
  WannRegel,
  Week,
  WeekVariant,
} from '../data/types'

export interface Toast {
  id: number // erzwingt Neustart des Auto-Hide-Timers bei gleichem Text
  text: string
  /**
   * Ein Knopf an der Meldung, der das eben Getane zurücknimmt („Rückgängig"
   * nach dem Bestätigen). Mit ihm steht die Meldung länger (`toastDauer`).
   */
  handlung?: { text: string; aktion: AppAction }
}

/*
 * `Congregation` stand hier mit einem Feld `meetings: string` („Di 19:00 · So
 * 10:00"). Der Typ liegt jetzt in data/types.ts bei den übrigen Fachtypen und
 * trägt die Termine als Werte (`times`); hier weiter ausgegeben, weil die
 * Bildschirme ihn über den Kontext holen.
 */
export type { Congregation }

/**
 * Datenquelle: `loading` = lädt aus der DB; `ready` = geladen; `error` =
 * Ladefehler. Ein Konto ohne Versammlung hat keinen eigenen Stand mehr: Es wird
 * abgemeldet (`keineVersammlung`, 21.10.2026).
 *
 * Bis zum 2.10.2026 gab es dazu `demo` — erfundene Daten im Speicher, und an
 * acht Stellen verhielt sich die App dann anders als im Betrieb. Die
 * Entwicklerseite (`tests/testdaten/demo-start.ts`) startet jetzt `ready` und
 * läuft denselben Weg; was ein Konto braucht, fragt `istAngemeldet`.
 */
export type DataStatus = 'loading' | 'ready' | 'error'

/** Was man übernehmen will (T185): ein Ersatzgesuch (`SubstituteReq.key`) oder ein freier Platz (`OffenerPlatz.key`). */
export interface UebernehmenAuswahl {
  art: 'gesuch' | 'platz'
  key: string
}

/** Nutzdaten der Hydration (aus Supabase geladen). */
export interface HydratePayload {
  congregationId: string
  userId: string
  empty: boolean // Versammlung hat noch keine Personen/Wochen
  congregation: Congregation
  admin: boolean
  /** Planer-Recht (4.10.2026). Einer Momentaufnahme von davor fehlt es. */
  zuteiler?: boolean
  personId: string | null
  persons: Person[]
  services: Service[]
  groups: Group[]
  weeks: Week[]
  fsRules: FsRule[]
  fsWeeks: FsInstance[][]
  gruppenbesuche: Gruppenbesuch[]
  vortraege: VorgemerkterVortrag[]
  /** Vorgemerkte Termine (T242). Fehlt in einer Momentaufnahme von davor. */
  vorgemerkteAnlaesse?: VorgemerkterAnlass[]
  trolleys: Trolley[]
  trolleyTermine: TrolleyTermin[]
  plaene: WeitererPlan[]
  planEintraege: PlanEintrag[]
  absences: Absence[]
  /** Planer-Notizen — nur Admin und Planer bekommen Zeilen. Fehlt in der Momentaufnahme (`lib/snapshot.ts`). */
  planerNotizen?: PlanerNotizen
  /** Einschränkungen für „Automatisch" — ebenso. */
  einschraenkungen?: Einschraenkungen
  /** Absagen (T126) — nur Admin und Planer bekommen Zeilen. Fehlt in einer Momentaufnahme von davor. */
  absagen?: Absage[]
  /** Anwesende je Zusammenkunft (T152). Fehlt in einer Momentaufnahme von davor. */
  anwesenheit?: Anwesenheit[]
  /** Offene Tausch-Anfragen von und an mich (T153). Fehlt in einer Momentaufnahme von davor. */
  tauschAnfragen?: TauschAnfrage[]
  /** „Nein, danke" des Kontos auf Ersatzgesuche (1.11.2026). Fehlt in einer Momentaufnahme von davor. */
  abgelehnteGesuche?: AbgelehnteGesuche
  notifications: Notification[]
  confirmations: ConfirmationMap
  sentLog: SentLog
  /** Fehlt in einer Momentaufnahme von vor Phase 5g (`lib/snapshot.ts`). */
  persoenlich?: PersoenlichLog
  /** Geschickte Nachrichten an Personen ohne Konto (T241). Fehlt in einer Momentaufnahme von davor. */
  nachrichten?: NachrichtLog
  reminders: Reminders
  congLang: string
  progLangs: string[]
  auxClass: boolean
  members: Member[]
  /** Fehlt in einer Momentaufnahme von vor Phase 8c (`lib/snapshot.ts`). */
  anmeldeLinks?: AnmeldeLink[]
}

/**
 * Der gesamte Anwendungszustand.
 *
 * **Drei Sorten liegen hier nebeneinander** (T41) — sie sind unten in dieser
 * Reihenfolge gruppiert, weil sie sich in Herkunft, Lebensdauer und Speicherort
 * grundlegend unterscheiden:
 *
 * | Sorte | Herkunft | Wo sie überdauert |
 * | --- | --- | --- |
 * | **Serverdaten** | Supabase, beim Anmelden geladen | Datenbank |
 * | **Ansichtszustand** | Bedienung, kurzlebig | nirgends |
 * | **Gerätevorlieben** | Bedienung, langlebig | `localStorage`, je Gerät |
 *
 * Die Gruppierung ist **nicht** bloß Kosmetik: sie sagt bei jedem Feld, ob eine
 * Änderung gespeichert werden muss (`persist.ts`), ob sie im Offline-Modus
 * erlaubt ist (`readonly.ts`) und ob sie in die Momentaufnahme gehört
 * (`lib/snapshot.ts`). Bisher stand das nirgends und musste je Feld erraten
 * werden.
 */
export interface AppState {
  /* ---- Ansichtszustand: wo man gerade ist ------------------------------- */
  screen: Screen
  week: number // Index in weeks
  tab: MeetingTab
  /** Im Predigtdienst: Treffpunkte der Woche, Gruppenbesuche oder (beim Planen) Grundplan (T120). */
  fsBereich: FsBereich

  /* ---- Gerätevorlieben: je Gerät, in localStorage ----------------------- */
  theme: Theme
  fontScale: FontScale // Schriftgrößen-Faktor (--fs), gerätebezogen wie theme
  lang: Lang // App-Sprache (UI)

  /* ---- Sitzung und Rechte ----------------------------------------------- */
  /**
   * **Noch offen, ob auf dem Gerät jemand angemeldet ist** (19.10.2026). So
   * startet die App mit Datenbank; der Provider fragt Supabase und räumt den
   * Merker danach ab (`store.tsx`). Solange er steht, zeigt sie weder die
   * Anmeldung noch sich selbst, nur das Ladebild (`AppShell`).
   *
   * Bis dahin stand beim Öffnen erst die Anmeldung da, und eine Sekunde später
   * die App: Liegt die letzte Nutzung über eine Stunde zurück, erneuert
   * Supabase das Token übers Netz, bevor es die Sitzung herausgibt.
   */
  sitzungPruefen: boolean
  admin: boolean // „Admin": darf alles — Planen, Personen, Einstellungen
  /**
   * „Planer": plant alles und pflegt die Personen wie der Admin, nur
   * Einstellungen, Rechte und Konten nicht. Gefragt wird fast nie danach allein,
   * sondern über `rechteVon(…).zuteilen` (der Admin darf es ohnehin) in
   * `data/rechte.ts`.
   */
  zuteiler: boolean
  /**
   * Der Admin sieht die App mit den Rechten einer anderen
   * Stufe (`data/ansicht.ts`). `null` = das eigene Recht. Nirgends
   * gespeichert — nach dem Neuladen gilt wieder das echte.
   */
  ansicht: Ansicht | null
  // Persistenz (Supabase); null bis zur Hydration — und ohne Datenbank
  // (Entwicklerseite) für immer. Konto-Funktionen fragen nach `userId`.
  congregationId: string | null
  userId: string | null
  personId: string | null // eigene Person (aus members.person_id); ohne Verknüpfung null
  dataStatus: DataStatus
  dataEmpty: boolean // geladen, aber Versammlung noch leer → Verkündiger sehen den Hinweis, Planer ihre Bildschirme
  // Daten kommen aus der Offline-Momentaufnahme (lib/snapshot.ts): Zeitpunkt der
  // Aufnahme in ms, sonst null. Solange gesetzt, ist die App nur lesend.
  staleAt: number | null
  /**
   * Der letzte Stand steht nur, weil die Daten auf sich warten lassen — das
   * Gerät hat Netz, und das Laden läuft noch (der Vorgriff nach
   * `VORGRIFF_NACH_MS`, `store.tsx`). Der Streifen sagt dann „Verbindung
   * langsam" statt „Offline" (19.10.2026). Scheitert das Laden, gilt wieder
   * „Offline" (`nachladenGescheitert`).
   */
  staleLangsam: boolean

  /* ---- Serverdaten: geladen, geändert, zurückgeschrieben ---------------- */
  congregation: Congregation
  members: Member[] // Mitglieder-Verwaltung (Planer; Nicht-Planer: nur eigene Zeile)
  anmeldeLinks: AnmeldeLink[] // je Person der Anmelde-Link (nur Admins)
  /**
   * Die geladenen Wochen, aufsteigend nach ihrem Startdatum.
   *
   * Der Index ordnet nur noch — er bedeutet nichts (T66). Bis dahin war er
   * zugleich die `position` in der Datenbank und steckte in jedem `task_key`;
   * deshalb standen vor der ersten geladenen Woche Platzhalter, damit die
   * Zählung stimmte. Die Kennung einer Woche ist ihr `start`.
   */
  weeks: Week[]
  persons: Person[]
  services: Service[]
  groups: Group[] // Predigtdienstgruppen (Planer; Reinigungs-Rotation)
  // Treffpunkte (Zusammenkünfte für den Predigtdienst): Grundplan-Regeln und die
  // pro Woche daraus materialisierten Instanzen (parallel zu weeks indiziert).
  fsRules: FsRule[]
  fsWeeks: FsInstance[][]
  /**
   * Besuche des Dienstaufsehers bei den Gruppen (T120, Phase 2), aufsteigend
   * nach Woche. Anders als `fsWeeks` nicht an das Ladefenster gebunden: Ein
   * Besuch darf in einer Woche liegen, die noch nicht importiert ist — er ist
   * dann vorgemerkt und wird mit dem Import eingetragen.
   */
  gruppenbesuche: Gruppenbesuch[]
  /**
   * Vorgemerkte öffentliche Vorträge aus dem Vortragsplan (T122), aufsteigend
   * nach Woche: für Wochen, die noch nicht importiert sind. Beim Anlegen der
   * Woche wird der Vortrag eingetragen (`neueWocheEinordnen`). Nur Admin und
   * Planer bekommen Zeilen (RLS), sonst bleibt die Liste leer.
   */
  vortraege: VorgemerkterVortrag[]
  /**
   * Vorgemerkte Termine der Versammlung (T242) — Kreisaufseher, Kongress,
   * Gedächtnismahl —, aufsteigend nach Woche: für Wochen, die noch nicht
   * importiert sind. Alle lesen sie; beim Anlegen der Woche wird der Termin ihr
   * Anlass (`neueWocheEinordnen`).
   */
  vorgemerkteAnlaesse: VorgemerkterAnlass[]
  /**
   * Trolleys (T121, Phase 7): die der Versammlung und ihre Termine ab dem
   * Montag dieser Woche (`data/trolleys.ts`). Termine ändert nur die Edge
   * Function `trolley` (`lib/trolley.ts`); hier landet, was sie zurückgibt.
   */
  trolleys: Trolley[]
  trolleyTermine: TrolleyTermin[]
  /**
   * Weitere Pläne (T120, Phase 5): Ankündigungen ohne Zuteilung. Ein Mitglied
   * bekommt nur Veröffentlichtes (RLS); Planer alles.
   */
  plaene: WeitererPlan[]
  planEintraege: PlanEintrag[]
  absences: Absence[]
  /**
   * Die Planer-Notizen (`PlanerNotizen`): ein freier Hinweis je Person, den
   * das Zuteilen unter ihrem Namen zeigt. Nur Admin und Planer bekommen
   * Zeilen (RLS), sonst bleibt die Liste leer.
   */
  planerNotizen: PlanerNotizen
  /**
   * Woran sich „Automatisch" bei einer Person hält (`Einschraenkungen`): alle
   * wie viele Wochen, an welchem der beiden Tage, mit wem nicht zusammen. Nur
   * Admin und Planer bekommen Zeilen (RLS), sonst bleibt es leer.
   */
  einschraenkungen: Einschraenkungen
  /**
   * Was nach „Automatisch" anzusehen ist: offen gebliebene Plätze und
   * Eingeteilte mit Planer-Notiz. Das Blatt `AutoErgebnisBlatt` legt es dem
   * Planer vor, bis er es schließt. `null`: nichts vorzulegen.
   */
  autoErgebnis: AutoErgebnis | null
  /**
   * Absagen des letzten Jahres (T126): wer welchen Platz abgesagt hat, auch
   * wenn er längst neu besetzt ist. Nur für die Auswertung; ein Mitglied ohne
   * Zuteilungsrecht bekommt keine Zeile (RLS).
   */
  absagen: Absage[]
  /**
   * Die Anwesenden je Zusammenkunft (T152): im Saal und per Video, eingetragen
   * von Saalordner, Zoom-Ordner oder wer zuteilt. Ein Jahr wie die Wochen.
   */
  anwesenheit: Anwesenheit[]
  /**
   * Offene Tausch-Anfragen (T153) — die eigenen und die an mich, sonst keine
   * (RLS). Geschrieben nur von der Edge Function `tauschen`.
   */
  tauschAnfragen: TauschAnfrage[]
  /**
   * Ersatzgesuche, auf die das Konto „Nein, danke" gesagt hat — das Blatt beim
   * Öffnen legt sie nicht mehr vor, auf keinem Gerät (`abgelehnte-gesuche.ts`).
   */
  abgelehnteGesuche: AbgelehnteGesuche
  notifs: Notification[]
  confirmations: ConfirmationMap // Slot-Pfad → Status (nur Produktionsmodus)
  /**
   * Versand-Tagebuch: welcher Platz wurde mit welchem Namen schon gemeldet
   * (`assignment_log`). Nur zum Anzeigen im Planen — geschrieben wird es
   * ausschließlich von der Edge Function `send-plan` mit der Service-Role.
   */
  sentLog: SentLog
  /**
   * Wer davon kein Konto hat — und ob der Planer es ihm selbst gesagt hat
   * (T121, Phase 5g). Geschrieben nur über `persoenlich_bescheid`.
   */
  persoenlich: PersoenlichLog
  /**
   * Wem davon jemand die fertige Nachricht geschickt hat (T241) — für alle, die
   * planen, dieselbe Auskunft. Geschrieben nur über `nachricht_vermerken`.
   */
  nachrichten: NachrichtLog
  reminders: Reminders
  /**
   * Versammlung hat eine Zusätzliche Klasse eingerichtet (jw.org S-38,
   * Absatz 27). Steuert die zweite Platzreihe der Schülerteile und den
   * Ratgeber — versammlungsweit, deshalb in `congregations.aux_class`.
   */
  auxClass: boolean
  /**
   * Versammlungssprache als **jw.org-Sprachcode** („de"), so wie sie auch in
   * der Datenbank steht (`congregations.cong_lang`) und wie der Import sie
   * braucht.
   *
   * Hier stand bis September 2026 der **deutsche Anzeigename**. Ein Name ist
   * keine Kennung: Wer ihn in `JW_LANG_DATA` berichtigte, machte damit still
   * jeden gespeicherten Zustand ungültig, und `CONG_TO_JW` fällt bei einem
   * unbekannten Wert auf `'de'` zurück — eine englischsprachige Versammlung
   * hätte das erst am falschen Arbeitsheft gemerkt. Umgesetzt wurde an vier
   * Stellen hin und zurück, und ein Vergleich stand als deutsches Wort im Code
   * (`congLang === 'Deutsch'`).
   *
   * Angezeigt wird der Name in der **Bediensprache** (`langLabel`), nicht auf
   * Deutsch.
   */
  congLang: string
  /** Weitere Programmsprachen, ebenso als Code — Import holt Varianten. */
  progLangs: string[]

  /* ---- Abgeleitet: aus den Serverdaten gerechnet, nie gespeichert -------- */
  // Persönliche Aufgaben & Bestätigungs-Flow. Im Produktionsmodus werden
  // myTasks/substituteReqs aus weeks + confirmations abgeleitet (reducer.ts).
  // Der Ampel-Punkt im Planen braucht keine eigene Ableitung: Er liest
  // `confirmations` je Platz (`zusageStatus`).
  myTasks: MyTask[]
  substituteReqs: SubstituteReq[] // offene Ersatzgesuche für mich (Einspringen)
  offenePlaetze: OffenerPlatz[] // unbesetzte Plätze, die ich übernehmen kann (4.10.2026)

  /* ---- Ansichtszustand: was gerade offen ist ---------------------------- */
  slotSel: SlotSelection | null // offenes Zuteilungs-Sheet (Planen)
  selectedPersonId: string | null // offenes Personen-Detail
  importing: boolean // Programm-Import läuft
  confirmOpen: boolean // Bestätigungs-Modal beim Öffnen der App
  myTaskId: string | null // eigene Aufgabe im Aktions-Sheet (bestätigen/absagen)
  absageId: string | null // eigene Aufgabe im Absage-Blatt („Du kannst nicht?", T121)
  tauschId: string | null // eigene Aufgabe im Tausch-Blatt (T153)
  /** Was im Blatt „Übernehmen?" liegt (T185): ein Ersatzgesuch oder ein freier Platz. */
  uebernehmen: UebernehmenAuswahl | null
  /** Ein Schreibvorgang ist fehlgeschlagen — das Banner steht, bis man neu lädt oder es schließt (T187). */
  speicherFehler: boolean
  /**
   * Namen ohne Konto, denen ein Platz genommen wurde: Der Planer muss es ihnen
   * selbst sagen. Die Leiste steht, bis er sie schließt.
   */
  bescheidSagen: readonly string[]
  /**
   * **Heute ausgeschaltete Bereiche** (T226): Person → Bereich → wann und mit
   * welchem Tag (`bereicheWegMerken`). Geht derselbe Bereich am selben Tag
   * wieder an, gilt sein alter Tag (`bereicheSeit`) — ein versehentliches Aus
   * und Ein machte ihn sonst neu. Nirgends gespeichert.
   */
  bereicheWeg: Readonly<Record<string, Readonly<Record<string, BereichWeg>>>>
  s89: S89Payload | null // offenes S-89-Formular
  langSheetOpen: boolean // Sprach-Sheet offen
  langSheetFor: 'cong' | 'alt' // Auswahl-Ziel: Versammlungssprache | weitere Programmsprache
  langSearch: string
  /**
   * Hilfsdienst, dessen Freigabe-Liste offen ist (Dienst-Schlüssel), sonst null.
   *
   * Wer einen Dienst übernehmen darf, stand bis dahin nur im Personen-Detail —
   * ein Schalter je Person. Für einen neu angelegten Dienst hieß das: einmal
   * durch die ganze Versammlung, sonst bleibt sein Platz für immer leer (T79).
   */
  svcSheet: string | null
  /**
   * Der Nutzer hat Woche oder Reiter in dieser Sitzung selbst gewählt (T82).
   *
   * Programm und Planen öffnen sonst mit der **nächsten** Zusammenkunft: Am
   * Samstag steht das Wochenende da, nicht die schon gelaufene Wochenmitte. Wer
   * aber gerade die übernächste Woche plant, kurz in die Personenliste geht und
   * zurückkommt, will dort weitermachen und nicht wieder umgesetzt werden —
   * eine eigene Wahl schlägt den Sprung, bis die App neu geladen wird.
   */
  terminGewaehlt: boolean
  /**
   * Bereich, zu dem der Screen nach einer Navigation noch springen soll (T109),
   * sonst null.
   *
   * Ein Klick auf „Ersatz gesucht" soll beim Einspringen landen, nicht oben auf
   * „Meine Aufgaben". Der Bereich steht dort aber erst, wenn das Gesuch geladen
   * ist — und der Push-Klick lädt die Daten eben erst still nach. Deshalb wird
   * das Ziel hier vorgemerkt; der Screen springt, sobald der Bereich da ist, und
   * räumt es dann ab (`sprungZielErreicht`). Jede andere Navigation räumt es
   * ebenfalls ab, damit nicht Minuten später ein Gesuch die Seite verschiebt.
   */
  sprungZiel: Abschnitt | null
  /**
   * Woher das Planen kam: von der Wahl auf „Planung", von der Seite der Wochen
   * oder von der Planungs-Karte auf Start — dann führt Zurück dorthin zurück
   * (`zurueckInDerPlanung`) —, aus der Ansicht („Planen" neben dem Titel) —
   * dann führt auch die Zurück-Taste in die Ansicht —, oder von außen (`null`:
   * Mitteilung, Push). In beiden letzten Fällen beendet „Fertig" das Planen und
   * führt in die Ansicht.
   */
  planenVon: 'ansicht' | 'planung' | 'wochen' | 'start' | null
  /**
   * Woher die Seite der Wochen kam: von Start („Alle Wochen") oder von der Wahl
   * auf „Planung" (`null`). Bleibt stehen, solange man von ihr aus eine Woche
   * plant — Zurück führt erst zu den Wochen und von dort dorthin, woher sie kamen.
   */
  wochenVon: 'start' | null
  toast: Toast | null
  /**
   * Es wurde sich gerade angemeldet und die Begrüßung steht noch aus.
   *
   * Der Name steht beim Anmelden noch nicht fest — er kommt erst mit den
   * Personendaten. Deshalb wird hier nur vorgemerkt und erst begrüßt, wenn
   * feststeht, wen man vor sich hat (siehe AppShell).
   */
  welcomePending: boolean
  /**
   * Abgemeldet, weil das Konto keiner Versammlung mehr angehört (21.10.2026):
   * Ohne Versammlung ist die App nicht zu nutzen. Die Anmeldung sagt es, bis
   * sich jemand anmeldet. Bis dahin stand die Seite „Keine Versammlung" da, mit
   * dem Namen der alten Versammlung im Kopf, wenn schon Daten geladen waren.
   */
  keineVersammlung: boolean
}

export type LacDir = -1 | 1
export type ReminderKey = 'first' | 'last'

/**
 * **Die Grenzen der beiden Erinnerungen** in Tagen vor der Aufgabe: die erste
 * 1–21, die letzte 0–7 (0 = am Tag selbst).
 *
 * Dieselben Zahlen prüft die Datenbank (`reminder_first`, `reminder_last` in
 * `supabase/schema.sql`). Hier stehen sie einmal für beide Seiten der App: Der
 * Reducer klemmt an ihnen, und − und + sperren an ihnen
 * (`ErinnerungenInhalt`). Als Abschrift in der Oberfläche liefen sie
 * irgendwann auseinander — dann bliebe ein Knopf bedienbar, dessen Wert der
 * Reducer stillschweigend zurückholt.
 */
export const ERINNERUNG_GRENZEN: Readonly<Record<ReminderKey, { min: number; max: number }>> = {
  first: { min: 1, max: 21 },
  last: { min: 0, max: 7 },
}

export type AppAction =
  // `welcome`: nur beim tatsächlichen Anmelden. Eine wiederhergestellte
  // Sitzung beim App-Start meldet ebenfalls „login", soll aber nicht begrüßen.
  | { type: 'login'; welcome?: boolean }
  // Die Prüfung beim Start ist durch, angemeldet oder nicht (`sitzungPruefen`).
  | { type: 'sitzungGeprueft' }
  | { type: 'welcomeShown' }
  // `keineVersammlung`: Das Laden fand keine Mitgliedschaft mehr (`hydrate.ts`).
  | { type: 'logout'; keineVersammlung?: true }
  /**
   * `woche`: eine bestimmte Woche und Ansicht öffnen statt der nächsten
   * Zusammenkunft — vom Start-Bildschirm aus die Woche, in der etwas zu tun ist.
   * Über dieselbe Aktion, damit die Rechteprüfung eine Stelle bleibt.
   *
   * `thema`: ein Thema des Menüs öffnen (T120) — der Reducer wählt dazu den
   * Reiter. Ohne `thema` bleibt der Reiter, wie er ist.
   *
   * `von`: woher das Planen kommt (T144, `planenVon`); ohne gilt es als von außen.
   */
  | {
      type: 'navigate'
      screen: Screen
      woche?: { wi: number; tab: MeetingTab }
      abschnitt?: Abschnitt
      thema?: Thema
      von?: AppState['planenVon']
    }
  // Im Predigtdienst zwischen Treffpunkten, Gruppenbesuchen und Grundplan wechseln (T120).
  | { type: 'setFsBereich'; bereich: FsBereich }
  /*
   * Gruppenbesuche des Dienstaufsehers (T120, Phase 2). Jede dieser Aktionen
   * trägt den Besucher in die Treffpunkte der Gruppe ein oder aus, soweit die
   * Woche geladen ist (`data/gruppenbesuche.ts`) — Zusage, Erinnerung und
   * Entzug laufen dann über den Treffpunkt. Angelegt wird jeder Besuch von
   * Hand (13.10.2026: „es soll keinen automatismus geben"); vorgeschlagen wird
   * nur (`besuchVorschlag`).
   */
  | { type: 'besuchHinzufuegen'; woche: string; grp: string; pid: string }
  | { type: 'besuchEntfernen'; id: string }
  // Einen Besuch in eine andere Woche oder zu einer anderen Gruppe verlegen.
  | { type: 'besuchAendern'; id: string; patch: Partial<Pick<Gruppenbesuch, 'woche' | 'grp'>> }
  // Ein anderer Besucher für diesen einen Besuch.
  | { type: 'besuchBesucher'; id: string; pid: string }
  // Der Besucher übernimmt die Treffpunkte der Gruppe, auch wenn dort schon
  // jemand eingeteilt ist — der erfährt es dann wie bei jeder Umteilung.
  | { type: 'besuchUebernehmen'; id: string }
  // Den Vortragsplan aus dem Planungsprogramm übernehmen (T122): in die
  // angelegten Wochen, für die übrigen als Vormerkung. Der Reducer rechnet die
  // Vorschau mit dem dann gültigen Stand neu (`data/vortragsplan.ts`).
  | { type: 'vortragsplanUebernehmen'; plan: Vortragsplan }
  /**
   * Die Anwesenden einer Zusammenkunft eintragen oder berichtigen (T152). Wer
   * es darf, entscheidet die Datenbank (`darf_anwesenheit`); der Bildschirm
   * bietet es nur an, wo es gilt (`darfAnwesenheit`).
   */
  | { type: 'anwesenheitSetzen'; woche: string; tab: MeetingKey; saal: number | null; video: number | null }
  /*
   * Trolleys (T121, Phase 7). Die Trolleys pflegt der Admin; den neuen legt
   * der Bildschirm mit seiner Kennung an, damit er ihn gleich öffnen kann.
   * Entfernt wird erst, nachdem die Function `trolley` ihn samt Terminen
   * gelöscht und den Eingetragenen Bescheid gesagt hat.
   */
  | { type: 'trolleyAnlegen'; trolley: Trolley }
  | { type: 'trolleyAendern'; id: string; patch: Partial<Omit<Trolley, 'id'>> }
  | { type: 'trolleyEntfernt'; id: string }
  // Was die Function `trolley` über einen Termin zurückgibt — wie er jetzt
  // dasteht, oder `null`: Er ist weg. Ein Toast sagt, was geschehen ist.
  | { type: 'trolleyTermin'; id: string; termin: TrolleyTermin | null; toast?: 'eingetragen' | 'dazu' | 'ausgetragen' }
  /*
   * Weitere Pläne (T120, Phase 5) — nur Planer. Die Kennung eines neuen Plans
   * vergibt der Bildschirm, damit er ihn gleich öffnen kann.
   */
  | { type: 'wpPlanAnlegen'; plan: WeitererPlan }
  // Name, Zeitraum, Entwurf/veröffentlicht. Einträge außerhalb des Zeitraums gehen mit.
  | { type: 'wpPlanAendern'; id: string; patch: Partial<Pick<WeitererPlan, 'name' | 'von' | 'bis' | 'entwurf' | 'takt'>> }
  | { type: 'wpPlanLoeschen'; id: string }
  // Die Wochen des Zeitraums reihum an die Gruppen, ab dieser.
  | { type: 'wpGruppenVerteilen'; planId: string; abGruppe: string }
  // Eine Woche mit einer Gruppe oder Person belegen oder auslassen — null räumt
  // den Platz (und holt eine ausgelassene zurück).
  | { type: 'wpEintragSetzen'; planId: string; datum: string; belegung: Belegung }
  /** Jemandem ohne Konto selbst Bescheid gesagt — oder doch nicht (Zusagen der Woche, Phase 5g). */
  | { type: 'persoenlichBescheid'; key: string; name: string; ja: boolean }
  /** Jemandem ohne Konto die Nachricht mit diesen Aufgaben geteilt oder kopiert (T241). */
  | { type: 'nachrichtGeschickt'; keys: readonly string[]; name: string }
  // Der Screen ist beim vorgemerkten Bereich angekommen (siehe `sprungZiel`).
  | { type: 'sprungZielErreicht' }
  | { type: 'prevWeek' }
  | { type: 'nextWeek' }
  | { type: 'setTab'; tab: MeetingTab }
  | { type: 'setTheme'; theme: Theme }
  /** Die App mit den Rechten einer anderen Stufe ansehen — nur ein echter Admin. */
  | { type: 'setAnsicht'; ansicht: Ansicht | null }
  | { type: 'setFontScale'; scale: FontScale }
  | { type: 'togglePartner'; si: number; ii: number } // Gesprächspartner-Slot an/aus
  | { type: 'setFamily'; id: string; memberId: string; add: boolean } // Familienangehörige
  /**
   * Nur die Liste der Mitteilungen ersetzen — das leichte Nachladen beim
   * Öffnen ihrer Seite (`loadNotifications`). Ein voller `hydrate` wirft den
   * ganzen Bestand um; hier ändert sich nichts als die Liste selbst.
   */
  | { type: 'setNotifs'; notifs: Notification[] }
  | { type: 'markAllRead' }
  // „Alle löschen" (T140): die eigenen Mitteilungen, nach zwei Tipps.
  | { type: 'clearNotifs' }
  // Eine Mitteilung ist gelesen, weil sie angetippt oder beantwortet wurde.
  | { type: 'mitteilungGelesen'; id: string }
  | { type: 'openSlot'; sel: SlotSelection }
  | { type: 'closeSlot' }
  | { type: 'addAbsence'; absence: Absence }
  | { type: 'removeAbsence'; id: string }
  | { type: 'selectPerson'; id: string | null }
  | { type: 'addPerson'; person: Person } // öffnet direkt das Detail
  | { type: 'updatePerson'; id: string; patch: Partial<Person> } // speichert automatisch (debounced)
  // Die Planer-Notiz einer Person setzen; leer entfernt sie.
  | { type: 'planerNotizSetzen'; personId: string; notiz: string }
  // Wann „Automatisch" eine Person einteilen darf; eine leere Regel hebt sie auf.
  | { type: 'wannRegelSetzen'; personId: string; regel: WannRegel }
  // Zwei Personen nie zusammen einteilen (`an`) oder die Trennung aufheben.
  | { type: 'nichtZusammen'; personId: string; mit: string; an: boolean }
  /**
   * Löst Gruppen-, Konto- und Code-Referenzen. `freigeben`: diese künftigen
   * Plätze der Person werden offen (T182) — sonst bleibt ihr Name dort stehen.
   */
  | { type: 'removePerson'; id: string; freigeben?: readonly string[] }
  /**
   * Künftige Plätze einer Person freigeben (T181, T182) — nur die, an denen sie
   * noch steht (`plaetzeFreigeben`).
   */
  | { type: 'plaetzeFreigeben'; personId: string; keys: readonly string[] }
  | { type: 'changeServiceCount'; key: string; delta: 1 | -1 }
  // Ein Dienst behält seinen Schlüssel (`Service.key`) — an ihm hängen die Plätze
  // der Wochen, die Freigaben und das Recht, Anwesende einzutragen. Der Name
  // ist nur, wie man ihn liest.
  | { type: 'renameService'; key: string; name: string }
  | { type: 'removeService'; key: string }
  | { type: 'addService'; service: Service }
  // Predigtdienstgruppen (nur Planer)
  | { type: 'addGroup'; group: Group }
  | { type: 'removeGroup'; id: string }
  | { type: 'updateGroup'; id: string; patch: Partial<Omit<Group, 'id'>> }
  | { type: 'updateCongregation'; patch: Partial<Congregation> } // speichert automatisch (debounced)
  // Mitglieder & Anmelde-Links (nur Admins)
  | { type: 'updateMember'; userId: string; patch: Partial<Pick<Member, 'personId' | 'admin' | 'zuteiler'>> }
  | { type: 'removeMember'; userId: string }
  // Die Function `send-invite` hat Links ausgestellt — geschrieben hat sie selbst.
  | { type: 'linksAusgestellt'; links: AnmeldeLink[] }
  | { type: 'startImport' }
  | { type: 'addImportedWeek'; week: Week } // die von jw.org geholte Woche
  // Nachgeladene Sprachvarianten — die Woche über ihre Kennung (T66), nicht über
  // den Index: Der Abruf dauert, und ein Nachladen dazwischen kann das
  // Ladefenster verschieben. `befunde`: wie sich die neuen Sprachen gliedern,
  // wenn anders als die deutsche Fassung (T163).
  | { type: 'mergeWeekAlt'; start: string; alt: Record<string, WeekVariant>; befunde?: Befund[] }
  | { type: 'stopImport' } // Import abgebrochen/fehlgeschlagen
  // Die geratenen Stellen der Woche sind geprüft: Kasten und Marken im Plan gehen (T163).
  | { type: 'heftBefundeGeprueft'; start: string }
  | { type: 'assign'; name: string; pid?: string; rolle?: string; herkunft?: string; extern?: boolean; weiter?: boolean } // auf state.slotSel; "" = entfernen; pid = Person-Id (fehlt bei Gastredner); rolle nur Gastredner-Slots; extern = Freitext-Leiter eines Treffpunkts (Kreisaufseher); weiter = danach der nächste offene Platz (Spalte am Desktop, T190)
  // Aktuelle Woche; Bereich (Default: alles) und Umfang: die gezeigte
  // Zusammenkunft oder beide (T121, „Ganze Woche").
  | { type: 'autoAssign'; scope?: AssignScope; umfang?: Umfang }
  // „Rückgängig" in der Meldung nach „Automatisch" (Zusammenkünfte wie
  // Treffpunkte): die eben besetzten Plätze wieder offen, wo noch dieselbe
  // Zuteilung steht.
  | { type: 'autoZurueck'; gesetzt: readonly AutoGesetzt[] }
  // Das Blatt nach „Automatisch" (offene Plätze, Planer-Notizen) schließen.
  | { type: 'autoErgebnisWeg' }
  // Treffpunkte (Wochen-Bearbeitung im Planen-Tab)
  | { type: 'fsAutoAssign'; onlyGroup: string | null } // Treffpunkt-Leiter der aktuellen Woche automatisch besetzen
  | { type: 'fsInstUpdate'; wi: number; id: string; patch: Partial<Pick<FsInstance, 'time' | 'place'>> }
  | { type: 'fsInstRemove'; wi: number; id: string }
  | { type: 'fsInstZurueck'; woche: string; inst: FsInstance } // „Rückgängig" nach dem Entfernen
  | { type: 'fsInstAdd'; inst: FsInstance }
  // Treffpunkte-Grundplan (Predigtdienst › Planen › Grundplan). Eine neue Regel
  // bringt alles mit, was ihr Blatt gefragt hat (`neueRegel`).
  | { type: 'fsRuleAdd'; rule: Omit<FsRule, 'id'> }
  | { type: 'fsRuleUpdate'; id: string; patch: Partial<Pick<FsRule, 'wd' | 'monthly' | 'time' | 'place' | 'skipCong'>> }
  | { type: 'fsRuleRemove'; id: string }
  // Bestätigungs-Flow
  | { type: 'confirmTask'; id: string }
  | { type: 'confirmAll' } // alle offenen eigenen Zuteilungen auf einmal (T121)
  // Die eben gegebene Zusage zurücknehmen — „Rückgängig" in der Meldung nach
  // dem Bestätigen. Die Aufgaben stehen danach wieder offen da.
  | { type: 'zusageZurueck'; ids: string[] }
  /**
   * Absagen — eine Aufgabe (Absage-Blatt) oder alle in einer Abwesenheit
   * (T181): Wer plant, bekommt je Empfänger einen Push für alle (`absageMelden`).
   * `nachricht`: freiwillig, für den Planer — steht in seiner Mitteilung (T121).
   */
  | { type: 'declineTask'; ids: readonly string[]; nachricht?: string }
  | { type: 'openAbsage'; id: string } // Absage-Blatt öffnen
  | { type: 'closeAbsage' }
  // Tauschen (T153): Was die Function `tauschen` geschrieben hat, legt der
  // Bildschirm nach ihrer Antwort hierher — geschrieben wird hier nichts.
  | { type: 'openTausch'; id: string } // Tausch-Blatt öffnen
  | { type: 'closeTausch' }
  // Übernehmen erst im Blatt (T185): Der Tipp auf „Übernehmen" legt vor, was man
  // zusagt; erst der Knopf darin trägt ein (`takeSubstitute`, `platzUebernehmen`).
  | { type: 'openUebernehmen'; auswahl: UebernehmenAuswahl }
  | { type: 'closeUebernehmen' }
  // Ein Schreibvorgang schlug fehl (T187): Banner mit „Neu laden" statt Toast.
  | { type: 'speicherFehler' }
  | { type: 'speicherFehlerWeg' }
  | { type: 'bescheidSagen'; namen: readonly string[] }
  | { type: 'bescheidSagenWeg' }
  | { type: 'tauschAngefragt'; anfrage: TauschAnfrage }
  | { type: 'tauschWeg'; id: string } // zurückgezogen, abgelehnt oder nicht mehr gültig
  /**
   * Getauscht — angenommen oder, mit jemandem ohne Konto, gleich (`direkt`).
   * `ohneKonto`: Der andere (`an`) hat kein Konto und also nicht zugesagt.
   */
  | { type: 'getauscht'; tausch: Tausch; ohneKonto?: boolean }
  | { type: 'openMyTask'; id: string } // eigenes Aufgaben-Aktions-Sheet öffnen
  | { type: 'closeMyTask' }
  | { type: 'takeSubstitute'; key: string } // Hilfsdienst-Ersatz übernehmen
  | { type: 'gesuchAblehnen'; key: string } // „Nein, danke": das Blatt beim Öffnen fragt nicht mehr
  | { type: 'platzUebernehmen'; key: string } // einen offenen Platz selbst übernehmen (4.10.2026)
  | { type: 'openS89'; payload: S89Payload }
  | { type: 'closeS89' }
  // LAC-Bearbeitung (Planen, aktuelle Woche + Tab)
  | { type: 'lacMinuten'; si: number; ii: number; mins: number }
  | { type: 'lacRemove'; si: number; ii: number }
  | { type: 'lacMove'; si: number; ii: number; dir: LacDir }
  | { type: 'lacTitel'; si: number; ii: number; title: string }
  | { type: 'lacAdd'; si: number; title: string }
  // Sonderwoche (T30): Verlegung, Ausfall, Grund — je Zusammenkunft der
  // aktuellen Woche. `patch` überschreibt nur die genannten Felder; ein Feld
  // auf `undefined` nimmt die Abweichung dort zurück.
  | { type: 'setAbweichung'; tab: MeetingKey; patch: Partial<Abweichung> }
  // Anlass der Woche (T64): Kreisaufseher, Gedächtnismahl oder Kongress —
  // `null` hebt ihn auf. Setzt zugleich die Wirkungen (Umbau bzw. Ausfall).
  | { type: 'setAnlass'; art: AnlassArt | null }
  // Termin des Anlasses; `von` belegt `bis` mit vor, solange dort nichts steht.
  | { type: 'setAnlassTermin'; patch: Partial<Anlass> }
  // Ein Termin der Versammlung im Voraus (T242): `woche` ist ihr Montag. Gibt es
  // sie schon, wird er gleich ihr Anlass, sonst steht er vorgemerkt.
  | { type: 'anlassVormerken'; woche: string; anlass: Anlass }
  | { type: 'anlassVormerkungWeg'; id: string }
  // Thema eines Vortragspunkts (Dienstvortrag, Schlussvortrag)
  | { type: 'setPartThema'; tab: MeetingKey; si: number; ii: number; begriff: string; thema: string }
  // Öffentlicher Vortrag / Wochenende (Planen, aktuelle Woche)
  | { type: 'talkEdit'; si: number; ii: number; title: string } // Vortragsthema (Freitext)
  // Weitere Termine der Woche (T63) — reine Ankündigung, kein Bearbeiter.
  | { type: 'terminAdd' }
  | { type: 'terminUpdate'; id: string; patch: Partial<Omit<Termin, 'id'>> }
  | { type: 'terminRemove'; id: string }
  | { type: 'openingSong'; song: string } // Anfangslied-Nummer ("" = entfernen)
  | { type: 'closingSong'; song: string } // Schlusslied-Nummer ("" = entfernen)
  // Der Abend des Gedächtnismahls (T243): wie viele Plätze ein Dienst oder die
  // Symbole haben, und welche Dienste es an diesem Abend gibt.
  | { type: 'mahlPlaetze'; iid: string; anzahl: number }
  | { type: 'mahlDienstHinzu'; titel: string }
  | { type: 'mahlDienstWeg'; iid: string }
  // Erinnerungen
  | { type: 'changeReminder'; key: ReminderKey; delta: 1 | -1 }
  // Einen Wert unmittelbar setzen (die Wahl „Am Tag" / „1 Tag vorher") —
  // geklemmt an denselben Grenzen wie `changeReminder`.
  | { type: 'setReminder'; key: ReminderKey; value: number }
  | { type: 'toggleReminderRepeat' }
  // Sprache
  | { type: 'setLang'; lang: Lang }
  | { type: 'openLangSheet'; mode?: 'cong' | 'alt' }
  | { type: 'closeLangSheet' }
  | { type: 'openServiceSheet'; key: string }
  | { type: 'closeServiceSheet' }
  /**
   * Das Blatt beim Öffnen weglegen. Gibt es **nur** Ersatzgesuche, ist nichts
   * zu tun — einspringen kann man, muss man aber nicht. Solange eine
   * Bestätigung offen ist, bleibt es stehen (dann gibt es kein ✕).
   */
  | { type: 'closeConfirm' }
  | { type: 'setLangSearch'; text: string }
  | { type: 'setAuxClass'; on: boolean }
  | { type: 'setCongLang'; code: string }
  | { type: 'addProgLang'; code: string }
  | { type: 'removeProgLang'; code: string }
  // Persistenz / Hydration
  // staleAt: gesetzt, wenn die Payload aus der Offline-Momentaufnahme kommt
  /**
   * `nachgeladen`: ein Laden mitten in der Sitzung (nach „Plan senden", einem
   * Push-Klick, einem Konflikt). Es legt das Blatt beim Öffnen nicht erneut
   * vor — das tut nur das Öffnen der App (16.10.2026).
   *
   * `langsam` (nur mit `staleAt`): Der letzte Stand steht, während die Daten
   * noch kommen — siehe `staleLangsam`.
   */
  | { type: 'hydrate'; payload: HydratePayload; staleAt?: number; nachgeladen?: true; langsam?: true }
  /**
   * Ein stilles Nachladen ging nicht durch: Der Bestand bleibt stehen, ein
   * Hinweis sagt es (16.10.2026). Stand der letzte Stand als „langsam" da,
   * heißt er jetzt wieder „Offline" — es kommt nichts mehr.
   */
  | { type: 'nachladenGescheitert' }
  /** Ein neuer Kalendertag — Vergangenes fällt aus „Meine Aufgaben" (16.10.2026). */
  | { type: 'neuerTag' }
  | { type: 'setDataStatus'; status: DataStatus; userId?: string } // userId: für Retry/Code-Einlösen ohne Hydration
  | { type: 'showToast'; text: string }
  | { type: 'hideToast' }

/**
 * **Aktionen, nach denen niemandem ein Platz „entzogen" ist**, obwohl Plätze den
 * Inhaber wechseln. Der Reducer räumt sonst Zusage und Tagebuch-Eintrag ab
 * (`ohneEntzogene`), und `persist.ts` schickt „Zuteilung zurückgezogen" — beide
 * fragen hier, damit sie es nicht für verschiedene Aktionen tun.
 *
 * - `hydrate` ersetzt den ganzen Bestand; ein Neuladen nach einem Konflikt
 *   brächte sonst Wochen voller vermeintlicher Entzüge hervor.
 * - `getauscht` (T153): Beide haben ihren Platz selbst gegen den des anderen
 *   getauscht, beide haben zugesagt, und Bescheid gab die Function `tauschen`.
 *   Ohne die Ausnahme verlor, wer eben getauscht hatte, die neue Zusage wieder,
 *   und beide bekamen „Zuteilung zurückgezogen".
 * - `removePerson`: Wer entfernt wird, gehört nicht mehr zur Versammlung, und
 *   sein Konto geht mit (`kontoGehtMit`). Gibt der Admin dabei seine künftigen
 *   Plätze frei (T182), bekäme er sonst noch „Zuteilung zurückgezogen" für
 *   jeden — als letzte Nachricht vor dem Ende seines Kontos. Die Zusagen
 *   dieser Plätze räumt die Aktion selbst ab.
 */
export const OHNE_ENTZUG: ReadonlySet<AppAction['type']> = new Set([
  'hydrate',
  'getauscht',
  'removePerson',
  // Übernehmen erledigt der Server; wer übernimmt, darf keinen Entzug melden.
  'takeSubstitute',
  'platzUebernehmen',
])

export interface AppContextValue {
  state: AppState
  dispatch: Dispatch<AppAction>
}

/**
 * Zustand und Versand liegen in **getrennten** Kontexten (T41).
 *
 * Vorher trugen sie ein gemeinsames Objekt. Das hatte eine unangenehme Folge:
 * `dispatch` ist über die ganze Sitzung dieselbe Funktion, das umgebende Objekt
 * aber nicht — jede Zustandsänderung erzeugte ein neues und rief damit auch die
 * Bausteine auf den Plan, die gar nichts lesen, sondern nur auslösen.
 *
 * Getrennt bleibt der Versand-Kontext unverändert, solange die App läuft. Wer
 * `useAppDispatch()` nimmt, rendert von einer Zustandsänderung nicht mehr neu.
 *
 * `useApp()` gibt es weiter und liefert beides — es baut das Paar nur wieder
 * zusammen. Wer den ganzen Zustand liest, rendert dabei bei jeder Änderung neu;
 * daran ändert eine Kontext-Trennung nichts (React verteilt Kontexte ganz oder
 * gar nicht). Dafür gibt es `useAppSelector`, siehe unten.
 */
export const AppStateContext = createContext<AppState | null>(null)
export const AppDispatchContext = createContext<Dispatch<AppAction> | null>(null)

/**
 * Der Zustand als **abonnierbarer Speicher** — die Grundlage der Selektoren.
 *
 * React verteilt einen Kontext ganz oder gar nicht: wer ihn liest, rendert bei
 * jeder Änderung neu, auch wenn ihn nur ein einziges Feld angeht. Das trifft
 * hier besonders `useT()`, an dem 44 Bausteine hängen, obwohl es nur `lang` und
 * `congLang` liest.
 *
 * Ein Speicher außerhalb von React löst das: `holen()` liefert den aktuellen
 * Zustand aus einer Referenz, `abonnieren()` meldet jede Änderung. Darauf setzt
 * `useSyncExternalStore` auf und weckt einen Baustein nur, wenn sich **sein**
 * Ausschnitt geändert hat.
 *
 * Der Zustands-Kontext bleibt daneben bestehen: er ist der einfache Weg für
 * alles, was ohnehin breit liest, und `useAppState()` funktioniert unverändert
 * weiter. Beide werden im selben Commit aktualisiert, sie können also nicht
 * auseinanderlaufen.
 */
export interface AppStore {
  holen: () => AppState
  abonnieren: (melden: () => void) => () => void
}

export const AppStoreContext = createContext<AppStore | null>(null)

/** Nur der Zustand. */
export function useAppState(): AppState {
  const state = useContext(AppStateContext)
  if (!state) throw new Error('useApp() außerhalb von <AppProvider> aufgerufen')
  return state
}

/**
 * Nur der Versand — für Bausteine, die auslösen ohne zu lesen. Sie rendern
 * dadurch bei Zustandsänderungen nicht mit.
 */
export function useAppDispatch(): Dispatch<AppAction> {
  const dispatch = useContext(AppDispatchContext)
  if (!dispatch) throw new Error('useApp() außerhalb von <AppProvider> aufgerufen')
  return dispatch
}

export function useApp(): AppContextValue {
  return { state: useAppState(), dispatch: useAppDispatch() }
}

/**
 * Ein Ausschnitt des Zustands — der Baustein rendert nur neu, wenn **dieser**
 * sich ändert.
 *
 * ```ts
 * const week = useAppSelector((s) => s.week)              // Zahl: einfach so
 * const { lang, congLang } = useAppSelector(
 *   (s) => ({ lang: s.lang, congLang: s.congLang }),
 *   flachGleich,                                          // Objekt: mit Vergleich!
 * )
 * ```
 *
 * **Die eine Falle:** ein Selektor, der bei jedem Aufruf ein *neues* Objekt
 * baut, sieht für React immer geändert aus — ohne passenden Vergleich läuft das
 * in eine Endlosschleife („The result of getSnapshot should be cached"). Für
 * gebündelte Felder deshalb `flachGleich` mitgeben; für einzelne Felder ist die
 * Vorgabe `Object.is` genau richtig. Der Test dazu steht in `context.test.tsx`.
 */
export function useAppSelector<T>(
  waehle: (zustand: AppState) => T,
  gleich: (a: T, b: T) => boolean = Object.is,
): T {
  const store = useContext(AppStoreContext)
  // Beide Funktionen werden am Aufrufort fast immer inline geschrieben und sind
  // damit bei jedem Render neue Objekte. Als Abhängigkeit geführt, würde der
  // Baustein bei jedem Render neu abonnieren — deshalb liegen sie in
  // Referenzen, die still nachgezogen werden.
  const waehleRef = useRef(waehle)
  const gleichRef = useRef(gleich)
  waehleRef.current = waehle
  gleichRef.current = gleich
  // Der zuletzt gelieferte Ausschnitt. `useSyncExternalStore` vergleicht das
  // Ergebnis von `holen` mit `Object.is`; ohne diesen Zwischenspeicher gäbe ein
  // Objekt-Selektor bei jedem Aufruf etwas Neues zurück. Solange `gleich` den
  // Ausschnitt für unverändert hält, kommt derselbe Wert zurück.
  const zwischen = useRef<{ wert: T } | null>(null)
  const holen = useCallback((): T => {
    if (!store) throw new Error('useAppSelector() außerhalb von <AppProvider> aufgerufen')
    const neu = waehleRef.current(store.holen())
    const alt = zwischen.current
    if (alt && gleichRef.current(alt.wert, neu)) return alt.wert
    zwischen.current = { wert: neu }
    return neu
  }, [store])
  const abonnieren = useCallback(
    (melden: () => void) => (store ? store.abonnieren(melden) : () => {}),
    [store],
  )
  return useSyncExternalStore(abonnieren, holen, holen)
}

/**
 * Flacher Vergleich für Selektoren, die mehrere Felder bündeln: gleich, wenn
 * jedes Feld gleich ist. Ohne ihn hielte React jedes frisch gebaute Objekt für
 * eine Änderung — siehe `useAppSelector`.
 */
export function flachGleich<T extends Record<string, unknown>>(a: T, b: T): boolean {
  const schluessel = Object.keys(a)
  if (schluessel.length !== Object.keys(b).length) return false
  return schluessel.every((k) => Object.is(a[k], b[k]))
}

/**
 * Ein Speicher über einen von außen gegebenen Zustand.
 *
 * Wer einen Teilbaum mit einem **abgewandelten** Zustand rendert — die
 * Wochen-Vorschau in `WeekStrip` zeigt die Nachbarwoche, Tests bauen eine
 * Bühne —, muss auch den Speicher überschreiben. Sonst läse derselbe Baustein
 * teils den abgewandelten Zustand (aus dem Kontext) und teils den echten (aus
 * dem Speicher): zwei Wochen gleichzeitig in einer Ansicht.
 *
 * Der Zustand darf sich ändern; nach jedem Render werden die Abonnenten
 * geweckt. Ein Speicher, der davon schweigt, ließe die Selektoren auf dem
 * ersten Stand stehen.
 */
export function useStaticStore(zustand: AppState): AppStore {
  const zustandRef = useRef(zustand)
  zustandRef.current = zustand
  const abonnentenRef = useRef<Set<() => void> | null>(null)
  abonnentenRef.current ??= new Set()
  const abonnenten = abonnentenRef.current
  useEffect(() => {
    for (const melden of abonnenten) melden()
  })
  return useMemo(
    () => ({
      holen: () => zustandRef.current,
      abonnieren: (melden) => {
        abonnenten.add(melden)
        return () => void abonnenten.delete(melden)
      },
    }),
    [abonnenten],
  )
}
