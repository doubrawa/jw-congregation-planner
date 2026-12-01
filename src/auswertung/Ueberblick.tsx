import { useState } from 'react'
import { istFastKnapp, istKnapp, type BesuchStand, type Engpass } from '../data/auswertung'
import { wochenZwischen } from '../data/meeting-dates'
import type { Trolley } from '../data/types'
import { fill } from '../i18n/useT'
import { Marke } from './Diagramme'
import { AwKarte, AwZeile, KurzListe } from './Karte'
import { gerundet, type Kontext } from './kontext'
import { TROLLEY_WOCHEN, type TrolleyStand } from './useTrolleyRueckblick'

/**
 * **Wo brauchen wir mehr Leute?** (T226) — die Bereiche auf den wenigsten
 * Schultern zuerst (`engpaesse`): wie viele Personen, wie oft jeder dran ist,
 * der Balken zeigt die Last je Person neben der des am meisten belasteten.
 * Bei knappen und fast knappen steht, wer in Frage käme (`inFrage`) — ein Tipp
 * zeigt die Namen.
 */
export function MehrLeuteKarte({ k }: { k: Kontext }) {
  const { t } = k
  const liste = k.a.engpaesse
  const hoechste = Math.max(0, ...liste.map((e) => e.jePersonJahr ?? 0))
  return (
    <AwKarte titel={t.awMehrLeuteTitel} unter={t.awMehrLeuteUnter}>
      {liste.length === 0 && <p className="aw-leer">{t.awKeineDaten}</p>}
      <KurzListe liste={liste} zeigen={4} k={k} zeile={(e) => <LastZeile key={e.bereich} e={e} hoechste={hoechste} k={k} />} />
      <p className="klein-text aw-fuss">{t.awMehrFreigeben}</p>
    </AwKarte>
  )
}

function LastZeile({ e, hoechste, k }: { e: Engpass; hoechste: number; k: Kontext }) {
  const { t } = k
  const [offen, setOffen] = useState(false)
  const wer = k.a.inFrage.get(e.bereich)
  const anteil = hoechste > 0 && e.jePersonJahr !== null ? e.jePersonJahr / hoechste : 1
  const knapp = istKnapp(e)
  const marke = knapp ? t.awKnappMarke : istFastKnapp(e) ? t.awFastKnappMarke : null
  return (
    <div className="aw-last">
      <span className="aw-last-kopf">
        <span className="aw-last-name">{k.bereich(e.bereich)}</span>
        {marke && <Marke art={knapp ? 'problem' : 'ruhig'} text={marke} />}
      </span>
      <span className="klein-text">
        {e.abstand === null
          ? t.awNiemandHatIhn
          : `${fill(t.awPersonenZahl, { n: k.zahl(e.personen) })} · ${fill(t.awAlleDauer, { dauer: k.dauer(Math.max(1, gerundet(e.abstand))) })}`}
      </span>
      <span className="aw-last-balken" aria-hidden="true">
        <i style={{ inlineSize: `${Math.round(anteil * 100)}%` }} />
      </span>
      {wer && (
        <button type="button" className="verweis-leise aw-last-frage" aria-expanded={offen} onClick={() => setOffen(!offen)}>
          {fill(t.awInFrage, { n: k.zahl(wer.pids.length), bereich: k.bereich(wer.verwandt) })}
        </button>
      )}
      {offen && wer && (
        <div className="aw-last-namen">
          {[...wer.pids]
            .sort((a, b) => k.name(a).localeCompare(k.name(b), k.lang))
            .map((pid) => (
              <AwZeile key={pid} name={k.name(pid)} onTipp={() => k.personOeffnen(pid)} />
            ))}
        </div>
      )}
    </div>
  )
}

/** **Treffpunkte** (T226) — wer wie oft Treffpunkte leitete, der häufigste zuerst. */
export function TreffpunkteKarte({ k }: { k: Kontext }) {
  const { t } = k
  const leiter = k.a.leiter
  const schnitt = leiter.length > 0 ? leiter.reduce((s, z) => s + z.n, 0) / leiter.length : 0
  return (
    <AwKarte
      titel={t.awTreffpunkteTitel}
      unter={leiter.length > 0 ? fill(t.awLeiterSchnitt, { n: k.zahl(leiter.length), d: k.zahl(Math.round(schnitt)) }) : undefined}
    >
      {leiter.length === 0 && <p className="aw-leer">{t.awKeineTreffpunkte}</p>}
      <KurzListe
        liste={leiter}
        zeigen={3}
        k={k}
        zeile={(z) => <AwZeile key={z.pid} name={k.name(z.pid)} wert={fill(t.awTreffpunkteN, { n: k.zahl(z.n) })} onTipp={() => k.personOeffnen(z.pid)} />}
      />
    </AwKarte>
  )
}

/**
 * **Gruppenbesuche** (T226) — je Gruppe der letzte Besuch und der nächste.
 * Ohne Gruppen steht die Karte nicht da.
 */
export function GruppenbesucheKarte({ k, besuche }: { k: Kontext; besuche: readonly BesuchStand[] }) {
  const { t } = k
  if (besuche.length === 0) return null
  const besucht = besuche.some((b) => b.zuletzt !== null || b.naechster !== null)
  return (
    <AwKarte titel={t.fsGruppenbesucheTab}>
      {!besucht && <p className="aw-leer">{t.awKeineGruppenbesuche}</p>}
      {besucht &&
        besuche.map((b) => (
          <AwZeile
            key={b.grp}
            name={k.gruppe(b.grp)}
            unter={b.zuletzt ? fill(t.awZuletztVor, { dauer: k.dauer(wochenZwischen(b.zuletzt, k.a.grundlage.fenster.bis)) }) : t.awNichtBesucht}
            wert={b.naechster ? fill(t.awGeplant, { datum: k.datum(b.naechster) }) : undefined}
          />
        ))}
    </AwKarte>
  )
}

/**
 * **Trolleys** (T226) — die letzten vier Wochen: wie viele Termine, wie viele
 * ohne Partner blieben, und je Trolley, wie oft er unterwegs war. Ohne Trolleys
 * in der Versammlung steht die Karte nicht da.
 */
export function TrolleysKarte({ k, stand, trolleys }: { k: Kontext; stand: TrolleyStand; trolleys: readonly Trolley[] }) {
  const { t } = k
  if (trolleys.length === 0) return null
  const zahlen = typeof stand === 'string' ? null : stand
  const hoechste = Math.max(1, ...(zahlen?.jeTrolley.map((z) => z.n) ?? []))
  const name = new Map(trolleys.map((tr) => [tr.id, tr.name]))
  return (
    <AwKarte
      titel={t.fsTrolleysTab}
      unter={
        zahlen
          ? fill(t.awTrolleyRueckblick, { dauer: k.dauer(TROLLEY_WOCHEN), n: k.zahl(zahlen.termine), m: k.zahl(zahlen.ohnePartner) })
          : fill(t.awLetzte, { dauer: k.dauer(TROLLEY_WOCHEN) })
      }
    >
      {stand === 'laedt' && <p className="aw-leer">{t.awLaedt}</p>}
      {stand === 'fehler' && <p className="aw-leer">{t.awTrolleyFehler}</p>}
      {zahlen && zahlen.termine === 0 && <p className="aw-leer">{fill(t.awKeineTrolleyTermine, { dauer: k.dauer(TROLLEY_WOCHEN) })}</p>}
      {zahlen &&
        zahlen.termine > 0 &&
        zahlen.jeTrolley.map((z) => (
          <div key={z.trolleyId} className="aw-last">
            <span className="aw-last-kopf">
              <span className="aw-last-name" dir="auto">
                {name.get(z.trolleyId)}
              </span>
            </span>
            <span className="klein-text">{fill(t.awTermineN, { n: k.zahl(z.n) })}</span>
            <span className="aw-last-balken" aria-hidden="true">
              <i style={{ inlineSize: `${Math.round((z.n / hoechste) * 100)}%` }} />
            </span>
          </div>
        ))}
    </AwKarte>
  )
}
