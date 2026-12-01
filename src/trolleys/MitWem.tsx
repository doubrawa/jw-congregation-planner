import { useApp } from '../app/context'
import { SatzMitNamen } from '../bausteine/Name'
import type { TrolleyTermin } from '../data/types'
import { useT } from '../i18n/useT'
import { andererIm, nameVon } from './trolley-anzeige'

/**
 * „mit Jonas Berger" — der Name in der Namensfarbe (T225) — oder „Partner
 * gesucht", wo man allein steht. Unter „Meine Aufgaben" und in den eigenen
 * Trolley-Terminen.
 */
export function MitWem({ termin, ich }: { termin: Pick<TrolleyTermin, 'pid' | 'partner'>; ich: string | undefined }) {
  const { state } = useApp()
  const { t } = useT()
  const anderer = andererIm(termin, ich)
  return anderer ? <SatzMitNamen vorlage={t.trolleyMit} werte={{ name: nameVon(state.persons, anderer) }} /> : t.trolleyPartnerGesucht
}
