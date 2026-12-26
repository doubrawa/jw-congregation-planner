import { useMemo, type ReactNode } from 'react'
import { zuDenWochen } from '../app/bereich'
import { useApp } from '../app/context'
import { SaalBalken } from '../bausteine/Saal'
import { Zeichen } from '../bausteine/Zeichen'
import { useAbwesend } from '../app/useAbwesend'
import { useKalendertag } from '../app/useKalendertag'
import { useBesuchsKonflikte } from '../components/useBesuchsLage'
import { WOCHEN_SPALTE_BREITE, useMedia } from '../components/useMedia'
import { tageSpanne } from '../components/datum-anzeige'
import { fromIso, isoVonKalendertag } from '../data/meeting-dates'
import { planungsstand, problemeDerWoche, type Wochenstand } from '../data/planungsstand'
import { besetztVon, type Besetzung } from '../data/saal'
import type { FsBereich } from '../data/types'
import { anteilText, besetzungText, fill, programmSpanne, useProgWeeks, useT } from '../i18n/useT'
import { HolenKnopf } from '../planen/ProgrammHolen'
import { useWochenImport } from '../planen/useWochenImport'

/**
 * **Die Planungs-Karte** — was der Planer in den kommenden Wochen noch zu tun
 * hat. Nur für Planer; der Start-Bildschirm stellt sie ihm neben die eigenen
 * Aufgaben, am Handy darunter.
 *
 * **Eine Zeile je Woche der Zusammenkünfte, und nur, wo etwas zu tun ist.** Ein
 * Tipp öffnet Planen auf genau dieser Woche. Die Chips darin sagen es mit den
 * Wörtern der Wochen beim Planen — „Probleme: 2", „Offen: 3", „Zu senden: 2"
 * (`lageDerWoche`) —, damit der Planer denselben Stand an jeder Stelle
 * wiedererkennt. Die Zahlen gelten für die ganze Woche und nur für das, was
 * noch ansteht (siehe `planungsstand.ts`). Die Form „Wort: Zahl" hat dabei kein
 * Pluralproblem: In Sprachen mit drei Pluralformen wäre jede feste Wendung
 * irgendwo falsch.
 *
 * **Darüber der Saal als Balken**: wie weit die Zusammenkünfte der Woche besetzt
 * und zugesagt sind, daneben dieselbe Zahl wie an der Spur der Wochen
 * („31/37"); „Offen" ist, was er offen zeigt. Die Chips bleiben: Sie sagen, was
 * zu tun ist — den Versand zeigt der Balken gar nicht, ein Engpass hat keinen
 * Platz darin.
 *
 * **Die Treffpunkte haben ihre eigene Zeile**, für alle angesehenen Wochen
 * zusammen, wie die Gruppenbesuche: Sie gehören zum Predigtdienst, und ein Tipp
 * öffnet dort.
 *
 * **Reichen die Programme nicht mehr weit genug**, steht „Holen" gleich hier.
 * Der Hinweis verschwindet, sobald der Vorrat wieder reicht — der Knopf ist
 * derselbe wie bei den Wochen (`HolenKnopf`). Alle Wochen zeigt „Alle Wochen"
 * über der Karte (Entwurf `GStartPlaner`).
 *
 * Ist nichts zu tun, schrumpft die Karte auf eine Zeile — mit dem Zeitraum, für
 * den das gilt. Dann rückt die eigene nächste Aufgabe darunter nach oben.
 */
export function PlanungsKarte() {
  const { state, dispatch } = useApp()
  const abwesend = useAbwesend()
  const { t } = useT()
  const progWeek = useProgWeeks()
  const { geladenBis, geladenBisMs } = useWochenImport()
  // Der Tag gehört zu den Abhängigkeiten: „vorbei" rechnet mit ihm, und ohne ihn
  // zählte die gemerkte Karte am Mittwoch noch den Dienstag.
  const tag = useKalendertag()
  // Offline (Momentaufnahme) geht nichts hinaus — dann nennt die Karte auch
  // kein „Plan senden".
  const sendenMoeglich = state.staleAt === null

  /*
   * Gemerkt, weil teuer und der Anlass häufig: Der Start hängt am ganzen
   * Zustand und rechnet bei **jedem** Dispatch neu. Hier laufen je Woche
   * Konfliktprüfung, Engpass-Rechnung und die Versand-Vorschau über alle Plätze
   * — für bis zu vier Wochen.
   */
  const stand = useMemo(
    () =>
      planungsstand(
        {
          weeks: state.weeks,
          fsWeeks: state.fsWeeks,
          persons: state.persons,
          services: state.services,
          absences: state.absences,
          abwesend,
          confirmations: state.confirmations,
          persoenlich: state.persoenlich,
          sentLog: state.sentLog,
          zeiten: state.congregation.times,
          geladenBisMs,
          sendenMoeglich,
        },
        fromIso(tag),
      ),
    [
      state.weeks,
      state.fsWeeks,
      state.persons,
      state.services,
      state.absences,
      abwesend,
      state.confirmations,
      state.persoenlich,
      state.sentLog,
      state.congregation.times,
      geladenBisMs,
      sendenMoeglich,
      tag,
    ],
  )

  /*
   * Die Wochenspanne in der Programm-Anzeigesprache — dieselbe Regel wie der Kopf
   * in Planen (`useProgWeek`), sonst stünde dieselbe Woche vor und nach dem
   * Tippen in zwei Sprachen da.
   */
  const zeilen = useMemo(
    () =>
      stand.wochen.map((w) => {
        const week = state.weeks[w.wi]
        const p = week ? progWeek(week) : null
        return { ...w, spanne: p ? programmSpanne(p) : '', sprache: p?.sprache }
      }),
    [stand.wochen, state.weeks, progWeek],
  )

  /*
   * Wofür „Alles zugeteilt" gilt: die angesehenen Wochen, als Zeitraum in der
   * Sprache des Lesers. `formatRange` legt Monat und Jahr zusammen, wo sie gleich
   * sind — ohne ein eigenes Wort, das in jeder Sprache zu übersetzen wäre. Die
   * Grenzen sind Kalendertage (UTC-Mitternacht), über ISO gelesen, damit keine
   * Zeitzone den Tag verschiebt; Zahl und Wort bleiben zusammen (T128).
   */
  const zeitraum = useMemo(
    () =>
      stand.zeitraum
        ? tageSpanne(isoVonKalendertag(stand.zeitraum.vonMs), isoVonKalendertag(stand.zeitraum.bisMs), state.lang, 'tagKurzJahr')
        : null,
    [stand.zeitraum, state.lang],
  )

  /*
   * Konflikte der Gruppenbesuche — unabhängig vom Vier-Wochen-Fenster der Zeilen
   * darüber, denn ein Besuch liegt oft Monate voraus, und gerade dann lässt sich
   * noch etwas tun (anderer Besucher, andere Woche).
   */
  const besuchsKonflikte = useBesuchsKonflikte()
  // Die Treffpunkte aller Wochen in einer Zeile — sie öffnet die erste Woche, in der dort etwas zu tun ist.
  const { wi: treffpunkteWoche, ...treffpunkte } = stand.treffpunkte

  /*
   * Jeder Weg hinein merkt sich Start als Herkunft: Zurück führt wieder
   * hierher, nicht in die Ansicht oder zur Wahl, die man nie gesehen hat.
   */
  /** In den Predigtdienst beim Planen, gleich in diesen Bereich. */
  const zumBereich = (bereich: FsBereich): void => {
    dispatch({ type: 'setFsBereich', bereich })
    dispatch({ type: 'navigate', screen: 'planen', thema: 'predigtdienst', von: 'start' })
  }
  /** Zu den Treffpunkten der ersten Woche, in der dort etwas zu tun ist. */
  const zuDenTreffpunkten = (wi: number): void =>
    dispatch({ type: 'navigate', screen: 'planen', woche: { wi, tab: 'fs' }, von: 'start' })

  if (stand.wochen.length === 0 && treffpunkteWoche === null && !stand.vorratKnapp && besuchsKonflikte === 0) {
    return (
      <section className="dash-plan">
        <PlanungKopf />
        <div className="karte">
          <button
            type="button"
            className="dash-plan-woche"
            // Die Karte zählt die Zusammenkünfte — sie öffnet auch dort, nicht im
            // Predigtdienst, falls man zuletzt den angesehen hat (T120).
            onClick={() => dispatch({ type: 'navigate', screen: 'planen', thema: 'zusammenkuenfte', von: 'start' })}
          >
            <span className="dash-plan-kopf">
              <span className="dash-plan-text">{t.dashAllesZugeteilt}</span>
              {zeitraum && <span className="dash-plan-zeitraum">{zeitraum}</span>}
            </span>
            <Zeichen name="weiter" />
          </button>
        </div>
      </section>
    )
  }

  const oeffnen = (w: Wochenstand): void =>
    dispatch({ type: 'navigate', screen: 'planen', woche: { wi: w.wi, tab: w.tab }, von: 'start' })

  return (
    <section className="dash-planung">
      <PlanungKopf />
      <div className="karte">
        {zeilen.map((w) => (
          <button key={w.wi} type="button" className="dash-plan-woche" onClick={() => oeffnen(w)}>
            <span className="dash-plan-kopf">
              <span className="dash-plan-range" lang={w.sprache}>
                {w.spanne}
              </span>
              <WochenBalken besetzung={w.besetzung} />
              {/* Mit den Wörtern der Wochen beim Planen (`lageDerWoche`): erst
                  die Probleme — zu klären oder nicht besetzbar —, dann die
                  offenen Plätze, zuletzt der Versand. */}
              <span className="dash-plan-chips">
                <Chips probleme={problemeDerWoche(w)} offen={w.offen} senden={w.nichtGesendet} />
              </span>
            </span>
            <Zeichen name="weiter" />
          </button>
        ))}
        {treffpunkteWoche !== null && (
          <BereichZeile titel={t.awTreffpunkteTitel} onClick={() => zuDenTreffpunkten(treffpunkteWoche)}>
            <Chips probleme={treffpunkte.probleme} offen={treffpunkte.offen} senden={treffpunkte.nichtGesendet} />
          </BereichZeile>
        )}
        {besuchsKonflikte > 0 && (
          <BereichZeile titel={t.gbTitel} onClick={() => zumBereich('gruppenbesuche')}>
            <Chip art="probleme" text={fill(t.lageProbleme, { n: besuchsKonflikte })} />
          </BereichZeile>
        )}
        {/* Holen dürfen Admin und Planer — wer die Woche plant, holt auch ihr
            Programm (15.10.2026; bis dahin nur der Admin). Die Karte sehen
            ohnehin nur sie (`DashboardScreen`). */}
        {stand.vorratKnapp && (
          <div className="dash-plan-vorrat">
            <span className="dash-plan-vorrat-text">
              {geladenBis ? fill(t.geladenBis, { datum: geladenBis }) : t.geladenNichts}
            </span>
            <HolenKnopf className="knopf-pille" />
          </div>
        )}
      </div>
    </section>
  )
}

/** Die Überschrift der Karte, rechts „Alle Wochen" (Entwurf `GStartPlaner`). */
function PlanungKopf() {
  const { dispatch } = useApp()
  const { t } = useT()
  const mitSpalte = useMedia(WOCHEN_SPALTE_BREITE)
  return (
    <div className="dash-plan-titel">
      <h2 className="abschnitt-titel">{t.dashPlanung}</h2>
      <button type="button" className="dash-plan-alle" onClick={() => dispatch(zuDenWochen(mitSpalte, 'start'))}>
        {t.alleWochen}
      </button>
    </div>
  )
}

/**
 * Eine Zeile für einen Bereich des Predigtdienstes (Treffpunkte,
 * Gruppenbesuche): sein Titel und darunter, was ansteht (`Chip`). Gebaut wie
 * die Zeile einer Woche darüber; ein Tipp führt in den Plan.
 */
function BereichZeile({ titel, onClick, children }: { titel: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="dash-plan-woche" onClick={onClick}>
      <span className="dash-plan-kopf">
        <span className="dash-plan-range">{titel}</span>
        <span className="dash-plan-chips">{children}</span>
      </span>
      <Zeichen name="weiter" />
    </button>
  )
}

/**
 * Der Balken einer Woche und rechts daneben ihre Zahl — „31/37" wie an der
 * Spur der Wochen. Vorgelesen wird die Beschriftung des Balkens, die Zahl
 * daneben nicht noch einmal. Ist nichts mehr zu besetzen (alles vorbei oder
 * ausgefallen), steht kein Balken da.
 */
function WochenBalken({ besetzung }: { besetzung: Besetzung }) {
  const { t } = useT()
  const { besetzt, gesamt } = besetztVon(besetzung)
  if (gesamt === 0) return null
  return (
    <span className="dash-plan-besetzung">
      <SaalBalken besetzung={besetzung} label={besetzungText(t, besetzt, gesamt)} />
      <span className="dash-plan-zahl" aria-hidden="true">
        {anteilText(besetzt, gesamt)}
      </span>
    </span>
  )
}

/**
 * Die Chips einer Zeile in fester Folge: erst die Probleme, dann das Offene,
 * zuletzt der Versand — auf Start und auf den Karten unter „Planung".
 */
export function Chips({ probleme, offen = 0, senden }: { probleme: number; offen?: number; senden: number }) {
  const { t } = useT()
  return (
    <>
      {probleme > 0 && <Chip art="probleme" text={fill(t.lageProbleme, { n: probleme })} />}
      {offen > 0 && <Chip art="offen" text={fill(t.lageOffen, { n: offen })} />}
      {senden > 0 && <Chip art="senden" text={fill(t.lageSenden, { n: senden })} />}
    </>
  )
}

/** Was ansteht, im Kleinen — „Probleme: 2", „Offen: 3", „Zu senden: 2". */
export function Chip({ art, text }: { art: 'probleme' | 'offen' | 'senden'; text: string }) {
  return (
    <span className="dash-chip" data-art={art}>
      {text}
    </span>
  )
}
