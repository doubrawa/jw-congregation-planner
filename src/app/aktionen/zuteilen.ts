/**
 * Plätze der Zusammenkünfte besetzen: von Hand (über dasselbe Blatt auch die
 * Leitung eines Treffpunkts) oder automatisch — und das Automatische
 * zurücknehmen —, dazu den Vortragsplan übernehmen und die künftigen Plätze
 * einer Person freigeben. Wechselt ein Platz den Inhaber, verfällt seine Zusage.
 */

import { abwesenheitenVon } from '../../data/absence'
import { fsSetLeader } from '../../data/fs'
import { mtab } from '../../data/helpers'
import { naechsterOffenerPlatz } from '../../data/plaetze'
import { diensteDerSprache } from '../useDienste'
import { vortragsplanAnwenden, vortragsplanVorschau } from '../../data/vortragsplan'
import { autoAssignMeeting, tabsImUmfang, type Umfang } from '../../data/planung/automatik'
import { autoZuruecknehmen, neuBesetztePlaetze } from '../../data/planung/auto-zurueck'
import { eingeteiltMitNotiz, sichtbareNotizen } from '../../data/planer-notizen'
import { assignSlot, changedSlotKeys } from '../../data/planung/zuteilen'
import type { MeetingKey, Week } from '../../data/types'
import type { AppAction, AppState } from '../context'
import { dropConfirmations, mitFreienPlaetzen, mitRueckgaengig, toastKey } from './gemeinsam'

/**
 * Schlüssel der Slots, die sich zwischen zwei Wochenständen geändert haben —
 * und eine leere Liste, wenn es die Zusammenkunft an dieser Stelle nicht gibt.
 * Nichts zu vergleichen heißt nichts abzuräumen.
 */
function geaenderteSlots(
  vorher: Week[],
  nachher: Week[],
  wi: number,
  tab: MeetingKey,
  services: AppState['services'],
): string[] {
  const a = vorher[wi]?.[tab]
  const b = nachher[wi]?.[tab]
  // Die Kennung kommt aus der Woche selbst — der Index taugt dafuer nicht.
  const woche = nachher[wi]?.start ?? ''
  return a && b ? changedSlotKeys(a, b, services, woche, tab) : []
}

/** Die Zusammenkünfte, auf die „Automatisch" wirkt (`tabsImUmfang`). */
function umfangTabs(state: AppState, umfang: Umfang = 'tag'): MeetingKey[] {
  return tabsImUmfang(state.weeks[state.week], mtab(state.tab), umfang)
}

/** Die geänderten Plätze aller Zusammenkünfte des Umfangs — deren Zusagen verfallen. */
function geaenderteSlotsIm(state: AppState, nachher: Week[], umfang: Umfang | undefined): string[] {
  return umfangTabs(state, umfang).flatMap((tab) => geaenderteSlots(state.weeks, nachher, state.week, tab, state.services))
}

type ZuteilenAktion = Extract<
  AppAction,
  {
    type:
      | 'assign'
      | 'autoAssign'
      | 'autoZurueck'
      | 'notizHinweisWeg'
      | 'vortragsplanUebernehmen'
      | 'plaetzeFreigeben'
  }
>

export function zuteilen(state: AppState, action: ZuteilenAktion): AppState {
  switch (action.type) {
    case 'plaetzeFreigeben': {
      // Wer davon wusste, erfährt es wie bei jedem Entzug (`ohneEntzogene`,
      // `persist.ts`).
      const { weeks, fsWeeks, confirmations, frei } = mitFreienPlaetzen(state, action.personId, action.keys)
      if (frei === 0) return state
      return { ...state, weeks, fsWeeks, confirmations, toast: toastKey(state, 'toastPlaetzeFrei', { n: frei }) }
    }
    case 'assign': {
      // Zuteilen bzw. Entfernen ("") (Prototyp: assignTo)
      const sel = state.slotSel
      if (!sel) return state
      // Treffpunkt-Leiter: eigene Datenquelle (fsWeeks). Die Zusage des
      // Vorgängers räumt `ohneVerwaisteTreffpunktZusagen` ab.
      if (sel.kind === 'fs') {
        const fsWeeks = fsSetLeader(
          state.fsWeeks,
          sel.wi,
          sel.instId,
          action.name,
          action.pid,
          action.extern,
        )
        return {
          ...state,
          fsWeeks,
          slotSel: null,
          toast: action.name ? toastKey(state, 'toastZugeteilt') : toastKey(state, 'toastEntfernt'),
        }
      }
      const weeks = assignSlot(state.weeks, sel, action.name, action.rolle, action.pid, action.herkunft)
      return {
        ...state,
        weeks,
        // Geänderte Slots: alten Bestätigungs-Status abräumen (sonst erbt die
        // neue Person ein fremdes „bestätigt“/„verhindert“).
        //
        // Wer hier einen Platz verliert, von dem er wusste (zugesagt oder
        // gemeldet), erfährt es sofort — persist.ts liest das aus dem
        // Vorher/Nachher-Vergleich und ruft `send-plan` mit 'entzug'.
        confirmations: dropConfirmations(
          state.confirmations,
          geaenderteSlots(state.weeks, weeks, sel.wi, sel.tab, state.services),
        ),
        // In der Spalte am Desktop (`weiter`) gleich der nächste offene Platz
        // derselben Zusammenkunft (T190); im Blatt schließt es wie bisher.
        // „Nächster" in der Folge des Plans: die Dienste alphabetisch in der
        // Sprache des Lesers, wie der Plan sie zeigt — nicht `state.services`.
        slotSel: (() => {
          const meeting = weeks[sel.wi]?.[sel.tab]
          return action.weiter && action.name && meeting
            ? naechsterOffenerPlatz(meeting, diensteDerSprache(state.services, state.lang), sel.wi, sel.tab, sel)
            : null
        })(),
        toast: action.name ? toastKey(state, 'toastZugeteilt') : toastKey(state, 'toastEntfernt'),
      }
    }
    case 'autoAssign': {
      if (!state.weeks[state.week]) return state // keine Wochen geladen
      const abwesend = abwesenheitenVon(state.absences, state.weeks, state.congregation.times)
      // Nacheinander, nicht nebeneinander: Die zweite Zusammenkunft sieht, wen
      // die erste schon eingeteilt hat — die Auslastung zählt sie mit.
      let weeks = state.weeks
      let count = 0
      let unfilled = 0
      for (const tab of umfangTabs(state, action.umfang)) {
        const r = autoAssignMeeting(weeks, state.week, tab, state.persons, state.services, state.groups, action.scope, abwesend)
        weeks = r.weeks
        count += r.count
        unfilled += r.unfilled
      }
      if (count === 0) {
        // Offen gebliebene, aber nicht besetzbare Slots (keine passende/freie
        // Person) klar von „nichts offen“ unterscheiden.
        const key = unfilled > 0 ? 'toastKeinePassende' : 'toastKeineOffen'
        return { ...state, toast: toastKey(state, key) }
      }
      // „Rückgängig" nimmt genau die eben besetzten Plätze zurück.
      const gesetzt = neuBesetztePlaetze(state.weeks, weeks, state.week, umfangTabs(state, action.umfang), state.services)
      return {
        ...state,
        weeks,
        confirmations: dropConfirmations(state.confirmations, geaenderteSlotsIm(state, weeks, action.umfang)),
        toast: mitRueckgaengig(state, toastKey(state, 'toastAutoN', { n: count }), { type: 'autoZurueck', gesetzt }),
        // Die Automatik liest keine Notizen — wer eine trägt, kommt vor den Planer.
        notizHinweis: eingeteiltMitNotiz(gesetzt, sichtbareNotizen(state)),
      }
    }
    case 'autoZurueck': {
      // Zusammenkünfte und Treffpunkte — nur, wo noch steht, was die Automatik
      // gesetzt hat (`autoZuruecknehmen`).
      const { weeks, fsWeeks, frei } = autoZuruecknehmen(state, action.gesetzt)
      if (frei.length === 0) return state
      return {
        ...state,
        weeks,
        fsWeeks,
        confirmations: dropConfirmations(state.confirmations, frei),
        toast: toastKey(state, 'toastAutoZurueck', { n: frei.length }),
        // Zurückgenommen ist, worauf die Notizen hinwiesen.
        notizHinweis: null,
      }
    }
    case 'notizHinweisWeg':
      return state.notizHinweis === null ? state : { ...state, notizHinweis: null }
    case 'vortragsplanUebernehmen': {
      // Neu gerechnet mit dem Stand von jetzt — die Vorschau kann ein anderer
      // Planer inzwischen überholt haben (`data/vortragsplan.ts`).
      const heute = new Date()
      const vorschau = vortragsplanVorschau(action.plan, {
        weeks: state.weeks,
        vormerkungen: state.vortraege,
        persons: state.persons,
        zeiten: state.congregation.times,
        heute,
      })
      const { weeks, vormerkungen, geaendert } = vortragsplanAnwenden({
        vorschau,
        weeks: state.weeks,
        vormerkungen: state.vortraege,
        neueId: () => `v${crypto.randomUUID()}`,
        heute,
      })
      return {
        ...state,
        weeks,
        vortraege: vormerkungen,
        // Wie beim Zuteilen von Hand: Wer seinen Vortrag verliert, verliert die
        // Zusage — und erfährt es (`persist.ts`, Entzug).
        confirmations: dropConfirmations(
          state.confirmations,
          geaendert.flatMap((wi) => geaenderteSlots(state.weeks, weeks, wi, 'we', state.services)),
        ),
        toast: toastKey(state, 'toastVortraegeUebernommen'),
      }
    }
  }
}
