import { Fragment, useMemo } from 'react'
import { useApp } from '../app/context'
import { useAbwesend } from '../app/useAbwesend'
import { useDienste } from '../app/useDienste'
import { useKalendertag } from '../app/useKalendertag'
import { AufgabeText } from '../aufgaben/AufgabeText'
import { Name, SatzMitNamen } from '../bausteine/Name'
import type { Satz } from '../bausteine/satz-mit'
import { Saal } from '../bausteine/Saal'
import { Spur } from '../bausteine/Spur'
import { zusammenkunftName } from '../components/anlass-name'
import { wochentagDer } from '../components/datum-anzeige'
import { engpaesse } from '../data/bedarf'
import { istAusgefallen } from '../data/helpers'
import { fromIso } from '../data/meeting-dates'
import { platzAuswahl } from '../data/offene-plaetze'
import type { Conflict, ConflictKind } from '../data/planung/konflikte'
import { openSlotLabels } from '../data/planung/offen'
import { besetztVon, besetzung, saalLagen, type PlatzLage } from '../data/saal'
import type { MeetingKey, Week } from '../data/types'
import { type ZusagePlatz, zusagenDerWoche } from '../data/zusagen'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import type { Dict } from '../i18n/ui'
import { besetzungText, fill, useT } from '../i18n/useT'
import { bereichsName } from '../personen/priv-label'
import { spurDerWoche, zahlenDerWoche } from './plan-spur'
import { LAGE_KLASSE, problemGrund } from './platz-anzeige'
import { konfliktJeZusammenkunft, useKonflikte } from './useKonflikte'

/**
 * **Wie weit die Woche ist** (Entwurf `GPlanen`): Zuteilen, Senden, Zusagen —
 * für die ganze Woche, wie in den Wochen und auf der Seite, zu der „Zusagen"
 * führt (`zahlenDerWoche`). Den einzelnen Tag zeigt die Besetzung darunter.
 */
export function PlanSpur() {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const tag = useKalendertag()
  const abwesend = useAbwesend()
  const week = state.weeks[state.week]
  const { weeks, persons, services, confirmations, persoenlich, sentLog } = state
  const wi = state.week
  const zeiten = state.congregation.times
  /*
   * Gemerkt: Der Wochenstreifen zeichnet drei Wochen, und jeder Dispatch
   * rendert sie neu — `offeneMeldungen` läuft dabei über alle Plätze der
   * Woche und das ganze Tagebuch.
   */
  const zahlen = useMemo(
    () =>
      week
        ? zahlenDerWoche(
            week,
            { services, confirmations, persoenlich, sentLog, zeiten },
            fromIso(tag),
            konfliktJeZusammenkunft(weeks, wi, persons, services, abwesend),
          )
        : null,
    [week, weeks, wi, persons, services, abwesend, confirmations, persoenlich, sentLog, zeiten, tag],
  )
  // Fällt alles aus oder ist alles vorbei, gibt es nichts zu besetzen, zu
  // senden oder zuzusagen.
  if (!zahlen || zahlen.gesamt === 0) return null
  // „Zusagen" führt zu den Zusagen der Woche (Entwurf `GPlanen`: `ziele`).
  const zuDenZusagen = (): void => dispatch({ type: 'setTab', tab: 'zusagen' })
  return <Spur schritte={spurDerWoche(zahlen, t, { zusagen: zuDenZusagen })} label={t.spurWoche} />
}

/**
 * Die Konflikte in fester Reihenfolge: Abwesenheit zuerst — die Person kommt
 * gar nicht —, dann Doppelbelegung, dann ein unpassendes Paar, dann Hilfsdienst
 * und Aufgabe. Sonst wanderte die schwerste Meldung je nach Datenlage an eine
 * andere Stelle.
 */
const KONFLIKT_RANG: Partial<Record<ConflictKind, number>> = { absent: 0, double: 1, partner: 2, helperTask: 3 }

/** Die Legende in der Reihenfolge des Entwurfs. */
const LEGENDE: ReadonlyArray<readonly [PlatzLage, 'zusageBestaetigt' | 'zusageWartet' | 'lageProblem' | 'offenWort']> = [
  ['voll', 'zusageBestaetigt'],
  ['wartet', 'zusageWartet'],
  ['problem', 'lageProblem'],
  ['offen', 'offenWort'],
]

/**
 * **Die Besetzung der Zusammenkunft** (T121, Entwurf `GPlanen`): der Saal —
 * voll zugesagt, blass wartend, rot ein Problem, gestrichelt offen —, die Zahl,
 * die Legende und darunter, was zu klären ist: wer abwesend oder doppelt
 * eingeteilt ist oder abgesagt hat, was mangels Leuten nicht besetzbar ist, was noch offen ist.
 *
 * Steht an der Stelle der früheren Banner (Konflikte, nicht besetzbar, offene
 * Zuteilungen) und ihrer Legende; deren Zahlen und Sätze bleiben dieselben.
 */
export function BesetzungKarte({ tab, tpw, sprache }: { tab: MeetingKey; tpw: (s: string) => string; sprache: string }) {
  const { state } = useApp()
  const { t, tu } = useT()
  const abwesend = useAbwesend()
  const konflikte = useKonflikte(tab)
  const week = state.weeks[state.week]
  const { confirmations, persoenlich, persons, sentLog, nachrichten } = state
  const zeiten = state.congregation.times
  const tag = useKalendertag()
  // Alphabetisch: Offene Plätze und Engpässe nennen die Dienste der Reihe nach.
  const dienste = useDienste()
  /*
   * Gemerkt und vor jedem Ausstieg, aus demselben Grund wie oben: `engpaesse`
   * läuft je Bereich zweimal über alle Personen. Eine ausgefallene
   * Zusammenkunft hat nichts zu besetzen (T30) — eine Zahl führte den Planer
   * an einen Plan, den es nicht gibt.
   */
  const da = week && !istAusgefallen(week, tab) ? week : null
  const b = useMemo(
    () =>
      da ? besetzung(da[tab], dienste, confirmations, persoenlich, da.start, tab, null, konflikte.betrifft) : null,
    [da, tab, dienste, confirmations, persoenlich, konflikte],
  )
  const offen = useMemo(() => (da ? openSlotLabels(da[tab], dienste) : []), [da, tab, dienste])
  const engpass = useMemo(
    () => (da ? engpaesse(da[tab], dienste, persons, abwesend, state.week, tab) : []),
    [da, tab, dienste, persons, abwesend, state.week],
  )
  /*
   * Die Absagen, die kein Konflikt schon nennt — aus derselben Aufzählung wie
   * „Zu klären" in den Zusagen der Woche (`zusagenDerWoche`): Was vorbei ist,
   * fehlt dort wie in der Zahl der Wochenkarte, und wer ersetzt ist, hat keine
   * Absage mehr.
   */
  const absagen = useMemo(
    () =>
      da
        ? zusagenDerWoche({
            week: da,
            services: dienste,
            confirmations,
            sentLog,
            persoenlich,
            nachrichten,
            zeiten,
            konfliktVon: (art, slot, key) => (art === tab ? konflikte.von(slot, key) : undefined),
            heute: fromIso(tag),
          }).filter((p) => p.tab === tab && p.lage === 'problem' && !p.konflikt)
        : [],
    [da, tab, dienste, confirmations, sentLog, persoenlich, nachrichten, zeiten, konflikte, tag],
  )
  if (!b || !da) return null

  const konfliktListe = [...konflikte.liste].sort((x, y) => (KONFLIKT_RANG[x.kind] ?? 9) - (KONFLIKT_RANG[y.kind] ?? 9))
  const { besetzt, gesamt } = besetztVon(b)
  // Der Tag steht dabei: Die Spur darüber zählt die ganze Woche.
  const tagName = wochentagDer(da, tab, state.congregation.times, state.lang) ?? zusammenkunftName(da, tab, t)
  const zahl = `${tagName} · ${besetzungText(t, besetzt, gesamt)}`
  const offenGesamt = offen.reduce((summe, slot) => summe + slot.n, 0)
  const bereichName = (key: string): string => bereichsName(key, dienste, t, tu)

  return (
    <section className="karte karte--held besetzung" aria-label={t.saalBesetzung}>
      <Saal lagen={saalLagen(b)} label={zahl} />
      <p className="besetzung-zahl">{zahl}</p>
      <ul className="besetzung-legende">
        {LEGENDE.map(([lage, wort]) => (
          <li key={lage} className={LAGE_KLASSE[lage]}>
            <span className="platz-punkt" aria-hidden="true" />
            {t[wort]}
          </li>
        ))}
      </ul>
      {(konfliktListe.length > 0 || absagen.length > 0 || engpass.length > 0 || offenGesamt > 0) && (
        <ul className="klaeren" aria-label={t.zuKlaeren}>
          {konfliktListe.map((c, i) => (
            <li key={`k${i}`} className="klaeren-zeile is-problem" data-art="konflikt">
              <span className="platz-punkt" aria-hidden="true" />
              <KonfliktSatz c={c} week={da} t={t} />
            </li>
          ))}
          {absagen.map((p) => (
            <AbsageZeile key={p.key} platz={p} />
          ))}
          {engpass.map((e) => (
            <li key={`e${e.key}`} className="klaeren-zeile is-problem" data-art="engpass">
              <span className="platz-punkt" aria-hidden="true" />
              {fill(t.engpassZeile, {
                bereich: bereichName(e.key),
                b: e.benoetigt,
                v: e.verfuegbar,
                a: e.qualifiziert - e.verfuegbar,
                q: e.qualifiziert,
              })}
            </li>
          ))}
          {offenGesamt > 0 && (
            <li className="klaeren-zeile is-offen" data-art="offen">
              <span className="platz-punkt" aria-hidden="true" />
              <span>
                {fill(t.offeneZut, { n: offenGesamt })}
                <span className="klaeren-wo" dir="auto">
                  {/* Die Rolle aus dem Wörterbuch des Lesers, der Titel aus dem
                      der Versammlung — getrennt übersetzt, erst hier
                      zusammengesetzt (siehe OpenSlot.rolle), der Titel mit
                      dem `lang` des Programms. */}
                  {offen.map((slot, i) => (
                    <Fragment key={i}>
                      {i > 0 && ', '}
                      {slot.lang === 'u' ? tu(slot.text) : <span lang={sprache}>{tpw(slot.text)}</span>}
                      {slot.rolle && ` · ${tu(slot.rolle)}`}
                      {slot.n > 1 && ` ×${inAnzeigeZiffern(slot.n)}`}
                    </Fragment>
                  ))}
                </span>
              </span>
            </li>
          )}
        </ul>
      )}
    </section>
  )
}

/**
 * **Eine Absage unter „Zu klären"**: wer, welche Aufgabe, und „Zuteilen", das
 * den Platz gleich im Zuteilen-Blatt öffnet — Wortlaut und Grund wie in den
 * Zusagen der Woche (`problemGrund`).
 */
function AbsageZeile({ platz }: { platz: ZusagePlatz }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const dienste = useDienste()
  const name = platz.slot.name
  const sel = platzAuswahl(state.weeks, dienste, platz.key)
  return (
    <li className="klaeren-zeile is-problem" data-art="absage">
      <span className="platz-punkt" aria-hidden="true" />
      <span>
        <span dir="auto">
          <Name>{name}</Name>
        </span>
        <span className="klaeren-wo">
          <AufgabeText task={platz.aufgabe()} />
          {` · ${problemGrund(undefined, t, platz.hilfsdienst ? t.spurErsatzGesucht : undefined)}`}
        </span>
      </span>
      {sel && (
        <button
          type="button"
          className="knopf-pille"
          aria-label={`${name}: ${t.spurZuteilen}`}
          onClick={() => dispatch({ type: 'openSlot', sel })}
        >
          {t.spurZuteilen}
        </button>
      )}
    </li>
  )
}

/**
 * Der Satz zu einem Konflikt der Zusammenkunft — wie im früheren Banner, die
 * Namen in der Namensfarbe (T225). In einem eigenen Element: Die Zeile ist ein
 * Raster, und jedes Stück des Satzes stünde sonst in einer eigenen Zelle.
 */
function KonfliktSatz({ c, week, t }: { c: Conflict; week: Week; t: Dict }) {
  const tab = zusammenkunftName(week, c.tab ?? 'mid', t)
  const satz: Satz =
    c.kind === 'absent'
      ? { vorlage: t.konfliktAbsent, werte: { name: c.name, tab } }
      : c.kind === 'double'
        ? { vorlage: t.konfliktDouble, werte: { name: c.name, n: c.count ?? 2, tab } }
        : c.kind === 'partner'
          ? { vorlage: t.konfliktPartner, werte: { name: c.name, zu: c.zu ?? '', tab } }
          : { vorlage: t.konfliktHelperTask, werte: { name: c.name, tab } }
  return (
    <span>
      <SatzMitNamen {...satz} />
    </span>
  )
}
