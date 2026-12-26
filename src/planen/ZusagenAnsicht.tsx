import { useId, useMemo, type ReactNode } from 'react'
import { useApp } from '../app/context'
import { useAbwesend } from '../app/useAbwesend'
import { useDienste } from '../app/useDienste'
import { useKalendertag } from '../app/useKalendertag'
import { AufgabeText } from '../aufgaben/AufgabeText'
import { GesperrterKnopf } from '../bausteine/GesperrterKnopf'
import { Name, NamenSatz } from '../bausteine/Name'
import { Punkt, type PunktArt } from '../bausteine/Punkt'
import { Spur } from '../bausteine/Spur'
import { wochentagDer } from '../components/datum-anzeige'
import { aktiveAnsicht } from '../data/ansicht'
import { UnteransichtKopf } from '../components/UnteransichtKopf'
import { WochenWahl } from '../components/WochenWahl'
import { fromIso, meetingDateMs } from '../data/meeting-dates'
import { platzAuswahl } from '../data/offene-plaetze'
import { naechsteErinnerung, ohneKontoJePerson, zusagenDerWoche, type PersonOhneKonto, type ZusagePlatz } from '../data/zusagen'
import type { Lang, MeetingKey, Week } from '../data/types'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import { relativeDayLabel } from '../i18n/relative-time'
import type { Dict } from '../i18n/ui'
import { fill, useT } from '../i18n/useT'
import { relativeZeit } from '../i18n/zeit'
import { spurDerWoche, zahlenDerWoche } from './plan-spur'
import { zumPlanDerWoche } from './planen-raster'
import { problemGrund } from './platz-anzeige'
import { konfliktJeZusammenkunft, konflikteVon, type Konflikte } from './useKonflikte'
import { useNachrichtSchicken } from './useNachrichtSchicken'
import { useErinnern } from './wochen-versand'

/**
 * **Die Zusagen der Woche** (T121, Phase 5g, Entwürfe `GRueckmeldungen` und
 * `GDesktopZusagen`) — eine Unteransicht des Plans, wie „Woche einrichten":
 * Was ist zu klären, wer hat noch nicht zugesagt, wer schon. Beide
 * Zusammenkünfte stehen zusammen; was vorbei ist, fehlt (`zusagenDerWoche`).
 *
 * Hin führt der Schritt „Zusagen" der Spur im Plan, zurück der Schritt
 * „Zuteilen" oder Zurück. Am Desktop stehen die Karten als Spalten
 * nebeneinander. Ein Problem lässt sich von hier aus gleich neu zuteilen.
 */
export function ZusagenAnsicht({ week, rawWeek, tpw, sprache }: { week: Week; rawWeek: Week; tpw: (s: string) => string; sprache: string }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const tag = useKalendertag()
  const abwesend = useAbwesend()
  const { weeks, persons, services, confirmations, sentLog, persoenlich, nachrichten } = state
  // Die Plätze stehen in der Folge des Durchlaufs — die Hilfsdienste darin alphabetisch.
  const dienste = useDienste()
  const zeiten = state.congregation.times

  // Gemerkt: Der Wochenstreifen zeichnet drei Wochen, und jeder Dispatch
  // rendert sie neu — die Konflikte laufen über alle Personen.
  const plaetze = useMemo(() => {
    // Aus dem gemeinsamen Speicher (`konflikteVon`): Dieselben Konflikte hat der
    // Plan daneben schon gerechnet (Review, Planen #5).
    const konfliktVon: Record<MeetingKey, Konflikte['von']> = {
      mid: konflikteVon(weeks, state.week, persons, services, 'mid', abwesend).von,
      we: konflikteVon(weeks, state.week, persons, services, 'we', abwesend).von,
    }
    return zusagenDerWoche({
      week: rawWeek,
      services: dienste,
      confirmations,
      sentLog,
      persoenlich,
      nachrichten,
      zeiten,
      konfliktVon: (tab, slot, key) => konfliktVon[tab](slot, key),
      heute: fromIso(tag),
    })
  }, [rawWeek, weeks, state.week, persons, services, dienste, confirmations, sentLog, persoenlich, nachrichten, zeiten, abwesend, tag])
  const zahlen = useMemo(
    () =>
      zahlenDerWoche(
        rawWeek,
        { services, confirmations, persoenlich, sentLog, zeiten },
        fromIso(tag),
        konfliktJeZusammenkunft(weeks, state.week, persons, services, abwesend),
      ),
    [rawWeek, weeks, state.week, persons, abwesend, services, confirmations, persoenlich, sentLog, zeiten, tag],
  )
  const zumPlan = (): void => dispatch(zumPlanDerWoche)
  // „Dienstag · Gespräche beginnen · Schüler": Die Woche steht oben, der Tag
  // genügt — der volle Termin machte jede Zeile am Handy vierzeilig. Eine
  // Woche ohne Datum (Vorlage) liegt in keinem Kalender: dann ohne Tag.
  const tagDer = (tab: MeetingKey): string => wochentagDer(rawWeek, tab, zeiten, state.lang) ?? ''
  const tage: Record<MeetingKey, string> = { mid: tagDer('mid'), we: tagDer('we') }
  // Der Programmpunkt mit dem `lang` des Programms, Tag und Rolle in der Sprache des Lesers (`AufgabeText`).
  const aufgabeAmTag = (p: ZusagePlatz): ReactNode => (
    <>
      {tage[p.tab] && `${tage[p.tab]} · `}
      <AufgabeText task={p.aufgabe()} />
    </>
  )

  const klaeren = plaetze.filter((p) => p.lage === 'problem')
  // Wer kein Konto hat, wartet nicht auf eine Nachricht: Ihn erreicht keine.
  const warten = plaetze.filter((p) => p.lage === 'wartet' && !p.ohneKonto)
  const ohneKonto = plaetze.filter((p) => p.lage === 'wartet' && p.ohneKonto)
  const zugesagt = plaetze.filter((p) => p.lage === 'voll')

  return (
    <section className="screen prog zusagen">
      <UnteransichtKopf titel={t.spurZusagen} onZurueck={zumPlan} abTablet />
      <WochenWahl week={week} rawWeek={rawWeek} tpw={tpw} sprache={sprache} />
      {/* Ist alles vorbei oder ausgefallen, gibt es nichts zu besetzen (wie `PlanSpur` und die Wochen). */}
      {zahlen.gesamt > 0 && <Spur schritte={spurDerWoche(zahlen, t, { zuteilen: zumPlan })} label={t.spurWoche} />}
      {plaetze.length === 0 ? (
        <section className="karte zusagen-leer">
          <p className="prog-meta">{t.zusagenLeer}</p>
        </section>
      ) : (
        <div className="zusagen-raster">
          {klaeren.length > 0 && (
            <ZusagenKarte punkt="problem" titel={t.zuKlaeren} anzahl={klaeren.length}>
              {klaeren.map((p) => (
                <KlaerenZeile key={p.key} platz={p} aufgabe={aufgabeAmTag(p)} />
              ))}
            </ZusagenKarte>
          )}
          {warten.length > 0 && (
            <ZusagenKarte punkt="wartet" titel={t.zusagenWarten} anzahl={warten.length}>
              {warten.map((p) => (
                <WartenZeile key={p.key} platz={p} aufgabe={aufgabeAmTag(p)} />
              ))}
              <ErinnernZeile warten={warten} rawWeek={rawWeek} />
            </ZusagenKarte>
          )}
          {ohneKonto.length > 0 && <OhneKontoKarte plaetze={ohneKonto} aufgabeAmTag={aufgabeAmTag} />}
          {zugesagt.length > 0 && (
            <ZusagenKarte punkt="voll" titel={t.bestaetigt} anzahl={zugesagt.length}>
              <p className="zusagen-namen">
                <NamenSatz namen={namenDerZugesagten(zugesagt)} lang={state.lang} />
              </p>
            </ZusagenKarte>
          )}
        </div>
      )}
    </section>
  )
}

/** Eine Karte der Zusagen: der Punkt ihrer Lage, Titel und Zahl („Bezeichnung · n"), darunter die Zeilen. */
function ZusagenKarte({
  punkt,
  titel,
  anzahl,
  children,
}: {
  punkt: PunktArt
  titel: string
  anzahl: number
  children: ReactNode
}) {
  return (
    <section className="karte zusagen-karte">
      <h2 className="abschnitt-titel karte-titel">
        <Punkt art={punkt} />
        {`${titel} · ${inAnzeigeZiffern(anzahl)}`}
      </h2>
      {children}
    </section>
  )
}

/** Der Text einer Zeile: oben der Name, darunter, was die Karte über ihn sagt. */
function ZusageText({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <span className="zusage-text">
      <span className="zusage-name" dir="auto">
        <Name>{name}</Name>
      </span>
      {children}
    </span>
  )
}

/**
 * Ein Problem: wer, welche Aufgabe, warum — und „Zuteilen", das den Platz
 * gleich im Zuteilen-Blatt öffnet.
 */
function KlaerenZeile({ platz, aufgabe }: { platz: ZusagePlatz; aufgabe: ReactNode }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const grund = problemGrund(platz.konflikt, t, platz.hilfsdienst ? t.spurErsatzGesucht : undefined)
  const sel = platzAuswahl(state.weeks, state.services, platz.key)
  return (
    <div className="zusage-zeile">
      <ZusageText name={platz.slot.name}>
        <span className="zusage-grund">
          {aufgabe} · {grund}
        </span>
      </ZusageText>
      {sel && (
        <button type="button" className="knopf-pille" onClick={() => dispatch({ type: 'openSlot', sel })}>
          {t.spurZuteilen}
        </button>
      )}
    </div>
  )
}

/** Wer noch nicht zugesagt hat: wer, welche Aufgabe — und seit wann die Nachricht draußen ist. */
function WartenZeile({ platz, aufgabe }: { platz: ZusagePlatz; aufgabe: ReactNode }) {
  const { state } = useApp()
  const { t } = useT()
  return (
    <div className="zusage-zeile">
      <ZusageText name={platz.slot.name}>
        <span className="klein-text">{aufgabe}</span>
        <span className="klein-text">
          {platz.gesendet ? fill(t.zusagenGesendet, { zeit: relativeZeit(platz.gesendet, state.lang) }) : t.zusagenNichtGesendet}
        </span>
      </ZusageText>
    </div>
  )
}

/**
 * Unter den Wartenden (Phase 5g-3): wann die nächste Erinnerung von selbst
 * hinausgeht — und „Jetzt erinnern". Beides nur für die, die die Nachricht
 * schon haben: Wer sie noch nicht hat, bekommt zuerst „Plan senden", keine
 * Erinnerung; so sieht es auch die Function (`send-reminders`).
 *
 * Den Knopf gibt es nur auf frischem Stand und nicht in der Ansicht einer
 * anderen Stufe: Er ruft die Function unmittelbar auf, am Reducer vorbei, und
 * die Nachrichten gingen wirklich hinaus.
 */
function ErinnernZeile({ warten, rawWeek }: { warten: readonly ZusagePlatz[]; rawWeek: Week }) {
  const { state } = useApp()
  const { t } = useT()
  const tag = useKalendertag()
  const { laeuft, erinnern } = useErinnern(rawWeek, tag)
  const zeiten = state.congregation.times
  const gemeldet = warten.filter((p) => p.gesendet !== null)
  if (gemeldet.length === 0) return null
  const termine = [...new Set(gemeldet.map((p) => meetingDateMs(rawWeek, p.tab, zeiten)))].filter(
    (ms): ms is number => ms !== null,
  )
  const satz = erinnerungsSatz(naechsteErinnerung(termine, state.reminders, new Date()), state.lang, t)
  const kannErinnern = !state.staleAt && !aktiveAnsicht(state)
  if (!satz && !kannErinnern) return null
  return (
    <div className="zusagen-erinnern">
      <span className="klein-text">{satz}</span>
      {kannErinnern && (
        <GesperrterKnopf className="knopf-pille" gesperrt={laeuft} onTipp={() => void erinnern()}>
          {t.zusagenErinnern}
        </GesperrterKnopf>
      )}
    </div>
  )
}

/** Der Satz über die nächste Erinnerung — leer, wenn `Intl` die Sprache nicht kennt. */
function erinnerungsSatz(naechste: number | null, lang: Lang, t: Dict): string {
  if (naechste === null) return t.zusagenKeineErinnerung
  const wann = relativeDayLabel(naechste, lang)
  return wann ? fill(t.zusagenNaechsteErinnerung, { wann }) : ''
}

/** Wie eine Aufgabe in dieser Woche dasteht: ihr Tag und was es ist. */
type AufgabeAmTag = (p: ZusagePlatz) => ReactNode

/** „Noch nicht angemeldet": wer kein Konto hat, je Person eine Zeile. */
function OhneKontoKarte({ plaetze, aufgabeAmTag }: { plaetze: readonly ZusagePlatz[]; aufgabeAmTag: AufgabeAmTag }) {
  const { t } = useT()
  const { teilen, schicken } = useNachrichtSchicken()
  return (
    <ZusagenKarte punkt="offen" titel={t.zusagenOhneKonto} anzahl={plaetze.length}>
      <p className="klein-text zusagen-hinweis">{t.zusagenOhneKontoHinweis}</p>
      {ohneKontoJePerson(plaetze).map((person) => (
        <OhneKontoZeile
          key={person.pid ?? person.name}
          person={person}
          knopf={teilen ? t.teilenBtn : t.kopierenBtn}
          onSchicken={() => void schicken(person)}
          aufgabeAmTag={aufgabeAmTag}
        />
      ))}
    </ZusagenKarte>
  )
}

/**
 * Wer kein Konto hat: der Knopf für die fertige Nachricht mit allen seinen
 * Aufgaben (T241), je Aufgabe der Haken, sobald er Bescheid weiß, und wann die
 * Nachricht hinausging — auch, wenn sie ein anderer geschickt hat.
 */
function OhneKontoZeile({
  person: { name, plaetze, nachricht },
  knopf,
  onSchicken,
  aufgabeAmTag,
}: {
  person: PersonOhneKonto
  knopf: string
  onSchicken: () => void
  aufgabeAmTag: AufgabeAmTag
}) {
  const { state } = useApp()
  const { t } = useT()
  return (
    <div className="zusage-zeile zusage-person">
      <ZusageText name={name} />
      <button type="button" className="knopf-pille" aria-label={`${name}: ${knopf}`} onClick={onSchicken}>
        {knopf}
      </button>
      <div className="zusage-aufgaben">
        {plaetze.map((p) => (
          <BescheidHaken key={p.key} platz={p} aufgabe={aufgabeAmTag(p)} />
        ))}
        {nachricht && (
          <span className="klein-text">{fill(t.zusagenNachrichtGeschickt, { zeit: relativeZeit(nachricht, state.lang) })}</span>
        )}
      </div>
    </div>
  )
}

/** Eine Aufgabe mit ihrem Haken — die ganze Zeile schaltet ihn. */
function BescheidHaken({ platz, aufgabe }: { platz: ZusagePlatz; aufgabe: ReactNode }) {
  const { dispatch } = useApp()
  const { t } = useT()
  const id = useId()
  const name = platz.slot.name
  return (
    <label className="zusage-haken">
      <input
        type="checkbox"
        aria-label={fill(t.zusagenWeissBescheid, { name })}
        aria-describedby={id}
        checked={platz.ohneKonto?.bescheid != null}
        onChange={(e) => dispatch({ type: 'persoenlichBescheid', key: platz.key, name, ja: e.target.checked })}
      />
      <span id={id} className="klein-text">
        {aufgabe}
      </span>
    </label>
  )
}

/** Die Namen der Zugesagten für den Satz (`NamenSatz`); wer zwei Aufgaben hat, steht einmal da. */
function namenDerZugesagten(plaetze: readonly ZusagePlatz[]): string[] {
  return [...new Set(plaetze.map((p) => p.slot.name))]
}
