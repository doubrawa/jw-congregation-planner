import { useMemo, useState } from 'react'
import { useApp } from '../app/context'
import { useAbwesend } from '../app/useAbwesend'
import { useDienste } from '../app/useDienste'
import { useKalendertag } from '../app/useKalendertag'
import { AnwesenheitAnsicht } from '../anwesenheit/AnwesenheitAnsicht'
import { useAnwesenheitMonate } from '../anwesenheit/useAnwesenheitMonate'
import { UnteransichtKopf } from '../components/UnteransichtKopf'
import { tageSpanne } from '../components/datum-anzeige'
import { useBackDismiss } from '../components/useBackDismiss'
import { TABLET_BREITE, useMedia } from '../components/useMedia'
import { auswerten, gruppenbesuchStand, type Auswertung } from '../data/auswertung'
import { sichtbareEinschraenkungen } from '../data/einschraenkungen'
import { currentWeekIndex, fromIso, tagNach } from '../data/meeting-dates'
import { SCHUL_LISTEN, schuelerListen } from '../data/schulung-auswertung'
import { zusagenImBlick } from '../data/zusagen'
import { fill, useT } from '../i18n/useT'
import { konflikteVon } from '../planen/useKonflikte'
import { AwKarte } from './Karte'
import { NochNieKarte, SchulungKarte, UebersehenKarte, ZusagenKarte } from './JetztZuTun'
import { PersonAnsicht } from './PersonAnsicht'
import { GruppenbesucheKarte, MehrLeuteKarte, TreffpunkteKarte, TrolleysKarte } from './Ueberblick'
import { useTrolleyRueckblick } from './useTrolleyRueckblick'
import { kontextBauen, type Kontext } from './kontext'
import './auswertung.css'

/**
 * **Die Auswertung** (T126, neu gedacht mit T226 am 1.12.2026; Entwurf „Neue
 * Auswertung"; nur Admin und Planer, nicht druckbar). Sieben Fragen statt
 * Kennzahlen: oben, was beim Planen zu tun ist — wen wir übersehen haben, wer
 * bei den Schulungsaufgaben dran wäre, wessen Zusagen offen sind —, darunter
 * der Überblick: wo wir mehr Leute brauchen, die Anwesenheit je Monat, die
 * Treffpunkte und Gruppenbesuche, die Trolleys. Zwei Spalten von mindestens
 * 340 px, die umbrechen (`.aw-raster`): Nebeneinander stehen sie erst, wenn die
 * Seite für beide breit genug ist — am breiten Bildschirm, wo `auswertung--breit`
 * ihr mehr Breite gibt; am Handy und am Tablet untereinander (gemessen am
 * 1.12.2026: nebeneinander ab etwa 1280 px Fensterbreite). Jede Zeile mit Person
 * öffnet sie als Unteransicht.
 *
 * Bis T226 standen hier Kennzahlen, „Zu oft, zu selten", eine Tabelle Person ×
 * Bereich, Wartezeiten, Ballungen und Absagen je Bereich. Mit echten Daten
 * zeigte das kaum etwas, das zu einer Handlung führte („so richtig sinnvolle
 * infos kann man da nicht raus ziehen", Betreiber).
 */
export function AuswertungScreen() {
  const { state, dispatch } = useApp()
  const { t, tu, tp } = useT()
  const heute = useKalendertag()
  const abwesend = useAbwesend()
  const breit = useMedia(TABLET_BREITE)
  const [person, setPerson] = useState<string | null>(null)
  useBackDismiss(person !== null, () => setPerson(null), 'unteransicht')

  const { weeks, fsWeeks, persons, services, groups, absagen, lang, confirmations, sentLog, persoenlich } = state
  const zeiten = state.congregation.times
  // Die Hilfsdienste in der Folge, in der die Zusagen sie aufzählen — alphabetisch wie überall.
  const dienste = useDienste()
  const einschraenkungen = sichtbareEinschraenkungen(state)
  const a = useMemo(
    () => auswerten({ weeks, fsWeeks, persons, services, abwesend, absagen, einschraenkungen, heute }),
    [weeks, fsWeeks, persons, services, abwesend, absagen, einschraenkungen, heute],
  )
  const k = useMemo(
    () => kontextBauen({ a, t, tu, tp, lang, persons, services, groups, personOeffnen: setPerson }),
    [a, persons, services, groups, lang, t, tu, tp],
  )

  const schule = useMemo(() => schuelerListen(weeks, persons, a.grundlage, zeiten), [weeks, persons, a.grundlage, zeiten])
  const zusagen = useMemo(() => {
    const absagenJePerson = new Map<string, number>()
    for (const x of a.grundlage.absagen) absagenJePerson.set(x.pid, (absagenJePerson.get(x.pid) ?? 0) + 1)
    return zusagenImBlick({
      weeks,
      services: dienste,
      confirmations,
      sentLog,
      persoenlich,
      zeiten,
      // Dieselben Konflikte wie im Plan, aus dem gemeinsamen Speicher (`konflikteVon`).
      konfliktVon: (wi, tab, slot, key) => konflikteVon(weeks, wi, persons, services, tab, abwesend).von(slot, key),
      heute: fromIso(heute),
      absagenJePerson,
    })
  }, [a.grundlage, weeks, dienste, confirmations, sentLog, persoenlich, zeiten, persons, services, abwesend, heute])
  const besuche = useMemo(() => gruppenbesuchStand(groups, state.gruppenbesuche, a.grundlage.fenster), [groups, state.gruppenbesuche, a.grundlage.fenster])
  const trolleys = useTrolleyRueckblick(heute)
  const anwesenheitMonate = useAnwesenheitMonate()
  // Zu den Zusagen dieser Woche — wo sie geladen ist.
  const dieseWoche = currentWeekIndex(weeks, fromIso(heute))
  const zuDenZusagen =
    dieseWoche >= 0 ? () => dispatch({ type: 'navigate', screen: 'planen', woche: { wi: dieseWoche, tab: 'zusagen' } }) : undefined

  if (person !== null) {
    return (
      <section className="screen auswertung">
        <UnteransichtKopf titel={k.name(person)} onZurueck={() => setPerson(null)} />
        <ZeitraumZeile a={a} k={k} />
        <PersonAnsicht k={k} pid={person} weeks={weeks} fsWeeks={fsWeeks} zeiten={zeiten} persons={persons} abwesend={abwesend} />
      </section>
    )
  }

  const kopf = (
    <div className="aw-kopf">
      <h1 className="seitentitel seitentitel--gross">{t.navAuswertung}</h1>
      <ZeitraumZeile a={a} k={k} />
    </div>
  )

  if (a.grundlage.zusammenkuenfte === 0) {
    return (
      <section className="screen auswertung">
        {kopf}
        <p className="karte aw-leer">{t.awKeineDaten}</p>
      </section>
    )
  }

  return (
    <section className={breit ? 'screen auswertung auswertung--breit' : 'screen auswertung'}>
      {kopf}
      <div className="aw-raster">
        <div className="aw-spalte">
          <h2 className="aw-gruppen-titel">
            {t.awJetztZuTun} <span>{t.awBeimPlanen}</span>
          </h2>
          <UebersehenKarte k={k} />
          <NochNieKarte k={k} />
          {SCHUL_LISTEN.map((liste) => (
            <SchulungKarte key={liste} k={k} liste={liste} zeilen={schule[liste]} />
          ))}
          <ZusagenKarte k={k} zeilen={zusagen} zuDenZusagen={zuDenZusagen} />
        </div>
        <div className="aw-spalte">
          <h2 className="aw-gruppen-titel">
            {t.awUeberblick} <span>{t.awFuerAdmin}</span>
          </h2>
          <MehrLeuteKarte k={k} />
          <AwKarte titel={t.awAnwesenheitJeMonat} unter={t.awAnwesenheitVerlauf}>
            <AnwesenheitAnsicht monate={anwesenheitMonate} zahl={k.zahl} prozent={k.prozent} />
          </AwKarte>
          <TreffpunkteKarte k={k} />
          <GruppenbesucheKarte k={k} besuche={besuche} />
          <TrolleysKarte k={k} stand={trolleys} trolleys={state.trolleys} />
        </div>
      </div>
      <p className="klein-text aw-fussnote">{t.awFussnote}</p>
    </section>
  )
}

/**
 * „13. Okt. 2025 – 11. Okt. 2026 · 52 Wochen · Zusammenkünfte: 101" — die
 * Spanne gebunden wie jede (T128: „2026|г." bei 320 px, seit „4 недели"
 * zusammenbleibt).
 */
function ZeitraumZeile({ a, k }: { a: Auswertung; k: Kontext }) {
  const { von, bis } = a.grundlage.fenster
  const spanne = tageSpanne(von, tagNach(bis, -1), k.lang, 'tagKurzJahr')
  return (
    <p className="klein-text aw-zeitraum-zeile">
      {[spanne, k.dauer(a.grundlage.fenster.wochen.length), fill(k.t.awZusammenkuenfte, { n: k.zahl(a.grundlage.zusammenkuenfte) })].join(' · ')}
    </p>
  )
}
