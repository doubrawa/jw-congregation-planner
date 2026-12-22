import { fuellen } from '../../supabase/functions/_shared/texte.ts'
import type { Lang, MyTask } from '../data/types'
import { makeTr } from '../i18n/translate'
import { dict, loadOverlay, type Dict } from '../i18n/ui'
import { aufgabenLabel } from '../i18n/useT'

/** Was die Nachricht von einer Aufgabe nennt. */
export type NachrichtAufgabe = Pick<MyTask, 'title' | 'rolle' | 'date' | 's89'>

/**
 * **Die Nachricht an jemanden ohne Konto** (T241): alle seine Aufgaben der
 * Woche in einem Text, den der Planer teilt oder kopiert — in der Sprache der
 * Versammlung, wie Zettel und Link-Nachricht.
 *
 * Bei einer Schulungsaufgabe steht, was sonst der S-89 sagt: der Rahmen, der
 * Schulungspunkt, wer mit wem und der Raum. Wer kein Konto hat, sieht ihn
 * nirgends sonst, außer auf Papier.
 *
 * Das Wörterbuch der Sprache lädt sie nach; scheitert das, wirft sie.
 */
export async function zuteilungsNachricht(
  anrede: string,
  aufgaben: readonly NachrichtAufgabe[],
  lang: Lang,
): Promise<string> {
  await loadOverlay(lang)
  const d = dict(lang)
  const tr = makeTr(lang)
  return fuellen(d.zuteilungNachricht, {
    name: anrede,
    aufgaben: aufgaben.map((a) => [tr(a.date), ...zeilen(a, tr, d)].join('\n')).join('\n\n'),
  })
}

/** Eine Aufgabe unter ihrem Termin: der Punkt, bei einer Schulungsaufgabe alles für die Vorbereitung. */
function zeilen({ title, rolle, s89 }: NachrichtAufgabe, tr: (s: string) => string, d: Dict): string[] {
  if (!s89) return [aufgabenLabel({ title, rolle }, { tp: tr, tu: tr })]
  return [
    tr(s89.type),
    s89.point && tr(s89.point),
    // Beide mit Rolle: So passt dieselbe Zeile für den Schüler wie für den Partner.
    s89.partner && `${tr('Schüler')}: ${s89.name}`,
    s89.partner && `${tr('Partner')}: ${s89.partner}`,
    s89.aux && d.auxKlasse,
  ].filter((zeile): zeile is string => Boolean(zeile))
}
