import type { ReactNode } from 'react'
import { useApp } from '../app/context'
import { gebundenesDatum } from '../components/datum-anzeige'
import { dauerAbtrennen, isSong, titelSprache } from '../data/helpers'
import { meetingDate } from '../data/meeting-dates'
import type { SlotSelection } from '../data/types'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import { versammlungsSprache } from '../i18n/langs'
import { useProgWeek, useT } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import { ortText } from '../i18n/translate'

/** Der Kopf des Zuteilen-Blatts — und die Zeile eines offenen Platzes nach „Automatisch". */
export interface Kopf {
  /** Was ein Vorleseprogramm ansagt: Punkt und Rolle. */
  label: string
  titel: ReactNode
  /** Tag und Dauer (die in der Sprache des Programms), beim Treffpunkt Zeit und Ort. */
  sub: ReactNode
  /** Der Abschnitt über dem Titel, in seiner Farbe und Sprache — nur bei Programmpunkten. */
  abschnitt?: { name: string; farbe?: string; sprache?: string }
}

/**
 * Der Kopf des Blatts: der Abschnitt, der Punkt mit seiner Nummer, der Tag und
 * die Dauer. Titel und Abschnitt in der Sprache des Programms (`useProgWeek`,
 * wie im Plan), Rolle und Raum in der des Lesers.
 */
export function useZuteilenKopf(sel: SlotSelection): Kopf {
  const { state } = useApp()
  const { t, tp, tu } = useT()
  const rawWeek = state.weeks[sel.wi]
  const { week, tpw, sprache } = useProgWeek(rawWeek)
  // Den Raum nennen — sonst sieht man beim Zuteilen nicht, ob man gerade den
  // Hauptsaal oder die Zusätzliche Klasse besetzt.
  const raum = sel.kind === 'part' && sel.aux ? t.auxKlasse : ''
  const rolle = [sel.labelRolle ? tu(sel.labelRolle) : '', raum].filter(Boolean).join(' · ')
  const mitRolle = (titel: string) => [titel, rolle].filter(Boolean).join(' · ')

  if (sel.kind === 'fs') {
    const inst = state.fsWeeks[sel.wi]?.find((i) => i.id === sel.instId)
    const label = mitRolle(tu(sel.label))
    // Der Ort ist frei und darf fehlen — dann nur die Zeit, ohne Punkt am Ende.
    return { label, titel: label, sub: inst ? [inAnzeigeZiffern(inst.time), ortText(inst.place, tu)].filter(Boolean).join(' · ') : '' }
  }

  const datum = rawWeek ? gebundenesDatum(meetingDate(rawWeek, sel.tab, state.congregation.times), state.lang, 'tag') : ''
  if (sel.kind !== 'part') {
    const label = sel.kind === 'ratgeber' ? `${t.auxKlasse} · ${t.auxRatgeber}` : mitRolle(tu(sel.label))
    return {
      label,
      titel: label,
      sub: datum,
      abschnitt: sel.kind === 'helper' ? { name: t.hilfsdienste } : undefined,
    }
  }

  // Ein Dienst am Gedächtnismahl steht im Programm, heißt aber wie die
  // Hilfsdienste in der Sprache des Lesers.
  const rohAbschnitt = rawWeek?.[sel.tab].sections[sel.si]
  if (rohAbschnitt && titelSprache(rohAbschnitt) === 'u') {
    const label = tu(sel.label)
    return { label, titel: label, sub: datum, abschnitt: { name: t.hilfsdienste } }
  }

  const section = week?.[sel.tab].sections[sel.si]
  const roh = section?.items[sel.ii]
  const item = roh && !isSong(roh) ? roh : undefined
  const punkt = item ? tpw(item.title) : tp(sel.label)
  const label = mitRolle(punkt)
  const dauer = item ? dauerAbtrennen(item.meta ?? '', item.mins).dauer : null
  // Auch die Dauer bleibt bei ihrer Zahl („3 Min.", T128) — und in der Sprache des Programms.
  const dauerText = dauer ? zahlBinden(tpw(dauer)) : ''
  return {
    label,
    // Der Titel trennt (`.sheet-title`): der Punkt nach der Sprache des
    // Programms, die Rolle dahinter — der Rest der Beschriftung — in der des
    // Lesers (T128). Ohne Punkt im Programm kommt der Titel über `tp`, also
    // in der Sprache der Versammlung.
    titel: (
      <>
        {item?.num != null && <span className="prog-num">{tpw(String(item.num))} </span>}
        <span lang={item ? sprache : versammlungsSprache(state.congLang)}>{punkt}</span>
        {label.slice(punkt.length)}
      </>
    ),
    sub: dauerText ? (
      <>
        {datum && `${datum} · `}
        <span lang={sprache}>{dauerText}</span>
      </>
    ) : (
      datum
    ),
    abschnitt: section ? { name: tpw(section.label), farbe: section.farbe, sprache } : undefined,
  }
}
