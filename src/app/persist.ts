/**
 * Nebeneffekt-Schicht: schreibt die zu einer Aktion gehörende Änderung nach
 * Supabase (Fire-and-forget über lib/daten/). Läuft nur im konfigurierten,
 * hydrierten Zustand. Der Reducer bleibt rein; hier werden `prev`/`next`
 * (Zustand vor/nach der Aktion) ausgewertet.
 */

import { fsTaskKeyWoche, fsVerwaisteZusagen } from '../data/fs'
import { gewechseltePlaetze, leitetTreffpunkt, stehtImProgramm } from '../data/inhaberwechsel'
import { entzogeneAller, type EntzogeneZuteilung } from '../data/plan-versand'
import { schluesselTeile } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { geaenderteFelder } from '../../supabase/functions/_shared/gleicher-inhalt.ts'
import { deleteAnmeldeLink, deleteMemberRow, saveMemberRow } from '../lib/daten/konto'
import {
  deleteNotifications,
  markNotificationRead,
  markNotificationsRead,
  notifyPlanners,
} from '../lib/daten/mitteilungen'
import {
  deleteAbsenceRow,
  deleteHouseholdRow,
  deletePersonRow,
  saveAbsence,
  saveFamily,
  saveNichtZusammen,
  savePerson,
  savePersonGroup,
  savePlanerNotiz,
  saveWannRegel,
} from '../lib/daten/personen'
import { savePlaene, savePlanEintraege } from '../lib/daten/plaene'
import { saveFsRules, saveGruppenbesuche, saveTrolleys } from '../lib/daten/predigtdienst'
import type { Zeilenstand } from '../lib/daten/schreibweg'
import {
  deleteGroupRow,
  deleteServiceRow,
  saveCongregationInfo,
  saveGroupRow,
  saveService,
  saveSettings,
} from '../lib/daten/versammlung'
import { nachrichtVermerken, persoenlichBescheid, sendPlanEntzug } from '../lib/daten/versand'
import { saveFsWeek, saveAnlaesse, saveVortraege, saveAnwesenheit, saveWeek } from '../lib/daten/wochen'
import {
  absageMelden,
  deleteConfirmationRows,
  gesuchAblehnen,
  saveConfirmation,
  substituteSeek,
  substituteTake,
  substituteWithdraw,
  platzFuellen,
  zusageZuruecknehmen,
} from '../lib/daten/zusagen'
import { ANWESENDE_FELDER, anwesenheitDer } from '../data/anwesenheit'
import { personenPaar } from '../data/einschraenkungen'
import { helperKeyParts } from '../data/planung/schluessel'
import { supabase } from '../lib/supabase'
import { mitverfolgen } from '../lib/schreiben-unterwegs'
import type { FsInstance, Person, Service, Trolley, WannRegel, Week, WeitererPlan } from '../data/types'
import { type AppAction, type AppState, OHNE_ENTZUG } from './context'
import { kontoGehtMit } from './eigene-person'

/**
 * Auto-Speichern mit Debounce: Tipp-Änderungen (Personen-Felder, Umbenennung
 * betroffener Wochen, Versammlungs-Stammdaten) dispatchen je Tastenanschlag.
 * Statt pro Anschlag zu schreiben, sammelt ein Writer die neueste Fassung je
 * Schlüssel und schreibt sie gebündelt nach kurzer Ruhe — bzw. sofort beim
 * Verlassen der Ansicht (`flush`) oder gar nicht (`cancel`, vor dem Löschen).
 */
const SAVE_DELAY = 600

interface DebouncedWriter<K, V> {
  schedule: (key: K, value: V) => void
  /**
   * Jetzt schreiben, nicht erst nach der Ruhe. Wartet derselbe Schlüssel noch,
   * geht er in diesem Schreiben auf: Sonst ginge die ältere Fassung 600 ms
   * später hinterher und schriebe zurück, was eben gespeichert wurde.
   */
  sofort: (key: K, value: V) => void
  cancel: (key: K) => void
  /** Alles Wartende schreiben. `true`: Es wartete etwas. */
  flush: () => boolean
  /** Alles Wartende fallen lassen, ohne zu schreiben (`hydrate`). */
  verwerfen: () => void
  /** Wartet für diesen Schlüssel eine Fassung auf das gebündelte Schreiben? */
  wartet: (key: K) => boolean
}

/**
 * Alle gebündelten Schreiber — jeder trägt sich bei seiner Erzeugung selbst
 * ein. Beim Verlassen der Ansicht und beim Abmelden gehen sie gemeinsam
 * hinaus, beim Neuladen werden sie gemeinsam verworfen.
 *
 * Bis zum 3.10.2026 stand dort eine Liste von Hand, und ihr fehlten die beiden
 * Schreiber aus T120 (Zeugnis-Termine, Weitere Pläne): Wer binnen 600 ms nach
 * dem Tippen eines Orts oder Plannamens abmeldete, dessen Änderung ging erst
 * nach dem Abmelden hinaus — und scheiterte an der Anmeldung.
 */
const ALLE_SCHREIBER: Array<Pick<DebouncedWriter<unknown, unknown>, 'flush' | 'verwerfen'>> = []

/**
 * **Was gebündelt wartet, jetzt hinaus** — beim Verlassen der Ansicht, beim
 * Abmelden und wenn die App in den Hintergrund geht (`store.tsx`). Wer am
 * Handy einen Namen tippt und gleich in eine andere App wechselt, dessen
 * Änderung wartete sonst auf einen Zeitgeber, den das System im Hintergrund
 * anhält — und mit der App beendet.
 *
 * `true`: Es wartete etwas und ist jetzt unterwegs.
 */
export function ausstehendesSchreiben(): boolean {
  // Jeder Schreiber kommt dran — `some` hielte beim ersten an, der etwas hat.
  return ALLE_SCHREIBER.map((schreiber) => schreiber.flush()).includes(true)
}

/**
 * **Neu geladen: Was gebündelt wartete, fällt weg.** Es beruht auf dem
 * ersetzten Stand. Ginge es danach hinaus, nähme es den frisch geladenen Stand
 * mit (`ladung` in lib/daten/wochen.ts) und schriebe still zurück, was das Laden eben
 * gebracht hat — eine Woche, die ein anderer Planer inzwischen geändert hat —,
 * oder etwas, das der Bildschirm nicht mehr zeigt. So steht da, was
 * gespeichert ist; was dabei verloren geht, sieht man.
 *
 * Wartendes gibt es dabei kaum: Was vor dem Laden und bis zu seiner Antwort
 * getippt wurde, schickt `loadAndHydrate` vorab hinaus, solange noch der Stand
 * gilt, auf dem es beruht.
 */
function wartendesVerwerfen(): void {
  for (const schreiber of ALLE_SCHREIBER) schreiber.verwerfen()
  vorgemerktesVerwerfen()
}

/**
 * Was sich an einer Tabelle „eine Zeile je …" geändert hat: `geaendert` sind
 * neue oder geänderte Zeilen (neue Referenz — der Reducer gibt Unberührtem
 * seine Referenz zurück), `neu` nur die mit unbekannter Kennung, `entfernt`
 * die Kennungen, die wegfielen. Stand bis zum 3.10.2026 sechsmal da.
 */
function zeilenAenderung<T extends { id: string }>(vorher: readonly T[], nachher: readonly T[]) {
  const alt = new Map(vorher.map((z) => [z.id, z]))
  const bleibt = new Set(nachher.map((z) => z.id))
  return {
    geaendert: nachher.filter((z) => alt.get(z.id) !== z),
    neu: nachher.filter((z) => !alt.has(z.id)),
    entfernt: vorher.filter((z) => !bleibt.has(z.id)).map((z) => z.id),
  }
}

/**
 * @param merge Wie zwei Fassungen desselben Schlüssels zusammenfallen. Ohne
 *   sie gewinnt die neuere — richtig für alles, was den **Zustand** schreibt
 *   (eine Person, eine Woche). Wer im Wert auch eine **Absicht** mitführt (was
 *   ist zu löschen), braucht sie: Diese Absicht steht nicht mehr im neueren
 *   Wert, und einfach zu überschreiben verlöre sie.
 */
function createDebouncedWriter<K, V>(
  delayMs: number,
  write: (key: K, value: V) => void,
  merge?: (alt: V, neu: V) => V,
): DebouncedWriter<K, V> {
  const pending = new Map<K, V>()
  let timer: ReturnType<typeof setTimeout> | null = null
  const anhalten = (): void => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }
  /** Die neue Fassung mit der wartenden desselben Schlüssels zusammenführen. */
  const mitWartendem = (key: K, value: V): V => {
    const alt = pending.get(key)
    return alt !== undefined && merge ? merge(alt, value) : value
  }
  const schreiber: DebouncedWriter<K, V> = {
    schedule(key, value) {
      pending.set(key, mitWartendem(key, value))
      anhalten()
      timer = setTimeout(schreiber.flush, delayMs)
    },
    sofort(key, value) {
      const fassung = mitWartendem(key, value)
      pending.delete(key)
      write(key, fassung)
    },
    cancel(key) {
      pending.delete(key)
    },
    flush() {
      anhalten()
      const etwas = pending.size > 0
      for (const [key, value] of pending) write(key, value)
      pending.clear()
      return etwas
    },
    verwerfen() {
      anhalten()
      pending.clear()
    },
    wartet(key) {
      return pending.has(key)
    },
  }
  ALLE_SCHREIBER.push(schreiber)
  return schreiber
}

/*
 * **Was an einer Woche hängt, geschieht erst, wenn sie geschrieben ist**
 * (16.10.2026).
 *
 * Mit einer geänderten Woche gehen zwei Dinge einher: Verfallene Zusagen
 * werden gelöscht, und wer einen Platz verlor, von dem er wusste, erfährt es
 * (`sendPlanEntzug` — die Function löscht dabei auch seinen Tagebuch-Eintrag).
 * Bis dahin gingen beide im selben Augenblick hinaus wie das Schreiben, gleich,
 * ob es gelang. Traf es einen Konflikt — ein anderer Planer, ein eben
 * übernommener freier Platz —, lud die App nach, und der Platz gehörte wieder
 * dem Alten. Nur war seine Zusage gelöscht, und er hatte „Zuteilung
 * zurückgezogen" bekommen.
 *
 * Deshalb wird es je Woche vorgemerkt (`nachDemSchreiben`), bevor sie
 * geschrieben wird; der Bündler gibt es ihrem Schreiben mit
 * (`mitVorgemerktem`). Gelungen: ausführen. Gescheitert: Es bleibt für das
 * nächste Schreiben derselben Woche liegen, denn der Bildschirm behält die
 * Änderung, und jenes nimmt sie mit — auch eines, das schon eingereiht war, als
 * dieses scheiterte. Neu geladen (nach einem Konflikt etwa): Es fällt weg — dann
 * gilt der geladene Stand.
 */
type Ausgang = 'geschrieben' | 'gescheitert' | 'verworfen'
type Danach = (ausgang: Ausgang) => void
type WochenTabelle = 'woche' | 'treffpunkte'
const WOCHEN_TABELLEN: readonly WochenTabelle[] = ['woche', 'treffpunkte']

/**
 * Wie oft der Bestand ersetzt wurde (`hydrate`). Scheitert ein Schreiben, das
 * noch aus dem Stand davor kam, bleibt von ihm nichts liegen: Was es ändern
 * wollte, steht nicht mehr auf dem Bildschirm.
 */
let ersetzt = 0

const vorgemerkt: Record<WochenTabelle, Map<string, Danach[]>> = { woche: new Map(), treffpunkte: new Map() }
/** Was in diesem `persist`-Aufruf vorgemerkt wurde (`liegenGebliebenesAusfuehren`). */
const dieserAufruf: Array<[WochenTabelle, string]> = []

function nachDemSchreiben(tabelle: WochenTabelle, woche: string, danach: Danach): void {
  const liste = vorgemerkt[tabelle].get(woche) ?? []
  liste.push(danach)
  vorgemerkt[tabelle].set(woche, liste)
  dieserAufruf.push([tabelle, woche])
}

/** Das Vorgemerkte einer Woche nehmen. */
function vorgemerktes(tabelle: WochenTabelle, woche: string): Danach[] {
  const liste = vorgemerkt[tabelle].get(woche) ?? []
  vorgemerkt[tabelle].delete(woche)
  return liste
}

/**
 * Was vorgemerkt war, an dieses Schreiben hängen — und gelingt es, auch, was
 * ein früheres liegen ließ (`liegendesMelden`). `stehtDa` fragt die Fassung,
 * die hier geschrieben wird.
 */
function mitVorgemerktem(
  tabelle: WochenTabelle,
  woche: string,
  schreiben: Promise<boolean>,
  stehtDa: (z: EntzogeneZuteilung) => boolean,
): void {
  const danach = vorgemerktes(tabelle, woche)
  // Unterwegs, bis auch das Vorgemerkte losgegangen ist: Wer auf das Schreiben
  // wartet (Nachladen, Abmelden), wartet sonst nur auf die Woche.
  mitverfolgen(
    Promise.resolve(schreiben).then((geschrieben) => {
      for (const f of danach) f(geschrieben === true ? 'geschrieben' : 'gescheitert')
      if (geschrieben === true) liegendesMelden(tabelle, woche, stehtDa)
    }),
  )
}

/** In welcher Woche welcher Tabelle ein Platz liegt — `null`, wo der Schlüssel keine nennt. */
function wocheDesPlatzes(key: string): { tabelle: WochenTabelle; woche: string } | null {
  const teile = schluesselTeile(key)
  if (!teile) return null
  return { tabelle: 'tab' in teile ? 'woche' : 'treffpunkte', woche: teile.woche }
}

/*
 * **Verfallene Zusagen gehen mit ihrer Woche hinaus — in derselben
 * Transaktion** (`woche_speichern`). Ginge ihr Löschen als eigener Aufruf
 * verloren (App geschlossen, Netz weg), erbte der neue Inhaber die Zusage des
 * alten. Je Woche gesammelt, bis ihr Bündler schreibt; der nimmt mit, was bis
 * dahin zusammenkam.
 */
const verfallenJeWoche: Record<WochenTabelle, Map<string, { congId: string; keys: Set<string> }>> = {
  woche: new Map(),
  treffpunkte: new Map(),
}

function verfallenSammeln(congId: string, tabelle: WochenTabelle, woche: string, keys: readonly string[]): void {
  const eintrag = verfallenJeWoche[tabelle].get(woche) ?? { congId, keys: new Set<string>() }
  for (const k of keys) eintrag.keys.add(k)
  verfallenJeWoche[tabelle].set(woche, eintrag)
}

function verfallenVormerken(congId: string, tabelle: WochenTabelle, woche: string, keys: readonly string[]): void {
  if (keys.length === 0) return
  verfallenSammeln(congId, tabelle, woche, keys)
  dieserAufruf.push([tabelle, woche])
}

/**
 * Verfallene Zusagen, deren Woche sich nicht schreiben ließ — bis ein späteres
 * Schreiben sie beim Losgehen mitnimmt. Getrennt von `verfallenJeWoche`: Dort
 * steht, was zu einer Änderung gehört, die noch wartet; ein früheres Schreiben
 * löschte sonst die Zusage dessen, der in seiner Fassung noch auf dem Platz ist.
 */
const zusagenLiegen: Record<WochenTabelle, Map<string, readonly string[]>> = { woche: new Map(), treffpunkte: new Map() }

/**
 * **Eine Woche schreiben und mit ihr, was an ihr verfallen ist.** Geht das
 * Schreiben nicht durch, bleibt es für das nächste Schreiben derselben Woche
 * liegen (`zusagenLiegen`) — sonst nähme jenes den neuen Inhaber ohne sie mit,
 * und er erbte die Zusage des Alten. Lädt die App danach neu (ein Konflikt),
 * fällt es mit allem übrigen Wartenden weg (`wartendesVerwerfen`): Dann gilt
 * der geladene Stand.
 */
function mitVerfallenen(
  tabelle: WochenTabelle,
  woche: string,
  schreiben: (verfallen: () => readonly string[]) => Promise<boolean>,
): Promise<boolean> {
  let mit: readonly string[] = verfallenNehmen(tabelle, woche)
  const stand = ersetzt
  const ergebnis = schreiben(() => {
    mit = [...new Set([...(zusagenLiegen[tabelle].get(woche) ?? []), ...mit])]
    zusagenLiegen[tabelle].delete(woche)
    return mit
  })
  void Promise.resolve(ergebnis).then((geschrieben) => {
    if (geschrieben !== true && mit.length > 0 && stand === ersetzt) zusagenLiegen[tabelle].set(woche, mit)
  })
  return ergebnis
}

/** Was für diese Woche verfallen ist, herausnehmen. */
function verfallenNehmen(tabelle: WochenTabelle, woche: string): string[] {
  const eintrag = verfallenJeWoche[tabelle].get(woche)
  verfallenJeWoche[tabelle].delete(woche)
  return eintrag ? [...eintrag.keys] : []
}

/** Verfallene Zusagen der Zusammenkünfte: je Woche vorgemerkt für ihr Schreiben. */
function zusagenMitDerWoche(congId: string, keys: readonly string[]): void {
  const jeWoche = new Map<string, string[]>()
  for (const key of keys) {
    const woche = wocheDesPlatzes(key)?.woche ?? ''
    jeWoche.set(woche, [...(jeWoche.get(woche) ?? []), key])
  }
  for (const [woche, liste] of jeWoche) {
    // Ohne Woche im Schlüssel gibt es kein Schreiben, das sie mitnehmen könnte.
    if (!woche) deleteConfirmationRows(congId, liste)
    else verfallenVormerken(congId, 'woche', woche, liste)
  }
}

/**
 * Entzüge, deren Woche sich nicht schreiben ließ (kein Netz) — je Woche, bis
 * ein späteres Schreiben gelingt (`liegendesMelden`).
 */
const entzugLiegt: Record<WochenTabelle, Map<string, EntzogeneZuteilung[]>> = { woche: new Map(), treffpunkte: new Map() }

function entzugLiegenLassen(tabelle: WochenTabelle, woche: string, liste: readonly EntzogeneZuteilung[]): void {
  if (liste.length > 0) entzugLiegt[tabelle].set(woche, [...(entzugLiegt[tabelle].get(woche) ?? []), ...liste])
}

/**
 * **Die Woche steht: Was frühere Versuche zu melden ließen, ist jetzt fällig.**
 * Sie trägt den Neuen, also erfährt es auch, wer den Platz verlor. Sonst
 * bereitete er weiter etwas vor, das ihm nicht mehr gehört — „Plan senden"
 * holte es nicht nach, es meldet nur neue Zuteilungen.
 *
 * Steht in der geschriebenen Fassung wieder er auf dem Platz, wartet die Meldung
 * weiter: Geht der Platz doch noch an jemand anderen, ist sie fällig.
 */
function liegendesMelden(tabelle: WochenTabelle, woche: string, stehtDa: (z: EntzogeneZuteilung) => boolean): void {
  const liste = entzugLiegt[tabelle].get(woche)
  if (!liste) return
  entzugLiegt[tabelle].delete(woche)
  entzugLiegenLassen(tabelle, woche, liste.filter(stehtDa))
  const faellig = liste.filter((z) => !stehtDa(z))
  if (faellig.length > 0) sendPlanEntzug(faellig)
}

/**
 * **„Zurückgezogen" nach dem Schreiben — und weiter in einem Aufruf.** Je Woche
 * vorgemerkt, gesammelt, und hinaus geht, was zu geschriebenen Wochen gehört,
 * sobald jede Woche Bescheid gegeben hat; der Rest bleibt liegen
 * (`entzugLiegt`). Warum einer und nicht einer je Woche, steht unten in
 * `persist` („Erst sammeln, dann einmal schicken").
 */
function entzugNachDemSchreiben(entzogen: readonly EntzogeneZuteilung[]): void {
  if (entzogen.length === 0) return
  const jeWoche = new Map<string, { tabelle: WochenTabelle; woche: string; liste: EntzogeneZuteilung[] }>()
  const gelungen: EntzogeneZuteilung[] = []
  for (const z of entzogen) {
    const ort = wocheDesPlatzes(z.key)
    if (!ort) {
      gelungen.push(z)
      continue
    }
    const k = `${ort.tabelle}|${ort.woche}`
    const gruppe = jeWoche.get(k) ?? { ...ort, liste: [] }
    gruppe.liste.push(z)
    jeWoche.set(k, gruppe)
  }
  let offen = jeWoche.size
  const stand = ersetzt
  const fertig = (): void => {
    if (offen === 0 && gelungen.length > 0) sendPlanEntzug(gelungen)
  }
  for (const { tabelle, woche, liste } of jeWoche.values()) {
    nachDemSchreiben(tabelle, woche, (ausgang) => {
      if (ausgang === 'geschrieben') gelungen.push(...liste)
      else if (ausgang === 'gescheitert' && stand === ersetzt) entzugLiegenLassen(tabelle, woche, liste)
      offen--
      fertig()
    })
  }
  fertig()
}

/** Verworfen (`hydrate`): Was vorgemerkt war, geschieht nicht — die Sammler erfahren es. */
function vorgemerktesVerwerfen(): void {
  ersetzt++
  for (const tabelle of WOCHEN_TABELLEN) {
    for (const liste of vorgemerkt[tabelle].values()) for (const f of liste) f('verworfen')
    vorgemerkt[tabelle].clear()
    // Zusagen und Entzüge gehören zu Fassungen, die nicht mehr hinausgehen.
    verfallenJeWoche[tabelle].clear()
    zusagenLiegen[tabelle].clear()
    entzugLiegt[tabelle].clear()
  }
}

// congId ist über die Sitzung stabil, wird aber je Save mitgeführt, damit der
// Writer keine implizite Abhängigkeit auf App-State hat. Hinaus geht nur, was
// sich gegenüber `vorher` geändert hat (`savePerson`) — gebündelt bleibt der
// älteste `vorher`, sonst fehlte, was die ersten Tastenanschläge geändert haben.
const personSaves = createDebouncedWriter<string, { congId: string; person: Person; vorher: Person | undefined }>(
  SAVE_DELAY,
  (_id, { congId, person, vorher }) => savePerson(congId, person, vorher),
  (alt, neu) => ({ ...neu, vorher: alt.vorher }),
)

/**
 * Eine Person **sofort** schreiben — über den Bündler, wie die Wochen
 * (`sofort`): Wartete von ihr noch eine ältere Fassung (die Gruppe, eben
 * gewählt), ginge sie sonst hinterher und nähme zurück, was jetzt dazukam (den
 * Haushalt, gleich danach gewählt).
 */
function personSofort(congId: string, person: Person, vorher: Person | undefined): void {
  personSaves.sofort(person.id, { congId, person, vorher })
}

/**
 * Wann „Automatisch" jemanden einteilen darf — gebündelt je Person: Bis „Alle 4
 * Wochen" sind es drei Tipps auf +. Jeder schickte sonst eine eigene Anfrage, und
 * deren Reihenfolge sichert nichts.
 */
const wannRegelSaves = createDebouncedWriter<string, { congId: string; regel: WannRegel }>(
  SAVE_DELAY,
  (personId, { congId, regel }) => saveWannRegel(congId, personId, regel),
)
// Gebündelt wird je **Woche**, nicht je Index (T66): der Schlüssel ist ihre
// Kennung, und der schiebt sich nicht, wenn sich die geladene Menge ändert.
const weekSaves = createDebouncedWriter<string, { congId: string; week: Week; services: readonly Service[] }>(
  SAVE_DELAY,
  (woche, { congId, week, services }) =>
    mitVorgemerktem(
      'woche',
      woche,
      mitVerfallenen('woche', woche, (verfallen) => saveWeek(congId, week, verfallen)),
      (z) => stehtImProgramm(week, services, z),
    ),
)
// Nur die geänderten Felder (`geaenderteFelder`) — gesammelt über die
// Tastenanschläge, die neueste Fassung je Feld.
const congSaves = createDebouncedWriter<'info', { congId: string; info: Partial<AppState['congregation']> }>(
  SAVE_DELAY,
  (_key, { congId, info }) => saveCongregationInfo(congId, info),
  (alt, neu) => ({ ...neu, info: { ...alt.info, ...neu.info } }),
)

/**
 * Die Einstellungen der Versammlung — nur, was diese Aktion geändert hat
 * (siehe `saveSettings`). Hat sie nichts geändert, geht nichts hinaus.
 */
function einstellungenSpeichern(congId: string, prev: AppState, next: AppState): void {
  const aenderung = geaenderteFelder(
    { reminders: prev.reminders, congLang: prev.congLang, progLangs: prev.progLangs, auxClass: prev.auxClass },
    { reminders: next.reminders, congLang: next.congLang, progLangs: next.progLangs, auxClass: next.auxClass },
  )
  if (Object.keys(aenderung).length > 0) saveSettings(congId, aenderung)
}
/*
 * Treffpunkte: derselbe Weg wie bei den Wochen — gebündelt je Kennung, und was
 * an der Woche hängt, geschieht erst mit ihrem gelungenen Schreiben
 * (`nachDemSchreiben`).
 *
 * **Nie vor der Woche.** Eine Grundplan-Änderung entfernt oder besetzt
 * Treffpunkte in vielen Wochen, geschrieben werden die Wochen aber erst nach
 * kurzer Ruhe. Bis zum 15. September 2026 ging das Löschen der alten Zusagen
 * sofort hinaus. Wurde die App in diesen 600 ms geschlossen, stand in der
 * Datenbank der alte Leiter — ohne seine Zusage: Er galt als unbestätigt und
 * bekam erneut Erinnerungen. Bis zum 16.10.2026 ging das Löschen dann mit dem
 * Schreiben hinaus, aber auch, wenn es scheiterte.
 */
const fsWeekSaves = createDebouncedWriter<string, { congId: string; insts: FsInstance[] }>(
  SAVE_DELAY,
  (woche, { congId, insts }) =>
    mitVorgemerktem(
      'treffpunkte',
      woche,
      mitVerfallenen('treffpunkte', woche, (verfallen) => saveFsWeek(congId, woche, insts, verfallen)),
      (z) => leitetTreffpunkt(woche, insts, z),
    ),
)

/** Welcher Bündler eine Woche dieser Tabelle schreibt. */
const WOCHEN_SCHREIBER: Record<WochenTabelle, Pick<DebouncedWriter<string, unknown>, 'wartet'>> = {
  woche: weekSaves,
  treffpunkte: fsWeekSaves,
}

/**
 * Vorgemerktes, das kein Schreiben in diesem Aufruf aufgenommen hat und auch
 * auf keines wartet: Die Woche hat sich nicht geändert. Dann geschieht es
 * gleich, wie vor dem 16.10.2026 — verloren gehen soll es nicht.
 */
function liegenGebliebenesAusfuehren(): void {
  for (const [tabelle, woche] of dieserAufruf.splice(0)) {
    if (WOCHEN_SCHREIBER[tabelle].wartet(woche)) continue
    // Verfallene Zusagen ohne Schreiben ihrer Woche: dann eben für sich.
    const verfallen = verfallenJeWoche[tabelle].get(woche)
    if (verfallen) deleteConfirmationRows(verfallen.congId, verfallenNehmen(tabelle, woche))
    for (const f of vorgemerktes(tabelle, woche)) f('geschrieben')
  }
}
/*
 * **Tabellen „eine Zeile je …", gebündelt geschrieben** — der Grundplan der
 * Treffpunkte, die Trolleys, die Weiteren Pläne. Alle drei hängen an
 * Freitextfeldern (Ort, Name), und der Grundplan und die Pläne ändern sich je
 * Tastenanschlag.
 *
 * Mitgeführt wird nur, **was dieser Planer geändert oder entfernt hat** —
 * geschrieben wird genau das, gelöscht genau das (siehe `saveFsRules`). Bis
 * zum 3.10.2026 ging stattdessen die ganze Liste als Upsert hinaus: Hatte ein
 * zweiter Planer inzwischen einen Termin gelöscht oder einen Plan
 * veröffentlicht, stellte das nächste Tippen hier den Termin leer wieder her
 * und den Plan zurück auf Entwurf — ohne Fehler, auf beiden Bildschirmen
 * unbemerkt.
 */
interface ZeilenBuendel<T extends { id: string }> {
  congId: string
  /** Neue oder geänderte Zeilen. */
  zeilen: T[]
  /** Kennungen der entfernten Zeilen. */
  entfernt: string[]
  /**
   * Wie die geänderten Zeilen vor der ersten Änderung im Bündel aussahen — eine
   * neue steht nicht darin. Daran misst das Schreiben, welche Spalten es
   * betrifft (`saveFsRules`).
   */
  vorher: readonly T[]
}

/**
 * Zwei Bündel derselben Tabelle zu einem: Je Kennung gewinnt die neuere
 * Fassung, Löschungen sammeln sich — sonst verlöre „Regel A löschen, dann
 * Regel B löschen" das A. Was die neuere Änderung entfernt, geht nicht mehr
 * als Zeile mit (das Schreiben nach dem Löschen holte es zurück); was sie
 * wieder schreibt, nicht mehr als Löschung. Der Stand davor ist der älteste;
 * eine im Bündel angelegte Zeile bleibt neu.
 */
function zeilenSammeln<T extends { id: string }>(alt: ZeilenBuendel<T>, neu: ZeilenBuendel<T>): ZeilenBuendel<T> {
  const weg = new Set(neu.entfernt)
  const nachId = new Map(alt.zeilen.filter((z) => !weg.has(z.id)).map((z) => [z.id, z]))
  const schonImBuendel = new Set(alt.zeilen.map((z) => z.id))
  for (const z of neu.zeilen) nachId.set(z.id, z)
  return {
    ...neu,
    zeilen: [...nachId.values()],
    entfernt: [...new Set([...alt.entfernt.filter((id) => !nachId.has(id)), ...neu.entfernt])],
    vorher: [...alt.vorher, ...neu.vorher.filter((z) => !schonImBuendel.has(z.id))],
  }
}

type ZeilenSchreiber<T extends { id: string }> = DebouncedWriter<'zeilen', ZeilenBuendel<T>>

function zeilenSchreiber<T extends { id: string }>(
  speichern: (congId: string, zeilen: T[], entfernt: string[], vorher: readonly T[]) => void,
): ZeilenSchreiber<T> {
  return createDebouncedWriter(
    SAVE_DELAY,
    (_key, { congId, zeilen, entfernt, vorher }) => speichern(congId, zeilen, entfernt, vorher),
    zeilenSammeln,
  )
}

const fsRuleSaves = zeilenSchreiber(saveFsRules)
// Trolleys schreibt dieser Weg nur an — entfernt werden sie über die Function
// `trolley`, die den Eingetragenen Bescheid sagt (`saveTrolleys`). Bleibt nach
// einem Entfernen nichts zu schreiben, geht nichts hinaus.
const trolleySaves = zeilenSchreiber<Trolley>((congId, zeilen) => {
  if (zeilen.length > 0) saveTrolleys(congId, zeilen)
})
const planSaves = zeilenSchreiber<WeitererPlan>((congId, zeilen, entfernt) => savePlaene(congId, zeilen, entfernt))

/** Was sich zwischen zwei Ständen einer Tabelle geändert hat, ins Bündel — nichts, wenn nichts. */
function zeilenPlanen<T extends { id: string }>(
  schreiber: ZeilenSchreiber<T>,
  congId: string,
  vorher: readonly T[],
  nachher: readonly T[],
): void {
  if (vorher === nachher) return
  const { geaendert, entfernt } = zeilenAenderung(vorher, nachher)
  if (!geaendert.length && !entfernt.length) return
  const betroffen = new Set(geaendert.map((z) => z.id))
  schreiber.schedule('zeilen', { congId, zeilen: geaendert, entfernt, vorher: vorher.filter((z) => betroffen.has(z.id)) })
}

/*
 * ---- Speichern mit Blick auf den Index (T42) -------------------------------
 *
 * Fast jeder Zweig unten schreibt „die Woche zu diesem Index". Der Index kommt
 * aus der Aktion oder aus dem vorigen Zustand — und muss dort nicht mehr
 * stehen: eine Lücke im geladenen Fenster (T35), eine Woche, die zwischen
 * Auswahl und Speichern aus dem Fenster gerutscht ist. `weeks[wi]` ist dann
 * `undefined`, und ohne Prüfung ginge genau das an die Schreibschicht — die
 * eine volle Zeile mit einer leeren überschriebe. Kein Index, kein Schreiben.
 */

/**
 * Woche an `wi` speichern — falls es sie gibt und falls sie sich geändert hat.
 *
 * **Die zweite Bedingung ist die wichtigere.** Dieser Zweig entscheidet über
 * die *Aktion*, nicht über einen Vergleich: `case 'talkEdit': wocheSpeichern(…)`
 * schreibt, ob am Thema etwas anders ist oder nicht. Und mehrere Aktionen
 * kommen im Betrieb regelmäßig ohne Änderung an — die Freitextfelder schicken
 * bei **jedem** Verlassen (`onBlur`), auch wenn niemand getippt hat; die
 * Minuten-Knöpfe schicken auch am Anschlag (5 bzw. 45); ein schon gesetzter
 * Anlass lässt sich noch einmal auswählen.
 *
 * Ohne den Vergleich ging jedes Hineinklicken in ein Feld als Schreibvorgang
 * hinaus. Das ist nicht bloß Verschwendung: Die Wochen werden mit
 * Vergleiche-und-Tausche gespeichert (T39), ein Schreibvorgang hebt also den
 * Zeitstempel — und der nächste Planer bekommt einen Konflikt für eine Woche
 * gemeldet, die niemand angefasst hat, samt neu geladener Ansicht.
 *
 * Der Reducer gibt unberührte Wochen **identisch** zurück; darauf baut die
 * ganze Persistenzschicht auf (siehe `geaenderteWochenSpeichern` darunter, das
 * dieselbe Prüfung schon länger macht). Hier fehlte sie nur.
 */
function wocheSpeichern(congId: string, prev: AppState, next: AppState, wi: number): void {
  const week = next.weeks[wi]
  if (!week || prev.weeks[wi] === week) return
  // Über den Bündler, nicht an ihm vorbei: Wartet dort eine ältere Fassung
  // derselben Woche (eine Umbenennung, eine neue Zusammenkunftszeit), ginge
  // sie sonst hinter dieser hinaus und nähme sie zurück.
  weekSaves.sofort(week.start, { congId, week, services: next.services })
}

/**
 * **Jede geänderte Woche wird geschrieben — abgelesen, nicht aufgezählt.**
 *
 * Nach demselben Grundsatz wie die Mitteilungen und die entzogenen Zusagen am
 * Ende dieser Datei. Vorher stand hier eine Aufzählung der auslösenden
 * Aktionen: siebzehn `case`-Marken, die nichts taten als „schreib die Woche".
 * Wer eine neue wochenändernde Aktion baute und sich nicht eintrug, verlor die
 * Änderung beim nächsten Laden — und **nichts schlug fehl**. Genau davor warnt
 * `kein-leerlauf-schreiben.test.ts`.
 *
 * Der Vergleich trägt auch das, was keine Aktion je aufgezählt hätte: Eine
 * geänderte Zusammenkunftszeit zieht die Endzeiten **aller** geladenen Wochen
 * nach (`endenNachziehen`), und die Zusätzliche Klasse setzt bzw. entfernt in
 * jeder Woche die Marke `auxRatgeber` samt zweiter Platzreihe (`syncAuxSlots`).
 * Beides steht in den Wochenzeilen, nicht in den Einstellungen.
 *
 * Geschrieben wird nur, was sich wirklich geändert hat — der Reducer gibt
 * unberührte Wochen identisch zurück; darauf baut die ganze Persistenzschicht.
 *
 * `gebuendelt` verzögert das Schreiben (siehe `wochePlanen`). Diese Liste darf
 * unvollständig sein: Wer dort fehlt, wird sofort geschrieben — mehr Anfragen,
 * aber nichts geht verloren. Die Frage **ob** geschrieben wird, hängt dagegen
 * an keiner Liste mehr.
 */
function geaenderteWochenSpeichern(congId: string, prev: AppState, next: AppState, gebuendelt: boolean): void {
  if (prev.weeks === next.weeks) return
  for (let wi = 0; wi < next.weeks.length; wi++) {
    if (next.weeks[wi] === prev.weeks[wi]) continue
    if (gebuendelt) wochePlanen(congId, next, wi)
    else wocheSpeichern(congId, prev, next, wi)
  }
}

/**
 * Aktionen, deren Wochen-Änderungen **gebündelt** hinausgehen: Das
 * Personen-Formular löst je Tastenanschlag aus, und eine Umbenennung zieht
 * durch jede geplante Woche (`renameInWeeks`) — einzeln geschrieben wären das
 * Dutzende Anfragen je Buchstabe. `flush()` beim Verlassen der Ansicht holt sie
 * ein (`selectPerson`/`navigate`/`logout`).
 *
 * `updateCongregation` gehört dazu, seit die Zusammenkunftszeit die Endzeit
 * **jeder** geladenen Woche nachzieht (`endenNachziehen`): Stunde und Minute
 * sind zwei Auswahlfelder, also zwei Aktionen kurz nacheinander — sofort
 * geschrieben wären das zweimal bis zu 52 Anfragen, gebündelt geht jede Woche
 * einmal hinaus, mit dem letzten Stand (T118).
 *
 * `setAbweichung`, `setAnlassTermin` und `terminUpdate`: Der Grund einer
 * Sonderwoche, der Ort eines Anlasses, Titel und Ort eines weiteren Termins
 * kommen je Tastenanschlag — sofort geschrieben ginge dafür jedes Mal die ganze
 * Woche hinaus, eine nach der anderen.
 */
const GEBUENDELT: readonly AppAction['type'][] = [
  'updatePerson',
  'removePerson',
  'removeService',
  'updateCongregation',
  'setAbweichung',
  'setAnlassTermin',
  'terminUpdate',
]

/**
 * Aktionen, deren geänderte Wochen und verfallene Zusagen **nicht** von hier
 * geschrieben werden — je mit einem Grund, nicht als Buchhaltung:
 *
 * - `hydrate` ersetzt den ganzen Bestand. Geschrieben würde alles, was gerade
 *   gelesen wurde — und weil Wochen mit Vergleiche-und-Tausche gespeichert
 *   werden (T39), bekäme der nächste Planer Konflikte für Wochen, die niemand
 *   angefasst hat; und jede Zusage, die der frische Bestand nicht mehr kennt,
 *   würde gelöscht.
 * - `takeSubstitute` schreibt die Edge Function: Wochen und Bestätigungen sind
 *   planer-only, der Einspringende dürfte es selbst gar nicht.
 * - `platzUebernehmen` aus demselben Grund (4.10.2026): Einen offenen Platz
 *   trägt die Edge Function ein, nicht der Verkündiger selbst.
 * - `getauscht` ebenso (T153): Beide Wochen hat die Function `tauschen`
 *   schon geschrieben, bevor der Bildschirm davon erfährt.
 */
const OHNE_WOCHENSCHREIBEN: readonly AppAction['type'][] = ['hydrate', 'takeSubstitute', 'platzUebernehmen', 'getauscht']

/**
 * **Was sich in einer Liste geändert hat, in die Datenbank** — jeder Eintrag,
 * der neu ist, sich geändert oder seine Stelle gewechselt hat, mit seinem Index
 * als Position und dem, was vorher in seiner Zeile stand (`Zeilenstand`, über
 * die Kennung gefunden): Hinaus gehen nur die geänderten Spalten (`savePerson`).
 *
 * Der Reducer bildet Listen ab oder filtert sie; unberührte Einträge behalten
 * ihre Referenz. Ein anderes Objekt ist geändert, eine andere Stelle
 * verschoben — beides muss hinaus, sonst nichts.
 *
 * Verschoben wird nach einem Löschen: `position` ist der Index in der Liste
 * (Dienste wie Gruppen). Wird aus der Mitte gelöscht, rutscht alles dahinter
 * eine Stelle vor — bleiben die alten Nummern stehen, entsteht eine Lücke, und
 * die nächste **neu angelegte** Zeile bekommt `Länge − 1`, also eine Nummer,
 * die es schon gibt. `.order('position')` ist dann für zwei Zeilen
 * unentschieden: Die Liste kann beim nächsten Laden kippen, und mit ihr die
 * Reinigungs-Rotation, die über die Gruppenreihenfolge läuft
 * (`reinigungsBesetzung`).
 *
 * Geändert wird nebenbei: die Bereiche der Personen, wenn ein Dienst geht; das
 * Amt in der alten Gruppe, wenn jemand die Gruppe wechselt.
 */
function geaenderteSchreiben<T>(
  vorher: readonly T[],
  nachher: readonly T[],
  kennung: (eintrag: T) => string,
  schreiben: (eintrag: T, position: number, alt: Zeilenstand<T> | undefined) => void,
): void {
  const alt = new Map(vorher.map((eintrag, position) => [kennung(eintrag), { eintrag, position }]))
  nachher.forEach((eintrag, position) => {
    const davor = alt.get(kennung(eintrag))
    if (!davor || davor.eintrag !== eintrag || davor.position !== position) schreiben(eintrag, position, davor)
  })
}

/** Wo ein Eintrag vorher stand und wie er aussah — `undefined`, wenn es ihn nicht gab. */
function zeilenstandIn<T>(liste: readonly T[], passt: (eintrag: T) => boolean): Zeilenstand<T> | undefined {
  const position = liste.findIndex(passt)
  const eintrag = liste[position]
  return eintrag === undefined ? undefined : { eintrag, position }
}

/** Wie `wocheSpeichern`, nur gebündelt — für Änderungen je Tastenanschlag. */
function wochePlanen(congId: string, next: AppState, wi: number): void {
  const week = next.weeks[wi]
  if (week) weekSaves.schedule(week.start, { congId, week, services: next.services })
}

/**
 * Zusagen, die der Reducer bei dieser Aktion abgeräumt hat — die der
 * Zusammenkünfte als Liste, die der Treffpunkte je Woche (Kennung).
 *
 * **Abgelesen:** Was der Reducer aus dem Zustand nahm (`dropConfirmations`,
 * `ohneVerwaisteTreffpunktZusagen`), soll auch in der Datenbank fehlen — auch,
 * wo er es aus einem anderen Grund nahm als einem Wechsel (ein gelöschter
 * Punkt, ein neuer Termin). Es ist nur die eine Hälfte: Zusagen, die nach dem
 * Laden eingingen, stehen gar nicht im Zustand. Die fragt `gewechselteZusagen`
 * am Platz ab.
 *
 * Beide gehen **mit dem Schreiben ihrer Woche** hinaus: Fehlt sie, behält die
 * Datenbank den alten Inhaber, also gehört ihm auch weiter seine Zusage.
 *
 * Löschen dürfen Planer und Gruppenaufseher, die ihre Treffpunkte selbst
 * besetzen.
 */
function verfalleneZusagen(prev: AppState, next: AppState): { meeting: string[]; fs: Map<string, string[]> } {
  const meeting: string[] = []
  const fs = new Map<string, string[]>()
  if (prev.confirmations === next.confirmations) return { meeting, fs }
  for (const key of Object.keys(prev.confirmations)) {
    if (key in next.confirmations) continue
    const woche = fsTaskKeyWoche(key)
    if (woche === null) meeting.push(key)
    else fs.set(woche, [...(fs.get(woche) ?? []), key])
  }
  return { meeting, fs }
}

/**
 * Die Plätze der Zusammenkünfte, die mit dieser Aktion den Inhaber gewechselt
 * haben (`gewechseltePlaetze`): Ihre Zusagen verfallen, **auch wenn dieses
 * Gerät keine kennt**. Für die Treffpunkte fragt dasselbe
 * `geaenderteTreffpunktWochenSpeichern` (`fsVerwaisteZusagen`).
 */
function gewechselteZusagen(prev: AppState, next: AppState): string[] {
  if (prev.weeks === next.weeks) return []
  return next.weeks.flatMap((week, wi) => {
    const davor = prev.weeks[wi]
    // Mit den Diensten von vorher: Ging einer, sind seine Plätze jetzt leer.
    return davor && davor !== week && davor.start === week.start ? gewechseltePlaetze(davor, week, prev.services) : []
  })
}

/**
 * **Jede geänderte Treffpunkt-Woche wird geschrieben — abgelesen, nicht
 * aufgezählt** (16.10.2026), nach demselben Grundsatz wie die Wochen der
 * Zusammenkünfte (`geaenderteWochenSpeichern`).
 *
 * Bis dahin schrieb jede Aktion ihre Treffpunkt-Woche selbst: 18 Aktionen an
 * zehn Stellen, teils über einen festen Index (`sel.wi`, `prev.week`,
 * `weeks.length - 1`). Eine neue Aktion, die Treffpunkte ändert und dort
 * fehlte, verlor ihre Änderung beim nächsten Laden — und nichts schlug fehl.
 *
 * **Nur, was sich geändert hat.** Der Reducer gibt Unberührtem seine Referenz
 * zurück, und eine neue Woche hängt er hinten an (`addImportedWeek`), wie bei
 * den Wochen der Zusammenkünfte. Jedes Schreiben hebt den Stand
 * (`updated_at`), und die nächste Änderung eines anderen Planers an dieser
 * Woche gälte sonst als Konflikt.
 *
 * Die Kennung steht bei der Woche der Zusammenkünfte an derselben Stelle.
 * Fehlt sie, gibt es nichts zu bezeichnen, und dann bleiben auch die Zusagen
 * stehen: Die Datenbank behält den alten Leiter, also gehört ihm auch weiter
 * seine Zusage. Sonst gehen die in der Woche verfallenen Zusagen (`verwaist`)
 * mit ihr — gelöscht, wenn sie geschrieben ist.
 *
 * Geschrieben wird immer über den Bündler. `gebuendelt` wartet ab (Ort,
 * Grundplan, Umbenennen kommen je Tastenanschlag), sonst geht es `sofort`. Auch
 * dann über den Bündler: Wartet dort eine ältere Fassung derselben Woche — ein
 * eben getippter Ort, noch ohne den Leiter, der jetzt zugeteilt wurde —, ginge
 * sie sonst hinter dieser hinaus und nähme den Leiter zurück.
 */
function geaenderteTreffpunktWochenSpeichern(
  congId: string,
  prev: AppState,
  next: AppState,
  gebuendelt: boolean,
  verwaist: ReadonlyMap<string, string[]>,
): void {
  if (next.fsWeeks === prev.fsWeeks) return
  for (let wi = 0; wi < next.fsWeeks.length; wi++) {
    const week = next.weeks[wi]
    const fsWeek = next.fsWeeks[wi]
    if (!week || !fsWeek || prev.fsWeeks[wi] === fsWeek) continue
    verfallenVormerken(congId, 'treffpunkte', week.start, [
      ...(verwaist.get(week.start) ?? []),
      ...fsVerwaisteZusagen(prev.fsWeeks[wi], fsWeek, week.start),
    ])
    if (gebuendelt) fsWeekSaves.schedule(week.start, { congId, insts: fsWeek })
    else fsWeekSaves.sofort(week.start, { congId, insts: fsWeek })
  }
}

/**
 * Aktionen, deren Treffpunkt-Wochen **gebündelt** hinausgehen — wie
 * `GEBUENDELT` bei den Wochen. Der Ort eines Treffpunkts oder einer Regel kommt
 * je Tastenanschlag, eine Umbenennung zieht durch jede geleitete Woche. Das
 * Löschen einer Gruppe geht mit, obwohl es kein Tastenanschlag ist: Ihre
 * Regeln laufen über denselben gebündelten Weg (`grundplanSpeichern`).
 *
 * Wer hier fehlt, wird sofort geschrieben — mehr Anfragen, aber nichts geht
 * verloren. **Ob** geschrieben wird, hängt an keiner Liste.
 */
const FS_GEBUENDELT: readonly AppAction['type'][] = [
  'fsInstUpdate',
  'fsRuleAdd',
  'fsRuleUpdate',
  'fsRuleRemove',
  'removeGroup',
  'updatePerson',
]

/**
 * Eine Person ist aus dem Zustand verschwunden (`ohnePerson` im Reducer) — die
 * Datenbank zieht nach (`removePerson`). Die Treffpunkte, aus denen ihre Id
 * genommen wurde, schreibt der Aufrufer.
 */
function personEntfernt(prev: AppState, next: AppState, id: string): void {
  // Kein ausstehender Save darf sie danach wiederbeleben — und keiner auf eine
  // Person zeigen, die es nicht mehr gibt.
  personSaves.cancel(id)
  wannRegelSaves.cancel(id)
  // Die Verweise auf die Person räumt die Datenbank selbst
  // (`on delete set null`): Gruppen, das Versand-Tagebuch — und seit T105
  // auch `members.person_id`; ihren Anmelde-Link löscht sie mit
  // (`on delete cascade`). `members.person_id` stand hier bis dahin
  // von Hand, weil sie als einzige ohne Fremdschlüssel auskommen musste;
  // wer eine Person per Skript löschte, hinterließ eine Mitgliedschaft,
  // deren `my_person_id()` ins Leere zeigt.
  deletePersonRow(id)
  // Ihr Konto geht mit (21.10.2026, `kontoGehtMit`): die Mitgliedschaft hier,
  // das Konto löscht die Datenbank mit ihr (`members_konto_loeschen`).
  for (const m of prev.members) if (kontoGehtMit(m, id, prev.userId)) deleteMemberRow(m.userId)
  // Ihre Abwesenheiten gehen mit. Auch dort nullt die Datenbank nur die
  // Person (`absences_person_fk`): Die Zeilen blieben liegen, gehörten
  // niemandem mehr und kamen bei jedem Laden wieder mit — der Zustand hielt
  // sie bis zum 25.9.2026 sogar mit toter `personId` (T118).
  for (const a of prev.absences) if (a.personId === id) deleteAbsenceRow(a.id)
  // War sie die Letzte ihres Haushalts, geht der mit: Die Datenbank nullt
  // zwar `persons.fam`, die leere Zeile bliebe aber stehen und käme beim
  // nächsten Neuaufbau wieder mit.
  const haus = prev.persons.find((p) => p.id === id)?.fam
  if (haus && !next.persons.some((p) => p.fam === haus)) deleteHouseholdRow(haus)
}

/**
 * Der Grundplan der Treffpunkte, eine Zeile je Regel — gebündelt: Der Ort einer
 * Regel ist ein Freitextfeld, und ohne Bündelung ging je Tastenanschlag der
 * Grundplan einzeln an die Datenbank. Die Wochen, die sich dadurch geändert
 * haben, schreibt der Block unter dem Switch (`FS_GEBUENDELT`); `regenFsWeeks`
 * und `fsGruppeEntfernen` lassen Unberührtem seine Referenz.
 *
 * Auch das Löschen einer Gruppe geht hier durch, obwohl es kein Tastenanschlag
 * ist: Steht vom Tippen davor noch ein gebündelter Grundplan aus, schriebe ein
 * Schreiben am Bündel vorbei zuerst den neuen und 600 ms später den **alten**
 * Stand — samt der Regeln der gerade gelöschten Gruppe. Über denselben Writer
 * ersetzt der neue Stand den ausstehenden.
 */
function grundplanSpeichern(congId: string, prev: AppState, next: AppState): void {
  // Was dieser Planer geändert oder entfernt hat — nicht „alles, was ich kenne".
  zeilenPlanen(fsRuleSaves, congId, prev.fsRules, next.fsRules)
}

/**
 * Gruppenbesuche (T120): je Besuch nur, was sich geändert hat (neue Referenz),
 * gelöscht nur, was dieser Planer entfernt hat — wie beim Grundplan. Die
 * Treffpunkt-Wochen, in die sie eingetragen oder aus denen sie ausgetragen
 * wurden, schreibt der Block unter dem Switch, sofort: Hier wird geklickt,
 * nicht getippt, und mit der Woche gehen die Zusagen, die dabei verfallen.
 */
function besucheSpeichern(congId: string, prev: AppState, next: AppState): void {
  if (next.gruppenbesuche === prev.gruppenbesuche) return
  const { geaendert, entfernt } = zeilenAenderung(prev.gruppenbesuche, next.gruppenbesuche)
  if (geaendert.length || entfernt.length) saveGruppenbesuche(congId, geaendert, entfernt)
}

/**
 * Vorgemerkte Vorträge (T122) — wie die Gruppenbesuche: je Zeile nur, was sich
 * geändert hat, gelöscht nur, was hier entfiel. Die Wochen, in die der
 * Vortragsplan schrieb, gehen über den allgemeinen Block unter dem Switch
 * hinaus, mit dem Entzug für einen eigenen Redner, der seinen Vortrag verliert.
 */
function vortraegeSpeichern(congId: string, prev: AppState, next: AppState): void {
  if (next.vortraege === prev.vortraege) return
  const { geaendert, entfernt } = zeilenAenderung(prev.vortraege, next.vortraege)
  if (geaendert.length || entfernt.length) saveVortraege(congId, geaendert, entfernt)
}

/**
 * Vorgemerkte Termine (T242) — ebenso. Steht die Woche schon da, schrieb der
 * Reducer den Anlass gleich an sie; sie geht über den allgemeinen Block hinaus.
 */
function anlaesseSpeichern(congId: string, prev: AppState, next: AppState): void {
  if (next.vorgemerkteAnlaesse === prev.vorgemerkteAnlaesse) return
  const { geaendert, entfernt } = zeilenAenderung(prev.vorgemerkteAnlaesse, next.vorgemerkteAnlaesse)
  if (geaendert.length || entfernt.length) saveAnlaesse(congId, geaendert, entfernt)
}

/**
 * Die Anwesenden (T152): geschrieben wird nur die Zeile, die sich geändert hat
 * (neue Referenz), und in ihr **nur die Zahl, die sich geändert hat**.
 * Saalordner und Zoom-Ordner tragen jeder für sich ein, oft zur selben Zeit,
 * und keiner sieht die Zahl des anderen, bevor die App neu lädt — mit der
 * ganzen Zeile löschte der zweite die des ersten (Review 30.10.2026).
 * Gelöscht wird hier nie — leer heißt `null`, die Zeile bleibt.
 */
function anwesenheitSpeichern(congId: string, prev: AppState, next: AppState): void {
  if (next.anwesenheit === prev.anwesenheit) return
  const vorher = new Set(prev.anwesenheit)
  for (const a of next.anwesenheit) {
    if (vorher.has(a)) continue
    const alt = anwesenheitDer(prev.anwesenheit, a.woche, a.tab)
    const felder = ANWESENDE_FELDER.filter((f) => a[f] !== (alt?.[f] ?? null))
    if (felder.length) saveAnwesenheit(congId, a, felder)
  }
}

/**
 * Weitere Pläne (T120, Phase 5): Pläne gebündelt, Einträge sofort — und vor
 * einem Eintrag immer erst der Plan, auf den er zeigt (die Schreibschicht hält
 * die Reihenfolge in `planNacheinander`).
 *
 * Geschrieben wird je Eintrag nur, was neu oder geändert ist (neue Referenz),
 * gelöscht nur, was hier entfernt wurde.
 */
function plaeneSpeichern(congId: string, prev: AppState, next: AppState): void {
  zeilenPlanen(planSaves, congId, prev.plaene, next.plaene)
  if (next.planEintraege === prev.planEintraege) return
  const { geaendert, entfernt } = zeilenAenderung(prev.planEintraege, next.planEintraege)
  if (!geaendert.length && !entfernt.length) return
  planSaves.flush()
  savePlanEintraege(congId, geaendert, entfernt)
}

export function persist(prev: AppState, next: AppState, action: AppAction): void {
  if (action.type === 'hydrate') wartendesVerwerfen()
  /*
   * **Abmelden: Was gebündelt wartet, geht noch hinaus** — vor der Frage nach
   * der Versammlung, denn `logout` hat den Bestand schon geleert (16.10.2026).
   * Die wartenden Fassungen tragen ihre Versammlung selbst; die Sitzung endet
   * erst danach (`lib/abmelden.ts`).
   */
  if (action.type === 'logout') {
    ausstehendesSchreiben()
    return
  }
  const congId = next.congregationId
  const userId = next.userId
  if (!supabase || !congId || !userId) return
  // Offline-Momentaufnahme: nichts schreiben. Der Provider weist Schreib-
  // Aktionen bereits ab (readonly.ts) — hier als zweite Absicherung, damit ein
  // übersehener Pfad nicht in einen Schreibversuch auf veraltetem Stand läuft.
  if (next.staleAt) return

  // Welche Zusagen mit dieser Aktion verfallen — gelöscht wird jede erst, wenn
  // ihre Woche geschrieben ist: die der Treffpunkte mit ihrer Woche
  // (`geaenderteTreffpunktWochenSpeichern`), die der Zusammenkünfte gleich hier
  // vorgemerkt.
  const verfallen = verfalleneZusagen(prev, next)
  const fsVerwaist = verfallen.fs
  const wochenSchreiben = !OHNE_WOCHENSCHREIBEN.includes(action.type)
  // Vor jedem Schreiben vormerken, was an den Wochen hängt (`nachDemSchreiben`)
  // — das Schreiben einer Woche nimmt mit, was bis dahin vorgemerkt ist.
  if (wochenSchreiben) zusagenMitDerWoche(congId, [...verfallen.meeting, ...gewechselteZusagen(prev, next)])
  // Nicht nach `hydrate` und nicht nach einem Tausch — warum, steht an
  // `OHNE_ENTZUG`; der Reducer fragt dieselbe Liste (siehe unten).
  if (!OHNE_ENTZUG.has(action.type)) entzugNachDemSchreiben(entzogeneAller(prev, next))

  // Die Treffpunkt-Wochen schreibt keiner dieser Fälle selbst — das tut der
  // Block unter dem Switch, für jede, die sich geändert hat.
  switch (action.type) {
    case 'fsInstRemove':
    case 'fsInstZurueck':
      // Ein gestrichener Grundplan-Treffpunkt ist in seiner Regel vermerkt
      // (`FsRule.aus`) — ohne sie käme er beim nächsten Laden wieder.
      zeilenPlanen(fsRuleSaves, congId, prev.fsRules, next.fsRules)
      break
    case 'fsRuleAdd':
    case 'fsRuleUpdate':
    case 'fsRuleRemove':
      grundplanSpeichern(congId, prev, next)
      break
    case 'besuchHinzufuegen':
    case 'besuchEntfernen':
    case 'besuchAendern':
    case 'besuchBesucher':
    case 'besuchUebernehmen':
      besucheSpeichern(congId, prev, next)
      break
    case 'vortragsplanUebernehmen':
      vortraegeSpeichern(congId, prev, next)
      break
    case 'anlassVormerken':
    case 'anlassVormerkungWeg':
      anlaesseSpeichern(congId, prev, next)
      break
    case 'anwesenheitSetzen':
      anwesenheitSpeichern(congId, prev, next)
      break
    case 'trolleyAnlegen':
    case 'trolleyAendern':
    case 'trolleyEntfernt':
      // Wie der Grundplan: Was sich geändert hat, geht gebündelt als Upsert hinaus.
      // Ein entfernter Trolley (die Function hat ihn gelöscht) fällt dabei aus
      // dem Bündel — wartete er dort noch, legte ihn das Schreiben wieder an,
      // wie eine Person, die ihr eigenes Speichern wiederbelebt (`personEntfernt`).
      zeilenPlanen(trolleySaves, congId, prev.trolleys, next.trolleys)
      break
    case 'wpPlanAnlegen':
    case 'wpPlanAendern':
    case 'wpPlanLoeschen':
    case 'wpGruppenVerteilen':
    case 'wpEintragSetzen':
      plaeneSpeichern(congId, prev, next)
      break
    case 'persoenlichBescheid':
      // Nur, wenn der Reducer die Zeile kannte — sonst gäbe es nichts abzuhaken.
      if (next.persoenlich !== prev.persoenlich) persoenlichBescheid(action.key, action.name, action.ja)
      break
    case 'nachrichtGeschickt':
      if (next.nachrichten !== prev.nachrichten) nachrichtVermerken(action.keys, action.name)
      break
    case 'addPerson':
      personSofort(congId, action.person, undefined)
      break
    case 'updatePerson': {
      // Auto-Speichern mit Debounce: Tipp-Änderungen werden gebündelt
      const p = next.persons.find((x) => x.id === action.id)
      // Einen doppelten oder leeren Namen nimmt „Person bearbeiten" gar nicht
      // erst an (T110, seit T121 Phase 6b) — was hier ankommt, darf hinaus.
      if (p) personSaves.schedule(p.id, { congId, person: p, vorher: prev.persons.find((x) => x.id === action.id) })
      // Ein Gruppenwechsel beendet das Amt in der alten Gruppe — das schreibt
      // die Datenbank mit der Person (`aemter_beenden`): Die Gruppen ändert nur
      // der Admin, die Person auch der Planer. Der Reducer rechnet dasselbe
      // nur für die Anzeige (`aemterBeenden`).
      //
      // Die Namensänderung in den Wochen (renameInWeeks) und in den
      // Treffpunkten (fsRenameLeader) schreibt der Block unter dem Switch,
      // **gebündelt** (`GEBUENDELT`, `FS_GEBUENDELT`). Ein Nachname mit zwölf
      // Buchstaben schrieb sonst zwölfmal jede Woche, in der die Person einen
      // Treffpunkt leitet — bei zwanzig geleiteten Wochen 240 Anfragen für eine
      // berichtigte Schreibweise. `flush()` beim Verlassen der Ansicht holt sie
      // ein (`selectPerson`/`navigate`/`logout`).
      //
      // Admin- und Planer-Recht sofort in gespiegelte Konten schreiben — beide
      // Rechte stehen in derselben Zeile.
      if ('adminVorgemerkt' in action.patch || 'zuteilerVorgemerkt' in action.patch) {
        for (const m of next.members) {
          if (m.personId === action.id && m.userId !== next.userId) saveMemberRow(m, prev.members.find((x) => x.userId === m.userId))
        }
      }
      break
    }
    case 'selectPerson':
    case 'navigate': {
      // Ansicht verlassen → alle ausstehenden Debounce-Saves sofort schreiben
      // (das Abmelden steht oben, vor der Frage nach der Versammlung)
      ausstehendesSchreiben()
      break
    }
    case 'removePerson': {
      personEntfernt(prev, next, action.id)
      // Die gelösten Verweise (T38) müssen auch in der Datenbank landen —
      // sonst zeigt der Fremdschlüssel dort weiter ins Leere. Die Wochen der
      // Zusammenkünfte und der Treffpunkte übernimmt der Block unter dem Switch.
      break
    }
    case 'setFamily': {
      // Die Haushalts-Id wurde bei beiden (bzw. mehreren) Beteiligten geändert.
      const geaendert = next.persons.filter(
        (p) => prev.persons.find((q) => q.id === p.id)?.fam !== p.fam,
      )
      if (geaendert.length === 0) break
      // Der Haushalt ist eine eigene Zeile, auf die `persons.fam` zeigt — er
      // muss also **vor** den Personen dastehen. `saveFamily` hält diese
      // Reihenfolge ein; sie ist der einzige Grund, warum es die Funktion gibt.
      // Was von ihnen gebündelt wartet, bleibt: Es trägt nur seine eigenen
      // Spalten, `fam` ist nicht dabei.
      const haushalt = geaendert.find((p) => p.fam)?.fam
      if (haushalt) saveFamily(congId, haushalt, geaendert)
      else for (const p of geaendert) personSofort(congId, p, prev.persons.find((q) => q.id === p.id))
      // Der letzte Haushalt, den niemand mehr trägt, verschwindet. Ohne das
      // bliebe eine leere Zeile stehen, an der nie wieder jemand hängt.
      const verwaist = new Set(
        geaendert
          .map((p) => prev.persons.find((q) => q.id === p.id)?.fam)
          .filter((f): f is string => Boolean(f)),
      )
      for (const alt of verwaist) {
        if (!next.persons.some((p) => p.fam === alt)) deleteHouseholdRow(alt)
      }
      break
    }
    case 'planerNotizSetzen':
      // Nur, wenn der Reducer sie wirklich geändert hat — so, wie er sie
      // bereinigt hat (ohne Rand, gekürzt).
      if (next.planerNotizen !== prev.planerNotizen) {
        savePlanerNotiz(congId, action.personId, next.planerNotizen[action.personId] ?? '')
      }
      break
    case 'wannRegelSetzen':
      if (next.einschraenkungen !== prev.einschraenkungen) {
        wannRegelSaves.schedule(action.personId, { congId, regel: next.einschraenkungen.wann[action.personId] ?? {} })
      }
      break
    case 'nichtZusammen':
      if (next.einschraenkungen !== prev.einschraenkungen) {
        saveNichtZusammen(congId, personenPaar(action.personId, action.mit), action.an)
      }
      break
    case 'addAbsence':
      // Person und Ersteller stehen im Datensatz — der Planer trägt hier auch
      // für andere ein, und `next.personId` wäre dann seine eigene Person.
      saveAbsence(congId, action.absence)
      break
    case 'removeAbsence':
      deleteAbsenceRow(action.id)
      break
    case 'addService': {
      const pos = next.services.length - 1
      if (pos >= 0) saveService(congId, action.service, pos)
      break
    }
    case 'changeServiceCount':
    case 'renameService': {
      // Nur die geänderte Spalte geht hinaus (`zeileSchreiben`): Platzzahl und
      // Name pflegen zwei Bedienelemente, womöglich an zwei Geräten.
      const idx = next.services.findIndex((s) => s.key === action.key)
      const svc = next.services[idx]
      if (svc) saveService(congId, svc, idx, zeilenstandIn(prev.services, (s) => s.key === action.key))
      break
    }
    case 'removeService': {
      deleteServiceRow(congId, action.key)
      geaenderteSchreiben(prev.services, next.services, (s) => s.key, (svc, pos, alt) => saveService(congId, svc, pos, alt))
      // Die drei Spuren des Dienstes (data/dienste.ts) hat der Reducer aus dem
      // Zustand genommen — die Bereiche gehen hier an die Datenbank, die
      // Platzreihen und Zusagen im Block unter dem Switch. Nur die wirklich
      // geänderten Personen: unveränderte behalten ihre Referenz, und die
      // Listen sind indexgleich (`dienstBereichEntfernen` bildet der Reihe
      // nach ab).
      geaenderteSchreiben(prev.persons, next.persons, (p) => p.id, (p, _pos, alt) => personSofort(congId, p, alt?.eintrag))
      break
    }
    case 'addGroup':
      // Die Position ist der Index in der Liste — sie hängt sich hinten an.
      // Ohne sie stünden alle Gruppen auf 0, und die Ladereihenfolge wäre die
      // Ablage der Datenbank (siehe `saveGroupRow`).
      saveGroupRow(congId, action.group, next.groups.length - 1)
      break
    case 'updateGroup': {
      const idx = next.groups.findIndex((g) => g.id === action.id)
      const group = next.groups[idx]
      if (group) saveGroupRow(congId, group, idx, zeilenstandIn(prev.groups, (g) => g.id === action.id))
      break
    }
    case 'removeGroup':
      deleteGroupRow(action.id)
      geaenderteSchreiben(prev.groups, next.groups, (g) => g.id, (grp, pos, alt) => saveGroupRow(congId, grp, pos, alt))
      // Mitglieder der Gruppe haben grp=null bekommen → mitschreiben
      for (const p of next.persons) {
        if (prev.persons.find((q) => q.id === p.id)?.grp === action.id) savePersonGroup(p)
      }
      // Ihre Treffpunkte sind mit ihr gegangen. Die Datenbank räumt das seit
      // T105 selbst — `fs_rules.grp` zeigt per Fremdschlüssel auf `groups` und
      // ist `on delete cascade`. Geschrieben wird trotzdem: Die Regeln stehen
      // auch im Zustand, die daraus erzeugten Wochen (`fs_weeks`) hängen an
      // keinem Fremdschlüssel, und der Löschauftrag über die Kennung ist
      // gegenüber der Kaskade nur eine Wiederholung, keine zweite Wahrheit.
      grundplanSpeichern(congId, prev, next)
      break
    case 'markAllRead':
      markNotificationsRead(congId, userId)
      break
    case 'clearNotifs':
      deleteNotifications(congId, userId)
      break
    case 'mitteilungGelesen': {
      // Nur, was der Reducer wirklich umgestellt hat. Eine hier entstandene
      // Zeile (`local`) steht unter ihrer Kennung gar nicht in der Datenbank —
      // die Planer haben dort je eine eigene Abschrift (`notify_planners`).
      const vorher = prev.notifs.find((n) => n.id === action.id)
      if (vorher && !vorher.read && !vorher.local) markNotificationRead(congId, userId, action.id)
      break
    }
    case 'confirmTask':
      saveConfirmation(congId, userId, action.id, 'bestätigt')
      // „Doch bestätigen" nach der Absage eines Hilfsdienstes: Das Gesuch ist
      // erledigt, die Zeilen „Ersatz gesucht" bei den Angepingten müssen weg —
      // fremde Glocken, das kann nur der Server. Bis zum 25.9.2026 räumte sie
      // allein das Einspringen (T86); der Absagende ließ sie stehen (T118).
      if (helperKeyParts(action.id) && prev.confirmations[action.id] === 'verhindert') {
        substituteWithdraw(action.id)
      }
      break
    case 'confirmAll':
      // Dieselbe Zusage wie einzeln, für jede Aufgabe, die gerade offen stand.
      for (const task of prev.myTasks) {
        if (task.status === 'offen') saveConfirmation(congId, userId, task.id, 'bestätigt')
      }
      break
    case 'zusageZurueck':
      // Nur, was der Reducer wirklich zurückgenommen hat — eine inzwischen
      // abgesagte Aufgabe behält ihre Zeile.
      zusageZuruecknehmen(
        congId,
        userId,
        action.ids.filter((id) => prev.confirmations[id] === 'bestätigt' && !(id in next.confirmations)),
      )
      break
    case 'declineTask':
      for (const id of action.ids) {
        saveConfirmation(congId, userId, id, 'verhindert')
        // Hilfsdienst: automatisch Ersatz suchen (qualifizierte Personen anpingen).
        if (helperKeyParts(id)) substituteSeek(id)
      }
      // Wer plant, erfährt es — in der Glocke je Aufgabe und, wo neu zuzuteilen
      // ist, mit einem Push für alle. Empfänger und Wortlaut bestimmt die
      // Function (`absageMelden`).
      absageMelden(action.ids, action.nachricht)
      break
    case 'takeSubstitute':
      // Nicht clientseitig speichern (Wochen/Bestätigungen sind planer-only) —
      // die Edge Function trägt ein und benachrichtigt Ursprungsperson + Planer.
      substituteTake(action.key)
      break
    case 'gesuchAblehnen': {
      // „Nein, danke" (1.11.2026): am Konto, damit es auf jedem Gerät gilt.
      // Nur, wenn der Reducer es eben erst vermerkt hat.
      const req = next.substituteReqs.find((r) => r.key === action.key)
      if (req && next.abgelehnteGesuche !== prev.abgelehnteGesuche) gesuchAblehnen(congId, userId, req.key, req.declinedBy)
      break
    }
    case 'platzUebernehmen':
      // Ebenso: Den offenen Platz trägt die Edge Function ein, samt Zusage.
      platzFuellen(action.key)
      break
    case 'changeReminder':
    case 'setReminder':
    case 'toggleReminderRepeat':
    case 'setAuxClass':
    case 'setCongLang':
    case 'addProgLang':
    case 'removeProgLang':
      einstellungenSpeichern(congId, prev, next)
      break
    case 'updateCongregation': {
      const info = geaenderteFelder(prev.congregation, next.congregation)
      if (Object.keys(info).length > 0) congSaves.schedule('info', { congId, info })
      break
    }
    case 'updateMember': {
      const member = next.members.find((m) => m.userId === action.userId)
      if (member) saveMemberRow(member, prev.members.find((m) => m.userId === action.userId))
      break
    }
    case 'removeMember': {
      deleteMemberRow(action.userId)
      // Den Link der Person mit — siehe Reducer.
      const personId = prev.members.find((m) => m.userId === action.userId)?.personId
      if (personId) deleteAnmeldeLink(personId)
      break
    }
  }

  // Jede Woche, die sich geändert hat — siehe `geaenderteWochenSpeichern`. Die
  // verfallenen Zusagen ihrer Plätze gehen mit, wenn sie geschrieben ist (oben).
  // Ebenso jede Treffpunkt-Woche mit den Zusagen, die in ihr verfallen sind.
  if (wochenSchreiben) {
    geaenderteWochenSpeichern(congId, prev, next, GEBUENDELT.includes(action.type))
    geaenderteTreffpunktWochenSpeichern(congId, prev, next, FS_GEBUENDELT.includes(action.type), fsVerwaist)
  }

  /*
   * Eine hier entstandene Mitteilung („Programm importiert") an alle schicken,
   * die planen — je Empfänger eine eigene Zeile mit eigenem Gelesen-/Lösch-
   * Status. Das steht nur Admin und Planer zu (`notify_planners` weist jeden
   * anderen ab). Erinnerungen erzeugt die Edge Function selbst (adressiert an
   * die betroffene Person), und die Absage ebenso (`absageMelden` oben): Sie
   * prüft, wem der Platz gehört, braucht einen Push, und bei einem
   * Gruppentreffpunkt erfährt es auch, wer die Gruppe leitet.
   *
   * Erkannt am `local`-Kennzeichen, das der Reducer beim Erzeugen setzt, und
   * an ihrer Kennung: Sie war vorher nicht da. Am Objekt allein läse sich eine
   * eben als gelesen markierte Zeile wie eine neue und ginge noch einmal an
   * alle. Daran, dass die Liste länger wurde, ginge es auch nicht: `hydrate`
   * lädt die gespeicherten Mitteilungen, und aus jedem Laden
   * würde eine neue, die beim nächsten Laden wieder mitkäme. Eine Aufzählung
   * der auslösenden Aktionen wäre die zweite Buchführung gewesen — wer eine
   * vergisst, merkt es nie, weil nichts fehlschlägt.
   *
   * **Die Empfänger sucht die Datenbank** (`notify_planners`), nicht der
   * Client: Sie weiß, wer jetzt plant — der geladene Stand kann älter sein.
   */
  const neu = next.notifs[0]
  if (neu?.local && !prev.notifs.some((n) => n.id === neu.id) && neu.type !== 'verhindert') {
    notifyPlanners(neu.type, neu.title, neu.text, neu.taskId)
  }

  /*
   * **Wem ein Platz genommen wurde, von dem er wusste, erfährt es** — sobald
   * die Woche geschrieben ist, vorgemerkt am Anfang dieser Funktion
   * (`entzugNachDemSchreiben`, 16.10.2026). T99; seit dem 15.10.2026 nicht nur,
   * wer zugesagt hat, sondern auch, wem er gemeldet wurde
   * (`entzogeneZuteilungen`).
   *
   * Nach demselben Grundsatz wie oben an **einer** Stelle für alle Wege:
   * einzeln zuteilen, umteilen, entfernen, Auto-Zuteilung und ihr
   * Zurücknehmen, Treffpunkt-Leiter, Treffpunkt-Auto — und alles, was künftig
   * dazukommt. Eine Aufzählung der
   * auslösenden Aktionen wäre die zweite Buchführung: wer eine vergisst, merkt
   * es nie, weil nichts fehlschlägt — es geht nur eine Nachricht weniger
   * hinaus, und der Betroffene übt weiter für einen Platz, den er nicht mehr
   * hat.
   *
   * Gezählt wird am vorigen Stand: Der Reducer hat Zusage und Tagebuch-Eintrag
   * zu diesem Zeitpunkt schon abgeräumt (`ohneEntzogene`), dort stehen sie noch.
   *
   * `hydrate` ist ausgenommen, und nur das: Dort wird der ganze Bestand
   * ersetzt, und ein Neuladen nach einem Schreibkonflikt brächte sonst Wochen
   * voller vermeintlicher Entzüge hervor.
   *
   * **Erst sammeln, dann einmal schicken.** Je Entzug ein eigener Aufruf hieß:
   * Die Function las für jeden davon aufs Neue alle Mitglieder, alle Personen
   * und alle Push-Abos der Versammlung. Eine Auto-Zuteilung fasst aber eine
   * ganze Zusammenkunft an, und `setAuxClass` oder `fsRuleAdd` fassen alle 52
   * Wochen auf einmal an — aus einer Handlung wurden Dutzende Aufrufe.
   * Gesammelt ist es einer, und wer zwei Plätze verliert, bekommt eine
   * Nachricht statt zweier.
   *
   * Was vorgemerkt ist und von keinem Schreiben aufgenommen wurde, geschieht
   * jetzt (`liegenGebliebenesAusfuehren`) — die Woche hat sich dann nicht
   * geändert, oder sie schreibt eine Function (`OHNE_WOCHENSCHREIBEN`).
   */
  liegenGebliebenesAusfuehren()
}
