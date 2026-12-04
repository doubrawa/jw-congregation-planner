/**
 * **Wer was darf — Bildschirme, Themen, Zuteilen.**
 *
 * Eine einzige Antwort für mehrere Fragesteller: die Navigation (`AppShell`)
 * blendet danach ein, der Reducer (`navigate`) lässt danach durch, die
 * Planen-Ansichten zeigen danach ihre Knöpfe. Solange das zwei Fassungen waren
 * — eine Liste dort, eine Ausschlussbedingung hier —, konnten sie
 * auseinanderlaufen: Die Navigation zeigte dann einen Eintrag, den der Reducer
 * beim Antippen sofort wieder auf „Programm" umlenkte. Nichts schlug fehl, es
 * sah nur kaputt aus.
 *
 * **Drei Stufen und eine Gruppe** (4.10.2026; neu gefasst am 15.10.2026,
 * Betreiber: „ein planer plant ja schließlich die woche" — „Alles Planen"):
 *
 *  - **Admin** (`members.admin`): alles.
 *  - **Planer** (`members.zuteiler`): plant alles wie der Admin — Wochen holen
 *    und einrichten, zuteilen, senden, Treffpunkte samt Grundplan,
 *    Gruppenbesuche, Weitere Pläne — und pflegt die Personen: anlegen,
 *    ändern, ihre Bereiche, Abwesenheiten und Planer-Notizen. Rechte, Konten
 *    und Anmelde-Links bleiben beim Admin, ebenso die Einstellungen.
 *  - **Verkündiger**: plant nichts.
 *
 * Quer dazu der **Gruppenaufseher** (Aufseher oder Gehilfe einer Gruppe, ohne
 * Admin-Recht): Er pflegt die Treffpunkte seiner Gruppe ganz — Zeit, Ort,
 * Grundplan, Leiter — und sendet sie.
 *
 * Durchgesetzt wird das in der Datenbank (`darf_zuteilen`, `ist_admin`,
 * `eigene_gruppen`); hier steht, was die App anbietet.
 */

import { aktiveAnsicht, rechteDerAnsicht, type Ansicht } from './ansicht'
import { aufseherGruppe } from './helpers'
import type { Group, MeetingTab, Member, Person, Screen, Thema } from './types'

/** Die Rechte eines Kontos — woraus jede Antwort dieser Datei folgt. */
export interface Rechte {
  /** „Admin": darf alles — dazu Einstellungen, Rechte und Konten. */
  admin: boolean
  /**
   * Darf planen: zuteilen, senden, die Pläne ändern — der Admin und der
   * Planer. Der Name stammt aus der Zeit, als der Planer nur zuteilte.
   */
  zuteilen: boolean
  /**
   * Die Gruppe, die jemand als Aufseher oder Gehilfe betreut — `null`, wenn
   * keine. Beim Admin immer `null`: Er plant ohnehin alles, und die
   * Einschränkung auf eine Gruppe wäre dann falsch (`aufseherGruppe`).
   *
   * Eine, keine Liste: Wer eine Gruppe leitet, gehört ihr an, und jeder gehört
   * genau einer an (`overseerGroup`). Die Datenbank fragt trotzdem eine Liste
   * (`eigene_gruppen()`) — dort kostet das nichts.
   */
  gruppe: string | null
}

/** Was `rechteVon` braucht: die echten Rechte des Kontos — und die Ansicht. */
export interface RechteQuelle {
  admin: boolean
  zuteiler: boolean
  groups: readonly Group[]
  personId: string | null
  /** Ein Admin sieht die App mit den Rechten einer anderen Stufe (`data/ansicht.ts`). */
  ansicht?: Ansicht | null
}

/** Die Rechte aus dem Zustand. */
export function rechteVon(s: RechteQuelle): Rechte {
  // Die Ansicht einer anderen Stufe, nur am echten Admin-Konto.
  const ansicht = aktiveAnsicht(s)
  if (ansicht) return rechteDerAnsicht(ansicht)
  return {
    admin: s.admin,
    zuteilen: s.admin || s.zuteiler,
    gruppe: aufseherGruppe(s.admin, s.groups, s.personId),
  }
}

/**
 * **Wie sich jemand in der App nennt** — die Zeile unter dem Namen in der
 * Seitenleiste und im Menü des Handys. Die höchste Stufe gewinnt: Admin, dann
 * Planer; wer sonst eine Gruppe betreut, ist ihr Gruppenaufseher oder ihr
 * Gehilfe (5.10.2026 — bis dahin stand dort „Verkündiger", obwohl er ihre
 * Treffpunkte ändern und senden darf), alle übrigen Verkündiger.
 */
export type RechteStufe = 'admin' | 'planer' | 'gruppenaufseher' | 'gehilfe' | 'verkuendiger'

export function rechteStufe(
  r: Rechte,
  s: { groups: readonly Group[]; personId: string | null; admin?: boolean; ansicht?: Ansicht | null },
): RechteStufe {
  // Die Ansicht nennt ihre Stufe selbst (T124): Der Admin ist nicht Aufseher der
  // Gruppe, die er spielt — gefragt nach `overseerId`, hieße er „Gehilfe".
  const ansicht = aktiveAnsicht({ admin: s.admin ?? false, ansicht: s.ansicht })
  if (ansicht) return ansicht.stufe
  if (r.admin) return 'admin'
  if (r.zuteilen) return 'planer'
  if (r.gruppe === null) return 'verkuendiger'
  const gruppe = s.groups.find((g) => g.id === r.gruppe)
  return gruppe?.overseerId === s.personId ? 'gruppenaufseher' : 'gehilfe'
}

/**
 * **Wessen Treffpunkte jemand plant** — `null` heißt die aller Gruppen. So
 * plant, wer zuteilt; der Gruppenaufseher, der nicht zuteilt, plant nur die
 * seiner Gruppe. Plan, Automatik, Zuteilen und Senden fragen hier, damit sie
 * dieselben Treffpunkte meinen.
 */
export function treffpunktGruppe(r: Rechte): string | null {
  return r.zuteilen ? null : r.gruppe
}

/** Wer einen Bildschirm sieht — von allen bis zum Admin. */
type Zugang = 'alle' | 'gruppe' | 'planer' | 'admin'

/**
 * **Jeder Bildschirm außer der Anmeldung, mit seinem Zugang** — aus dem Typ
 * abgeleitet (`satisfies` verlangt jeden). Ein neuer Bildschirm muss hier
 * sagen, wer ihn sieht. Bis zum 16.10.2026 sah der Verkündiger „alle außer
 * einer Liste": Fehlte ein neuer Planer-Bildschirm dort, stand er allen offen.
 *
 * Planer und Gruppenaufseher bekommen Planen — der Planer für alles, der
 * Gruppenaufseher für die Treffpunkte seiner Gruppe samt ihrem Grundplan.
 * Die Personen pflegt der Planer mit („sie müssen ja auch einstellen können,
 * was eine Person an Aufgaben machen darf"); was dort beim Admin bleibt, sagen
 * `darfPersonEntfernen` und die Rechte-Karte. Die Einstellungen hat der
 * Betreiber dem Admin vorbehalten. Die Wahl auf „Planung" und die Seite aller
 * Wochen (`wochen`, T144) gelten dem, der zuteilt — der Gruppenaufseher plant
 * nur einen Bereich und kommt ohne Wahl gleich hinein. Ebenso die Auswertung
 * der Zuteilungen (T126, Betreiber: „admin und planer").
 */
const ZUGANG = {
  start: 'alle',
  programm: 'alle',
  aufgaben: 'alle',
  freie: 'alle',
  mitteilungen: 'alle',
  planen: 'gruppe',
  planung: 'planer',
  wochen: 'planer',
  auswertung: 'planer',
  personen: 'planer',
  einstellungen: 'admin',
  profil: 'alle',
} as const satisfies Record<Exclude<Screen, 'login'>, Zugang>

/**
 * **Jeder Bildschirm außer der Anmeldung** — die Schlüssel von `ZUGANG`, also
 * vollständig. Ein Push-Link darf auf jeden davon zeigen (`deeplink.ts`); ob
 * jemand ihn sehen darf, entscheidet danach `navigate`. Bis zum 17.10.2026
 * stand dafür in `deeplink.ts` eine eigene Aufzählung.
 */
export const ANSTEUERBARE_SCREENS = Object.keys(ZUGANG) as readonly (keyof typeof ZUGANG)[]

/** Die Listen von `erlaubteScreens`, je Kombination der Rechte einmal gebaut. */
const SCREENS_JE_RECHTEN = new Map<string, readonly Screen[]>()

/**
 * Die Bildschirme, die jemand sehen darf — in der Reihenfolge von `ZUGANG`.
 *
 * **Für dieselben Rechte dieselbe Liste**: Das Ergebnis hängt nur an drei
 * Wahrheitswerten. Bis zum 16.10.2026 war es bei jedem Aufruf neu, und der
 * Deep-Link-Effekt in `AppShell`, der daran hängt, lief bei jedem Render
 * (Review, App #9).
 */
export function erlaubteScreens(r: Rechte): readonly Screen[] {
  const schluessel = `${r.admin}|${r.zuteilen}|${r.gruppe !== null}`
  const gemerkt = SCREENS_JE_RECHTEN.get(schluessel)
  if (gemerkt) return gemerkt
  const darf = (z: Zugang): boolean =>
    z === 'alle' ||
    r.admin ||
    (z === 'planer' && r.zuteilen) ||
    (z === 'gruppe' && (r.zuteilen || r.gruppe !== null))
  const screens = ANSTEUERBARE_SCREENS.filter((s) => darf(ZUGANG[s]))
  SCREENS_JE_RECHTEN.set(schluessel, screens)
  return screens
}

/**
 * Das Thema, zu dem ein Reiter gehört: die Treffpunkte zum Predigtdienst, die
 * Weiteren Pläne zu sich selbst (T120, Phase 5), alles andere zu den
 * Zusammenkünften.
 */
export function themaVon(tab: MeetingTab): Thema {
  if (tab === 'fs') return 'predigtdienst'
  return tab === 'wp' ? 'weitere' : 'zusammenkuenfte'
}

/**
 * Darf jemand dieses Thema **planen** — sieht er also den Schalter
 * Ansehen/Planen?
 *
 * Admin und Planer planen jedes Thema. Der Gruppenaufseher plant nur den
 * Predigtdienst, und dort nur seine Gruppe (die Einschränkung trägt
 * `PlanenScreen`); eine Zusammenkunft plant er nicht. Alle anderen sehen
 * keinen Schalter.
 */
export function darfPlanen(r: Rechte, thema: Thema): boolean {
  return r.zuteilen || (r.gruppe !== null && thema === 'predigtdienst')
}

/**
 * Welchen Bereich das Planen zeigt. Der Gruppenaufseher, der nicht zuteilt,
 * plant allein die Treffpunkte seiner Gruppe — auch mit einem Reiter von
 * früher; alle anderen planen, was der Reiter sagt. Eine Antwort für den
 * Bildschirm (`PlanenScreen`) und für den Kopf des Planens darüber.
 */
export function geplantesThema(r: Rechte, tab: MeetingTab): Thema {
  if (treffpunktGruppe(r) !== null) return 'predigtdienst'
  return themaVon(tab)
}

/**
 * Darf das angemeldete Konto für diese Person Abwesenheiten eintragen und
 * entfernen? Für die eigene Person jeder, für alle anderen Admin und Planer —
 * sie pflegen die Personen. Dieselbe Grenze zieht die Datenbank
 * (`absences_write`). Stünde der Knopf auch anderen offen, schriebe er ins
 * Leere, und die Zeile verschwände beim nächsten Laden wieder. `personId` ist
 * die **betroffene** Person.
 *
 * Über `rechteVon`, nicht über die Rechte selbst: Sonst böte die Ansicht als
 * Verkündiger (T124) die Abwesenheiten anderer weiter zum Bearbeiten an.
 */
export function darfAbwesenheitBearbeiten(s: RechteQuelle, personId: string | null): boolean {
  return rechteVon(s).zuteilen || personId === s.personId
}

/**
 * **Darf das Konto diese Person entfernen?** Der Admin jede, der Planer nur
 * eine ohne Konto: Mit ihr ginge sonst ein Konto, das er nicht verwaltet,
 * ohne Person weiter in die Versammlung. Dieselbe Grenze zieht die Datenbank
 * (`persons_pruefen`); die Konten seiner Versammlung sieht der Planer dafür
 * (`members_select`).
 */
export function darfPersonEntfernen(s: RechteQuelle & { members: readonly Member[] }, personId: string): boolean {
  const r = rechteVon(s)
  return r.admin || (r.zuteilen && !s.members.some((m) => m.personId === personId))
}

/**
 * **Die Rechte, die bei einer Person stehen** — „Admin" und das eigene
 * Planer-Recht, ohne das, was im Admin schon steckt.
 *
 * Das Recht steht an **zwei** Stellen, und nur eine entscheidet: Sobald ein
 * Konto verknüpft ist, zählt das Konto (`members.admin`, `members.zuteiler`
 * — daran hängt `ist_admin()` in der Datenbank). Die Vormerkung an der Person
 * trägt nur, wo es keines gibt; bei der ersten Anmeldung übernimmt sie die
 * Function `anmelden` ins Konto.
 * Angezeigt wurde bis August 2026 die Vormerkung — der Personen-Neuaufbau aus
 * New World Scheduler schreibt sie aber gar nicht mit, und der Betreiber sah
 * bei sich selbst „Admin: aus".
 *
 * Eine Antwort für die Schalter im Detail und die Marke in der Liste.
 */
export function rechteDerPerson(
  members: readonly Member[],
  person: Pick<Person, 'id' | 'adminVorgemerkt' | 'zuteilerVorgemerkt'>,
): { admin: boolean; planer: boolean } {
  const konten = members.filter((m) => m.personId === person.id)
  if (konten.length === 0) {
    return { admin: Boolean(person.adminVorgemerkt), planer: Boolean(person.zuteilerVorgemerkt) }
  }
  return { admin: konten.some((m) => m.admin), planer: konten.some((m) => m.zuteiler) }
}
