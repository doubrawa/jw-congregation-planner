import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../app/context'
import { ANLASS_TEXTE, anlassName } from '../components/anlass-name'
import { GesperrterKnopf } from '../bausteine/GesperrterKnopf'
import { Spur, type SpurSchritt } from '../bausteine/Spur'
import { Sheet } from '../components/Sheet'
import { isSong } from '../data/helpers'
import type { Meeting, SectionColor } from '../data/types'
import { langLabel, sprachenListe, useLangNames } from '../i18n/langnames'
import { fill, programmSpanne, useProgWeeks, useT } from '../i18n/useT'
import { HeftBefunde } from './HeftBefunde'
import { type Geholt, useWochenImport } from './useWochenImport'

/** Was beim Holen gerade ist: nichts, der Abruf läuft, oder die Woche liegt zum Prüfen da. */
type Holen = { art: 'zu' } | { art: 'holt' } | { art: 'geholt'; geholt: Geholt }

/**
 * **„Holen"** (T121, Entwürfe `GWochen`, `GDesktopPlanen`, `GImport`): holt die
 * nächste Woche von jw.org und legt sie im Blatt zum Prüfen vor — übernommen
 * wird erst dort. Derselbe Knopf steht bei den Wochen, in der Spalte am
 * Desktop und auf dem Start, wenn die Programme knapp werden.
 *
 * Wird das Blatt geschlossen, während der Abruf läuft, verfällt sein Ergebnis:
 * Die Nummer des Laufs sagt, ob noch jemand darauf wartet.
 */
export function HolenKnopf({ className }: { className: string }) {
  const { state } = useApp()
  const { t } = useT()
  const { holenMoeglich, holen, uebernehmen } = useWochenImport()
  const [stand, setStand] = useState<Holen>({ art: 'zu' })
  const lauf = useRef(0)

  const starten = (): void => {
    if (!holenMoeglich()) return
    const nr = ++lauf.current
    setStand({ art: 'holt' })
    void holen().then((geholt) => {
      if (lauf.current === nr) setStand(geholt ? { art: 'geholt', geholt } : { art: 'zu' })
    })
  }
  const schliessen = (): void => {
    lauf.current++
    setStand({ art: 'zu' })
  }
  const geholt = stand.art === 'geholt' ? stand.geholt : null
  const uebernehmenMit = (zuteilen: boolean) =>
    geholt
      ? () => {
          schliessen()
          uebernehmen(geholt, zuteilen)
        }
      : null

  return (
    <>
      {/* Gesperrt, ohne den Fokus abzugeben: Der Knopf sperrt sich mit dem
          eigenen Tipp, und wer das Blatt während des Abrufs schließt, kommt
          wieder bei ihm an — mit `disabled` landete der Fokus auf der Seite. */}
      <GesperrterKnopf className={className} gesperrt={state.importing} onTipp={starten}>
        {t.holen}
      </GesperrterKnopf>
      {/* An `body`, wie die übrigen Blätter: Der Knopf steht am Desktop in der
          klebenden Wochenspalte, und deren Ebene liegt unter dem Wochenstreifen
          (`transform`). Darin gerendert, lag das Blatt unter dem Plan
          (gemessen am 16.10.2026, 1440 px). */}
      {stand.art !== 'zu' &&
        createPortal(
          <ProgrammHolenBlatt
            geholt={geholt}
            onZuteilen={uebernehmenMit(true)}
            onUebernehmen={uebernehmenMit(false)}
            onClose={schliessen}
          />,
          document.body,
        )}
    </>
  )
}

/** Ein Abschnitt der Woche, wie das Blatt ihn zeigt: Name, Farbe, wie viele Punkte. */
interface AbschnittZahl {
  label: string
  farbe: SectionColor
  punkte: number
}

/** Die Abschnitte mit nummerierten Programmpunkten — wie sie das Arbeitsheft zählt. */
function abschnitteMitPunkten(meeting: Meeting): AbschnittZahl[] {
  return meeting.sections.flatMap((s) => {
    const punkte = s.items.filter((item) => !isSong(item) && item.num != null).length
    return punkte > 0 ? [{ label: s.label, farbe: s.farbe, punkte }] : []
  })
}

/**
 * **Das Blatt „Programm holen"** (Entwurf `GImport`): die Spur Holen, Prüfen,
 * Zuteilen; darunter, was kam — was der Parser darin nicht kannte, die Woche,
 * ihr Anlass, ihre Abschnitte mit der Zahl der Punkte, die Sprachen, die sie
 * mitbringt und die ihr fehlen —, und die Wahl:
 * übernehmen und gleich zuteilen, nur übernehmen oder abbrechen. Solange der
 * Abruf läuft, sind beide Übernehmen gesperrt.
 */
function ProgrammHolenBlatt({
  geholt,
  onZuteilen,
  onUebernehmen,
  onClose,
}: {
  geholt: Geholt | null
  onZuteilen: (() => void) | null
  onUebernehmen: (() => void) | null
  onClose: () => void
}) {
  const { state } = useApp()
  const { t } = useT()
  const progWeek = useProgWeeks()
  useLangNames(state.lang)
  const p = geholt ? progWeek(geholt.week) : null
  const befunde = geholt?.befunde ?? []
  const abschnitte = p ? abschnitteMitPunkten(p.week.mid) : []
  // Der Anlass, den die Woche beim Übernehmen hat: ihr eigener, sonst der vorgemerkte (`anlassInNeueWoche`).
  const anlass = geholt
    ? (geholt.week.anlass?.art ?? state.vorgemerkteAnlaesse.find((v) => v.woche === geholt.week.start)?.art)
    : undefined
  const punkte = abschnitte.reduce((n, a) => n + a.punkte, 0)
  // Nur nennen, was die geholte Woche wirklich mitbringt (`Week.alt`).
  const hauptsprache = geholt?.week.lang ?? state.congLang
  const weitere = [...new Set(state.progLangs)].filter((c) => c !== hauptsprache)
  const dabei = weitere.filter((c) => geholt?.week.alt?.[c])
  const fehlen = weitere.filter((c) => !geholt?.week.alt?.[c])
  const spur: SpurSchritt[] = [
    { name: t.spurHolen, lage: p ? 'voll' : 'jetzt' },
    { name: t.spurPruefen, lage: p ? 'jetzt' : 'leer' },
    { name: t.spurZuteilen, lage: 'leer' },
  ]

  return (
    <Sheet label={t.programmHolen} title={t.programmHolen} sub={t.programmHolenText} onClose={onClose}>
      <div className="sheet-inhalt holen">
        <Spur schritte={spur} label={t.programmHolen} />
        {p ? (
          <>
            {/* Die Stellen so, wie die Liste darunter sie zeigt — aus derselben Fassung. */}
            {befunde.length > 0 && (
              <HeftBefunde befunde={befunde} week={p.week} tpw={p.tpw} sprache={p.sprache} text={t.heftBefundeText} ebene="h3" alarm />
            )}
            <div className="holen-woche">
              <div className="holen-kopf">
                <span className="holen-spanne" lang={p.sprache}>
                  {programmSpanne(p)}
                </span>
                {/* Mit Anlass kann die Woche ohne Programmpunkte sein — „0" läse sich wie ein misslungener Abruf. */}
                {(punkte > 0 || !anlass) && <span className="klein-text">{fill(t.programmpunkteN, { n: punkte })}</span>}
              </div>
              {anlass && (
                <div className="holen-sprachen">
                  <span>{anlassName(anlass, t)}</span>
                  <span className="klein-text">{t[ANLASS_TEXTE[anlass][1]]}</span>
                </div>
              )}
              {abschnitte.map((a) => (
                <div key={a.label} className="holen-abschnitt" data-farbe={a.farbe}>
                  <span className="holen-abschnitt-name" lang={p.sprache}>
                    {p.tpw(a.label)}
                  </span>
                  <span className="klein-text">{fill(t.punkteN, { n: a.punkte })}</span>
                </div>
              ))}
              <div className="holen-sprachen">
                <span>{t.programmsprachen}</span>
                <span className="klein-text">{sprachenListe(hauptsprache, dabei, state.lang)}</span>
              </div>
              {fehlen.length > 0 && (
                <p className="klein-text">
                  {fill(t.holenSprachenFehlen, { sprachen: fehlen.map((c) => langLabel(c, state.lang)).join(', ') })}
                </p>
              )}
            </div>
            <p className="klein-text holen-hinweis">{t.holenHinweis}</p>
          </>
        ) : (
          <p className="holen-laedt" role="status">
            {t.holtProgramm}
          </p>
        )}
      </div>
      <div className="auto-fuss">
        <button type="button" className="knopf-haupt" disabled={!onZuteilen} onClick={() => onZuteilen?.()}>
          {t.uebernehmenZuteilen}
        </button>
        <div className="knopf-reihe">
          <button type="button" className="knopf-leise" disabled={!onUebernehmen} onClick={() => onUebernehmen?.()}>
            {t.nurUebernehmen}
          </button>
          <button type="button" className="knopf-leise" onClick={onClose}>
            {t.abbrechen}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
