import { versatzAbMontag } from '../data/meeting-dates'
import type { Termin } from '../data/types'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import { wochentagName } from '../planen/wochentage'

/**
 * Wann ein weiterer Termin ist („Donnerstag · 19:00"): der Wochentag aus
 * `Intl`, die Uhrzeit in den Ziffern der Sprache — leer, wenn beides fehlt.
 * Für die Liste am Bildschirm und für den Druckbogen.
 */
export function terminWann(termin: Pick<Termin, 'wd' | 'time'>, lang: string): string {
  return [
    termin.wd == null ? '' : wochentagName(versatzAbMontag(termin.wd), lang),
    ziffernDerSprache(termin.time ?? '', lang),
  ]
    .filter(Boolean)
    .join(' · ')
}
