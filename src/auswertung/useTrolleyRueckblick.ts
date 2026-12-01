import { useEffect, useState } from 'react'
import { useApp } from '../app/context'
import { montagVon, tagNach } from '../data/meeting-dates'
import { trolleyRueckblick, type TrolleyRueckblick } from '../data/trolleys'
import type { TrolleyTermin } from '../data/types'
import { trolleyTermineLaden } from '../lib/daten/laden'

/**
 * So viele Wochen vor der laufenden blickt die Karte der Trolleys zurück — die
 * Datenbank hält die Termine acht Wochen, vier liegen sicher darin.
 */
export const TROLLEY_WOCHEN = 4

/** Was die Karte zeigt: die Zahlen — oder dass sie noch laden oder nicht kamen. */
export type TrolleyStand = TrolleyRueckblick | 'laedt' | 'fehler'

/**
 * **Die Trolleys der letzten Wochen** (T226): Die App kennt nur die Termine ab
 * dieser Woche; die vergangenen holt die Auswertung beim Öffnen nach
 * (`trolleyTermineLaden`). Ohne Datenbank (Entwicklerseite) zählen die
 * Termine, die die App schon hat; ohne Trolleys lädt sie nichts — die Karte
 * steht dann nicht da.
 */
export function useTrolleyRueckblick(heute: string): TrolleyStand {
  const { state } = useApp()
  const bis = montagVon(heute)
  const von = tagNach(bis, -7 * TROLLEY_WOCHEN)
  // Was geladen ist, gilt für diese Woche — und nur, solange sich nicht ändert,
  // ob es Trolleys gibt: Ohne sie lädt die Karte nichts.
  const [geladen, setGeladen] = useState<{ von: string; ohne: boolean; termine: readonly TrolleyTermin[] | null | 'fehler' } | null>(null)
  const congregationId = state.congregationId
  const ohneTrolleys = state.trolleys.length === 0
  useEffect(() => {
    let aktiv = true
    const laden = congregationId === null || ohneTrolleys ? Promise.resolve(null) : trolleyTermineLaden(congregationId, von, bis)
    laden.then(
      (termine) => aktiv && setGeladen({ von, ohne: ohneTrolleys, termine }),
      (fehler: unknown) => {
        console.error(fehler)
        if (aktiv) setGeladen({ von, ohne: ohneTrolleys, termine: 'fehler' })
      },
    )
    return () => {
      aktiv = false
    }
  }, [congregationId, ohneTrolleys, von, bis])
  if (geladen === null || geladen.von !== von || geladen.ohne !== ohneTrolleys) return 'laedt'
  if (geladen.termine === 'fehler') return 'fehler'
  return trolleyRueckblick(geladen.termine ?? state.trolleyTermine, state.trolleys, von, bis)
}
