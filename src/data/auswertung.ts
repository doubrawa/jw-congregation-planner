/**
 * **Auswertung der Zuteilungen** (T126, neu gedacht mit T226 am 1.12.2026):
 * wen wir übersehen haben, wo wir mehr Leute brauchen, wer die Treffpunkte
 * leitet — und was eine Person im Jahr hatte. Die Schulungsaufgaben rechnet
 * `schulung-auswertung.ts`, die Zusagen `zusagen.ts`.
 *
 * Bis T226 stand hier, wer zu oft, zu selten oder einseitig eingeteilt ist, wo
 * sich Aufgaben ballen und wo die Bereiche nicht stimmen. Mit echten Daten fand
 * das kaum etwas (Messung 1.12.2026: kein Bereich knapp, niemand „nie dran"),
 * und eine Regel über alle Aufgaben zugleich nannte 18 Personen, wo je Bereich
 * gemessen zwei auffallen („nicht alle über einen Kamm scheren", Betreiber).
 *
 * Gerechnet aus den geladenen Wochen — höchstens ein Jahr (T125) —, gespeichert
 * wird nichts. Gemessen wird so, wie die Automatik verteilt (`waehler` in
 * planung/waehler.ts); sonst zeigte die Seite eine andere Gerechtigkeit als die, nach
 * der verteilt wird:
 *
 *  - **Gezählt wird jeder Platz, der eine Zusage kennt** (`platzMitZusage`):
 *    ohne Kreisaufseher, ohne die Gruppen der Reinigung, nur in
 *    Zusammenkünften, die stattfanden (T30) — und ohne das Gedächtnismahl
 *    (`reihumGeplant`): Einmal im Jahr, von Hand und nach eigenen Regeln besetzt,
 *    sagt es nichts darüber, wen die Planung übersieht.
 *  - **Der öffentliche Vortrag** zählt nicht, ob Gastredner oder eigener
 *    Redner (`isSpeakerRole`) — Betreiber 17.10.2026: „man hat so selten einen
 *    Vortrag in der eigenen Versammlung". Er trägt `vortrag` wie der Vortrag
 *    unter „Schätze"; gezählt, stünde er dort mit.
 *  - **Was dem Vorsitz folgt** (Anfangsgebet, am Wochenende das Lesen des
 *    Wachtturms, Vortrag des Vorsitzenden, `folgtDemVorsitzIn`), zählt nicht,
 *    solange es der Vorsitzende selbst hat: Es kam mit dem Vorsitz. Spricht ein
 *    anderer das Anfangsgebet oder liest ein anderer, zählt es — ebenso das
 *    Lesen des Vorsitzenden, der das Studium selbst leitet.
 *  - **Der feste Wachtturm-Studium-Leiter** zählt nicht, solange die
 *    Versammlung einen hat (`wtLeiterZuerst`): Der Platz rotiert nicht.
 *  - **Absagen zählen nach derselben Regel** (`zaehltDerPlatz`): Eine Absage
 *    auf einem Platz, der selbst nicht zählt, höbe den Anteil ihres Bereichs
 *    ohne Grund (Review 17.10.2026).
 *  - **Erwartet** ist, was auf jemanden käme, wenn **jeder Platz** gleich auf
 *    alle verteilt wäre, die ihn in dieser Zusammenkunft hätten haben können:
 *    die den Bereich haben, da sind, schon dabei sind und nicht auf einem
 *    festen Platz stehen (`grundlage`) — und den Bereich da schon hatten
 *    (`Person.privSeit`). Verglichen wird damit nur, was sie ab diesem Tag
 *    hatte; eine Einteilung davor oder in einem Bereich, den sie nicht hat,
 *    zählt nicht gegen sie.
 *  - **Hilfsdienste** vergibt die Automatik nach der Gesamtlast (`byTotal`):
 *    Wer viele Aufgaben hat, bekommt weniger. Verglichen wird dort deshalb die
 *    Summe aus Aufgaben und Hilfsdiensten.
 *
 * **Die Jahresprobe vom 18.10.2026** (ein Jahr echter Daten, intern gerechnet)
 * fand rund ein Drittel Fehlalarme; daher stammen die feste Rolle in der
 * Erwartung, „dabei seit" und dies: **Wartezeiten und Engpässe rechnen über
 * das ganze Jahr.** Gewartet
 * wird seit dem letzten Mal, nicht seit Beginn eines Fensters, und der übliche
 * Abstand ist eine Eigenschaft des Bereichs — in kürzeren Fenstern gemessen war
 * er zu kurz und hing von deren Länge ab (Gebet 9, 7 und 2,5 Wochen bei 12, 6
 * und 3 Monaten statt gerechneter 18). Seit dem 31.10.2026 rechnet alles über
 * das Jahr (`JAHR_WOCHEN`).
 *
 * Alles hier ist rein: Eingabe sind die Daten der App, Ausgabe Zahlen je
 * Person-Id und Bereichsschlüssel. Namen und Beschriftungen setzt die Ansicht.
 */

import { schluesselTeile } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { istAbwesend, type AbsenceSet } from './absence'
import { KEINE_EINSCHRAENKUNGEN, warZugelassen } from './einschraenkungen'
import { reihumGeplant } from './gedaechtnismahl'
import { idAufloeser, isGuestRole, isQualified, isSpeakerRole, istArt, istAusgefallen, MEETING_TABS, qualifiziertSeit } from './helpers'
import { meetingOffset, montagVon, tagNach, versatzAbMontag, wochenZwischen } from './meeting-dates'
import { allePlaetze, leerVorOrt, platzKey, platzMitZusage, type Platz } from './plaetze'
import { folgtDemVorsitzIn, vorsitzPlatz } from './planung/vorsitz'
import { bereichVon } from './planung/zuteilen'
import type { Absage, Einschraenkungen, FsInstance, Group, Gruppenbesuch, MeetingKey, MeetingTimes, Person, Service, Week } from './types'

/**
 * **Die Auswertung blickt ein Jahr zurück** — immer. Bis zum 31.10.2026 gab es
 * dazu sechs und drei Monate zur Wahl. Mit den echten Daten zeigten drei
 * Monate niemanden zu oft oder zu selten (zu kleine Zahlen für
 * `MINDESTABSTAND`), und 13 von 14 Hinweisen rechneten ohnehin übers Jahr:
 * Wartezeiten, Engpässe, die Pflege der Bereiche („Zeitraum-Umschalter
 * streichen", Betreiber).
 */
export const JAHR_WOCHEN = 52

/** Mehr als die Hälfte über der Erwartung ist „zu oft", weniger als die Hälfte „zu selten". */
export const OBERE_GRENZE = 1.5
export const UNTERE_GRENZE = 0.5
/** … und dazu mindestens so viele daneben — sonst ist eine 2 bei erwarteten 1 schon „zu oft". */
export const MINDESTABSTAND = 3

/** Ist der Bereich ein Hilfsdienst (`svc:<dienst>`, `serviceQualKey`)? */
export function istHilfsdienstBereich(bereich: string): boolean {
  return bereich.startsWith('svc:')
}

export function median(werte: readonly number[]): number | null {
  if (werte.length === 0) return null
  const s = [...werte].sort((x, y) => x - y)
  const mitte = Math.floor(s.length / 2)
  return s.length % 2 ? s[mitte]! : (s[mitte - 1]! + s[mitte]!) / 2
}

/* ---- Grundlage: wer hatte wann welchen Platz ------------------------------ */

/** Ein gezählter Platz: wer, wann, in welchem Bereich. */
export interface Einteilung {
  pid: string
  /** Index der Woche in `weeks`. */
  wi: number
  /** Montag der Woche (ISO). */
  start: string
  tab: MeetingKey
  /** Der Aufgabenbereich (`bereichVon`) — `null` für einen Platz ohne (Altbestand ohne `bereichsKey`). */
  bereich: string | null
  hilfsdienst: boolean
}

export interface Zeitfenster {
  /** Erster Montag im Zeitraum (ISO). */
  von: string
  /** Montag der laufenden Woche (ISO) — er gehört nicht mehr dazu. */
  bis: string
  /** Die Indizes der Wochen im Zeitraum, aufsteigend. */
  wochen: number[]
  /** Ihre Montage (ISO), in derselben Reihenfolge — für die Felder je Woche. */
  montage: string[]
  /** Der Tag, für den gerechnet wird (ISO) — die Wochen einer Person trennen daran Gehaltenes von Geplantem. */
  heute: string
}

/**
 * **Die abgeschlossenen Wochen eines Zeitraums** — bis vor die laufende Woche:
 * Was noch kommt, ist geplant, nicht gehalten.
 */
export function zeitfenster(weeks: readonly Week[], anzahlWochen: number, heute: string): Zeitfenster {
  const bis = montagVon(heute)
  const von = tagNach(bis, -7 * anzahlWochen)
  const wochen: number[] = []
  const montage: string[] = []
  weeks.forEach((w, wi) => {
    if (w.start < von || w.start >= bis) return
    wochen.push(wi)
    montage.push(w.start)
  })
  return { von, bis, wochen, montage, heute }
}

/** Eine gezählte Absage: wer und in welchem Bereich — `null`, wenn es den Platz nicht mehr gibt. */
export interface AbsageEinteilung {
  pid: string
  bereich: string | null
  /** Index der Woche in `weeks` — die Wochen einer Person zeigen die Absage an ihrem Platz. */
  wi: number
  /** Die Zusammenkunft — `null` beim Treffpunkt, der keine ist. */
  tab: MeetingKey | null
}

/** Der Bereich, unter dem ein abgesagter Treffpunkt zählt (`p.priv.treffpunkt`). */
export const TREFFPUNKT_BEREICH = 'treffpunkt'

/** Erwartet je Bereich und Person: Bereich → Person-Id → Plätze. */
export type Erwartung = ReadonlyMap<string, ReadonlyMap<string, number>>

export interface Grundlage {
  fenster: Zeitfenster
  einteilungen: Einteilung[]
  /**
   * Besetzte, gezählte Plätze je Bereich — bei einem Bereich, den niemand hat,
   * auch die offenen: Er bliebe sonst unsichtbar, obwohl er am dringendsten fehlt.
   */
  plaetze: ReadonlyMap<string, number>
  /** Zusammenkünfte, die im Zeitraum stattfanden. */
  zusammenkuenfte: number
  /** Je Person: in wie vielen davon sie da und schon dabei war. */
  verfuegbar: ReadonlyMap<string, number>
  /**
   * **Erwartet je Bereich und Person** — Platz für Platz: Jeder gezählte Platz
   * verteilt sich gleich auf alle, die ihn in seiner Zusammenkunft hätten
   * haben können. Wer im Bereich nie in Frage kam, fehlt.
   */
  erwartet: Erwartung
  /**
   * Je Person die Zusammenkünfte (`montag|tab`), in denen sie eingeteilt werden
   * konnte: da, schon dabei, ohne festen Platz, von keiner Einschränkung
   * ausgeschlossen. Nur diese Wochen zählen zur Wartezeit.
   */
  einteilbar: ReadonlyMap<string, ReadonlySet<string>>
  /** Die Montage der Wochen im Zeitraum, in denen wenigstens eine Zusammenkunft stattfand. */
  gehalten: readonly string[]
  /**
   * Was ab der laufenden Woche schon eingeteilt ist, gezählt wie die
   * Zuteilungen: Wer im Bereich schon geplant ist, wartet nicht.
   */
  geplant: Einteilung[]
  /** Die Absagen im Zeitraum (T126, aufgezeichnet seit 17.10.2026). */
  absagen: AbsageEinteilung[]
}

/**
 * **Zählt dieser Platz als Zuteilung — gleich, wer ihn hält?** Eine Regel für
 * die Zuteilungen und für die Absagen (siehe Kopf): der öffentliche Vortrag
 * nicht, die Reinigung nicht (sie geht an Gruppen), der Leiter des
 * Wachtturm-Studiums nicht, solange die Versammlung einen festen hat. Was dem
 * Vorsitz folgt, hängt dazu an der Person — das prüft `grundlage`.
 */
function zaehltDerPlatz(platz: Platz, festerLeiter: boolean): boolean {
  if (platz.art === 'helper') return !platz.svc.groups
  if (isSpeakerRole(platz.slot.rolle)) return false
  return !(festerLeiter && platz.art === 'programm' && istArt(platz.section, 'wtStudium') && platz.slot.rolle === 'Leiter')
}

/** Der Vorsitz einer Zusammenkunft: wer ihn hat und unter welchem Schlüssel. */
interface VorsitzDerZusammenkunft {
  pid: string | undefined
  key: string | null
}

/**
 * Ein Platz, wie ihn eine Absage braucht: sein Bereich — und der Vorsitz, wenn
 * der Platz ihm folgt. Im Verzeichnis steht `null` für einen Platz, der nicht
 * zählt (`zaehltDerPlatz`).
 */
interface PlatzFuerAbsagen {
  bereich: string | null
  vorsitz: VorsitzDerZusammenkunft | null
}

/**
 * **Seit wann eine Person dabei ist** (Jahresprobe 18.10.2026): der Montag der
 * ersten Woche, in der sie irgendwo stand — auf einem Platz, gezählt oder
 * nicht, als Leiter eines Treffpunkts oder mit einer Absage —, über alle
 * geladenen Wochen vor der laufenden (`bis`). Vorher wird von ihr nichts
 * erwartet: Ein zugezogener Ältester stand sonst für die Monate vor seinem
 * Umzug unter „zu selten" und „einseitig".
 *
 * Wer nie irgendwo stand, ist von Anfang an dabei — sonst fiele niemand auf,
 * den die Planer nie eingeteilt haben. Auch nicht, wer erst geplant ist: Wen
 * der Planer auf „Lange Wartezeit" hin einteilt, der steht dort als „geplant",
 * statt rückwirkend aus der Rechnung zu fallen. Der Preis (vom Betreiber so
 * gewählt): Wer lange übersehen und dann einmal eingeteilt wurde, gilt erst ab
 * da als dabei.
 */
function dabeiSeit(
  weeks: readonly Week[],
  fsWeeks: readonly (readonly FsInstance[])[],
  persons: readonly Person[],
  services: readonly Service[],
  absagen: readonly Absage[],
  bis: string,
): Map<string, string> {
  const wer = idAufloeser(persons)
  const bekannt = new Set(persons.map((p) => p.id))
  const seit = new Map<string, string>()
  const merken = (pid: string | undefined, montag: string): void => {
    if (!pid || !bekannt.has(pid) || montag >= bis) return
    const bisher = seit.get(pid)
    if (bisher === undefined || montag < bisher) seit.set(pid, montag)
  }
  weeks.forEach((week, wi) => {
    for (const tab of MEETING_TABS) {
      if (istAusgefallen(week, tab)) continue
      for (const platz of allePlaetze(week[tab], services)) merken(wer(platz.slot), week.start)
    }
    for (const inst of fsWeeks[wi] ?? []) if (!inst.lext) merken(inst.lpid, week.start)
  })
  for (const a of absagen) {
    const teile = schluesselTeile(a.taskKey)
    if (teile) merken(a.personId, teile.woche)
  }
  return seit
}

/**
 * **Seit welcher Woche eine Person den Bereich hat** (T226) — der Montag des
 * Tages, an dem er dazukam (`qualifiziertSeit`); `null`, wo die App es nicht
 * weiß: Bereiche von vor dem 1.12.2026.
 */
export function bereichSeit(p: Person, bereich: string): string | null {
  const tag = qualifiziertSeit(p, [bereich])
  return tag ? montagVon(tag) : null
}

/** Hatte die Person den Bereich in der Woche dieses Montags schon? */
function hatBereichAm(p: Person, bereich: string, montag: string): boolean {
  if (!isQualified(p, bereich)) return false
  const seit = bereichSeit(p, bereich)
  return seit === null || seit <= montag
}

/**
 * Jeder gezählte Platz einer Zusammenkunft verteilt sich gleich auf alle, die
 * ihn hätten haben können (`frei`) und den Bereich da schon hatten. Hat ihn
 * keiner, kommt er auf niemanden — er bleibt trotzdem ein Platz des Bereichs.
 */
function erwartungVerteilen(montag: string, plaetze: readonly Einteilung[], frei: readonly Person[], erwartet: Map<string, Map<string, number>>): void {
  const jeBereich = new Map<string, number>()
  for (const e of plaetze) if (e.bereich) jeBereich.set(e.bereich, (jeBereich.get(e.bereich) ?? 0) + 1)
  for (const [bereich, anzahl] of jeBereich) {
    const kandidaten = frei.filter((p) => hatBereichAm(p, bereich, montag))
    if (kandidaten.length === 0) continue
    const je = erwartet.get(bereich) ?? new Map<string, number>()
    for (const p of kandidaten) je.set(p.id, (je.get(p.id) ?? 0) + anzahl / kandidaten.length)
    erwartet.set(bereich, je)
  }
}

export function grundlage(eingabe: {
  weeks: readonly Week[]
  /** Die Treffpunkte je Woche, parallel zu `weeks` — für „dabei seit". */
  fsWeeks?: readonly (readonly FsInstance[])[]
  persons: readonly Person[]
  services: readonly Service[]
  abwesend: AbsenceSet
  fenster: Zeitfenster
  /** Absagen (T126) — wer welchen Platz abgesagt hat, auch wenn er neu besetzt ist. */
  absagen?: readonly Absage[]
  /** Wer nur alle vier Wochen kann, wartet in den drei dazwischen nicht. */
  einschraenkungen?: Einschraenkungen
}): Grundlage {
  const { weeks, persons, services, abwesend, fenster, einschraenkungen = KEINE_EINSCHRAENKUNGEN } = eingabe
  const liste = eingabe.absagen ?? []
  const wer = idAufloeser(persons)
  const bekannt = new Set(persons.map((p) => p.id))
  const festerLeiter = persons.some((p) => p.priv.wtLeiter)
  const seit = dabeiSeit(weeks, eingabe.fsWeeks ?? [], persons, services, liste, fenster.bis)
  const verfuegbar = new Map<string, number>(persons.map((p) => [p.id, 0]))
  const erwartet = new Map<string, Map<string, number>>()
  const einteilbar = new Map<string, Set<string>>()
  const gehalten: string[] = []
  // Jeder Platz über seinen Schlüssel — für die Absagen, die nur den Schlüssel
  // kennen. Auch ein leerer: Hat der Planer den Absagenden nur ausgetragen,
  // steht dort noch niemand, der Bereich ist trotzdem der des Platzes. Die
  // Woche jedes Montags im Zeitraum dazu.
  const platzJeSchluessel = new Map<string, PlatzFuerAbsagen | null>()
  const wocheJeMontag = new Map<string, number>()
  let zusammenkuenfte = 0

  /**
   * Die gezählten Plätze einer Zusammenkunft, die stattfindet, nach `ziel` —
   * zurück kommt, wer dort auf einem Platz steht, der nicht zählt. Nach
   * `offen` die Bereiche der Plätze, die noch jemand besetzen müsste.
   */
  const zaehlen = (week: Week, wi: number, tab: MeetingKey, ziel: Einteilung[], offen?: string[]): Set<string> => {
    const meeting = week[tab]
    const vorsitzSlot = vorsitzPlatz(meeting)
    const vorsitz: VorsitzDerZusammenkunft = { pid: wer(vorsitzSlot), key: null }
    const fest = new Set<string>()
    for (const platz of allePlaetze(meeting, services)) {
      const key = platzKey(platz, week.start, tab)
      if (vorsitzSlot && platz.slot === vorsitzSlot) vorsitz.key = key
      if (!zaehltDerPlatz(platz, festerLeiter)) {
        platzJeSchluessel.set(key, null)
        const pid = wer(platz.slot)
        if (pid && bekannt.has(pid)) fest.add(pid)
        continue
      }
      const bereich = bereichVon(platz) ?? null
      const folgt = platz.art === 'programm' && folgtDemVorsitzIn(meeting, platz.section, platz.slot)
      platzJeSchluessel.set(key, { bereich, vorsitz: folgt ? vorsitz : null })
      if (bereich && !platz.slot?.name && !leerVorOrt(meeting, platz) && !isGuestRole(platz.slot?.rolle)) offen?.push(bereich)
      if (!platzMitZusage(platz)) continue
      const pid = wer(platz.slot)
      // Was dem Vorsitz folgt und der Vorsitzende selbst hat, kam mit dem Vorsitz.
      if (!pid || !bekannt.has(pid) || (folgt && pid === vorsitz.pid)) continue
      ziel.push({ pid, wi, start: week.start, tab, bereich, hilfsdienst: platz.art === 'helper' })
    }
    return fest
  }

  const einteilungen: Einteilung[] = []
  const offen: string[] = []
  for (const wi of fenster.wochen) {
    const week = weeks[wi]
    if (!week) continue
    wocheJeMontag.set(week.start, wi)
    let stattgefunden = false
    for (const tab of MEETING_TABS) {
      if (!reihumGeplant(week, tab)) continue
      stattgefunden = true
      zusammenkuenfte++
      const hier: Einteilung[] = []
      // Wer auf einem festen Platz steht (der feste Studienleiter, der eigene
      // Redner), kann in dieser Zusammenkunft nichts anderes übernehmen — von
      // ihm wird dort nichts erwartet (Jahresprobe: Der feste Leiter „wartete
      // lange" auf den Vorsitz am Wochenende).
      const fest = zaehlen(week, wi, tab, hier, offen)
      einteilungen.push(...hier)
      const frei: Person[] = []
      for (const p of persons) {
        if (istAbwesend(abwesend, p.id, wi, tab)) continue
        const ab = seit.get(p.id)
        if (ab !== undefined && week.start < ab) continue
        verfuegbar.set(p.id, (verfuegbar.get(p.id) ?? 0) + 1)
        if (fest.has(p.id)) continue
        // Erwartet wird von einem Eingeschränkten so viel wie von jedem: In seinen
        // Wochen holt die Automatik bei ihm nach. Zählten hier nur sie, wäre er
        // damit „zu oft" dran.
        frei.push(p)
        if (!warZugelassen(einschraenkungen, p.id, week.start, tab)) continue
        const menge = einteilbar.get(p.id) ?? new Set<string>()
        menge.add(`${week.start}|${tab}`)
        einteilbar.set(p.id, menge)
      }
      erwartungVerteilen(week.start, hier, frei, erwartet)
    }
    if (stattgefunden) gehalten.push(week.start)
  }
  const plaetze = new Map<string, number>()
  for (const e of einteilungen) if (e.bereich) plaetze.set(e.bereich, (plaetze.get(e.bereich) ?? 0) + 1)
  for (const bereich of offen) if (!persons.some((p) => isQualified(p, bereich))) plaetze.set(bereich, (plaetze.get(bereich) ?? 0) + 1)

  // Ab der laufenden Woche, was schon eingeteilt ist — nach derselben Regel.
  const geplant: Einteilung[] = []
  weeks.forEach((week, wi) => {
    if (week.start < fenster.bis) return
    for (const tab of MEETING_TABS) if (reihumGeplant(week, tab)) zaehlen(week, wi, tab, geplant)
  })

  // Gezählt wird eine Absage in einer Zusammenkunft, die stattfand, von einer
  // Person der Versammlung, auf einem Platz, der zählt — wie die Zuteilungen.
  // Ein Treffpunkt zählt unter „Treffpunkte leiten"; seine Woche reicht, den
  // Tag kennen nur die Treffpunkt-Wochen.
  const abgesagt = new Set(liste.map((a) => `${a.personId}|${a.taskKey}`))
  const absagen: AbsageEinteilung[] = []
  for (const a of liste) {
    if (!bekannt.has(a.personId)) continue
    const teile = schluesselTeile(a.taskKey)
    const wi = teile ? wocheJeMontag.get(teile.woche) : undefined
    if (!teile || wi === undefined) continue
    if (teile.art === 'fs') {
      absagen.push({ pid: a.personId, bereich: TREFFPUNKT_BEREICH, wi, tab: null })
      continue
    }
    const week = weeks[wi]
    if (!week || !reihumGeplant(week, teile.tab)) continue
    const platz = platzJeSchluessel.get(a.taskKey)
    if (platz === null) continue
    // Was dem Vorsitz folgt, sagt der Vorsitzende mit dem Vorsitz ab: Er hat
    // ihn noch, oder er hat ihn mit abgesagt (dann sitzt dort ein anderer).
    // Gezählt ist es mit der Absage des Vorsitzes.
    const vorsitz = platz?.vorsitz
    if (vorsitz && (vorsitz.pid === a.personId || (vorsitz.key !== null && abgesagt.has(`${a.personId}|${vorsitz.key}`)))) continue
    // Einen Platz, den es nicht mehr gibt, zählt die Person — ein Bereich ist nicht zu sagen.
    absagen.push({ pid: a.personId, bereich: platz?.bereich ?? null, wi, tab: teile.tab })
  }
  return { fenster, einteilungen, plaetze, zusammenkuenfte, verfuegbar, erwartet, einteilbar, gehalten, geplant, absagen }
}

/** Was auf die Person in diesem Bereich erwartet wurde. */
function erwartetVon(g: Grundlage, bereich: string, pid: string): number {
  return g.erwartet.get(bereich)?.get(pid) ?? 0
}

/** Die Bereiche mit Plätzen im Zeitraum, die eine Person hat. */
function bereicheVon(g: Grundlage, p: Person): string[] {
  return [...g.plaetze.keys()].filter((b) => isQualified(p, b))
}

/** Die Einteilungen je Person — einmal gruppiert, statt je Person über alle zu laufen. */
function einteilungenJePerson(g: Grundlage): Map<string, Einteilung[]> {
  const out = new Map<string, Einteilung[]>()
  for (const e of g.einteilungen) {
    const liste = out.get(e.pid)
    if (liste) liste.push(e)
    else out.set(e.pid, [e])
  }
  return out
}

/* ---- Zu oft, zu selten ----------------------------------------------------- */

/**
 * Was verglichen wird: die Aufgaben, oder alles mit den Hilfsdiensten. Die
 * Schulungsaufgaben allein verglich die Seite bis zur Jahresprobe auch — bei
 * Erwartungen von ein bis vier im Jahr meldete das nie etwas.
 *
 * Seit T226 steht der Vergleich nicht mehr als Liste da: Er entscheidet nur,
 * wer insgesamt über seiner Erwartung liegt und deshalb nicht „übersehen" ist
 * (`ueberDerErwartung`); die Person zeigt je Bereich die Lage (`lageVon`).
 */
export type Vergleich = 'aufgaben' | 'hilfsdienste'
export type Lage = 'oft' | 'rahmen' | 'selten'

export interface VerteilungsZeile {
  pid: string
  /** Gezählte Zuteilungen in den eigenen Bereichen — bei den Hilfsdiensten samt Aufgaben. */
  n: number
  erwartet: number
  lage: Lage
}

export interface Verteilung {
  vergleich: Vergleich
  oft: VerteilungsZeile[]
  rahmen: VerteilungsZeile[]
  selten: VerteilungsZeile[]
}

/** Liegt `n` bei dieser Erwartung über, in oder unter dem Üblichen? */
export function lageVon(n: number, erwartet: number): Lage {
  if (n > OBERE_GRENZE * erwartet && n - erwartet >= MINDESTABSTAND) return 'oft'
  if (n < UNTERE_GRENZE * erwartet && erwartet - n >= MINDESTABSTAND) return 'selten'
  return 'rahmen'
}

function gehoertZumVergleich(bereich: string, vergleich: Vergleich): boolean {
  return vergleich === 'hilfsdienste' || !istHilfsdienstBereich(bereich)
}

export function verteilung(g: Grundlage, persons: readonly Person[], vergleich: Vergleich): Verteilung {
  const jePerson = einteilungenJePerson(g)
  const zeilen: VerteilungsZeile[] = []
  for (const p of persons) {
    const bereiche = bereicheVon(g, p)
    // Wer im Vergleich mitzählt: bei den Hilfsdiensten, wer einen hat; sonst, wer einen Bereich des Vergleichs hat.
    const dabei = vergleich === 'hilfsdienste' ? bereiche.some(istHilfsdienstBereich) : bereiche.some((b) => gehoertZumVergleich(b, vergleich))
    if (!dabei) continue
    let n = 0
    for (const e of jePerson.get(p.id) ?? []) {
      // Ist und Erwartung zählen ab demselben Tag. Eine Einteilung in einem
      // Bereich, den die Person nicht hat, zeigt `personBild` hinten.
      if (!e.bereich || !gehoertZumVergleich(e.bereich, vergleich) || !hatBereichAm(p, e.bereich, e.start)) continue
      n++
    }
    let summe = 0
    for (const b of bereiche) if (gehoertZumVergleich(b, vergleich)) summe += erwartetVon(g, b, p.id)
    zeilen.push({ pid: p.id, n, erwartet: summe, lage: lageVon(n, summe) })
  }
  const verhaeltnis = (z: VerteilungsZeile): number => (z.erwartet > 0 ? z.n / z.erwartet : z.n)
  const nach = (lage: Lage) => zeilen.filter((z) => z.lage === lage)
  return {
    vergleich,
    oft: nach('oft').sort((a, b) => verhaeltnis(b) - verhaeltnis(a)),
    rahmen: nach('rahmen').sort((a, b) => b.n - a.n || b.erwartet - a.erwartet),
    selten: nach('selten').sort((a, b) => verhaeltnis(a) - verhaeltnis(b)),
  }
}

/** Wer im Vergleich über seiner Erwartung liegt. */
function ueberDerErwartung(v: Verteilung): Set<string> {
  return new Set([...v.oft, ...v.rahmen, ...v.selten].filter((z) => z.n > z.erwartet).map((z) => z.pid))
}

/* ---- Engpässe -------------------------------------------------------------- */

export interface Engpass {
  bereich: string
  /** Die gezählten Plätze des Bereichs. */
  plaetze: number
  /**
   * Die Wochen, auf die sie sich verteilen: ab der ersten mit einem Platz des
   * Bereichs, jede, in der eine Zusammenkunft stattfand. Ab der ersten, weil
   * die App einen Bereich oft erst ab einem Tag kennt — aus New World
   * Scheduler kamen die Hilfsdienste fünf Monate zurück, das Programm zehn.
   */
  wochen: number
  jeWoche: number
  /** Wer den Bereich hat und wenigstens einmal für einen Platz in Frage kam. */
  personen: number
  /** Alle wie viele Wochen jeder dran wäre — `null`, wenn niemand den Bereich hat. */
  abstand: number | null
  /** Wie oft jeder im Jahr dran wäre — `null`, wenn niemand den Bereich hat. */
  jePersonJahr: number | null
}

/**
 * **Wie knapp ein Bereich ist** (Jahresprobe 18.10.2026): Plätze je Woche gegen
 * die Personen, die ihn haben. Ton und Video mit acht Personen heißt: jeder
 * alle fünf Wochen, zehnmal im Jahr. Der Abstand ist zugleich der übliche
 * Abstand der Wartezeiten.
 */
export function engpass(g: Grundlage, bereich: string): Engpass | null {
  const plaetze = g.plaetze.get(bereich) ?? 0
  if (plaetze === 0) return null
  let erste: string | null = null
  for (const e of g.einteilungen) if (e.bereich === bereich && (erste === null || e.start < erste)) erste = e.start
  const ab = erste ?? g.fenster.von
  const wochen = Math.max(1, g.gehalten.filter((m) => m >= ab).length)
  const jeWoche = plaetze / wochen
  const personen = g.erwartet.get(bereich)?.size ?? 0
  return {
    bereich,
    plaetze,
    wochen,
    jeWoche,
    personen,
    abstand: personen > 0 ? personen / jeWoche : null,
    jePersonJahr: personen > 0 ? (JAHR_WOCHEN * jeWoche) / personen : null,
  }
}

/** Knapp ist ein Bereich, in dem jeder öfter als alle so viele Wochen dran wäre (T139). */
export const KNAPP_UNTER = 4

/**
 * **Ein echter Engpass** (T139): Jeder wäre öfter als alle `KNAPP_UNTER` Wochen
 * dran, oder niemand hat den Bereich. Gerundet wie der Abstand, der daneben
 * steht — sonst stünde „Abstand: 4 Wochen" unter den knappen. Bis zum
 * 24.10.2026 standen alle Bereiche da, auch einer, in dem jeder nur alle
 * vierzehn Wochen dran ist („Engpassanalyse – macht das eventuell sinn",
 * Betreiber).
 */
export function istKnapp(e: Engpass): boolean {
  return e.abstand === null || Math.round(e.abstand) < KNAPP_UNTER
}

/** Fast knapp ist ein Bereich, in dem jeder öfter als alle so viele Wochen dran wäre. */
export const FAST_KNAPP_UNTER = 6

/**
 * **Fast knapp** (31.10.2026): noch nicht knapp, aber jeder wäre öfter als alle
 * `FAST_KNAPP_UNTER` Wochen dran — die Frühwarnung. Mit den echten Daten
 * stand kein Bereich unter „knapp", Ton und Video (alle 4,4 Wochen) und die
 * Mikrofone (4,6) aber knapp darüber, und das sah man nirgends.
 */
export function istFastKnapp(e: Engpass): boolean {
  return !istKnapp(e) && e.abstand !== null && Math.round(e.abstand) < FAST_KNAPP_UNTER
}

/** Alle Bereiche mit Plätzen, die knappsten zuerst — ohne Personen ganz vorn. */
export function engpaesse(g: Grundlage): Engpass[] {
  return [...g.plaetze.keys()]
    .flatMap((b) => engpass(g, b) ?? [])
    .sort((a, b) => (a.abstand ?? -1) - (b.abstand ?? -1) || b.jeWoche - a.jeWoche || a.bereich.localeCompare(b.bereich))
}

/* ---- Wartezeiten ----------------------------------------------------------- */

export interface Warten {
  pid: string
  /** Wochen seit dem letzten Mal bis zur laufenden Woche — `null`: im Jahr nie dran. */
  wochen: number | null
  /**
   * Die Wochen der Wartezeit, in denen die Person nicht eingeteilt werden
   * konnte: abwesend, keine Zusammenkunft, ein fester Platz, noch nicht dabei,
   * eine Einschränkung.
   */
  nichtEinteilbar: number
  /**
   * Die Wartezeit, wie sie zählt: nur Wochen, in denen die Person hätte
   * drankommen können — seit dem letzten Mal, frühestens seit sie den Bereich
   * hat; wer im Jahr nie dran war und keinen Tag hat, seit der ersten Woche des
   * Bereichs (`wartezeitSeit`). Danach wird sortiert und entschieden.
   */
  wartend: number
  /** Montag der Woche des letzten Mals (ISO). */
  zuletzt: string | null
  /** Der Tag, seit dem die Person den Bereich hat (`qualifiziertSeit`) — `null`, wo die App es nicht weiß. */
  seit: string | null
  /** Montag der nächsten Woche, in der die Person im Bereich schon eingeteilt ist — wer geplant ist, wartet nicht. */
  geplant: string | null
  /** Liegt die Person über das Jahr insgesamt über ihrer Erwartung? Dann wartet sie nicht. */
  ueber: boolean
  /** Wartet mehr als `LANGE_AB`-mal so lange wie üblich: übersehen. */
  lange: boolean
  /**
   * Im Jahr nie dran, und die App weiß nicht, seit wann die Person den Bereich
   * hat — und das länger als `LANGE_AB`-mal den üblichen Abstand: neu im
   * Bereich, oder stimmt der Bereich nicht mehr? Nie zugleich `lange`.
   */
  nieDran: boolean
}

export interface Wartezeiten {
  bereich: string
  /**
   * Der übliche Abstand zwischen zwei Malen derselben Person, in Wochen: die
   * Personen mit dem Bereich geteilt durch die Plätze je Woche (`engpass`) —
   * `null`, wenn niemand den Bereich hat.
   */
  ueblich: number | null
  warten: Warten[]
}

/** Länger als doppelt so lange wie üblich ist „wartet lange". */
export const LANGE_AB = 2

/**
 * **Wie lange jemand wartet** — für die Wartezeiten je Bereich und für die
 * Schüler dieselbe Rechnung: seit dem letzten Mal (Montag) bis in die laufende
 * Woche; ohne ein letztes Mal seit `anfang`, dessen Woche mitzählt. Kam der
 * Bereich später dazu (`seit`, ein Tag), erst ab dessen Woche — in ihr hätte man
 * drankommen können. Wochen, in denen die Person nicht eingeteilt werden konnte
 * (`einteilbar`: abwesend, keine Zusammenkunft, ein fester Platz, eine
 * Einschränkung), zählen nicht.
 */
export function wartezeitSeit(
  g: Grundlage,
  { zuletzt, anfang, seit, einteilbar }: { zuletzt: string | null; anfang: string; seit: string | null; einteilbar: (montag: string) => boolean },
): { wartend: number; nichtEinteilbar: number } {
  const vomLetzten = zuletzt ?? tagNach(anfang, -7)
  const abBereich = seit === null ? null : tagNach(montagVon(seit), -7)
  const ab = abBereich !== null && abBereich > vomLetzten ? abBereich : vomLetzten
  const nichtEinteilbar = g.fenster.montage.filter((m) => m > ab && !einteilbar(m)).length
  return { wartend: wochenZwischen(ab, g.fenster.bis) - nichtEinteilbar, nichtEinteilbar }
}

/**
 * **Wer wie lange wartet** — gerechnet über die Grundlage des Jahres, je
 * Bereich für sich. Gelistet ist, wer den Bereich hat und im Jahr wenigstens
 * einmal für einen Platz in Frage kam. Wer insgesamt über seiner Erwartung
 * liegt (`ueberErwartung`), wartet nicht: Die vielbeschäftigten Ältesten
 * „warteten lange" auf ein Gebet.
 */
export function wartezeiten(g: Grundlage, persons: readonly Person[], bereich: string, ueberErwartung: ReadonlySet<string> = new Set()): Wartezeiten {
  const ueblich = engpass(g, bereich)?.abstand ?? null
  const zuletztJe = new Map<string, string>()
  // In welchen Zusammenkünften der Bereich Plätze hat — nur dort konnte man auf ihn warten.
  const tabs = new Set<MeetingKey>()
  let erste: string | null = null
  for (const e of g.einteilungen) {
    if (e.bereich !== bereich) continue
    tabs.add(e.tab)
    if (erste === null || e.start < erste) erste = e.start
    const bisher = zuletztJe.get(e.pid)
    if (bisher === undefined || e.start > bisher) zuletztJe.set(e.pid, e.start)
  }
  const qualifiziert = persons.filter((p) => isQualified(p, bereich) && g.erwartet.get(bereich)?.has(p.id))
  const tabListe = [...tabs]
  /** Konnte die Person in der Woche dieses Montags einen Platz des Bereichs bekommen? */
  const einteilbar = (pid: string, montag: string): boolean => {
    const menge = g.einteilbar.get(pid)
    return menge !== undefined && tabListe.some((tab) => menge.has(`${montag}|${tab}`))
  }
  // Die nächste Woche, in der jemand im Bereich schon eingeteilt ist.
  const geplantAb = new Map<string, string>()
  for (const e of g.geplant) {
    if (e.bereich !== bereich) continue
    const bisher = geplantAb.get(e.pid)
    if (bisher === undefined || e.start < bisher) geplantAb.set(e.pid, e.start)
  }
  const warten = qualifiziert
    .map((p): Warten => {
      const zuletzt = zuletztJe.get(p.id) ?? null
      const seit = qualifiziertSeit(p, [bereich])
      // Wer nie dran war, wartet seit der ersten Woche des Bereichs.
      const { wartend, nichtEinteilbar } = wartezeitSeit(g, { zuletzt, anfang: erste ?? g.fenster.von, seit, einteilbar: (m) => einteilbar(p.id, m) })
      const geplant = geplantAb.get(p.id) ?? null
      const ueber = ueberErwartung.has(p.id)
      const ueberfaellig = ueblich !== null && geplant === null && wartend > LANGE_AB * ueblich
      const nieDran = ueberfaellig && zuletzt === null && seit === null
      return {
        pid: p.id,
        wochen: zuletzt === null ? null : wochenZwischen(zuletzt, g.fenster.bis),
        nichtEinteilbar,
        wartend,
        zuletzt,
        seit,
        geplant,
        ueber,
        lange: ueberfaellig && !ueber && !nieDran,
        nieDran,
      }
    })
    // Wer geplant ist, wartet nicht und steht hinten; sonst wer am längsten wartet zuerst.
    .sort(
      (a, b) =>
        Number(a.geplant !== null) - Number(b.geplant !== null) ||
        b.wartend - a.wartend ||
        a.pid.localeCompare(b.pid),
    )
  return { bereich, ueblich, warten }
}

/* ---- Wen haben wir übersehen? ---------------------------------------------- */

/** Eine Person, die in einem Bereich mehr als doppelt so lange wartet wie üblich — in ihrem deutlichsten. */
export interface UebersehenZeile {
  pid: string
  bereich: string
  wartend: number
  ueblich: number
  /** Montag der Woche des letzten Mals — `null`: im Jahr nie dran. */
  zuletzt: string | null
  /** Ohne letztes Mal: seit welchem Tag sie den Bereich hat. */
  seit: string | null
}

/** Eine Person, die in Bereichen ohne bekannten Tag im ganzen Jahr nie dran war. */
export interface NieDranZeile {
  pid: string
  bereiche: string[]
}

export interface Uebersehen {
  lange: UebersehenZeile[]
  nieDran: NieDranZeile[]
}

/**
 * **Wen haben wir übersehen?** (T226) — aus den Wartezeiten je Bereich: wer
 * mehr als doppelt so lange wartet wie dort üblich, je Person einmal, mit dem
 * Bereich, in dem es am deutlichsten ist, das Auffälligste zuerst. Getrennt
 * davon, wer in einem Bereich ohne bekannten Tag im Jahr nie dran war
 * (`nieDran`): neu im Bereich, oder stimmt der Bereich nicht mehr? Das weiß
 * nur der Planer.
 */
export function uebersehen(liste: readonly Wartezeiten[]): Uebersehen {
  const faktor = (z: { wartend: number; ueblich: number }): number => z.wartend / z.ueblich
  const beste = new Map<string, UebersehenZeile>()
  const nie = new Map<string, string[]>()
  for (const w of liste) {
    if (w.ueblich === null) continue
    for (const z of w.warten) {
      if (z.nieDran) nie.set(z.pid, [...(nie.get(z.pid) ?? []), w.bereich])
      if (!z.lange) continue
      const zeile: UebersehenZeile = { pid: z.pid, bereich: w.bereich, wartend: z.wartend, ueblich: w.ueblich, zuletzt: z.zuletzt, seit: z.zuletzt === null ? z.seit : null }
      const bisher = beste.get(z.pid)
      if (!bisher || faktor(zeile) > faktor(bisher)) beste.set(z.pid, zeile)
    }
  }
  return {
    lange: [...beste.values()].sort((a, b) => faktor(b) - faktor(a) || b.wartend - a.wartend || a.pid.localeCompare(b.pid)),
    nieDran: [...nie]
      .map(([pid, bereiche]) => ({ pid, bereiche: [...bereiche].sort() }))
      .sort((a, b) => b.bereiche.length - a.bereiche.length || a.pid.localeCompare(b.pid)),
  }
}

/* ---- Wer käme in Frage? ---------------------------------------------------- */

/**
 * Ab diesem Anteil gilt ein Bereich als verwandt: So viele von denen, die
 * einen Bereich haben, haben ihn auch (Ton und Video: die meisten machen auch
 * die Mikrofone).
 */
export const VERWANDT_AB = 0.5

export interface InFrage {
  /** Der Bereich, den die meisten mit diesem Bereich auch haben. */
  verwandt: string
  /** Wer ihn hat, diesen aber nicht — im Jahr da und Bruder oder Schwester wie die anderen. */
  pids: string[]
}

/**
 * **Wer für einen knappen Bereich in Frage käme** (T226, „Wo brauchen wir
 * mehr Leute?"): der Bereich, den die meisten mit diesem Bereich auch haben —
 * wer jenen hat und diesen nicht, liegt zum Freigeben oder Anlernen am
 * nächsten. Sind alle mit dem Bereich Brüder (oder alle Schwestern), kommen nur
 * solche in Frage. Ohne verwandten Bereich oder ohne jemanden: `null`.
 */
export function inFrage(g: Grundlage, persons: readonly Person[], bereich: string): InFrage | null {
  const haben = persons.filter((p) => isQualified(p, bereich) && g.erwartet.get(bereich)?.has(p.id))
  if (haben.length === 0) return null
  let verwandt: { bereich: string; anteil: number } | null = null
  for (const b of [...g.plaetze.keys()].sort()) {
    if (b === bereich) continue
    const anteil = haben.filter((p) => isQualified(p, b)).length / haben.length
    if (anteil >= VERWANDT_AB && (verwandt === null || anteil > verwandt.anteil)) verwandt = { bereich: b, anteil }
  }
  if (verwandt === null) return null
  const ziel = verwandt.bereich
  const geschlechter = new Set(haben.map((p) => Boolean(p.female)))
  const pids = persons
    .filter(
      (p) =>
        isQualified(p, ziel) &&
        !isQualified(p, bereich) &&
        (g.verfuegbar.get(p.id) ?? 0) > 0 &&
        (geschlechter.size > 1 || geschlechter.has(Boolean(p.female))),
    )
    .map((p) => p.id)
  return pids.length > 0 ? { verwandt: ziel, pids } : null
}

/* ---- Treffpunkte und Gruppenbesuche ---------------------------------------- */

export interface LastZeile {
  pid: string
  n: number
}

/**
 * **Wer die Treffpunkte leitet** — je Leiter, wie oft im Zeitraum, der
 * häufigste zuerst. Ein Leiter, den die App nur als Text kennt (`lext`), zählt
 * nicht: Er ist keine Person der Versammlung. Bis T226 stand das je Gruppe, mit
 * „nie" für jeden, der leiten könnte; jetzt steht nur da, wer leitete.
 */
export function treffpunktLeiter(fsWeeks: readonly (readonly FsInstance[])[], fenster: Zeitfenster, persons: readonly Person[]): LastZeile[] {
  const bekannt = new Set(persons.map((p) => p.id))
  const zahl = new Map<string, number>()
  for (const wi of fenster.wochen) {
    for (const inst of fsWeeks[wi] ?? []) {
      if (!inst.lpid || inst.lext || !bekannt.has(inst.lpid)) continue
      zahl.set(inst.lpid, (zahl.get(inst.lpid) ?? 0) + 1)
    }
  }
  return [...zahl].map(([pid, n]) => ({ pid, n })).sort((a, b) => b.n - a.n || a.pid.localeCompare(b.pid))
}

export interface BesuchStand {
  grp: string
  /** Montag der Woche des letzten Besuchs im Zeitraum — `null`: keiner. */
  zuletzt: string | null
  /** Montag der Woche des nächsten Besuchs ab der laufenden — `null`: keiner geplant. */
  naechster: string | null
}

/** **Wann jede Gruppe besucht wurde** (T226): der letzte Besuch im Zeitraum und der nächste, in der Folge der Gruppen. */
export function gruppenbesuchStand(groups: readonly Group[], besuche: readonly Gruppenbesuch[], fenster: Zeitfenster): BesuchStand[] {
  return groups.map((gr) => {
    const wochen = besuche.filter((b) => b.grp === gr.id).map((b) => b.woche)
    const vorher = wochen.filter((w) => w >= fenster.von && w < fenster.bis).sort()
    const danach = wochen.filter((w) => w >= fenster.bis).sort()
    return { grp: gr.id, zuletzt: vorher.at(-1) ?? null, naechster: danach[0] ?? null }
  })
}

/* ---- Eine Person ----------------------------------------------------------- */

/**
 * **Was eine Zusammenkunft für eine Person war** — ein Feld in ihren Wochen
 * (Entwurf `GWochenbildKalender`, 23.10.2026). Aufgabe und Hilfsdienst in
 * derselben Zusammenkunft sind „beides", dann kommt die Absage vor der
 * Abwesenheit. Bis dahin stand je Woche ein Feld da: Eine Aufgabe verdeckte
 * den Hilfsdienst, und von zwei Hilfsdiensten einer Woche blieb einer (Kachel
 * 32, im Bild 27 graue Felder). Eine ausgefallene Zusammenkunft sagt es — leer
 * sah ein Kongress aus wie eine Woche ohne Aufgabe.
 */
export type FeldArt = 'aufgabe' | 'hilfsdienst' | 'beides' | 'abgesagt' | 'abwesend' | 'ausgefallen' | null

/**
 * Was beim Monat steht: eine Aufgabe oder eine Absage mit ihrem Bereich —
 * `null`, wo keiner zu sagen ist. Ein geleiteter Treffpunkt ist eine Aufgabe
 * im Bereich `TREFFPUNKT_BEREICH` (Betreiber 24.10.2026: „Geleitete dazu").
 */
export interface WochenEintrag {
  art: 'aufgabe' | 'absage'
  bereich: string | null
  /** Steht der Tag noch aus? */
  geplant: boolean
}

/** Eine Woche einer Person: ihre beiden Zusammenkünfte als Felder und was sie darin hatte. */
export interface PersonWoche {
  /** Montag (ISO). */
  start: string
  felder: Record<MeetingKey, FeldArt>
  /**
   * Je Zusammenkunft: Steht sie noch aus? Nach dem Tag, nicht nach der Woche
   * (Betreiber 24.10.2026): Am Donnerstag ist der Dienstag der laufenden Woche
   * gehalten — gezählt wird er in den Kacheln trotzdem erst ab Montag, wie in
   * der ganzen Auswertung. Vorbei ist ein Tag ab dem Tag danach (`istVorbei`).
   */
  geplant: Record<MeetingKey, boolean>
  /** Aufgaben und Absagen in der Folge der Zusammenkünfte, dahinter die Treffpunkte. */
  eintraege: WochenEintrag[]
}

/** Das Feld einer Zusammenkunft, die stattfand: beides vor Aufgabe vor Hilfsdienst vor abgesagt vor abwesend. */
function feldArt(hier: readonly Einteilung[], abgesagt: boolean, abwesend: boolean): FeldArt {
  const aufgabe = hier.some((e) => !e.hilfsdienst)
  const hilfsdienst = hier.some((e) => e.hilfsdienst)
  if (aufgabe && hilfsdienst) return 'beides'
  if (aufgabe) return 'aufgabe'
  if (hilfsdienst) return 'hilfsdienst'
  if (abgesagt) return 'abgesagt'
  return abwesend ? 'abwesend' : null
}

export interface PersonBild {
  pid: string
  /** Aufgaben in den eigenen Bereichen, jeder ab seinem Tag — so, wie „Zu oft, zu selten" sie zählt. */
  aufgaben: number
  erwartetAufgaben: number
  hilfsdienste: number
  /** Zusammenkünfte im Zeitraum, in denen sie abwesend war. */
  abwesend: number
  /** Ihre Absagen im Zeitraum (T126). */
  absagen: number
  /**
   * Je Bereich der Person — und je Bereich, in dem sie ohne ihn eingeteilt war
   * (`hat: false`): wie oft (beim eigenen Bereich ab seinem Tag, wie die
   * Erwartung), wie oft erwartet, das letzte Mal (Montag, ISO) und wie viele
   * Wochen das vor der laufenden war.
   */
  bereiche: { bereich: string; hat: boolean; n: number; erwartet: number; zuletzt: string | null; vorWochen: number | null }[]
  /**
   * Die Wochen des Zeitraums, die älteste zuerst — dahinter die ab der
   * laufenden, bis zur letzten, in der die Person eingeteilt oder abwesend ist
   * oder einen Treffpunkt leitet.
   */
  wochen: PersonWoche[]
}

/** Was die Wochen einer Person außer der Grundlage brauchen: die Treffpunkte (parallel zu `weeks`) und die Tage der Zusammenkünfte. */
export interface PersonUmfeld {
  fsWeeks: readonly (readonly FsInstance[])[]
  zeiten: MeetingTimes
}

export function personBild(
  g: Grundlage,
  weeks: readonly Week[],
  persons: readonly Person[],
  abwesend: AbsenceSet,
  pid: string,
  { fsWeeks, zeiten }: PersonUmfeld,
): PersonBild | null {
  const p = persons.find((x) => x.id === pid)
  if (!p) return null
  const eigene = g.einteilungen.filter((e) => e.pid === pid)
  const ohne = [...new Set(eigene.flatMap((e) => (e.bereich && !isQualified(p, e.bereich) ? [e.bereich] : [])))]
  const bereiche = [...bereicheVon(g, p), ...ohne]
    .map((bereich) => {
      const hier = eigene.filter((e) => e.bereich === bereich)
      const zuletzt = hier.reduce<string | null>((z, e) => (z === null || e.start > z ? e.start : z), null)
      const hat = isQualified(p, bereich)
      return {
        bereich,
        hat,
        n: hat ? hier.filter((e) => hatBereichAm(p, bereich, e.start)).length : hier.length,
        erwartet: erwartetVon(g, bereich, pid),
        zuletzt,
        vorWochen: zuletzt ? wochenZwischen(zuletzt, g.fenster.bis) : null,
      }
    })
    // Die eigenen Bereiche zuerst, darin die meisten zuerst.
    .sort((a, b) => Number(b.hat) - Number(a.hat) || b.n - a.n || b.erwartet - a.erwartet || a.bereich.localeCompare(b.bereich))
  const absagen = g.absagen.filter((a) => a.pid === pid)
  const geplant = g.geplant.filter((e) => e.pid === pid)
  /** Abwesend in einer Zusammenkunft, die in die Rechnung eingeht — nur die zählt. */
  const weg = (week: Week, wi: number, tab: MeetingKey): boolean => reihumGeplant(week, tab) && istAbwesend(abwesend, pid, wi, tab)
  /** Die Treffpunkte, die die Person leitet — ohne Freitext-Leiter, wie `treffpunkte` sie zählt. */
  const geleitet = (wi: number): FsInstance[] => (fsWeeks[wi] ?? []).filter((inst) => inst.lpid === pid && !inst.lext)
  /** Steht der Tag noch aus? In den Wochen des Zeitraums nie; danach ab heute. */
  const steht = (kommendeWoche: boolean, week: Week, versatz: number): boolean => kommendeWoche && tagNach(week.start, versatz) >= g.fenster.heute
  const wocheVon = (wi: number, kommendeWoche: boolean, einteilungen: readonly Einteilung[]): PersonWoche[] => {
    const week = weeks[wi]
    if (!week) return []
    const felder: Record<MeetingKey, FeldArt> = { mid: null, we: null }
    const offen: Record<MeetingKey, boolean> = { mid: false, we: false }
    const eintraege: WochenEintrag[] = []
    for (const tab of MEETING_TABS) {
      if (!reihumGeplant(week, tab)) {
        felder[tab] = 'ausgefallen'
        continue
      }
      offen[tab] = steht(kommendeWoche, week, meetingOffset(week, tab, zeiten))
      const hier = einteilungen.filter((e) => e.wi === wi && e.tab === tab)
      const abgesagt = absagen.filter((a) => a.wi === wi && a.tab === tab)
      for (const e of hier) if (!e.hilfsdienst) eintraege.push({ art: 'aufgabe', bereich: e.bereich, geplant: offen[tab] })
      for (const a of abgesagt) eintraege.push({ art: 'absage', bereich: a.bereich, geplant: false })
      felder[tab] = feldArt(hier, abgesagt.length > 0, weg(week, wi, tab))
    }
    // Ein Treffpunkt ist keine Zusammenkunft: Geleitet oder abgesagt steht er nur beim Monat.
    for (const inst of geleitet(wi)) eintraege.push({ art: 'aufgabe', bereich: TREFFPUNKT_BEREICH, geplant: steht(kommendeWoche, week, versatzAbMontag(inst.wd)) })
    for (const a of absagen) if (a.wi === wi && a.tab === null) eintraege.push({ art: 'absage', bereich: a.bereich, geplant: false })
    return [{ start: week.start, felder, geplant: offen, eintraege }]
  }
  // Was ansteht: ab der laufenden Woche bis zur letzten, in der die Person
  // eingeteilt oder abwesend ist oder einen Treffpunkt leitet — dahinter steht für sie nichts.
  const kommend: number[] = []
  let kommendBis = 0
  weeks.forEach((week, wi) => {
    if (week.start < g.fenster.bis) return
    kommend.push(wi)
    if (geplant.some((e) => e.wi === wi) || geleitet(wi).length > 0 || MEETING_TABS.some((tab) => weg(week, wi, tab))) kommendBis = kommend.length
  })
  let abwesendMal = 0
  for (const wi of g.fenster.wochen) {
    const week = weeks[wi]
    for (const tab of MEETING_TABS) if (week && weg(week, wi, tab)) abwesendMal++
  }
  const aufgabenBereiche = bereiche.filter((b) => b.hat && !istHilfsdienstBereich(b.bereich))
  return {
    pid,
    aufgaben: aufgabenBereiche.reduce((s, b) => s + b.n, 0),
    erwartetAufgaben: aufgabenBereiche.reduce((s, b) => s + b.erwartet, 0),
    hilfsdienste: eigene.filter((e) => e.hilfsdienst).length,
    abwesend: abwesendMal,
    absagen: absagen.length,
    bereiche,
    wochen: [
      ...g.fenster.wochen.flatMap((wi) => wocheVon(wi, false, eigene)),
      ...kommend.slice(0, kommendBis).flatMap((wi) => wocheVon(wi, true, geplant)),
    ],
  }
}

/* ---- Alles zusammen -------------------------------------------------------- */

export interface Auswertung {
  grundlage: Grundlage
  /** Je Bereich mit Plätzen im Jahr, die knappsten zuerst. */
  engpaesse: Engpass[]
  /** Je knappem oder fast knappem Bereich, wer dafür in Frage käme. */
  inFrage: ReadonlyMap<string, InFrage>
  uebersehen: Uebersehen
  /** Wer im Jahr Treffpunkte leitete, wie oft. */
  leiter: LastZeile[]
}

export function auswerten(eingabe: {
  weeks: readonly Week[]
  fsWeeks: readonly (readonly FsInstance[])[]
  persons: readonly Person[]
  services: readonly Service[]
  abwesend: AbsenceSet
  absagen?: readonly Absage[]
  einschraenkungen?: Einschraenkungen
  heute: string
}): Auswertung {
  const { persons } = eingabe
  const fenster = zeitfenster(eingabe.weeks, JAHR_WOCHEN, eingabe.heute)
  const g = grundlage({ ...eingabe, fenster })
  // Wer übers Jahr insgesamt über seiner Erwartung liegt, wartet nicht — bei
  // den Hilfsdiensten gemessen an der Gesamtlast, wie die Automatik sie verteilt.
  const ueber = {
    aufgaben: ueberDerErwartung(verteilung(g, persons, 'aufgaben')),
    hilfsdienste: ueberDerErwartung(verteilung(g, persons, 'hilfsdienste')),
  }
  const warten = [...g.plaetze.keys()].map((b) => wartezeiten(g, persons, b, istHilfsdienstBereich(b) ? ueber.hilfsdienste : ueber.aufgaben))
  const liste = engpaesse(g)
  const kandidaten = new Map<string, InFrage>()
  for (const e of liste) {
    if (!istKnapp(e) && !istFastKnapp(e)) continue
    const wer = inFrage(g, persons, e.bereich)
    if (wer) kandidaten.set(e.bereich, wer)
  }
  return {
    grundlage: g,
    engpaesse: liste,
    inFrage: kandidaten,
    uebersehen: uebersehen(warten),
    leiter: treffpunktLeiter(eingabe.fsWeeks, fenster, persons),
  }
}
