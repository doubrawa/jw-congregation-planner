import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'
import { useApp } from '../app/context'
import { BlattFeld } from '../bausteine/BlattFeld'
import { Switch } from '../components/Switch'
import { HAEUFIGKEITEN, treffpunktHaeufigkeit } from '../components/treffpunkt-beschriftung'
import { useT } from '../i18n/useT'
import { WochentagWahl, ZeitWahl } from './ZeitWahl'

/*
 * **Die Felder eines Treffpunkts in einem Blatt** (T121, Phase 5e) — für einen
 * Treffpunkt dieser Woche und für eine Regel des Grundplans dieselben, je Feld
 * mit seiner Marke darüber. Die Blätter setzen sie zusammen; ob eine Änderung
 * gleich gilt oder erst mit „Hinzufügen", entscheiden sie selbst.
 */

/** Für wen der Treffpunkt gilt: die Versammlung oder eine ihrer Gruppen. */
export function GruppeFeld({ value, onChange }: { value: string | null; onChange: (grp: string | null) => void }) {
  const { state } = useApp()
  const { t, tu } = useT()
  return (
    <BlattFeld marke={t.gbGruppe}>
      {/* Das Auswahlfeld kennt nur Zeichenketten; „keine Gruppe" ist dort der
          leere Wert und in den Daten `null` (wie `Person.grp`). */}
      <select className="feld-wahl" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{t.fsVers}</option>
        {state.groups.map((g) => (
          <option key={g.id} value={g.id}>
            {tu(g.name)}
          </option>
        ))}
      </select>
    </BlattFeld>
  )
}

export function WochentagFeld({ value, onChange }: { value: number; onChange: (wd: number) => void }) {
  const { t } = useT()
  return (
    <BlattFeld marke={t.a11yWeekday}>
      <WochentagWahl className="feld-wahl" value={value} label={t.a11yWeekday} onChange={onChange} />
    </BlattFeld>
  )
}

/** Jede Woche oder der n-te Wochentag im Monat (`FsRule.monthly`). */
export function HaeufigkeitFeld({ value, onChange }: { value: number; onChange: (monthly: number) => void }) {
  const { t } = useT()
  return (
    <BlattFeld marke={t.haeufigkeitLbl}>
      <select className="feld-wahl" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {HAEUFIGKEITEN.map((monthly) => (
          <option key={monthly} value={monthly}>
            {treffpunktHaeufigkeit(monthly, t)}
          </option>
        ))}
      </select>
    </BlattFeld>
  )
}

export function UhrzeitFeld({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const { t } = useT()
  return (
    <BlattFeld marke={t.a11yTime}>
      <ZeitWahl className="feld-wahl" value={value} label={t.a11yTime} onChange={onChange} />
    </BlattFeld>
  )
}

/**
 * **Ein Ort, der erst beim Verlassen des Felds gilt.** Jede Änderung eines Orts
 * stellt die Wochen auf ihn um und lässt die Zusagen der Leiter verfallen — ein
 * Zwischenstand beim Tippen (ein Zeichen zu viel, gleich wieder gelöscht) darf
 * das nicht.
 *
 * Übernommen wird beim Verlassen und mit Enter; ein Blatt verlässt das Feld
 * selbst, bevor es schließt (`Sheet`). Verschwindet das Feld, während noch darin
 * getippt wird (Wischen zur nächsten Woche, Zurück-Taste im Plan), oder geht die
 * App in den Hintergrund, geht das Getippte ebenfalls hinaus.
 */
export function OrtEingabe({
  value,
  onUebernehmen,
  ...feld
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur' | 'onKeyDown'> & {
  value: string
  onUebernehmen: (place: string) => void
}) {
  const [entwurf, setEntwurf] = useState<string | null>(null)
  /** Was noch nicht übernommen ist — auch dann greifbar, wenn das Feld verschwindet. */
  const offen = useRef<string | null>(null)
  const uebernehmen = () => {
    const getippt = offen.current
    offen.current = null
    setEntwurf(null)
    if (getippt !== null && getippt !== value) onUebernehmen(getippt)
  }
  const letztes = useRef(uebernehmen)
  letztes.current = uebernehmen

  useEffect(() => {
    const beimVerlassen = () => {
      if (document.visibilityState === 'hidden') letztes.current()
    }
    // In der Abfangphase: vor dem Store, der dann das Gebündelte hinausschickt.
    document.addEventListener('visibilitychange', beimVerlassen, true)
    return () => {
      document.removeEventListener('visibilitychange', beimVerlassen, true)
      letztes.current()
    }
  }, [])

  return (
    <input
      {...feld}
      type="text"
      dir="auto"
      value={entwurf ?? value}
      onChange={(e) => {
        offen.current = e.target.value
        setEntwurf(e.target.value)
      }}
      onBlur={uebernehmen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
    />
  )
}

/**
 * Der Ort im Blatt. `erstBeimVerlassen` für ein Blatt, in dem jede Änderung
 * gleich gilt (`OrtEingabe`); beim Anlegen zählt erst „Hinzufügen".
 */
export function OrtFeld({
  value,
  placeholder,
  erstBeimVerlassen = false,
  onChange,
}: {
  value: string
  placeholder: string
  erstBeimVerlassen?: boolean
  onChange: (place: string) => void
}) {
  const { t } = useT()
  return (
    <BlattFeld marke={t.ortLbl}>
      {erstBeimVerlassen ? (
        <OrtEingabe className="feld" value={value} placeholder={placeholder} onUebernehmen={onChange} />
      ) : (
        <input
          className="feld"
          type="text"
          dir="auto"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </BlattFeld>
  )
}

/**
 * „Außer bei Versammlungstreffpunkt" — nur bei Gruppen: Trifft sich die
 * Versammlung am selben Tag, entfällt der Treffpunkt der Gruppe
 * (`FsRule.skipCong`). An der Versammlung selbst wäre es die Ausnahme von sich
 * selbst.
 */
export function AusserVersammlungFeld({ value, onChange }: { value: boolean; onChange: (skipCong: boolean) => void }) {
  const { t } = useT()
  return (
    <div className="schalter-zeile">
      <span className="schalter-text">{t.fsSkipCong}</span>
      <Switch on={value} label={t.fsSkipCong} onToggle={() => onChange(!value)} />
    </div>
  )
}
