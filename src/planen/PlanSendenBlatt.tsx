import { useApp } from '../app/context'
import { AufgabeTermin, AufgabeText } from '../aufgaben/AufgabeText'
import { GesperrterKnopf } from '../bausteine/GesperrterKnopf'
import { Name, SatzMitNamen } from '../bausteine/Name'
import { Punkt } from '../bausteine/Punkt'
import { Sheet } from '../components/Sheet'
import { istZusammenkunft } from '../data/helpers'
import type { OffeneWochenMeldung } from '../data/plan-versand'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import { relativeZeit } from '../i18n/zeit'
import { fill, useT } from '../i18n/useT'
import type { OhneBescheid, VersandStand } from './wochen-versand'
import { PlanSpur } from './WochenStand'
import type { PlanArt } from './planen-raster'

/**
 * Bis zu so vielen Zuteilungen lohnt die Liste; darüber steht nur die Zahl.
 *
 * Eine frisch geplante Woche hat gut 35 Plätze — eine Liste davon ist eine
 * Wand, durch die niemand liest. Interessant wird sie erst zum Schluss, wenn
 * nur noch ein paar fehlen: „Wer fehlt noch?" (wie bisher im Kasten im Plan).
 */
const LISTEN_GRENZE = 8

/**
 * **Plan senden** (T121, Entwurf `GSenden`) — hinter dem Knopf der
 * Aktionsleiste: wie weit die Woche ist, wer noch nichts von seiner Zuteilung
 * weiß, und der Knopf, der die ganze Woche hinausgibt (beide Zusammenkünfte
 * und die Treffpunkte, `send-plan`).
 *
 * **Warum es diesen Knopf gibt:** Bis T99 erfuhr die eingeteilte Person von
 * ihrer Zuteilung nichts — die Mitteilung ging an die Planer, sie selbst
 * hörte erst über die Erinnerung davon. **Warum auf Knopfdruck:** Planen ist
 * eine Sitzung, bis der Plan steht, wird umsortiert; bei sofortigem Versand
 * ginge für jeden Zwischenstand eine Nachricht hinaus. Der Knopf gilt für die
 * ganze Woche, beide Zusammenkünfte und die Treffpunkte — beim Gruppenaufseher,
 * der nicht zuteilt, für die Treffpunkte seiner Gruppe (`gruppe`).
 *
 * Meldungen und Versand kommen von der Aktionsleiste (`PlanenAktionen`): Sie
 * bleibt beim Planen stehen, das Blatt nicht. Wen die App nicht erreichen
 * konnte (kein Konto), steht da, solange ihm niemand Bescheid gegeben hat
 * (`ohneBescheid`) — und so lange heißt es nicht „alle wissen Bescheid".
 * Gesperrt wird der Knopf per `aria-disabled`: Er wird es unter
 * dem Finger, der gerade gesendet hat (`GesperrterKnopf`).
 */
export function PlanSendenBlatt({
  art,
  meldungen,
  zuletzt,
  ohneBescheid,
  versand,
  gruppe = false,
  onClose,
}: {
  /** Aus welchem Plan gesendet wird — nur der einer Zusammenkunft hat eine Spur. */
  art: PlanArt
  meldungen: readonly OffeneWochenMeldung[]
  /** Wann für diese Woche zuletzt etwas hinausging — oder `null`. */
  zuletzt: string | null
  ohneBescheid: OhneBescheid
  versand: VersandStand
  /**
   * Nur die Treffpunkte der eigenen Gruppe (der Gruppenaufseher, der nicht
   * zuteilt, `sendeUmfang`): mit den Sätzen seiner Gruppe. Eine Spur steht dort
   * nicht — sein Plan ist der der Treffpunkte (`art`).
   */
  gruppe?: boolean
  onClose: () => void
}) {
  const { state, dispatch } = useApp()
  const { t, tu } = useT()
  const { laeuft, ohneKonto, senden } = versand
  const n = meldungen.length
  const liste = n !== 0 && n <= LISTEN_GRENZE
  const zuletztText = zuletzt ? fill(t.planSendenZuletzt, { zeit: relativeZeit(zuletzt, state.lang) }) : null
  const [offenSatz, alleSatz] = gruppe ? [t.fsSendenOffen, t.fsSendenAlle] : [t.planSendenOffen, t.planSendenAlle]
  // Dazu die Namen aus dem eben gelaufenen Versand, die das Tagebuch hier noch
  // nicht führt — bis nachgeladen ist.
  const ohneKontoNamen = [...new Set([...ohneBescheid.namen, ...ohneKonto.filter((name) => !ohneBescheid.gefuehrt.has(name))])]
  const ungemeldet = n || ohneBescheid.plaetze
  // „Alle wissen Bescheid" erst, wenn etwas hinausging — eine Woche, in der
  // noch niemand eingeteilt ist, beschreibt die Spur darüber.
  const alleWissen = ohneKontoNamen.length === 0 && zuletzt ? alleSatz : null
  const satz = ungemeldet > 0 ? fill(offenSatz, { n: ungemeldet }) : alleWissen

  // Gesendet wird nur dieser Bereich (`versandBereichVon`) — die Zeile über
  // dem Titel sagt es, sonst läse sich „dieser Woche" wie die ganze Woche.
  const bereichsName = art === 'treffpunkte' ? t.awTreffpunkteTitel : t.navZusammenkuenfte
  return (
    <Sheet
      variante="lang"
      label={`${t.planSenden} · ${bereichsName}`}
      eyebrow={<div className="sheet-marke">{bereichsName}</div>}
      title={t.planSenden}
      onClose={onClose}
    >
      <div className="sheet-inhalt senden">
        {/* Die Spur zählt die Zusammenkünfte der Woche — sie steht nur in
            deren Blatt, nicht in dem der Treffpunkte. Gefragt wird die Art des
            Plans, nicht der Reiter: Beim Gruppenaufseher ist es immer der Plan
            der Treffpunkte. */}
        {art === 'zusammenkuenfte' && istZusammenkunft(state.tab) && <PlanSpur />}
        {satz && <p className="senden-satz">{satz}</p>}
        {liste && (
          <ul className="senden-liste">
            {meldungen.map((meldung) => {
              const aufgabe = meldung.aufgabe()
              return (
                <li key={meldung.key} className="senden-zeile">
                  {/* Der Akzent wie „jetzt" in der Spur: Das geht mit dem Knopf hinaus. */}
                  <Punkt art="du" />
                  <span className="senden-zeile-text">
                    <span className="senden-name" dir="auto">
                      <Name>{meldung.name}</Name>
                    </span>
                    {/* Termin und Punkt in der Sprache des Programms, die Rolle in der des Lesers. */}
                    <span className="klein-text">
                      <AufgabeTermin task={aufgabe} /> · <AufgabeText task={aufgabe} />
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {/* Wer kein Konto hat, ist auf keinem Weg zu erreichen — den muss der
            Planer selbst ansprechen. Steht hier und nicht nur im Toast: ein
            Hinweis, der nach drei Sekunden weg ist, hilft dabei nicht. Von hier
            geht es gleich zu den fertigen Nachrichten (T241) — die Zusagen
            führen nur die Plätze der Zusammenkünfte. */}
        {ohneKontoNamen.length > 0 && (
          <div className="senden-ohne">
            <p dir="auto">
              <SatzMitNamen vorlage={t.planSendenOhneKonto} werte={{ namen: ohneKontoNamen.join(' · ') }} />
            </p>
            {art === 'zusammenkuenfte' && (
              <button
                type="button"
                className="verweis-leise"
                onClick={() => {
                  onClose()
                  dispatch({ type: 'setTab', tab: 'zusagen' })
                }}
              >
                {t.nachrichtenSchicken}
              </button>
            )}
          </div>
        )}
        {zuletztText && (
          <p className="klein-text">
            {n > 0 && ohneKontoNamen.length === 0 ? `${t.planSendenAndere} ${zuletztText}` : zuletztText}
          </p>
        )}
      </div>
      <div className="sheet-fuss sheet-fuss--haupt">
        <GesperrterKnopf className="knopf-haupt" gesperrt={laeuft || n === 0} onTipp={() => void senden()}>
          {laeuft ? tu('…') : t.planSenden}
          {!laeuft && n > 0 && <span className="zahl-marke">{inAnzeigeZiffern(n)}</span>}
        </GesperrterKnopf>
        <button type="button" className="knopf-leise" onClick={onClose}>
          {n > 0 ? t.spaeter : t.fertig}
        </button>
      </div>
    </Sheet>
  )
}
