/**
 * Der Wähler der Auto-Zuteilung: wer für einen Platz in Frage kommt und in
 * welcher Reihenfolge — Strichlisten, Abstände, Reinigungs-Malus und die
 * Regeln der Schülerteile.
 */

import { istAbwesend, type AbsenceSet } from '../absence'
import { hindernisse } from '../einschraenkungen'
import { allePlaetze, gespeicherteHelfer } from '../plaetze'
import { slotsOf } from '../aux-class'
import {
  displayName,
  isPlainPublisher,
  isQualified,
  passtZumPaar,
  idAufloeser,
  reinigungsGruppen,
  type Zuteilung,
} from '../helpers'
import { reihumGeplant } from '../gedaechtnismahl'
import { lastFenster, laufendeWoche, nachWartezeit, partWorkload, tieHash, workloadOf, type Abstaende, type LastArt } from '../auslastung'
import { festerWtLeiter } from './vorsitz'
import { einteilungen } from './zuteilen'
import type { Einschraenkungen, Group, Meeting, MeetingKey, PartItem, Person, Service, SlotAssignment, Week } from '../types'

/*
 * **Wer kommt in Frage, und wie ausgelastet ist er?**
 *
 * Die eine Hälfte der Auto-Zuteilung. Sie kennt die Kandidaten, führt die
 * Strichlisten und entscheidet die Reihenfolge — sie weiß aber nichts davon,
 * welche Plätze es gibt. Die andere Hälfte (die fünf Schritte in `automatik.ts`) weiß
 * das und fragt hier nur „wer?".
 */

/**
 * Was die Wahl für einen Platz zusätzlich bestimmt: eine Bedingung (`extra`),
 * alles statt nur der Programmpunkte (`byTotal`, die Gesprächsteile: Last und
 * Wartezeit), ein Kreis, der nur als letzte Wahl drankommt (`malus`).
 */
export interface WahlOptionen {
  extra?: (p: Person) => boolean
  byTotal?: boolean
  malus?: (p: Person) => boolean
}

/**
 * **Nach welcher Last gewählt wird:** Programmpunkte nach der Aufgaben-Last,
 * unabhängig von den Hilfsdiensten — so bleiben sie regelmäßig. Hilfsdienste
 * nach der Gesamtlast: Wer viele Aufgaben hat, bekommt weniger Hilfsdienste,
 * aber nicht umgekehrt. `byTotal` (die Gesprächsteile) erzwingt die Gesamtlast
 * auch dort, damit Schwestern (die sonst wenig Last tragen) häufiger
 * drankommen, Brüder aber nicht.
 *
 * Die eine Regel für die Wahl (`rangfolge`) und die Punkte im Zuteilungs-Blatt
 * (`lastArtFuer`): Zählten die Punkte eine andere Last, stünde der Vorschlag
 * mit mehr Punkten über Leuten mit weniger.
 */
export function lastArt(kind: 'part' | 'helper', opts: Pick<WahlOptionen, 'byTotal'> = {}): LastArt {
  return opts.byTotal || kind === 'helper' ? 'gesamt' : 'aufgaben'
}

export interface Waehler {
  /** Beste noch freie Person für einen Platz — `null`, wenn niemand passt. */
  pick(kind: 'part' | 'helper', priv: string | null | undefined, opts?: WahlOptionen): Person | null
  /** Alle noch freien Personen für einen Platz, die beste zuerst — `pick` ist die erste. */
  rangfolge(kind: 'part' | 'helper', priv: string | null | undefined, opts?: WahlOptionen): Person[]
  /**
   * **Wer von zweien besser passt** — das Maß hinter `rangfolge`, auch für
   * Personen, die sie nicht nennt: wer an dem Tag schon dran, eingeschränkt oder
   * abwesend ist, und alle an einem Platz, den die Automatik nicht besetzt. Das
   * Zuteilen-Blatt ordnet damit jede seiner Stufen. Ob jemand passt oder frei
   * ist, prüft der Vergleich nicht.
   */
  vergleich(kind: 'part' | 'helper', priv: string | null | undefined, opts?: WahlOptionen): (a: Person, b: Person) => number
  /**
   * Wann jede Person rund um diese Woche dran ist, in dem, was an einem solchen
   * Platz zählt — die Wartezeit, nach der `vergleich` bei gleicher Last fragt.
   */
  abstaende(kind: 'part' | 'helper', priv: string | null | undefined, opts?: WahlOptionen): ReadonlyMap<string, Abstaende>
  /** Fester Wachtturm-Studium-Leiter, sonst Vertreter, sonst normale Auswahl. */
  pickConductor(): Person | null
  /** Dieselbe Wahl als Rangfolge: der feste Leiter (oder sein Vertreter) vor allen anderen. */
  rangfolgeLeiter(): Person[]
  /** Person auf den Platz setzen: eintragen, sperren, Strichlisten fortschreiben. */
  vergeben(kind: 'part' | 'helper', person: Person, slot: SlotAssignment): void
  /** Fehlt die Person in dieser Zusammenkunft? */
  abwesend(personId: string): boolean
  /** Für diesen Platz fand sich niemand — er bleibt offen und steht im Ergebnis. */
  offenLassen(slot: SlotAssignment): void
  /**
   * Eine Zuteilung, die keine Auswahl war — was dem Vorsitz folgt, die
   * Reinigung der Gruppe. Sie zählt als vergebener Platz, eine Last trägt sie
   * nicht: Was dem Vorsitz folgt, ist mit ihm eine Aufgabe (`aufgabenIn` in
   * `auslastung.ts`), und eine Gruppe hat keine Strichliste.
   */
  mitzaehlen(): void
  /** Auflöser Zuteilung → Person-Id (nach Id, nicht nach Name). */
  werIst: (slot: Zuteilung | undefined) => string | undefined
  /** Wer an welchem Platz eines Gruppen-Dienstes dieser Woche steht (`reinigungsBesetzung`). */
  reinigung(belegt: readonly string[]): (string | null)[]
  /**
   * Aufseher und Gehilfe der Gruppen, die in dieser Zusammenkunft reinigen, je
   * Person-Id: Einen Hilfsdienst bekommen sie nur als letzte Wahl. Das
   * Zuteilen-Blatt nennt den Grund.
   */
  reinigungsAufseher: ReadonlyMap<string, ReinigungsDienst>
  /** Was dieser Lauf vergeben hat — und welche Plätze er offen lassen musste. */
  readonly ergebnis: { count: number; newly: string[]; offen: Set<SlotAssignment> }
}

/** Ein Gruppen-Dienst (Reinigung) und die Gruppe, die ihn in einer Zusammenkunft hat. */
export interface ReinigungsDienst {
  dienst: Service
  gruppe: Group
}

/** Ohne angelegte Gruppen rotiert die Reinigung über diese drei. */
const OHNE_GRUPPEN = ['Gruppe 1', 'Gruppe 2', 'Gruppe 3']

/**
 * Die Reihe ab der Stelle, an der diese Woche beginnt: Jede Woche verbraucht so
 * viele Gruppen, wie der Dienst Plätze hat. Gezählt wird im Kalender, nicht im
 * Ladefenster (`laufendeWoche`): Das rutscht mit jedem Import, und ab 52 Wochen
 * reinigte sonst jede Woche dieselbe Gruppe.
 */
function abDieserWoche<T>(reihe: readonly T[], weeks: readonly Week[], wi: number, plaetze: number): T[] {
  const ab = reihe.length ? (laufendeWoche(weeks, wi) * plaetze) % reihe.length : 0
  return [...reihe.slice(ab), ...reihe.slice(0, ab)]
}

/**
 * **In welcher Folge die Gruppen reinigen** (`reinigungsGruppen`), ab der, die
 * in dieser Woche am ersten Platz dran ist.
 */
export function reinigungsFolge(weeks: readonly Week[], wi: number, groups: readonly Group[], plaetze: number): Group[] {
  return abDieserWoche(reinigungsGruppen(groups), weeks, wi, plaetze)
}

/**
 * **Wer an welchem Platz eines Gruppen-Dienstes steht** — die eine Rechnung für
 * Automatik, Vorschlag im Zuteilen-Blatt und den Malus der Reinigung.
 *
 * `belegt` nennt je Platz, was dort steht (`''` = offen); seine Länge ist die
 * Platzzahl. Ein besetzter Platz bleibt. Die offenen bekommen fortlaufend die
 * Gruppen der Woche (bei zwei Plätzen 1+2, dann 3+4, dann von vorn), nie eine,
 * die an einem anderen Platz schon steht; reichen die Gruppen nicht, bleibt der
 * Platz offen (`null`). Beide Zusammenkünfte einer Woche rechnen gleich.
 * Ohne angelegte Gruppen reinigen „Gruppe 1–3"; sind welche da und alle aus
 * der Reinigung genommen, reinigt keine — erfunden wird dann auch keine.
 */
export function reinigungsBesetzung(
  weeks: readonly Week[],
  wi: number,
  groups: readonly Group[],
  belegt: readonly string[],
): (string | null)[] {
  const reihe = groups.length === 0 ? OHNE_GRUPPEN : reinigungsGruppen(groups).map((g) => g.name)
  const folge = abDieserWoche(reihe, weeks, wi, belegt.length)
  const vergeben = new Set(belegt)
  return belegt.map((steht, pos) => {
    if (steht) return steht
    const name = [folge[pos], ...folge].find((n) => n !== undefined && !vergeben.has(n))
    if (name !== undefined) vergeben.add(name)
    return name ?? null
  })
}

/** Was an den Plätzen eines Dienstes steht, bis zu seiner Platzzahl (`''` = offen). */
export function belegtePlaetze(meeting: Meeting | undefined, dienst: Service): string[] {
  return Array.from({ length: dienst.count }, (_, pos) => meeting?.helpers[dienst.key]?.[pos]?.name ?? '')
}

/**
 * **Wer in dieser Zusammenkunft reinigt** — für den Malus der Reinigung: die
 * Gruppen in den Plätzen der Gruppen-Dienste, auch eine inzwischen aus der
 * Reinigung genommene (sie bleibt eingetragen, bis der Platz neu besetzt wird);
 * ein noch leerer Platz zählt mit der Gruppe, die er gleich bekommt
 * (`besetzung`).
 * Gälte der Malus allein der Rotation, bekäme der Aufseher einer anderen
 * Gruppe im Platz Hilfsdienste, und der Aufseher der Rotation würde geschont,
 * obwohl er nicht reinigt.
 */
function reinigendeGruppen(
  meeting: Meeting,
  services: Service[],
  groups: Group[],
  besetzung: (belegt: readonly string[]) => (string | null)[],
): ReinigungsDienst[] {
  return services
    .filter((svc) => svc.groups)
    .flatMap((dienst) => {
      const namen = besetzung(belegtePlaetze(meeting, dienst))
      return groups.filter((g) => namen.includes(g.name)).map((gruppe) => ({ dienst, gruppe }))
    })
}

/**
 * **Wer in dieser Zusammenkunft schon eingeteilt ist** — als Person-Ids. Nach
 * Id: zwei Personen desselben Namens sperrten sich sonst gegenseitig, obwohl
 * nur eine dran ist.
 *
 * Über **alle vier Platzsorten**: die Plätze der Zusätzlichen Klasse sind
 * gleichwertige Zuteilungen. Läse man nur `item.names`, fehlte, wer von Hand
 * in die Klasse eingeteilt ist, in dieser Menge und bekäme vom nächsten Lauf
 * zusätzlich einen Platz im Hauptsaal — dieselbe Person zur selben Zeit in
 * zwei Räumen, und niemand sähe es: die Klasse steht in der Ansicht daneben,
 * nicht darin. Die Hilfsdienste über **alles Gespeicherte**:
 * Wer hinter einer nachträglich verkleinerten Platzzahl steht, ist trotzdem
 * eingeteilt und darf nicht zusätzlich drankommen.
 *
 * Damit beginnt die Sperrliste der Automatik (`waehler`), und dasselbe fragt
 * der feste Studienleiter einer neuen Woche (`festenWtLeiterEintragen`).
 *
 * `ausser` lässt einen Platz aus: Wer ihn hat, würde abgelöst und wäre danach
 * nicht mehr da — wohl aber, wenn er noch einen anderen hat.
 */
export function eingeteilte(
  meeting: Meeting,
  werIst: (z: Zuteilung | undefined) => string | undefined,
  ausser?: SlotAssignment,
): Set<string> {
  const ids = new Set<string>()
  const merken = (slot: Zuteilung | undefined): void => {
    const id = slot === undefined || slot === ausser ? undefined : werIst(slot)
    if (id) ids.add(id)
  }
  for (const platz of allePlaetze(meeting)) merken(platz.slot)
  for (const { slot } of gespeicherteHelfer(meeting)) merken(slot)
  return ids
}

export function waehler(
  weeks: Week[],
  weekIndex: number,
  tab: MeetingKey,
  meeting: Meeting,
  persons: Person[],
  services: Service[],
  groups: Group[],
  abwesend: AbsenceSet,
  einschraenkungen: Einschraenkungen,
  /** Der eine Platz, um den es geht (Vorschlag im Zuteilen-Blatt) — beim ganzen Lauf keiner. */
  ausser?: SlotAssignment,
): Waehler {
  // Reinigungs-Regel: Aufseher und Gehilfe der Gruppe, die in dieser Woche
  // reinigt, sollen möglichst keinen weiteren Hilfsdienst bekommen (sie sind mit
  // der Reinigung beschäftigt). Umgesetzt als weicher Malus bei der
  // Hilfsdienst-Auswahl — greift nur, solange genug andere Kandidaten da sind.
  // Wo nicht reihum geplant wird (Ausfall, Gedächtnismahl), reinigt auch keine.
  const woche = laufendeWoche(weeks, weekIndex)
  const reinigung: Waehler['reinigung'] = (belegt) => reinigungsBesetzung(weeks, weekIndex, groups, belegt)
  const reinigungsAufseher = new Map<string, ReinigungsDienst>()
  if (reihumGeplant(weeks[weekIndex], tab)) {
    for (const reinigt of reinigendeGruppen(meeting, services, groups, reinigung)) {
      for (const pid of [reinigt.gruppe.overseerId, reinigt.gruppe.assistantId]) {
        if (pid && !reinigungsAufseher.has(pid)) reinigungsAufseher.set(pid, reinigt)
      }
    }
  }

  // Auflöser Zuteilung → Person-Id; alle Mengen und Strichlisten unten sind
  // nach Id geführt, nicht nach Name (siehe idAufloeser).
  const werIst = idAufloeser(persons)

  // Wer in dieser Zusammenkunft schon eingeteilt ist — die Sperrliste, die der
  // Lauf in `vergeben` fortschreibt.
  const used = eingeteilte(meeting, werIst)

  // Mit wem jemand hier zusammenträfe: beim ganzen Lauf die mitlaufende
  // Sperrliste, für den einen Platz alle anderen.
  const imSaal = { tab, eingeteilt: ausser ? eingeteilte(meeting, werIst, ausser) : used }
  const montag = weeks[weekIndex]?.start ?? ''
  const fehlt: Waehler['abwesend'] = (personId) => istAbwesend(abwesend, personId, weekIndex, tab)
  /** Da, noch nicht eingeteilt und ohne Einschränkung, die dagegen spricht. */
  const frei = (p: Person): boolean =>
    !fehlt(p.id) &&
    !used.has(p.id) &&
    hindernisse(einschraenkungen, p.id, montag, imSaal).length === 0

  // Gleitendes Fenster: nur ±LOAD_RADIUS Wochen um die geplante Woche zählen,
  // damit uralte Einteilungen die aktuelle Verteilung nicht verzerren. Dasselbe
  // Fenster, das im Zuteilungs-Sheet unter dem Namen steht („2 Aufgaben in 5
  // Wochen") — sonst sortiert die Automatik nach einer anderen Zahl, als der
  // Planer liest. Gemessen wird in Wochen, nicht in Einträgen (`lastFenster`).
  const windowWeeks = lastFenster(weeks, weekIndex)

  /*
   * Zwei Live-Strichlisten (Startwert aus dem Fenster, während des Laufs
   * hochgezählt): partLoad = nur Aufgaben, totalLoad = Aufgaben + Hilfsdienste.
   *
   * **Der Startwert wird gemerkt, nicht jedes Mal neu gezählt.** Mit einem
   * Rückfall ohne Ablage (`partLoad.get(p.id) ?? partWorkload(windowWeeks, p)`)
   * stünde, wer noch nicht zugeteilt ist, in keiner Liste, und seine Last würde
   * bei **jedem** Blick neu über fünf Wochen gezählt. Angesehen wird sie aber
   * im Vergleicher von `sort`, also rund `n log n` Mal je Platz.
   *
   * Gemessen (300 Personen, alle qualifiziert, eine Zusammenkunft): ohne
   * Ablage 620 ms — spürbar eingefrorene Oberfläche, und der Reducer läuft
   * synchron im Klick —, mit 21 ms. Am Ergebnis ändert die Ablage nichts:
   * `windowWeeks` steht vor dem Lauf fest und wird nicht mitgeschrieben
   * (`klonWoche` gibt eine eigene Kopie zurück), die Zahl kann sich also gar
   * nicht ändern — fortgeschrieben wird sie ausschließlich in `vergeben`.
   */
  const partLoad = new Map<string, number>()
  const totalLoad = new Map<string, number>()
  const gemerkt = (liste: Map<string, number>, p: Person, zaehle: () => number): number => {
    const fertig = liste.get(p.id)
    if (fertig !== undefined) return fertig
    const wert = zaehle()
    liste.set(p.id, wert)
    return wert
  }
  const pl = (p: Person): number => gemerkt(partLoad, p, () => partWorkload(windowWeeks, p))
  const tl = (p: Person): number => gemerkt(totalLoad, p, () => workloadOf(windowWeeks, p, services))

  // Wer in dieser Woche schon einen Punkt hat — vor dem Lauf, also am anderen Tag:
  // Wer in dieser Zusammenkunft dran ist, steht nicht mehr zur Wahl.
  const dieseWoche = weeks[weekIndex] ? [weeks[weekIndex]] : []
  const partHier = new Map<string, number>()
  const totalHier = new Map<string, number>()
  const plHier = (p: Person): number => gemerkt(partHier, p, () => partWorkload(dieseWoche, p))
  const tlHier = (p: Person): number => gemerkt(totalHier, p, () => workloadOf(dieseWoche, p, services))

  // Wer wann dran ist, über ALLE geladenen Wochen — das Kriterium, sobald im
  // Fenster mehrere gleichauf stehen (der Normalfall bei Schulungsaufgaben: mehr
  // Schwestern als Plätze). Ohne es entschiede dort der Zufallshash, und niemand
  // fragte, wer am längsten wartet.
  const dran = einteilungen(weeks, weekIndex, services, werIst)
  const niemand: ReadonlyMap<string, Abstaende> = new Map()
  /**
   * Die beiden Wartezeiten eines Platzes, die wichtigere zuerst: gewöhnlich die
   * im Aufgabenbereich, dann die überhaupt. Bei Gesprächsteilen und an einem Platz
   * ohne Bereich umgekehrt (siehe `vergleich`).
   */
  const wartelisten = (
    kind: 'part' | 'helper',
    priv: string | null | undefined,
    opts: WahlOptionen,
  ): [ReadonlyMap<string, Abstaende>, ReadonlyMap<string, Abstaende>] => {
    const ueberhaupt = lastArt(kind, opts) === 'gesamt' ? dran.gesamt : dran.aufgaben
    const imBereich = (priv ? dran.jeBereich.get(priv) : undefined) ?? niemand
    return opts.byTotal || !priv ? [ueberhaupt, imBereich] : [imBereich, ueberhaupt]
  }

  /** Tie-Break-Wert je Person — für diesen Lauf konstant (siehe `vergleich`). */
  const tieWerte = new Map<string, number>()
  const tie = (p: Person): number =>
    gemerkt(tieWerte, p, () => tieHash(`${displayName(p)}|${woche}|${tab}`))

  const ergebnis: Waehler['ergebnis'] = { count: 0, newly: [], offen: new Set() }

  /*
   * **Die Reihenfolge, von oben nach unten** — jedes Kriterium steht im
   * Zuteilen-Blatt in der Zeile, damit der Planer sieht, warum jemand oben steht:
   *
   *  1. **Letzte Wahl nach hinten**: wer reinigt, bei den Hilfsdiensten
   *     (`reinigungsAufseher`); bei Gesprächsteilen Älteste und
   *     Dienstamtgehilfen (`malus`).
   *  2. **Die Last** im Fenster — die Punkte.
   *  3. **Am anderen Tag dieser Woche schon dran** kommt nach denen, die es
   *     nicht sind. Ohne diese Zeile stünde wegen 4. oft vorn, wer am Dienstag
   *     dran war: In einem simulierten Jahr mit 60 Personen traf es 161-mal
   *     jemanden an beiden Tagen, mit ihr dreimal.
   *  4. **Wer in diesem Bereich am längsten wartet** („zuletzt vor 12 Wochen").
   *     Vor 5., weil die Reihenfolge sonst an einer Zahl hinge, die das Blatt
   *     nicht zeigt (Betreiber, 25.12.2026).
   *  5. **Wer überhaupt am längsten wartet.**
   *  6. Der Zufall (`tieHash`), je Woche ein anderer.
   *
   * **Bei Gesprächsteilen stehen 4. und 5. andersherum**, und „zuletzt" meint
   * dort jede Aufgabe. Schwestern haben nur diesen einen Bereich. Zählte er
   * zuerst, rückten Brüder vor, die viel anderes haben und deshalb selten ein
   * Gespräch: Bei 120 Personen blieben den Schwestern 3,4 statt 5 Aufgaben im
   * Jahr, mit bis zu 21 statt 11 Wochen Pause. Der Bereich gleicht hier nur noch
   * aus, wer führt und wer Partner ist — beides zählt als eine Aufgabe, und ohne
   * ihn führte eine im Jahr einmal und war neunmal Partnerin, eine andere
   * umgekehrt.
   */
  const vergleich: Waehler['vergleich'] = (kind, priv, opts = {}) => {
    const byTotal = lastArt(kind, opts) === 'gesamt'
    const load = byTotal ? tl : pl
    const schonDieseWoche = (p: Person): number => ((byTotal ? tlHier : plHier)(p) > 0 ? 1 : 0)
    const [zuerst, danach] = wartelisten(kind, priv, opts)
    const letzteWahl = (p: Person): number =>
      (kind === 'helper' && reinigungsAufseher.has(p.id) ? 1 : 0) + (opts.malus?.(p) ? 1 : 0)
    return (a, b) =>
      letzteWahl(a) - letzteWahl(b) ||
      load(a) - load(b) ||
      schonDieseWoche(a) - schonDieseWoche(b) ||
      nachWartezeit(zuerst.get(a.id), zuerst.get(b.id)) ||
      nachWartezeit(danach.get(a.id), danach.get(b.id)) ||
      // Der Tie-Break-Schlüssel bleibt der Name: er soll sich lesbar aus der
      // Person ergeben und nicht aus einer zufälligen UUID, die bei jeder
      // Neuanlage eine andere Reihenfolge ergäbe. Einmal je Person statt
      // einmal je Vergleich — Woche und Reiter stehen für den ganzen Lauf
      // fest, der Wert kann sich also nicht ändern.
      tie(a) - tie(b)
  }
  const abstaende: Waehler['abstaende'] = (kind, priv, opts = {}) => wartelisten(kind, priv, opts)[0]

  const rangfolge: Waehler['rangfolge'] = (kind, priv, opts = {}) =>
    persons
      .filter((p) => (!priv || isQualified(p, priv)) && (!opts.extra || opts.extra(p)) && frei(p))
      .sort(vergleich(kind, priv, opts))
  const pick: Waehler['pick'] = (kind, priv, opts) => rangfolge(kind, priv, opts)[0] ?? null

  const rangfolgeLeiter = (): Person[] => {
    const fest = festerWtLeiter(persons, frei)
    const uebrige = rangfolge('part', 'studium')
    return fest ? [fest, ...uebrige.filter((p) => p.id !== fest.id)] : uebrige
  }

  return {
    werIst,
    reinigung,
    reinigungsAufseher,
    abwesend: fehlt,
    ergebnis,
    pick,
    rangfolge,
    vergleich,
    abstaende,
    rangfolgeLeiter,

    pickConductor() {
      return rangfolgeLeiter()[0] ?? null
    },

    vergeben(kind, person, slot) {
      slot.name = displayName(person)
      slot.pid = person.id
      used.add(person.id)
      totalLoad.set(person.id, tl(person) + 1)
      if (kind === 'part') partLoad.set(person.id, pl(person) + 1)
      ergebnis.newly.push(displayName(person))
      ergebnis.count++
    },

    offenLassen(slot) {
      ergebnis.offen.add(slot)
    },

    mitzaehlen() {
      ergebnis.count++
    },
  }
}

/**
 * Auswahl-Optionen für einen Schülerteil-Slot (gold): Vortrag → männlich;
 * Gesprächsführer/-partner → Gesamtlast (Schwestern zuerst), Älteste/DAG nur
 * als letzte Wahl (Malus); beide passend zum anderen Platz des Paars
 * (`passtZumPaar`) — gleich, welcher zuerst besetzt ist.
 */
export function schuelerteilOpts(
  item: PartItem,
  slot: SlotAssignment,
  aux: boolean,
  persons: Person[],
): WahlOptionen {
  if (slot.male) return nurBrueder()
  if (slot.bereichsKey === 'schulung' || slot.bereichsKey === 'schulungPartner') {
    return {
      byTotal: true,
      malus: (p: Person) => !isPlainPublisher(p),
      // Zum Gegenüber DESSELBEN Raums — sonst richtete sich die Zusätzliche
      // Klasse nach dem Hauptsaal.
      extra: passtZumPaar(slotsOf(item, aux), slot, persons),
    }
  }
  return {}
}

/** Ein Platz nur für Brüder (`male`) — Schülervortrag, Ratgeber. */
function nurBrueder(): WahlOptionen {
  return { extra: (p: Person) => !p.female }
}

/**
 * Der Ratgeber der Zusätzlichen Klasse trägt `male` (`ratgeberSlot`) — der Rat
 * gehört einem Ältesten. Die Automatik und die Rangfolge im Blatt fragen es
 * hier ab wie das Angebot freier Plätze — sonst würde eine Schwester mit
 * versehentlich gesetztem Bereich Ratgeber.
 */
export function ratgeberOpts(ratgeber: SlotAssignment): WahlOptionen {
  return ratgeber.male ? nurBrueder() : {}
}
