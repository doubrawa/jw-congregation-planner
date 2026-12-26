import { useEffect, useState, type ReactNode } from 'react'
import { Zeichen, type ZeichenName } from '../bausteine/Zeichen'
import { kopfzeilenTag } from '../components/datum-anzeige'
import { useBackDismiss, zurueckWieDieTaste } from '../components/useBackDismiss'
import { DESKTOP_BREITE, WOCHEN_SPALTE_BREITE, useMedia } from '../components/useMedia'
import { displayName, initials } from '../data/helpers'
import { fromIso } from '../data/meeting-dates'
import { darfPlanen, erlaubteScreens, geplantesThema, rechteVon, themaVon } from '../data/rechte'
import { weiterePlaeneImMenue } from '../data/weitere-plaene'
import { vorzulegen } from './vorlegen'
import { AnsichtLeiste } from './AnsichtLeiste'
import { LOCALES } from '../i18n/langs'
import { fill, useT } from '../i18n/useT'
import type { Screen, Thema } from '../data/types'
import { AbsageBlatt } from '../aufgaben/AbsageBlatt'
import { TauschenBlatt } from '../tauschen/TauschenBlatt'
import { angebotZu } from '../aufgaben/angebot-auswahl'
import { UebernehmenBlatt } from '../aufgaben/UebernehmenBlatt'
import { AuswertungScreen } from '../auswertung/AuswertungScreen'
import { AufgabeBlatt } from '../aufgaben/AufgabeBlatt'
import { AufgabenScreen } from '../aufgaben/AufgabenScreen'
import { FreiePlaetzeScreen } from '../aufgaben/FreiePlaetzeScreen'
import { OeffnenBlatt } from '../aufgaben/OeffnenBlatt'
import { AbmeldenKnopf } from '../components/AbmeldenKnopf'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { LanguageSheet } from '../components/LanguageSheet'
import { HilfsdienstBlatt } from '../einstellungen/HilfsdienstBlatt'
import { S89Sheet } from '../components/S89Sheet'
import { EinstellungenScreen } from '../einstellungen/EinstellungenScreen'
import { anmeldungInAdresse } from '../login/anmelde-adresse'
import { LoginScreen } from '../login/LoginScreen'
import { DashboardScreen } from '../dashboard/DashboardScreen'
import { AlleGelesen } from '../mitteilungen/AlleGelesen'
import { MitteilungenScreen } from '../mitteilungen/MitteilungenScreen'
import { PersonenScreen } from '../personen/PersonenScreen'
import { AssignSheet } from '../planen/AssignSheet'
import { AutoErgebnisBlatt } from '../planen/AutoErgebnisBlatt'
import { PlanenScreen } from '../planen/PlanenScreen'
import { PlanungScreen, PlanungWochenScreen } from '../planen/PlanungScreen'
import { unteransichtDesPlans, zuteilenInSpalte } from '../planen/planen-raster'
import { ProfilScreen } from '../profil/ProfilScreen'
import { ProgrammScreen } from '../programm/ProgrammScreen'
import { useApp, type AppAction, type Toast } from './context'
import { neuLaden } from './neu-laden'
import { eigenePerson, rolleUndGruppe } from './eigene-person'
import { parseGoAbschnitt, parseGoTarget, type Abschnitt } from './deeplink'
import { loadAndHydrate } from './hydrate'
import { sichtbareMitteilungen } from './mitteilungen'
import { useAppSymbolZahl } from './useAppSymbolZahl'
import { useNachladenBeiRueckkehr } from './useNachladenBeiRueckkehr'
import { useKalendertag } from './useKalendertag'
import { BEREICHS_ZEICHEN, bereichsTitel, hatPlanungsWahl, planenTitel, zumAnsehen, zumPlanen, zurueckInDerPlanung } from './bereich'
import { Kopfzeile, PlanenKopf, UnterseiteKopf } from './Kopfzeile'
import { SchmaleLeiste, Schublade, Seitenmenue, type MenueAbschnitt, type MenueEintrag, type ProfilFuss } from './Menue'
import { Startbild } from './Startbild'
import { welcomeDecision } from './welcome'
import '../components/components.css'
import './shell.css'
import './rtl.css'

/**
 * App-Gerüst im neuen Design (T121): das Menü an der Seite — am Handy als
 * Schublade, am Tablet hochkant als schmale Leiste, ab 1180 px fest links —,
 * die Kopfzeile (am Handy beim Planen der Kopf des Planens, auf den
 * Mitteilungen und der Seite aller Wochen der Kopf mit Zurück), der Inhalt,
 * die Blätter und der Toast.
 * Login rendert ohne App-Chrome.
 */

/** Ziel eines Push-Klicks: der Screen und, wenn der Link einen nennt, ein Bereich darin. */
type Sprung = { screen: Screen; abschnitt: Abschnitt | null }

function sprungAus(input: string): Sprung | null {
  const screen = parseGoTarget(input)
  return screen ? { screen, abschnitt: parseGoAbschnitt(input) } : null
}

export function AppShell() {
  const { state, dispatch } = useApp()
  const i18n = useT()
  const { t } = i18n
  const desktop = useMedia(DESKTOP_BREITE)
  const wochenSpalte = useMedia(WOCHEN_SPALTE_BREITE)
  const isLogin = state.screen === 'login'
  const me = eigenePerson(state)
  // Der Kalendertag: Ob „Weitere Pläne" im Menü steht, hängt daran, ob ein Plan
  // noch läuft.
  const tag = useKalendertag()
  // Die Zahl offener Zusagen am Symbol der installierten App.
  useAppSymbolZahl()
  // Wer nach ein paar Minuten zurückkommt, sieht den frischen Stand.
  useNachladenBeiRueckkehr()
  // Das Menü als Schublade (Handy, Tablet hochkant) — am Desktop steht es fest.
  const [menuOpen, setMenuOpen] = useState(false)
  // Deep-Link aus einem Push-Klick (#go=<screen>): beim Start aus dem Hash, bei
  // schon offenem Fenster per Service-Worker-Nachricht. Angewandt erst nach Login.
  const [pendingNav, setPendingNav] = useState<Sprung | null>(() => sprungAus(location.hash))
  /*
   * **Zurück am Handy** (4.10.2026): Jeder Bildschirm außer Start ist eine
   * Ebene über Start. Zurück führt von dort zu Start, von Start aus verlässt es
   * die App — so halten es Android-Apps mit Seitenmenü. Reiter, Wochen und der
   * Schalter Ansehen/Planen sind keine Schritte: Die Ebene hängt nur daran, ob
   * man auf Start steht. Darüber liegen Unteransichten und Blätter.
   */
  useBackDismiss(
    !isLogin && state.screen !== 'start',
    () => dispatch({ type: 'navigate', screen: 'start' }),
    'bildschirm',
  )
  const navigate = (screen: Screen) => {
    setMenuOpen(false)
    dispatch({ type: 'navigate', screen })
  }

  const rechte = rechteVon(state)
  const navScreens = erlaubteScreens(rechte)
  const geplant = geplantesThema(rechte, state.tab)

  /*
   * **Zurück im Planen: dorthin, woher man kam.** Aus „Planung" führt Zurück
   * eine Ebene hinauf — von der Woche zu den Wochen, von dort zur Wahl, dann zu
   * Start —, von der Planungs-Karte auf Start (auch über „Alle Wochen") wieder
   * nach Start, aus der Ansicht („Planen" neben dem Titel) wieder in die
   * Ansicht; aus einer Mitteilung zu Start. Jede Ebene bringt ihren eigenen
   * Eintrag mit (`useBackDismiss`); Start ist die unterste, die des Bildschirms.
   * Der Pfeil im Kopf am Handy schließt, was die Zurück-Taste schlösse
   * (`zurueckWieDieTaste`).
   */
  const zurueck = zurueckInDerPlanung(state.screen, state.planenVon, state.wochenVon, rechte, wochenSpalte)
  const ueberDieWahl = zurueck === 'planung' || (zurueck === 'wochen' && state.wochenVon !== 'start')
  useBackDismiss(ueberDieWahl, () => navigate('planung'), 'unteransicht')
  useBackDismiss(zurueck === 'wochen', () => navigate('wochen'), 'unteransicht')
  useBackDismiss(state.screen === 'planen' && state.planenVon === 'ansicht', () => dispatch(zumAnsehen(geplant)), 'unteransicht')

  // Deep-Link-Hash beim Start entfernen (nur wenn es einer ist), damit ein
  // Reload nicht erneut springt — Debug-Hashes (#s=…) bleiben unberührt.
  useEffect(() => {
    // Den Zustand des Eintrags behalten: Er kann die Marke einer offenen Ebene
    // tragen (`useBackDismiss`), und ohne sie räumte deren Schließen nichts ab.
    if (parseGoTarget(location.hash)) history.replaceState(history.state, '', location.pathname + location.search)
  }, [])

  // Push-Klick auf ein bereits offenes Fenster → sw.js stellt das Ziel auf zwei
  // Wegen zu (siehe notificationclick): (a) per postMessage, (b) per
  // client.navigate, das nur den #go=-Hash setzt und hier als hashchange ankommt.
  useEffect(() => {
    const applyFrom = (input: string) => {
      const target = sprungAus(input)
      if (target) {
        setPendingNav(target)
        // #go= wieder aus der URL nehmen, damit ein Reload nicht erneut springt
        // — den Zustand des Eintrags dabei behalten (siehe oben).
        history.replaceState(history.state, '', location.pathname + location.search)
      }
    }
    const onHash = () => {
      // Ein Anmelde-Link oder Zettel-Code in die schon offene App — der
      // Messenger öffnet ihn oft im selben Tab, und dann wechselt nur der Hash.
      // Gelesen wird die Adresse beim Start (`anmelde-adresse.ts`), also neu
      // laden; sonst bliebe der Vorgänger angemeldet.
      if (anmeldungInAdresse(location.hash)) {
        void neuLaden()
        return
      }
      applyFrom(location.hash)
    }
    window.addEventListener('hashchange', onHash)

    const sw = navigator.serviceWorker
    const onMsg = (e: MessageEvent) => {
      if ((e.data as { type?: string })?.type === 'navigate') {
        applyFrom(String((e.data as { url?: string }).url ?? ''))
      }
    }
    sw?.addEventListener('message', onMsg)
    // Der Nachrichtenfluss von navigator.serviceWorker ist deaktiviert, solange
    // weder onmessage gesetzt noch startMessages() aufgerufen wurde. Ohne das
    // erreicht uns die postMessage aus sw.js (Push-Klick) nie.
    sw?.startMessages?.()
    return () => {
      window.removeEventListener('hashchange', onHash)
      sw?.removeEventListener('message', onMsg)
    }
  }, [])

  // Ziel anwenden, sobald eingeloggt (vorher zeigt die App den Login-Screen).
  // Nicht erreichbare Ziele (z. B. „planen" für Nicht-Planer) → „aufgaben".
  // Ein Deep-Link kommt aus einem Push-Klick → serverseitig hat sich etwas
  // geändert (Absage/Ersatz), also die Daten still nachladen, damit z. B. der
  // „Einspringen"-Bereich die neue Anfrage sofort zeigt. Nennt der Link einen
  // Bereich, springt der Screen dorthin, sobald er steht (T109).
  //
  // **Erst mit den Daten der Sitzung** (16.10.2026): `userId` setzt erst
  // `hydrate`, vorher kennt die App die Rechte nicht. Ein Planer, der bei
  // geschlossener App auf „nicht erreichbar" tippte (`#go=planen`), landete
  // sonst in „Meine Aufgaben" — das Ziel war schon vor dem Laden verbraucht.
  useEffect(() => {
    if (isLogin || !pendingNav || !state.userId || state.dataStatus !== 'ready') return
    const target = navScreens.includes(pendingNav.screen) ? pendingNav.screen : 'aufgaben'
    const abschnitt = target === pendingNav.screen ? pendingNav.abschnitt : null
    dispatch({ type: 'navigate', screen: target, ...(abschnitt ? { abschnitt } : {}) })
    setPendingNav(null)
    if (state.userId) void loadAndHydrate(dispatch, state.userId, { silent: true })
  }, [isLogin, pendingNav, navScreens, dispatch, state.userId, state.dataStatus])

  // Begrüßung nach dem Anmelden — erst, wenn feststeht, wen man vor sich hat
  // (Regel und Begründung: welcome.ts).
  useEffect(() => {
    const d = welcomeDecision(state.welcomePending, state.dataStatus, me?.fn)
    if (d === 'warten') return
    dispatch({ type: 'welcomeShown' })
    if (d !== 'verwerfen') dispatch({ type: 'showToast', text: fill(t.toastWillkommen, d) })
  }, [state.welcomePending, state.dataStatus, me, t, dispatch])

  // Die Meldung steht im Startbild und in der App an derselben Stelle (zweites
  // Kind des Fragments): Löst die App das Startbild ab, läuft sie nicht noch
  // einmal ein.
  const meldung = <Meldung toast={state.toast} onHandlung={dispatch} />

  // Erst prüfen, dann zeigen: Solange offen ist, ob jemand angemeldet ist
  // (`sitzungPruefen`), und solange die Daten kommen, steht das Startbild —
  // weder die Anmeldung noch eine App ohne Inhalt. Eine Meldung bleibt
  // sichtbar (ein Link, der nicht mehr gilt).
  if (state.sitzungPruefen || state.dataStatus === 'loading') {
    return (
      <>
        <Startbild />
        {meldung}
      </>
    )
  }

  /*
   * **Das Menü** (T121, entschieden am 11.10.2026): Eigenes oben, dann die
   * Versammlung mit ihren Bereichen — die öffnen immer zum Ansehen —, zuletzt
   * „Planen und verwalten" mit Planung, Auswertung, Personen und, nur für
   * Admins, den Einstellungen. Planen ist ein eigener Modus: über „Planen" am Titel eines
   * Bereichs oder über „Planung" hier.
   */
  const ansehenThema = state.screen === 'programm' ? themaVon(state.tab) : null
  const zuThema = (thema: Thema) => {
    setMenuOpen(false)
    dispatch(zumAnsehen(thema))
  }
  const eintrag = (screen: Screen, label: string, zeichen: ZeichenName): MenueEintrag => ({
    key: screen,
    label,
    zeichen,
    aktiv: state.screen === screen,
    onClick: () => navigate(screen),
  })
  const themaEintrag = (thema: Thema): MenueEintrag => ({
    key: thema,
    label: bereichsTitel(t, thema),
    zeichen: BEREICHS_ZEICHEN[thema],
    aktiv: ansehenThema === thema,
    onClick: () => zuThema(thema),
  })
  // „Planung" zeigt zuerst die Wahl, was man plant (T144). Der Gruppenaufseher
  // plant allein die Treffpunkte seiner Gruppe — ohne Wahl gleich hinein.
  const planung: MenueEintrag[] = darfPlanen(rechte, 'predigtdienst')
    ? [
        {
          key: 'planung',
          label: t.dashPlanung,
          zeichen: 'planung',
          aktiv: state.screen === 'planen' || state.screen === 'planung' || state.screen === 'wochen',
          onClick: () => {
            setMenuOpen(false)
            dispatch(hatPlanungsWahl(rechte) ? { type: 'navigate', screen: 'planung' } : zumPlanen('predigtdienst'))
          },
        },
      ]
    : []
  // Die Auswertung der Zuteilungen (T126) gleich nach der Planung — für Admin und Planer.
  const auswertung: MenueEintrag[] = navScreens.includes('auswertung') ? [eintrag('auswertung', t.navAuswertung, 'auswertung')] : []
  const verwaltung = (['personen', 'einstellungen'] as const)
    .filter((s) => navScreens.includes(s))
    .map((s) => (s === 'personen' ? eintrag(s, t.navPersonen, 'personen') : eintrag(s, t.navEinstellungen, 'einstellungen')))
  const weiterePlaeneSichtbar = weiterePlaeneImMenue({
    plaene: state.plaene,
    zuteilen: rechte.zuteilen,
    heute: fromIso(tag),
  })
  const aufgaben: MenueEintrag = {
    ...eintrag('aufgaben', t.navAufgabenLong, 'aufgaben'),
    kurz: t.navAufgaben,
    zahl: state.myTasks.filter((a) => a.status === 'offen').length,
  }
  // Was man übernehmen kann, gleich unter den eigenen Aufgaben (T134) — die
  // Zahl nennt Ersatzgesuche und freie Plätze zusammen.
  const freie: MenueEintrag = {
    ...eintrag('freie', t.freiePlaetzeTitle, 'frei'),
    zahl: state.substituteReqs.length + state.offenePlaetze.length,
  }
  const ungelesen = sichtbareMitteilungen(state.notifs, rechte.zuteilen).filter((n) => !n.read).length
  const abschnitte = (mitteilungen: MenueEintrag[]): MenueAbschnitt[] => [
    { key: 'eigenes', titel: null, eintraege: [eintrag('start', t.navStart, 'start'), aufgaben, freie, ...mitteilungen] },
    {
      key: 'versammlung',
      titel: t.versammlungLbl,
      eintraege: [
        themaEintrag('zusammenkuenfte'),
        themaEintrag('predigtdienst'),
        // Weitere Pläne (T120, Phase 5): für Admin und Planer immer, sonst
        // erst, wenn es etwas anzusehen gibt — ein leerer Bereich wäre nur eine
        // Sackgasse.
        ...(weiterePlaeneSichtbar ? [themaEintrag('weitere')] : []),
      ],
    },
    ...(planung.length + auswertung.length + verwaltung.length > 0
      ? [{ key: 'planen-verwalten', titel: t.navPlanenVerwalten, eintraege: [...planung, ...auswertung, ...verwaltung] }]
      : []),
  ]
  // Am Desktop gibt es keine Kopfzeile mit Glocke: Die Mitteilungen stehen in
  // der Leiste (entschieden am 12.10.2026). Am Handy und am Tablet führt die
  // Glocke dorthin.
  const glockeEintrag: MenueEintrag = { ...eintrag('mitteilungen', t.mitteilungen, 'glocke'), zahl: ungelesen }
  const versammlung = state.congregation.name.trim()
  const profil: ProfilFuss = {
    kuerzel: me ? initials(me) : '–',
    name: me ? displayName(me) : '',
    unterzeile: [t.navProfil, ...rolleUndGruppe(state, i18n)].join(' · '),
    aktiv: state.screen === 'profil',
    onClick: () => navigate('profil'),
  }
  /*
   * **Am Handy ein Kopf je Seite.** Beim Planen aus der Ansicht trägt ihn der
   * Kopf des Planens mit „Fertig"; kam das Planen von der Wahl, den Wochen oder
   * von Start, ist es eine Unterseite mit Zurück. In einer Unteransicht des Plans
   * („Woche einrichten", die Zusagen der Woche) trägt der Kopf deren Titel, und
   * Zurück führt in den Plan — ein zweiter Kopf darunter mit einem dritten
   * Ausgang fällt am Handy weg (`UnteransichtKopf` mit `abTablet`).
   */
  const unteransichtImPlan = state.screen === 'planen' && unteransichtDesPlans(state.tab, rechte)
  const planenKopf = state.screen === 'planen' && zurueck === null && !unteransichtImPlan
  const unterseite = state.screen === 'mitteilungen' || zurueck !== null || unteransichtImPlan
  const unterseiteTitel = unteransichtImPlan
    ? state.tab === 'edit'
      ? t.wocheEinrichten
      : t.spurZusagen
    : !zurueck
      ? undefined
      : state.screen === 'wochen'
        ? bereichsTitel(t, 'zusammenkuenfte')
        : planenTitel(t, geplant)
  const menue = abschnitte([])
  // Texte für die Error Boundaries: die Klasse kann useT() nicht aufrufen.
  const fehlerTexte = { titel: t.errTitel, text: t.errText, aktion: t.offlineRetry }
  const meineAufgabe = state.myTasks.find((task) => task.id === state.myTaskId)
  const abzusagen = state.myTasks.find((task) => task.id === state.absageId)
  const zuTauschen = state.myTasks.find((task) => task.id === state.tauschId)
  const zuUebernehmen = state.uebernehmen && angebotZu(state.uebernehmen, state)
  // Am Desktop teilt die Spalte neben dem Plan zu — dafür kein Blatt darüber.
  const zuteilenBlatt = state.slotSel && !zuteilenInSpalte(state, desktop) ? state.slotSel : null
  /** Ein Blatt in seiner eigenen Fehlergrenze (siehe unten). */
  const blatt = (inhalt: ReactNode) => <ErrorBoundary {...fehlerTexte}>{inhalt}</ErrorBoundary>

  return (
    <>
      <div className="rahmen">
        {!isLogin && (
          <>
            <aside className="leiste">
              <Seitenmenue abschnitte={abschnitte([glockeEintrag])} versammlung={versammlung} profil={profil} />
            </aside>
            <SchmaleLeiste
              abschnitte={menue}
              profil={profil}
              menueOffen={menuOpen}
              onMenue={() => setMenuOpen(true)}
            />
          </>
        )}

        <main className="app-main">
          {isLogin ? (
            <LoginScreen />
          ) : (
            <>
              {planenKopf && (
                <PlanenKopf titel={planenTitel(t, geplant)} onBeenden={() => dispatch(zumAnsehen(geplant))} />
              )}
              {unterseite && (
                <UnterseiteKopf titel={unterseiteTitel} onZurueck={zurueckWieDieTaste}>
                  {state.screen === 'mitteilungen' && ungelesen > 0 && <AlleGelesen className="unterseitenkopf-aktion" />}
                </UnterseiteKopf>
              )}
              {/* Die Versammlung im Kopf, nicht die Wortmarke (T107); solange
                  keine geladen ist (Konto ohne Versammlung, Ladefehler), steht
                  der Produktname da, damit der Kopf nicht leer bleibt. */}
              <Kopfzeile
                datum={kopfzeilenTag(fromIso(tag), state.lang)}
                versammlung={versammlung ? fill(t.congLabel, { name: versammlung }) : 'Versammlung.app'}
                ungelesen={ungelesen}
                menueOffen={menuOpen}
                amHandyErsetzt={planenKopf || unterseite}
                onMenue={() => setMenuOpen(true)}
                onGlocke={() => navigate('mitteilungen')}
              />

              <OfflineBanner />
              <SpeicherFehlerBanner />
              <BescheidSagenBanner />
              <AnsichtLeiste />

              {/* `key` am Screen: nach einem Fehler hängt der nächste
                  Screenwechsel eine frische Boundary ein — sonst bliebe der
                  Auffangbereich bis zum Neuladen stehen. */}
              <div className="app-content">
                <ErrorBoundary key={state.screen} {...fehlerTexte}>
                  <Content />
                </ErrorBoundary>
              </div>

              {menuOpen && (
                <Schublade abschnitte={menue} versammlung={versammlung} profil={profil} onSchliessen={() => setMenuOpen(false)} />
              )}
            </>
          )}

          {/*
            Jedes Blatt in seiner **eigenen** Fehlergrenze: Ein Fehler darin lässt
            die App darunter stehen, und das nächste Öffnen beginnt frisch — die
            Grenze geht mit dem Blatt.

            Bis zum 12.10.2026 stand eine gemeinsame Grenze um alle Blätter, mit
            dem obersten als `key`. Lagen zwei übereinander (S-89 über dem
            Zuteilen, Absagen über dem Blatt beim Öffnen), hängte jeder Wechsel
            des obersten auch das untere neu ein: Es verlor seinen
            Verlaufseintrag, und schloss das obere per Escape, bekam das untere
            mitten in derselben Taste einen frischen `CloseWatcher` — der die
            Taste ein zweites Mal verarbeitete und es gleich mit schloss.
          */}
          {/* Darüber das Zuteilen: „Zuteilen" an einem offen gebliebenen Platz kommt danach hierher zurück. */}
          {state.autoErgebnis &&
            blatt(<AutoErgebnisBlatt ergebnis={state.autoErgebnis} inSpalte={zuteilenInSpalte(state, desktop)} />)}
          {zuteilenBlatt && blatt(<AssignSheet sel={zuteilenBlatt} oben={state.autoErgebnis !== null} />)}
          {state.langSheetOpen && blatt(<LanguageSheet />)}
          {state.svcSheet && blatt(<HilfsdienstBlatt svcKey={state.svcSheet} />)}
          {state.s89 && blatt(<S89Sheet payload={state.s89} />)}
          {meineAufgabe && blatt(<AufgabeBlatt task={meineAufgabe} />)}
          {state.confirmOpen && vorzulegen(state.myTasks, state.substituteReqs) && blatt(<OeffnenBlatt />)}
          {/* Nach dem Blatt beim Öffnen: „Ich kann nicht" darin legt sich darüber. */}
          {abzusagen && blatt(<AbsageBlatt key={abzusagen.id} task={abzusagen} />)}
          {zuTauschen && blatt(<TauschenBlatt key={zuTauschen.id} task={zuTauschen} />)}
          {/* Wie das Absagen über dem Blatt beim Öffnen — und nur, solange es noch angeboten wird. */}
          {zuUebernehmen && blatt(<UebernehmenBlatt key={state.uebernehmen?.key} angebot={zuUebernehmen} />)}
        </main>
      </div>
      {meldung}
    </>
  )
}

/**
 * Die Meldung unten. Die Live-Region steht immer im Dokument und tauscht nur
 * ihren Inhalt: Eine erst mit dem Text eingehängte Region sagen
 * Vorleseprogramme nicht zuverlässig an (T187). Die Meldung selbst trägt `key`
 * je Meldung — eine neue läuft frisch ein.
 *
 * Trägt sie eine Handlung („Rückgängig" nach dem Bestätigen), steht der Knopf
 * daneben; sein Tipp schickt die Aktion ab, und deren Meldung löst diese ab.
 */
function Meldung({ toast, onHandlung }: { toast: Toast | null; onHandlung: (aktion: AppAction) => void }) {
  const handlung = toast?.handlung
  return (
    <div className="toast-region" role="status">
      {toast && (
        <div key={toast.id} className={handlung ? 'toast mit-handlung' : 'toast'}>
          <span>{toast.text}</span>
          {handlung && (
            <button type="button" className="toast-handlung" onClick={() => onHandlung(handlung.aktion)}>
              {handlung.text}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * **Ohne Konto einen Platz verloren** — niemand außer dem Planer kann es der
 * Person sagen. Steht, bis er sie schließt, auch bei vielen Namen.
 */
function BescheidSagenBanner() {
  const { state, dispatch } = useApp()
  const { t } = useT()
  if (state.bescheidSagen.length === 0) return null
  return (
    <StehendeLeiste onSchliessen={() => dispatch({ type: 'bescheidSagenWeg' })}>
      <div className="offline-banner-text" dir="auto">
        {fill(t.planSendenOhneKonto, { namen: state.bescheidSagen.join(' · ') })}
      </div>
    </StehendeLeiste>
  )
}

/**
 * Eine Leiste, die steht, bis man sie schließt — gebaut wie das Offline-Banner.
 * `role="alert"`: Sie sagt etwas, das dem eben Gemeldeten widerspricht.
 */
function StehendeLeiste({ fehler = false, onSchliessen, children }: { fehler?: boolean; onSchliessen: () => void; children: ReactNode }) {
  const { t } = useT()
  return (
    <div className={fehler ? 'offline-banner is-fehler' : 'offline-banner'} role="alert">
      <Zeichen name="warnung" />
      <div className="offline-banner-inhalt">{children}</div>
      <button type="button" className="rund-knopf" aria-label={t.a11yClose} onClick={onSchliessen}>
        <Zeichen name="kreuz" />
      </button>
    </div>
  )
}

/**
 * **Eine Änderung ist nicht gespeichert** (T187) — stehend, bis man neu lädt
 * oder es schließt. Das eben Gemeldete („Danke!", „Zugeteilt") stimmt damit
 * nicht mehr.
 */
function SpeicherFehlerBanner() {
  const { state, dispatch } = useApp()
  const { t } = useT()
  if (!state.speicherFehler) return null
  return (
    <StehendeLeiste fehler onSchliessen={() => dispatch({ type: 'speicherFehlerWeg' })}>
      <div className="offline-banner-text">
        <strong>{t.speicherFehlerBanner}</strong>
        <div className="offline-banner-hint">{fill(t.speicherFehlerHint, { knopf: t.offlineRetry })}</div>
      </div>
      <button type="button" className="knopf-pille" onClick={() => location.reload()}>
        {t.offlineRetry}
      </button>
    </StehendeLeiste>
  )
}

/**
 * Hinweis auf den Offline-Stand: die Daten stammen aus der Momentaufnahme
 * (lib/snapshot.ts), sind also möglicherweise veraltet und nicht änderbar.
 * „Neu laden" holt sie, sobald wieder Netz da ist.
 *
 * Steht der Stand nur, weil die Daten bei bestehendem Netz auf sich warten
 * lassen (`staleLangsam`), heißt es „Verbindung langsam" statt „Offline"
 * (19.10.2026) — meldet das Gerät inzwischen kein Netz mehr, wieder „Offline".
 */
function OfflineBanner() {
  const { state } = useApp()
  const { t } = useT()
  if (state.staleAt === null) return null
  const langsam = state.staleLangsam && navigator.onLine !== false

  const when = new Date(state.staleAt)
  const opts: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }
  let stamp: string
  try {
    // Über LOCALES — dieselbe Tabelle wie Countdown, Wochentagsnamen und das
    // Datum im Kopf des Start-Bildschirms. Hier stand als einzige Stelle der
    // App der nackte Sprachcode.
    //
    // **Kein gemessener Unterschied**, und das ist der ehrliche Stand: Intl
    // löst die Abweichler von selbst auf (`tl` → `fil`, `no` → `nb`), und für
    // dieses rein numerische Format kam derselbe Text heraus — nachgemessen am
    // 25.8.2026 über alle 34 Sprachen. Die Zeile bleibt trotzdem, weil sie eine
    // zweite Quelle für dieselbe Zuordnung beseitigt: `LOCALES` trägt die
    // bewussten Entscheidungen (`sr-Latn-RS` statt kyrillisch, `zh-CN`,
    // `fil-PH`), und die gelten dann auch hier, sobald jemand das Format
    // ausschreibt oder eine Sprache dazukommt, die Intl nicht selbst auflöst.
    stamp = when.toLocaleString(LOCALES[state.lang] ?? state.lang, opts)
  } catch {
    stamp = when.toLocaleString(undefined, opts) // unbekanntes Sprach-Tag
  }

  return (
    <div className="offline-banner" role="status">
      <Zeichen name="wolke" />
      {/* Text und Knopf in einem umbrechenden Behälter: Bei großer Schrift
          rückt „Neu laden" unter den Text, statt ihn in eine Spalte von drei
          Wörtern zu drücken (19.10.2026, mit „Verbindung langsam"). */}
      <div className="offline-banner-inhalt">
        <div className="offline-banner-text">
          <strong>{fill(langsam ? t.offlineLangsam : t.offlineBanner, { m: stamp })}</strong>
          <div className="offline-banner-hint">{t.offlineBannerHint}</div>
        </div>
        <button type="button" className="knopf-pille" onClick={() => location.reload()}>
          {t.offlineRetry}
        </button>
      </div>
    </div>
  )
}

/**
 * Inhalt der App-Spalte: bei aktivem Supabase erst der Ladezustand / Sonder-
 * fälle (kein Mitglied, leere Versammlung, Fehler), sonst der aktive Screen.
 */
function Content() {
  const { state } = useApp()

  // Solange die Daten kommen, steht das Startbild statt der App (oben). Ein
  // Konto ohne Versammlung kommt gar nicht bis hier: Es wird abgemeldet
  // (`hydrate.ts`, 21.10.2026).
  if (state.dataStatus === 'error') return <StatusView kind="error" />
  // Die leere Versammlung ist für den Verkündiger eine Sackgasse, für den
  // Planer der Anfang: Er füllt sie über Personen und „Nächste Woche
  // importieren" — und der Hinweis „wende dich an einen Koordinator" meinte ihn.
  if (state.dataEmpty && !rechteVon(state).zuteilen) return <StatusView kind="empty" />

  return <ActiveScreen screen={state.screen} />
}

/** Sonderfälle der Datenanbindung. */
function StatusView({ kind }: { kind: 'error' | 'empty' }) {
  const { state, dispatch } = useApp()
  const { t } = useT()

  const retry = () => {
    if (state.userId) void loadAndHydrate(dispatch, state.userId)
  }

  return (
    <section className="screen status-view">
      {kind === 'error' && (
        <>
          <h1 className="status-title">{t.stFehler}</h1>
          <p className="status-text">{t.stFehlerText}</p>
          <button type="button" className="btn-primary status-btn" onClick={retry}>
            {t.stErneut}
          </button>
        </>
      )}

      {/*
        Eine Versammlung wird vom Administrator angelegt (scripts/
        versammlung-anlegen.mjs) — mit einem Planer und den Standard-Diensten,
        aber **ohne Woche**. Ist hier gar nichts da, ist das Skript nicht
        gelaufen; ein Knopf „Demo-Daten laden" stand hier bis zum 13.8.2026 und
        füllte vier erfundene Wochen ein, die der Planer erst wegräumen musste.
      */}
      {kind === 'empty' && (
        <>
          <h1 className="status-title">{t.stLeer}</h1>
          <p className="status-text">{t.stLeerText}</p>
        </>
      )}

      {/*
        Abmelden, wo das Profil nicht erreichbar ist: Statt jedes Bildschirms
        steht hier diese Seite. Bis zum 4.10.2026 war „Abmelden" im Menü der
        Weg hinaus — wer mit dem falschen Konto angemeldet war oder vor einer
        leeren Versammlung stand, säße ohne ihn fest.
      */}
      <AbmeldenKnopf className="btn-outline status-btn" />
    </section>
  )
}

function ActiveScreen({ screen }: { screen: Screen }) {
  switch (screen) {
    case 'start':
      return <DashboardScreen />
    case 'programm':
      return <ProgrammScreen />
    case 'aufgaben':
      return <AufgabenScreen />
    case 'freie':
      return <FreiePlaetzeScreen />
    case 'mitteilungen':
      return <MitteilungenScreen />
    case 'planen':
      return <PlanenScreen />
    case 'planung':
      return <PlanungScreen />
    case 'wochen':
      return <PlanungWochenScreen />
    case 'auswertung':
      return <AuswertungScreen />
    case 'personen':
      return <PersonenScreen />
    case 'einstellungen':
      return <EinstellungenScreen />
    case 'profil':
      return <ProfilScreen />
    case 'login':
      return null // Login rendert außerhalb von ActiveScreen
  }
}
