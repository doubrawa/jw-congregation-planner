/**
 * Die Planer-Notizen beim automatischen Zuteilen.
 *
 * Eine Notiz ist freier Text („Schichtdienst, nur in geraden Wochen") — die
 * Automatik kann sie nicht auswerten und teilt ein, als stünde sie nicht da.
 * Deshalb legt die App danach vor, wen sie eben eingeteilt hat, der eine
 * Notiz trägt; entscheiden muss der Planer.
 */

import type { AutoGesetzt } from './planung/auto-zurueck'
import { rechteVon, type RechteQuelle } from './rechte'
import type { PlanerNotizen } from './types'

const KEINE: PlanerNotizen = {}

/**
 * Die Notizen, die dieses Konto zu sehen bekommt: Admin und Planer alle,
 * sonst keine. Geladen bekommt sie ohnehin nur, wer plant (RLS) — gefragt
 * wird trotzdem über `rechteVon`, damit die Ansicht einer anderen Stufe
 * (T124) zeigt, was diese sieht: Der Gruppenaufseher teilt seine Treffpunkte
 * zu, ohne eine Notiz zu lesen.
 */
export function sichtbareNotizen(s: RechteQuelle & { planerNotizen: PlanerNotizen }): PlanerNotizen {
  return rechteVon(s).zuteilen ? s.planerNotizen : KEINE
}

/**
 * Die Personen mit Notiz unter dem, was die Automatik eben gesetzt hat — jede
 * einmal, in der Folge ihres ersten Platzes. `null`, wenn keine dabei ist:
 * Dann gibt es nichts vorzulegen.
 *
 * Nur über die Person-Id: Ein Platz ohne Id (eine Gruppe in der Reinigung)
 * gehört keiner Person und trägt keine Notiz.
 */
export function eingeteiltMitNotiz(gesetzt: readonly AutoGesetzt[], notizen: PlanerNotizen): string[] | null {
  const ids = [...new Set(gesetzt.flatMap((g) => (g.pid && notizen[g.pid] ? [g.pid] : [])))]
  return ids.length > 0 ? ids : null
}
