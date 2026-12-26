import { Fragment } from 'react'
import { useApp } from '../app/context'
import { hatAuxKlasse } from '../data/aux-class'
import { abweichungsGrund, dauerAbtrennen, istAusgefallen, verlegungsGrund } from '../data/helpers'
import { deutschesDatum, meetingDate } from '../data/meeting-dates'
import type { MeetingKey, SlotAssignment, Week } from '../data/types'
import { zusammenkunftName } from '../components/anlass-name'
import { programmUhrzeit, useT } from '../i18n/useT'
import { abschnittZeilen, istProgrammAbschnitt, rolleNebenDemNamen } from '../programm/programm-zeilen'
import { Balken, Offen } from './DruckBlatt'
import { schlussgebetVorOrt } from '../../supabase/functions/_shared/planung.ts'

type Uebersetzer = (s: string) => string

/** Was ein Tag zum Drucken braucht: die angezeigte Woche, die kanonische und ihr Übersetzer. */
export interface DruckTag {
  tab: MeetingKey
  week: Week
  rawWeek: Week
  tpw: Uebersetzer
}

/**
 * **Ein Tag, ausführlich** (Wochenbogen, Entwurf `GDruckWoche`): Datum,
 * Uhrzeit, je Abschnitt die Überschrift mit dem Lied und je Punkt Titel,
 * Dauer, Zusatz und darunter die Personen mit ihrer Rolle. Ein freier Platz
 * steht gepunktet da.
 *
 * Dieselben Zeilen wie am Bildschirm (`abschnittZeilen`), nur als Papier:
 * ohne „Du", ohne Bedienelemente — der Aushang gilt allen.
 */
export function TagVoll({ tab, week, rawWeek, tpw }: DruckTag) {
  const { state } = useApp()
  const { t } = useT()
  const meeting = week[tab]
  const rawMeeting = rawWeek[tab]
  const zeiten = state.congregation.times
  const mitAux = hatAuxKlasse(rawMeeting)
  const ausgefallen = istAusgefallen(rawWeek, tab)
  const verlegt = verlegungsGrund(rawWeek, tab)
  return (
    <section className="druck-spalte">
      <div className="druck-tag-kopf">
        <h2 className="druck-tag-datum">
          <TagDatum ausgefallen={ausgefallen}>{tpw(deutschesDatum(meetingDate(rawWeek, tab, zeiten)))}</TagDatum>
        </h2>
        <span className="druck-tag-zeit">{programmUhrzeit(tpw, rawWeek, tab, zeiten, meeting.end)}</span>
      </div>
      {/* Die Worte des Planers, wie er sie schrieb — nie durch den Übersetzer. */}
      {verlegt && (
        <p className="druck-grund">
          <span dir="auto">{verlegt}</span>
        </p>
      )}
      {ausgefallen ? (
        <p className="druck-ausfall">
          <span dir="auto">{abweichungsGrund(rawWeek, tab) || zusammenkunftName(rawWeek, tab, t)}</span>
        </p>
      ) : (
        <>
          {meeting.sections.map((section, si) => {
            const rawSection = rawMeeting.sections[si]
            if (!istProgrammAbschnitt(rawSection)) return null
            const { lieder, zeilen } = abschnittZeilen(section, rawSection, tpw)
            const vorOrt = (slot: SlotAssignment): boolean => schlussgebetVorOrt(rawMeeting.sections, rawSection, slot)
            return (
              <div key={section.label} data-farbe={section.farbe}>
                <AbschnittKopf name={tpw(section.label)} lieder={lieder} />
                {zeilen.map(({ item, title }) => {
                  const { dauer, rest } = dauerAbtrennen(item.meta ?? '', item.mins)
                  const zweiRaeume = mitAux && item.aux != null
                  return (
                    <div key={item.iid} className="druck-punkt">
                      <span className="druck-punkt-nr">{item.num != null ? tpw(String(item.num)) : ''}</span>
                      <span className="druck-punkt-text">
                        <span className="druck-punkt-kopf">
                          <span className="druck-punkt-titel">{title ?? tpw(item.title)}</span>
                          {dauer && <span className="druck-punkt-min">{tpw(dauer)}</span>}
                        </span>
                        {rest && <span className="druck-punkt-sub">{tpw(rest)}</span>}
                        {zweiRaeume ? (
                          <>
                            <span className="druck-raum">{t.auxHauptsaal}</span>
                            <Personen slots={item.names} />
                            <span className="druck-raum">{t.auxKlasse}</span>
                            <Personen slots={item.aux ?? []} />
                          </>
                        ) : (
                          <Personen slots={item.names} vorOrt={vorOrt} />
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            )
          })}
          {mitAux && rawMeeting.auxRatgeber && (
            <div data-farbe="neutral2">
              <AbschnittKopf name={t.auxKlassen} lieder={[]} />
              <div className="druck-punkt">
                <span className="druck-punkt-nr" />
                <span className="druck-punkt-text">
                  <span className="druck-punkt-titel">{t.auxRatgeber}</span>
                  <Personen slots={[rawMeeting.auxRatgeber]} />
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function AbschnittKopf({ name, lieder }: { name: string; lieder: string[] }) {
  return (
    <div className="druck-abschnitt-kopf">
      <h3 className="druck-abschnitt-name">
        <Balken />
        {name}
      </h3>
      {lieder.length > 0 && <span className="druck-lied">{lieder.join(' · ')}</span>}
    </div>
  )
}

/** Ein Tag, der ausfällt, steht durchgestrichen da — wie auf der Karte des Tages. */
function TagDatum({ ausgefallen, children }: { ausgefallen: boolean; children: string }) {
  return ausgefallen ? <s>{children}</s> : <>{children}</>
}

/**
 * Die Personen eines Punkts, ausführlich: Name und Rolle — beim Gastredner
 * seine Versammlung, wie am Bildschirm (`rolleNebenDemNamen`) —, frei = gepunktet,
 * mit der Rolle daneben: Sonst weiß beim Eintragen von Hand niemand, welche Linie
 * dem Leiter und welche dem Leser gehört.
 * Das Schlussgebet am Wochenende plant niemand (`vorOrt`, T133): Leer sagt es,
 * wer es übernimmt.
 */
function Personen({ slots, vorOrt }: { slots: readonly SlotAssignment[]; vorOrt?: (slot: SlotAssignment) => boolean }) {
  const { t, tu } = useT()
  return (
    <span className="druck-personen">
      {slots.map((slot, i) => {
        const rolle = rolleNebenDemNamen(slot, tu)
        return (
          <Fragment key={i}>
            {i > 0 && ' · '}
            {slot.name ? (
              <>
                <span className="druck-name">{slot.name}</span>
                {rolle && <span className="druck-leise"> {rolle}</span>}
              </>
            ) : vorOrt?.(slot) ? (
              <span className="druck-leise">{t.schlussgebetVorOrt}</span>
            ) : (
              <span className="druck-frei">
                <Offen />
                {rolle && <span className="druck-leise"> {rolle}</span>}
              </span>
            )}
          </Fragment>
        )
      })}
    </span>
  )
}
