import { useState } from 'react'
import { useApp } from '../app/context'
import { istAngemeldet, kontoGehtMit } from '../app/eigene-person'
import { useKuenftigePlaetze } from '../app/useKuenftigePlaetze'
import { Zeichen } from '../bausteine/Zeichen'
import { AbwesenheitenKarte } from '../components/AbwesenheitenKarte'
import { EntfernenKnopf } from '../components/EntfernenKnopf'
import { UnteransichtKopf } from '../components/UnteransichtKopf'
import { initials, personLabel } from '../data/helpers'
import { darfPersonEntfernen, rechteVon } from '../data/rechte'
import type { Person } from '../data/types'
import { LOCALES } from '../i18n/langs'
import { ROLE_KEY } from '../i18n/ui'
import { fill, useT } from '../i18n/useT'
import { BereicheBlatt } from './BereicheBlatt'
import { bereicheDerPerson, bereichsGruppen } from './bereiche'
import { EinschraenkungenBlatt, EinschraenkungenKarte } from './Einschraenkungen'
import { FreiwerdenBlatt } from './FreiwerdenBlatt'
import { KontoCard } from './KontoCard'
import { PersonBearbeitenBlatt } from './PersonBearbeitenBlatt'
import { PersonTimeline } from './PersonTimeline'
import { PlanerNotizBlatt, PlanerNotizKarte } from './PlanerNotiz'
import { RechteKarte } from './PrivToggle'

/**
 * **Eine Person** (T121, Entwurf `GPerson`): oben Name, Gruppe und Rolle, der
 * Stift öffnet „Person bearbeiten". Darunter das Konto als Spur, die
 * Einschränkungen für „Automatisch", die Planer-Notiz, die Aufgabenbereiche als
 * Chips („Ändern" öffnet die Schalter), die Zeitleiste mit der Zahl der
 * Aufgaben in den letzten Wochen, die Abwesenheiten und die Rechte — zuletzt
 * „Person entfernen". Konto und Rechte zeigt sie nur dem Admin; der Planer
 * pflegt alles andere.
 *
 * Am Handy eine Unteransicht der Liste mit Zurück; am Desktop steht sie rechts
 * neben der Liste (`spalte`), dann ohne Zurück.
 */
export function PersonDetail({ person, spalte = false }: { person: Person; spalte?: boolean }) {
  const { state, dispatch } = useApp()
  const { t, tu } = useT()
  const [blatt, setBlatt] = useState<'bearbeiten' | 'bereiche' | 'einschraenkungen' | 'entfernen' | 'notiz' | null>(null)
  const update = (patch: Partial<Person>) => dispatch({ type: 'updatePerson', id: person.id, patch })
  // Konto, Anmelde-Link und Rechte verwaltet der Admin; der Planer pflegt die
  // Person ohne sie.
  const admin = rechteVon(state).admin
  // Wo sie künftig noch eingeteilt ist — danach fragt das Entfernen (T182).
  const kuenftig = useKuenftigePlaetze(person)
  const kontoGeht = state.members.some((m) => kontoGehtMit(m, person.id, state.userId))
  const gruppe = state.groups.find((g) => g.id === person.grp)
  const unter = [gruppe ? tu(gruppe.name) : '', t[ROLE_KEY[person.role]]].filter(Boolean).join(' · ')
  // Angemeldet: der Ring voll im Akzent; sonst gestrichelt — wie die Punkte der Liste.
  const angemeldet = state.members.some((m) => m.personId === person.id)
  const stift = (
    <button type="button" className="rund-knopf" aria-label={t.personBearbeiten} onClick={() => setBlatt('bearbeiten')}>
      <Zeichen name="stift" />
    </button>
  )

  return (
    <section className="screen person">
      {!spalte && (
        <UnteransichtKopf titel={t.person} onZurueck={() => dispatch({ type: 'selectPerson', id: null })}>
          {stift}
        </UnteransichtKopf>
      )}

      <div className="person-kopf">
        <span className={angemeldet ? 'person-bild is-angemeldet' : 'person-bild'} aria-hidden="true">
          <span>{initials(person)}</span>
        </span>
        <div className="person-wer">
          <h2 className="person-name" dir="auto">
            {personLabel(person)}
          </h2>
          <span className="person-unter">{unter}</span>
        </div>
        {spalte && stift}
      </div>

      {admin && istAngemeldet(state) && <KontoCard person={person} />}
      <EinschraenkungenKarte person={person} onAendern={() => setBlatt('einschraenkungen')} />
      <PlanerNotizKarte person={person} onAendern={() => setBlatt('notiz')} />
      <BereicheKarte person={person} onAendern={() => setBlatt('bereiche')} />
      <PersonTimeline person={person} />
      <AbwesenheitenKarte person={person} />
      {admin && <RechteKarte person={person} update={update} />}

      {/* Zwei Tipps: Der erste nennt die Folge, erst der zweite entfernt. Hat
          die Person ein Konto, geht es mit (21.10.2026) — das eigene nicht.
          Steht sie noch an künftigen Plätzen, fragt statt dessen ein Blatt,
          was mit ihnen geschieht (T182) — dort steht auch das Konto. Eine
          Person mit Konto entfernt nur der Admin (`darfPersonEntfernen`). */}
      {!darfPersonEntfernen(state, person.id) ? (
        <p className="klein-text person-entfernen-hinweis">{t.personMitKontoEntfernen}</p>
      ) : kuenftig.length === 0 ? (
        <EntfernenKnopf
          className="knopf-leise knopf-entfernen person-entfernen"
          text={t.persLoeschen}
          frage={fill(t.confirmPersonDel, { name: personLabel(person) }) + (kontoGeht ? ` ${t.confirmPersonDelKonto}` : '')}
          onEntfernen={() => dispatch({ type: 'removePerson', id: person.id })}
        />
      ) : (
        <button type="button" className="knopf-leise knopf-entfernen person-entfernen entfernen" onClick={() => setBlatt('entfernen')}>
          {t.persLoeschen}
        </button>
      )}

      {blatt === 'bearbeiten' && <PersonBearbeitenBlatt person={person} onClose={() => setBlatt(null)} />}
      {blatt === 'bereiche' && <BereicheBlatt person={person} onClose={() => setBlatt(null)} />}
      {blatt === 'einschraenkungen' && <EinschraenkungenBlatt person={person} onClose={() => setBlatt(null)} />}
      {blatt === 'notiz' && <PlanerNotizBlatt person={person} onClose={() => setBlatt(null)} />}
      {blatt === 'entfernen' && (
        <FreiwerdenBlatt
          art="entfernen"
          person={person}
          plaetze={kuenftig}
          mitKonto={kontoGeht}
          onFreigeben={() => dispatch({ type: 'removePerson', id: person.id, freigeben: kuenftig.map((k) => k.key) })}
          onStehenLassen={() => dispatch({ type: 'removePerson', id: person.id })}
          onClose={() => setBlatt(null)}
        />
      )}
    </section>
  )
}

/**
 * Die Aufgabenbereiche als Chips, nach Gruppen — nur, was die Person hat.
 * „Ändern" öffnet die Schalter (entschieden am 11.10.2026: „Chips.").
 */
function BereicheKarte({ person, onAendern }: { person: Person; onAendern: () => void }) {
  const { state } = useApp()
  const { t, tu } = useT()
  const gruppen = bereicheDerPerson(bereichsGruppen(t, tu, state.services, LOCALES[state.lang]), person)
  return (
    <section className="karte person-karte">
      <div className="person-karte-kopf">
        <h2 className="abschnitt-titel karte-titel">{t.aufgabenbereiche}</h2>
        <button type="button" className="knopf-leise person-aendern" onClick={onAendern}>
          {t.aendern}
        </button>
      </div>
      {gruppen.length === 0 && <p className="klein-text">{t.keineBereiche}</p>}
      {gruppen.map((g) => (
        <div key={g.art} className="person-bereiche">
          <span className="klein-text">{g.titel}</span>
          <ul className="person-chips">
            {g.bereiche.map((b) => (
              <li key={b.key} className="person-chip">
                {b.label}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
