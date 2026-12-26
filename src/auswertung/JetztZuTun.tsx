import { median } from '../data/auswertung'
import type { SchuelerZeile, SchulListe } from '../data/schulung-auswertung'
import type { ZusageImBlick } from '../data/zusagen'
import { aufgabenLabel, fill, useT } from '../i18n/useT'
import { AwKarte, AwZeile, KurzListe, type AwMarke } from './Karte'
import { gerundet, type Kontext } from './kontext'

/**
 * **Wen haben wir übersehen?** (T226) — je Bereich gemessen: wer mehr als
 * doppelt so lange wartet wie dort üblich (`uebersehen`). Ein Tipp öffnet die
 * Person. Wer in einem Bereich ohne bekannten Tag nie dran war, steht in der
 * Karte danach (`NochNieKarte`).
 */
export function UebersehenKarte({ k }: { k: Kontext }) {
  const { t } = k
  const { lange } = k.a.uebersehen
  return (
    <AwKarte titel={t.awUebersehenTitel} unter={lange.length > 0 ? `${t.awUebersehenUnter} · ${k.zahl(lange.length)}` : t.awUebersehenUnter}>
      {lange.length === 0 && <p className="aw-leer">{t.awNiemandUebersehen}</p>}
      <KurzListe
        liste={lange}
        k={k}
        zeile={(z) => (
          <AwZeile
            key={z.pid}
            name={k.name(z.pid)}
            unter={
              z.zuletzt === null && z.seit !== null
                ? fill(t.awNieSeitBereich, { bereich: k.bereich(z.bereich), datum: k.datum(z.seit) })
                : fill(t.awUeblicherAbstand, { bereich: k.bereich(z.bereich), dauer: k.dauer(Math.max(1, gerundet(z.ueblich))) })
            }
            wert={k.dauer(z.wartend)}
            onTipp={() => k.personOeffnen(z.pid)}
          />
        )}
      />
      <p className="klein-text aw-fuss">{t.awUebersehenFuss}</p>
    </AwKarte>
  )
}

/**
 * **Noch nie dran** (T226) — wer einen Bereich ohne bekannten Tag hat und im
 * Jahr nie dran war: neu dort, oder stimmt der Bereich nicht mehr? Ohne solche
 * steht die Karte nicht da.
 */
export function NochNieKarte({ k }: { k: Kontext }) {
  const { t } = k
  const { nieDran } = k.a.uebersehen
  if (nieDran.length === 0) return null
  return (
    <AwKarte titel={t.awNochNieTitel} unter={`${t.awNochNieFrage} · ${k.zahl(nieDran.length)}`}>
      <KurzListe
        liste={nieDran}
        zeigen={3}
        k={k}
        zeile={(z) => (
          <AwZeile
            key={z.pid}
            name={k.name(z.pid)}
            unter={fill(t.awImJahrNie, { bereiche: k.liste(z.bereiche.map(k.bereich)) })}
            onTipp={() => k.personOeffnen(z.pid)}
          />
        )}
      />
    </AwKarte>
  )
}

/**
 * **Schulungsaufgaben im Blick** (T226) — eine Karte je Liste (`SCHUL_LISTEN`):
 * wer am längsten keinen Teil hatte, mit der letzten Lektion und dem Partner.
 * Eine Lektion zum zweiten Mal im Jahr steht als Marke dabei.
 */
export function SchulungKarte({ k, liste, zeilen }: { k: Kontext; liste: SchulListe; zeilen: readonly SchuelerZeile[] }) {
  const { t } = k
  // „Mit dem Bereich" zählt nur, wer ihn hat — in der Liste steht auch, wer ohne ihn einen Teil hatte.
  const mitBereich = zeilen.filter((z) => z.hat)
  const mitTeil = mitBereich.filter((z) => z.teile > 0)
  const wert = (z: SchuelerZeile): string => {
    if (z.geplant !== null) return fill(t.awGeplant, { datum: k.datum(z.geplant) })
    return z.zuletzt ? k.dauer(z.wartend) : t.awNochKeinen
  }
  const unter = (z: SchuelerZeile): string => {
    const teil = z.zuletzt
    if (!teil) return z.seit !== null ? fill(t.awNeuSeit, { datum: k.datum(z.seit) }) : t.awNochKeinTeil
    const partner = teil.partner && (teil.partner.pid ? k.name(teil.partner.pid) : teil.partner.name)
    return [
      teil.punkt ? fill(t.awZuletztPunkt, { punkt: k.tp(teil.punkt) }) : fill(t.awZuletztTag, { datum: k.datum(teil.start) }),
      partner && fill(t.awMitName, { name: partner }),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  const marken = (z: SchuelerZeile): AwMarke[] => (z.zuletzt?.doppelt ? [{ text: fill(t.awLektionZweiterMal, { punkt: k.tp(z.zuletzt.punkt) }) }] : [])
  return (
    <AwKarte titel={k.bereich(liste)} unter={`${t.awAmLaengstenOhneTeil} · ${fill(t.awMitBereichN, { n: k.zahl(mitBereich.length) })}`}>
      {zeilen.length === 0 && <p className="aw-leer">{t.awKeineSchueler}</p>}
      <KurzListe
        liste={zeilen}
        k={k}
        zeile={(z) => <AwZeile key={z.pid} name={k.name(z.pid)} unter={unter(z)} wert={wert(z)} marken={marken(z)} onTipp={() => k.personOeffnen(z.pid)} />}
      />
      {mitTeil.length > 0 && (
        <p className="klein-text aw-fuss">
          {fill(t.awSchulungFuss, { n: k.zahl(mitTeil.length), m: k.zahl(mitBereich.length), d: k.zahl(median(mitTeil.map((z) => z.teile)) ?? 0) })}
        </p>
      )}
    </AwKarte>
  )
}

/**
 * **Zusagen im Blick** (T226; im Entwurf „Wer braucht einen Anruf?") — wer eine
 * Zuteilung der nächsten sieben Tage noch nicht bestätigt hat, wer im Jahr oft
 * abgesagt hat (`zusagenImBlick`). Darunter der Weg zu den Zusagen der Woche.
 */
export function ZusagenKarte({ k, zeilen, zuDenZusagen }: { k: Kontext; zeilen: readonly ZusageImBlick[]; zuDenZusagen?: () => void }) {
  const { t } = k
  const i18n = useT()
  return (
    <AwKarte titel={t.awZusagenTitel} unter={t.awZusagenUnter}>
      {zeilen.length === 0 && <p className="aw-leer">{t.awZusagenAllesGut}</p>}
      <KurzListe
        liste={zeilen}
        k={k}
        zeile={(z) => {
          const erste = z.offen[0]
          const marken: AwMarke[] = []
          if (z.offen.length > 0) marken.push({ text: t.awNochNichtBestaetigt, problem: true })
          if (z.absagen > 0) marken.push({ text: fill(t.awAbsagenImJahr, { n: k.zahl(z.absagen) }), problem: true })
          return (
            <AwZeile
              key={z.pid}
              name={k.name(z.pid)}
              unter={erste && `${aufgabenLabel(erste.platz.aufgabe(), i18n)} · ${k.tag(erste.tag)}`}
              marken={marken}
              onTipp={() => k.personOeffnen(z.pid)}
            />
          )
        }}
      />
      {zuDenZusagen && (
        <button type="button" className="knopf-pille aw-mehr" onClick={zuDenZusagen}>
          {t.awZuDenZusagen}
        </button>
      )}
    </AwKarte>
  )
}
