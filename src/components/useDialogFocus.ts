import { useEffect, type RefObject } from 'react'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Fokus-Verwaltung für modale Dialoge (role="dialog" aria-modal): setzt den
 * Fokus beim Öffnen in den Dialog, hält ihn per Tab-Falle darin und gibt ihn
 * beim Schließen an das zuvor fokussierte Element zurück. Escape/Backdrop-Klick
 * regeln die Komponenten selbst weiter.
 *
 * Lag der Dialog über einem anderen und ist der Knopf dort verschwunden, weil
 * seine Zeile erledigt ist (der offene Platz nach „Automatisch"), geht der Fokus
 * an diesen anderen — sonst stünde er auf der Seite dahinter.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, active = true): void {
  useEffect(() => {
    const node = active ? ref.current : null
    if (!node) return
    const prev = document.activeElement as HTMLElement | null
    const focusable = (): HTMLElement[] =>
      Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)

    const first = focusable()[0]
    if (first) first.focus()
    else {
      node.tabIndex = -1
      node.focus()
    }

    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return
      const els = focusable()
      if (els.length === 0) {
        e.preventDefault()
        return
      }
      // `els.length === 0` ist eine Zeile darüber abgefangen; der Compiler
      // sieht das über den Index-Zugriff nicht (noUncheckedIndexedAccess).
      const firstEl = els[0]
      const lastEl = els[els.length - 1]
      if (!firstEl || !lastEl) return
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault()
        lastEl.focus()
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault()
        firstEl.focus()
      }
    }
    node.addEventListener('keydown', onKey)
    return () => {
      node.removeEventListener('keydown', onKey)
      if (prev?.isConnected) prev.focus()
      else fokusAufOffenenDialog()
    }
  }, [ref, active])
}

/** Der oberste noch offene Dialog — er selbst, damit ein Vorleseprogramm ansagt, wo man wieder ist. */
function fokusAufOffenenDialog(): void {
  const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)
  if (!dialog) return
  dialog.tabIndex = -1
  dialog.focus()
}
