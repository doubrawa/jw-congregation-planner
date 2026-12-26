/**
 * **Wem gehört ein Platz jetzt — und wem vorher?**
 *
 * Zusagen, Absagen und das Versand-Tagebuch hängen am Schlüssel des Platzes,
 * nicht an der Person. Wechselt der Inhaber, gelten sie nicht mehr. Die
 * Speicherschicht (`persist.ts`) fragt hier, was sie mit einer Woche löschen
 * lässt und wem sie noch Bescheid schuldet.
 */

import { fsTaskKey } from './fs'
import { istMahlAbend } from './gedaechtnismahl'
import { dieselbePerson, MEETING_TABS } from './helpers'
import { allePlaetze, platzKey } from './plaetze'
import { changedSlotKeys } from './planung/zuteilen'
import type { FsInstance, Service, Week } from './types'

/**
 * Die Schlüssel aller Plätze beider Zusammenkünfte, die zwischen zwei Ständen
 * einer Woche den Inhaber gewechselt haben (`changedSlotKeys`) — auch die, an
 * denen vorher niemand stand: Liegt dort noch eine Zeile, gehört sie niemandem.
 *
 * **Nach dem Platz gefragt, nicht nach den Zusagen, die dieses Gerät kennt.**
 * Wer zusagt, nachdem der Planer geladen hat, steht in dessen App noch als
 * offen. Verfiele beim Umteilen nur, was sie kennt, erbte der Neue die Zusage:
 * Er stünde grün da, bekäme keine Erinnerung, und „Plan senden" überginge ihn.
 *
 * Tritt das Gedächtnismahl an die Stelle einer Zusammenkunft oder gibt es sie
 * zurück, hat niemand gewechselt: Was beiseiteliegt, kommt mit seinen Zusagen
 * wieder.
 */
export function gewechseltePlaetze(vorher: Week, nachher: Week, services: Service[]): string[] {
  return MEETING_TABS.flatMap((tab) =>
    istMahlAbend(vorher[tab]) === istMahlAbend(nachher[tab])
      ? changedSlotKeys(vorher[tab], nachher[tab], services, nachher.start, tab)
      : [],
  )
}

/** Ein Platz und die Person, um die es geht. */
interface PlatzDerPerson {
  key: string
  name: string
  pid?: string
}

/** Steht diese Person — noch oder wieder — in dieser Woche auf ihrem Platz? */
export function stehtImProgramm(week: Week, services: readonly Service[], wer: PlatzDerPerson): boolean {
  for (const tab of MEETING_TABS) {
    for (const platz of allePlaetze(week[tab], services)) {
      if (platzKey(platz, week.start, tab) !== wer.key) continue
      return Boolean(platz.slot?.name) && dieselbePerson(wer, { name: platz.slot?.name ?? '', pid: platz.slot?.pid })
    }
  }
  return false
}

/** Dasselbe für die Leitung eines Treffpunkts in der Woche mit dieser Kennung. */
export function leitetTreffpunkt(woche: string, insts: readonly FsInstance[], wer: PlatzDerPerson): boolean {
  const inst = insts.find((i) => fsTaskKey(woche, i.id) === wer.key)
  return Boolean(inst?.leader) && !inst?.lext && dieselbePerson(wer, { name: inst?.leader ?? '', pid: inst?.lpid })
}
