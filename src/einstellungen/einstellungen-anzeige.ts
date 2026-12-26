import type { AppState } from '../app/context'
import { gebundenesDatum, zeitspanne } from '../components/datum-anzeige'
import { fsGruppeEntfernen } from '../data/fs'
import { gruppeAusWochenEntfernen } from '../data/dienste'
import { isQualified, personCompare, reinigungsGruppen, serviceQualKey } from '../data/helpers'
import { fromIso, regelzeit, tagNach, versatzAbMontag, wirktAb } from '../data/meeting-dates'
import { rechteDerPerson } from '../data/rechte'
import type {
  Group,
  Lang,
  MeetingKey,
  MeetingTime,
  MeetingTimes,
  Member,
  Person,
  Reminders,
  Service,
  Trolley,
  ZeitWechsel,
} from '../data/types'
import { kommendeWechsel } from '../data/zeit-wechsel'
import { zahl } from '../data/ziffern'
import { inAnzeigeZiffern, ziffernDerSprache } from '../i18n/anzeige-ziffern'
import type { Dict } from '../i18n/ui'
import { fill } from '../i18n/useT'
import { wochentagNameAusWd } from '../planen/wochentage'

/*
 * **Was die Einstellungen in ihren Zeilen sagen** (T121, Entwürfe
 * `GEinstellungen`, `GDesktopEinstellungen`) — am Handy rechts in der Zeile,
 * am Desktop unter dem Eintrag links. Beide lesen von hier.
 */

/**
 * „Dienstag 19:00" — der Name des Tages aus `Intl`, in der Sprache des Lesers,
 * die Uhrzeit in ihren Ziffern. Für eine Zusammenkunft ebenso wie für einen
 * Treffpunkt (`FsRule`).
 */
export function zusammenkunftText(zeit: Pick<MeetingTime, 'wd' | 'time'>, lang: Lang): string {
  return `${wochentagNameAusWd(zeit.wd, lang)} ${ziffernDerSprache(zeit.time, lang)}`
}

/**
 * Wann die Zusammenkunft **in der laufenden Woche** ist — was die Zeile der
 * Einstellungen nennt. Nicht die Grundzeit (`zeiten[tab]`): Die gilt nur bis
 * zum ersten Wechsel (`MeetingTime.spaeter`).
 */
export function zusammenkunftJetzt(zeiten: MeetingTimes, tab: MeetingKey, lang: Lang): string {
  return zusammenkunftText(regelzeit(zeiten, tab, wirktAb()), lang)
}

/**
 * Ein bevorstehender Wechsel der Regelzeit in einer Zeile: „ab Do., 7. Januar ·
 * 19:30". Genannt wird der **erste Tag**, an dem die Zusammenkunft nach dem
 * neuen Rhythmus stattfindet — der Montag seiner Woche (`ZeitWechsel.ab`)
 * sagte dem Leser nichts, und der Wochentag ist meist das, was wechselt.
 */
export function wechselText(wechsel: ZeitWechsel, t: Pick<Dict, 'wpAbDatum'>, lang: Lang): string {
  const ersterTag = fromIso(tagNach(wechsel.ab, versatzAbMontag(wechsel.wd)))
  return `${fill(t.wpAbDatum, { datum: gebundenesDatum(ersterTag, lang, 'kurzerWochentag') })} · ${ziffernDerSprache(wechsel.time, lang)}`
}

/** Der nächste bevorstehende Wechsel als Text — unter der Zeile der Einstellungen; ohne einen `undefined`. */
export function naechsterWechselText(zeit: MeetingTime, t: Pick<Dict, 'wpAbDatum'>, lang: Lang): string | undefined {
  const [naechster] = kommendeWechsel(zeit, wirktAb())
  return naechster && wechselText(naechster, t, lang)
}

type ErinnerungsTexte = Pick<Dict, 'remVorher' | 'remAmTagKurz' | 'remKurz'>

/** Wann eine Erinnerung hinausgeht: „7 Tage vorher", „am Tag" (0). */
export function erinnerungsTag(tage: number, t: Pick<Dict, 'remVorher' | 'remAmTagKurz'>, lang: Lang): string {
  return tage === 0 ? t.remAmTagKurz : fill(t.remVorher, { dauer: zeitspanne(tage, 'day', lang) })
}

/** Der Rhythmus der Erinnerungen in einer Zeile: „Erste 7 Tage vorher, letzte am Tag". */
export function erinnerungKurz(rem: Reminders, t: ErinnerungsTexte, lang: Lang): string {
  return fill(t.remKurz, { erste: erinnerungsTag(rem.first, t, lang), letzte: erinnerungsTag(rem.last, t, lang) })
}

/**
 * **Wer plant**: alle, die planen dürfen, und die Admins — das Konto
 * entscheidet, ohne Konto die Vormerkung (`rechteDerPerson`, wie bei der
 * Person). Nach dem Namen geordnet, wie die Personenliste.
 */
export function werPlant(persons: readonly Person[], members: readonly Member[], lang: Lang): Person[] {
  return persons
    .filter((p) => {
      const rechte = rechteDerPerson(members, p)
      return rechte.admin || rechte.planer
    })
    .sort((a, b) => personCompare(a, b, lang))
}

/**
 * **Wie viele einen Hilfsdienst übernehmen können** — die Zahl unter seinem
 * Namen und im Kopf seines Blatts: bei einem Dienst für Personen, wer seinen
 * Bereich hat (T79), bei einem Gruppen-Dienst (Reinigung), wie viele Gruppen
 * reinigen (`reinigungsGruppen`). Steht da 0, bleibt sein Platz offen — nur
 * die Reinigung rotiert ohne angelegte Gruppen über „Gruppe 1–3".
 */
export function uebernehmenKoennen(daten: Pick<AppState, 'persons' | 'groups'>, service: Service): number {
  return service.groups
    ? reinigungsGruppen(daten.groups).length
    : daten.persons.filter((p) => isQualified(p, serviceQualKey(service.key))).length
}

/** Die Zahl als Text, gleich unter dem Namen und im Kopf des Blatts: „Gruppen: 3" oder „Personen: 12". */
export function uebernehmenText(t: Dict, service: Service, n: number): string {
  return fill(service.groups ? t.gruppenN : t.personenCount, { n })
}

/**
 * Die Zahl nach der höchsten in den Namen — nicht wieder 1, wenn „Gruppe 1"
 * und „Gruppe 3" schon stehen. Jede Zahl eines Namens zählt für sich; ein Name
 * ohne Zahl (sie sind frei, entschieden am 11.10.2026) zählt als 0. Bis zum
 * 16.10.2026 wurden die Ziffern eines Namens aneinandergehängt: Aus
 * „Gruppe 1 (Nord 2)" wurde 12, und die nächste hieß „Gruppe 13". Ziffern
 * jeder Schrift zählen (`zahl`): In Persisch heißt ein Trolley „چرخ‌دستی ۲".
 */
function naechsteZahl(liste: readonly { name: string }[]): number {
  return liste.reduce((m, x) => Math.max(m, ...(x.name.match(/\p{Nd}+/gu) ?? []).map(zahl)), 0) + 1
}

/**
 * Der Name einer neuen Gruppe: „Gruppe N" mit der nächsten Zahl. Gespeichert
 * wird er kanonisch deutsch, angezeigt übersetzt (`tu`).
 */
export function neuerGruppenName(groups: readonly Pick<Group, 'name'>[]): string {
  return `Gruppe ${naechsteZahl(groups)}`
}

/**
 * Der Name eines neuen Trolleys: das Wort der Oberfläche (`wort`, „Trolley")
 * mit der nächsten Zahl, in den Ziffern der Oberfläche. Anders als die Gruppe
 * wird er nicht übersetzt — die Versammlung nennt ihre Trolleys, wie sie will,
 * und so steht er da.
 */
export function neuerTrolleyName(trolleys: readonly Pick<Trolley, 'name'>[], wort: string): string {
  return `${wort} ${inAnzeigeZiffern(naechsteZahl(trolleys))}`
}

/**
 * **Trägt schon ein anderer Eintrag diesen Namen?** — so, wie er gespeichert
 * ist, oder so, wie man ihn liest (`lesen`, bei Gruppen `tu`: „Gruppe 2" heißt
 * auf Englisch „Group 2"). Groß- und Kleinschreibung und doppelte Leerzeichen
 * zählen nicht, wie bei den Personen (`namensSchluessel`). Gibt den anderen
 * zurück — der Hinweis nennt ihn.
 */
export function doppelterName<T extends { id: string; name: string }>(
  liste: readonly T[],
  id: string,
  name: string,
  lesen: (text: string) => string = (text) => text,
): T | undefined {
  const schluessel = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
  const gesucht = schluessel(name)
  if (!gesucht) return undefined
  return liste.find((x) => x.id !== id && (schluessel(x.name) === gesucht || schluessel(lesen(x.name)) === gesucht))
}

/** Was mit einer Gruppe verloren geht, je eine Folge. */
export type GruppenFolge = 'mitglieder' | 'treffpunkte' | 'reinigung' | 'besuche' | 'plaene'

/**
 * **Was beim Entfernen einer Gruppe mitgeht** — gefragt wird dieselbe Stelle,
 * die beim Entfernen streicht (`removeGroup`, `fsGruppeEntfernen`,
 * `gruppeAusWochenEntfernen`). Eine eigene
 * Zählung hier könnte eines Tages Treffpunkte nennen, die gar nicht gehen, oder
 * die verschweigen, die gehen. Eine leere Gruppe ohne Treffpunkte und Besuche
 * hat keine Folgen — erfunden wird keine.
 */
export function gruppenFolgen(
  daten: Pick<AppState, 'persons' | 'fsRules' | 'fsWeeks' | 'weeks' | 'gruppenbesuche' | 'planEintraege' | 'groups' | 'services'>,
  gruppeId: string,
): GruppenFolge[] {
  const folgen: GruppenFolge[] = []
  if (daten.persons.some((p) => p.grp === gruppeId)) folgen.push('mitglieder')
  const kennungen = daten.weeks.map((w) => w.start)
  const rest = fsGruppeEntfernen(daten.fsRules, daten.fsWeeks, gruppeId, kennungen, wirktAb())
  if (rest.fsRules !== daten.fsRules || rest.fsWeeks !== daten.fsWeeks) folgen.push('treffpunkte')
  const name = daten.groups.find((g) => g.id === gruppeId)?.name ?? ''
  if (gruppeAusWochenEntfernen(daten.weeks, daten.services, name, wirktAb()) !== daten.weeks) folgen.push('reinigung')
  if (daten.gruppenbesuche.some((b) => b.grp === gruppeId)) folgen.push('besuche')
  // Ihre Zeiträume in den weiteren Plänen bleiben, nur ohne Gruppe (`removeGroup`).
  if (daten.planEintraege.some((e) => e.grp === gruppeId)) folgen.push('plaene')
  return folgen
}
