import { schluesselTeile } from '../../supabase/functions/_shared/aufgaben-schluessel.ts'
import { diensteDerSprache } from '../app/useDienste'
import { treffpunktAuswahl } from '../components/treffpunkt-beschriftung'
import type { AbsenceSet } from '../data/absence'
import { idAufloeser, MEETING_TABS, personCompare } from '../data/helpers'
import { platzAuswahl } from '../data/offene-plaetze'
import { passtAufPlatz } from '../data/planung/eignung'
import { folgtAuswahlDemVorsitz, nachFesterRegel } from '../data/planung/vorsitz'
import { eingeteilte } from '../data/planung/waehler'
import { wochenIndex } from '../data/planung/schluessel'
import { slotValue } from '../data/planung/zuteilen'
import type { Person, SlotSelection } from '../data/types'
import type { I18n } from '../i18n/useT'
import { istEingeschraenkt, umstaendeAmPlatz, type Umstaende, type UmstandsDaten } from './umstaende'

/** Ein Platz, den „Automatisch" offen lassen musste — und warum. */
export interface OffenGeblieben {
  /** Derselbe, solange noch einer der gleichen offen ist: Ist der erste besetzt, bleibt die Zeile stehen. */
  key: string
  /** Der Platz selbst; bei mehreren gleichen der erste. */
  sel: SlotSelection
  /** Wie viele gleiche offen sind — ein Hilfsdienst mit mehreren Plätzen steht einmal da. */
  n: number
  /** Wen es übergangen hat: erst die mit einer Einschränkung, dann die Abwesenden, je alphabetisch. */
  uebergangen: { person: Person; umstaende: Umstaende }[]
  /** Wie viele, die passen, an diesem Tag schon etwas haben — sie zählen nur: Der Grund ist bei allen derselbe. */
  schonDran: number
  /** Es passt überhaupt niemand: Keiner hat den Aufgabenbereich, oder keiner, der hier darf. */
  niemand: boolean
}

/**
 * **Die offen gebliebenen Plätze nach „Automatisch", mit den Gründen** — jetzt
 * gerechnet, nicht beim Lauf gemerkt: Besetzt der Planer aus dem Blatt heraus
 * einen davon, fällt er heraus, und wer dabei eingeteilt wurde, zählt beim
 * nächsten als „schon dran".
 *
 * In der Folge des Plans: je Tag erst das Programm, dann die Hilfsdienste nach
 * ihrem Namen.
 */
export function offenGeblieben(
  state: UmstandsDaten,
  keys: readonly string[],
  abwesend: AbsenceSet,
  i18n: Pick<I18n, 't' | 'tu'>,
): OffenGeblieben[] {
  const dienste = diensteDerSprache(state.services, state.lang)
  const jePlatz = new Map<string, OffenGeblieben>()
  for (const key of keys) {
    const sel = platzAuswahl(state.weeks, dienste, key) ?? treffpunktZu(state, key, i18n)
    if (!sel || istBesetzt(state, sel)) continue
    const gleiche = sel.kind === 'helper' ? `${sel.tab}|${sel.svc}` : key
    const da = jePlatz.get(gleiche)
    if (da) da.n++
    else jePlatz.set(gleiche, { key: gleiche, sel, n: 1, ...gruende(state, sel, abwesend, i18n) })
  }
  const tag = ({ sel }: OffenGeblieben): number => (sel.kind === 'fs' ? 0 : MEETING_TABS.indexOf(sel.tab))
  const dienst = ({ sel }: OffenGeblieben): number => (sel.kind === 'helper' ? dienste.findIndex((d) => d.key === sel.svc) : -1)
  return [...jePlatz.values()].sort((a, b) => tag(a) - tag(b) || dienst(a) - dienst(b))
}

/** Der Treffpunkt zu seinem `task_key` — `null`, wenn es ihn nicht (mehr) gibt. */
function treffpunktZu(state: UmstandsDaten, key: string, i18n: Pick<I18n, 't' | 'tu'>): SlotSelection | null {
  const teile = schluesselTeile(key)
  if (teile?.art !== 'fs') return null
  const wi = wochenIndex(state.weeks, teile.woche)
  const inst = state.fsWeeks[wi]?.find((i) => i.id === teile.instId)
  return inst ? treffpunktAuswahl(inst, wi, state.groups, i18n) : null
}

function istBesetzt(state: UmstandsDaten, sel: SlotSelection): boolean {
  if (sel.kind === 'fs') return Boolean(state.fsWeeks[sel.wi]?.find((i) => i.id === sel.instId)?.leader)
  return slotValue(state.weeks, sel) !== ''
}

function gruende(
  state: UmstandsDaten,
  sel: SlotSelection,
  abwesend: AbsenceSet,
  i18n: Pick<I18n, 't' | 'tu'>,
): Pick<OffenGeblieben, 'uebergangen' | 'schonDran' | 'niemand'> {
  const umstaende = umstaendeAmPlatz(state, sel, abwesend, i18n)
  const meeting = sel.kind === 'fs' ? undefined : state.weeks[sel.wi]?.[sel.tab]
  // Was dem Vorsitz folgt, bekommt nur der Vorsitzende: Nach den anderen ist
  // hier nicht gefragt.
  const folgt = meeting !== undefined && folgtAuswahlDemVorsitz(meeting, sel)
  // Auch wer eine Aufgabe hat, die das Blatt nicht als Doppel nennt (was dem
  // Vorsitz folgt), ist schon dran — die Automatik nimmt ihn nicht.
  const vergeben = meeting && !folgt ? eingeteilte(meeting, idAufloeser(state.persons)) : new Set<string>()
  const alle = state.persons
    .filter(folgt ? nachFesterRegel(meeting, sel) : passtAufPlatz(state, sel))
    .sort((a, b) => personCompare(a, b, state.lang))
    .map((person) => ({ person, umstaende: umstaende(person) }))
  return {
    uebergangen: [...alle.filter((k) => istEingeschraenkt(k.umstaende)), ...alle.filter((k) => k.umstaende.absent)],
    schonDran: alle.filter((k) => !k.umstaende.absent && (k.umstaende.today.length > 0 || vergeben.has(k.person.id))).length,
    niemand: alle.length === 0,
  }
}
