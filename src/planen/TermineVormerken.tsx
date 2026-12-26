import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { vonHier } from '../app/bereich'
import { useApp } from '../app/context'
import { useKalendertag } from '../app/useKalendertag'
import { Zeichen } from '../bausteine/Zeichen'
import { AnlassTermin } from '../components/AnlassTermin'
import { anlassName } from '../components/anlass-name'
import { DatePicker } from '../components/DatePicker'
import { wochenSpanne } from '../components/datum-anzeige'
import { EntfernenKnopf } from '../components/EntfernenKnopf'
import { Sheet } from '../components/Sheet'
import { anlassOhneLeere, ORT_HOECHSTENS } from '../data/anlass'
import { MAHL_TERMINE } from '../data/gedaechtnismahl'
import { fromIso, montagVon, tageZwischen, tagNach } from '../data/meeting-dates'
import type { Anlass, AnlassArt } from '../data/types'
import { kommendeAnlaesse, type KommenderAnlass } from '../data/vorgemerkte-anlaesse'
import { LOCALES } from '../i18n/langs'
import { useT } from '../i18n/useT'
import { FreitextFeld } from './FreitextFeld'
import './planen.css'

/** Was sich vormerken lässt, in der Reihenfolge von „Woche einrichten". */
const ARTEN: readonly AnlassArt[] = ['co', 'kongress', 'mem']

/**
 * **Termine vormerken** (T242) — als Karte bei den Wochen unter „Holen": der
 * Besuch des Kreisaufsehers, der Kongress und das Gedächtnismahl, sobald sie
 * feststehen, auch wenn ihre Woche noch nicht geholt ist. Die Karte nennt, was
 * vorgemerkt ist; das Blatt dahinter trägt ein und nimmt zurück.
 */
export function TermineKarte() {
  const { state } = useApp()
  const { t } = useT()
  const heute = useKalendertag()
  const [offen, setOffen] = useState(false)
  // Offline weist der Reducer das Eintragen ab; dann steht die Karte gar nicht
  // erst da, wie die des Vortragsplans. Die Termine selbst nennt der Start.
  if (state.staleAt) return null
  const vorgemerkt = kommendeAnlaesse(state.weeks, state.vorgemerkteAnlaesse, heute).filter((k) => k.id !== undefined)
  return (
    <div className="vp-karte">
      <span className="vp-karte-text">
        <h3 className="vp-karte-titel">{t.vormerkenTitel}</h3>
        {vorgemerkt.length === 0 ? (
          <span className="klein-text">{t.vormerkenText}</span>
        ) : (
          vorgemerkt.map((k) => (
            <span key={k.woche} className="klein-text">
              {anlassName(k.anlass.art, t)} · <AnlassTermin termin={k} />
            </span>
          ))
        )}
      </span>
      <button type="button" className="knopf-pille" onClick={() => setOffen(true)}>
        {t.vormerkenBtn}
      </button>
      {/* An `body`, wie die übrigen Blätter: Die Karte steht am Desktop in der klebenden Wochenspalte. */}
      {offen && createPortal(<TermineBlatt onClose={() => setOffen(false)} />, document.body)}
    </div>
  )
}

/**
 * Das Blatt: was ansteht, und darunter, was sich vormerken lässt. Die Felder
 * eines neuen Termins treten an die Stelle der Liste — unter ihr lägen sie am
 * Handy unter dem Rand. Ein Termin in einer Woche, die schon geholt ist, steht
 * mit in der Liste; ein Tipp führt in ihre Einrichtung, denn dort gehört er hin.
 */
function TermineBlatt({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const heute = useKalendertag()
  const [art, setArt] = useState<AnlassArt | null>(null)
  const inhalt = useRef<HTMLDivElement>(null)
  const geoeffnet = useRef<AnlassArt | null>(null)
  // Liste und Formular wechseln sich ab, und mit dem getippten Knopf verschwände
  // der Fokus: Er geht mit ins Formular und danach zu diesem Knopf zurück.
  useEffect(() => {
    if (art) geoeffnet.current = art
    if (!geoeffnet.current) return
    const ziel = art ? '.termin-formular > h3' : `[data-art="${geoeffnet.current}"]`
    inhalt.current?.querySelector<HTMLElement>(ziel)?.focus({ preventScroll: true })
  }, [art])
  // Mit einer gelöschten Zeile verschwindet der fokussierte Knopf: Der Fokus
  // geht an den Eintrag, der an ihre Stelle rückt, sonst an die Überschrift —
  // nie aus dem Blatt.
  const [entfernt, setEntfernt] = useState<number | null>(null)
  useEffect(() => {
    if (entfernt === null) return
    const zeilen = inhalt.current?.querySelectorAll<HTMLElement>('.termin-karte')
    const nachbar = zeilen?.[Math.min(entfernt, zeilen.length - 1)]?.querySelector('button')
    const ziel = nachbar ?? inhalt.current?.closest('.sheet')?.querySelector<HTMLElement>('.sheet-title')
    if (ziel) {
      if (ziel !== nachbar) ziel.tabIndex = -1
      ziel.focus({ preventScroll: true })
    }
    setEntfernt(null)
  }, [entfernt])
  const kommende = kommendeAnlaesse(state.weeks, state.vorgemerkteAnlaesse, heute)
  const zurWoche = (k: KommenderAnlass): void => {
    const wi = state.weeks.findIndex((w) => w.start === k.woche)
    onClose()
    dispatch({ type: 'navigate', screen: 'planen', woche: { wi, tab: 'edit' }, ...vonHier(state) })
  }
  return (
    <Sheet label={t.vormerkenTitel} title={t.vormerkenTitel} sub={t.vormerkenBlattText} onClose={onClose}>
      <div ref={inhalt} className="sheet-inhalt">
        {art ? (
          <TerminFormular art={art} heute={heute} onFertig={() => setArt(null)} />
        ) : (
          <>
            {kommende.map((k, i) => (
              <div key={k.woche} className="termin-karte">
                {k.id === undefined ? (
                  <button type="button" className="termin-weg" onClick={() => zurWoche(k)}>
                    <TerminText k={k} />
                    <Zeichen name="weiter" />
                  </button>
                ) : (
                  <>
                    <TerminText k={k} />
                    <EntfernenKnopf
                      className="rund-knopf rund-knopf--feld"
                      label={`${anlassName(k.anlass.art, t)}: ${t.a11yRemove}`}
                      onEntfernen={() => {
                        if (!k.id) return
                        setEntfernt(i)
                        dispatch({ type: 'anlassVormerkungWeg', id: k.id })
                      }}
                    />
                  </>
                )}
              </div>
            ))}
            <div className="plus-pillen">
              {ARTEN.map((a) => (
                <button key={a} type="button" className="knopf-pille" data-art={a} onClick={() => setArt(a)}>
                  <Zeichen name="plus" />
                  {anlassName(a, t)}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}

function TerminText({ k }: { k: KommenderAnlass }) {
  const { t } = useT()
  return (
    <span className="termin-karte-text">
      <span className="termin-karte-name">{anlassName(k.anlass.art, t)}</span>
      <span className="klein-text">
        <AnlassTermin termin={k} />
      </span>
    </span>
  )
}

/**
 * Ein neuer Termin: beim Kreisaufseher ein Tag seiner Woche, beim Kongress Von
 * und Bis, beim Gedächtnismahl Tag und Uhrzeit — dazu, wo es ist. Den Tag des
 * nächsten Gedächtnismahls nennt jw.org; er steht schon da.
 */
function TerminFormular({ art, heute, onFertig }: { art: AnlassArt; heute: string; onFertig: () => void }) {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const [von, setVon] = useState(() => (art === 'mem' ? (MAHL_TERMINE.find((tag) => tag >= heute) ?? '') : ''))
  const [bis, setBis] = useState('')
  const [zeit, setZeit] = useState('')
  const [ort, setOrt] = useState('')
  const dp = {
    locale: LOCALES[state.lang],
    placeholder: t.datumPh,
    prevLabel: t.a11yPrevMonth,
    nextLabel: t.a11yNextMonth,
  }
  // Mit „Von" wandert „Bis": Der Kongress behält seine Dauer. Ein „Bis", zu
  // dem es noch kein „Von" gab, fällt weg, wenn es davor läge.
  const vonWaehlen = (neu: string): void => {
    if (von && bis) setBis(tagNach(neu, tageZwischen(fromIso(von), fromIso(bis))))
    else if (bis < neu) setBis('')
    setVon(neu)
  }
  const eintragen = (e: FormEvent): void => {
    e.preventDefault()
    if (!von) return
    const anlass: Anlass = art === 'co' ? { art } : anlassOhneLeere({ art, von, bis, zeit, ort })
    dispatch({ type: 'anlassVormerken', woche: montagVon(von), anlass })
    onFertig()
  }
  const vonName = art === 'kongress' ? t.von : t.s89Datum
  return (
    <form className="termin-formular" onSubmit={eintragen}>
      <h3 className="feld-marke" tabIndex={-1}>
        {anlassName(art, t)}
      </h3>
      <div className="sonder-row sonder-row--termin">
        <div className="sonder-feld">
          <span className="sonder-label">{vonName}</span>
          <DatePicker value={von} onChange={vonWaehlen} min={heute} {...dp} ariaLabel={vonName} />
        </div>
        {art === 'kongress' && (
          <div className="sonder-feld">
            <span className="sonder-label">{t.bis}</span>
            <DatePicker value={bis || von} onChange={setBis} min={von || heute} {...dp} ariaLabel={t.bis} />
          </div>
        )}
        {art === 'mem' && (
          <label className="sonder-feld">
            <span className="sonder-label">{t.a11yTime}</span>
            <input type="time" className="sonder-time" value={zeit} onChange={(e) => setZeit(e.target.value)} />
          </label>
        )}
      </div>
      {/* Sein Besuch gilt der ganzen Woche — gewählt wird ein Tag, gemeint ist sie. */}
      {art === 'co' && von && <p className="klein-text">{wochenSpanne(montagVon(von), state.lang)}</p>}
      {art !== 'co' && <FreitextFeld marke={t.ortLbl} wert={ort} hoechstens={ORT_HOECHSTENS} onText={setOrt} />}
      <div className="knopf-reihe">
        <button type="submit" className="knopf-haupt" disabled={!von}>
          {t.vormerkenBtn}
        </button>
        <button type="button" className="knopf-leise" onClick={onFertig}>
          {t.abbrechen}
        </button>
      </div>
    </form>
  )
}
