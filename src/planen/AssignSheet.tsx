import { Fragment, useId, useMemo, useState, type ReactNode } from 'react'
import { useApp, type AppState } from '../app/context'
import { useAbwesend } from '../app/useAbwesend'
import { ZuteilungenText } from '../aufgaben/AufgabeText'
import { Name } from '../bausteine/Name'
import { Punkt } from '../bausteine/Punkt'
import { abwesendText } from '../components/abwesenheit-anzeige'
import { datumsFormat, gebundenesDatum } from '../components/datum-anzeige'
import { EntfernenKnopf } from '../components/EntfernenKnopf'
import { Sheet } from '../components/Sheet'
import { nameTrifft } from '../components/suche'
import { LOAD_WEEKS } from '../data/auslastung'
import { dauerAbtrennen, herkunftVon, isSong, MEETING_TABS, ROLE_GUEST_SPEAKER, ROLE_OWN_SPEAKER, rolleBasis, titelSprache } from '../data/helpers'
import { meetingDate } from '../data/meeting-dates'
import { platzDerAuswahl } from '../data/plaetze'
import { buildS89ForSlot } from '../data/planung/s89'
import { sichtbareNotizen } from '../data/planer-notizen'
import { rechteVon } from '../data/rechte'
import type { MeetingKey, S89Payload, SlotAssignment, SlotSelection, Week } from '../data/types'
import { inAnzeigeZiffern } from '../i18n/anzeige-ziffern'
import { versammlungsSprache } from '../i18n/langs'
import { wochenHer } from '../i18n/relative-time'
import { fill, platzName, useProgWeek, useT, type I18n } from '../i18n/useT'
import { zahlBinden } from '../i18n/zahl-binden'
import { kandidaten, type Candidate } from './kandidaten'
import { NotizZeile } from './NotizZeile'
import { auswahlImPlan } from './planen-raster'
import { useAktuellerPlatz, type AktuellerPlatz } from './useAktuellerPlatz'
import '../components/overlays.css'
import './planen.css'

/**
 * **Zuteilen** (T121, Entwurf `GZuteilen`): wer den Platz übernimmt. Oben, wer
 * ihn gerade hat und wie es um ihn steht — dieselbe Lage wie seine Zeile im
 * Plan —, darunter die Suche und alle, die ihn übernehmen können.
 *
 * Zuerst steht der **Vorschlag**: die Person, die „Automatisch" hier nähme
 * (`rangfolgeFuer`), die übrigen in derselben Ordnung. Jede Zeile sagt, was
 * für oder gegen die Person spricht — abwesend, an diesem Tag schon dran,
 * sonst wann zuletzt in diesem Bereich —, darunter ihre Planer-Notiz, rechts
 * die Auslastung je Zusammenkunft. Abwesende stehen am Ende und lassen sich
 * nicht wählen.
 */
export function AssignSheet({ sel }: { sel: SlotSelection }) {
  const { dispatch } = useApp()
  const kopf = useZuteilenKopf(sel)
  const close = () => dispatch({ type: 'closeSlot' })
  return (
    <Sheet
      label={kopf.label}
      eyebrow={kopf.abschnitt && <AbschnittMarke {...kopf.abschnitt} />}
      title={kopf.titel}
      sub={kopf.sub}
      onClose={close}
    >
      <ZuteilenInhalt sel={sel} onClose={close} />
    </Sheet>
  )
}

/**
 * **Zuteilen am Desktop** (T121, Entwurf `GDesktopPlanen`): kein Blatt über
 * dem Plan, sondern eine Spalte daneben — der Plan bleibt sichtbar, und ein
 * Klick auf den nächsten Platz wechselt nur, was hier steht. Derselbe Kopf und
 * derselbe Inhalt wie im Blatt.
 *
 * Gezeigt wird nur ein Platz des Plans, der gerade zu sehen ist — derselben
 * Woche und Zusammenkunft, beim Predigtdienst ein Treffpunkt der Woche
 * (`auswahlImPlan`). Nach einem Wechsel stünde sonst ein Platz da, den man
 * nirgends sieht.
 */
export function ZuteilenSpalte() {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const sel = state.slotSel
  const sichtbar = auswahlImPlan(state, sel) ? sel : null
  return (
    <aside className="zuteilen-spalte" aria-label={t.spurZuteilen}>
      {sichtbar ? (
        // Je Platz frisch: Suche und Freitext gehören dem Platz, nicht der Spalte.
        <SpaltenInhalt key={JSON.stringify(sichtbar)} sel={sichtbar} onClose={() => dispatch({ type: 'closeSlot' })} />
      ) : (
        <p className="zuteilen-leer">{t.zuteilenLeer}</p>
      )}
    </aside>
  )
}

function SpaltenInhalt({ sel, onClose }: { sel: SlotSelection; onClose: () => void }) {
  const kopf = useZuteilenKopf(sel)
  return (
    <>
      <div className="zuteilen-spalte-kopf">
        {kopf.abschnitt && <AbschnittMarke {...kopf.abschnitt} />}
        <h2 className="sheet-title">{kopf.titel}</h2>
        {kopf.sub && <div className="sheet-sub">{kopf.sub}</div>}
      </div>
      <ZuteilenInhalt sel={sel} onClose={onClose} fokusAufSuche weiter />
    </>
  )
}

/** Der Abschnitt über dem Titel, in der Farbe des Arbeitshefts. */
function AbschnittMarke({ name, farbe, sprache }: { name: string; farbe?: string; sprache?: string }) {
  return (
    <div className="sheet-marke zuteilen-abschnitt" data-farbe={farbe} lang={sprache}>
      {name}
    </div>
  )
}

interface Kopf {
  /** Was ein Vorleseprogramm ansagt: Punkt und Rolle. */
  label: string
  titel: ReactNode
  /** Tag und Dauer (die in der Sprache des Programms), beim Treffpunkt Zeit und Ort. */
  sub: ReactNode
  /** Der Abschnitt über dem Titel, in seiner Farbe und Sprache — nur bei Programmpunkten. */
  abschnitt?: { name: string; farbe?: string; sprache?: string }
}

/**
 * Der Kopf des Blatts: der Abschnitt, der Punkt mit seiner Nummer, der Tag und
 * die Dauer. Titel und Abschnitt in der Sprache des Programms (`useProgWeek`,
 * wie im Plan), Rolle und Raum in der des Lesers.
 */
function useZuteilenKopf(sel: SlotSelection): Kopf {
  const { state } = useApp()
  const { t, tp, tu } = useT()
  const rawWeek = state.weeks[sel.wi]
  const { week, tpw, sprache } = useProgWeek(rawWeek)
  // Den Raum nennen — sonst sieht man beim Zuteilen nicht, ob man gerade den
  // Hauptsaal oder die Zusätzliche Klasse besetzt.
  const raum = sel.kind === 'part' && sel.aux ? t.auxKlasse : ''
  const rolle = [sel.labelRolle ? tu(sel.labelRolle) : '', raum].filter(Boolean).join(' · ')
  const mitRolle = (titel: string) => [titel, rolle].filter(Boolean).join(' · ')

  if (sel.kind === 'fs') {
    const inst = state.fsWeeks[sel.wi]?.find((i) => i.id === sel.instId)
    const label = mitRolle(tu(sel.label))
    // Der Ort ist frei und darf fehlen — dann nur die Zeit, ohne Punkt am Ende.
    return { label, titel: label, sub: inst ? [inAnzeigeZiffern(inst.time), tu(inst.place).trim()].filter(Boolean).join(' · ') : '' }
  }

  const datum = rawWeek ? gebundenesDatum(meetingDate(rawWeek, sel.tab, state.congregation.times), state.lang, 'tag') : ''
  if (sel.kind !== 'part') {
    const label = sel.kind === 'ratgeber' ? `${t.auxKlasse} · ${t.auxRatgeber}` : mitRolle(tu(sel.label))
    return {
      label,
      titel: label,
      sub: datum,
      abschnitt: sel.kind === 'helper' ? { name: t.hilfsdienste } : undefined,
    }
  }

  // Ein Dienst am Gedächtnismahl steht im Programm, heißt aber wie die
  // Hilfsdienste in der Sprache des Lesers.
  const rohAbschnitt = rawWeek?.[sel.tab].sections[sel.si]
  if (rohAbschnitt && titelSprache(rohAbschnitt) === 'u') {
    const label = tu(sel.label)
    return { label, titel: label, sub: datum, abschnitt: { name: t.hilfsdienste } }
  }

  const section = week?.[sel.tab].sections[sel.si]
  const roh = section?.items[sel.ii]
  const item = roh && !isSong(roh) ? roh : undefined
  const punkt = item ? tpw(item.title) : tp(sel.label)
  const label = mitRolle(punkt)
  const dauer = item ? dauerAbtrennen(item.meta ?? '', item.mins).dauer : null
  // Auch die Dauer bleibt bei ihrer Zahl („3 Min.", T128) — und in der Sprache des Programms.
  const dauerText = dauer ? zahlBinden(tpw(dauer)) : ''
  return {
    label,
    // Der Titel trennt (`.sheet-title`): der Punkt nach der Sprache des
    // Programms, die Rolle dahinter — der Rest der Beschriftung — in der des
    // Lesers (T128). Ohne Punkt im Programm kommt der Titel über `tp`, also
    // in der Sprache der Versammlung.
    titel: (
      <>
        {item?.num != null && <span className="prog-num">{tpw(String(item.num))} </span>}
        <span lang={item ? sprache : versammlungsSprache(state.congLang)}>{punkt}</span>
        {label.slice(punkt.length)}
      </>
    ),
    sub: dauerText ? (
      <>
        {datum && `${datum} · `}
        <span lang={sprache}>{dauerText}</span>
      </>
    ) : (
      datum
    ),
    abschnitt: section ? { name: tpw(section.label), farbe: section.farbe, sprache } : undefined,
  }
}

/**
 * Der Inhalt des Blatts — ohne die Hülle, damit ihn am Desktop auch die
 * Spalte neben dem Programm zeigen kann.
 *
 * `fokusAufSuche`: In der Spalte geht der Fokus nach dem Klick auf einen Platz
 * gleich in die Suche — man tippt den Namen, statt sich mit der Tabulatortaste
 * durch das ganze Programm bis hierher zu arbeiten. Im Blatt nicht: Am Handy
 * schöbe das Feld die Tastatur vor die Liste.
 */
function ZuteilenInhalt({
  sel,
  onClose,
  fokusAufSuche = false,
  weiter = false,
}: {
  sel: SlotSelection
  onClose: () => void
  fokusAufSuche?: boolean
  /** In der Spalte (T190): Nach dem Zuteilen steht gleich der nächste offene Platz da. */
  weiter?: boolean
}) {
  const { state, dispatch } = useApp()
  const abwesend = useAbwesend()
  const i18n = useT()
  const { t, tu } = i18n
  const sucheId = useId()
  const [suche, setSuche] = useState('')
  const aktuell = useAktuellerPlatz(sel)
  const current = aktuell?.name ?? ''
  const s89 = sel.kind === 'fs' ? null : buildS89ForSlot(state.weeks, sel, state.congregation.times)

  // Redner-Platz des öffentlichen Vortrags. Er kann **zweierlei** sein, und der
  // Planer entscheidet es Woche für Woche (T29):
  //
  //   Freitext eintragen  → auswärtiger Redner („Gastredner · Vers. Nordheim")
  //   Person antippen     → eigener Redner (Rolle „Redner" + pid)
  //
  // Die Wahl **ist** der Schalter — es braucht keinen zusätzlichen Umschalter.
  // Das Blatt zeigt beides untereinander, also führt jeder Weg in den jeweils
  // anderen Zustand zurück.
  const guest = sel.kind === 'part' && Boolean(sel.guest)
  /** Der Platz, um den es hier geht — nur bei Programmpunkten. */
  const slotJetzt = (): SlotAssignment | undefined => {
    if (sel.kind !== 'part') return undefined
    const meeting = state.weeks[sel.wi]?.[sel.tab]
    return meeting && platzDerAuswahl(meeting, state.services, sel)?.slot
  }
  const rolleJetzt = rolleBasis(slotJetzt()?.rolle)
  const eigenerRedner = rolleJetzt === ROLE_OWN_SPEAKER
  // Basis-Rolle für den Freitext-Weg. Steht dort gerade ein eigener Redner,
  // führt der Freitext zurück zum Gastredner — „Redner" mit Freitext wäre ein
  // Widerspruch: eine Person der eigenen Versammlung ohne pid.
  const guestBase = !rolleJetzt || eigenerRedner ? ROLE_GUEST_SPEAKER : rolleJetzt
  // Beim eigenen Redner bleiben die Freitext-Felder leer: der Name gehört einer
  // Person, nicht einem Gast. Vorbelegt wäre er ein Angebot, ihn zu verdoppeln.
  const [guestName, setGuestName] = useState(guest && !eigenerRedner ? current : '')
  const [guestCong, setGuestCong] = useState(guest && !eigenerRedner ? herkunftVon(slotJetzt()) : '')

  const applyGuest = () => {
    const name = guestName.trim()
    if (!name) {
      dispatch({ type: 'showToast', text: t.toastNameEingeben })
      return
    }
    // Herkunft als eigenes Feld: an die Rolle gehängt stünde ein
    // Versammlungsname mitten in dem Feld, über das die Regeln entscheiden.
    dispatch({ type: 'assign', name, rolle: guestBase, herkunft: guestCong.trim() })
  }

  // Treffpunkt-Leiter: derselbe Doppelweg wie beim Redner, aus demselben Grund
  // — den Treffpunkt der Dienstwoche leitet in der Regel der Kreisaufseher, und
  // der steht in keiner Personenliste. Nur ein Feld statt zweier: eine
  // Herkunftsversammlung hat er nicht, und Zeit und Ort stehen schon im Kopf.
  const fsFrei = sel.kind === 'fs'
  const fsInst = sel.kind === 'fs' ? state.fsWeeks[sel.wi]?.find((i) => i.id === sel.instId) : undefined
  // Vorbelegt nur, wenn dort schon Freitext steht. Gehört der Name einer
  // Person, wäre er hier ein Angebot, sie zu verdoppeln (wie beim Redner).
  const [externName, setExternName] = useState(fsInst?.lext ? current : '')
  // Das Feld liegt hinter einem Verweis unter der Liste — offen, wenn schon ein
  // Freitext dasteht; `getippt`, wenn der Verweis es eben geöffnet hat (dann
  // gehört die Schreibmarke hinein).
  const [extern, setExtern] = useState<'zu' | 'offen' | 'getippt'>(fsInst?.lext ? 'offen' : 'zu')
  const applyExtern = () => {
    const name = externName.trim()
    if (!name) {
      dispatch({ type: 'showToast', text: t.toastNameEingeben })
      return
    }
    dispatch({ type: 'assign', name, extern: true })
  }

  /*
   * **Gemerkt, nicht bei jedem Render neu.** Die Liste rechnet je Kandidat
   * Auslastung, Rangfolge und „zuletzt" über die geladenen Wochen — bei 300
   * Personen weit über hunderttausend Schritte. Ohne `useMemo` liefe das bei
   * jedem Buchstaben in der Suche und in den Freitext-Feldern.
   *
   * Neu gerechnet wird nur, wenn sich eines der Felder ändert, die sie liest
   * (`KandidatenDaten`) — nicht bei jedem Toast. Fehlt hier ein Feld, das dazu
   * kommt, meldet es der Typ.
   */
  const { weeks, persons, groups, services, fsWeeks, absences, lang, congregation } = state
  const candidates = useMemo(
    () => kandidaten({ weeks, persons, groups, services, fsWeeks, absences, lang, congregation }, sel, abwesend, t, tu),
    [weeks, persons, groups, services, fsWeeks, absences, lang, congregation, sel, abwesend, t, tu],
  )
  const gefiltert = suche.trim() ? candidates.filter((c) => nameTrifft(c.name, suche.trim())) : candidates
  const personen = !sel.groups && candidates.length > 0
  const notizen = sichtbareNotizen(state)
  // Gezählt wird, wer den Bereich hat — am Redner-Platz stehen statt dessen
  // die Ältesten und Dienstamtgehilfen (`kandidaten`), dort fehlt die Zahl.
  // Ebenso, wo der Platz keinen Bereich verlangt (Dienste am Gedächtnismahl).
  const mitBereich = personen && !guest && Boolean(sel.priv)
  const mitLast = candidates.some((c) => c.lastJeZusammenkunft !== undefined)

  /*
   * Entfernen setzt den Redner-Platz auf seinen Ausgangszustand zurück
   * (`guestBase` ist beim eigenen Redner „Gastredner"). Der leere Platz ist
   * damit wieder auswärtig — so kommt er aus dem Import, und so bleibt er von
   * der Auto-Zuteilung unberührt: den Redner vereinbart man, man verlost ihn
   * nicht.
   *
   * **Mit Rückfrage** (4.10.2026): Wer zugesagt hatte, bekommt sofort
   * „Zuteilung zurückgezogen" — ein Fehltipp ließe sich nicht zurückholen.
   *
   * **Mit dem Redner geht seine Versammlung** (`herkunft: ''`). Bis zum
   * 21.10.2026 blieb sie am leeren Platz stehen: Planen nannte ihn
   * „Gastredner · <Versammlung des Gegangenen>", und das Blatt bot sie dem
   * nächsten Gastredner an.
   */
  const freimachen = () =>
    dispatch(guest ? { type: 'assign', name: '', rolle: guestBase, herkunft: '' } : { type: 'assign', name: '' })

  const pick = (cand: Candidate) => {
    if (cand.absent) {
      dispatch({ type: 'showToast', text: fill(t.toastAbsentP, { name: cand.name }) })
      return
    }
    // Redner-Platz: eine Person aus dieser Liste ist per Definition eine der
    // eigenen Versammlung — die Zuteilung wird damit zum **eigenen Redner**.
    // Rolle „Redner" und `pid`; die fremde Herkunftsversammlung fällt weg
    // (`herkunft: ''` — bis zum 21.10.2026 fehlte es, und „Meine Aufgaben"
    // nannte den eigenen Redner „Redner · <Versammlung des Gastredners davor>").
    // Alles Weitere folgt daraus von selbst, weil „Redner" nicht in
    // `SKIP_ROLE` steht: Aufgabe, Bestätigung, Erinnerung, Auslastung.
    //
    // pid nur für echte Personen (nicht für die Gruppen-Rotation).
    const mitWeiter = weiter ? { weiter: true } : {}
    dispatch(
      guest
        ? { type: 'assign', name: cand.assignName, rolle: ROLE_OWN_SPEAKER, pid: cand.key, herkunft: '', ...mitWeiter }
        : { type: 'assign', name: cand.assignName, pid: sel.groups ? undefined : cand.key, ...mitWeiter },
    )
  }

  return (
    <>
      {aktuell && (
        <AktuellKarte
          aktuell={aktuell}
          gruppe={sel.groups}
          notiz={aktuell.pid ? notizen[aktuell.pid] : undefined}
          s89={s89}
          onS89={(payload) => dispatch({ type: 'openS89', payload })}
          onEntfernen={freimachen}
        />
      )}

      {guest && (
        <div className="sheet-guest">
          <input
            type="text"
            dir="auto"
            className="feld"
            placeholder={t.rednerNamePh}
            aria-label={t.rednerNamePh}
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
          />
          <input
            type="text"
            dir="auto"
            className="feld"
            placeholder={t.rednerVersPh}
            aria-label={t.rednerVersPh}
            value={guestCong}
            onChange={(e) => setGuestCong(e.target.value)}
          />
          <button type="button" className="knopf-pille" onClick={applyGuest}>
            {t.uebernehmenBtn}
          </button>
        </div>
      )}

      {/* Beim Redner steht der Freitext oben, also ist die Liste der andere
          Weg — und sagt das, statt noch einmal zu fragen, wer übernimmt. */}
      {personen && (
        <div className="zuteilen-suche">
          <label className="feld-marke" htmlFor={sucheId}>
            {guest ? t.oderPersonWaehlen : t.werUebernimmt}
          </label>
          <input
            id={sucheId}
            type="search"
            dir="auto"
            className="feld"
            placeholder={t.nameSuchen}
            value={suche}
            autoFocus={fokusAufSuche}
            onChange={(e) => setSuche(e.target.value)}
          />
        </div>
      )}

      {(mitBereich || mitLast) && (
        <div className="zuteilen-zaehler">
          <span>{mitBereich ? fill(t.mitBereichN, { n: candidates.length }) : ''}</span>
          {mitLast && <span>{fill(t.aufgabenInWochen, { w: LOAD_WEEKS })}</span>}
        </div>
      )}

      <div className="zuteilen-liste">
        {sel.groups && candidates.length === 0 && <KeineGruppeZurWahl sel={sel} onClose={onClose} />}
        {gefiltert.map((cand) => (
          <KandidatZeile
            key={cand.key}
            cand={cand}
            week={state.weeks[sel.wi]}
            // Wie in `pick`: Die Kennung ist eine Person, außer der Platz
            // rotiert unter den Gruppen (Reinigung) — eine Gruppe trägt keine Notiz.
            notiz={sel.groups ? undefined : notizen[cand.key]}
            geplant={sel.kind === 'fs' ? undefined : sel.tab}
            i18n={i18n}
            onClick={() => pick(cand)}
          />
        ))}
      </div>

      {/* Treffpunkt-Leiter von außerhalb (meist der Kreisaufseher): selten, also
          unter der Liste und hinter einem Verweis. Oben über der Suche hätte das
          Feld „Name" gestanden — wer suchen wollte, tippte hinein und trug einen
          Freitext statt der Person ein. */}
      {fsFrei && (
        <div className="zuteilen-extern">
          <button
            type="button"
            className="verweis-leise"
            aria-expanded={extern !== 'zu'}
            onClick={() => setExtern((jetzt) => (jetzt === 'zu' ? 'getippt' : 'zu'))}
          >
            {t.fsExternVerweis}
          </button>
          {extern !== 'zu' && (
            <div className="sheet-guest">
              <input
                type="text"
                dir="auto"
                className="feld"
                placeholder={t.personNameLbl}
                aria-label={t.personNameLbl}
                value={externName}
                autoFocus={extern === 'getippt'}
                onChange={(e) => setExternName(e.target.value)}
              />
              <button type="button" className="knopf-pille" onClick={applyExtern}>
                {t.uebernehmenBtn}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}

/**
 * **Keine Gruppe zur Wahl** an einem Gruppen-Platz (Reinigung).
 *
 * Ohne angelegte Gruppen blieb die Liste wortlos leer, während die
 * Auto-Zuteilung trotzdem „Gruppe 1…3" einträgt (feste Dreizahl in
 * planung/waehler.ts): Der Planer sah eine Zuteilung, die er nicht ändern konnte, und
 * nirgends einen Grund. Der Hinweis benennt mit `gruppenCard`, was fehlt, und
 * führt in die Einstellungen.
 *
 * Gibt es Gruppen, sind alle aus der Reinigung genommen (18.10.2026): Dann
 * steht „Gruppen: 0" da, wie unter der Reinigung in den Einstellungen, und der
 * Knopf öffnet gleich ihr Blatt (`openServiceSheet`) — dort schaltet man sie
 * wieder an. „Predigtdienstgruppen" hätte behauptet, es gäbe keine.
 *
 * Den Knopf bekommt nur, wer die Einstellungen sieht (`rechteVon`): Einen
 * Planer führte er ins Programm, Gruppen ändert nur der Admin (Review
 * 18.10.2026). Alle Texte gibt es schon in allen App-Sprachen.
 */
function KeineGruppeZurWahl({ sel, onClose }: { sel: SlotSelection; onClose: () => void }) {
  const { state, dispatch } = useApp()
  const { t, tu } = useT()
  const dienst = sel.kind === 'helper' && state.groups.length > 0 ? state.services.find((s) => s.key === sel.svc) : undefined
  const oeffnen = (): void => {
    onClose()
    dispatch(dienst ? { type: 'openServiceSheet', key: dienst.key } : { type: 'navigate', screen: 'einstellungen' })
  }
  return (
    <div className="sheet-empty">
      <div className="sheet-empty-label">{dienst ? fill(t.gruppenN, { n: 0 }) : t.gruppenCard}</div>
      {rechteVon(state).admin && (
        <button type="button" className="sheet-empty-action" onClick={oeffnen}>
          {dienst ? tu(dienst.name) : t.navEinstellungen} ›
        </button>
      )}
    </div>
  )
}

/**
 * Wer den Platz gerade hat: Punkt nach seiner Lage, der Name, darunter wie es
 * steht — bei einer Abwesenheit ihr Zeitraum. Daneben „Entfernen" (mit
 * Rückfrage) und bei einer Schulungsaufgabe der Weg zum S-89.
 */
function AktuellKarte({
  aktuell,
  gruppe,
  notiz,
  s89,
  onS89,
  onEntfernen,
}: {
  aktuell: AktuellerPlatz
  /** Der Platz rotiert unter den Gruppen (Reinigung) — dann steht dort ein Gruppenname. */
  gruppe: boolean
  /** Die Planer-Notiz dessen, der den Platz hat. */
  notiz: string | undefined
  s89: S89Payload | null
  onS89: (payload: S89Payload) => void
  onEntfernen: () => void
}) {
  const { state } = useApp()
  const i18n = useT()
  const { t } = i18n
  const { anzeige, abwesenheit } = aktuell
  const zeile = abwesenheit ? abwesendText(abwesenheit, t, state.lang) : (anzeige.hinweis ?? anzeige.status)
  const problem = anzeige.lage === 'problem'
  return (
    <div className="zuteilen-aktuell">
      <Punkt art={anzeige.lage} />
      <span className="zuteilen-aktuell-text">
        <span className="sr-only">{t.aktuellLbl} </span>
        <span className="zuteilen-name">
          <Name>{platzName(aktuell.name, gruppe, i18n)}</Name>
        </span>
        {zeile && <span className={problem ? 'zuteilen-info is-problem' : 'zuteilen-info'}>{zeile}</span>}
        <NotizZeile notiz={notiz} />
        {s89 && (
          <button type="button" className="verweis-leise zuteilen-s89" onClick={() => onS89(s89)}>
            {t.s89Open}
          </button>
        )}
      </span>
      <EntfernenKnopf
        className="knopf-pille zuteilen-entfernen"
        text={t.entfernen}
        frage={t.entfernenSicher}
        onEntfernen={onEntfernen}
      />
    </div>
  )
}

/** Ganze Klassennamen, damit eine Textsuche sie findet (`tests/css-klassen.test.ts`). */
const INFO_KLASSE = {
  problem: 'zuteilen-info is-problem',
  doppelt: 'zuteilen-info is-doppelt',
  leise: 'zuteilen-info',
} as const

/**
 * Was eine Zeile über die Person sagt — das Dringendste zuerst: abwesend
 * (mit Zeitraum), an diesem Tag schon dran, sonst wann zuletzt in diesem
 * Bereich und was am anderen Tag der Woche schon ansteht („So. Saalordner").
 * Wo es davon nichts gibt (Gruppen, Treffpunkte), die Stellung.
 */
function kandidatInfo(
  cand: Candidate,
  week: Week | undefined,
  i18n: I18n,
  { lang, congregation }: Pick<AppState, 'lang' | 'congregation'>,
): { text: ReactNode; ton: keyof typeof INFO_KLASSE } {
  const { t } = i18n
  if (cand.absent) {
    return { text: cand.abwesenheit ? abwesendText(cand.abwesenheit, t, lang) : t.abwesendChip, ton: 'problem' }
  }
  // Die Zuteilungen je in ihrer Sprache (`ZuteilungenText`): Programmpunkte in der der Versammlung.
  if (cand.today.length > 0) {
    return {
      text: (
        <>
          {t.sheetSchonHeute}: <ZuteilungenText liste={cand.today} />
        </>
      ),
      ton: 'doppelt',
    }
  }
  // Wer in den geladenen Wochen gar nicht dran war, bekommt keinen Zusatz
  // (T199): „länger nicht dran" stand an fast jedem Namen und unterschied nichts.
  const teile: ReactNode[] = []
  if (cand.zuletzt !== undefined && cand.zuletzt !== null) {
    const her = wochenHer(cand.zuletzt, lang)
    if (her) teile.push(fill(t.zuletztWann, { wann: her }))
  }
  if (cand.andererTag && week) {
    const tag = datumsFormat(lang, 'wochentagKurz').format(meetingDate(week, cand.andererTag.tab, congregation.times))
    teile.push(
      <>
        {tag} <ZuteilungenText liste={cand.andererTag.aufgaben} />
      </>,
    )
  }
  if (!teile.length) return { text: cand.sub, ton: 'leise' }
  return {
    text: teile.map((teil, i) => (
      <Fragment key={i}>
        {i > 0 && ' · '}
        {teil}
      </Fragment>
    )),
    ton: 'leise',
  }
}

function KandidatZeile({
  cand,
  week,
  notiz,
  geplant,
  i18n,
  onClick,
}: {
  cand: Candidate
  week: Week | undefined
  /** Die Planer-Notiz der Person — die Automatik liest sie nicht, hier steht sie vor dem Tipp. */
  notiz: string | undefined
  /** Die Zusammenkunft, deren Platz gerade besetzt wird — in der Auslastung mit Ring. */
  geplant: MeetingKey | undefined
  i18n: I18n
  onClick: () => void
}) {
  const { state } = useApp()
  const { t } = i18n
  const info = kandidatInfo(cand, week, i18n, state)
  return (
    <button type="button" className={cand.absent ? 'zuteilen-zeile is-abwesend' : 'zuteilen-zeile'} onClick={onClick}>
      <span className="zuteilen-zeile-text">
        <span className="zuteilen-name">
          {cand.name}
          {cand.vorschlag && <span className="zuteilen-vorschlag"> · {t.vorschlag}</span>}
        </span>
        <span className={INFO_KLASSE[info.ton]}>{info.text}</span>
        <NotizZeile notiz={notiz} />
      </span>
      {cand.lastJeZusammenkunft && <LastSpur wochen={cand.lastJeZusammenkunft} geplant={geplant} />}
    </button>
  )
}

/**
 * So viele Aufgaben stehen an einem Halt höchstens übereinander (die Höhe von
 * `.zuteilen-last` ist danach bemessen); die ganze Zahl sagt der Satz für
 * Vorleseprogramme.
 */
const LAST_STAPEL = 4

/**
 * Die Auslastung je Zusammenkunft, in der Bildsprache der Spur: je Woche des
 * Fensters eine kurze Strecke mit zwei Halten, links unter der Woche, rechts
 * das Wochenende — von zwei Wochen davor bis zwei danach. Eine Aufgabe färbt
 * ihren Halt, weitere stapeln sich darüber. Den Ring, mit dem die Spur den
 * laufenden Schritt zeigt, trägt der Halt der Zusammenkunft, die gerade
 * besetzt wird; ist er gefärbt, zählt dort schon eine Aufgabe — beim jetzigen
 * Inhaber auch dieser Platz selbst, den „An diesem Tag schon" in der Zeile
 * auslässt. Eine Woche, die es im Bestand nicht gibt, bleibt eine gestrichelte
 * Strecke ohne Halte, eine Zusammenkunft, die ausfällt, ein leerer Ring. Je
 * Woche zusammengefasst sähe man nicht, ob eine Aufgabe am Dienstag oder am
 * Sonntag liegt.
 *
 * Gezählt wird, was für diesen Platz zählt (`Candidate.lastJeZusammenkunft`):
 * Alle Punkte zusammen sind die Last, nach der „Automatisch" sortiert, und
 * erklären so die Reihenfolge. Für Vorleseprogramme steht sie als Satz mit der
 * Zahl.
 */
function LastSpur({
  wochen,
  geplant,
}: {
  wochen: NonNullable<Candidate['lastJeZusammenkunft']>
  geplant: MeetingKey | undefined
}) {
  const { t } = useT()
  const n = wochen.flatMap((woche) => woche ?? []).reduce<number>((summe, last) => summe + (last === 'aus' ? 0 : last), 0)
  const mitte = Math.floor(wochen.length / 2)
  return (
    <span className="zuteilen-last" role="img" aria-label={fill(t.aufgabenInW, { n, w: LOAD_WEEKS })}>
      {wochen.map((woche, wi) => (
        <span key={wi} className={woche ? 'zuteilen-last-woche' : 'zuteilen-last-woche is-fehlt'}>
          {MEETING_TABS.map((tab, ti) => {
            const last = woche?.[ti] ?? 0
            const anzahl = last === 'aus' ? 0 : Math.min(last, LAST_STAPEL)
            const klasse = [
              'zuteilen-last-halt',
              anzahl > 0 && 'is-voll',
              last === 'aus' && 'is-aus',
              wi === mitte && tab === geplant && 'is-geplant',
            ]
            return (
              <span key={tab} className={klasse.filter(Boolean).join(' ')}>
                <span className="zuteilen-last-knoten" />
                {Array.from({ length: Math.max(anzahl - 1, 0) }, (_, k) => (
                  <span key={k} className="zuteilen-last-punkt" />
                ))}
              </span>
            )
          })}
        </span>
      ))}
    </span>
  )
}
