/**
 * **Freitext, den kein Übersetzer anfassen darf** — Personennamen und Orte.
 *
 * Mitteilungen stehen kanonisch deutsch in der Datenbank; übersetzt wird erst
 * beim Anzeigen, und zwar Atom für Atom entlang der „ · “-Grenzen
 * (`buildTranslator`). Der Rumpf einer Mitteilung mischt dabei drei Welten:
 * eine Rolle oder einen Dienstnamen (Wörterbuch), einen Termin (Wörterbuch)
 * und den **Namen einer Person** (Freitext). Für den Übersetzer sehen alle drei
 * gleich aus.
 *
 * Das ging schief, und nicht selten: Sehr viele Bibelbücher heißen wie ein
 * Vorname — Daniel, Markus, Ruth, Titus, Judas, Hiob. Die Buch-Regel verlangt
 * seit T103 eine Ziffer hinter dem Namen, was Schriftstellen von Namen trennt
 * — bis auf die Schreibweise, mit der diese App **Doppelnamen** unterscheidet
 * (`displayName`: „Paul Beispiel 1“). Aus „Markus 2“ wurde in englischer
 * Oberfläche „Mark 2“, in koreanischer „마가복음 2“. Und die Wörterbuch-Treffer
 * davor greifen genauso: Wer „Ton“ heißt, hieße dort „Sound“.
 *
 * Keine Textregel kann das lösen — die Auskunft „das ist ein Name“ hat nur,
 * wer den Rumpf **baut**. Also wird sie mitgeschickt.
 *
 * **Wie**: Der Name wird in ein Bidi-Isolat gefasst (U+2068 FSI … U+2069 PDI).
 * Zwei Gründe für ausgerechnet diese Zeichen:
 *
 *  - Sie sind unsichtbar — sie stehen in der Datenbank, gehen im Push mit
 *    hinaus und erscheinen nirgends auf dem Bildschirm.
 *  - Sie sind ohnehin das Richtige: Ein arabischer Name mitten in einem
 *    deutschen Satz lief bisher in die Umsortierung des Absatzes hinein. Das
 *    Isolat ist genau dafür da.
 *
 * Bestandszeilen tragen die Marke nicht und verhalten sich wie bisher; sie
 * verschwinden mit dem Ladefenster von selbst.
 *
 * Eigenes Modul, weil es beide Seiten brauchen: die Edge Functions beim Bauen
 * und der Client beim Anzeigen. Es hängt an nichts — `substitute` kann es
 * mitnehmen, ohne die Wörterbücher des Übersetzers mitzuladen.
 */

const AUF = '⁨' // FIRST STRONG ISOLATE
const ZU = '⁩' // POP DIRECTIONAL ISOLATE

/**
 * Einen Namen als unübersetzbar kennzeichnen. Leeres bleibt leer — eine Marke
 * um nichts wäre ein Atom, das es nicht gibt.
 */
export function alsFreitext(s: string): string {
  return s ? `${AUF}${s}${ZU}` : s
}

/**
 * Einen Ort als unübersetzbar kennzeichnen: „Römer 12" ist eine Anschrift,
 * keine Schriftstelle. Nur der vorgegebene „Königreichssaal" bleibt offen für
 * das Wörterbuch. Ein Ort mit „ · " bekommt die Marke je Stück, denn dort
 * teilt der Übersetzer. Nur Leerraum ist kein Ort.
 */
export function alsOrt(ort: string): string {
  if (!ort.trim()) return ''
  return ort === 'Königreichssaal' ? ort : ort.split(' · ').map(alsFreitext).join(' · ')
}

/** Ist dieses Atom gekennzeichneter Freitext? */
export function istFreitext(s: string): boolean {
  return s.startsWith(AUF) && s.endsWith(ZU) && s.length > AUF.length + ZU.length
}

/**
 * Den Text hinter dem ersten gekennzeichneten Atom nach `trenner` abschneiden —
 * so bleibt von „Aufgabe — Name · Nachricht" (mit `trenner` „ — ") „Aufgabe —
 * Name". Ohne Marke bleibt der Text, wie er ist.
 */
export function bisEndeFreitext(s: string, trenner: string): string {
  const ab = s.indexOf(`${trenner}${AUF}`)
  if (ab < 0) return s
  const ende = s.indexOf(ZU, ab)
  return ende < 0 ? s : s.slice(0, ende + ZU.length)
}

/**
 * **Sicherheitsnetz**: jede Marke abnehmen, wo immer sie steht.
 *
 * Der Übersetzer prüft Atom für Atom — aber eine Regel kann ein Atom samt
 * eingebettetem Namen verschlucken, bevor es zur Teilung kommt. „Bibellesung ·
 * Jeremia 32 — <Name>“ etwa trifft die Buch-Regel im **zweiten** Atom und wird
 * als Ganzes ersetzt; der Name bleibt darin unangetastet (genau richtig), nur
 * seine Marke käme mit heraus. Unsichtbar ist sie zwar, aber sie hat im DOM
 * nichts verloren — und wer den Text vergleicht, stolperte darüber.
 *
 * Deshalb geht sie am Ende jeder Übersetzung noch einmal pauschal herunter.
 */
export function ohneAlleMarken(s: string): string {
  return s.split(AUF).join('').split(ZU).join('')
}

/**
 * `fn` auf alles anwenden, was **kein** gekennzeichneter Freitext ist — die
 * Namen darin bleiben, wie sie sind. Für die Ziffern der Sprache
 * (`ziffernDerSprache`): Der Zusatz gegen Namensgleichheit („Paul Beispiel 1“)
 * gehört zum Namen.
 */
export function ausserhalbFreitext(s: string, fn: (teil: string) => string): string {
  let aus = ''
  let i = 0
  while (i < s.length) {
    const auf = s.indexOf(AUF, i)
    if (auf < 0) return aus + fn(s.slice(i))
    const zu = s.indexOf(ZU, auf + AUF.length)
    if (zu < 0) return aus + fn(s.slice(i, auf)) + s.slice(auf)
    aus += fn(s.slice(i, auf)) + s.slice(auf, zu + ZU.length)
    i = zu + ZU.length
  }
  return aus
}
