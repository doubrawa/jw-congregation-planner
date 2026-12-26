/**
 * Die Sitzung: anmelden und abmelden, der Bestand beim Laden und Nachladen
 * (`hydrate`) samt Ladezustand, ein neuer Kalendertag — und die Glocke mit
 * ihren Mitteilungen.
 */

import { syncAuxSlots } from '../../data/aux-class'
import { platzDerAuswahl, platzKey } from '../../data/plaetze'
import { platzAuswahl } from '../../data/offene-plaetze'
import { wochenIndex } from '../../data/planung/schluessel'
import { KEINE_EINSCHRAENKUNGEN } from '../../data/einschraenkungen'
import { currentWeekIndex, wirktAb } from '../../data/meeting-dates'
import { leererZustand } from '../init'
import type { FsInstance, Notification, Service, SlotSelection, Week } from '../../data/types'
import type { AppAction, AppState } from '../context'
import { ansicht, bildschirmErlaubt } from './ansicht'
import { toastKey, zurNaechstenZusammenkunft } from './gemeinsam'
import { vorzulegen } from '../vorlegen'

/**
 * **Gelesen bleibt gelesen.** Eine geladene Liste kann abgefragt worden sein,
 * bevor das eigene „gelesen" in der Datenbank stand: Die Abfrage läuft, man
 * tippt die Mitteilung oder „Alle gelesen" an, die Antwort kommt — und die
 * Mitteilung stünde sonst wieder unter „Neu", der Punkt an der Glocke käme
 * zurück. Das gilt beim Öffnen der Mitteilungen (`setNotifs`) wie bei jedem
 * stillen Nachladen (`hydrate`).
 *
 * Die Marke kennt nur eine Richtung — „ungelesen" gibt es nicht —, also gewinnt
 * immer das Gelesen, gleich, wer es zuerst weiß.
 */
function gelesenBehalten(neu: Notification[], bisher: readonly Notification[]): Notification[] {
  const gelesen = new Set(bisher.filter((n) => n.read).map((n) => n.id))
  if (gelesen.size === 0) return neu
  return neu.map((n) => (!n.read && gelesen.has(n.id) ? { ...n, read: true } : n))
}

/**
 * **Die offene Auswahl im neuen Bestand** — oder `null`, wenn es ihren Platz
 * nicht mehr gibt.
 *
 * `store.tsx` lädt nach einem Schreibkonflikt still nach, mitten in der Arbeit
 * bei offenem Zuteilungs-Blatt. Woche, Abschnitt und Punkt sind in der Auswahl
 * Positionen: Rutscht das Ladefenster oder fügt, löscht und verschiebt jemand
 * einen Punkt, schriebe der nächste Tipp in eine andere Woche oder den
 * Nachbarpunkt. Gefunden wird deshalb über den Schlüssel des Platzes: Er trägt
 * den Montag und die Kennung des Punkts, nicht seine Stelle.
 */
function auswahlNachgefuehrt(
  sel: SlotSelection,
  alt: AppState,
  weeks: Week[],
  fsWeeks: FsInstance[][],
  services: readonly Service[],
): SlotSelection | null {
  const davor = alt.weeks[sel.wi]
  if (!davor) return null
  if (sel.kind === 'fs') {
    const wi = wochenIndex(weeks, davor.start)
    return fsWeeks[wi]?.some((i) => i.id === sel.instId) ? { ...sel, wi } : null
  }
  const platz = platzDerAuswahl(davor[sel.tab], alt.services, sel)
  return platz ? platzAuswahl(weeks, services, platzKey(platz, davor.start, sel.tab)) : null
}

type SitzungAktion = Extract<
  AppAction,
  {
    type:
      | 'login'
      | 'sitzungGeprueft'
      | 'welcomeShown'
      | 'logout'
      | 'setNotifs'
      | 'markAllRead'
      | 'clearNotifs'
      | 'mitteilungGelesen'
      | 'hydrate'
      | 'setDataStatus'
      | 'nachladenGescheitert'
      | 'neuerTag'
  }
>

export function sitzung(state: AppState, action: SitzungAktion): AppState {
  switch (action.type) {
    case 'login':
      return {
        ...state,
        screen: 'start',
        confirmOpen: vorzulegen(state.myTasks, state.substituteReqs),
        welcomePending: action.welcome === true,
        keineVersammlung: false,
        // Was die vorige Sitzung nicht speichern konnte (etwa ihr Push-Abo beim
        // Abmelden ohne Netz), geht die nächste nichts an.
        speicherFehler: false,
      }
    case 'sitzungGeprueft':
      // Zweimal gemeldet, wenn der Offline-Start vorgegriffen hat (`store.tsx`).
      return state.sitzungPruefen ? { ...state, sitzungPruefen: false } : state
    case 'welcomeShown':
      return { ...state, welcomePending: false }
    case 'logout':
      /*
       * **Abmelden leert den Bestand, nicht nur die Ansicht.**
       *
       * Blieben Personen, Wochen, „Meine Aufgaben", Konto und Versammlung
       * stehen und meldete sich am selben Gerät jemand anderes an, legte ihm
       * `login` das Bestätigungsblatt des Vorgängers vor — mit dessen
       * Aufgaben, Namen und Versammlung im Menü, bis die eigenen Daten geladen
       * sind. Eine Absage daraus ginge als Verhinderung des Vorgängers an die
       * eigenen Planer.
       *
       * Was bleibt, gehört dem Gerät (`Vorlieben`). Alles Übrige der Ansicht —
       * Reiter, Blätter, Sprungziel, Offline-Stand, Begrüßung — beginnt wie
       * beim Start der App.
       *
       * Den Grund „keine Versammlung" nimmt erst eine Anmeldung weg: Jedes
       * Abmelden kommt zweimal, selbst und danach als `SIGNED_OUT`
       * (`store.tsx`), das zweite ohne Grund.
       */
      return {
        ...leererZustand({ theme: state.theme, fontScale: state.fontScale, lang: state.lang }),
        keineVersammlung: action.keineVersammlung === true || state.keineVersammlung,
      }
    case 'setNotifs':
      return { ...state, notifs: gelesenBehalten(action.notifs, state.notifs) }
    case 'markAllRead':
      return { ...state, notifs: state.notifs.map((n) => ({ ...n, read: true })) }
    case 'clearNotifs':
      return state.notifs.length > 0 ? { ...state, notifs: [] } : state
    case 'mitteilungGelesen':
      return state.notifs.some((n) => n.id === action.id && !n.read)
        ? { ...state, notifs: state.notifs.map((n) => (n.id === action.id ? { ...n, read: true } : n)) }
        : state
    case 'hydrate': {
      const p = action.payload
      // **Ein anderes Konto** (im zweiten Reiter angemeldet, ohne Abmelden):
      // Nichts von der Ansicht des vorigen gilt — keine offene Person, kein
      // Blatt, keine Auswahl. Nur die Begrüßung gehört schon zur neuen
      // Anmeldung.
      const bisher: AppState =
        state.userId && p.userId !== state.userId
          ? {
              ...leererZustand({ theme: state.theme, fontScale: state.fontScale, lang: state.lang }),
              screen: 'start',
              welcomePending: state.welcomePending,
            }
          : state
      const weeks = syncAuxSlots(p.weeks, p.auxClass, wirktAb())
      // Auf die laufende Woche springen — mit der ÄLTESTEN geladenen Woche
      // zeigte die App nach dem Login sonst ein bis zu ein Jahr altes Programm.
      // Fällt heute in keine geladene Woche (frische Versammlung, Lücke im
      // Import), bleibt es beim Anfang.
      const aktuell = currentWeekIndex(weeks)
      /*
       * **Eine selbst gewählte Woche übersteht das Nachladen.**
       *
       * Die App lädt auch mitten in der Arbeit still nach („Plan senden",
       * Glocke). Spränge sie dabei auf die laufende Woche, verlöre der Planer
       * seinen Platz: Er gäbe Woche +3 frei und stünde danach auf der
       * aktuellen, mit Zahlen einer anderen Woche vor sich.
       *
       * Wiedergefunden wird über die **Kennung**, nicht über die Ordnungszahl —
       * ein Nachladen kann Wochen davor gebracht haben, und dann zeigte der
       * alte Index auf eine andere Woche. Ist sie nicht mehr dabei, gilt wieder
       * die laufende.
       */
      const gewaehlteKennung = bisher.terminGewaehlt ? bisher.weeks[bisher.week]?.start : undefined
      const gewaehlt = gewaehlteKennung
        ? weeks.findIndex((w) => w.start === gewaehlteKennung)
        : -1
      // Der offene Platz meint denselben Platz wie vorher (`auswahlNachgefuehrt`).
      const slotSel = bisher.slotSel && auswahlNachgefuehrt(bisher.slotSel, bisher, weeks, p.fsWeeks, p.services)
      const geladen: AppState = {
        ...bisher,
        congregation: p.congregation,
        congregationId: p.congregationId,
        userId: p.userId,
        personId: p.personId,
        admin: p.admin,
        zuteiler: p.zuteiler ?? false,
        dataStatus: 'ready',
        dataEmpty: p.empty,
        staleAt: action.staleAt ?? null,
        staleLangsam: action.staleAt !== undefined && action.langsam === true,
        persons: p.persons,
        services: p.services,
        groups: p.groups,
        weeks,
        fsRules: p.fsRules,
        fsWeeks: p.fsWeeks,
        // Einer älteren Momentaufnahme fehlt das Feld vielleicht — wie beim
        // Versand-Tagebuch darunter.
        gruppenbesuche: p.gruppenbesuche ?? [],
        // Ältere Momentaufnahmen kennen die Vormerkungen nicht.
        vortraege: p.vortraege ?? [],
        vorgemerkteAnlaesse: p.vorgemerkteAnlaesse ?? [],
        // Ältere Momentaufnahmen kennen die Trolleys nicht.
        trolleys: p.trolleys ?? [],
        trolleyTermine: p.trolleyTermine ?? [],
        plaene: p.plaene ?? [],
        planEintraege: p.planEintraege ?? [],
        absences: p.absences,
        // Die Momentaufnahme trägt keine Planer-Notizen (`lib/snapshot.ts`).
        planerNotizen: p.planerNotizen ?? {},
        // Und keine Einschränkungen: Offline teilt niemand zu.
        einschraenkungen: p.einschraenkungen ?? KEINE_EINSCHRAENKUNGEN,
        // Ältere Momentaufnahmen kennen die Absagen nicht.
        absagen: p.absagen ?? [],
        // Ebenso die Anwesenden und die Tausch-Anfragen.
        anwesenheit: p.anwesenheit ?? [],
        tauschAnfragen: p.tauschAnfragen ?? [],
        // Und das „Nein, danke" auf Ersatzgesuche.
        abgelehnteGesuche: p.abgelehnteGesuche ?? [],
        notifs: gelesenBehalten(p.notifications, bisher.notifs),
        confirmations: p.confirmations,
        // Aus einer alten Momentaufnahme (lib/snapshot.ts) fehlt das Feld — sie
        // wurde geschrieben, bevor es das Tagebuch gab.
        sentLog: p.sentLog ?? {},
        // Ebenso aus einer älteren Momentaufnahme.
        persoenlich: p.persoenlich ?? {},
        nachrichten: p.nachrichten ?? {},
        reminders: p.reminders,
        auxClass: p.auxClass,
        congLang: p.congLang,
        progLangs: p.progLangs,
        members: p.members,
        anmeldeLinks: p.anmeldeLinks ?? [],
        week: gewaehlt >= 0 ? gewaehlt : aktuell >= 0 ? aktuell : 0,
        slotSel,
      }
      // Nach dem Laden gleich auf die nächste Zusammenkunft: Woche UND
      // Reiter. `aktuell` allein trifft nur die Woche — am Sonntagabend steht
      // die nächste schon in der Folgewoche. Erst hier, nicht vorher: Die
      // Wochentage kommen aus `p.congregation`, das im Zustand darüber noch
      // der alte ist.
      const gelandet = zurNaechstenZusammenkunft(geladen)
      // Nimmt das Laden das Recht am offenen Bildschirm, geht es zum Start —
      // wie beim Wechsel der Ansicht. Sonst bleibt die Ansicht, wie sie ist.
      return bildschirmErlaubt(bisher) && !bildschirmErlaubt(gelandet)
        ? ansicht(gelandet, { type: 'navigate', screen: 'start' })
        : gelandet
    }
    case 'setDataStatus':
      return {
        ...state,
        dataStatus: action.status,
        userId: action.userId ?? state.userId,
      }
    case 'nachladenGescheitert':
      // Der Bestand bleibt, wie er ist — er ist frischer als jede Momentaufnahme.
      // Stand der letzte Stand als „langsam" da, kommt nun nichts mehr: „Offline".
      return { ...state, staleLangsam: false, toast: toastKey(state, 'stFehler') }
    case 'neuerTag':
      // Wird im `reducer` (`reducer.ts`) abgeleitet; hier gibt es nichts zu ändern.
      return state
  }
}
