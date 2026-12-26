/**
 * Plätze der Zusammenkünfte besetzen: von Hand (über dasselbe Blatt auch die
 * Leitung eines Treffpunkts) oder automatisch — und das Automatische
 * zurücknehmen —, dazu den Vortragsplan übernehmen und die künftigen Plätze
 * einer Person freigeben. Wechselt ein Platz den Inhaber, verfällt seine Zusage.
 */

import { abwesenheitenVon, istAbwesend } from '../../data/absence'
import { sichtbareEinschraenkungen } from '../../data/einschraenkungen'
import { fsSetLeader } from '../../data/fs'
import { idAufloeser, mtab } from '../../data/helpers'
import { naechsterOffenerPlatz } from '../../data/plaetze'
import { diensteDerSprache } from '../useDienste'
import { vortragsplanAnwenden, vortragsplanVorschau } from '../../data/vortragsplan'
import { autoAssignMeeting, tabsImUmfang, type Umfang } from '../../data/planung/automatik'
import { autoZuruecknehmen, neuBesetztePlaetze } from '../../data/planung/auto-zurueck'
import { istAuswahlDerVorsitz, vorsitzPlatz } from '../../data/planung/vorsitz'
import { assignSlot, changedSlotKeys, folgeplaetzeMitgeben } from '../../data/planung/zuteilen'
import type { MeetingKey, MeetingSlotSelection, Week } from '../../data/types'
import type { AppAction, AppState } from '../context'
import { dropConfirmations, mitFreienPlaetzen, nachAutomatik, toastKey } from './gemeinsam'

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

/** Bekommt `pid` hier den Vorsitz eines Abwesenden? */
function loestAbwesendenVorsitzAb(state: AppState, sel: MeetingSlotSelection, pid: string | undefined): boolean {
  const meeting = state.weeks[sel.wi]?.[sel.tab]
  if (!pid || !meeting || !istAuswahlDerVorsitz(meeting, sel)) return false
  const abwesend = abwesenheitenVon(state.absences, state.weeks, state.congregation.times)
  const fehlt = (id: string | undefined): boolean => istAbwesend(abwesend, id, sel.wi, sel.tab)
  return fehlt(idAufloeser(state.persons)(vorsitzPlatz(meeting))) && !fehlt(pid)
}

/** Die Zusammenkünfte, auf die „Automatisch" wirkt (`tabsImUmfang`). */
function umfangTabs(state: AppState, umfang: Umfang = 'tag'): MeetingKey[] {
  return tabsImUmfang(state.weeks[state.week], mtab(state.tab), umfang, state.congregation.times)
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
      | 'autoErgebnisWeg'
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
      const zugeteilt = assignSlot(state.weeks, sel, action.name, action.rolle, action.pid, action.herkunft)
      const weeks = loestAbwesendenVorsitzAb(state, sel, action.pid) ? folgeplaetzeMitgeben(zugeteilt, sel.wi, sel.tab) : zugeteilt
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
      const offen: string[] = []
      const regeln = sichtbareEinschraenkungen(state)
      for (const tab of umfangTabs(state, action.umfang)) {
        const r = autoAssignMeeting(
          weeks, state.week, tab, state.persons, state.services, state.groups, action.scope, abwesend, regeln,
        )
        weeks = r.weeks
        offen.push(...r.offen)
      }
      // „Rückgängig" nimmt genau die eben besetzten Plätze zurück.
      const gesetzt = neuBesetztePlaetze(state.weeks, weeks, state.week, umfangTabs(state, action.umfang), state.services)
      const { toast, autoErgebnis } = nachAutomatik(state, gesetzt, offen)
      return {
        ...state,
        weeks,
        confirmations: dropConfirmations(state.confirmations, geaenderteSlotsIm(state, weeks, action.umfang)),
        toast,
        autoErgebnis,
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
        // Zurückgenommen ist, wovon das Ergebnis handelte.
        autoErgebnis: null,
      }
    }
    case 'autoErgebnisWeg':
      return state.autoErgebnis === null ? state : { ...state, autoErgebnis: null }
    case 'vortragsplanUebernehmen': {
      // Neu gerechnet mit dem Stand von jetzt — die Vorschau kann ein anderer
      // Planer inzwischen überholt haben (`data/vortragsplan.ts`).
      const heute = new Date()
      const vorschau = vortragsplanVorschau(action.plan, {
        weeks: state.weeks,
        vormerkungen: state.vortraege,
        vorgemerkteAnlaesse: state.vorgemerkteAnlaesse,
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
