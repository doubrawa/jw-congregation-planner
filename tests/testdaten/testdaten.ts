/**
 * **Erfundene Daten — für die Tests und die Entwicklerseite, nie für die App.**
 *
 * Ursprünglich aus dem Prototyp portiert (docs/design-handoff/design/
 * Prototyp 2a v3.dc.html). Namen und Wochen sind Platzhalter, das Modell und
 * die Regeln darunter sind verbindlich.
 *
 * Bis zum 2.10.2026 lag die Datei unter `src/data/` und startete im Dev-Build
 * den Demo-Modus der App. Hinter `import.meta.env.DEV` sollte sie aus dem
 * ausgelieferten Bündel fallen — tat sie aber nicht: Was beim Laden des Moduls
 * rechnet (`CORE_PERSONS.map(…)`, `buildExtraPersons()`), darf der Bündler
 * nicht wegwerfen. Die erfundene Personenliste stand mit Adressen und Nummern
 * auf versammlung.app. Jetzt liegt sie außerhalb von `src/`, und zwei
 * Prüfungen halten sie draußen: `tests/testdaten-grenze.test.ts` am
 * Quelltext, die Bündelwache in `vite.config.ts` am gebauten Bündel.
 *
 * Wer etwas hinzufügt: Wochen bekommen einen Platzhalter aus
 * `TESTDATEN_KENNZEICHEN` — daran erkennt die Wache sie (siehe
 * `kennzeichen.ts`). Telefonnummern gibt es seit dem 25.10.2026 nicht mehr,
 * E-Mail-Adressen seit dem 31.10.2026.
 */

import type { Anwesenheit } from '../../src/data/anwesenheit'
import type { TauschAnfrage } from '../../src/data/tausch'
import type { VorgemerkterAnlass } from '../../src/data/vorgemerkte-anlaesse'
import { buildFsWeeks } from '../../src/data/fs'
import { normalizeChairKeys, ROLE_GUEST_SPEAKER, serviceQualKey } from '../../src/data/helpers'
import { montagNach } from '../../src/data/meeting-dates'
import { STANDARD_ZEITEN } from '../../src/data/vorgaben'
import { ersteZahl } from '../../src/data/ziffern'
import type {
  Absence,
  Einschraenkungen,
  FsInstance,
  FsRule,
  Congregation,
  Group,
  Gruppenbesuch,
  HelperSlot,
  Meeting,
  MyTask,
  Notification,
  PartItem,
  Person,
  PlanerNotizen,
  QualificationKey,
  Reminders,
  Role,
  Section,
  SectionColor,
  Service,
  SlotAssignment,
  SongItem,
  PlanEintrag,
  Trolley,
  TrolleyTermin,
  WeitererPlan,
  Week,
} from '../../src/data/types'

/*
 * Hier stand `CURRENT_PERSON_ID = 'p9'` als „angemeldete Demo-Person". Die
 * Entwicklerseite startet aber ohne Person (`state.personId` bleibt null); wer
 * eine bestimmte sehen will, nennt sie im Hash (`#me=<Person-Id>`, siehe
 * `demo-start.ts`). Die Konstante hatte keinen Aufrufer und behauptete eine
 * Vorbelegung, die es nicht gibt.
 */

/** Demo-Rechte: Der Bestand zeigt Simon als Admin (volle Navigation). */
export const DEMO_ADMIN = true

export const CONGREGATION: Congregation = {
  name: 'Musterstadt',
  hall: 'Hauptstraße 12',
  times: STANDARD_ZEITEN,
}

/* ---- Personen ---------------------------------------------------------- */

/**
 * Kurzschreibweise für ein Bereichsprofil der Testdaten. Ein paar Sammelwörter
 * stehen für mehrere Bereiche auf einmal — `lesen` für Bibellesung und Leser,
 * `vorsitz` für beide Zusammenkünfte, `ordner` für alle drei Ordner-Dienste.
 * Sie sind **Abkürzung, nicht Altbestand**: Was herauskommt, sind die
 * Bereichs-Schlüssel, die die App auch sonst kennt.
 */
const q = (
  on: ReadonlyArray<QualificationKey | 'vorsitz' | 'lesen' | 'mikrofon' | 'ton' | 'ordner' | 'zoomordner'>,
): Person['priv'] => {
  const has = (key: string) => (on as readonly string[]).includes(key)
  const ordner = has('ordner')
  const vorsitz = has('vorsitz')
  return {
    vorsitzMid: vorsitz,
    vorsitzWe: vorsitz,
    vortrag: has('vortrag'),
    besprechung: has('besprechung'),
    gebet: has('gebet'),
    bibellesung: has('bibellesung') || has('lesen'),
    leser: has('leser') || has('lesen'),
    schulung: has('schulung'),
    schulungPartner: has('schulungPartner'),
    schulungVortrag: has('schulungVortrag'),
    studium: has('studium'),
    treffpunkt: has('treffpunkt'),
    [serviceQualKey('ton')]: has('ton'),
    [serviceQualKey('mik')]: has('mikrofon'),
    [serviceQualKey('zoom')]: has('zoomordner'),
    [serviceQualKey('eingang')]: ordner,
    [serviceQualKey('saal')]: ordner,
    [serviceQualKey('rund')]: ordner,
  }
}

/* ---- Größere Demo-Versammlung (~100 Personen) ---------------------------
 * Zusätzliche Personen mit eindeutigen Anzeigenamen — die Nachnamen kollidieren
 * weder mit den 16 Stammpersonen noch mit externen Namen in den Wochen. So lässt
 * sich die Auto-Zuteilung realistisch mit vielen Kandidaten testen/vorführen.
 */

const XFN_M = ['Andreas', 'Bernd', 'Christian', 'Daniel', 'Erik', 'Frank', 'Gerd', 'Hans', 'Ingo', 'Jens', 'Karl', 'Lars', 'Martin', 'Norbert', 'Oliver', 'Peter', 'Rainer', 'Stefan', 'Uwe', 'Volker', 'Werner', 'Dieter', 'Ralf', 'Sven']
const XFN_F = ['Anna', 'Birgit', 'Claudia', 'Doris', 'Eva', 'Gisela', 'Heike', 'Inge', 'Julia', 'Karin', 'Laura', 'Maria', 'Nina', 'Petra', 'Rita', 'Sabine', 'Ursula', 'Vera', 'Anja', 'Beate', 'Carmen', 'Diana', 'Elke', 'Franziska']
const XLN = ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Becker', 'Schulz', 'Koch', 'Bauer', 'Richter', 'Wolf', 'Schäfer', 'Zimmermann', 'Braun', 'Krause', 'Hofmann', 'Werner', 'Schmitt', 'Lange', 'Schmitz', 'Meier', 'Walter', 'Weiß', 'Jung', 'Hahn', 'Vogt', 'Keller', 'Frank', 'Böhm', 'Schuster', 'Fuchs', 'Kaiser', 'Lehmann', 'Herrmann', 'König', 'Kraft', 'Beck', 'Lorenz', 'Baumann', 'Franke', 'Ludwig', 'Bergmann', 'Pohl', 'Horn', 'Busch', 'Sauer', 'Arnold', 'Thomas', 'Reuter', 'Sander', 'Voigt', 'Kühn', 'Pfeiffer', 'Engel', 'Berg', 'Riedel', 'Ziegler', 'Dietrich', 'Kolb', 'Huber', 'Kramer', 'Nagel', 'Graf', 'Seidel', 'Ackermann', 'Böttcher', 'Renner', 'Kuhn', 'Bock', 'Hein', 'Schwarz', 'Krebs', 'Franz', 'Beyer', 'Wolff', 'Jäger', 'Schreiber', 'Hansen', 'Marx', 'Ulrich', 'Vetter', 'Adler', 'Wenzel']

/** Qualifikationsprofil je Rotationsrest (gute Abdeckung aller Bereiche). */
function extraProfile(r: number): { role: Role; priv: Person['priv'] } {
  switch (r) {
    case 0:
      return { role: 'aeltester', priv: q(['vorsitz', 'vortrag', 'besprechung', 'gebet', 'studium', 'lesen', 'schulung', 'schulungVortrag']) }
    case 1:
      return { role: 'dienstamtgehilfe', priv: q(['vortrag', 'besprechung', 'gebet', 'lesen', 'schulung', 'schulungVortrag', 'mikrofon', 'ordner', 'zoomordner']) }
    case 2:
      return { role: 'dienstamtgehilfe', priv: q(['vortrag', 'besprechung', 'gebet', 'lesen', 'mikrofon', 'ton', 'ordner', 'zoomordner']) }
    case 3:
      // Nur-Verkündiger-Brüder, die (nur) als Gesprächspartner einspringen.
      return { role: 'verkuendiger', priv: q(['mikrofon', 'ton', 'ordner', 'zoomordner', 'schulungPartner']) }
    case 4:
      return { role: 'verkuendiger', priv: q(['mikrofon', 'ordner', 'lesen', 'schulung', 'schulungVortrag', 'zoomordner']) }
    default:
      return { role: 'verkuendiger', priv: q(['schulung']) } // Schwestern (Schulungsaufgaben)
  }
}

function buildExtraPersons(): Person[] {
  const out: Person[] = []
  for (let i = 0; i < XLN.length; i++) {
    const r = i % 7
    const female = r >= 5
    // Modulo bzw. Schleifengrenze halten die Indizes im Bereich; der
    // Index-Zugriff sieht das nicht (noUncheckedIndexedAccess).
    const fn = (female ? XFN_F[i % XFN_F.length] : XFN_M[i % XFN_M.length]) ?? ''
    const ln = XLN[i] ?? ''
    const { role, priv } = extraProfile(r)
    const person: Person = {
      id: `p${17 + i}`,
      fn,
      ln,
      role,
      priv,
    }
    if (female) person.female = true
    person.grp = `g${1 + (i % 4)}` // reihum auf die vier Gruppen verteilen
    out.push(person)
  }
  return out
}

/** Gruppen-Zuordnung der 16 Stammpersonen (Extras rotieren, s. buildExtraPersons). */
const CORE_GRP: Record<string, string> = {
  p1: 'g1', p6: 'g1', p9: 'g1', p15: 'g1',
  p2: 'g2', p7: 'g2', p10: 'g2', p16: 'g2',
  p3: 'g3', p8: 'g3', p11: 'g3', p12: 'g3',
  p4: 'g4', p5: 'g4', p13: 'g4', p14: 'g4',
}

const CORE_PERSONS: Person[] = [
  { id: 'p1', fn: 'Manfred', ln: 'Albrecht', role: 'aeltester', priv: { ...q(['treffpunkt', 'vorsitz', 'vortrag', 'besprechung', 'gebet', 'studium']), wtLeiter: true } },
  { id: 'p2', fn: 'Thomas', ln: 'Lindner', role: 'aeltester', priv: { ...q(['treffpunkt', 'vorsitz', 'vortrag', 'besprechung', 'gebet', 'studium']), wtVertreter: true } },
  { id: 'p3', fn: 'Friedrich', ln: 'Neumann', role: 'aeltester', priv: q(['treffpunkt', 'vorsitz', 'vortrag', 'besprechung', 'gebet', 'studium']) },
  { id: 'p4', fn: 'Helmut', ln: 'Vogel', role: 'aeltester', priv: q(['treffpunkt', 'vortrag', 'besprechung', 'gebet', 'studium']) },
  { id: 'p5', fn: 'Konrad', ln: 'Sommer', role: 'aeltester', priv: q(['treffpunkt', 'vortrag', 'besprechung', 'gebet']) },
  { id: 'p6', fn: 'Jonas', ln: 'Berger', role: 'dienstamtgehilfe', priv: q(['treffpunkt', 'vortrag', 'besprechung', 'gebet', 'lesen', 'schulung', 'schulungVortrag', 'mikrofon']) },
  { id: 'p7', fn: 'Paul', ln: 'Schröder', role: 'dienstamtgehilfe', priv: q(['treffpunkt', 'vortrag', 'besprechung', 'gebet', 'lesen', 'schulung', 'schulungVortrag', 'mikrofon', 'ordner']) },
  { id: 'p8', fn: 'Claus', ln: 'Maier', role: 'dienstamtgehilfe', priv: q(['treffpunkt', 'mikrofon', 'ton', 'ordner']) },
  { id: 'p9', fn: 'Simon', ln: 'Krüger', role: 'verkuendiger', priv: q(['treffpunkt', 'lesen', 'schulung', 'schulungVortrag', 'mikrofon', 'ton']) },
  { id: 'p10', fn: 'Niklas', ln: 'Feld', role: 'verkuendiger', priv: q(['lesen', 'schulung', 'schulungVortrag', 'mikrofon']) },
  { id: 'p11', fn: 'Jörg', ln: 'Roth', role: 'verkuendiger', priv: q(['lesen', 'mikrofon']) },
  { id: 'p12', fn: 'Bernd', ln: 'Klein', role: 'verkuendiger', priv: q(['gebet', 'mikrofon']) },
  { id: 'p13', fn: 'Georg', ln: 'Peters', role: 'verkuendiger', priv: q(['treffpunkt', 'gebet', 'ordner']) },
  { id: 'p14', fn: 'Ulrich', ln: 'Lang', role: 'verkuendiger', priv: q(['gebet', 'ordner']) },
  { id: 'p15', fn: 'Lena', ln: 'Hoffmann', role: 'verkuendiger', female: true, priv: q(['schulung']) },
  { id: 'p16', fn: 'Elke', ln: 'Brandt', role: 'verkuendiger', female: true, priv: q(['schulung']) },
  ...buildExtraPersons(),
]

// grp der Stammpersonen aus CORE_GRP setzen; Extras haben ihres schon.
export const DEMO_PERSONS: Person[] = CORE_PERSONS.map((p) =>
  p.grp === undefined ? { ...p, grp: CORE_GRP[p.id] ?? null } : p,
)

/* ---- Predigtdienstgruppen ---------------------------------------------- */
// Aufseher = Älteste p1–p4; Gehilfen = DAG/Verkündiger p6,p7,p8,p13.
export const DEMO_GROUPS: Group[] = [
  { id: 'g1', name: 'Gruppe 1', overseerId: 'p1', assistantId: 'p6' },
  { id: 'g2', name: 'Gruppe 2', overseerId: 'p2', assistantId: 'p7' },
  { id: 'g3', name: 'Gruppe 3', overseerId: 'p3', assistantId: 'p8' },
  { id: 'g4', name: 'Gruppe 4', overseerId: 'p4', assistantId: 'p13' },
]

/* ---- Zusammenkünfte für den Predigtdienst ("Treffpunkte") --------------- */

/**
 * Grundplan der Treffpunkte: Versammlungstreffpunkte (grp '') Mo 14:00 + Mi 9:30
 * wöchentlich + jeden 1. Samstag im Monat 9:30; je Gruppe ein Samstagstreffpunkt
 * (skipCong: entfällt, wenn am selben Tag ein Versammlungstreffpunkt liegt).
 */
export const DEMO_FS_RULES: FsRule[] = [
  { id: 'r1', grp: null, wd: 1, time: '14:00', place: 'Königreichssaal', monthly: 0, skipCong: false },
  { id: 'r2', grp: null, wd: 3, time: '09:30', place: 'Königreichssaal', monthly: 0, skipCong: false },
  { id: 'r3', grp: null, wd: 6, time: '09:30', place: 'Königreichssaal', monthly: 1, skipCong: false },
  { id: 'r4', grp: 'g1', wd: 6, time: '09:30', place: 'Bei Familie Albrecht', monthly: 0, skipCong: true },
  { id: 'r5', grp: 'g2', wd: 6, time: '09:15', place: 'Königreichssaal, Nebenraum', monthly: 0, skipCong: true },
  { id: 'r6', grp: 'g3', wd: 6, time: '10:00', place: 'Per Videokonferenz', monthly: 0, skipCong: true },
  { id: 'r7', grp: 'g4', wd: 6, time: '09:30', place: 'Bei Familie Vogel', monthly: 0, skipCong: true },
]

/** Vorbelegte Leiter (Instanz-Id → Anzeigename) über die vier Demo-Wochen. */
const DEMO_FS_SEED: Record<string, string> = {
  '0|r1': 'Thomas Lindner', '0|r2': 'Jonas Berger', '0|r4': 'Manfred Albrecht',
  '0|r5': 'Paul Schröder', '0|r6': 'Friedrich Neumann', '0|r7': 'Helmut Vogel',
  '1|r1': 'Manfred Albrecht', '1|r4': 'Jonas Berger', '1|r5': 'Paul Schröder', '1|r7': 'Georg Peters',
  '2|r2': 'Thomas Lindner', '2|r4': 'Manfred Albrecht', '2|r6': 'Claus Maier', '2|r7': 'Helmut Vogel',
  '3|r1': 'Jonas Berger', '3|r3': 'Simon Krüger',
}

/**
 * Baut die Treffpunkte der Demo-Wochen aus Grundplan + Seed-Leitern — je Woche
 * eine, unter dem Montag der Demo-Woche daneben.
 */
export function buildDemoFsWeeks(): FsInstance[][] {
  return buildFsWeeks(buildDemoWeeks().map((w) => w.start), DEMO_FS_RULES, DEMO_FS_SEED)
}

/**
 * Gruppenbesuche des Dienstaufsehers (T120) — nur für die Entwicklerseite
 * (`entwicklerStart`). Konrad Sommer besucht reihum, je Monat eine Gruppe. Der
 * erste fällt in eine geladene Woche, deren Gruppentreffpunkt schon Jonas
 * Berger leitet (Seed `1|r4`) — ein Konflikt zum Ansehen; die übrigen liegen
 * hinter den geladenen Wochen und sind vorgemerkt. Gruppe 1 kommt im Januar
 * wieder dran: So zeigt die Ansicht der Gruppe (Simon, p9) beides — den Besuch
 * mit offenem Konflikt und einen, dessen Leiter schon feststeht.
 */
export const DEMO_GRUPPENBESUCHE: Gruppenbesuch[] = [
  { id: 'b1', woche: '2026-09-14', grp: 'g1', pid: 'p5' },
  { id: 'b2', woche: '2026-10-12', grp: 'g2', pid: 'p5' },
  { id: 'b3', woche: '2026-11-09', grp: 'g3', pid: 'p5' },
  { id: 'b4', woche: '2026-12-07', grp: 'g4', pid: 'p5' },
  { id: 'b5', woche: '2027-01-04', grp: 'g1', pid: 'p5' },
]

/**
 * Vorgemerkte Termine (T242) — nur für die Entwicklerseite, aus demselben
 * Grund: ein Kongress in der Woche nach der letzten geladenen, und das
 * Gedächtnismahl ein halbes Jahr voraus.
 */
export const DEMO_VORGEMERKTE_ANLAESSE: VorgemerkterAnlass[] = [
  { id: 'a1', woche: '2026-10-05', art: 'kongress', von: '2026-10-09', bis: '2026-10-11', ort: 'Messehalle Musterstadt' },
  { id: 'a2', woche: '2027-03-22', art: 'mem', von: '2027-03-22', bis: '2027-03-22', zeit: '19:45' },
]

/**
 * Trolleys (T121, Phase 7) — nur für die Entwicklerseite, aus demselben Grund
 * wie die Gruppenbesuche: Die Tests laufen mit der echten Uhr. Drei Trolleys
 * wie im Szenario der Entwürfe, zwei im Depot, einer im Saal.
 */
export const DEMO_TROLLEYS: Trolley[] = [
  { id: 'tr1', name: 'Trolley 1', ort: 'Depot', hinweis: '' },
  { id: 'tr2', name: 'Trolley 2', ort: 'Depot', hinweis: '' },
  { id: 'tr3', name: 'Trolley 3', ort: 'Königreichssaal', hinweis: 'Schlüssel im Fach neben der Bühne' },
]

/**
 * Termine in den ersten beiden Wochen, je eine Lage zum Ansehen: zu zweit,
 * einer sucht einen Partner (Jonas, p6), und Simon (p9) hat Jonas beide
 * eingetragen — mit `me=p9` steht der Termin unter „Deine Termine". Einer liegt
 * heute (r7): Am Handy öffnet der Tagesplan auf dem Tag der gestellten Uhr,
 * Montag, 7. September.
 */
export const DEMO_TROLLEY_TERMINE: TrolleyTermin[] = [
  { id: 'r1', trolleyId: 'tr1', datum: '2026-09-09', von: '10:00', bis: '12:00', pid: 'p15', partner: 'p16', gemeinsam: true },
  { id: 'r2', trolleyId: 'tr3', datum: '2026-09-09', von: '15:00', bis: '17:00', pid: 'p6', partner: null, gemeinsam: false },
  { id: 'r3', trolleyId: 'tr2', datum: '2026-09-11', von: '16:00', bis: '18:00', pid: 'p10', partner: 'p7', gemeinsam: true },
  { id: 'r4', trolleyId: 'tr1', datum: '2026-09-12', von: '09:00', bis: '11:00', pid: 'p13', partner: 'p8', gemeinsam: true },
  { id: 'r5', trolleyId: 'tr3', datum: '2026-09-12', von: '09:30', bis: '12:00', pid: 'p4', partner: 'p5', gemeinsam: true },
  { id: 'r6', trolleyId: 'tr3', datum: '2026-09-19', von: '09:00', bis: '11:00', pid: 'p6', partner: 'p9', gemeinsam: true },
  // Hinten angehängt, damit die Stellen der übrigen bleiben — die Tests greifen über sie zu.
  { id: 'r7', trolleyId: 'tr2', datum: '2026-09-07', von: '16:00', bis: '18:00', pid: 'p8', partner: 'p13', gemeinsam: true },
]

/**
 * Wer auf der Entwicklerseite mit dem Trolley gehen darf (Aufgabenbereich
 * `zeugnis`). Nicht in `DEMO_PERSONS`: Ein neuer Bereich dort verschöbe
 * Zählungen und Auswahlen in Tests, die mit den Trolleys nichts zu tun haben.
 */
export const DEMO_TROLLEY_PERSONEN: readonly string[] = ['p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p13', 'p15', 'p16']

/**
 * Weitere Pläne (T120, Phase 5) — nur für die Entwicklerseite, wie die übrigen
 * Pläne. Je eine Lage: ein Winterdienst ab Gruppe 3 (veröffentlicht; Simon,
 * p9, ist in Gruppe 1) und eine Grundreinigung als Entwurf.
 */
export const DEMO_PLAENE: WeitererPlan[] = [
  { id: 'pl-grund', name: 'Grundreinigung', von: '2026-10-05', bis: '2026-10-25', entwurf: true },
  { id: 'pl-winter', name: 'Winterdienst', von: '2026-11-30', bis: '2027-02-28', entwurf: false },
]

/** Die Einträge dazu: die Gruppen reihum ab Gruppe 3. */
export function demoPlanEintraege(): PlanEintrag[] {
  const reihum = ['g3', 'g4', 'g1', 'g2']
  return Array.from({ length: 13 }, (_, i): PlanEintrag => ({
    id: `pe-winter-${i}`,
    planId: 'pl-winter',
    datum: montagNach('2026-11-30', i),
    grp: reihum[i % reihum.length]!,
  }))
}

/* ---- Hilfsdienste ------------------------------------------------------- */
// Jeder Dienst hat seinen eigenen Aufgabenbereich (`svc:<key>`) — die drei
// Ordner-Dienste sind also getrennt einstellbar. Die Keys stehen gleichlautend
// in `STANDARD_DIENSTE` (data/vorgaben.ts), im Anlege-Skript und in `DUTY_KEY`
// des NWS-Imports; wer einen ändert, ändert ihn an allen vier Stellen.
// Zoom-/Saal-/Rundgangsordner haben noch keine Namen in den Demo-Wochen →
// erscheinen als "offen".
export const DEMO_SERVICES: Service[] = [
  { key: 'ton', name: 'Ton / Video', count: 1, groups: false },
  { key: 'mik', name: 'Mikrofone', count: 2, groups: false },
  { key: 'zoom', name: 'Zoom-Ordner', count: 1, groups: false },
  { key: 'eingang', name: 'Eingangsordner', count: 1, groups: false },
  { key: 'saal', name: 'Saalordner', count: 1, groups: false },
  { key: 'rund', name: 'Rundgangsordner', count: 1, groups: false },
  { key: 'rein', name: 'Reinigung', count: 1, groups: true },
]

/* ---- Abwesenheiten (eigene) & Mitteilungen ------------------------------ */

/**
 * Abwesenheiten der Demo. `a1` ist die eigene (ohne Person, wie im Demo-Modus
 * ohne Konto); die übrigen ersetzen die früheren Wochenindizes an den Personen
 * und decken je eine Demo-Woche ab — Woche 0 beginnt am Montag, 7.9.2026,
 * Zusammenkünfte Di und So.
 */
export const DEMO_ABSENCES: Absence[] = [
  { id: 'a1', personId: null, userId: '', from: '2026-10-12', to: '2026-10-18', reason: 'Urlaub' },
  { id: 'a2', personId: 'p14', userId: '', from: '2026-09-07', to: '2026-09-13', reason: 'Dienstreise' },
  { id: 'a3', personId: 'p10', userId: '', from: '2026-09-14', to: '2026-09-20', reason: 'Urlaub' },
  { id: 'a4', personId: 'p16', userId: '', from: '2026-09-21', to: '2026-09-27', reason: '' },
  { id: 'a5', personId: 'p11', userId: '', from: '2026-09-28', to: '2026-10-04', reason: 'Kongress' },
  // Bewusst **außerhalb** der vier Demo-Wochen (7.9.–4.10.): Diese Abwesenheit
  // zeigt die Karte im Personen-Detail (Doku-Screenshot), ohne eine Zuteilung
  // zum Konflikt zu machen. Die Wochen davor prüfen die Planungsregeln, und die
  // sollen von einer Anzeige nicht abhängen.
  { id: 'a6', personId: 'p1', userId: '', from: '2026-11-02', to: '2026-11-06', reason: 'Besuch' },
]

/**
 * Planer-Notizen der Entwicklerseite: an Manfred (Personen-Detail im Handbuch)
 * und an Karin Lehmann (`p50`), die beim Zuteilen von Simons erster
 * Schulungsaufgabe als Vorschlag oben in der Liste steht — so zeigt das Bild im
 * Handbuch die Notiz ohne Blättern. Ausgedacht wie die Personen selbst.
 */
export const DEMO_PLANER_NOTIZEN: PlanerNotizen = {
  p1: 'Springt gern auch kurzfristig ein',
  p50: 'Kommt mit dem Bus, unter der Woche erst kurz nach Beginn',
}

/**
 * Einschränkungen der Entwicklerseite: an Manfred (Personen-Detail im Handbuch)
 * und an drei Schwestern, die beim Zuteilen von Simons erster Schulungsaufgabe
 * in der Liste stehen — jede Art einmal: Die beiden mit einem Rhythmus können
 * erst ab der nächsten Woche, der Tag ist ein Dienstag, und Manfred hat dort den
 * Vorsitz.
 *
 * Nur auf der Seite (`entwicklerStart`), nicht in `demoZustand`: Die Tests der
 * Automatik messen an diesem Bestand, wie sie verteilt.
 */
export const DEMO_EINSCHRAENKUNGEN: Einschraenkungen = {
  wann: {
    p1: { wochen: { alle: 3, ab: '2026-09-14' } },
    p23: { wochen: { alle: 2, ab: '2026-09-14' } },
    p36: { tab: 'we' },
  },
  nichtZusammen: [['p1', 'p22']],
}

/**
 * Die Anwesenden der Demo-Wochen (T152) — runde, erkennbar ausgedachte Zahlen.
 * Am Dienstag, 22.9., fehlt die Zahl: Die Auswertung zeigt ihn unter
 * „Ohne Zahl" (mit `uhr=2026-10-12` liegen alle vier Wochen zurück).
 */
export const DEMO_ANWESENHEIT: Anwesenheit[] = [
  { woche: '2026-09-07', tab: 'mid', saal: 60, video: 20, pid: null },
  { woche: '2026-09-07', tab: 'we', saal: 80, video: 20, pid: null },
  { woche: '2026-09-14', tab: 'mid', saal: 62, video: 18, pid: null },
  { woche: '2026-09-14', tab: 'we', saal: 84, video: 16, pid: null },
  { woche: '2026-09-21', tab: 'we', saal: 90, video: 20, pid: null },
  { woche: '2026-09-28', tab: 'mid', saal: 58, video: 22, pid: null },
  { woche: '2026-09-28', tab: 'we', saal: 100, video: 20, pid: null },
]

/**
 * Eine Tausch-Anfrage (T153) für die Entwicklerseite: Simon Krüger hat am
 * Sonntag, 20.9., die Mikrofone und fragt Bernd Klein (`me=p12`), ob sie gegen
 * dessen Dienstag, 15.9., tauschen. Mit `me=p12` steht die Karte oben auf dem
 * Start und unter „Meine Aufgaben" — darunter Bernds nächste Aufgabe, ein
 * Hilfsdienst der gesendeten Woche, also mit „Tauschen". Gefragt ist Bernd,
 * nicht Simon (`me=p9`): Die Handbuch-Bilder mit Simon bleiben, wie sie sind.
 *
 * Nach den Regeln ginge der Tausch — beide können den Dienst, keiner fehlt,
 * keiner ist am neuen Tag schon eingeteilt —, bis auf „Plan senden": Gesendet
 * ist in den Testdaten nur die erste Woche. Die Seite prüft das beim Annehmen
 * nicht; sie hat keinen Server.
 */
export const DEMO_TAUSCH_ANFRAGEN: TauschAnfrage[] = [
  { id: 'demo-tausch-1', von: 'p9', an: 'p12', gibtAb: '2026-09-14|we|helper|mik|0', nimmt: '2026-09-14|mid|helper|mik|0', bis: '2026-09-15' },
]

/**
 * Zeitpunkte **relativ zum Start** statt fest eingetragen: Die Glocke zeigt
 * eine relative Angabe („vor 2 Stunden", „gestern"), und ein festes Datum
 * wäre je nach Tag des Aufrufs Zukunft — dann stünde überall „jetzt" und die
 * Ansicht zeigte nicht, was sie zeigen soll. Die drei Stufen sind mit Absicht
 * verschieden gewählt (Minuten, Stunden, Tage).
 */
const vorhin = (stunden: number): string => new Date(Date.now() - stunden * 3600_000).toISOString()

export const DEMO_NOTIFICATIONS: Notification[] = [
  // Die drei Titel sind genau die, die im Betrieb entstehen — `send-plan`,
  // `send-reminders`, `substitute`. Der Demo-Bestand wird angezeigt wie echte
  // Daten, also darf hier nichts stehen, was es sonst nirgends gibt;
  // `mitteilungs-titel.test.ts` liest ihn als fünfte Quelle mit.
  { id: 'n1', type: 'zuteilung', title: 'Neue Zuteilung', text: 'Mikrofone · Sonntag, 20. September', at: vorhin(0.2), read: false, taskId: 'a2' },
  { id: 'n2', type: 'erinnerung', title: 'Erinnerung: Zuteilung bestätigen', text: 'Demoaufgabe 10 · Di, 8. Sep · ca. 19:35', at: vorhin(3), read: false },
  { id: 'n3', type: 'zuteilung', title: 'Ersatz gesucht', text: 'Mikrofone · Sonntag, 20. September · M. Ernst', at: vorhin(50), read: true },
]

/* ---- Persönliche Aufgaben, Bestätigungs-Status & Erinnerungen ----------- */

/**
 * Dem Nutzer (Simon Krüger) zugeteilte Aufgaben mit Bestätigungs-Status.
 * a1/a2 offen, a3 bereits bestätigt (wie im v3-Prototyp). Schulungsaufgaben
 * und Bibellesung tragen eine S-89-Nutzlast zum Anzeigen des Formulars.
 *
 * `at` ist der Kalendertag der Demo-Woche (UTC-Mitternacht, wie
 * `meetingDateMs` ihn liefert): Der Countdown rechnet damit gegen das echte
 * Heute. Bis zum 25.9.2026 stand hier ein fester Chip-Text („in 4 Tagen")
 * neben einem festen Datum — die beiden stimmten nie überein (T118).
 */
export const DEMO_MY_TASKS: MyTask[] = [
  {
    id: 'a1',
    title: 'Demoaufgabe 10',
    date: 'Di, 8. September · ca. 19:35',
    at: Date.UTC(2026, 8, 8),
    status: 'offen',
    s89: { name: 'Simon Krüger', partner: 'Markus Ernst', date: 'Di, 8. September · 19:00', type: 'Gespräche beginnen · Informell', point: 'lmd Lektion 1' },
  },
  { id: 'a2', title: 'Mikrofone', date: 'So, 20. September · 10:00', at: Date.UTC(2026, 8, 20), status: 'offen', s89: null },
  {
    id: 'a3',
    title: 'Bibellesung · Jer 38:1-13',
    date: 'Di, 22. September · 19:00',
    at: Date.UTC(2026, 8, 22),
    status: 'bestätigt',
    s89: { name: 'Simon Krüger', partner: '', date: 'Di, 22. September · 19:00', type: 'Bibellesung · Jer 38:1-13', point: 'th Lektion 10' },
  },
]

/**
 * Wer im Demo-Modus noch nicht zugesagt hat — nach **Anzeigename**, denn die
 * Demo-Wochen tragen keine Person-Ids (siehe `H`). Alle übrigen besetzten
 * Plätze gelten als bestätigt; daraus baut `buildDemoConfirmations` die
 * Zusagen, die im Betrieb aus der Datenbank kommen.
 */
export const DEMO_UNBESTAETIGT: readonly string[] = ['Simon Krüger', 'Jörg Roth', 'Elke Brandt']

export const DEMO_REMINDERS: Reminders = { first: 7, last: 1, repeat: true }

/* ---- Wochenprogramme ----------------------------------------------------
 * Kompakte Baus­teine wie im Prototyp: Namen als Tupel [Name, Rolle,
 * Bereichs-Key] ("" = offener Slot / ohne Rollenlabel).
 */

type NameTuple = [name: string, rolle: string, bereichsKey: string, male?: boolean] | SlotAssignment

const slots = (tuples: NameTuple[]): SlotAssignment[] =>
  tuples.map((tuple) => {
    if (!Array.isArray(tuple)) return tuple
    const [name, rolle, bereichsKey, male] = tuple
    const slot: SlotAssignment = { name }
    if (rolle) slot.rolle = rolle
    if (bereichsKey) slot.bereichsKey = bereichsKey
    if (male) slot.male = true
    return slot
  })

/**
 * Auswärtiger Redner: Freitext ohne `pid`, die Herkunftsversammlung in ihrem
 * eigenen Feld — so trägt ihn auch `AssignSheet` ein.
 */
const gastredner = (name: string, herkunft: string): SlotAssignment => ({
  name,
  rolle: ROLE_GUEST_SPEAKER,
  bereichsKey: 'vortrag',
  herkunft,
})

/**
 * Kennungen der Testdaten — **durchgezählt, nicht gewürfelt.**
 *
 * `neueItemId()` wäre für echte Programmpunkte richtig, hier nicht: Zwei
 * Aufrufe von `buildDemoWeeks()` müssen dieselben Wochen ergeben, sonst zeigen
 * zwei Läufe derselben Demo verschiedene Aufgaben-Schlüssel — und ein Test, der
 * sie vergleicht, misst den Zufall. Jeder Bauer setzt den Zähler zurück und
 * schreibt sein eigenes Kürzel davor, damit sich Demo-Wochen und die
 * importierbare Woche nicht ins Gehege kommen.
 */
let kennungsZaehler = 0
let kennungsKuerzel = 'd'
const naechsteKennung = (): string => `${kennungsKuerzel}${++kennungsZaehler}`
const kennungenAb = (kuerzel: string): void => {
  kennungsKuerzel = kuerzel
  kennungsZaehler = 0
}

const part = (
  num: number | null,
  title: string,
  meta: string | null,
  tuples: NameTuple[],
  /**
   * Dauer in Minuten. Ohne Angabe wird sie aus der Meta-Zeile gelesen — **hier
   * beim Bauen der Testdaten**, nicht zur Laufzeit: Ein Programmpunkt trägt
   * seine Minuten als Zahl, so wie der Import sie liefert (T32).
   *
   * Wo die Meta-Zeile nicht mit der Dauer beginnt, muss der Wert dastehen: Beim
   * Wachtturm-Studium steht dort zuerst die Nummer des Studienartikels
   * („Studienartikel 28 · 60 Min."), gelesen würde also 28.
   */
  mins?: number,
): PartItem => {
  const item: PartItem = { iid: naechsteKennung(), title, names: slots(tuples) }
  if (num != null) item.num = num
  if (meta) item.meta = meta
  const dauer = mins ?? (meta ? ersteZahl(meta) : null)
  if (dauer != null) item.mins = dauer
  return item
}

const song = (title: string): SongItem => ({ song: title })

/**
 * Hilfsdienst-Namen → Slots. Die Testdaten tragen keine `pid`: Sie beschreiben
 * eine Versammlung, die nie gespeichert wird. Gebunden werden die Namen erst
 * beim Start (`demoZustand` in `demo-start.ts`), so wie der echte Ladevorgang
 * es tut; im Betrieb setzt außerdem jede Zuteilung ihre Id.
 */
const H = (m: Record<string, string[]>): Record<string, HelperSlot[]> =>
  Object.fromEntries(Object.entries(m).map(([k, arr]) => [k, arr.map((name) => ({ name }))]))

const sec = (
  label: string,
  farbe: SectionColor,
  items: Section['items'],
): Section => ({ label, farbe, items })

/** Ein Wochenende ohne Zuteilungen — was das Gedächtnismahl in der vierten Demo-Woche verdrängt. */
const leeresWochenende = (): Meeting => ({
  date: '', end: 'Ende ca. 11:45',
  sections: [
    sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied · Gebet', null, [['', 'Vorsitz', 'vorsitzWe'], ['', 'Gebet', 'gebet']])]),
    sec('ÖFFENTLICHER VORTRAG', 'petrol', [part(null, 'Demo-Vortragsthema 3', '30 Min.', [['', ROLE_GUEST_SPEAKER, 'vortrag']])]),
    sec('WACHTTURM-STUDIUM', 'wein', [part(null, 'Demo-Studienartikel 1', 'Studienartikel 31 · 60 Min.', [['', 'Leiter', 'studium'], ['', 'Leser', 'leser']], 60)]),
    sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied · Gebet', null, [['', 'Gebet', 'gebet']])]),
  ],
  helpers: {},
})

/** Baut die 4 Demo-Wochen — je Aufruf frische Objekte (State wird mutiert kopiert). */
export function buildDemoWeeks(): Week[] {
  kennungenAb('dw')
  return normalizeChairKeys([
    {
      range: '7.–13. September', start: '2026-09-07', book: 'Jeremia 32–33', 
      mid: {
        date: 'Dienstag, 8. September · 19:00 · Königreichssaal', end: 'Ende ca. 20:45',
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 1 · Gebet · Einleitende Worte', '1 Min.', [['Manfred Albrecht', 'Vorsitz', 'vorsitzMid'], ['Konrad Sommer', 'Gebet', 'gebet']])]),
          sec('SCHÄTZE AUS GOTTES WORT', 'petrol', [
            part(1, 'Demoaufgabe 8', '10 Min.', [['Thomas Lindner', '', 'vortrag']]),
            part(2, 'Nach geistigen Schätzen graben', '10 Min.', [['Jonas Berger', '', 'besprechung']]),
            part(3, 'Bibellesung · Jer 32:6-18', '4 Min. · th Lektion 2', [['Niklas Feld', '', 'bibellesung']]),
          ]),
          sec('UNS IM DIENST VERBESSERN', 'gold', [
            part(4, 'Gespräche beginnen', 'Von Haus zu Haus · 3 Min.', [['Lena Hoffmann', 'Schüler', 'schulung'], ['Andrea Hoffmann', 'Partner', 'schulungPartner']]),
            part(5, 'Gespräche beginnen', 'Informell · 4 Min.', [['Simon Krüger', 'Schüler', 'schulung'], ['Markus Ernst', 'Partner', 'schulungPartner']]),
            part(6, 'Interesse fördern', 'Von Haus zu Haus · 5 Min.', [['Elke Brandt', 'Schüler', 'schulung'], ['Rita Brandt', 'Partner', 'schulungPartner']]),
          ]),
          sec('UNSER LEBEN ALS CHRIST', 'wein', [
            song('Lied 128'),
            part(7, 'Demoaufgabe 9', 'Besprechung · 15 Min.', [['Dieter Winkler', '', 'besprechung']]),
            part(8, 'Versammlungsbibelstudium', '30 Min. · wcg Kap. 7', [['Friedrich Neumann', 'Leiter', 'studium'], ['Paul Schröder', 'Leser', 'leser']]),
          ]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 143 · Gebet', '3 Min.', [['Helmut Vogel', 'Gebet', 'gebet']])]),
        ],
        helpers: H({ ton: ['Claus Maier'], mik: ['Jörg Roth', 'Bernd Klein'], eingang: ['Ulrich Lang', 'Georg Peters'], rein: ['Gruppe 2'] }),
      },
      we: {
        date: 'Sonntag, 13. September · 10:00 · Königreichssaal', end: 'Ende ca. 11:45',
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 138 · Gebet', null, [['Konrad Sommer', 'Vorsitz', 'vorsitzWe'], ['Jörg Roth', 'Gebet', 'gebet']])]),
          sec('ÖFFENTLICHER VORTRAG', 'petrol', [part(null, 'Demo-Vortragsthema 7', '30 Min.', [gastredner('Michael Hartmann', 'Vers. Nordheim')])]),
          sec('WACHTTURM-STUDIUM', 'wein', [
            // So bringt der Import das Lied aus dem Studienartikel: Nummer und
            // Liedthema in der Schreibweise des Artikels. Im Kopf steht nur
            // „Lied 20" (`liedImKopf`).
            song('LIED 20 Demo-Liedthema'),
            part(null, 'Demo-Studienartikel 6', 'Studienartikel 28 · 60 Min.', [['Friedrich Neumann', 'Leiter', 'studium'], ['Paul Schröder', 'Leser', 'leser']], 60),
          ]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 76 · Gebet', null, [['Walter Adam', 'Gebet', 'gebet']])]),
        ],
        helpers: H({ ton: ['Robert Simon'], mik: ['Tobias Falk', 'Dirk Kern'], eingang: ['Georg Peters', 'Martin Otto'], rein: ['Gruppe 3'] }),
      },
    },
    {
      range: '14.–20. September', start: '2026-09-14', book: 'Jeremia 34–36', 
      mid: {
        date: 'Dienstag, 15. September · 19:00 · Königreichssaal', end: 'Ende ca. 20:45',
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 33 · Gebet · Einleitende Worte', '1 Min.', [['Friedrich Neumann', 'Vorsitz', 'vorsitzMid'], ['Thomas Lindner', 'Gebet', 'gebet']])]),
          sec('SCHÄTZE AUS GOTTES WORT', 'petrol', [
            part(1, 'Demoaufgabe 1', '10 Min.', [['Helmut Vogel', '', 'vortrag']]),
            part(2, 'Nach geistigen Schätzen graben', '10 Min.', [['Manfred Albrecht', '', 'besprechung']]),
            part(3, 'Bibellesung · Jer 35:1-19', '4 Min. · th Lektion 5', [['Paul Schröder', '', 'bibellesung']]),
          ]),
          sec('UNS IM DIENST VERBESSERN', 'gold', [
            part(4, 'Gespräche beginnen', 'In der Öffentlichkeit · 3 Min.', [['Andrea Hoffmann', 'Schüler', 'schulung'], ['Lena Hoffmann', 'Partner', 'schulungPartner']]),
            part(5, 'Interesse fördern', 'Informell · 4 Min.', [['Rita Brandt', 'Schüler', 'schulung'], ['Elke Brandt', 'Partner', 'schulungPartner']]),
            part(6, 'Vortrag', '5 Min. · lmd Anhang A Punkt 3', [['Niklas Feld', '', 'schulungVortrag', true]]),
          ]),
          sec('UNSER LEBEN ALS CHRIST', 'wein', [
            song('Lied 89'),
            part(7, 'Aktuelles', '15 Min.', [['Manfred Albrecht', '', 'besprechung']]),
            part(8, 'Versammlungsbibelstudium', '30 Min. · wcg Kap. 8', [['Thomas Lindner', 'Leiter', 'studium'], ['Jonas Berger', 'Leser', 'leser']]),
          ]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 112 · Gebet', '3 Min.', [['Konrad Sommer', 'Gebet', 'gebet']])]),
        ],
        helpers: H({ ton: ['Robert Simon'], mik: ['Bernd Klein', 'Jörg Roth'], eingang: ['Martin Otto', 'Ulrich Lang'], rein: ['Gruppe 1'] }),
      },
      we: {
        date: 'Sonntag, 20. September · 10:00 · Königreichssaal', end: 'Ende ca. 11:45',
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 12 · Gebet', null, [['Helmut Vogel', 'Vorsitz', 'vorsitzWe'], ['Ulrich Lang', 'Gebet', 'gebet']])]),
          sec('ÖFFENTLICHER VORTRAG', 'petrol', [part(null, 'Demo-Studienartikel 4', '30 Min.', [gastredner('Rolf Otte', 'Vers. Südfeld')])]),
          sec('WACHTTURM-STUDIUM', 'wein', [
            song('Lied 49'),
            part(null, 'Demo-Studienartikel 5', 'Studienartikel 29 · 60 Min.', [['Manfred Albrecht', 'Leiter', 'studium'], ['Jonas Berger', 'Leser', 'leser']], 60),
          ]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 106 · Gebet', null, [['Georg Peters', 'Gebet', 'gebet']])]),
        ],
        helpers: H({ ton: ['Claus Maier'], mik: ['Simon Krüger', 'Niklas Feld'], eingang: ['Ulrich Lang', 'Martin Otto'], rein: ['Gruppe 1'] }),
      },
    },
    {
      // `anlass` mit seiner Wirkung `co` — beides setzt, wer den Anlass setzt
      // (`setAnlass`, der Import). Ohne ihn fehlte der Chip „Kreisaufseher".
      range: '21.–27. September', start: '2026-09-21', book: 'Jeremia 37–39', co: true, anlass: { art: 'co' },
      mid: {
        date: 'Dienstag, 22. September · 19:00 · Königreichssaal', end: 'Ende ca. 20:45',
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 3 · Gebet · Einleitende Worte', '1 Min.', [['Manfred Albrecht', 'Vorsitz', 'vorsitzMid'], ['Friedrich Neumann', 'Gebet', 'gebet']])]),
          sec('SCHÄTZE AUS GOTTES WORT', 'petrol', [
            part(1, 'Demoaufgabe 2', '10 Min.', [['Friedrich Neumann', '', 'vortrag']]),
            part(2, 'Nach geistigen Schätzen graben', '10 Min.', [['Thomas Lindner', '', 'besprechung']]),
            part(3, 'Bibellesung · Jer 38:1-13', '4 Min. · th Lektion 10', [['Simon Krüger', '', 'bibellesung']]),
          ]),
          sec('UNS IM DIENST VERBESSERN', 'gold', [
            part(4, 'Gespräche beginnen', 'Von Haus zu Haus · 3 Min.', [['Elke Brandt', 'Schüler', 'schulung'], ['Rita Brandt', 'Partner', 'schulungPartner']]),
            part(5, 'Menschen zu Jüngern machen', '5 Min. · lmd Lektion 9', [['Lena Hoffmann', 'Schüler', 'schulung'], ['Andrea Hoffmann', 'Partner', 'schulungPartner']]),
            part(6, 'Unsere Glaubensansichten erklären', '5 Min.', [['Jonas Berger', '', 'schulungVortrag', true]]),
          ]),
          sec('UNSER LEBEN ALS CHRIST', 'wein', [
            song('Lied 44'),
            part(7, 'Demoaufgabe 3', 'Besprechung · 15 Min.', [['Helmut Vogel', '', 'besprechung']]),
            part(8, 'Demo-Studienartikel 2', 'Dienstvortrag · 30 Min.', [['Klaus Wagner', 'Kreisaufseher', '']]),
          ]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 96 · Gebet', '3 Min.', [['Dieter Winkler', 'Gebet', 'gebet']])]),
        ],
        helpers: H({ ton: ['Claus Maier'], mik: ['Bernd Klein', 'Paul Schröder'], eingang: ['Georg Peters', 'Ulrich Lang'], rein: ['Gruppe 3'] }),
      },
      we: {
        date: 'Sonntag, 27. September · 10:00 · Königreichssaal', end: 'Ende ca. 11:45',
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 25 · Gebet', null, [['Friedrich Neumann', 'Vorsitz', 'vorsitzWe'], ['Bernd Klein', 'Gebet', 'gebet']])]),
          sec('ÖFFENTLICHER VORTRAG', 'petrol', [part(null, 'Demo-Vortragsthema 1', '30 Min.', [['Klaus Wagner', 'Kreisaufseher', '']])]),
          sec('WACHTTURM-STUDIUM', 'wein', [
            song('Lied 61'),
            part(null, 'Demo-Vortragsthema 2', 'Studienartikel 30 · 30 Min.', [['Helmut Vogel', 'Leiter', 'studium'], ['Jonas Berger', 'Leser', 'leser']]),
          ]),
          sec('DIENSTVORTRAG', 'gold', [part(null, 'Demo-Studienartikel 3', '30 Min.', [['Klaus Wagner', 'Kreisaufseher', '']])]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 141 · Gebet', null, [['Jan Winter', 'Gebet', 'gebet']])]),
        ],
        helpers: H({ ton: ['Robert Simon'], mik: ['Tobias Falk', 'Dirk Kern'], eingang: ['Martin Otto', 'Georg Peters'], rein: ['Gruppe 2'] }),
      },
    },
    {
      range: '28. Sep – 4. Okt', start: '2026-09-28', book: 'Jeremia 40–42',
      anlass: { art: 'mem', von: '2026-10-03', bis: '2026-10-03', zeit: '19:30', ort: 'Stadthalle Musterstadt' },
      // Der Abend am Samstag steht an der Stelle des Wochenendes, wie ihn
      // `setAnlassTermin` einsetzt (`demo-start.test.ts` hält beides gleich) —
      // Tag und Uhrzeit als Abweichung, das Wochenende selbst liegt in `memData`.
      dev: { we: { wd: 6, time: '19:30' } },
      memData: { tab: 'we', verdraengt: leeresWochenende() },
      mid: {
        date: 'Dienstag, 29. September · 19:00 · Königreichssaal', end: 'Ende ca. 20:45',
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 7 · Gebet · Einleitende Worte', '1 Min.', [['Thomas Lindner', 'Vorsitz', 'vorsitzMid'], ['Manfred Albrecht', 'Gebet', 'gebet']])]),
          sec('SCHÄTZE AUS GOTTES WORT', 'petrol', [
            part(1, 'Demoaufgabe 4', '10 Min.', [['Manfred Albrecht', '', 'vortrag']]),
            part(2, 'Nach geistigen Schätzen graben', '10 Min.', [['Helmut Vogel', '', 'besprechung']]),
            part(3, 'Bibellesung · Jer 42:1-17', '4 Min. · th Lektion 12', [['Jörg Roth', '', 'bibellesung']]),
          ]),
          sec('UNS IM DIENST VERBESSERN', 'gold', [
            part(4, 'Gespräche beginnen', 'Informell · 3 Min.', [['Rita Brandt', 'Schüler', 'schulung'], ['Elke Brandt', 'Partner', 'schulungPartner']]),
            part(5, 'Interesse fördern', 'Von Haus zu Haus · 4 Min.', [['Konrad Sommer', 'Schüler', 'schulung'], ['Lena Hoffmann', 'Partner', 'schulungPartner']]),
            part(6, 'Vortrag', '5 Min. · lmd Anhang A Punkt 5', [['Paul Schröder', '', 'schulungVortrag', true]]),
          ]),
          sec('UNSER LEBEN ALS CHRIST', 'wein', [
            song('Lied 65'),
            part(7, 'Demoaufgabe 5', '15 Min.', [['Friedrich Neumann', '', 'besprechung']]),
            part(8, 'Versammlungsbibelstudium', '30 Min. · wcg Kap. 10', [['Helmut Vogel', 'Leiter', 'studium'], ['Paul Schröder', 'Leser', 'leser']]),
          ]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 150 · Gebet', '3 Min.', [['Claus Maier', 'Gebet', 'gebet']])]),
        ],
        helpers: H({ ton: ['Robert Simon'], mik: ['Niklas Feld', 'Jörg Roth'], eingang: ['Martin Otto', 'Ulrich Lang'], rein: ['Gruppe 2'] }),
      },
      we: {
        date: '', end: 'Ende ca. 20:30', umgebaut: true,
        sections: [
          sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 18 · Gebet', null, [['Manfred Albrecht', 'Vorsitz', 'vorsitzWe'], ['Niklas Feld', 'Gebet', 'gebet']])]),
          sec('GEDÄCHTNISMAHL', 'wein', [
            part(null, 'Ansprache', null, [['Friedrich Neumann', 'Redner', 'vortrag']]),
            part(null, 'Gebet für das Brot', null, [['Helmut Vogel', '', 'gebet']]),
            part(null, 'Gebet für den Wein', null, [['Claus Maier', '', 'gebet']]),
            part(null, 'Symbole herumreichen', null, [['Jonas Berger', '', '', true], ['Paul Schröder', '', '', true], ['Ulrich Lang', '', '', true], ['', '', '', true]]),
          ]),
          sec('ABSCHLUSS', 'neutral', [part(null, 'Lied 149 · Gebet', null, [['Bernd Klein', 'Gebet', 'gebet']])]),
          sec('HILFSDIENSTE', 'neutral2', [
            part(null, 'Türordner', null, [['Simon Krüger', '', ''], ['Georg Peters', '', '']]),
            part(null, 'Garderobe', null, [['Martin Otto', '', '']]),
          ]),
        ],
        helpers: {},
      },
    },
  ])
}

/** Die eine importierbare Arbeitsheft-Woche (Einstellungen → Programm-Import), ohne Zuteilungen. */
export function buildImportWeek(): Week {
  // `normalizeChairKeys` gibt so viele Wochen zurück, wie es bekommt — hier
  // genau eine. Der Index-Zugriff sieht das nicht, deshalb der Nicht-Null-Zusatz.
  kennungenAb('di')
  return normalizeChairKeys([{
    range: '5.–11. Oktober', start: '2026-10-05', book: 'Jeremia 43–45', 
    mid: {
      date: 'Dienstag, 6. Oktober · 19:00 · Königreichssaal', end: 'Ende ca. 20:45',
      sections: [
        sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 19 · Gebet · Einleitende Worte', '1 Min.', [['', 'Vorsitz', 'vorsitzMid'], ['', 'Gebet', 'gebet']])]),
        sec('SCHÄTZE AUS GOTTES WORT', 'petrol', [
          part(1, 'Demoaufgabe 6', '10 Min.', [['', '', 'vortrag']]),
          part(2, 'Nach geistigen Schätzen graben', '10 Min.', [['', '', 'besprechung']]),
          part(3, 'Bibellesung · Jer 44:24-30', '4 Min. · th Lektion 3', [['', '', 'bibellesung']]),
        ]),
        sec('UNS IM DIENST VERBESSERN', 'gold', [
          part(4, 'Gespräche beginnen', 'Von Haus zu Haus · 3 Min.', [['', 'Schüler', 'schulung'], ['', 'Partner', 'schulungPartner']]),
          part(5, 'Interesse fördern', 'Informell · 4 Min.', [['', 'Schüler', 'schulung'], ['', 'Partner', 'schulungPartner']]),
          part(6, 'Menschen zu Jüngern machen', '5 Min. · lmd Lektion 11', [['', 'Schüler', 'schulung'], ['', 'Partner', 'schulungPartner']]),
        ]),
        sec('UNSER LEBEN ALS CHRIST', 'wein', [
          song('Lied 76'),
          part(7, 'Demoaufgabe 7', '15 Min.', [['', '', 'besprechung']]),
          part(8, 'Versammlungsbibelstudium', '30 Min. · wcg Kap. 11', [['', 'Leiter', 'studium'], ['', 'Leser', 'leser']]),
        ]),
        sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 24 · Gebet', '3 Min.', [['', 'Gebet', 'gebet']])]),
      ],
      helpers: {},
    },
    we: {
      date: 'Sonntag, 11. Oktober · 10:00 · Königreichssaal', end: 'Ende ca. 11:45',
      sections: [
        sec('ERÖFFNUNG', 'neutral', [part(null, 'Lied 15 · Gebet', null, [['', 'Vorsitz', 'vorsitzWe'], ['', 'Gebet', 'gebet']])]),
        sec('ÖFFENTLICHER VORTRAG', 'petrol', [part(null, 'Demo-Vortragsthema 5', '30 Min.', [['', 'Gastredner', 'vortrag']])]),
        sec('WACHTTURM-STUDIUM', 'wein', [
          song('Lied 123'),
          part(null, 'Demo-Vortragsthema 6', 'Studienartikel 32 · 60 Min.', [['', 'Leiter', 'studium'], ['', 'Leser', 'leser']]),
        ]),
        sec('ABSCHLUSS', 'neutral', [part(null, 'Schlussworte · Lied 2 · Gebet', null, [['', 'Gebet', 'gebet']])]),
      ],
      helpers: {},
    },
  }])[0]!
}
