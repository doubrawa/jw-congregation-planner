import { useEffect } from 'react'
import { useApp } from '../app/context'
import { useMedia } from '../components/useMedia'
import type { PersonOhneKonto } from '../data/zusagen'
import { loadOverlay } from '../i18n/ui'
import { fill, useT } from '../i18n/useT'
import { textWeitergeben } from '../lib/weitergeben'
import { anrede } from '../personen/link-nachricht'
import { sprachDerVersammlung } from '../personen/useLinksAusstellen'
import { zuteilungsNachricht } from './zuteilungs-nachricht'

/**
 * **Die Nachricht an jemanden ohne Konto schicken** (T241) — ein Knopf je
 * Person: Am Handy und Tablet öffnet er das Teilen des Geräts (WhatsApp, Signal,
 * SMS), am Computer kopiert er den Text für den Chat daneben. Beides steht
 * danach an den Aufgaben (`nachrichtGeschickt`), für alle, die planen.
 *
 * Der Haken „weiß Bescheid" bleibt offen, bis eine Antwort da ist: Ob die
 * Nachricht gelesen ist, weiß hier niemand.
 */
export function useNachrichtSchicken(): { teilen: boolean; schicken: (person: PersonOhneKonto) => Promise<void> } {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const amFinger = useMedia('(pointer: coarse)')
  const teilen = amFinger && typeof navigator.share === 'function'
  const lang = sprachDerVersammlung(state.congLang)
  // Safari teilt nur kurz nach dem Tipp: Das Wörterbuch ist bis dahin da.
  // Scheitert das Laden, versucht es der Tipp noch einmal — und sagt es.
  useEffect(() => {
    loadOverlay(lang).catch(() => {})
  }, [lang])

  const melden = (text: string): void => dispatch({ type: 'showToast', text })

  const schicken = async ({ name, pid, plaetze }: PersonOhneKonto): Promise<void> => {
    // Offline ist der Plan vielleicht nicht mehr der von heute — und vermerken
    // ließe sich die Nachricht auch nicht.
    if (state.staleAt) return melden(t.offlineReadOnly)
    const person = state.persons.find((p) => p.id === pid)
    const text = await zuteilungsNachricht(person ? anrede(person) : name, plaetze.map((p) => p.aufgabe()), lang).catch(() => null)
    const ergebnis = text === null ? 'gescheitert' : await textWeitergeben({ text }, teilen ? 'teilen' : 'kopieren')
    if (ergebnis === 'gescheitert') melden(t.nochmalTippen)
    if (ergebnis !== 'fertig') return
    dispatch({ type: 'nachrichtGeschickt', keys: plaetze.map((p) => p.key), name })
    if (!teilen) melden(fill(t.zusagenNachrichtKopiert, { name }))
  }
  return { teilen, schicken }
}
