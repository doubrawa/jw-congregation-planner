import { useEffect, useRef, useState } from 'react'
import { useApp } from '../app/context'
import { eigenePerson } from '../app/eigene-person'
import { GesperrterKnopf } from '../bausteine/GesperrterKnopf'
import { Sheet } from '../components/Sheet'
import { displayName } from '../data/helpers'
import { fill, useT } from '../i18n/useT'
import { performLogout } from '../lib/abmelden'
import { codeEinloesen, codePruefen } from '../lib/anmelden'
import { anmeldeAdresse, anmeldeCodeVerbraucht } from './anmelde-adresse'
import { anmeldeFehlerText } from './anmelde-fehler'

/** Was über den Code bekannt ist: wem er gehört, oder dass es nicht zu erfahren ist. */
type Lage = { art: 'frage'; name: string; versammlung: string } | { art: 'netz' }

/**
 * **Ein Zettel-Code, während schon jemand angemeldet ist** (`#code=…`, mit der
 * Kamera gescannt — etwa auf einem gemeinsamen Gerät). Die App fragt, statt
 * still beim bisherigen Konto zu bleiben: als die Person des Zettels anmelden
 * oder angemeldet bleiben. Der eigene Zettel fragt nichts.
 *
 * Gefragt wird nur, wenn beim Start schon jemand angemeldet ist. Sonst gehört
 * der Code der Anmeldeseite (`LoginScreen`).
 *
 * Beim Wechsel wird der Code erst eingelöst: Scheitert das, bleibt das bisherige
 * Konto angemeldet. Danach meldet es sich ordentlich ab (`performLogout`:
 * Wartendes geschrieben, Push-Abo gelöst, Offline-Aufnahme weg), und erst dann
 * gilt die neue Sitzung.
 */
export function ZettelFrage() {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const [code, setCode] = useState<string | null>(null)
  const [lage, setLage] = useState<Lage | null>(null)
  const [versuch, setVersuch] = useState(0)
  const [laeuft, setLaeuft] = useState(false)
  /** Ob die Adresse schon angesehen wurde — einmal je Seite. */
  const angesehen = useRef(false)

  useEffect(() => {
    if (state.sitzungPruefen || angesehen.current) return
    angesehen.current = true
    const vorhanden = anmeldeAdresse().code
    if (!vorhanden || state.screen === 'login') return
    // Die Anmeldeseite soll ihn später nicht noch einmal vorfinden.
    anmeldeCodeVerbraucht()
    setCode(vorhanden)
  }, [state.sitzungPruefen, state.screen])

  useEffect(() => {
    if (!code) return
    let vorbei = false
    const pruefen = async () => {
      setLage(null)
      if (navigator.onLine === false) {
        setLage({ art: 'netz' })
        return
      }
      const r = await codePruefen(code)
      if (vorbei) return
      if (!r.ok && (r.fehler === 'netz' || r.fehler === 'fehler')) setLage({ art: 'netz' })
      else if (!r.ok) {
        dispatch({ type: 'showToast', text: anmeldeFehlerText(r.fehler, t, 'code') })
        setCode(null)
      } else if (r.selbst) setCode(null)
      else setLage({ art: 'frage', name: r.name, versammlung: r.versammlung })
    }
    void pruefen()
    return () => {
      vorbei = true
    }
    // Die Sprache wechselt die Frage nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, versuch])

  const wechseln = async () => {
    if (!code || laeuft) return
    setLaeuft(true)
    const r = await codeEinloesen(code)
    if (!r.ok) {
      setLaeuft(false)
      dispatch({ type: 'showToast', text: anmeldeFehlerText(r.fehler, t, 'code') })
      if (r.fehler === 'ungueltig' || r.fehler === 'abgelaufen') setCode(null)
      return
    }
    await performLogout(dispatch)
    const fehler = await r.uebernehmen()
    setLaeuft(false)
    setCode(null)
    if (fehler) dispatch({ type: 'showToast', text: anmeldeFehlerText(fehler, t, 'code') })
    else dispatch({ type: 'login', welcome: true })
  }

  // Ohne laufenden Wechsel gehört die Frage der angemeldeten Sitzung.
  if (!code || !lage || (state.screen === 'login' && !laeuft)) return null

  const ich = eigenePerson(state)
  const schliessen = () => {
    if (!laeuft) setCode(null)
  }

  if (lage.art === 'netz') {
    return (
      <Sheet label={t.mitCodeAnmelden} title={t.mitCodeAnmelden} onClose={schliessen}>
        <p className="klein-text">{t.zettelKeinNetz}</p>
        <div className="sheet-fuss">
          <button type="button" className="knopf-haupt" onClick={() => setVersuch((v) => v + 1)}>
            {t.stErneut}
          </button>
        </div>
      </Sheet>
    )
  }

  const titel = fill(t.zettelGehoert, { name: lage.name })
  return (
    <Sheet
      label={titel}
      title={titel}
      sub={lage.versammlung ? fill(t.congLabel, { name: lage.versammlung }) : undefined}
      schliessen={false}
      onClose={schliessen}
    >
      <div className="sheet-fuss">
        <GesperrterKnopf className="knopf-haupt" gesperrt={laeuft} onTipp={() => void wechseln()}>
          {fill(t.zettelAnmelden, { name: lage.name })}
        </GesperrterKnopf>
        <GesperrterKnopf className="knopf-umriss" gesperrt={laeuft} onTipp={schliessen}>
          {ich ? fill(t.zettelBleiben, { name: displayName(ich) }) : t.zettelBleibenOhneName}
        </GesperrterKnopf>
      </div>
    </Sheet>
  )
}
