/**
 * DE-Basiswörterbuch (v3): alle UI-Schlüssel auf Deutsch — Quelle für den
 * Dict-Typ und Basis der Fallback-Kette (DE ← EN ← Sprache, siehe ui.ts).
 * `{n}` / `{name}` / `{m}` sind Platzhalter.
 */

export const DE = {
    congLabel: 'Versammlung {name}',
    navStart: 'Start', navAufgaben: 'Aufgaben', navAufgabenLong: 'Meine Aufgaben',
    navPersonen: 'Personen', navEinstellungen: 'Einstellungen',
    navProfil: 'Profil', menueLbl: 'Menü',
    // Hauptmenü nach Themen (T120): das Thema „Zusammenkünfte", die Überschrift
    // des Admin-Abschnitts und die erste Stellung des Schalters Ansehen/Planen.
    navZusammenkuenfte: 'Zusammenkünfte', navVerwaltung: 'Verwaltung', ansehen: 'Ansehen',
    abmelden: 'Abmelden', rolleKoordinator: 'Admin', rolleVerkuendiger: 'Verkündiger',
    // Unter dem Namen in der Seitenleiste (5.10.2026): Wer eine Gruppe leitet, darf
    // ihre Treffpunkte ändern und senden — „Verkündiger" sagte das nicht. Die
    // Wörter wie `aufseherLbl`/`gehilfeLbl`, gemessen am Wachtturm Juni 2026.
    rolleGruppenaufseher: 'Gruppenaufseher', rolleGehilfe: 'Gehilfe',
    // Die Rechte-Stufe zwischen Verkündiger und Admin (4.10.2026): teilt zu und
    // sendet, ändert die Pläne aber nicht. Steht im Kopf und als Schalter unter
    // „Feste Rollen".
    rollePlaner: 'Planer',
    // Zwei-Tipp-Bestätigung beim Abmelden (AbmeldenKnopf), wie `loeschenSicher`.
    abmeldenSicher: 'Wirklich abmelden?',
    // Offline-Stand (lib/snapshot.ts): {m} = Zeitpunkt der Momentaufnahme
    offlineBanner: 'Keine Verbindung · Stand von {m}', offlineBannerHint: 'Nur lesen — keine Änderungen möglich', offlineLangsam: 'Verbindung langsam · Stand von {m}',
    offlineReadOnly: 'Keine Verbindung – ändern geht erst wieder mit Internet',
    offlineRetry: 'Neu laden',
    anmeldungOhneDb: 'Ohne Datenbank · Anmelden ist nur nachgestellt',
    // Anmelden per Link (T121, Phase 8): kein Kennwort, ein Link per Nachricht
    // oder ein Zettel mit QR-Code und Code — E-Mail-Adressen speichert die App
    // seit dem 31.10.2026 nicht mehr. `anmeldenTitel` ist die Überschrift,
    // `anmeldenKnopf` der Knopf — in manchen Sprachen zwei Wortformen.
    // „Code eintippen" steht in der Nachricht (`linkNachrichtText`) und auf dem
    // Zettel als zitierter Knopf: Beide müssen ihn wörtlich so nennen.
    anmeldenTitel: 'Anmelden', anmeldenKnopf: 'Anmelden',
    ohnePasswort: 'Ein Passwort gibt es nicht. Hast du einen Link von den Ältesten bekommen, tippe einfach darauf.',
    linkSenden: 'Link senden',
    zettelHinweis: 'Scanne den QR-Code auf deinem Zettel oder tippe den Code darunter ein. Ist der Zettel weg, bekommst du von den Ältesten einen neuen.',
    // Wo die App nicht scannt (Desktop, ohne Kamera): nur das Eintippen, das Scannen geht mit dem Handy.
    zettelHinweisTippen: 'Tippe den Code von deinem Zettel ein. Ist der Zettel weg, bekommst du von den Ältesten einen neuen. Am Handy scannst du einfach den QR-Code.',
    zettelScannen: 'Zettel scannen', codeEintippen: 'Code eintippen', mitCodeAnmelden: 'Mit Code anmelden',
    codeLbl: 'Code', codeHinweis: 'Der Code steht auf deinem Zettel unter dem QR-Code.',
    // Vor der Prüfung des getippten Codes; danach heißt der Knopf `anmeldenKnopf`.
    codeWeiter: 'Weiter',
    // Ein Tipp auf „Weiter" mit unvollständigem Code: {m} die Länge des Codes,
    // {n} was noch fehlt — hinter einem Doppelpunkt: „es fehlen noch 1" wäre falsch.
    codeUnvollstaendig: 'Der Code hat {m} Zeichen – noch zu tippen: {n}',
    codePasst: 'Der Code passt',
    codeNichtDu: 'Das bist nicht du? Dann frag bitte in deiner Versammlung nach.',
    // Ein Zettel-Code, während schon jemand angemeldet ist (`ZettelFrage`).
    zettelGehoert: 'Der Zettel gehört {name}',
    zettelAnmelden: 'Als {name} anmelden',
    zettelBleiben: 'Als {name} angemeldet bleiben',
    zettelBleibenOhneName: 'Angemeldet bleiben',
    zettelKeinNetz: 'Gerade gibt es keine Verbindung. Deshalb lässt sich nicht prüfen, wem der Zettel gehört.',
    codeUnbekannt: 'Diesen Code gibt es nicht. Prüfe ihn bitte noch einmal.',
    codeAbgelaufen: 'Dieser Code gilt nicht mehr. Einen neuen zeigt das Profil auf einem angemeldeten Gerät — sonst frag die Ältesten.',
    angemeldetBleiben: 'Danach bleibst du auf diesem Gerät angemeldet.',
    linkUngueltig: 'Dieser Link gilt nicht mehr. Frag die Ältesten nach einem neuen.',
    anmeldenFehler: 'Die Anmeldung hat nicht geklappt. Versuche es bitte noch einmal.',
    zuVieleVersuche: 'Zu viele Versuche. Versuche es in einer Stunde noch einmal.',
    scannenHinweis: 'Halte den QR-Code auf deinem Zettel vor die Kamera.',
    kameraFehlt: 'Die Kamera lässt sich nicht öffnen. Tippe den Code stattdessen ein.',
    scanFremd: 'Das ist kein Anmelde-Zettel dieser App.',
    // Link und Code als Nachricht („Teilen"/„Kopieren"). {versammlung} ist der
    // Name der Versammlung, {datum} der letzte Tag, an dem der Link gilt (aus
    // `Intl`), {code} der Code zum Eintippen: Auf dem iPhone öffnet der Link
    // Safari, nie die App vom Home-Bildschirm — dort hilft nur der Code.
    // Der Text bleibt kurz und nennt den Home-Bildschirm nicht (Betreiber): Der
    // Link meldet an, den Code gibt man ein, wenn die App danach fragt. Der
    // Titel geht mit dem Teilen des Geräts (`linkNachricht` in
    // personen/link-nachricht.ts).
    linkNachrichtTitel: 'Dein Zugang zur Versammlung {versammlung}',
    linkNachrichtText: 'Hallo {name},\n\nöffne diesen Link, um bei Versammlung.app der Versammlung {versammlung} mitzumachen:\n{url}\n\nFragt die App nach einem Code, tippe auf „Code eintippen“ und gib ihn ein:\n{code}\n\nLink und Code gelten bis {datum} und nur für dich.',
    nurMitglieder: 'Zugang nur für Mitglieder der Versammlung',
    // Anmeldeseite (T113): wofür die App da ist, und der Weg zum Betreiber für
    // eine neue Versammlung. Die Adresse selbst steht in login/kontakt.ts.
    appZweck: 'Zusammenkünfte planen, Aufgaben verteilen, die Versammlung verwalten.',
    versammlungAnfragen: 'Neue Versammlung anfragen:', anfrageBetreff: 'Neue Versammlung: Versammlung.app',
    mitteilungen: 'Mitteilungen', neuN: 'Neu: {n}', alleGelesen: 'Alle gelesen', alleLoeschen: 'Alle löschen',
    keineMitteilungen: 'Keine Mitteilungen',
    // Die beiden Abschnitte der Mitteilungen (T121): ungelesen, schon gelesen.
    mitteilungenNeu: 'Neu', mitteilungenFrueher: 'Früher',
    aktuelleWoche: 'Aktuelle Woche', tabMid: 'Zusammenkunft unter der Woche', tabWe: 'Zusammenkunft am Wochenende',
    // Kurzlabel der Programm-/Planen-Reiter: „Versammlung <Wochentag>"
    // Treffpunkte (Zusammenkünfte für den Predigtdienst)
    tabFs: 'Predigtdienst', fsShort: 'Treffpunkte',
    fsVers: 'Versammlungstreffpunkt', fsKeine: 'Keine Treffpunkte in dieser Woche.',
    privTreffpunkt: 'Treffpunkte leiten',
    // Der Aufgabenbereich „Trolley" (T121, Phase 7; davor „Öffentliches
    // Zeugnisgeben" mit Stand und Schicht). Der Schlüssel ist geblieben: Er
    // steht als `zeugnis` in `persons.priv` jeder Person.
    privZeugnis: 'Trolley',
    fsNurWoche: 'Änderungen hier gelten nur für diese Woche.',
    fsLeiterLbl: 'Treffpunkt-Leiter',
    // Dasselbe Wort als Rolle **einer** Aufgabe („Meine Aufgaben", Glocke, Push).
    // Im Deutschen gleich lautend, in den anderen Sprachen nicht: `fsLeiterLbl`
    // beschriftet die Zeile „Automatisch zuteilen" und steht dort im Plural.
    fsLeiterRolle: 'Treffpunkt-Leiter',
    fsOrtPh: 'Ort (z. B. Königreichssaal)',
    // Treffpunkte planen (T121, Entwurf `GTreffpunktePlanen`): der Knopf unter
    // den Tagen und der Titel seines Blatts. `ortLbl` und `hinzufuegenKnopf`
    // sind allgemein, für jedes Blatt mit Ort bzw. Anlegen.
    fsFuerDieseWoche: 'Treffpunkt für diese Woche', ortLbl: 'Ort', hinzufuegenKnopf: 'Hinzufügen',
    fsFuerJedeWoche: 'Treffpunkt für jede Woche', haeufigkeitLbl: 'Häufigkeit',
    toastFsAdd: 'Treffpunkt hinzugefügt', toastFsDel: 'Treffpunkt entfernt',
    // Die Reiter des Predigtdienstes beim Planen (T120). Nicht `fsShort`: Das
    // steht in vielen Sprachen gleich wie `tabFs` („Field Service") und hieße
    // dort unter dem Thema noch einmal genauso.
    fsTreffpunkteTab: 'Treffpunkte', fsGrundplan: 'Grundplan',
    fsGrundDesc: 'Regelmäßige Zeiten und Orte. Änderungen setzen die Wochenpläne neu auf; einzelne Wochen passt du unter „Treffpunkte“ an.',
    fsFreqW: 'Jede Woche', fsFreqM1: 'Jeden 1. im Monat', fsFreqM2: 'Jeden 2. im Monat',
    fsFreqM3: 'Jeden 3. im Monat', fsFreqM4: 'Jeden 4. im Monat',
    fsSkipCong: 'Außer bei Versammlungstreffpunkt',
    toastFsRuleAdd: 'Zum Grundplan hinzugefügt', toastFsRuleDel: 'Aus dem Grundplan entfernt',
    // Gruppenbesuche des Dienstaufsehers (T120, Phase 2). „Dienstaufseher" ist
    // gemessen: od Kap. 5 Abs. 33/36 in jeder Sprache, fa/ur über die WOL-Suche
    // (dort fehlt das od). Abwesenheit sagt `toastAbsentP`.
    // Die weiche Trennstelle (U+00AD): Am Handy bricht der Name in der Leiste
    // des Predigtdienstes (`FsBereichTabs`) an der Fuge — sonst trennte das
    // Wörterbuch so spät wie möglich („Gruppenbesu-che").
    fsGruppenbesucheTab: 'Gruppen\u00adbesuche',
    gbTitel: 'Gruppenbesuche des Dienstaufsehers',
    gbWirkung: 'In der Besuchswoche leitet der Besucher die Treffpunkte der Gruppe. Zusage, Erinnerung und „Plan senden“ laufen über den Treffpunkt – wie bei jedem anderen Leiter.',
    gbBesucher: 'Besucher', gbBesucherWaehlen: 'Besucher wählen',
    gbLeer: 'Noch keine Besuche geplant.',
    gbVorgemerkt: 'vorgemerkt', gbVorbei: 'vorbei',
    gbVorgemerktHint: 'Die Woche ist noch nicht geladen. Eingetragen wird, sobald ihr Programm importiert ist.',
    gbAndererLeiter: 'Den Treffpunkt leitet schon {name}.', gbUebernehmen: 'Übernehmen',
    gbOffen: 'Der Treffpunkt hat noch keinen Leiter.', gbEintragen: 'Eintragen',
    gbKeinTreffpunkt: 'Die Gruppe trifft sich in dieser Woche nicht.',
    gbHinzufuegen: 'Besuch hinzufügen', gbWoche: 'Woche', gbGruppe: 'Gruppe',
    gbDeineGruppe: 'Deine Gruppe', gbAlle: 'Alle Besuche',
    gbLeitetDann: '{name} leitet dann euren Treffpunkt.',
    gbMarker: 'Besuch des Dienstaufsehers',
    toastBesuchAdd: 'Besuch eingetragen', toastBesuchDel: 'Besuch entfernt',
    // Vortragsplan aus dem Planungsprogramm (T122). Die Datei liest das Gerät;
    // nur Redner, Versammlung, Thema und Lied gehen weiter. Zahlen stehen
    // hinter einer Bezeichnung („Unverändert: 3"), damit keine Sprache zählen
    // muss. Abbrechen und die Anlässe der Woche sagen schon `abbrechen`,
    // `coWoche`, `kongress` und `memWoche`. „Übernehmen" und „vorgemerkt" nicht
    // von den Gruppenbesuchen leihen: Dort heißen sie „Take over" und reden in
    // den Übersetzungen vom Besuch. Die Karte steht bei den Wochen unter
    // „Holen": Titel, darunter was kommt, daneben der Knopf.
    vpTitel: 'Vortragsplan',
    vpKarteUnter: 'Redner, Thema und Lied für die kommenden Wochen',
    vpDateiWaehlen: 'XML-Datei wählen',
    vpVorschau: 'Vortragsplan übernehmen', vpUebernehmen: 'Übernehmen',
    vpNeu: 'Neu', vpGeaendert: 'Geändert', vpEntfaellt: 'Entfällt', vpNichtUebernommen: 'Nicht übernommen',
    vpUnveraendert: 'Unverändert: {n}',
    vpVergangen: 'Vergangene Wochen, nicht angefasst: {n}',
    vpZeitraumGilt: 'Zeitraum der Datei: {von} – {bis}. Nur darin kann ein Vortrag entfallen.',
    vpNichtsEntfaellt: 'Ein Datum ist ungültig – deshalb entfällt nichts: Welche Woche der Eintrag meint, ist nicht bekannt.',
    vpBisher: 'Bisher: {name}',
    vpVorgemerkt: 'Die Woche ist noch nicht angelegt. Der Vortrag wird eingetragen, sobald ihr Programm geholt ist.',
    vpOhnePerson: 'Keine Person mit diesem Namen – ohne Aufgabe und Erinnerung.',
    vpIgnoriert: 'Bleibt auf diesem Gerät: {felder}',
    vpNichtsZuTun: 'Die Datei bringt nichts Neues.',
    vpFehlerDatum: 'Datum ungültig', vpFehlerRedner: 'Redner fehlt',
    vpFehlerVersammlung: 'Versammlung fehlt', vpFehlerLied: 'Lied ist keine Nummer',
    vpFehlerDoppelt: 'Zwei Vorträge in einer Woche',
    vpKeinXml: 'Die Datei ist kein lesbares XML.',
    vpFormat: 'Die Datei ist kein Vortragsplan in Version 1.',
    vpZeitraum: 'Der Zeitraum in der Datei (von/bis) ist ungültig.',
    toastVortraegeUebernommen: 'Vortragsplan übernommen',
    // „Verlegen" öffnet in „Woche einrichten" die Abweichung einer
    // Zusammenkunft (`WochePanel`).
    verlegen: 'Verlegen', abbrechen: 'Abbrechen',
    // Trolleys (T121, Phase 7): Wer das Trolley-Recht hat, verabredet sich und
    // trägt sich ein — frei von 6 bis 22 Uhr in halben Stunden, mit Partner
    // oder allein mit „Partner gesucht". Niemand plant, niemand sagt zu.
    fsTrolleysTab: 'Trolleys',
    toastTrolleyEingetragen: 'Eingetragen',
    toastTrolleyDazu: 'Du bist dabei',
    toastTrolleyAusgetragen: 'Ausgetragen',
    toastTrolleyEntfernt: 'Trolley entfernt',
    // Die Ansicht (Entwürfe `GZeugnis`, `GDesktopTrolleys`). Namen, Tage und
    // Zeiten stehen hinter einer Bezeichnung oder in einem eigenen Satzteil —
    // keine Sprache muss beugen.
    trolleyIntro: 'Verabredet euch und tragt euch ein. So sehen alle, wann ein Trolley unterwegs ist.',
    trolleyDeineTermine: 'Deine Termine',
    trolleyPartnerGesucht: 'Partner gesucht',
    trolleyDazukommen: 'Dazukommen',
    trolleyEintragen: 'Eintragen',
    trolleyEintragenLabel: 'Für den Trolley eintragen',
    trolleyMit: 'mit {name}',
    trolleyBeideEingetragen: '{name} hat euch beide eingetragen',
    trolleyAbholen: 'abholen: {ort}',
    trolleyTag: 'Tag',
    trolleyTagMitTerminen: '{tag}, mit Terminen',
    trolleyWocheLabel: 'Trolleys in der Woche {woche}',
    trolleyTippFrei: 'Tippe auf eine freie Zeit, um dich dort einzutragen.',
    trolleyKlickFrei: 'Klicke in ein freies Feld, dann stehen Tag und Trolley rechts schon drin.',
    trolleyFreiWaehlen: '{trolley}: freie Zeit wählen und eintragen',
    trolleyFreiZelle: '{tag}, {trolley}: frei, eintragen',
    // Das Blatt „Eintragen" (`GTrolleyEintragen`) und das Blatt eines Termins.
    trolleyZeitHinweis: 'Zwischen 6 und 22 Uhr, in halben Stunden.',
    trolleyMitWem: 'Mit wem',
    trolleyMitPartner: 'Mit Partner',
    trolleyPartner: 'Partner',
    trolleyPartnerWaehlen: 'Partner wählen',
    // „Mit Partner" gewählt, aber noch keiner ausgesucht — warum „Eintragen" blass ist.
    trolleyPartnerZuerst: 'Wähle zuerst einen Partner.',
    trolleyPartnerHinweis: '{name} bekommt eine Mitteilung. Am Vortag erinnert die App euch beide.',
    trolleyGesuchtHinweis: 'Wer mitkommen möchte, sieht dich unter „Partner gesucht“. Am Vortag erinnert dich die App.',
    trolleyWer: 'Wer dabei ist',
    trolleyAustragen: 'Austragen',
    // Der zweite Tipp auf „Austragen" — mit dem Wort des Knopfs, nicht „entfernen".
    trolleyAustragenSicher: 'Wirklich austragen?',
    trolleyAustragenHinweis: '{name} bekommt Bescheid und sucht dann wieder einen Partner.',
    // Was nicht ging — dieselben Gründe, die die Function `trolley` nennt.
    trolleyFehlerKeinRecht: 'Eintragen kann sich, wer mit dem Trolley gehen darf. Sprich dafür die Ältesten an.',
    trolleyFehlerVorbei: 'Dieser Tag ist schon vorbei.',
    trolleyFehlerZeit: '„Bis“ muss nach „Von“ liegen.',
    trolleyFehlerBelegt: 'Der Trolley ist zu dieser Zeit schon unterwegs.',
    trolleyFehlerDoppelt: 'Du bist zu dieser Zeit schon eingetragen.',
    trolleyFehlerPartnerDoppelt: '{name} ist zu dieser Zeit schon eingetragen.',
    trolleyFehlerPartnerRecht: '{name} darf nicht mit dem Trolley gehen.',
    trolleyFehlerSchonPartner: 'Da ist schon jemand dazugekommen.',
    trolleyFehlerWeg: 'Diesen Termin gibt es nicht mehr.',
    trolleyFehlerStand: 'Inzwischen hat sich etwas geändert. Der Stand ist neu geladen.',
    trolleyFehlerNetz: 'Keine Verbindung. Versuche es später noch einmal.',
    // Die Trolleys der Versammlung pflegt der Admin (Einstellungen „Gruppen und
    // Trolleys", Entwürfe `GGruppenStandorte`, `GTrolley`).
    trolleyHinzu: 'Trolley hinzufügen',
    trolleyOrtLbl: 'Wo man ihn abholt',
    trolleyHinweisLbl: 'Hinweis (freiwillig)',
    trolleyOrtKopf: 'Abholen',
    trolleyHinweisKopf: 'Hinweis',
    trolleyKommende: 'Kommende Termine',
    trolleyTermineN: 'Termine: {n}',
    trolleyWennEntfernt: 'Wenn du den Trolley entfernst',
    trolleyDelTermine: 'Die kommenden Termine entfallen.',
    trolleyDelBescheid: 'Wer eingetragen ist, bekommt Bescheid.',
    trolleyEntfernen: 'Trolley entfernen',
    // Weitere Pläne (T120, Phase 5): Ankündigungen ohne Zuteilung. Ein Plan
    // heißt „Königreichssaal" wie `saal`; gemessen am od Kap. 11 Abs. 10 („Im
    // Allgemeinen wechseln sich die Predigtdienstgruppen mit der Saalreinigung
    // ab").
    navWeiterePlaene: 'Weitere Pläne',
    wpHinweis: 'Ankündigungen ohne Zuteilung: Niemand muss etwas bestätigen, und es gibt keine Erinnerung.',
    wpNeu: 'Neuer Plan',
    wpAktuell: 'Aktuell', wpEntwuerfe: 'Entwürfe', wpAbgeschlossen: 'Abgeschlossen',
    wpKeine: 'Zurzeit gibt es keine weiteren Pläne.',
    wpOhneName: 'Ohne Namen',
    // Der Takt (4.10.2026): je Woche oder je Monat eine Gruppe. „Jede Woche"
    // steht schon bei den Treffpunkten (`fsFreqW`) und wird hier mitbenutzt.
    wpTakt: 'Die Gruppen wechseln', wpJedenMonat: 'Jeden Monat',
    // Vor einem Wechsel, der Einträge kostet (`taktVerluste`).
    wpTaktPersonenWeg: 'Personen, die herausfallen: {n}',
    wpTaktAusWeg: '„Ausgelassen“ geht verloren: {n}',
    wpTaktNochmal: 'Zum Umstellen noch einmal tippen.',
    wpNamePhSaal: 'z. B. Winterdienst',
    // Seit dem 4.10.2026 auch der Planer (`plan_sichtbar` in schema.sql); seit
    // dem 15.10.2026 veröffentlicht er auch selbst.
    wpEntwurf: 'Entwurf', wpEntwurfHint: 'Einen Entwurf sehen nur Admins und Planer.',
    wpVeroeffentlichen: 'Veröffentlichen', wpZurueckziehen: 'Zurück zum Entwurf',
    wpSichtSaal: 'Veröffentlicht sieht ihn die ganze Versammlung.',
    wpAbGruppe: 'Beginnen mit',
    wpVerteilenHint: 'Die Wochen ab dieser bis zum Ende, die Gruppen der Reihe nach. Vergangene und ausgelassene Wochen bleiben, wie sie sind, ebenso Wochen mit einer Person.',
    wpVerteilenHintMonat: 'Die Monate ab diesem bis zum Ende, die Gruppen der Reihe nach. Vergangene und ausgelassene Monate bleiben, wie sie sind, ebenso Monate mit einer Person.',
    wpLoeschen: 'Plan löschen',
    wpDeineGruppe: 'Deine Gruppe ist dran:',
    // Personen und Auslassen (31.10.2026): Statt einer Gruppe kann eine Person
    // dran sein, und eine Woche oder ein Monat lässt sich aus dem Plan löschen.
    wpDuBistDran: 'Du bist dran:', wpWer: 'Wer',
    wpAusgelassen: 'Ausgelassen', wpWiederherstellen: 'Wiederherstellen',
    wpNurInfo: 'Nur zur Info – nichts zu bestätigen.',
    // Plan bearbeiten (T121, Phase 5f): die Unteransicht mit Spur, Zeitraum im
    // Kalender und Vorschau; in der Liste je nach Stand, ab oder bis wann er gilt.
    wpPlanBearbeiten: 'Plan bearbeiten', wpVorschau: 'Vorschau', alleAnzeigen: 'Alle anzeigen',
    wpAbDatum: 'ab {datum}', wpBisDatum: 'bis {datum}', wpEndete: 'endete am {datum}',
    zeitraumLbl: 'Zeitraum',
    toastWpVeroeffentlicht: 'Plan veröffentlicht', toastWpEntwurf: 'Plan zurück im Entwurf',
    toastWpGeloescht: 'Plan gelöscht', toastWpVerteilt: 'Verteilte Wochen: {n}',
    toastWpVerteiltMonate: 'Verteilte Monate: {n}',
    hilfsdienste: 'Hilfsdienste', stand: 'Stand: {datum}', drucken: 'Drucken',
    // Druck-Auswahl (T105): die angezeigte Woche oder alle Wochen des Monats.
    druckWoche: 'Diese Woche', druckMonat: 'Ganzer Monat · {monat}',
    // Unter dem Titel des Druck-Blatts der Zusammenkünfte (T121). Seit dem
    // 2.11.2026 druckt der Bogen keine Hilfsdienste mehr.
    druckZusammenkuenfte: 'Das Programm mit allen Zuteilungen – ohne Hilfsdienste.',
    // Druckbögen (T121, Phase 9): Fuß jedes Blatts hinter „Stand: …"; unter dem
    // Wochenende, was die gepunktete Linie heißt — nur, wenn ein Platz frei ist.
    aenderungenInDerApp: 'Änderungen stehen in der App',
    druckNochFrei: 'noch frei – sprich die Ältesten an.',
    // Bogen der Treffpunkte (Entwurf GDruckTreffpunkte): Überschriften, Spalten
    // und was gegenüber dem Grundplan anders ist — „statt {alt}" nennt Zeit und
    // Ort, die sonst gelten.
    druckVersammlungstreffpunkte: 'Versammlungstreffpunkte', druckGruppentreffpunkte: 'Gruppentreffpunkte',
    druckAndersAlsSonst: 'Anders als sonst', druckEntfaellt: 'entfällt', druckZusaetzlich: 'zusätzlich',
    druckStatt: 'statt {alt}', druckTag: 'Tag', druckZeit: 'Zeit', druckTreffpunkt: 'Treffpunkt',
    // Bogen eines Weiteren Plans (Entwurf GDruckPlaene), je nach Takt.
    druckPlanJeWoche: 'Jede Woche ist eine Gruppe dran, von Montag bis Sonntag.',
    druckPlanJeMonat: 'Jeden Monat ist eine Gruppe dran.', druckMonatSpalte: 'Monat',
    // Steht im Plan auch eine Person (31.10.2026).
    druckPlanJeWocheWer: 'Jede Woche ist eine Gruppe oder eine Person dran, von Montag bis Sonntag.',
    druckPlanJeMonatWer: 'Jeden Monat ist eine Gruppe oder eine Person dran.',
    // Bogen der Trolleys (Entwurf GDruckTrolleys); {weg} ist „Predigtdienst · Trolleys".
    druckTrolleyIntro: 'Verabredet euch und tragt euch in der App ein, unter {weg}. Gestrichelt: Hier sucht jemand einen Partner – wer mitgehen möchte, trägt sich dazu.',
    // Kongresswoche (T121): statt des Programms der leere Saal und zwei Wege.
    kongressAusfall: 'In dieser Woche fallen alle Zusammenkünfte aus.',
    treffpunkteDieserWoche: 'Treffpunkte dieser Woche',
    naechsteZusammenkunft: 'Nächste Zusammenkunft · {wann}',
    planen: 'Planen', offeneZut: 'Offene Zuteilungen: {n}',
    // Der Seitentitel beim Planen (T201); {bereich} ist der Name des Bereichs.
    planenBereich: '{bereich} planen',
    offenWort: 'offen', offenDash: '— offen —',
    // Das Schlussgebet am Wochenende plant niemand (T133): Es spricht der Redner,
    // wenn er bleibt, sonst bittet der Studienleiter vor Ort jemanden.
    schlussgebetVorOrt: 'Redner oder vor Ort',
    // Start / Dashboard
    grussMorgen: 'Guten Morgen', grussTag: 'Guten Tag', grussAbend: 'Guten Abend',
    // Gruß und Vorname auf dem Start (T193) — das Komma gehört der Sprache.
    anrede: '{gruss}, {name}',
    dashKeineAufgabe: 'Keine anstehende Aufgabe',
    dashZuBest: 'Zu bestätigen', dashPlanung: 'Planung',
    // „Planung" zeigt erst nur die Wahl, je Bereich eine Karte (T144, Betreiber
    // 25.10.2026: „wenn man planung öffnet soll nur die auswahl kommen"). Die
    // Begriffe sind die der Bereiche: Holen, Vortragsplan, die Reiter des
    // Predigtdienstes, der Hinweis der Weiteren Pläne (`wpHinweis`).
    planungFrage: 'Was möchtest du planen?',
    planungZusammenkuenfteHint: 'Wochen, Programm holen und Vortragsplan',
    planungPredigtdienstHint: 'Treffpunkte, Gruppenbesuche und Grundplan',
    planungWeitereHint: 'Ankündigungen ohne Zuteilung',
    dashAllesZugeteilt: 'Alles zugeteilt',
    abwesenheiten: 'Abwesenheiten',
    von: 'Von', bis: 'Bis', grundOpt: 'Grund (optional)', grundPh: 'z. B. Urlaub',
    datumPh: 'Datum wählen',
    abwEintragen: 'Abwesenheit eintragen',
    // Der Hinweis über dem Knopf: wer nicht eingeteilt wird — und `abwKonflikt`,
    // solange eine Zuteilung bestehen bleibt. `abwHinweisFuer` gilt, wenn der Admin für eine andere
    // Person einträgt — ohne Genus formuliert: Der Name steht als Subjekt oder
    // nach einer Präposition, die ihn nicht beugt.
    abwHinweis: 'In dieser Zeit wirst du nicht eingeteilt.',
    abwHinweisFuer: 'In dieser Zeit wird {name} nicht eingeteilt.',
    abwKonflikt: 'Bestehende Zuteilungen sehen die Planer als Konflikt.',
    // Die eigenen Aufgaben im gewählten Zeitraum (T181): Eingeschaltet sagt das
    // Eintragen sie ab — oder gibt sie frei, wenn der Admin für jemand anderen
    // einträgt. `freigebenWort` steht nur im Namen der Schalter, für
    // Vorleseprogramme. Die Zahlen stehen nach einem Doppelpunkt, ohne Numerus.
    abwEingeteilt: 'In dieser Zeit eingeteilt',
    abwAbsagenHinweis: 'Was eingeschaltet ist, sagst du mit dem Eintragen ab. Wer plant, erfährt es; beim Hilfsdienst sucht die App Ersatz.',
    abwFreigebenHinweis: 'Was eingeschaltet ist, wird mit dem Eintragen freigegeben und neu verplant. Wer davon schon wusste, erfährt es.',
    freigebenWort: 'Freigeben',
    // Über dem Knopf und im Knopf selbst: was das Eintragen mit absagt oder
    // freigibt. Im Knopf steht die Zahl ohne Hauptwort — „{n} Aufgaben" wäre
    // bei 1 falsch.
    abwSagtAb: 'Aufgaben, die du damit absagst: {n}',
    abwGibtFrei: 'Plätze, die damit frei werden: {n}',
    abwEintragenAbsagen: 'Eintragen und {n} absagen',
    abwEintragenFreigeben: 'Eintragen und {n} freigeben',
    toastAbwAbgesagt: 'Abwesenheit eingetragen · Abgesagt: {n}',
    toastAbwFreigegeben: 'Abwesenheit eingetragen · Freigegeben: {n}',
    // Wer etwas nicht mehr macht (T182): Ändert der Admin Bereiche, Rolle oder
    // Geschlecht einer Person oder entfernt er sie, und sie steht noch an
    // künftigen Plätzen, die dann nicht mehr passen, fragt dieses Blatt. Der
    // Name steht darüber; die Sätze kommen ohne ihn aus und damit ohne Genus.
    freiTitel: 'Plätze freigeben?',
    freiAendernIntro: 'Danach passen diese künftigen Plätze nicht mehr:',
    freiEntfernenIntro: 'Noch eingeteilt an diesen künftigen Plätzen:',
    freiHinweisAendern: 'Freigegeben sind sie wieder offen und werden neu verplant. Wer davon schon wusste, erfährt es. Vergangenes bleibt, wie es war.',
    freiHinweisEntfernen: 'Freigegeben sind sie wieder offen und werden neu verplant, sonst bleibt der Name dort stehen. Vergangenes bleibt, wie es war.',
    plaetzeFreigebenBtn: 'Plätze freigeben',
    stehenLassenBtn: 'Stehen lassen',
    toastPlaetzeFrei: 'Freigegebene Plätze: {n}',
    // Warnung im Planen: Für diesen Bereich sind an dem Tag weniger Leute da
    // als Plätze — Plätze, die offen bleiben MÜSSEN, anders als „offene
    // Zuteilungen", die nur noch nicht getan sind.
    engpassZeile: '{bereich} · nötig {b} · verfügbar {v} · abwesend {a} von {q}',
    // Überschrift der Leiste im Personen-Detail. Sie hieß „AUFGABEN", zeigt
    // aber seit den Abwesenheiten beide Richtungen — wann jemand dran ist und
    // wann er nicht kann.
    zeitleiste: 'Zeitleiste',
    nameLbl: 'Name', versammlungLbl: 'Versammlung',
    darstellung: 'Darstellung', spracheLbl: 'Sprache',
    // Darstellung (T121): Dunkel, Hell, Automatisch.
    themeDunkel: 'Dunkel', themeHell: 'Hell', themeAuto: 'Automatisch',
    // Menü und Planen im neuen Design (T121).
    navPlanenVerwalten: 'Planen und verwalten', fertig: 'Fertig',
    // „Für mich" (T121, Phase 3): der Saal auf dem Start, die Woche der
    // Versammlung, das Blatt beim Öffnen und das Absagen mit seiner Spur.
    saalBesetzung: 'Besetzung', saalDeinPlatz: 'dein Platz ist markiert',
    dieseWocheVersammlung: 'Diese Woche in der Versammlung',
    // Die Zahl im Knopf (T186): Man sieht, wie viel man auf einmal zusagt.
    alleNBestaetigen: 'Alle {n} bestätigen', spaeter: 'Später',
    absageFrage: 'Du kannst nicht?', absageIntro: 'Kein Problem. So geht es danach weiter:',
    spurDuSagstAb: 'Du sagst ab', spurErsatzGesucht: 'Ersatz gesucht', spurUebernommen: 'Übernommen',
    spurPlanerErfaehrt: 'Planer erfährt es', spurNeuZugeteilt: 'Neu zugeteilt',
    absageErklaerung: 'Der Planer erfährt es sofort und gibt die Aufgabe jemand anderem.',
    absageNachricht: 'Nachricht an den Planer (freiwillig)', absageNachrichtBeispiel: 'z. B. bin an dem Tag verreist',
    absageAbwesend: 'Den Tag als abwesend eintragen',
    personen: 'Personen', personenCount: 'Personen: {n}', suchen: 'Suchen …',
    // Personenliste und „Person anlegen" (T121, Phase 6a). Der Stand steht als
    // Etikett unter einer Zahl, an einer einzelnen Person („Gruppe 3 · Link
    // gesendet") und als Schritt der Spur ihres Kontos — übersetzt deshalb
    // ohne Numerus und Genus. „Link gesendet" heißt seit Phase 8 auch: als
    // Zettel ausgegeben; ein abgelaufener Link zählt als „Ohne Link".
    personAnlegen: 'Person anlegen',
    personAnlegenHinweis: 'Aufgabenbereiche legst du danach bei der Person fest.',
    standDerAnmeldung: 'Stand der Anmeldung',
    standAngemeldet: 'Angemeldet', standLink: 'Link gesendet', standOhneLink: 'Ohne Link',
    filterAlle: 'Alle', filterWeitere: 'Filter', filterZuruecksetzen: 'Zurücksetzen',
    personWaehlen: 'Wähle eine Person in der Liste, um sie hier zu sehen.',
    // Die Person (T121, Phase 6b). „Angelegt" ist der erste Schritt der Spur des
    // Kontos, vor `standLink` und `standAngemeldet` — deshalb wie diese
    // ohne Numerus und Genus. {w} ist die feste Zahl der Wochen der Auslastung
    // (8): Für sie stimmt die Mehrzahl in jeder Sprache.
    person: 'Person', personBearbeiten: 'Person bearbeiten', aendern: 'Ändern',
    spurAngelegt: 'Angelegt',
    aufgabenLetzteW: 'Aufgaben in den letzten {w} Wochen: {n}',
    keineAbwesenheiten: 'Keine eingetragen.',
    keineBereiche: 'Noch keine Aufgabenbereiche.',
    rechte: 'Rechte', rechtPlanen: 'Darf planen',
    // Der Planer plant alles und pflegt die Personen; beim Admin kommt die Verwaltung dazu.
    rechtPlanenUnter: 'Holt das Programm, richtet die Pläne ein, teilt zu, sendet und pflegt die Personen.',
    rechtAdminUnter: 'Verwaltet auch Rechte, Konten und Einstellungen.',
    // Die Planer-Notiz: ein freier Hinweis an einer Person, den das Zuteilen
    // unter ihrem Namen zeigt. Nur Admin und Planer sehen sie. `planerNotizPh`
    // ist ein Beispiel im leeren Feld.
    planerNotiz: 'Planer-Notiz',
    planerNotizHint: 'Steht beim Zuteilen unter dem Namen. Nur Admin und Planer sehen sie, die Person selbst nicht.',
    planerNotizPh: 'z. B. fährt nur mit dem Bus',
    // Einschränkungen: woran sich „Automatisch" bei einer Person hält. Nur Admin
    // und Planer sehen sie. Die Einschränkung selbst (`einschrNur…`,
    // `einschrNichtMit`) beginnt klein: Sie steht auch hinter einem Namen
    // („Jonas Berger: nur alle 3 Wochen"); wo sie für sich steht, macht
    // `grossAmAnfang` sie groß. {tag} ist der Wochentag aus `Intl`, also in der
    // Grundform (deutsch kleingeschrieben: „nur dienstags"), {wochen} ebenso die
    // Zahl mit ihrem Wort („3 Wochen"); {spanne} und {danach} sind Wochen mit
    // Datum („11.–17. Januar").
    einschraenkungen: 'Einschränkungen',
    einschrHint: 'Etwa nur alle zwei Wochen oder nie zusammen mit einer bestimmten Person. „Automatisch“ hält sich daran. Nur Admin und Planer sehen das.',
    einschrGilt: '„Automatisch“ hält sich daran.',
    einschrVonHand: 'Von Hand kannst du trotzdem zuteilen. Nur Admin und Planer sehen das.',
    einschrJede: 'Jede Woche', einschrAlle: 'Alle {wochen}', einschrAbWoche: 'Ab der Woche',
    einschrNurAlle: 'nur alle {wochen}', einschrNurAlleDann: 'nur alle {wochen}, als Nächstes {spanne}',
    einschrNaechste: 'als Nächstes {spanne}, dann {danach}',
    einschrTage: 'Tage', einschrBeide: 'Beide', einschrNurTag: 'nur {tag}s',
    einschrNichtMitTitel: 'Nicht zusammen mit', einschrNichtMit: 'nicht zusammen mit {name}',
    einschrNieBeide: 'nie beide in derselben Zusammenkunft',
    einschrFuerBeide: 'Gilt für beide: In einer Zusammenkunft ist höchstens einer von ihnen eingeteilt.',
    // Nach „Automatisch", wenn es Personen mit Notiz eingeteilt hat.
    notizHinweisTitel: 'Planer-Notizen beachten',
    notizHinweisText: 'Die Automatik liest keine Notizen. Diese Personen hat sie eben eingeteilt. Prüfe, ob es passt.',
    // Statt „Person entfernen" beim Planer: Mit der Person ginge ihr Konto, und Konten verwaltet der Admin.
    personMitKontoEntfernen: 'Diese Person hat ein Konto. Entfernen kann sie nur der Admin.',
    toastNameLeer: 'Name nicht geändert: Ohne Namen geht es nicht',
    vorname: 'Vorname', nachname: 'Nachname',
    kontoCard: 'Konto',
    persLoeschen: 'Person entfernen',
    confirmPersonDel: '„{name}“ wirklich entfernen? Bereits geplante Zuteilungen bleiben als Text in den Wochen stehen.',
    confirmPersonDelKonto: 'Auch das Konto wird entfernt. Anmelden geht erst wieder mit einem neuen Link.',
    toastPersonDel: 'Person entfernt',
    kontoVerknuepft: 'Konto verknüpft',
    // Der Link einer Person (T121, Phase 8; Entwürfe GPerson, GEinladen). {name}
    // ist ihr Vorname.
    neuerLinkBtn: 'Neuen Link senden', zettelDrucken: 'Zettel drucken',
    linkOffenHint: 'Der Link ist noch nicht geöffnet. Bis dahin gibst du {name} persönlich Bescheid.',
    linkAbgelaufenHint: 'Der Link ist abgelaufen, ohne dass {name} sich angemeldet hat. Ein neuer gilt wieder ein Jahr.',
    ohneLinkHint: 'Den Link bekommt {name} per Nachricht oder auf einem Zettel mit QR-Code. Ein Passwort braucht es nicht.',
    // Per Nachricht (24.10.2026): Link und Code als Text über das Teilen des
    // Geräts oder kopiert. Der Text meldet an — der Hinweis sagt, wohin er gehört.
    perNachricht: 'Per Nachricht',
    perNachrichtHint: 'Link und Code als Text, etwa für WhatsApp, Signal oder SMS. Nur in den persönlichen Chat mit {name}, nie in eine Gruppe: Wer den Text hat, kann sich als diese Person anmelden.',
    teilenBtn: 'Teilen', kopierenBtn: 'Kopieren',
    toastNachrichtKopiert: 'Kopiert — nur für den persönlichen Chat mit {name}.',
    nochmalTippen: 'Der Text ist bereit — tipp noch einmal.',
    aufZettel: 'Auf einem Zettel', aufZettelHint: 'Mit QR-Code und Code zum Eintippen. Gültig bis {datum}.',
    neuerLinkErsetzt: 'Ein neuer Link ersetzt den alten — auch den auf einem Zettel.',
    ohneKontoHint: 'Ein Konto anlegen oder ein Passwort wählen muss {name} nicht. Nach der Anmeldung bleibt das Gerät angemeldet.',
    linkFehler: 'Nicht jeder Link ließ sich ausstellen. Versuche es später noch einmal.',
    // „Links senden" für alle, die die Liste „Ohne Link" zeigt (Entwurf
    // GAlleEinladen; seit 31.10.2026 per Nachricht statt E-Mail). Nur Links —
    // den Plan sendet der Planer wie gewohnt. Die Marken stehen an der Person,
    // sobald ihr Text kopiert oder geteilt ist.
    linksSenden: 'Links senden',
    linksSendenIntro: 'Jede Person bekommt ihren eigenen Link: ein Tipp darauf, und sie ist angemeldet. Ein Passwort braucht niemand.',
    linksNachrichtHint: 'Jede Person bekommt ihren eigenen Text mit Link und Code. Kopieren, in den persönlichen Chat einfügen, senden, dann die nächste. Nie in eine Gruppe: Wer den Text hat, kann sich als diese Person anmelden.',
    markeKopiert: 'Kopiert', markeGeteilt: 'Geteilt',
    aufZetteln: 'Auf Zetteln',
    zettelListeHint: 'Oder alle, die noch keinen Text bekommen haben, auf Zetteln mit QR-Code. Scannen, und sie sind angemeldet.',
    zettelPruefen: 'Schau nach, ob die Zettel aus dem Drucker gekommen sind. Noch einmal drucken nimmt dieselben Codes — nur, solange dieses Blatt offen ist.',
    zettelNochmal: 'Noch einmal drucken',
    zettelGedruckt: 'Sind gedruckt',
    ohneAppHint: 'Ohne App geht es auch: Beim Senden und bei den Zusagen steht eigens da, wem du die Aufgaben persönlich sagst.',
    // Der Bogen der Anmelde-Zettel (Entwurf GEinladungsZettel), gedruckt in der
    // Sprache der Versammlung. {adresse} ist die der App („versammlung.app"),
    // {knopf} der Knopf auf der Anmeldeseite (`codeEintippen`).
    anmeldeZettel: 'Anmelde-Zettel', zumAusschneiden: 'zum Ausschneiden', seiteVon: 'Seite {n} von {m}',
    anmeldungFuer: 'Anmeldung für', gueltigBisDatum: 'gültig bis {datum}',
    zettelAnleitung: 'Mit der Handy-Kamera scannen, und du bist angemeldet. Geht es nicht: {adresse} öffnen und auf „{knopf}“ tippen.',
    kontenOhnePerson: 'Konten ohne Person',
    kontenOhnePersonHint: 'Diese Konten sind noch keiner Person zugeordnet.',
    // Der Schalter im Profil und was sein Umlegen meldet — ohne das Wort
    // „Push": Es sagt nur dem etwas, der es schon kennt.
    pushLbl: 'Mitteilungen auf dieses Gerät',
    pushPromptTitle: 'Keine Zuteilung verpassen',
    pushPromptText: 'Benachrichtigungen auf diesem Gerät einschalten.',
    pushPromptIos: 'Auf dem iPhone zuerst installieren: Teilen-Symbol → „Zum Home-Bildschirm“. Danach kannst du im Profil Benachrichtigungen aktivieren.',
    pushAktivieren: 'Aktivieren',
    // Das ✕ der Push-Karte: Sie kommt auf diesem Gerät nicht wieder.
    pushKarteWeg: 'Nicht mehr anzeigen',
    appInstallieren: 'App installieren',
    pushIosHint: 'Für Benachrichtigungen die App installieren: Teilen → „Zum Home-Bildschirm“.',
    // Der Film „Erste Schritte" (22.10.2026, src/erste-schritte): die Karte auf
    // Start, der Knopf im Profil, die Worte der sechs Szenen und die Knöpfe zum
    // Abspielen. {knopf} ist jeweils der Knopf, den der Satz zitiert
    // (`bestaetigen`, `kannNicht`, `appInstallieren`, `codeEintippen`,
    // `pushAktivieren`) — so steht im Film wörtlich, was in der App steht.
    // „Teilen" und „Zum Home-Bildschirm" sind die Wörter des iPhones wie in
    // `pushIosHint`.
    ersteSchritte: 'Erste Schritte',
    ersteSchritteKarte: 'Neu hier? Der kurze Film zeigt dir, wie es losgeht.',
    ersteSchritteAnsehen: 'Ansehen',
    ersteSchritteFuer: 'Versammlung.app für Verkündiger',
    ersteSchritteSchritt: 'Schritt {n} von {m}',
    ersteSchritteLinkTitel: 'Tippe auf den Link in der Nachricht.',
    ersteSchritteLinkText: 'Oder scanne den QR-Code auf dem Zettel. Ein Passwort gibt es nicht.',
    ersteSchritteLinkNotiz: 'Du bist angemeldet.',
    ersteSchritteAufgabeTitel: 'Deine nächste Aufgabe steht ganz oben.',
    ersteSchritteAufgabeText: 'Tippe auf „{knopf}“, dann weiß der Planer Bescheid.',
    ersteSchritteAufgabeNotiz: 'Verhindert? Dann tippe auf „{knopf}“.',
    ersteSchritteInstallTitel: 'Leg die App auf den Startbildschirm.',
    ersteSchritteInstallText: 'Android: Menü ⋮, dann „{knopf}“. iPhone: in Safari „Teilen“, dann „Zum Home-Bildschirm“.',
    ersteSchritteInstallNotiz: 'iPhone: Tippe danach in der App auf „{knopf}“.',
    ersteSchritteErinnernTitel: 'Schalte die Erinnerungen ein.',
    ersteSchritteErinnernText: 'Tippe auf die Glocke, dann auf „{knopf}“. So kommen Zuteilungen und Erinnerungen aufs Handy.',
    ersteSchritteFragen: 'Fragen? Sprich die Ältesten an.',
    ersteSchrittePause: 'Pause', ersteSchritteAbspielen: 'Abspielen', ersteSchritteNochmal: 'Nochmal ansehen',
    ersteSchritteZurueck: 'Zurück', ersteSchritteWeiter: 'Weiter',
    // Das Handbuch im Profil (1.11.2026, `HandbuchKarte`): Verweise auf GitHub.
    // Die Handbücher gibt es nur deutsch — jede andere Sprache sagt es im Titel
    // selbst, in Klammern („User guide (in German)“).
    handbuch: 'Handbuch',
    handbuchVerkuendiger: 'Für Verkündiger',
    handbuchPlaner: 'Für Planer',
    // Anmeldung im Profil (`AnmeldungKarte`): ein Einmal-Code fürs nächste
    // Gerät und „Zettel und Link sperren" — der Knopf heißt nach dem, was er
    // tut; „erneuern" klänge nach Pflege. {zeit} die Uhrzeit, bis zu der der
    // Code gilt; {knopf} der Knopf auf der Anmeldeseite (`codeEintippen`).
    anmeldungKarte: 'Anmeldung',
    geraetText: 'Mit einem Code meldest du ein weiteres Gerät an. Er gilt nur kurz und nur einmal.',
    codeAnzeigen: 'Code anzeigen',
    einmalCodeGilt: 'Gilt bis {zeit}, nur einmal',
    einmalCodeAnleitung: 'Auf dem anderen Gerät die App öffnen, auf „{knopf}“ tippen und den Code eingeben — oder den QR-Code scannen.',
    zugangSperrenText: 'Zettel verloren? Nach dem Sperren gelten Zettel, Link und Kalender-Abo nicht mehr, und alle anderen Geräte werden abgemeldet. Den Kalender abonnierst du danach neu. Dieses Gerät bleibt angemeldet.',
    zugangSperren: 'Zettel und Link sperren',
    zugangSperrenSicher: 'Wirklich sperren?',
    zugangGesperrt: 'Zettel und Link gesperrt. Die anderen Geräte werden abgemeldet.',
    zugangFehler: 'Das hat nicht geklappt. Versuche es bitte noch einmal.',
    // Profil, Karte „Kalender" (Kalender-Abo): ein geheimer Link,
    // den die Kalender-App abonniert. {knopf} ist `kalenderOeffnen`; {tag} und
    // {zeit} sind Tag und Uhrzeit des letzten Abrufs. Die Wege je Gerät nennen
    // keine Knöpfe fremder Apps — deren Wortlaut ändert sich mit jeder Fassung.
    kalenderKarte: 'Kalender',
    kalenderText: 'Deine Aufgaben als Termine im Kalender deines Handys. Sie kommen, sobald der Plan gesendet ist, und bleiben von selbst aktuell.',
    kalenderHinweis: 'Bestätigen und absagen geht weiter hier in der App.',
    kalenderAbonnieren: 'Kalender abonnieren',
    kalenderBlattText: 'Dein Kalender holt deine Aufgaben über deinen eigenen Link.',
    kalenderOeffnen: 'Im Kalender öffnen',
    kalenderApple: 'iPhone, iPad, Mac: „{knopf}“, dann das Abonnieren bestätigen.',
    kalenderGoogle: 'Android: den Link kopieren und am Computer in Google Kalender als Kalender per URL hinzufügen.',
    kalenderOutlook: 'Outlook: den Link kopieren und als Kalender aus dem Internet abonnieren.',
    // Am Android-Handy, vor dem Abonnieren und im Blatt: Google Kalender nimmt
    // einen Abo-Link nur am Computer an. Und der Knopf, hinter dem die Wege der
    // anderen Geräte liegen.
    kalenderAndroidHinweis: 'Am Android-Handy brauchst du dafür einmal einen Computer.',
    kalenderAnderesGeraet: 'Anderes Gerät',
    kalenderGeheim: 'Der Link gehört nur dir. Wer ihn hat, sieht deine Aufgaben – gib ihn nicht weiter.',
    kalenderTakt: 'Google holt Änderungen nur etwa einmal am Tag. Was eilt, meldet dir die App.',
    kalenderAbonniert: 'Abonniert',
    kalenderZuletzt: 'Dein Kalender hat zuletzt am {tag} um {zeit} nachgesehen.',
    kalenderNochNie: 'Dein Kalender hat noch nicht nachgesehen.',
    kalenderNeuText: 'Link verloren oder weitergegeben? Ein neuer Link ersetzt den alten; dein Kalender braucht ihn dann neu.',
    kalenderNeuerLink: 'Neuer Link',
    kalenderNeuerLinkSicher: 'Alten Link sperren?',
    kalenderBeenden: 'Abo beenden',
    kalenderBeendenSicher: 'Wirklich beenden?',
    familieLabel: 'Familie',
    // Amtlicher Wortlaut aus Absatz 7 der jw.org-„Anweisungen" — in jeder
    // Sprache der dortige Satz, statt einer eigenen Umschreibung. Zuletzt
    // in allen 34 Sprachen gegen WOL 1201038 gehalten am 27.9.2026.
    familieHint: 'Der Gesprächspartner soll dasselbe Geschlecht haben oder ein Familienangehöriger sein.',
    familieHinzu: 'Familienmitglied hinzufügen',
    // Ausgeschrieben (T200): „– Partner" las sich nicht als „entfernen".
    partnerHinzu: 'Partner hinzufügen',
    partnerEntfernen: 'Partner entfernen',
    schriftgroesse: 'Schriftgröße',
    // Vorlesbare Beschriftungen für Icon-Schaltflächen (Screenreader)
    a11yClose: 'Schließen',
    a11yZurueck: 'Zurück',
    a11yRemove: 'Entfernen',
    a11yDecrease: 'Verringern',
    a11yIncrease: 'Erhöhen',
    a11yMoveUp: 'Nach oben',
    a11yMoveDown: 'Nach unten',
    a11yMinuten: 'Minuten',
    a11yPrevMonth: 'Voriger Monat',
    a11yNextMonth: 'Nächster Monat',
    a11yPrevWeek: 'Vorherige Woche',
    a11yNextWeek: 'Nächste Woche',
    a11yMainNav: 'Hauptnavigation',
    a11yWeekday: 'Wochentag',
    a11yTime: 'Uhrzeit',
    a11yCongLang: 'Versammlungssprache',
    schriftKlein: 'Klein',
    schriftStandard: 'Standard',
    schriftGross: 'Groß',
    schriftGroesser: 'Größer',
    schriftSehrGross: 'Sehr groß',
    toastPushAn: 'Mitteilungen kommen jetzt auf dieses Gerät',
    toastPushAus: 'Mitteilungen kommen nicht mehr auf dieses Gerät',
    toastPushVerweigert: 'Mitteilungen auf dieses Gerät wurden nicht erlaubt',
    toastPushDienstUnbekannt: 'Mitteilungen auf dieses Gerät gehen in diesem Browser nicht. Mit Chrome, Edge, Firefox oder Safari geht es.',
    keineWochenTitel: 'KEIN PROGRAMM GELADEN',
    keineWochenHinweis: 'Es sind noch keine Wochen geladen. Wer plant, holt das Programm unter „Planung“ mit „Holen“.',
    rolle: 'Rolle', aufgabenbereiche: 'Aufgabenbereiche',
    einstellungen: 'Einstellungen', versammlungCard: 'Versammlung', saal: 'Königreichssaal',
    // Einstellungen (T121, Phase 6c): Zeilen und Abschnitte.
    unterDerWoche: 'Unter der Woche', amWochenende: 'Am Wochenende',
    // Blatt einer Zusammenkunftszeit (13.11.2026): ab welcher Woche Tag und
    // Uhrzeit gelten — zur Wahl stehen Wochenspannen („9.–15. November") —, was
    // das für die Wochen davor heißt, und darunter die Wechsel, die noch
    // bevorstehen („ab Do., 7. Januar · 19:30", `wpAbDatum`).
    zeitGiltAbWoche: 'Gilt ab der Woche',
    zeitGiltAbHinweis: 'Die Wochen davor bleiben, wie sie sind. Bereits gesendete Mitteilungen nennen weiter den alten Termin.',
    zeitGeplanteWechsel: 'Geplante Änderungen',
    auxKurz: 'Für die Schulungsaufgaben',
    gruppenTitel: 'Gruppen', gruppenN: 'Gruppen: {n}', diensteN: 'Dienste: {n}',
    gruppenUndTrolleys: 'Gruppen und Trolleys', trolleysN: 'Trolleys: {n}',
    mitteilungenUndErinnerungen: 'Mitteilungen und Erinnerungen',
    werPlant: 'Wer plant', werPlantNiemand: 'Noch niemand.', beiDerPersonAendern: 'Bei der Person ändern',
    // „Erste 7 Tage vorher, letzte am Tag" — {dauer} kommt aus Intl („1 Tag", „7 Tage").
    remKurz: 'Erste {erste}, letzte {letzte}', remVorher: '{dauer} vorher', remAmTagKurz: 'am Tag',
    // Hilfsdienste (Phase 6c-2) und Gruppen (Phase 6c-3).
    hdPlaetzeVon: 'Plätze für {name}', hilfsdienstHinzu: 'Hilfsdienst hinzufügen',
    werDarfWas: 'Wer darf was?', bereicheBeiPerson: 'Aufgabenbereiche vergibst du bei der Person',
    hdEntfernen: 'Hilfsdienst entfernen',
    hdEntfernenHinweis: 'Mit dem Dienst gehen seine Plätze in allen Wochen und die Freigaben bei den Personen.',
    // Für die Reinigung: Sie hat keine Freigaben, und neu anlegen lässt sich nur
    // ein Dienst für Personen (`HilfsdienstNeuBlatt`).
    hdEntfernenHinweisGruppen: 'Mit dem Dienst gehen seine Plätze in allen Wochen. Neu anlegen lässt sich ein Gruppen-Dienst nicht.',
    ohneGruppeN: 'Ohne Gruppe: {n}', ohneGruppeKurz: 'Bei der Person eine Gruppe wählen',
    gruppeTrolleyBeiPerson: 'Wer zu welcher Gruppe gehört und wer mit dem Trolley gehen darf, legst du bei der Person fest.',
    // Aufseher und Gehilfe kommen aus der Gruppe (14.10.2026): im Blatt der
    // Gruppe, warum jemand fehlt; bei der Person, was ein Gruppenwechsel mitnimmt.
    gruppeWahlMitglieder: 'Zur Wahl stehen nur Mitglieder dieser Gruppe. Wer zu ihr gehört, legst du bei der Person fest.',
    gruppeWechselAufseher: 'Aufseher dieser Gruppe – bei einem Wechsel endet das Amt.',
    gruppeWechselGehilfe: 'Gehilfe dieser Gruppe – bei einem Wechsel endet das Amt.',
    gruppeWennEntfernt: 'Wenn du die Gruppe entfernst', gruppeDelBesuche: 'Ihre Gruppenbesuche entfallen.',
    gruppeDelPlaene: 'In den weiteren Plänen bleiben ihre Zeiträume ohne Gruppe.',
    gruppeEntfernen: 'Gruppe entfernen',
    hdDesc: 'Die Zahl sagt, wie viele Plätze es je Zusammenkunft gibt.',
    gruppenRotation: 'Gruppen-Rotation', eigenerBereich: 'Eigener Aufgabenbereich',
    gruppenCard: 'Predigtdienstgruppen',
    aufseherLbl: 'Aufseher', gehilfeLbl: 'Gehilfe', gruppeLbl: 'Predigtdienstgruppe',
    mitgliederN: 'Mitglieder: {n}', gruppeHinzu: 'Gruppe hinzufügen',
    neuerDienstPh: 'Neuer Dienst, z. B. Parkplatz', hinzufuegen: '+ HINZUFÜGEN',
    programmsprachen: 'Programmsprachen', spracheHinzu: 'Sprache hinzufügen',
    holenSprachenFehlen: 'Noch nicht dabei: {sprachen}',
    versSprache: 'Versammlungssprache',
    versSpracheDesc: 'Bestimmt die Sprache des Arbeitshefts beim Programm-Import.',
    progLangsLbl: 'Weitere Programmsprachen',
    progLangsDesc: 'Neue Importe holen das Programm zusätzlich in diesen Sprachen — jeder sieht es dann automatisch in seiner App-Sprache.',
    langSearchPh: 'Sprache suchen …', langCount: 'Sprachen: {n}', langListNote: 'Sprachliste von jw.org',
    geladenBis: 'Geladen bis {datum}', geladenNichts: 'Noch keine Woche geladen',
    // Planung: alle Wochen und „Holen" (T121, Phase 10, Entwürfe `GWochen`,
    // `GDesktopPlanen`, `GImport`). Die Zahlen stehen hinter dem Wort —
    // „Probleme: 2", nicht „2 Probleme" —, damit die Form in jeder Sprache stimmt.
    alleWochen: 'Alle Wochen', wochenLbl: 'Wochen', naechsteWoche: 'Nächste Woche',
    lageProbleme: 'Probleme: {n}', lageOffen: 'Offen: {n}', lageBereit: 'Bereit zum Senden',
    // Auf der Planungs-Karte des Starts: was noch hinaus muss (`nichtGesendet`).
    lageSenden: 'Zu senden: {n}',
    programmNichtGeholt: 'Programm noch nicht geholt', holen: 'Holen',
    programmHolen: 'Programm holen',
    programmHolenText: 'Das Programm der Woche kommt aus dem Arbeitsheft auf jw.org.',
    // Die Schritte im Blatt — eigene Schlüssel neben dem Knopf „Holen": Manche
    // Sprachen nennen Schritte im Infinitiv und Knöpfe im Imperativ (it).
    holtProgramm: 'Das Programm wird geholt …', spurHolen: 'Holen', spurPruefen: 'Prüfen',
    programmpunkteN: 'Programmpunkte: {n}', punkteN: 'Punkte: {n}',
    holenHinweis: 'Beim Übernehmen kommt der feste Leiter des Wachtturm-Studiums gleich mit, bei Abwesenheit sein Vertreter. Abwesenheiten werden beim Zuteilen beachtet.',
    uebernehmenZuteilen: 'Übernehmen und zuteilen', nurUebernehmen: 'Nur übernehmen',
    // Was der Parser in der geholten Woche nicht kannte (31.10.2026,
    // `import-week/befunde.ts`): Kasten über der Woche, je Stelle eine Zeile —
    // fett die Stelle („Punkt {n}", ein Abschnitt, eine Sprache), darunter der Satz.
    heftBefundeTitel: 'Unerwartetes im Arbeitsheft',
    heftBefundeText: 'Was die App hier nicht kennt, hat sie geraten. Prüfe diese Stellen nach dem Übernehmen.',
    heftPunkt: 'Punkt {n}',
    heftZeitraum: 'Der Zeitraum der Woche fehlt.',
    heftOhneSeite: 'Zur Woche gab es keine Seite, und das Datum des Gedächtnismahls ließ sich nicht lesen: Unter der Woche steht nichts. Trag den Anlass unter „Woche einrichten“ ein oder hole vor dem Übernehmen später erneut.',
    heftStudienartikel: 'Der Studienartikel ließ sich nicht laden: Titel und Lieder des Wachtturm-Studiums fehlen. Holst du vor dem Übernehmen später erneut, können sie da sein.',
    heftLied: 'Kein Lied mit Nummer erkannt.',
    heftLeer: 'Keine Programmpunkte erkannt.',
    heftNummern: 'Davor fehlt womöglich ein Programmpunkt.',
    heftUnvollstaendig: 'Nummer, Titel, Minuten oder Plätze fehlen.',
    heftUnbekannt: 'Diese Art Programmpunkt kennt die App noch nicht — die Plätze sind geraten.',
    heftBibellesung: 'Die Bibellesung ist womöglich falsch erkannt.',
    heftStudium: 'Das Versammlungsbibelstudium ist womöglich falsch erkannt.',
    heftGliederung: 'Anders aufgebaut als die deutsche Fassung, nach der sich die App richtet — Plätze oder Texte können verschoben sein.',
    // Derselbe Kasten nach dem Übernehmen über dem Plan der Woche (1.11.2026),
    // bis ein Planer „Geprüft" wählt; die betroffenen Punkte tragen die Marke.
    // `heftBefundeMarkiert` nur, wenn unten wirklich ein Punkt markiert ist.
    heftBefundePlanText: 'Das hat die App beim Holen geraten. Prüfe diese Stellen.',
    heftBefundeMarkiert: 'Betroffene Programmpunkte sind unten markiert.',
    heftGeprueft: 'Geprüft',
    heftGeraten: 'Beim Holen geraten',
    aktuellLbl: 'Aktuell:', entfernen: 'Entfernen', abwesendChip: 'Abwesend',
    sheetSchonHeute: 'An diesem Tag schon',
    // Der Grund am Platz eines Gesprächspartners, der nicht zum Führer passt (`konfliktPartner`).
    paarPasstNicht: 'Passt nicht als Paar',
    // {w} = Breite des Auslastungs-Fensters (LOAD_WEEKS in data/auslastung.ts).
    // Nicht ausschreiben: beim letzten Wechsel von 4 auf 5 blieben ar/fa/ur
    // bei der alten Zahl stehen, ohne dass es jemandem auffiel.
    aufgabenInW: 'Aufgaben in {w} Wochen: {n}',
    // Zuteilen (T121, Entwurf `GZuteilen`). Die Zeile unter einem Namen beginnt
    // klein: {wann} ist „vor 12 Wochen" aus Intl, {zeitraum} „7.–11. September".
    werUebernimmt: 'Wer übernimmt?', nameSuchen: 'Name suchen',
    mitBereichN: 'Mit diesem Aufgabenbereich: {n}', aufgabenInWochen: 'Aufgaben in {w} Wochen',
    vorschlag: 'Vorschlag', zuletztWann: 'zuletzt {wann}',
    // Wenn die Person später schon wieder dran ist und das näher liegt: „als Nächstes in 2 Wochen".
    naechstesWann: 'als Nächstes {wann}',
    abwesendZeitraum: 'abwesend {zeitraum}',
    // Die Spalte zum Zuteilen am Desktop, solange kein Platz gewählt ist.
    zuteilenLeer: 'Wähle im Programm einen Platz, um ihn zu besetzen.',
    toastWillkommen: 'Willkommen, {name}!', toastZugeteilt: 'Zugeteilt · noch nicht gesendet',
    toastEntfernt: 'Zuteilung entfernt', toastKeineOffen: 'Keine offenen Plätze',
    toastAutoN: 'Automatisch vergebene Zuteilungen: {n}',
    // Nach „Rückgängig" in der Meldung von „Automatisch": was wieder offen ist.
    toastAutoZurueck: 'Zurückgenommen · wieder offene Plätze: {n}',
    toastAbsentP: '{name} ist in dieser Woche abwesend',
    toastVonBis: 'Bitte Von und Bis angeben',
    toastAbwAdd: 'Abwesenheit eingetragen', toastAbwDel: 'Abwesenheit entfernt',
    toastPersonNeu: 'Neue Person angelegt',
    toastDienstDel: 'Dienst entfernt', toastDienstAdd: 'Dienst hinzugefügt', toastNameEingeben: 'Bitte einen Namen eingeben',
    toastGruppeNeu: 'Gruppe hinzugefügt', toastGruppeDel: 'Gruppe entfernt',
    toastProgLangAdd: 'Programmsprache hinzugefügt — beim nächsten Holen kommt sie auch für geladene Wochen',
    toastProgLangDel: 'Programmsprache entfernt',
    toastAuxAn: 'Zusätzliche Klasse eingerichtet', toastAuxAus: 'Zusätzliche Klasse aufgehoben',
    // Nach „Holen" und „Übernehmen" (T121, Phase 10) — bis dahin sprachen sie vom Import.
    toastAlleWochen: 'Das Arbeitsheft hat noch keine weitere Woche', toastImportiert: 'Woche übernommen',
    importOhneDb: 'Holen nicht möglich — keine Datenbank angebunden',
    importFehler: 'Das Programm ließ sich nicht holen',
    // Die Woche gibt es auf jw.org noch nicht in der Sprache der Versammlung —
    // `import-week` meldet `sprache-fehlt` (bis Phase 10 kam der Satz deutsch).
    holenSpracheFehlt: 'Diese Woche gibt es auf jw.org noch nicht in der Sprache der Versammlung',
    // T123: Der Name einer Person hat einen eigenen Schlüssel — `nameLbl`
    // benennt auch Versammlung, Gruppe, Trolley, Plan, Termin und Hilfsdienst,
    // und das sind im Polnischen, Russischen und Ukrainischen zwei Wörter
    // („Nazwa" / „Imię i nazwisko"). Ebenso der fehlende Titel eines neuen
    // Programmpunkts: Dort stand bis T123 „Bitte einen Namen eingeben", auf
    // Polnisch „Wpisz imię" — der Vorname einer Person.
    personNameLbl: 'Name', toastTitelEingeben: 'Bitte einen Titel eingeben',
    notifZuteilung: 'Neue Zuteilung', notifErinnerung: 'Erinnerung', notifPlan: 'Plan veröffentlicht',
    notifEntzug: 'Zuteilung zurückgezogen',
    // Abgelegt (Stand und Schicht, 5. bis 14.10.2026): Eine Schicht fiel aus
    // oder hatte eine neue Zeit oder einen neuen Ort. Die Glocke hält die
    // Zeilen 30 Tage.
    notifOzAusfall: 'Schicht fällt aus', notifOzGeaendert: 'Schicht geändert',
    // Trolleys (T121, Phase 7) — aus der Function `trolley` und, am Vortag,
    // aus `send-reminders`.
    notifTrolleyEingetragen: 'Für den Trolley eingetragen',
    notifTrolleyAbgesagt: 'Trolley-Termin abgesagt',
    notifTrolleyDazu: 'Partner gefunden',
    notifTrolleyEntfaellt: 'Trolley-Termin entfällt',
    notifTrolleyMorgen: 'Erinnerung: Trolley morgen',
    notifUnerreichbar: 'Unbestätigte Zuteilungen (nicht erreichbar)',
    notifErinnerungBest: 'Erinnerung: Zuteilung bestätigen',
    notifErsatzGesucht: 'Ersatz gesucht', notifErsatzGefunden: 'Ersatz gefunden',
    notifZutGesendet: 'Zuteilung gesendet', notifZutsGesendet: 'Zuteilungen gesendet', notifProgImportiert: 'Programm importiert',
    rolleAeltester: 'Ältester', rolleDag: 'Dienstamtgehilfe', rolleVerk: 'Verkündiger', rolleKeine: 'Keine',
    // Zusätzliche Klasse (jw.org S-38, Absatz 27). Die Begriffe stammen aus
    // dem Artikel „Anweisungen für die Leben-und-Dienst-Zusammenkunft" in der
    // jeweiligen Sprache — auxKlassen ist dort die Abschnittsüberschrift.
    // Bis zum 14.10.2026 stand hier auch `auxDesc`, der erste Satz von Absatz
    // 27 im Singular, gemessen in allen 34 Sprachen; die neuen Einstellungen
    // (T121) zeigen statt seiner nur „Für die Schulungsaufgaben" (`auxKurz`) —
    // wer den Satz wieder braucht, findet ihn in der Git-Geschichte.
    // auxRatgeberHint ist der Satz zum Ratgeber — wo er allein nicht lesbar
    // ist („Cada una …"), mit der Klasse ausgeschrieben. Die Stärke des Verbs
    // folgt der S-38 der jeweiligen Sprache („soll", nicht „muss"). Gegen
    // WOL 1201038 in allen 34 Sprachen gehalten am 27.9.2026. Der
    // deutsche Satz ist für sich lesbar und steht deshalb wörtlich da („zur
    // Verfügung stehen"; bis zum 1.10.2026 umschrieben als „da sein").
    auxKlassen: 'Zusätzliche Klassen',
    auxKlasse: 'Zusätzliche Klasse',
    auxHauptsaal: 'Hauptsaal',
    auxRatgeber: 'Ratgeber',
    auxRatgeberHint: 'Für jede zusätzliche Klasse soll ein befähigter Ratgeber zur Verfügung stehen, vorzugsweise ein Ältester.',
    privVorsitz: 'Vorsitz', privVortrag: 'Vorträge', privGebet: 'Gebete',
    // Der Programmteil vor dem Vortrag (4.10.2026): „Schätze aus Gottes Wort ·
    // Vorträge“ (`privLabel`), gebaut wie „Schulungsaufgaben · Vorträge“ — vorher
    // hieß der Bereich nur „Vorträge“ und las sich als jeder Vortrag. Gemessen am
    // Inhaltsverzeichnis der S-38 (WOL 1201038, p4) in allen 34 Sprachen und
    // gegen die Überschrift des Arbeitshefts gehalten (FRAG); ru ohne die «» der S-38.
    privSchaetze: 'Schätze aus Gottes Wort',
    // Besprechungen leiten (4.10.2026) — das Wort ist das des Arbeitshefts
    // („Besprechung." vor der Zeit), je Sprache gemessen (FRAG in translate-data.ts),
    // die Form folgt „Studium leiten“.
    privBesprechung: 'Besprechungen leiten',
    privSchulung: 'Schulungsaufgaben', privStudium: 'Studium leiten',
    bereichDurch: 'Durch „{bereich}“ immer dabei',
    privBibellesung: 'Bibellesung', privLeser: 'Leser',
    geschlecht: 'Geschlecht', bruder: 'Bruder', schwester: 'Schwester',
    privWtLeiter: 'Wachtturm-Studium-Leiter', privWtVertreter: 'Vertreter (Wachtturm-Studium)',
    wtRollenLabel: 'Feste Rollen',wtRollenHint: 'Der feste Leiter des Wachtturm-Studiums kommt von selbst in jede neue Woche, bei Abwesenheit sein Vertreter.',
    // Die Warnung über der Personenliste, wenn eine feste Rolle mehrfach vergeben ist.
    wtRollenDoppeltHint: 'Leiter und Vertreter sind je eine Person. Ist eine Rolle mehrfach vergeben, nimmt die automatische Zuteilung irgendeinen davon. Tippe auf einen Namen, um die Rolle dort abzuschalten.',
    // `s89Partner` beschriftet drei Flächen: den Druckbogen, den einzelnen
    // Zettel und — über `privLabel` — den Aufgabenbereich „nur Partner". Seit
    // die Rolle im Programm „Partner" heißt, hieß das Feld daneben noch
    // „Gesprächspartner/in". Nur Deutsch gekürzt; die anderen 33 Sprachen
    // trugen dort ohnehin schon ein kurzes Einzelwort (Assistant, Ayudante, 補助).
    s89Title: 'Aufgabe in der Leben-und-Dienst-Zusammenkunft', s89Name: 'Name', s89Partner: 'Partner',
    s89Datum: 'Datum', s89Aufgabe: 'Aufgabe', s89Punkt: 'Schulungspunkt', s89Ort: 'Durchzuführen im',
    s89Open: 'S-89 anzeigen',
    // Der Verweis an einer Schulungsaufgabe: das Formular beim Wort genannt,
    // seine Nummer dahinter — „S-89" allein sagt nur dem etwas, der es kennt.
    s89Kurz: 'Zettel (S-89)',
    // Im S-89-Blatt ab dem Tablet (Entwurf GDesktopAufgaben): druckt den einen Zettel.
    s89DieserZettel: 'Diesen Zettel drucken',
    // Die Leiste „S-89 drucken" beim Planen (29.10.2026): wie viele Zettel
    // herauskommen, und der Schalter, der jedem Partner eines Gesprächs einen
    // eigenen mitdruckt. Bis dahin stand neben dem Schalter nur „Partner".
    s89ZettelN: 'Zettel: {n}', s89AuchPartner: 'Auch für Partner',
    s89Note: 'Hinweis: Quelle und Schulungspunkt für deine Aufgabe findest du im Arbeitsheft.',
    confirmTitle: 'Bitte bestätige deine Zuteilungen',
    bestaetigen: 'Bestätigen', bestaetigt: 'Bestätigt', verhindert: 'Ich bin verhindert', verhindertChip: 'Abgesagt',
    kannNicht: 'Ich kann nicht', absagen: 'Absagen', dochBestaetigen: 'Doch bestätigen',
    ersatzHint: 'Wenn du einen Hilfsdienst absagst, wird automatisch ein Ersatz aus dem Kreis der Qualifizierten gesucht.',
    einspringenTitle: 'Einspringen', einspringenHint: 'Für diese Hilfsdienste wird ein Ersatz gesucht — kannst du übernehmen?',
    uebernehmen: 'Übernehmen',
    // Wer abgesagt hat, beim Ersatzgesuch (T189).
    gesuchFuer: 'für {name}',
    // Das Blatt vor dem Übernehmen (T185). {ort} ist `navAufgabenLong`.
    uebernehmenFrage: 'Übernehmen?',
    uebernehmenGesuch: '{name} kann nicht — es wird Ersatz gesucht.',
    uebernehmenDanach: 'Danach steht der Dienst unter „{ort}“. Kannst du doch nicht, sagst du dort ab.',
    // Freie Plätze (4.10.2026, seit T142 nur Hilfsdienste): unbesetzte Plätze
    // gesendeter Wochen, für die man den Aufgabenbereich hat.
    freiePlaetzeTitle: 'Freie Plätze',
    // Seit T134 eine eigene Seite: der Abschnitt der freien Plätze und die leere Seite.
    freiePlaetzeNochFrei: 'Noch niemand eingeteilt',
    freiePlaetzeLeer: 'Gerade sucht niemand Ersatz, und es ist nichts frei, was du übernehmen kannst.',
    freiePlaetzeHint: 'Hier ist noch niemand eingeteilt, und du hast den Aufgabenbereich dafür. Wer zuerst übernimmt, ist eingetragen, und die Aufgabe ist damit bestätigt.',
    toastPlatzUebernommen: 'Danke! Du bist eingetragen',
    // Die drei Stufen des Ampel-Punkts im Planen — Legende und Screenreader
    // („Gebet: Jörg Roth wartet auf Bestätigung"). Dieselben Wörter wie beim
    // Eingeteilten selbst (`bestaetigt`, `verhindertChip`), klein im Satz: Ein
    // Stand heißt in jeder Rolle gleich.
    zusageBestaetigt: 'bestätigt',
    zusageWartet: 'wartet auf Bestätigung',
    zusageAbgesagt: 'abgesagt',
    // Planen (T121, Entwurf `GPlanen`): die Spur der Woche und die Lage der
    // Plätze. „Problem" steht in der Legende für abgesagt oder im Konflikt;
    // „Zuteilen" heißt auch der offene Platz — er sagt, was dort zu tun ist.
    spurWoche: 'Stand der Woche', spurZuteilen: 'Zuteilen', spurSenden: 'Senden', spurZusagen: 'Zusagen',
    // Die Spur eines Weiteren Plans (Phase 5f): Einzahl, wo der Abschnittstitel
    // `wpAbgeschlossen` in vielen Sprachen Mehrzahl ist; „Entwurf" ist `wpEntwurf`.
    spurPlan: 'Stand des Plans', spurVeroeffentlicht: 'Veröffentlicht', spurAbgeschlossen: 'Abgeschlossen',
    // Die Zusagen der Woche (Phase 5g, Entwurf `GRueckmeldungen`); der Titel ist
    // `spurZusagen`, „Zu klären" `zuKlaeren`. `{zeit}` ist „vor 13 Stunden" (Intl).
    zusagenWarten: 'Wartet auf Bestätigung',
    zusagenGesendet: 'gesendet {zeit}', zusagenNichtGesendet: 'noch nicht gesendet',
    zusagenLeer: 'In dieser Woche gibt es nichts zu bestätigen.',
    // Wer kein Konto hat, erreicht keine Nachricht (Phase 5g-2): Der Planer sagt
    // es selbst und hakt ab. `{name}` beschriftet den Haken für Vorleseprogramme.
    // Dafür schickt er einen fertigen Text (T241); abgehakt wird erst nach der
    // Antwort. `{zeit}` wie oben — ein Punkt davor, denn es kann auch „jetzt" sein.
    zusagenOhneKonto: 'Noch nicht angemeldet',
    zusagenOhneKontoHinweis: 'Schick ihnen die fertige Nachricht oder sag es ihnen selbst. Hak ab, sobald die Antwort da ist.',
    zusagenWeissBescheid: '{name} weiß Bescheid',
    zusagenNachrichtGeschickt: 'Nachricht geschickt · {zeit}',
    zusagenNachrichtKopiert: 'Nachricht für {name} kopiert. Füge sie jetzt in den Chat ein.',
    // Die Nachricht selbst, in der Sprache der Versammlung. `{aufgaben}` sind
    // ein oder mehrere Absätze: Termin, Punkt, bei Schulungsaufgaben der Partner.
    zuteilungNachricht: 'Hallo {name},\n\ndu bist eingeteilt:\n\n{aufgaben}\n\nKannst du das übernehmen? Gib mir bitte kurz Bescheid.',
    // Unter „Wartet auf Bestätigung". `{wann}` kommt aus Intl: „heute",
    // „morgen", „in 5 Tagen" — ein Zeitadverb mitten im Satz.
    zusagenNaechsteErinnerung: 'Die nächste Erinnerung geht {wann} von selbst raus.',
    zusagenKeineErinnerung: 'Von selbst geht keine Erinnerung mehr raus.',
    zusagenErinnern: 'Jetzt erinnern',
    lageProblem: 'Problem', zuKlaeren: 'Zu klären',
    // Woche einrichten und Programm (T121, Entwurf `GWochePlanen`, `GProgramm`).
    wocheEinrichten: 'Woche einrichten',
    anlassDerWoche: 'Anlass der Woche',
    anlassNormal: 'Normale Woche',
    anlassNormalText: 'Programm wie im Arbeitsheft',
    anlassCoText: 'Dienstvortrag statt Versammlungsbibelstudium',
    // Welche, hängt am Datum des Mahls (`verdraengteZusammenkunft`): Montag bis Freitag die
    // unter der Woche, sonst die am Wochenende.
    anlassMemText: 'Der Abend tritt an die Stelle einer Zusammenkunft',
    // Der Abend des Gedächtnismahls (T243): Dienste, Ort und Uhrzeit legt der
    // Planer selbst fest — Vorgabewerte gibt es keine.
    mahlDiensteText: 'Welche Dienste es braucht, hängt vom Ort ab.',
    mahlDienstPh: 'Anderer Dienst',
    mahlFehltNoch: 'Uhrzeit, Ort und Dienste legst du unter „Woche einrichten“ fest.',
    // Termine vormerken (T242): Kreisaufseher, Kongress und Gedächtnismahl, schon
    // bevor ihre Woche geholt ist. „Zum Vormerken" steht bei allen auf dem Start.
    vormerkenTitel: 'Termine vormerken',
    vormerkenText: 'Kreisaufseher, Kongress und Gedächtnismahl eintragen, sobald sie feststehen.',
    vormerkenBtn: 'Vormerken',
    vormerkenBlattText: 'Alle sehen den Termin auf der Startseite. Beim Holen der Woche trägt die App ihn dort ein.',
    zumVormerken: 'Zum Vormerken',
    toastTermin: 'Termin eingetragen.',
    zusammenkuenfteDieserWoche: 'Zusammenkünfte dieser Woche',
    weitereTermine: 'Weitere Termine',
    weitereTermineText: 'Für alles, was in dieser Woche zusätzlich stattfindet. Erscheint bei allen im Programm.',
    programmTitel: 'Programm',
    programmpunkteBearbeiten: 'Programmpunkte bearbeiten',
    ausArbeitsheft: 'aus dem Arbeitsheft',
    programmHinweis: 'Unter „{abschnitt}“ änderst du Titel und Minuten, ordnest um und fügst eigene Punkte ein. Alles andere kommt aus dem Arbeitsheft und bleibt, wie es ist.',
    programmpunktEinfuegen: 'Programmpunkt einfügen',
    programmpunktTitel: 'Titel',
    // Automatisch und Plan senden (T121, Entwürfe `GAutomatisch`, `GSenden`).
    // „Nur {tag}": der Wochentag der gezeigten Zusammenkunft, aus `Intl`.
    autoKnopf: 'Automatisch',
    autoTitel: 'Automatisch zuteilen',
    autoHinweis: 'Füllt nur offene Plätze. Abwesenheiten, Aufgabenbereiche und Auslastung werden beachtet.',
    // Bei Admin und Planer: Nur für sie gibt es Einschränkungen (`einschraenkungen`).
    autoHinweisPlaner: 'Füllt nur offene Plätze. Abwesenheiten, Einschränkungen, Aufgabenbereiche und Auslastung werden beachtet.',
    // Danach, wenn etwas offen blieb: je Platz, wen „Automatisch" übergangen hat
    // und warum. Die Zahlen stehen nach einem Doppelpunkt, ohne Numerus.
    autoOffenN: 'Offen geblieben: {n}', autoBesetztN: 'Besetzt: {n}',
    autoSchonDranN: 'An diesem Tag schon eingeteilt: {n}',
    autoNiemand: 'Dafür kommt niemand infrage.',
    autoAufgaben: 'Aufgaben im Programm',
    autoUmfang: 'Umfang',
    autoNurTag: 'Nur {tag}',
    ganzeWoche: 'Ganze Woche',
    planSendenAndere: 'Alle anderen wissen schon Bescheid.',
    // „Plan senden": der Planer gibt die fertige Woche frei, und erst dann
    // erfahren die Eingeteilten davon. Der Knopf spricht von der ganzen Woche,
    // nicht vom Reiter darüber — sonst hielte man ihn für dessen Aktion.
    planSenden: 'Plan senden',
    planSendenOffen: 'Noch niemandem mitgeteilte Zuteilungen dieser Woche: {n}',
    planSendenAlle: 'Alle Eingeteilten dieser Woche wissen Bescheid.',
    // Dasselbe für den Gruppenaufseher: nur die Treffpunkte seiner Gruppe.
    fsSendenOffen: 'Noch niemandem mitgeteilte Zuteilungen deiner Gruppe: {n}',
    fsSendenAlle: 'Alle Eingeteilten deiner Gruppe wissen Bescheid.',
    planSendenZuletzt: 'Zuletzt gesendet {zeit}',
    planSendenOhneKonto: 'Ohne App-Konto — bitte persönlich Bescheid geben: {namen}',
    // Führt von dort zu den Zusagen: Unter „Noch nicht angemeldet" steht je
    // Person die fertige Nachricht (T241).
    nachrichtenSchicken: 'Nachrichten schicken',
    toastPlanGesendet: 'Benachrichtigte Personen: {n}',
    toastPlanNichts: 'Es war nichts zu senden',
    // Nach „Jetzt erinnern" (Phase 5g-3): je Person und Tag höchstens eine Erinnerung.
    toastErinnert: 'Erinnerte Personen: {n}',
    toastSchonErinnert: 'Heute wurde schon erinnert',
    toastNiemandZuErinnern: 'Es war niemand zu erinnern',
    erinnerungenCard: 'Erinnerungen',
    remErste: 'Erste Erinnerung', remLetzte: 'Letzte Erinnerung',
    remRepeat: 'Täglich wiederholen, bis bestätigt',
    // Die Erinnerungen als Zeitleiste (T121, Phase 6c-4, Entwurf `GErinnerungen`).
    // {titel} ist der echte Titel der Mitteilung (`notifZuteilung`) — zitiert,
    // nicht abgeschrieben. Die beiden `…Option` stehen allein in der Wahl der
    // letzten Erinnerung und beginnen deshalb groß; `remAmTagKurz` und
    // `remVorher` stehen mitten im Satz. {dauer} kommt aus Intl („1 Tag").
    erinEinleitung: 'So begleitet die App eine Aufgabe – von der Zuteilung bis zum Tag selbst.',
    erinPlanGesendet: 'Plan gesendet', erinPlanSofort: 'Sofort: „{titel}“ mit der Bitte um Zusage',
    erinTageVorAufgabe: 'Tage vor der Aufgabe', erinTaeglich: 'Täglich wiederholen', erinBisZusage: 'bis die Zusage da ist',
    remAmTagOption: 'Am Tag', remVorherOption: '{dauer} vorher',
    erinDieAufgabe: 'Die Aufgabe', erinDanachStill: 'Ab hier meldet sich die App nicht mehr.',
    // Was ohne Einstellung sofort hinausgeht und an wen — am Code gemessen: die
    // Absage in `substitute` (Aufruf 'absage': an jedes Mitglied mit `admin`
    // oder `zuteiler`, also Admins und Planer — Wortlaut wie `wpEntwurfHint`),
    // das Ersatzgesuch ebendort (nur Hilfsdienste, ohne die an dem Tag
    // Abwesenden), der Entzug in `send-plan` (eine Zuteilung, von der die
    // Person wusste: mitgeteilt oder zugesagt, `entzogeneZuteilungen`).
    erinSofortGemeldet: 'Sofort gemeldet', erinAbsage: 'Absage', erinAnPlaner: 'an Admins und Planer',
    erinErsatzAn: 'nur bei Hilfsdiensten: an alle mit diesem Aufgabenbereich, die an dem Tag nicht abwesend sind',
    erinEntzugAn: 'an die Person, wenn ihr die Zuteilung schon mitgeteilt war oder sie zugesagt hatte',
    // Die Function `trolley` meldet dem anderen im Termin, was der eine getan
    // hat; entfernt der Admin einen Trolley, allen Eingetragenen. Am Vortag
    // erinnert `send-reminders` jeden, der eingetragen ist.
    erinTrolley: 'Trolley-Termin eingetragen, dazugekommen oder abgesagt',
    erinTrolleyAn: 'an den Partner; wird ein Trolley entfernt, an alle Eingetragenen',
    erinTrolleyVortag: 'Am Vortag eines Trolley-Termins erinnert die App alle, die eingetragen sind.',
    // Auch das Anmelden verschickt welche (Supabase: Bestätigung, neues Kennwort;
    // ab Phase 8 der Link) — erinnert wird dagegen nie per E-Mail.
    erinMailNur: 'Die App verschickt keine E-Mails.',
    coWoche: 'Besuch des Kreisaufsehers',
    memWoche: 'Gedächtnismahl',
    kongress: 'Kongress',
    lacPh: 'Neuer Programmpunkt, z. B. Örtliche Hinweise', lacAdd: '+ EINFÜGEN',
    vortragThemaPh: 'Vortragsthema eintragen', anfangsliedLbl: 'ANFANGSLIED', liedNrPh: 'Nr.',
    rednerNamePh: 'Name des Redners', rednerVersPh: 'Versammlung des Redners',
    uebernehmenBtn: 'Übernehmen', oderPersonWaehlen: 'Oder aus der eigenen Versammlung wählen:',
    // Beim Treffpunkt-Leiter: der Verweis, hinter dem das Freitextfeld liegt —
    // unter der Liste, denn meist leitet jemand aus der Versammlung.
    fsExternVerweis: 'Jemand von außerhalb (z. B. Kreisaufseher)',
    toastLacAdd: 'Programmpunkt eingefügt · Zeiten angepasst', toastLacDel: 'Programmpunkt entfernt · Zeiten angepasst',
    // Seit „Alles Planen" (15.10.2026) sehen es Admin und Planer — wer plant.
    toastBestaetigt: 'Bestätigt · wer plant, sieht es',
    toastAlleBestaetigt: 'Bestätigt: {n} · wer plant, sieht es',
    // Der Knopf an der Meldung nach dem Bestätigen — und was sein Tipp meldet.
    rueckgaengig: 'Rückgängig',
    toastZusageZurueck: 'Zurückgenommen · wieder offen',
    toastVerhindert: 'Gemeldet · wer plant, erfährt es',
    toastErsatzGesucht: 'Abgesagt · es wird ein Ersatz gesucht',
    toastUebernommen: 'Danke! Du hast den Hilfsdienst übernommen',
    toastUebernommenKonflikt: 'Übernommen · Achtung: du bist an dem Tag schon eingeteilt',
    // Der Server wies das Übernehmen ab (`Abweisung` in lib/daten/schreibweg.ts).
    toastErsatzNichtMehrGesucht: 'Nicht übernommen · für diesen Hilfsdienst wird kein Ersatz mehr gesucht',
    toastPlatzSchonVergeben: 'Nicht eingetragen · den Platz hat schon jemand übernommen',
    // Die Nachricht „Zuteilung zurückgezogen" ging nicht hinaus (`sendPlanEntzug`).
    toastEntzugNichtGemeldet: 'Gespeichert · wer die Zuteilung hatte, wurde nicht benachrichtigt — bitte selbst Bescheid geben',
    notifVerhindert: 'Verhinderung gemeldet',
    // Konten & Mitglieder
    laedt: 'Lädt …',
    stKeineVersText: 'Dein Konto gehört zu keiner Versammlung mehr. Frag bitte die Ältesten nach einem neuen Link.',
    stFehler: 'Daten konnten nicht geladen werden', stFehlerText: 'Beim Laden gab es ein Problem. Versuche es bitte noch einmal.',
    // Error Boundary — Anzeigefehler, nicht Ladefehler
    errTitel: 'Anzeige gestört', errText: 'Dieser Bereich konnte nicht angezeigt werden. Der Rest der App funktioniert weiter.',
    toastSpeicherFehler: 'Änderung konnte nicht gespeichert werden — bitte neu laden',
    // Stehendes Banner statt Toast (T187). {knopf} ist `offlineRetry`.
    speicherFehlerBanner: 'Eine Änderung ist nicht gespeichert.',
    speicherFehlerHint: '„{knopf}“ zeigt, was wirklich gespeichert ist.',
    stErneut: 'Erneut versuchen', stLeer: 'Versammlung ist noch leer',
    stLeerText: 'Es sind noch keine Daten hinterlegt. Bitte wende dich an einen Admin.',
    keinePersonOpt: '— keine Person —', planerLbl: 'Admin', duMarker: ' (du)',
    // Der eigene Platz in den Programm-Ansichten: dasselbe Wort wie `duMarker`,
    // seit T121 in Satzschreibung — es steht dort statt des eigenen Namens.
    chipDu: 'Du',
    toastMitgliedEntfernt: 'Mitglied entfernt',
    // Konfliktprüfungen (Planen)
    konfliktAbsent: '{name} ist abwesend, aber eingeteilt · {tab}',
    konfliktDouble: '{name} ist {n}× in einer Zusammenkunft · {tab}',
    konfliktHelperTask: '{name} hat Hilfsdienst und Aufgabe am selben Tag · {tab}',
    // Gesprächsführer und Partner, die nicht zueinander passen (`partnerGenderOk`).
    konfliktPartner: '{name} passt nicht als Partner zu {zu} — gleiches Geschlecht oder Familie · {tab}',
    // Zählzeile der Warnung „mehrfach vergebene feste Rollen" (Personen).
    // Hier stand daneben die Warnung vor doppelten Anzeigenamen — mit T110
    // entfallen, weil ein doppelter Name sich nicht mehr speichern lässt.
    dublettenRow: '„{name}“ · {n} Personen',
    // Meldung am Namensfeld, wenn den Namen schon jemand trägt (T110).
    nameDoppelt: 'Diesen Namen trägt bereits {name}. Ergänze den Vornamen, damit beide unterscheidbar sind.',
    // Toasts, wenn man das Detail mit dieser Meldung verlässt: Der Name springt
    // auf den Stand beim Öffnen zurück, eine neue Person wird nicht angelegt.
    toastNameNichtGeaendert: 'Name nicht geändert: {name} gibt es schon',
    nameGibtEsSchon: '{name} gibt es schon',
    // Predigtdienstgruppe löschen (Zwei-Tipp-Bestätigung) und Warnung „ohne Gruppe"
    loeschenSicher: 'Wirklich löschen?',
    // Dasselbe für das, was nur herausgenommen wird (`EntfernenKnopf`): eine
    // Person von ihrem Platz, eine Sprache aus dem Programm, ein Konto.
    entfernenSicher: 'Wirklich entfernen?',
    gruppeDelMitglieder: 'Die Mitglieder dieser Gruppe sind danach keiner Gruppe mehr zugeordnet.',
    gruppeDelTreffpunkte: 'Die Treffpunkte dieser Gruppe entfallen.',
    gruppeDelReinigung: 'Die geplante Reinigung dieser Gruppe ist ab dieser Woche wieder offen.',
    ohneGruppeTitle: 'Ohne Predigtdienstgruppe',
    ohneGruppeHint: 'Jeder Verkündiger gehört zu einer Predigtdienstgruppe. Ohne Zuordnung sieht die Person unter „Predigtdienst“ keine Gruppentreffpunkte. Tippe auf einen Namen, um die Gruppe festzulegen.',
    // Auswertung der Zuteilungen (T126, Entwurf vom 16.10.2026). Mengen von
    // Wochen ({dauer}) kommen aus `zeitspanne` (Intl), Zahlen ohne Einheit
    // stehen als „Bezeichnung: {n}". Kein „er" und „sie". „Abstand: …" statt
    // „alle …": „alle 1 Woche" wäre falsch, und so trägt der Satz jede Zahl.
    navAuswertung: 'Auswertung', awZusammenkuenfte: 'Zusammenkünfte: {n}',
    awWeniger: 'Weniger zeigen', awAlleZeigen: 'Alle zeigen',
    awBereichZahl: '{bereich}: {n}',
    awPersonenZahl: 'Personen: {n}',
    awFussnote: 'Gerechnet aus den Wochen in der App, gespeichert wird nichts. Wer abwesend war oder noch nicht dabei, von dem wird für diese Zeit nichts erwartet. Der öffentliche Vortrag, feste Rollen und was dem Vorsitz folgt, zählen nicht mit.',
    awKeineDaten: 'Im letzten Jahr fand noch keine Zusammenkunft statt, die die App kennt.',
    // Die Anwesenden (T152, 29.10.2026): Saalordner und Zoom-Ordner zählen, wer
    // im Saal sitzt und wer per Video zugeschaltet ist; die Auswertung rechnet
    // daraus je Monat. „Ohne Zahl" steht vor den Tagen, an denen eine
    // Zusammenkunft stattfand, aber niemand gezählt hat.
    anwesendTitel: 'Anwesende eintragen', anwesendSaal: 'Im Saal', anwesendVideo: 'Per Video',
    anwesendZusammenN: 'Zusammen: {n}', anwesendSpeichern: 'Speichern', anwesendGespeichert: 'Anwesende gespeichert',
    anwesendUngueltig: 'Nur ganze Zahlen bis {max}.',
    anwesendZahl: 'Anwesend: {n}', anwesendSaalN: 'Im Saal: {n}', anwesendVideoN: 'Per Video: {n}',
    anwesendFehlt: 'Anwesende fehlen', anwesendEintragen: 'Eintragen', anwesendVon: 'Eingetragen von {name}',
    awAnwesenheitKeine: 'Im letzten Jahr sind noch keine Anwesenden eingetragen.',
    awAnwesenheitOhne: 'Ohne Zahl:',
    // Über der Tabelle je Monat (T226; bis dahin über dem Verlauf).
    awAnwesenheitVerlauf: 'Durchschnitt je Zusammenkunft, Monat für Monat',
    awAnwesenheitDrucken: 'Für den Bericht drucken',
    druckAnwesenheitTitel: 'Anwesende bei den Zusammenkünften', druckAnwesendZusammenkuenfte: 'Zusammenkünfte',
    druckAnwesendeZusammen: 'Anwesende zusammen', druckSchnitt: 'Durchschnitt',
    // Tauschen statt absagen (T153, 29.10.2026): ein Hilfsdienst gegen denselben
    // Dienst an einem anderen Tag. Wer fragt, wählt aus, wen die App anbietet;
    // wer gefragt ist, sagt zu oder ab — erst dann ändert sich der Plan.
    tauschAktion: 'Tauschen', tauschGibstAb: 'Du gibst ab', tauschUebernimmstDafuer: 'Du übernimmst dafür',
    tauschUebernimmst: 'Du übernimmst', tauschAnfragen: 'Anfragen', tauschAngefragtBei: 'Angefragt bei {name}',
    tauschZurueckziehen: 'Zurückziehen', tauschSucht: 'Einen Moment …', tauschNiemand: 'Gerade kann niemand mit dir tauschen.',
    tauschHinweis: 'Hier steht nur, wer an deinem Tag kann und an dessen Tag du kannst — und wer für den Dienst freigegeben ist. Erst wenn dein Gegenüber zusagt, ändert sich der Plan, für beide auf einmal.', tauschFragtDich: '{name} fragt dich', neinDanke: 'Nein, danke',
    tauschToastAngefragt: 'Anfrage geschickt', tauschToastGetauscht: 'Getauscht — beide Plätze sind bestätigt', tauschFehlerWeg: 'Diese Anfrage gibt es nicht mehr.',
    tauschFehlerGeaendert: 'Das geht so nicht mehr — inzwischen hat sich der Plan geändert.', tauschFehlerSchonGefragt: 'Für diese Aufgabe läuft schon eine Anfrage.', notifTauschAngefragt: 'Tausch angefragt',
    notifGetauscht: 'Getauscht', notifTauschAbgelehnt: 'Tausch abgelehnt',
    // Ein Gerät hat sich mit dem Link oder Code eines bestehenden Kontos
    // angemeldet (Function `anmelden`): Titel und Text der Glocke, wörtlich wie
    // im Push (`anmelden/texte.ts`).
    notifNeueAnmeldung: 'Neue Anmeldung',
    notifNeueAnmeldungText: 'Mit deinem Zugang wurde ein Gerät angemeldet. Warst du das nicht, sag es bitte den Ältesten.',
    // Ohne App-Konto (30.10.2026): mündlich absprechen, dann gleich tauschen.
    tauschOhneKonto: 'Ohne App-Konto — vorher persönlich absprechen', tauschDirektSicher: 'Abgesprochen? Tauschen',
    tauschHinweisOhneKonto: 'Wer kein App-Konto hat, sieht keine Anfrage. Sprecht euch persönlich ab — dann tauschst du gleich selbst.',
    tauschToastDirekt: 'Getauscht — {name} übernimmt deinen Platz',
    awHilfsdienste: 'Hilfsdienste',
    // „üblich" statt „erwartet" (T195): der Anteil, der jedem Anwesenden im
    // Bereich zufiele — „erwartet: 0" klang nach Statistik und nach Pflicht.
    awNErwartet: '{n} · üblich {e}',
    // Der Befund in einem Wort neben dem Namen (T138): gegen die gerundete Erwartung.
    awMehrN: '{n} mehr', awWenigerN: '{n} weniger', awPasst: 'passt',
    awOhneBereich: 'Bereich nicht vorhanden',
    awNieImZeitraum: 'nie im Zeitraum',
    awAlleDauer: 'Abstand: {dauer}',
    awKeineTreffpunkte: 'Im Zeitraum hat niemand einen Treffpunkt geleitet.',
    awAufgabenErwartet: 'Aufgaben, üblich {e}', awAbwesend: 'Zusammenkünfte abwesend',
    awLetzte: 'Die letzten {dauer}', awAufgabe: 'Aufgabe', awHilfsdienst: 'Hilfsdienst', awAbwesendKurz: 'abwesend',
    // Über den Wochen einer Person, wenn oben Geplantes steht (Betreiber 24.10.2026: „Ergänzen").
    awLetzteUndKommend: 'Die letzten {dauer} und was ansteht',
    awWochenBild: '{name}: Aufgaben {a}, Hilfsdienste {h}, abwesend {w}',
    // Die Wochen einer Person als Kalender (Entwurf `GWochenbildKalender`, 23.10.2026).
    awBeides: 'beides', awAbgesagt: 'abgesagt', awAusgefallen: 'ohne Zusammenkunft', awGeplantKurz: 'geplant',
    awEintragStand: '{bereich} · {stand}',
    awZweiFelder: 'Je Woche zwei Felder: erst die Zusammenkunft unter der Woche, dann die am Wochenende.',
    awJeBereich: 'Je Bereich', awZuletztVor: 'zuletzt vor {dauer}',
    // Wer im Bereich schon eingeteilt ist, wartet nicht (Review 17.10.2026).
    awGeplant: 'geplant: {datum}',
    awNiemandHatIhn: 'niemand hat den Bereich',
    awMehrFreigeben: 'Mehr Personen freigeben: Aufgabenbereiche vergibst du bei der Person.',
    // Absagen (T126, seit 17.10.2026 aufgezeichnet).
    awAbsagen: 'Absagen',
    // Die Auswertung neu gedacht (T226, 1.12.2026): sieben Fragen statt
    // Kennzahlen. Wochen ({dauer}) aus `zeitspanne`, Tage ({datum}) aus `Intl`,
    // Zahlen ohne Einheit als „Bezeichnung: {n}". {punkt} ist die Lektion aus
    // dem Arbeitsheft („th Lektion 11"), {bereiche} eine Aufzählung aus `Intl`.
    awJetztZuTun: 'Jetzt zu tun', awBeimPlanen: 'beim Planen', awUeberblick: 'Überblick', awFuerAdmin: 'für Admin und Älteste',
    awAlleN: 'Alle {n}', awLaedt: 'Einen Moment …',
    awUebersehenTitel: 'Wen haben wir übersehen?', awUebersehenUnter: 'Wartet mehr als doppelt so lange wie sonst',
    awNiemandUebersehen: 'Niemand wartet auffällig lange.',
    awUeblicherAbstand: '{bereich} · üblicher Abstand: {dauer}',
    awNieSeitBereich: '{bereich} · noch nie dran, Bereich seit {datum}',
    awNochNieTitel: 'Noch nie dran', awNochNieFrage: 'Neu im Bereich, oder stimmt der Bereich nicht mehr?',
    awImJahrNie: '{bereiche} · im Jahr nie eingeteilt',
    awUebersehenFuss: 'Je Bereich gezählt, abwesende Wochen nicht. Wer schon eingeplant ist oder insgesamt mehr als seinen Teil hat, steht nicht da.',
    awAmLaengstenOhneTeil: 'Am längsten ohne Teil', awMitBereichN: 'mit dem Bereich: {n}', awKeineSchueler: 'Niemand hat diesen Bereich.',
    awNochKeinen: 'noch keinen', awNeuSeit: 'neu dabei seit {datum}', awNochKeinTeil: 'im Jahr noch kein Teil',
    awZuletztPunkt: 'zuletzt {punkt}', awZuletztTag: 'zuletzt am {datum}', awMitName: 'mit {name}',
    awLektionZweiterMal: '{punkt} zum zweiten Mal',
    awSchulungFuss: 'Im Jahr mit Teil: {n} von {m} · im Schnitt: {d}',
    awSchulungImJahr: 'Schulungsaufgaben im Jahr', awTeileN: 'Teile: {n}', awZumZweitenMal: 'zum zweiten Mal',
    // Im Entwurf hieß die Karte „Wer braucht einen Anruf?" — Betreiber: „etwas weniger aggressives".
    awZusagenTitel: 'Zusagen im Blick', awZusagenUnter: 'Noch nicht bestätigt in den nächsten sieben Tagen oder oft abgesagt',
    awNochNichtBestaetigt: 'Noch nicht bestätigt', awAbsagenImJahr: 'Absagen im Jahr: {n}',
    awZusagenAllesGut: 'Alles bestätigt, und niemand sagt auffällig oft ab.', awZuDenZusagen: 'Zu den Zusagen der Woche',
    awMehrLeuteTitel: 'Wo brauchen wir mehr Leute?', awMehrLeuteUnter: 'Die Bereiche auf den wenigsten Schultern zuerst',
    awKnappMarke: 'knapp', awFastKnappMarke: 'fast knapp', awInFrage: 'In Frage aus dem Bereich {bereich}: {n}',
    awAnwesenheitJeMonat: 'Anwesenheit je Monat',
    awMonat: 'Monat', awSpalteWoche: 'Woche', awSpalteWochenende: 'Wochenende', awSpalteVideo: 'Video',
    awInKlammern: 'In Klammern: wie viele Zusammenkünfte im Monat eine Zahl haben.',
    awTreffpunkteTitel: 'Treffpunkte', awLeiterSchnitt: 'Leiter: {n} · im Schnitt {d} im Jahr',
    awTreffpunkteN: 'Treffpunkte: {n}', awNichtBesucht: 'im Jahr nicht besucht', awKeineGruppenbesuche: 'Noch keine Gruppenbesuche eingetragen.',
    awTrolleyRueckblick: 'Die letzten {dauer} · Termine: {n} · ohne Partner: {m}',
    awTermineN: 'Termine: {n}', awKeineTrolleyTermine: 'In den letzten {dauer} war kein Trolley unterwegs.',
    awTrolleyFehler: 'Die Termine ließen sich gerade nicht laden.',
    // Die App mit den Rechten einer anderen Stufe ansehen (`data/ansicht.ts`).
    // {stufe} ist der Name der Stufe.
    ansichtTitel: 'Ansicht zum Testen',
    ansichtHinweis: 'Zeigt die App so, wie ein Konto dieser Stufe sie sieht. Was du dabei tust, ist echt und geschieht mit deinen Rechten. Nach dem Neuladen gilt wieder dein eigenes Recht.',
    ansichtKeinVersand: 'In der Ansicht zum Testen wird nicht gesendet: Es ginge mit deinen eigenen Rechten wirklich hinaus.',
    ansichtAlsLbl: 'Ansehen als', ansichtLeiste: 'Ansicht als {stufe}',
    ansichtLeisteHinweis: 'Was du tust, ist echt – mit deinen Rechten.', ansichtBeenden: 'Beenden'
}
