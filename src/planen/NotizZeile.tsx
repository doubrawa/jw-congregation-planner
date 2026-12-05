import { Zeichen } from '../bausteine/Zeichen'
import { useT } from '../i18n/useT'

/**
 * **Die Planer-Notiz unter einem Namen**, mit ihrem Zeichen. Im Zuteilen-Blatt
 * höchstens zwei Zeilen — ganz steht sie bei der Person; im Hinweis nach
 * „Automatisch" ganz (`ganz`), denn dort soll sie gelesen werden. Ein
 * Vorleseprogramm sagt dazu, was es ist.
 */
export function NotizZeile({ notiz, ganz = false }: { notiz: string | undefined; ganz?: boolean }) {
  const { t } = useT()
  if (!notiz) return null
  return (
    <span className="zuteilen-notiz">
      <Zeichen name="notiz" />
      <span className={ganz ? 'zuteilen-notiz-text' : 'zuteilen-notiz-text is-gekuerzt'} dir="auto">
        <span className="sr-only">{t.planerNotiz}: </span>
        {notiz}
      </span>
    </span>
  )
}
