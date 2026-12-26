import { useEffect, useRef } from 'react'

/**
 * Lässt die Zurück-Geste (bzw. die Zurück-Taste) eine Ebene schließen, statt
 * die App zu verlassen.
 *
 * Auf dem Handy ist Zurück die meistgenutzte Geste überhaupt. Die App führt
 * keinen Verlauf je Adresse (kein Routing) — ohne das hier verließe Zurück sie
 * bei jedem Druck.
 *
 * Solange eine Ebene offen ist, liegt für sie ein zusätzlicher Verlaufseintrag
 * auf dem Stapel. Zurück entfernt ihn und schließt damit die Ebene. Wird sie
 * anders geschlossen (Knopf, Escape, Hintergrund-Tipp, ein anderer
 * Bildschirm), räumen wir den Eintrag selbst wieder ab.
 *
 * **Mehrere Ebenen übereinander** bringen jede ihren eigenen Eintrag mit, und
 * Zurück nimmt davon genau einen. Angesprochen ist immer nur die oberste:
 * Das S-89-Formular wird aus dem Zuteilungs-Sheet heraus geöffnet, und ein
 * Zurück räumte früher den ganzen Stapel ab — dieselbe Regel wie bei
 * `useEscape`, und aus demselben Grund: Ein Blatt weiß nicht, ob über ihm noch
 * eines liegt.
 *
 * **Seit dem 4.10.2026 auch Bildschirme und Unteransichten** (Zurück am Handy,
 * Variante B): Ein Bildschirm außer Start, ein Personen-Detail, ein geöffneter
 * Plan — jedes ist eine Ebene mit eigenem Eintrag. Zurück schließt zuerst das
 * Blatt, dann die Unteransicht, dann führt es zu Start; von Start aus verlässt
 * es die App. Welche Ebene oben liegt, entscheidet ihr **Rang** und erst bei
 * Gleichstand die Reihenfolge: Gehen zwei im selben Augenblick auf, hängt React
 * die Kinder vor den Eltern ein.
 *
 * **Geht eine Ebene ohne Geste auf** — der Bildschirm nach einem Push-Tipp —,
 * hält statt des Eintrags ein `CloseWatcher` die Zurück-Taste fest, bis eine
 * Ebene mit Geste aufgeht und den Eintrag nachträgt (siehe „Ohne Geste kein
 * Eintrag").
 */
const MARKER = 'cpOverlay'

/** Wie weit oben eine Ebene liegt: Zurück trifft immer die höchste. */
export type Ebene = 'bildschirm' | 'unteransicht' | 'blatt'

const RANG: Record<Ebene, number> = { bildschirm: 0, unteransicht: 1, blatt: 2 }

/** Eine offene Ebene. Ein eigenes Objekt je Einhängung — zwei gleiche wären sonst nicht zu unterscheiden. */
interface Lage {
  rang: number
  /** Reihenfolge der Einhängung — bei gleichem Rang ist die jüngste oben. */
  nr: number
  /**
   * Ein Zurück-Druck hat den Eintrag dieser Ebene schon genommen; beim
   * Schließen ist dann nichts mehr abzuräumen.
   *
   * Hier stand die Frage „liegt noch ein markierter Eintrag obenauf?" — und die
   * konnte nicht unterscheiden, **wessen** Eintrag das ist. Lagen zwei Blätter
   * übereinander, nahm Zurück den Eintrag des oberen; dessen Aufräumen sah dann
   * den (ebenso markierten) Eintrag des unteren, hielt ihn für den eigenen und
   * nahm ihn mit. Das untere Blatt stand offen ohne Eintrag da, und der nächste
   * Zurück-Druck verließ die App (gemessen am 4.10.2026,
   * `zurueck-stapel.test.tsx`).
   */
  verbraucht: boolean
  /** Hält statt eines Verlaufseintrags die Zurück-Taste fest (siehe „Ohne Geste kein Eintrag"). */
  waechter: Waechter | null
  schliessen: () => void
}

/** Im Zustand eines Eintrags: der wievielte eigene er ist — daran zeigt sich die Richtung. */
const TIEFE = 'cpTiefe'

/** Die offenen Ebenen, in der Reihenfolge ihrer Einhängung. */
const stapel: Lage[] = []
let einhaengungen = 0

/** Wer erfahren will, dass eine Ebene zugegangen ist (`nachDemSchliessen`). */
const beimSchliessen = new Set<() => void>()

/**
 * **Liegt ein Blatt offen?** — ein `Sheet`, das Menü, der Film „Erste
 * Schritte": jede Ebene über Bildschirm und Unteransicht. Für das Nachladen bei
 * der Rückkehr (`useNachladenBeiRueckkehr`): Solange ein Blatt offen ist, wird
 * darin womöglich getippt.
 */
export function blattOffen(): boolean {
  return stapel.some((lage) => lage.rang === RANG.blatt)
}

/** `melden`, sobald eine Ebene zugegangen ist — gleich welche. Gibt die Abmeldung zurück. */
export function nachDemSchliessen(melden: () => void): () => void {
  beimSchliessen.add(melden)
  return () => void beimSchliessen.delete(melden)
}

/*
 * **Die Buchführung über die eigenen Einträge.**
 *
 * Bis zum 4.10.2026 schickte jede schließende Ebene sofort ihr eigenes
 * `history.back()` los und kündigte es an, damit der folgende `popstate` nicht
 * als Druck des Nutzers galt. Das brach, sobald im selben Augenblick eine
 * andere Ebene aufging — das Handy-Menü schließt, der gewählte Bildschirm
 * öffnet: Deren `pushState` brach das noch laufende `back()` ab (in jsdom
 * gemessen, `zurueck-am-handy.test.tsx`; ob ein Browser es auch tut, ist Sache
 * der Engine, und darauf darf nichts beruhen). Die Ankündigung blieb liegen und
 * verschluckte den nächsten echten Zurück-Druck.
 *
 * Jetzt wird gezählt, nicht sofort gehandelt:
 *
 * - Was zugeht, wird gezählt (`abzuraeumen`) und erst in einer Mikroaufgabe
 *   abgeräumt — nach allen Effekten desselben Augenblicks. Geht dabei eine
 *   andere Ebene auf, steht ihr `pushState` damit immer **vor** dem `back()`,
 *   und nichts bricht ab.
 * - Ein eigener Rückschritt ist `unterwegs`, bis sein `popstate` da ist. Geht
 *   in der Zeit eine Ebene auf (ein späterer Augenblick), legt sie ihren
 *   Eintrag erst danach an (`nachzutragen`).
 * - Ein einziger Horcher entscheidet: eigener Rückschritt oder Druck des
 *   Nutzers. Ein Druck schließt die oberste Ebene.
 * - **Nicht jedes `popstate` ist ein Druck.** Auch ein Sprung auf `#go=…` (ein
 *   Push-Tipp bei offener App, sw.js) und die Vor-Taste lösen eines aus. Beide
 *   werden zurückgenommen, ohne etwas zu schließen.
 *
 * Hier stand anfangs noch ein Ausgleich (die neue Ebene übernimmt den Eintrag
 * der eben geschlossenen). Die Mutationsprobe zeigte: Ohne ihn ändert sich
 * nichts, die Mikroaufgabe trägt den Fall allein — also weg damit.
 */
let abzuraeumen = 0
let unterwegs = 0
let nachzutragen = 0
let geplant = false
let horcht = false

/** Die Tiefe des Eintrags, auf dem der Verlauf zuletzt stand. */
let tiefe = 0

function tiefeJetzt(): number {
  return (history.state as Record<string, number> | null)?.[TIEFE] ?? 0
}

function eintragAnlegen(): void {
  tiefe = tiefeJetzt() + 1
  history.pushState({ ...history.state, [MARKER]: true, [TIEFE]: tiefe }, '')
}

/** Selbst einen Schritt (oder `n`) zurückgehen; das folgende `popstate` ist dann kein Druck. */
function zurueckgehen(n = 1): void {
  unterwegs++
  if (n === 1) history.back()
  else history.go(-n)
}

/** Eine Ebene ist aufgegangen und braucht einen Eintrag. */
function eintragen(): void {
  if (unterwegs > 0) {
    nachzutragen++ // erst, wenn der eigene Rückschritt angekommen ist
    return
  }
  eintragAnlegen()
}

/** Eine Ebene ist ohne Zurück-Druck zugegangen — ihr Eintrag muss weg. */
function austragen(): void {
  if (nachzutragen > 0) {
    nachzutragen-- // ihr Eintrag war noch gar nicht angelegt
    return
  }
  // Liegt gar kein Eintrag von uns obenauf und ist nichts unterwegs, gibt es
  // nichts abzuräumen — ein `back()` ginge dann aus der App hinaus.
  const state = history.state as Record<string, unknown> | null
  if (unterwegs === 0 && abzuraeumen === 0 && !state?.[MARKER]) return
  abzuraeumen++
  planen()
}

function planen(): void {
  if (geplant) return
  geplant = true
  queueMicrotask(aufraeumen)
}

function aufraeumen(): void {
  geplant = false
  if (abzuraeumen === 0 || unterwegs > 0) return // nach dem laufenden Rückschritt (siehe `beimPopstate`)
  const n = abzuraeumen
  abzuraeumen = 0
  zurueckgehen(n)
}

/**
 * Die Ebene, die ein Zurück-Druck jetzt meint: höchster Rang, bei Gleichstand
 * die jüngste — und keine, die ein früherer Druck schon getroffen hat. So
 * schließen zwei schnelle Drücke zwei Ebenen, nicht zweimal dieselbe.
 */
function oberste(): Lage | undefined {
  let beste: Lage | undefined
  for (const lage of stapel) {
    if (lage.verbraucht) continue
    if (!beste || lage.rang > beste.rang || (lage.rang === beste.rang && lage.nr > beste.nr)) beste = lage
  }
  return beste
}

function beimPopstate(): void {
  const vorher = tiefe
  tiefe = tiefeJetzt()
  // Ein Sprung auf `#go=…` hat einen Eintrag angehängt, den niemand braucht.
  // Zurück geht es erst nach `hashchange`: Dann hat die App das Ziel gelesen
  // (`AppShell`). Bis dahin gilt der Rückschritt schon als unterwegs.
  if (location.hash.startsWith('#go=')) {
    unterwegs++
    window.addEventListener('hashchange', () => history.back(), { once: true })
    return
  }
  if (unterwegs > 0) {
    // Der eigene Rückschritt ist angekommen. Was inzwischen aufging, bekommt
    // jetzt seinen Eintrag; was inzwischen zuging, geht jetzt.
    unterwegs--
    for (; nachzutragen > 0; nachzutragen--) eintragAnlegen()
    if (abzuraeumen > 0) planen()
    return
  }
  // Vorwärts: Die Ebene dieses Eintrags ist längst zu.
  if (tiefe > vorher) {
    zurueckgehen()
    return
  }
  const lage = oberste()
  if (!lage) return
  lage.verbraucht = true
  lage.schliessen()
}

/*
 * **Ohne Geste kein Eintrag, sondern ein Wächter** (4.10.2026).
 *
 * Chromium schützt den Verlauf vor Seiten, die ungefragt Einträge stapeln:
 * Ruft eine Seite `pushState`, ohne dass seit der letzten Navigation durch den
 * Browser (Laden, dessen Zurück oder Vor) eine Geste kam, markiert es **alle**
 * Einträge des Dokuments als überspringbar. Die Zurück-Taste springt über sie
 * hinweg — auf Android heißt das: Bleibt kein anderer Eintrag, schließt die
 * App. Erst die nächste Geste hebt die Markierung auf. `history.back()`
 * überspringt nie; die Regel trifft nur die Taste (Chromium,
 * `docs/history_manipulation_intervention.md`; nachgemessen am 4.10.2026 im
 * Produktions-Build).
 *
 * Genau so öffnet ein Push-Tipp die App: Der Bildschirm aus `#go=…` geht auf,
 * ohne dass jemand getippt hat. Sein Eintrag war markiert, und der erste
 * Zurück-Druck schloss die App, statt zu Start zu führen.
 *
 * Einen Eintrag, den die Taste nicht überspringt, kann eine Seite ohne Geste
 * nicht anlegen. Ihn erst bei der ersten Geste nachzutragen, änderte allein
 * nichts — die Geste heilt die Markierung ohnehin; offen bleibt der Druck
 * davor. Den fängt nur ein `CloseWatcher` ab (Chromium 120+): Die Zurück-Taste
 * auf Android und Esc am Desktop sind für ihn eine „close request", und ohne
 * Geste darf eine Seite eine Gruppe davon haben. Deshalb:
 *
 * - Geht eine Ebene ohne Geste auf und liegen darunter nur Ebenen mit Wächter
 *   (oder gar keine), bekommt sie einen Wächter statt eines Eintrags. Sein
 *   `close` schließt sie wie ein Zurück-Druck.
 * - Die nächste Ebene, die mit Geste aufgeht, trägt deren Einträge vor ihrem
 *   eigenen nach und baut die Wächter ab. Chromium bedient Wächter vor dem
 *   Verlauf; bliebe einer liegen, schlösse die Taste die untere Ebene statt der
 *   oberen. Zwei `pushState` in einer Geste markieren nichts (gemessen).
 * - Liegt schon eine Ebene mit Eintrag offen, bekommt auch die neue einen
 *   Eintrag: Ein Wächter darüber schlösse zuerst sie, auch wenn die Ebene
 *   darunter höher rangiert (ein offenes Blatt, während der Bildschirm wechselt).
 * - Ohne `CloseWatcher` (Firefox, Safari, jsdom) oder ohne
 *   `navigator.userActivation` bleibt es beim Eintrag.
 *
 * Ob seit der letzten Navigation durch den Browser eine Geste kam, verrät keine
 * Schnittstelle. `isActive` — eine Geste in den letzten Sekunden — ist die
 * vorsichtige Näherung: Wo sie fehlt, obwohl Chromium nicht markiert hätte
 * (eine Ebene geht lange nach dem Tipp auf), steht eben ein Wächter, und der
 * schließt die Ebene genauso. Esc am Desktop führt in diesem Zustand — eine
 * Ebene ohne Geste, noch kein Klick — ebenfalls zurück; so mit dem Betreiber
 * abgestimmt.
 */

/** Chromiums `CloseWatcher`, so weit er hier gebraucht wird — TypeScript 6 kennt ihn noch nicht. */
interface Waechter {
  onclose: (() => void) | null
  destroy(): void
}

function waechterKlasse(): (new () => Waechter) | undefined {
  return (globalThis as { CloseWatcher?: new () => Waechter }).CloseWatcher
}

/** Steht gerade keine Geste an? Ohne `navigator.userActivation` (ältere Browser, jsdom) gilt: unbekannt, also nein. */
function ohneGeste(): boolean {
  return (navigator as { userActivation?: UserActivation }).userActivation?.isActive === false
}

/** Eine Ebene geht mit Geste auf: Die Ebenen mit Wächter bekommen jetzt ihren Eintrag. */
function waechterAbloesen(): void {
  for (const lage of stapel) {
    if (!lage.waechter) continue
    lage.waechter.destroy()
    lage.waechter = null
    eintragen()
  }
}

/** Ein Wächter statt eines Eintrags; die Zurück-Taste schließt die Ebene über ihn. */
function waechterAufstellen(lage: Lage, Klasse: new () => Waechter): void {
  const waechter = new Klasse()
  waechter.onclose = () => {
    lage.waechter = null
    lage.verbraucht = true
    lage.schliessen()
  }
  lage.waechter = waechter
}

/**
 * **Erst das Feld verlassen, dann schließen** (Griff 35, 15.10.2026).
 *
 * Felder, die beim Verlassen übernehmen (Vortragsthema, Lieder, Titel eines
 * Punkts), verschwinden mit ihrer Ebene — und die Zurück-Taste nimmt den
 * Fokus nicht mit: Das Feld ging ohne `blur`, die Eingabe war weg. Das Blatt
 * verließ sein Feld schon selbst (`Sheet`, `beenden`), Bildschirm und
 * Unteransicht nicht; hier gilt es für jede Ebene, solange der Zustand noch der
 * alte ist.
 */
function feldVerlassen(): void {
  const aktiv = document.activeElement
  if (aktiv instanceof HTMLElement && aktiv !== document.body) aktiv.blur()
}

/**
 * **Zurück im Kopf wie die Zurück-Taste** (T144): schließt die Ebene, die ein
 * Druck jetzt träfe (`oberste`). Sie ist dabei nicht `verbraucht` — ihr Eintrag
 * geht wie bei jedem Schließen ohne Druck (`austragen`).
 *
 * Bis zum Review von T144 führte der Kopf am Handy unter „Planung" stur eine
 * Ebene hinauf: Standen die Zusagen der Woche offen, sprang er zu den Wochen,
 * während die Taste erst die Zusagen schloss — zwei Pfeile übereinander mit
 * zwei Zielen.
 */
export function zurueckWieDieTaste(): void {
  oberste()?.schliessen()
}

/**
 * @param ebene Wo die Ebene liegt — ein Blatt (Standard) über einer
 *   Unteransicht über einem Bildschirm.
 */
export function useBackDismiss(active: boolean, onDismiss: () => void, ebene: Ebene = 'blatt'): void {
  // Über eine Ref, damit ein neu erzeugtes onDismiss den Effekt nicht neu
  // startet (das würde den Verlaufseintrag doppeln).
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss

  useEffect(() => {
    // Gehorcht wird auch ohne offene Ebene: Ein Push-Sprung auf Start hängt
    // ebenfalls einen Eintrag an.
    if (!horcht) {
      tiefe = tiefeJetzt()
      window.addEventListener('popstate', beimPopstate)
      horcht = true
    }
    if (!active) return
    const lage: Lage = {
      rang: RANG[ebene],
      nr: ++einhaengungen,
      verbraucht: false,
      waechter: null,
      schliessen: () => {
        feldVerlassen()
        dismiss.current()
      },
    }
    const Klasse = waechterKlasse()
    if (Klasse && ohneGeste() && stapel.every((andere) => andere.waechter)) {
      waechterAufstellen(lage, Klasse)
      stapel.push(lage)
    } else {
      waechterAbloesen()
      stapel.push(lage)
      eintragen()
    }
    return () => {
      const i = stapel.indexOf(lage)
      if (i >= 0) stapel.splice(i, 1)
      if (lage.waechter) {
        lage.waechter.destroy() // ohne Eintrag ist nichts abzuräumen
        lage.waechter = null
      } else if (!lage.verbraucht) austragen()
      for (const melden of [...beimSchliessen]) melden()
    }
  }, [active, ebene])
}
