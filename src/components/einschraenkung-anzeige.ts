import type { AppState } from '../app/context'
import type { Satz } from '../bausteine/satz-mit'
import { naechsteWochen, type Einschraenkung } from '../data/einschraenkungen'
import { displayName } from '../data/helpers'
import { regelzeit } from '../data/meeting-dates'
import type { Lang, MeetingKey, WochenRhythmus } from '../data/types'
import type { Dict } from '../i18n/ui'
import { wochentagNameAusWd } from '../planen/wochentage'
import { wochenSpanne, zeitspanne } from './datum-anzeige'

/** Was die Sätze außer der Einschränkung selbst brauchen. */
export interface EinschraenkungsKontext {
  t: Dict
  /** Daraus die Sprache, die Zeiten der Versammlung und die Namen. */
  state: Pick<AppState, 'lang' | 'congregation' | 'persons'>
  /** Der Montag der Woche, um die es geht: Nach ihm richtet sich, welcher Wochentag gemeint ist — und welche Woche die nächste ist. */
  woche: string
  /** Beim Rhythmus dazu, wann die Person wieder kann. */
  mitNaechster?: boolean
}

/** Der Wochentag, an dem sich die Versammlung in dieser Woche trifft — ohne eine Verlegung. */
export function regelTag(tab: MeetingKey, { state, woche }: Pick<EinschraenkungsKontext, 'state' | 'woche'>): string {
  return wochentagNameAusWd(regelzeit(state.congregation.times, tab, woche).wd, state.lang)
}

/**
 * „3 Wochen" für „alle 3 Wochen". Arabisch beugt die Zweizahl nach „alle";
 * `Intl` nennt sie ungebeugt.
 */
export function taktWochen({ alle }: WochenRhythmus, lang: Lang): string {
  return lang === 'ar' && alle === 2 ? 'أسبوعين' : zeitspanne(alle, 'week', lang)
}

/** Die nächsten beiden Wochen eines Rhythmus: „als Nächstes 21.–27. Dezember, dann 11.–17. Januar" (`SatzMitWochen`). */
export function naechsteZwei(rhythmus: WochenRhythmus, { t, state, woche }: EinschraenkungsKontext): Satz {
  const [spanne = '', danach = ''] = naechsteWochen(rhythmus, 2, woche).map((montag) => wochenSpanne(montag, state.lang))
  return { vorlage: t.einschrNaechste, werte: { spanne, danach } }
}

/**
 * **Eine Einschränkung in Worten**, klein angefangen: „nur alle 3 Wochen",
 * „nur dienstags", „nicht zusammen mit Clara Berger". Als Vorlage und Werte,
 * damit jede Stelle selbst sagt, was darin hervortritt: bei der Person und nach
 * „Automatisch" der Name (`SatzMitNamen`), beim Zuteilen nicht — dort kommt die
 * nächste mögliche Woche dazu (`mitNaechster`), am Stück (`SatzMitWochen`).
 */
export function einschraenkungSatz(e: Einschraenkung, k: EinschraenkungsKontext): Satz {
  switch (e.art) {
    case 'wochen': {
      const wochen = taktWochen(e.wochen, k.state.lang)
      if (!k.mitNaechster) return { vorlage: k.t.einschrNurAlle, werte: { wochen } }
      const [naechste = ''] = naechsteWochen(e.wochen, 1, k.woche)
      return { vorlage: k.t.einschrNurAlleDann, werte: { wochen, spanne: wochenSpanne(naechste, k.state.lang) } }
    }
    case 'tag': {
      const tag = regelTag(e.tab, k)
      // Deutsch macht ein Umstandswort daraus, und das schreibt sich klein: „dienstags".
      return { vorlage: k.t.einschrNurTag, werte: { tag: k.state.lang === 'de' ? tag.toLowerCase() : tag } }
    }
    case 'nichtZusammen': {
      const andere = k.state.persons.find((p) => p.id === e.personId)
      return { vorlage: k.t.einschrNichtMit, werte: { name: andere ? displayName(andere) : '' } }
    }
  }
}
