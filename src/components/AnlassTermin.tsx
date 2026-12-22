import { useApp } from '../app/context'
import { fromIso } from '../data/meeting-dates'
import type { KommenderAnlass } from '../data/vorgemerkte-anlaesse'
import { ziffernDerSprache } from '../i18n/anzeige-ziffern'
import { gebundenesDatum, tageSpanne, wochenSpanne } from './datum-anzeige'

/**
 * **Wann und wo ein Anlass ist** — „16.–18. Oktober · Messehalle Nordheim",
 * „Montag, 22. März · 19:45", beim Kreisaufseher und ohne eingetragenen Tag die
 * Woche. Der Ort sind die Worte des Planers und richtet sich nach seiner
 * eigenen Schrift.
 */
export function AnlassTermin({ termin: { woche, anlass } }: { termin: KommenderAnlass }) {
  const { state } = useApp()
  const { von, zeit, ort } = anlass
  const bis = anlass.bis ?? von
  const tage = !von || !bis || anlass.art === 'co'
    ? wochenSpanne(woche, state.lang)
    : von === bis
      ? gebundenesDatum(fromIso(von), state.lang, 'tag')
      : tageSpanne(von, bis, state.lang, 'tagMonat')
  return (
    <>
      {[tage, zeit && ziffernDerSprache(zeit, state.lang)].filter(Boolean).join(' · ')}
      {ort && (
        <>
          {' · '}
          <bdi>{ort}</bdi>
        </>
      )}
    </>
  )
}
