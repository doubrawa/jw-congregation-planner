// =============================================================================
// substitute: ein Platz ist übernommen
// =============================================================================
// Wer einspringt ('take', `index.ts`) oder einen freien Platz nimmt ('fill',
// `fuellen.ts`), hat zugesagt — und weiß Bescheid.
// =============================================================================

import { type Rest, wert } from '../_shared/rest.ts'
import { fruehereAustragen, mitteilungEintragen } from '../_shared/tagebuch.ts'

/**
 * **Zusage und Versand-Tagebuch des neuen Inhabers.**
 *
 * Was zu dem Platz dastand (die Absage dessen, der ihn hatte), gehört nicht zu
 * ihm. Die Zeile im Tagebuch steht neben der Zusage, weil die verfallen kann:
 * Verlegt der Planer die Zusammenkunft, fragt die App neu — ohne Tagebuch
 * stünde der Platz dann nicht mehr in seinen Aufgaben, und nähme der Planer ihn
 * weg, erführe er es nicht.
 *
 * Nur nach dem Schreiben der Woche: Dort kommt je Platz ein einziger durch.
 */
export async function uebernahmeVermerken(
  rest: Rest,
  cong: string,
  taskKey: string,
  wer: { userId: string; personId: string; name: string },
): Promise<void> {
  await rest.send('DELETE', `confirmations?congregation_id=eq.${wert(cong)}&task_key=eq.${wert(taskKey)}`)
  await rest.insert('confirmations', [
    { congregation_id: cong, user_id: wer.userId, task_key: taskKey, status: 'bestätigt' },
  ])
  await mitteilungEintragen(rest, [
    { congregation_id: cong, task_key: taskKey, name: wer.name, person_id: wer.personId, user_id: wer.userId },
  ])
  await fruehereAustragen(rest, cong, taskKey, wer.name)
}
