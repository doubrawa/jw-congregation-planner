import type { AppState } from '../app/context'
import type { Einschraenkung } from '../data/einschraenkungen'
import { displayName } from '../data/helpers'
import { regelzeit } from '../data/meeting-dates'
import type { MeetingKey } from '../data/types'
import type { Dict } from '../i18n/ui'
import { wochentagNameAusWd } from '../planen/wochentage'

/** Was die Sätze außer der Einschränkung selbst brauchen. */
export interface EinschraenkungsKontext {
  t: Dict
  /** Daraus die Sprache, die Zeiten der Versammlung und die Namen. */
  state: Pick<AppState, 'lang' | 'congregation' | 'persons'>
  /** Der Montag der Woche, um die es geht: Nach ihm richtet sich, welcher Wochentag gemeint ist. */
  woche: string
}

/** Der Wochentag, an dem sich die Versammlung in dieser Woche trifft — ohne eine Verlegung. */
export function regelTag(tab: MeetingKey, { state, woche }: Pick<EinschraenkungsKontext, 'state' | 'woche'>): string {
  return wochentagNameAusWd(regelzeit(state.congregation.times, tab, woche).wd, state.lang)
}

/**
 * **Eine Einschränkung in Worten**, klein angefangen: „nur in geraden Wochen",
 * „nur dienstags", „nicht zusammen mit Clara Berger". Als Vorlage und Werte,
 * damit jede Stelle selbst sagt, ob der Name darin hervortritt (`SatzMitNamen`)
 * oder nicht (`fill`) — bei der Person, im Zuteilen-Blatt und nach „Automatisch"
 * steht derselbe Satz.
 */
export function einschraenkungSatz(e: Einschraenkung, k: EinschraenkungsKontext): { vorlage: string; werte: Record<string, string> } {
  switch (e.art) {
    case 'wochen':
      return { vorlage: e.wochen === 'gerade' ? k.t.einschrNurGerade : k.t.einschrNurUngerade, werte: {} }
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
