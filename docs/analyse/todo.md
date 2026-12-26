# TODO — Abarbeitungsreihenfolge

Arbeitsliste aus der Analyse vom 7. August 2026 (Commit `e2cdb41`).
Begründungen stehen in [befunde.md](befunde.md), [code-review.md](code-review.md),
[pruefergebnisse.md](pruefergebnisse.md), [lesepruefungen.md](lesepruefungen.md),
[umgebungspruefungen.md](umgebungspruefungen.md).

**So ist sortiert:** nach Abhängigkeit, nicht nur nach Schwere. Frühe Aufgaben
machen spätere überhaupt erst überprüfbar — insbesondere T4 (Tests in CI) und T5
(Schreibfehler sichtbar). Innerhalb einer Phase kann man die Reihenfolge tauschen.

**Angaben je Aufgabe:** Was zu tun ist · wo · wie man prüft, dass es wirkt.
Aufwand: ⚡ = Minuten · 🔧 = Stunden · 🏗 = Tag(e).

**Wenn nur ein Tag Zeit ist:** Phase 0 und 1 komplett (T1–T7). Das behebt einen
Totalausfall, verhindert stillen Datenverlust und schafft das Sicherheitsnetz für
alles Weitere.

---

## Phase 0 — Sofort (⚡ zusammen unter einer Stunde)

### T1 · Totalausfall in 30 Sprachen beheben ⚡ ✅ erledigt
**`src/i18n/translate.ts:165`** — in der Regel für die Kurzform
`(Mo|Di|…), <Tag>. <Monat>` steht `MON[m[3]]`; richtig ist **`MONA[m[3]]`**
(Kurzmonat-Tabelle). `MON['Sep']` ist `undefined` → `Invalid Date` →
`Intl.format()` wirft → weißer Bildschirm.

Dieselbe Regel in `makeTr` (Zeile 188) prüfen — dort erzeugt sie „Tue, undefined 8"
statt eines Absturzes, ist aber genauso falsch.

**Prüfen:** Demo-Modus → Profil → Sprache „Italiano" → Glocke antippen. Vorher:
App verschwindet. Nachher: Mitteilungen erscheinen.
→ [pruefergebnisse.md § 0](pruefergebnisse.md)

> **Umsetzung weicht ab (Commit folgt der T-Nummer):** `MON` → `MONA` wäre der
> falsche Fix — die Regel fängt den Monat als `[A-Za-zäöü]+` und bekommt beide
> Formen („8. September" aus dem Programmkopf, „8. Sep" aus den
> Erinnerungstexten). Der Tausch hätte den Absturz nur von der Kurz- auf die
> Langform verschoben und den bestehenden Test `en('Mo, 8. September')`
> gebrochen. Stattdessen: Hilfsfunktion `datumsRegel(...)`, die in **beiden**
> Tabellen nachschlägt und bei unbekanntem Monat die Regel ausfallen lässt
> (Datum bleibt deutsch, statt als `Invalid Date` bei `Intl.format()` zu
> landen). Gilt für alle acht Monats-Nachschläge in beiden Pfaden.
> Prüfung ausgeführt: 30 Sprachen × 9 Datumsformen, vorher 37 rote Tests.

### T2 · Error Boundary einziehen ⚡ ✅ erledigt
Im Projekt gibt es **null** Error Boundaries (`grep` über `src`). Deshalb reißt
jeder Komponentenfehler die ganze App mit.

Einen um `<Content />` in `AppShell.tsx` und einen um den Overlay-Block
(NotificationsPanel/AssignSheet/S89Sheet/MyTaskSheet) legen. Inhalt: Hinweistext
+ „Neu laden".

**Prüfen:** T1 rückgängig denken — ein Fehler im Overlay darf den Rest der App
stehen lassen.

### T3 · `"strict": true` einschalten ⚡ ✅ erledigt
**`tsconfig.app.json`** — kostet **nachweislich 0 Codeänderungen**: `tsc --strict`
über den ganzen Quellbaum meldet 0 Fehler. Der Code ist längst konform, nur
ungesichert.

**Prüfen:** `npx tsc -b` bleibt grün.
→ [pruefergebnisse.md § 2](pruefergebnisse.md)

### T4 · Tests und Lint in die CI ⚡ ✅ erledigt
**`.github/workflows/deploy.yml`** — zwischen `npm ci` und `npm run build` je einen
Schritt `npm test` und `npm run lint` einfügen. 727 Tests laufen heute in keiner
Pipeline.

**Prüfen:** Einen Test absichtlich brechen, pushen, Workflow muss rot werden.

---

## Phase 1 — Stille Fehler sichtbar machen (🔧 ein halber Tag)

> T5 zuerst: Ohne sichtbare Schreibfehler lässt sich bei T6 nicht feststellen,
> ob der Fix greift.

### T5 · Fehlgeschlagene Schreibvorgänge melden 🔧 ✅ erledigt
**`src/lib/data.ts:742-745`** — `run()` schluckt jeden Fehler in `console.error`.
Alle 20 `save*`/`delete*`-Funktionen sind fire-and-forget, der Erfolgs-Toast
entsteht im Reducer **bevor** geschrieben wird. RLS-Verstoß, abgelaufenes Token,
Timeout: Der Nutzer sieht Erfolg, die Datenbank hat nichts.

`run()` einen Fehler-Callback geben, der einen Toast auslöst
(„Änderung konnte nicht gespeichert werden — bitte neu laden").

**Prüfen:** Netz in den DevTools drosseln/blocken, eine Zuteilung vornehmen →
Fehlermeldung statt „Zugeteilt".
→ [code-review.md § 3.1](code-review.md)

### T6 · `schema.sql` vervollständigen 🔧 ✅ erledigt
Es fehlen **`fs_rules`, `fs_weeks`, `is_group_overseer()`** (aus migration-010),
**`reminder_log`** (011) und **`persons.fam`** (013) — obwohl jede Migration
behauptet „schema.sql enthält alles" und `README.md:216` genau diesen Weg anweist.

Folge für jede Neuinstallation: Treffpunkte tot, und **jedes Speichern einer
Person schlägt fehl** (`personToRow` schreibt `fam`) — still, wegen T5.

Zusätzlich: **`lib/data.ts:604`** prüft nur 10 der 12 Abfrageergebnisse —
`fsRulesRow` und `fsWeeksRows` fehlen in der Fehlerliste, deshalb bleibt ein
Ladefehler dort stumm.

**Prüfen:** Frische Supabase-Instanz nur mit `schema.sql` aufsetzen, Person
anlegen und speichern.
→ [lesepruefungen.md § B7](lesepruefungen.md) · Die laufende Instanz ist bereits
vollständig migriert, betroffen sind nur neue.

### T7 · Offline: Ansichts-Aktionen freigeben ⚡ ✅ erledigt
**`src/app/readonly.ts:16-48`** — `openMyTask`, `closeMyTask` und `welcomeShown`
fehlen in der Positivliste. Offline lässt sich die eigene Aufgabe nicht öffnen,
und beim Start erscheint statt der Begrüßung ein „nur lesend"-Toast.

**Prüfen:** Debug-Hash `#stale=2`, Aufgabe antippen.

---

## Phase 2 — Edge Functions absichern (🔧 ein halber Tag, eine Sitzung)

### T8 · `CRON_SECRET` erzwingen ⚡ ✅ erledigt
**`supabase/functions/send-reminders/index.ts:322`** —
`if (CRON_SECRET && …)` lässt bei **fehlendem** Secret jeden durch; die Function
ist mit `--no-verify-jwt` deployt und gibt im Dry-Run die Vorschau **aller**
Versammlungen zurück. In der laufenden Instanz ist das Secret gesetzt (live
geprüft), die Konstruktion bleibt trotzdem fail-open.

Ohne Secret mit 500 abbrechen.

### T9 · `substitute: seek` gegen den Aufrufer prüfen ⚡ ✅ erledigt
**`supabase/functions/substitute/index.ts:253`** — geprüft wird nur die
Mitgliedschaft. Jedes Mitglied kann für **jeden beliebigen** Hilfsdienst-Slot eine
Ersatzsuche auslösen: Push an alle Qualifizierten mit der Aussage „*Name* kann
nicht."

Prüfen, dass der Aufrufer der eingetragene Bearbeiter ist **oder** eine
`verhindert`-Bestätigung für diesen `task_key` existiert.

### T10 · `substitute: take` gegen Doppelübernahme sichern 🔧 ✅ erledigt
**`substitute/index.ts:222-288`** — zwischen Lesen und `PATCH` liegt kein Lock und
keine Vorbedingung. Zwei gleichzeitige Übernahmen überschreiben sich; der zweite
Aufruf löscht per `DELETE confirmations?task_key=eq.…` sogar die Bestätigung des
ersten. Der erste steht danach nirgends, hat aber „übernommen" gesehen.

Vorbedingung mitschicken (nur schreiben, wenn der Slot noch `originalName` trägt)
oder wie `redeem_invite` (migration-012) mit `FOR UPDATE` arbeiten.

### T11 · `substitute` ohne `--no-verify-jwt` deployen ⚡ ⛔ kein Code-Mangel · ✅ deployt
Live-Test zeigt: Der Request erreicht die Function, die Plattform prüft **nicht**
— entgegen dem Deploy-Hinweis in `substitute/index.ts:24`. Der Schutz hängt damit
an einer einzigen Codestelle.

**Prüfen:** `curl -X POST …/functions/v1/substitute -d '{}'` muss
`UNAUTHORIZED_NO_AUTH_HEADER` liefern (wie `send-invite`), nicht
`{"error":"unauthorized"}`.
→ [umgebungspruefungen.md § D3](umgebungspruefungen.md)

> **Nichts zu ändern — Schritt beim Betreiber.** `supabase/config.toml:33`
> setzt für `substitute` bereits `verify_jwt = true`. Die laufende Instanz
> wurde nur vor dieser Datei (bzw. mit dem Flag) deployt. Behoben wird das
> durch ein erneutes `npx supabase functions deploy substitute` aus der
> Repo-Wurzel — die CLI liest die Einstellung dann mit.
>
> **Erledigt am 7. August 2026** — der Betreiber hat `substitute` und
> `send-reminders` neu deployt. Damit sind auch T9/T10/T24 (aus `substitute`)
> und T8/T12/T14 samt der Treffpunkt-Erinnerungen aus T31 (aus
> `send-reminders`) tatsächlich in Betrieb, nicht nur im Repo.
>
> **Nachweis gefahren, grün:** der Aufruf ohne Header liefert jetzt
> `{"code":"UNAUTHORIZED_NO_AUTH_HEADER","message":"Missing authorization
> header"}`. Das stammt von der Plattform, nicht aus `index.ts` — der Schutz
> hängt nicht mehr an einer einzigen Codestelle.
>
> Unter Windows ist `curl` in PowerShell ein Alias auf `Invoke-WebRequest`
> und versteht `-s -X -d` nicht; der Aufruf muss `curl.exe` heißen.

---

## Phase 3 — Themenblock „Datum" (🏗 ein Tag, zusammen erledigen)

> Diese vier hängen an derselben Ursache. Einzeln gemacht, macht man dieselbe
> Stelle viermal auf.

### T12 · Eine einzige Datumsquelle schaffen 🔧 ✅ erledigt
Heute gibt es **vier** Rechnungen für „welcher Kalendertag ist Woche *n*":
`meetingDate` (`meeting-dates.ts:86`, berücksichtigt Sondertermine),
`meetingDateMs` (Z. 106, tut es nicht), `personTimeline` (Z. 76-78, eigene
Variante) und `daysUntil` in `send-reminders` (Z. 236). Der Kommentar in
`meeting-dates.ts:83` behauptet, es gäbe nur eine.

`meetingDate()` zur alleinigen Quelle machen, die übrigen daraus ableiten.

**Prüfen:** Eine Woche mit abweichendem Termin (Gedächtnismahl) — Countdown,
Erinnerung und Abwesenheitsprüfung müssen denselben Tag nennen.
→ [befunde.md U1](befunde.md)

### T13 · Aktuelle Woche aus dem Datum ableiten 🔧 ✅ erledigt
`week.current` wird **nur** in `demo.ts` gesetzt und nie nachgeführt. Folgen:
- **`reducer.ts:885`** startet nach dem Login auf `weekFrom` = der **ältesten**
  geladenen Woche (bis zu ein Jahr zurück)
- **`DashboardScreen.tsx:53`** meldet dauerhaft **„0 Konflikte"** (`curIdx` ist −1)
- Der Chip „AKTUELLE WOCHE" erscheint nie

`current` aus `week.start` + heute berechnen und beim Hydrieren auf diese Woche
springen.

**Prüfen:** Login → Programm zeigt die laufende Woche; Dashboard nennt echte
Konfliktzahlen.
→ [befunde.md B1, B2](befunde.md)

### T14 · Echtes Datum statt Wochenspanne anzeigen 🔧 ✅ erledigt
Importierte Wochen tragen als `Meeting.date` die **Wochenspanne**
(`parse.ts:288`: `date: range` → „7.–13. September"). An der Live-Seite bestätigt:
Das `h1` liefert weder Jahr noch Wochentag noch Uhrzeit.

Betroffen: „Meine Aufgaben", Dashboard-Hero, **S-89-Formular**
(`planning.ts:729`), Programm-Kopf, Push-Text. `person-timeline.ts` rechnet es
bereits richtig — dieselbe Logik (T12) überall verwenden.

**Prüfen:** Nach einem Import zeigt „Meine Aufgaben" „Dienstag, 8. September ·
19:00", nicht „7.–13. September".
→ [befunde.md B4](befunde.md)

### T15 · Import: Endzeit aus den Einstellungen rechnen 🔧 ✅ erledigt
`parse.ts:288/388` setzt fest `Ende ca. 20:45` bzw. `11:45`, unabhängig von den
gepflegten Zusammenkunftszeiten. Beginnt die Versammlung um 18:30, steht auf
jedem Programmblatt eine falsche Endzeit.

Ende aus Startzeit + Summe der Programmminuten erzeugen.
→ [befunde.md F5](befunde.md)

---

## Phase 4 — Datenintegrität (🏗 ein bis zwei Tage)

### T16 · Bestätigungen beim LAC-Bearbeiten mitverschieben 🔧 ✅ erledigt
`task_key` ist positionsbasiert. `lacMove` tauscht die Bestätigungen korrekt mit
(`swapPartConfirmations`), **`lacRemove` und `lacAdd` tun es nicht**
(`reducer.ts:755/794`, `persist.ts:196-203`).

Nach dem Löschen eines LAC-Punkts erbt der nachfolgende Punkt die fremde
Bestätigung; der eigentliche gilt wieder als offen und wird erneut erinnert.

**Prüfen:** Punkt bestätigen, davorliegenden Punkt löschen, Status prüfen.
Test analog zu `confirmations.test.ts:78` schreiben.
→ [befunde.md B3](befunde.md)

### T17 · Zusätzliche Klasse in der Doppelbelegungs-Prüfung 🔧 ✅ erledigt
**`planning.ts:183-196`** — `assignmentsInMeeting` iteriert nur `item.names`,
nicht `slotsOf(item, aux)`, und kennt `auxRatgeber` nicht. Direkt daneben machen es
`countOpenSlots`, `changedSlotKeys` und `clearAssignments` über `raeume()` richtig.

Folgen: Der Hinweis „heute schon zugeteilt" bleibt aus; das Dashboard zeigt „frei"
für jemanden, der in der Klasse eingeteilt ist; `takeSubstitute` übersieht den
Konflikt.

**Prüfen:** Person in der Klasse einteilen, dann im Hauptsaal zuteilen → Hinweis
muss erscheinen.
→ [befunde.md B5](befunde.md)

### T18 · Partner-Geschlecht am richtigen Raum prüfen ⚡ ✅ erledigt
**`AssignSheet.tsx:129-133`** — der Gesprächsführer wird in `partItem.names`
gesucht, unabhängig davon, ob der Platz zur Zusätzlichen Klasse gehört
(`partSel.aux`). Die **Auto**-Zuteilung macht es richtig und begründet es
ausdrücklich (`planning.ts:501-511`).
→ [befunde.md B6](befunde.md)

### T19 · Offene Slots einheitlich zählen ⚡ ✅ erledigt
**`planning.ts:320`** — `openSlotLabels` ignoriert Klasse und Ratgeber,
`countOpenSlots` (Z. 250) zählt beide. Der Planen-Kopf nennt deshalb eine höhere
Zahl, als das Banner darunter auflistet.
→ [befunde.md U2](befunde.md)

### T20 · Auslastung: Klasse nur zählen, wenn sie besteht ⚡ ✅ erledigt
**`helpers.ts:262`** — `partWorkload` zählt `item.aux` bedingungslos, auch nachdem
die Klasse abgeschaltet wurde (die Namen bleiben bewusst stehen). Dadurch
bevorzugt die Auto-Zuteilung dauerhaft die Falschen. `hatAuxKlasse` prüfen, wie
alle anderen Leser.
→ [befunde.md B9](befunde.md)

### T21 · Hilfsdienst-Last nur bis `svc.count` ⚡ ✅ erledigt
**`helpers.ts:277`** zählt alle Einträge, `deriveMyTasks` nur `pos < svc.count`.
Wird die Platzzahl reduziert, verschwindet die Aufgabe aus „Meine Aufgaben",
zählt aber weiter als Last.
→ [befunde.md B12](befunde.md)

### T22 · `togglePartner` gleicht die Klasse an ⚡ ✅ erledigt
**`meeting-edit.ts:204-212`** fügt den Partner-Slot nur in `item.names` ein.
Danach hat der Hauptsaal zwei Plätze, die Klasse einen — bis irgendwann
`setAuxClass` erneut läuft. `angleichen()` mit aufrufen.
→ [befunde.md B14](befunde.md)

### T23 · Kandidatenlogik aus `AssignSheet` herausziehen 🔧 ✅ erledigt
341 Zeilen mit UI **und** der gesamten Auswahllogik (Filter, Geschlechtsregeln,
Auslastung, Sortierung) — der wichtigste ungetestete Code der App. T18 wäre mit
einem Test aufgefallen.

Als reine Funktion `kandidaten(state, sel): Candidate[]` extrahieren und testen.
→ [code-review.md § 4.1](code-review.md)

---

## Phase 5 — Übersetzung (🔧 ein halber Tag)

### T24 · Ersatzsuche übersetzbar machen 🔧 ✅ erledigt
**`substitute/index.ts:265/266/300/301`** — „Ersatz gesucht: …", „… kann nicht.
Wer springt ein?" sind fest deutsch und dynamisch, können also nicht über
`NOTIF_TITLE_KEY` laufen. Glocke **und** Push erscheinen in allen 33 Sprachen
deutsch.

`send-reminders` macht es richtig vor: `pushTexte(lang)` + fester Titel-Schlüssel.
→ [befunde.md D5](befunde.md)

### T25 · Fehlende Programm-Fragmente ergänzen 🔧 ✅ erledigt (mit Rest)
30 von 33 Sprachen fehlen 26–34 Einträge in `FRAG` (`i18n/translate-data.ts`).
Produktiv sichtbar sind vor allem **`gerade eben`** (Zeitstempel jeder Mitteilung)
und **`ohne Zuteilungen`** (nach jedem Import); dazu das Gedächtnismahl-Vokabular.
→ [befunde.md D1](befunde.md)

> **Rest bewusst offen.** Ergänzt sind alle Fragmente, die die App selbst
> erzeugt — darunter die beiden produktiv sichtbaren (`gerade eben`,
> `ohne Zuteilungen`). Nicht ergänzt sind **22 veröffentlichte Titel**
> (Studienartikel, Vortragsthemen) und zwei Gedächtnismahl-Fachbegriffe: die
> stehen auf jw.org in jeder Sprache mit dem *dort* gewählten Wortlaut, eine
> eigene Übersetzung wäre eine Erfindung (vgl. B4 „Übersetzungswortlaut").
> Sie stehen als geschlossene Liste `NUR_GEMESSEN_UEBERSETZBAR` im neuen Test
> (`translate-data.test.ts`) — wer sie nachträgt, streicht sie dort und misst
> sie an jw.org. Neue Lücken kann die Liste nicht verstecken, sie ist
> namentlich.
>
> **Nachtrag (13. August 2026, hier vermerkt am 5. Oktober):** Die Titel
> waren keine veröffentlichten, sondern erfundene Demo-Titel im Stil einer
> Veröffentlichung — nachgemessen an der echten Wochenseite. Sie heißen seither
> „Demoaufgabe 1" usw. In der Liste stehen nur noch die zwei
> Gedächtnismahl-Fachbegriffe, und die erzeugt die App nicht (T64/T65 setzen
> Anlass und Ausfall, nicht den Ablauf). Offen ist damit nichts.

### T26 · Vollständigkeitstest für `FRAG`/`EXTRA`/`REF` 🔧 ✅ erledigt
`ui.test.ts` sichert das UI-Wörterbuch vorbildlich ab (inkl. „kein stiller
EN-Rückfall") — für die Programm-Fragmente gibt es **nichts** Vergleichbares.
Genau deshalb blieben T25 und T1 unentdeckt: `translate-data.ts` hat 7,5 %
Funktionsabdeckung.

Zusätzlich einen Test, der `makeTrIntl` über **alle** Sprachen mit **allen**
Datumsformaten durchlaufen lässt (Lang- und Kurzmonat, Kürzel und ausgeschrieben).
→ [befunde.md D3](befunde.md), [pruefergebnisse.md § 3](pruefergebnisse.md)

### T27 · Sprache und Schreibrichtung vor dem ersten Paint ⚡ ✅ erledigt
**`index.html:2`** ist fest `<html lang="de">`; `store.tsx:91-92` setzt `lang`/`dir`
erst nach dem Mount. Arabisch, Hebräisch, Farsi und Urdu rendern zuerst LTR und
klappen dann um. Das Inline-Script macht es für Theme und Schriftgröße bereits
richtig — den gespeicherten `lang`-Wert dort mitlesen.
→ [befunde.md D6](befunde.md)

### T28 · `REF` für id, tl, vi, sw ergänzen ⚡ ⛔ geprüft, kein Mangel

> **Widerspruch (Befund D2 ist überholt).** `REF` enthält alle vier Sprachen
> vollständig — `translate-data.ts` hat für id, tl, vi und sw je neun
> Vorlagen (`th pelajaran N`, `th aralin N`, `th bài học số N`, `th somo la N`
> …). Der neue Vollständigkeitstest in `translate-data.test.ts` prüft das jetzt
> laufend; er meldete beim ersten Lauf **nur `bg`**, und dort fehlt allein
> `wcgKap` — begründet und schon vorher durch einen Test festgehalten
> (Bulgarisch behandelt im Versammlungsbibelstudium eine andere Publikation).
Die Verweis-Vorlagen fehlen für vier Sprachen ohne dokumentierten Grund (für
zh/ja/ko/ar/he/fa/ur ist das Fehlen begründet). „th Lektion 5" und „Gruppe 2"
bleiben dort deutsch.
→ [befunde.md D2](befunde.md)

---

## Phase 6 — Fachliche Lücken (🏗 mehrere Tage — vorher mit dem Koordinator klären)

> Diese Punkte betreffen Abläufe, nicht Code-Qualität. Vor der Umsetzung
> abstimmen, wie die Versammlung es tatsächlich handhabt.

### T29 · Öffentlicher Vortrag: eigener Redner möglich machen 🏗 ✅ erledigt
`parse.ts:391` legt den Slot fest mit `rolle: 'Gastredner'` an; `SKIP_ROLE` filtert
ihn überall heraus. Ein Redner der **eigenen** Versammlung bekommt dadurch keine
`pid`, keine Aufgabe, keine Bestätigung, keine Erinnerung und zählt nicht in der
Auslastung. Umschaltbar machen: eigener Redner (Person) ↔ Gastredner (Freitext).
→ [befunde.md F1](befunde.md)

> **Entschieden (7.8.2026): umschaltbar.** Pro Woche wählbar — entweder ein
> Redner der eigenen Versammlung als echte Person (mit `pid`, Bestätigung,
> Erinnerung und Anrechnung auf die Auslastung) oder ein Gastredner als
> Freitext wie bisher. Beide Fälle müssen nebeneinander bestehen; ein
> auswärtiger Redner soll **nicht** als Person angelegt werden müssen.
> Damit ist T29 fachlich geklärt und nur noch Arbeit.

> **Umgesetzt am 8. August 2026.** Der Schalter ist die Wahl selbst — kein
> zusätzliches Bedienelement:
>
> | Weg im Zuteilungs-Sheet | Rolle im Slot | Folge |
> | --- | --- | --- |
> | Freitext (Name + Versammlung) | `Gastredner · <Vers.>` | wie bisher: kein Flow, keine Anrechnung |
> | Person aus der Liste antippen | `Redner` + `pid` | Aufgabe, Bestätigung, Erinnerung, Auslastung |
>
> Beide Wege stehen im selben Sheet untereinander, jeder führt also zurück.
> `Entfernen` und `Leeren` setzen auf `Gastredner` zurück: ein leerer Platz ist
> auswärtig, sonst besetzte ihn die Auto-Zuteilung — den Redner vereinbart man.
>
> **Kein einziger Sonderweg.** `Redner` steht schlicht nicht in `SKIP_ROLE`;
> alles Weitere folgt daraus von selbst, in den Edge Functions ebenso wie im
> Client. Auch der Begriff musste nicht erfunden werden: `translate-data.ts`
> übersetzt „Redner" seit jeher in allen 33 Fremdsprachen.
>
> Die zweite Hälfte saß im Reducer: er entschied über den Bestätigungs-Flow am
> Auswahl-Flag `sel.guest` statt an der geschriebenen Rolle. Das Flag sagt nur
> „das ist der Redner-Platz" und steht bei **beiden** Fällen auf true — es
> öffnet die Freitext-Felder. Jetzt liest der Reducer die Rolle zurück
> (`slotRolle`).
>
> **Dabei aufgefallen, eigene Ursache, mitkorrigiert:** `gehoertZu` fiel ohne
> `pid` auf den Anzeigenamen zurück — auch bei externen Rednern. Ein Gastredner,
> der zufällig wie ein Bruder der eigenen Versammlung heißt, erhöhte dessen
> Auslastung und galt für ihn als „heute schon zugeteilt"; die Auto-Zuteilung
> überging ihn daraufhin. Die Warnung vor doppelten Anzeigenamen greift dort
> nicht, denn der Gast steht in keiner Personenliste. Für ihn ist der Name kein
> schwächerer Anhalt, sondern gar keiner.
>
> Damit `gehoertZu` das entscheiden kann, ist das Rollen-Vokabular
> (`isGuestRole`, `isSpeakerRole`, `ROLE_OWN_SPEAKER`, `rolleBasis`) von
> `planning.ts` nach `helpers.ts` gewandert — die untere Schicht darf nicht
> nach oben greifen. `planning.ts` reicht es weiter, alle bestehenden
> Import-Wege bleiben gültig, und der Paritätstest vergleicht weiterhin
> Client gegen Edge (er kennt jetzt auch „Redner").
>
> 13 Tests in `src/data/t29.test.ts`, drei im Reducer, zwei in
> `edge-parity.test.ts`. Gegenprobe für beide Hälften einzeln gefahren: ohne
> den `gehoertZu`-Schutz fallen 3, ohne die Reducer-Korrektur 1.
>
> Im Browser nachgestellt: Gastredner-Platz geöffnet, Bruder gewählt → der Slot
> liest „Redner: Uwe Bergmann…" (das `…` ist die ausstehende Bestätigung, die
> es vorher nicht gab); Sheet erneut geöffnet → Freitext-Felder leer und
> erreichbar; Gastredner eingetragen → „Gastredner · Vers. Westtal: K. Steiner✓"
> ohne Flow. Konsole sauber.

### T30 · Sonderwochen setzbar machen 🏗 ✅ erledigt — Zuschnitt erweitert
`week.co`, `week.mem`, `week.memCancel` werden **nur in `demo.ts`** gesetzt. Chips,
Banner und der Dienstvortrag-statt-VBS existieren im Produktionsbetrieb nicht.
Ebenso fehlt ein Konzept für Kongresswochen (Zusammenkunft entfällt).
→ [befunde.md F2](befunde.md)

> **Vom Betreiber erweitert (7.8.2026) — das ist mehr als drei Schalter.**
>
> Mehrere Versammlungen teilen sich oft einen Königreichssaal. Hat eine davon
> Dienstwoche (Kreisaufseher), muss eine **andere** ihren Zusammenkunftstag
> verlegen, weil man sich untereinander abstimmen muss. Eine Sonderwoche kann
> also **Tag und Uhrzeit verschieben**, nicht nur den Ablauf ändern. Und es
> gibt weitere Gründe, die einen **Ausfall** rechtfertigen.
>
> Daraus folgt: nicht drei Sonderfälle einzeln bauen, sondern **eine Woche
> kann von der Regel abweichen** — mit optionalem Tag, optionaler Uhrzeit,
> optionalem Ausfall und einem Grund. Die bekannten Fälle sind dann
> Ausprägungen davon:
>
> | Fall | Wirkung |
> | --- | --- |
> | Kreisaufseher-Woche | Dienstvortrag statt Versammlungsbibelstudium; kann bei **anderen** Versammlungen eine Verlegung auslösen |
> | Gedächtnismahl-Woche | Zusammenkunft kann entfallen (`memCancel`) |
> | Kongresswoche | Zusammenkunft entfällt |
> | Verlegung | anderer Tag und/oder andere Uhrzeit, Grund als Freitext |
> | Ausfall | Zusammenkunft entfällt, Grund als Freitext |
>
> **Offene Nebenwirkungen, die mitzudenken sind:** eine verschobene Woche
> verschiebt auch Erinnerungen (`send-reminders` rechnet mit dem regulären
> Tag), die Abwesenheitsprüfung und die Konfliktprüfung. Ein Ausfall darf
> keine Zuteilungen verwaisen lassen. **Nicht nebenbei zu bauen** — dieser
> Punkt gehört geplant, nicht unbeaufsichtigt erledigt.

> **Umgesetzt am 8. August 2026 — als eine Aussage, nicht als Sammlung
> Sonderfälle.** `Week.dev` hält je Zusammenkunft eine `Abweichung`
> (`day`, `time`, `cancelled`, `reason`). Die bekannten Fälle sind
> Ausprägungen davon; ein Kongress ist ein Ausfall mit Grund, eine Verlegung
> ein anderer Tag mit Grund.
>
> **Ein eigenes Feld, nicht `Meeting.date`.** Dort steht Anzeigetext in der
> Sprache der Wochenseite; aus Anzeigetext Werte zurückzulesen war schon
> zweimal die Ursache (T32 die Minuten, T33 das Lied). `Meeting.date` bleibt
> als Quelle bestehen — es trägt die Termine der Alt-Datensätze —, hat aber
> den niedrigeren Rang. Rangfolge überall gleich:
> **Abweichung → `date`-Feld → Einstellungen.**
>
> **Die Nebenwirkungen sind mitgebaut**, alle vier:
>
> | Wirkung | Wo |
> | --- | --- |
> | Erinnerungen folgen dem verlegten Tag, Ausfall erinnert gar nicht | `send-reminders` über `_shared/planung.ts` |
> | Auslastung zählt eine ausgefallene Zusammenkunft nicht | `partWorkload`, `helperWorkload` |
> | Keine Aufgabe, keine Bestätigung, kein Ersatzgesuch | `eachAssignedSlot` |
> | Keine Konflikte, keine offenen Plätze, keine Auto-Zuteilung | `weekConflicts`, `countOpenSlots`, `autoAssignMeeting` |
>
> **Verwaist wird dabei nichts.** Die Zuteilungen bleiben in den Daten stehen;
> sie zählen nur so lange nicht, wie die Zusammenkunft nicht stattfindet. Wird
> der Ausfall zurückgenommen, ist die Planung wieder da.
>
> **Ein Denkfehler, den erst die Tests aufdeckten:** `memCancel` sieht aus wie
> ein Ausfall, ist aber eine **Ersetzung** — der Tab zeigt dann das
> Gedächtnismahl, und das hat eigene Zuteilungen (Vortrag, Gebete, Symbole
> herumreichen). Als Ausfall gelesen, fielen genau diese aus Auslastung,
> Aufgaben und Erinnerungen heraus. Die erste Fassung tat das; vier bestehende
> Tests fielen und hatten recht. `cancelled` meint jetzt das Engere: **es kommt
> niemand zusammen.**
>
> **Die Bedienung kommt ohne einen einzigen neuen Wörterbuch-Schlüssel aus**
> (`src/planen/SonderwochePanel.tsx`) — ein neuer hieße 33 erfundene
> Übersetzungen:
>
> | Element | Woher |
> | --- | --- |
> | Name der Zusammenkunft | `tabMid` / `tabWe` |
> | Wochentage | `Intl` über `LOCALES` — wie im Treffpunkt-Konfliktbanner |
> | „Wochentag" / „Uhrzeit" | `a11yWeekday` / `a11yTime` |
> | „Grund (optional)" | `grundOpt` |
>
> Für „entfällt" gibt es **kein** gemessenes Wort. Geprüft und verworfen: den
> ersten Teil aus `memAusfall` herauszuschneiden — Spanisch trennt mit `;`,
> Japanisch und Koreanisch haben gar keine Trennstelle, Chinesisch nutzt `——`.
> Ein Schnitt hätte in vier Sprachen Bruchstücke ergeben. Stattdessen ist der
> Schalter **positiv** formuliert und trägt den Namen der Zusammenkunft:
> ausgeschaltet neben „Zusammenkunft am Wochenende" ist unmissverständlich, und
> Screenreader sagen es genauso an. Im Banner steht dann der Grund — die Worte
> des Planers, in seiner Sprache, wie ein Name oder ein Vortragsthema.
>
> Mitgezogen: die **Reiter** zeigen den echten Tag der gezeigten Woche
> (`MeetingTabs` bekommt sie jetzt), sonst stünde „Sonntag" über einer
> Zusammenkunft, die auf Samstag verlegt wurde.
>
> 16 Tests in `src/data/t30.test.ts`, 10 weitere in `edge-parity.test.ts`
> (beide Seiten an denselben Eingaben). Gegenprobe: mit `istAusgefallen` fest
> auf `false` fallen 4 — Auslastung, Aufgaben, Konflikte, Auto-Zuteilung.
>
> Im Browser nachgestellt: Wochenende auf Samstag 17:00 verlegt → Reiter
> „Samstag" (Nachbarwoche weiter „Sonntag"), Chip in der Wochen-Navigation;
> abgeschaltet → Termin-Felder verschwinden, Banner mit durchgestrichenem Namen
> und „Kongress in Nürnberg", „0 offene Zuteilungen".
>
> ✅ **Damals offen geblieben, inzwischen erledigt:** Die Kreisaufseher-Woche
> setzte zunächst nur den Chip (`week.co`); **„Dienstvortrag statt
> Versammlungsbibelstudium" tauschte den Programmpunkt nicht aus.** Das ist ein
> Eingriff in den importierten Ablauf, kein Terminthema, und brauchte die
> fachliche Vorgabe (Titel, Dauer, Plätze). Der Betreiber hat sie am 8.8.2026
> gegeben → **T62**.

### T31 · Treffpunkte in den Bestätigungs-Flow aufnehmen 🏗 ✅ erledigt
`eachAssignedSlot` läuft nur über `weeks`, nie über `fsWeeks`. Ein zugeteilter
Treffpunkt-Leiter sah die Aufgabe nicht in „Meine Aufgaben", konnte sie nicht
bestätigen und bekam keine Erinnerung. `FsInstance.leader` hatte zudem keine
`pid`. Widersprüchlich: `reducer.ts:486` setzte trotzdem `pendingNames`.
→ [befunde.md F3](befunde.md)

> **Zuschnitt vom Betreiber geändert (August 2026).** Treffpunkte werden
> **nicht** in Aufgaben oder Hilfsdienste integriert — sie bleiben ein eigener
> Strang. Ihre *Zuteilungsregeln* sollen sich aber eng an denen der Aufgaben
> orientieren, und in „Meine Aufgaben" müssen sie erscheinen.
>
> Umgesetzt: `FsInstance.lpid` (eigener `task_key` `fs|wi|instId`),
> `deriveMyFsTasks` in „Meine Aufgaben" samt Bestätigung, `fsWeekConflicts`
> (Abwesenheit, Doppelbelegung, Serien), Erinnerungen in `send-reminders`, und
> `fsAutoAssign` nach demselben Muster wie die Aufgaben: gleitendes Fenster
> statt aller Wochen (`FS_LOAD_WEEKS = 12`, gemessen), Wartezeit, Tagessperre,
> Wochen-Deckel. Die Erinnerungen brauchten dafür einen Deploy von
> `send-reminders` (derselbe Schritt wie T11) — **am 7. August 2026 erfolgt,
> sie laufen jetzt.**

### T32 · LAC-Minuten sprachunabhängig machen 🔧 ✅ erledigt
`itemMinutes` (`meeting-edit.ts:16`) sucht `/(\d+) Min\./`; der Import übernimmt
die Zeit wörtlich aus der Zielsprache. Bei nicht-deutscher Versammlungssprache
bewirkt „+/−" **nichts** — ohne jede Rückmeldung.

> **Jetzt gemessen statt vermutet (T59).** In 19 geprüften Sprachen steht dort
> „Dak. 3" · „3 分钟" · „٣ دق" · „3 λεπτά" · „3 મિ." — der Ausdruck greift in
> **keiner** außer Deutsch. Der Parser kennt die Zahl inzwischen (er zerlegt die
> Zeitklammer ohnehin und rechnet Ziffern jeder Schrift um): der saubere Weg ist,
> sie als eigenes Feld mitzuführen, statt sie aus dem Anzeigetext zurückzulesen.

Minuten als eigenes Feld führen statt aus dem Anzeigetext zu parsen. Bis dahin
mindestens einen Toast zeigen, wenn nichts passiert.
→ [befunde.md B7](befunde.md)

> **Umgesetzt am 8. August 2026.** `PartItem.mins` bzw. `ImportedPart.mins`
> tragen die Zahl; der Parser legt sie beim Import ab (`ersteZahl` über die
> Zeitklammer). Der Rückfall auf die Meta-Zeile ist geblieben, aber
> schriftunabhängig — dadurch funktionieren **auch bereits importierte Wochen
> ohne erneuten Import**, was eine Datenmigration erspart.
>
> Neu: `src/data/ziffern.ts` liest und **schreibt** Ziffern jeder Schrift ohne
> Tabelle (Unicode legt jeden Ziffernsatz als lückenlosen Zehnerblock ab, die
> Null zuerst). Das Schreiben brauchte es, weil `lacAdjust` die Anzeige
> mitziehen muss: aus „٣ دق" wird „١٥ دق", nicht „15 دق". Die alte Zeile für
> die Sprachvarianten (`.replace(/\d+/, …)`) hätte dort ohnehin nie getroffen —
> derselbe Fehler ein zweites Mal, nur unbemerkt.
>
> Warum die *erste* Zahl der Meta-Zeile die Dauer ist und nicht irgendeine:
> der Parser setzt sie aus Rahmen · Zeit · Quelle zusammen, `settingOf`
> verwirft ziffernhaltige Rahmen, und ohne Zeitangabe entsteht gar keine
> Meta-Zeile. Im thailändischen „3 นาที · lmd บทเรียน 1 ข้อ 5" stehen zwei
> weitere Zahlen — die erste ist trotzdem die richtige.
>
> Abgesichert mit 42 Tests (`src/data/minuten.test.ts`, Ergänzung in
> `parse.sprachen.test.ts`). Gegenprobe gefahren: mit dem alten Ausdruck fallen
> **14** davon, und zwar genau die zehn nicht-deutschen Fassungen plus die
> Feld-Tests — Deutsch bleibt grün. Das ist der Punkt: es war keine Lücke,
> sondern eine deutsche Annahme.

### T61 · `lacAdd` findet das Versammlungsbibelstudium nur auf Deutsch 🔧 ✅ erledigt
Beim Umsetzen von T32 aufgefallen, **nicht** mit erledigt (eigener Punkt, damit
er nicht untergeht): `lacAddIndex` (`meeting-edit.ts`) sucht die Einfügestelle
mit `title.startsWith('Versammlungsbibelstudium')`. Bei nicht-deutscher
Versammlungssprache trifft das nie — ein neuer eigener Punkt landet dann **hinter**
dem Bibelstudium statt davor.

Dieselbe Familie wie T32, aber gutartiger: es passiert etwas, nur an der
falschen Stelle. Strukturell lösbar ohne Textvergleich — das Bibelstudium ist
der Punkt mit einem `leser`-Slot. In `umgebungspruefungen.md` war die Ursache
schon notiert (Soft-Hyphens im Rohtext), ohne dass daraus eine Aufgabe wurde.

> **Umgesetzt am 8. August 2026.** `lacAddIndex` sucht jetzt den Punkt mit
> einem `leser`-Slot. Den vergibt `parse.ts` genau einmal je Zusammenkunft
> (letzter Unser-Leben-Punkt → Leiter + Leser); die von `lacAdd` erzeugten
> Punkte tragen nur `studium`, ein zweiter eigener Punkt reiht sich also hinter
> dem ersten ein statt davor.
>
> `src/data/lac-einfuegestelle.test.ts` prüft sechs Sprachen und vier
> Grenzfälle. Gegenprobe: mit dem alten `startsWith` fallen **7 von 10** —
> genau die fünf nicht-deutschen Fassungen plus die beiden Struktur-Tests,
> Deutsch bleibt grün. Das ist der Beleg, dass es eine deutsche Annahme war.
>
> Dabei aufgefallen: die Fixture in `localize.test.ts` legte das Bibelstudium
> **ohne** Leser-Slot an — so entsteht es real nirgends. Sie ist jetzt
> vollständig; das ist keine Anpassung des Tests an den Code, sondern an den
> Import.

### T33 · Schlusslied nachtragbar machen ⚡ ✅ erledigt · Rest ⛔ gemessen, kein Wort
`applyStudy` fügt das Lied als eigenes Item ein, während der Titel weiterhin
„Schlussworte · **Lied** · Gebet" lautet → das Wort erscheint doppelt. Fehlt das
Lied, lässt sich die Nummer **nicht** nachtragen: `setOpeningSong` kennt nur die
Eröffnung.
→ [befunde.md F11](befunde.md)

> **Umgesetzt am 8. August 2026.** Beide Hälften hatten dieselbe Ursache: das
> Lied wurde als *Ding daneben* behandelt statt als Atom des Titels.
>
> - **Import:** `mitLiedNummer` schreibt die Nummer in das vorhandene
>   „Lied"-Atom, statt ein eigenes Item davorzusetzen. Damit ist der
>   Wochenend-Abschluss genauso gebaut wie die Eröffnung und der Abschluss
>   unter der Woche — und die `insertClose`-Gymnastik, die die Sprachvarianten
>   strukturgleich halten musste, erübrigt sich von selbst.
> - **Nachtragen:** `setOpeningSong` griff stur auf Atom **0** zu; beim
>   Abschluss steht das Lied in der Mitte. Jetzt sucht `songAtomIndex` es.
>   Daraus wurden `setOpeningSong`/`setClosingSong` über einen gemeinsamen
>   Kern, dazu `closingSongNr` und ein Eingabefeld im ABSCHLUSS-Block.
> - **Alt-Wochen** tragen das Lied weiter als eigenes Item; dort schreibt
>   `setClosingSong` die Nummer hinein statt in den Titel, sonst stünde sie
>   zweimal da. Die Dopplung in der *Anzeige* solcher Wochen verschwindet erst
>   mit einem erneuten Import — bewusst nicht nachträglich umgebaut, weil ein
>   entferntes Item alle `task_key` der Sektion verschöbe.
>
> **Zur Beschriftung:** „SCHLUSSLIED" gibt es nur auf Deutsch, und `ui.test.ts`
> verlangt zu Recht, dass jede der 33 Sprachen jeden UI-Schlüssel **selbst**
> übersetzt („Genau so stand der Familien-Block monatelang in 32 Sprachen
> englisch da"). 32 Wörter zu erfinden schied aus. Stattdessen das bereits
> gemessene `SONG_WORD` — das Feld heißt schlicht „LIED" / „SONG" / „שיר",
> im ABSCHLUSS-Block darüber eindeutig genug.
> ⛔ **Gemessen am 17. August 2026 — es gibt kein durchgängiges Wort.** Der
> Auftrag lautete, die 32 Wortlaute an jw.org zu messen. Die Messung ist
> gelaufen, vollständig und an einer echten Parallelquelle; sie trägt nicht.
> `SONG_WORD` bleibt, jetzt aus Beleg statt aus Verlegenheit.
>
> **Die Quelle taugte.** Nicht die S-38-Anweisungen — die sagen „Die
> Zusammenkunft endet mit Lied und Gebet" und kennen den Begriff gar nicht —,
> sondern das **2018er Kongressprogramm** (`CO-pgm18`, Sonntag), dort als
> Programmpunkt „15.50 Schlusslied und Gebet". Es ist die beste erreichbare
> Parallelquelle: **eine** Dokumentkennung, die WOL in **jeder** Sprache
> ausliefert (`wol.jw.org/<lang>/wol/d/r<N>/lp-<lib>/1102018403`, die
> `r`/`lp`-Paare stehen in der Bibliotheksliste `/de/wol/li/r10/lp-x`). Alle
> 34 Fassungen geholt, alle 200.
>
> **Und daran scheitert es**, an derselben Stelle wie „entfällt" in T30: Der
> Programmpunkt nennt Lied **und** Gebet, das Wort für „Schluss" gehört mal
> allein dem Lied, mal beiden zusammen.
>
> | Trennbar (26) | Zeile → Begriff |
> | --- | --- |
> | de en pt nl ru uk cs sk hr sr bg hu el tr sv da fi no tl sw zh ja ko he fa ur | „Closing Song and Prayer" → `Closing Song`; „Zaključna pesma i molitva" → `Zaključna pesma`; „結びの歌と祈り" → `結びの歌`; „Loppulaulu ja -rukous" → `Loppulaulu` |
>
> | Nicht trennbar (8) | gemessene Zeile | was ein Schnitt ergäbe |
> | --- | --- | --- |
> | **fr** | Cantique et prière | — **kein Schlusswort im Text** |
> | es | Canción y oración de conclusión | „Canción" (bloß „Lied") |
> | it | Cantico e preghiera conclusivi | „Cantico" — `conclusivi` steht im Plural für beide, der Singular wäre erfunden |
> | ro | Cântarea și rugăciunea de încheiere | „Cântarea" |
> | pl | Pieśń i modlitwa końcowa | „Pieśń" |
> | id | Nyanyian dan Doa Penutup | „Nyanyian" |
> | vi | Bài hát và cầu nguyện kết thúc | „Bài hát" |
> | ar | الترنيمة والصلاة الختامية | „الترنيمة" |
>
> **Französisch entscheidet die Sache.** Für die sieben anderen ließe sich der
> richtige Alleinstand grammatisch herleiten — das wäre schon Erfindung mit
> Anlauf. Französisch gibt gar nichts her: Die Publikationen kennen
> nebeneinander „cantique final" (33 Treffer als exakte Wendung, durchweg
> erzählend: *„entonner le cantique final"*), „cantique de conclusion" und
> „cantique de clôture". Vier Kandidaten sind kein gemessenes Wort, sondern
> eine Auswahl — und die zu treffen ist genau das, was hier nicht passieren
> soll.
>
> **Der bestehende Weg ist der gemessene.** Die Panel-Überschrift `ABSCHLUSS`
> liegt in allen 34 Sprachen gemessen vor (`CONCLUSION` · `CONCLUSIÓN` ·
> `الختام` · `סיום`) und steht direkt über dem Feld; darunter das ebenfalls
> gemessene `SONG_WORD`. Beide Hälften sind belegt — nur eben getrennt, so wie
> der Schalter in T30 den Namen der Zusammenkunft trägt, statt „entfällt" zu
> erfinden.
>
> **Wer es erneut versucht, fängt hier an:** Die Kennung `1102018403` ist
> sprachunabhängig, die Sprachliste steht oben. Zu suchen wäre eine Quelle, die
> das Schlusslied **allein** nennt — im Kongressprogramm steht es nie ohne das
> Gebet.
>
> Im Browser geprüft (Demo-Daten, Planen → Sonntag): Eintrag „151" macht aus
> „Schlussworte · Lied 76 · Gebet" → „Schlussworte · Lied 151 · Gebet";
> Beschriftungen auf Hebräisch `שיר פתיחה` / `שיר`; Konsole ohne Fehler.

### T34 · Weitere fachliche Punkte 🔧 ✅ erledigt (F12 ⛔ kein Mangel)
- **F6:** ✅ erledigt — `lacAdd` gab neuen Punkten `bereichsKey: 'vortrag'`
  (= öffentlicher Vortrag), jetzt `'studium'` (`meeting-edit.ts:227`). War die
  einzige Zeile des Blocks, die keine fachliche Absprache brauchte.
- **F12:** ⛔ **kein Mangel** (Betreiber, 7.8.2026) — „Wenn man Leser ist, dann
  darf man bei beiden Zusammenkünften lesen. Es braucht keine Unterscheidung."
  Die Asymmetrie zum Vorsitz (`vorsitzMid`/`vorsitzWe`) ist damit gewollt: der
  Vorsitz ist je Zusammenkunft verschieden, das Lesen nicht. Punkt geschlossen.
- **F7:** ✅ erledigt (8.8.2026) — die Personen-Übersicht zeigt jetzt dieselbe
  Warnkachel wie bei doppelten Anzeigenamen, sobald eine feste Rolle mehrfach
  vergeben ist (`doppelteFesteRollen`). Leiter und Vertreter getrennt gezählt.
  Seit dem 4.10.2026 nennt die Kachel die Personen mit Namen (siehe T120,
  Nachtrag vom 4. Oktober).
- **F4:** ✅ erledigt (8.8.2026) — `BRUDER_BEREICHE` benennt die Bereiche, die
  fachlich Brüdern vorbehalten sind; ist einer bei einer Schwester gesetzt,
  steht ein ⚠ neben der Beschriftung. **Keine Sperre** — die Schalter bleiben
  bedienbar, so wie es `PrivToggle` und `isQualified` seit je begründen. Ein
  eigener Test hält fest, dass der Schalter bedienbar bleibt, damit daraus
  nicht versehentlich eine Bevormundung wird. Schulungsaufgaben stehen
  bewusst **nicht** auf der Liste.
- **F8:** ✅ erledigt (8.8.2026) — `fsAutoAssign` reiht Gruppenmitglieder vor
  allen anderen ein. Die Bevorzugung steht **vor** dem Lastvergleich: dahinter
  wäre sie wirkungslos, weil außerhalb der Gruppe fast immer jemand weniger
  geleitet hat. *Innerhalb* der Gruppe entscheidet unverändert dieselbe
  Staffelung, die Fairness bleibt also erhalten — gemessen über sechs Wochen:
  der Gruppentreffpunkt wechselt weiter zwischen den beiden Qualifizierten
  (3 : 3) statt bei einem hängenzubleiben. Kann die Gruppe nicht, greift der
  Rest; ein Platz bleibt nicht offen. Aufseher und Gehilfe gewinnen erst bei
  sonst völligem Gleichstand — stünden sie weiter vorn, leitete der Aufseher
  jede Woche.

---

### T62 · Kreisaufseher-Woche: Dienstvortrag statt Versammlungsbibelstudium 🏗 ✅ erledigt
Beim Umsetzen von T30 aufgefallen, **nicht** mit erledigt (eigener Punkt, damit
er nicht untergeht): `week.co` setzt weiterhin nur den Chip. Der Ablauf bleibt
unverändert — das Versammlungsbibelstudium steht dort, wo in der Dienstwoche
der Dienstvortrag des Kreisaufsehers gehört.

Das ist kein Terminthema (T30 deckt Verlegung und Ausfall ab), sondern ein
Eingriff in den importierten Ablauf: Punkte werden ersetzt, gekürzt und
ergänzt.

> **Fachlich vollständig geklärt (8.8.2026).** Der Betreiber hat den Ablauf
> beider Zusammenkünfte beschrieben; die Umsetzung ist damit nur noch Arbeit.

#### Was sich ändert

| | Punkt | Wirkung |
| --- | --- | --- |
| **Unter der Woche** | Versammlungsbibelstudium | wird zum **Dienstvortrag**, 30 Min., **kein Leser** |
| **Wochenende** | Öffentlicher Vortrag | hält der Kreisaufseher **oder seine Begleitung** |
| **Wochenende** | Wachtturm-Studium | **auf 30 Min. verkürzt** (statt 60) und **ohne Leser** — die Absätze werden nicht gelesen, es werden nur die Fragen des Artikels besprochen |
| **Wochenende** | *neu:* **Schlussvortrag** | 30 Min., am Ende, vom Kreisaufseher oder seiner Begleitung |

**Die Endzeiten verschieben sich nicht** — unter der Woche 30 gegen 30, am
Wochenende −30 (Studium) +30 (Schlussvortrag). `shiftEnd` bleibt außen vor.

#### Titel

„**Dienstvortrag**" und „**Schlussvortrag**" als fester Begriff, das Thema als
zweites Atom dahinter — wie „Bibellesung · Jer 32:6-18". Damit ist der Kopf
übersetzbar und das Thema bleibt Freitext des Planers. „Dienstvortrag" steht in
`translate-data.ts` bereits in allen 34 Sprachen gemessen bereit;
„Schlussvortrag" ist **noch zu messen** (jw.org, nicht erfinden).

#### Plätze — und die Regel dahinter

Alle drei Aufgaben (Dienstvortrag, öffentlicher Vortrag, Schlussvortrag) haben
**je einen Platz, Freitext**, keinen Leser und keine zweite Zeile.

> **Der Kreisaufseher wird nirgends automatisch eingetragen.** Er bringt
> manchmal jemanden mit, den er schult, und diese Begleitung kann eine der drei
> Aufgaben übernehmen — welche, steht nicht fest. Ein „Kreisaufseher-Haken, der
> die Woche füllt" wäre deshalb regelmäßig falsch. Jeder Platz wird einzeln von
> Hand besetzt.

Freitext **nur an diesen drei Plätzen**, nicht an allen: die übrigen Aufgaben
der Woche vergibt die Versammlung wie sonst auch. Der Rednerplatz kann es seit
T29 bereits (`isSpeakerRole`); Dienstvortrag und Schlussvortrag brauchen
dieselbe Behandlung, Rolle `Kreisaufseher` (steht schon in `SKIP_ROLE`: kein
Bestätigungs-Flow, keine Erinnerung, keine Anrechnung, keine Auto-Zuteilung).

#### Lieder — nichts zu tun

Verwendet werden die Lieder des Wachtturm-Artikels, also **wie importiert
vorbelegt**. Ändert der Kreisaufseher eines, ist es praktisch immer das
**Schlusslied**, und das lässt sich seit T33 bereits eintragen. Das Lied im
Wachtturm-Studium bleibt reine Anzeige — der Betreiber hat das am 8.8.2026
ausdrücklich so bestätigt, es wird dort nicht getauscht.

#### Umsetzung (8. August 2026)

**Umgebaut, nicht abgeleitet.** Ausschlaggebend war die Reichweite: an einer
abgeleiteten Woche müssten `countOpenSlots`, `weekConflicts`, `deriveMyTasks`,
die Auto-Zuteilung, das S-89-Formular **und die Edge Functions** vorbeikommen —
letztere lesen rohes JSONB und müssten die Ableitung ein zweites Mal enthalten.
Genau daraus entstand B8. Umgebaute Daten sehen dagegen alle gleich; die Edge
Functions brauchten **keine Zeile** Änderung.

Umbauen heißt nicht wegwerfen: was ersetzt wurde, steht in `week.coData` —
mitsamt Zuteilungen, und je Sprachvariante auch deren Texte. Ausschalten stellt
alles wieder her.

**Vier Dinge, die erst beim Bauen auffielen:**

1. **Die erste Zahl der Meta-Zeile ist nicht immer die Dauer.** Beim
   Wachtturm-Studium steht dort zuerst die Nummer des Studienartikels
   („Studienartikel 28 · 60 Min."). `ersteZahlErsetzen` machte daraus beim
   Kürzen „Studienartikel 30 · 60 Min." — falscher Artikel, unveränderte Dauer.
   Neu: `zahlErsetzen(text, alt, neu)` sucht die Zahl **über ihren Wert**, und
   die alte Dauer kommt aus `item.mins` (T32), nicht aus dem Text. Fehlt `mins`,
   bleibt der Anzeigetext unangetastet — geraten wird nicht.
2. **Die Sprachvarianten tragen eigene Texte.** Ohne Nachführung stand über dem
   Dienstvortrag weiter „Congregation Bible Study", und die englische Fassung
   zeigte „60 Min." für ein Studium mit 30. Beim Zurücknehmen kam der Titel nur
   kanonisch-deutsch wieder. Alle drei Fälle sind jetzt abgelegt und
   wiederhergestellt.
3. **Der Test bestand aus dem falschen Grund.** Er prüfte die Struktur der
   Variante — und `localizedWeek` liefert bei Strukturbruch stillschweigend die
   kanonische Woche, also bestand er in beiden Fällen. Er prüft jetzt den
   **englischen Titel**.
4. **Der Planer kann den Dienstvortrag löschen** (das ✕ der LAC-Zeile). Dann
   fand das Zurücknehmen den Punkt nicht wieder und das Bibelstudium wäre
   verloren gewesen. Es kommt jetzt ans Ende des Abschnitts zurück.

**Der öffentliche Vortrag bleibt bei „Gastredner".** Er nimmt seit T29 Freitext,
funktional ist alles gleich (beide Rollen stehen in `SKIP_ROLE`), und der
Kreisaufseher **ist** ein auswärtiger Redner. Eine zustandsabhängige
Voreinstellung nur für die Beschriftung wäre Aufwand ohne Gewinn.

20 Tests in `src/data/t62.test.ts`, 4 weitere zu `zahlErsetzen` in
`minuten.test.ts`. Im Browser hin und zurück gefahren: eingeschaltet →
„Dienstvortrag · Bleibt wachsam", „Studienartikel 28 · 30 Min." nur noch mit
Leiter, „Vortrag · 30 Min."; ausgeschaltet → alles wieder da, samt Leser und
„60 Min.".

### T63 · Die übrigen Termine der Dienstwoche 🏗 ✅ erledigt
Zur Dienstwoche gehört mehr als die beiden Zusammenkünfte. Der Betreiber hat es
am 8.8.2026 genannt und ausdrücklich **auf später** gelegt — hier notiert, damit
es nicht untergeht:

| Termin | Besonderheit |
| --- | --- |
| **Pionierbesprechung** | zu einem variablen Zeitpunkt in der Woche |
| **Besprechung mit Dienstamtgehilfen und Ältesten** | zu einem weiteren, anderen Zeitpunkt |
| **Versammlungstreffpunkte** | in dieser Woche zu abweichenden Zeiten |

Die ersten beiden sind **neue Terminarten** — sie hängen an keiner
Zusammenkunft und passen weder in `weeks` noch in `fsWeeks`. Der dritte könnte
mit den vorhandenen Treffpunkt-Instanzen abgedeckt sein (`FsInstance` ist je
Woche änderbar); das ist beim Angehen zuerst zu prüfen, bevor etwas Neues
gebaut wird.

Vor der Umsetzung zu klären: Wer sieht diese Termine (alle, nur Pioniere, nur
Älteste)? Werden sie zugeteilt oder nur angekündigt? Gibt es Erinnerungen?

> **Fachlich geklärt (Betreiber, 17. August 2026).** Vier Fragen gestellt, vier
> beantwortet — und drei davon schneiden den Punkt kleiner, als er aussah:
>
> | Frage | Entscheidung | Folge |
> | --- | --- | --- |
> | Zuschnitt | **eine allgemeine Terminart**, nicht zwei feste Sonderfälle | wie T30: eine Aussage statt einer Sammlung. Pionier- und Ältestenbesprechung sind nur zwei Ausprägungen |
> | Teilnehmerkreis | **alle sehen alles** | kein Pionier-Merkmal, keine Migration, keine Rechteprüfung |
> | Zuteilung | **nur Ankündigung** | kein `task_key`, keine Bestätigung, keine Erinnerung, keine Ersatzsuche — der Termin fasst die Aufgaben-Maschinerie nicht an |
> | Treffpunkte | **etwas anderes fehlt** (siehe unten) | nicht der Termin, sondern der Leiter |
>
> **Zuerst geprüft, was schon geht — ein Drittel des Punktes war bereits da.**
> `FsInstance` trägt Tag, Zeit, Ort und Leiter **je Woche**; `fsInstUpdate`
> ändert Zeit und Ort für genau eine Woche, `fsInstAdd`/`fsInstRemove` fügen
> hinzu und nehmen weg — der Kommentar in `FsPlan.tsx` nennt „z. B.
> Pioniertage" ausdrücklich als Zweck. Die „abweichenden Zeiten der
> Dienstwoche" aus der Tabelle oben brauchen also nichts Neues. Nicht direkt
> umstellbar ist allein der **Wochentag** (heute nur über Entfernen und
> Neuanlegen); das war dem Betreiber nicht der fehlende Punkt.
>
> #### Was zu bauen ist — A: der Termin
>
> `Week.termine`: eine Liste je Woche, jeder Eintrag mit Bezeichnung
> (Freitext), Wochentag, Uhrzeit und Ort. Sichtbar für alle, ohne Bearbeiter.
> Der Ort ist der Wochen-Reiter aus T64 (`WochePanel`) — dieselbe Ebene, die
> auch den Anlass trägt, nach derselben Regel: ein Bedienelement gehört auf die
> Ebene, die es verändert.
>
> Die Bezeichnung **bleibt unübersetzt**, wie `Abweichung.reason`: es sind die
> Worte des Planers. Damit braucht die Bedienung fast nichts Neues —
> `a11yWeekday`, `a11yTime`, `fsOrtPh`, `hinzufuegen`, `entfernen` liegen alle
> gemessen vor.
>
> ✅ **Teil A umgesetzt am 17. August 2026.** `Week.termine` hält die Liste,
> `data/termine.ts` die Logik (anlegen, ändern, entfernen, Reihenfolge). Die
> Bedienung steht im Wochen-Reiter unter dem Anlass — dieselbe Ebene, dieselbe
> Regel wie T64. Angezeigt wird sie im Programm **über** den Reitern, denn ein
> Termin gehört zu keiner der drei Zusammenkünfte, sondern zur Woche; damit
> sieht ihn jeder, auf jedem Reiter.
>
> **Die Wortfrage hat sich erledigt, ohne einen neuen Schlüssel.** Für das
> Bezeichnungsfeld trägt `nameLbl` („Name") — es *ist* der Name des Termins.
> Der Rest kommt aus geprüften Bausteinen: `a11yWeekday`, `a11yTime`,
> `fsOrtPh`, `hinzufuegen`, `a11yRemove`, für „kein Tag" ein Gedankenstrich,
> und die Wochentage aus `Intl` statt aus 34 Wörterbüchern. Eine Überschrift
> braucht der Block nicht: Er steht im Panel des Anlasses, dem er ohnehin
> gehört.
>
> **Übersetzt wird nur, was gemessen vorliegt.** Die Bezeichnung und der Ort
> sind die Worte des Planers und bleiben stehen — wie `Abweichung.reason`. Im
> Browser auf Japanisch nachgestellt: `木曜日 · 19:00 · Pionierbesprechung ·
> Königreichssaal`. Der Wochentag wechselt, der Rest nicht, und genau so ist es
> gemeint.
>
> **Zwei Entscheidungen, die erst beim Bauen auffielen:**
>
> - **Sortiert wird beim Lesen, nicht beim Schreiben** (`termineVon`). Spränge
>   die Zeile schon beim Eintippen des Tages an ihren Platz, verlöre das Feld
>   darunter den Fokus mitten in der Eingabe. `fsSort` darf es beim Schreiben
>   tun, weil dort Zeit und Ort aus fertigen Auswahlfeldern kommen.
> - **Der letzte Termin nimmt das Feld mit.** Sonst bliebe in den Daten für
>   immer ein `termine: []` stehen, und jede Woche, die einmal einen Termin
>   trug, wäre von den übrigen unterscheidbar, ohne es zu sein.
>
> `WEEKDAY_OFFSET` ist dafür aus `meeting-dates.ts` exportiert und die
> Wochentags-Auswahl aus `SonderwochePanel` nach `planen/wochentage.ts`
> gewandert: Zwei Listen deutscher Wochentage wären zwei Gelegenheiten,
> „Sonnabend" zu vergessen — ein eigener Test hält genau das fest.
>
> **11 Tests** in `src/data/termine.test.ts`. Alle vier CI-Schritte grün
> (1860 Tests), Konsole sauber.
>
> #### Was zu bauen ist — B: der Treffpunkt-Leiter als Freitext
>
> **Vom Betreiber am 17.8.2026 nachgereicht** und der eigentliche Kern der
> dritten Zeile: „Der Kreisaufseher leitet in der Regel den Treffpunkt, und der
> ist ja kein Teil der Versammlungspersonen." Gewünscht ist derselbe Weg wie
> beim Redner am Sonntag (T29): Person aus der Liste **oder** Freitext.
>
> ⚠ **Beim Nachsehen eine Falle gefunden — die Abwesenheit der `lpid` reicht
> als Kennzeichen nicht.** `fsMigrateLeaderPids` (`data/fs.ts`) läuft bei jedem
> Laden und hängt **jedem** Leiter-Namen, der eindeutig auf eine Person passt,
> deren Id an. Ein Freitext-Leiter, der zufällig wie ein Bruder der
> Versammlung heißt, würde damit stillschweigend zu ihm: Auslastung, „Meine
> Aufgaben", Erinnerungen. Dieselbe Ursache wie in T29 (`gehoertZu` fiel ohne
> `pid` auf den Namen zurück), nur an der zweiten Datenquelle — und dort
> zusätzlich mit einem Migrationsschritt, der es aktiv wieder herstellt.
>
> Folgerung: Der Freitext braucht ein **eigenes Kennzeichen** an der Instanz,
> so wie T29 die Rolle in den Platz schreibt statt sich auf die fehlende `pid`
> zu verlassen. Die Leser des Namens sind einzeln durchzugehen — mindestens
> `fsMigrateLeaderPids`, `fsWeekConflicts`, `deriveMyFsTasks`, die
> Auslastung, `fsAutoAssign` und `fsRenamePerson`. Genau die Fehlerart, gegen
> die es hier die Vollständigkeitsproben gibt; eine davon (`alle-plaetze`)
> ist der passende Ort.
>
> ✅ **Teil B umgesetzt am 17. August 2026.** `FsInstance.lext` sagt „der
> Leiter ist Freitext"; im Sheet steht dasselbe Paar wie beim Redner —
> Namensfeld mit `ÜBERNEHMEN`, darunter „Oder aus der eigenen Versammlung
> wählen". Ohne neuen Wörterbuch-Schlüssel: `nameLbl`, `uebernehmenBtn` und
> `oderPersonWaehlen` liegen gemessen vor.
>
> **Die Regel hat einen Namen bekommen, statt sich zu wiederholen.**
> `fsLeiterZuteilung(inst)` gibt den Freitext-Leiter gar nicht erst als Person
> aus. Sie war an sechs Stellen fällig, und **vier davon lagen außerhalb von
> `fs.ts`** — genau die „vergessenen Aufrufer", von denen es hier elf im
> Review gab:
>
> | Wo | Was ohne die Regel geschähe |
> | --- | --- |
> | `fsMigrateLeaderPids` | macht den Freitext bei **jedem Laden** wieder zur Person — der Fehler wäre selbstheilend in die falsche Richtung |
> | `fsAutoAssign` (Last) | der Kreisaufseher erhöht die Auslastung des Gleichnamigen, die Auto-Zuteilung übergeht ihn daraufhin |
> | `deriveMyFsTasks` | fremde Leitung in „Meine Aufgaben" |
> | `fsWeekConflicts` | Abwesenheit des Gleichnamigen wird als Konflikt gemeldet |
> | `fsRenameLeader` | Umbenennen des Bruders benennt den Kreisaufseher mit um |
> | `person-timeline`, `kandidaten`, `FsProgram`, `FsPlan` | fremde Leitung in der Zeitleiste, blockierter Kandidat, falsches „DU", falsche Markierung |
> | **`send-reminders`** | erinnert den gleichnamigen Bruder an eine Leitung, die er nicht hat ⚠ **Deploy nötig** |
>
> **Dabei aufgefallen und mitkorrigiert:** Der Chip trug das
> Bestätigungs-Zeichen `✓` auch beim Freitext — „✓" heißt *bestätigt*, und der
> Kreisaufseher hat die App gar nicht.
>
> ✅ **Und beim Gastredner nachgezogen (17.8.2026, auf Ansage des Betreibers).**
> Dieselbe Ursache, eigene Stelle: `MeetingSection` setzte `showStatus` auf
> `Boolean(slot.name)`. Jetzt fragt es `isGuestRole` — damit fällt der Haken
> nicht nur beim Gastredner weg, sondern auch bei den
> **Kreisaufseher**-Plätzen aus T62 (Dienstvortrag, Schlussvortrag,
> öffentlicher Vortrag der Dienstwoche); beide stehen in `SKIP_ROLE`, und am
> Wort zu prüfen wäre der stille Rückschritt gewesen.
>
> **Die Regel war zweimal vergessen worden, deshalb hat sie jetzt einen
> Wächter.** `HelpersPanel` führte sie seit jeher richtig („Gruppen-Rotation
> ist keine Person"), aber als gewöhnlichen Ausdruck mitten in einer
> Eigenschaft — sichtbar nur, wer genau diese Datei liest. T29 baute daneben
> und übernahm sie nicht; T63 wäre denselben Weg gegangen, wäre es beim
> Nachstellen im Browser nicht aufgefallen. Ein Verhaltenstest trägt hier
> wenig (MeetingSection 0 %, FsPlan 1,5 % Abdeckung), also eine **Probe am
> Quelltext** nach dem Muster von `aufgaben-label-quelle.test.ts`:
> `src/planen/slot-status-quelle.test.ts` führt alle vier `SlotChip`-Aufrufer
> namentlich samt ihrer `showStatus`-Angabe. Genau einer darf unbedingt sein —
> der Ratgeber der Zusätzlichen Klasse, und der ist immer ein Bruder der
> eigenen Versammlung. Wer einen fünften Aufrufer hinzufügt oder eine Angabe
> ändert, wird rot und muss sich entscheiden.
>
> Gegenprobe auch hier gefahren: mit dem alten `Boolean(slot.name)` fällt die
> Probe. Im Browser nachgestellt: „Gastredner · Vers. Nordheim: M. Hartmann"
> ohne Haken, „Vorsitz: A. Brenner✓" mit, „Simon Krüger…" behält das
> ausstehende Zeichen, die Gruppen wie bisher ohne.
>
> **11 Tests** in `src/data/t63-leiter-freitext.test.ts`, in denen der
> Freitext-Leiter absichtlich wie ein Bruder der Versammlung heißt
> („K. Steiner"). Gegenprobe gefahren: mit zurückgenommenen Wachen fallen
> **8 von 11**; jede Wache ist einzeln belegt. Im Browser nachgestellt: „Jonas
> Berger" als Freitext eingetragen → Chip „Leiter: Jonas Berger" **ohne** ✓,
> während der echte Jonas Berger am Mittwoch seines behält. Konsole sauber,
> alle vier CI-Schritte grün (1846 Tests).
>
> ✅ **`send-reminders` ist deployt** (17.8.2026, 21:29:47 — Version 26), also
> nach dem Commit `7c75489` (21:17:06), der die Wache trägt. `functions list`
> zeigt `verify_jwt: false`, wie `config.toml` es für diese eine Function
> vorsieht: Sie ruft der Cron-Job ohne Nutzer-Login, geschützt über
> `CRON_SECRET`. Das Flag `--no-verify-jwt` beim Deploy passt hier deshalb —
> anders als bei `substitute`, wo es 2026 der Fehler war (T11).
>
> **Rauchtest gefahren, beide Wege 401:** ohne Header und mit falschem Secret.
> Der Rumpf ist das schlichte `Unauthorized` aus dem Handler, nicht das JSON
> der Plattform — es kommt also von Code, der erst **nach** dem Laden des
> Moduls samt `_shared/` läuft. Damit ist belegt, dass das neue Bündel
> wirklich hochgekommen ist und nicht nur hochgeladen wurde. Mit gültigem
> Secret wurde bewusst **nicht** gerufen: `SEND_PUSH` ist scharf.
>
> **T63 ist damit vollständig** — beide Teile gebaut, belegt und in Betrieb.

### T64 · Der Anlass der Woche — und wo er eingestellt wird 🏗 ✅ erledigt
Aufgefallen beim Nachziehen des Designs: Hakt man **BESUCH DES KREISAUFSEHERS**
an, ändert sich auch das Wochenende — der Schalter steht aber im Panel der
Zusammenkunft **unter der Woche**.

#### Der Befund

[SonderwochePanel](../../src/planen/SonderwochePanel.tsx) bekommt `tab={mtab}`;
alles darin gilt **einer** Zusammenkunft, und `setAbweichung` trägt den Reiter
als Argument. Der Kreisaufseher-Schalter ruft dagegen `setDienstwoche` **ohne**
Reiter — er gilt der Woche. Zwei Geltungsbereiche in einer Box, benannt nach dem
kleineren; der Quelltext gibt es im Kommentar darüber selbst zu.

Daraus drei Folgen:

1. Auf dem Wochenend-Reiter ist der Ablauf umgebaut, der Griff dazu fehlt.
2. Der Schalter erscheint und verschwindet beim Reiterwechsel, obwohl sich an
   der Sache nichts ändert.
3. Die Termine aus **T63** hätten dasselbe Problem — sie gehören der Woche und
   haben heute keinen Ort.

#### Die Regel

> Ein Bedienelement gehört auf die Ebene, die es verändert. Ein **Schalter oder
> Auswahlfeld** existiert genau dort, wo sich **das Programm selbst** ändert;
> alles andere ist **Dokumentation** — Freitext, der nichts steuert.

#### Der Anlass der Woche (neues Feld)

| Wert | Was er mit der Woche macht | Termin |
| --- | --- | --- |
| Normal | nichts | — |
| Besuch des Kreisaufsehers | baut beide Zusammenkünfte um (T62) | — |
| Gedächtnismahl | **die** Zusammenkunft entfällt, auf deren Tag es fällt | Datum + Uhrzeit |
| Kongress | **beide** entfallen | Zeitraum: von – bis |

Das Gedächtnismahl ist damit **erstmals einstellbar**; bisher stand es nur im
Datensatz.

**Welche Zusammenkunft das Mahl verdrängt, wird abgeleitet, nicht geraten**
(Betreiber, 8.8.2026): „wenn unter der Woche, fällt diese Zusammenkunft aus;
wenn am Wochenende, dann die am Wochenende." Beides ist bekannt — der Wochentag
steht im Datum des Mahls, die Zusammenkunftstage in den Einstellungen. Trifft
das Mahl keinen der beiden Tage, entfällt keine. Und eine Korrektur des Datums
nimmt den alten Strich zurück, sonst stünden nach „erst Dienstag, dann Sonntag"
beide durchgestrichen da.

> **Abweichung vom Plan:** `co`, `mem` und `memCancel` gehen **nicht** im neuen
> Feld auf, sondern bleiben als seine *Wirkungen* bestehen — der Anlass ist die
> *Ursache*. Zwei Gründe, beide hart:
>
> 1. **Die Edge Functions lesen rohes JSONB.** Ersetzte der Anlass die
>    Wirkungen, müssten `send-reminders` und `substitute` die Ableitung ein
>    zweites Mal enthalten — genau daraus entstand B8, und genau deshalb baut
>    T62 den Ablauf in den Daten um, statt ihn abzuleiten.
> 2. **„Der Anlass schlägt vor, die Zusammenkunft entscheidet."** Ginge das
>    Streichen nur über den Anlass, ließe sich der Fall nicht abbilden, in dem
>    der Kongress bloß das Wochenende frisst.
>
> Der angenehme Nebeneffekt: `anlassArt()` liest bei alten Wochen `co`/`mem` —
> es braucht **keine Datenwanderung**.

**„Anderer Grund" ist kein Anlass**, sondern dessen Abwesenheit plus eine Notiz:
„Normal" oben, Freitext unten bei der betroffenen Zusammenkunft. Nähme man ihn
in die Liste auf, verstecke man das Feld für die drei echten Anlässe — und
„Dienstwoche, deshalb Freitag statt Dienstag" ließe sich nicht mehr
danebenschreiben.

**Der Anlass schlägt vor, die Zusammenkunft entscheidet.** „Kongress" schaltet
beide aus, die Schalter darunter bleiben bedienbar — sonst ließe sich der Fall
nicht abbilden, in dem nur das Wochenende ausfällt. Dasselbe Verhältnis wie
zwischen Rhythmus (Einstellungen) und Abweichung (Woche).

#### Warum das Datum der eigentliche Gewinn ist

Der Grund ist Freitext und bleibt **bewusst unübersetzt** — es sind die Worte
des Planers. Wer heute „Kongress" hineinschreibt, lässt ihn für jeden spanischen
oder koreanischen Verkündiger auf Deutsch dastehen. Mit Anlass **und** Termin
bildet die App den Satz selbst: „Kongress vom 16. bis 18. Oktober", aus
gemessenen Bausteinen plus `Intl`.

Die Datumsfelder kosten **kein neues Vokabular**: `s89Datum` („Datum"), `von`
(„VON") und `bis` („BIS") stehen bereits in allen 34 Sprachen.

**„Kongress" ist gemessen** (8.8.2026). Quelle:
<https://www.jw.org/de/bibliothek/broschueren/wille-jehovas/jehovas-zeugen-kongresse/>
— vom Betreiber genannt. Geholt über denselben Weg, den `import-week` geht: Die
deutsche Seite trägt im `otherAvailLangsChooser` je Sprache ein `data-url`
(450 Sprachen), daraus die 33 nach `JW_TO_APP`. Gegengeprobt wurde jede Form
einzeln — sie steht **wörtlich** im Fließtext ihrer Seite, nicht nur im
Fragetitel und nicht abgeleitet:

| | | | | | |
| --- | --- | --- | --- | --- | --- |
| de | Kongress | en | assembly | es | asamblea |
| fr | rassemblement | it | congresso | pt | assembleia |
| nl | bijeenkomst | pl | zgromadzenie | ru | конгресс |
| uk | конгрес | ro | congres | el | συνέλευση |
| cs | sjezd | sk | zjazd | hu | kongresszus |
| hr | skup | sr | skup | bg | конгрес |
| sv | sammankomst | da | stævne | fi | konventti |
| no | stevne | tr | ibadet | zh | 大会 |
| ja | 大会 | ko | 대회 | id | kebaktian |
| tl | asamblea | vi | hội nghị | sw | kusanyiko |
| ar | محفل | he | כינוס | fa | گردهمایی |
| ur | اجتماع | | | | |

Aufgeführt ist die **Grundform**, wie sie im Text steht; die Großschreibung
folgt beim Einbau der jeweiligen Sprache. Es ist ein **UI-Schlüssel**, gehört
also nach [de.ts](../../src/i18n/de.ts) und in die 33 Overlays unter
`src/i18n/overlays/`, nicht in `translate-data.ts`.

**Wichtig — es ist der Oberbegriff, nicht der Fachbegriff.** Der Artikel nennt
die drei Anlässe im Jahr einzeln, und dabei zeigt sich: Manche Sprachen haben
ein Wort für beide Arten, andere zwei.

| Sprache | eintägig (Kreis) | dreitägig (Region) | Oberbegriff |
| --- | --- | --- | --- |
| de | Kreiskongress | regionaler Kongress | **Kongress** |
| el | συνέλευση περιοχής | περιφερειακή συνέλευση | **συνέλευση** |
| tr | çevre ibadeti | bölge ibadeti | **ibadet** |
| ja | 巡回大会 | 地区大会 | **大会** |
| fi | kierroskonventti | aluekonventti | **konventti** |
| en | circuit assembly | regional **convention** | **assembly** |
| it | assemblea di circoscrizione | **congresso** di zona | **congresso** |
| hr/sr | pokrajinski sastanak | regionalni **kongres** | **skup** |

Für die App ist der **Oberbegriff** das Richtige: Der Anlass sagt „diese Woche
fallen beide Zusammenkünfte aus", gleich welcher der drei Anlässe es ist. Die
Tabelle oben ist genau dieser Oberbegriff — und zwar so, wie jw.org ihn selbst
verwendet („Sie besuchen einen unserer Kongresse", englisch „attending one of
our assemblies"), nicht als eigene Wahl. Wer es in einer Sprache dennoch
schärfer will, entscheidet das dort bewusst; erfunden ist dann nichts, es steht
beides gemessen da.

**Der erste Eintrag der Liste braucht kein Wort:** ein **„—"** genügt. Ein
Gedankenstrich ist in jeder Sprache und jeder Schrift derselbe, und die drei
anderen Einträge tragen die Bedeutung. Die Alternativen kosten mehr und leisten
weniger: das Hausmuster `keinePersonOpt` („— keine Person —") bräuchte „Anlass"
als gemessenes Wort, und `ohneAngabe` („Ohne Angabe") gibt es zwar fertig in
allen 34, sagt aber etwas anderes — dass ein Anlass besteht, den nur niemand
genannt hat.

**Entschieden (Betreiber, 8.8.2026):** Der Kongress trägt **von und bis**, und
**„bis" wird beim Eintragen von „von" mit demselben Wert vorbelegt.** Ein
Kreiskongress dauert einen Tag, ein Regionalkongress drei — mit der Vorbelegung
muss für den kurzen Fall nichts geändert werden, und trotzdem sind **beide Werte
immer gefüllt**. Das ist der eigentliche Gewinn gegenüber einem leeren Ende: es
gibt keinen Sonderfall „kein bis", weder in der Anzeige noch in der
Konfliktprüfung noch beim Erinnerungsversand.

Vorbelegt wird nur, solange „bis" leer ist oder vor „von" läge — ein bereits
eingetragenes Ende darf eine spätere Korrektur des Anfangs nicht überschreiben.
Die Anzeige bildet daraus beides: „Kongress am 17. Oktober", wenn von und bis
gleich sind, sonst „Kongress vom 16. bis 18. Oktober".

Beide Beschriftungen (`von`, `bis`) stehen bereits in allen 34 Sprachen gemessen
bereit.

**Dieselbe Vorbelegung gilt bei den Abwesenheiten** (Betreiber, 8.8.2026) — und
beim Umsetzen stellte sich heraus: **dort gibt es sie längst.** In
[AufgabenScreen.tsx](../../src/aufgaben/AufgabenScreen.tsx) steht
`if (iso && (!to || to < iso)) setTo(iso)`, Buchstabe für Buchstabe dieselbe
Regel, die hier für den Kongress beschlossen wurde. Die Notiz, dort sei sie
nicht vorhanden, war falsch. Die Wochen-Ansicht folgt damit einem vorhandenen
Muster, statt ein zweites zu erfinden — und `toastVonNachBis` bleibt in beiden
Fällen als Rückversicherung für den, der das Ende absichtlich vor den Anfang
setzt.

#### Wo es eingestellt wird: ein vierter Reiter

Vorschlag des Betreibers (8.8.2026): rechts von „Predigtdienst" ein weiterer
Reiter als **Stift-Symbol**, der die Konfiguration der Woche öffnet. Sonst sind
diese Einstellungen nicht zu sehen.

Er schlägt die Alternativen: ein Panel über den Reitern kostet auf jeder
gewöhnlichen Woche Höhe; ein verstecktes Stift-Symbol am Wochenbereich findet
man nicht; und ein Chip als Schalter existiert nicht, solange nichts gesetzt ist.

Strukturell ist es eine Wiederholung. `MeetingTab = MeetingKey | 'fs'` kennt
bereits einen Reiter, der keine Zusammenkunft ist, und
[persist.ts](../../src/app/persist.ts) ist mit `mtab` der eine Trichter zurück.
Wird der Typ breiter, hört diese Zeile auf, sauber zu verengen — der Compiler
zeigt also jede Stelle, die sich entscheiden muss.
[reducer.ts](../../src/app/reducer.ts) hat die Regel „dieser Reiter ist nicht
erlaubt → zurück auf `mid`" schon (heute für `fs`).

Zuschnitt:

- Eine **Ansicht**, kein Sheet — alle anderen Reiter tauschen den Inhaltsbereich.
  Ein Overlay wäre ein Knopf, der wie ein Reiter aussieht.
- Nur im **Planen**, nur für **Planer**: das Programm ist für alle nur lesend,
  der Gruppenaufseher sieht ohnehin nur „Predigtdienst".
- Inhalt: Anlass + Termin, darunter **beide** Zusammenkünfte mit findet statt /
  Wochentag / Uhrzeit / Grund. Heute geht nur die des aktuellen Reiters —
  „Mittwoch statt Dienstag" **und** „Wochenende entfällt" sind zwei
  Reiterwechsel.
- Später der Ort für **T63**: dessen Termine sind dann keine neue Terminart mehr,
  sondern eine weitere Zeile in einer Liste, die es schon gibt.
- Neues Vokabular: der vorgelesene Name des Reiters und der Titel der Ansicht.
- **Achtung:** Die Reiterleiste bricht bei großem Schriftgrad um, statt seitlich
  zu scrollen. Ein Symbol-Reiter muss das mitmachen und darf nicht wie ein
  kaputter Reiter aussehen, wenn er allein in der zweiten Zeile landet; im
  RTL-Layout bleibt er am Ende der Zeile.

#### Was gleich mit erledigt wird

**1 · Der Schlussvortrag bekommt eine eigene Sektion.**
[meeting-edit.ts](../../src/data/meeting-edit.ts) hängt ihn heute mit
`wtItems.push(vortrag)` unter die Überschrift WACHTTURM-STUDIUM — dort steht
dann ein zweiter Punkt, der keiner ist. Der v3-Prototyp sah dafür eine eigene
Sektion in **Gold** vor; Gold ist am Wochenende unbenutzt (dort nur neutral,
petrol, wein) und in allen elf Farbschemata tokenisiert — **keine neue
Bereichsfarbe nötig**, und inhaltlich passend, denn Gold ist unter der Woche die
Farbe von „Uns im Dienst verbessern". Das Etikett `DIENSTVORTRAG` steht in allen
33 Sprachen gemessen bereit. Die Rücknahme muss dann die **Sektion** entfernen
statt nur den Punkt, und die Sprachvarianten (`Week.alt`) brauchen dieselbe
Sektion — sonst fällt `localizedWeek` stumm aufs Deutsche zurück.

**2 · `TITEL_SCHLUSSVORTRAG` von `'Vortrag'` auf `'Schlussvortrag'`.** In T62 als
Platzhalter markiert, weil nicht gemessen. Der Betreiber hat am 8.8.2026 18
Wortlaute von jw.org geliefert:

| Sprache | Wortlaut | | Sprache | Wortlaut |
| --- | --- | --- | --- | --- |
| en | Concluding Service Talk | | sr | Zaključni službeni govor |
| es | Discurso de servicio final | | bg | Заключителен служебен доклад |
| fr | Discours de service de conclusion | | fi | Viimeinen palveluspuhe |
| it | Discorso di servizio conclusivo | | el | Τελική Υπηρεσιακή Ομιλία |
| pt | Discurso de Serviço Final | | cs | Závěrečný služební proslov |
| nl | Slotlezing | | sk | Záverečný služobný prejav |
| pl | Końcowe przemówienie służbowe | | zh | 最后的演讲 |
| ru | Заключительная служебная речь | | ja | 結びの奉仕の話 |
| uk | Заключна службова промова | | id | Khotbah Dinas Penutup |

Mehr gibt es dort derzeit nicht. Die übrigen 15 Sprachen bekommen **ihr eigenes
gemessenes „Vortrag"** — geprüft: der Schlüssel steht in allen 33 Sprachen.
Im Quelltext als **Rückfall markieren** und die Liste in einem Test festnageln,
wie bei T25 mit den 22 unübersetzten Titeln; sonst liest das später jemand als
Übersetzung von „Schlussvortrag". Der Vollständigkeitstest aus T26 verlangt den
Schlüssel ohnehin in jeder Sprache.

Zwei der 18 brechen das Bildungsmuster: Niederländisch **Slotlezing** und
Chinesisch **最后的演讲** kommen ohne „Dienst" aus. Das sind gut 10 % der
Stichprobe — der Beleg dafür, dass sich die fehlenden nicht zusammensetzen
lassen, sondern gemessen werden müssen.

**3 · Abstand am Kreisaufseher-Schalter** — hat sich erledigt: Der Schalter ist
aus dem Zusammenkunfts-Panel ausgezogen und im Auswahlfeld der Woche
aufgegangen. Wo nichts mehr klebt, braucht es keine Haarlinie.

#### Umsetzung (8. August 2026)

| Was | Wo |
| --- | --- |
| Anlass, Termin, Vorbelegung, Ableitung des Mahl-Ausfalls | [data/anlass.ts](../../src/data/anlass.ts) |
| Bearbeiten-Ansicht | [planen/WochePanel.tsx](../../src/planen/WochePanel.tsx) |
| vierter Reiter (Symbol) | [components/MeetingTabs.tsx](../../src/components/MeetingTabs.tsx) |
| eigene Sektion für den Schlussvortrag | [data/meeting-edit.ts](../../src/data/meeting-edit.ts) |
| `kongress` in 34 Wörterbüchern, `Schlussvortrag` in 33 FRAG-Blöcken | `i18n/` |

**Nur ein neuer Schlüssel**, und der war gemessen: `kongress`. Reiter und
Ansicht heißen `einstellungen`, „kein Anlass" ist ein Gedankenstrich, die
Termin-Felder nutzen `s89Datum`/`a11yTime`/`von`/`bis` — alles vorhanden. Der
Plan hatte zwei weitere veranschlagt.

**Nebenbei aufgeräumt:** `mtab` (View-Tab → Zusammenkunft) stand in drei
Abschriften, alle als `tab === 'fs' ? 'mid' : tab`. Der vierte Reiter machte sie
still falsch — der Compiler zeigte jede, weil `MeetingTab` nicht mehr auf
`MeetingKey` zuweisbar war. Jetzt eine Stelle in `data/helpers.ts`.

**Ein Befund aus der Gegenprobe:** Der Wochentag des Gedächtnismahls kam
zunächst aus `new Date(iso)`. Das ist Mitternacht UTC und in westlichen
Zeitzonen lokal noch der Vortag — es entfiele die falsche Zusammenkunft. Ein
Test dagegen bleibt in Mitteleuropa grün, gleich ob die Absicherung dasteht oder
nicht. Was die Gegenprobe nicht fassen kann, wird nicht abgesichert, sondern
beseitigt: Der Wochentag wird jetzt **gerechnet** (Sakamoto), ganz ohne `Date`.

**Was nicht gebaut wurde:** Das Programm des Gedächtnismahls (Ansprache,
Symbole herumreichen, Ordner-Plätze) erzeugt der Anlass **nicht** — er setzt die
Marke, den Termin und den Ausfall. Wochen, die ein solches Programm mitbringen,
zeigen es weiterhin über `memCancel`. Das Erzeugen wäre ein eigener Punkt.

29 Tests in [data/anlass.test.ts](../../src/data/anlass.test.ts), 8 in
[planen/WochePanel.test.tsx](../../src/planen/WochePanel.test.tsx), 2 in
`t62.test.ts` umgeschrieben. Jede Korrektur einzeln zurückgenommen und der
Testlauf wiederholt — sieben Mutationen, sieben rote Läufe. Im Browser
nachgefahren: Kongress → Chip, beide Zusammenkünfte durchgestrichen, „0 offene
Zuteilungen"; eine wieder angeschaltet → „3 offene", Anlass bleibt;
Kreisaufseher → Sektion DIENSTVORTRAG mit `data-farbe="gold"` zwischen Studium
und Abschluss.

### T65 · Die Gedächtnismahl-Woche fehlt im Arbeitsheft 🏗 ✅ erledigt (13. August 2026)
Vom Betreiber genannt und **an jw.org nachgemessen**: In der Woche des
Gedächtnismahls steht im Arbeitsheft kein Programm — und zwar nicht ein leeres,
sondern **gar keine Seite**.

Ausgabe März/April 2026, acht Wochen, eine Lücke:

| Woche | Seite |
| --- | --- |
| 23.–29. März 2026 | ✓ |
| **30. März – 5. April 2026** | **fehlt** |
| 6.–12. April 2026 | ✓ |

An ihrer Stelle steht `Bibelleseprogramm-für-das-Gedächtnismahl-2026`, und dort
ausgeschrieben: „DONNERSTAG, 2. APRIL — GEDÄCHTNISMAHL (NACH SONNENUNTERGANG)",
14. Nisan. Der 2. April 2026 ist ein Donnerstag und liegt genau in der Lücke.
Das ist ein redaktionelles Mittel, kein Versehen — **und es gilt in jedem Jahr**
(Betreiber, 8.8.2026).

#### Was heute passiert

`discoverWeeks()` ([import-week/index.ts](../../supabase/functions/import-week/index.ts))
sammelt nur Seiten mit `Zusammenkunft-…` im Pfad. Die Gedächtnismahl-Woche ist
keine — der Import springt von 23.–29. März direkt auf 6.–12. April und legt
für sie **gar keine Zeile** an.

Das ist eine Lücke mit Folgen, denn die **Zusammenkunft am Wochenende dieser
Woche findet statt**: Öffentlicher Vortrag und Wachtturm-Studium laufen normal —
nur gibt es keine Woche, in der man sie planen könnte. Und der Anlass
„Gedächtnismahl" aus T64 braucht eine Woche, auf der er sitzen kann.

**Was nicht bricht:** T36 rechnet den Wochenabstand aus `week.start`, nicht aus
dem Index — „N Wochen in Folge" bleibt richtig, obwohl zwei benachbarte Einträge
zwei Kalenderwochen auseinanderliegen. Und `currentWeekIndex` hat den Rückfall
auf die gewählte Woche, wenn heute in keine geladene fällt. Es stürzt nichts ab;
es fehlt etwas.

#### Zuschnitt

**Die App soll die Lücke selbst erkennen** (Betreiber, 8.8.2026), nicht der
Planer die Woche von Hand anlegen. Erkennbar ist sie leicht: `discoverWeeks()`
liefert die Wochen nach `start` sortiert — beginnt die nächste mehr als sieben
Tage nach der vorigen, fehlt eine. Zur Gegenprobe steht auf derselben
Ausgabenseite die Bibelleseprogramm-Seite.

Gebaut werden muss dafür **kein neuer Mechanismus**, nur der vorhandene ohne
seine erste Hälfte: Der Import baut das Wochenende ohnehin als editierbare
Vorlage (im Arbeitsheft steht nur die Zusammenkunft unter der Woche). Für die
Gedächtnismahl-Woche also: Vorlage fürs Wochenende, Zusammenkunft unter der
Woche entfallen, Anlass `mem` samt Datum gesetzt. Das Datum lässt sich aus der
Bibelleseprogramm-Seite **messen** — sie nennt den Tag ausgeschrieben —, und
dann setzt die Ableitung aus T64 den Ausfall von selbst auf die richtige
Zusammenkunft.

> **~~Falle, die zuerst zu bedenken ist:~~ erledigt durch T66.** Der Index einer
> Woche **war** ihre `position` in der Datenbank und steckte in jedem
> gespeicherten `task_key` (T37/T35). Die fehlende Woche hätte deshalb nur
> entstehen dürfen, wenn der Import **an ihr vorbeikäme** — sie nachträglich
> einzuschieben, wenn schon spätere Wochen lagen, verschob alle Positionen
> dahinter und ließ jede bestehende Bestätigung auf die falsche Woche zeigen.
> Seit T66 ist eine Woche ihr Datum: Sie lässt sich jederzeit einschieben, und
> die Reihenfolge, in der importiert wird, spielt keine Rolle mehr.

**Entschieden (Betreiber, 8.8.2026):** Die Woche bekommt einen sichtbaren
Hinweis — es genügt „Gedächtnismahl-Woche" oder Ähnliches —, und der Import legt
sie **stillschweigend** an, ohne eigene Meldung.

> Der Hinweis ist damit **schon gebaut**: `memWoche` („GEDÄCHTNISMAHL") steht
> gemessen in allen 34 Sprachen, und `WeekChips` zeigt den Chip seit T64, sobald
> `anlassArt(week) === 'mem'` gilt. Setzt der Import den Anlass, erscheint er von
> selbst — kein neues Vokabular, kein neuer Baustein.

Die Positions-Falle oben war die erste Entscheidung beim Bauen — **solange**
`position` die Kennung einer Woche war. Genau das war der eigentliche Mangel; er
steht als **T66** und ist erledigt. T65 konnte damit ohne Rücksicht auf die
Reihenfolge gebaut werden.

#### Gebaut am 13. August 2026 — und beim Messen anders geworden

**Die Lücke gibt es nicht in jedem Jahr.** Das war die Annahme im Zuschnitt
oben („es gilt in jedem Jahr"), und sie hält der Messung nicht stand:

| Ausgabe | Gedächtnismahl | Wochenseiten | Lücke |
| --- | --- | --- | --- |
| März/April 2024 | **Sonntag**, 24. März | 9 | **keine** |
| März/April 2026 | **Donnerstag**, 2. April | 8 | 23.3. → 6.4. |

Der Grund ist sauber und erklärt beides: Im Arbeitsheft steht **nur die
Zusammenkunft unter der Woche**. Fällt das Mahl auf einen Werktag, entfällt
genau diese — dann gibt es für die Woche nichts zu drucken. Fällt es aufs
Wochenende, läuft sie normal, und die Seite ist da.

Deshalb wird die Lücke **nicht an ihrem Abstand erkannt**. Das wäre verlockend
und falsch: Zwischen zwei Ausgaben klafft ebenfalls eine, wenn die folgende noch
nicht veröffentlicht ist. Stattdessen wird das Datum auf der
Bibelleseprogramm-Seite gemessen — die es in **beiden** Jahren gibt —, und erst
der Vergleich mit den gefundenen Wochenseiten sagt, ob eine fehlt.

| Was | Wo |
| --- | --- |
| Datum messen, Woche erzeugen, Wochenkopf bilden | [import-week/gedaechtnismahl.ts](../../supabase/functions/import-week/gedaechtnismahl.ts) |
| `discoverWeeks` trägt sie ein — als fehlende oder als vorhandene mit Anlass | [import-week/index.ts](../../supabase/functions/import-week/index.ts) |
| `weekendTemplate` exportiert: das Wochenende findet statt | [import-week/parse.ts](../../supabase/functions/import-week/parse.ts) |
| Der Ausfall wird **im Client** abgeleitet, nicht im Import | [app/reducer.ts](../../src/app/reducer.ts) |
| 26 Tests auf die Messung, 4 auf den Import | [gedaechtnismahl.test.ts](../../supabase/functions/import-week/gedaechtnismahl.test.ts), [reducer.test.ts](../../src/app/reducer.test.ts) |

**Der Ausfall bleibt an einer Stelle.** Die Edge Function setzt nur den Anlass
samt Datum; welche Zusammenkunft er streicht, rechnet `setAnlassTermin` im
Client. Die Regel ein zweites Mal serverseitig zu führen war schon einmal die
Ursache eines Fehlers (B8/T40) — und sie steht ohnehin schon dort, seit T64.

#### Zwei Korrekturen, die dabei anfielen

**1. `memAusfall` aus T64 war zu eng.** Es ließ die Zusammenkunft entfallen,
deren **Tag** mit dem Mahl zusammenfiel. Die Messung widerlegt das: 2026 fehlt
das ganze Wochenprogramm — für **alle** Versammlungen, gleich an welchem Werktag
sie zusammenkommen. Eine Versammlung mit Zusammenkunft am Dienstag hat für den
2. April kein Programm, also kommt sie auch nicht zusammen. Richtig ist die
Kategorie, und das ist genau der Satz des Betreibers vom 8.8.2026: Mahl Mo–Fr →
die Zusammenkunft unter der Woche entfällt, Sa/So → die am Wochenende. Immer
genau eine, nie keine. `setAnlassTermin` braucht die Zusammenkunftszeiten damit
**gar nicht mehr** — der Parameter ist weg.

**2. Wochen über den Monatswechsel wurden nie übersetzt.** Gemessen am
Übersetzer:

| Kopfzeile | Ergebnis (en) |
| --- | --- |
| `23.–29. März` | `March 23–29` ✓ |
| `27. April–3. Mai` | `27. April–3. Mai` ✗ |
| `28. Sep – 4. Okt` | `Sep 28 – Oct 4` ✓ |

Die mittlere ist die Form, die **jw.org tatsächlich liefert** (nachgemessen an
der Ausgabe März/April 2026); die untere steht nur in den Demo- und
Vorlagenwochen dieser App — deshalb passte die Regel zu den eigenen Daten und
nicht zu den fremden. Rund **jede vierte Woche** trug damit in 33 Sprachen eine
deutsche Kopfzeile. Nichts stürzte ab, nichts fiel auf. Der Kopf der
Gedächtnismahl-Woche 2026 heißt „30. März–5. April" — genau diese Form —, also
fiel es hier mit. Die drei Muster stehen jetzt beisammen und werden von **beiden**
Übersetzer-Pfaden benutzt; ein Test verlangt für jede der 33 Sprachen eine
Übersetzung, nicht bloß „wirft nicht".

**Gegenprobe:** 13 Mutationen, 13-mal rot.

> **Was die Tests nicht abdecken, und das steht hier absichtlich:**
> `discoverWeeks` und der Handler in `import-week/index.ts` haben keinen
> Test-Aufbau — sie holen Seiten, und ein Test dagegen wäre entweder ein
> Netzzugriff oder eine nachgebaute jw.org. Die Bausteine sind einzeln geprüft;
> ihr Zusammenspiel wurde stattdessen **gegen die echten Seiten gemessen** (März/
> April 2024 → nur Anlass setzen, März/April 2026 → Woche erzeugen, Januar/
> Februar 2026 → gar keine Leseprogramm-Seite). Ein Test-Aufbau für den Handler
> wäre eine eigene Aufgabe.

> **`import-week` muss neu deployt werden**, sonst ändert sich nichts:
> `npx supabase functions deploy import-week`

### T66 · Eine Woche ist ihr Datum, nicht ihre Nummer 🏗 ✅ erledigt (drei Stufen)
Beim Zuschnitt von T65 aufgefallen und vom Betreiber sofort als Mangel erkannt:
*„das klingt nach einem Problem — müssen wir da die DB fixen, damit hier nicht
Annahmen vorausgesetzt werden, sondern richtige Daten drin liegen?"*

Ja. Der Befund in einem Bild — [schema.sql](../../supabase/schema.sql):

```sql
create table if not exists public.weeks (
  id              uuid primary key default gen_random_uuid(),   -- existiert …
  position        integer not null,                             -- … und wird nicht benutzt
  unique (congregation_id, position)
);
```

**Der stabile Schlüssel ist längst da und liegt brach.** Identität läuft
stattdessen über `position` — eine **Ordnungszahl**, die zugleich als **Kennung**
dient. Das ist die Verwechslung, aus der alles Weitere folgt.

#### Was daran hängt

| Stelle | Was sie annimmt |
| --- | --- |
| `confirmations.task_key` | beginnt mit der Position: `"0\|mid\|part\|2\|1\|0"` |
| `Week.stub` | Platzhalter, **nur** damit der Array-Index die Position bleibt |
| `send-reminders`, `substitute` | lesen `task_key` aus rohem JSONB |
| jede Einfügung in der Mitte | verschiebt alle Positionen dahinter |

T37 hat den Schlüssel **innerhalb** der Zusammenkunft schon von der Position
gelöst (`iid` statt `2|1`). Die **Woche** steht weiterhin als Nummer vorn drin —
der Umbau blieb auf halbem Weg stehen. T36 hat unabhängig davon den
Wochenabstand auf `week.start` umgestellt; die Codebasis wandert also ohnehin in
diese Richtung.

#### Zuschnitt

Die richtige Kennung ist **das Startdatum der Woche** (ISO-Montag): eindeutig je
Versammlung, stabil, für Menschen lesbar und fachlich das, was eine Woche
*ist*. `weeks.id` (uuid) wäre die Alternative, sagt aber nichts — und beim
Bilden eines `task_key` im Client liegt sie nicht vor.

> **Und zwar als Spalte, nicht im Blob** (Betreiber, 8.8.2026: „die Woche sollte
> nicht einfach eine Position haben, sondern ein Startdatum oder so"). Heute
> steht `start` **innerhalb** von `weeks.data` (JSONB). Die Datenbank kann es
> deshalb weder prüfen noch eindeutig halten noch danach sortieren — die einzige
> Integritätsbedingung ist `unique (congregation_id, position)`, also
> ausgerechnet die auf der Ordnungszahl. Genau das ist gemeint mit „richtige
> Daten statt Annahmen".

> **Der Wochenanfang ist immer Montag — und das ist keine Konvention, die wir
> wählen.** Der Betreiber hat zu Recht eingewandt, dass Kulturen die Woche
> verschieden beginnen (Sonntag in Nordamerika, Samstag in Teilen der
> arabischen Welt). Für die *Anzeige* stimmt das; für die *Kennung* ist es
> gegenstandslos: **jw.org definiert die Programmwoche selbst als Montag bis
> Sonntag**, in jeder Sprache. Nachgemessen an der Ausgabe März/April 2026 —
> „2.–8. März", „9.–15. März", „16.–22. März" …, und der 2. März 2026 ist ein
> Montag. Die App übernimmt also die Festlegung des Herausgebers, statt eine
> eigene zu treffen.
>
> Der Code hält das bereits durchgehend ein: der Datumswähler rastert ab Montag
> (`(first.getUTCDay() + 6) % 7`), `fsBase` ist „der Montag der Woche 0", die
> Wochentags-Versätze zählen ab Montag. Neu ist nur, dass es als Entscheidung
> dasteht. **Nicht** verwenden: `Intl.Locale#getWeekInfo()` und alles, was den
> Wochenanfang aus der Sprache ableitet — das gehört in die Anzeige eines
> Kalenders, nie in die Bildung eines Schlüssels.

1. **Neue Spalte** `start date not null` mit `unique (congregation_id, start)`.
   Damit hält die Datenbank selbst, was bisher nur Absprache war: eine Woche je
   Kalenderwoche, keine zwei, keine namenlose.
2. `Week.start` wird **verpflichtend**. Heute setzt es nur der Import; Demo- und
   Vorlagenwochen tragen es nicht (siehe README, Erinnerungs-Versand). Nachtragen
   lässt es sich aus `position` + `fsBase`, und genau das tut die Migration beim
   Füllen der neuen Spalte.
3. `task_key` führt vorn das Datum statt der Nummer:
   `"2026-09-07|mid|part|k3f9x|0"`.
4. Migration schreibt die bestehenden `task_key` um — **eine** Wanderung, danach
   ist die Annahme weg.
5. `send-reminders` und `substitute` ziehen nach und werden neu deployt.
6. **`position` entfällt.** Die Reihenfolge ist `order by start`; eine zweite
   Quelle für dieselbe Aussage wäre wieder eine Annahme, die auseinanderlaufen
   kann.
7. **`Week.stub` wird überflüssig** — seine einzige Begründung ist die
   Index-Ausrichtung. Das ist der Gradmesser dafür, dass der Umbau vollständig
   war: Solange es Platzhalter braucht, trägt der Index noch Bedeutung.

**T65 wartet nicht darauf.** Solange die Lücke erkannt wird, *bevor* die folgende
Woche geladen ist, wird nie in die Mitte eingefügt. T66 nimmt der Sache
anschließend die Zerbrechlichkeit — und mit ihr die Reihenfolge-Abhängigkeit
beim Import überhaupt.

#### Stufe 1 — gebaut am 8. August 2026

**Rein additiv.** `position` bleibt unangetastet, der laufende Client
funktioniert unverändert weiter; erst Stufe 2 stellt den `task_key` um, erst
Stufe 3 lässt `position` und die Platzhalter fallen. So kann der Betreiber die
Migration einspielen, ohne auf einen Deploy warten zu müssen.

| Was | Wo |
| --- | --- |
| `Week.start` ist **verpflichtend** | [data/types.ts](../../src/data/types.ts) |
| Spalte `start date not null` + `unique (congregation_id, start)` | `migration-017`, [schema.sql](../../supabase/schema.sql) |
| `saveWeek` und die Erstbefüllung schreiben sie mit | [lib/data.ts](../../src/lib/data.ts) |
| auch Platzhalter tragen ihr Datum (`montagAn`) | [lib/data.ts](../../src/lib/data.ts) |
| 6 Tests auf die Form der Kennung | [data/wochenkennung.test.ts](../../src/data/wochenkennung.test.ts) |

**Der Compiler hat die Baustellen gezeigt:** 31 Geburtsorte einer Woche, davon
5 im Produktionscode. Genau dafür wurde das Feld verpflichtend gemacht, bevor
irgendetwas anderes umgestellt wurde.

**Dabei aufgefallen** — und das ist der eigentliche Ertrag: Mehrere Testdaten
gaben allen Wochen **dasselbe** Startdatum, obwohl sie Folgen bauen (die
Fairness-Simulation über zwölf Wochen, die Abwesenheits-Zuordnung, der
Fenster-Test). Solange das Datum optional war, fiel das nicht auf — der
Wochenabstand kam aus dem Index. Zwölf gleiche Startdaten sind aber zwölfmal
dieselbe Woche. Zwei weitere Stellen führten ihre Startdaten als **zweite
Liste** neben den Wochen mit; die ist jetzt weg.

„Kein Datum bekannt" ist der **leere String** — die Form für Altbestand, den
migration-017 nachträgt. Zwei Tests prüfen genau diesen Fall weiter
(`wochenAbstand` ohne Datum, `missingVariants`).

#### Stufe 2 — gebaut am 8. August 2026 (migration-017 war eingespielt)

Der `task_key` trägt vorn die Kennung: `"2026-09-07|mid|part|k3f9x|0"` statt
`"60|mid|part|k3f9x|0"`, und `"fs|2026-09-07|inst7"` statt `"fs|60|inst7"`.

| Was | Wo |
| --- | --- |
| alle Schlüsselbauer nehmen die Kennung | [data/planning.ts](../../src/data/planning.ts), [data/fs.ts](../../src/data/fs.ts) |
| `istWochenKennung` / `wochenIndex` — hin und zurück | [data/planning.ts](../../src/data/planning.ts) |
| `migrateTaskKeyWeeks` schreibt den Bestand beim Laden um | [lib/data.ts](../../src/lib/data.ts) |
| `send-reminders` und `substitute` nachgezogen | [supabase/functions](../../supabase/functions) |
| 10 Tests auf die Umschreibung | `lib/taskkey-migration.test.ts` (mit der Umschreibung in Stufe 3 wieder entfallen) |

**Keine SQL-Migration.** Umgeschrieben wird im Client beim Laden — dieselbe
Bauart wie `migrateItemIds` (T37) und aus demselben Grund: Der Ladepfad kennt
die Wochen samt Kennungen ohnehin, und eine Migration, die beim Laden heilt,
kommt ohne Stillstand aus. Der erste Planer, der sich anmeldet, stellt den
Bestand um; wer eine ältere Fassung der App offen hat, schreibt weiter
Positions-Schlüssel, und die werden beim nächsten Laden mitgenommen.

Beide Edge Functions **lesen deshalb weiterhin auch die alte Form** — sonst
erinnerte der Versand an etwas, das längst bestätigt ist, nur eben unter dem
alten Schlüssel.

> **Der Compiler hat 18 von 19 Stellen gezeigt** — die neunzehnte nicht:
> `shiftPartConfirmations` baute den Präfix als Template-Literal
> (`` `${wi}|${tab}|` ``), und darin ist eine Zahl so gültig wie ein Datum. Sie
> fiel erst im Testlauf auf. **Wo eine Signatur den Typ trägt, hilft der
> Compiler; wo ein Template-Literal ihn verschluckt, hilft nur der Test.**

**Und ein echter Fehler, gefunden von der Gegenprobe:** Zwei von vier Mutationen
blieben zunächst grün. Beim Nachsehen war die eine äquivalent — aber die andere
deckte auf, dass **`Number('')` gleich 0 ist, nicht `NaN`**. Ein Schlüssel mit
leerem erstem Feld wäre der Woche 0 zugeschlagen worden, und eine Bestätigung
wäre an einen Punkt gewandert, zu dem sie nie gehörte. Ein Test dafür steht
jetzt da, und mit ihm werden alle vier Mutationen erkannt.

#### Stufe 3 — gebaut am 13. August 2026

**`position` entfällt.** Laden und Speichern laufen über die Kennung, die
Platzhalter sind weg, und die Spalte wird gelöscht.

| Was | Wo |
| --- | --- |
| `Week.stub` und `AppState.weekFrom` ersatzlos gestrichen | [data/types.ts](../../src/data/types.ts), [app/context.ts](../../src/app/context.ts) |
| Ladefenster über das Datum; `start` kommt aus der **Spalte** | [lib/data.ts](../../src/lib/data.ts) |
| `saveWeek(congId, week)` — die Woche sagt selbst, welche Zeile gemeint ist | [lib/data.ts](../../src/lib/data.ts) |
| `saveFsWeek` und die Bündelung je Woche statt je Index | [lib/data.ts](../../src/lib/data.ts), [app/persist.ts](../../src/app/persist.ts) |
| Treffpunkte werden über das Datum zugeordnet, nicht über die Zeilenfolge | [lib/data.ts](../../src/lib/data.ts) |
| `send-reminders` und `substitute` lesen `start`, nicht `position` | [supabase/functions](../../supabase/functions) |
| Restliche Positions-Schlüssel umschreiben, dann Spalte löschen | `migration-018` |

**Die Client-Migration aus Stufe 2 ist weg — und das war keine Aufräumarbeit,
sondern zwingend.** `migrateTaskKeyWeeks` hob einen Schlüssel über `weeks[60]`
auf sein Datum; diese Brücke ist der Array-Index als Datenbank-Position, also
genau das, was Stufe 3 abreißt. Wäre sie stehen geblieben, hätte sie
Bestätigungen der falschen Woche zugeordnet. **migration-018 macht dieselbe
Arbeit in SQL** — dort liegen `position` und `start` ein letztes Mal
nebeneinander, und zwar für alle Versammlungen, nicht nur für die, deren Planer
sich anmeldet. Der Sonderfall dabei: derselbe Bruder kann beide Formen tragen
(unter einer älteren, noch offenen Fassung bestätigt, nachdem der Schlüssel
schon umgeschrieben war). Dann gewinnt die datierte, sonst scheiterte das
Umbenennen an `unique (congregation_id, task_key, user_id)`.

**Zwei Dinge wurden dabei nebenbei richtig**, beide vorher stumm falsch:

1. **Treffpunkte hingen an der Zeilenfolge.** `fsByPos.get(i)` nahm den
   Array-Index, `startOf.get(row.position)` im Versand die Positionsnummer.
   Fehlte eine Woche, saßen die Treffpunkte eine Woche daneben. Jetzt führen
   beide Tabellen dieselbe Kennung, und zugeordnet wird darüber.
2. **`data->>'start'` konnte fehlen.** migration-017 füllte die *Spalte*, nicht
   den Blob. Wer die Kennung aus `data` las — Client wie Versand —, bekam bei
   Zeilen von vor migration-017 nichts. Beide lesen sie jetzt aus der Spalte.

**Und ein Fehler in `schema.sql`, aus Stufe 1 übrig:** `weeks` bekam dort die
Regel `unique (congregation_id, start)` nie — migration-017 legt sie per `alter
table` an, `schema.sql` beschreibt aber die *frische* Installation. Eine neue
Instanz hätte die Eindeutigkeit auf der Kennung nicht gehabt. Nachgetragen, und
migration-018 trägt sie auch bestehenden Instanzen nach.

> **Reihenfolge: erst deployen, dann migration-018.** Der neue Client kennt
> `position` nicht mehr; solange die Spalte `not null` dasteht, scheitern
> deshalb genau zwei Dinge — das Einfügen einer neuen Woche (Import) und das
> erste Materialisieren von Treffpunkten. Beide melden sich sichtbar. Umgekehrt
> wäre es schlimmer: der alte Client holt `select position, data` und bekäme
> nach dem Löschen gar nichts mehr. Die Edge Functions müssen vorher ebenfalls
> neu deployt sein.

**Gegenprobe:** zehn Mutationen, zehnmal rot. Eine blieb zunächst grün — die
Bündelung der gepufferten Schreibvorgänge (`weekSaves`) je Index statt je
Kennung. Sie ist **nicht** gleichwertig: verschiebt sich die geladene Menge
zwischen zwei Änderungen (stilles Nachladen nach einem Schreibkonflikt), steht
dieselbe Woche an einem anderen Index, und über den Index gebündelt schriebe der
ältere Eintrag seine überholte Fassung hinterher. Der Test dafür steht jetzt da.

## Phase 7 — Struktur (🏗 planen, nicht nebenbei)

> Reihenfolge beachten: T35 ist die kleine Absicherung, T36 die günstige
> Verbesserung, T37 der eigentliche Umbau.

### T35 · Wochen beim Laden an ihrer `position` ausrichten 🔧 ✅ erledigt
**`lib/data.ts:614-625`** reiht die geladenen Zeilen **positionsblind**
aneinander. Fehlt eine Position (etwa nach einem stillen Schreibfehler, vgl. T5),
verschieben sich alle Indizes — und damit **jeder** gespeicherte `task_key`.

Ein Array der Länge `höchstePosition+1` anlegen und jede Zeile an ihren
`position`-Index setzen; Lücken werden `stubWeek()`. Zehn Zeilen.
→ [code-review.md § 2.6](code-review.md)

> **Umgesetzt am 8. August 2026** — genau so, plus eine Schranke: eine Zeile mit
> einer Position außerhalb des geladenen Fensters wird ausgelassen statt an
> falscher Stelle gezeigt. Zwei Tests in `data-load.test.ts` halten es fest
> (Lücke in der Mitte, Lücke am Anfang des Fensters); ohne die Änderung fallen
> beide.

### T36 · Wochenabstand aus `week.start` statt aus dem Index 🔧 ✅ erledigt
`LOAD_RADIUS = 2` heißt heute „±2 **Einträge**", nicht „±2 Wochen". Fehlt eine
Woche im Import (Kongress, Urlaub), misst die Fairness-Logik über einen ganz
anderen Zeitraum — während das Sheet weiter „*n* Aufgaben in 5 Wochen" schreibt.
Betroffen: `assignmentDistance` (`planning.ts:117`), `loadWindow`
(`helpers.ts:323`), Serien-Konflikt (`planning.ts:1131`).

Eine Funktion `wochenAbstand(a, b)` aus `start` (Fallback: Indexdifferenz).
Kein Datenmodell-Umbau.

> **Umgesetzt am 8. August 2026.** `wochenAbstand` liegt in `helpers.ts` und
> rechnet aus `week.start`; fehlt das Datum (Demo, Platzhalter, von Hand
> angelegte Wochen), bleibt es beim Indexabstand.
>
> Drei Stellen hängen daran, und jede hatte ihren eigenen Fehler:
> - `assignmentDistance` — die Wartezeit zählte Einträge.
> - `loadWindow` — die fünf Quadrate liefen über Indizes. Fehlt eine Woche,
>   zeigten sie eine zwei Wochen alte Aufgabe als „vorige Woche". Jetzt wird
>   die Woche zum jeweiligen Datum gesucht; gibt es sie nicht, bleibt das
>   Quadrat leer.
> - **Serien-Konflikt** — „drei Wochen in Folge" zählte drei *Einträge*. Lag
>   dazwischen eine Kongresswoche, meldete die App eine Serie, die keine war.
>
> Gegenprobe für alle drei einzeln gefahren. Beim Serien-Test fiel dabei auf,
> dass die erste Fassung grün blieb, ohne etwas zu prüfen: `weekConflicts`
> meldet nur Serien, die *kürzer* als der geladene Zeitraum sind, und bei genau
> drei Wochen greift das. Der Test hat jetzt eine vierte Woche — und fällt ohne
> die Korrektur.

### T37 · `task_key` von der Position lösen 🏗 ✅ erledigt
Der positionsbasierte Schlüssel ist die Ursache von T16, der Fragilität von T35
und des `Week.stub`-Konstrukts. Eine stabile Slot-Id im Datenmodell beseitigt
alles auf einmal. Braucht eine Migration — wird mit jeder weiteren Funktion teurer.
→ [code-review.md § 2](code-review.md)

> **Umgesetzt am 8. August 2026.** `PartItem.iid` ist die stabile Kennung; der
> Schlüssel lautet jetzt `"60|mid|part|k3f9x|0"` statt `"60|mid|part|2|1|0"`.
> Abschnitt und laufende Nummer sind weg — und damit die Ursache von T16.
>
> **Die Kennung sitzt am Punkt, nicht am Platz.** Ein Platz (`ni`) wird nur am
> Ende eines Punkts hinzugefügt oder entfernt (`togglePartner`), verschiebt sich
> also nie; Abschnitte bewegen sich gar nicht. Bewegt hat sich immer nur die
> laufende Nummer des Punkts — genau die ist raus.
>
> **Eine einzige Stelle entscheidet**: `slotTaskKey(item, …)` nimmt die Kennung,
> wenn es eine gibt, sonst die Position. Alles andere ruft nur noch dort an.
> Beide Formen sind an ihrer Länge unterscheidbar (fünf Felder gegen sechs).
>
> **Die Migration läuft beim Laden** (`migrateItemIds`), ist idempotent und
> verlustfrei: ein Punkt mit Kennung wird übersprungen, eine Bestätigung ohne
> passenden Punkt bleibt liegen. Erst werden die Bestätigungen in der Datenbank
> umbenannt, **dann** die Wochen gespeichert — bricht das Umbenennen ab, bleiben
> die Wochen ohne Kennung und der nächste Ladevorgang versucht es erneut.
> Andersherum wären die Bestätigungen verwaist.
>
> **`send-reminders` prüft beide Formen.** Zwischen dem Deploy des Clients und
> dem nächsten Laden einer Versammlung stehen dort noch Positions-Schlüssel;
> würde die Function nur die neue Form kennen, hielte sie in dieser Zeit jede
> Bestätigung für nicht vorhanden und erinnerte doppelt. `substitute` ist nicht
> betroffen — sein `parseKey` nimmt ausschließlich Hilfsdienst-Schlüssel, und
> die haben sich nicht geändert.
>
> **`shiftPartConfirmations`/`swapPartConfirmations` bleiben stehen**, betreffen
> aber nur noch Wochen ohne Kennungen (Demo, Vorlagen, noch nicht migriert). Bei
> einem Punkt mit Kennung finden sie keinen passenden Schlüssel und tun nichts.
> Sie zu löschen wäre verfrüht, solange es Wochen der alten Form gibt.
>
> **`Week.stub` bleibt nötig** — nur seine Begründung ist schmaler geworden: die
> **Woche** steht weiterhin vorn im Schlüssel, gelöst wurde die Position
> *innerhalb* der Zusammenkunft.
>
> 14 Tests in `src/data/t37.test.ts`, darunter die Gegenprobe am reinen
> Positions-Schlüssel: nach dem Einfügen zeigt er auf den neuen Punkt, während
> das Bibelstudium ohne Bestätigung dasteht — genau T16. Mit Kennung passiert
> das nicht.
>
> ✅ **`send-reminders` ist neu deployt** (8.8.2026, zusammen mit T40 und T30).
> Damit prüft der Versand beide Schlüsselformen; die Umstellung einer
> Versammlung geschieht beim nächsten Laden, ohne dass in der Zwischenzeit eine
> Bestätigung übersehen wird.

### T38 · `pid` verpflichtend, Name nur noch Anzeige 🏗 ✅ erledigt
Heute ersetzen **fünf** Mechanismen einen Fremdschlüssel: zwei Lade-Migrationen,
`renameInWeeks`, die Dubletten-Warnung, das Feld `dn` und ein serverseitiger
Rückweg Name → Konto. `FsInstance.leader` hat gar keine `pid`.
→ [code-review.md § 3.3](code-review.md)

> **Umgesetzt am 8. August 2026.** Der Umbau selbst kam schon mit **T57**: seither
> trägt jede Zuteilung einer echten Person ihre `pid`, und `gehoertZu`
> entscheidet daran. `FsInstance.lpid` kam mit **T31**. Beim Nachprüfen der
> verbliebenen fünf Mechanismen blieben zwei Stellen übrig, an denen der
> Fremdschlüssel seine Zusage brach — beide sind jetzt geschlossen:
>
> **1. Umbenennen erreichte nicht jeden Ort.** `renameInWeeks` lief nur über
> `item.names`. Die **Zusätzliche Klasse** (`item.aux`) und der **Ratgeber**
> (`meeting.auxRatgeber`) blieben auf dem alten Anzeigenamen stehen. Beide
> tragen `pid`, funktional stimmte also alles — auf dem Programmblatt der Klasse
> stand aber ein Name, den es nicht mehr gibt. Umbenennen und Lösen teilen sich
> jetzt einen Durchlauf (`mapPersonSlots`), der alle vier Orte kennt: Hauptsaal,
> Klasse, Ratgeber, Hilfsdienst.
>
> **2. Löschen ließ die `pid` stehen** — ein Fremdschlüssel ohne Ziel. Die
> Folgen waren still: `gehoertZu` entscheidet über die Id, fand niemanden mehr,
> und der Slot zählte nirgends (nicht in der Auslastung, nicht in den
> Konflikten, nicht in den Aufgaben). Legte der Planer dieselbe Person neu an,
> bekam sie eine neue Id und passte nie wieder dazu. `dropPersonPid` bzw.
> `fsDropPersonPid` lösen die Id jetzt und **lassen den Namen stehen** (so war
> es immer dokumentiert). Damit greift wieder der Namensweg: die Zuteilung
> verhält sich wie ein Altdatensatz und wird beim nächsten Laden erneut
> zugeordnet, sobald es wieder jemanden dieses Namens gibt.
>
> Gelöst wird **nur über die Id**, nicht über den Namen — sonst träfe es eine
> zweite Person desselben Anzeigenamens mit.
>
> Die verbliebenen drei Mechanismen sind **kein Mangel**, sondern haben ihren
> Grund: die beiden Lade-Migrationen sind einmalige Nachträge für Altdaten,
> `dn` ist ein Anzeige-Merkmal, und der serverseitige Rückweg Name → Konto ist
> seit T57 ein dokumentierter *Rückfall* (`userOf` fragt zuerst die `pid`).
>
> 13 Tests in `src/data/t38.test.ts`, einer im Reducer (die Verdrahtung, nicht
> nur die reine Funktion). Gegenprobe für beide Hälften einzeln gefahren.

### T39 · Schreibkonflikte zwischen Planern verhindern 🔧 ✅ erledigt
`saveWeek` schreibt die **komplette Woche** als JSONB-Upsert, ohne Locking und
ohne Versionsspalte. Zwei gleichzeitig planende Koordinatoren überschreiben sich
vollständig. Der README behandelt dieses Risiko ausführlich für den
**Offline**-Fall — online besteht es unverändert.

`updated_at` in `weeks`, beim Speichern mitschicken, bei Konflikt neu laden und
den Nutzer informieren.
→ [code-review.md § 3.7](code-review.md)

> **Umgesetzt am 8. August 2026** — genau so, mit drei Zusätzen, die sich beim
> Bauen als nötig erwiesen.
>
> `migration-016` ergänzt
> `weeks.updated_at` und einen Trigger. **Der Trigger setzt den Stand, nicht der
> Client** — sonst könnte ein veralteter Client ihn mitliefern und sich an der
> Prüfung vorbeischreiben; die Sicherung säße auf der falschen Seite. Der Client
> erfindet den Wert nie: er reicht die Zeichenkette zurück, die PostgREST ihm
> gegeben hat, womit Genauigkeit und Zeitzone kein Thema sind.
>
> Ablauf in `saveWeek`: Stand unbekannt → einfügen (ein Unique-Verstoß heißt
> dann: ein anderer hat die Zeile angelegt, also Konflikt). Stand bekannt →
> Update mit Bedingung `updated_at = <Stand>`.
>
> **Zusatz 1 — nachsehen, bevor Alarm geschlagen wird.** Ein *falscher*
> Konfliktalarm verwirft die Arbeit des Nutzers. Trifft das geschützte Update
> keine Zeile, wird der Stand zuerst gelesen: steht dort noch der eigene, war
> niemand schneller, und es wird ungeschützt geschrieben. Der zusätzliche Umlauf
> kostet nur in dem Fall etwas, in dem sonst etwas verlorenginge.
>
> **Zusatz 2 — Schreibvorgänge je Position hintereinander.** Ohne das gingen
> zwei rasch aufeinanderfolgende Änderungen derselben Woche mit demselben Stand
> los, und die zweite meldete einen Konflikt gegen sich selbst.
>
> **Zusatz 3 — bei Konflikt wird alles neu geladen**, nicht nur die eine Woche:
> derselbe Weg wie beim Anmelden, also ohne zweite Zusammenbau-Logik, die
> auseinanderlaufen könnte. Konflikte sind selten; eine Handvoll Planer teilt
> sich eine Versammlung.
>
> **Der Text ist `toastSpeicherFehler`** („Änderung konnte nicht gespeichert
> werden — bitte neu laden"). Er trifft zu und liegt in allen 34 Sprachen
> gemessen vor. Ein eigener Wortlaut wäre schärfer, hieße aber 33 erfundene
> Übersetzungen — und eine erfundene ist schlimmer als eine zutreffende, die es
> schon gibt.
>
> 8 Tests in `src/lib/week-konflikt.test.ts` (Stand lernen und nachziehen,
> echter Konflikt, Unique-Verstoß, falscher Alarm, Serialisierung,
> Platzhalter, echter Schreibfehler). Gegenprobe: ohne die Stand-Bedingung
> fallen 4.
>
> ✅ **`migration-016` ist
> eingespielt** (8.8.2026). `schema.sql` enthält sie für Neuinstallationen.
>
> ✅ **Im Betrieb nachgestellt** (8.8.2026): Speichern läuft durch. Damit greift
> der geschützte Weg gegen die echte Datenbank — Stand lesen, als Bedingung
> mitschicken, neuen Stand übernehmen. Der Vorbehalt zum Zeitstempel-Vergleich
> (Genauigkeit, Zeitzone, Kodierung in der Abfrage) ist damit ausgeräumt; er war
> der Grund für den Umweg über das Nachsehen vor dem Konfliktalarm, und den
> braucht es nun als Sicherung, nicht als Krücke.

### T40 · Geteilte Logik für Client und Edge Functions 🔧 ✅ erledigt
Viermal dupliziert: `meetingDayOffsets`, `displayName`, `taskDate`,
task_key-Bildung, `SKIP_ROLE`. Daraus entstand B8 (`send-reminders` nutzt den
Array-Index statt `position`, während `substitute` es richtig macht).

Gemeinsames `shared/`-Verzeichnis — oder mindestens ein Fixture-Test über beide
Seiten.
→ [code-review.md § 5.1](code-review.md)

> **Umgesetzt am 8. August 2026 — beides.**
>
> `supabase/functions/_shared/planung.ts` hält jetzt `SKIP_ROLE`/`isGuestRole`,
> `personDisplayName`, `taskDateText`, `meetingDayOffsets`, `DAY_OFFSET` und
> `WEEKDAY_OFFSET`. `send-reminders` und `substitute` binden sie ein; ihre
> eigenen Kopien sind weg. Der Unterstrich im Ordnernamen ist Absicht — die
> Supabase-CLI hält den Ordner sonst für eine eigene Function.
>
> Dazu `src/data/edge-parity.test.ts`: er bindet **beide** Seiten ein und
> vergleicht sie an denselben Eingaben (Anzeigename inkl. der Randfälle „nur
> Nachname" und „leerer dn", sieben Schreibweisen der Zusammenkunftszeiten,
> externe Rollen, Termin-Zuschnitt, beide Schreibweisen des Samstags). Der Test
> ist der eigentliche Schutz: eine geteilte Datei kann man wieder auseinander
> kopieren, ein Vergleich fällt auf.
>
> **Zwei Dinge dazu — beide am 8.8.2026 erledigt:**
> 1. ✅ **Beide Functions sind neu deployt.** Bis dahin liefen sie mit ihren
>    alten Kopien — funktional identisch, aber die Zusammenführung war erst
>    danach real.
> 2. ✅ **Die CLI bündelt `_shared/` mit** — nachgewiesen, nicht angenommen:
>    `send-reminders` antwortet ohne Secret mit einem schlichten `Unauthorized`
>    (401), und das kommt aus dem Handler (`index.ts:452`), der erst läuft, wenn
>    das Modul samt `import … from '../_shared/planung.ts'` geladen ist. Fehlte
>    die Datei im Bündel, käme ein Boot-Fehler. Der Unterschied ist am
>    Antwortformat erkennbar: die **Plattform** meldet JSON
>    (`UNAUTHORIZED_NO_AUTH_HEADER`, so bei `substitute`, siehe T11), der
>    **Code** Klartext. Der Ausweichplan (Datei in beide Ordner kopieren) wird
>    damit nicht gebraucht.

### T41 · `AppState` aufteilen 🏗 ✅ erledigt — alle drei Schritte
~60 Felder mischen Serverdaten, UI-Zustand und Gerätevorlieben; der Context hat
keine Selektoren, also rendert jede Änderung alles neu. Eine Aufteilung in drei
Kontexte macht `readonly.ts` und einen Teil von `persist.ts` überflüssig.
→ [code-review.md § 4.3](code-review.md)

> **Am 8. August 2026 umgesetzt, in zwei Anläufen.** Zuerst die beiden
> Vorarbeiten, danach — mit eigenem Sicherheitsnetz — die Selektoren:
>
> **1. Zustand und Versand liegen in getrennten Kontexten.** `dispatch` ist über
> die ganze Sitzung dieselbe Funktion, das gemeinsame Objekt aber nicht: jede
> Zustandsänderung erzeugte ein neues und rief damit auch die Bausteine auf den
> Plan, die gar nichts lesen, sondern nur auslösen. `useAppDispatch()` rendert
> jetzt nicht mehr mit; `useApp()` gibt es unverändert weiter (41 Bausteine
> nutzen es). Vier Bausteine sind umgestellt: `S89Sheet`, `RecoveryScreen`,
> `AutoAssignPanel`, `FsPlan`.
>
> **2. Die Felder sind nach Zuständigkeit gruppiert** — Ansichtszustand,
> Gerätevorlieben, Sitzung, Serverdaten, Abgeleitetes. Das ist nicht Kosmetik:
> die Gruppe sagt bei jedem Feld, ob eine Änderung gespeichert werden muss
> (`persist.ts`), ob sie offline erlaubt ist (`readonly.ts`) und ob sie in die
> Momentaufnahme gehört. Bisher stand das nirgends und musste je Feld erraten
> werden — und genau daran hängt der Rest.
>
> 4 Tests in `src/app/context.test.tsx` messen die Rendezahl. Gegenprobe:
> hängt man `useAppDispatch` wieder an den Zustands-Kontext, fällt einer. Der
> erste Testlauf fiel übrigens auf die eigene Bühne herein — ein bei jedem
> Render neu erzeugtes `vi.fn()` ist ein anderer Kontextwert und hätte die
> Trennung genau um das gebracht, was sie leisten soll.
>
> ---
>
> **3. Die Selektoren.** Wer den Zustand liest, rendert bei jeder Änderung neu —
> daran ändert eine Kontext-Trennung nichts, React verteilt Kontexte ganz oder
> gar nicht. `useAppSelector(fn)` geht am Kontext vorbei: der Provider hält den
> Zustand ohnehin schon in einer Referenz (`stateRef`), gibt sie über einen
> dritten Kontext als Speicher nach außen und weckt nach jedem `dispatch` die
> Abonnenten. `useSyncExternalStore` liest daraus und weckt einen Baustein nur,
> wenn sich **sein** Ausschnitt geändert hat.
>
> **Zuerst das Netz, dann der Umbau.** Der Grund für den früheren Aufschub war,
> dass es keinen Test für Render-Verhalten gab; die 11 neuen in
> `context.test.tsx` messen genau das — Renderzahlen, an der Hand-Bühne und am
> echten Provider. Erst danach wurde umgestellt.
>
> **Umgestellt wurde einer: `useT`.** Und das ist der Punkt. Der Hook liest
> genau zwei Felder, `lang` und `congLang` — **44 Bausteine hängen an ihm**.
> Über `useApp()` rief jede Aktion, gleich welche, sie alle auf den Plan: ein
> Tastendruck in einem Personenfeld rendert die halbe Anwendung neu, obwohl
> sich an keiner Übersetzung etwas geändert hat. Zwei Selektoren auf zwei
> einfache Werte beenden das. Die übrigen 42 Aufrufer von `useApp()` bleiben,
> wie sie sind: sie lesen breit, und ein Selektor darauf wäre eine Umschreibung
> ohne Gewinn.
>
> **Zwei Dinge fielen beim Bauen auf:**
>
> 1. **Die Wochen-Vorschau überschreibt den Zustand** (`WeekStrip.Vorschau`
>    zeigt die Nachbarwochen). Mit Selektoren reicht der Kontext dafür nicht
>    mehr — derselbe Baustein läse die Nachbarwoche über `useAppState` und die
>    aktuelle über `useAppSelector`: **zwei Wochen gleichzeitig in einer
>    Ansicht**, und nichts würde werfen. `useStaticStore(zustand)` überschreibt
>    jetzt beides; `WeekStrip.test.tsx` prüft, dass die drei Wochen des
>    Streifens auf beiden Lesewegen dieselben sind.
> 2. **Die Objekt-Falle.** Ein Selektor, der bei jedem Aufruf ein neues Objekt
>    baut, sieht für React immer geändert aus. Ohne Vergleich läuft das in eine
>    Endlosschleife („The result of getSnapshot should be cached") — im Test
>    nachgestellt und mit `flachGleich` behoben.
>
> Beide Wege bleiben nebeneinander gültig und werden im **selben Commit**
> aktualisiert; ein Test am echten Provider hält fest, dass Kontext-Leser und
> Selektor-Leser nie verschiedene Stände sehen.
>
> Der Nebensatz des Befunds — „macht `readonly.ts` überflüssig" — trifft
> übrigens nicht zu: `readonly.ts` führt eine **Positivliste** der reinen
> Ansichts-Aktionen, damit eine neu hinzugefügte Aktion automatisch als
> Schreibzugriff gilt. Diese Sicherung hängt an den Aktionen, nicht an der Form
> des Zustands, und bliebe auch nach einer Aufteilung nötig.

### T42 · `noUncheckedIndexedAccess` schrittweise 🏗 ✅ erledigt (19. Oktober 2026)
213 Treffer, konzentriert genau in den Wochen-Dateien (`translate.ts` 48,
`meeting-edit.ts` 37, `planning.ts` 31). Die Regel, die zum Datenmodell passt —
und die T1 verhindert hätte.

> **Umgesetzt am 8. August 2026 — „schrittweise" wörtlich genommen.**
>
> Gemessen waren es **965** Meldungen in 57 Dateien, davon 232 in 23
> Produktionsdateien. Auf einen Schlag ist das nicht zu machen, ohne die
> Prüfung mit `!` zu entwerten.
>
> **18 der 23 Produktionsdateien sind aufgeräumt** — jede Stelle einzeln
> angesehen, nichts pauschal weggeworfen: `demo.ts`, `fs.ts`, `helpers.ts`,
> `localize.ts`, `meeting-dates.ts`, `kandidaten.ts`, `AssignSheet`,
> `PlanenScreen`, `MeetingSection`, `ProfilScreen`, `ProgrammScreen`,
> `useDialogFocus`, `useSwipeDown`, `useSwipeWeek`, `meeting-times.ts`,
> `bible-books.ts`, `translate-data.ts`, `lib/data.ts` — dazu
> `_shared/planung.ts`. Offen blieben fünf: `translate.ts` (48),
> `meeting-edit.ts` (39), `planning.ts` (33), `persist.ts` (25),
> `reducer.ts` (16) — **inzwischen erledigt, siehe unten.**
>
> **Die Sperrklinke ist der eigentliche Punkt.** `npm run typecheck:index`
> läuft mit der Regel und hält das Ergebnis gegen
> `scripts/index-access-baseline.json` — je Datei die Zahl der noch geduldeten
> Meldungen. Der Lauf schlägt an, wenn eine Datei **mehr** bekommt oder eine
> **neue** hinzukommt; wird aufgeräumt, bittet er darum, die Grundlinie
> nachzuziehen. **Die Zahl kann damit nur fallen**, und neue Dateien halten die
> Regel von Anfang an ein. In der CI vor `npm test`.
>
> **Warum keine zweite tsconfig mit `exclude`:** ausprobiert und verworfen —
> TypeScript zieht ausgeschlossene Dateien über Importe trotzdem herein,
> `exclude` steuert nur die Wurzelliste. Eine Grundlinie ist der einzige Weg zu
> echter Datei-Granularität.
>
> Auch `incremental` ist bewusst aus: mit Cache meldete der zweite Lauf weniger
> als der erste, und eine Grundlinie, die vom Cache abhängt, ist keine.
>
> Gegenprobe gefahren: eine Wegwerf-Datei mit `xs[0].toUpperCase()` angelegt →
> der Lauf schlägt an und nennt sie.

> **Die letzten fünf — erledigt.** Damit halten **alle 23 Produktionsdateien**
> die Regel ein. Die Grundlinie stand danach bei **731 Meldungen in 34 Dateien,
> alle davon Testdateien** (vorher 892 in 39); heute sind es 727 — T66 hat die
> Ladefenster-Tests von Positionen auf Datumsangaben umgestellt und dabei vier
> Index-Zugriffe mitgenommen.
>
> Es war keine Typkosmetik. Jede der fünf Dateien griff auf Indizes zu, die ins
> Leere zeigen können, und warf dann — **im Reducer**, also mit der ganzen
> Ansicht im Schlepptau. 20 neue Tests halten das fest; 17 davon fallen ohne
> die jeweilige Korrektur, durchweg mit „Cannot read properties of undefined".
>
> **Die drei wiederkehrenden Muster und ihre Antwort:**
>
> | Muster | Wo | Antwort |
> | --- | --- | --- |
> | `saveWeek(congId, wi, weeks[wi])` | persist.ts, 25× | `wocheSpeichern`/`fsWocheSpeichern`/`wochePlanen` — kein Index, kein Schreiben. `saveWeek` liest als Erstes `week.stub`; `undefined` warf mitten im Dispatch. |
> | `weeks[wi][tab].sections[si].items[ii]` | meeting-edit.ts, planning.ts | `stelle(weeks, wi, tab, si)` liefert Woche, Zusammenkunft und Punkte in einem Griff — oder nichts. Bricht die Kette, bleiben die Wochen **unverändert**: dieselbe Antwort wie auf jede andere unmögliche Bearbeitung. |
> | `m[1]` aus einem Regex-Treffer | translate.ts, ~40× | `g(m, i)`. Alle Gruppen dort sind Pflichtgruppen; vierzigmal `?? ''` hätte die Stellen, an denen wirklich etwas fehlen kann, unter Rauschen begraben. |
>
> **Drei Befunde, die erst beim Aufräumen sichtbar wurden:**
>
> 1. **Der Wochentag war nie geprüft.** `datumsRegel` fing den unbekannten
>    *Monat* ab (das war die T1-Korrektur) — der Wochentag ging daneben
>    ungeprüft aus `WD[m[1]]` in `Intl`. Dass Ausdruck und Tabelle
>    übereinstimmen, ist eine Verabredung zwischen zwei Dateien, und genau ihr
>    Auseinanderlaufen *war* T1. Jetzt schlagen `tagDatumRegel`, `tagZeitRegel`
>    und `monatsRegel` **vor** dem Formatieren nach und lassen die Regel ganz
>    aus, wenn eine Tabelle den Namen nicht kennt.
> 2. **Auch die Namenslisten der Sprache konnten Lücken haben** (`L.wd[i]`,
>    `L.mon[i]` — kein Test prüfte ihre Länge). `translate-luecke.test.ts`
>    kürzt sie über einen Mock und weist nach, was ohne die Korrektur
>    herauskommt: **„undefined, January 8"** und **„Monday, undefined 8"** —
>    die T1-Signatur, diesmal aus einem Pflegefehler statt aus einer
>    Tabellendifferenz.
> 3. **`assignSlot` gab bei einem fehlenden Punkt einen frischen Klon zurück**
>    statt der Eingabe. Reducer und `persist.ts` entscheiden über die
>    *Identität*, ob gespeichert werden muss — ein gleicher, aber neuer Klon
>    löste ein Schreiben ohne Änderung aus. Aufgefallen ist das am eigenen
>    Test, nicht am Compiler.
>
> Nebenbei: `shiftPartConfirmations` läuft jetzt über `Object.entries` statt
> über `Object.keys` + Nachschlag. Der Nachschlag war sicher — aber nur durch
> ein Argument; jetzt trägt ihn die Struktur.
>
> **Offen bleiben die 34 Testdateien.** Dort ist ein `undefined` ein roter
> Test, kein Absturz beim Planer; der Nutzen steht nicht im Verhältnis zum
> Umbau. Die Sperrklinke hält den Stand, die Zahl kann nur fallen.

> **Die Testdateien — erledigt am 17. Oktober 2026** (Betreiber: *„mach t124,
> t126 und t42"*). 624 Meldungen in 31 Dateien, abgebaut mit einem Umbau über
> die TypeScript-API: je Meldung die Stelle, an der der Index-Zugriff das
> `undefined` hereinbringt, und dort ein `!` — am Zugriff (`weeks[0]!.mid`),
> an einer Eigenschaft aus einer Indexsignatur (`helpers.mik!`) oder an der
> Zuweisung der Variable, die ihn trägt (`const w = weeks[0]!`). Rund 600
> Stellen so, sechs von Hand (etwa ein Spread `{ ...weeks[1]! }` und ein
> `Object.keys(FRAG.en!)`).
> Im Test ist das `!` ehrlich: Fehlt das Element, wird der Lauf rot.
>
> **Damit gilt die Regel im gewöhnlichen Typcheck** — `tsconfig.app.json`
> schaltet sie ein, für `src` samt Tests und für `tests/`; `tsc -b` (auch im
> Build der CI) lässt keine neue Meldung mehr durch. Die Grundlinie ist leer,
> `npm run typecheck:index` meldet 0 und ist damit überflüssig — ausbauen,
> wenn niemand sie mehr braucht. **Noch aus** sind die Edge Functions (53
> Meldungen) und die Skript-Tests (67): Sie schalten die Regel in ihren
> Konfigurationen ausdrücklich ab.

> **Der Rest — erledigt am 19. Oktober 2026** (Betreiber: *„wir setzen so
> viele punkte wie möglich um"*). Die Regel gilt jetzt überall: Die
> Konfigurationen der Edge Functions und der Skript-Tests erben sie von
> `tsconfig.app.json`, `tsconfig.node.json` (nur `vite.config.ts`) setzt sie
> selbst. Produktionscode waren fünf Stellen in vier Functions-Dateien, alle
> ohne Folge für das Verhalten: `send-plan` und `send-reminders` lesen den
> einzigen Eintrag erst nach `length === 1` (`!`), `import-week` nimmt das
> Schlusslied mit `at(-1) ?? null`, `study.ts` die Gruppe eines Treffers mit
> `?? ''`. Die drei Functions sind ausgerollt. Der Rest sind Tests, mit `!` wie
> in `src`. Gegenprobe: je ein ungesicherter Zugriff in `vite.config.ts`, einer
> Function und einem Skript-Test → `tsc -b` meldet alle drei (TS2532).
>
> **Die Sperrklinke ist ausgebaut:** `scripts/check-index-access.mjs` samt
> Test und Grundlinie, `tsconfig.index.json`, `npm run typecheck:index` und ihr
> Schritt in der CI. Neue Meldungen hält `tsc -b` auf — lokal und im Build der
> CI, vor dem Deploy.

---

## Phase 8 — Oberfläche und Politur (🔧 verteilt, jederzeit einschiebbar)

### T43 · Touch-Ziele auf mindestens 24 px ⚡ ✅ erledigt
Gemessen unter WCAG 2.5.8: `switch` (Einstellungen) **40×22**, `auf-confirm`
86×23, `dash-s89` 82×**17**, `auf-s89` 75×**15**, `partner-toggle` 101×**16**.
Die S-89-Verweise sind reine Textzeilen ohne Trefferfläche.
→ [pruefergebnisse.md § 5](pruefergebnisse.md)

### T44 · Überschriften-Struktur ⚡ ✅ erledigt
Jeder Screen hat genau **ein** `<h1>` und **keine** `<h2>`/`<h3>`; Panel-Labels
sind `div`s. Einstellungen umfasst 13 000 Zeichen ohne jede Gliederung zum
Anspringen.

### T45 · RTL: doppelte Umkehrung der Wochen-Pfeile ⚡ ✅ erledigt
**`src/app/rtl.css:44`** — `flex-direction: row-reverse` kehrt in einem
`dir="rtl"`-Container **ein zweites Mal** um; heraus kommt die LTR-Anordnung
(gemessen: „vorherige" links bei x=20). Da die Glyphen zusätzlich gespiegelt
werden, zeigen beide Pfeile nach innen. `row-reverse` entfernen.
→ [lesepruefungen.md B21](lesepruefungen.md)

### T46 · Safe-Area für iPhone ⚡ ✅ erledigt
`index.html:12` setzt `viewport-fit=cover`, aber `env(safe-area-inset-*)` kommt in
5308 Zeilen CSS **kein einziges Mal** vor. Genau diese Kombination lässt Inhalt
unter Notch und Home-Indikator laufen — die Navigation sitzt unten.
→ [lesepruefungen.md B22](lesepruefungen.md)

### T47 · Überläufe bei Schriftgröße 1,45 ⚡ ✅ erledigt
Gemessen auf 375 px: `plan-item`/`plan-item-head` 317 > 307 px (Planen),
`mem-select` 159 > 146 px und `fs-select` 158 > 132 px (Einstellungen). Kein
Seitenscroll — nur diese vier laufen über.

### T48 · `prefers-reduced-motion` berücksichtigen ⚡ ✅ erledigt
3 `@keyframes` und 2 Transitions, keine einzige Regel dafür.

### T49 · Dunkle Paletten vervollständigen ⚡ ✅ erledigt
graphit, bernstein, aubergine und koralle erben `--load-free/task/helper`
(Auslastungs-Quadrate) und `--shade`/`--sh-*` (Schatten) von der **hellen** Basis.
„grau" und „kontrast" setzen sie ausdrücklich neu — die dunklen nicht.
→ [lesepruefungen.md B24](lesepruefungen.md)

### T50 · Toten Code entfernen ⚡ ✅ erledigt (2 Punkte ⛔ kein Mangel)
11 CSS-Klassen (u. a. `week-page--vor/--nach`, `lang-demo-hint`), 2 Tokens
(`--primary`, `--clear`), 5 Wörterbuch-Schlüssel (`appSprache`, `demoLangHint`,
`reinigungsgruppe`, `rolleVerkIn`, `privLesen` — Letzterer × 34 Sprachen).

> **Klassen und Schlüssel entfernt, die Tokens gibt es nicht.** `--primary` und
> `--clear` sind keine Tokens; die Treffer stammen von den Klassennamen
> `.plan-auto-btn--primary` / `.plan-auto-btn--clear` (`planen.css:57/69`),
> beide in `AutoAssignPanel.tsx` und `FsPlan.tsx` in Gebrauch.

### T51 · z-index-Ebenen benennen ⚡ ✅ erledigt (mit 7 statt 4 Ebenen)
11 Werte zwischen 20 und 50 ohne System. Vier Tokens (`--z-nav`, `--z-sheet`,
`--z-overlay`, `--z-toast`) genügen.

> **Vier hätten die Darstellung geändert.** Die 11 Werte kodieren echte
> Reihenfolgen: S-89 liegt über dem Zuteilungs-Sheet, die Bestätigung über dem
> Toast, das Popover über allem. Umgesetzt sind deshalb sieben Ebenen
> (`--z-nav`, `--z-panel`, `--z-sheet`, `--z-sheet-top`, `--z-toast`,
> `--z-dialog`, `--z-popover`), die die bestehende Schichtung 1:1 abbilden.

### T52 · `window.confirm` ersetzen ⚡ ✅ erledigt
`PersonDetail.tsx:208` ist der einzige native Dialog; überall sonst gibt es eigene
Dialoge bzw. die Zwei-Tipp-Bestätigung. Der Text warnt zudem nicht davor, dass die
Namen in bereits geplanten Wochen stehen bleiben.

---

## Phase 9 — Dokumentation und Wartung (⚡ nebenbei)

### T53 · Handbücher ergänzen ⚡ ✅ erledigt
Weder in `planer.md` noch `verkuendiger.md` beschrieben: **Einspringen /
Ersatzsuche** (der Verkündiger bekommt einen Push und findet nichts dazu) und das
**S-89-Formular**. Fehlen ebenfalls: Dubletten-Warnung, Konten ohne Person.

### T54 · Widersprüchliche Doku richtigstellen ⚡ ✅ erledigt
- Maßgeblicher Prototyp: README und `design-handoff/README.md` sagen v2,
  `design-notes-v3.md` sagt v3 („AKTUELL") — v3 ist neuer und fehlt in der
  Dateiliste
- `helpers.ts:185`: „Familienbezüge kennt die App noch nicht" — sie kennt sie
  vier Zeilen darunter
- `meeting-dates.ts:83`: „Einzige Stelle" — es sind vier (T12)
- `context.ts:172`: `clearNotifs` löscht nur die eigenen Zeilen, nicht den
  Versammlungs-Feed
- `ProfilScreen.tsx:26`: „8 Farbschemata" — es sind 11
- `schema.sql:53`: „9 Booleans" — 11 feste + dynamische
- `README.md:21`: „Oberfläche DE/EN/ES/FR" — 34 Sprachen

### T55 · Abhängigkeiten und Build ⚡ ✅ erledigt
- `npm audit fix` (postcss, 1× high, nur Build betroffen)
- `vite.config.ts:47`: `advancedChunks` → `codeSplitting` (Deprecation-Warnung)
- `import.meta.glob` in `ui.ts` schließt `en.ts` aus (Build-Warnung
  `INEFFECTIVE_DYNAMIC_IMPORT`)
- `__BUILD_ID__` enthält den Zeitstempel → jeder Build erzeugt einen neuen
  Bundle-Hash, auch ohne Codeänderung (321 kB Neuladen für alle)
- TypeScript 6 → 7 steht an

### T56 · Coverage ehrlich messen ⚡ ✅ erledigt
`package.json` misst nur `src/**/*.ts` — die `.tsx`-Dateien sind ausgenommen. Die
74,9 % beschreiben die Logikschicht, nicht die Anwendung.

---

## Nachgetragen (August 2026)

### T57 · Zuordnung durchgängig über die Person-Id, nicht über den Namen 🏗 ✅ erledigt
**Vorgabe des Betreibers.** Wo eine Zuteilung einer Person gehört, muss die
Person-Id entscheiden — der Anzeigename nur noch als Rückfall für Altdaten.
Zwei Personen desselben Namens bekommen sonst gegenseitig fremde Aufgaben,
Erinnerungen und Konflikte.

**Stand.** Die *Schreib*seite ist weitgehend fertig: `SlotAssignment.pid` steht
bei Programmpunkten, Ratgeber und Hilfsdiensten (`assignSlot`,
`autoAssignMeeting`, `AssignSheet`), und `FsInstance.lpid` kam im August dazu.
Über die Id gehen bereits `deriveMyTasks`, `deriveMyFsTasks`,
`person-timeline`, `fsWeekConflicts` und `send-reminders`.

**Umgesetzt (August 2026).** Zwei Bausteine in `helpers.ts` tragen das Ganze:
`gehoertZu(zuteilung, person)` als **einzige** Stelle, an der entschieden wird,
wem eine Zuteilung gehört, und `idAufloeser(persons)`, der beide Formen — Id
und Altdaten-Name — auf **eine** Id bringt, damit niemand unter zwei Schlüsseln
zählt.

Umgestellt: `partWorkload`, `helperWorkload`, `workloadOf`, `loadWindow`
(nehmen jetzt `Person` statt `name`), die beiden Strichlisten und die
`used`-Menge in `autoAssignMeeting`, `assignmentDistance` (je Bereich),
`weekConflicts` inklusive Serien- und Doppelbelegungs-Zählung,
`assignmentsInMeeting`, `fsAutoAssign` (Last, Wartezeit, Tagessperre,
Wochen-Deckel) und `state.pendingNames` → `state.pendingIds`.

**Was bewusst über den Namen bleibt:**
- die **Begleiter-Erwähnung** im Rollentext („mit A. Hoffmann") — dort steht
  ein Name, keine Id; Namensgleiche sind nicht unterscheidbar
- der **Tie-Break-Schlüssel** der Auto-Zuteilung: er soll sich lesbar aus der
  Person ergeben, nicht aus einer UUID, die bei jeder Neuanlage eine andere
  Reihenfolge ergäbe
- **Altdaten und Demo-Wochen** ohne `pid`: dort ist der Anzeigename der einzige
  Anhalt, und die Kennung lautet `name:<Anzeigename>`

**Warum das ein eigener Block ist:** die Zähl- und Vergleichsfunktionen nehmen
durchweg `name: string` entgegen. Der Umstieg heißt, sie auf eine
Personen-Identität umzustellen (Id mit Namensrückfall) — und dabei zu klären,
was mit Zuteilungen ohne Id geschieht: externe Redner, Gruppen-Rotationen
(„Gruppe 1" ist keine Person) und Altdaten, die vor `pid` gespeichert wurden.
Ohne diese Fallunterscheidung fallen genau die aus der Zählung, die heute
mitzählen.

**Prüfen:** zwei Personen mit identischem Anzeigenamen anlegen, eine davon
einteilen — die andere darf weder Aufgabe noch Erinnerung noch Konflikt
bekommen, und die Auslastung muss bei der richtigen steigen.

### T58 · Auto-Zuteilung: Fairness über lange Zeiträume absichern 🏗 ✅ erledigt
**Vorgabe des Betreibers.** Die automatische Zuteilung von Aufgaben,
Hilfsdiensten und Treffpunkten muss über lange Zeiträume gleichmäßig verteilen,
auch in Sonderfällen. Genannt: wer **neu** ist und keine Vergangenheit hat, und
wer aus dem **Urlaub** zurückkommt, darf nicht mit Zuteilungen überschüttet
werden, nur weil seine Strichliste leer ist.

Nötig sind Tests über viele Wochen mit vielen Szenarien und Grenzfällen, nicht
nur Einzelfälle.
→ Stand und Messungen: [nachtrag-fairness.md](nachtrag-fairness.md)

> **Der Neuling wurde tatsächlich überschüttet** — gemessen, nicht vermutet: bei
> Treffpunkten führte er 10 von 10 Terminen, weil die Last über **alle**
> gespeicherten Wochen zählte und eine leere Vergangenheit ihn dauerhaft an die
> Spitze setzte. Ursache war die Fensterbreite, nicht der Sortierschlüssel:
> `FS_LOAD_WEEKS = 12` (52/26/12 gegeneinander gemessen, Tabelle im
> Doc-Kommentar). Ein zweiter Anlauf über einen Startwert für Neulinge wurde
> **verworfen**, weil die Messung ihn als wirkungslos auswies — lieber nichts
> als eine Vorrichtung, die etwas zu tun vorgibt.
>
> 22 Grenzfall-Tests in `autoassign.grenzfaelle.test.ts` (Neuling ohne
> Vergangenheit, Rückkehr aus dem Urlaub, Verteilung über lange Zeiträume,
> entartete Fälle, Wochen-Deckel).

### T28-Vorfrage · geklärt: die Kurzformen sind Altbestand ✅
An der Quelle geprüft (jw.org, Ausgaben September/Oktober und
November/Dezember 2026): das heutige Arbeitsheft zitiert durchgängig
`th Lektion 11`, `lmd Lektion 4 Punkt 3`, `lff Lektion 20 Punkt 4` — die
Formen **ohne** Punktnummer (`lmd Lektion 3`, `lff Lektion 20`) und
`lmd Anhang A Punkt 21` kommen nicht mehr vor; die Anhang-A-Stelle wird
inzwischen als „lmd Lektion 1 Punkt 5" zitiert.

Damit sind von den 17 gemeldeten Lücken **16 Altbestand** und nur eine betrifft
eine aktuelle Form: `wcgKap` in bg — und die ist mit Grund offen (Bulgarisch
behandelt eine andere Publikation).

**Folge:** nichts zu messen, nichts zu übersetzen. Der Test unterscheidet jetzt
zwischen aktuellen Vorlagen (Pflicht) und Altbestand (Buchführung).

### T59 · Import in anderen Sprachen gegenprüfen 🔧 ✅ erledigt
**Vorgabe des Betreibers.** Gemessen an der echten Wochenseite
6.–12. Juli 2026 in **19 Sprachen** (ar cmn-hans de el en es fa fi he hi hu ja
ko pt ru sw th tl ur vi), Feld für Feld gegen die deutsche Fassung.

**Befund: in sieben Sprachen war die Meta-Zeile jedes Programmpunkts leer** —
keine Minuten, kein Rahmen, keine Quelle (ar, fa, he, ur, sw, ja, cmn-hans).
Dazu Lesehilfe (Furigana/Pinyin) mitten in jedem japanischen und chinesischen
Titel und die deutsche Rückfall-Zeile „Schlussworte · Gebet" mitten im
chinesischen Programm.

Bemerkenswert: **Swahili** schreibt lateinisch mit westlichen Ziffern und fiel
trotzdem komplett aus („(Dak. 10)" — das Wort steht vor der Zahl). Es hängt
nicht an fremden Schriften, sondern an jeder Annahme, die nur im Deutschen
geprüft wurde.

Behoben in `import-week/`: gemeinsame Textaufbereitung (`text.ts`, neu),
Klammern westlich und vollbreit, Ziffern über `\p{Nd}`, Zweirichtungs-Marken
übersprungen, Danda und die anderen Satzenden ergänzt, Lied-Zeilen zusätzlich
am Liederbuch-Link erkannt. Thai bleibt bewusst ohne Rahmen (kein Satztrenner).
18 neue Tests, alle fallen ohne den Fix um.

→ [nachtrag-sprachen.md](nachtrag-sprachen.md)

### T60 · Vollständigkeitsprobe auf Hebräisch 🔧 ✅ erledigt
**Vorgabe des Betreibers.** Echter Durchlauf mit **beiden** Sprachen auf
Hebräisch (`#s=programm&l=he&c=Hebräisch` — der Debug-Hash kann `c=` längst,
meine frühere Notiz war falsch), alle sieben Screens plus Overlays, jeder
Textknoten mit lateinischen Buchstaben eingesammelt.

**Ein echter Fund:** die Liste der Versammlungssprachen zeigte **alle 482 Namen
auf Deutsch**, in jeder Bediensprache — eine hebräischsprachige Versammlung las
ihre eigene Sprache als „Hebräisch". Behoben mit gemessenen Namen aus demselben
jw.org-Umschalter, aus dem die deutsche Liste stammt (ein Abruf je Sprache
liefert alle 482); nachgeladen, 4–8 KB gzip, gespeichert bleibt der deutsche
Name als Schlüssel.

Alles Übrige war Daten (Personennamen, Freitext-Abwesenheitsgründe) oder
begründete Entscheidung. **Zur Bestätigung offen:** die Farbschema-Namen
(„Jasmin", „Matcha") stehen in nicht-lateinischen Oberflächen lateinisch da.

→ [nachtrag-sprachen.md](nachtrag-sprachen.md)

---

## Aufgenommen am 15. August 2026 — Vorhaben (T67–T72)

Zwölf Punkte aus der Durchsicht des Betreibers: sechs Vorhaben, sechs Fehler
(T73–T78 unten). Reihenfolge wie genannt, der Aufwand ist geschätzt und nicht
gemessen. Wo der Ort im Code schon feststeht, steht er dabei — nachgesehen ist
damit **wo** etwas liegt, nicht warum es so ist und erst recht nicht, wie es zu
lösen wäre.

### T67 · Die Tests selbst prüfen — wirklichkeitsnah und vollständig? 🏗 ✅ erledigt
**Vorgabe des Betreibers.** 1708 grüne Tests sind kein Beleg für Abdeckung. Zu
prüfen ist beides: ob sie **die Wirklichkeit** treffen (echte Wochen, echte
Zuteilungen, echte Abläufe statt bequemer Fixtures) und ob sie **vollständig**
sind — welche Regel hat gar keinen Test, welcher Zweig läuft nie.

Anhaltspunkt für den Zuschnitt: die beiden Vollständigkeitsproben
(`alle-plaetze`, `aufgaben-label-quelle`) haben beim Anlegen sofort echte Funde
geliefert, die Hunderte von Einzeltests nicht hatten. Die Frage ist also nicht
„mehr Tests", sondern welche Proben **von den Daten her** denken statt von den
Funktionen.

**Prüfen:** Coverage ehrlich lesen (T56), dazu je Bereich stichprobenweise eine
Regel absichtlich brechen und sehen, ob überhaupt etwas rot wird.

> **Umgesetzt am 16. August 2026 — und zwar genau so: gemessen, nicht
> geschätzt.** Aus „stichprobenweise eine Regel brechen" ist ein Messgerät
> geworden, das man wieder ansetzen kann:
> **[`npm run mutationsprobe`](../../scripts/mutationsprobe.mjs)**.
>
> #### Wie sie fragt
>
> Sie bricht eine Regel im Quelltext absichtlich und lässt den **ganzen**
> Testbestand darüber laufen. Wird er rot, ist die Regel bewacht. Bleibt er
> grün, könnte man sie morgen versehentlich entfernen, und 1800 Tests
> schwiegen dazu.
>
> Der ganze Bestand, nicht die „zuständige" Datei: **Welcher Test eine Regel
> deckt, ist ja die Frage.** Wer die Auswahl vorher trifft, bekommt die
> Antwort heraus, die er hineingesteckt hat. `--bail=1` macht das bezahlbar —
> bewachte Regeln brechen nach Sekunden ab, nur ungewachte kosten den vollen
> Lauf.
>
> Die eigentliche Arbeit ist der **Katalog**: 37 Einträge, jeder eine fachliche
> Aussage („niemand ist zur selben Zeit in zwei Räumen", „eine ausgefallene
> Zusammenkunft zählt nicht zur Auslastung"), keine Syntaxvariante. Eine
> Mutation, die keine Regel bricht, darf grün bleiben und gehört nicht hinein.
>
> Und sie **rostet laut**: Findet ein Eintrag seine Stelle nicht mehr — gar
> nicht oder zweimal —, bricht der Lauf ab. Sonst stünde eines Tages ein
> Katalog da, der nichts mehr misst und lauter Häkchen meldet. Genau das ist
> beim ersten Anlauf passiert (ein Ausdruck kam zweimal vor) und war sofort
> sichtbar.
>
> #### Was herauskam: 27 von 31
>
> Vier Regeln standen ungeschützt da — und es sind nicht die, die man geraten
> hätte:
>
> | Regel | Wirkung, wenn sie stillschweigend wegfällt |
> | --- | --- |
> | Jeder Platz eines Hilfsdienstes wird besetzt | Von zwei Mikrofonen ist jede Woche eines offen |
> | Der Partner der Klasse folgt **ihrem** Führer (T18) | Die Zusätzliche Klasse richtet sich nach dem Hauptsaal |
> | Partner und Führer haben dasselbe Geschlecht | Ein Bruder wird einer Schwester als Begleitung zugeteilt |
> | Die ausgefallene Zusammenkunft erinnert nicht (T30) | Push an alle für einen Abend, an dem niemand kommt |
>
> **Alle vier sind Aufrufer-Lücken** — dieselbe Fehlerart, die schon die beiden
> Vollständigkeitsproben aufgedeckt haben. Die Regel selbst war je geprüft
> (`partnerGenderOk` in `helpers.test.ts`, T18 im Zuteilungs-Sheet
> `kandidaten.test.ts`, `istAusgefallenFuer` in `edge-parity.test.ts`) — die
> **Anwendung** nicht. Wer nur nach fehlenden Tests sucht, findet sie nie: Es
> gibt ja einen.
>
> #### Der Fund, der die Frage des Betreibers beantwortet
>
> Ein Test hieß „Gesprächsteil: Führer + Partner gleiches Geschlecht" — und
> blieb grün, als die Geschlechtsprüfung entfernt wurde. Sein Aufbau war so
> bequem gewählt, dass die beiden Schwestern ohnehin als Einzige übrig blieben
> (der eine Bruder am Ton, der andere mit Ältesten-Malus beim männlichen
> Vortrag). **Die Regel entschied dort gar nichts** — und was nichts
> entscheidet, kann man auch nicht messen.
>
> Das ist die Antwort auf „wirklichkeitsnah?": Nicht die Fixtures sind das
> Problem, sondern Vorgaben, in denen das Erwartete auch ohne die Regel
> herauskommt. Der Test steht jetzt daneben, mit einer Vorgabe, in der allein
> sie entscheidet: Der Bruder ist der Unbelastetste und gewönne jeden
> Vergleich — er darf nur nicht.
>
> #### Zwei weitere Lücken, die die Abdeckung zeigte
>
> * **`kandidaten.ts`, Zweig „Treffpunkt".** T23 hat die Kandidatenlogik
>   ausdrücklich als reine Funktion herausgezogen, damit sie prüfbar ist —
>   zwei ihrer drei Zweige wurden geprüft, der dritte von keinem Test je
>   aufgerufen. Er hat eigene Regeln: „schon heute" meint den Wochentag
>   **dieses** Treffpunkts, und die Abwesenheit wird an **seinem** Datum
>   gemessen.
> * **`clipboard.ts`, 0 %.** Die Reihenfolge ist die ganze Datei: der
>   gestensichere `execCommand`-Weg **zuerst**, die moderne API nur als
>   Rückfall — wer sie zuerst abwartet, verlässt die Nutzergeste und beide Wege
>   scheitern (genau der behobene Fehler). Sieht man einer Datei nicht an;
>   beide Wege kopieren ja.
>
> Beim Schreiben dieses Tests kam **ein echter Mangel** heraus: Wirft
> `execCommand` — in älteren Browsern und unter strengen Berechtigungen tut es
> das, statt `false` zu liefern —, blieb das versteckte Textfeld im Dokument
> stehen. Unsichtbar, aber bei jedem Versuch eines mehr. Behoben mit `finally`.
>
> #### Die Abdeckungszahl war selbst nicht ehrlich
>
> `npm run test:coverage` maß **nur `src/`**. Die drei Edge Functions — der
> Code, der unbeaufsichtigt mit Service-Role läuft — kamen in der Zahl gar
> nicht vor. Nachgemessen und aufgenommen; dabei fiel auf:
>
> **`send-invite` stand bei 0 %** — 137 Zeilen ohne einen einzigen Test, und
> es ist die einzige Function, die **an Menschen hinausgeht**. Ungefährlich war
> das nur, weil sie mangels `INVITE_FROM` bisher gar nicht sendet; mit der
> gekauften Domain wird sie scharf. Jetzt 16 Tests auf
> genau das, was nicht gehen darf: Nur Planer dürfen aufrufen, die Adresse
> kommt **immer** aus der Personen-Tabelle der eigenen Versammlung (sonst
> stünde ein offenes Mail-Relay im Netz), ohne verifizierten Absender wird
> nicht gesendet — und zwar vor der ersten Datenbank-Abfrage.
>
> Ebenso ungleich behandelt: `send-reminders/texte.ts` hat seit T24 eine
> Vollständigkeitsprüfung über alle 34 Sprachen, `substitute/texte.ts` hatte
> keine. Zwei Wörterbücher derselben Bauart; käme eine 35. Sprache dazu, würde
> der eine Versand rot und der andere schickte still auf Deutsch hinaus.
>
> #### Stand danach
>
> | | vorher | nachher |
> | --- | --- | --- |
> | Tests | 1782 in 96 Dateien | 1822 in 99 Dateien |
> | Bewachte Regeln im Katalog | 27/31 | **37/37** |
> | Abdeckung (Anweisungen) | 79,6 % — ohne `supabase/` | **81,0 %** — mit |
> | `send-invite` | 0 % | 93 % |
> | `kandidaten.ts` | 61 % | 89 % |
>
> Jede der sieben geschlossenen Lücken ist **einzeln nachgewiesen**: Die
> Mutation, die vorher durchging, macht jetzt genau den neuen Test rot — mit
> demselben Werkzeug, das sie gefunden hat.
>
> #### Was die Probe nicht kann — und was offen bleibt
>
> Sie misst nur, was im Katalog steht. Eine Regel, die niemand aufgeschrieben
> hat, bleibt ungemessen; der Katalog ist damit selbst ein Dokument, das
> gepflegt sein will. Und sie sagt nichts über **Bedienoberflächen**: Dort
> steht die Abdeckung weiter niedrig — `MeetingSection.tsx` (363 Zeilen) bei
> 0 %, `FsPlan.tsx` bei 1,5 %, `PlanBanners.tsx` bei 9 %, die Bildschirme
> Programm und Aufgaben bei 27 %. Ob das eine Lücke ist oder die richtige
> Grenze, ist eine eigene Frage: Die **Regeln** dieser Ansichten liegen
> ausnahmslos in geprüften reinen Funktionen; ungeprüft ist ihr Zusammenbau.
> Ein Fehler dort ist sichtbar, kein stiller — und stille Fehler waren der
> Grund für diese Runde.

### T68 · Datenmodell und Schlüssel prüfen 🏗 ✅ erledigt
**Vorgabe des Betreibers.** Ergibt das Modell als Ganzes noch Sinn, sind die
Schlüssel gut gewählt? Der Anlass ist berechtigt: T37 (`task_key` an der
Kennung statt an der Position), T66 (eine Woche ist ihr Datum) und die vier
Platzsorten (`PartItem.names`, `PartItem.aux`, `Meeting.auxRatgeber`,
`Meeting.helpers`) sind allesamt aus Schlüssel-Entscheidungen entstanden, die
sich später als zu eng erwiesen haben.

Anzusehen: der Aufbau des `task_key` (`wi|tab|part|si|ii|ni`), `FsInstance.id`,
die JSONB-Blobs `weeks.data`/`fs_weeks.data` gegenüber echten Spalten, und ob
`Qualifications` mit der Index-Signatur `svc:<key>` noch trägt.

> **Geprüft am 16. August 2026 — vier Fragen, vier Antworten.** Drei davon
> lauten „trägt", eine hat einen Fehler zutage gefördert, der seine eigene
> Nummer bekommen hat (**T87**, unten).
>
> #### 1. `task_key` — trägt, mit einer Naht
>
> Der Schlüssel besteht aus Woche, Zusammenkunft, Art und dem, was die Art
> braucht:
>
> | Art | Form |
> | --- | --- |
> | Programmpunkt | `2026-09-07\|mid\|part\|k3f9x\|0` |
> | Zusätzliche Klasse | dasselbe mit `aux` an der Stelle von `part` |
> | Hilfsdienst | `2026-09-07\|mid\|helper\|mik\|1` |
> | Ratgeber | `2026-09-07\|mid\|ratgeber` |
> | **Treffpunkt** | `fs\|2026-09-07\|r1c8…` |
>
> Die ersten vier sind nach T37 und T66 in Ordnung: vorn das **Datum** der
> Woche, in der Mitte die **stabile Kennung** des Punkts. Beides ist gegen
> Verschieben und Umsortieren unempfindlich, und beide Umstellungen laufen als
> Lade-Migration weiter, bis der letzte Altbestand gehoben ist.
>
> Die Naht ist der Treffpunkt: Er trägt seine Art **vorn** statt an dritter
> Stelle, weil er kein mid/we hat. Das ist begründet (der Kommentar an
> `fsTaskKey` sagt es) und hat eine Folge, die dort nicht steht: `taskKeyWeek`
> liest Woche und Zusammenkunft aus den ersten beiden Feldern und liefert für
> einen `fs`-Schlüssel `null` — womit `taskKeyVorbei` (T77) einen abgelaufenen
> Treffpunkt-Hinweis nie als abgelaufen erkennt.
>
> **Folgenlos, aber wissenswert:** Heute trägt gar keine Mitteilung einen
> `fs`-Schlüssel. `substitute` kennt nur Hilfsdienste, und die Erinnerungen aus
> `send-reminders` schreiben überhaupt keinen — eine Erinnerung bündelt die
> Aufgaben eines Tages in **einer** Zeile, ein einzelner `task_key` würde sie
> gar nicht beschreiben. Der richtige Schlüssel wäre dort Woche + Zusammenkunft,
> nicht der Platz. Deshalb ist hier nichts zu ändern, sondern etwas zu
> vermerken: Wer je Treffpunkt-Mitteilungen mit Schlüssel schreibt, muss
> `taskKeyWeek` vorher beibringen, was ein `fs` ist.
>
> #### 2. `FsInstance.id` — **trug nicht.** Siehe T87.
>
> #### 3. JSONB-Blob gegen echte Spalten — bewusst so, und richtig so
>
> `weeks.data` und `fs_weeks.data` halten die ganze Woche als ein Dokument.
> Dagegen spricht das Übliche: keine Integrität in der Datenbank, keine Abfrage
> auf einzelne Plätze, und jede Edge Function muss die Struktur selbst lesen
> können. Dafür spricht der Zuschnitt dieser Anwendung:
>
> * Eine Versammlung, ein Planer, der schreibt — der Wettlauf ist der zwischen
>   zwei Planern, und den löst T39 je Woche über `updated_at`. Feinere Zeilen
>   brächten feinere Sperren für ein Problem, das es nicht gibt.
> * Die Struktur einer Woche hat sich in einem Jahr **mehrfach** geändert
>   (`aux`, `auxRatgeber`, `iid`, `mins`, `dev`, `anlass`). Als Spalten wäre
>   jede dieser Änderungen eine Migration gewesen; als Blob war keine nötig —
>   die 20 Migrationen betreffen fast alle andere Tabellen.
> * Das doppelte Lesen ist gesehen und abgesichert: `_shared/planung.ts` teilt
>   die Regeln, und `edge-parity.test.ts` hält Client und Function an denselben
>   Eingaben gegeneinander.
>
> Was der Blob **kostet**, ist die Ordnung darin — und genau die ist zweimal
> teuer geworden (T66, T87). Nicht die Ablageform war das Problem, sondern
> Ordnungszahlen als Identität. Die sind jetzt weg.
>
> #### 4. `Qualifications` mit `[svc:<key>]` — trägt
>
> Die Index-Signatur erlaubt jedem Hilfsdienst seinen eigenen Bereich, ohne
> dass eine Zeile Code dazukommt (T79 hat davon gelebt). Der Preis: ein Tippfehler
> in einem **festen** Bereich fällt dem Compiler nicht auf, weil jeder String
> ein gültiger Schlüssel ist.
>
> Nachgezählt statt befürchtet: Im Produktionscode stehen **sechs** feste
> Bereiche als Zeichenkette (`vorsitzMid`, `vorsitzWe`, `bibellesung`, `leser`,
> `schulung`, `schulungPartner`) und vier bei `isQualified` — alle gültig, alle
> von der Auto-Zuteilung durchlaufen, die bei einem Tippfehler sofort Plätze
> offen ließe. Der Rest geht über `QUALIFICATION_ORDER` und `serviceQualKey`.
> Zehn Stellen rechtfertigen keine eigene Probe; die Signatur bleibt.
>
> #### 5. Die vier Platzsorten — bleiben, weil die Probe sie bewacht
>
> Eine Zuteilung steht in `item.names`, `item.aux`, `meeting.auxRatgeber` oder
> `meeting.helpers` — drei verschiedene Formen (Liste, Einzelplatz, Verzeichnis
> von Listen). Zusammenzulegen wäre theoretisch schöner und praktisch eine
> Migration jedes Wochen-Blobs **und** jedes `task_key`, für einen rein inneren
> Gewinn. Die Fehlerart, die daraus entsteht — ein Aufrufer kennt nur eine
> Sorte —, ist seit dem 15. August durch `alle-plaetze.test.ts` abgedeckt, und
> die Mutationsprobe (T67) hat dort zwei weitere Lücken gefunden und
> geschlossen. Damit ist die Asymmetrie bezahlt; sie bleibt.

### T87 · Der Treffpunkt vergisst seinen Leiter, sobald das Jahr voll ist 🔧 ✅ erledigt
Bei der Modellprüfung (T68) gefunden, **eigener Punkt, damit er nicht
untergeht** — und der schwerwiegendste Fund dieser Runde: stiller Datenverlust,
mit Zeitzünder.

`FsInstance.id` lautete `"<wi>|<ruleId>"` — mit `wi` = **Position der Woche im
Ladefenster**. Das ist dieselbe Ordnungszahl als Identität, die T66 überall
sonst abgeschafft hat; im Treffpunkt-Strang ist sie stehen geblieben.

**Warum es bisher nicht aufgefallen ist.** Das Fenster hält die jüngsten 52
Wochen (`WEEK_LIMIT`). Solange die Versammlung weniger hat, beginnt es immer
bei derselben Woche, und die Nummer einer Kalenderwoche steht still. Vom ersten
Import jenseits eines Jahres an rutscht es mit **jeder** neuen Woche eine
weiter.

**Was dann geschieht — gemessen, nicht überlegt:**

| | vor dem Rutschen | danach |
| --- | --- | --- |
| Kalenderwoche | 26.01.2026 | 26.01.2026 |
| Kennung | `3\|r1` | `2\|r1` |
| `task_key` | `fs\|2026-01-26\|3\|r1` | `fs\|2026-01-26\|2\|r1` |
| Zugeteilter Leiter | Emil Ernst | **""** |

Der Leiter ist weg. Nicht die Bestätigung — der **Eintrag**: `regenFsWeeks`
richtet die gespeicherten Wochen beim Laden am Grundplan aus und findet die
gespeicherte Leitung über die Kennung wieder. Findet sie sie nicht, steht der
Treffpunkt wieder offen. Ohne Meldung, ohne Spur, mitten in einer fertigen
Planung — und ein Jahr nach dem Start jede Woche aufs Neue.

**Behoben:** Die Kennung ist jetzt die **Regel** (`instanzId`), sonst nichts.
Eindeutig ist sie auch allein — jede Regel wird höchstens einmal je Woche
materialisiert, und gespeichert wird ohnehin je Woche eine eigene Zeile. Die
Woche steht im `task_key` davor; dort gehört sie hin.

Zwei Lade-Migrationen heben den Bestand, jede rein und idempotent:
`fsMigrateInstIds` die Kennungen im Blob, `migrateFsTaskKeys` die
Bestätigungen (`fs|<Datum>|3|r1` → `fs|<Datum>|r1`) über denselben Weg, den
T37 dafür gebaut hat. Von Hand angelegte Treffpunkte (`x<uuid>`) bleiben
unberührt: Sie tragen keine Zahl vorn.

**Dabei mitgezogen:** `buildFsWeeks` belegt seine Demo-Leiter weiterhin je
Woche — die Vorbelegung ist jetzt ausdrücklich mit `"<wi>|<instanzId>"`
adressiert. Ohne diese Trennung hätte derselbe Leiter in allen vier
Demo-Wochen gestanden: Die Kennung beschreibt den Treffpunkt, nicht seinen
Termin.

**Die dritte Stelle liest gar nicht mit — sie liest direkt.** `send-reminders`
holt den Blob aus der Datenbank, nicht aus der App, und der trägt die alte
Kennung so lange, bis ein Planer die Woche das nächste Mal anfasst. Zwischen
dem Umbenennen der Bestätigungen (beim ersten Laden) und diesem Anfassen
rechnete der Versand mit `fs|<Montag>|3|r1`, während die Bestätigung längst
`fs|<Montag>|r1` heißt: Der Leiter hätte bestätigt und würde weiter erinnert.
Der Versand greift jetzt selbst nach der stabilen Kennung (`stabileKennung`) —
**das ist die vierte Aufrufer-Lücke dieses Tages**, gefunden durch dieselbe
Frage wie die anderen drei: Wer liest diese Daten noch?

> **Nutzer-Schritt — nur `send-reminders`.** Nachgesehen mit
> `git log <letzter Deploy>..HEAD -- supabase/functions`: `import-week` ist
> seit dem Deploy vom 15. August unberührt, an `substitute` hat sich seit dem
> 16. August nur eine **Testdatei** geändert (`texte.test.ts`, liegt wie ihre
> Schwester neben der `index.ts` und wird nie importiert). Zu deployen ist
> also genau eine Function:
>
> ```
> npx supabase functions deploy send-reminders --project-ref izxrhrufdbpbuwbvxdqr
> ```
>
> **Kein `--no-verify-jwt`** — `supabase/config.toml` hält die Einstellung je
> Function fest, damit ein vergessenes Flag die Sicherheitsgrenze nicht still
> verstellt. „WARNING: Docker is not running" ist harmlos, die CLI lädt über
> die API; `_shared/planung.ts` kommt automatisch mit.
>
> **Danach prüfen, in dieser Reihenfolge:**
>
> 1. `npx supabase functions list --project-ref izxrhrufdbpbuwbvxdqr` —
>    `updated_at` von `send-reminders` muss **hinter** dem Commit `08bca56`
>    liegen. Das ist der einzige harte Beleg; „lief schon" ist keiner.
> 2. Rauchtest ohne Nebenwirkung: POST mit absichtlich falschem
>    `Authorization: Bearer falsch` → **401**. Beweist, dass der neue Code
>    läuft und die Abwehr greift, ohne etwas auszulösen. (Unter Windows
>    `curl.exe` schreiben — `curl` ist in PowerShell ein Alias auf
>    `Invoke-WebRequest` und versteht `-s -X -d` nicht.)
>
> **Nicht von Hand mit gültigem Secret aufrufen:** `SEND_PUSH=true` ist
> gesetzt, der Versand ist scharf — ein Handaufruf schickt echte Push-Nachrichten
> an die ganze Versammlung. Der Cron läuft ohnehin täglich um 08:00 UTC.
>
> **Ohne den Deploy passiert nichts Schlimmes:** Die Erinnerungen laufen weiter
> wie bisher. Erst wenn die App die Schlüssel gehoben hat, könnte ein
> bestätigter Treffpunkt noch einmal erinnert werden — und auch das nur, bis
> der Planer die betroffene Woche das nächste Mal anfasst.
>
> ✅ **Beim Betreiber erledigt am 16. August 2026, 20:05 Uhr.** `functions list`
> zeigt `send-reminders` als **v25** mit `updated_at` = 20:05:18 und damit
> hinter dem Commit `08bca56` (19:27:51). `verify_jwt` steht dort auf `false`
> und bei allen übrigen auf `true` — der Soll-Zustand aus `config.toml` ist
> beim Deploy nicht verrutscht.
>
> Der Rauchtest lieferte **401**, und das sagt hier mehr als „abgewiesen":
> Weil `send-reminders` ohne Plattform-Prüfung läuft, kommt die Absage aus dem
> **Handler** — der erst arbeitet, nachdem das Modul samt `_shared/planung.ts`
> geladen ist. Ein Fehler am Import hätte einen 500 oder einen Boot-Fehler
> ergeben, kein glattes 401. Damit ist belegt, dass das neue Bündel läuft und
> nicht nur hochgeladen wurde.

**Geprüft:** 11 Tests in `src/data/fs-kennung.test.ts` (gleiche Kennung über
verschiedene Fensterpositionen, gleicher `task_key`, überlebender Leiter,
Altbestand heben, Idempotenz, manuelle Treffpunkte, Bestätigungen) und zwei in
`send-reminders.test.ts` (Altbestand mit und ohne Bestätigung). Gegenprobe
mit der alten Kennung gefahren: **6 von 11** fallen. Vier Einträge im Katalog
der Mutationsprobe halten die vier Hälften künftig fest.

### T69 · „Einspringen" beim Öffnen der App zeigen — wie das Bestätigen 🔧 ✅ erledigt
**Vorgabe des Betreibers.** Ein offenes Ersatzgesuch muss beim Öffnen der App
vorgelegt werden, genau wie eine offene Bestätigung — und zwar **allen**
Nutzern, nicht nur denen, die über einen Push hereinkommen. Heute lädt die App
die Daten still nach, wenn ein Deep-Link aus einem Push-Klick kommt, damit der
„Einspringen"-Bereich die neue Anfrage sofort zeigt (`app/AppShell.tsx:138`);
ohne Push sieht sie nur, wer von selbst nachschaut.

**Es ist eine Ergänzung geworden, keine zweite Mechanik.** Die Vorlage entsteht
in `withDerivedTasks` — dieselbe Ableitung, die `myTasks` **und**
`substituteReqs` berechnet. Sie standen also längst nebeneinander im Zustand;
gezeigt wurde nur das eine. Das Blatt beim Öffnen zeigt jetzt beides: oben die
Bestätigungen, darunter — durch eine Haarlinie getrennt — die Gesuche.

**Der Unterschied zwischen Pflicht und Bitte bleibt stehen.** Eine offene
Bestätigung hält das Blatt wie bisher (kein ✕, kein Klick auf den Hintergrund).
Steht dort **nur** ein Gesuch, lässt es sich weglegen: Einspringen kann man,
müssen tut man es nicht. `closeConfirm` verweigert deshalb, solange eine
Bestätigung offen ist — die Regel steht im Reducer, nicht in der Ansicht.

**Eine Stelle entscheidet, ob es etwas vorzulegen gibt.** `vorzulegen(myTasks,
substituteReqs)` benutzen der Reducer (setzt `confirmOpen`) und die Hülle (zeigt
das Blatt). Zwei Bedingungen, die dasselbe meinen, laufen früher oder später
auseinander — dann steht ein leeres Blatt da oder ein volles bleibt weg. Aus
demselben Grund hält jetzt auch ein Gesuch das Blatt, wenn die **letzte**
Bestätigung gegeben wird: vorher verschwand es unter der Hand.

Ohne neuen Wörterbuch-Schlüssel: `einspringenTitle`, `einspringenHint` und
`uebernehmen` gibt es seit dem Aufgaben-Bildschirm in allen 34 Sprachen.

**Geprüft:** 5 Tests am Blatt (Gesuch allein, Gesuch neben Pflicht, ✕ und
Hintergrund, Übernehmen, unverändertes Verhalten ohne Gesuch) und einer am
Reducer; Gegenprobe durch Zurücknehmen von `vorzulegen` — der Reducer-Test wurde
rot. Beide Fassungen am laufenden Stand angesehen.

### T70 · Zusammengesetzte Klassennamen — gibt es das noch woanders? 🔧 ✅ erledigt
**Vorgabe des Betreibers.** Er erinnert einen Kommentar, wonach ein Klassenname
zusammengesetzt war und eine Referenz deshalb nicht gefunden wurde: „das klingt
sehr schlecht."

**Der Fall ist echt**, nachzulesen in `components/week-strip.css:44` und
`components/WeekStrip.tsx:64`: `week-page--${…}` war interpoliert, die Suche
nach `week-page--vor` fand nichts, die CSS-Regeln galten als tot und wurden
entfernt — danach lagen beide Nachbarwochen ohne Versatz über der aktuellen,
Programm und Planen zeigten zwei Wochen übereinander. **Dort** ist es behoben
(Namen ausgeschrieben in `SEITE`, ein Test hält beide Seiten zusammen).

**Die Verallgemeinerung steht jetzt als dritte Vollständigkeitsprobe**
(`styles/klassennamen.test.ts`). Die Regel, die sie durchsetzt: Eingesetzt
werden darf nur ein **ganzer** Name oder ein **ganzer** Zusatz —
`${basis} is-armed` ist recht, `week-page--${richtung}` und `'plan-' + art`
sind es nicht. Erkennbar am Rand der Einsetzung: Klebt sie an einem
Namenszeichen, ist der Name zerschnitten.

**Ergebnis der Durchsicht: kein weiterer Fall.** Die Probe meldete sechs
Stellen, keine davon ein Mangel — und beide Sorten waren lehrreich genug, um sie
festzuhalten:

* Viermal `…${armed ? ' is-armed' : ''}` — klebt am Namen, setzt aber nur einen
  ganzen Zusatz ein. Die Probe prüft das jetzt am Inhalt: Beginnt jede
  Zeichenkette darin mit Leerraum (oder ist leer), ist es recht. Eine Einsetzung
  ohne jede Zeichenkette (`${key}`) fällt durch — was sie liefert, weiß niemand.
* Zweimal `htmlFor={`pers-${key}`}` — eine zusammengesetzte **Kennung**, kein
  Klassenname. Dafür liest die Probe seither genau den Ausdruck hinter
  `className=` statt des Restes der Zeile. Wer eine Probe dreimal umsonst
  gelesen hat, glaubt ihr beim vierten Mal nicht mehr.

**Gegenprobe:** Ein zusammengesetzter Name in `SlotChip.tsx` eingebaut — die
Probe meldete genau ihn und sonst nichts; danach zurückgenommen. Dabei kam
heraus, dass sie den Ausdruck **an** der Fundstelle statt **dahinter** las und
Sammelvariablen (`const klassen = […]`) gar nicht ansah: Beides hätte sie
stillschweigend blind gemacht.

**Was sie nicht sieht** (im Kopf der Datei vermerkt): einen Namen, der drei
Ecken weiter in einer beliebig benannten Variablen entsteht. Und die CSS-Seite —
`import.meta.glob(…, '?raw')` liefert für `.css` im Testlauf eine **leere**
Zeichenkette, ein Test darauf wäre grün und hielte nichts.

### T71 · Schülerzettel drucken — 4 oder 6 auf ein A4 🔧 ✅ erledigt
**Vorgabe des Betreibers.** Die Zuteilungen für die Schulungsaufgaben sollen
gedruckt werden können, 4 oder 6 Stück eingepasst auf ein DIN A4. Der einzelne
Zettel besteht schon (`components/S89Sheet.tsx`); zu bauen ist der Bogen darum
herum: Raster, Seitenumbruch und ein `@media print`, das nur ihn zeigt.

**Die drei Fragen sind entschieden** — zwei davon vom Betreiber am fertigen
Ausdruck: **Sechs je Blatt, fest.** Beide Aufteilungen lagen zum Vergleich vor;
sechs füllen das A4 sauber und bleiben lesbar, also ist die Auswahl wieder weg —
eine Einstellung, die man einmal ansieht und nie wieder anfasst, ist eine zu
viel. **Die Woche, die offen ist** — dieselbe Regel wie beim Programm-Ausdruck.
Und die **Zusätzliche Klasse ist dabei**, mit ihrem Ort auf dem Zettel: Wer ihn
bekommt, muss wissen, in welchem Raum er drankommt.

**Der Zettel eines Gesprächs kommt zweimal** — einer für den Schüler, einer für
den Partner; beide bekommen ihn in die Hand. Ein Schalter im Panel schaltet das
ab, für Versammlungen, die es anders halten. Gezählt wird trotzdem die
**Aufgabe** und nicht der Platz: Sonst hinge die Zahl daran, wie viele Plätze
ein Programmpunkt zufällig hat.

**Der Zettel selbst ist derselbe Baustein wie am Bildschirm** (`S89Karte`, aus
`S89Sheet` herausgelöst). Das Papier soll nicht etwas anderes zeigen als die
App; zwei Fassungen desselben Formulars wären früher oder später zwei Inhalte.

**Drei Dinge, die erst das Messen gezeigt hat** — alle drei hätte man am
Reißbrett nicht gesehen:

1. **Der Wochenstreifen druckte mit.** Das Planen hängt in `WeekStrip`: Links
   und rechts steht je eine **vollständige zweite Ansicht** der Nachbarwoche
   (`week-page`), mit eigenem Bogen. Der Ausdruck hätte drei Wochen enthalten,
   und am Bildschirm sieht man davon nichts. Aufgefallen beim Nachzählen der
   Blätter: Es lagen mehr im Baum als gedacht.
2. **Der Browser bricht dort um, wo er will.** Weder ein CSS-Raster noch eine
   durchgehende Tabelle brachten verlässlich drei Reihen auf ein Blatt — aus
   „6 je Seite" wurden stillschweigend 4. Jetzt ist **je Blatt eine eigene
   Tabelle** mit erzwungenem Umbruch dahinter; die Aufteilung rechnet `seiten()`
   und ein Test hält sie fest.
3. **Ein Blatt so hoch wie das Papier kippt.** Der Versuch, die Höhe auf 297 mm
   festzunageln, erzeugte hinter jedem Blatt ein zweites, leeres — an
   `printToPDF` gemessen (aus einer Seite wurden zwei). Die Höhe ist deshalb
   wieder frei; den Umbruch macht allein `break-after`.

**Ohne neuen Wörterbuch-Schlüssel:** Die Überschrift ist `S-89` + `drucken`, der
Schalter trägt `s89Partner` („Gesprächspartner/in") und der Knopf `drucken`.

**Geprüft:** 13 Tests (Aufzählung inkl. Zusätzlicher Klasse, doppelter
Partner-Zettel und dessen Abschalten, Aufteilung auf Blätter, Bedienung,
Kennzeichen beim Drucken) — und am laufenden Stand als **PDF**: die Blätter
zählen richtig, die Nachbarwochen sind nicht dabei.

### T72 · Abwesenheiten als Zeitstrahl — erst zu überlegen 🏗 ✅ erledigt
**Vorgabe des Betreibers, ausdrücklich als Überlegung** („das muss man noch
überlegen"): eine Übersicht aller Abwesenheiten, eventuell als Zeitstrahl.

Vor dem Bauen zu klären, wozu sie dient. Beim **Planen** sehen, wer wann fehlt —
dann gehört sie in den Planen-Reiter und zeigt die Wochen der Planung. Oder die
**Verwaltung** der Meldungen — dann eher eine Liste je Person. Ein Baustein
existiert: `PersonTimeline` zeigt die Zeitleiste einer einzelnen Person.

> **Vom Betreiber am 16. August 2026 weiter zurückgestellt.** Die Frage nach
> dem Zweck wurde vorgelegt (Planen-Ansicht, Verwaltungs-Liste oder beides) —
> die Antwort lautet: noch nicht. Der Punkt bleibt offen, ohne dass etwas
> daran gebaut wird; ein Zuschnitt auf Verdacht wäre die falsche Reihenfolge.

> **Erledigt am 23. August 2026 — und die Reihenfolge hat sich gelohnt.** Die
> Frage nach dem Zweck hat der Betrieb beantwortet, nicht die Überlegung: Erst
> als 59 Abwesenheiten aus New World Scheduler in der App standen (T90), wurde
> gefragt, wo man sie eigentlich sieht. Gebaut wurde daraufhin die
> **Verwaltungs-Hälfte** — die Zeiträume stehen in der Zeitleiste des
> Personen-Details, Beginn und Ende als eigene Punkte, die Strecke dazwischen
> eingefärbt (T93). Genau der Baustein, der hier schon als vorhanden notiert
> war.
>
> Die **Planungs-Hälfte** („wer fehlt diese Woche") ist damit nicht gebaut und
> wird es vorerst nicht: „das passt erst mal so." Sie stünde als eigener Punkt
> wieder auf, wenn sie im Betrieb vermisst wird — dann aber mit einem Zweck aus
> der Erfahrung statt aus der Vermutung.

---

## Aufgenommen am 15. August 2026 — Fehler (T73–T81)

### T73 · Personen-Detail: Aufgaben und Hilfsdienste gehören getrennt ⚡ ✅ erledigt
Ein einziges Panel „AUFGABENBEREICHE" hielt beides: die festen Programm-Bereiche
aus `QUALIFICATION_ORDER` und darunter je Hilfsdienst einen Schalter. Jetzt sind
es **zwei** Karten — AUFGABENBEREICHE (petrol) und HILFSDIENSTE (neutral2, wie
derselbe Begriff im Planen-Reiter) —, **beide alphabetisch**.

Sortiert wird nach der **übersetzten** Beschriftung (`localeCompare` mit der
Sprache des Lesers, `numeric` für „Ordner 2" vor „Ordner 10") — nach dem
Schlüssel stünde jede Sprache in deutscher Reihenfolge. Kein neuer
i18n-Schlüssel: `hilfsdienste` gibt es längst (Einstellungen, Planen, Programm).
Gruppen-Dienste (Reinigung) bleiben wie vorher draußen — sie rotieren Gruppen,
nicht Personen.

**Geprüft:** `personen/PersonDetail.test.tsx` (vier Fälle: eigener Bereich,
beide alphabetisch, Gruppen-Dienst draußen, leere Dienstliste) und am laufenden
Demo-Stand nachgesehen.

### T74 · Erinnerungen: „Bei Zuteilung · Sofort" ist gar keine Auswahl ⚡ ✅ erledigt
Die Zeile stand als fester Text (`kv-row`) neben zwei echten Steppern und einem
Schalter und sah dadurch aus wie ein vergessenes Feld. **Entschieden (Betreiber,
15.8.2026): ein echter Schalter**, an/aus — nicht der kleinere Weg, den Satz in
den Hinweistext zu schieben.

Umgesetzt als `reminders.onAssign` (Standard `true`, liegt in
`congregations.settings` → **keine Migration**; fehlt das Feld, gilt „an", denn
so lief es vorher). Beschriftung `${remBeiZut} · ${remSofort}` aus den
vorhandenen Bausteinen — 34 Sprachen ohne neuen Schlüssel.

**Beim Bauen gemessen, was der Schalter wirklich schaltet:** Die Mitteilung
„Zuteilung gesendet" geht an die **Planer** (`persist.ts` verteilt lokale
Mitteilungen an `members.planner`), nicht an die eingeteilte Person. Die erfährt
es über die zeitlichen Erinnerungen — `send-reminders` kennt nur die Arten
`main`/`self`/`planner`, alle tagbasiert, keine sofortige. Der Schalter nimmt
ihr also nichts weg; er entscheidet, ob die Glocke des Planers bei jeder
Zuteilung eine Zeile bekommt. **Ein sofortiger Anstoß an die zugeteilte Person
wäre ein eigenes Stück Arbeit** (Web-Push kann nur die Edge Function) — nicht
Teil von T74.

Alle vier Zuteilungswege (einzeln, Treffpunkt-Leiter, Auto-Zuteilung,
Treffpunkt-Auto) laufen dafür durch **eine** Funktion `zuteilungsNotif` — den
Schalter an jedem Weg einzeln abzufragen ist die Fehlerart aus
`alle-plaetze.test.ts`. `reducer.test.ts` prüft jeden der vier Wege in beiden
Stellungen.

### T75 · Personenliste: „Nachname, Vorname" — so, wie sortiert wird ⚡ ✅ erledigt
Sortiert wird nach `ln`, dann `fn` (`personCompare`), angezeigt wurde aber
„Vorname Nachname" — der sichtbare erste Buchstabe hatte mit der Reihenfolge
nichts zu tun. Neu: `listName` (helpers.ts) liefert „Krüger, Simon" und wird
**nur** in der Personenliste verwendet.

Zwei Fälle stecken drin: ein gesetzter **Anzeigename** gewinnt unverändert (er
unterscheidet Namensgleiche und ließe sich nicht umstellen, ohne ihn zu
zerlegen), und halbe Datensätze fallen nicht auseinander (nur Vorname, nur
Nachname, ganz leer → „—"). Überall sonst bleibt `personLabel` — dort ist der
Name Anrede, nicht Sortierschlüssel.

### T76 · Konflikt-Banner: „+N weitere" muss aufklappen — und färben 🔧 ✅ erledigt
Die Zeile „+{n} weitere mögliche Konflikte" war toter Text; jetzt ist sie der
Schalter, der sie schon immer sein sollte (`aria-expanded`, Winkel dreht sich,
Beschriftung unverändert `konfMehr` — kein neuer Schlüssel für 34 Sprachen).
Gekürzt werden weiterhin nur die **Serien**: die häufigste und am wenigsten
dringende Art.

**Die Markierung im Plan** trägt `Conflict.kennung` — die Person-Id, sonst
`name:<Anzeigename>`. `useKonflikte(tab)` rechnet die Konflikte **einmal** und
gibt beides heraus: die Liste fürs Banner und `betrifft(slot)` für die Chips.
Zwei Quellen hätten früher oder später auseinandergelegen, und dann nennt das
Banner einen Namen, den im Programm nichts hervorhebt. Markiert wird an allen
vier Platzsorten plus den Treffpunkten; die Gruppen-Rotation ist keine Person
und bleibt außen vor.

**Am laufenden Stand gefunden, nicht am Reißbrett:** Die Konfliktprüfung löst
den Namen über die Personenliste zu einer Id auf (`idAufloeser`), die
Markierung verglich zuerst `pid`/Name direkt — und im Demo-Bestand tragen die
Hilfsdienst-Plätze **keine** `pid`. Der abwesende Ordner stand also im Banner,
sein Chip blieb blass. Beide Seiten benutzen jetzt dieselbe Auflösung
(`machBetrifft`); ein Test hält den Fall fest.

Dabei mitgenommen: `fsWeekConflicts` zählte die Doppelbelegung über den
**Namen** — zwei Gleichnamige wurden zu einer Meldung, und die Markierung träfe
beide. Jetzt über die Kennung, wie bei den Zusammenkünften.

**Geprüft:** `planen/konflikte.test.tsx` (8 Fälle: Aufklappen und Zuklappen,
kein Schalter ohne Rest, Markierung mit und ohne `pid`, Namensgleiche,
Gruppen-Rotation) und am Demo-Stand nachgesehen — die drei Namen des Banners
haben genau drei markierte Chips.

### T77 · Vergangenes verschwindet: Bestätigen, Dashboard, Mitteilungen 🔧 ✅ erledigt
Zuteilungen, deren Termin vorbei ist, dürfen weder zum Bestätigen vorgelegt
werden noch im Dashboard stehen; abgelaufene Mitteilungen gehören weg — „die
interessieren keinen mehr". Der Zeitbezug war vorhanden und wurde beim Filtern
nur nicht benutzt: `deriveMyTasks` trägt `at`, und seit T66 trägt jede Woche ihr
Datum.

**Die beiden offenen Fragen sind entschieden** — beide so, wie es der Rest der
App inzwischen hält:

1. **Vorbei ist der Termin am Tag danach** (`istVorbei`, tagesgenau). Dieselbe
   Körnung wie bei T82 und aus demselben Grund: Die Anfangszeit steht in den
   Einstellungen, aber wann eine Zusammenkunft *zu Ende* ist, weiß niemand. Eine
   Aufgabe, die um 20:47 aus der Liste fällt, wäre geraten.
2. **Für den Betroffenen verschwindet sie, für den Planer nicht.** Gefiltert
   wird die abgeleitete Aufgabenliste (`myTasks`) — damit ist sie aus dem
   Bestätigen, aus „Meine Aufgaben" und aus beiden Zahlen des
   Start-Bildschirms heraus („nächste Aufgabe", „noch zu bestätigen"). Die
   **„…"-Markierung im Planen** bleibt: Sie ist die Auskunft darüber, wer nie
   zugesagt hat, und die gilt auch hinterher noch. Bestätigen kann man nichts
   mehr, was vorbei ist; nachsehen schon.

Mitgenommen: Ein **Ersatzgesuch** für einen vergangenen Termin fällt ebenfalls
heraus — niemand springt für gestern ein.

**Die Mitteilungen kamen mit T86 hinterher**, denn dieselbe Lücke stand im Weg:
Sie trugen keinen Bezug zur Aufgabe. Seit migration-020 (eingespielt am
16. August) tun sie es, und was zu einem vergangenen Termin gehört, fällt beim
Laden heraus (`taskKeyVorbei`). Zeilen von **vor** dem Deploy tragen keinen
Schlüssel und bleiben stehen, bis sie über die 50er-Grenze hinauslaufen — sie
nachträglich zu deuten hieße, aus dem Anzeigetext zu raten.

**Geprüft:** `istVorbei` in vier Fällen (Tag selbst abends, Tag danach,
Künftiges, ohne Datum) und die Ableitung im Reducer — mit Gegenprobe, dass in
der zurückliegenden Woche wirklich eine Zuteilung für den Leser steckt.

### T78 · Mandantentrennung nachweisen, bevor es zwei Versammlungen gibt 🏗 ✅ erledigt
Sobald eine zweite Versammlung dazukommt, muss alles getrennt sein — keine
fremden Personen, Wochen, Mitteilungen, Abos. Angelegt ist das (RLS über
`my_congregation_id()`), **nachgewiesen ist es nicht**: genau deshalb stehen S2
und S3 unten unter „Was bewusst offen bleibt" — der Nachweis braucht zwei echte
Konten. Mit einer zweiten Versammlung wird er erst möglich — und dann Pflicht,
Tabelle für Tabelle.

> **Gemessen am 19. August 2026 — bestanden.** Es fehlte nie die Richtlinie,
> sondern der zweite Mandant. Der ist jetzt da:
> [testversammlung-anlegen.mjs](../../scripts/testversammlung-anlegen.mjs) legt
> „Probeversammlung Talheim" an — 30 erfundene Personen, drei Gruppen, die
> Dienste, Treffpunkt-Regeln, **echte** jw.org-Wochen über `import-week` samt
> Zuteilungen und zwei Konten (Planer und einfaches Mitglied). Erfundener
> Bestand steht bewusst in einem **eigenen** Skript: `versammlung-anlegen.mjs`
> legt aus gutem Grund keinen an, und ein Schalter hätte diese Doktrin
> aufgeweicht. `--entfernen <id|name> --wirklich` nimmt alles restlos zurück,
> Konten ohne `members`-Zeile eingeschlossen.
>
> Gemessen wird mit
> [mandanten-nachweis.mjs](../../scripts/mandanten-nachweis.mjs), und zwar mit
> dem **anon**-Key plus Anmeldung — nie mit dem Service-Role-Key, der RLS
> umgeht. Geprüft wird genau das, was ein Besucher in der Hand hat.
>
> | Probe | Ergebnis |
> | --- | --- |
> | **ohne Anmeldung** | 14 Tabellen → **0 Zeilen**. Ohne diese Kontrolle bewiese der Rest nichts: Eine Abfrage, die jedem nichts liefert, sähe genauso aus wie eine, die richtig filtert. |
> | **Liste, je Tabelle** | Der Talheim-Planer sieht 30 Personen, 3 Gruppen, 7 Dienste, 2 Wochen, 1 `fs_rules` — und **0 fremde Zeilen** in allen 14 Tabellen. `reminder_log` liefert auch der eigenen Versammlung nichts (RLS ohne Policy, wie vorgesehen). |
> | **gezielt über Kreuz** | Bekannte Zeilen der anderen Seite, über ihre Id geholt, kommen leer zurück — schärfer als eine Liste, die auch zufällig nichts Fremdes enthalten kann. |
> | **Schreiben** | Einfügen in die fremde Versammlung abgewiesen, Ändern trifft null Zeilen. Beides in beide Richtungen. |
>
> **Die schärfste Zahl ist `congregations = 1`:** Eine Abfrage ohne Filter,
> während nachweislich **zwei** Versammlungen existieren.
>
> Die Schreibprobe fasst echte Daten an und ist deshalb entschärft: Das Ändern
> schreibt den **vorhandenen** Wert zurück (`tel` auf sich selbst), gelöscht
> wird nichts, und ein durchgerutschtes Einfügen räumt das Skript sofort wieder
> weg. Eine Vollständigkeitsprobe hält die Prüfliste an `schema.sql`: Jede
> Tabelle mit `enable row level security` muss darin stehen, sonst wird der
> Test rot — eine neue Tabelle kann nicht stillschweigend ungeprüft bleiben.
>
> **Dabei aufgefallen:** Der erste scharfe Lauf des Anlege-Skripts brach an
> einer vertippten Kennung ab (`planner` statt `planer`) — in `main()`, das
> kein Test betritt, und oxlint sah es nicht. Die Regel `no-undef` findet
> genau das; sie ist jetzt in [.oxlintrc.json](../../.oxlintrc.json) an (mit
> `env` für Browser und Node und drei Globals). Über den ganzen Baum meldete
> sie **einen** Treffer: diesen.

### T79 · Auto-Zuteilung lässt Hilfsdienste aus — und sagt nichts 🔧 ✅ erledigt
Der Betreiber meldet: Beim automatischen Verteilen bleiben **selbst angelegte**
Hilfsdienste leer, und der **Rundgangsordner** wird nicht zugeteilt.

Die Zuteilung läuft über `state.services` und ist dem Namen nach vollständig —
sie geht jeden Dienst der Liste durch, gleich ob Standard oder selbst angelegt
([planning.ts:712](../../src/data/planning.ts)). Es hakt eine Stufe tiefer, bei
der Frage, **wer** für einen Dienst überhaupt infrage kommt. Zwei Stellen kommen
dafür in Betracht; welche davon es beim Betreiber ist, ist **gelesen, nicht
gemessen**:

1. **Ein neuer Dienst kennt niemanden.** Jeder Dienst ist sein eigener
   Aufgabenbereich (`svc:<key>`), und ein selbst angelegter bekommt den
   Schlüssel `svc-<uuid>` — einen Bereich, den bis dahin keine einzige Person
   gesetzt hat. `pick('helper', serviceQualKey(...))` findet also keinen
   Kandidaten, der Platz bleibt leer, und das bleibt so, bis der Planer den
   Schalter in **jedem** Personen-Detail einzeln umlegt. Beim Rundgangsordner
   liefe es auf dasselbe hinaus, wenn im Bestand des Betreibers nur
   „Eingangsordner" und „Saalordner" angehakt sind — nachzusehen ist das an den
   echten Daten, nicht an der Demo (die setzt alle drei Ordner-Bereiche).
2. **Der letzte Dienst geht leer aus.** Die Dienste werden in Listenreihenfolge
   besetzt, erst nach den Programmpunkten, und niemand bekommt zweierlei in
   einer Zusammenkunft (`used`). Der Rundgangsordner steht in
   `STANDARD_DIENSTE` an letzter Stelle — ist der Kreis der Ordner vorher
   aufgebraucht, bleibt ausgerechnet er übrig. Das wäre dann kein Zufall,
   sondern Bauart.
3. **Kommt der Bereich überhaupt aus NWS mit?** Der Betreiber vermutet, der
   Rundgangsordner sei bei **allen** Personen ausgeschaltet. Der Erzeuger ist es
   nicht: `build-personen-sql.mjs` bildet `svc:rund` auf das NWS-Flag `dk` ab
   (die anderen fünf Dienste liegen auf `ch`–`cl`, `rund` fällt aus der Reihe —
   auffällig, aber offenbar richtig), und beide erzeugten Dateien setzen den
   Bereich bei **14 Personen** von 111 — genauso viele wie Saalordner (13) und
   Eingangsordner (11–12). Nachzusehen bleibt also das andere Ende: ob die
   **lebende** Datenbank diese 14 heute noch trägt, und ob die Dienstliste der
   Versammlung den Schlüssel `rund` überhaupt noch führt. Trüge sie stattdessen
   einen selbst angelegten `svc-<uuid>`, zeigten beide Hälften dieses Fehlers
   auf **dieselbe** Ursache: Der Bereich der Person und der Schlüssel des
   Dienstes gingen aneinander vorbei.

**Was fehlte, war nicht das *Ob*, sondern das *Warum*.** Ein erster Entwurf
dieses Eintrags behauptete, der Planer erfahre gar nicht, dass ein Dienst offen
blieb — das stimmt nicht: Das Banner „Offene Zuteilungen" nennt jeden
unbesetzten Hilfsdienst beim Namen (`openSlotLabels` geht die Dienste mit
durch). Nur steht dort dasselbe, ob niemand mehr **frei** war oder ob überhaupt
niemand **freigegeben** ist — im zweiten Fall bleibt der Platz auch nächste
Woche und übernächste offen, und nichts sagt es.

**Umgesetzt: die Zahl steht jetzt am Dienst.** Einstellungen → Hilfsdienste
zeigt unter jedem Dienst „Eigener Aufgabenbereich · {n} Personen"; bei **0** in
Warnfarbe. Damit ist die Frage, die diesen Fehler aufwirft, in einem Blick
beantwortet — und zwar an der Stelle, an der der Planer sie auch beheben kann.
Der Text kommt ohne neuen Schlüssel aus: `personenCount` gibt es in allen 34
Sprachen. Die Gruppen-Rotation bleibt außen vor, sie hat keinen Bereich; eine
0 wäre dort eine falsche Warnung.

**Am lebenden Stand gemessen — es ist Fall 1/3.** Der Betreiber liest ab:
Rundgangsordner **0 Personen**. Und im Personen-Detail eines Ordner-Bruders:
Eingangs- und Saalordner an, Rundgang aus. Es fehlt also genau **ein** Bereich,
nicht der ganze Block — Fall 2 (die Reihenfolge) ist es nicht, und die
Algorithmus-Änderung dafür bleibt ungeschrieben. Sie hätte eine Ursache
repariert, die es nicht gibt.

Woran es beim Anlegen gelegen hat, ist damit nicht bewiesen: Der Erzeuger setzt
`svc:rund` bei 14 Personen (Flag `dk`, das als einziges aus der Reihe `ch`–`cl`
fällt), in der Datenbank ist es bei keiner. Entweder ist beim Einspielen eine
ältere Fassung gelaufen, oder der Dienst wurde in der App einmal gelöscht und
neu angelegt — dann trägt er einen `svc-<uuid>` und die alten Freigaben zeigen
ins Leere. Beides ist Vergangenheit; **repariert wird über die App**, nicht über
ein Skript, damit derselbe Fall beim nächsten neuen Dienst nicht wiederkommt.

**Umgesetzt, zweiter Teil: die Freigabe-Liste je Dienst.** Ein Tippen auf den
Dienst öffnet alle Personen mit je einem Schalter, mit Suchfeld und in der
Ordnung der Personenliste. Es sind dieselben `PrivToggle`-Zeilen wie im
Personen-Detail — derselbe Schalter, dasselbe Speichern, nur nach der anderen
Seite aufgezogen: dort eine Person und ihre Bereiche, hier ein Bereich und
seine Personen. Ein zweiter Schalter mit eigener Logik wäre früher oder später
ein zweites Verhalten. Auch das ohne neuen Wörterbuch-Schlüssel (Titel ist der
Dienstname, Unterzeile `eigenerBereich` + `personenCount`, Suchfeld `suchen`).

Die Zeile im Panel nennt seither nur noch die Zahl: dass es ein eigener Bereich
ist, sagt sie von selbst, und der Satz davor stand im Weg.

**Geprüft:** 10 Tests (Panel und Sheet), dazu die Reducer-Fälle — inklusive:
wird der Dienst gelöscht, während seine Liste offen steht, schließt sie mit.
Am laufenden Stand durchgespielt: Schalter um → Kopf 52 → 53 Personen → nach
dem Schließen steht die 53 auch am Dienst.

**Entschieden (Betreiber, 17. August 2026): „niemand freigegeben".** Ein neuer
Dienst startet leer, wie heute — es bleibt also alles, wie es ist, und **nichts
zu ändern**. Der Grund, aus dem die Frage überhaupt aufkam, ist mit der
Freigabe-Liste weggefallen: Der leere Dienst ist keine Sackgasse mehr, sondern
ein Schritt, den der Planer an einer Stelle erledigt. „Alle Verkündiger" hätte
das Gegenteil bedeutet — einen Dienst, der von selbst mit Leuten besetzt wird,
die niemand dafür vorgesehen hat. Damit ist T79 in allen Teilen geschlossen.

### T80 · Konflikt-Markierung und „Unser Leben als Christ" tragen dieselbe Farbe ⚡ ✅ erledigt
Aus T76: Der markierte Chip bekommt `background: var(--tWein)` und Rand/Schrift
in `--wein` ([planen.css:365](../../src/planen/planen.css)). Genau diese beiden
Marken sind aber die **Bereichsfarbe** von „Unser Leben als Christ"
(`farbe: 'wein'` → Panel `tWein`, Akzent `wein`,
[constants.ts:74](../../src/data/constants.ts)). In diesem Bereich sitzt die
Markierung damit auf ihrem eigenen Ton: ein gewöhnlicher Chip ist `--card` und
hebt sich vom Panel ab, der markierte verschwindet **in** ihm — die
Hervorhebung wirkt dort wie ein Chip, dem die Füllung fehlt. Und dieselbe Farbe
bedeutet zweierlei: einmal „dieser Programmteil", einmal „hier stimmt etwas
nicht".

Der Grund steht im Kommentar der Regel: die Farbe war bewusst die des
Konflikt-Banners, damit man Banner und Chip zusammendenkt. Das bleibt richtig —
nur darf die Verbindung nicht dieselbe Marke benutzen, die ein Bereich schon
für sich beansprucht.

**Gelöst mit Form statt Fläche.** Der Chip behält seine eigene Fläche
(`--card`) und markiert mit Rand und einem **Punkt** vor dem Namen — demselben
Punkt, den das Banner vor jeder Zeile führt. Eine andere Tönung wäre keine
Lösung gewesen: `tNeu`, `tNeu2`, `tPet`, `tGld`, `tWein` — **jede** Panel-Fläche
der App ist die Farbe irgendeines Bereichs, ein freier Ton existiert nicht.

**Dabei aufgefallen, am laufenden Stand gemessen:** Der „kräftigere Rand" aus
T76 war auf diesem Bildschirm gar keiner. Chrome rundet Randbreiten auf ganze
**Geräte**pixel ab; bei 125 % Skalierung (Windows-Standard) wurden aus 1,5 px
1,875 → 1 Gerätepixel, genau so viel wie beim gewöhnlichen Chip. Getragen hatte
die Markierung also allein die Farbfläche — die jetzt weg ist. Mit 2 px sind es
2 Gerätepixel, sichtbar doppelt so dick; der Ausgleich im Polster hält die
Chip-Höhe (gemessen: 27,9 px gegenüber 28,3 px).

**Geprüft:** Ein Test hält den Punkt fest (nur der markierte Chip trägt ihn),
und nachgesehen im Bereich „Unser Leben als Christ" in drei Schemata — hell
(Jasmin), einfarbig (Sesam) und dunkel (Matcha). Kontrastprobe grün.

### T81 · „X ist 3 Wochen in Folge eingeteilt" gehört nicht mehr ins Banner ⚡ ✅ erledigt
Der Betreiber: „es gibt einfach zu viele Meldungen von dieser Sorte und dauernd
wird das angezeigt. das stört nur." Damit ist die Serie (`kind: 'streak'`) aus
der Konfliktanzeige zu nehmen.

Das ist kein Widerruf von T36 — die Serienzählung ist sauber, sie überspringt
Kongresswochen, zählt über die Kennung und nur Programmpunkte. Sie ist bloß
**keine Warnung**: Die anderen drei Arten nennen etwas, das so nicht bleiben
kann (abwesend und trotzdem eingeteilt, zweimal in derselben Zusammenkunft,
Aufgabe und Hilfsdienst zugleich). Dreimal hintereinander eingeteilt zu sein ist
in einer kleinen Versammlung der Normalfall. Eine Meldung, die fast immer steht,
bringt der Planer sich ab — und übersieht daneben die, auf die es ankommt.

**Was dranhängt:** Die Serie ist die **einzige** gekürzte Art — „+{n} weitere
mögliche Konflikte" aus T76 klappt nichts anderes auf. Fällt sie weg, ist der
Schalter ohne Inhalt und gehört mit weg (`STREAK_SHOWN`, der Zustand `offen`,
die Winkel-Regeln). Fällt auch die Berechnung weg, werden `STREAK_THRESHOLD`,
der Punkt `[data-kind='streak']` und der Textschlüssel `konfSerie` zu totem Code
— sauberer wäre, sie in einem Zug mit zu entfernen (T50).

**So umgesetzt: an der Quelle gestrichen, nicht in der Anzeige gefiltert.** Ein
Konflikt, den `weekConflicts` liefert und niemand zeigt, wäre beim nächsten
Umbau ungefragt wieder ins Bild gewandert. Weg sind damit: die Serienrechnung,
`STREAK_THRESHOLD`, die Art `'streak'`, der Aufklapper samt Winkel-Regeln
(`STREAK_SHOWN`, RTL- und Bewegungs-Varianten), der Punkt
`[data-kind='streak']` — und die beiden Wörterbuch-Schlüssel `konfliktStreak`
und `konfMehr` in **allen 34 Sprachen**. Der Kopf des Abschnitts in
`planning.ts` sagt, warum es sie nicht mehr gibt; das verhindert die
Wiedereinführung besser als eine leere Stelle.

**Ein Test hing daran, ohne dass es zunächst auffiel.** Die Langzeit-Fairness
maß ihren Erfolg mit `weekConflicts(...).kind === 'streak'`: „erzeugt keine
Serien, die die Konfliktprüfung anschließend anmahnt". Nach dem Streichen wäre
er grün geblieben, ohne noch etwas zu prüfen — 0 = 0. Die **Eigenschaft** ist
weiter richtig (die Reihenfolge der Wartezeiten verhindert, dass jemand drei
Wochen am Stück drankommt), also zählt der Test die Serien jetzt selbst. Zur
Gegenprobe die Schwelle auf 2 gesenkt: 8 Personen mit einer Serie der Länge 2 —
die Messung sieht also wirklich etwas.

**Geprüft:** Zwei Tests halten die Streichung fest (in `planning.ts`, dass drei
Wochen in Folge nichts mehr melden; im Banner, dass genau dieser Fall gar kein
Banner mehr erzeugt), und am laufenden Stand nachgesehen: Wo vorher Serien
standen, nennt das Banner nur noch die zwei Abwesenden.

### T83 · „du bist qualifiziert" ist eine Selbstverständlichkeit ⚡ ✅ erledigt
**Vorgabe des Betreibers.** Der Hinweis über den Ersatzgesuchen lautete: „Für
diese Hilfsdienste wird ein Ersatz gesucht — du bist qualifiziert." Wer den Satz
überhaupt zu sehen bekommt, **ist** qualifiziert; die zweite Hälfte sagt also
nichts und nimmt der ersten die Frage. Jetzt: „… — kannst du übernehmen?"

**Die Bedingung dahinter stand schon und ist nachgeprüft**, nicht angenommen:
`deriveSubstituteReqs` überspringt jedes Gesuch, für dessen Dienst der Leser
nicht freigegeben ist (`isQualified(me, serviceQualKey(...))`) — ebenso den
eigenen Slot, abgesagte Wochen, an denen er abwesend ist, und die
Gruppen-Rotation. Ein Test hält es fest („nicht qualifiziert → kein Gesuch").
Auch die Edge Function verteilt Mitteilung und Push nur an
`priv[svc:<key>]`-Träger und weist ein `take` ohne Freigabe mit 403 ab. Und weil
Aufgaben-Bildschirm und das Blatt beim Öffnen **dieselbe** Ableitung benutzen,
gilt die Regel an beiden Stellen — es gibt nur eine.

**Die 33 Übersetzungen sind mitgezogen**, nicht liegen geblieben: Von jeder
Sprache bleibt die geprüfte erste Hälfte stehen, ersetzt wird allein der
Schlussteil. Das ist gewöhnlicher Bedientext, kein jw.org-Fachbegriff — die
Regel „lieber zusammensetzen als erfinden" gilt der Terminologie, und ein
deutscher Satz in 33 Sprachen wäre schlechter als ein übersetzter.

### T82 · Programm und Planen öffnen mit der nächsten Zusammenkunft ⚡ ✅ erledigt
**Vorgabe des Betreibers.** Wer Programm oder Planen aufruft, soll den Reiter
der **nächsten** Zusammenkunft vorfinden: Am Samstag also den Sonntag mit dem,
was als Nächstes ansteht — nicht den Reiter, der zuletzt offen war oder fest
voreingestellt ist.

Heute steht der Reiter fest auf `mid` (`init.ts:117`, nur ein Debug-Hash
überschreibt ihn) und bleibt danach, wo der Nutzer ihn zuletzt gelassen hat. Die
**Woche** wird bereits nach dem Datum gewählt (`currentWeekIndex`), die
Zusammenkunft darin nicht.

**`naechsteZusammenkunft(weeks, meetings, heute)`** liefert Woche **und** Reiter
— beides zusammen, weil der Reiter allein am Sonntagabend auf einen Termin
spränge, der schon vorbei ist. Gemessen wird auf den **Tag**: Die Anfangszeit
steht zwar in den Einstellungen, aber wann eine Zusammenkunft *vorbei* ist, weiß
niemand — ein Umspringen um 20:47 wäre geraten. Der laufende Tag zählt deshalb
mit.

Die Wochentage kommen aus `meetingDateMs` und damit aus derselben Quelle wie
Erinnerungen und Countdown: Abweichung der Woche vor eigenem Termin vor
Einstellungen. Entfallenes wird übersprungen (T30). Gesucht wird über **alle**
Wochen und in jeder über beide Zusammenkünfte statt die erste passende zu
nehmen: In der Woche des Gedächtnismahls liegt der Sondertermin auch mal vor
dem der Wochenmitte.

**Die offene Frage ist entschieden: Der Sprung gilt, bis der Nutzer selbst
wählt.** `terminGewaehlt` wird von `setTab`, `prevWeek` und `nextWeek` gesetzt;
danach bleibt die Ansicht, wo sie ist. Wer die übernächste Woche plant, kurz in
die Personenliste geht und zurückkommt, macht dort weiter. Mit dem nächsten
Laden (`hydrate`) fängt es wieder von vorn an — es ist eine Sitzungs-Sache, kein
gespeicherter Zustand. Die Treffpunkte bleiben ebenfalls unangetastet: Wer sie
ansieht, meint sie und keine Zusammenkunft.

**Geprüft:** 8 Fälle am Datum (Samstag → Wochenende, Montag → Wochenmitte, der
laufende Tag zählt mit, Sonntagabend → Folgewoche, eigene Wochentage aus den
Einstellungen, Kongresswoche übersprungen, Gedächtnismahl vor der Wochenmitte,
und „keine nächste" → alles bleibt stehen) und die Weichen im Reducer.

### T84 · Das erledigte Ersatzgesuch kam nach dem Neuladen wieder 🔧 ✅ erledigt
**Befund des Betreibers.** Er ist eingesprungen, wurde zugeteilt — und nach dem
Neuladen der Seite stand das Gesuch wieder da. „Das sollte doch erledigt sein,
sobald jemand einspringt. Und dann weder mir noch irgendjemand anderen mehr
angezeigt werden."

**Ein Platz kann zwei Bestätigungs-Zeilen haben.** Sagt A ab und springt B ein,
steht unter demselben `task_key` A mit „verhindert" und B mit „bestätigt". Die
Abfrage beim Laden kommt **ungeordnet** zurück, und die Karte `task_key →
Status` nahm schlicht die zuletzt gelesene Zeile. Mal stand der Platz danach als
besetzt da, mal als abgesagt — und im zweiten Fall leitete `deriveSubstituteReqs`
daraus wieder ein offenes Gesuch ab, für **alle** Qualifizierten.

Jetzt gewinnt **„bestätigt"** (`confirmationMap`, `lib/data.ts`): Ein Platz hat
genau einen Bearbeiter; hat einer bestätigt, ist er besetzt, gleich wer vorher
abgesagt hat. Wer selbst erst zusagt und dann absagt, hat nur **eine** Zeile
(dieselbe wird überschrieben) — dieser Fall wird also nicht verdeckt. Die
Reihenfolge der Zeilen spielt keine Rolle mehr, und das ist der Punkt: Sie war
nie garantiert.

**Was nicht gemessen ist:** ob beim Betreiber tatsächlich beide Zeilen standen.
Die Edge Function löscht die alten Bestätigungen vor dem Eintragen — dann gäbe
es das Paar gar nicht, und die Ursache läge woanders (etwa: die Übernahme kam
serverseitig nie an, dann wäre nach dem Neuladen auch die **Zuteilung** wieder
weg). Die Reihenfolge-Abhängigkeit war unabhängig davon falsch und ist die
einzige Erklärung, die zum Bild passt — „mal so, mal so" beim Neuladen.
Bleibt es dabei, ist die nächste Messung: Steht die Zuteilung nach dem Neuladen
noch?

### T85 · „An diesem Tag schon" kam erst nach dem Zusagen 🔧 ✅ erledigt
**Befund des Betreibers.** Er ist eingesprungen und war an dem Tag längst
eingeteilt. Den Hinweis gab es — aber als Toast **hinterher**
(`toastUebernommenKonflikt`). Das ist die falsche Reihenfolge: Wer es vorher
weiß, entscheidet anders.

`SubstituteReq` trägt jetzt `schonHeute` — dieselbe Liste, die das
Zuteilungs-Sheet dem Planer seit jeher neben jedem Namen zeigt
(`assignmentsInMeeting`, Beschriftung `sheetSchonHeute`, Warnfarbe wie dort).
Sie steht in **beiden** Ansichten des Gesuchs: im Aufgaben-Bildschirm und im
Blatt beim Öffnen — eine Quelle, zwei Anzeigen. Der offene Platz selbst zählt
nicht mit.

Kein neuer Wörterbuch-Schlüssel: `sheetSchonHeute` gibt es in allen 34 Sprachen.

### T86 · Die Glocke behält „Ersatz gesucht", auch wenn längst jemand da ist 🔧 ✅ erledigt
Aus T84 mitgenommen und **nicht** behoben: Die Mitteilung „Ersatz gesucht", die
beim Absagen an alle Qualifizierten geht, bleibt in deren Glocke stehen — auch
nachdem jemand eingesprungen ist. Die Ursprungsperson und die Planer bekommen
danach zwar „Ersatz gefunden", die übrigen aber behalten die alte Zeile.

**Warum es nicht nebenbei ging:** `notifications` trägt keinen Bezug zur Aufgabe
(`id, congregation_id, user_id, type, title, body, read, created_at`) — es gibt
nichts, wonach man die erledigten löschen könnte. Das braucht eine Migration
(`task_key` an der Mitteilung) und dann zwei Zeilen in der Edge Function.

**Der Rest von T77 hängt an derselben Migration:** Auch „diese Mitteilung
betrifft einen Termin, der vorbei ist" lässt sich ohne Bezug nicht sagen. Die
beiden gehören deshalb in einen Zug — und in einen Deploy, denn beides ist
Server-Arbeit.

**Geschrieben ist es, scharf noch nicht.** Fertig im Repo:

1. **`migration-020`** —
   `notifications.task_key` (NULL-bar, mit Index; Altbestand bleibt stehen und
   läuft über die 50er-Grenze aus). Auch in `schema.sql` nachgetragen, sonst
   schlägt die Schema-Probe an.
2. **`substitute`** schreibt den Schlüssel bei der Suche und **löscht beim
   Einspringen** die „Ersatz gesucht"-Zeilen zu genau diesem Platz — bei allen
   Empfängern. „Ersatz gefunden" entsteht danach und bleibt.
3. **Die App** liest den Schlüssel und lässt beim Laden weg, was zu einem
   vergangenen Termin gehört (`taskKeyVorbei`) — gemessen am echten Termin der
   Woche, nicht am Montag; bei nicht geladenen Wochen am spätestmöglichen Tag
   der Woche. Fremdformate bleiben stehen: Wer nichts über den Termin weiß,
   löscht nichts.

**Beim Betreiber erledigt am 16. August 2026:** migration-020 eingespielt,
`substitute` neu deployt. Nachgesehen mit `functions list`: `updated_at` steht
auf 15:30 Uhr und liegt damit hinter dem Commit `0e07f08` (15:01 Uhr), der die
Function anfasst; seither gibt es keinen weiteren Commit unter
`supabase/functions` — der Stand des Repos ist also in Betrieb.

**Was das nicht heilt:** Mitteilungen, die **vor** dem Deploy entstanden sind,
tragen keinen Schlüssel. Sie lassen sich weder aufräumen noch als abgelaufen
erkennen und bleiben stehen, bis sie über die 50er-Grenze hinauslaufen. Das ist
Absicht: Sie nachträglich zu deuten hieße, aus dem Anzeigetext zu raten.

### T88 · Die Actions des Deploys sind zwei bis drei Hauptversionen zurück ⚡ ✅ erledigt
Beim Push vom 16. August aufgefallen — der Lauf war grün, meldete aber:

> Node.js 20 is deprecated. The following actions target Node.js 20 but are
> being forced to run on Node.js 24: `actions/checkout@v4`,
> `actions/setup-node@v4`, `actions/upload-artifact@v4`, `actions/deploy-pages@v4`.

**Heute harmlos, irgendwann ein Stillstand.** GitHub zwingt die alten Actions
derzeit auf Node 24; fällt diese Brücke weg, bleibt der Deploy stehen — und
zwar an der Stelle, an der die Versammlung die App bekommt. Das merkt man erst,
wenn ein Push nicht ankommt (genau so stand die Seite am 15. August sechs
Stunden auf einem alten Stand).

**Der Abstand ist größer als gedacht.** Gemessen am 16.8.2026 über
`gh api repos/<action>/releases/latest`, nicht geschätzt:

| In `.github/workflows/deploy.yml` | dort | aktuell |
| --- | --- | --- |
| `actions/checkout` | v4 | **v7** |
| `actions/setup-node` | v4 | **v7** |
| `actions/upload-pages-artifact` | v3 | **v5** |
| `actions/deploy-pages` | v4 | **v5** |

**`actions/upload-artifact@v4` steht gar nicht in der Datei.** Die Meldung
nennt es trotzdem, weil `upload-pages-artifact@v3` es intern benutzt — wer nur
hebt, was er sieht, wird diese eine Warnung nicht los. Sie verschwindet mit dem
Heben von `upload-pages-artifact`.

**Warum das kein reines Nachziehen von Zahlen ist:** Hauptversionen dieser
Actions haben schon Verhalten geändert (Artefakte unveränderlich, Namen
eindeutig), und `upload-pages-artifact` und `deploy-pages` müssen
zusammenpassen — beide zugleich heben, nicht einzeln.

**Prüfen:** heben, pushen, den Lauf ansehen. Grün **und** ohne
Deprecation-Anmerkung ist das Ziel; danach `gh run list` und die Seite selbst
gegen den neuen Commit prüfen. Geht es schief, ist die Rücknahme ein Commit —
nur eben einer, der erst auffällt, wenn jemand die Seite aufruft.

> **Gehoben am 17. August 2026.** Alle vier auf den heutigen Stand, am selben
> Tag über `gh api .../releases/latest` nachgemessen (nicht aus der Tabelle
> oben übernommen — sie ist einen Tag alt): `checkout@v7`, `setup-node@v7`,
> `upload-pages-artifact@v5`, `deploy-pages@v5`. Alle vier laufen jetzt auf
> `node24`, damit ist die Meldung an der Wurzel behoben und nicht übertönt.
>
> **Drei Brüche standen auf dem Weg — keiner trifft dieses Repo, alle drei
> nachgesehen statt vermutet:**
>
> | Bruch | Nachgesehen | Ergebnis |
> | --- | --- | --- |
> | `upload-pages-artifact@v4`: Dotfiles fallen aus dem Artefakt | `find dist -name '.*'` | keine — kein `.nojekyll`, keine `CNAME` |
> | `setup-node@v5/v6`: cacht von selbst, wenn `packageManager` in `package.json` steht | `package.json` | Feld gibt es nicht, und `cache: npm` steht ohnehin ausdrücklich da |
> | `checkout@v7`: Fork-PRs bei `pull_request_target`/`workflow_run` gesperrt | `on:` im Workflow | nur `push` auf main und `workflow_dispatch` |
>
> Ebenfalls geprüft statt angenommen: Die drei benutzten Eingaben
> (`node-version`, `cache`, `path`) stehen in den `action.yml` der neuen
> Fassungen unverändert, und die Artefaktnamen passen weiter zusammen — beide
> Pages-Actions haben `github-pages` als Vorgabe. Genau daran hängt, dass die
> beiden nur **gemeinsam** gehoben werden dürfen; ein Kommentar an der Stelle
> sagt es jetzt, damit die nächste Runde nicht eine von beiden vergisst.
>
> Die gleitenden Hauptversions-Tags bleiben (`@v7` statt einer SHA) — so war es
> hier schon, und kleine Versionen kommen dann von selbst nach.
>
> **Beleg gefahren, grün — und zwar beide Hälften.** Lauf `32055303642` zu
> `c5a28ae`: build 54 s, deploy 8 s, alle Schritte ✓. Entscheidend ist die
> zweite Hälfte, und die ist an der API gemessen, nicht am Auge:
> `check-runs/<job>/annotations` liefert für diesen Lauf **null Anmerkungen**,
> für den Lauf davor (`31969450599`) noch zwei — „Node.js 20 is deprecated …
> `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`"
> und dieselbe Meldung für `actions/deploy-pages@v4`. Damit ist auch die
> Vermutung bestätigt, dass `upload-artifact` nur mitgeschleift war: Es taucht
> nirgends in der Datei auf und ist trotzdem mit verschwunden.
>
> Und angekommen ist es auch: Das Pages-Deployment steht auf `c5a28ae` (vorher
> `04b3414`), die Seite lädt, zeigt die Anmeldung samt Sprachwahl, Konsole
> ohne Fehler. Genau die Kette, deren Stillstand dieser Punkt verhindern
> sollte.

### T89 · S2 und S3 messen, nicht lesen 🔧 ✅ erledigt (gemessen 19.8., geschlossen 23.8.2026)
Beide Befunde stammten aus dem Lesen der Richtlinien und standen seit dem
7. August unter „Was bewusst offen bleibt" — der Nachweis brauchte **zwei
Mitgliedskonten derselben Versammlung**. Seit T78 gibt es die.

[mitgliedsrechte-probe.mjs](../../scripts/mitgliedsrechte-probe.mjs) misst mit
dem anon-Key und zwei Anmeldungen, was ein **einfaches** Mitglied schreiben
kann. Vier Versuche, davon zwei Gegenproben — ohne sie bliebe offen, ob die
Richtlinie überhaupt etwas tut:

| | Versuch | Ergebnis |
| --- | --- | --- |
| 1 | Bestätigung auf eine **fremde** Aufgabe, eigene `user_id` | **angekommen (201)** — S2 bestätigt |
| 2 | dieselbe Zeile mit **fremder** `user_id` | abgewiesen (403) — die Grenze greift |
| 3 | Mitteilung `verhindert` mit freiem Text an den Planer | **angekommen (201)** — S3 bestätigt |
| 4 | dieselbe Mitteilung als Typ `zuteilung` (nur Planer) | abgewiesen (403) — die Grenze greift |

Gemessen am schärfsten Fall: Das Mitglied setzte **„verhindert" auf einen
fremden Hilfsdienst** (Mikrofon, Fabian Ziegler) — genau die Zeile, aus der
`deriveSubstituteReqs` ein Ersatzgesuch macht. Der Planer sah sie anschließend
auf dem fremden Platz. Jede geschriebene Zeile hat die Probe sofort wieder
gelöscht; nachgesehen: `confirmations` und `notifications` sind hinterher leer.

> **Beinahe ein falscher Freispruch.** Die erste Fassung schrieb mit
> `Prefer: return=representation` und bekam auf die Mitteilung ein **403** —
> S3 wäre als „greift nicht mehr" abgehakt worden. Ursache ist nicht die
> Richtlinie: PostgreSQL wendet SELECT-Richtlinien auf die
> `RETURNING`-Klausel an, und der Absender darf eine Mitteilung an jemand
> anderen nicht zurücklesen. Mit `return=minimal` geht dieselbe Zeile durch.
> Die App macht es von sich aus richtig ([data.ts:1336](../../src/lib/data.ts:1336)
> fügt ohne `.select()` ein) — die Probe tat es nicht. Seither hängt das Urteil
> daran, ob die Zeile **am Ziel** liegt, nicht am Status; ein Test hält den
> Fall fest.

**Was daraus folgt** — der Befund ist bestätigt, die Lücke damit offen:
`confirmations_write` prüft nur, wem die Zeile gehört, nicht ob der `task_key`
dieser Person zugeteilt ist. Zu schließen wäre das in der Richtlinie (der
`task_key` müsste gegen die Zuteilung geprüft werden) — beim Programmpunkt
steckt die Zuteilung allerdings im JSONB der Woche, was eine Prüfung in SQL
teuer macht. Der Zuschnitt gehört mit dem Betreiber besprochen, bevor jemand
eine Migration schreibt.

> **Geschlossen am 23. August 2026 —
> `migration-022`.**
> Der Betreiber hat den Zuschnitt entschieden („mach T89"), und die Prüfung ist
> billiger als befürchtet: Der `task_key` **sagt selbst, wo die Zuteilung
> steht** — Wochen-Kennung, Zusammenkunft und der Weg zum Platz. Nachgeschlagen
> wird damit nur die **Speicherform** (`data->'mid'->'sections'->…`), nicht die
> Fachregel; das Wissen wird also nicht in einer zweiten Sprache verdoppelt.
> Teuer ist es auch nicht: Eine Bestätigung schreibt jemand ein paar Mal die
> Woche, kein Massenpfad.
>
> `public.task_gehoert_mir(task_key)` kennt alle sechs Formen (Programmpunkt
> mit stabiler Kennung und in der alten Position, beides auch für die
> Zusätzliche Klasse, Ratgeber, Hilfsdienst, Treffpunkt), dazu die beiden
> Speicherarten eines Hilfsdienst-Platzes (Objekt und Alt-String) und den
> Namens-Rückfall für Plätze ohne `pid`. Ein **Freitext**-Leiter gehört
> niemandem hier (T63) — ihn kann auch niemand bestätigen.
>
> **Unbekannte Formen bleiben ausdrücklich erlaubt.** Eine zu strenge
> Richtlinie bräche das Bestätigen, und zwar fast lautlos — der Client schreibt
> fire-and-forget. Ein Schlüssel, den die App liest, ist immer eine der sechs
> Formen; eine erfundene trifft keinen Platz und bleibt wirkungslos. Damit ist
> der schlimmste Ausgang „so offen wie bisher", nicht „App kaputt".
>
> Gegen das Rosten dieser Liste steht eine Vollständigkeitsprobe:
> `src/data/task-key-formen.test.ts` liest die Schlüssel-Erzeuger im Quelltext
> und wird rot, sobald eine Form dazukommt oder sich ändert — sonst fiele die
> siebte still in den Durchlass.
>
> **Offen: die Gegenprobe.** Die Migration ist am 23. August eingespielt, aber
> noch nicht gemessen — und gerade hier zählt nur das Messen. Dafür ist
> `scripts/mitgliedsrechte-probe.mjs` umgestellt: Sie prüft nicht mehr, ob die
> Lücke da ist, sondern ob sie zu ist — **in beide Richtungen**. Vier Versuche
> müssen scheitern, zwei müssen durchkommen (eigene Aufgabe bestätigen; Absage
> an den Planer). Ohne die letzten beiden bewiese sie nichts: Eine Richtlinie,
> die alles abweist, bestünde jede Fremd-Probe glänzend und bräche dabei die
> App — fast lautlos, weil der Client fire-and-forget schreibt.
>
> `node scripts/mitgliedsrechte-probe.mjs --versammlung 0a43ea1b-…` (Talheim,
> nicht die echte Versammlung — die Probe schreibt kurz).
>
> **Nachtrag 24.8.2026:** Die Probe deckt jetzt auch S10, S11 und S13 ab (siehe
> T97) — zehn Fälle statt sechs, drei davon Gegenproben. Erwartet: **0 von 7
> verbotenen Schreibversuchen kamen durch**. Die Gegenprobe zu 022 ist damit
> immer noch nicht *gelaufen*, aber sie wäre jetzt eine Messung aller fünf
> Befunde in einem Durchgang statt zweier getrennter Termine.
>
> Die zweite Hälfte (S3) ist mitgeschlossen: Eine Mitteilung vom Typ
> `verhindert` darf nur noch an **Planer** gehen, nicht mehr an beliebige
> Mitglieder. Was bleibt und hier offen benannt sei: Ein Mitglied kann den
> Planern eine erfundene Absage schicken. Dafür bräuchte die Mitteilung den
> `task_key` — den setzt der Client an dieser Stelle noch nicht, und ihn
> nachzurüsten hieße, die Reihenfolge zweier unabhängiger Schreibvorgänge zu
> garantieren (beide laufen fire-and-forget). Der Rest-Schaden ist ein Planer,
> der einmal nachfragt.

---

## Aufgenommen am 22. August 2026 — NWS-Import und Gruppentreffpunkte (T90–T92)

Aus einer Frage des Betreibers: „Kannst du Treffpunkte auch aus NWS
extrahieren?" — und, im selben Atemzug: „Meine Abwesenheiten scheinen nicht
importiert worden zu sein."

### T90 · Abwesenheiten kamen nie in die App — und wurden dabei gelöscht 🏗 ✅ erledigt
Der Verdacht des Betreibers war zu freundlich („vielleicht hat niemand
importiert"). Es gab **keinen Weg**: Kein Skript hat je in `absences`
geschrieben. Umgekehrt schon: Der Personen-Neuaufbau
(`nws-export/build-personen-sql.mjs`) begann mit `delete from public.absences;`
— er löschte damit das einzige, was Verkündiger selbst erfassen, und baute es
nicht wieder auf, weil Abwesenheiten gar nicht aus den Stammdaten kommen.

Die Planung liest `absences` seit `migration-015`
versammlungsweit. Ohne Import plante die App also gegen einen leeren Kalender
und teilte Verreiste ein, ohne dass es jemandem auffiel — dieselbe stille
Fehlerart, die dieses Dokument von der ersten Seite an verfolgt.

> **Erledigt.** [abwesenheiten-importieren.mjs](../../scripts/abwesenheiten-importieren.mjs)
> holt `AwayPeriods` (72 lebende Zeiträume) über die stabile Id
> (`uuid5("person:<NWS-ID>")`) an die App-Person. `UnavailablePeriods`
> („nicht verfügbar") sind mit `--auch-unverfuegbar` dazuzunehmen — fachlich
> etwas anderes, für die Planung dieselbe Folge; voreingestellt aus, weil davon
> fast alles Vergangenheit ist. Vergangenes bleibt ohnehin draußen (Grenze ist
> das **Bis**-Datum, nicht das Von — der laufende Zeitraum ist der wichtigste),
> und ein zweiter Lauf legt nichts doppelt an.
>
> **Person statt Konto.** Eine importierte Abwesenheit hat keinen Ersteller.
> Trüge sie ersatzweise das Konto des Planers, stünden dessen „Deine Einträge"
> voll mit den Abwesenheiten der ganzen Versammlung —
> [AufgabenScreen.tsx:38](../../src/aufgaben/AufgabenScreen.tsx:38) filtert auf
> `userId === meiner || personId === meine`. Deshalb macht
> `migration-021`
> `user_id` NULL-bar. Das riss aber den Schreibschutz auf: Die alte Regel war
> `user_id = auth.uid() or is_planner()`, und bei NULL hätte nicht einmal der
> Betroffene seine eigene Abwesenheit löschen können. Also kam der Zweig über
> die **Person** dazu (`my_person_id()`, gebaut wie `is_planner()`).
>
> **Am Trockenlauf aufgefallen (23. August):** NWS behält beim Ändern die alte
> Zeile. Eine ganze Familie stand mit `10.–30.08.` (Zeitstempel 8. Januar)
> **und** `10.–31.08.` (30. Januar, ein Tag drangehängt) im Bestand, beide
> lebend; dazu Zeiträume, die ganz in einem anderen liegen (`01.–28.12.` neben
> `11.–21.12.`, sogar mit demselben Zeitstempel), und eine exakte Dublette mit
> zwei IDs. Gemessen: **7 Personen, 12 überlappende Paare** von 72 Zeiträumen.
> Der Import fasst sie jetzt je Person zusammen — die **Vereinigung**, nicht
> „die neuere gewinnt": Abwesend ist ein Ja/Nein je Tag, zwei überlappende
> Zeiträume können nichts Verschiedenes behaupten, und am Zeitstempel zu
> entscheiden hieße raten (bei den enthaltenen ist er identisch). Zusammengefasst
> wird **vor** dem Datumsfilter, weil ein abgelaufener Zeitraum einen laufenden
> verlängern kann. Aus 69 einzufügenden Zeilen wurden so 59.
>
> `build-personen-sql.mjs` löscht die Abwesenheiten nicht mehr — und hebt die
> Verknüpfung zur Person über den Neuaufbau (der Fremdschlüssel steht auf
> `on delete set null`, das Löschen der Personen kappte sie sonst; möglich ist
> das Zurückschreiben, weil die Person-Ids deterministisch sind). Im selben Zug
> ist dort die Spalte `absent` aus dem `insert` verschwunden: migration-015 hat
> sie entfernt, das erzeugte SQL wäre an der ersten Personenzeile gescheitert.

### T91 · Treffpunkte aus NWS — die Leiter fehlten 🏗 ✅ erledigt
NWS führt in `FieldServiceMeetings` jeden Treffpunkt mit Datum, Uhrzeit, Ort
(`FieldServiceLocations`) und Leiter; die App kannte davon nichts. Der
**Grundplan** bleibt bewusst beim Planer — importiert wird, was sich Woche für
Woche ändert.

> **Erledigt.** [treffpunkte-importieren.mjs](../../scripts/treffpunkte-importieren.mjs)
> ordnet jeden Termin über den Montag seiner Woche und darin über
> **Wochentag + Uhrzeit** einem Treffpunkt zu und setzt dessen Leiter (Name und
> `lpid`). Was der Grundplan nicht kennt — Pioniertag, „Großer Treffpunkt", ein
> einzelner Nachmittag —, wird als Treffpunkt **nur für diese Woche** angelegt,
> mit einer aus der NWS-Kennung abgeleiteten Id: Beim zweiten Lauf steht er
> nicht ein zweites Mal da. Am echten Bestand gemessen: 74 Termine in 29
> Wochen, mit einem Grundplan aus Mo 14:30 / Mi 09:30 ergibt das 48 gesetzte
> Leiter und 18 zusätzliche Termine.
>
> Zwei Regeln, an denen mehr hängt, als es aussieht. **Ein leerer NWS-Leiter
> löscht nichts** — in NWS steht dann `-2`, und ein fehlender Wert ist keine
> Aussage; überschriebe er, wäre die Zuteilung des Planers weg, ohne dass es
> auffiele. Und **die Freitext-Marke fällt weg**, wenn eine Person aus der
> Versammlung übernimmt (T63): Bliebe `lext` stehen, zählte die Leitung in
> keiner Auslastung und in keiner Aufgabenliste — der Import hätte jemanden
> eingeteilt, der davon nie erführe.
>
> **Gruppen kennt NWS nicht.** Alles Importierte ist deshalb
> Versammlungstreffpunkt; passt ein Termin auf mehrere Gruppentreffpunkte und
> auf keinen der Versammlung, wird er gemeldet statt geraten.

### T92 · Ein Gruppentreffpunkt geht nur seine Gruppe an 🔧 ✅ erledigt
Anlegen und Planen war längst richtig zugeschnitten (`is_group_overseer()`,
`onlyGroup` in Grundplan und Planen-Tab). Das **Sehen** nicht: Der
Programm-Reiter zeigte jedem alle Gruppentreffpunkte — bei vier Gruppen vier
Samstagstermine, von denen drei niemanden angehen. Das Handbuch behauptete
dabei seit jeher das Richtige („die Gruppentreffpunkte **deiner**
Predigtdienstgruppe"), nur die App tat es nicht.

> **Erledigt.** `fsVisible` ([fs.ts](../../src/data/fs.ts)) ist die eine Stelle:
> Versammlungstreffpunkte für alle, ein Gruppentreffpunkt für seine Gruppe
> (`Person.grp`) und für den, der sie leitet — Aufseher und Gehilfe stehen nicht
> zwingend selbst in ihrer Gruppe, säßen sonst vor einem leeren Programm. Der
> Planer sieht weiter alles; er plant für jede Gruppe.
>
> Es ist eine **Anzeige-Regel, keine Sperre**: Alle Treffpunkte einer Woche
> liegen in *einer* jsonb-Zeile (`fs_weeks.data`), RLS kann darin nichts
> ausblenden. Eine echte Trennung bräuchte eine Zeile je Gruppe — bewusst nicht
> gebaut, Treffpunkte sind innerhalb der Versammlung nichts Vertrauliches.
>
> Bewacht ist **der Aufrufer**, nicht nur die Regel: Ein DOM-Test rendert den
> Programm-Reiter als Verkündiger der Gruppe 1 und verlangt, dass Gruppe 2 nicht
> darin vorkommt; zwei Einträge im
> [Mutationskatalog](../../scripts/mutationsprobe.mjs) messen beide Hälften.
> Genau daran hätte die alte Fehlerart wieder gegriffen — Regel richtig, Ansicht
> fragt sie nicht.
>
> **Nebenbefund:** Die Verkündiger-Ansicht war gar nicht anzusehen. Der
> Debug-Hash kannte nur `p=` (*ausgewählte* Person); im Demo-Modus gehörte die
> App niemandem, `state.personId` blieb null. Neu ist `me=<Person-Id>` — damit
> zeigt der Doku-Screenshot `verkuendiger-treffpunkte.png` erstmals, was ein
> Verkündiger wirklich sieht.

### T93 · Abwesenheiten gehören der Person, nicht dem Konto 🔧 ✅ erledigt
Nach dem Import (T90) stellte der Betreiber die naheliegende Frage: „Wo sehe ich
meine Abwesenheiten und die von anderen?" Die eigenen: unter **Meine Aufgaben**.
Die von anderen: **nirgends**. Sie wirkten nur, wo sie etwas verhindern — als
Chip „Abwesend" im Zuteil-Blatt, im Konflikt-Banner, in der Auto-Zuteilung.
Eintragen konnte der Planer für niemanden, obwohl die Datenbank es ihm erlaubt
(`is_planner()`): Die meisten Verkündiger haben gar kein Konto und können es
selbst nicht.

> **Erledigt.** Die Karte steht jetzt auch im **Personen-Detail**, direkt unter
> der Zeitleiste — die Gegenrichtung zu ihr: die Zeitleiste sagt, wann jemand
> dran war, die Abwesenheiten, wann er nicht kann. Eine **gemeinsame**
> Komponente (`src/components/AbsencePanel.tsx`) bedient beide Stellen; zweimal
> abgeschrieben wäre die Prüfung „Von vor Bis" beim zweiten Mal verloren
> gegangen. Bearbeiten darf, wen es selbst betrifft, oder ein Planer — dieselbe
> Grenze wie `absences_write`, sonst zeigte das Formular etwas an, das die
> Datenbank abweist.
>
> **Zwei Fehler kamen dabei heraus, beide von der Sorte „zweiter Aufrufer".**
>
> `persist.ts` gab `saveAbsence` die Person des **Angemeldeten** mit
> (`next.personId`) statt der aus dem Datensatz. Solange jeder nur seine eigenen
> erfassen konnte, stimmte das; beim ersten Eintrag des Planers für jemand
> anderen wäre die Zeile auf ihm gelandet — und aufgefallen wäre es niemandem,
> weil sie in **keiner** der beiden Listen erschiene. `saveAbsence` nimmt Person
> und Ersteller jetzt aus dem Datensatz; die Parameter daneben sind weg.
>
> „Deine Einträge" filterte auf `userId === meiner || personId === meine`. Der
> erste Zweig war schon vor dem Import zu weit — mit ihm hätte der Planer alles,
> was er für andere einträgt, in seiner **persönlichen** Liste stehen. Jetzt
> entscheidet die **Person**; der Ersteller trägt nur noch den Fall, für den er
> gedacht war: ein Konto ohne eigene Person, das seine Einträge sonst nicht
> wiederfände. Beide Regeln stehen im
> [Mutationskatalog](../../scripts/mutationsprobe.mjs), und
> `src/components/abwesenheiten.test.tsx` stellt jede Frage an **beide**
> Aufrufer.
>
> **Nebenbefund:** `ui.test.ts` verlangt jeden Schlüssel in jedem Overlay (kein
> stiller Englisch-Rückfall). Das neue „EINTRÄGE" ist deshalb in allen 33
> Sprachen nachgetragen — aus der jeweils vorhandenen Wendung für „DEINE
> EINTRÄGE" abgeleitet.
>
> **Nachgezogen am 23. August — in die Zeitleiste statt darunter.** Die Liste
> unter dem Formular zeigte, *dass* jemand weg ist, aber nicht, was in den
> Zeitraum fällt: Eine Zuteilung mitten in einer Abwesenheit stand ein Panel
> weiter oben und hatte damit nichts zu tun. Jetzt stehen die Zeiträume **in**
> der Leiste — zwei Punkte für Beginn und Ende, die Strecke dazwischen
> eingefärbt. Was hineinfällt, sitzt sichtbar darin.
>
> Der Punkt trägt die volle Farbe (`--wein`), die Strecke dieselbe leicht
> gedämpft und etwas breiter. Die Dämpfung war zuerst zu stark: Über den gold
> getönten Grund gemischt wandert Rot nach Braun und steht dann neben der
> goldenen Grundlinie — zwei warme Töne, die man erst beim Hinsehen
> unterscheidet (gemessen `164,117,81` gegen `201,176,116`; der Betreiber hat
> es prompt gemeldet). Bei 85 % sind es `131,65,50` und damit ein klares Rot.
> **Lehre:** Eine Farbe auf getöntem Grund ist nicht die Farbe, die im Token
> steht — sie gehört am gerenderten Bild nachgemessen, nicht am Wert.
>
> Gerechnet wird die Färbung nicht paarweise, sondern mit einem Zähler offener
> Zeiträume: Bei zwei überlappenden hätte das erste Ende die Farbe sonst
> abgeschaltet, obwohl der zweite noch läuft.
>
> Die Ränder fassen den Tag ein — der Beginn steht vor den Zuteilungen seines
> Tages, das Ende dahinter. Ohne diese Reihenfolge liefe die Strecke an einer
> Zuteilung vorbei, die sehr wohl in den Zeitraum fällt.
>
> Die Überschrift heißt darum nicht mehr „AUFGABEN", sondern **„ZEITLEISTE"**:
> Sie führt jetzt beide Richtungen — wann jemand dran ist und wann er nicht
> kann. Entfernt wird mit dem ✕ am Beginn; ohne das ließe sich ein Eintrag nur
> noch anlegen, nie wieder löschen.
>
> **Dabei aufgefallen:** Die Blätter-Pfeile der Datumsauswahl saßen nicht mittig
> im Kreis. `.dp-nav` zentrierte seinen Inhalt nicht — und das Chevron ist ein
> `display:block`-SVG (Chevron.tsx), also ein Block-Kind, das an den Anfang der
> Inhaltsbox rückt und auf das `text-align` nicht wirkt. Gemessen: 1 px links
> gegen 18,3 px rechts, senkrecht mittig. `.week-arrow` hatte die drei
> Flex-Zeilen von Anfang an, `.dp-nav` nie.

### T94 · Der Admin-Schalter zeigte die falsche der zwei Wahrheiten 🔧 ✅ erledigt
Der Betreiber fragte, warum „Admin" bei seinem eigenen Konto ausgegraut ist.
Ausgegraut ist es mit Absicht — es ist die eigene Person, und niemand soll sich
mit einem Fingertipp aussperren; dieselbe Grenze zieht die Datenbank
(`members_delete` … `user_id <> auth.uid()`). Dass der Schalter dabei **aus**
zeigte, war jedoch falsch: Er ist Admin.

Das Recht steht an zwei Stellen. `persons.planner` ist die **Vormerkung** (wird
beim Einladen in den Code übernommen, damit jemand das Recht ab der ersten
Anmeldung hat); sobald ein Konto verknüpft ist, entscheidet `members.planner` —
daran hängen `is_planner()` und `state.planner`. Angezeigt wurde die
Vormerkung.

Solange beide gemeinsam entstanden, fiel das nicht auf. Der Personen-Neuaufbau
aus New World Scheduler schreibt die Spalte aber gar nicht mit — in
`import-live-personen.sql` kommt das Wort `planner` **null Mal** vor. Seither
stand sie bei allen 111 Personen auf `false`, während die Konten ihr Recht
behielten.

> **Erledigt.** Der Schalter nimmt jetzt das Konto, wo es eines gibt, und die
> Vormerkung nur dort, wo keines existiert (Eingeladene, die sich noch nicht
> angemeldet haben). Im Katalog der Mutationsprobe bewacht.
>
> `build-personen-sql.mjs` legt die Vormerkung über den Neuaufbau beiseite und
> schreibt sie zurück — dieselbe Stelle, an der seit T90 schon die
> Abwesenheiten gerettet werden. Ohne das verlöre jeder Ohne-Konto-Admin sein
> Recht bei jedem Personen-Import, still.

### T95 · Start-Bildschirm: Ideen sammeln 🔧 ✅ erledigt
Vom Betreiber am 23. August 2026 nebenbei aufgenommen: **Ideen für eine bessere
Dashboard-Ansicht.** Ausdrücklich noch kein Auftrag zu bauen — erst sammeln.

Was heute darauf steht: Begrüßung mit Datum, die **nächste eigene Aufgabe** als
Hero-Karte (mit Bestätigen/Öffnen), zwei Kacheln (offene Zuteilungen, mögliche
Konflikte), die aktuelle Woche und für Planer ein Sprung ins Planen.

Fragen, die eine Idee beantworten sollte, bevor sie hier steht:

- **Für wen?** Verkündiger und Planer sehen denselben Bildschirm, brauchen aber
  Verschiedenes — der eine seine nächste Aufgabe, der andere den Stand der
  Woche. Bisher ist es beides in einer Spalte.
- **Was ist die Handlung?** Jede Kachel sollte zu etwas führen. „3 mögliche
  Konflikte" tut das (Sprung ins Planen), eine reine Zahl täte es nicht.
- **Was fehlt heute wirklich?** Kandidaten aus dem Betrieb: wie viele Wochen
  noch geladen sind (der Import läuft nicht von selbst), wer diese Woche fehlt
  (siehe T72), ob Erinnerungen rausgegangen sind.

Die Reihenfolge ist die Lehre aus T72: erst der Zweck, dann der Zuschnitt.
Ein Dashboard „schöner machen" ohne Frage dahinter wird eine Kachelwand.

#### Gesammelt am 2. September 2026

Nachgesehen wurde im Code, nicht geschätzt: Für jeden Kandidaten unten steht
fest, ob die Daten heute schon im Zustand liegen und wer sie bisher zu sehen
bekommt. Zwei der drei Kandidaten aus dem Betrieb (oben) haben das nicht
überstanden — sie stehen weiter unten mit Begründung.

**Der Befund, der über allen Kacheln steht.** `src/dashboard/DashboardScreen.tsx`
baut in dieser Reihenfolge: Gruß → eigene nächste Aufgabe → diese Woche →
Mitteilungen/zu bestätigen → und **ganz unten, nur für Planer**, ein Knopf mit
„N offene Zuteilungen · M mögliche Konflikte". Der Planer sieht also zuerst sein
eigenes Verkündiger-Leben und seine Arbeit als letzte Zeile. **Der Bildschirm
ist nach Person sortiert, nicht nach Rolle.** Das ist die Antwort auf „für wen?"
und fällt vor jede einzelne Kachelidee: Solange die Reihenfolge fest ist,
schiebt jede neue Planer-Kachel den Planer-Teil nur weiter nach unten.

**Vier Kandidaten, die die drei Fragen bestehen:**

| Idee | Für wen | Handlung | Daten |
| --- | --- | --- | --- |
| **1 · Der Wochenvorrat läuft leer** | Planer | Sprung nach Einstellungen → Import | `loadedUntilMs(state.weeks)` — liegt fertig |
| **2 · Geplant, aber nicht gesendet** | Planer | Sprung nach Planen → Plan senden | `zuletztGesendet` / `offeneMeldungen` — liegen fertig |
| **3 · „3 offen, davon 1 gar nicht besetzbar"** | Planer | kein neues Element — ein besserer Satz auf der vorhandenen Kachel | `engpaesse` / `offenTrotzAllem` (T96) |
| **4 · Treffpunkte fehlen in „Diese Woche"** | beide | dieselbe wie heute | `state.fsWeeks` — schon auf dem Bildschirm |

**Zu 1:** Der Import holt **eine** Woche je Knopfdruck (`ImportPanel.tsx`) und
läuft nicht von selbst. Wie weit die Programme reichen, sagt `loadedUntilMs` in
`src/lib/import.ts` — und diese Funktion wird an **genau einer** Stelle benutzt:
im Import-Panel selbst. Also dort, wo man nur hingeht, wenn man ohnehin
importieren will. Wer zwei Wochen nicht daran denkt, plant ins Leere, und nichts
sagt es ihm. Der Kandidat mit dem klarsten „ohne diesen Hinweis merkt es keiner".

**Zu 2:** Seit T99 ist das Senden ein eigener Knopfdruck. Damit gibt es einen
Zustand, den es vorher nicht gab: eine fertig geplante Woche, von der die
Eingeteilten nichts wissen. `zuletztGesendet(sentLog, week.start)` und
`offeneMeldungen(…)` stehen fertig in `src/data/plan-versand.ts` — heute liest
sie nur das `PlanSendenPanel`, also erst, wenn man schon dort ist. Diese Lücke
hat T99 selbst aufgemacht; der Start-Bildschirm ist der Ort, an dem sie auffiele.

**Zu 3:** T96 hat `engpaesse` gebaut — was nicht besetzbar ist, weil zu wenige da
sind. Das lebt heute in einem Banner **innerhalb** von Planen, je Reiter. Auf dem
Start-Bildschirm steht daneben „N offene Zuteilungen", was etwas anderes meint
(was der Planer noch nicht getan hat). Das ist keine neue Kachel wert — aber die
vorhandene sagt heute die schwächere von zwei Aussagen. „3 offen, davon 1 gar
nicht besetzbar" ist ein anderer Arbeitstag als „3 offen".

**Zu 4:** Der Wochenblock läuft über `MEETING_TABS` — Wochenmitte und Wochenende,
sonst nichts. Die Konfliktzahl desselben Bildschirms rechnet Treffpunkte aber
**mit** (`fsWeekConflicts`). Ein Treffpunkt-Leiter sieht seine Einteilung in der
Hero-Karte, sobald sie die nächste ist (über `deriveMyFsTasks` landet sie in
`myTasks`) — im Wochenüberblick darunter nie. Zwei Zeilen auf einem Bildschirm,
die verschieden viel von derselben Woche wissen.

**Drei, die durchfallen — damit sie nicht wiederkommen:**

- **„Wer diese Woche fehlt"** (stand oben als Kandidat): Die Daten gibt es
  (`state.absences`, `useAbwesend`), aber die Handlung fehlt. Für den Verkündiger
  ist es fremde Information. Für den Planer zählt eine Abwesenheit erst, wo sie
  auf eine Zuteilung trifft — und **genau das** sagt die Konfliktzahl schon. Eine
  rohe Abwesenheitsliste ist eine Zahl ohne Griff. Wörtlich die Lehre aus T72.
- **„Ob Erinnerungen rausgegangen sind"** (stand oben als Kandidat): fällt an der
  dritten Frage. `reminder_log` existiert serverseitig (migration-011), wird aber
  **nicht** in den Client-Zustand geladen; im ganzen `src/` kommt der Name nicht
  vor. Das wäre neue Verkabelung, nicht eine Kachel. Kandidat 2 beantwortet die
  bessere Nachbarfrage mit Daten, die schon da sind.
- **Ersatzgesuche auf den Start-Bildschirm:** stehen schon an zwei Stellen — im
  Dialog beim Öffnen (T69, bewusst dort, weil zeitkritisch) und im
  Aufgaben-Screen. Eine dritte Stelle ist Wiederholung, keine neue Auskunft.

**Weiterhin `☐ offen`, und zwar richtig so:** Gesammelt ist, entschieden nicht.
Die Rollenfrage aus dem Befund oben trennt sich im Text nicht mehr — ob geteilter
Bildschirm, zwei Reiter oder eine nach Rolle umsortierte Spalte, das ist der
Punkt, an dem ein Bild schneller ist als ein Absatz. Kandidat 1–3 sind alle
Planer-Sachen und landen nach heutiger Reihenfolge alle unter dem persönlichen
Teil; das ist die Entscheidung, die vor dem Bauen steht.

#### Entschieden und gebaut am 13. September 2026

> **Der Bauauftrag kam vom Betreiber** („das neue Dashboard machen"). Die
> offene Zuschnitt-Frage ging als Skizze an ihn — eine nach Rolle sortierte
> Spalte, zwei Reiter, ein geteilter Bildschirm — und ist entschieden: **eine
> Spalte, nach Rolle sortiert.** Zwei Reiter verdecken immer eine Hälfte, und
> ein Hinweis hinter einem Reiter wird nicht gesehen; der geteilte Bildschirm
> löst die Frage nur am Schreibtisch, am Handy stünde die Planung wieder unten.
> Dazu zwei Folgefragen: Die Karte schaut auf die **kommenden Wochen** statt auf
> die laufende, und **Gruppenaufseher** bekommen vorerst keine eigene Karte
> (stand nicht unter den Kandidaten und wurde im Betrieb nicht vermisst).

**Was jetzt dasteht.** Beim Planer direkt unter dem Gruß die **Planungs-Karte**:
eine Zeile je Woche, in der etwas zu tun ist — ab der laufenden
Kalenderwoche, höchstens vier. Ihre Chips heißen wie die Banner in Planen
(Mögliche Konflikte, Nicht besetzbar, Offene Zuteilungen, Plan senden), und
die Zähler tragen deren Farbe. Ein Tipp öffnet Planen auf genau dieser Woche
und dem Reiter, in dem etwas offen ist — über `navigate` mit Zielwoche, also
durch dieselbe Rechteprüfung. Ist nichts zu tun, schrumpft die Karte auf
„Alles zugeteilt"; Verkündiger und Gruppenaufseher sehen den Bildschirm wie
bisher. Die eigenen unbestätigten Aufgaben verliert der Planer dabei nicht aus
dem Blick — die legt ihm das Blatt beim Öffnen vor (T69).

Alle vier Kandidaten sind damit umgesetzt:

- **1 · Wochenvorrat** — als Hinweis **mit Handlung**: Reichen die Programme
  weniger als drei Wochen voraus, steht der Import-Knopf gleich auf der Karte,
  statt in die Einstellungen zu springen (dort ist das Panel das letzte von
  sieben). Der Ablauf liegt dafür in `einstellungen/useWochenImport.ts` statt
  im Panel — mit seinen Grenzen: offline wird gar nicht erst angefangen,
  fehlende Sprachvarianten werden zuerst nachgeholt.
- **2 · Geplant, nicht gesendet** und **3 · nicht besetzbar** — als Chips
  derselben Zeile.
- **4 · Treffpunkte in „Aktuelle Woche"** — die **eigenen**, in der Folge der
  Woche einsortiert (der Montag vor dem Dienstag). Wem eine Leitung gehört,
  entscheiden dieselben zwei Stellen wie beim DU-Chip im Programm:
  `fsLeiterZuteilung` (Freitext gehört niemandem) und `gehoertZu` (Id vor
  Name).

**Was die alte Kachel falsch machte, und warum die Karte es nicht wiederholt.**
Sie nannte die laufende Woche — am Sonntag eine abgelaufene. Und sie zählte,
was vorbei ist: Am Donnerstag stand der offene Platz vom Dienstag bis zum
Wochenende als Arbeit da, die niemand mehr erledigen kann. Die Karte zählt nur,
was ansteht (T77), tagesgenau wie `istVorbei`. Neu gerechnet wird dabei
nichts: Jede Zahl kommt aus der Funktion hinter dem gleichnamigen Banner
(`src/data/planungsstand.ts`). Gezählt wird je Woche statt je Reiter; und was
vorbei ist, lassen die Banner in Planen stehen — „Plan senden" dagegen lässt es
seit der Durchsicht unten auf allen Seiten weg.

**Kein neuer Wörterbuch-Schlüssel.** Alle Texte der Karte gab es schon in 34
Sprachen (die Banner-Titel, „Geladen bis", der Import-Knopf). Die Form „Titel +
Zahl" hat das Pluralproblem nicht, das T96 beim Übersetzen fand — die alte
Kachel schrieb „1 Konflikte". Ihr Schlüssel `dashKonflikteN` ist aus allen 34
Wörterbüchern entfernt. `npm run contrast` prüft jetzt auch die Zähler auf Wein
und Gold, die seit T96/T99 in den Bannern stehen und nun auf der Karte (in allen
elf Paletten über 4,5 : 1).

**Geprüft:** `planungsstand.test.ts` (25 Fälle — vergangene Woche, Sonntag,
Donnerstag, Lücke im Bestand, Kongress, Treffpunkte, offline, Vorrat an der
Grenze), `DashboardScreen.test.tsx` (Rolle und Reihenfolge, Chips mit Titel und
Zahl, Sprung auf die Woche, Import-Knopf gegen eine gestellte Function,
Treffpunkt-Zeilen mit Freitext-Leiter und Namensvetter) und `reducer.test.ts`
(Sprung nur mit Recht, Rand des Bestands). **16 neue Einträge in der
Mutationsprobe**; im ersten Lauf war einer ungewacht: Der Test zur Startwoche
hatte nur eine vergangene Woche vor der Lücke — die zählt ohnehin nichts und
fällt heraus, egal wo die Karte beginnt. Schief geht der falsche Anfang erst
mit einem ganzen Jahr Bestand, wie die App ihn lädt: Dann belegen vier
vergangene Wochen die vier Zeilen, und die kommende fehlt. Mit diesem Bestand
ist der Test jetzt rot, wenn man die Regel bricht — 16 von 16. Am laufenden
Demo-Stand nachgesehen in Reinweiß, Graphit und Hoher Kontrast, auf Arabisch
(Pfeile und Chips in Leserichtung) und bei größter Schrift; der Screenshot im
Planer-Handbuch ist neu aufgenommen.

#### Durchsicht am selben Tag — zwölf Befunde, alle behoben

Eine Durchsicht des fertigen Stands (`/code-review max`) fand zwölf Punkte; der
Betreiber hat alle zur Behebung gegeben und für den ersten die gründlichere
Variante gewählt: **„Plan senden" überspringt Vergangenes.**

1. **Die Karte kündigte eine andere Zahl an, als der Knopf verschickte.** Sie
   ließ die Plätze vom Dienstag am Donnerstag weg, der Knopf in Planen zählte
   sie mit, und `send-plan` schickte ihnen eine Nachricht über eine
   Zusammenkunft, die gewesen ist. Jetzt lassen **alle drei** Vergangenes weg —
   `offeneMeldungen` im Client, `offeneDerWoche` in `_shared/zuteilungen.ts`
   für die Function (die Sammel-Schleife stand bis hierher unprüfbar im
   Handler). Der Client schickt seinen Kalendertag mit (`heute`): Der Server
   rechnet in UTC, und zwischen Mitternacht und 02:00 wären das in Mitteleuropa
   zwei Tage. Geglaubt wird der Tag nur, wenn er höchstens einen Tag neben der
   Serveruhr liegt (`heuteUtc`). Auch **Entzüge** für vergangene Plätze gehen
   nicht mehr hinaus — gefiltert im Client, der den alten Stand der Woche kennt
   (`entzogeneZusagen`). `daysUntil` aus `send-reminders` heißt jetzt
   `tageBisTermin` und steht in `_shared/planung.ts`.
2. **Eine Kongresswoche fiel samt ihren Treffpunkten aus der Karte.** Der
   Horizont begann bei der nächsten *Zusammenkunft*, und die überspringt Wochen,
   in denen alles entfällt — deren Treffpunkte aber nicht. Jetzt beginnt er bei
   der laufenden Kalenderwoche; Vergangenes darin fällt ohnehin einzeln heraus.
3. **Über Mitternacht blieb die Karte stehen.** Sie merkt sich ihre Rechnung,
   das Datum war keine Abhängigkeit. `useKalendertag` meldet den Tag neu — um
   Mitternacht und beim Zurückkehren aus dem Hintergrund, wo das Betriebssystem
   Zeitgeber anhält. Genutzt von Karte, Start-Bildschirm und „Plan senden".
4. **Nur ein ungesendeter Treffpunkt-Leiter öffnete die Wochenmitte.** Jetzt die
   Treffpunkte (`zielReiter`).
5. **„Alles zugeteilt" behauptete mehr, als geprüft war.** Darunter steht jetzt
   der Zeitraum der angesehenen Wochen — über `formatRange`, ohne neues Wort.
6. **Die Wochenspanne ignorierte die Sprachvariante**, die Planen zeigt. Die
   Regel aus `useProgWeek` ist jetzt `useProgWeeks` und gilt für beide.
7. **Die Eingaben der Karte waren ungeprüft** — Treffpunkte, Abwesenheiten,
   Tagebuch. Bildschirm-Tests und drei Einträge in der Mutationsprobe.
8. **`leitetTreffpunkt` war eine dritte Fassung** von `gehoertZu` +
   `fsLeiterZuteilung`. Entfernt; Start und Programm fragen dieselben Stellen.
9. **„nichtBesetzbar ist ein Teil von offen" stimmte nicht** — nach
   nachträglichen Abwesenheiten steht der Engpass auch ohne offenen Platz.
   Kommentar berichtigt, der Fall ist jetzt ein Test.
10. **Das Datumsformat des Import-Hooks entstand bei jedem Render neu.** Gemerkt;
    der Hook liefert auch das Ende des Vorrats, statt dass die Karte es zweimal
    rechnet.
11. **Die Konfliktprüfung lief je Zusammenkunft**; jetzt einmal je Woche, nach
    Zusammenkunft verteilt.
12. **Die Kodierung „Kalendertag als UTC-Mitternacht" stand in fünf
    Abschriften** — jetzt `kalendertagMs` in `meeting-dates.ts`, genutzt von
    `istVorbei`, `naechsteZusammenkunft`, `tageZwischen`, Countdown,
    Datumswähler, Treffpunkt-Aufgaben und der Karte.

> ✅ **Deploy erledigt (13. September 2026):** `send-plan` steht als Version 6
> seit 15:02 Uhr, `verify_jwt` weiter an. Rauchtest ohne Nebenwirkung
> bestanden: Die CORS-Vorabanfrage beantwortet der Handler selbst („ok"), ohne
> Kopfzeile und mit kaputtem Token weist die Plattform ab (401), mit dem
> öffentlichen Schlüssel antwortet der Handler `401 unauthorized` — das Modul
> samt der neuen Importe (`heuteUtc`, `offeneDerWoche`) kommt also hoch.
> `send-reminders` bleibt auf v32 vom 10.9.: nur umbenannt, verhält sich gleich.
> Gesendet wurde beim Prüfen nichts; ein echter Druck auf „Plan senden" steht
> noch aus.

### T96 · Warnen, wenn Plätze gar nicht besetzbar sind 🔧 ✅ erledigt
**Vorgabe des Betreibers am 23. August 2026**, an die Stelle der
Wochenübersicht aus T72 getreten und die bessere Frage: Nicht *wer* fehlt,
sondern *was daraus folgt*. Wörtlich: „wenn es 10 Personen gibt, die Mikrofon
machen können, 3 Mikrofonplätze besetzt werden müssen, aber von den 10 an einem
Tag 8 nicht da sind — dann bleibt 1 Platz frei, weil gar nicht genügend Leute
da sind."

Ohne diesen Hinweis lässt die Auto-Zuteilung die Plätze **kommentarlos** offen,
und warum, sieht man ihr nicht an. Der Planer sucht den Fehler bei sich.

> **Erledigt.** `src/data/bedarf.ts` zählt je Bereich die Plätze der
> Zusammenkunft (über **alle vier Platzsorten** — in `alle-plaetze.test.ts`
> eingetragen) gegen die Qualifizierten, die an **diesem Tag** da sind. Das
> Banner „NICHT BESETZBAR" steht im Planen zwischen den Konflikten und den
> offenen Zuteilungen: Es erklärt einen Teil von deren Zahl, deshalb darüber.
>
> **Die Zahl ist eine Untergrenze, keine Vorhersage.** Wer für zwei Bereiche
> taugt, zählt in beiden mit, obwohl er nur eine Aufgabe übernimmt — der
> Engpass kann größer ausfallen als gemeldet, nie kleiner. Das ist die richtige
> Richtung: Eine Warnung, die auch nur manchmal grundlos erscheint, wird
> weggeklickt und dann auch dann übersehen, wenn sie stimmt. Gezählt werden
> **alle** Plätze, nicht nur die offenen — sonst verschwände die Warnung,
> sobald der Planer die zwei Verfügbaren einträgt, und der dritte Platz stünde
> unerklärt da.
>
> **Beim Übersetzen aufgefallen:** Die erste Fassung war ein Satz („{b} Plätze,
> {v} verfügbar"). „1 Plätze" ist schon im Deutschen falsch, und
> Russisch/Polnisch/Kroatisch haben **drei** Pluralformen — in mindestens einem
> Fall wäre jede der 34 Übersetzungen falsch gewesen, ohne dass es je jemand
> meldet. Jetzt steht Beschriftung neben Zahl („nötig 3 · verfügbar 2 ·
> abwesend 8 von 10"); die Form hat das Problem nicht.

### T97 · Sicherheitsdurchsicht des ganzen Bestands 🏗 ✅ erledigt
**Vorgabe des Betreibers am 24. August 2026:** Durchsicht nicht nur der
Änderungen, sondern des **ganzen Repos** — und anschließend alles beheben, auch
das, was kein Sicherheitsrisiko ist.

Vier Befunde haben die Gegenprüfung überstanden (**S10–S13** in
[befunde.md](befunde.md)), dazu vier kleinere Härtungen und ein
Korrektheitsmangel, der beinahe zwei geschlossene Löcher wieder aufgemacht
hätte.

> **Erledigt.** Der Reihe nach:
>
> **S10 — `substitute` glaubte dem Rumpf.** `congregationId` kam aus dem JSON
> des Aufrufers und ging ungekodiert in jeden REST-Pfad. Ein angehängtes `#`
> schnitt beim URL-Parser alles Folgende ab: Das PATCH verlor Woche und
> Vergleiche-und-Tausche und überschrieb **jede** Wochenzeile der Versammlung,
> die DELETEs verloren ihren `task_key` und räumten alle Bestätigungen und
> Mitteilungen ab — mit Service-Role, also an RLS vorbei, ausgelöst von einem
> einfachen Mitglied mit einer einzigen Anfrage. Die Versammlung kommt jetzt aus
> der **eigenen Mitgliedszeile**; `wert()` kodiert zusätzlich jeden Pfadwert.
>
> **S11 — fremde Abwesenheiten.** Der Zweig „die Zeile gehört mir"
> (`user_id = auth.uid()`) sagte nichts über `person_id`. `migration-023`
> bindet ihn an die eigene Person und lässt ihn nur noch für Konten ohne
> verknüpfte Person offen — genau den Fall, für den es ihn gibt. Das `using`
> bleibt breiter als das `with check`, damit Altbestand löschbar bleibt.
>
> **S12 — `import-week` als Bote.** Das Feld `url` wurde geholt, wie es kam.
> **Kein Aufrufer hat es je geschickt** — es ist entfernt, und `fetchText`
> lässt als einzige Engstelle nur `https://www.jw.org` durch. Die Prüfung sitzt
> dort und nicht beim Auswerten des Rumpfes, weil `localizedUrl` eine Adresse
> aus fremdem Markup liest.
>
> **S13 — Einspringen ohne Gesuch.** Der Zwilling zu T81/S7, damals mit einem
> Satz abgetan („der take-Pfad prüft sauber auf Qualifikation"). Das beantwortet
> aber, WER eingetragen werden darf, nicht OB der Platz frei wird. Jetzt verlangt
> `take` dieselbe Absage, aus der `seek` seine Berechtigung zieht.
>
> **Was `verify_jwt = true` wirklich zusagt.** Nämlich: dass ein Token
> mitkommt, das mit dem Projekt-Geheimnis signiert ist. Das ist auch der
> anon-Key, der per Design im Bundle steht — ein Nutzer-Login ist es **nicht**.
> Der Kommentar in `config.toml` behauptete das Gegenteil und war damit die
> Wurzel von S12. Korrigiert, samt der Regel: Wer wissen muss, wer da ruft,
> fragt `/auth/v1/user` (`send-invite`, `substitute`).
>
> **`schema.sql` war unausführbar.** Beim Einarbeiten von `migration-022` hatte
> ein Suchen-und-Ersetzen `$'` in der Regex `'^\d+$'` als Ersetzungsmuster
> gelesen: `$$` fiel auf `$` zusammen (Syntaxfehler ab Zeile 295, also **vor**
> jedem `enable row level security`), und der Dateirest wurde sechsmal
> eingespleißt — 570 → 2110 Zeilen. Von sechs Fassungen jeder Richtlinie gewinnt
> beim Ausführen die **letzte**, und das waren die schwachen von vor
> `migration-022`. Kein Sicherheitsbefund (die Datei lief gar nicht, die
> laufende Instanz hängt an der Migrationskette), aber jede Neuinstallation wäre
> gescheitert, und die naheliegende Reparatur `$` → `$$` hätte S2 und S3
> stillschweigend wieder aufgemacht. Neu erzeugt aus der letzten heilen Fassung
> plus 022 und 023; ein Abgleich meldet **null Abweichung** gegen die Kette.
>
> **Warum `schema.test.ts` grün blieb** — und was sie jetzt prüft: Sie suchte
> nur **Namen** (`create function public.task_gehoert_mir` stand ja da). Neu
> sind vier Proben: vollständige Dollar-Rümpfe, jede Richtlinie genau einmal,
> und jeder Rumpf so wie in der jüngsten Migration — dazu drei Fälle, die die
> Rechteprüfungen einzeln festnageln, für den Fall, dass eine Regel aus Schema
> **und** Migration zugleich verschwindet.
>
> **Kleineres:** Fehlertexte (roher PostgREST-Rumpf) gehen in die Logs statt zum
> Aufrufer; die `mailto:`-Adresse wird kodiert (`?bcc=…` hängte sonst eine
> stille Kopie an); der Mitteilungs-Klick im Service Worker wird gegen den
> Geltungsbereich geprüft; der README-Hinweis `migration-00*.sql` übersprang
> stillschweigend alles ab der zehnten.
>
> **Tests:** +51 Fälle (2769 → 2820) und elf neue Einträge in der
> Mutationsprobe (67 → 78), alle als *bewacht* nachgewiesen. Die Attrappe in
> `substitute.test.ts` wertet jetzt **Filter aus**, statt jede Tabelle pauschal
> auszugeben — vorher sah „Filter weg" genauso aus wie „Filter da", und das ist
> genau der Unterschied, um den es bei S10 ging.
>
> **Nach dem Ausrollen (24.8.).** Zwei Nachzüge, die erst gehen, wenn die neue
> Fassung läuft:
>
> `congregationId` ist aus `substituteSeek`/`substituteTake` verschwunden. Das
> Feld war der Angriffsweg aus S10, und ein Feld, das niemand mehr auswertet,
> ist genau die offene Fläche, die bei `import-week` zu S12 geführt hat. Die
> Function duldet es weiter, weil eine installierte PWA eine ältere Fassung im
> Cache haben kann; der Client schickt es nicht mehr, und ein Test in
> `data-save.test.ts` hält den Rumpf auf genau `{ action, taskKey }` fest.
>
> `scripts/mitgliedsrechte-probe.mjs` misst jetzt zehn Fälle statt sechs. Neu:
> Abwesenheit auf eine fremde Person (S11) mit der Gegenprobe „eigene
> Abwesenheit geht weiter", fremden Platz übernehmen ohne Absage (S13), und
> Ersatzsuche mit einer per `#` gefälschten Versammlungskennung (S10). Die
> beiden letzten rufen die Edge Function mit dem **Nutzer-Token** auf — sie
> arbeitet intern mit Service-Role, ihre Grenze hängt also allein daran, wen
> dieses Token ausweist. Fall 9 sagt ausdrücklich „nicht gemessen", wenn das
> Probe-Mitglied für den Dienst gar nicht qualifiziert ist: Dann antwortet die
> Function schon vorher mit `not-qualified`, und das sähe wie ein Erfolg aus,
> ohne dass die Prüfung, um die es geht, je erreicht wurde.

---

## Aufgenommen am 28. August 2026 — Dokumentation (T98)

### T98 · Die Dokumentation auf den Stand des Codes bringen 🔧 ✅ erledigt (17. September 2026)
**Vorgabe des Betreibers am 28. August 2026.** Seit dem letzten Stand der
Handbücher (25.8., `84dbe05`) sind neun Commits gelaufen, drei davon am
Sprachverhalten der ganzen App. Die Handbücher beschreiben also eine App, die
es so nicht mehr gibt — und das fällt hier später auf als überall sonst, weil
kein Test eine Doku liest.

**Was gemessen veraltet ist:**

- **Die Zahl stimmt nicht.** `README.md:389` sagt „~30 Sprachen"; `APP_LANGS`
  zählt **34**. Dieselbe Zahl steht in acht Dateien unter `docs/analyse/` in
  drei verschiedenen Fassungen (30, 33, 34) — 33 meint dort meist „die
  Fremdsprachen ohne Deutsch" und ist richtig, 30 ist überall falsch.
- **Sechs Pfadangaben zeigen ins Leere.** `src/i18n/translate.ts`,
  `translate-data.ts` und `bible-books.ts` liegen seit `4326b45` unter
  `supabase/functions/_shared/i18n/`. Dabei zu unterscheiden: Ein **Befund**
  beschreibt den Stand seines Tages und behält seinen Pfad (T1 nennt
  `translate.ts:165` — dort stand der Absturz); eine **Wegweisung** wie die
  Tabelle in `befunde.md:1079` gehört richtiggestellt.
- **Die Handbücher kennen drei Neuerungen nicht:** die Herkunft eines Redners
  als eigenes Feld (`4f1c554`), die Art eines Abschnitts (`266acbb`) und das
  ganze Sprachverhalten — Rechts-nach-links, der übersetzte Rumpf der
  Push-Erinnerung, die Einladungs-Mail in der Sprache der Versammlung. In
  `verkuendiger.md` steht dazu bisher **ein Satz**.
- **Die 16 Aufnahmen sind vom 23. August** (`1d5c185`) und damit älter als die
  Bildschirme, die sie zeigen: `266acbb` und `4f1c554` haben `MeetingSection`,
  `AssignSheet` und `ProgrammScreen` angefasst — betroffen sind also
  `planer-planen-woche`, `programm-woche` und `programm-wochenende`. [`capture-screenshots.sh`](../user-guide/capture-screenshots.sh) erzeugt sie
  neu (Chrome-Headless über den Debug-Hash, danach `trim.mjs`).

**Prüfen:** Ein Leser, der nur die Handbücher kennt, muss die App bedienen
können, ohne auf etwas zu stoßen, das anders heißt oder anders aussieht.
Konkret nachziehbar: kein Vorkommen von „~30 Sprachen" mehr; `grep` nach den
drei alten `src/i18n/`-Pfaden findet nur noch Befundtexte; jede Aufnahme jünger
als der letzte Commit, der ihren Bildschirm anfasst.

**Nicht Teil der Aufgabe:** `docs/analyse/` rückwirkend umschreiben. Die
Analysen sind datierte Protokolle; was dort steht, galt an seinem Tag. Zu
ändern sind nur Angaben, die als Wegweiser gemeint sind.

> **Umgesetzt am 17. September 2026**, im selben Zug wie T104 — die
> Aufräumung hat die Handbücher ohnehin an mehreren Stellen berührt.
>
> - **Die Zahl steht jetzt richtig:** „34 Sprachen" im README (Deutsch plus 33
>   Übersetzungen), und die Kommentare, die von „~30" sprachen, meinen die 30
>   Sprachen ohne eigene Datumsregel — das ist die Zahl, die dort hingehört.
> - **Die Wegweiser zeigen wieder irgendwohin:** Der Datei-Schnellindex in
>   `befunde.md` nennt `testdaten.ts` statt `demo.ts`, die i18n-Dateien unter
>   `supabase/functions/_shared/i18n/` und statt einer Migration die Richtlinie
>   im Schema. Er trägt jetzt selbst den Hinweis, dass er ein Wegweiser ist und
>   kein Protokoll — damit die Unterscheidung nicht wieder verlorengeht.
> - **Ein echter Fehler im Handbuch:** `planer.md` beschrieb den Schalter „Bei
>   Zuteilung · Sofort" in den Erinnerungen. Den gibt es seit T99 nicht mehr;
>   an seiner Stelle steht „Plan senden". Wer danach suchte, fand nichts.
> - **Das Sprachverhalten steht beschrieben**, in beiden Handbüchern und an der
>   Stelle, an der man es sucht: Push in der Sprache des **Geräts** (zwei
>   Geräte, zwei Sprachen), Glocken-Zeilen in der gerade eingestellten,
>   Rechts-nach-links für ar/he/fa/ur, und die Einladungs-Mail als einzige
>   Ausnahme in der Sprache der Versammlung — ihr Empfänger hat noch kein
>   Konto und damit keine eigene.
> - **Die Herkunft eines Redners** war schon beschrieben („Name und Versammlung
>   in die Freitext-Felder"); die Art eines Abschnitts (`Section.kind`) ist
>   nichts, was ein Leser je zu sehen bekommt.
> - **Alle 17 Aufnahmen sind neu** (`capture-screenshots.sh` gegen den
>   Dev-Server). Sieben haben sich geändert — die übrigen zeigen Bildschirme,
>   an denen sich nichts bewegt hat.
> - **Die Migrationsverweise sind weg**, alle 53 außerhalb von `docs/analyse/`.
>   Sie zeigten nach T104 auf gelöschte Dateien; an ihrer Stelle steht jetzt
>   die Sache selbst (`assignment_log`, `task_gehoert_mir`, `weeks.start`).

---

## Aufgenommen am 17. September 2026 — Altlasten (T104)

### T104 · Es darf nichts mit „legacy" geben 🏗 ✅ erledigt
**Vorgabe des Betreibers am 17. September 2026:** *„die software, die wir hier
entwickeln, ist brand neu und noch nicht mal ausgerollt. es darf nichts mit
legacy geben! wir räumen sowas auf und machen es richtig. ich kann alle daten
löschen, wenn nötig — es sind nur testdaten."*

Der Bestand war größer als erwartet: **zehn Lade-Migrationen**, die bei jedem
Anmelden liefen, dazu die Mechanik, die ihr Ergebnis in die Datenbank
zurückschrieb — mitten in die Arbeit des Planers hinein.

**Was weggefallen ist**

| Weg | Was es tat |
| --- | --- |
| `migrateItemIds` | trug Programmpunkten ihre Kennung nach |
| `umstellungSchreiben` + `renameConfirmationKeys` + `swapConfirmationKeys` | schrieben das Ergebnis zurück |
| `migrateAssignmentNames` + `mapMeetingNames` + `shortDisplayName` | hob „V. Nachname" auf den vollen Namen |
| `migrateServicePrivs` + `Service.legacyPriv` + Spalte `services.priv` | alte gemeinsame Dienst-Bereiche |
| `migrateFsTaskKeys`, `migrateFsWochenKeys`, `fsMigrateInstIds`, `stabileKennung` | Treffpunkt-Schlüssel ohne Ordnungszahl |
| `normalizeWeekHelpers` + `HelperEntry` als String | Hilfsdienste als reine Namen |
| `normalizePriv`: `lesen`, `vorsitz` | zusammengefasste Bereiche von früher |
| `partTaskKey`, `slotTaskKey`, `shiftPartConfirmations`, `swapPartConfirmations`, `partSwapKeyPairs` | der positionsbasierte Aufgaben-Schlüssel und alles, was ihn verschieben musste |
| `itemMinutes`-Rückfall auf die Meta-Zeile | Minuten aus Anzeigetext zurückrechnen |
| `herkunftVon`-Rückfall auf den Rollentext | Heimatversammlung im Feld `rolle` |
| `LEGACY_THEME`, `gruppenPositionenNachtragen`, `ohneFremdePid` | einmalige Umstellungen |
| `rolleNennt`, `eigeneRolle` und der `„mit …“`-Zweig in `zuteilungsLabel` | der Gesprächspartner als Beschriftung **in** der Rolle des Schülers |
| 25 Dateien `supabase/migration-0*.sql` | die Migrationskette |

**Wodurch es ersetzt wurde — der Kern der Sache:** `PartItem.iid` ist
**Pflichtfeld**. Die Kennung entsteht dort, wo der Punkt entsteht: beim Import
(`parse.ts`, über `neueItemId` in `_shared/zuteilungen.ts`) und beim Einfügen
von Hand (`meeting-edit.ts`). Der Compiler hält das durch — eine Stelle, die
einen Punkt ohne Kennung baut, übersetzt nicht. Damit hat der Aufgaben-Schlüssel
**eine** Form statt zweier, und Einfügen, Löschen und Verschieben lassen die
Bestätigungen in Ruhe: Was bleibt, ist `itemZusagenKeys` — die Zusagen eines
gelöschten Punkts verfallen, sonst nichts.

**Geblieben, aber umbenannt:** `migrateAssignmentPids` → `pidsNachtragen`,
`fsMigrateLeaderPids` → `fsLeiterBinden`. Beide sind **keine** Migrationen,
sondern eine laufende Regel: Wird eine Person gelöscht, nimmt `dropPersonPid`
ihre Id aus den Wochen und lässt den Namen stehen; legt der Planer sie neu an,
finden die beiden sie wieder. Ohne sie bliebe ein Name ohne Person, und die
Zuteilung zählte in keiner Auslastung, keinem Konflikt und keiner Aufgabenliste
mehr.

**Nebenbei gefallen:** Der Gesprächspartner stand einmal als Text in der Rolle
des Schülers („mit A. Hoffmann“). Er hat längst einen eigenen Platz
(`schulungPartner`); geblieben war nur die Mechanik, die seinen Namen aus dem
Rollentext wieder herausklaubte — `rolleNennt` samt Wortgrenzen-Prüfung, weil
„Anna“ auch in „Annalena“ steckt. Damit fällt zugleich der Grund weg, der in
[[strukturumbauten-offen]] gegen eine geschlossene `RolleKey`-Union sprach.

**Der Ladevorgang liest jetzt nur noch.** `loadCongregationData` schrieb bis
hierher beim Laden zurück; das ist weg. Was bleibt, geschieht rein im Speicher.

**Die Datenbank hat eine einzige Quelle:** `supabase/schema.sql`. Die 25
Migrationen versicherten jede für sich „Neuinstallationen brauchen diese Datei
nicht — schema.sql enthält alles"; niemand hielt das nach, und dreimal stimmte
es nicht (fs_rules, fs_weeks, reminder_log). Zwei Quellen für dieselbe Sache
laufen auseinander. `schema.test.ts` vergleicht deshalb nicht mehr zwei Seiten,
sondern prüft die eine: RLS auf jeder Tabelle, vollständige Dollar-Rümpfe, jede
Richtlinie und jede Funktion genau einmal, die drei Rechteprüfungen aus T89/T97
im Wortlaut — und zwei neue Proben, dass der Altbestand wirklich weg ist.

**Testdaten mit aufgeräumt:** Die Kurzform-Namen („A. Hoffmann", „R. Simon")
waren die Schreibweise von früher; sie stehen jetzt voll da. Der
`vorsitz`-Bereichsschlüssel in den Demo-Wochen ist `vorsitzMid`/`vorsitzWe`.
Und die Kennungen der Testdaten werden **durchgezählt statt gewürfelt** — zwei
Aufrufe von `buildDemoWeeks()` ergeben dieselben Wochen, sonst misst ein Test,
der sie vergleicht, den Zufall.

**Nachgereicht am selben Tag — der Dienst-Schlüssel `ord`.** Er hieß so „aus
Rückwärtskompatibilität zur helpers-Struktur der Wochen", während der Dienst
„Eingangsordner" heißt. Jetzt `eingang` — in `STANDARD_DIENSTE`, den Testdaten,
den Anlege-Skripten, `DUTY_KEY` des NWS-Imports und im Personen-Generator
(`nws-export/build-personen-sql.mjs`, samt seiner Vergleichsgrundlage, damit
`--pruefen` weiter etwas aussagt).

**Dabei aufgefallen:** `versammlung-zuruecksetzen.mjs` leerte `assignment_log`
nicht. Die Tabelle kam mit T99 dazu und hätte sich in die handgepflegte Liste
`LEEREN` selbst eintragen müssen — das Versand-Tagebuch überlebte damit jedes
Zurücksetzen, mit Schlüsseln auf Wochen, die es nicht mehr gab. Behoben, und
gegen die nächste Tabelle abgesichert: `versammlung-zuruecksetzen.test.ts` liest
`schema.sql` und verlangt, dass **jede** Tabelle mit `congregation_id` entweder
geleert wird oder mit Begründung in der neuen Liste `BEHALTEN` steht.

**Stand danach:** 5166 Tests grün, `tsc -b` sauber, Lint ohne Meldung, und die
Sperrklinke aus T42 fiel von 727 auf 658 Meldungen.

**Was der Betreiber noch tun muss** (die App ist noch nicht ausgerollt, deshalb
ist das der einfache Weg):

1. Datenbank neu aufsetzen: `supabase/schema.sql` im SQL-Editor ausführen.
2. Alle fünf Edge Functions neu deployen — `parse.ts` vergibt jetzt die
   Kennungen, `_shared/zuteilungen.ts` kennt nur noch eine Schlüsselform.
3. Stammdaten und Wochen nach dem Runbook neu einspielen.

---

## Aufgenommen am 29. August 2026 — Mitteilungen (T99)

### T99 · Der Mitteilungs-Mechanismus als Ganzes 🏗 ✅ erledigt
**Vorgabe des Betreibers am 29. August 2026**, nach einer Durchsicht des
Bestands: „wer kriegt wieviele und welche Mitteilungen, macht das alles Sinn,
bringt mir das was oder stört es nur." Und danach: ein durchdachter Ablauf,
„das ist ein wichtiger Bestandteil der App".

**Was die Durchsicht ergab.** Die Mitteilungen waren falsch adressiert —
benachrichtigt wurde, wer handelt, nicht, wen es angeht.

- **Wer eingeteilt wurde, erfuhr es nicht.** „Zuteilung gesendet" ging an die
  **Planer**; für die eingeteilte Person passierte bis zur zeitlichen
  Erinnerung nichts, also bis `first` Tage vor der Zusammenkunft. Wer drei
  Wochen im Voraus plant, dessen Leute wussten zwei Wochen lang nichts. (In
  T74 beim Bauen gemessen und ausdrücklich vertagt.)
- **Wer eine bestätigte Zusage wieder verlor, erfuhr es auch nicht.** Das
  Umteilen verwarf die Bestätigung still (`dropConfirmations`); es gab keinen
  Erzeuger für „deine Aufgabe ist weg". Wer zugesagt hatte, bereitete weiter
  vor.
- **Der Planer bekam zu viel.** Gemessen an der Demo-Woche hat eine Woche
  **35 Plätze** (22 unter der Woche, 13 am Wochenende, alle vier Platzsorten).
  Von Hand geteilt hieß das 35 Glocken-Zeilen je Planer — für Klicks, die er
  selbst getan und als Toast quittiert bekommen hatte. Dieselbe Woche per
  Auto-Zuteilung: **eine** Zeile. Das Ladefenster von 50 war damit nach
  anderthalb Wochen voll und verdrängte alles andere.
- **Drei Dinge funktionierten schlicht nicht:** Der Bestätigen-Knopf in der
  Glocke erschien im Betrieb nie (`send-reminders` schrieb kein `task_key`;
  nur der Demo-Bestand stellte den Zustand her). Die Planer-Meldung „nicht
  erreichbar" ging **nur** als Push hinaus — ein Planer ohne Abo bekam sie nie,
  wurde aber im `reminder_log` als benachrichtigt verbucht. Und zwei Titel
  („Neue Zuteilung", „Plan veröffentlicht") standen in 34 Sprachfassungen ohne
  jeden Erzeuger.
- **Der Takt war laut:** Voreinstellung `repeat: true` — sieben Push-Nachrichten
  an sieben Tagen in Folge für dieselbe Aufgabe, davon fünf ohne neuen Inhalt
  (die Glocke bekommt nur an `first` und `last` eine Zeile).

**Der Grundsatz, nach dem umgebaut wurde:** Eine Mitteilung ist eine Bitte um
Handlung oder die Nachricht, dass eine Zusage nicht mehr gilt. Adressiert wird,
wen es angeht — nie, wer es ausgelöst hat. Gebündelt wird nach Person, nicht
nach Ereignis. Und den Zeitpunkt bestimmt der Planer, nicht der Klick: Planen
ist eine Sitzung, kein Einzelakt.

**Umgesetzt:**

1. **„Plan senden"** (`PlanSendenPanel` → neue Edge Function `send-plan`). Der
   Planer arbeitet die Woche fertig und gibt sie frei; jede eingeteilte Person
   bekommt **eine** Nachricht mit allen ihren Aufgaben dieser Woche, als Glocke
   und als Push. Der Knopf gilt für die ganze Woche, beide Zusammenkünfte und
   die Treffpunkte, und steht deshalb in beiden Ansichten.
2. **Versand-Tagebuch** `assignment_log`
   (`migration-024`) —
   dasselbe Muster wie `reminder_log`. Gesendet wird nur, was noch nicht
   gesendet war; ein zweiter Druck nach einer Nachbesserung erreicht nur die
   neue Person. Der Schlüssel führt **Platz und Name**, weil ein Platz die
   Person wechseln kann.
3. **Der Planer sieht, wer wann informiert wurde** — das Panel nennt die Zahl,
   bei wenigen auch die Namen, dazu den Zeitpunkt des letzten Versands. Wer
   kein App-Konto hat, bleibt nach dem Senden sichtbar stehen: Ihn muss der
   Planer persönlich ansprechen, und ein Toast wäre dafür zu flüchtig.
4. **Entzogene Zusagen gehen sofort hinaus** (`send-plan`, Aktion 'entzug').
   Erkannt wird das an **einer** Stelle in `persist.ts` über den
   Vorher/Nachher-Vergleich der Woche — nicht als Aufzählung der auslösenden
   Aktionen, denn wer eine vergisst, merkt es nie.
5. **Das Planer-Protokoll ist entfallen:** „Zuteilung gesendet" und
   „Zuteilungen gesendet" gibt es nicht mehr, und mit ihnen den Schalter
   `reminders.onAssign`, der nichts anderes steuerte. Was der Planer über den
   Stand seiner Woche wissen muss, steht im Planen-Screen.
6. **Vier Reparaturen am Bestand:** `task_key` in der Erinnerung (der
   Bestätigen-Knopf funktioniert jetzt); „nicht erreichbar" auch als
   Glocken-Zeile; die Glocke lädt beim Öffnen still nach (bis dahin kam sie nur
   beim App-Start aus der Datenbank — eine dauerhaft offene PWA sah nie etwas
   Neues); und `repeat` steht voreingestellt auf **aus**.

**Geteilt statt abgeschrieben:** Die Aufzählung der Plätze wohnt jetzt in
`supabase/functions/_shared/zuteilungen.ts` — dieselbe Datei für
`send-reminders` und `send-plan`. Zwei Fassungen einer solchen Aufzählung waren
hier schon einmal die Ursache eines Fehlers (B8/T40).

**Was das mengenmäßig heißt:**

| | vorher | nachher |
| --- | --- | --- |
| Planer, vier Wochen von Hand geplant | ~140 Glocken-Zeilen | 2–5 (nur Absagen) |
| Verkündiger, 2 Aufgaben im Monat | 0 bei der Zuteilung, dann 4 Glocken + bis zu 14 Push | 1–2 „Neue Zuteilung" + 0–2 Erinnerungen |

**Beim Bauen gefunden — zwei Dinge, die niemand gesucht hatte:**

- In `send-plan` war der Trenner des Tagebuch-Schlüssels zwischenzeitlich kein
  Leerzeichen, sondern ein Steuerzeichen. **Alle Tests der Function blieben
  grün** — sie verglich ja mit sich selbst; nur der Client hätte nicht dazu
  gepasst. Daraus ist die Gleichlauf-Probe in `edge-parity.test.ts` geworden,
  die beide Seiten an denselben Eingaben misst, und die geteilte Funktion
  `tagebuchSchluessel`.
- Die neue Kontrast-Paarung `mut/tGld` deckte einen **Bestandsmangel** auf: In
  der Palette „grau" stand der gedämpfte Hinweistext auf goldenen Panels bei
  3.86:1. Das betraf nicht das neue Panel, sondern jedes `panel-hint` auf Gold
  — Treffpunkte, Aufgaben, Zeitleiste. `--mut` ist dort jetzt dunkler.

**Prüfen:** Eine Woche von Hand zuteilen — in der Glocke des Planers steht
nichts. „Plan senden" drücken — jede eingeteilte Person mit Konto hat genau
eine Mitteilung, der Zähler steht auf null, die Antwort nennt die ohne Konto.
Erneut drücken — es geht nichts hinaus. Einen **bestätigten** Platz umteilen —
der bisherige Inhaber bekommt sofort „Zuteilung zurückgezogen".

**Absichtlich nicht umgesetzt: „Zusammenkunft fällt aus" als eigene Nachricht.**
Der Betreiber am 29.8.: „das kommt eigentlich nie vor. man weiß zur planzeit
schon, ob eine zusammenkunft an einem anderen tag als gewöhnlich ist. dieser
punkt sollte nur umgesetzt werden, wenn es kaum aufwand darstellt." Ehrlich
gerechnet wäre es kein kleiner: ein neuer Titel in 34 Sprachfassungen, ein
neuer Auslöser, eine eigene Empfängerregel. Und die eigentliche Abhilfe ist
geschenkt — steht die Verlegung zur Planzeit fest, trägt die gesendete
Zuteilung von vornherein den richtigen Tag (`terminText` liest `week.dev`).
Wer nach dem Senden verlegt, ändert damit bestätigte Zusagen und löst Punkt 4
aus.

**Tests:** `src/data/plan-versand.test.ts` (21), `supabase/functions/_test/send-plan.test.ts` (19),
`src/planen/PlanSendenPanel.test.tsx` (13), dazu die Gleichlauf-Proben in
`edge-parity.test.ts` und sieben neue Einträge im Mutationskatalog — alle
bewacht.

**Vom Betreiber ausgeführt (29. August 2026):**
`migration-024`
eingespielt, `send-plan` deployt, `send-reminders` neu deployt. Damit ist
scharf, was hier steht — offen bleibt nur die Probe im Betrieb: eine Woche
freigeben und nachsehen, ob die Nachricht ankommt.

---

## Aufgenommen am 30. August 2026 — Durchsicht der Mitteilungen (T100/T101)

### T100 · Durchsicht von T99 — was daran falsch war 🏗 ✅ erledigt

Der Mitteilungs-Mechanismus wurde am 30. August im Ganzen gegengelesen. Der
Befund verteilte sich auf einen einzigen Entwurfsfehler und seine Folgen.

**Die Wurzel.** „Wem wurde etwas genommen?" wurde aus dem reinen Vorher/Nachher-
Vergleich der Wochen erschlossen. Diese Schicht sieht aber **jede**
Zustandsänderung, nicht nur das Umteilen — und drei ganz alltägliche Vorgänge
schreiben Namen in Wochen, ohne dass jemandem etwas genommen wird:

| Vorgang | was hinausging | warum |
| --- | --- | --- |
| eine Schreibweise berichtigen | „Zuteilung zurückgezogen" an genau die Person, deren Namen man gerade berichtigte — **je Tastenanschlag** | am Namen verglichen; die Datenbank führte wegen der Bündelung noch den alten, also kam die Nachricht wirklich an |
| Zusätzliche Klasse abschalten | ein Entzug je bestätigtem Platz der Klasse, in **allen** geladenen Wochen | ohne die Marke `auxRatgeber` zählt die Aufzählung den Raum nicht mehr auf — der Reducer speichert die Wochen dabei nicht einmal |
| eine Zusammenkunft ausfallen lassen | ein Entzug je bestätigtem Platz — im Regelfall die **Kongress-Woche**, wo alle ausfallen | ausgefallene Zusammenkünfte tragen keine Aufgaben (T30); der Unterschied las sich wie „alle Plätze geleert" |

Und derselbe Namensvergleich versagte in die andere Richtung: Zwischen zwei
Gleichnamigen umzuteilen meldete **gar nichts** — der, der zugesagt und
vorbereitet hatte, erfuhr es nie.

**Behoben** in `entzogeneZusagen` durch zwei Regeln statt einer Aufzählung
auslösender Aktionen (die wäre die zweite Buchführung gewesen, gegen die T99
selbst argumentiert):

1. **Wer dieselbe Person ist, entscheidet die Person-Id** — der Name nur, wo
   keine Id dasteht. Dieselbe Rangfolge wie `deriveMyTasks`. Die Id geht auch an
   `send-plan` mit, sonst stellte die Function nach dem Namen zu.
2. **Den Platz muss es im neuen Stand noch geben.** Fällt die Zusammenkunft aus
   oder ist die Klasse abgeschaltet, ist der Platz nicht leer, sondern
   *abwesend*. Ein einzeln gelöschter Punkt bleibt ein Entzug.

**Warum es niemand gemerkt hat.** Die reine Rechenfunktion hatte 23 Tests, der
**Auslöser** keinen: `persist.test.ts` bekam für T99 zwei leere Felder
(`confirmations: {}`), und ohne Bestätigungen kann nichts entzogen werden. Jetzt
prüfen sechs Fälle den Auslöser selbst, jeder mit seiner Gegenprobe.

**Weiteres aus derselben Durchsicht:**

- **Die Sperrklinke lief nicht.** `mutationsprobe.mjs` brach beim ersten Eintrag
  ab (seine Stelle war beim NUL-Byte-Umbau verschoben worden) — und damit liefen
  **alle** Regeln nicht mehr. Dahinter lag ein zweiter verschütteter Eintrag.
  Nachgezogen, dazu fünf neue Regeln für die Entzugs-Logik.
- **Das Tagebuch konnte sich selbst blockieren.** Ein INSERT ist ganz oder gar
  nicht: War `assignment_log` einmal nicht lesbar (der Fang liefert dann eine
  leere Liste), enthielt der Stapel vorhandene Zeilen, **keine** wurde
  geschrieben — und von da an schickte jeder Druck allen alles erneut, für
  immer. Jetzt `resolution=ignore-duplicates`.
- **`send-plan` fehlte in `config.toml`.** Fünf Functions auf der Platte, vier
  eingetragen — die Datei gibt es genau dafür.
- **Das Nachladen trug den Planer aus seiner Woche.** Sowohl nach „Plan senden"
  als auch beim bloßen Öffnen der Glocke sprang die App auf die laufende Woche
  zurück. `hydrate` hält eine selbst gewählte Woche jetzt fest — wiedergefunden
  über ihre Kennung, nicht über die Ordnungszahl.
- **Der Knopf lief am Offline-Stand vorbei** (`staleAt`): Er ruft die Function
  unmittelbar, nicht über den Reducer, und hätte eine Woche freigegeben, die der
  Planer so gar nicht vor sich hatte.
- **Die Namen ohne Konto blieben beim Blättern stehen** — unter einer Woche, in
  der die Genannten nichts haben. Sie hängen jetzt an der Wochenkennung.
- **Der Treffpunkt-Entzug nannte keinen Tag** („10:00 · Bahnhof"), obwohl jede
  andere Nachricht über denselben Platz das Datum trägt.
- **Ein fehlgeschlagener Versand meldete „Änderung konnte nicht gespeichert
  werden"** — gespeichert war längst, nur die Nachricht ging nicht hinaus.
- **Das Tagebuch wurde beim Start unbegrenzt geladen**, als einzige Abfrage ohne
  Grenze, und wächst ohne Aufräumen. Jetzt jüngste zuerst und gedeckelt.
- Kleinkram: verwaister Doku-Block für das entfernte `onAssign`, fehlende Zeile
  im Screenshot-Verzeichnis, und vier Mitteilungs-Titel, die zwar nicht mehr
  entstehen, aber noch 30 Tage in den Glocken stehen und sonst unübersetzt
  blieben.

### T101 · Die Ordnungszahl als Anker — zweimal beseitigt 🏗 ✅ erledigt

Zwei Punkte, die bei der Durchsicht als „zu groß für einen Review-Fix" beiseite
gelegt und danach ausdrücklich nachgeholt wurden.

**1. Der Montag einer Treffpunkt-Woche kommt aus der Woche, nicht aus ihrer
Position.** Der Client rechnete ihn als `fsBase + wi·7`. Seit T66 stehen die
Wochen aber nach Datum nebeneinander, ohne Platzhalter — „eine fehlende Woche
ist eine fehlende Woche und verschiebt nichts". Fehlt eine Zeile, liegt von dort
an jede Woche sieben Tage daneben, und zwar dreifach:

| was daran hängt | was schiefging |
| --- | --- |
| Aufgaben-Schlüssel `fs\|<montag>\|<id>` | Die Edge Functions nehmen den Montag aus der **Datenbankzeile**. Client und Server redeten über verschiedene Wochen: Der Knopf zeigte „1 noch nicht gesendet", der Druck meldete „0 gesendet", und die Zahl blieb stehen — genau die Fehlerart, gegen die `plan-versand.ts` geschrieben ist. |
| das angezeigte Datum | „Meine Aufgaben" nannte einen Tag, an dem nichts stattfand. |
| die Monatsregel („1. Samstag") | griff in der falschen Woche und materialisierte den Treffpunkt am falschen Termin. |

Behoben durch **eine** Auskunft (`fsWochenKennungen`), die alle drei speist;
`fsBase + wi·7` bleibt der Rückfall für Wochen ohne Kennung (Vorlagen, Demo).
`genFsWeek`, `regenFsWeeks`, `deriveMyFsTasks`, `fsPendingIds`, `fsWeekConflicts`
und `fsAutoAssign` nehmen jetzt die Kennung statt `(fsBase, wi)`. Bestätigungen
aus der Zeit davor schreibt `migrateFsWochenKeys` beim Laden um — **in einem
Zug**, denn bei einer Lücke rutscht die ganze Kette und der alte Schlüssel der
einen Woche ist der neue der nächsten.

Der Fehler war unsichtbar, weil ohne Lücke **beide** Rechnungen dasselbe
liefern: Jeder Test mit lückenlosem Bestand ist grün, auch der falsche Code.
`fs-wochenkennung.test.ts` prüft deshalb ausdrücklich einen Bestand *mit* Lücke,
und `edge-parity.test.ts` vergleicht dort erstmals die **Menge** der Schlüssel
zwischen Client und Function statt nur ihre Form.

**2. Die vierfach kopierte Präambel der Edge Functions liegt in `_shared/`.**
CORS, `json()`, `wert()`, die REST-Hüllen, die JWT-Auflösung und die
Push-Zustellung standen in bis zu fünf Abschriften — und waren bereits
auseinandergelaufen: Ein abgelaufenes Abo bestellte `substitute` über
`endpoint` ab, `send-plan` über `id`, `send-reminders` schickte die Id
**unkodiert** in den Pfad. Jetzt `_shared/rest.ts` (als Fabrik, damit `_shared`
frei von `Deno` bleibt und importierbar ist) und `_shared/push.ts`.

Nebenbei fielen zwei Sachfehler weg: `send-plan` bündelte den Push nur
*innerhalb* eines Empfängers und lief die Empfänger nacheinander durch — bei
gut zwei Dutzend Personen mit ein bis zwei Geräten griff die Bündelung damit
nie. Und `send-reminders` rief `setVapidDetails` ungeprüft am Anfang jedes
Laufs, was bei leerem Schlüssel flog, obwohl ein Lauf ohne Push in Ordnung ist.

Die Mutationsregel „jeder Wert im REST-Pfad wird kodiert" ist mitgezogen: Sie
stand an einer Function und deckt jetzt alle ab.

---

## Aufgenommen am 31. August 2026 — der Rest aus der Durchsicht (T102)

### T102 · Die fünf offenen Punkte des `/simplify` 🔧 ✅ erledigt
**Vorgabe des Betreibers am 31. August 2026:** „fix die offenen sachen aus dem
simplify". Gemeint sind die Punkte, die die Durchsicht vom 30.8. als *Aufwand
oder Entscheidung* zurückgestellt hatte — kein Fehler war darunter, aber vier
davon kosten im Betrieb messbar, und einer sagt dem Empfänger zweierlei.

**1. Ein Aufruf für alle Entzüge.** `sendPlanEntzug` ging je zurückgezogenem
Platz einzeln hinaus, und `send-plan` wiederholte für jeden davon dieselben
fünf REST-Runden über alle Mitglieder, Personen und Push-Abos. Eine
Auto-Zuteilung fasst aber eine ganze Zusammenkunft an; `setAuxClass` und
`fsRuleAdd` fassen alle 52 Wochen auf einmal an. Aus **einer** Handlung wurden
Dutzende voller Aufrufe. `persist.ts` sammelt jetzt erst und schickt einmal;
die Function nimmt eine Liste und bündelt sie **je Person** zu einer Nachricht
— dieselbe Regel wie beim „Plan senden": Wer beim Umbesetzen zwei Plätze
verliert, soll einmal hinsehen müssen und nicht zweimal erschrecken.

> **Vertragsänderung, also Reihenfolge beachten:** `npx supabase functions
> deploy send-plan` muss **vor** dem Client hinausgehen. Umgekehrt ist es
> unkritisch — die alte Einzelform nimmt die Function weiter an, denn ein
> Browser-Tab, der seit Tagen offen liegt, schickt noch sie.

**2. Der Druck liest nur seine Woche.** `confirmations` und `assignment_log`
wurden je Knopfdruck **ganz** gelesen. Beide wachsen mit jeder geplanten Woche,
und das Tagebuch wird nie aufgeräumt (siehe Punkt 3) — nach ein paar Jahren
holte ein Druck Zehntausende Zeilen, um in dreißig davon nachzusehen. Die Woche
steht im Schlüssel selbst, in genau zwei Formen (T66): `<Montag>|…` und
`fs|<Montag>|…`. Also zwei schlichte `like`-Abfragen je Tabelle statt eines
`or=` — sie laufen parallel, und ihre Bedeutung ist ohne Nachschlagen in der
PostgREST-Grammatik zu erkennen. Die Analyse hatte eine Spalte `week_start`
vorgeschlagen; die hätte eine Migration gekostet und dasselbe geleistet.
Die zweite Form ist die wichtige: Fehlt sie, gilt jede Treffpunkt-Leitung als
noch nicht gemeldet, und der Leiter bekommt bei **jedem** Druck dieselbe
Nachricht erneut.

> **Gegen echtes PostgREST gemessen**, nicht angenommen — das war der
> ausdrückliche Vorbehalt des Befunds. Beide Filter antworten am Live-Projekt
> mit 200 (`…&task_key=like.2026-09-07%7C*` und `…like.fs%7C2026-09-07%7C*`);
> die Gegenprobe mit einem unbekannten Operator antwortet 400 (`PGRST100`), die
> Endpunkte melden Syntaxfehler also durchaus. Ohne Anmeldung kommen wegen RLS
> keine Zeilen zurück — **dass** der Filter greift, prüft die Attrappe, die
> `like` jetzt selbst auswertet (`likeMuster`/`passtAufMuster` in
> `_test/attrappe.ts`); vorher sah „ganze Tabelle" dort genauso aus wie „eine
> Woche".

**3. Aufbewahrungsfrist für `assignment_log` — verworfen, nicht vergessen.**
Der Betreiber hat entschieden: **keine Löschregel.** Nach dem Lesefilter aus
Punkt 2 liest niemand mehr die ganze Tabelle; rund 2000 Zeilen im Jahr sind für
Postgres nichts, und das Tagebuch bleibt als vollständiger Nachweis erhalten,
wer wann benachrichtigt wurde. Die Entscheidung ist reversibel — eine
Löschregel lässt sich jederzeit nachrüsten, gelöschte Zeilen nicht.
*Nachgerüstet am 16.10.2026 mit T125:* „wir wollen ja keine daten sammeln, die
wir nicht brauchen" — das Tagebuch geht jetzt nach einem Jahr mit seiner Woche.

**4. Die Glocke lädt in zwei Stufen.** Ihr Öffnen löste den **vollen**
Ladevorgang aus: dreizehn Abfragen, darunter 52 Wochen als JSONB, alle
Bestätigungen und das Versand-Tagebuch — für fünfzig Zeilen Text. Jetzt holt
die erste Stufe nur die Glocken-Zeilen (`loadNotifications`, eine Abfrage); ist
keine neue dabei, bleibt es dabei.

Die zweite Stufe ist dabei **nicht** wegzulassen, und genau darin lag die
Frage, die der Befund offengelassen hatte („Fix ändert, wie frisch der Stand
danach ist"): Eine frische Zeile trägt oft einen Aufgaben-Schlüssel, und ob
daraus ein Bestätigen-Knopf wird, entscheidet `state.myTasks` — abgeleitet aus
Wochen und Bestätigungen. Ohne den vollen Nachlauf zeigte die Glocke die neue
Zuteilung an und verschwiege genau den Knopf, für den sie den Schlüssel
mitbringt. Also: neue Zeile → voller Lauf wie bisher, sonst nur die Liste.

**5. Eine Bezeichnung für den Treffpunkt-Leiter.** Die Function schrieb
`Treffpunkt-Leiter · <Ort>` und ließ den Termin ohne Ort; der Client schrieb
`Treffpunkt-Leiter` und setzte den Ort in den Termin. Dieselbe Auskunft in zwei
Reihenfolgen, je nachdem, ob die Nachricht aus dem Versand oder aus dem Browser
kam — wer erst erinnert und dann entzogen wurde, las zweierlei. Es gilt die
Client-Form: **der Ort gehört zum Termin**, er beantwortet „wo und wann", nicht
„was", und so steht es auch in „Meine Aufgaben". Die Zeichenkette liegt jetzt
einmal da (`FS_LEITER` in `_shared/zuteilungen.ts`, vom Client mit eingebunden)
statt zweimal.

**Nicht angefasst:** Punkt 6 der Durchsicht (`_shared/zuteilungen.ts` filtert
`conf` innerhalb der Aufzählung). Den Filter herauszuziehen verlöre still die
Doppelprüfung gegen `posKey` **und** `idKey`; das war und bleibt Absicht.

**Prüfen:** `npm test` (4801), `tsc -b`, `oxlint`, Sperrklinke unverändert.
Fünf neue Einträge in `scripts/mutationsprobe.mjs` (126) — jede der fünf Regeln
einmal gebrochen und der Lauf rot gesehen, beim Nachladen der Glocke in
**beide** Richtungen (nie nachladen · immer nachladen).

---

## Aufgenommen am 13. September 2026 — Predigtdienstgruppen (T103)

### T103 · Eine Gruppe ließ sich ohne Rückfrage löschen — und niemand sah, wer ohne Gruppe dastand 🔧 ✅ erledigt
**Meldung des Betreibers am 13. September 2026:** „ich konnte eine gruppe
einfach so löschen, ohne dass ich gewarnt werde. die gruppenzuweisungen sind ja
dann auch weg. für planer muss es auch eine warnmeldung generell geben, wenn
personen keiner gruppe zugeordnet sind — das sollte nicht sein."

**1. Löschen nur mit Rückfrage.** Das ✕ an einer Gruppe (Einstellungen →
Predigtdienstgruppen) löschte beim ersten Tipp. Jetzt dieselbe
Zwei-Tipp-Bestätigung wie beim Löschen einer Person und beim Leeren der
Zuteilungen: Der erste Tipp macht aus dem ✕ „Wirklich löschen?" und nennt
darunter die Folgen, erst der zweite löscht; verlässt der Fokus den Knopf,
entschärft er sich. Genannt wird nur, was wirklich verloren geht — die
Zuordnung der Mitglieder, die Treffpunkte der Gruppe —, und zwar aus
**derselben** Funktion, die beim Löschen streicht (`fsGruppeEntfernen`). Eine
leere Gruppe fragt nur.

**2. Beim Nachsehen gefunden: Die Treffpunkte einer gelöschten Gruppe lebten
weiter.** `removeGroup` räumte `persons.grp` ab, den Grundplan aber nicht. Die
Regeln liegen als ein Blob ohne Fremdschlüssel in `fs_rules`, die Datenbank
räumte also auch nichts. Weil die Einstellungen den Grundplan je **Gruppe**
zeigen, stand keine dieser Regeln mehr irgendwo zum Löschen da — erzeugt wurden
sie trotzdem Woche für Woche, und Programm und Planen betitelten sie mit der
rohen Gruppen-Id. Jetzt gehen mit der Gruppe ihre Regeln **und** jeder ihrer
Treffpunkte, auch die nur für eine Woche angelegten (die `regenFsWeeks`
ausdrücklich festhält). Gespeichert wird über den gebündelten Grundplan-Writer:
Ein eben noch getippter Ort desselben Treffpunkts hätte sonst 600 ms später den
alten Grundplan samt der gelöschten Regeln zurückgeschrieben. Bestätigte Leiter
künftiger Treffpunkte erfahren den Wegfall wie jeden Entzug (T99).

**3. Die Warnung „Ohne Predigtdienstgruppe"** (`ohneGruppe` in `helpers.ts`)
steht an zwei Stellen: als Banner in der Personenliste — mit den Namen als
Knöpfen, ein Tipp öffnet das Detail, in dem die Gruppe gesetzt wird — und als
Hinweiszeile mit Anzahl in der Gruppen-Karte der Einstellungen, dort, wo eine
gelöschte Gruppe ihre Mitglieder zurücklässt. Die Folge, die das Banner nennt:
Ohne Gruppe zeigt das Programm keine Gruppentreffpunkte (`fsVisible`).

Bewusst **nicht** gewarnt wird bei der Rolle „Keine" (Schüler ohne
Verkündiger-Status gehören zu keiner Gruppe — eine Warnung, die sich nicht
beheben lässt, lernt man zu übersehen) und solange gar keine Gruppe angelegt
ist. Ein Verweis auf eine Gruppe, die es nicht mehr gibt, zählt als keine.
Nicht auf den Start-Bildschirm: Die Planungs-Karte dort gilt den kommenden
Wochen (T95), das hier ist Stammdatenpflege — wie die Dubletten-Warnung.

> **Bestand:** Was vor diesem Stand gelöscht wurde, ist nicht nachträglich
> geheilt. Mitglieder ohne Gruppe nennt jetzt das Banner; hatte eine schon
> gelöschte Gruppe Treffpunkt-Regeln, liegen die weiter im Grundplan — keine
> Aufräum-Migration, weil der Bestand vor dem Start ohnehin zurückgesetzt wird.

**Prüfen:** `src/app/gruppe-loeschen.test.ts` (neu: was das Löschen anrichtet,
auch nach dem nächsten Laden, und wen die Warnung nennt), Rückfrage und Hinweis
in `einstellungen/panels.test.tsx`, Banner in `personen/PersonenScreen.test.tsx`,
Speichern samt Bündel-Wettlauf in `app/persist.test.ts`. Fünf neue Schlüssel in
allen 34 Sprachen. 13 neue Einträge in `scripts/mutationsprobe.mjs` (173) —
alle 13 bewacht. `npm test` (5185), `tsc -b`, `oxlint`, Sperrklinke unverändert.
Im Browser nachgesehen: Rückfrage und Löschen in der Demo, Hinweis und Banner,
Beheben über den Namen, keine verwaisten Treffpunkte im Programm; auf
Handybreite in Griechisch und rechts-nach-links in Arabisch (Graphit).

> **Nebenbei:** Am 14. September wurde `reducer.test.ts` („übernimmt die
> Nutzdaten, setzt ready und Woche 0") von selbst rot — er rechnete mit dem
> echten Kalender, und der lag ab da in der zweiten Demo-Woche. Der Test hat
> jetzt einen festen Tag wie seine Nachbarn. **Gemessen, ob weitere Tests so am
> Kalender hängen:** Der ganze Bestand lief unter verschobener Uhr an 18
> Zeitpunkten — Wochenwechsel 21./28.9., letzter Demo-Abend 4.10. 23:30, 5.10.,
> November, beide Zeitumstellungen, Jahreswechsel, Schalttag 2028, ein Jahr
> später, dazu späte Abende in UTC wie in der CI. **Kein weiterer roter Test.**
> Die Sonde (eine abgeleitete `Date`-Klasse in einer vorübergehenden
> Setup-Datei) hat nachweislich Zähne: Die alte Fassung des Tests vom 14.9. war
> mit ihr am 9.9. grün und am 15.9. rot.

---

## Aufgenommen am 20. September 2026 — Vorhaben des Betreibers (T105–T109)

Fünf Punkte aus einer Nachricht des Betreibers vom 20. September 2026, in seiner
Reihenfolge. **Festgehalten, nicht umgesetzt** — der Aufwand ist geschätzt und
nicht gemessen. Wo die Stelle im Code schon feststeht, steht sie dabei;
nachgesehen ist damit **wo** etwas liegt, nicht wie es zu lösen wäre.

### T105 · Pläne drucken 🔧 ✅ erledigt (21. September 2026)

> **Gebaut ist der Zeitraum, nicht der Umfang.** Von den drei Fragen oben ist
> eine beantwortet: **welcher Zeitraum** — der Druckknopf klappt jetzt eine
> Wahl auf, „Diese Woche" oder „Ganzer Monat · September 2026", statt sofort
> die angezeigte Woche zu drucken. Der Reiter **Predigtdienst** hat überhaupt
> erst einen Knopf bekommen, auch über einer Woche ohne Treffpunkte (der Monat
> hat vielleicht welche).
>
> **Zum Monat gehört jede Woche, deren Montag in ihm liegt** (`druck.ts`) — so
> hängt die Woche vom 28. September bis 4. Oktober an genau einem Aushang.
> Nicht aus der Position im Bestand und nicht aus der Überschrift, die in der
> Sprache der Versammlung steht, sondern aus `week.start` (T66). Gedruckt wird
> jede Woche mit **demselben Baustein wie die einzelne** (`MitWoche`, aus dem
> Wochenstreifen herausgezogen) — ein eigenes Monatsblatt liefe mit der Zeit
> vom Wochen-Ausdruck weg. Nur was geladen ist: fehlende Wochen werden nicht
> erfunden.
>
> Die Weiche, die der Punkt oben verlangt, steht als drittes Kennzeichen
> `data-print="monat"` an einer Stelle (`druckKennzeichen`, nicht an jedem
> Knopf von Hand) — ein stehengebliebenes Kennzeichen ließe sonst den nächsten
> Wochen-Ausdruck still als Monat herauskommen. Der Block entsteht erst beim
> Klick (`flushSync`, kein Effekt — StrictMode öffnete sonst zwei
> Druckdialoge) und verschwindet nach `afterprint`. Unter der Woche je Woche
> eine Seite, am Wochenende und bei den Treffpunkten mehrere untereinander;
> eine Woche wird nie zerteilt. Die Treffpunkte drucken jetzt in festen Größen
> wie das Programm.
>
> **Offen bleibt, welche Pläne** — die beiden anderen Fragen sind nicht
> entschieden: **Hilfsdienste** stehen weiterhin auf keinem Ausdruck, und
> **Gruppenlisten** gibt es nicht. Wer ohne Konto in der App den Zettel für
> den Einzelnen braucht, hat weiter nur den S-89-Bogen.
>
> **Nachgezogen (nach dem Commit):** Handbuch `planer.md` § 9, jetzt
> „Pläne drucken" statt „Programm drucken", samt der Monatsregel und dem
> Hinweis auf den geladenen Bestand; `verkuendiger.md` § 3 hat einen kurzen
> Abschnitt „Ausdrucken" bekommen, denn der Knopf steht bei jedem — dort stand
> bisher gar nichts davon. Screenshots neu erzeugt: die Treffpunkte tragen
> jetzt eine Druckzeile.

> **Vom Betreiber am 21. September 2026 entschieden — damit erledigt:**
> „vorerst keine Ausdrucke für Hilfsdienste und Gruppenlisten." Die offene
> Frage nach dem Umfang ist beantwortet: Es bleibt bei Programm, Treffpunkten
> und S-89-Bogen, je Woche oder Monat. Wird ein weiterer Ausdruck im Betrieb
> vermisst, kommt er als eigener Punkt wieder — die Weiche `data-print` nimmt
> ein weiteres Regelwerk ohne Umbau auf.

**Wortlaut:** *„setze das drucken von plänen auf die TODO liste."*

**Was es schon gibt:** zwei Ausdrucke, beide eng zugeschnitten. Das **Programm**
druckt die gerade sichtbare Woche und den gerade sichtbaren Reiter — ohne
App-Chrome, ohne Hilfsdienste (Knopf `.prog-print-btn` in
`src/programm/ProgrammScreen.tsx:162`, Regeln in `src/programm/print.css`, Kopf
des Blattes `.prog-print-head` mit Versammlungsname und Reiter). Und der
**S89-Bogen** aus dem Planen-Tab (`src/planen/S89Bogen.tsx`,
`print-s89.css`).

**Was fehlt:** Der Planer selbst hat nichts zum Ausdrucken. Zuteilungen einer
Woche oder eines Monats, die Hilfsdienste, der Treffpunkt-Plan (`FsPlan`,
`FsProgram`), Gruppenlisten — alles nur am Bildschirm. Für den Aushang am
schwarzen Brett und für jeden, der kein Konto in der App hat, gibt es damit
keinen Weg aufs Papier.

**Vor dem Anfangen zu klären:** welche Pläne (Zuteilungen, Hilfsdienste,
Treffpunkte, Gruppenlisten), welcher Zeitraum (nur die sichtbare Woche wie beim
Programm, oder ein Monat am Stück) und für wen (Aushang für alle oder Zettel
für den Einzelnen). Zwei Vorgaben stehen fest, weil die bestehenden Ausdrucke
sie schon tragen: **keine Tonflächen** — Browser drucken Hintergründe
standardmäßig nicht, die Struktur muss über Überschriften und Haarlinien tragen
(`print.css`) —, und ein drittes Regelwerk braucht dieselbe Weiche wie die
beiden vorhandenen (`data-print` am Wurzelelement, gesetzt beim Klick, abgeräumt
bei `afterprint`), sonst drucken sie übereinander.

**Prüfen:** Druckvorschau des Browsers je Plan, mit und ohne
„Hintergrundgrafiken drucken", auf A4 und Letter; und der jeweils andere
Ausdruck danach noch einmal, damit die Weiche wirklich trennt.

### T106 · Bei der Inbetriebnahme alle auf einmal benachrichtigen — vielleicht per WhatsApp 🔧 ✅ geschlossen, geht in T121 auf (13. Oktober 2026)

> **Geschlossen am 13. Oktober 2026** auf Entscheid des Betreibers: Das leistet
> der Umbau T121 in Phase 8 (Anmelden per Link). Konten legt der Admin an,
> Links und erster Plan gehen in einem Schritt hinaus, per E-Mail oder als
> Zettel mit QR-Code — der Haken unten (ein Code je Person) fällt mit dem Code
> weg. WhatsApp wird nicht gebaut. Für die Mails richtet der Betreiber Resend
> und `INVITE_FROM` ein.
>
> **Vom Betreiber am 21. September 2026 zurückgestellt** („erstmal
> zurückstellen"). Nichts daran gebaut. Stand beim Zurückstellen, damit die
> Suche beim Wiederaufnehmen nicht von vorn beginnt: In der Datenbank und im
> NWS-Export steht **keine einzige Telefonnummer** — `wa.me` hätte heute
> nichts zu öffnen. Der Mail-Weg über `send-invite` ist gebaut, läuft aber im
> Rückfall (Mail-Programm/Teilen/Kopieren), weil das Secret `INVITE_FROM` nicht
> gesetzt ist; die Domain versammlung.app gibt es inzwischen.

**Wortlaut:** *„auch wie man beim initialen inbetriebnahme der app alle user
benachrichtigt - vielleicht am einfachsten per whatsapp."*

**Was es schon gibt:** „Alle einladen" in der Personenliste
(`src/personen/PersonenScreen.tsx`) legt für jeden ohne Konto und ohne offenen
Code eine Einladung an, schickt Mails an alle mit Adresse (Edge Function
`send-invite`, aber nur, wenn dort eine Absender-Domain konfiguriert ist) und
legt eine Liste „Name: Code" in die Zwischenablage. Einzeln geht es an der
Konto-Karte (`src/personen/KontoCard.tsx`): Mail-Programm, Teilen
(`navigator.share`) oder Kopieren.

**Der Haken beim Ausrollen:** Jeder Code gehört zu **genau einer Person**
(`makeInvite`, serverseitig `redeem_invite`). Eine Nachricht an die Gruppe kann
ihn also nicht tragen. Die Liste in der Zwischenablage ist eine Hilfe für den
Planer, keine Nachricht für den Verkündiger — jede Zeile müsste von Hand
herausgesucht und einzeln verschickt werden. Bei einer ganzen Versammlung auf
einmal ist genau das die Arbeit, die niemand machen will.

**Warum WhatsApp naheliegt:** Es braucht keinen Server und keine
Absender-Domain. `https://wa.me/<nummer>?text=<text>` öffnet den Chat mit
fertigem Text, und die Nummer steht schon an der Person (`Person.tel`).

**Zu klären:** Die Nummern sind Freitext und müssten für `wa.me` in die
internationale Form gebracht werden (ohne `+`, ohne Leerzeichen) — was tun,
wenn das nicht geht oder keine Nummer da ist. Ob der Planer eine Liste
abarbeitet (je Person ein Tipp, der Stand sichtbar: verschickt / offen), weil
die App immer nur einen Chat nach dem anderen öffnen kann. Ob daneben ein
allgemeiner Text für die Gruppe gehört, der nur ankündigt, dass es die App gibt
und dass jeder seinen persönlichen Code einzeln bekommt. Und ob dieselbe
Mechanik auch für SMS taugen soll (`sms:`), damit niemand ausgeschlossen ist,
der kein WhatsApp hat.

**Prüfen:** Auf einem echten Handy, nicht im Simulator — ob `wa.me` den Chat
öffnet und der Text vollständig ankommt. Dazu der Offline-Stand: Wer Codes
erzeugt, muss sie speichern können, sonst geht eine Einladung hinaus, die
`redeem_invite` nicht kennt (die Wache dafür steht in `PersonenScreen` und
`KontoCard` und darf nicht umgangen werden).

### T107 · Auf dem Handy gehört der Name der Versammlung in die Kopfzeile ⚡ ✅ erledigt (21. September 2026)

> **Umgesetzt:** Im Kopf steht **nur der Name** („MUSTERSTADT"), auf allen
> Handybreiten — ohne das Wort „Versammlung" davor, denn das sagte der
> Wortlaut des Betreibers („nicht ,versammlung' sondern name der versammlung")
> und es spart genau den Platz, der hier knapp ist. Großgeschrieben wird per
> CSS, im Text steht der Name, wie der Planer ihn eingibt (ein Screenreader
> läse „KRUMBACH" sonst als Abkürzung). Der Produktname räumt den Kopf; er
> steht weiter im Menü und auf der Anmeldung — und im Kopf nur noch, solange
> keine Versammlung geladen ist (Laden, Konto ohne Versammlung), damit dort
> nichts leer bleibt. Die Weiche `.brand-long`/`.brand-short` bei 400 px ist
> entfallen. **Gemessen** per DevTools-Protokoll auf 320, 360 und 412 px, je
> in Schriftstufe 1 und 1,45, mit „Musterstadt" und einem 49 Zeichen langen
> Namen: Mitteilungen und Avatar enden immer 20 px vor dem Rand, der Kopf
> scrollt nie, gekürzt wird mit „…". Kürzung schon bei „Musterstadt" nur auf
> 320 px in der größten Stufe — dieselbe Ecke, in der vorher die Wortmarke
> abgeschnitten wurde. `oberflaeche-fremdsprache` prüft den Kopf jetzt mit
> (die Ausnahme galt der Wortmarke), `beschriftungen-quelle` hat die zwei
> Ausnahmen `VERSAMMLUNG.APP`/`VERSAMMLUNG` verloren. Sieben Fälle in
> `shell.test.tsx`, sechs davon werden mit der alten Kurzform rot.
**Wortlaut:** *„auch auf todo: Überschrift auf handy soll nicht ,versammlung'
sein sondern name der versammlung."*

**Gemeint ist die mobile Kopfzeile** (`src/app/AppShell.tsx`, `.mobile-header`):
Logo, daneben die Wortmarke — ab 400 px „VERSAMMLUNG.APP", darunter die Kurzform
**„VERSAMMLUNG"** ohne Endung (`.brand-long`/`.brand-short`,
`src/app/shell.css`). Genau diese Kurzform ist gemeint: Sie sieht auf dem Handy
aus wie eine Überschrift, sagt aber nichts, weil „Versammlung" in dieser App
ohnehin überall steht.

**Was stattdessen dort stehen soll:** der Name der Versammlung. Den gibt es im
Zustand (`state.congregation.name`); die Seitenleiste zeigt ihn schon unter der
Wortmarke (`congSub` = „Versammlung {name}", `SidebarBrand` in
`src/app/Sidebar.tsx`).

**Zu bedenken:** Der Platz ist der Grund für die Kurzform — neben Menü, Logo,
Mitteilungen und Avatar passt der volle Produktname erst ab 400 px.
Versammlungsnamen sind beliebig lang; die Kopfzeile kürzt bereits mit „…"
(`.mobile-header-name`), das trägt auch hier. Zu entscheiden ist, ob das Wort
„Versammlung" davor bleibt oder nur der Name steht (kürzer und sagt dasselbe),
und ob der Produktname auf dem Handy ganz aus dem Kopf verschwinden darf — im
Drawer steht er weiter, und einen anderen Ort hat er auf dem Handy nicht.

**Prüfen:** Demo-Modus bei 360 px mit einem langen Versammlungsnamen, auf der
größten Schriftstufe und rechts-nach-links. Zwei Tests kennen die Wortmarke und
müssen mitgezogen werden: `src/i18n/beschriftungen-quelle.test.ts` (fester
JSX-Text, Grund `produktname`) und `src/i18n/oberflaeche-fremdsprache.test.tsx`
(`.mobile-header-name` ist dort vom sichtbaren Text ausgenommen — steht künftig
ein übersetzbares Wort darin, gilt die Ausnahme so nicht mehr).

### T108 · Treffpunkte: man sieht nicht, für welche Gruppe man gerade etwas einstellt 🔧 ✅ erledigt (21. September 2026)

> **Entschieden und umgesetzt:** eine **eigene Karte je Abschnitt**, alle in
> derselben Farbe (`neutral`) — die Wahl des Betreibers aus zwei Entwürfen
> (die andere waren getönte Blöcke in einer Karte). Die Überschrift setzt sich
> aus zwei übersetzten Bausteinen zusammen, „Treffpunkte · Versammlung" bzw.
> „Treffpunkte · Gruppe 1" (`fsShort` · `versammlungCard` bzw. Gruppenname),
> großgeschrieben per CSS nach der Seitensprache. Der Erklärtext steht einmal,
> in der ersten Karte; der Gruppenaufseher bekommt genau eine Karte samt
> Erklärtext, und eine Gruppe, die es nicht mehr gibt, ergibt gar keine. Die
> beiden Schlüssel `fsGrundplan` und `fsVersSection` las danach niemand mehr —
> aus allen 34 Wörterbüchern entfernt, `.fsr-section*` aus dem CSS. **Im
> Browser nachgesehen** auf 360 px: hell, dunkel (Matcha), Arabisch (der
> Gruppenname wird mit übersetzt) und als Aufseher von Gruppe 2 — fünf Karten
> bzw. eine, kein seitlicher Überlauf; die Karten heben sich von
> „Predigtdienstgruppen" (neutral2) davor und „Hilfsdienste" (petrol) danach
> ab. 13 Fälle in `FsRulesPanel.test.tsx` und `panels.test.tsx`, elf werden mit
> der alten Ein-Karten-Fassung rot.
>
> **Dabei gefunden, eigener Commit:** Im dunklen Schema kachelten die
> Auswahlfelder dieser Karten ein Zickzack-Muster — **T111**, direkt
> nach T110.
**Wortlaut:** *„auch muss die einstellung der treffpunkte der versammlung und
der gruppen nochmal leicht angepasst werden, da man schwer sieht, für welche
gruppe man gerade den treffpunkt einstellt, weil es keine visuelle trennung gibt
zwischen den gruppen. vielleicht einzelne bereiche draus machen, die alle die
gleiche hintergrundfarbe haben."*

**Die Stelle:** Einstellungen → „Grundplan der Treffpunkte"
(`src/einstellungen/FsRulesPanel.tsx`). **Ein** Panel, darin nacheinander die
Versammlung und jede Gruppe. Getrennt wird nur durch eine kleine graue
Kapitälchen-Zeile (`.fsr-section-title`) und 14 px Abstand (`.fsr-section`,
`src/einstellungen/einstellungen.css`); die Zeilen darunter sehen überall gleich
aus und sind untereinander mit derselben Haarlinie abgesetzt wie die Abschnitte
(`.fsr-row`). Beim Scrollen ist die Überschrift schnell aus dem Bild, und der
„+"-Knopf am Ende eines Abschnitts steht unmittelbar über der Überschrift des
nächsten — man tippt leicht in die falsche Gruppe.

**Vorschlag des Betreibers:** je Abschnitt ein eigener Bereich, alle mit
derselben Hintergrundfarbe. Das Bauteil dafür gibt es schon: `panel` mit
`data-farbe` wie bei den übrigen Einstellungs-Panels.

**Zu entscheiden:** ein eigenes Panel je Gruppe (dann trägt die Gruppe die
Panel-Überschrift, und „Grundplan der Treffpunkte" samt Erklärtext steht
darüber) oder getönte Blöcke innerhalb des einen Panels. Und: Der
Gruppenaufseher sieht ohnehin nur seinen einen Abschnitt (`onlyGroup`) — für ihn
darf daraus kein leerer Rahmen und keine doppelte Überschrift werden.

**Prüfen:** `src/einstellungen/FsRulesPanel.test.tsx` und
`panels.test.tsx`; im Browser auf Handybreite mit drei Gruppen, im dunklen
Farbschema und rechts-nach-links, dazu die Sicht des Gruppenaufsehers.

### T109 · Eine eigene Seite fürs Einspringen? 🔧 ✅ entschieden und erledigt (21. September 2026)

> **Entscheidung des Betreibers (21.9.2026): keine eigene Seite** — sie wäre
> fast immer leer. Stattdessen **springt ein Klick auf „Ersatz gesucht" direkt
> zum Bereich Einspringen**, statt oben auf „Meine Aufgaben" zu landen.
>
> **Umgesetzt:** Der Push-Link trägt einen Zusatz,
> `#go=aufgaben&abschnitt=einspringen` (nur „Ersatz gesucht"; „Ersatz
> gefunden" führt weiter ohne Sprung — dort ist nichts mehr zu übernehmen).
> `parseGoAbschnitt` (`src/app/deeplink.ts`) liest ihn und nimmt ihn nur, wenn
> er zum Screen des Links gehört; alte Links ohne Zusatz öffnen die Seite wie
> bisher. Die Navigation merkt sich den Bereich (`sprungZiel`), und „Meine
> Aufgaben" springt hin, **sobald das Gesuch dasteht** — beim Push-Klick kommen
> die Daten still hinterher, deshalb wartet der Sprung auf den Bereich, nicht
> auf den Screen. Dort wird hingescrollt (mit Abstand zur klebenden
> Kopfzeile) und die Überschrift fokussiert, damit ein Screenreader dort
> weiterliest; jede andere Navigation und das Abmelden räumen das Ziel ab.
> **Gleichlauf geprüft:** Der Function-Test liest die gesendeten Links mit dem
> Parser der App. 23 neue Fälle in fünf Dateien; zwei Einträge in der
> Mutationsprobe (`push-gesucht-einspringen`, `sprung-wartet-auf-bereich`),
> von Hand sabotiert, beide bewacht.
>
> **Braucht einen Deploy von `substitute`** — bis dahin kommt der Push weiter
> ohne Zusatz, und die App öffnet die Seite oben wie bisher. ✅ **Deployt am
> 21. September 2026, 15:07** (`substitute` v20, mit den übrigen vier).

**Wortlaut:** *„und todo: sollte man eine extra ,einspringen' page haben"*

**Wo es heute steht:** an zwei Stellen. Als goldener Bereich unten auf „Meine
Aufgaben" (`src/aufgaben/AufgabenScreen.tsx`), sichtbar nur, wenn es offene
Gesuche für mich gibt — und als Vorlage beim Öffnen der App zusammen mit den
Bestätigungen (`ConfirmDialog`, T69). Ein Push-Klick landet auf „Aufgaben"
(`AppShell`), nicht auf einer eigenen Seite.

**Was heute überhaupt ein Gesuch ist:** nur ein Hilfsdienst, den jemand
abgesagt hat, gefiltert auf das, wofür ich qualifiziert und an dem Tag nicht
abwesend bin (`deriveSubstituteReqs`, `src/data/planning.ts`). Gruppengebundene
Dienste und Schulungsaufgaben erzeugen gar keins.

**Die Frage ist offen und keine reine Umbauaufgabe.** Gegen eine eigene Seite:
Sie hätte einen festen Platz in der Navigation, auch wenn nichts offen ist —
eine Seite, die meistens leer ist, lernt man zu übersehen; und das Einspringen
gehört inhaltlich in dieselbe Frage wie die Aufgaben („was habe ich zu tun").
Dafür: wenn mehr daraus werden soll als heute — Gesuche der ganzen Versammlung
statt nur der zu mir passenden, ein Verlauf, wer schon eingesprungen ist, ein
eigener Einstieg aus dem Push heraus.

**Zu entscheiden, bevor etwas gebaut wird:** Der Betreiber hat die Frage
gestellt, nicht die Antwort gegeben.

## Aufgenommen am 21. September 2026 — Personennamen (T110)

### T110 · Der Anzeigename fällt weg — Vor- und Nachname sind eindeutig 🏗 ✅ erledigt (21. September 2026)

> **Alle drei Punkte gebaut.** `dn` ist aus Typ, Eingabefeld, Schema, den drei
> Edge Functions, sechs Wartungsskripten und allen 34 Wörterbüchern
> verschwunden; Vor- und Nachname sind je Versammlung eindeutig, geprüft an
> drei Stellen; Namensgleichheit löst ein Zusatz am Vornamen („Paul sen.").
>
> **Die Regel steht einmal und heißt `namensSchluessel`** (`data/helpers.ts`).
> Entschieden wie oben vorgeschlagen: Groß-/Kleinschreibung und mehrfache
> Leerzeichen zählen nicht, **Akzente sehr wohl** — Müller und Muller dürfen
> zwei Menschen sein, und wer sie zusammenwürfe, verböte einen zulässigen
> Namen. Verglichen wird der **angezeigte** Name, nicht das Feldpaar:
> „Anna Lisa"+„Meier" und „Anna"+„Lisa Meier" stehen überall als dieselbe
> Zeichenkette und ordnen an jedem Platz ohne `pid` derselben Person zu —
> genau das soll die Regel verhindern. Namenlose zählen nicht mit.
>
> **Drei Stellen, drei Aufgaben:**
>
> | Wo | Was sie leistet |
> | --- | --- |
> | Feld im Personen-Detail | nennt die andere Person beim Namen; markiert **beide** Namensfelder, denn die Regel gilt dem Paar |
> | `persist.ts` | hält das **Schreiben** an, nicht die Eingabe |
> | Index `persons_name_eindeutig` | die eigentliche Zusicherung — sie hält auch einen zweiten Planer, einen offenen alten Tab und die Wartungsskripte |
>
> **Der Zwischenstand beim Tippen war der interessante Teil.** Von „Paul
> Beispiel" zu „Paul Beispiel sen." führt kein Weg, der nicht durch die Dublette
> ginge. Angehalten wird deshalb das Speichern: Der Zustand nimmt jeden
> Tastendruck an, das Feld meldet, und geschrieben wird erst wieder, sobald
> der Name eindeutig ist. Angehalten wird dabei **alles, was am Namen hängt**
> — die Personenzeile, die Treffpunkte und die Wochen, in denen er als Text
> steht (`renameInWeeks` hat ihn im Zustand längst nachgezogen; schriebe man
> sie, stünde er zweimal in der Datenbank). Das **Planer-Recht** geht weiter
> hinaus: Es liegt in `members` und hat mit dem Namen nichts zu tun.
>
> **Dabei entfallen, weil ihr Gegenstand weg ist:** die Warnung „DOPPELTE
> ANZEIGENAMEN" in der Personenliste samt `duplicateDisplayNames` und den
> Schlüsseln `dublettenTitle`/`dublettenHint` — man meldet keinen Zustand, den
> das Schema ausschließt. Ebenso `fullName`, das nach dem Wegfall von `dn`
> Zeichen für Zeichen dasselbe lieferte wie `displayName` (sieben Aufrufer
> umgestellt, statt 91 in die andere Richtung).
>
> **Der Gewinn für die Rechte, wie vorhergesagt:** `mein_anzeigename()` ordnet
> Plätze ohne `pid` über den Namen zu. Solange er doppelt sein konnte, war
> genau das die Lücke in der Bestätigungs-Richtlinie — wer „Paul Beispiel" hieß,
> durfte die namenlosen Plätze des anderen bestätigen. Jetzt ist der Rückfall
> eindeutig.
>
> **Geprüft:** `namensSchluessel` und `namensDublette` als reine Funktionen
> (Schreibweise, Leerzeichen, Akzente, leere Namen, der eigene Name, der
> Zusatz am Vornamen); sechs Fälle am Feld; vier in `persist.ts` (Zeile,
> Wochen, das Planer-Recht daneben, und dass es nach der Auflösung hinausgeht);
> fünf am Index in `schema.test.ts`, den Ausdruck wörtlich, damit App und
> Datenbank nicht auseinanderlaufen; fünf an `gleichnamige` im Reset-Skript.
> Dazu **`tests/kein-anzeigename.test.ts`**, eine Vollständigkeitsprobe über
> alle vier Dateiarten: Der Compiler deckt `src/` ab, aber nicht die Spalte im
> `select=`-String, nicht die Skripte ohne Typen und nicht `schema.sql` — und
> genau dort saß sie. Testbestand 5403 → 5430, alles grün.
>
> **Sechs neue Einträge in der Mutationsprobe, samt dem nachgezogenen
> `schema-dollar-rumpf` gemessen: 7 von 7 bewacht** — der Vergleich ohne
> Rücksicht auf die Schreibweise, dass niemand seine eigene Dublette ist, dass
> Namenlose nicht mitzählen, die Schreibsperre für Zeile und Wochen, und die
> Meldung am Feld. Die Wächter sind drei verschiedene Dateien, jede zur Sache
> passend.
>
> **Zwei Dinge liegen beim Betreiber:**
>
> 1. **`build-personen-sql.mjs` in `nws-export` zieht noch nicht mit.** Es
>    erzeugt `dn` für Gleichnamige (`Paul Beispiel (M)`), schreibt die Spalte in
>    den `insert` **und legt sie mit einem `alter table … add column if not
>    exists dn` wieder an**. Die App liest sie nicht mehr, und die beiden
>    Paul Beispiel scheitern am Index. Das Reset-Skript fängt das jetzt vorher
>    ab (`gleichnamige`, Abbruch mit Namen, bevor irgendetwas gelöscht ist) —
>    richtig behoben ist es aber erst, wenn der Generator den **Vornamen**
>    eindeutig macht statt eines zweiten Feldes. Eigenes Verzeichnis, eigene
>    Aufgabe.
> 2. **Neu aufsetzen und deployen:** `schema.sql` ausführen (der Index kommt
>    nur so in die Datenbank) und `send-plan`, `send-reminders` und
>    `substitute` neu deployen — sie fragen `persons` sonst weiter nach einer
>    Spalte, die es nicht mehr gibt, und PostgREST beantwortet das mit 400,
>    also mit gar keinen Personen.
>
> **Stand 21. September abends:** Punkt 1 ist erledigt — der Generator
> behält bei Gleichnamigen den Zähler aus NWS im Nachnamen („Paul Beispiel 2")
> und bricht bei einer echten Dublette mit Namen ab. Von Punkt 2 ist der
> **Deploy erledigt** (alle fünf, 15:07); er durfte vorgehen, weil die neuen
> Functions `dn` nur nicht mehr lesen. `schema.sql` kommt mit dem Neuaufbau
> **zum echten Start**, so der Betreiber — bis dahin fehlt nur der Index.

**Wortlaut:** *„anzeigename raus - vor- und nachname sollte reichen. wenn
jemand gleich heißt, dann muss man eben etwas an den vornamen anhängen. es muss
auch auf unique geprüft werden bei den personen vor- und nachname, damit sicher
keine doppelten vorkommen."*

**Was es heute gibt:** `Person.dn` (Spalte `persons.dn`, Feld „ANZEIGENAME
(OPTIONAL)" im Personen-Detail) ersetzt den vollen Namen überall, wo er steht
oder als Rückfall zuordnet: `displayName`/`listName` (`src/data/helpers.ts`),
`personDisplayName` (`supabase/functions/_shared/planung.ts` — benutzt von
`send-plan`, `send-reminders`, `substitute` und fünf Wartungsskripten),
`mein_anzeigename()` in `schema.sql` (der Namensrückfall der
Bestätigungs-Richtlinie aus migration-022 für Plätze ohne `pid`), die Suche
(`person-filter.ts`) und `isNameless` im Reducer. **Doppelte Namen sind heute
nur eine Warnung:** das Banner „DOPPELTE ANZEIGENAMEN" oben in der
Personenliste (`duplicateDisplayNames`); speichern lässt sich eine Dublette
trotzdem. In der Live-Versammlung gibt es genau einen Fall — zwei
Gleichnamige, unterschieden über `dn` „(1)"/„(2)".

**Was werden soll:**

1. `dn` verschwindet — aus Typ, Eingabefeld, Wörterbüchern (`anzeigename` in
   34 Sprachen), Schema und allen Aufrufern. Der Name ist immer „Vorname
   Nachname".
2. Vor- und Nachname sind zusammen **eindeutig je Versammlung**, geprüft an
   zwei Stellen: in der App (Personen-Detail und „Person hinzufügen" nehmen
   einen Namen, den es schon gibt, nicht an und sagen es am Feld) und in der
   Datenbank (eindeutiger Index über `congregation_id` und den bereinigten
   Namen). Erst der Index hält auch einen zweiten Planer, einen offenen alten
   Tab und die Wartungsskripte auf.
3. Heißen zwei gleich, hängt der Planer etwas an den Vornamen an („Paul sen.").

**Vor dem Anfangen zu klären:**

- **Was „gleich" heißt:** Groß-/Kleinschreibung und doppelte Leerzeichen
  ignorieren (Vorschlag: ja — „paul beispiel" und „Paul  Beispiel" sind derselbe
  Name); Akzente nicht (Müller und Muller können zwei Menschen sein).
- **Leere Namen:** Eine frisch angelegte Person hat zunächst weder Vor- noch
  Nachnamen; zwei davon dürfen nicht am Index scheitern (Index nur über
  nicht leere Namen).
- **Tippen erzeugt Zwischenstände:** Das Personen-Detail speichert je
  Tastendruck (gebündelt). Ein Zwischenstand, der kurz einem anderen Namen
  gleicht, darf nicht in die Datenbank gehen und dort als Schreibfehler
  zurückkommen — die App hält ihn vorher an und speichert erst den eindeutigen
  Stand.
- **Bestand:** Die beiden Paul Beispiel müssen **vor** dem Index umbenannt sein,
  sonst scheitert die Migration. Da vor dem Produktivstart ohnehin neu
  importiert wird, gehört dieselbe Regel auch in den NWS-Import
  (`versammlung-zuruecksetzen.mjs`): Dublette → Abbruch mit Namen, statt still
  ein `dn` zu setzen.
- **Namen in den Wochen:** Zuteilungen tragen `name` neben `pid`. Fällt `dn`
  weg, ändert sich der angezeigte Name der beiden — `renameInWeeks` zieht ihn
  beim Umbenennen im Client nach, ein Neuimport erzeugt ihn ohnehin neu.
- **Der Gewinn für die Rechte:** `mein_anzeigename()` ordnet Plätze ohne `pid`
  über den Namen zu. Solange Namen doppelt sein konnten, war genau das die
  Lücke darin; mit dem Index ist der Rückfall eindeutig.

**Prüfen:** Regel als reine Funktion (Groß/Klein, Leerzeichen, leere Namen,
Umbenennen auf den eigenen Namen ist keine Dublette); das Personen-Detail weist
eine Dublette ab und nennt sie; `schema.test.ts` kennt den Index; eine
Vollständigkeitsprobe, dass `dn` nirgends mehr gelesen wird; der
Mutationsprobe-Eintrag zu `mein_anzeigename` (sucht heute `btrim(p.dn)`) zieht
mit; alle drei Functions, die `dn` lesen, neu deployen.

### T111 · Im dunklen Schema kachelten Auswahlfelder ein Zickzack-Muster 🔧 ✅ erledigt (21. September 2026)
**Gefunden beim Nachsehen von T108**, nicht gemeldet: In allen vier dunklen
Farbschemata waren die Auswahlfelder der Treffpunkte (Einstellungen und
Planen → Predigtdienst) und des Wochen-Reiters im Planen (Anlass der Woche,
Wochentag der Zusammenkünfte) von einem Zickzack überzogen — das Anlass-Feld
war kaum noch lesbar.

**Ursache:** `.fs-select` und `.sonder-select` setzten `background:` als
Kurzschreibweise. Die setzt Bild, Wiederholung und Lage des app-weiten
Chevrons (`components.css`) mit zurück. Hell verschwand es still — deshalb fiel
es nie auf —, dunkel setzte `:root[data-dark] select` das Bild mit höherer
Spezifität wieder ein, aber mit `repeat` aus der Kurzschreibweise. Bei
`.mem-select` war genau das schon einmal behoben worden; die Falle stand dort
als Kommentar, nicht als Prüfung.

**Behoben:** `background-color` statt `background`, dazu der Platz für das
Chevron am Zeilenende. In den dichten Treffpunkt-Zeilen sitzt es kompakter
(8 px vom Rand, 26 px Endabstand), das Uhrzeit-Feld ist so breit wie sein
Inhalt statt fest 78 px, und Wochentag und Häufigkeit brechen um, wenn beide
nicht mehr ganz in eine Reihe passen — das ✕ bleibt daneben. **Gemessen** per
DevTools-Protokoll auf 320, 360 und 412 px in allen vier Schriftstufen:
kein Treffpunkt-Feld wird gekürzt (vorher schnitt „Jeden 1. im Monat" ab
Stufe 1,15 ab), die Zeile läuft nie über, das ✕ steht nie allein. Einzige
Kürzung bleibt „Versammlungstreffpunkt" im Hinzufügen-Raster des Planens — die
war vorher schon da. **Wache:** `tests/auswahlfeld-chevron.test.ts` liest,
welche Klassen an einem `<select>` hängen, und weist für sie die
Kurzschreibweise ab sowie ein `padding:` ohne zurückgegebenen Endabstand; mit
dem alten CSS meldet sie genau die vier Stellen.

### T112 · Die Mutationsprobe prüft seit Tagen nichts mehr 🔧 ✅ erledigt (21. September 2026)

> **Alle 14 nachgezogen, keiner gestrichen.** Die Regeln waren nicht
> weggefallen, sie waren umgezogen — und zwar in Gruppen:
>
> | Wohin | Einträge |
> | --- | --- |
> | `helpers.ts` → `auslastung.ts` (eigene Datei für die Auslastungs-Rechnung) | `last-hilfsdienst-platzzahl`, `last-ausfall`, `last-fenster-nach-datum` |
> | `AppShell.tsx` → `rechte.ts` (wer welchen Bildschirm betreten darf) | `nav-gruppenaufseher-ohne-personen` |
> | `send-plan` → `_shared/aufgaben-schluessel.ts` (`wochenPraefixe`) | `plan-liest-nur-die-woche` |
> | Start-Karten → Zeitleiste bzw. Ableitung | `start-termin-gerechnet`, `start-nur-eigene-treffpunkte`, `start-wochenfolge` |
> | nur umbenannt/umformuliert an Ort und Stelle | die übrigen sechs |
>
> **Die drei `start-*` sind der interessante Fall.** Der Punkt oben schlug vor,
> sie zu streichen, weil der Start-Bildschirm seine Karten am 19.9. gegen die
> Zeitleiste getauscht hat. Beim Nachsehen gilt das nur für die *Stelle*, nicht
> für die *Regel*: Der Termin wird weiterhin gerechnet — jetzt eine Ebene
> tiefer, in `deriveMyTasks`, und damit für alle, die ihn lesen. „Nur die
> eigenen Treffpunkte" entscheidet jetzt `deriveMyFsTasks` über die Person-Id
> (ohne die Zeile sähen Namensgleiche gegenseitig ihre Treffpunkte — überall,
> nicht nur auf dem Start). Und die Terminfolge sortiert `dashTimeline`.
> Gestrichen hätte drei Regeln unbewacht zurückgelassen, die es sehr wohl noch
> gibt. `import-entity-numerisch`, oben als 15. Name genannt, saß bereits
> wieder — die Zählung „14" stimmte, die Namensliste hatte einen zu viel.
>
> **Damit es nicht wieder still passiert**, wie der Punkt verlangt:
> `scripts/mutationsprobe.test.ts` prüft im **normalen Testlauf**, dass jeder
> Eintrag seine Stelle genau einmal findet und keine Kennung doppelt vorkommt —
> 218 ms, nur Dateien lesen. Beide Fälle von Hand sabotiert, beide rot, mit
> der Meldung, welcher Eintrag wohin zeigte.
>
> Dafür war zweierlei nötig: `ankerFehler()` ist exportiert, und der Lauf liegt
> hinter `selbstGestartet()` — **ein Import der Datei hätte sonst die ganze
> Probe ausgelöst**, mitten im Testlauf, Quelldateien umschreibend, mit einem
> zweiten vitest darin. Pfadvergleich statt `import.meta.main`: Das gibt es
> erst ab Node 24.2, und wo es fehlt, täte die Probe beim Aufruf
> stillschweigend nichts — genau der Fehler, um den es hier geht.
>
> **Und die Wache hätte beinahe die Probe erschlagen.** Beim ersten Messlauf
> standen 14 von 14 Regeln als „bewacht" da — Wächter jedes Mal
> `mutationsprobe.test.ts`. Kein Wunder: Die Mutation räumt ja gerade die
> Stelle weg, deren Vorhandensein die Ankerprüfung verlangt. Sie war damit bei
> **jeder** Mutation der erste rote Test, `--bail=1` brach dort ab, und die
> Probe hätte allen 192 Regeln ein Häkchen gegeben, ohne eine einzige gemessen
> zu haben. Dieselbe Falle wie am 5.9.2026 mit dem wackligen Test, nur diesmal
> systematisch. **Behoben:** Der Probelauf setzt `MUTATIONSPROBE=1`, und nur
> die Ankerprüfung tritt dann zurück. Ungeprüft bleibt dabei nichts — die
> Probe fährt dieselbe Prüfung selbst, bevor sie die erste Mutation setzt.
>
> Die Lehre der Memory hat sich damit ein zweites Mal bewährt: **Passt der
> genannte Wächter fachlich zur Regel?** Steht überall dieselbe Datei, ist
> nicht der Testbestand gut, sondern die Messung kaputt.
>
> **Gemessen, danach: 14 von 14 bewacht**, und diesmal von vierzehn Läufen mit
> acht verschiedenen Wächtern, die alle zur Sache passen — `last-ausfall` von
> `t30.test.ts` (dem Ausfall-Prüfstand selbst), `last-fenster-nach-datum` von
> `wochenabstand.test.ts`, `start-wochenfolge` von `dash-timeline.test.ts`,
> `ohne-gruppe-warnung-personen` von `PersonenScreen.test.tsx`. Die drei
> `start-*`, die zur Streichung vorgeschlagen waren, sind darunter: Sie werden
> an ihrer neuen Stelle sehr wohl verteidigt.
>
> **Nicht gemessen war der Rest** — die übrigen 178 Einträge liefen seit dem
> 5. September nicht mehr. ✅ **Am Abend des 21. September nachgeholt:** der
> volle Durchgang über alle 201 Regeln, 61 Minuten, **201 bewacht, keine
> ungewacht.** Die Schätzung stimmte auf die Minute.
>
> **Nebenbei:** Die Vorprüfung meldet jetzt **alle** verrutschten Einträge auf
> einmal statt nur des ersten. Nach einem Umbau sind es selten einzelne, und
> wer sie nacheinander erfährt, sucht sie nacheinander.

**Gefunden am 21. September 2026** beim Eintragen der zwei Regeln aus T109:
`npm run mutationsprobe` bricht ab, bevor sie eine einzige Regel prüft. Von
192 Einträgen fanden **16 ihre Stelle nicht mehr** — die Probe verlangt je
Eintrag genau einen Treffer und steigt beim ersten fehlenden aus, und zwar
absichtlich („nicht stillschweigend überspringen"). Das heißt aber auch: Seit
dem ersten verrutschten Eintrag ist keine der 192 Regeln mehr gemessen worden.
Der älteste Bruch liegt in `supabase/functions/import-week/text.ts` (zuletzt
geändert am 5.9.), die meisten stammen aus den Umbauten vom 18. bis 20.9.
(`planning.ts`, `helpers.ts`, `plan-versand.ts`, `DashboardScreen.tsx`,
`reducer.ts`, `PersonenScreen.tsx`, `send-plan`).

**Schon nachgezogen:** `zuteilung-beide-raeume` (jetzt über `allePlaetze`) und
`nav-deeplink-rechte` (die Zeile hatte T109 geändert). **Offen, 14 Einträge:**
`zuteilung-gruppen-rotation`, `zuteilung-vorsitz-betet`,
`last-hilfsdienst-platzzahl`, `last-ausfall`, `last-fenster-nach-datum`,
`nav-gruppenaufseher-ohne-personen`, `start-termin-gerechnet`,
`import-entity-numerisch`, `plan-entzug-ausfall-schweigt`,
`plan-entzug-klasse-schweigt`, `plan-liest-nur-die-woche`,
`navigation-woche-nur-mit-recht`, `start-nur-eigene-treffpunkte`,
`start-wochenfolge`, `ohne-gruppe-warnung-personen` — je die Regel an ihrer
neuen Stelle suchen und die Mutation so fassen, dass sie wieder genau den
alten Fehler herstellt. Wo es die Regel nicht mehr gibt (der Start-Bildschirm
hat seine Karten am 19.9. gegen die Zeitleiste getauscht), den Eintrag mit
Begründung streichen. Danach **einmal ganz durchlaufen lassen** (im
Hintergrund, weit über zehn Minuten) und jede „ungewacht"-Meldung ernst
nehmen.

**Und damit es nicht wieder still passiert:** Eine schnelle Prüfung gehört in
den normalen Testlauf — dass jeder Eintrag seine Stelle genau einmal findet.
Das kostet Millisekunden (nur Dateien lesen, nichts mutieren) und hätte jeden
dieser Umbauten am selben Tag angehalten.

## Aufgenommen am 21. September 2026 — Anmeldeseite und Registrieren (T113, T114)

### T113 · Die Anmeldeseite sagt nicht, wofür die App da ist — und nicht, wo man eine Versammlung anfragt 🔧 ✅ erledigt (21. September 2026)

> **Umgesetzt.** Unter dem Namen steht jetzt „Zusammenkünfte planen, Aufgaben
> verteilen, die Versammlung verwalten.", ganz unten „Neue Versammlung
> anfragen: doubrawa@gmx.de" — die Adresse sichtbar zum Abschreiben und als
> `mailto:`-Verweis mit vorbelegtem Betreff, auch in der Demo. Beides in allen
> 34 Sprachen, mit den Wörtern, die das jeweilige Wörterbuch für Versammlung,
> Zusammenkunft und Aufgaben schon führt.
>
> **Die Fragen von unten, so entschieden:**
>
> | Frage | Entscheidung |
> | --- | --- |
> | Wortlaut | drei Tätigkeiten statt der vorgeschlagenen Aufzählung von Bereichen: „Treffpunkte" führen die Wörterbücher uneinheitlich (meist als „Predigtdienst"), und ein „du planst" stimmte für Verkündiger nicht |
> | Adresse | einmal, als Konstante in `login/kontakt.ts`, im Klartext — als Commit-Autor steht sie ohnehin öffentlich; `kontakt.test.ts` hält fest, dass sie im Quelltext nur dort steht |
> | Betreff | ja, in der Sprache des Lesers, aber in jeder Sprache mit dem Namen der App („新会众：Versammlung.app"), damit der Betreiber die Anfrage auch in fremder Schrift erkennt |
> | Demo | ja |
> | Meta-Beschreibung | mitgezogen, ebenso die Beschreibung im Manifest |
>
> **Dabei:** Die Adresse bleibt in Rechts-nach-links-Sprachen
> links-nach-rechts (`dir="ltr"`). Bezeichnung und Adresse stehen als
> Flex-Elemente nebeneinander statt durch ein Leerzeichen getrennt — sie
> brechen je als Ganzes um, und der Abstand gilt auch hinter dem breiten
> Doppelpunkt von Chinesisch und Japanisch. Trefferfläche 24 px wie in T43.
> Der Satz bricht ausgeglichen um (`text-wrap: balance`), und
> `font-synthesis-style: none` verhindert, dass Arabisch, Hebräisch,
> Chinesisch und Japanisch künstlich schräg gestellt werden; Latein bleibt
> echt kursiv. **Gemessen** per DevTools-Protokoll auf 320 und 360 px bis
> Schriftstufe 1,45, hell und dunkel, auf Deutsch, Arabisch, Japanisch,
> Rumänisch und Französisch: nirgends ein Überlauf.
>
> **Geprüft:** sechs Fälle am gerenderten Login (Satz, sichtbare Adresse,
> Mail-Verweis, Demo, Japanisch mit kodiertem Betreff, Arabisch mit
> LTR-Adresse) und sieben in `kontakt.test.ts` (Betreff in allen 34 Sprachen
> unversehrt und nur kodiert, `&` und `#`, App-Name in jedem Betreff, die
> Adresse an genau einer Stelle). Sabotage: sieben Regeln einzeln gebrochen,
> alle rot — eine Lücke dabei gefunden und geschlossen: Die Demo prüfte nur
> den Text der Adresse, nicht, dass sie auch eine Mail öffnet. Drei neue
> Einträge in der Mutationsprobe, 3 von 3 bewacht. Testbestand 5430 → 5443.
> Handbuch `verkuendiger.md` § 1 und die Aufnahme `login.png` nachgezogen;
> deren Aufnahmehöhe steht jetzt auf 860 statt 780.
>
> **Nebenbei gefunden, nicht hier behoben:** In Persisch, Hebräisch und Urdu
> tragen Betreff und Teilen-Text der Einladung noch den alten App-Namen, in
> den Wörterbüchern wie in `send-invite/texte.ts` — als eigene Aufgabe
> vorgeschlagen.

**Wortlaut:** *„auf der login seite muss es einen satz geben, was die app macht:
planen/verwalten der versammlung. und es muss eine kontakt email geben, wo man
hinschreiben kann, wenn man eine neue versammlung anfragen möchte an mich.
email ist: doubrawa@gmx.de"*

**Was es heute gibt:** Die Anmeldeseite (`src/login/LoginScreen.tsx`) zeigt
Logo und Wortmarke „Versammlung.app", das Formular, die Sprachwahl und darunter
einen einzigen Hinweis: `nurMitglieder` („Zugang nur für Mitglieder der
Versammlung", im Demo `demoHinweis`). Wer die Adresse ohne Einladung aufruft,
erfährt weder, wofür die App da ist, noch, an wen er sich wenden kann. Eine
Beschreibung steht nur unsichtbar in `<meta name="description">` (`index.html`,
nur deutsch). Eine neue Versammlung legt allein der Betreiber an
(`scripts/versammlung-anlegen.mjs`) — einen Weg zu ihm nennt die App nirgends.

**Was werden soll:**

1. Unter der Wortmarke **ein Satz, was die App macht:** die Zusammenkünfte
   einer Versammlung planen und die Versammlung verwalten.
2. **Eine Kontaktzeile:** Wer eine neue Versammlung anfragen möchte, schreibt
   an **doubrawa@gmx.de**, als `mailto:`-Link.

**Vor dem Anfangen zu klären:**

- **Wortlaut.** Vorschlag in der Du-Form der übrigen Oberfläche: „Plant die
  Zusammenkünfte deiner Versammlung und verwaltet Aufgaben, Personen und
  Treffpunkte." und „Neue Versammlung anfragen: doubrawa@gmx.de".
- **Übersetzt wie jeder Text:** beide Sätze in `de.ts` und allen 33 Overlays,
  sonst fällt die Seite in 33 Sprachen still auf Englisch zurück. Die Adresse
  selbst gehört **nicht** in die Wörterbücher, sondern einmal als Konstante —
  34 Abschriften liefen beim nächsten Wechsel auseinander.
- **Auch im Demo-Modus?** Vorschlag: ja — wer die Demo ansieht, ist genau der,
  der eine Versammlung anfragen würde.
- **Betreff vorbelegen?** `mailto:…?subject=…` in der Sprache der Oberfläche,
  damit die Anfrage im Posteingang als solche erkennbar ist.
- **Spam:** Die Adresse steht dann öffentlich auf der Seite und im Bundle. Ob
  sie im Klartext stehen darf oder erst beim Anzeigen zusammengesetzt wird,
  entscheidet der Betreiber.
- **`<meta name="description">`** gleich mitziehen, damit Suchmaschine und
  Seite dasselbe sagen.

**Prüfen:** `src/login/login.test.tsx` — Satz und Link sichtbar, in Produktion
und im Demo, `href` mit `mailto:doubrawa@gmx.de`; beide Schlüssel in allen 34
Sprachen. Schriftgrößen wie überall als `calc(px * var(--fs))`. Aufnahme auf
320 px in der größten Schriftstufe und in einer RTL-Sprache: Die Adresse muss
dort links-nach-rechts stehen bleiben (`dir="ltr"` bzw. `<bdi>` am Link), sonst
stellt der Bidi-Algorithmus `@` und Punkt um. Danach die Aufnahme der
Anmeldeseite in `docs/user-guide/` neu erzeugen.

### T114 · Registrieren, wenn es mehrere Versammlungen gibt 🏗 ✅ entschieden, umgesetzt mit T121 (13. Oktober 2026)

> **Entschieden.** Am 11. Oktober mit T121: kein Registrieren und kein
> Passwort, für alle Versammlungen — Konten legt der Admin an oder die
> Übernahme aus New World Scheduler, angemeldet wird nur mit Link. Am
> 13. Oktober der Rest: **Ein Konto gehört zu genau einer Versammlung** (ein
> Konto je Versammlung, kein Umschalter), und **eine neue Versammlung legt der
> Betreiber per Skript an** (`scripts/versammlung-anlegen.mjs`). Umgesetzt wird
> das mit T121 in Phase 8; dort auch die Probe mit zwei Versammlungen unten.

**Wortlaut:** *„es muss noch geklärt werden, wie das mit den registrieren läuft
wenn es mehrere versammlungen gibt."*

**Was es heute gibt:**

- **Registrieren kann jeder**, ohne Code („Konto erstellen" auf der
  Anmeldeseite, `signUp` in `src/lib/supabase.ts`). Das Konto gehört danach zu
  keiner Versammlung und bleibt auf „Code einlösen" stehen (`AppShell.tsx`).
- **Welche Versammlung, entscheidet allein der Einladungscode:**
  `redeem_invite` (`supabase/schema.sql`) legt die Mitgliedschaft in der
  Versammlung des Codes an und verknüpft die Person, für die er erzeugt wurde.
- **Ein Konto, eine Versammlung:** `members.user_id` ist Primärschlüssel, und
  `redeem_invite` antwortet mit `already-member`, sobald das Konto irgendwo
  Mitglied ist. Alle Richtlinien fragen `my_congregation_id()` — ein Wert,
  keine Liste.
- **Eine neue Versammlung legt nur der Betreiber an**
  (`scripts/versammlung-anlegen.mjs`: Versammlung, Planer-Person,
  Standard-Dienste, erster Einladungscode). Wie man ihn erreicht, ist T113.
- **Die Trennung selbst ist nachgewiesen** (T78: zweite Versammlung, alle
  RLS-Tabellen, beide Richtungen). Offen ist nicht die Sicherheit, sondern der
  Ablauf.

**Zu klären:**

- **Der erste Planer einer neuen Versammlung:** bleibt es bei Anfrage →
  Skript → Code an den Koordinator, oder soll eine Versammlung sich selbst
  anlegen können?
- **Registrieren ohne Code:** Soll „Konto erstellen" überhaupt ohne Code gehen?
  Heute entstehen Konten ohne Versammlung, die kein Planer sieht und niemand
  aufräumt — bei mehreren Versammlungen werden es mehr.
- **Wechsel und Doppelmitgliedschaft:** Wer umzieht, braucht heute zuerst das
  Entfernen durch den Planer der alten Versammlung, sonst scheitert der neue
  Code an `already-member`. Soll ein Konto in **zwei** Versammlungen sein
  dürfen (etwa bei Aushilfe in einer fremdsprachigen Versammlung)? Das hieße
  Umschalter in der App und einen anderen Schlüssel in `members` samt aller
  Richtlinien — der größte der möglichen Wege.
- **Was sieht, wer `already-member` bekommt?** Heute nur die Fehlermeldung;
  weder er noch der einladende Planer erfährt, wo das Konto schon hängt (und
  soll es auch nicht ohne Weiteres — das wäre eine Auskunft über eine fremde
  Versammlung).
- **Ist die E-Mail-Bestätigung überhaupt eingeschaltet?** Das entscheidet eine
  Einstellung im Supabase-Projekt (Authentication → Sign In / Providers →
  „Confirm email"), nicht der Quelltext: `signUp` meldet beide Fälle zurück
  (`needsConfirm`), und die App zeigt je nachdem den Hinweis auf die Mail oder
  meldet sofort an. Welcher Fall gilt, steht nirgends — im README stehen bei
  der Einrichtung nur Site URL und Redirect URLs. Ist sie aus, entsteht ein
  Konto mit jeder fremden Adresse, die jemand einträgt; ist sie an, hängt der
  Beitritt an einer Mail, die ankommen muss. Bei mehreren Versammlungen
  betrifft das jeden Neuzugang, also gehört die Antwort ins README, wo die
  übrigen Auth-Einstellungen stehen.

> **Nachgesehen am 4. Oktober 2026 — die Bestätigung ist an.** Die öffentlichen
> Auth-Einstellungen des Projekts (`GET /auth/v1/settings` mit dem anon-Key)
> melden `mailer_autoconfirm: false` und `disable_signup: false`: Wer sich
> registriert, muss erst den Link aus der Mail öffnen, und registrieren kann
> sich jeder, auch ohne Code.
>
> **Daran hängt mehr als der Beitritt.** Ohne eigenen SMTP-Server stellt
> Supabase Auth nur an Adressen aus dem Team des Projekts zu; alle anderen
> scheitern mit „Email address not authorized", und für das ganze Projekt gelten
> 2 Mails pro Stunde (Supabase-Doku „Custom SMTP", nachgelesen am 4.10.2026; mit
> eigenem SMTP zunächst 30, einstellbar). Ist keiner eingetragen, bekäme ein
> Verkündiger weder die Bestätigung noch die Mail für „Passwort vergessen" —
> beide nehmen denselben Weg. `authFehler` in `src/lib/supabase.ts` kennt diese
> Meldung nicht und zeigt sie roh und englisch. Aufgefallen ist das bisher
> nicht, weil Testkonten per Skript schon bestätigt angelegt werden. Ob ein
> eigener SMTP-Server eingetragen ist, zeigt die öffentliche Abfrage nicht, nur
> das Dashboard (Authentication → Emails). Für den Passwort-Reset braucht es
> ihn in jedem Fall, also vor der Inbetriebnahme (T106) — gleich, wie diese
> Frage ausgeht. Ins README gehört die Antwort, sobald der SMTP-Stand feststeht.

**Prüfen, sobald entschieden:** den Ablauf mit zwei Versammlungen einmal ganz
durchspielen — am Testbestand „Probeversammlung Talheim" aus T78 neben der
echten Versammlung: Konto anlegen, Code aus der einen einlösen, Code aus der
anderen versuchen, Konto entfernen, erneut einlösen.

### T115 · Persisch, Hebräisch und Urdu laden noch unter dem alten Namen ein 🔧 ✅ erledigt und deployt (21. September 2026)

> **Umgesetzt.** Sechs Zeichenketten im Wörterbuch und drei Betreffe in
> `send-invite/texte.ts` tragen jetzt „Versammlung.app" — damit nennen alle 34
> Sprachen die App gleich. Der Name bleibt in allen drei Schriften lateinisch,
> wie ihn Arabisch und Türkisch seit dem 20.9. schon tragen und wie es die
> Farbschema-Namen halten.
>
> | | vorher | jetzt |
> | --- | --- | --- |
> | he Betreff | הזמנה: מתכנן הקהילה JW | הזמנה: Versammlung.app |
> | he Teilen | הזמנה למתכנן הקהילה JW: … | הזמנה ל-Versammlung.app: … |
> | fa Betreff | دعوت: برنامه‌ریز جماعت JW | دعوت: Versammlung.app |
> | fa Teilen | دعوت به برنامه‌ریز جماعت JW: … | دعوت به Versammlung.app: … |
> | ur Betreff | دعوت: JW کلیسیا پلانر | دعوت: Versammlung.app |
> | ur Teilen | JW کلیسیا پلانر کی دعوت: … | Versammlung.app کی دعوت: … |
>
> Hebräisch hängt das `ל` mit Maqaf an den lateinischen Namen (`ל-`), wie es
> die Sprache mit Fremdwörtern hält; Urdu behält sein „کی دعوت" und stellt den
> Namen voran, wie Türkisch es tut. Persisch und Urdu haben seither denselben
> Betreff — „دعوت" ist in beiden Sprachen dasselbe Wort, das ist kein Versehen.

**Wie es entstand — und warum eine Suche nach dem alten Namen es nicht
gefunden hätte.** Die Umbenennung vom 20.9. (`b370710`) war eine
Textersetzung „Congregation Planner" → „Versammlung.app" über 34 Wörterbücher.
An `fa`, `he` und `ur` hat sie **keine einzige Zeile** angefasst (`ar` und `tr`
je zwei) — die drei hatten den alten Namen seinerzeit nicht stehen lassen,
sondern *übersetzt*. Wonach ersetzt wurde, stand dort gar nicht. Eine
Umbenennung per Textersetzung ist für jede Sprache blind, die den Namen
übersetzt hat.

**Die Prüfung ist deshalb positiv gedreht** (`src/i18n/produktname.test.ts`):
Welche Schlüssel den Namen tragen, wird aus dem **deutschen** Wörterbuch
abgeleitet — wer dort den Namen nennt, muss ihn in allen 34 Sprachen nennen.
Keine gepflegte Liste, und unabhängig davon, wie der alte Name lautete. Die
Serverseite braucht keine eigene Zeile: `send-invite.test.ts` hält Wörterbuch
und `texte.ts` zeichengenau zusammen, `ui.test.ts` schließt den stillen
Rückfall aufs Deutsche aus. Daneben steht die wörtliche Suche nach dem alten
Namen (`tests/kein-alter-app-name.test.ts`, Bauart von T110) samt der
Gegenprobe, dass `index.html` und das Manifest den Namen tragen — die Stellen,
die keine Sprache kennt. **Gegengeprüft:** beide Proben laufen rot, wenn man
die Änderung zurücknimmt.

**Nachgesehen, was Tests nicht sehen:** die drei Wortlaute mit `dir="rtl"`
gesetzt, neben dem schon ausgelieferten Arabisch. Alle vier brechen gleich um;
der lateinische Name steht dort, wo er hingehört.

> ✅ **Deployt am 21. September, 17:12** — `send-invite` v10. **Nachgewiesen,
> nicht angenommen:** Der laufende Stand wurde mit `functions download` in ein
> Wegwerf-Verzeichnis geholt und gegen das Repo gehalten — `index.ts`,
> `texte.ts`, `_shared/rest.ts` und `_shared/texte.ts` sind zeichengenau
> gleich, und keiner der drei Betreffe trägt noch den alten Namen. Mails gehen
> in allen 34 Sprachen unter „Versammlung.app" hinaus.
>
> **Nebenbei gelernt:** Die CLI bündelt nicht `_shared/` als Ganzes, sondern
> nur, was wirklich importiert wird — `send-invite` lädt weder `planung.ts`
> noch `zuteilungen.ts` herunter. Das beantwortet die Frage, die bei jedem
> Deploy aufkam: Eine Änderung an einem geteilten Modul betrifft genau die
> Functions, die es einbinden, und keine weiteren.

## Aufgenommen am 21. September 2026 — Code-Review der Umbau-Woche (T116)

### T116 · Das Zurücksetzen nahm die Gruppen-Treffpunkte mit 🔧 ✅ erledigt (21. September 2026)

> **Ein Review über die 45 Commits vom 17. bis 21. September** (356 Dateien,
> +15.500/−9.000) — die Woche, in der Datenmodell, Schema und Schreibschicht
> zugleich umgebaut wurden. Zehn Befunde, alle behoben.

**Der eine, der vor dem Produktivgang zählte.** Das Reset-Skript führt
`fs_rules` unter `BEHALTEN` — „der Grundplan beschreibt die Versammlung, nicht
eine Woche". Das stimmte, solange er ein JSONB-Blob war. Seit T105 ist er eine
Zeile je Regel, `fs_rules.grp` zeigt per Fremdschlüssel auf `groups` und ist
`on delete cascade`: Das Skript löscht alle Gruppen und legt sie neu an, und
dazwischen nimmt die Datenbank **jeden Gruppen-Treffpunkt** mit. Übrig blieb
nur der Versammlungstreffpunkt (`grp is null` — dort greift der
zusammengesetzte Fremdschlüssel nicht). `treffpunkte-importieren.mjs` schreibt
den Grundplan ausdrücklich nicht, gemerkt hätte es also niemand: Im nächsten
Reset des Runbooks wären die Treffpunkte aller Gruppen still verschwunden.

*Behoben (Variante 2, vom Betreiber gewählt):* Die Regeln werden auf den
**Gruppennamen** umgeschrieben und gesichert, bevor etwas gelöscht ist —
denselben Weg gehen die Konto-Verknüpfungen seit jeher, samt Sidecar-Datei für
den Teilabbruch. Danach zurück auf die neuen Ids. Eine Gruppe, die es im SQL
nicht mehr gibt, nimmt ihre Regel mit, wird aber genannt.

**Warum der Wächter es nicht sah — und was er jetzt tut.** Er prüft, dass jede
Tabelle in genau einer der drei Listen steht. Eine Kaskade steht in keiner:
Sie leert eine Tabelle, ohne dass das Skript sie anfasst. Er liest jetzt die
Fremdschlüssel aus `schema.sql` und verlangt für jede Kaskade auf eine
gelöschte Tabelle einen Eintrag in `LEEREN`, `NEU_ANGELEGT` oder der neuen
Liste `KASKADIERT` — und dass das Skript zurückschreibt, was dort steht.

**Die übrigen neun:**

| | Befund | Behoben durch |
| --- | --- | --- |
| `data.ts` | `select('*')` hatte die Schema-Prüfung verloren: Fehlt eine Spalte, kam die Zeile ohne sie zurück, und `zeitenAus` warf beim `.slice()` auf `undefined` — an `void loadAndHydrate(…)` vorbei, das keinen `catch` hat. Die App blieb auf „lädt…" stehen, ohne Fehler und ohne Offline-Stand. | Spalten wieder ausgeschrieben (aus dem Typ abgeleitet); `zeitenAus` fällt je Feld auf die Vorgabe zurück |
| `data.ts` | `saveFsRules` löschte alles, was nicht in der eigenen Liste stand — also auch die Regel, die ein zweiter Planer gerade angelegt hatte. Ohne Fehler, auf beiden Bildschirmen unbemerkt. | löscht nur noch, was **dieser** Planer entfernt hat; der Bündler sammelt die Streichungen über ein `merge` |
| `rechte.ts` | Kein einziger Test, obwohl die Funktion entscheidet, wer die Personenliste öffnet — und `ALLE` ist eine Abschrift des Typs `Screen`, bei der ein vergessener Eintrag den Bildschirm für **alle** unerreichbar macht | `rechte.test.ts`, zweimal mutationsgeprüft |
| `fs.ts` | Beim Prüfen aufgefallen: Die Mutationsprobe meldete den Wächter in `fsGruppeEntfernen` als unbewacht. Der Test übergab `''`, und darauf passt seit dem Wechsel auf `grp: null` keine Regel mehr — er lief mit und ohne Wächter durch | geprüft wird `null`, und das ist der Fall, der zählt: ohne den Wächter verschwänden **alle** Versammlungstreffpunkte, weil eine Gruppe gelöscht wurde |
| `versammlung-anlegen.mjs` | `zeitSpalten` nahm `„2 25:99"` an; der Abbruch kam erst aus PostgreSQL, in einer Meldung ohne den Schalter | Bereichsprüfung, Stunde wird aufgefüllt |
| `persist.ts` (+ Test) | Kommentar: `fs_rules` sei ein Blob ohne Fremdschlüssel, die Datenbank räume nichts | richtiggestellt |
| `helpers.ts` | `zuteilungsLabel` nannte `eigeneRolle` als Baustein — seit T104 gelöscht | richtiggestellt, mit dem Warum |
| `langs.ts` | `JW_TO_CONG` als Umsetzung an der Datenbankgrenze beschrieben — die Sprache ist auf beiden Seiten ein Code | richtiggestellt |
| `edge-parity.test.ts` | prüfte noch die Begleiter-Beschriftung „mit X" und kombinierte sie im Fixture mit `bereichsKey: 'schulungPartner'` — eine Form, die keine Stelle mehr erzeugt | geprüft wird das Paar Schüler/Partner |

**Zwei Dinge, die das Review über sich selbst gelernt hat.** Erstens: Fünf der
zehn Befunde sind veraltete Kommentare aus dem Speicher-Umbau, und das ist
kein Kosmetikum — der in `persist.ts` hat beim Lesen den Blick von der Kaskade
weggeführt. Zweitens: Das Umhängen dieses Kommentars ließ zwei Anker der
Mutationsprobe verrosten, und die Ankerprüfung aus T112 hat es sofort
gemeldet. Beide neu verankert und nachgemessen — alle acht Regeln um das
Löschen einer Gruppe sind bewacht.

**Nicht beanstandet, obwohl verdächtig** (damit die Nullbefunde nicht als
Lücke durchgehen): die RLS-Abdeckung aller 16 Tabellen (der erste Eindruck
täuschte, `schema.test.ts` erzwingt sie), die Übereinstimmung von
`persons_name_eindeutig` mit `namensSchluessel` bis in den Leerraum, die
ersatzlose Entfernung von `eigeneRolle` (in `7a5d9f5` begründet), die
Erinnerungs-Grenzen (Reducer und Datenbank klemmen gleich, `send-reminders`
nimmt sie sortiert), `erlaubteScreens` gegen die alte Bedingung
(wahrheitswertgleich), sowie `MinutenFeld`, `dashTimeline`, `changedSlotKeys`,
`allePlaetze`, `schluesselTeile` und `gemeinsam.mjs`.

---

## Aufgenommen am 25. September 2026 — Durchsicht des ganzen Repos (T117, T118)

### T117 · Eine Verhinderung erreichte nie einen Planer 🔧 ✅ erledigt (25. September 2026)

> **Eine Durchsicht des ganzen Repos am 24. und 25. September**, Vorgabe des
> Betreibers: „such und fixe fehler, finde fehler in der ui oder lücken in der
> bedienung, prüfe die texte und übersetzung und finde lücken in den tests".
> Gelesen wurde der gesamte Produktivcode, das Schema, die fünf Functions und
> die Handbücher; dazu eine Klickprobe im Dev-Server als Planer und als
> Verkündiger. Acht Befunde behoben, acht offen gehalten (T118).

**Der eine, der zählte.** „Ich kann nicht" in den Aufgaben versprach im Toast
„der Koordinator wird informiert" — und kein Koordinator hat je etwas erfahren.
`persist.ts` suchte die Empfänger im Client: `next.members.filter((m) =>
m.planner)`. Ein Verkündiger sieht in `members` aber nur die eigene Zeile
(`members_select`), die Liste war leer, und `insertNotifications` brach über
einer leeren Liste still ab. Der Test blieb grün, weil dem Fixture ein Planer
beilag — der Stand des Planers, nicht der des Verkündigers. Der Zweig in
`notifications_insert`, der jedem Mitglied das Schreiben von `verhindert` an
Planer erlaubte, war damit seit T89 nie erreichbar.

*Behoben:* Die Empfänger bestimmt die Datenbank. `notify_planners(kind,
subject, message)` (security definer) legt je Planer der eigenen Versammlung
eine Zeile an; ein Nicht-Planer darf darüber nur eine Verhinderung melden,
Import und „Plan gesendet" bleiben Planern. Jede lokal entstandene Mitteilung
läuft seither über `notifyPlanners()`, der Verkündiger-Zweig der Richtlinie ist
gestrichen. Der Fanout-Test läuft ohne Mitglieder, `schema.test.ts` bewacht die
Function, zwei Anker der Mutationsprobe zeigen auf sie (beide gemessen).

**Nachzuziehen beim Betreiber:** Die Function und die Richtlinie stehen nur in
`schema.sql`. Bis sie im SQL-Editor angelegt sind, schlägt jede lokale
Mitteilung mit dem Speicherfehler-Toast fehl — `schema.sql` erneut ausführen
(idempotent) oder nur den Block `notify_planners` samt `notifications_insert`.
✅ Am 25. September erledigt: `schema.sql` neu ausgeführt.

**Die übrigen sieben:**

| | Befund | Behoben durch |
| --- | --- | --- |
| `AppShell.tsx` | Ein Planer in einer Versammlung ohne Personen und Wochen hing auf „Versammlung ist noch leer, wende dich an einen Koordinator" — er war der Koordinator, und Import wie Personen lagen hinter dem Hinweis | der Hinweis gilt nur Verkündigern; Test in `shell.test.tsx` |
| `PersonDetail.tsx` / `personen.css` | Die Meldung „Diesen Namen trägt bereits …" hatte keine einzige CSS-Regel und stand als schlichter Absatz hinter dem E-Mail-Feld | Regel in der Weinfarbe der Fehlerkästen, Meldung direkt unter dem Nachnamen |
| `RecoveryScreen.tsx` | „Neues Passwort setzen" zeigte eine ungestaltete Zeile „JW" statt des Logos (Rest des Prototyps) | Logo; der Pfad steht einmal in `lib/logo.ts` statt in drei Kopien |
| `de.ts` + 33 Overlays | Toast „Zugeteilt · Mitteilung gesendet", obwohl Zuteilen seit T99 nichts sendet | „Zugeteilt · noch nicht gesendet" in 34 Sprachen, das Verb je Sprache wie in „Zuletzt gesendet" |
| `de.ts` | „Einladung zum Versammlung.app" | „zu" |
| `README.md` | versprach eine Erstbefüllung mit Demo-Daten (weg seit dem 13. August) und `congregations.settings` (weg seit dem 17. September); `demo.ts` heißt `testdaten.ts` | richtiggestellt |
| fünf Stylesheets | sieben Regeln für Klassen, die kein Bildschirm mehr setzt (`mem-inv-form`, `prog-lang-hint`, …) | gestrichen — und `tests/css-klassen.test.ts` hält seither beide Richtungen über den ganzen Bestand: jede `className`-Literal hat eine Regel, jede Regel einen Leser (fünf Marken für Tests stehen in einer Liste, die sich selbst prüft) |

**Geprüft, kein Mangel:** der Absage-Ablauf, Arabisch mit dunklem Schema,
alle Bildschirme der Klickprobe ohne Konsolenfehler; `s89Hauptsaal` ist der
einzige tote Wörterbuch-Schlüssel (siehe T118).

### T118 · Offene Befunde der Durchsicht 🔧 ✅ erledigt (25. September 2026)

Acht kleine Punkte aus T117, am selben Tag abgearbeitet (Vorgabe des
Betreibers: „mach die acht Punkte auch noch"):

| | Befund | Behoben durch |
| --- | --- | --- |
| `persist.ts` (`confirmTask`) | Sagt jemand einen Hilfsdienst ab und bestätigt später doch, blieben die „Ersatz gesucht"-Zeilen in den Glocken der Angepingten stehen; nur `take` räumte sie ab | dritte Aktion `withdraw` in `substitute` (dieselbe Grenze wie `seek`: der Eingeteilte oder wer abgesagt hat), Client `substituteWithdraw()` beim „Doch bestätigen" nach einer Absage; vier Function-Tests, zwei Anker der Mutationsprobe. Die Function ist am 25. September neu deployt. |
| `persist.ts` (`updateCongregation`) | Eine Zeitänderung schrieb die Endzeit aller geladenen Wochen sofort, ungebündelt — Stunde und Minute sind zwei Felder, also zweimal bis zu 52 Anfragen | `updateCongregation` in `GEBUENDELT`: jede Woche geht einmal hinaus, mit dem letzten Stand |
| `reducer.ts` (`removePerson`) | Abwesenheiten der gelöschten Person blieben mit toter `personId` im Zustand — und in der Datenbank, die nur die Person nullt | der Reducer nimmt sie mit, `persist.ts` löscht die Zeilen; zwei Anker |
| `LoginScreen.tsx` | „Passwort vergessen" ohne Adresse zeigte nur den Toast „E-MAIL" | `resetMailFehlt` („Bitte zuerst deine E-Mail-Adresse eintragen") in 34 Sprachen |
| `KontoCard.tsx` | Der Einladen-Hinweis beschrieb nur den mailto-Weg | `einladenHintMail` nennt beide Wege (Versand über `send-invite`, sonst das Mail-Programm), 34 Sprachen |
| `public/sw.js` | `FONT_HOSTS` und der Google-Fonts-Zweig, der seit den eigenen Schriften nie mehr traf | gestrichen; `service-worker.test.ts` hält fremde Schrift-Hosts draußen |
| `de.ts` | `s89Hauptsaal`, toter Schlüssel in 34 Sprachen | gestrichen; `bible-books.test.ts` hält fest, dass es nur noch `auxHauptsaal` gibt |
| `testdaten.ts` | Demo-Aufgaben mit festem Chip „in 4 Tagen" neben festem Datum | `at` aus dem Demo-Datum, der Countdown rechnet gegen das echte Heute; das Feld `MyTask.chip` (nur Demo) ist weg |

Die Idee einer Start-Karte „N Verhinderungen diese Woche" bleibt eine Idee.

## Aufgenommen am 26. September 2026 — Sperrklinke (T119)

### T119 · Die Sperrklinke meldete „aufgeräumt", ohne gemessen zu haben 🔧 ✅ erledigt (26. September 2026)

> **Behoben, samt einer zweiten Lücke derselben Sorte.**
> `scripts/check-index-access.mjs` sucht tsc jetzt so, wie `npx` es sucht
> (`werkzeugPfad()` in `gemeinsam.mjs`: von der Wurzel aus aufwärts bis zum
> ersten `node_modules` mit TypeScript, dann dessen `bin`), und zählt nur
> Meldungen eines tsc, das auch geprüft hat
> (`tscBefund()`). Verworfen wird ein Lauf, wenn tsc nicht startet oder
> abgebrochen wird, wenn Node auf stderr „Cannot find module" meldet, wenn tsc
> mit einem Wert ≠ 0 endet, ohne eine einzige Meldung zu einer Datei — und
> wenn irgendwo ein Syntaxfehler steht. Der Lauf endet dann mit 2 statt 1, sagt
> „Nichts gemessen — die Grundlinie bleibt, wie sie ist." und schreibt auch mit
> `--update` nichts.
>
> **Die zweite Lücke:** Ein Syntaxfehler in einer einzigen Datei lässt tsc die
> Typprüfung im **ganzen** Projekt auslassen. Gemessen: `const = 1` an
> `hydrate.test.ts` gehängt ergab „Aufgeräumt — 4 → 2, alle anderen → 0" und
> die Bitte, `--update` zu fahren. In der CI fängt `npm run lint` das vorher
> ab, ein Lauf von Hand nicht. Welche Codes als Syntaxfehler gelten, ist an
> Parser und Scanner von TypeScript 6.0 gemessen: 1000–1999, 17000–17999 und
> 17 Einzelgänger. Einen ganzen 18000er-Block darf die Liste nicht nehmen —
> TS18048 („possibly 'undefined'") ist genau die Meldung, die die Sperrklinke
> zählt. Zwei der Einzelgänger kommen allein vor: Ein nicht geschlossener
> JSX-Tag meldet nur TS17008, zwei JSX-Wurzeln nebeneinander nur TS2657.
>
> **Damit es nicht wieder still passiert:** `scripts/check-index-access.test.ts`
> stellt jeden Fall mit gemessenen Ausgaben nach, ohne tsc zu starten, und hält
> die Liste der Syntax-Codes gegen das installierte TypeScript — bringt ein
> Update einen neuen Parserfehler, wird die Probe rot. Jede Wache ist per
> Gegenprobe geprüft (alte Entscheidung, alter fester Pfad, Syntax-Wache aus,
> nur TS1xxx, ein ganzer 18000er-Block): Jedes Mal werden genau die passenden
> Fälle rot. Die Pfadsuche prüft seit der Zusammenführung
> `scripts/werkzeug-pfad.test.ts` — mit dem alten festen Pfad werden dort 4
> von 7 Fällen rot.

**Gefunden am 26. September 2026** in einem Worktree der Desktop-App
(`.claude/worktrees/<name>`): `npm run typecheck:index` meldete für alle 32
Dateien der Grundlinie „Aufgeräumt — bitte die Grundlinie nachziehen", jede
„N → 0". Gemessen hatte es nichts. Das Skript startete tsc über den festen Pfad
`<wurzel>/node_modules/typescript/bin/tsc`, und ein Worktree hat kein eigenes
`node_modules` mit Paketen: `npx` findet sie durch Hochwandern im
Hauptcheckout, der feste Pfad nicht. Node starb an „Cannot find module" mit
Rückgabewert 1, das Skript sah nur nach, ob der Prozess **startete**, und null
gezählte Meldungen hießen „aufgeräumt". Ein `--update` darauf hätte die
Grundlinie geleert; im Hauptcheckout wären danach alle 32 Dateien „neu"
gewesen, die CI rot, und kein Deploy wäre mehr durchgegangen.

**Prüfen:** `npm run typecheck:index` im Worktree → „noUncheckedIndexedAccess:
642 Meldungen in 32 Dateien — unverändert." Einen Syntaxfehler in eine Datei
der Grundlinie setzen → Abbruch mit 2 samt der Zeile des Fehlers, die
Grundlinie bleibt unverändert.

**Dieselbe Sorte in der Mutationsprobe:** Sie startete vitest über einen ebenso
festen Pfad und wertete jeden Rückgabewert ≠ 0 als „rot" — im Worktree bekam
so jede Regel „bewacht (unbekannt, 0s)". Behoben im Branch
`claude/intelligent-herschel-fda09f`: vitest über dieselbe Pfadsuche
`werkzeugPfad()`, und ein Lauf ohne vitest-Zusammenfassung („Test Files")
heißt „NICHT GEMESSEN", Abbruch mit 2 — erst **nachdem** die Mutation
zurückgeschrieben ist; bis dahin ließ ein Startfehler sie im Quelltext stehen.
Dort sind am 26. September 2026 auch die beiden Fassungen dieser Sperrklinke
zusammengeführt worden.

**Nachgeschärft im Branch `claude/ecstatic-hamilton-300d3d`:** Die
Entscheidung steht jetzt in der reinen `testlaufBefund(lauf)`, und
`scripts/mutationsprobe.test.ts` stellt jeden Fall mit gemessenen Ausgaben
nach, ohne vitest zu starten — auch farbig, wie im eigenen Terminal. Gewertet
wird nur, wo die Summenzeilen samt Gesamtzahl dastehen; „Cannot find module"
nennt den Grund nur ohne sie, denn vitest schreibt seinen Fehlerbericht selbst
nach stderr, und ein Test, der an einem fehlenden Modul scheitert, ist ein
gewöhnliches Rot. Dazu **eine Minute Frist je Test**: Unter Last rissen die
Proben, die den Quelltext lesen, die fünf Sekunden von vitest, und `--bail=1`
schrieb ihnen die gerade gebrochene Regel gut — `kontakt-betreff-kodiert` galt
als bewacht von `tests/kein-alter-app-name.test.ts`, mit der Frist ist es
`src/login/kontakt.test.ts`.

## Aufgenommen am 3. Oktober 2026 — Pläne der Versammlung (T120)

### T120 · Pläne der Versammlung — Navigation nach Themen und feste Vorlagen 🏗 ✅ erledigt (3. Oktober 2026)

Der Betreiber braucht einen Bereich für Pläne, die über einzelne Wochen
hinausgehen. Sein Beispiel: Der Dienstaufseher besucht reihum die
Predigtdienstgruppen und leitet in der Besuchswoche einen Treffpunkt der
Gruppe. Entworfen auf einer Design-Canvas (privat,
https://claude.ai/artifact/NuR4hifSAQ1ioi3yMTZgzY), entschieden am 2. und
3. Oktober 2026:

- **Feste Vorlagen**, kein freier Baukasten: Gruppenbesuche, Öffentliches
  Zeugnis, Rednerplan auswärts, Saal & Außenanlage, Familien reihum.
- **Hauptmenü nach Themen** (Variante C von drei gezeichneten): Start · Meine
  Aufgaben · *Versammlung*: Zusammenkünfte · Predigtdienst · Weitere Pläne ·
  *Verwaltung*: Personen · Einstellungen (nur Admins). „Programm" und „Planen"
  fallen als Menüpunkte weg; jedes Thema hat oben den Schalter
  **Ansehen/Planen**. Das Profil öffnet der Namensblock unten. Anlass: „Pläne"
  stand im Menü direkt unter „Planen".
- **Jeder Plan steht bei seinem Thema** als Reiter: Gruppenbesuche und
  Öffentliches Zeugnis unter Predigtdienst, Redner auswärts unter
  Zusammenkünfte, der Rest unter Weitere Pläne.
- **Konflikte aus Plänen** zeigt die Planungs-Karte auf Start in einem eigenen
  Abschnitt — unabhängig vom Vier-Wochen-Fenster, weil ein Plan-Konflikt
  Monate voraus liegen kann.

**Phasen**, jede für sich lauffähig:

1. **Navigation nach Themen.** Menü wie oben, der Schalter Ansehen/Planen auf
   beiden Themen. Intern bleiben die Bildschirme `programm`/`planen` und die
   Reiter: Das Thema ergibt sich aus dem Reiter (`fs` = Predigtdienst), der
   Schalter aus dem Bildschirm. So bleiben Push-Links (`#go=planen`) und die
   Sprünge der Planungs-Karte gültig. Der Grundplan der Treffpunkte zieht aus
   den Einstellungen nach Predigtdienst › Planen; der Gruppenaufseher braucht
   die Einstellungen danach nicht mehr. „Meine Aufgaben" heißt für alle gleich.
2. **Gruppenbesuche des Dienstaufsehers.** Vorher am od messen, wie oft und wie
   der Besuch abläuft. Datenmodell und Tabelle für Pläne, Reiter im
   Predigtdienst, reihum verteilen (überspringt Wochen ohne Gruppentreffpunkt,
   etwa den 1. Samstag). Der Besucher wird Leiter des Gruppentreffpunkts —
   Zusage, Erinnerung und „Plan senden" laufen über den Treffpunkt. Wochen,
   die noch nicht geladen sind, werden vorgemerkt und beim Import eingetragen.
   Konflikte: Leiter mit Zusage, Abwesenheit. Abschnitt „Pläne" auf Start.
3. **Öffentliches Zeugnis:** feste Termine, mehrere Plätze, selbst eintragen;
   eine Aufgabe mit Zusage, Erinnerung (Edge Functions) und „Plan senden".
4. **Redner auswärts** unter Zusammenkünfte, mit Prüfung auf Doppelbelegung
   in der eigenen Zusammenkunft.
5. **Weitere Pläne:** Saal & Außenanlage, Familien reihum — reine
   Ankündigungen.

**Prüfen (Phase 1):** Als Verkündiger: Start · Meine Aufgaben · Zusammenkünfte
· Predigtdienst, kein Schalter. Als Admin dazu „Verwaltung" und der Schalter;
Ansehen ↔ Planen behält Woche und Reiter. Als Gruppenaufseher: Planen nur im
Predigtdienst, dort auch der Grundplan seiner Gruppe; keine Einstellungen.
`#go=planen` aus einem alten Push landet weiter in Planen.

**Stand Phase 1 (3. Oktober 2026) — umgesetzt, Commit `ad08902` (Branch
`claude/t120-themen-navigation`):**

- Menü in Abschnitten (`SidebarNav`, `NavAbschnitt`); der Namensblock unten ist
  ein Knopf zum Profil. „Weitere Pläne" kommt erst mit Phase 5 ins Menü —
  vorher stünde dort eine leere Seite.
- `ThemaKopf`: Titel des Themas und der Schalter, nur wer das Thema planen darf
  (`darfPlanen` in `data/rechte.ts`). Der Schalter nimmt das Thema mit.
- Reducer: `navigate` trägt optional ein `thema` (Predigtdienst → Reiter `fs`,
  zurück → die Zusammenkunft der Woche). Der Gruppenaufseher landet beim Planen
  ohne Thema im Predigtdienst, mit dem Thema Zusammenkünfte beim Ansehen.
  `planModus` merkt sich das zuletzt gewählte Planen — das Ansehen eines Themas,
  das man nicht planen darf, setzt es nicht zurück.
- Predigtdienst › Planen hat die Reiter **Treffpunkte** und **Grundplan**
  (`fsBereich`, Aktion `setFsBereich`). Der Grundplan steht ohne Wochenstreifen
  da, auch solange keine Woche geladen ist. `FsRulesPanel` samt CSS liegt unter
  `planen/`; der Gruppenaufseher sieht keine Einstellungen mehr.
- „Alles zugeteilt" auf der Planungs-Karte öffnet die Zusammenkünfte, nicht den
  zuletzt angesehenen Predigtdienst.
- Neue Schlüssel in allen 34 Sprachen (`navZusammenkuenfte`, `navVerwaltung`,
  `ansehen`, `fsTreffpunkteTab`, `fsGrundplan`, `fsGrundDesc` neu),
  `navProgramm`/`navPlanen` entfernt.
- Mutationsprobe: drei neue Einträge (Gruppenaufseher ohne Personen, ohne
  Einstellungen, plant nur den Predigtdienst) — 3/3 bewacht; dazu der zum
  Nachladen unten.
- **Befund beim Gegenlesen:** Ein stilles Nachladen (nach „Plan senden", aus
  der Glocke) setzte den Planer aus dem Predigtdienst auf die nächste
  Zusammenkunft. Der Schutz hing an der eigenen Reiterwahl (`terminGewaehlt`),
  und die gab es bis T120 auf dem einzigen Weg dorthin — das Menü führt ohne
  sie hin. Jetzt lässt `zurNaechstenZusammenkunft` den Predigtdienst selbst
  stehen, und das Abmelden setzt den Reiter zurück. Mutationsprobe-Eintrag
  `nachladen-laesst-predigtdienst-stehen`, bewacht.
- Nebenbefund: `PlanenScreen.test.tsx` und `zusage-ampel.test.tsx` suchten „die
  mittlere Woche" über `.week-page`, das nur die Nachbarn tragen — der Selektor
  traf nie und fiel auf den ganzen Streifen zurück (in `ProgrammScreen.test.tsx`
  am 21.9. behoben, hier nachgezogen).
- Handbücher und alle 18 Handbuchbilder neu.

Bewusst offen: Die Rollenzeile des Gruppenaufsehers sagt weiter „Verkündiger";
`ohneGruppeHint` spricht von „im Programm" (verständlich, eine Änderung hieße 34
Übersetzungen ohne Gewinn). — ✅ Beides am 5.10.2026 nachgezogen (siehe unten,
„Die bewusst offenen Punkte, einzeln entschieden").

**Stand Phase 2 (3. Oktober 2026) — Gruppenbesuche, umgesetzt:**

- **Gemessen** am od Kap. 5 (WOL 1102014935) Abs. 36: Der Dienstaufseher besucht
  **jeden Monat an einem Wochenende eine andere Gruppe** (kleine Versammlungen:
  jede Gruppe zweimal im Jahr) und leitet dann ihre Zusammenkünfte für den
  Predigtdienst; Abs. 41: Der Gruppenaufseher kündigt den Besuch an. Die
  Canvas sagte „alle 4 Wochen" — gebaut ist **monatlich**. „Dienstaufseher" in
  allen Sprachen aus Abs. 33/36; fa/ur haben kein od auf WOL, dort über die
  WOL-Suche belegt (fa „سرپرست خدمت", ur „خدمتی نگہبان", je >120 Treffer).
- **Datenmodell:** Tabelle `gruppenbesuche`, eine Zeile je Besuch (Woche als
  Montag, Gruppe und Besucher als Fremdschlüssel, `unique (congregation_id,
  woche, grp)`), RLS: lesen alle, schreiben nur Planer. **Muss in Supabase
  eingespielt werden** (`schema.sql` erneut ausführen — idempotent, kein
  Neuaufbau). Bis dahin lädt die App ohne Besuche; Speichern meldet den
  Schreibfehler.
- **Kein eigener Aufgabentyp:** Der Besucher wird Leiter der Treffpunkte der
  Gruppe in der Besuchswoche (`data/gruppenbesuche.ts`). Zusage, Erinnerung,
  „Plan senden" und „Zuteilung zurückgezogen" laufen über den Treffpunkt —
  Edge Functions unverändert. Ein anderer Leiter wird nur mit „Übernehmen"
  verdrängt; Entfernen gibt den Platz frei, wo der Besucher ihn hält.
- **Vorgemerkt:** Wochen, die noch nicht importiert sind, nennen den Treffpunkt
  laut Grundplan; `addImportedWeek` trägt den Besuch ein. Wochen, die per
  Skript statt in der App importiert werden, zeigen den Besuch als „Der
  Treffpunkt hat noch keinen Leiter" mit „Eintragen".
- **Reihum verteilen:** sechs Monate, je Monat ein Besuch, Warteschlange nach
  „am längsten nicht besucht", erste passende Woche (überspringt den ersten
  Samstag mit Versammlungstreffpunkt, Abwesenheiten, Wochen mit Besuch).
- **Oberfläche:** Predigtdienst › Planen › Gruppenbesuche (nur Planer), Ansehen
  › Gruppenbesuche für alle, sobald einer ansteht (eigene Gruppe mit
  Treffpunkt, darunter alle). Marke „Besuch des Dienstaufsehers" am
  Treffpunkt; Konflikte auf der Planungs-Karte der Startseite, ohne
  Vier-Wochen-Fenster. Die Ansicht der Gruppe nennt den Besucher nur, wenn er
  eingetragen oder vorgemerkt ist.
- 29 neue Schlüssel in 34 Sprachen; Mutationsprobe um sechs Regeln ergänzt,
  6/6 bewacht; Handbücher und zwei neue Handbuchbilder.

Bewusst offen (Phase 2): kein wählbarer Rhythmus („jede Gruppe zweimal im
Jahr" geht über Entfernen einzelner Besuche); kein Ausdruck des Besuchsplans
(✅ seit 5.10.2026 abends);
„Woche ändern" heißt entfernen und neu anlegen.

**Stand Phase 3 (3. Oktober 2026) — Öffentliches Zeugnisgeben, umgesetzt
(Branch `claude/t120-oeffentliches-zeugnis`):**

- **Gemessen:** Der Begriff heißt „Öffentliches Zeugnisgeben", nicht
  „Öffentliches Zeugnis" (Canvas) — od Kap. 9 (WOL 1102014939) Abs. 47 in jeder
  Sprache, fa/ur über die WOL-Suche. *Unser Königreichsdienst* November 2013
  Abs. 7–8: Die Ältestenschaft organisiert Stände und Trolleys, „immer am
  selben Ort, am selben Wochentag und zur selben Uhrzeit"; November 2014 Abs. 2:
  am Trolley wenigstens einer, am Infostand immer zwei.
- **Datenmodell:** `oz_termine` (die Regel: Wochentag, von–bis, Ort, Plätze
  1–6) und `oz_eintraege` (eine Zeile je Person und Schicht, `selbst`).
  Schichten werden nur gerechnet, ein Vierteljahr ab dieser Woche. Der Trigger
  `oz_platz_pruefen` prüft beim Einfügen Wochentag und freie Plätze unter einer
  Sperre auf dem Termin. RLS: lesen alle; Planer schreiben alles; ein Mitglied
  trägt nur sich selbst ein (mit Aufgabenbereich `zeugnis`, als `selbst`) und
  nur sich selbst aus. **Muss in Supabase eingespielt werden** (`schema.sql`
  erneut ausführen).
- **Eine Aufgabe mit eigenem Schlüssel** `oz|<Montag>|<Eintrag>`;
  `task_gehoert_mir` prüft ihn an der Zeile (ohne den Zweig liefe die Form als
  „unbekannt" durch). Selbst eingetragen heißt zugesagt, zugeteilt wartet auf
  Bestätigung. **Absagen gibt den Platz frei** und meldet den Planern eine
  Verhinderung mit Tag und Ort. Nimmt der Planer einen zugesagten Eintrag, geht
  der Entzug über den bestehenden Weg.
- **Edge Functions:** `send-plan` mit der Aktion `zeugnis` (alle kommenden
  Schichten, nur Zugeteilte; der Versand ist mit der Woche geteilt,
  `versenden`), `send-reminders` erinnert Zugeteilte. **Deploy nötig:**
  `send-plan` und `send-reminders`.
- **Oberfläche:** Predigtdienst › Planen › Öffentliches Zeugnisgeben (Termine,
  automatisch zuteilen und leeren, Konflikte, freie Plätze, Schichten, Plan
  senden); beim Ansehen für alle, sobald es Termine gibt (Eintragen,
  Bestätigen, Absagen). Vier Wochen offen, „Weitere Wochen" für das Vierteljahr.
- **Automatisch zuteilen** füllt die freien Plätze des Vierteljahrs; wer am
  wenigsten hat — im Zeitraum und im geladenen Vierteljahr davor —, kommt
  zuerst. „Leeren" nimmt nur Zugeteiltes, das noch kommt.
- 23 neue Schlüssel in 34 Sprachen; `OZ_WORD` in `translate-data.ts` hält
  Glocke und Push in der Sprache des Lesers. Mutationsprobe um zehn Regeln
  ergänzt, 10/10 bewacht; Handbücher und zwei neue Handbuchbilder.
- **Befunde nebenbei:** `DAUERHAFT` in `persist.test.ts` war eine Liste von
  Hand und ihr fehlten seit Phase 2 die Gruppenbesuche — jetzt am Ladeumfang
  (`HydratePayload`) abgelesen. Und die Verhinderungs-Meldung eines
  Treffpunkt-Leiters trug die Rolle in der Sprache des Absagenden (ein
  deutscher Planer las „Field service meeting conductor"); jetzt kanonisch
  `FS_LEITER`, Test `absage-kanonisch.test.ts`.

- **Planungs-Karte auf Start** (Nachtrag, auf Wunsch des Betreibers): eine
  Zeile „Öffentliches Zeugnisgeben", sobald dort etwas zu tun ist — Konflikte
  im Vierteljahr, freie Plätze der vier offenen Wochen, „Plan senden"
  (`ozStand`; dieselbe Rechnung `ozFreieSchichten` wie das Banner beim Planen).
  Mutationsprobe um zwei Regeln ergänzt; zwei Anker der Karte nachgezogen
  (`sendenMoeglich` steht jetzt einmal für beide Zählungen).

Bewusst offen (Phase 3): Die Zeitleiste im Personen-Detail nennt die Einträge
nicht; kein Ausdruck des Schichtplans; eine Änderung von Uhrzeit oder Ort eines
Termins benachrichtigt die Eingetragenen nicht. (✅ Alle drei am 5.10.2026
abends gebaut.) Die Mitgliedsrechte-Probe
(`scripts/mitgliedsrechte-probe.mjs`) misst die neuen Richtlinien seit dem
3.10.2026 (Fälle 13–21, siehe Nachtrag nach Phase 5) — gelaufen am selben
Tag, alle wie erwartet.

**Stand Phase 4 (3. Oktober 2026) — Redner auswärts, umgesetzt (Branch
`claude/t120-redner-auswaerts`):**

- **Gemessen:** Einen Namen für den Plan nennen die Schriften nicht; od Kap. 7
  Abs. 14 kennt nur das Gegenstück, die Redner aus umliegenden Versammlungen.
  „Redner" ist dasselbe Wort wie am Vortragsplatz (`ROLE_OWN_SPEAKER`, in
  `translate-data.ts` seit je übersetzt; ein Test hält `VA_ROLLE` gleich).
- **Datenmodell:** `vortraege_auswaerts`, eine Zeile je Vortrag (Tag, Uhrzeit,
  Versammlung, Nummer 1–999, Redner als Fremdschlüssel). RLS: lesen nur Planer
  und der Redner selbst, schreiben nur Planer. Ein Konto ohne Planerrecht
  bekommt also nur die eigenen Vorträge. **Muss in Supabase eingespielt
  werden** (`schema.sql` erneut ausführen).
- **Eine Aufgabe mit eigenem Schlüssel** `va|<Montag>|<Vortrag>`;
  `task_gehoert_mir` prüft Redner **und** Woche an der Zeile. Ein anderer
  Redner nimmt die Zusage nicht mit (`ohneVerwaisteVortragsZusagen`); war sie
  bestätigt, erfährt der alte Redner es sofort. „Ich bin verhindert" lässt den
  Vortrag stehen und meldet den Planern Tag und Versammlung.
- **Doppelbelegung in beide Richtungen:** Der Plan nennt Redner, die an dem Tag
  abwesend oder in der eigenen Zusammenkunft eingeteilt sind (mit ihren
  Rollen). Die Zusammenkunft nennt den Redner auswärts mit eigenem Grund
  („hält an diesem Tag einen Vortrag auswärts"); Auto-Zuteilung, Ersatzsuche,
  Zuteilungs-Blatt und Engpass-Banner zählen ihn als nicht verfügbar
  (`nichtVerfuegbar` in `absence.ts`). Geprüft wird der Tag, nicht die Uhrzeit.
- **Edge Functions:** `send-plan` mit der Aktion `auswaerts` (alle kommenden
  Vorträge mit Redner, Versand geteilt mit der Woche); `send-reminders`
  erinnert den Redner. **Deploy nötig:** `send-plan` und `send-reminders`.
- **Oberfläche:** Zusammenkünfte › Planen › **Redner auswärts** (für Planer
  immer, mit der Zahl der Konflikte am Reiter; Monat für Monat, Redner wählen,
  ✕, Formular, „Plan senden"); beim Ansehen, sobald ein Vortrag ansteht (DU,
  Bestätigen, Ich bin verhindert). Die Planungs-Karte auf Start hat eine Zeile
  dafür. „Meine Aufgaben", Glocke und Push nennen „Redner · Sonntag, … · Vers.
  …".
- 11 neue Schlüssel in 34 Sprachen; Mutationsprobe um zehn Regeln ergänzt;
  Handbücher und zwei neue Handbuchbilder.
- **Befund beim Messen:** Die Mutationsprobe meldete zuerst „10/10 bewacht" —
  acht davon „durch `reducer.test.ts`". Der Ausgangsstand war rot (eine
  textuelle Probe in `reducer.test.ts` fand `absences` nicht mehr, weil
  `withDerivedTasks` den Zustand an einen Helfer weiterreichte). Die Probe
  prüft keinen grünen Ausgangsstand; jede Mutation zählte deshalb als bewacht.
  Behoben, indem der Helfer die Felder einzeln bekommt; danach erneut gemessen.
  **Seither prüft die Probe das selbst** (`waechterBefund`): Jeder gemeldete
  Wächter läuft einmal je Durchgang allein **ohne** Mutation (1–3 s je Datei,
  statt 41 s für die ganze Suite vorab bei jedem Aufruf); nennt der Lauf keinen
  Wächter (ein unbehandelter Fehler macht ihn rot, ohne dass ein Test scheitert),
  die ganze Suite. Ist er auch ohne Mutation rot, endet die Probe mit „NICHT
  GEMESSEN — Ausgangsstand rot", Rückgabewert 2. Warum es gerade eine Datei für
  acht Regeln war: vitest startet zuletzt rote Dateien zuerst, `--bail=1` bricht
  dort ab. Gegenprobe mit einem absichtlich roten Test in `reducer.test.ts`:
  vorher „3/3 bewacht", jede „durch `reducer.test.ts`", Rückgabewert 0;
  nachher Abbruch an der ersten Regel. Auf grünem Stand nennen dieselben drei
  Regeln ihre eigenen Wächter.

Bewusst offen (Phase 4): kein Ausdruck des Rednerplans; ein Vortrag lässt sich
nicht verschieben (streichen und neu anlegen); die Zeitleiste im
Personen-Detail nennt die Vorträge nicht; die Entwicklerseite zeigt einem
Verkündiger alle Vorträge (sie hat keine Zeilenrechte).

**Stand Phase 5 (3. Oktober 2026) — Weitere Pläne, umgesetzt (Branch
`claude/t120-weitere-plaene`):**

- **Gemessen:** od Kap. 11 Abs. 10 — einen Plan stellt ein Ältester oder
  Dienstamtgehilfe auf, „im Allgemeinen wechseln sich die Predigtdienstgruppen
  mit der Saalreinigung ab": je Woche eine Gruppe. „Außenanlage" kommt dort
  nicht vor; die Vorlage heißt **Königreichssaal** (das Wort `saal`, längst in
  allen Sprachen), was zu tun ist, sagt der Name des Plans. Familien reihum:
  od Kap. 5 Abs. 55/58/63 (Unterkunft, Mahlzeiten, Gastfreundschaft beim Besuch
  des Kreisaufsehers).
- **Datenmodell:** `plaene` (Vorlage, Name, von–bis, `entwurf`) und
  `plan_eintraege` (je Woche eine Gruppe bzw. je Tag und Mahlzeit ein
  Gastgeber, `plan_eintraege_platz` eindeutig). Lesen über `plan_sichtbar`
  (security definer): Planer alles; sonst nur Veröffentlichtes — den
  Königreichssaal alle, Familien reihum nur die Gastgeber und ihr Haushalt
  (`persons.fam`). Schreiben nur Planer. **Muss in Supabase eingespielt
  werden** (`schema.sql` erneut ausführen). **Kein Deploy:** keine Aufgabe,
  keine Zusage, keine Erinnerung, kein „Plan senden".
- **Oberfläche:** das dritte Thema **Weitere Pläne** (Reiter `wp`, planen nur
  Planer). Im Menü für Planer immer, für Mitglieder erst, wenn es etwas zu
  sehen gibt (`weiterePlaeneImMenue`, dieselbe Regel wie in der Datenbank).
  Planen: Liste nach Aktuell/Entwürfe/Abgeschlossen, Vorlage wählen, Name und
  Zeitraum (kürzer nimmt die Einträge außerhalb mit), Veröffentlichen und
  zurück, reihum verteilen (ab dieser Woche; Vergangenes bleibt, je Woche
  bleibt die Kennung), jede Woche bzw. Mahlzeit einzeln, löschen mit zwei
  Tipps. Ansehen: „Deine Gruppe ist dran" mit den eigenen Wochen, bei Familien
  reihum DU am eigenen Haushalt.
- **Speichern:** Pläne gebündelt (der Name wird getippt), Einträge sofort, aber
  nie vor ihrem Plan (`planSaves.flush()`). Eine gelöschte Person bzw. Gruppe
  räumt ihren Platz, wie `on delete set null`.
- 32 neue Schlüssel in 34 Sprachen; Mutationsprobe um 19 Regeln ergänzt,
  19/19 bewacht; Handbücher (Planer 5a, Verkündiger 3) und zwei neue
  Handbuchbilder.
- **Befund beim Messen:** `schema.test.ts` prüfte vom Haushalt nur
  `gast.fam is not null`. Fiele der Vergleich mit dem eigenen Haushalt weg,
  sähe jeder mit irgendeinem Haushalt jeden Familienplan — der Test bliebe
  grün. Jetzt steht der Vergleich im Test (Probe `wp-schema-eigener-haushalt`).
- **Nebenbefund:** Das „DU" am eigenen Platz steht seit dem ersten Entwurf
  fest auf Deutsch im JSX, an fünf Stellen; die Prüfung auf festen Text griff
  erst ab drei Buchstaben. Als eigene Aufgabe ausgelagert und am selben Tag
  behoben (`c700dd7`: Schlüssel `chipDu` in 34 Sprachen, beide Prüfungen ab
  zwei Buchstaben).

Bewusst offen (Phase 5): kein Ausdruck der Pläne (✅ seit 5.10.2026 abends);
keine Benachrichtigung beim
Veröffentlichen (Ankündigungen, keine Zuteilungen); Familien reihum bietet alle
Personen als Gastgeber an.

**Nachtrag (3. Oktober 2026) — die Mitgliedsrechte-Probe kennt T120:**
`scripts/mitgliedsrechte-probe.mjs` misst jetzt 35 Fälle statt zehn — dazu
(6b), siehe unten. Die 24 zu T120 (11–34): Gruppenbesuche anlegen und sehen; im Zeugnisgeben eine fremde
Person eintragen, sich als „zugeteilt" eintragen, sich mit und ohne
Aufgabenbereich eintragen, einen fremden und den eigenen Eintrag bestätigen
(auch mit falschem Montag im Schlüssel) und löschen; Vorträge auswärts sehen,
anlegen, verlegen und bestätigen; einen Plan im Entwurf, den Königreichssaal
und „Familien reihum" sehen (ohne eigenen Haushalt, als Gastgeber, über den
Haushalt), Pläne und Einträge anlegen. Neun davon sind Gegenproben.

- **Anlage statt Bestand:** Die Probeversammlung hat keine Termine, Vorträge
  oder Pläne. Der Planer legt sie an — 2099, jede Kennung mit dem Kennzeichen
  des Laufs —, und die Probe räumt sie am Ende über das Kennzeichen wieder weg,
  auch nach einem Fehler mittendrin.
- **Vorübergehend an der Person des Mitglieds:** der Aufgabenbereich
  „Öffentliches Zeugnisgeben" (an für 13–15, aus für 16) und — teilt niemand
  den Haushalt — der Haushalt (für 32 mit einer Probe-Person in einen
  Probe-Haushalt). Beides stellt sie danach wieder her.
- **Sehen ist ein eigenes Urteil** (`bewerteSicht`): RLS antwortet beim Lesen
  mit weniger Zeilen, nicht mit 403. Gezählt wird erst, wenn die Anlage beim
  Planer nachgesehen ist; ein gescheitertes Lesen heißt „PROBE KAPUTT", nicht
  „unsichtbar".
- Welche Fälle Gegenproben sind, stand bisher als Nummernliste (5, 6, 8) in
  der Schlussrechnung; jetzt trägt jedes Ergebnis seine Erwartung mit.
- Tests: Tage und Schlüssel gegen die App (`montagVon`, `ozTaskKey`,
  `vaTaskKey`), die Anlage gegen die Regeln der Datenbank (Wochentag des
  Termins, Eindeutigkeit, Plätze), und drei Läufe gegen die Attrappe
  (Aufräumen samt Person des Mitglieds, Reihenfolge der Aufgabenbereich-
  Stellungen, gescheiterte Anlage).

**Erster Lauf (3.10.2026, 17:45)** gegen eine neu angelegte Testversammlung
(`testversammlung-anlegen.mjs` — die Probeversammlung Talheim aus T78 gab es
nicht mehr): **0 von 20 verbotenen Versuchen kamen durch**, alle Fälle aus T120
wie erwartet. Drei Befunde betrafen die Probe selbst, alle behoben:

- **(6) war ein Fehlalarm.** Sie maß noch die direkte Mitteilung an den Planer;
  seit dem 24.9.2026 schreibt ein Mitglied gar keine Mitteilung mehr selbst,
  seine Absage geht über `notify_planners`. Die Richtlinie wies die Zeile also
  zu Recht ab, und die Probe meldete „ZU STRENG". Jetzt geht (6) denselben Weg
  wie die App; neu ist **(6b)**: derselbe Weg mit Art `zuteilung` muss an der
  Prüfung der Funktion scheitern (S3/T89). Die Attrappe kennt dafür
  Funktionsaufrufe (`rpc/…`) und hält Name und Parameter an `schema.sql`.
- **(30) blieb ungemessen**, weil Planer und Mitglied der Testversammlung ein
  Ehepaar sind — der Planer als „fremder" Gastgeber steht im Haushalt des
  Mitglieds. Jetzt sucht die Probe einen Gastgeber außerhalb des Haushalts.
- **(9) blieb ungemessen**, weil das Mitglied eine Schwester ohne Hilfsdienst
  ist (`take` wiese mit „not-qualified" ab). Jetzt schaltet die Probe den
  Dienst für die Dauer von (9) frei und nimmt die Freischaltung wieder.

**Zweiter Lauf (3.10.2026, 17:53):** **0 von 23 verbotenen Versuchen kamen
durch, alle 12 Gegenproben gingen durch, nichts blieb ungemessen.** Damit
sind die Rechte aus T120 gemessen — und nebenbei S10, S11 und S13, die seit
dem 24. August auf ihren Lauf warteten (siehe „Was bewusst offen bleibt").
Die Testversammlung („Probeversammlung Talheim", `4d994685-…`) ist danach
samt Konten wieder entfernt; für den nächsten Lauf legt
`testversammlung-anlegen.mjs` eine neue an.

**Nachtrag (4. Oktober 2026) — nach dem ersten Durchsehen durch den Betreiber:**

- **Redner auswärts ganz entfernt** (Phase 4 zurückgebaut): Reiter, Planungs-
  Karte, Zusagen, Erinnerungen und „Plan senden" dafür; `schema.sql` löscht
  `vortraege_auswaerts` samt Zeilen (`drop table … cascade`) und räumt deren
  Zusagen, Mitteilungen und Versand-Tagebuch ab. Der Aufgaben-Schlüssel `va|`
  ist damit wieder unbekannt. In der Mitgliedsrechte-Probe bleiben die
  Nummern 22–27 frei, damit datierte Notizen weiter passen.
- **„Familien reihum" entfernt** — „Mir fällt keine sinnvolle Planung dazu
  ein." Weitere Pläne kennen nur noch den Königreichssaal, die Wahl beim
  Anlegen entfällt: „+ Neuer Plan" legt ihn an und öffnet ihn gleich.
  `schema.sql` löscht die Familienpläne samt Einträgen, die Spalten
  `plaene.vorlage`, `plan_eintraege.person_id` und `mahlzeit`; ein Eintrag je
  Plan und Woche (`plan_eintraege_woche`). Probe-Fälle 30–32 frei.
- **Zeugnisgeben: eine Schicht streichen** — „Es kann ja sein, dass mal eine
  Woche nichts stattfindet." Das ✕ an der Schicht fragt nach, dann steht sie
  für alle mit „Fällt aus" da (beim Planen mit „Wiederherstellen"). Gemerkt
  als `oz_termine.aus` (Tage, wie `fs_rules.aus`); die Datenbank weist
  Einträge an gestrichenen Tagen ab (`oz_faellt_aus`) und räumt beim Streichen
  auch die ab, die die App des Planers nicht kannte (Trigger
  `oz_ausfall_raeumen`) — sonst erinnerte `send-reminders` an eine Schicht,
  die ausfällt.
- **Predigtdienst:** Die Reiter klebten beim Ansehen ohne Abstand am
  Wochendatum; jetzt 14 px wie überall (`.fs-bereich-tabs`).
- **Löschen fragt immer nach** — „Generell soll beim Löschen in der App vorher
  gefragt werden." Ein Baustein `EntfernenKnopf` (zwei Tipps, „Wirklich
  löschen?" bzw. „Wirklich entfernen?") an zwölf ✕, dazu „Entfernen" im
  Zuteilungsblatt und „Partner entfernen". Eine Wache am Quelltext
  (`tests/entfernen-fragt-nach.test.ts`) hält neue Lösch-Knöpfe ohne Rückfrage
  auf.
- **Gruppenbesuche weniger starr:** „Wochenende im Monat" (1–4 oder das
  letzte; Vorgabe: das des jüngsten Besuchs, also auch eines unten
  angelegten), Monate zum Auslassen vor dem Verteilen (die Reihe rückt nach),
  und an jedem kommenden Besuch Woche und Gruppe als Auswahl
  (`besuchAendern`).
- **Wochentagwechsel im Zeugnisgeben** (Nebenbefund des Streichens): Ein
  Eintrag, den jemand nach dem letzten Laden des Planers angelegt hatte,
  blieb nach einem Wechsel des Wochentags am alten Tag stehen — im Plan
  unsichtbar, beim Verkündiger als Aufgabe, von `send-reminders` erinnert.
  Jetzt räumt ihn die Datenbank ab (Trigger `oz_tagwechsel_raeumen`), und
  zwar erst ab übermorgen (UTC): Den Eintrag von heute lässt die App stehen,
  und „heute" weicht je nach Zeitzone um einen Tag von UTC ab. Für den Tag
  dazwischen blenden ihn „Meine Aufgaben" (`deriveMyOzTasks`) und
  Ankündigen/Erinnern (`offeneZeugnisEintraege`) aus.
- **„Vorträge" aufgeteilt** — „Es soll einen Bereich geben
  Schulungsaufgaben-Vorträge. Dann den Bereich Besprechungen leiten." Drei
  Bereiche statt eines: `vortrag` nur noch für den Vortrag unter „Schätze aus
  Gottes Wort"; `besprechung` („Besprechungen leiten") für Graben, die
  Besprechungen unter „Uns im Dienst verbessern" und jeden Punkt unter „Unser
  Leben als Christ" außer dem Versammlungsbibelstudium (Betreiber: „Unser Leben
  als Christ gilt alles als Besprechungen leiten") — auch für eigene Punkte
  dort (`lacAdd`, bisher `studium`); `schulungVortrag` („Schulungsaufgaben ·
  Vorträge") für den Vortrag eines Schülers, weiter mit `male`. Der Import
  entscheidet an der Stellung (`vortragsPlatz`/`besprechungsPlatz`), S-89 und
  Zusätzliche Klasse fragen eine Menge (`istSchuelerBereich`). **Der
  öffentliche Vortrag am Sonntag** hängt an keinem Bereich mehr: Zur Wahl
  stehen alle Ältesten und Dienstamtgehilfen (`kandidaten.ts`, an jedem
  Redner-Platz, auch dem des Kreisaufsehers), und als Engpass zählt auch der
  eigene Redner nicht mehr (`bedarf.ts`). Leser bleibt ein Bereich. Der
  Generator in `nws-export` liest die getrennten NWS-Felder (bo, bp|bw, bv).
- **Weitere Pläne: Takt wählbar** — „Beim Machen von weiteren Plänen soll man
  zwischen wöchentlich und monatlich wechseln können … den Takt soll wählbar
  sein." Je Plan „Die Gruppen wechseln: Jede Woche | Jeden Monat"
  (`plaene.takt`, Vorgabe `woche` — jeder bestehende Plan bleibt
  wöchentlich). Im Monatstakt steht je Kalendermonat ein Eintrag, `datum` ist
  der Monatserste; „Reihum verteilen" wechselt dann monatlich ab dem
  laufenden Monat, Ansehen und „Deine Gruppe ist dran" zeigen „Oktober 2026".
  Ein Wechsel des Takts heißt **dieselbe Reihenfolge, ein anderer Takt**
  (`taktWechseln`): Ab der laufenden Spanne wird neu verteilt, beginnend mit
  der Gruppe, die gerade dran ist; Vergangenes geht ins neue Raster über, ohne
  dass eine Gruppe dazuerfunden wird. Die erste Fassung rechnete Eintrag für
  Eintrag um (ein Monat bekam die Gruppe seiner ersten Woche) — im Browser
  wurde aus einer wöchentlichen Reihe g3, g4, g1, g2 … „Gruppe 3, 4, 4, 4".
- **Neues Logo** — „Vielleicht finden wir noch ein schöneres Logo." Aus fünf
  Entwürfen (Design-Fläche „Versammlung.app Logo") gewählt: „Versammelt",
  drei Sitzreihen mit 4, 6 und 8 Plätzen um ein goldenes Rednerpult, von oben,
  auf dunkler Petrol-Kachel (`#17302D`) — mit Mittelgang, weil jede Reihe eine
  gerade Zahl hat. Flach statt Verläufe und Schatten, trägt als 16-px-Favicon.
  `public/logo.svg` neu, die PNGs per `npm run icons`; das iOS-Icon hat die
  Kachelfarbe als Fläche (iOS rundet die Ecken selbst). Handbuch-Bilder neu
  aufgenommen. **Nachtrag:** Das maskable-Icon stand zuerst ebenfalls
  vollflächig in Kachelfarbe — Android zeigt es aber groß auf dem
  Startbildschirm der installierten App, und dort erschien ein Quadrat mit
  spitzen Ecken („die Ecken sollten dort auch abgerundet sein"). Jetzt wieder
  die runde Kachel auf Weiß (= `background_color`), ganz in der Safe-Zone
  (64 %).
- **Mitteilungen: kürzer in der Liste, ein Tipp führt zur Quelle** —
  „Mitteilungen sollen eine maximale Länge haben, wenn sie in der Liste
  angezeigt werden. Und wenn man drauf klickt soll man da landen, wo die
  Meldung herkommt." Der Text steht höchstens zwei Zeilen hoch (CSS, ganzer
  Text im Tooltip), die Zeile ist ein Knopf (`mitteilungsZiel`): die eigene
  Aufgabe → „Meine Aufgaben" mit ihrem Blatt; „Ersatz gesucht" → Einspringen;
  Meldungen an die Planer (Absage, Import, Sammelmeldung, Ersatz gefunden) →
  Planen, bei einer Absage in die Woche ihrer Aufgabe (Treffpunkt: Reiter
  Treffpunkte; Zeugnisgeben: dessen Reiter); eine Aufgabe, die nicht mehr die
  eigene ist → ihre Woche im Programm; sonst „Meine Aufgaben" wie der Push.
  Die angetippte Zeile gilt als gelesen (`mitteilungGelesen`, offline nicht).
  Dafür trägt die Absage jetzt den Schlüssel ihrer Aufgabe: `notify_planners`
  hat einen vierten Parameter `task` (Vorgabe null, gekürzt auf 300 Zeichen,
  die Fassung mit drei Parametern gelöscht). An einer Absage steht nie
  „Bestätigen" — ihr Schlüssel ist der einer fremden Aufgabe. Nebenbei: Der
  Kommentar in `NOTIF_TITLE_KEY` führte „Programm importiert" und
  „Verhinderung gemeldet" als abgelegt, beide entstehen weiter.
- **„Vorträge" heißt jetzt „Schätze aus Gottes Wort · Vorträge"** — „Der
  Aufgabenbereich Vorträge muss besser benannt werden." Gebaut wie
  „Schulungsaufgaben · Vorträge" (`privLabel`), der neue Baustein
  `privSchaetze` ist gemessen: Inhaltsverzeichnis der S-38 (WOL 1201038, p4)
  in allen 34 Sprachen, gegen die Überschrift des Arbeitshefts (FRAG)
  gehalten — deckungsgleich bis auf Russisch, wo die S-38 «» setzt und das
  Heft nicht (das Heft gewinnt).
- **Logo klein mit weniger Plätzen** — „Wenn das Logo klein dargestellt wird,
  kannst du dann auf noch weniger Punkte gehen? Also 3 Punkte am engsten Kreis
  und dann mehr in den Reihen danach." Auf der Design-Fläche verglichen
  (3-5-7, 3-4-5, 3-5 in 16–40 px), gewählt **3-5-7** mit kräftigeren Punkten
  (r 21 statt 15, Pult 34 statt 30) auf denselben Bögen wie 4-6-8:
  `public/logo-klein.svg` für Favicon, Kopfzeile am Handy (22 px) und
  Seitenleiste (40 px), im Offline-Cache der Hülle (`sw.js`). Anmeldung und
  App-Icons bleiben 4-6-8. Handbuch-Bilder neu aufgenommen.
- **Freie Plätze selbst übernehmen** — „Wo sieht man in der App, welche
  Zuteilungen noch frei sind, bei denen ich einspringen könnte, weil ich auch
  diesen Aufgabenbereich machen darf?" Bis dahin nirgends (Einspringen gab es
  nur für abgesagte Hilfsdienste). Zuschnitt des Betreibers: Hilfsdienste und
  Programmpunkte, erst nach „Plan senden", **direkt eintragen** ohne Rückfrage,
  keine Schulungsaufgaben, keine Mitteilung an die Admins. Unter „Meine
  Aufgaben" steht unter dem Einspringen „FREIE PLÄTZE" (`offenePlaetze`,
  abgeleitet wie die Ersatzgesuche): leer, gesendete Woche, Zusammenkunft
  kommt und fällt nicht aus, Bereich vorhanden (Brüder-Platz: Bruder), nicht
  abwesend, nicht schon im selben Punkt; ohne Rednerplatz und Reinigung. Ein
  Tipp (`platzUebernehmen`) trägt ein und sagt zu — geschrieben von der Edge
  Function `substitute`, Aufruf `fill` (`fuellen.ts`), die jede Regel noch
  einmal prüft und mit Vergleiche-und-Tausche auf `updated_at` schreibt;
  scheitert es, lädt die App nach (`konfliktMelder`). Die Regel für
  Programmpunkte und die Menge der Schulungsbereiche stehen geteilt in
  `_shared/freie-plaetze.ts` (vorher in `aux-class.ts`). Die Entwicklerseite
  hat dafür ein Versand-Tagebuch der ersten Woche (`demoVersand`).
- **Rechte-Stufe „Planer" neben „Admin"** — „Bei feste Rollen muss es noch
  mehr geben. Planer sollen Zuteilungen machen dürfen, aber nur Admins dürfen
  die Pläne ändern und alles andere." Dazu: „Die Gruppenaufseher und deren
  Gehilfen dürfen die Gruppen-Treffpunkte auch editieren und nicht nur die
  Zuteilungen dafür machen." Zuschnitt des Betreibers: Der Planer teilt überall
  zu, dazu die vier Grenzfälle Vortragsthema + Lieder, Partner am Schülerteil,
  Besucher eines Gruppenbesuchs, Gruppen der Weiteren Pläne; er sendet und
  bekommt die Meldungen an die Planer. Der Gruppenaufseher ändert und sendet die
  Treffpunkte seiner Gruppe — geändert hatte er sie schon vorher, nur sagte es
  das Handbuch nicht, und die Datenbank ließ jede Gruppe zu. Daten:
  `members.zuteiler`, `invites.zuteiler`, `persons.zuteiler_vorgemerkt`
  (Schalter „Planer" unter Feste Rollen). Weil Zuteilen und Plan ändern
  dieselbe Zeile schreiben, zieht der Server die Grenze: Wochen eines
  Nicht-Admins gehen über die neue Edge Function `zuteilen`
  (`_shared/zuteilen-grenze.ts`, geprüft an den echten Reducer-Aktionen),
  Treffpunkte prüft der Trigger `fs_weeks_pruefen`, Gruppenbesuche
  `gruppenbesuche_pruefen`, der Rest `darf_zuteilen()` in den Richtlinien.
  `send-plan`, `substitute` und `send-reminders` kennen die Stufe.
- **Feste Rollen: die Namen im Banner** — Das Banner „FESTE ROLLEN" über der
  Personenliste nannte nur „· 2 Personen", und der Filter „Aufgabenbereiche"
  kannte die festen Rollen nicht: Wer die Doppelvergabe auflösen wollte, öffnete
  ein Detail nach dem anderen. Zuschnitt des Betreibers: je Rolle die Zeile wie
  bisher, darunter die Namen als Knöpfe wie bei „Ohne Predigtdienstgruppe"
  (Folge der Liste, ein Tipp öffnet das Detail), ein Hinweis, der sagt, was zu
  tun ist (`wtRollenDoppeltHint`, alle Sprachen), und beide Rollen im Filter.
  `doppelteFesteRollen` liefert dafür die Personen statt ihrer Zahl. Kein
  Schema, keine Function — geht mit dem Push live.
- ~~**Die Rechte-Stufen an der echten Datenbank messen**~~ — ✅ **gemessen am
  5. Oktober 2026**: 0 von 35 verbotenen Versuchen kamen durch, alle 18
  Gegenproben gingen durch, nichts ungemessen, alles wieder aufgeräumt.
  `scripts/mitgliedsrechte-probe.mjs` kennt die Stufen
  (4.10.2026): Fälle 35–61, je Grenze ein verbotener Versuch und eine
  Gegenprobe — Türen von `zuteilen` und `send-plan`, die Programmwoche am
  Server vorbei und über `zuteilen`, das eigene Konto, Treffpunkte (fremde,
  eigene und Versammlungstreffpunkte, samt der von `fsLeiterBinden`
  nachgetragenen Person), Grundplan, Gruppenbesuche, Zeugnisgeben, Pläne und
  die Absage an den Planer. `testversammlung-anlegen.mjs` legt dafür vier
  Konten an statt zwei (`zuteiler@` als Planer, `aufseher@` als
  Gruppenaufseher). Nebenbei behoben: Die Probe las die eigene Mitgliedszeile
  ungefiltert, und einem Admin liefert `members_select` jede Zeile der
  Versammlung — dass er sich selbst fand, hing an der Speicherreihenfolge.
  Fahren: Testversammlung anlegen (Betreiber), dann die Probe, danach
  `--entfernen`. **Kennwörter von Skript zu Skript (5.10.2026):** Das
  Anlege-Skript schreibt sie in `.env.probe` (gitignored wie `.env.local`),
  die Probe liest dort auch die Versammlung — ohne Angaben aufrufbar —, und
  `--entfernen` löscht die Datei mit ihrer Versammlung. Anlass: Am 4.10. nahm
  die verdeckte Kennwort-Abfrage im Terminal der Desktop-App keine Eingabe an,
  und am nächsten Morgen waren die gedruckten Kennwörter aus dem Rückblick
  verschwunden. Warum die Abfrage hängt, ist nicht untersucht.

**Rechte-Stufe ausrollen:** `schema.sql` einspielen → Functions `zuteilen`
(neu), `send-plan`, `substitute`, `send-reminders` deployen → Push. Das neue
Frontend und die neuen Functions lesen `zuteiler`; an einer Datenbank ohne die
Spalte schlüge jede Abfrage danach fehl. Alte Clients der Gruppenaufseher
schreiben ihre Treffpunkte weiter direkt — der Trigger prüft sie ebenso.

**Freie Plätze ausrollen:** erst `substitute` deployen, dann pushen. Das neue
Frontend ruft `fill`; die alte Function wiese den Aufruf mit 400 ab, und die App
meldete nur einen Speicherfehler. Kein Schema betroffen.

**Mitteilungen ausrollen:** erst `schema.sql` (oder nur den Block
`notify_planners`), dann pushen. Das neue Frontend schickt bei einer Absage den
vierten Parameter; an der alten Fassung schlüge genau dieser Aufruf fehl, und
die Absage erreichte die Planer nicht. Aufrufe ohne Schlüssel (Import, ältere
App-Stände) passen an beide Fassungen. Keine Function betroffen.

**Ausrollen in dieser Reihenfolge:** Functions `send-plan`, `send-reminders`,
`substitute` deployen → `schema.sql` einspielen → Push. Das neue Frontend
fragt `oz_termine.aus` ab; vor dem Schema fände es die Spalte nicht und zeigte
keine Termine. Ein altes Frontend am neuen Schema verliert nur Anzeigen
(Redner auswärts, die Pläne bis zum Neuladen) — das tut es in jeder
Reihenfolge.

**„Vorträge" ausrollen, eigene Reihenfolge:** (1) Personen vorbelegen — im
SQL-Editor `besprechung` := `vortrag` und `schulungVortrag` := `schulung` bei
Brüdern, nur wo der Schlüssel fehlt; sonst stünden die neuen Plätze ohne
Kandidaten da. (2) `import-week` deployen und pushen. (3) Den Bestand
nachziehen: `node scripts/bereiche-trennen.mjs --trocken`, dann ohne. Eilig ist
(3) nicht — alte Wochen tragen die alten Bereiche und verhalten sich wie bisher.
✅ (1) und (2) am 4.10. erledigt, (3) am 5.10.2026 um 19:20: vorher geprüft,
dass jeder Bruder mit `vortrag` auch `besprechung` hat und jeder mit
`schulung` auch `schulungVortrag`; dann 10 Wochen umgestellt (24 Plätze, 17
besetzt). Kontrolle: `--trocken` meldet „Nichts zu tun",
`wochen-angleichen.mjs --trocken` „Nichts abweichend".

**Takt der weiteren Pläne:** erst `schema.sql` (Spalte `plaene.takt`), dann
pushen. Das neue Frontend fragt die Spalte ab; ohne sie käme beim Laden kein
Plan an (die App bliebe benutzbar, nur ohne weitere Pläne). Keine Function
betroffen.

**Review 5.10.2026 (alles seit 3.10. vormittags, `/simplify` + `/code-review` +
Übersetzungen vollständig):** Behoben, alles im Client — geht mit dem Push live,
kein Schema (in `schema.sql` nur ein Kommentar), keine Function:
- **Grundplan des Gruppenaufsehers:** Jede Grundplan-Änderung setzte Zeit und
  Ort **aller** Treffpunkte zurück (`regenFsWeeks`), schon beim Anlegen einer
  Regel. Was andere Gruppen für eine Woche angepasst hatten, ging verloren, und
  seit `fs_weeks_pruefen` wies die Datenbank die Wochen des Gruppenaufsehers
  ab — die App lud nach, seine Regel kam dort nie an. Jetzt setzt eine Regel
  nur ihre eigenen Treffpunkte neu auf (`grundplan-andere-gruppen.test.ts`).
- **Übersetzungen**, 103 Werte in 33 Sprachen: „Einen Entwurf sehen nur Admins"
  war seit der Planer-Stufe falsch (alle Sprachen); Anrede gemischt (el, id, ru,
  uk, bg); männliche Formen, wo Schwestern gemeint sind (fr, es, it, pt, ro, ru,
  pl, cs, sk, hr, sr, bg); „Übernehmen" beim Gruppenbesuch hieß in fi/he/ru
  „nimm du es"; tr `tabFs` hieß noch „Zusammenkünfte für den Predigtdienst";
  wpHinweis mit anderem Wort fürs Zeugnisgeben (ar, he, hu, id, ja, sw, zh).
  Werkzeug dafür: `node scripts/uebersetzungs-matrix.mjs <basis>`.
- Testlücke: der Schreibweg des Planers über `zuteilen` im Client
  (`zuteilen-schreiben.test.ts`).

**Nachgezogen am selben Tag** (Betreiber: „setze alle 4 edge cases um", für
Befund 9 „mach wie du denkst"):
- **Wochen nur auf ihren Stand schreiben** — ein Weg für `zuteilen` und
  `substitute` (`_shared/woche-schreiben.ts`). Der zweite Versuch trägt
  dieselbe Bedingung; bis dahin ging er ohne hinaus, sobald beim Nachsehen noch
  der alte Stand dastand, und schrieb über eine Änderung, die in genau diesem
  Augenblick gespeichert wurde. Im Client ist ein Fehltreffer seitdem ein
  Konflikt, ohne ungeschützten zweiten Anlauf (README, T39).
- **Freier Platz: „heute" vom Gerät** — die App schickt ihren Kalendertag,
  `substitute` nimmt ihn über `heuteUtc` wie „Plan senden".
- **`send-plan`**: ein Präfix-Helfer (`jePraefix`) statt zweier.
- **Befund 9, Weg B.** Was die App beim Laden angleicht, schreibt sie bewusst
  weiterhin nicht zurück (eine veraltete App-Version schriebe sonst ihren
  älteren Stand, und Treffpunkt-Wochen haben keine Stand-Prüfung). Stattdessen
  an der Quelle: Der bekannte Auslöser war `wochen-importieren.mjs` (Schritt 3
  des Neuaufbaus) — es schrieb die Woche, wie `import-week` sie liefert, ohne
  Klasse, Endzeiten, Gedächtnismahl und Treffpunkte. Jetzt ordnen Knopf und
  Skript mit derselben Funktion ein (`src/data/neue-woche.ts`; Skripte laden
  App-Code über `appCodeBereit`), und `scripts/wochen-angleichen.mjs` rechnet
  die Ladekette nach und gleicht an, was abweicht. Krumbach am 5.10. 16:45:
  nichts abweichend.
- Deployt: `zuteilen`, `substitute`, `send-plan`, `send-reminders` (dort nur
  ein Kommentar).

**Bewusst nicht gebaut:** eine eigene Meldung, wenn `zuteilen` mit
`nur-zuteilen` abweist („Diese Woche muss zuerst ein Admin speichern"). Der
Fall entsteht nach Weg B nur noch durch Daten, die außerhalb der App
geschrieben wurden, und `wochen-angleichen.mjs --trocken` findet ihn. Bis
dahin lautet die Meldung „Änderung konnte nicht gespeichert werden — bitte neu
laden" — stimmt, hilft aber nicht weiter. Kommt der Fall doch vor: eigener
Schlüssel in allen Sprachen, `konfliktMelder` mit Grund. *Am Abend vom
Betreiber bestätigt: Es bleibt dabei.*

**Die bewusst offenen Punkte, einzeln entschieden (5.10.2026 abends):**
- **Drucken für die Pläne ohne Woche** — Gruppenbesuche, öffentliches
  Zeugnisgeben und Weitere Pläne haben beim Ansehen einen Knopf „Drucken"
  (`AnsichtDrucken`): Kopfzeile Versammlung · Plan, ohne Bedienelemente
  (`print.css`); das Zeugnisgeben klappt vorher alle Wochen auf.
- **Zeugnis-Schichten melden sich, mit Push.** Fällt eine Schicht weg —
  gestrichen, anderer Wochentag, Termin gelöscht —, heißt die Nachricht
  „Schicht fällt aus" statt „Zuteilung zurückgezogen" und geht an jeden, der
  von seinem Eintrag weiß: selbst eingetragen, bestätigt oder über „Plan
  senden" benachrichtigt. Ändern sich Uhrzeit oder Ort, bekommt derselbe Kreis
  „Schicht geändert" mit dem neuen Termin — gesammelt, bis die Eingabe fünf
  Sekunden ruht, sofort beim Verlassen der Ansicht und vor einem Neuladen
  (`ozAenderungen` in `persist.ts`). `send-plan`: `entzug` mit `grund`, neue
  Aktion `zeugnis-geaendert`; Titel für Glocke und Push in 34 Sprachen. Kein
  Schema. Weitere Pläne melden sich beim Veröffentlichen weiter nicht — sie
  kündigen an, sie teilen nicht zu.
- **Zeitleiste im Personen-Detail** mit den Schichten im Zeugnisgeben und den
  vorgemerkten Gruppenbesuchen (Woche noch nicht geladen; in einer geladenen
  steht der Besucher schon als Treffpunkt-Leiter darin). „Meine Aufgaben" und
  die Zeitleiste fragen dieselbe Regel (`ozEintragGilt`).
- **Rechte-Zeile unter dem Namen:** Gruppenaufseher bzw. Gehilfe statt
  „Verkündiger" (`rechteStufe`; die Wörter wie `aufseherLbl`/`gehilfeLbl`,
  gemessen am Wachtturm Juni 2026). Der Hinweis über „Ohne Predigtdienstgruppe"
  nennt den Predigtdienst statt des Programms, in allen Sprachen.
- **Personenliste:** Suche und Filter überstehen das Detail (offener
  Aufgaben-Chip aus der Sitzung „Feste-Rollen-Warnung", 4.10.).
- **Gestrichen:** die Rollen-Union `RolleKey` — sie prüfte nur Schreibwege,
  gespeichert bliebe Text.

**Ausrollen:** erst `send-plan` deployen, dann pushen. Ein älterer Client am
neuen `send-plan` arbeitet unverändert; ein neuer an einem alten bekäme für
„Schicht geändert" 400 (nur ins Protokoll) und für den Ausfall den alten Titel.

**Mitgliedsrechte-Probe nachgezogen (Nachtrag 5.10.2026):** Die Fälle (62)–(64)
messen die Tür von `zeugnis-geaendert`. Gruppenaufseher und Mitglied werden
abgewiesen, der Planer kommt durch. Die Aktion übernimmt Bezeichnung und Termin
vom Aufrufer; wer durchkommt, verschickt Nachrichten mit freiem Text, wie bei
S3. Alle drei zielen ins Leere (`schichtInsLeere`): gültiger Schlüssel im Jahr
2100, Name mit dem Kennzeichen des Laufs. (37) und (62) bleiben jetzt
ungemessen, wenn der Gruppenaufseher keine Gruppe leitet — vorher maß (37) dann
still die Tür für Mitglieder. Die Attrappe der Schema-Probe bildet die Tür von
`send-plan` nach wie die von `zuteilen`. Mutationsprobe 4/4 bewacht.
**Gemessen am 5. Oktober 2026, 23:00**, gegen `send-plan` v23 mit einer neu
angelegten Testversammlung: 0 von 37 verbotenen Versuchen kamen durch, alle 19
Gegenproben gingen durch, nichts ungemessen, alles wieder aufgeräumt.
(Nachtrag 14.10.2026: Mit Stand und Schicht sind die Fälle (13)–(21), (37),
(56), (57) und (62)–(64) samt `schichtInsLeere` entfallen; die Trolleys misst
die Probe seither mit (71)–(79), T121 Phase 7.)

## Aufgenommen am 10. Oktober 2026 — Neues Design (T121)

### T121 · Neues Design: B · Saal in Graphit · Minze 🏗 ✅ erledigt (6. November 2026)

**Wortlaut:** *„überleg dir ein ganz neues design für die app. es soll noch
schöner und aufgeräumter aussehen. mach ein paar vorschläge und lass dich nicht
durch den aufwand einschränken"*, dann *„designe die app mal so durch ohne
loszuprogrammieren"* und *„du musst dich beim designen nicht genau an die
bestehende app halten. vielleicht findest du auch möglichkeiten abläufe besser
darzustellen"*.

Entworfen auf einer Design-Leinwand
(https://claude.ai/artifact/5wEDfbTFg8BVoxWsPGVLrn, Version 41). Die Übergabe
mit Schritten, Regeln der Tafeln und dem Szenario steht in der Leinwand selbst
(`project/werkzeug/LIESMICH.md`), kürzer im Memory des Projekts. Seit dem
12. Oktober abends wird die App danach umgebaut (siehe unten).

**Quelle ist die Arbeitskopie**, nicht die Leinwand: Sie liegt neben dem Repo
unter `C:\DATA\Claude\jw-congregation-planner-design` (alle Tafeln, das
Werkzeug startbereit, `LIESMICH.md`) und ist weiter als Version 41 — mit allem,
was am 10., 11. und 12. Oktober im Profil `arbeit` gezeichnet wurde. Die
Leinwand gehört dem privaten claude.ai-Konto; veröffentlichen könnte nur eine
Sitzung im Profil `privat`. **Am 13. Oktober entschieden: Es wird nicht mehr
veröffentlicht, die Arbeitskopie reicht.**

**Entschieden am 10. Oktober 2026:**

- Richtung **B · Saal** (zur Wahl standen A · Stille, B · Saal, C · Aushang,
  D · Zettel): Karten auf Grund, die Sitzreihen 4-6-8 des Logos zeigen die
  Besetzung, „Planen" als eigener Modus. Die Reiterleiste unten, die zu B
  gehörte, ist am 11. Oktober gestrichen: **Das Menü bleibt wie heute an der
  Seite und klappt aus.**
- Statt elf Farbschemata nur noch **Dunkel, Hell und Hoher Kontrast**. Das Logo
  folgt dem Farbschema; Petrol, Creme und Gold sind keine Vorgabe mehr. Am
  11. Oktober geändert: **Hell, Dunkel und Automatisch**, Hoher Kontrast ist
  gestrichen.
- Farbe **Graphit · Minze**, hell und dunkel. Schrift **Manrope**: Sie deckt
  Latein, Kyrillisch, Griechisch und Vietnamesisch wie heute IBM Plex Sans.
- Abends: **Die neuen Funktionen in den Abläufen bleiben** („ja") —
  Wochenübersicht mit Spur, ein Bildschirm „Zusagen" mit „Jetzt erinnern" und
  Abhaken für Personen ohne Konto, Vorschau beim Programm-Holen, Nachricht und
  „Tag als abwesend eintragen" beim Absagen, Einladung vor dem Konto und ein
  Schritt „Willkommen", „Rückgängig" in der Meldung, „Alle bestätigen",
  Auslastung als fünf Punkte und „Vorschlag" beim Zuteilen, Aufgabenbereiche
  als Chips. Und: **erst die fehlenden Teile zeichnen**, dann seine Anmerkungen.
  Am 11. Oktober geändert: „Einladung vor dem Konto" ist dem Anmelden mit Link
  gewichen, „Rückgängig" in der Meldung kommt nicht.

**Entschieden am 11. Oktober 2026** — alle Abläufe mit dem Betreiber
durchgegangen, Frage für Frage. Jede Antwort steht auf der Seite „Abläufe der
Versammlung.app" (https://claude.ai/artifact/QZY5VbKHRESb9sReyV7FbB) beim
jeweiligen Weg unter „Entschieden am 11. Oktober". Die folgenreichsten:

- **Kein Registrieren, kein Passwort, für alle Versammlungen.** Konten legt der
  Admin an oder die Übernahme aus New World Scheduler; angemeldet wird nur mit
  einem Link, per E-Mail oder auf einem Zettel mit QR-Code und Code zum
  Eintippen. Übernommene Zuteilungen bestätigt jeder selbst, Links und erster
  Plan gehen in einem Schritt hinaus. Wer noch nicht angemeldet ist, bekommt
  persönlich Bescheid. Das beantwortet T114 zum großen Teil (siehe dort).
- **Trolleys statt Standorte und Schichten:** *„man steht mit dem trolley ja nur
  15 minuten an einem platz … was man eigentlich braucht ist ein terminplan, wo
  man sich verabreden kann - alle, die das trolley recht haben."* Die
  Versammlung legt ihre Trolleys mit Abholort an. Wer das Recht hat, trägt sich
  frei von 6 bis 22 Uhr in halben Stunden ein: einer für beide, oder allein mit
  „Partner gesucht", und jemand anders kommt dazu. Kein Planer, keine Zusage;
  der Partner erfährt es beim Eintragen, am Vortag werden beide erinnert.
  Infostände gibt es nicht: *„nein, nur trolleys"*.
- **Hoher Kontrast gestrichen**; kein „Rückgängig" in Meldungen (die Rückfrage
  beim Löschen reicht); „den Tag als abwesend eintragen" beim Absagen ist aus,
  zum Einschalten.
- Bestätigt wie gezeichnet: Planen als eigener Modus, die Übersicht aller Wochen
  (auf Start bleibt eine kurze Planungs-Karte), Programm holen für Planer und
  Admin mit Vorschau, „Vorschlag" beim Zuteilen, „Plan senden" mit Namen, der
  Bildschirm „Zusagen", das Blatt beim Öffnen mit „Später" und „Alle
  bestätigen", der Saal auf Start, das Blatt vor dem Absagen mit freiwilliger
  Nachricht, freie Gruppennamen, Erinnerungen als Zeitleiste, Aufgabenbereiche
  als Chips, Rechte bei der Person, der Menü-Abschnitt „Planen und verwalten",
  große Schrift untereinander.
- Schriften für Rechts-nach-links: **Vazirmatn** (Arabisch, Persisch), **Noto
  Nastaliq Urdu**, **Heebo** (Hebräisch).

**Gezeichnet:** die ganze App dunkel und hell (je 46 Tafeln als Wege: Einstieg,
Für mich, Versammlung ansehen, Planen, Predigtdienst und weitere Pläne planen,
Verwaltung), Desktop für Start, Planen und Personen, dazu die Grundlagen mit
drei Tafeln in Hohem Kontrast. Am Abend dazu (nur in der Arbeitskopie, siehe
oben): die kleinen Dialoge in ihren Wegen — Passwort vergessen in drei
Schritten, Sprache der App, Programm und Programmpunkt bearbeiten, Gruppen und
Standorte —, große Schrift (Stufe 1,45) und Rechts-nach-links (Arabisch, dazu
eine Schriftprobe für Arabisch, Persisch, Urdu und Hebräisch) auf den Grundlagen.
Am 11. Oktober nach der Durchsicht (ebenso): das Menü an der Seite,
Anmelden nur mit Link im Einstieg, in der Übernahme aus New World Scheduler und
bei der Person („Link senden", „Zettel drucken", angemeldet · Link gesendet ·
ohne Link), die Trolleys (Ansicht mit Tagesplan je Trolley, Eintragen,
Trolleys in der Verwaltung), „Noch nicht angemeldet" statt „Ohne App-Konto",
Profil ohne Hohen Kontrast, die gewählten RTL-Schriften markiert, die Wege der
App um „Aus NWS übernehmen" und „Trolley" ergänzt. Entfallen sind die Tafeln zu
Konto, Passwort, Standort, Zeugnisgeben planen und Hohem Kontrast.
Am 12. Oktober auf *„zeichne jetzt tablet, desktop und die druckbögen"*
(ebenso): **Tablet** (hochkant mit schmaler Leiste zum Ausklappen, quer wie am
Desktop; fünf Tafeln), **Desktop für alle Bereiche** (elf neue Tafeln, die Leiste
mit „Mitteilungen", Dialoge in der Mitte) und **sieben Druckbögen** in A4 (Woche,
Monat auf zwei Seiten, S-89, Treffpunkte, Trolleys, Winterdienst; freie Plätze
gepunktet). Beim Rendern über die Seite der Durchsicht gemessen und behoben: vier
zu kurze Tafeln (darunter die alte `GDesktopPlanen`, deren Ende die Leinwand
abschnitt), zwei überlaufende lange Wörter; dazu drei Stellen, die dem Szenario
widersprachen (Kongresswoche in `GSonderwoche`, zwei Aufgaben am Kongress-Samstag
in `GAufgaben`, alte Zahlen in der Planungs-Karte von `GStartPlaner`).

**Entschieden am 12. Oktober 2026** — die fünf Fragen dazu nacheinander
abgefragt, **alles wie gezeichnet**: die schmale Leiste am Tablet hochkant (statt
fest ausgeklappt wie heute oder versteckt wie am Handy), „Mitteilungen" als
Eintrag in der Leiste am Desktop, beide Zusammenkünfte einer Woche mit den
Hilfsdiensten auf einem Blatt, freie Plätze gepunktet zum Eintragen von Hand, der
Trolley-Bogen für den Aushang bleibt. Auf der Seite der Durchsicht (seit
Version 8) je Abschnitt unter „Entschieden am 12. Oktober".

**Code-Review am 12. Oktober 2026** über die Entwürfe (*„mach aber noch ein
code-review über die entwürfe"*): 15 Befunde, auf *„ja, alle beheben"* alle
behoben (in der Arbeitskopie). Am Bild: Die Spur in
„Plan senden" und „Zusagen" zeigte am Desktop „Zuteilen" als erledigt, hinter dem
Dialog „Plan senden" und dem Tablet-Menü blieb die Leiste bedienbar, „S-89
drucken" führte auf die Zettel anderer, zwei Verweise am Desktop gingen auf
Handy-Blätter, einer auf die falsche Seite, die Monatsbögen trugen die
Seitenzahl doppelt, `GZustaende` war 10 px zu kurz. Im Werkzeug: Das Szenario
steht in `szenario.mjs` statt abgeschrieben in den Stapeln, die Zeitleiste der
Trolleys in `trolley-teile.mjs`, und `messen.mjs` misst alle Tafeln gerendert.
Danach `pruefen.mjs` 152 Dateien und `messen.mjs` 96 Tafeln ohne Befund, alle
Stapel bytegleich wiederholbar; die Seite der Durchsicht steht auf Version 9.

Erledigt: die Schrift für Rechts-nach-links, die gemeinsame Durchsicht aller
Abläufe und die beiden Nachfragen dazu — „Partner gesucht" statt „Begleitung
gesucht", nur Trolleys ohne Infostände (alles 11. Oktober); Tablet, Desktop für
alle Bereiche und die Druckbögen gezeichnet, das Code-Review darüber mit allen
Befunden behoben (12. Oktober).

**Danach, als eigener Auftrag: der Umbau der App.** Was es davon heute schon
gibt, steht je Weg auf der Seite der Durchsicht unter „Heute in der App"
(gemessen am Code). Neu gegenüber der App sind auch Teile der Dialoge: der
Titel eines Programmpunkts nachträglich (heute nur beim Anlegen), Gruppennamen
(heute fest „Gruppe N") und die Gruppenbesuche in der Rückfrage beim Löschen
einer Gruppe. Die Konten: über die Admin-Schnittstelle von Supabase, ein Link,
der länger gilt als die Anmelde-Links von Supabase (über eine Edge Function),
eine interne Anmeldeadresse für Personen ohne oder mit geteilter Adresse; der
Versand braucht `INVITE_FROM`. Die Trolleys ersetzen das heutige Modell
(`OzTermin`: fester Ort, Tag und Zeit nach dem Königreichsdienst vom November
2013, Stand oder Trolley, daraus wöchentliche Schichten); der Stand fällt weg,
das Recht bleibt der Aufgabenbereich `zeugnis`. Mitzunehmen sind die Regeln der
App:
Schriftgrößen nur über `--fs`, Löschen fragt nach, die Zusage-Ampel, alle 33
Sprachen im selben Zug, neue Handbuch-Bilder, Logo-Dateien und Icons
(`npm run icons`) erst mit dem neuen Logo. Beim Kürzen der Farbschemata (die
Farbtabelle der Leinwand führt noch `kontrast` — nicht übernehmen):
`asTheme` verwirft unbekannte Schlüssel und fällt auf `weiss` zurück. Wer heute
ein dunkles Schema gespeichert hat, landete ohne Abbildung im hellen. Und der
Schlüssel `graphit` ist schon vergeben, er zeigt heute „Matcha"
(`THEME_LIST` in `src/data/constants.ts`). Das neue Graphit ist ein anderes
Schema.

**Umbau, beauftragt am 12. Oktober 2026** (*„danach mach bitte die
implementierung des redesigns"*). Direkt auf main, Phase für Phase mit Commit
und Push: *„es darf direkt auf main. wir sind noch im testbetrieb. es ist egal
wenn es zwischenzeitlich nicht geht. auch die daten können einfach gelöscht
werden und wieder importiert."* Nach jeder Phase ohne Nachfrage `/simplify` und
ein Code-Review, die Befunde behoben, dann der Commit: *„mach zwischendurch auch
mal selbstständig ein simplify und code-review, damit wir am ende das nicht
machen müssen … clean code programmierung ist wichtig"*. Tablet- und
Desktop-Fassung entstehen je Bildschirm in seiner Phase, nicht am Schluss.

**Stand am 13. Oktober 2026:** gepusht und live sind die Phasen 1 bis 5g — Menü
an der Seite und Planen als Modus, Start, Meine Aufgaben, Profil, Mitteilungen,
die Zusammenkünfte, der Predigtdienst und die weiteren Pläne zum Ansehen, „Die
Woche planen" (`afca2da`), ein Gesamt-Review der Phasen 1 bis 5a (`1d084f1`),
„Woche einrichten" mit dem Programm (`1660aab`), „Automatisch" und „Plan
senden" (`bf80ac6`), das Zuteilen — als Blatt mit Vorschlag, Suche und
„zuletzt" (`06e16aa`), am Desktop als Spalte neben dem Plan (`35293e9`) — und
der Predigtdienst beim Planen: die Treffpunkte der Woche mit dem Leiter als
Platz und Konflikten je Tag (`a5a73e8`), der Grundplan in Tageskarten
(`315298c`) und die Gruppenbesuche von Hand mit Vorschlag statt „Reihum
verteilen" (`13ca3d0`). Dann die Weiteren Pläne beim Planen: die Liste je
Stand und „Plan bearbeiten" mit Spur, Zeitraum im Kalender, „Beginnen mit" und
Vorschau (`62f8eb1`). Zuletzt Phase 5g, die Zusagen der Woche: was zu klären
ist, wer wartet und wer zugesagt hat, am Desktop als Spalten (`21f5b7c`); darin
„Noch nicht angemeldet" — wer beim Senden kein Konto hatte, mit einem Haken für
„persönlich Bescheid gegeben", gespeichert in `assignment_log.persoenlich_at`
(`068db49`) — und unter den Wartenden, wann die nächste Erinnerung von selbst
hinausgeht, samt „Jetzt erinnern" (`202831d`, Aktion `erinnern` von
`send-plan`, je Person und Tag höchstens eine Erinnerung).

**Stand am 14. Oktober 2026:** Phase 6, die Verwaltung, ist live — die
Personenliste mit „Person anlegen" als Blatt (`82812ba`), die Person mit
Karten und „Person bearbeiten" (`a6f69c4`; der Name gilt beim Schließen), die
Einstellungen als Übersicht mit Unteransichten bzw. am Desktop mit Abschnitten
links (`8b57a41`, `7f82c10`), Hilfsdienste mit Reihenfolge und Gruppen mit
freiem Namen (`a487590`) und die Erinnerungen als Zeitleiste (`8cafb79`, von
einem Helfer im eigenen Worktree gebaut). Danach das Review über die ganze
Phase: eine umbenannte Gruppe zieht jetzt durch die geplante Reinigung, ein
doppelter Gruppenname wird abgewiesen, die tote Namens-Absicherung aus der Zeit
vor „Person bearbeiten" ist fort. Es folgen 7 Trolleys, 8 Anmelden per Link, 9
Druckbögen — dort auch „Drucken" in der Leiste von „Plan bearbeiten" — und 10
Feinschliff. Nicht gebaut ist bisher die Wochenspalte links aus
`GDesktopPlanen` („Planung" mit Wochenkarten und „Holen") — sie kommt in Phase
10, mit ihr der Programm-Import, der bis dahin als letzte Karte in den
Einstellungen steht.

Für Phase 10 vorgemerkt vom Betreiber (15.10.2026): **das Logo farblich an das
Design anpassen.** In der App zeichnet `Logo` es schon in den Farben der
Darstellung (Pult in Minze, Plätze in der Textfarbe). Die Dateien tragen aber
noch die Farben vom 4. Oktober — Petrol-Kachel `#17302D`, Plätze `#FBF6EA`,
Pult `#E7B04B`: `public/logo.svg` (daraus `npm run icons`: App-Icons, iOS-Icon,
maskable), `public/logo-klein.svg` (Favicon, `SHELL` in `sw.js`) und, je nach
Wahl, `theme_color`/`background_color` im Manifest. Die Farben auf einer
Design-Fläche vorlegen (Graphit · Minze, hell und dunkel), nicht raten; danach
die Handbuch-Bilder neu, die Seitenleiste zeigt das Logo fast überall.
**Erledigt am 15.10.2026 (10a, `c2798b7b`):** gewählt „A · Graphit" — Kachel
`#1C1E20`, Plätze `#F4F4F1`, Pult in Minze `#86E0B8`; die Form steht einmal in
`src/bausteine/logo-form.ts`, Icons neu aus `npm run icons`.

Für Phase 10 vorgemerkt (15.10.2026, vom Betreiber bestätigt): **der Code in
der Anmelde-Mail — die Lücke am iPhone.** Die Mail trägt nur den Link. Auf dem
iPhone öffnet ein Tipp darauf immer Safari, nie die installierte App vom
Home-Bildschirm, und die hat einen eigenen Speicher: Wer seinen Link per Mail
bekommt, kann sich in der installierten App nicht anmelden und bekommt dort
keine Push-Mitteilungen. Abhilfe: den Code zum Eintippen mit in die Mail
(Texte in `_shared/anmelde-texte.ts`). `send-invite` stellt einen neuen Link
aus und kennt den Code im Klartext; „Link senden" auf der Anmeldeseite erneuert
dagegen nur den Token (`tokenErneuern`) — der Code steht nur als Hash in
`anmelde_links`, ein neuer Code machte den Zettel ungültig. Dazu im Handbuch
die Reihenfolge fürs iPhone: erst zum Home-Bildschirm, dann in der App den Code
eintippen. **Erledigt am 15.10.2026 (10b, `3041c29c`):** entschieden „Immer
neuer Code" — auch „Link senden" stellt einen neuen Link samt Code aus
(`tokenErneuern` ist fort). Ein ausgegebener Zettel gilt danach nicht mehr,
auch nicht für die anderen Personen mit derselben Adresse. Functions
`anmelden` und `send-invite` ausgerollt, Handbücher nachgezogen.

Für Phase 10 vorgemerkt vom Betreiber (15.10.2026, Bildschirmfoto vom Handy):
**die Bedienleiste des Handys unten ist weiß, mit weißen Knöpfen** — Android,
installierte App, dunkle Darstellung, Navigation mit drei Knöpfen. Die
Statusleiste oben ist dunkel, denn die färbt `meta[name="theme-color"]`, das
`index.html` und `darstellung.ts` je Darstellung setzen. Das Manifest trägt aber
noch `theme_color` und `background_color` `#ffffff` aus der Zeit vor T121. Am
Gerät nachmessen, woher Android die Farbe der Leiste nimmt und wer die Farbe
der Knöpfe bestimmt; Hell, Dunkel und Automatisch prüfen. Gehört zusammen mit
den Logo-Farben (Manifest, Startbildschirm). **Behoben am 15.10.2026 (10a):**
Die Leiste der installierten App färbt Chrome nach `theme_color` des
Manifests; fehlt eine Leistenfarbe, zeichnet es helle Knöpfe, und das Fenster
zeigt `background_color`. Beide stehen jetzt auf der Kachelfarbe `#1c1e20`.
**Am Gerät noch zu prüfen:** Android übernimmt das erst mit der
aktualisierten WebAPK (in Chrome `about://webapks` → „Update", oder die App
neu installieren).

Für Phase 10 vorgemerkt aus dem Review der Phase 6 (vorbestehend, klein): Wird
eine weitere Programmsprache zur Sprache der Versammlung, bleibt sie zusätzlich
unter den weiteren stehen („Englisch, Englisch"; `setCongLang` im Reducer).
Der Toast „Programmsprache hinzugefügt — gilt für neue Importe" untertreibt:
Der nächste Import holt die Sprache auch für schon geladene Wochen nach
(`missingVariants`). **Beides erledigt am 15.10.2026 (10b):** `setCongLang`
nimmt die neue Versammlungssprache aus den weiteren, der Toast sagt „… der
nächste Import holt sie auch für geladene Wochen". Der eigene Vorgang „Aufseher zweier Gruppen" (die App
plante nur die erste, `overseerGroup`) ist am 14.10.2026 erledigt — ohne
Gruppenlisten in den Rechten: Fachlich gehört jeder genau einer Gruppe an, und
wer eine leitet, gehört ihr an (Betreiber). Das Gruppenblatt bietet als
Aufseher und Gehilfe nur Mitglieder an, niemand ist beides, und ein
Gruppenwechsel beendet das Amt in der alten Gruppe.

**Stand am 15. Oktober 2026, abends:** Phase 9, die Druckbögen, ist gebaut und
live. Gedruckt wird nicht mehr der Bildschirm, sondern eigenes A4-Papier mit
Kopf (Versammlung, Titel, Zeitraum samt Jahr) und Fuß (Stand, Seite x von y),
freie Plätze gepunktet (`src/druck/`): die Woche mit beiden Zusammenkünften und
den Hilfsdiensten, der Monat knapp und so viele Wochen je Blatt, wie gemessen
passen (`a012e4d`); die S-89-Zettel, sechs je Blatt, und „Diesen Zettel
drucken" ab dem Tablet (`c801149`); die Treffpunkte mit „Anders als sonst" und
die Gruppenbesuche (`145bb30`); die Trolleys über zwei Wochen (`72f58b1`); die
Weiteren Pläne, auch aus „Plan bearbeiten" (`93561e0`). Lange Tabellen laufen
Zeile für Zeile auf dem nächsten Blatt weiter, und jeder Druck zeichnet neu —
ohne `afterprint` behielt der zweite Druck sonst die Blätter des ersten.
Handbücher `feb3e55`, Review `2f006b7`. Gemessen mit `Page.printToPDF`: Seiten
gleich Blättern bei allen sechs Bögen; am Handy hat der Betreiber gedruckt —
„sieht gut aus". Davor am selben
Tag: Die App spricht zwölf Sprachen statt 34 (`97268a9`: de, en, es, fr, it, pl,
ru, uk, ro, tr, ar, fa). Es folgt 10, der Feinschliff.

**Stand am 15. Oktober 2026, spät abends:** Phase 10 läuft. Live sind 10a, das
Logo in Graphit · Minze und die dunkle Bedienleiste am Handy (`c2798b7b`); 10b,
der Code in der Anmelde-Mail und die Versammlungssprache nicht doppelt
(`3041c29c`); 10c, **„Alles Planen"** (`8fab05f4`, `ecb895d4`). Der Betreiber
dazu: *„Planer dürfen auch wochen anlegen und auch wochen ändern. ein planer
plant ja schließlich die woche."* Der Planer holt seitdem das Programm,
richtet die Wochen ein, teilt zu und sendet, und er pflegt Treffpunkte samt
Grundplan, Gruppenbesuche und Weitere Pläne; nur Personen und Einstellungen
(mit Trolleys, Gruppen, Hilfsdiensten, Links) bleiben beim Admin. Die
Richtlinien fragen `darf_zuteilen()`, das Schema ist ausgerollt; die Function
`zuteilen` mit ihrer Grenze ist aus dem Repo und aus Supabase gelöscht.
**Offen beim Betreiber:** die Mitgliedsrechte-Probe fahren
(`node scripts/mitgliedsrechte-probe.mjs`) — (35), (38)–(40), (42), (50),
(53), (55), (60) sind umgedreht, (80) und (81) neu.

**Stand am 16. Oktober 2026, früh: Phase 10 ist fertig.** Dazu kamen 10d, die
Wochen beim Planen (`9815d416`): am Handy, am Tablet und auf kleinen Desktops
die Seite „Planung" mit jeder Woche ab der laufenden — Spanne, Anlass oder
wann, „Probleme: n", „Offen: n" oder „Bereit zum Senden", die Spur —, darunter
die nächste Woche mit „Holen" und „Auch zu planen"; ab 1400 px dieselben
Wochen als Spalte links neben dem Plan. „Holen" öffnet das Blatt „Programm
holen" mit Vorschau (Abschnitte, Punkte, Sprachen) und „Übernehmen und
zuteilen", „Nur übernehmen", „Abbrechen"; der Import ist aus den
Einstellungen fort. Dann 10e: die alten Übergangs-Tokens sind gestrichen, drei
seit Phase 5 tote Bausteine mit ihnen (`4854021c`), die Toasts neu gefasst
(`7e57c4d1`), die Chips der Planungs-Karte mit den Wörtern der Wochen und alle
Handbuch-Bilder neu (`0370689a`); Schriftstufe und Rechts-nach-links
nachgemessen, ohne Befund. Review der Phase `945e339d`. **Bewusst nicht
gebaut:** die Karte „Als Nächstes" oben auf der Seite „Planung" (`GWochen`) —
sie wiederholte die erste Woche darunter, und die Planungs-Karte auf dem Start
sagt dasselbe. Der Betreiber hat das am 16.10. bestätigt: Sie bleibt weg.

**Stand am 16. Oktober 2026, vormittags:** Nach Phase 10 lief die Fehlersuche
(14 Commits `a6ea6e8b`…`ccb8d72c`, darunter das Arbeitsheft ab Januar 2027 und
der „Vortrag des Vorsitzenden"), danach ihr Review (`e19ccfbe`, kein Fehler,
drei Bereinigungen). Die offenen Fragen hat der Betreiber entschieden, alle
umgesetzt und live: „Link senden" macht den alten Link erst ungültig, wenn die
Mail hinausging (`e10a927f`, anmelden v7); die Wochenspalte zeigt die Spur in
Punkten, ihre Karten und der Kopf des Plans brechen um, statt abzuschneiden
(`3bf72a2d`); der „Vortrag des Vorsitzenden" bleibt beim Vorsitzenden; jede
neue Ausgabe des Arbeitshefts prüft `node scripts/heft-pruefen.mjs en`
(`4f814f5c`, import-week v49). **Offen beim Betreiber:** wie zuvor die
Mitgliedsrechte-Probe, `INVITE_FROM` und „Allow new users to sign up" aus, die
WebAPK am Handy aktualisieren. Nachgeprüft und kein Befund: (D) Die Bremse
gegen Code-Raten liest den ersten Eintrag von `x-forwarded-for` — gemessen mit
einer Wegwerf-Function (danach gelöscht, nichts in der Datenbank): Die
Plattform setzt die Kette selbst und verwirft, was der Aufrufer mitschickt; ein
selbst gesetztes `cf-connecting-ip` weist Cloudflare ab. Steht jetzt an
`absenderVon` (anmelden v8). (E) Holen zwei Planer dieselbe Woche, scheitert
beim zweiten das Speichern an `unique(congregation_id, start)`, er liest
„Änderung konnte nicht gespeichert werden — bitte neu laden", und die App lädt
still neu.

**Stand am 15. Oktober 2026:** Phase 8, das Anmelden per Link, ist gebaut und live
(`05ab564`, `ddf4069`, `c3d3926` und die Skripte danach). Ein Kennwort gibt es
nicht mehr, auch kein Registrieren: Der Admin gibt jeder Person ihren Link — per
E-Mail (`send-invite`; ohne `INVITE_FROM` dieselbe E-Mail aus dem eigenen
Mail-Programm) oder auf einem Zettel mit QR-Code und Code zum Eintippen, sechs je
A4. Ein Link gilt 30 Tage und mehrfach; ein neuer ersetzt den alten samt
Zettel. Das Konto entsteht beim ersten Öffnen (Function `anmelden`, Konto-Id =
Person-Id, interne Adresse unter `.invalid`) mit den vorgemerkten Rechten. Auf
der Anmeldeseite: „Link senden" (immer dieselbe Antwort, je Person höchstens
eine Mail in zehn Minuten), „Zettel scannen" (BarcodeDetector, sonst jsqr) und
„Code eintippen" (zeigt erst, wem der Code gehört). Codes werden je Absender
und insgesamt gedrosselt. Die Personen zählen angemeldet · Link gesendet · ohne
Link; „Links senden" geht an alle, die die Liste zeigt. Einladungscodes und
`redeem_invite` sind fort. Den Notzugang stellt `scripts/zugang-ausstellen.mjs`
aus; `versammlung-anlegen.mjs` gibt dem ersten Admin seinen Link, und
`versammlung-zuruecksetzen.mjs` lässt ausgegebene Links gelten.

**Offen in Phase 8:** beim Betreiber `INVITE_FROM` setzen und in Supabase das
Registrieren abschalten („Allow new users to sign up" — nicht den
E-Mail-Anbieter). Die bestehenden Konten (alte Ids, mit Kennwort) sind am
15. Oktober gelöscht — Testbetrieb, „wir löschen einfach alles und fangen neu
an"; die Konten der Mitgliedsrechte-Probe bleiben als Werkzeug.

**Stand am 14. Oktober 2026:** Phase 7, die Trolleys, ist gebaut und live. Statt fester
Termine mit Schichten legt die Versammlung ihre Trolleys an (Einstellungen
„Gruppen und Trolleys": Name, wo man ihn abholt, Hinweis), und wer das
Trolley-Recht hat, trägt sich selbst ein — von 6 bis 22 Uhr in halben Stunden,
mit Partner oder allein mit „Partner gesucht", ein anderer kann dazukommen.
Geschrieben wird nur über die Function `trolley`, die dem anderen Bescheid sagt;
die Datenbank prüft Raster, freien Trolley, niemanden doppelt und das Recht
unter einer Sperre je Versammlung und Tag. Am Vortag erinnert `send-reminders`
alle, die eingetragen sind. Der eigene Termin steht auf Start und unter „Meine
Aufgaben" (verabredet, ohne Zusage). Das öffentliche Zeugnisgeben mit Stand und
Schicht ist fort — Tabellen, Schlüssel (`oz|…`), Mitteilungen, Proben (die
Mitgliedsrechte-Probe misst jetzt die Fälle (71)–(79)). Das Partner-Wort ist je
Sprache an jw.org gemessen (Leitfaden für Trolleys 2015, Arbeitsheft 2021,
Index), nicht das des S-89-Zettels.

Entschieden am 14. Oktober 2026 (aus Phase 5g, „A"): Der Haken „weiß Bescheid"
zählt im Schritt „Zusagen" der Spur wie eine Zusage, und wer ihn hat, steht
nicht mehr in der Meldung „nicht erreichbar" (`98630c5`).

**Entschieden am 15. Oktober 2026 morgens** (nach dem Review über das ganze
Repo, Frage für Frage):

- **„Zuteilung zurückgezogen" auch an Gesendete:** Wem der Platz mit „Plan
  senden" mitgeteilt wurde, erfährt einen Entzug sofort, auch ohne Zusage; wer
  abgesagt hat, nicht. Vor dem Senden bleibt Umsortieren still. Umgesetzt
  (`entzogeneZuteilungen`), Handbücher und „Sofort gemeldet" in allen Sprachen
  nachgezogen.
- **Phase 8 (Anmelden per Link):** ein Link gilt mehrfach, 30 Tage, ein neuer
  macht den alten ungültig; QR-Code über eine kleine Bibliothek, nur auf dem
  Druckbogen geladen; jedes Konto mit einer internen Adresse (48 Personen ohne
  E-Mail, 11 Adressen geteilt); die bestehenden Konten werden **neu angelegt**;
  den Notzugang des Betreibers stellt ein Skript aus. `send-invite` wird dabei
  gehärtet. Beginn erst nach der Mitgliedsrechte-Probe und auf ein Wort.
- **Gelassen, wie es ist:** das Löschrecht des Gruppenaufsehers für alle
  Treffpunkt-Zusagen und die Übersetzungs-Abwägungen der Trolleys.

**Nachentschieden am 13. Oktober 2026** — was in den ersten Phasen offen
geblieben war, auf *„kannst du mich alles abfragen, was offen ist oder wo ich
eventuell nochmal etwas nachentscheiden sollte?"*:

- Die Zusätzliche Klasse gilt weiter für alle Wochen, kein Schalter je Woche.
- Ein Programmpunkt lässt sich **umbenennen** — alle unter „Unser Leben als
  Christ", auch die aus dem Arbeitsheft, nicht die der Kreisaufseher-Woche. Die
  **Minuten** stellen −/+ in Einerschritten statt eines Felds. Zugeteilt wird
  nicht im Blatt des Punkts, nur im Plan.
- „Automatisch" bekommt „Ganze Woche" wie gezeichnet; der S-89 bleibt im Plan.
- Von dem, was beim Umbau wegfiel, kommt nur das ✕ an der Push-Karte zurück
  (je Gerät, wie früher). „Alle löschen" in den Mitteilungen, die Gesamtzahl
  „nicht besetzbar" und der Hinweis im Plan bleiben weg.
- Functions und Schema rollt Claude aus; Resend und `INVITE_FROM` richtet der
  Betreiber ein. Auf echten Geräten wird nach dem Umbau geprüft.
- T114 ist entschieden (ein Konto je Versammlung, neue Versammlungen per
  Skript), T106 geht in Phase 8 auf, und Zusagen bleiben am Platz.
- Die Wochenspalte links am Desktop (`GDesktopPlanen`) kommt in Phase 10.
- Gruppenbesuche **ohne Automatik**: *„der dienstaufseher legt die besuche
  einfach selber manuell an … maximal 12 termine im jahr"*. Beim Anlegen
  vorbelegt sind die Gruppe, die am längsten nicht dran war, die Woche einen
  Monat nach dem letzten Besuch und dessen Besucher. „Takt", „Reihenfolge" und
  „Reihum füllen" aus dem Entwurf entfallen, ebenso „Reihum verteilen".
- Der Grundplan bekommt **keinen festen Leiter** („Nein, wie heute") — die
  Zeile „Leiter: …" aus `GGrundplan` entfällt.

**Abgeschlossen am 6. November 2026:** Die Prüfung auf echten Geräten bestand
(Betreiber: „hake als erfolgreich ab"), und die Mitgliedsrechte-Probe nach
„Alles Planen" lief am selben Tag gegen die Testversammlung grün — 0 von 47
verbotenen Versuchen durch, alle 41 Gegenproben durch.

---

## Aufgenommen am 12. Oktober 2026 — Vortragsplan (T122)

### T122 · Vortragsplan aus dem Planungsprogramm übernehmen 🏗 ✅ erledigt und ausgerollt (12. Oktober 2026)

**Wortlaut:** *„es wäre nicht schlecht die vortragsplanung zu integrieren in die
app. allerdings darf ich nur die namen und versammlung der externen
vortragsredner in der cloud speichern. keine email oder telefonnummer."* Dann:
*„wir machen erst mal einen import der daten aus dem externen tool. das tool ist
sehr gut und darauf ausgelegt das planen einfach zu machen. diesen comfort können
wir nur mit viel aufwand nachbilden. … das importformat können wir selber
festlegen. das einzige problem, das ich sehe ist, dass die planung oft schon
monate im vorraus gemacht wird."* Und: *„das import format soll nicht csv sein,
sondern xml"*.

**Entschieden am 12. Oktober 2026:** Das Planungsprogramm (nicht New World
Scheduler) bleibt, die App übernimmt dessen Plan. **Der Planer** übernimmt ihn in
der App. **Das Programm ist führend**: Ein erneuter Import überschreibt, was in
der App am Vortrag geändert wurde, und was im Zeitraum der Datei nicht mehr
steht, entfällt. Vorträge zeigt die App **nur in ihrer Woche**, keine eigene
Liste. Format **XML**. In die Cloud gehen von auswärtigen Rednern nur Name und
Versammlung (dazu Thema und Lied je Termin), nie Telefon oder E-Mail.

**Gebaut am 12. Oktober 2026:**

- **Format** `docs/vortragsplan-import.md` mit Beispiel
  `docs/vortragsplan-beispiel.xml` (ein Test liest das Beispiel):
  `<vortragsplan version="1" von bis>`, je `<vortrag datum>` die Elemente
  `redner` (mit `eigener="true"`), `versammlung`, `thema`, `lied`.
- **Gelesen auf dem Gerät** (`src/lib/vortragsplan-xml.ts`): Kodierung aus BOM
  oder Deklaration, unbekannte Felder werden übergangen und in der Vorschau
  genannt („Bleibt auf diesem Gerät"), fehlerhafte Vorträge mit Datum gemeldet,
  zwei Vorträge in einer Woche abgewiesen.
- **Wochen, die es noch nicht gibt,** werden vorgemerkt: Tabelle `vortraege`
  (RLS `vortraege_zuteilen`: nur Admin und Planer), eingetragen beim Anlegen der
  Woche in `neueWocheEinordnen` — für den Knopf und `wochen-importieren.mjs`,
  wie die Gruppenbesuche. Der nächste Import räumt überholte Vormerkungen ab.
- **In angelegte Wochen** schreibt der Import über `assignSlot`,
  `editTalkTheme` und `setOpeningSong` — die Grenze des Planers
  (`zuteilen-grenze.ts`) lässt das ohne Änderung durch. Ein eigener Redner wird
  über den Namen seiner Person zugeordnet und bekommt Aufgabe, Zusage und
  Erinnerung; wer seinen Vortrag verliert, verliert die Zusage und erfährt es.
  Übersprungen: Vorträge, deren Tag vorbei ist, Wochen mit fehlerhaftem Eintrag
  in der Datei, Kreisaufseher, Kongress, Gedächtnismahl am Wochenende,
  ausgefallene Zusammenkunft. Ob ein Vortrag im Zeitraum der Datei liegt,
  entscheidet der Tag der Zusammenkunft, nicht seine Woche.
- **Oberfläche:** Planen › Zusammenkünfte › Wochenende, ganz unten „Vortragsplan"
  (`VortragsplanPanel.tsx`) — **seit 18.10.2026 bei den Wochen**: Karte unter
  „Holen" auf der Seite „Planung" und in der Wochenspalte am Desktop
  (`VortragsplanKarte.tsx`; der Betreiber hatte das Feld nicht gefunden),
  Vorschau als Blatt, erst „Übernehmen" schreibt. Das
  Blatt hängt per Portal am Dokument: Im Wochen-Streifen (`transform`) lag es
  im Browser gemessen unter dem Bildrand, samt Knöpfen. 25
  neue Texte in allen 33 Sprachen; Fachwörter wie in `translate-data.ts`
  gemessen. Handbuch `planer.md`, Abschnitt „Vortragsplan übernehmen".
- **Nebenbei behoben:** Das Feld für das Vortragsthema und das für das
  Anfangslied zeigten nach einer Änderung von außen den alten Wert — und
  schrieben ihn beim Verlassen des Felds zurück. Der Schlüssel der ungesteuerten
  Felder trägt jetzt den gespeicherten Wert.
- **Tests:** Logik, Leser, Reducer, Speichern, Planer-Grenze, Oberfläche,
  Schema-Recht; zwölf Sabotage-Proben (`vp-*`, `co-thema-feld-schluessel`), alle
  bewacht.
- **`/simplify` und `/code-review max` am selben Tag:** vereinfacht (Namensabgleich
  über `eindeutigeNamen`, Nachschlagen per `Map`, eine Tabelle statt zwei im
  Blatt); das Themenfeld der Kreisaufseher-Woche hatte dieselbe Schwäche wie
  Thema und Lied und ist mit behoben. Das Review fand zwei echte Fehler: Der
  Zeitraum der Datei wurde auf Montage gerundet — eine Datei bis Montag, 30.11.,
  hätte den Vortrag vom 6.12. gestrichen —, und ein fehlerhafter Eintrag ließ
  den Vortrag seiner Woche entfallen. Beides behoben, dazu „vorbei" am Tag statt
  an der Woche, Lesefehler der Datei mit Meldung, eindeutige Schlüssel in der
  Fehlerliste.

**Ausgerollt am 12. Oktober 2026:** Der Betreiber hat `supabase/schema.sql`
eingespielt (Tabelle `vortraege` und ihre Regel), danach gepusht — live seit
17:56 Uhr (`shell-0d575ae`). Die Live-Probe der Mitgliedsrechte kennt
`vortraege` seitdem (Fälle 65–70: Mitglied und Gruppenaufseher sehen keine
Vormerkung und legen keine an, der Planer beides); grün am selben Tag um
18:15 Uhr. Das Handbuch-Bild kommt mit den übrigen in T121, Phase 10.

Der NWS-Import der Wochenplanung schreibt weiterhin Redner, Thema und Lied aus
NWS — nach einem Neuaufbau den Vortragsplan neu übernehmen (das Zurücksetzen
leert `vortraege`).

---

## Aufgenommen am 16. Oktober 2026 — Übersetzungen (T123)

### T123 · Jede Übersetzung prüfen — im Wörterbuch und in der Oberfläche 🏗 ✅ erledigt und ausgerollt (16. Oktober 2026)

**Wortlaut:** *„nimm in die todo liste auf, dass du jede einzelne übersetzung
prüfst. und auch in der oberfläche prüfst ob auch jeder einzelne text übersetzt
wird, der übersetzt werden sollte."*

Damit ist B4 (unten, am 23. August gestrichen) wieder da — diesmal prüft Claude,
nicht der Betreiber. Bisher galt nur: jeden **neuen** Schlüssel in allen
Sprachen lesen. Der Bestand davor ist nie als Ganzes gelesen worden.

**1. Jede einzelne Übersetzung prüfen.** 745 Schlüssel aus `src/i18n/de.ts` in
den elf Overlays (`en es fr it pl ru uk ro tr ar fa`), also gut 8 000 Texte,
dazu, was nicht im Wörterbuch steht: die Texte der Functions
(`send-reminders/texte.ts`, `substitute/texte.ts`, die Anmelde-Mail, „Plan
senden"), die Begriffe aus den jw.org-Daten (`translate-data.ts`), Bibelbücher
und Sprachnamen. Je Text:

- sagt er dasselbe wie der deutsche — nicht nur ungefähr;
- Fachwörter wie auf jw.org in dieser Sprache (Versammlung, Vorsitz, Zuteilung,
  Dienstamtgehilfe …), und dasselbe Ding überall mit demselben Wort;
- Anrede durchgehend gleich (du/Sie je Sprache), Genus und Zahl stimmen;
- zitierte Knöpfe heißen so, wie der Knopf in dieser Sprache wirklich heißt;
- Platzhalter (`{n}`, `{name}`) vollständig, Zahlen über `Intl`;
- Satzzeichen der Sprache (Französisch: geschütztes Leerzeichen vor `:` `?`
  `!`), in Arabisch und Persisch keine verdrehte Leserichtung;
- gleich wie Deutsch nur, wo es gewollt ist (Eigennamen, „jw.org").

Ergebnis je Sprache: eine Liste der Korrekturen, eingespielt mit Begründung.

**2. In der Oberfläche prüfen, ob jeder Text übersetzt wird, der übersetzt
werden sollte.** Jeden Bildschirm, jedes Blatt, jeden Dialog, jeden Toast, die
Druckbögen und die Mitteilungen in jeder App-Sprache auf `/demo.html` (`l=…`)
durchgehen und alles sammeln, was sichtbar oder vorgelesen wird — Text,
`aria-label`, `title`, Platzhalter. Gesucht ist Deutsch, das durchrutscht: fest
eingebaute Sätze, Meldungen des Servers, Datenwerte (Abschnitte, Rollen,
Dienste, Rückfall-Zeilen des Imports), Seitentitel und Manifest. Was
unübersetzt bleiben soll, bleibt es: Namen, Liedtitel und Stellenangaben, wie
jw.org sie liefert.

**Wie prüfen:** Werkzeug zuerst — je Sprache die sichtbaren Texte aller
Zustände aus dem Handbuch-Manifest und der Blätter einsammeln und gegen die
deutschen Werte des Wörterbuchs stellen (Treffer = Verdacht); danach von Hand
lesen. Vorhandene Wachen erweitern (`oberflaeche-fremdsprache.test.tsx`,
`beschriftungen-quelle.test.ts`, `rollen-uebersetzt.test.ts`), jeder Fund wird
eine.

**Abnahme:** jede Sprache einmal vollständig gelesen, mit Liste; in jeder
Sprache ein Durchgang durch die Oberfläche ohne ungeklärtes Deutsch; jeder
Fund mit Wache.

**Erledigt am 16. Oktober 2026** (`61030b9c`, Bericht mit allen Korrekturen
und ihren Gründen: [t123-uebersetzungen.md](t123-uebersetzungen.md)). Ein
Helfer hat geprüft, die Hauptsitzung hat jede Korrektur vor dem
Zusammenführen gelesen.

- **Teil 1:** alle 745–747 Schlüssel in elf Sprachen gelesen — 341
  Korrekturen im Wörterbuch, 18 in FRAG, 3 Function-Titel. Durchgehend:
  „Absagen" hieß in acht Sprachen wie „Abbrechen"; die Treffpunkte heißen
  wie auf jw.org; „offen" als „zu besetzen"; Sätze, die Schwestern
  mitmeinen. Zwei neue Schlüssel (`personNameLbl`, `toastTitelEingeben`).
  Sprachnamen (482 × 11) vollständig, nichts geändert.
- **Teil 2:** `tests/oberflaeche-durchgang.test.tsx` geht durch die ganze
  Oberfläche (Ukrainisch mit Tiefe 3 über rund 1 700 Ansichten, die
  übrigen Sprachen mit Tiefe 1) — nirgends Deutsch. Ein Fund: Die Glocke
  ließ die Bezeichnung hinter „Termin: " deutsch (behoben, bewacht).
  Dazu italienische Wochenspannen ohne führende Null.
- **Ausgerollt:** send-plan v35, send-reminders v60, substitute v44,
  trolley v8, anmelden v11, send-invite v24, import-week v51.

**Offen gelassen, mit Belegen im Bericht:** Beschreibung in Manifest und
`<meta>` deutsch; französisches geschütztes Leerzeichen vor „:" in vom Code
erzeugten Zeilen; „Studienartikel 28" übersetzt nur der Wörterbuch-Pfad;
türkische Vorlage für „lmd Lektion 9" ohne Punktnummer; Anrede und Genus im
Arabischen, der Trolley-Partner männlich; das Rollenwort des Ratgebers (ru,
uk, tr); persisch „تکلیف" (S-38) gegen „وظیفه" (App); ICU-Wochenspannen in
tr und fa anders als auf jw.org; die tote Regel `zut`; im Russischen heißt das
Konto mal „учётная запись", mal „аккаунт" (beim Zusammenführen bemerkt).

---

## Aufgenommen am 16. Oktober 2026 — Rechte zum Testen umschalten (T124)

### T124 · Befristet: die App mit den Rechten einer anderen Stufe ansehen 🔧 ✅ erledigt und ausgerollt (17. Oktober 2026)

**Wortlaut:** *„einen schalter, der zur laufzeit es möglich macht, dass man in
der app umschaltet welche rechte man hat. ich würde gern testen und sehen, was
so ein normaler verkündiger, ein planer, ein gruppenaufseher und ein admin so
alles sehen und wo die unterschiede liegen. und es wäre hilfreich, wenn man das
einfach umschalten kann. das würde natürlich später wieder ausgebaut werden. und
solange es eingebaut ist, sollte es natürlich nur für admins verfügbar sein"*

**Ziel:** Der Admin schaltet zur Laufzeit zwischen den vier Stufen um —
Verkündiger, Gruppenaufseher, Planer, Admin — und sieht die App so, wie ein
Konto mit diesen Rechten sie sieht: Navigation, Bildschirme, Knöpfe,
Mitteilungen. Befristet: Nach den Tests wird der Schalter wieder ausgebaut.

**Wo:** Jede Antwort auf „wer darf was" folgt aus `rechteVon()` in
`src/data/rechte.ts` (rund 20 Aufrufer: Navigation, Reducer `navigate`,
Planen, Druck, Mitteilungen). Die Ansicht legt sich dort über die echten Werte
(`planner`, `zuteiler`, Gruppe) — eine Stelle statt zwanzig. Mitnehmen, was an
`rechteVon` vorbei entscheidet, etwa `darfAbwesenheitBearbeiten` (liest
`planner` selbst); eine Probe hält fest, dass kein Rechte-Entscheid mehr daran
vorbeigeht.

**Regeln:**

- **Nur für Admins:** angeboten, wenn das *echte* Konto `members.planner` hat —
  geprüft am echten Wert, nicht an der Ansicht. Sonst verschwände der Schalter
  mit dem Umschalten auf „Verkündiger", und es gäbe kein Zurück.
- **Nicht unter Einstellungen:** Die sieht schon der Planer nicht. Vorschlag:
  Die Zeile unter dem Namen (Seitenleiste, Menü am Handy) wird für Admins zum
  Schalter.
- **Sichtbar, solange er wirkt:** eine Leiste „Ansicht als Verkündiger" mit
  einem Tipp zurück. Vorschlag: nichts speichern — nach dem Neuladen gilt wieder
  das echte Recht.
- **Der Gruppenaufseher braucht eine Gruppe:** Beim Admin ist `gruppe` immer
  `null` (`aufseherGruppe`). Die Ansicht nimmt die Gruppe, der der Admin
  angehört, oder lässt eine wählen. Die Stufe gibt sie selbst mit: `rechteStufe`
  fragt `overseerId` und nennte den Admin sonst „Gehilfe". Der Gehilfe hat
  dieselben Rechte wie der Aufseher und braucht keine eigene Stufe.
- **Fällt der Bildschirm weg, geht es zum Start** — steht man etwa auf Personen
  und schaltet auf Planer, dieselbe Wache wie `navigate`.
- **Beschriftung:** Die Namen der Stufen gibt es schon (`RECHTE_STUFE_KEY`); neu
  sind nur Schalter und Leiste — in allen zwölf Sprachen, auch befristet.

**Grenzen, die der Schalter nicht aufhebt:**

- **Die Datenbank kennt nur das echte Recht.** Gezeigt wird, was die App einer
  Stufe anbietet, aber mit den Daten des Admins: Was die RLS einem Verkündiger
  gar nicht liefert (fremde `members`-Zeilen, die Rechte anderer), liegt trotzdem
  im Speicher und erscheint überall, wo die App nicht selbst nach Rechten
  filtert. Die echte Sicht misst weiter die Mitgliedsrechte-Probe mit den
  Probe-Konten der Testversammlung.
- **Was man in der Ansicht tut, ist echt:** Geschrieben wird mit dem Admin-Recht
  in die echte Datenbank. Vor dem Bau klären: Schreiben in der Ansicht erlauben
  (und deutlich sagen) oder sperren wie offline (`VIEW_ACTIONS` in
  `readonly.ts`).

**Ausbau:** alles in einem Modul mit einer Einhängestelle in `rechteVon` und
einem Schalter in der Oberfläche — dann ist der Ausbau eine Datei und zwei
Zeilen.

**Wie prüfen:** Je Stufe zeigt die Ansicht dieselbe Navigation, dieselben
Planen-Knöpfe und dieselben Mitteilungen wie `rechteVon` mit den echten Werten
dieser Stufe (Probe über alle Bildschirme). Ein Konto ohne Admin-Recht sieht den
Schalter nie, auch nicht über einen Hash (Probe). Nach dem Neuladen gilt wieder
das echte Recht.

**Umgesetzt (17. Oktober 2026, in Abwesenheit des Betreibers):**

- `src/data/ansicht.ts` trägt die Stufen und ihre Rechte; `rechteVon` und
  `rechteStufe` fragen je eine Zeile danach, nur für ein echtes Admin-Konto.
  `ansicht` steht im Zustand, nirgends gespeichert; `setAnsicht` prüft das
  echte Recht und führt zum Start, wenn der Bildschirm wegfällt.
- **Schalter im Profil** („Ansicht zum Testen" → „Ansehen als"), nicht in der
  Zeile unter dem Namen: Die ist ein Knopf zum Profil, ein Schalter darin wäre
  ein Knopf im Knopf. Das Profil sieht jede Stufe, die Karte steht dort am
  echten Recht. Der Gruppenaufseher spielt **nur die eigene Gruppe**, ohne
  eigene fehlt die Stufe (Review 17. Oktober, Betreiber: *„Nur die eigene
  Gruppe"*). Bis dahin die eigene, sonst die erste, und eine andere war wählbar
  — gewirkt hat eine fremde aber nur beim Planen.
- **Leiste** oben auf jedem Bildschirm, „Ansicht als …" mit **Beenden**.
- **Schreiben bleibt erlaubt** — erst vorläufig entschieden, als der Betreiber
  nicht da war, am 17. Oktober von ihm bestätigt: *„schreiben erlaubt
  lassen"*. Alles, was die Ansicht anbietet, darf der Admin ohnehin, und
  gesperrt (wie offline) sähe die App anders aus als bei der Stufe. Die Leiste
  und die Karte sagen, dass es echt ist.
- An `rechteVon` vorbei entschied nur `darfAbwesenheitBearbeiten` — jetzt
  darüber. `tests/rechte-nur-ueber-rechtevon.test.ts` hält fest, dass niemand
  sonst `planner`/`zuteiler` selbst liest.
- **Proben:** die Rechte je Stufe gegen ein echtes Konto (`rechte.test.ts`), der
  Reducer, die Karte im Profil, und `src/app/ansicht.test.tsx`: je Stufe jeder
  Bildschirm (Programm und Planen je Reiter) Text für Text gleich dem echten
  Konto — bis auf Leiste und Karte. Sieben Einträge im Mutationskatalog, alle
  bewacht.
- **Ausbau:** `src/data/ansicht.ts`, `src/app/AnsichtLeiste.tsx`,
  `src/profil/AnsichtKarte.tsx`, `src/app/ansicht.test.tsx`, die Texte
  `ansicht…` (zwölf Sprachen), das Feld `ansicht` und die Aktion `setAnsicht`,
  je eine Zeile in `rechteVon`/`rechteStufe`, die Einträge `ansicht-…` im
  Mutationskatalog, der Abschnitt im Handbuch.

**Am 6. November 2026: Die Ansicht bleibt, unbefristet** (Betreiber, nach den
Tests auf echten Geräten). Die Liste oben gilt damit nicht mehr als Auftrag;
sie bleibt stehen, falls die Ansicht doch einmal gehen soll.

## Aufgenommen am 16. Oktober 2026 — Aufbewahrung und Auswertung (T125, T126)

### T125 · Nur so lange aufbewahren, wie es gebraucht wird 🏗 ✅ erledigt und ausgerollt (16. Oktober 2026)

**Wortlaut:** *„überleg dir wie man es am besten macht, dass alle daten, die
älter als 8 wochen sind, automatisch gelöscht werden, denn wir wollen ja keine
daten sammeln, die wir nicht brauchen"* — präzisiert: *„8 wochen älter gezählt
vom tagesaktuellen datum … das muss nicht tagesgenau sein"*, dann: *„ach ja die
faire verteilung. dann müssen wir wohl doch länger daten behalten als 8
wochen. vermutlich eher 1 jahr … weil manche verkündiger haben ja nur alle
paar monate mal eine zuteilung"* und *„der import von nws soll auch maximal
die zuteilungen von 1 jahr in der vergangenheit holen."*

**Zwei Fristen, beide ab dem Montag der laufenden Woche gezählt:**

- **Ein Jahr** für die Wochen und alles, was zu ihnen gehört: Programm samt
  Zuteilungen (`weeks`), Treffpunkte (`fs_weeks`), Zusagen, Versand-Tagebuch,
  Gruppenbesuche, vorgemerkte Vorträge, Weitere Pläne samt Einträgen. Die
  Automatik misst „wer wartet am längsten" über alle geladenen Wochen
  (`assignmentDistance`), das Zuteilen-Blatt zeigt „zuletzt vor 12 Wochen".
  Was an einer Woche hängt, bleibt so lange wie sie — eine Woche ohne ihre
  Zusagen zeigte an jedem Platz „wartet auf Bestätigung".
- **Acht Wochen** für alles andere: Mitteilungen, Erinnerungs-Tagebuch,
  Abwesenheiten samt Grund (ab ihrem Ende), Trolley-Termine, abgelaufene
  Anmelde-Links. Die Fehlversuche beim Anmelden (IP-Adressen) nach einem Tag.

Stammdaten (Personen, Haushalte, Gruppen, Dienste, Grundplan, Trolleys,
Konten, Push-Abos) haben kein Alter und bleiben.

**Drei Stellen halten dieselbe Grenze:** das Laden (die App holt nichts
Älteres, die Folgeseiten gleichzeitig), das Aufräumen in der Datenbank
(`alte_daten_loeschen`, einmal die Woche per `pg_cron`, ohne Function und ohne Secret)
und die Importe aus NWS und jw.org. Die Zahlen stehen einmal in
`src/data/aufbewahrung.ts`; `tests/aufbewahrung.test.ts` hält die SQL-Seite
gleich und verlangt für jede Tabelle im Schema eine Regel oder einen Grund,
warum sie keine braucht. Im Repo seit dem 16. Oktober 2026.

**Scharf geschaltet wird erst nach einer Probe ohne Löschen**
(`alte_daten_loeschen(true)`, Anzahl je Tabelle) und einem Wort des
Betreibers — gelöscht ist gelöscht. Dafür braucht es das Schema in der
Datenbank und `supabase/cron-aufraeumen.sql`.

**Auch das Protokoll von Supabase Auth** (`auth.audit_log_entries`, je
Anmeldung E-Mail und IP-Adresse) geht nach acht Wochen — Betreiber auf die
Frage: *„ja"*. Die Tabelle steht nicht in `schema.sql`; der Lauf nimmt ihren
Namen samt Schema (`regclass`). Entzieht Supabase das Recht daran, räumen die
übrigen Regeln trotzdem. Dieses Projekt schreibt das Protokoll gar nicht erst
in die Datenbank (Authentication → Audit Logs): Die Tabelle war leer, nichts
je eingefügt — die Regel greift, falls es jemand einschaltet.

**Zusagen und Versand-Tagebuch** bleiben ein Jahr mit ihrer Woche. Betreiber:
*„kann man so machen, aber die zusagen usw könnten auch früher gelöscht werden.
aber lass es ruhig so."* Ein kürzerer Schnitt ist also erlaubt, wenn er
gebraucht wird — mit der Folge von oben (alte Wochen zeigten „wartet").

**Stand 16.10.2026, 21:15 — Schema eingespielt, Probelauf gezeigt.** Beide
Funktionen gehören `postgres`; anon und authenticated haben kein Recht (REST:
`401 42501`, Gegenprobe mit erfundenem Namen `404 PGRST202`). Der Probelauf
zählte in jeder Tabelle 0 Zeilen über der Frist, nur einen Fehlversuch beim
Anmelden älter als einen Tag. `pg_cron` 1.6.4 ist da, als Zeitplan stand nur
`jw-send-reminders-daily`.

**Zeitplan angelegt am 16.10.2026, 21:33** — Betreiber: *„ja reicht, wenn es
einmal die woche läuft"*. `jw-alte-daten-loeschen` läuft montags um 03:30 UTC
(`30 3 * * 1`, als `postgres`), gleich nachdem die Grenzen weitergerückt sind;
an anderen Tagen fände er nichts Neues. Die Fehlversuche beim Anmelden räumt
`anmelden` bei jedem neuen selbst ab. Erster Lauf: 19. Oktober 2026 —
nachgesehen in `cron.job_run_details`: um 03:30 UTC gelaufen, `succeeded`.

**Mitteilungen** löscht der Erinnerungslauf schon nach 30 Tagen, sobald er
wirklich sendet (`pruneNotifications` in `send-reminders`, nur mit
`SEND_PUSH`). Für sie sind die acht Wochen also die Obergrenze. Zwei Stellen
für dieselbe Tabelle: Die 30 Tage sind älter und strenger, die Regel hier fängt
auf, was liegen bleibt.

**Später zu entscheiden:** `auth.sessions` hält je angemeldetem Gerät
IP-Adresse und Browserkennung, solange die Anmeldung gilt. Ohne Höchstdauer
für Sitzungen räumt Supabase sie nicht ab. Am 16.10. waren es 12, die älteste
vom 12.10. Möglich wäre eine Regel für Sitzungen, die ein Jahr unbenutzt
sind; das Gerät bräuchte danach einen neuen Link.

**Entschieden und umgesetzt am 19. Oktober 2026** (Betreiber: nach einem
Jahr): `alte_daten_loeschen` löscht `auth.sessions` mit `updated_at` vor
einem Jahr. Gemessen vorher: `updated_at` zieht bei jeder Erneuerung des
Tokens mit (wie `refreshed_at`), die Fremdschlüssel von
`auth.refresh_tokens` und `auth.mfa_amr_claims` löschen kaskadierend mit, und
der Eigentümer der Funktion darf löschen. Ausgerollt vor dem Push, danach
der Probelauf (`alte_daten_loeschen(true)`). README und Planer-Handbuch
nennen die Frist; Probe in `tests/aufbewahrung.test.ts`, Mutationseintrag
`aufraeumen-sitzungen`.

**Nachgezogen am 17. Oktober 2026 (für T126):** Abwesenheiten bleiben ein Jahr
ab ihrem Ende, ihr Grund nur acht Wochen — der Lauf leert dann
`absences.reason` (Zeile `absences.reason` in seinem Ergebnis). Dazu die neue
Tabelle `absagen`, ein Jahr wie ihre Wochen. Betreiber auf die Frage: *„2. ja
3. ja"*. Der erste Lauf am 19. Oktober räumt damit schon nach den neuen
Fristen; davor hatte keiner gelöscht.

### T126 · Auswertung der Zuteilungen — mit Diagrammen 🏗 ✅ erledigt und ausgerollt (16. Oktober 2026)

**Wortlaut:** *„nimm in die todo liste auf, dass wir noch eine auswertungsseite
machen, wo wir versuchen erkenntnisse aus den zuteilungen zu ziehen, wie z.b.
wer zu oft oder zu selten zuteilungen bekommt oder wer zu einseitig immer für
bestimmte dinge eingeteilt wird und für andere nicht oder sonstiges"* — *„und
das ganze am besten ein bisschen visuell mit diagrammen und so"*.

**Ziel:** Eine Seite für Planer und Admin, die aus den Zuteilungen des
letzten Jahres (T125) zeigt, wo die Verteilung schief liegt:

- **Zu oft, zu selten:** Zuteilungen je Person im Zeitraum, gemessen an dem,
  was sie kann (Aufgabenbereiche) — wer deutlich über oder unter dem
  Durchschnitt seiner Vergleichsgruppe liegt.
- **Einseitig:** je Person die Verteilung über die Bereiche — immer
  Gesprächspartnerin, nie Gesprächsführerin; immer Mikrofon, nie Ton; immer
  Gebet, nie Bibellesung, obwohl er es könnte.
- **Wartezeiten:** wer am längsten nicht dran war, je Bereich — und wer immer
  nach wenigen Wochen wieder.
- **Sonstiges:** Treffpunkt-Leitungen je Person und Gruppe, Absagen je
  Bereich, Ballungen (zwei Aufgaben in einer Woche).

**Visuell:** Balken je Person, eine Übersicht Person × Bereich als
Farbfelder, Verlauf über die Wochen. Jede Darstellung braucht eine
Textfassung (Tabelle) für Screenreader und den Ausdruck.

**Vor dem Bau klären:**

- **Wer sieht es?** Vorschlag: Planer und Admin, wie das Planen. Eine Auswertung
  über Personen ist heikler als ein einzelner Plan.
- **Gerechnet, nicht gespeichert:** Die Seite rechnet aus den geladenen Wochen,
  in der App, und legt nichts Neues ab (T125).
- **Diagramme:** eigene SVG-Bausteine oder eine kleine Bibliothek, die im Bündel
  mitkommt. Sie müssen offline gehen, RTL (ar, fa), die Schriftstufe (`--fs`),
  Hell/Dunkel und alle zwölf Sprachen können.
- **Messgrößen an der Automatik ausrichten:** dieselben Bereiche und
  Abstände wie `assignmentDistance` und `rangfolge` — sonst zeigt die Seite
  eine andere Gerechtigkeit als die, nach der verteilt wird.

**Entschieden (16. Oktober 2026):** Entwurf auf einer eigenen Design-Leinwand
(16 Tafeln: Handy hell und dunkel, Tablet, Desktop). Der Betreiber: *„admin und
planer"*, *„nein, nicht druckbar machen"* — und zur Leinwand: kein
waagerechter Rollbalken.

**Umgesetzt:** `src/data/auswertung.ts` rechnet, `src/auswertung/` zeigt; im Menü
unter „Planen und verwalten" nach der Planung (`ZUGANG.auswertung = 'planer'`).

- **Wie die Automatik gezählt:** jeder Platz mit Person (`platzMitZusage`), ohne
  ausgefallene Zusammenkünfte, ohne was dem Vorsitz folgt, ohne den festen
  Leiter des Wachtturm-Studiums. Erwartet = Plätze des Bereichs × eigene
  anwesende Wochen ÷ die aller Berechtigten zusammen; die Hilfsdienste gegen
  die Gesamtlast, wie `rangfolge` sie verteilt.
- **Grenzen:** zu oft, zu selten = mehr als die Hälfte daneben **und** mindestens
  drei; einseitig = ab sechs Zuteilungen zwei Drittel in einem Bereich, oder nie
  in einem eigenen, den die anderen im Schnitt viermal hatten; wartet lange =
  mehr als der doppelte übliche Abstand (Median der Mediane je Person) oder nie;
  schnell wieder = ab drei Malen höchstens der halbe; Ballungen = zweimal in
  einer Zusammenkunft oder drei Wochen hintereinander im selben Bereich.
- **Diagramme aus Kästchen**, ohne Paket: offline, von rechts nach links,
  mit der Schriftstufe, hell und dunkel; zu jedem Diagramm eine Tabelle.
- **Ohne Rollbalken**, im Browser vermessen bei 320 bis 1440 px, mit Schrift
  1.45 und auf Arabisch. Gefunden und behoben: die Balken der Last (hundert
  Personen: 412 px auf 375), die Tabellen am Handy (394 px), die Ballungen bei
  320 px — und die Tabelle Person × Bereich am Tablet: 1621 px auf 553. Sie
  steht deshalb erst ab dem Desktop, mit senkrechten Köpfen; am Tablet stehen
  dort die Karten „Einseitig verteilt".
- Die Entwicklerseite stellt mit `uhr=2026-10-12` den Tag — die Auswertung zeigt
  nur Vergangenes, und unter der gewöhnlichen Uhr (7. September) liegt keine
  Testwoche zurück.
- **Erst nicht gebaut, weil die Daten fehlten:** *Absagen je Bereich* — die App
  bewahrte keine Absagen auf, und Abwesenheiten kannte sie nur bis acht Wochen
  nach ihrem Ende (T125). Dem Betreiber vorgelegt, am 17. Oktober entschieden
  und nachgebaut (unten).
- **Proben:** die Rechnung (`src/data/auswertung.test.ts`), der Bildschirm
  (`src/auswertung/AuswertungScreen.test.tsx`: Handy, Tablet, Desktop, Zurück,
  dazu en, uk, ar und fr ohne deutschen Rest — die Sabotage mit dem rohen
  Gruppennamen schlug an), Zurück am Handy, das Menü für Admin und Planer, die
  Push-Ziele (jetzt per `satisfies` vollständig, die Auswertung fehlte dort).

**Nachgebaut am 17. Oktober 2026 — Absagen und Abwesenheiten über das Jahr.**
Betreiber: *„2. ja 3. ja"* (Abwesenheiten ein Jahr, der Grund acht Wochen;
Absagen aufzeichnen).

- **Absagen hält die Datenbank fest:** Der Trigger `confirmations_absage`
  schreibt beim Stand „verhindert" eine Zeile in `absagen` (Person, Schlüssel,
  Woche). Sie bleibt, wenn der Platz neu besetzt wird und seine Zusage
  verschwindet; nimmt der Absagende sie zurück („Doch bestätigen"), geht sie.
  Lesen nur Admin und Planer (`darf_zuteilen`), schreiben kein Konto. Beim
  Einspielen kamen die Absagen mit, die noch standen.
- **In der Auswertung:** „Absagen je Bereich" in der Unteransicht „Treffpunkte,
  Absagen, Ballungen" — gegen alle Zuteilungen des Bereichs, ein Treffpunkt
  gegen die geleiteten. Der Bereich kommt aus dem Schlüssel über die Plätze der
  Woche, auch über einen inzwischen leeren. Ab drei Absagen und doppelt so viel
  Anteil wie jeder andere Bereich ein Hinweis „Viele Absagen" (führt am Handy in
  die Unteransicht, ab dem Tablet rollt er dorthin). Die Person zeigt ihre
  Absagen als vierte Kennzahl.
- **Abwesenheiten** lädt die App jetzt ein Jahr nach ihrem Ende zurück (vorher
  acht Wochen); der Import aus NWS darf ebenso weit zurück (`--ab`).
- **Proben:** Rechnung, Bildschirm (Kachel, Liste, Hinweis am Handy und Tablet,
  Person), Laden, Schema (Regel und Trigger), Aufbewahrung, Fremdschlüssel-Spiegel,
  Mandanten-Nachweis, Zurücksetzen; 17 Einträge im Mutationskatalog.

**Aus `/simplify` notiert (17. Oktober 2026)** — Betreiber erst: *„mach am
besten keine umsetzungen. nur notieren."* Durchgesehen wurden T126 samt
Absagen, T124 und T42; keiner der Punkte ändert, was die App zeigt. Nr. 1 ging
mit dem Code-Review (unten), Nr. 2–14 am selben Tag auf *„Mach 3"*: belegt mit
einem Abbild aller Ansichten der Auswertung vorher und nachher — 82 Ansichten
in Deutsch, Persisch und Arabisch, byte-gleich. Nr. 15 gehört zu T42.

| Nr. | Wo | Was |
| --- | --- | --- |
| 1 | `src/auswertung/Diagramme.tsx` (`WarteBalken`) | rechnet `2 * ueblich` statt mit `LANGE_AB` — die Grenze steht zweimal. **Erledigt** mit Befund 5 des Code-Reviews |
| 2 | `src/auswertung/PersonAnsicht.tsx` (Achse je Bereich) | `1.5 * b.erwartet` statt `OBERE_GRENZE`. **Erledigt** — die Achse rechnet mit `OBERE_GRENZE` |
| 3 | `src/auswertung/EinseitigAnsicht.tsx` (`EinseitigKarten`) | `einseitig.filter(istEinseitig)` zweimal je Darstellung. **Erledigt** — einmal je Darstellung |
| 4 | `src/auswertung/auswertung.css` (Kopf) | der Kommentar sagt, die Tabelle Person × Bereich rolle in ihrem Kasten — sie passt seit dem Umbau immer. **Erledigt** — der Kommentar sagt jetzt, dass nichts rollt |
| 5 | `src/data/auswertung.ts` (`AbsageEinteilung.wi`) | liest niemand. **Erledigt** — Feld entfernt |
| 6 | `src/data/auswertung.ts` (`wartezeiten`) und `PersonAnsicht.tsx` | die Montage des Zeitraums werden zweimal aus `fenster.wochen` abgeleitet — gehören in `Zeitfenster`; dann braucht `wartezeiten` `weeks` nicht mehr. **Erledigt** — `Zeitfenster.montage`; `wartezeiten(g, persons, bereich)` |
| 7 | `src/data/auswertung.ts` (`verteilung`) | läuft je Person über alle Einteilungen, dreimal je Rechnung — einmal nach Person gruppieren. **Erledigt** — `einteilungenJePerson` |
| 8 | `src/data/auswertung.ts` (`einseitig`, `matrix`) | die Zählung je Person und Bereich steht zweimal. **Erledigt** — `anzahlJeBereich` für beide |
| 9 | `src/data/auswertung.ts` (`treffpunkte`, `ballungen`) | schreiben zwei Kennungen in einen Text-Schlüssel und zerlegen ihn wieder (`split('|')`) — verschachtelte Maps sparen das. **Erledigt** — verschachtelte Maps |
| 10 | `src/data/auswertung.ts` (`wochenZwischen`) | dritte Fassung neben `wochenAbstand` (`auslastung.ts`) und `tageZwischen` (`meeting-dates.ts`) — eine Stelle in `meeting-dates.ts`. **Erledigt** — `wochenZwischen` in `meeting-dates.ts`, `wochenAbstand` rechnet damit |
| 11 | `src/auswertung/EinseitigAnsicht.tsx` (`kopfZeilen`) | zerlegt den fertigen Bereichsnamen an „ · " und tauscht die Zusammenkunft per Textvergleich — besser liefert `privLabel` die Bausteine selbst. **Erledigt** — `privLabelTeile`/`bereichsTeile` mit `kurz`; ein Dienst mit „ · " im Namen bleibt ein Baustein |
| 12 | `src/auswertung/AuswertungScreen.tsx` (`Last`) | eigenes Prozent-Format neben `k.prozent` (null gegen eine Nachkommastelle) — eines für beide. **Erledigt** — `k.prozent(anteil, ganz)` |
| 13 | `src/data/rechte.ts`, `src/app/AnsichtLeiste.tsx` | „Ansicht nur am echten Admin" (`planner && ansicht`) steht dreimal — ein `aktiveAnsicht()` in `ansicht.ts`; befristet, geht mit dem Ausbau von T124. **Erledigt** — `aktiveAnsicht()` für `rechteVon`, `rechteStufe` und die Leiste |
| 14 | `src/lib/data.ts` (`Absage.woche`) | lädt die App mit und liest es nie — die Woche steckt im Schlüssel; gebraucht wird sie nur in der Datenbank. **Erledigt** — `Absage.woche` wird nicht mehr geladen |
| 15 | `scripts/check-index-access.mjs` samt Grundlinie | seit T42 prüft `tsconfig.app.json` selbst; die Sperrklinke meldet nur noch 0 (siehe Phase 7 unten). **Erledigt** am 19. Oktober mit dem Rest von T42 |

Beim Durchsehen aufgefallen, kein Aufräumen: Die Kachel „Treffpunkte, Absagen,
Ballungen" zählt alle Absagen, die Liste darunter nur die mit Bereich (eine
Absage auf einem Platz, den es nicht mehr gibt, steht nur in der Kachel und bei
der Person). **Entschieden am 18. Oktober** — Betreiber: *„die Kachel soll wie
die Liste nur die Absagen mit Bereich zählen"*. Die Kachel nimmt jetzt die
Summe der Liste; die Person zählt weiter jede ihrer Absagen.

**Code-Review (`/code-review max`, 17. Oktober 2026) — umgesetzt.** Über
dieselben Pakete (`2a4c14e9..2df75341`), die Winkel nacheinander. Elf Befunde;
Betreiber: *„Setze alles um und frag mich jeweils, wenn du eine Entscheidung
brauchst"* — vier brauchten eine (Nr. 1, 3, 4, 5).

| Nr. | Befund | Umgesetzt |
| --- | --- | --- |
| 1 | Der Sonntagsvortrag des eigenen Redners zählte als Vortrag unter „Schätze" — beide tragen `bereichsKey: 'vortrag'` | Betreiber: *„Sonntagsvorträge zählen nicht in die Auswertung. Man hat so selten einen Vortrag in der eigenen Versammlung"*. `isSpeakerRole` in `zaehltDerPlatz`; die Fußnote nennt ihn, in zwölf Sprachen |
| 2 | Absagen zählten auch auf Plätzen, die als Zuteilung nicht zählen (fester Leiter, Anfangsgebet des Vorsitzenden) — Zähler und Nenner nach verschiedenen Regeln; drei Absagen des festen Leiters ergaben „Viele Absagen: Studium" mit 50 % | eine Regel `zaehltDerPlatz` für beide; was dem Vorsitz folgt, sagt der Vorsitzende mit dem Vorsitz ab und zählt einmal |
| 3 | Die gespielte Gruppe (T124) wirkte nur beim Planen; Programm, Start, Gruppenbesuche und die Zeile unter dem Namen zeigten die eigene | Betreiber: *„Nur die eigene Gruppe"*. Auswahl weg, ohne eigene Gruppe keine Stufe; `ansicht.test.tsx` spielt jetzt ohne Aufseher-Recht |
| 4 | Jedes Konto lud ein Jahr Abwesenheiten aller (vorher acht Wochen) | Betreiber: *„Nur Admin und Planer"*. `absences_select`: über acht Wochen zurück nur `darf_zuteilen()` und die eigenen |
| 5 | „Wartet lange" sah weder Abwesenheit noch schon Geplantes | Betreiber: *„Beides"*. Ganz abwesende Wochen zählen nicht (`ganzAbwesend`), wer im Bereich ab der laufenden Woche eingeteilt ist, wartet nicht (`geplant`: „geplant: …", grau, hinten) |
| 6 | Last: bei höchstens zehn Personen alle Balken Minze, die Legende grau | „die zehn oberen" erst ab elf |
| 7 | Hilfsdienst-Wochen und „nie" im Wartebalken in anderer Farbe als ihre Legende | angeglichen; `tests/auswertung-legende.test.ts` hält jedes Muster gegen seine Felder |
| 8 | Feste Ziffern („1–3", „4–9", „10", „0") neben Ziffern aus `Intl` — auf Persisch gemischt | aus `k.zahl`; `awAbZehn` → `awUndMehr` mit `{n}` |
| 9 | „nie dran" (Kennzahl, Last) und „einseitig" zählten auch, wer den ganzen Zeitraum fehlte | ausgenommen (`warDa`) |
| 10 | Fünf Quelltext-Proben trugen je einen eigenen Dateiläufer | `tests/quelldateien.ts` |
| 11 | `deeplink.ts` zählte die Bildschirme ein drittes Mal auf | `ANSTEUERBARE_SCREENS` aus `rechte.ts` |

Neue Texte (zwölf Sprachen): `awGeplant`, `awDavonAbwesend`, `awUndMehr`, die
Fußnote. Proben: Rechnung (neun neue Fälle), Bildschirm (Last, Wartezeiten,
Persisch), Profil, Ansicht, Aufbewahrung, Legende. Mutationskatalog: 24 Einträge
neu oder nachgezogen, `push-ziel-auswertung` gestrichen (die Liste bewacht jetzt
der Übersetzer).

**Jahresprobe (18. Oktober 2026) — umgesetzt.** Die Auswertung wurde intern mit
einem Jahr echter Daten gerechnet (64 Wochen von jw.org, NWS-Zuteilungen über
die Importfunktionen, nur im Scratchpad; voll abgedeckt sechs Monate). Rund ein
Drittel der Hinweise waren Fehlalarme. Der Betreiber hat alle zehn Vorschläge
gewählt, die Karte „Wie sich die Last verteilt" gestrichen, die Engpässe an
ihre Stelle.

| Nr. | Befund | Umgesetzt |
| --- | --- | --- |
| 1 | „Die zehn oberen tragen 42 %" — die oberen liegen auf ihrer Erwartung, Struktur statt Befund | Karte gestrichen; am Tablet stehen dort die Engpässe |
| 2 | „Wartet lange": üblich war der mittlere Abstand im Zeitraum — zu kurz und fensterabhängig (Gebet 9/7/2,5 Wochen statt 18); 22–25 Einzelzeilen | üblich = Personen mit dem Bereich ÷ Plätze je Woche, Wartezeit über das ganze Jahr (`JAHR`) und nur in Wochen, in denen die Person hätte drankommen können („davon nicht einteilbar"); wer übers Jahr über der eigenen Erwartung liegt, wartet nicht; im Überblick ein Hinweis je Bereich („Lange Wartezeit: …", drei Namen, Tipp stellt den Bereich ein) |
| 3 | Der feste Studienleiter „wartete" auf den Vorsitz am Wochenende | Erwartung Platz für Platz: Wer in der Zusammenkunft auf einem Platz steht, der nicht zählt (Studienleiter, eigener Redner), von dem wird dort nichts erwartet |
| 4 | Ein Ältester mit drei Bereichen und zwölf Einteilungen in fünf anderen stand als „zu oft" da | Einteilungen ohne den Bereich zählen nicht gegen die Erwartung; Hinweis „Ohne Bereich eingeteilt" ab zweimal je Bereich, „Bereich im Jahr ungenutzt" ab drei erwarteten Plätzen (dann nicht zusätzlich „einseitig: nie"); in der Tabelle umrandet, bei der Person hinten |
| 5 | Ein Zugezogener stand unter „zu selten 3 statt 20" und „einseitig" | „Dabei seit": Erwartung erst ab der ersten Einteilung in den vergangenen Wochen (geplante zählen nicht — sonst fiele, wen der Planer auf „Lange Wartezeit" hin einteilt, rückwirkend heraus); „nie" im Einseitigen erst ab einem Platz, der auf die Person gekommen wäre |
| 6 | Mikrofone (vier Plätze je Zusammenkunft) „überwog" zwangsläufig | „vor allem" nur, wenn der Anteil auch das Anderthalbfache des erwarteten Anteils erreicht |
| 7 | Vergleich „Schulungsaufgaben" meldete bei 6 und 3 Monaten nie etwas | gestrichen; die Schulungsaufgaben zählen unter den Aufgaben |
| 8 | Sechs Gruppen ohne Gruppentreffpunkte listeten 16 Leiter mit „nie" | eine Gruppe steht nur da, wenn sie im Zeitraum eigene Treffpunkte hatte |
| 9 | Zwei Drittel der Ballungen waren gewollte Paare (der Vorsitzende liest am Wochenende den Wachtturm) | „zweimal in einer Zusammenkunft" nur mit einem Hilfsdienst |
| 10 | Wo die Plätze knapp sind, sagte keine Ansicht | neue Ansicht „Engpässe": je Bereich Plätze je Woche, Personen, Abstand, je Person im Jahr; Wochen ab dem ersten Platz des Bereichs; am Handy eine fünfte Kachel („Am knappsten: …") |

Texte (zwölf Sprachen): 18 neu, 5 geändert (Fußnote, Erklärung Einseitig,
üblicher Abstand, „Zweimal …"), 13 gestrichen (Last-Karte, Schulungsaufgaben,
Wartet-Einzelhinweis, „davon abwesend"). Proben: Rechnung neu gefasst (59
Fälle), Bildschirm (Engpässe, Hinweis je Bereich am Handy und Tablet, Wartezeiten
übers Jahr, ohne Bereich, Sprachdurchgang auch über ein Jahr), Legende.
Mutationskatalog: 8 Einträge nachgezogen, einer gestrichen
(`last-zehn-oben-erst-ab-elf`), 20 neu.

**Die Wochen einer Person als Kalender (24. Oktober 2026) — umgesetzt.**
Betreiber am 23. Oktober zum Bild einer Person: *„die darstellung der wochen
sollte anders gemacht werden"*; Entwurf in der Arbeitskopie der Leinwand (Zeile
`wochenbild`, heute und vier Varianten), am 24. Oktober gewählt: *„Nimm
Variante B (Monate als Zeilen) und setz sie in der App um."* Statt vier Reihen
zu dreizehn Feldern je Monat eine Zeile, der neueste oben, je Woche zwei Felder
(unter der Woche, Wochenende), dazu die Aufgaben und Absagen mit Bereich.

| Vorher | Jetzt |
| --- | --- |
| Ein Feld je Woche, „Aufgabe vor Hilfsdienst": Im Beispiel des Betreibers 32 Hilfsdienste in der Kachel, 27 graue Felder | je Zusammenkunft ein Feld; Aufgabe und Hilfsdienst zugleich „beides" (`personBild`, `FeldArt`) |
| Hilfsdienst `--text3` wog in Hell schwerer als die Aufgabe in Minze | Aufgabe `--akzent-text`, Hilfsdienst `--umriss`; Feld und Legende in einer Regel |
| Spannen der Montage über den Reihen | Monat und Jahr aus `Intl` (`monatsName`, `jahrZahl`) |
| Bereich, Ausfall, Absage und Geplantes fehlten | Bereich kurz beim Monat, fließend mit Komma (gleiche Einträge mit Zahl), Ausfall durchgestrichen, Absage rot (`AbsageEinteilung` trägt dafür Woche und Zusammenkunft), Geplantes gestrichelt bis zur letzten Woche, in der die Person eingeteilt oder abwesend ist |

Am Handy steht der Text unter den Feldern (Container-Abfrage 32 em), ab dem
Tablet daneben. Im echten Chrome gemessen mit drei Personen (wenige Bereiche,
ein Ältester mit sechs, Schulung und Mikrofon) über zwölf Sprachen × 320–1280 px
× Stufen 1/1,3/1,45 — 0 Überläufe, gebrochen nur am eigenen Trennzeichen
(„week-end", „Звук/видео"). Texte: sechs neu in zwölf Sprachen. Proben:
Rechnung (je Zusammenkunft, ausgefallen, Geplantes, Absage am Platz),
Bildschirm (fünf Fälle, auch Wochen außer der Reihe), Legende.
Mutationskatalog: zwei nachgezogen, acht neu.

**Review (`/simplify`, `/code-review max`, 24. Oktober 2026).** Behoben: ein
neuer Test rechnete die Auswertung im Sortiervergleich je Person neu (32 s, mit
der 5-s-Frist der CI rot — lokal grün nur mit `--testTimeout=60000`); die
Monate ordnen nach dem Datum statt nach der Folge in `weeks`; eine Zeile je
Eintrag machte den Monat eines Ältesten acht Zeilen hoch (jetzt fließend, am
Handy unter den Feldern); `hyphens: auto` trennte Wörter, die in die nächste
Zeile passten. Vereinfacht: `monatsErster`, `PersonWoche` direkt in der
Ansicht, ein Helfer für „abwesend, wo die Zusammenkunft stattfindet“.

**Nachentschieden am 24. Oktober 2026 (per Abfrage, „frag mich alles ab im
interview modus“), umgesetzt:**

| Frage | Antwort | Umsetzung |
| --- | --- | --- |
| Eine Zusammenkunft der laufenden Woche, die schon vorbei ist | „Nach dem Tag" | `PersonWoche.geplant` je Zusammenkunft, Tag über `meetingOffset` (verlegte nach ihrem Tag), vorbei ab dem Tag danach; `Zeitfenster.heute`. Gezählt wird weiter erst ab Montag |
| Treffpunkte beim Monat | „Geleitete dazu" | `personBild(…, { fsWeeks, zeiten })`: geleitete (ohne Freitext-Leiter, wie `treffpunkte`) als Aufgabe im Bereich `treffpunkt`; ein künftiger hält das Kommende offen |
| Zwei Hilfsdienste in einer Zusammenkunft | „So lassen" | ein Feld je Zusammenkunft, die Kachel zählt Plätze |
| Überschrift über Geplantem | „Ergänzen" | `awLetzteUndKommend` („Die letzten {dauer} und was ansteht") in zwölf Sprachen, nur wenn etwas aussteht |

Proben: Rechnung (nach dem Tag samt verlegter Zusammenkunft, Treffpunkte mit
Freitext-Leiter und offenem Kommenden), Bildschirm (Überschrift mit
Gegenprobe, Donnerstag gegen Montag, Treffpunkte beim Monat).
Mutationskatalog: einer nachgezogen, sechs neu. Im echten Chrome nachgemessen
(Ältester mit Treffpunkten, zwölf Sprachen, 320–1280 px, drei Stufen): 0
Überläufe.

---

## Aufgenommen am 18. Oktober 2026 — Gruppen aus der Reinigung nehmen (T127)

### T127 · Reinigung: Gruppen an- und abschalten 🔧 ✅ erledigt und ausgerollt (18. Oktober 2026)

**Auftrag (18. Oktober, über die Planer-Sitzung):** In den Einstellungen listet
ein Tipp auf den Hilfsdienst „Reinigung" alle Gruppen; einzelne lassen sich aus
der Reinigung herausnehmen und wieder hineinnehmen — aufgebaut wie der
Personen-Dialog der übrigen Hilfsdienste, nur mit Gruppen. Am selben Tag vom
Betreiber nachentschieden: Auch die Weiteren Pläne (Königreichssaal)
überspringen eine herausgenommene Gruppe.

**Regeln:**

- **Eine Quelle:** `reinigungsGruppen` (`src/data/helpers.ts`) — die Gruppen,
  die reinigen, in ihrer Folge. Daraus lesen die Rotation der Automatik (samt
  dem Malus für Aufseher und Gehilfe der reinigenden Gruppe), die Wahl beim
  Zuteilen, die Zahl in den Einstellungen und die Weiteren Pläne.
- **Ohne angelegte Gruppen** bleibt es bei „Gruppe 1–3"; sind welche da und
  alle herausgenommen, bleibt die Reinigung offen und wird als offen gemeldet —
  erfunden wird keine.
- **Was schon eingeteilt ist, bleibt stehen**, bis der Platz neu besetzt wird —
  wie bei einer Person, der man den Bereich nimmt.
- **Weitere Pläne:** `gruppenVerteilen` geht nur unter den reinigenden Gruppen
  reihum; beginnt die Reihe bei einer herausgenommenen (beim Wechsel des Takts
  die, die gerade dran war), übernimmt die nächste nach ihr. „Beginnen mit" und
  die Wahl je Woche bieten nur reinigende an; eine schon eingetragene
  herausgenommene bleibt in ihrer Wahl stehen, sonst stünde dort „offen".

**Umgesetzt:**

- Spalte `groups.ohne_reinigung boolean not null default false` in
  `supabase/schema.sql` (in `create table` und als `alter table … add column
  if not exists`), `Group.ohneReinigung`, Laden und Speichern in
  `src/lib/data.ts`. `saveGroupRow` schreibt die Spalte mit — deshalb erst das
  Schema ausrollen, dann pushen. **Ausgerollt am 18. Oktober** vor dem Push
  (`supabase db query -f` mit genau dieser Zeile): anon-REST `200`,
  Gegenprobe `400 42703`; in der Datenbank `boolean`, `not null`, Standard
  `false`, keine Gruppe herausgenommen.
- Blatt der Reinigung (`HilfsdienstBlatt.tsx`): die Gruppen in ihrer Folge, je
  mit Schalter, ohne Suchfeld; Kopf „Gruppen-Rotation · Gruppen: n", in der
  Liste der Hilfsdienste „Gruppen: n", rot bei 0 (`uebernehmenKoennen`). Keine
  neuen Texte — `gruppenRotation` und `gruppenN` gab es in allen zwölf
  Sprachen.
- Proben: Anwendungsfall `reinigung-gruppen-ablauf.test.tsx` (echtes Blatt,
  echter Reducer → Automatik, Wahl, Königreichssaal), dazu Automatik, Wahl,
  Blatt, Liste, Laden, Speichern, Schema und die Weiteren Pläne (Regel und
  Oberfläche). Mutationskatalog: 27 Einträge neu oder nachgezogen
  (`reinigung-…`), alle bewacht.
- Code-Review (max), zwei Befunde behoben: Der Malus gilt den Gruppen, die
  in der Zusammenkunft eingetragen sind — bis dahin galt er allein der
  Rotation, und eine abgeschaltete, aber noch eingetragene Gruppe gab ihrem
  Aufseher Hilfsdienste (`reinigendeGruppen` in `planning.ts`). Und das
  Zuteilen-Blatt sagt bei lauter abgeschalteten Gruppen „Gruppen: 0" statt
  „Predigtdienstgruppen"; sein Knopf öffnet gleich das Blatt der Reinigung —
  nur für den Admin, einen Planer führte „Einstellungen" ins Programm
  (`KeineGruppeZurWahl` in `AssignSheet.tsx`).
- `/simplify`: Die Zeile mit Namen und Schalter ist jetzt ein Baustein
  (`BereichZeile` in `PrivToggle.tsx`) — die Bereiche einer Person, die
  Personen eines Dienstes und die Gruppen der Reinigung teilen ihn. Die Zahl
  unter dem Namen und im Kopf des Blatts beschriftet `uebernehmenText`.
- Handbuch (Planer): Hilfsdienste, Gruppen und Trolleys, Automatisch, Weitere
  Pläne.
- Im Browser geprüft (`/demo.html`): Schalter, Zahl, Automatik und Zuteilen-Blatt;
  320 bis 1440 px, Deutsch und Arabisch, Schriftstufe 1 und 1,45 — ohne
  waagerechte Rollbalken. In den Weiteren Plänen bieten „Beginnen mit" und die
  Wochen nur die reinigenden Gruppen an, verteilt wird ohne die abgeschaltete;
  eine schon eingetragene bleibt in ihrer Woche stehen.

---

## Aufgenommen am 18. Oktober 2026 — Umbruch mitten im Wort (T128)

### T128 · Kein Bruch mitten im Wort, die Zahl bleibt bei ihrer Bezeichnung 🔧 ✅ erledigt (19. Oktober 2026, Rest am 20. Oktober)

**Auftrag (18. Oktober, über die Sitzung von T127):** Bei 320 px brechen
Beschriftungen mitten im Wort ohne Trennstrich um („Königreichssaa|l",
„Eingangsordne|r", „Rundgangsord|ner"), im Kopf des Reinigungsblatts stehen
„Gruppen:" und die Zahl auf zwei Zeilen. Am 18. Oktober gemessen und geplant,
am 19. Oktober umgesetzt (Betreiber: „wir setzen so viele punkte wie möglich
um … z.b. mit t128") — Ergebnis unten unter **Umgesetzt**.

**Befund** (echter Chrome 155 mit Trennwörterbüchern, HEAD `546f7f73`;
12 Sprachen × 320/375/768/1024/1180/1440 px × Stufe 1 und 1,45, je
Einstellungen, Hilfsdienste, Blatt Reinigung, Blatt Eingangsordner = 144 Fälle):

- **Die gemeldeten Brüche sind ein Artefakt des Messbrowsers.** Das
  Browser-Pane hat keine Trennwörterbücher, `hyphens: auto` wirkt dort in
  keiner Sprache. Im echten Chrome steht an denselben Stellen
  „Königreichs-saal", „Eingangsord-ner", „Rundgangs-ordner".
  `.einst-zeile-name` hat schon `hyphens: auto` + `overflow-wrap: break-word`;
  `overflow-wrap: anywhere` ist dort nicht die Ursache.
- **Chrome und Edge trennen nur de, en, es, fr, it, ru, uk** (Komponente
  `hyphen-data`), nicht pl, ro, tr, ar, fa — und großgeschriebene englische
  Wörter nie („Notificatio|ns"). `hyphens: auto` allein reicht also nicht, es
  braucht Platz.
- **Echte Funde:** 109 Brüche ohne Strich — 33 in `.einst-zeile-name` bei
  320 px und Stufe 1,45 (Wert bzw. Plus/Minus nehmen ihre volle Breite, der
  Name bekommt ~70 px), 76 in `.leisten-text` bei 768/1024 (Türkisch
  „Değerlendir|me" schon bei Stufe 1). 94 getrennte Zahlen („Personen:|26",
  „Grupy:|4", „4|grup", „1|Tag vorher", Datum „7|września"). 3 Ansichten zu
  breit (Russisch 320/1,45: Titel „Вспомогательные обязанности"; im Blatt ragt
  „Удалить вспомогательную обязанность" links hinaus). 8 mit waagerechtem
  Rollbalken (Seitenleiste am Desktop, Deutsch, Stufe 1,45: „Zusammenkünfte"
  31 px zu breit). Dazu Text, der aus seinem Kasten ragt: Blatt-Titel
  „Eingangsordner" (7 px), „Дополнительный класс" (3 px), Englisch
  „Notifications" unter dem Zähler der Seitenleiste.

**Plan** — als Simulation im echten Chrome gemessen (CSS im Tab eingehängt,
Textknoten angepasst): danach 0 in allen Arten, 240 Fälle auf `546f7f73` und
`359c7d4b`; die Stufen 0,9 bis 1,3 ebenso.

1. **Die Zahl bei ihrer Bezeichnung — zentral in `fill()`**
   (`src/i18n/useT.ts`): Nach dem Einsetzen wird ein Leerzeichen zwischen
   Doppelpunkt und Ziffer sowie zwischen Ziffer und Buchstabe zum geschützten
   Leerzeichen (U+00A0), Unicode-weit (`\p{Nd}`, `\p{L}`). Das deckt alle zwölf
   Sprachen, „{n} kişi" und Werte aus `Intl` („1 Tag" aus `zeitspanne`). Das
   Datum der Kopfzeile kommt nicht durch `fill`: dort jedes Leerzeichen
   schützen, das nicht hinter einem Komma steht. Gespeicherte Mitteilungen
   baut niemand mit `fill` (kein Import in `src/data`, `src/lib`,
   `supabase/functions`) — ihre Übersetzung bleibt unberührt. Das Zeichen per
   `.mjs` als Escape-Folge wie in `fr.ts` schreiben, danach nachzählen.
   Verworfen: das Zeichen in die zwölf Wörterbücher (rund 90 Schlüssel × 12,
   dazu eine Wache für jeden neuen Text).
2. **CSS:**
   - `einstellungen.css`: `.einst-karte { container-type: inline-size }` und
     `@container (max-width: 15em)` — bei `.einst-zeile` (ohne `--entfernbar`)
     steht der Wert unter dem Namen (`grid-template-columns: minmax(0, 1fr)
     20px`; Wert `grid-column: 1; grid-row: 2; max-width: none`; Winkel
     `grid-row: 1 / span 2`), bei `.hd-zeile` Plus/Minus unter dem Dienst (eine
     Spalte, `.plus-minus` mit `justify-self: end`). Die Grenze in `em` greift
     nur bei großer Schrift (am Handy ab Stufe 1,15 bei 320 px, ab 1,45 bei
     375 px); bei Stufe 1 bleibt alles, wie es ist. Auch Zahlen wie
     „Hilfsdienste 7" rücken dann unter den Namen.
   - `hyphens: auto` (mit `-webkit-`) und `overflow-wrap: break-word` für
     `.seitentitel` und `.schalter-text` (`bausteine.css`), `.sheet-title`
     (`overlays.css`) und `.menue-eintrag-text` (`menue.css`).
   - `overlays.css`: `.sheet-fuss-ende { flex-wrap: wrap }`.
   - `menue.css`: `.schmale-leiste { width: calc(88px * max(1, var(--fs))) }`
     und `.leiste { width: max(248px, calc(124px * (1 + var(--fs)))) }` —
     304 px bei Stufe 1,45; mit 272 und 288 px brach „Powiadomienia" neben dem
     Zähler noch. Den Kommentar an `.leisten-text` richtigstellen: Chrome am
     Windows-Desktop trennt sehr wohl, es fehlen pl, ro, tr, ar, fa und die
     englischen Großwörter.
3. **Ein weiches Trennzeichen** (U+00AD) in `overlays/tr.ts`, `navAuswertung`:
   „Değerlen|dirme" — per `.mjs` geschrieben, nachgezählt.
4. **Tests:** in `fill.test.ts` aus den zwölf Wörterbüchern abgeleitet — jede
   Vorlage mit Zahl-Platzhalter neben einem Leerzeichen liefert die Zahl
   gebunden —, mit Sabotage-Probe. Rund 18 Zusicherungen mit „Personen: 1"
   als Wortlaut anpassen.
5. **Prüfen:** Vorher und Nachher im echten Chrome auf dem dann aktuellen
   Stand, auch über die übrigen Unteransichten der Einstellungen (Sprachen,
   Gruppen und Trolleys, Erinnerungen — `.einst-karte` steht auch dort). Dann
   `npx oxlint`, `npx tsc -b`, `npx vitest run --testTimeout=60000`; arbeiten
   andere Sitzungen im Ordner, im eigenen Worktree.
6. **Danach:** eine Zeile in `.claude/skills/verify/SKILL.md` („Silbentrennung
   nur im echten Chrome prüfen"); auf Wunsch das Messskript als
   `scripts/umbruch-probe.mjs`; `/simplify`, dann `/code-review max` anbieten.

**Messweg:** Chrome 155 `--headless=new` mit frischem `--user-data-dir`, in
das `%LOCALAPPDATA%\Google\Chrome\User Data\hyphen-data` kopiert ist; CDP über
den `WebSocket` von Node 24, `Emulation.setDeviceMetricsOverride` je Breite.
Bruchstellen Zeichen für Zeichen über `Range.getClientRects()`; ob ein Bruch
eine Trennung war, zeigt ein Klon bei gleicher Breite ohne `overflow-wrap`.
Dev-Server aus einem Worktree mit einer Hülle `vite.messung.config.mjs`
(`server.fs.allow` auf den Hauptcheckout, sonst laden die Schriften nicht).
Die Skripte (`messen.mjs`, `seite.js`, `auswerten.mjs`, `nachher-k7.css`, die
Hülle, `nebeneinander.py` für Vorher-Nachher-Bilder) liegen seit dem
19. Oktober im Repo unter
[`t128-umbruch/umbruch-werkzeug/`](t128-umbruch/umbruch-werkzeug/), die
Messnotiz der Sitzung daneben
([`umbruch-320px-messung-und-plan.md`](t128-umbruch/umbruch-320px-messung-und-plan.md)).
Sie lagen im Übergabe-Ordner der Sitzung von T127, der mit der Sitzung
gelöscht wurde. `messen.mjs` legt Chrome-Profil, Bilder und Ergebnisse in
seinem eigenen Ordner ab (per `.gitignore` ausgenommen); die Hülle gehört in
die Wurzel des Worktrees, denn sie lädt `./vite.config.ts`.

**Umgesetzt (19. Oktober 2026)** — wie geplant, dazu, was die Nachmessung
fand:

- **Die Zahl bei ihrer Bezeichnung:** `zahlBinden` (`src/i18n/zahl-binden.ts`)
  schützt das Leerzeichen hinter „: " vor einer Ziffer und zwischen Zahl und
  Wort; `fill` ruft es nach dem Einsetzen. Das Datum der Kopfzeile kommt nicht
  durch `fill`: `kopfzeilenTag` (`datum-anzeige.ts`) bindet über die Teile von
  `Intl`, umbrechbar bleibt nur der Rand am Wochentag (Türkisch stellt ihn ans
  Ende, Französisch setzt kein Komma). Das Zeichen steht als
  `String.fromCharCode(0xa0)` im Code, nicht als Escape.
- **CSS wie geplant:** Container-Abfrage der Einstellungs-Karten,
  `hyphens` an Seitentitel, Schaltertext, Blatt-Titel und Menüeintrag,
  `flex-wrap` im Fuß der Blätter, beide Leisten wachsen mit der Schrift
  (88 → 128 px, 248 → 304 px bei Stufe 1,45).
- **Dazu, nach der Nachmessung am Desktop:** Steht ein Knopf neben dem
  Seitentitel (Bereichstitel, Personen, Mitteilungen), rückt der Knopf in die
  nächste Zeile, bevor der Titel trennt — Trennung senkt in Chrome die
  Mindestbreite, und neben „Person anlegen" stand sonst „Perso-nen". Und was
  die Leiste am Desktop dazugewinnt, gibt die Person neben der Personenliste
  ab (`.personen-raster`: 420 px bis Stufe 1, 364 px bei 1,45) — sonst brach
  die Liste „Ackermann|, Stefan". Verworfen: eine feste Leiste, deren Zähler
  unter den Namen rückt — „Powiadomienia" passte bei 248 px nicht einmal neben
  sein Zeichen; ohne Trennung im Seitentitel brach am Desktop „Налаштуванн|я".
- **Weiche Trennzeichen** für Türkisch „Değerlen|dirme" (`navAuswertung`) und
  — neu aus der Nachmessung — Polnisch „Przypo|mnienia" (`erinnerungenCard`,
  der Titel der Unteransicht brach „Przypomnieni|a").
- **Neu aus der Nachmessung, Planen:** Die breiteren Leisten nahmen dem Plan
  am Desktop bis zu 56 px; die Namen der Plätze brachen dort schon vorher —
  bei Stufe 1 „Krüge|r", bei 1,45 „Albr|echt" (Namensspalte 147 px, der Name
  bekam 45 px). Jetzt rückt die Rolle unter den Namen, wenn beide nicht
  nebeneinander passen, und der Name wird nicht schmaler als sein längstes
  Wort (`.platz` in `planen.css`, ohne Schwelle). Gemessen: 113 / 362 / 805 /
  1316 Brüche in `.platz-name` bei Stufe 1 / 1,15 / 1,3 / 1,45 → 0. Die Namen
  der Spur trennen jetzt (`.spur-name`): bei 1400 px und 1,45 brachen sonst
  „Confirmacione|s", „Подтверждени|я".
- **Neu aus der Nachmessung, Erinnerungen:** Text und Einstellung eines
  Schritts stehen in einem umbrechenden Behälter (`erin-inhalt`) — bei großer
  Schrift rückt Plus/Minus unter den Titel, statt dass „Pierwsz|e
  przypo|mnienie" bricht.
- **Proben:** `zahl-binden.test.ts` (jede Vorlage aller zwölf Wörterbücher),
  `kopfzeilen-tag.test.ts` (alle zwölf Sprachen), `tests/kein-wortbruch.test.ts`
  (die CSS-Regeln, beide Trennzeichen), 51 Zusicherungen auf den gebundenen
  Wortlaut nachgezogen (`zahlBinden(…)` statt Wortlaut mit Leerzeichen).
  Mutationskatalog: 21 Einträge `umbruch-…`, alle bewacht und gegen die
  gemeinte Testdatei gegengeprüft.

**Gemessen im echten Chrome** (Werkzeug wie oben, dazu `breit.mjs`,
`unter.mjs`, `vergleich.mjs` und das gemeinsame `chrome.mjs`; vorher = HEAD
`a48f784d` aus einem Worktree auf Port 5176):

| Lauf | Fälle | Funde vorher | nachher |
|---|---|---|---|
| Einstellungen, Hilfsdienste, zwei Blätter: 12 Sprachen × 320/375/768/1024 × Stufe 1/1,45 | 96 | 192 | 0 |
| Dieselben am Desktop: 12 Sprachen × 1180/1440 × Stufe 1/1,45 | 48 | 76 | 0 |
| Jede Unteransicht und jedes Blatt der Einstellungen: 12 Sprachen × 320/375 × 1,15/1,45 | 48 | 240 | 1 |
| Planen: 12 Sprachen × 768–1440 × Stufe 1/1,15/1,3/1,45 | 240 | 3 179 | 366 |
| Planen, Start, Programm: 12 Sprachen × 768–1440 × Stufe 1,3/1,45 | 360 | 2 950 | 446 |
| Personen, Mitteilungen, Einstellungen am Desktop: 7 Sprachen × 1180/1440 × 1,3/1,45 | 84 | 414 | 303 |
| Auswertung, Personen, Mitteilungen, Profil, Aufgaben am Desktop: 5 Sprachen × 1180/1400 × 1,3/1,45 | 100 | 809 | 662 |

Alle Zahlen „nachher" sind der Endstand. Gezählt sind Brüche mitten im Wort,
getrennte Zahlen, Überbreite, Rollbalken und Text, der aus seinem Kasten
ragt — Trennungen mit Strich nicht. Was nachher noch dasteht, stand vorher
genauso da (siehe unten), mit drei Ausnahmen, alle weil der Inhalt neben der
breiteren Leiste schmaler ist: In der Personenliste bricht in sieben Zellen
statt der Zahl jetzt das Wort davor oder der Monat (vorher 27 getrennte
Zahlen), im Profil trennen vier Datumsspannen mehr, und im Programm bricht
derselbe deutsche Titel ein zweites Mal (1180 px, Stufe 1,3, acht Sprachen).
In der Auswertung stehen die Spaltenköpfe der Matrix senkrecht
(`writing-mode: vertical-rl`, `nowrap`); das Werkzeug liest dort jeden
Buchstaben als neue Zeile und meldet die gedrehten Kästen um 2 px
überragt — 341 der 662 Funde, vorher wie nachher, kein Umbruch.

Was am 19. Oktober blieb (vorher wie nachher, keine Folge von T128) — am
20. Oktober umgesetzt, siehe **Rest umgesetzt** unten:

- **Die Wahl der letzten Erinnerung** bricht bei 320 px und Stufe 1,45 in
  Polnisch mitten im Wort („wcześni|ej"): zwei gleich breite Knöpfe
  nebeneinander (`Wahl`). Italienisch hält, seit „1 giorno" gebunden ist.
  Abhilfe wäre eine Wahl, die untereinander rückt, wenn das längste Wort
  nicht passt — sie steht an 14 Stellen, deshalb nicht nebenbei.
- **Datumsspannen** außerhalb von `fill` binden Tag und Monat nicht:
  Wochenkarten („7.–13.|September"), die Karte „Holen" und die Abwesenheiten im
  Profil (`wochenSpanne`, `tageSpanne`, `week.range`) bei 1180–1440 px und
  1,3/1,45. Bewusst nicht mitgebunden: In zu schmalen Zellen bricht ein
  gebundenes Datum mitten im Monatsnamen — so jetzt in der Personenliste
  („abwesend 7.–13. Septembe|r" statt „13.|September", „nieobecnoś|ć: 7–";
  sieben Zellen bei 1180 px), deren Spalten bei großer Schrift ohnehin zu
  schmal sind („Dienstamtg|ehilfe", vorher wie nachher). Abhilfe dort: die
  Zeile stapeln wie in den Einstellungen.
- **Namen der Dienste im Programm** brechen bei 768 px und Stufe 1,3/1,45
  mitten im Wort („Eingangsordne|r", „Rundgangsord|ner"; 26 Funde) — die
  Spalte ist schmaler als das längste Wort.
- **Programmtexte trennen nach der Sprache der App:** Das Programm steht in
  der Sprache der Versammlung, `<html lang>` nennt die des Lesers — in einer
  russischen App trennt „Versammlungsbibelstudium" nach russischen Regeln
  („Versammlung|sbibelstudium"). Abhilfe: `lang` der Versammlung an die
  Programmtexte.
- **Hinweise beim Planen am Desktop** ragen bei Stufe 1,3/1,45 aus ihrem Kasten
  („Программа ещё не загружена" in der Karte „Holen").

**Rest umgesetzt (20. Oktober 2026)** — die fünf Punkte aus der Liste oben
(Auftrag über die Karte „Rest aus T128"), dazu, was die Nachmessung fand:

- **Die Wahl** (`bausteine.css`, gilt an allen 13 Stellen): Die Knöpfe stehen
  als umbrechende Reihe (`flex-wrap`, `flex: 1 1 0`, Mindestbreite `auto`,
  ohne `hyphens` und `anywhere`). Passt das längste Wort einer Möglichkeit
  nicht mehr in ihren Anteil, rückt sie in die nächste Zeile, statt zu brechen
  („Ciem|ny", „Grup|a 1", „wcześni|ej"). Bei der kleinen Wahl („Beginnen mit")
  rückt eine ganze Möglichkeit um (`flex-basis: auto`), sonst stand „Grupa 1"
  neben „Grupa / 2". Gemessen mit `wahl.mjs` (neu im Werkzeug): jede Wahl an
  ihrer Stelle, zehn Ziele.
- **Spannen gebunden:** `wochenSpanne`, `tageSpanne` und `zeitspanne`
  (`datum-anzeige.ts`) binden Zahl und Wort, `programmSpanne` (`useT.ts`) die
  Spanne aus dem Arbeitsheft (`week.range`) — eine Stelle für Wochenwahl,
  Wochenkarten, Planungs-Karte, „Holen" und Druckwahl. Dazu der Termin über
  dem Programm („Dienstag, 8.|September"), der Zeitraum der Auswertung (nach
  dem Binden von „4 недели" brach dort neu „2026|г."), die Tage der Trolleys
  (`tagKurz`, `tagLang`) und der Termin eines Gruppenbesuchs. Wo eine gebundene
  Spanne neben etwas stand, das nicht wich, ragte sie danach bis zu 100 px
  hinaus — dort rückt jetzt das Daneben in die nächste Zeile: die Gruppe bei
  den Gruppenbesuchen (Planen und Ansehen; der Pfeil bleibt rechts) und in den
  Weiteren Plänen (Vorschau und Ansehen), das ✕ bei den Abwesenheiten, die Zahl
  der Punkte im Blatt „Holen", „Dazukommen" in den Zeilen der Trolleys.
  `tagLang` bindet nur die Zahl an ihr Wort, nicht das ganze Datum wie die
  Kopfzeile: In der Schrift des Titels ragte „7 de septiembre" am Stück 15 px
  hinaus.
- **Personenliste am Desktop:** Die drei Zellen stehen in einer umbrechenden
  Reihe; ist die Liste schmaler als 24 em (Container-Abfrage, wandert mit der
  Schrift), steht in jeder Zeile der Name über Gruppe und Stand. Bei 1180 px
  hält Stufe 1 in Spalten, ab 1,15 wird gestapelt.
- **Programmtexte mit `lang`:** `useProgWeek` liefert `sprache` — mit
  Sprachvariante die der App, sonst den Code der Versammlung
  (`versammlungsSprache` in `langs.ts`; ein jw.org-Code ist ein Sprach-Tag,
  auch für Sprachen ohne App-Übersetzung). Abschnitt, Titel, Zusatz, Dauer,
  Termin und am Desktop Datum und Uhrzeit der Tage tragen sie, beim Planen
  ebenso und im Kopf des Zuteilen-Blatts (dort der Punkt, nicht die Rolle).
  Was in der Sprache des Lesers steht — Rollen, „Partner", Hilfsdienste —,
  bleibt ohne. Ebenso trennen Name und Ort eines Trolleys nach der Sprache der
  Versammlung: In einer englischen App brach sonst „Königreic|hssaal".
- **„Holen" am Desktop:** Die Karte ist eine umbrechende Reihe; passt der
  Knopf nicht neben den Hinweis, rückt er darunter.
- **Hilfsdienste im Programm:** Die Spalte des Dienstes wächst mit der Schrift
  (`132px * --fs`); unter 15 em steht der Dienst über den Namen — bei 320 px
  ab Stufe 1,15, bei 375 px ab 1,3, bei 412 px ab 1,45 (im echten Chrome
  ausgezählt; das Pane ist wegen seines Rollbalkens 16 px schmaler).
- **Neu aus der Nachmessung, Auswertung:** Die Kacheln stehen unter 20 em je
  allein (bei 320 px und 1,45 ragte „Однообразное распределение" 30 px über
  den Rand; das längste Wort aller zwölf Sprachen, „Найнапруженіший:" (uk),
  hat 7,8 em). Die Kennzahlen rücken um wie die Wahl („Zuteilung|en",
  „Assignme|nts" bei 320 px, 70 Funde), die Hinweise trennen (ru ragte 17 px
  hinaus). Die Reiter der Zusammenkünfte trennen den Wochentag
  („воскресен|ье", „dimanch|e").
- **Neu aus der Nachmessung, Trolleys:** Der Spaltenkopf des Tags trennt (bei
  320 px und 1,45 ragte „Königreichssaal" über den Rand). Polnisch
  „współ|pracownik" trennt als Titel der Karte an einem weichen Trennzeichen
  (am Desktop ragte das Wort 109 px aus der schmalen Spalte).
- **Aus `/simplify` und dem Review:** Den Termin einer Zusammenkunft baut
  `programmTermin` — für das Programm und das Blatt „Programm", das ihn bis
  dahin ungebunden abschrieb —, einen Tag in Worten `gebundenesDatum`. Der
  Termin einer Aufgabe ist gebunden (`aufgabenTermin`: Start, „Meine
  Aufgaben", Blätter, „Plan senden") und der Abstand in Worten ebenso
  (`relativeDayLabel`, `wochenHer`): Auf Start und unter „Meine Aufgaben"
  brachen bei 320 px 238 Stellen („22.|September", „Dentro de 15|días"). Die
  Zeilen unter „Meine Aufgaben" brechen um wie die übrigen (dort ragte pl
  „współpracownik:" 36 px aus dem Text). Die Titel der Blätter zu einer
  Aufgabe und zu einem Programmpunkt tragen die Sprache des Programms (sie
  trennen). Ein vergangener Gruppenbesuch hält den Platz des Pfeils frei,
  seine Gruppe steht wieder in der Flucht. Von Hand gebaute Zeilen
  „Bezeichnung: Zahl" (`${t.saalBesetzung}: ${besetzt}/${gesamt}`, „Zu
  bestätigen: 5" — acht Stellen) gingen an `fill` vorbei und gehen jetzt
  durch `zahlBinden`; eine Quelltext-Probe
  (`tests/bezeichnung-zahl-von-hand.test.ts`) hält neue Stellen an.
- **Proben:** `tests/kein-wortbruch.test.ts` (Wahl, Kennzahlen, „Holen",
  Personenliste, Hilfsdienste, Kacheln, Reiter, Hinweise, Trolley-Kopf und
  -Zeilen, Gruppenbesuche, Abwesenheiten, Weitere Pläne, Aufgaben,
  Trennstelle pl), `datum-spannen.test.ts` (alle zwölf Sprachen),
  `useT.test.tsx` (`sprache`, `programmSpanne`), `lang` in `ProgrammScreen`,
  `MeetingSection`, `AssignSheet`, `ProgrammBlatt`, `overlays` und
  `trolley-ansicht`, die Quelltext-Probe für „Bezeichnung: Zahl"; 46
  Zusicherungen auf den gebundenen Wortlaut nachgezogen. Mutationskatalog: 56
  neue Einträge `umbruch-…`, alle bewacht und gegen die gemeinte Testdatei
  gegengeprüft; die Anker von
  `planung-wochenspanne-variante` und `gesuch-name-ohne-uebersetzer` folgen
  `programmSpanne` und `aufgabenTermin`.

**Gemessen im echten Chrome** (vorher = HEAD `869c6f43` aus einem Worktree auf
Port 5176 — für Start und „Meine Aufgaben" der Stand vor dem Review —,
nachher = der Endstand; gezählt wie oben, Trennungen mit Strich nicht):

| Lauf | Fälle | Funde vorher | nachher |
|---|---|---|---|
| Jede Wahl an ihrer Stelle (`wahl.mjs`): 12 Sprachen × 320/1180 × 1,15/1,45, zehn Ziele — Brüche in den Knöpfen | 432 | 116 | 0 |
| … dieselben Ansichten im Ganzen, ohne die gedrehten Spaltenköpfe der Matrix | 432 | 578 | 35 |
| Profil, Gruppenbesuche (Ansehen und Planen), Trolleys: 12 Sprachen × 320/375 × 1,15/1,45 | 192 | 646 | 0 |
| Programm (Woche) und Auswertung am Handy: 12 Sprachen × 320/375 × 1,15/1,45 | 96 | 275 | 4 |
| Start und „Meine Aufgaben" (nach dem Review): 12 Sprachen × 320/375 × 1,15/1,45 | 144 | 238 | 0 |
| Planen, Start, Programm: 12 Sprachen × 768–1440 × 1,3/1,45 | 360 | 446 | 2 |
| Personen und Profil am Desktop: 12 Sprachen × 1180/1400 × 1,3/1,45 | 96 | 442 | 0 |
| Personenliste bei kleiner Schrift: 12 Sprachen × 1180/1400 × 1/1,15 | 48 | 27 | 0 |
| Auswertung am Desktop, ohne die gedrehten Spaltenköpfe: 12 Sprachen × 1180/1400 × 1,3/1,45 | 48 | 8 | 8 |

Nichts kam dazu. Die Spaltenköpfe der Matrix stehen senkrecht; das Werkzeug
liest dort jeden Buchstaben als Zeile und wertet sie je Lauf mal als
Trennung, mal als Bruch (vorher wie nachher dieselben Kästen, 20 × 137 px).
Bei den Hinweisen der Auswertung meldet es „вспом|огательными" — im Bild
steht dort „вспо-могательными".

Was am 20. Oktober mittags blieb (vorher wie nachher) — am 20. Oktober
nachmittags umgesetzt, siehe **„Was bleibt" umgesetzt** unten:

- **Trolleys am Desktop bei 1180 px und Stufe 1,45:** Die Spalte der Listen ist
  rund 190 px schmal. Titel der Karten ragen hinaus („Se busca compañero"
  27 px, „Partenaire recherché" 12 px, pl „pracownik" 8 px — vorher
  „współpracownik" 109 px), „współpracow|nik: Jonas" bricht. Abhilfe wäre eine
  Anordnung, die die Listen bei großer Schrift unter den Plan stellt.
- **Bezeichnung und Zahl zusammen breiter als die Zeile:** Bei 320 px und 1,45
  steht in den Hinweisen der Auswertung „pomocniczymi:" / „обязанностями:"
  über der 4 — der Notumbruch teilt die gebundene Einheit am geschützten
  Leerzeichen, weil „обязанностями: 4" allein nicht in die Zeile passt.
- **Knöpfe im Fuß eines Blatts** bei 320 px: „Hinzufügen" ragt in „Person
  anlegen" 6–19 px aus seinem Knopf (de, 1,15/1,45), „Abbrechen" 2–3 px.
- **„nie" in der Zahlenspalte der Auswertung am Desktop** (1180 px, 1,15/1,3):
  „niciodată" 12–14 px, „жодного разу" 9–10 px.
- **Namen der Spur** in Polnisch und Englisch bei 320 px: „Opublikowa|ny",
  „Complete|d" (keine Trennregeln bzw. großgeschrieben).
- **Planen am Desktop, ru, 1400/1440 px und 1,45:** der Titel der
  Wochenspalte „Планирование" ragt 4 px.

**„Was bleibt" umgesetzt (20. Oktober 2026, nachmittags)** — die sechs Punkte
aus der Liste oben (Auftrag über die Karte „Restliche Umbrüche aus T128"), dazu,
was die Messung an Stellen fand, die bis dahin niemand am Handy gemessen hatte:

- **Trolley-Listen am Desktop:** Die beiden Listen stehen nebeneinander,
  solange jede ihr längstes Wort fasst, sonst „Partner gesucht" unter „Deine
  Termine" (`flex-wrap` statt zweier fester Spalten, ohne Schwelle). Bei
  1180 px braucht eine Karte je nach Sprache 6–12 em, die Hauptspalte hat bei
  Stufe 1,45 nur 17,5 em: Dort stehen sie untereinander, bei 1,15 in den
  meisten Sprachen nebeneinander.
- **Knöpfe im Fuß eines Blatts:** eine Regel für alle Füße (`.sheet-fuss`,
  `.knopf-reihe`, `overlays.css`): Die Knöpfe teilen sich die Breite, solange
  jeder sein längstes Wort fasst, sonst steht der letzte darunter, beide über
  die ganze Breite. Gemessen in zwölf Blättern (`wahl.mjs --ziele fuss`); schon
  auf Deutsch ragten bei 320 px und 1,45 in neun die Knöpfe hinaus
  („Hinzufügen" 19 px, „Zurücksetzen" 18 px). „Drucken", „Plan senden" und das
  Blatt beim Öffnen (Haupt- und leiser Knopf: `sheet-fuss--haupt`) und die
  Reihen in „Automatisch", „Programm holen" und im Absage-Blatt nutzen dieselbe
  Regel; fünf eigene Raster sind weg (`druck-fuss`, `senden-fuss`,
  `oeffnen-fuss`, `auto-fuss-zeile`, `absage-fuss-zeile`). Eine Quelltext-Probe
  hält jeden Fuß an, der wieder als festes Raster steht.
- **„nie" in der Auswertung:** Die Zeilen einer Liste teilen sich die Spalten
  (`subgrid`); rechts steht die Zahl so breit wie die breiteste der Liste,
  mindestens 3,2 em, die Balken enden in einer Flucht. „niciodată" und
  „жодного разу" ragten bis 16 px hinaus — am Desktop ab 1024 px und, wie sich
  zeigte, auch am Handy in „Weiteres".
- **Namen der Spur:** weiche Trennstellen in Sprachen ohne Trennregeln in
  Chrome (pl, ro, tr) und in englischen Großwörtern — 14 Namen in vier Sprachen
  („Opubli-kowany", „Com-pleted", „Confir-mations", „Plani-fica-torul",
  „çekili-yorsun"). Gemessen in allen Spuren am Handy: Weiterer Plan, Absage,
  Woche, Zusagen, Planung, „Plan senden". `spurZusagen` ist auch der Titel der
  Zusagen, der dort ebenso brach.
- **Planen am Desktop, ru:** Der Titel der Wochenspalte trennt nach den Regeln
  der Sprache, mit einer weichen Trennstelle an der Silbe („Плани-рование";
  Chrome trennt sonst so spät wie möglich: „Планирован-ие"). Erst wuchs die
  Spalte mit ihrem längsten Wort (`minmax(260px, min-content)`, nur ru bei 1,45
  brauchte 264 px) — die 4 px fehlten dann dem Plan daneben, und bei 1400 px
  brach „Hoffman|n". Platz gab es hier keinen zu gewinnen.
- **Bezeichnung und Zahl breiter als die Zeile:** Unter 12 em gibt der Pfeil
  der Hinweise seinen Platz an den Text ab (die ganze Zeile bleibt ein Knopf;
  greift bei 320 px und 1,45). Auf einem echten 320-px-Handy fehlten
  „обязанностями: 4" 2 px. Das polnische „pomocniczymi: 4" brach nur in der
  Desktop-Emulation, die 15 px schmaler misst.
- **Neu aus der Messung:** die Reiter der Zusammenkünfte beim Planen (ein
  Wochentag ohne Trennregeln bleibt ganz, die Bearbeiten-Karte rückt in die
  nächste Zeile — daneben blieben 74 px, „niedziel|a", „Tuesda|y" ab 1,15;
  Sprachen mit Wörterbuch trennen weiter), die Wochenkarten der Planung am
  Handy (die Lage rückt unter die Spanne — die gebundene Spanne ragte seit dem
  Mittag bis 38 px aus ihrem Knopf), die Ballungen in „Weiteres" (das Was
  rückt unter das Kästchen;
  „Mikrof|one", „4 Woche|n"), die Zeilen der Zusagen und „Jetzt erinnern" (der
  Satz ragte neben „Enviar recordatorio" bis 87 px hinaus), die S-89-Leiste
  beim Planen („Interlocuteur" bis 34 px), Von und Bis eines Weiteren Plans
  gebunden („5 окт. 2026 |г."), das Datum der Zeitleiste einer Person gebunden
  („воскресенье, 20 |сентября").
- **Proben:** `tests/kein-wortbruch.test.ts` (Füße und Knopfreihen samt der
  Probe gegen Raster, Trolley-Listen, „nie", Titel der Wochenspalte, Hinweise,
  Reiter, Wochenkarten, Ballungen, Zusagen, S-89, 15 neue Trennstellen),
  `datum-spannen.test.ts` (die Zeitleiste in allen zwölf Sprachen),
  `weitere-plaene-ansichten.test.tsx` (Von und Bis gebunden); die Proben für
  „Plan senden" und „Drucken" greifen über `.sheet-fuss`. Mutationskatalog:
  37 neue Einträge `umbruch-…`, alle bewacht und gegen die gemeinte Testdatei
  gegengeprüft.
- **Werkzeug:** `wahl.mjs --ziele fuss` (zwölf Blätter mit Fuß) und
  `--ziele aw` (die Unteransichten der Auswertung am Handy), `breit.mjs
  --mobil` (unter 768 px ein Handy ohne Rollbalken — sonst misst es 15 px zu
  schmal). „Programm holen" lässt sich auf der Entwicklerseite nicht öffnen
  (ohne Verbindung holt sie nichts).

**Gemessen im echten Chrome** (vorher = HEAD `5881cb1d` aus einem Worktree auf
Port 5176, nachher = der Endstand; gezählt wie oben, Trennungen mit Strich
nicht):

| Lauf | Fälle | Funde vorher | nachher |
|---|---|---|---|
| Trolleys am Desktop, als Verkündiger und als Planer: 12 Sprachen × 1024/1180/1440 × 1,15/1,3/1,45 | 216 | 20 | 0 |
| Auswertung, ohne die gedrehten Spaltenköpfe: 12 Sprachen × 320/375/1024/1180/1400 × 1,15/1,3/1,45 | 180 | 26 | 0 |
| Zwölf Blätter mit Fuß (`wahl.mjs --ziele fuss`): 12 Sprachen × 320/375 × 1,15/1,45 | 576 | 79 | 0 |
| Unteransichten der Auswertung am Handy (`--ziele aw`): 12 Sprachen × 320/375 × 1,15/1,3/1,45 | 360 | 51 | 0 |
| Weiterer Plan (Spur, Von und Bis): 12 Sprachen × 320/375 × 1/1,15/1,3/1,45 | 96 | 15 | 0 |
| Planen, Zusagen und eine Person am Handy (`--mobil`): 12 Sprachen × 320/375 × 1,15/1,3/1,45 | 216 | 201 | 0 |
| Planung am Handy (`--mobil`): 12 Sprachen × 320/375 × 1,15/1,3/1,45 | 72 | 100 | 0 |
| Planen am Desktop: 12 Sprachen × 1180/1400/1440 × 1,3/1,45 | 72 | 2 | 0 |
| Programm am Handy, Gegenprobe zu den Reitern (`--mobil`): 12 Sprachen × 320/375 × 1,15/1,3/1,45 | 72 | 0 | 0 |

Nichts kam dazu (`vergleich.mjs`, „Neu dazugekommen" in allen Läufen leer).

Was bleibt:

- **Daten direkt aus `Intl`:** Rund ein Dutzend Anzeigen bauen ein Datum mit
  Monatsnamen an `gebundenesDatum` vorbei (`datumsFormat(…).format(…)`: der
  Kalender eines Zeitraums, der Tag unter „Link gesendet", der Vortragsplan,
  die Beschriftung eines Treffpunkts, die Weiteren Pläne, das Absage-Blatt,
  „Woche einrichten", das Programm). ~~Gemessen gebrochen hat keine davon~~ —
  gemessen hatte sie niemand; am Abend umgesetzt, siehe **Daten direkt aus
  `Intl` gebunden** unten (am Handy allein 180 Funde).
- **Sprachen mit Trennregeln trennen weiter, wo zwei Dinge fest nebeneinander
  stehen** (die Reiter: „воскре-сенье", „di-manche" bei 320 px) — gewollt;
  Platz gäbe es nur, wenn die Reiter untereinander stünden.
- Messwerkzeug: Die gedrehten Spaltenköpfe der Matrix liest es weiterhin als
  Brüche (vorher wie nachher dieselben Kästen).

**Daten direkt aus `Intl` gebunden (20. Oktober 2026, abends)** — Auftrag über
die Karte „Daten direkt aus Intl binden (T128-Nachlauf)". Der Punkt oben unter
„Was bleibt" stimmte nicht: Die Anzeigen hatte niemand gemessen, und sie
brachen — am Handy in 180 Fällen, vor allem in Mitteilungen und Treffpunkten.

- **Ein Datum mit Monatsnamen kommt nur noch aus `datum-anzeige.ts`**
  (`gebundenesDatum`, `tageSpanne`): das Absage-Blatt, die Daten der
  Auswertung, der Kalender eines Zeitraums (Monat, Von und Bis, die Tage für
  Vorleseprogramme), der Datumswähler, die Beschriftung eines Treffpunkts, die
  Weiteren Pläne (Zeitraum, Tag, Monat im Monatstakt), die Spur des Kontos und
  „Link senden", das Zuteilen-Blatt, der Vortragsplan, „Woche einrichten", das
  Programm (nächste Zusammenkunft, Stand), die Planungs-Karte, „Geladen bis"
  und die Druckbögen (Stand, S-89, Zusammenkunft, Trolleys, Monat und Woche).
  Planungs-Karte, „Geladen bis" und Datumswähler bauten ein eigenes Format mit
  `timeZone: 'UTC'`; sie lesen den Kalendertag jetzt als ISO-Datum
  (`isoVonKalendertag`, `fromIso`).
- **Was nicht durch `fill` geht, bindet ausdrücklich:** die Zeit einer
  Mitteilung („vor 3 Tagen" — `relativeZeit` bindet jetzt selbst), der
  übersetzte Text einer Mitteilung („Sonntag, 20. |September" — 63 Funde) und
  die Dauer im Kopf des Zuteilen-Blatts („3 Min.").
- **Platz, wo das gebundene Datum nicht mehr schrumpft:** Der Titel einer
  Mitteilung behält sein längstes Wort, die Zeit rückt darunter (neben „vor
  2 Stunden" brach bei 320 px „Zuteilu|ng" in allen Sprachen); ein Tag mit
  Treffpunkten misst sich selbst — unter 12 em (Ansehen) bzw. 16 em (Planen,
  mit ✕) steht die Uhrzeit über dem Text („Congregati|on" bei 320 px); in
  „Woche einrichten" rückt „Verlegen" unter den Termin; Von und Bis im
  Kalender stehen untereinander, sobald eines sein Datum nicht fasst (in zwei
  festen Hälften ragte „niedz., 25 października" 65 px hinaus); in einer
  Option trennt ein langes Wort („Dienstvortrag statt
  Versammlungsbibelstudium" ragte 39 px).
- **Wochentage über einem Kalender:** Ist eine Kurzform länger als drei
  Zeichen, stehen alle sieben als Anfangsbuchstaben (`wochentagKuerzel`, beide
  Kalender). Arabisch und Persisch schreiben auch „kurz" den ganzen Namen
  („چهارشنبه" ragte bei 320 px 29 px aus seinem Siebtel), Polnisch „niedz."
  (13 px, dazu ein waagerechter Rollbalken im Blatt), Rumänisch „dum." (3 px).
  Französisch („lun.") gehört damit auch dazu: „L M M J V S D", wie
  französische Kalender es schreiben.
- **Was schon vorher dastand:** Am Desktop ragte bei Stufe 1,45 unter dem
  Namen einer Person das russische „Возвещатель" 2 px aus der Spalte neben
  dem Bild — die Zeile trennt jetzt nach der Sprache.
- **Proben:** `tests/datum-von-hand.test.ts` (neu) liest die Formate mit
  Monatsnamen aus `FORMATE` und hält jeden eigenen Aufruf eines solchen
  Formats an, dazu jedes eigene `Intl.DateTimeFormat` und
  `toLocaleDateString` mit Monat in Worten; `kalender.test.ts` (neu: kein
  Kürzel über drei Zeichen, in allen zwölf Sprachen); `kein-wortbruch.test.ts`
  (Mitteilungen, Treffpunkte, „Woche einrichten", Von und Bis, Optionen,
  Person); `zeit.test.ts`; die Erwartungen in 14 Testdateien gebunden.
  Mutationskatalog: 24 neue Einträge (`umbruch-intl-…`, `umbruch-mitteilung-…`,
  `umbruch-treff-…`, `umbruch-kal-…`, `umbruch-wochentag-kuerzel` und vier
  weitere), dazu zwei aus dem Review (`umbruch-grundplan-stapelt`,
  `kaskade-abfrage-nicht-ueberschrieben`), alle bewacht und gegen die gemeinte
  Testdatei gegengeprüft.
- **Werkzeug:** `wahl.mjs --ziele daten` — Absage, Trolley, Plan, eine Person
  in der Auswertung, der Kalender eines Weiteren Plans, das Zuteilen eines
  Hilfsdienstes, „Woche einrichten" einer Gedächtnismahl-Woche und dort das
  offene Datumsfeld (`datumswaehler`).

**Gemessen im echten Chrome** (vorher = HEAD `7ba2b8ef` aus einem Worktree auf
Port 5176, nachher = der Endstand; gezählt wie oben, Trennungen mit Strich
nicht):

| Lauf | Fälle | Funde vorher | nachher |
|---|---|---|---|
| Handy (`breit.mjs --mobil`): Start, Mitteilungen, Person, Treffpunkte und Weitere Pläne beim Planen und Ansehen — 12 Sprachen × 320/375 × 1,15/1,45 | 336 | 180 | 0 |
| Desktop: dieselben Seiten und die Auswertung — 12 Sprachen × 1180/1440 × 1,15/1,45, ohne die gedrehten Spaltenköpfe | 384 | 2 | 2 |
| Personenseite am Desktop nach der Trennung unter dem Namen: die 2 von eben (ru „Возвещатель", schon vorher da) | 48 | 2 | 0 |
| Hinter einem Klick (`wahl.mjs --ziele daten`): 12 Sprachen × 320/375/1180 × 1,15/1,45 | 480 | 142 | 8 |
| Kalender und offenes Datumsfeld nach der Regel für die Wochentagsköpfe: die 8 von eben | 144 | 141 | 0 |

Vorher am Handy: der Text einer Mitteilung (63), die Titel der Treffpunkte
(54, „Congregati|on"), der Titel einer Mitteilung (36), die Zeile eines
Weiteren Plans beim Planen (18, „5.–25. |Oktober 2026"), sein Zeitraum (7) und
der Tag eines Treffpunkts (2, „понедельник, 7 |сентября"). Hinter einem Klick:
Von und Bis im Kalender (62 getrennt, dazu bis 34 px hinaus und ein
waagerechter Rollbalken im Blatt), der Termin in „Woche einrichten" (28), die
Wochentagsköpfe in ar, fa, pl, ro und die Option „Dienstvortrag statt
Versammlungsbibelstudium". Nichts kam dazu (`vergleich.mjs`, „Neu
dazugekommen" leer — bis auf den Rollbalken bei pl 320 px/1,45, der nur seine
Breite änderte und mit der Regel für die Köpfe ging). Im Datumswähler ragten lange
Wochentagsköpfe nicht aus ihrem Kasten, sie machten ihre Spalte breiter: Köpfe
und Tage standen gegeneinander versetzt, die Köpfe ragten links aus dem Feld
(fa, 320 px, 1,45: Köpfe ab 222 px bis −47 px, Tage ab 233 px bis 27 px). Das
Messwerkzeug sah das nicht — es misst Text gegen seinen eigenen Kasten. Mit
höchstens drei Zeichen liegen Köpfe und Tage deckungsgleich.

**`/simplify` und `/code-review max`** über alles seit `5881cb1d` („Was bleibt"
und die Daten aus `Intl`, Betreiber: „erst wenn die Intl Änderungen durch sind
dann simplify und code-review machen"):

- `/simplify`: Die neue Probe und `bezeichnung-zahl-von-hand.test.ts` lesen die
  Quellen über `tests/quelldateien.ts` statt über eine eigene Abschrift;
  `justify-content: space-between` in den Köpfen der Mitteilungen und der
  Wochenkarten war wirkungslos (der Text wächst, das Daneben hat
  `margin-inline-start: auto`; im Browser nachgemessen: Lage gleich, einzeilig
  wie umgebrochen) — gestrichen. Verworfen: `.kal-enden` über `.knopf-reihe`
  (ein Baustein hängt nicht an der Regel für Blattfüße), die Regel als Typ
  statt als Quelltext-Probe (die Mutationsprobe fährt nur vitest), eine
  Hilfsklasse für „Platz statt Trennung" (eigener Umbau mit Nachmessung).
- **Review, bestätigt:** Beim Planen der Treffpunkte stand im schmalen Tag der
  Text unter der Uhrzeit, der Leiter behielt aber seinen Einzug (76 bzw.
  105,7 px) — die gleich spezifische Grundregel `.treff-leiter-zeile` stand
  hinter der Container-Abfrage und gewann. Der Block steht jetzt hinter den
  Grundregeln; `tests/bedingte-regeln-kaskade.test.ts` (neu) hält in allen
  CSS-Dateien jede Deklaration in `@container`, `@media` oder `@supports` an,
  die eine spätere Regel gleichen Selektors wieder setzt (gefunden: genau diese
  eine).
- **Review, bestätigt, schon vorher da:** Der Grundplan (`.regel-zeile`) liegt
  im selben Tag, stapelte aber nicht — bei 320 px und 1,45 brachen in allen
  zwölf Sprachen 54 Wörter („Congreg|ation", „Königreich|ssaal"); gemessen
  hatte ihn niemand. Er stapelt jetzt wie der Kopf eines Treffpunkts.
- Verworfen nach Prüfung: `container-type` sperrt Blätter ein (alle gehen per
  Portal an `document.body`), `programm.css` fehle beim Planen (`PlanenScreen`
  lädt es), gebundene Texte gingen in gespeicherte Mitteilungen (nur Anzeige
  und Druck), die `em`-Schwellen wanderten nicht mit der Schrift (im echten
  Chrome wächst die Grundschrift mit der Stufe: 15,5 px × `--fs`; das
  Browser-Pane meldet 16 px), die Medienabfrage ab 768 px hebele die Stapelung
  aus (die Tage sind dort mindestens 441 px breit).

Nachgemessen im echten Chrome (`breit.mjs --mobil`): Treffpunkte und
Grundplan beim Planen, 12 Sprachen × 320/375 × 1/1,15/1,3/1,45 = 192 Fälle,
0 Funde (der Grundplan vorher bei 1,15/1,45: 54 — 39 im Ort, 15 im Titel);
nichts kam dazu. Im gestapelten Tag steht der Leiter ohne Einzug (0 px), sonst
wie vorher (76 px bei Stufe 1). Geprüft: `tsc -b`, oxlint (nur `Spur.tsx:112`),
vitest (326 Dateien, 6867 Tests), `vite build`.

Was bleibt: Das Messwerkzeug misst Text gegen seinen eigenen Kasten — ein
Raster, das aus seinem Feld ragt (die Köpfe des Datumswählers), sieht es nicht.
Türkisch „8/9 Sal" (Wochentag mit Zahl, `wochentagZahl`) bindet nicht: nur
Ziffern und Wochentag, gemessen auf dem Start ohne Bruch.

**Die Kennzahlen der Auswertung standen als Spalte (gemeldet vom Betreiber am
20. Oktober abends, mit Bild aus der Live-App: „warum ist die auswertung oben
leer").** Mit dem Rest aus T128 (`5881cb1d`, vormittags) zogen die Kennzahlen
vom Raster (`repeat(3, minmax(0, 1fr))`) auf `display: flex; flex-wrap: wrap`
— „Zuteilung|en" sollte nicht mehr brechen. Auf demselben Element steht aber
`.karte`, und die ist eine Spalte (`flex-direction: column`). Ohne eigene
Richtung standen die drei Zahlen untereinander; am Desktop wirkte ihr
`flex-basis: 180px` (gemeint als Mindestbreite) als Höhe: drei Kästen zu
180 px, eine Karte von 588 px, oben fast leer. Am Handy standen sie ebenso
untereinander, die vier einer Person auch. Gesehen hat es keine Prüfung: Die
Messung sucht gebrochene Wörter und Überstände — untereinander bricht nichts
—, und die Probe las `flex-wrap`, nicht die Richtung.

- **Behoben:** `.aw-kennzahlen` trägt `flex-flow: row wrap`. Im echten Chrome
  gezählt (12 Sprachen): ab 768 px eine Reihe, die Karte 84 px hoch (vorher
  588 px); am Handy bei Stufe 1 eine Reihe (bei 320 px ru/uk zwei), bei 1,45
  zwei bis drei — umgerückt, wo ein Wort sonst bräche. Die Person: am Handy
  zwei je Reihe, ab 768 px vier nebeneinander.
- **Die ganze Familie gesucht:** im echten Chrome auf 22 Seiten bei 375 und
  1440 px jedes Element, das umbricht und dabei als Spalte steht — nur dieses
  eine. `tests/flex-richtung.test.ts` (neu) hält jede Klassenliste eines
  `className` an, in der eine Klasse umbricht, ohne eine Richtung zu nennen,
  und eine andere eine Spalte ist. Der Leser der Klassenlisten
  (`tests/klassen-im-code.ts`) und der Regeln (`cssRegeln` in
  `tests/css-quellen.ts`) liegen dafür jetzt gemeinsam für alle Proben da.
- **Messung im echten Chrome:** Die Übersicht der Auswertung mit demselben
  Raster wie mittags (12 Sprachen × 320/375/1024/1180/1400 × 1,15/1,3/1,45,
  180 Fälle), ohne die gedrehten Spaltenköpfe 0 → 0; die Person
  (`wahl.mjs --ziele aw-person`, 72 Fälle) 0 → 0 — als Zeile bricht kein Wort
  wieder. Die frühere „0" der Auswertung war zum Teil die Spalte selbst.
- **Proben und Katalog:** `flex-richtung.test.ts` (neu), `kein-wortbruch.test.ts`
  verlangt `flex-flow: row wrap`; `kennzahlen-als-zeile` neu,
  `umbruch-kennzahl-rueckt-um` mit neuem Anker, beide bewacht und gegen die
  gemeinte Testdatei gegengeprüft. Geprüft: `tsc -b`, oxlint (nur
  `Spur.tsx:112`), vitest (327 Dateien, 6870 Tests), `vite build`.

**Nachtrag 26. bis 28. Oktober 2026 — Trennen in Text aus Daten, im Menü und
app-weit.** Die Commits stehen hier, weil bis zum 28. Oktober keiner von ihnen
todo.md berührte:

- **26. Oktober** (Betreiber, mit Bild vom Start am Handy: „wenn der name zu
  zuteilung zu lang ist, sollte umgebrochen werden"): Der Titel der großen
  Aufgabenkarte trennt (`332f2f1d`), mit fünf Buchstaben nach dem Strich
  („Versammlungsbibel-studium") und in der Sprache des Programms. Die
  Handbuchbilder trennen seitdem wie die App (`53758293`): Dem Chrome-Profil
  der Aufnahmen fehlten die Trennwörterbücher.
- **27. Oktober:** Die Namen im Menü trennen nicht mehr kurz vor dem Ende
  (`a2e578d5`), „Assign-ments" in der schmalen Leiste mit weicher
  Trennstelle; das Review dazu (`38710e98`); danach die Grenze von fünf
  Buchstaben einmal an `html` statt an drei Stellen (`f427e8fb`; 3 648 Fälle
  gemessen, 683 späte Trennungen weniger, in keinem Fall mehr). Hingenommen:
  „Wo-chenende" (Auswertung, 320 px), „as-signment" (Film, en). Offen blieb
  laut `a2e578d5`: in der Schublade bei 320 px und Stufe 1,45 fett
  „My / Assignment|s".
- **28. Oktober — der Zähler rückt um.** Neben dem Zähler blieben dem Namen in
  der Schublade bei 320 px und Stufe 1,45 142 px, ohne ihn 181 px. „Assignments"
  passt in 181 px, und ein großgeschriebenes englisches Wort trennt Chrome nie.
  Eine weiche Trennstelle schied aus: In „My Assignments" zieht Chrome
  „My Assign-ments" dem Umbruch am Leerzeichen vor (`a2e578d5`). Jetzt rückt der
  Zähler in die nächste Zeile, wenn der Name neben ihm nicht ganz passt — das
  Muster vom Planen (`.platz`): `.menue-eintrag` bricht um, der Name ist
  `flex: 1 1 0` ohne `min-width: 0` und höchstens so breit wie die Zeile neben
  dem Zeichen, der Zähler steht mit `margin-inline-start: auto` am Ende der
  Zeile. Wo die Sprache Trennregeln hat, trennt der Name, bevor der Zähler
  rückt („Zusammen-künfte", „asigna-ciones" wie vorher). Die Notbremse rechnet
  mit dem Abstand der Zeile (`--eintrag-abstand`, in der Leiste am Desktop 12
  statt 14 px): Fest gerechnet war jeder Name dort 2 px schmaler als vorher —
  kein Bruch, keine Höhe änderte sich, gefunden hat es erst der Vergleich der
  Spaltenbreiten. Gemessen im echten Chrome mit Trennwörterbüchern, zwölf
  Sprachen, Stufe 0,9–1,45, normal und fett, je Fall vorher und nachher: In
  der Schublade bei 320 und 360 px (240 Fälle) ist der Bruch ohne Strich fort
  (en, 320 px, Stufe 1,45, normal wie fett) — der Zähler rückt nur dort um und
  steht dann am Ende der Zeile, der Eintrag ist 74 statt 100 px hoch. In den
  übrigen 238 Fällen und in allen 240 der Leiste am Desktop (1180 und 1440 px)
  hat jeder Eintrag dieselbe Höhe und Spaltenbreite wie vorher. Nur nachher
  gemessen: die Schublade bei 768 px (120 Fälle) ohne Bruch und ohne
  umgerückten Zähler; von rechts nach links steht ein umgerückter Zähler am
  linken Ende (ar, Bild mit erzwungenem Umbruch). Nebenbefund: Im Kopf der
  Schublade ragt „Versammlung" (aus „Versammlung.app") bei 320 px und Stufe
  1,45 in allen Sprachen 11 px aus seinem Kasten — steht in „Was offen ist und
  warum". Werkzeug: `menue.mjs` (neu) misst Schublade und Leiste (`--leiste`)
  samt Anordnung, mit `--css` A gegen B im selben Laden wie `ab.mjs`; das
  Warten auf Sprache, Schriftstufe und Ansicht (`bereit`, `warteAuf`) teilen
  sich beide jetzt aus `chrome.mjs`. Proben: `kein-wortbruch.test.ts` (der
  Zähler rückt um); Mutationsprobe fünf Einträge neu,
  `umbruch-menue-eintrag-trennt` mit neuem Anker, alle sechs bewacht. Geprüft:
  `tsc -b`, oxlint (nur `Spur.tsx:112`), vitest (341 Dateien, 7112 Tests).

---

## Aufgenommen am 18. Oktober 2026 — Fester Leiter des Wachtturm-Studiums (T129)

### T129 · Der feste Leiter steht von selbst in der Woche, bei Abwesenheit sein Vertreter 🔧 ✅ erledigt (18. Oktober 2026)

**Auftrag (18. Oktober, über die Sitzung der NWS-Auswertung):** In der
Versammlung leitet immer derselbe Bruder das Wachtturm-Studium. Sein Platz soll
beim Planen von selbst besetzt sein, und ist er abwesend, mit seinem Vertreter.
Nach einem NWS-Import sollen beide die richtige Rolle haben und die
importierten Wochen den Platz besetzt bekommen — NWS führt den Studienleiter
nur als Einstellung der Versammlung, nicht je Woche.

**Was es schon gab:** die festen Rollen `wtLeiter`/`wtVertreter` (Personen ›
Aufgabenbereiche › Feste Rollen); mit ihnen nahmen „Automatisch" und der
Vorschlag im Zuteilen-Blatt den Leiter zuerst. Es fehlte: Der
Personen-Generator setzte die Rollen nie, und „Nur übernehmen",
`wochen-importieren.mjs` und der Wochenplan-Import ließen den Platz offen.

**Entschieden (Betreiber, 18. Oktober):** Beim Holen eintragen, auch bei „Nur
übernehmen". Kommt eine Abwesenheit erst danach, bleibt es beim
Konflikt-Hinweis — die App ändert keinen Plan von selbst. Die beiden Personen
fest im Generator hinterlegen („merk das einfach fix für unsere Versammlung"),
als NWS-Ids in `nws-export`, nicht im Repo.

**Umgesetzt:**

- Eine Regel, `festerWtLeiter` (`src/data/planning.ts`): der Leiter, sonst der
  Vertreter, jeder nur anwesend und in der Zusammenkunft noch nicht eingeteilt.
  Daraus lesen `rangfolgeLeiter` (Automatik, Vorschlag) und
  `festenWtLeiterEintragen`, das den leeren Leiter-Platz einer Woche besetzt —
  nicht in einer gestrichenen Zusammenkunft. Die Sperrliste der schon
  Eingeteilten (`eingeteilte`) und die Leiter-Plätze (`wtLeiterPlaetze`)
  teilen sich beide.
- `neueWocheEinordnen` trägt ihn nach dem Vortrag ein (hält der Leiter den
  Vortrag, leitet der Vertreter) — für den Knopf in der App und
  `wochen-importieren.mjs`; beide reichen die Abwesenheiten mit
  (`absenceFromRow` jetzt in `src/lib/zeilen.ts`).
- `wochenplanung-importieren.mjs` setzt ihn nach den NWS-Zuteilungen, liest
  dafür Personen, Abwesenheiten und die Zeiten der Versammlung, schreibt eine
  Woche auch, wenn nur er dazukam, und meldet „Leiter des Wachtturm-Studiums
  eingetragen: n (davon Vertreter: m)" — ohne feste Rollen mit einer Warnung.
- Neuaufbau: die Abwesenheiten vor den Wochen (`neuaufbau-fahren.mjs`, README,
  Übergabeliste in `versammlung-zuruecksetzen.mjs`).
- Generator (`nws-export/build-personen-sql.mjs`, kein Repo): `WT_ROLLEN` mit
  den beiden NWS-Ids; jeder Lauf nennt beide. Gegenprobe mit beiden NWS-Ständen:
  Am SQL ändern sich genau die zwei Personen, nur um ihre Rolle.
- Texte: `holenHinweis` und `wtRollenHint` neu, in allen zwölf Sprachen.
  Handbuch (Planer): Automatisch, Aufgabenbereiche › Feste Rollen, Programm
  holen.
- Proben: `fester-wt-leiter.test.ts` (Anwendungsfälle, Gleichstand mit
  „Automatisch", über `neueWocheEinordnen`), Reducer, Schema-Probe für beide
  Skripte, Reihenfolge im Neuaufbau. Mutationskatalog: 14 Einträge neu, drei
  nachgezogen, alle bewacht.
- Im Browser geprüft (`/demo.html`, Dev-Server aus dem Worktree): „Nur
  übernehmen" bringt den festen Leiter mit, mit einer Abwesenheit am Sonntag
  den Vertreter; eine nachgetragene Abwesenheit zeigt den Konflikt, und das
  Zuteilen-Blatt schlägt den Vertreter vor. Die Texte auf Deutsch, Französisch
  und Persisch.

**Im Live-Bestand** stehen Rollen und Leiter seit dem Neuaufbau am
18. Oktober abends (Generator, dann Zurücksetzen): Das Studium ist in allen
60 Wochen besetzt, 57-mal mit dem festen Leiter, dreimal mit seinem Vertreter,
weil der Leiter abwesend oder schon eingeteilt war.

---

## Aufgenommen am 18. Oktober 2026 — Trolleys nur mit Trolley-Recht (T130)

### T130 · Den Reiter „Trolleys" sieht nur, wer das Trolley-Recht hat 🔧 ✅ erledigt (19. Oktober 2026)

**Auftrag (18. Oktober, Betreiber):** „Nur diejenigen, die das Trolley-Recht
haben, sollten den Trolley-Tab sehen."

**Stand heute:** Beim Ansehen des Predigtdienstes steht der Reiter für alle,
sobald die Versammlung einen Trolley hat (`fsBereiche` in
`src/planen/fs-bereiche.ts`: `!planen && state.trolleys.length > 0`) — so
entschieden in T121, Phase 7: „So sehen alle, wann ein Trolley unterwegs ist."
Eintragen kann schon heute nur, wer den Aufgabenbereich „Trolley" hat
(`darfTrolley`, `src/data/trolleys.ts`; Schlüssel `zeugnis` in `persons.priv`).

**Was mit dem Reiter geht und was bleibt:**

- Der Bogen der Trolleys wird in der Ansicht gedruckt (`TrolleyAnsicht` →
  `AnsichtDrucken`) — er verschwindet mit dem Reiter.
- Start und „Meine Aufgaben" zeigen nur die **eigenen** Termine
  (`eigeneTermine`); sie betreffen ohnehin nur, wer eingetragen ist.
- Eine Ansicht, die per Hash oder gemerktem `fsBereich` auf „Trolleys" steht,
  fällt schon heute auf „Treffpunkte" zurück, wenn es den Bereich nicht gibt
  (`aktiverFsBereich`).

**Beim Umsetzen klären:**

- Gilt es auch für Admin und Planer ohne das Recht? Der Wortlaut sagt: nur wer
  das Recht hat. Die Trolleys selbst legt der Admin weiter in den Einstellungen
  an.
- Die Datenbank lässt heute jedes Mitglied Trolleys und Termine lesen
  (`trolleys_select`, `trolley_termine_select`). Ist es nur eine Frage der
  Übersicht, reicht die Oberfläche; soll es niemand sonst lesen, auch die
  Richtlinien (dann ausrollen, Mitgliedsrechte-Probe um einen Fall erweitern).
- Handbücher: `verkuendiger.md` („Hat eure Versammlung Trolleys, hat der
  Predigtdienst für alle den Reiter **Trolleys**") und `planer.md` („für alle,
  sobald die Versammlung einen hat"), dazu `fsBereiche` im Kopfkommentar und
  das Bild `verkuendiger-trolleys` (Simon, p9, hat das Recht — bleibt gleich).

**Entschieden (19. Oktober, Betreiber):** Admin und Planer sehen den Reiter
immer; die Datenbank bleibt, wie sie ist — jedes Mitglied darf weiter lesen,
es geht nur um die Übersicht.

**Umgesetzt (19. Oktober 2026):** `trolleyReiter` in `fs-bereiche.ts` — den
Reiter sieht, wer zuteilt (`rechte.zuteilen`, also auch in der Ansicht einer
anderen Stufe wie diese), wer mit dem Trolley gehen darf (`darfTrolley`) und
**wer noch einen eigenen Termin hat** (aus dem Review: Wird das Recht
entzogen, bleiben die Termine stehen; Start und „Meine Aufgaben" führen zu
ihnen, und austragen kann man sich nur dort). Ein gemerkter Reiter fällt wie
gehabt auf die Treffpunkte zurück. Handbücher `verkuendiger.md` und
`planer.md` nachgezogen; das Bild bleibt. Proben: `fs-bereiche.test.ts`
(neu, sieben Fälle) und der Reiter in `ProgrammScreen.test.tsx`;
Mutationskatalog: ein Anker nachgezogen, vier Einträge `trolley-reiter-…` neu.

---

## Aufgenommen am 18. Oktober 2026 — Der Leser folgt dem Vorsitz (T131)

### T131 · Am Wochenende liest der Vorsitzende den Wachtturm 🔧 ✅ erledigt (19. Oktober 2026)

**Auftrag (18. Oktober, Betreiber):** Auf die Frage aus der Jahresprobe der
Auswertung (T126), ob am Wochenende immer der Vorsitzende den Wachtturm liest:
„ja das ist bei uns so." Die App soll den Leser an den Vorsitz koppeln wie das
Anfangsgebet.

**Stand heute:** In NWS liest der Vorsitzende an 25 von 26 Wochenenden. Dem
Vorsitz folgen in der App bisher nur das Anfangsgebet und der Vortrag des
Vorsitzenden — die eine Regel dafür ist `folgtDemVorsitz`
(`supabase/functions/_shared/planung.ts`), und sie gilt in der Automatik und
der Rangfolge (`src/data/planning.ts`), im Bedarf (`src/data/bedarf.ts`) und in
der Auswertung (`src/data/auswertung.ts`: was dem Vorsitz folgt, zählt nicht
eigens, solange es der Vorsitzende selbst hat). Den Leser des
Wachtturm-Studiums vergibt die Automatik deshalb getrennt. Die Ballungen der
Auswertung zählen das Paar seit der Jahresprobe ohnehin nicht mehr. Der
NWS-Import bringt den Leser aus NWS mit, ihn betrifft es nicht.

**Umsetzen:** den Leser des Wachtturm-Studiums in `folgtDemVorsitz` aufnehmen —
dann folgen Automatik, Rangfolge, Bedarf und Auswertung von selbst; die
Konfliktprüfung kennt Vorsitz und Anfangsgebet schon als gewolltes Paar.

**Beim Umsetzen klären:**

- Fest oder als Einstellung der Versammlung? Der Betreiber nennt es den Brauch
  der eigenen Versammlung; anderswo liest ein anderer Bruder. Als Einstellung
  bräuchte es Wortlaut in zwölf Sprachen und eine Zeile im Planer-Handbuch.
- Setzt der Planer im Einzelfall einen anderen Leser ein, zählt der wie beim
  Anfangsgebet als eigene Zuteilung.

**Entschieden (19. Oktober, Betreiber):** fest für jede Versammlung, keine
Einstellung.

**Umgesetzt (19. Oktober 2026):**

- `folgtDemVorsitz` (`_shared/planung.ts`) nimmt den Leser des
  Wachtturm-Studiums auf. Ein Abschnitt aus dem Altbestand ohne gespeicherte
  Art wird an seiner Überschrift erkannt (`ART_IM_ALTBESTAND`); dass das mit
  `ART_JE_LABEL` im Client gleich entscheidet, prüft `edge-parity.test.ts`.
- **Leitet der Vorsitzende das Studium selbst** (von Hand eingetragen, oder er
  ist der feste Leiter), liest ein anderer. Die eine Stelle dafür ist
  `folgtDemVorsitzIn` (`planning.ts`): Automatik, Zuteilen-Blatt („heute schon
  dran" und Vorschlag), Bedarf und Auswertung fragen sie. Im ersten Entwurf
  blieb der Platz offen, und den Sonderfall kannten nur Automatik und
  Vorschlag (aus `/simplify`).
- Auswertung: Das Lesen des Vorsitzenden zählt nicht eigens — auch für die
  Wochen davor; liest ein anderer oder leitet er selbst, zählt es.
- Kein Ausrollen: Die Functions nutzen `folgtDemVorsitz` nicht, nur
  `vortragDesVorsitzenden`, und das entscheidet wie vorher.
- Handbuch `planer.md` an drei Stellen. Mutationskatalog: drei Anker
  nachgezogen (sie hätten `npm test` in der CI rot gemacht), drei Einträge neu.

## Aufgenommen am 21. Oktober 2026 — Motion-Beispiel (T132)

### T132 · Ein Motion-Beispiel umsetzen 🔧 ✅ erledigt (21. Oktober 2026)

**Auftrag (21. Oktober, Betreiber):** „nimm auf die todo liste, dass man ein
motion beispiel umsetzt. wir überlegen nochmal, was man am besten schön
animiert."

**Vorgeschichte:** Am 12. Oktober war ein kurzer Clip zu „Plan senden"
geplant, zurückgestellt, bis das neue Design (T121) steht — damit er nicht
gleich die alte Oberfläche zeigt; am 19. Oktober weiter auf später. Ein
Motion-Artifact war dafür angelegt, aber leer.

**Entschieden am selben Abend:** Von drei Vorschlägen („Eine Woche, bis alles
steht", „Erste Schritte für Verkündiger", nur „Ersatz gesucht") wählte der
Betreiber die **ersten Schritte für Verkündiger**: Motion lohnt sich dort, wo
etwas zwischen Personen und Geräten passiert, und dieser Clip lässt sich mit
der Einladung verschicken. Stil „Punkte des Saals" (die Punkte des Logos
wandern von Schritt zu Schritt und füllen sich), Farben wie die helle
Darstellung der App, 30 Sekunden.

**Umgesetzt:** sechs Szenen im vorhandenen Artifact — das Logo; ein Tipp auf
den Link aus der E-Mail, angemeldet; die nächste Aufgabe bestätigen; die App
auf den Startbildschirm legen (mit dem Hinweis, dass man sich am iPhone danach
in der App mit „Code eintippen" anmeldet); über die Glocke „Aktivieren" und die
erste Erinnerung als Benachrichtigung; das Logo mit „Fragen? Sprich die
Ältesten an." Startseite, Mitteilungen und Logo sind aus dem Quelltext gehoben
(die Entwicklerseite bei 390 px, gekürztes CSS unter einem eigenen Wrapper);
Mail-Ansicht, Browser-Menü und Startbildschirm des Handys sind schlichte
Eigenentwürfe, keine Oberflächen von Android oder iPhone. Die Namen sind die
der Entwicklerseite. Der Link zum Artifact steht bewusst nicht hier (das Repo
ist öffentlich); der Clip lässt sich dort als MP4 exportieren. Betreiber nach
dem Ansehen: „sieht super aus".

## Aufgenommen am 24. Oktober 2026 — Punkte vom Testen (T133–T140)

**Auftrag (24. Oktober, Betreiber):** „ich hab hier ein paar punkte, die man
bearbeiten sollte, die mir beim testen aufgefallen sind. die punkte sollen
hintereinander in dieser session bearbeitet werden. frag mich ruhig, wenn
dinge unklar sind oder entschieden werden müssen."

### T133 · Das Schlussgebet am Sonntag planen 🔧 ✅ erledigt (24. Oktober 2026)

„Das Schlussgebet am Sonntag ist etwas speziell. Es spricht in der Regel der
Vortragsredner wenn er bleibt und nicht nach dem Vortrag schon geht. Ansonsten
sucht sich der Wachtturm Studienleiter jemand aus, der betet, vor der
Versammlung spontan. Hast du eine Idee wie wir das berücksichtigen bei der
Planung?"

**Entschieden (24. Oktober, Betreiber):** „Nicht planen" — von drei Wegen
(nicht planen, folgt dem Redner, Platz streichen). In NWS war es nie geplant.

**Umgesetzt:** Eine geteilte Regel `schlussgebetVorOrt` (`_shared/planung.ts`):
das Gebet im Abschluss einer Zusammenkunft mit Wachtturm-Studium; im
Altbestand an der Überschrift erkannt (`ART_IM_ALTBESTAND` kennt jetzt auch
ABSCHLUSS). Leer zählt der Platz nicht als offen (`countOpenSlots`,
`besetzung`, „Automatisch" über `zuteilbarePlaetze`; `leerVorOrt` in
`plaetze.ts`), die Automatik lässt ihn aus, das Zuteilen-Blatt schlägt
niemanden vor, er ist kein Bedarf und wird nicht als freier Platz angeboten
(`programmAngebot` mit allen Abschnitten — App und Function `substitute`).
Programm, Planen und beide Druckbögen zeigen „Redner oder vor Ort" statt
„offen"/„Zuteilen"/Linie (neuer Schlüssel in zwölf Sprachen). Eingetragen
bleibt es ein Platz wie jeder, mit Zusage und Erinnerung. Ausrollen:
`substitute` (nur der Angebots-Check); ohne Ausrollen nähme der Server eine
Übernahme an, die die App nie anbietet — harmlos.

### T134 · Einspringen prominenter 🔧 ✅ erledigt (24. Oktober 2026)

„Die Möglichkeit einzuspringen soll prominenter sein. … es gibt oft den fall
dass getauscht wird. momentan findet das über eine whatsapp gruppe statt, wo
jemand nach ersatz fragt, aber es wäre natürlich schöner, wenn das über die app
geht und zwar so, dass man schneller sieht, was für ersatz gesucht wird.
vielleicht hilft schon das schneller zu finden, was schon da ist."

**Entschieden (24. Oktober, Betreiber):** „momentan ist es ja unter ‚meine
aufgaben' - ‚Freie Plätze'. verschieb freie plätze doch in einen eigenen
menüeintrag unter ‚meine aufgaben'" — statt einer Karte auf Start, Gesuchen für
Programmpunkte oder „Ersatz suchen ohne Absage".

**Umgesetzt:** Bildschirm `freie` (`FreiePlaetzeScreen`): oben das Einspringen
(Ersatzgesuche), darunter „Noch niemand eingeteilt" (die freien Plätze), ohne
beides ein Satz statt einer leeren Seite. Menüpunkt gleich unter „Meine
Aufgaben" mit Zeichen (gestrichelter Kreis mit Plus) und der Zahl aus Gesuchen
und freien Plätzen. „Meine Aufgaben" trägt beides nicht mehr. Der Tipp auf
„Ersatz gesucht" führt dorthin; Pushes mit dem alten Ziel
(`#go=aufgaben&abschnitt=einspringen`, so schickt es `substitute` weiter) leitet
`deeplink.ts` um (`FRUEHER_AUF`) — die Function bleibt unverändert. Die frühere
Absage an eine eigene Seite („sie wäre fast immer leer", T109) ist damit
überholt. Zwei Schlüssel neu in zwölf Sprachen.

### T135 · Planung: Wahl zwischen Zusammenkünften, Dienst und weiteren Plänen 🔧 ✅ erledigt (24. Oktober 2026)

„Unter Menüpunkt Planung soll die Auswahl zwischen Zusammenkünfte, Dienst und
weitere Pläne sein. Damit man das findet, denn nur Zusammenkünfte sind leicht zu
finden beim planen und der rest ist ganz unten im zusammenkunftsdialog."

**Umgesetzt:** `PlanungsBereiche` — dieselbe große Wahl wie bei den Bereichen
des Predigtdienstes (`bereich-tabs`), mit den Zeichen des Menüs. Oben auf der
Seite „Planung" (gewählt: Zusammenkünfte, darunter die Wochen) und oben in der
Wochenspalte neben dem Plan am Desktop (gewählt: was daneben geplant wird). Nur,
was man planen darf; der Gruppenaufseher bekommt keine Wahl. Die Karte „Auch zu
planen" am Ende der Seite ist fort, mit ihren zwei Schlüsseln in zwölf Sprachen.
Im echten Chrome gemessen (T128-Werkzeug `breit.mjs`): Handy 320–430 px und
Desktop 1400–1920 px, je zwölf Sprachen und Schriftstufen 1–1,45 — kein Bruch
ohne Strich; Deutsch trennt „Zusammen-künfte".

### T136 · Auslastung einer Person: Zahl und Kreise passen nicht zusammen 🔧 ✅ erledigt (24. Oktober 2026)

„Person Auslastung in den letzten 8 Wochen zeigt nicht korrekt an scheinbar,
wenn die zahl widerspricht sich mit der anzahl der gefüllten kreise. und die
kreise sagen deshalb nicht viel aus, weil man nicht weiß auf was es sich
bezieht - sind damit vergangene aufgaben gemeint oder auch kommende? das sollte
man von der darstellung nochmal überarbeiten."

**Ursache:** Die Zahl zählte Aufgaben, ein Kreis nur, dass die Woche eine
hatte; und die laufende Woche zählte mit, auch was in ihr noch kommt.

**Entschieden (24. Oktober, Betreiber):** „Karte streichen" — die Zeitleiste
darunter zeigt seit T-„Zeitleiste" (23. Oktober) genau diese acht Wochen.

**Umgesetzt:** Karte „Auslastung" fort (mit `aufgabenJeWoche`, ihren Stilen und
dem Schlüssel `auslastung` in zwölf Sprachen). Unter dem Titel der Zeitleiste
steht „Aufgaben in den letzten 8 Wochen: n" — n ist, was in der Leiste blass
dasteht, ohne Abwesenheiten (`WOCHEN_ZURUECK` aus `person-timeline.ts`).

### T137 · Einstellungen: „Königreichssaal" und „Programmsprachen" zerbrochen ⚡ ✅ erledigt (24. Oktober 2026)

Am Handy des Betreibers (24. Oktober) stehen die Bezeichnungen in Zeilen mit
langem Wert silbenweise untereinander: „König-/reichs-/saal",
„Pro-/gramm-/spra-/chen".

**Ursache:** Die Spalte des Namens war `minmax(0, 1fr)`, der Wert `auto` —
neben einer langen Anschrift nahm der Wert den Platz, und weil Chrome die
Trennstellen zur Mindestbreite zählt, schrumpfte der Name bis auf eine Silbe.

**Umgesetzt:** Name `minmax(min-content, 1fr)`, Wert `minmax(0, auto)` (er
endet wie vorgesehen mit „…"), und neben einem Wert trennt der Name nicht
(`hyphens: manual`); die Hilfsdienste mit − und + trennen weiter. Gemessen im
echten Chrome mit Trennwörterbüchern (eigenes Skript auf dem T128-Werkzeug,
die Werte wie beim Betreiber gesetzt), zwölf Sprachen, 320–768 px, Stufe
1–1,45: vorher in 14 von 288 Lagen ein Bruch im Wort, danach in keiner.

### T138 · Auswertung: Diagramme, die jeder lesen kann 🔧 ✅ erledigt (24. Oktober 2026)

„Die Auswertung Diagramme. gibt es eine Bessere Darstellung? das erschließt
sich nicht jedem so einfach, wie das zu lesen ist"

**Entschieden** (Betreiber, 24. Oktober): „A · Klartext" — keine Balken mehr,
je Zeile die Zahl gegen die Erwartung und ein Wort; gezeigt waren daneben ein
Balken von der Mitte aus und eine Lesehilfe über den alten Balken.

**Umgesetzt:** In **Zu oft, zu selten** und bei den Bereichen einer Person steht
rechts neben dem Namen „6 mehr" (rot), „passt" (grau) oder „3 weniger"
(gestrichelt), gezählt gegen die gerundete Erwartung; darunter „Aufgaben: 7 ·
erwartet: 1" wie im Hinweis. Die Wahl Diagramm/Tabelle und die Legende sind
fort — die Zeilen sagen dieselben Zahlen, auch vorgelesen. In den
**Wartezeiten** nennt jede Zeile „seit 14 Wochen · üblich: 6 Wochen", wer
wirklich lange wartet, trägt rot „wartet lange"; Achse und Legende sind fort.
Die Streifen unter „Schnell wieder dran" und die kleinen Balken je Bereich
(Einseitig, Absagen) bleiben: Neben ihnen steht die Zahl. Die Engpässe ordnet
T139 neu.

### T139 · Auswertung: die Engpässe prüfen ⚡ ✅ erledigt (24. Oktober 2026)

„Auswertung Engpassanalyse -macht das eventuell sinn."

**Befund:** Es standen alle Bereiche da, und die Kachel nannte „Am knappsten:
Gebete" — in den Testwochen bei einem Abstand von vierzehn Wochen. Ein echter
Engpass war das nicht.

**Entschieden** (Betreiber, 24. Oktober): „Nur echte Engpässe" — gezeigt waren
daneben „Streichen" und „So lassen".

**Umgesetzt:** Knapp ist ein Bereich, in dem jeder öfter als alle vier Wochen
dran wäre (gerundet wie der Abstand daneben), oder den niemand hat
(`istKnapp`, `KNAPP_UNTER`). Oben stehen nur diese, mit „Mehr Personen
freigeben: Aufgabenbereiche vergibst du bei der Person."; ist keiner knapp,
steht „Kein Bereich ist knapp: Niemand wäre öfter als alle 4 Wochen dran." Die
Kachel zählt „Knappe Bereiche: n". Darunter **Alle Bereiche**, die knappsten
zuerst — als Zeilen, nicht wie angeboten als Tabelle: Neben einer Spalte mit
Zahlen bräche „Schulungsaufgaben" bei 320 px und Stufe 1,45 mitten im Wort
(derselbe Fehler wie T137); in der Zeile rückt die Zahl darunter.

### T140 · Mitteilungen löschen ⚡ ✅ erledigt (24. Oktober 2026)

„Mitteilungen löschen gibt's nicht mehr." (Am 13. Oktober war nur „Alle
löschen" gestrichen, siehe T121.)

**Entschieden** (Betreiber, 24. Oktober): „Alle löschen" wie vor dem neuen
Design, mit zwei Tipps — gezeigt waren daneben „Einzeln löschen" und „Beides".

**Umgesetzt:** „Alle löschen" steht auf jeder Breite neben der Überschrift
(`EntfernenKnopf`: der erste Tipp fragt „Wirklich löschen?", erst der zweite
löscht); ab dem Tablet daneben „Alle gelesen". Am Handy nicht im Kopf neben
„Alle gelesen": Dort fehlt in vielen Sprachen der Platz, „Oznacz wszystkie
jako przeczytane" steht schon zweizeilig. Gelöscht werden die eigenen Zeilen
der Versammlung (`deleteNotifications`, die Regel `notifications_delete` gab
es noch); offline ist es gesperrt. Übersetzungen wie vor T121.

## Aufgenommen am 24. Oktober 2026 abends (T141)

### T141 · Kommt ein Konto ganz ohne E-Mail aus? 🔧 ✅ beantwortet (24. Oktober 2026)

„kann man ganz ohne email auskommen bei einem konto" (Betreiber, 24. Oktober).

**Antwort: Ja, schon heute — ohne Änderung.** Nachgelesen in Code und Tests:

- **Das Konto hat keine echte Adresse.** `anmelden` legt es bei der ersten
  Anmeldung an: Konto-Id = Person-Id, Adresse intern
  `<person-id>@konten.invalid` (`interneAdresse`), in `members.email` steht
  nichts. Profil und Konto-Karte zeigen dann keine Adresse („Konto verknüpft").
  Mails an diese Adresse gibt es nicht: Kein Kennwort, kein Zurücksetzen,
  Erinnerungen nie per E-Mail.
- **Hinein kommt man mit dem Zettel.** QR-Code scannen oder den Code eintippen
  (am iPhone in der App vom Home-Bildschirm nur der Code). Der Code gilt
  30 Tage (`LINK_TAGE`) und mehrfach — so auch für ein zweites Gerät in dieser
  Zeit. Ist eine Person ohne Adresse, rät die Konto-Karte zum Zettel
  (`ohneLinkHintZettel`), „Links senden" führt sie unter „Ohne E-Mail" zum
  Drucken; die Anmeldeseite sagt, wo der Code steht und dass es bei den
  Ältesten einen neuen Zettel gibt (`ohneMailHinweis`, `codeAbgelaufen`).
  Getestet in `login.test.tsx` und `KontoCard.test.tsx`.
- **Angemeldet bleibt ein Gerät**, bis es ein Jahr ungenutzt war (das Aufräumen
  löscht dann `auth.sessions`, T125).
- **Die Adresse der Person (`Person.mail`) ist freiwillig.** Sie dient nur dem
  Versand eines Links: „Link senden" auf der Anmeldeseite (Selbstbedienung) und
  die Einladungs-Mail des Admins (`send-invite`, solange `INVITE_FROM` fehlt
  ohnehin nur per mailto). Pflicht ist sie nirgends.

**Was ohne Adresse fehlt:** Wer nach 30 Tagen ein weiteres Gerät anmelden will
oder ein Jahr nicht in der App war, braucht einen neuen Link von den Ältesten —
der neue ersetzt den alten. Mit Adresse ginge das per „Link senden" selbst.

**Am selben Abend gebaut** (Betreiber: „kann man den code auch ohne email
senden - also auf anderem wege"; „Ja, bau ‚Teilen' … mit dem Hinweis, dass der
Text nur in den persönlichen Chat gehört"): Das Blatt „Link senden" hat den
Weg **Per Nachricht** — „Teilen" über das Teilen des Geräts (WhatsApp, Signal,
SMS), „Kopieren" für den Computer. Der Text ist der der E-Mail, verweist bei
Ablauf aber an die Ältesten statt an „Link senden"; daneben steht, dass er nur
in den persönlichen Chat gehört. Ein neuer Zettel ist damit nicht mehr nötig.

**Nicht gemessen:** Ob im Betrieb noch ein Konto eine echte Adresse trägt
(Zählung über `members` und `auth.users`, nur Zahlen) — der Auto-Modus sperrte
die lesende Abfrage als „Production Reads". Nach dem Code entsteht seit dem
15. Oktober keins mehr; die alten Konten wurden an dem Tag gelöscht. Ausnahme
sind die Probe-Konten der Testversammlung mit Kennwort (Werkzeug, nicht App).

**Möglich, wenn gewünscht** (nicht beauftragt):

- Ein Code für ein weiteres Gerät im Profil — ein angemeldetes Gerät zeigt einen
  frischen Code oder QR-Code, und ein zweites meldet sich ohne Zettel und ohne
  Adresse an. Am 15. Oktober gegen „Code im Profil für ein weiteres Gerät"
  entschieden (damals beim iPhone-Mail-Link, siehe T121 Phase 10).
- Das Feld E-Mail der Person ganz streichen (weniger Daten) — dann ginge kein
  Link mehr per Mail, auch keine Einladung.

## Aufgenommen am 25. Oktober 2026 (T142–T145)

### T142 · Freie Plätze nur für Hilfsdienste 🔧 ✅ umgesetzt (25. Oktober 2026)

„freie plätze dürfen nur hilfsdienste betreffen. aufgaben weist der planer zu"
(Betreiber, 25. Oktober).

Seit dem 4. Oktober bot „Freie Plätze" auch leere **Programmpunkte** und den
**Ratgeber** der Zusätzlichen Klasse an (Zuschnitt damals: „Hilfsdienste und
Programmpunkte") — ohne Redner- und Schulungsplätze, den Vortrag des
Vorsitzenden und das Schlussgebet am Wochenende. Jetzt nur noch Hilfsdienste,
ohne die Reinigung:

- **App** (`offenePlaetze`): nur Plätze mit `art: 'helper'`.
- **Server** (`substitute`, Aufruf `fill`): Ein Schlüssel, der kein Hilfsdienst
  ist, endet mit 403 `not-offered`, bevor die Function etwas liest — auch an der
  App vorbei.
- **Eine Regel für beide:** `angebotsBereich` in `_shared/freie-plaetze.ts` (der
  Bereich des Dienstes; die Reinigung hat keinen). Entfallen sind
  `programmAngebot` und `vortragDesVorsitzenden`; `SCHUELER_BEREICHE` steht
  wieder in `aux-class.ts` (S-89, Zusätzliche Klasse).
- **Einspringen** (Ersatz nach einer Absage) galt schon immer nur für
  Hilfsdienste — unverändert.
- **Nicht angefasst:** Programmpunkte, die seit dem 4. Oktober jemand selbst
  übernommen hat, bleiben eingetragen.
- Handbuch für Verkündiger, „Freie Plätze übernehmen": nennt die Regel. Das
  Bild dort zeigte schon nur Ordner.
- **Aus dem Review am selben Tag:** Wer in einem Dienst an dem Tag schon einen
  Platz hat, bekommt dessen zweiten nicht angeboten, und `fill` weist ihn ab
  (Id vor Name) — ein zweiter Platz brächte dem Dienst niemanden dazu. Das
  Handbuch für Planer beschrieb noch das alte Angebot (und „Meine Aufgaben").
  Der Hinweis auf dem Wochenbogen („noch frei – …") sagt jetzt in allen zwölf
  Sprachen, dass man in der App nur Hilfsdienste übernimmt.

Ausrollen: erst die Function `substitute`, dann das Frontend. Eine ältere App
bietet Programmpunkte noch an, bis sie die neue Fassung lädt; die Function weist
sie ab, und die App lädt nach.

### T143 · Der Wochenbogen druckt eine zweite Seite 🔧 ✅ behoben (25. Oktober 2026)

Beim Prüfen von T142 aufgefallen: Der Wochenbogen kam als PDF auf zwei Seiten
heraus, in jeder Sprache — gemessen mit dem Papier, das Chrome ohne Vorgabe
nimmt (Letter). Betreiber: „untersuche hier, warum … und behebe es".

**Zwei Ursachen, gemessen per `Page.printToPDF` (Seiten und Papier je Druck):**

- **Das Papier kam aus einer fremden Regel.** Eine `@page` ohne Namen gilt für
  jeden Druck. Zwei standen mit `size` im Bündel — die der Anmeldezettel (A4)
  und die des Bildschirmdrucks (`programm/print.css`, `size: portrait`, seit
  Juli) —, und die letzte gewann. `portrait` nennt kein Format, Chrome nahm
  also das des Dialogs statt der A4-Seite der Bögen. Bei Letter (1056 px hoch,
  das Blatt aber 1122 px): Woche 2 Seiten statt 1, Monat 6 statt 3, sechs
  Anmeldezettel 2 statt 1. **Mit A4 im Dialog** — in Deutschland die Vorgabe —
  war es links-nach-rechts schon vorher eine Seite; getroffen hat es Drucker
  und Geräte mit Letter. Warum die Messung am 15.10. stimmte, ist nicht
  nachgeprüft (vermutlich stand die Zettel-Regel damals zuletzt im Bündel).
- **Rechts-nach-links hängte Chrome eine leere Seite an**, sobald der
  Behälter der Blätter (`.druck-bogen`, `dir="rtl"`) rechts-nach-links lief —
  auch mit leerem Blatt. Arabisch und Persisch druckten die Woche dadurch auch
  auf A4 auf zwei Seiten.

**Behoben:** Der Bildschirmdruck gibt nur noch den Rand vor, kein Papier; die
Anmeldezettel haben eine eigene benannte Seite (`@page zettel`, A4, 9 mm). Der
Behälter der Blätter läuft immer links-nach-rechts, jedes Blatt in der
Richtung der Sprache. Gemessen danach: 12 Sprachen × Woche, Monat, sechs und
acht Zettel, S-89 — Seiten = Blätter, alles A4; mit vorgegebenem A4 oder
Letter ebenso. Probe `tests/druck-seiten.test.ts`, drei Regeln in der
Mutationsprobe.

### T144 · „Planung" zeigt erst nur die Wahl, die Wochen erst bei „Zusammenkünfte" 🏗 ✅ umgesetzt (25. Oktober 2026)

„wenn man planung öffnet soll nur die auswahl kommen, was man plant und nicht
zusätzlich die zusammenkunftswochen. diese wollen erst erscheinen, wenn man auf
zusammenkünfte klickt. momentan ist die erste seite eine mischung aus auswahl
der planung und zusammenkunftsplanung. das ist verwirrend. /design. wie könnte
das besser aussehen von der programmführung? ist da noch ein genereller
ablauffehler?" (Betreiber, 25. Oktober).

**Heute** (am Handy nachgegangen, Entwicklerseite): „Planung" zeigt oben die
Wahl aus T135 (Zusammenkünfte · Predigtdienst · Weitere Pläne, als Umschalter
gezeichnet), darunter die Wochen der Zusammenkünfte, „Holen" und den
Vortragsplan. Ab 1400 px führt „Planung" gleich in den Plan, Wahl und Wochen
stehen dann als Spalte daneben.

**Gefundene Ablauffehler:**

- **„Fertig" führt nicht dorthin zurück, woher man kam.** Planung → Woche →
  „Fertig" landet in der *Ansicht* der Zusammenkünfte, Planung → Predigtdienst →
  „Fertig" in der Ansicht des Predigtdienstes; das Menü springt mit. Planen ist
  als Modus gebaut (Ansehen ⇄ Planen, `zumAnsehen`), „Planung" als Ort — beide
  Eingänge teilen sich einen Ausgang.
- **Die Wahl sieht aus wie ein Umschalter, führt aber weg.** Ein Tipp auf
  „Predigtdienst" wechselt nicht den Inhalt darunter, sondern die Seite — mit
  anderem Kopf (✕ und „Fertig") und einer zweiten, gleich aussehenden
  Reiterreihe (Treffpunkte · Gruppenbesuche · Grundplan). Zurück zur Wahl geht
  es nur über das Menü.
- **Ein Menüpunkt mit Zurück-Pfeil:** „Planung" ist im Menü ein Ziel, die Seite
  trägt aber den Kopf einer Unterseite von Start (← führt zu Start).
- **Die Breite entscheidet über den Weg:** ab 1400 px gibt es die Seite
  „Planung" gar nicht, die Mischung steht dann in der Spalte.

**Entwurf:** in der Arbeitskopie der Leinwand (`bauen-planung.mjs`,
`GPlanungAblauf`), zwei Varianten: A · Wegweiser (eine Seite mit der Wahl,
darunter je Bereich eine Ebene) und B · Wahl im Menü. **Entschieden: A**
(Betreiber, 25. Oktober: „A machen").

**Umgesetzt:**

- **„Planung" ist nur noch die Wahl** (`PlanungScreen`): je Bereich, den man
  planen darf, eine Karte mit Titel und was dazugehört; „Zusammenkünfte" nennt
  die Probleme und was zu senden ist, über alle Wochen. Untereinander wie ein
  Wegweiser, auch am Desktop. Der Gruppenaufseher hat nur einen Bereich — er
  kommt wie bisher gleich zu seinen Treffpunkten.
- **Die Wochen haben eine eigene Seite** (Bildschirm `wochen`,
  `PlanungWochenScreen`): Wochen, „Holen", Vortragsplan. Dorthin führen
  „Zusammenkünfte" auf der Wahl und „Alle Wochen" auf Start; ab 1400 px gleich
  in den Plan, die Wochen stehen dann in der Spalte daneben — ohne Wahl darüber.
- **Zurück dorthin, woher man kam** (`planenVon`, `zurueckInDerPlanung`): Aus
  „Planung" führt Zurück eine Ebene hinauf — Woche → Wochen → Wahl → Start;
  statt ✕ und „Fertig" steht dann ein Pfeil vor dem Titel (am Handy im Kopf).
  Aus der Ansicht („Planen" neben dem Titel) führt auch die Zurück-Taste wieder
  in die Ansicht. Von außen (Start, Mitteilung, Push) bleibt es bei ✕ und
  „Fertig". Pfeil und Zurück-Taste rechnen mit derselben Funktion; der Pfeil
  im Kopf am Handy schließt, was die Taste schlösse (`zurueckWieDieTaste`).
- Bei der Laufzeitprüfung gefunden und gleich behoben: Am Tablet fehlte auf der
  Seite der Wochen ein sichtbares Zurück (der Kopf der App steht dort nicht);
  in acht Sprachen begann der Hinweis unter „Predigtdienst" mit demselben Wort
  wie die Karte „Zusammenkünfte" darüber (en „Meetings") — dort steht jetzt
  der längere Begriff der App (en „Meetings for field service").

Texte in allen zwölf Sprachen; Tests für Wahl, Wege und Zurück (auch mit der
echten Zurück-Taste), acht Regeln in der Mutationsprobe neu, vier umgehängt,
drei mit der alten Wahl gestrichen;
Handbuch (`planer.md`) und die Bilder `planer-planung` und `planer-wochen` neu.

**Review** (`/simplify`, `/code-review max`, 25. Oktober): zwei Fehler im Ablauf
behoben. Eine Woche, die von der Seite der Wochen bei den Treffpunkten aufging
(dort war das Erste zu tun), führte mit Zurück zur Wahl statt zu den Wochen —
die Herkunft heißt jetzt eigens `'wochen'`. Und am Handy standen in den Zusagen
der Woche, in „Woche einrichten" und in einem offenen Weiteren Plan zwei Pfeile
übereinander mit zwei Zielen: Der Kopf sprang gleich hinauf, Pfeil darunter
und Taste schlossen erst die Ansicht; jetzt schließt auch der Kopf, was die
Taste schlösse. Dazu: „Probleme" an einer Stelle (`problemeDerWoche`), die
Liste der Bildschirme in `docs/user-guide/README.md` ergänzt. Bewusst gelassen:
„Alle Wochen" auf Start führt mit Zurück zur Wahl, nicht zu Start — die Wochen
liegen unter „Planung", so steht es im Handbuch.

**Nach dem Ausrollen am Handy** (Betreiber, 25. Oktober: „auf dem handy sollte
die überschrift ‚Zusammenkünfte' oben rechts vom zurück button sein und nicht
eine zeile darunter"): Unter „Planung" trägt der Kopf am Handy jetzt Zurück und
den Titel des Bereichs in einer Zeile, wie der Kopf des Planens und der Entwurf
(`kopfZurueck`); die Zeile des Bereichstitels ist am Handy aus. Tablet und
Desktop unverändert. Probe `tests/kopf-titel.test.ts`. Im Review gefunden: Bei
320 px und Schrift 1,45 schnitt der Kopf den Titel in fünf Sprachen mit „…" ab
(„Zusammenkünf…") — jetzt bricht er dort mit Trennstrich um („Zusammen-
künfte"). Danach auf Wunsch des Betreibers auch der Kopf des Planens (✕,
Titel, „Fertig"): Er schnitt schon länger ab, bei Stufe 1 auf 320 px, bei 1,45
auch auf 375/390 px. Jetzt rückt „Fertig" in die nächste Zeile ans Ende, wenn
der Titel daneben keinen Platz hat — wie beim Bereichstitel (T128) —, und der
Titel trennt nur, wenn er auch neben dem Kreuz allein nicht passt. Gemessen
in zwölf Sprachen, 320/375/390 px, Stufe 1 und 1,45: nichts abgeschnitten,
kein Bruch ohne Strich, Kopf dann 116 px (Titel zweizeilig: 145 px).

### T145 · Auswertung, Engpässe: nur die problematischen Bereiche ⚡ ✅ umgesetzt (25. Oktober 2026)

„Bei Auswertung Engpässen müssen nicht alle Bereiche aufgeführt werden..es
reichen problematische Bereiche." (Betreiber, 25. Oktober).

**Bis dahin** (seit T139, `EngpaesseAnsicht`): oben die knappen Bereiche
(`istKnapp`) mit „Mehr Personen freigeben …", darunter **Alle Bereiche**, die
knappsten zuerst.

**Umgesetzt** (Betreiber: „Liste ‚Alle Bereiche' in den Engpässen streichen,
nur die knappen zeigen"): Die Engpässe zeigen nur noch die knappen Bereiche —
öfter als alle vier Wochen dran oder niemand hat ihn; ist keiner knapp, steht
der Satz da. „Problematisch" heißt damit knapp, die Regel `istKnapp` bleibt
unverändert. Der Schlüssel `awAlleBereiche` ist aus allen zwölf Sprachen
entfernt, die Marke `aw-engpaesse` aus der Liste der Klassen ohne Regel. Tests:
ohne knappen Bereich keine Zeile, mit zwei knappen genau zwei (Sabotage mit der
alten Liste: beide rot); die Mutationsregel heißt jetzt `engpass-nur-knappe`.
Handbuch (`planer.md`, „Engpässe") und das Bild `planer-auswertung` neu.

## Aufgenommen am 29. Oktober 2026 — Ideen zum Verschönern und Erweitern (T146–T153)

Der Betreiber fragte nach Ideen, was sich an der App erweitern, verbessern oder
schöner machen ließe. Vierzehn Vorschläge, jeder am Code, an dieser Liste und
an den Handbuchbildern vom 27. Oktober geprüft; Betreiber: „1-6 umsetzen. 12
und 13 klingen gut. mach mal einen vorschlag wie das aussehn könnte". Die
übrigen (Verknüpfungen am App-Symbol, Knöpfe in der Push-Meldung, Bibeltexte
zum Antippen, Kalender, Zeitnehmer, Seite zum Datenschutz) sind nicht
beauftragt und stehen deshalb hier nicht als Aufgabe.

### T146 · In der Statusleiste stand bei einer Push-Meldung ein weißer Klotz ⚡ ✅ umgesetzt (29. Oktober 2026)

`sw.js` gab als `badge` die volle Kachel `icon-192.png` mit, deckend bis auf
die runden Ecken (gemessen: 78 % des Bilds). Android liest vom Badge nur den
Alphakanal und färbt jede deckende Stelle ein — in der Statusleiste und im
Kopf der Meldung stand ein Klotz statt der Sitzreihen.

**Umgesetzt:** `badge-96.png` — nur Plätze und Pult der kleinen Fassung
(`logo-klein.svg`, 3-5-7), ohne Kachel, jede Reihe voll deckend, weiß auf
durchsichtig. Erzeugt von `npm run icons` (`maske` in `make-icons.mjs`, mit
eigener Prüfung: Ecke durchsichtig, 10 % voll deckend); die übrigen Icons
blieben byteweise gleich. Probe in `tests/service-worker.test.ts`: Das Badge der
Meldung deckt höchstens 40 % (Sabotage mit `icon-192.png`: rot, 78 %). Am Handy
selbst nicht gesehen — wirkt mit dem nächsten Deploy.

### T147 · Start des Planers: „Diese Woche" unter die Planung, nichts mehr abschneiden 🔧 ✅ umgesetzt (29. Oktober 2026)

Ab dem Tablet stand beim Planer links eine lange Spalte (Erste Schritte,
Aufgabe, Zeilen, Woche der Versammlung), rechts nur die Planung, darunter leer.
Die Zeilen schnitten ihren Text mit „…" ab: „Zusammenkunft unter …",
„Gruppe 1 · Bei Familie Al…".

**Umgesetzt:** Die Woche der Versammlung steht beim Planer in der zweiten Spalte
unter der Planung; am Handy bleibt sie aus (dort steht die Planung an ihrer
Stelle), beim Verkündiger unverändert unter den eigenen Aufgaben. Keine Zeile
auf dem Start schneidet mehr ab — auch nicht die Aufgaben unter der großen
Karte: Der Text bricht um und trennt nach den Regeln seiner Sprache, ein
Programmpunkt nach der des Programms (`lang` wie der Titel der großen Karte).

**Gemessen im echten Chrome** (Werkzeug aus T128, `seite.js`): Mit dem Umbruch
brach bei 320 px und Stufe 1,45 ein Wort neben dem Tag mitten im Wort —
„Microphon|es", „Mikrofo|ny", „Microfoa|ne", „الميكروفونا|ت". Seither rückt der
Text unter den Tag, wenn sein längstes Wort daneben nicht passt
(`.start-zeile-inhalt`, Platz statt Bruch). Danach: Start des Planers und des
Verkündigers, zwölf Sprachen, 320/360/393 px als Handy und 768/1024/1440 px,
Stufe 1 bis 1,45 — 312 Lagen, kein Bruch ohne Strich, nichts ragt hinaus, keine
Seite zu breit; 241 Trennungen mit Strich.

### T148 · Planung auf Start: der Saal als Balken je Woche 🔧 ✅ umgesetzt (29. Oktober 2026)

Unter jeder Woche der Planungs-Karte ein schmaler Balken in den Farben des
Saals — voll zugesagt, blass wartend, rot ein Problem (abgesagt oder im
Konflikt, wie im Saal beim Planen), gestrichelt offen —, rechts daneben die
Zahl „31/37". Gerechnet über dieselben Zusammenkünfte wie die Spur der Wochen
(`besetzungDerWoche` neben `zahlenDerWoche`, gemeinsam `anstehende`: ohne die
ausgefallenen und ohne die, die vorbei sind), damit Start und Wochen dieselbe
Zahl nennen (vgl. T136). Jede Lage mindestens 4 px breit: Eine einzige Absage ist die Nachricht.

**Abweichung vom Vorschlag:** Der Vorschlag hieß „Balken statt der Chips".
Die Chips bleiben — sie sagen, was zu tun ist; den Versand zeigt der Balken gar
nicht, ein Engpass hat keinen Platz darin. Und ein Balken ohne Zahl erschließt
sich nicht jedem (T138), deshalb die Zahl daneben. Tests: Summe beider
Zusammenkünfte, Mittwoch ohne Dienstag, Ausfall, Konflikt rot, dieselbe Zahl wie
die Spur, Beschriftung und Anteile auf dem Start (Sabotage: drei rot).

### T149 · Bestätigen mit sichtbarer Wirkung: der eigene Platz füllt sich 🔧 ✅ umgesetzt (29. Oktober 2026)

Der eigene Platz im Saal war immer in Minze, ob zugesagt oder nicht. Jetzt
trägt er den Stand der eigenen Zusage: blass, solange sie aussteht, rot nach
einer Absage — und mit „Bestätigen" wächst die Füllung in Minze aus der Mitte,
mit dem Schwung des Startbilds (Übergang, keine Animation: Er läuft nur beim
Wechsel; ohne Bewegung springt der Punkt um). Auf der großen Karte und im Blatt
einer Aufgabe; der Film „Erste Schritte" zeigt es in der Szene „Aufgabe"
genauso. Tests: Klasse je Stand, derselbe Knoten wechselt die Klasse (ein neu
gezeichneter liefe ohne Übergang), Quelltext-Probe `tests/eigener-platz.test.ts`
für beide Aufrufer und die Regel des Übergangs.

### T150 · S-89-Leiste: wie viele Zettel, und was der Schalter tut ⚡ ✅ umgesetzt (29. Oktober 2026)

Neben dem Schalter stand nur „Partner", eine Zahl fehlte seit Phase 9b — der
Kommentar versprach sie noch. Jetzt: rechts neben dem Titel „Zettel: 9", die
Zahl folgt dem Schalter; der Schalter heißt sichtbar und vorgelesen „Auch für
Partner". Zwei neue Schlüssel in allen zwölf Sprachen (`s89ZettelN`,
`s89AuchPartner`; das Wort für den Zettel wie in `s89DieserZettel`, die Rolle
wie in `s89Partner`, tr und fa mit der Zahl vorn wie `lageOffen`, fr mit
geschütztem Leerzeichen als Escape). Wo das Wort für die Rolle beide
Geschlechter trägt, auch ohne männlichen Artikel: es „cada ayudante", it „ogni
assistente"; die übrigen stehen in der Mehrzahl des Fachworts der App.

### T151 · Der App-Name im Kopf der Schublade ⚡ ✅ umgesetzt (29. Oktober 2026)

Bei 320 px und Stufe 1,45 ragte „Versammlung" 11 px aus seinem Kasten, bis an
das Kreuz (gemessen am 28. Oktober, bis dahin in der Tabelle „Was offen ist").
Entschieden: Ein Markenname trennt nicht, er schrumpft. „Versammlung" misst
6,5 em (Manrope 600), die Schrift ist höchstens 15 % der Spalte
(`min(calc(15.5px * var(--fs)), 15cqi)`, wie der große Name im Film); wo Platz
ist, bleibt die Schrift der Stufe.

**Gemessen im echten Chrome:** Schublade, zwölf Sprachen, 320/360/393 px,
Stufe 1 bis 1,45 — 144 Lagen, der Name ragt nirgends hinaus und berührt das
Kreuz nicht. Bei 320 px und 1,45 steht er mit 20,3 statt 22,5 px, bei 393 px
und Stufe 1 unverändert mit 15,5 px. Die S-89-Leiste (T150) im selben Lauf:
320/360 px, Stufe 1 bis 1,45, 96 Lagen ohne Befund.

**`/simplify` und `/code-review max` über T146–T151** (29. Oktober 2026, Winkel
nacheinander): „Besetzung: a/b" stand an fünf Stellen ausgeschrieben
(`besetzungText`), die Sprache des Titels an drei (`aufgabenTitelSprache`), die
Reihenfolge der Lagen doppelt (`PLATZ_LAGEN`); der offene Teil des Balkens ist
eine Strichlinie wie die Spur, `make-icons.mjs` hat wieder eine Prüffunktion.
Verworfen: die zweite Konfliktrechnung für den Balken (nur bei Änderung an
Wochen, Personen, Diensten oder Abwesenheiten, über den Speicher von
`konflikteVon`). Das Review fand drei Befunde, alle behoben: Die Zeile auf dem
Start trug ein `lang` für Programmpunkt und Rolle — jetzt trennt jede Hälfte nach
ihrer Sprache (`aufgabenHaelften`); ein Wechsel der nächsten Aufgabe lief als
Zusage (der Saal ist jetzt je Aufgabe geschlüsselt); der Übergang lief auch
rückwärts und schwang dabei unter null (er steht nur noch am gefüllten Stand).

### T152 · Besucherzahl erfassen 🏗 ✅ umgesetzt (29. Oktober 2026), ausgerollt am 30. Oktober

Entwurf im Gespräch (drei Handy-Ansichten), danach Betreiber: „setze die
vorschläge für tauschen und anwesendenzahlen um". Die offenen Fragen des
Entwurfs habe ich so entschieden, wie er gezeigt war:

- **Wer einträgt:** wer in der Zusammenkunft Saalordner (`saal`) oder
  Zoom-Ordner (`zoom`) ist, dazu Admin und Planer (`darfAnwesenheit` in
  `src/data/anwesenheit.ts`, `darf_anwesenheit` in `schema.sql`;
  `tests/anwesenheit-schema.test.ts` hält Dienste und Grenze gleich). Wer
  zuletzt eingetragen hat, setzt ein Trigger. Eintragen erst ab der Woche der
  Zusammenkunft (Richtlinie), angeboten erst ab ihrem Beginn (App).
- **Wo:** Saalordner und Zoom-Ordner auf dem Start zuoberst, ab Beginn bis
  Tagesende, mit dem Formular in der Karte; im Programm nach Beginn
  „Anwesend: 87" mit Saal und Video, Ändern/Eintragen für die, die dürfen;
  die Auswertung je Monat mit Balkenpaar, Zahl und Durchschnitt (ganz
  gerundet), „Ohne Zahl" mit den Tagen zum Nachtragen, „Für den Bericht
  drucken" (je Monat und Art: Zusammenkünfte, alle Anwesenden, Durchschnitt).
  Gezählt wird nach dem **Tag** der Zusammenkunft, nicht nach dem Montag.
- **Aufbewahrung:** ein Jahr wie die Wochen (`alte_daten_loeschen`).
- **Nicht gemessen am Formular:** Das Berichtsformular der Versammlung ist
  nicht öffentlich; der Ausdruck heißt deshalb nur „Anwesende bei den
  Zusammenkünften" und behauptet keine Formularnummer.

Neue Tabelle `anwesenheit` (eine Zeile je Zusammenkunft, `null` = nicht
eingetragen), Richtlinien und Trigger in `schema.sql` — eingespielt am
30.10.2026. 23 Texte in zwölf Sprachen. Tests: Regeln (23), Oberfläche (18),
Reducer (5), Speichern (2), Schema-Abgleich; Mutationsprobe 8 von 8 bewacht.
Die Karte auf dem Start ist im Browser nicht angesehen: Die Testwochen haben
keinen Saalordner; geprüft ist sie in `anwesenheit.test.tsx`.

**Review vom 30.10.2026** (`/simplify`, `/code-review max`): Saalordner und
Zoom-Ordner überschrieben sich gegenseitig. Jeder schrieb die ganze Zeile, und
wessen App die Zahl des anderen noch nicht kannte, löschte sie mit seinem
leeren Feld — der gewöhnliche Fall, denn beide zählen zur selben Zeit. Jetzt
geht nur die geänderte Zahl hinaus (`anwesenheitSpeichern` in `persist.ts`,
`anwesenheitToRow`). Dazu: Die Ziffern der Tastaturen in ar und fa gelten wie
0–9, und die Auswertung schreibt ihre Zahlen wie die übrige Auswertung (in fa
mit persischen Ziffern).

### T153 · Tauschen statt absagen 🏗 ✅ umgesetzt (29. Oktober 2026), ausgerollt am 30. Oktober

Entwurf im Gespräch: „Tauschen" neben „Ich kann nicht"; die App bietet an, wer
denselben Dienst an einem anderen Tag hat und an beiden Tagen kann; der
Partner bekommt die Anfrage als Glocke und Push und nimmt an oder lehnt ab;
erst dann ändern sich beide Plätze auf einmal, beide zugesagt, der Planer
bekommt eine Mitteilung. Die beiden offenen Fragen habe ich so entschieden,
wie der Entwurf sie zeigte und wie die freien Plätze es halten (T142, „aufgaben
weist der planer zu"): **nur Hilfsdienste**, und **der Planer stimmt nicht
zu**, er bekommt „Getauscht".

- **Regeln** (`supabase/functions/tauschen/regeln.ts`, eine Fassung für Server
  und Entwicklerseite): derselbe Dienst, eine andere Zusammenkunft, keine
  Reinigung; der abgegebene Platz gehört dem Fragenden über die Kennung; beide
  Wochen gesendet, keine fällt aus oder liegt zurück; beide für den Dienst
  freigegeben, am **neuen** Tag nicht abwesend und dort nicht schon
  eingeteilt. Angeboten wird dazu nur, wer ein Konto hat — sonst könnte er
  nicht antworten; das weiß nur der Server, deshalb rechnet er die Angebote.
- **Ablauf** (Edge Function `tauschen`): angebote, anfragen (je Platz eine
  Anfrage, Glocke und Push „Tausch angefragt"), zurückziehen, ablehnen
  („Tausch abgelehnt" an den Fragenden), annehmen — prüft mit frischen Daten
  noch einmal und schreibt beide Plätze auf einmal: eine Woche über
  `wocheSchreiben`, zwei über die neue SQL-Funktion `wochen_tauschen` (ganz
  oder gar nicht, nur Dienstrolle). Danach beide zugesagt, beide im
  Versand-Tagebuch (sonst zählte „Plan senden" sie neu), andere Anfragen und
  ein Ersatzgesuch zu den Plätzen erledigt; „Getauscht" an den Fragenden und
  die Planer. Geht der Tausch beim Annehmen nicht mehr (der Planer hat
  umgeteilt, jemand ist abwesend), ist die Anfrage erledigt, statt als Karte
  stehen zu bleiben; die Anfrage eines vorigen Platzinhabers sperrt den neuen
  nicht. Beides fand die Mutationsprobe: Eine Regel blieb unbewacht, weil eine
  zweite dieselben Fälle abwies — gesucht war der Fall, in dem nur sie greift.
- **Tabelle** `tausch_anfragen`: lesen nur die beiden, um die es geht;
  schreiben nur die Function. Verfällt mit dem früheren der beiden Tage
  (`alte_daten_loeschen`).
- **App:** „Tauschen" neben „Ich kann nicht" (nicht offline, nicht vor „Plan
  senden"), das Blatt mit „Du gibst ab" und „Du übernimmst dafür", „Angefragt
  bei …" unter der Aufgabe; beim Gefragten die Karte „Tausch angefragt" oben
  auf dem Start und unter „Meine Aufgaben" — nur, solange beide Plätze noch
  die Beteiligten haben. 20 Texte in zwölf Sprachen, Handbücher (Verkündiger,
  Planer), README, `config.toml`, ein neues Handbuch-Bild
  (`verkuendiger-tausch.png`). Die Entwicklerseite zeigt mit `me=p12` eine
  Anfrage von Simon Krüger an Bernd Klein; das Blatt öffnet „Tauschen" an
  einer Aufgabe der ersten Woche (`me=p11`, `me=p12`).
- **Durchsicht vom 30.10.2026:** Nach dem Annehmen hielt die App beide Plätze
  für „entzogen" — der Reducer räumte die eben gesetzten Zusagen ab, und
  `persist` schickte beiden „Zuteilung zurückgezogen" (bei einem Planer, der
  annimmt). Die Proben sahen es nicht: Ihre Zusagen und ihr Tagebuch waren
  leer, niemand wusste von seinem Platz. Behoben mit `OHNE_ENTZUG`
  (`context.ts`), das Reducer und `persist` gemeinsam fragen; geprüft mit
  echten Zusagen in `tausch-ablauf.test.ts`.
- **Review vom 30.10.2026** (`/simplify`, `/code-review max`): Eine
  unbeantwortete Anfrage ließ ihre Glocken-Zeile „Tausch angefragt" acht
  Wochen stehen. Das Aufräumen am Montag löschte nur die Anfrage, und die Zeile
  trägt `tausch|<id>` statt eines Platzes, an dem die App sähe, dass sie
  vorbei ist. Jetzt nimmt ein Trigger sie mit (`tausch_glocke_loeschen`),
  gleich wer die Anfrage löscht — die Function löscht nur noch die Anfrage.
  „Tauschen" steht nur noch an Plätzen mit der eigenen Kennung, wie der Server
  es verlangt; der Verfallstag steht einmal in den Regeln (`urteil.bis`).
- **Ohne Konto tauschen (30.10.2026)** — Betreiber nach dem ersten Versuch im
  Betrieb (1 Konto bei 112 Personen, kein Angebot): „das tauschen soll auch
  gehen, wenn die andere person kein konto hat. dann macht man die
  benachrichtigung mündlich". Die Angebote nennen jetzt jeden, mit `konto` je
  Partner. Mit Konto bleibt es beim Anfragen; ohne Konto steht im Blatt „Ohne
  App-Konto — vorher persönlich absprechen", und „Tauschen" fragt erst
  „Abgesprochen? Tauschen" (`useZweiTipp`), dann tauscht die Function sofort
  (Aktion `direkt`): dieselben Regeln, beide Plätze ganz oder gar nicht,
  zugesagt nur der Fragende, beide im Versand-Tagebuch, „Getauscht" an die
  Planer. Wer ein Konto hat, wird so nicht übergangen (`has-account`). Der
  Ablauf nach dem Schreiben steht für Annehmen und Direkt einmal
  (`vollziehen`). Vier Texte in zwölf Sprachen, beide Handbücher. Review
  (`/simplify`, `/code-review max`): Der andere steht in den Zusagen gleich
  als „weiß Bescheid" (`persoenlich_at`) — sonst zählte sein Platz beim
  Planer als ungeklärt, obwohl es abgesprochen ist. **Ausgerollt am
  30.10.2026:** erst gepusht (`399e9e43`, live als `shell-399e9e4`), dann die
  Function `tauschen` v2 — der deployte Quelltext ist gleich dem Commit
  (`functions download`). Umgekehrt böte die alte App „Anfragen" bei
  Personen ohne Konto an.

Tests: Regeln und Function (38), Datenmodul (9), Reducer (6), Ablauf mit
`persist` (3), Aufrufe (10), Oberfläche (9), Schema (6), Laden (1);
Mutationsprobe 33 Regeln bewacht. Gemessen im echten Chrome (T128-Werkzeug,
zwölf Sprachen, 320 bis 768 px, Stufe 1 und 1,45): die Karte auf Start und
„Meine Aufgaben" samt der Aufgabe mit drei Knöpfen, das Blatt mit laufender
Anfrage und ohne Angebot — 0 Befunde. **Nicht gemessen:** das Blatt mit
Angeboten — die Testwochen haben niemanden, mit dem getauscht werden könnte
(nur Woche 1 ist gesendet); die Zeilen sind die der freien Plätze. **Nie gegen
eine echte Datenbank gelaufen:** die Function und `wochen_tauschen` — geprüft
nur gegen Attrappen; einmal in der Testversammlung tauschen. **Ausgerollt am
30.10.2026:** die Function `tauschen` (v1, `verify_jwt` an, ohne Anmeldung
401), `schema.sql` eingespielt und nachgesehen, dann gepusht (`c83df1d7`).

### T154 · Adressen und Gründe nur für den, dem die App sie zeigt 🔧 ✅ umgesetzt (29. Oktober 2026), ausgerollt am 30. Oktober

Aus dem Sicherheits-Review über die ganze App (29. Oktober 2026, Betreiber:
„wenn es was zu fixen gibt im security review dann mach das"). Zwei Befunde,
beide derselbe Mechanismus: Eine Richtlinie wählt Zeilen, keine Spalten.

1. **Der Grund einer Abwesenheit** (`absences.reason`) — die App zeigt ihn dem
   Betroffenen und dem Admin. Über die REST-Schnittstelle las ihn jedes
   Mitglied der Versammlung, mit dem öffentlichen Schlüssel aus dem Bündel und
   dem eigenen Token: `absences?select=person_id,reason`. Ein Grund ist
   Freitext, und „Krankenhaus" ist eine Gesundheitsangabe.
2. **Die E-Mail-Adressen** (`persons.mail`) — die App zeigt sie nur dem Admin.
   Über die Schnittstelle las jedes Mitglied alle, an die 95.

**Behoben** mit Spaltenrechten wie bei den Anmelde-Links: Leserecht an der
ganzen Tabelle entzogen, alle übrigen Spalten einzeln gegeben. Adresse und
Grund liefern zwei Funktionen (`security definer`): `personen_mails` dem Admin,
`abwesenheit_gruende` dem Admin alle, sonst die eigenen (wem sie gehört oder
wer sie eintrug — wie das `using` von `absences_write`). Entschieden ohne den
Betreiber, weil es nichts wegnimmt, was die App heute zeigt: Den Grund sah der
Planer nirgends (das Personen-Detail ist Sache des Admins), die Adressen
ebenso. Die App lädt beide Tabellen mit ausdrücklichen Spalten; scheitern die
Adressen, lädt sie gar nicht — sonst schriebe der Admin beim Speichern einer
Person eine leere zurück. Scheitern die Gründe, fehlt nur der Satz.

Proben: `tests/spaltenrechte.test.ts` (Freigabe = Tabelle ohne die gesperrte
Spalte = was die Mapper lesen; die beiden Funktionen), vier Fälle in
`data-load.test.ts`, Mutationsprobe 10 von 10 bewacht. Die Mitgliedsrechte-Probe
misst es live mit den Fällen (86)–(92); ihr Aufräumen der alten Abwesenheiten
ging bis dahin über den Grund und geht jetzt über die Kennungen. Der
Mandanten-Nachweis ändert zum Schreibversuch den Vornamen statt der Adresse und
liest nur die Kennung zurück — ein `RETURNING *` scheiterte an der Sperre, und
sein 403 hätte „abgewiesen" geheißen, ohne dass die Richtlinie gefragt war.

**Ausgerollt am 30.10.2026:** `schema.sql` eingespielt und gleich danach
gepusht (`c83df1d7`). Dazwischen scheitert das Laden bei der alten App
(`select=*` auf `persons`), umgekehrt bekäme die neue App ohne die Funktionen
keine Adressen und lüde beim Admin nicht. Nachgesehen per
`has_column_privilege`: `authenticated` liest `persons.mail` und
`absences.reason` nicht mehr, die übrigen Spalten schon; `anon` liest nichts.
Offen: die Mitgliedsrechte-Probe (fährt der Betreiber).

## Aufgenommen am 30. Oktober 2026 (T155)

### T155 · Gruppenbesuche ganz rechts in der Leiste des Predigtdienstes ⚡ ✅ umgesetzt (30. Oktober 2026)

Betreiber, mit einem Bild der Leiste beim Ansehen (Treffpunkte, Gruppenbesuche,
Trolleys): „im tabreiter oben soll gruppenbesuche rechts sein und nicht in der
mitte". Umgesetzt in `fsBereiche`: Die Gruppenbesuche stehen zuletzt — beim
Ansehen Treffpunkte, Trolleys, Gruppenbesuche, beim Planen Treffpunkte,
Grundplan, Gruppenbesuche. Das Planen ist ohne eigene Vorgabe mitgezogen, damit
der Reiter beim Wechsel zwischen Ansehen und Planen an derselben Stelle steht.
Nur Oberfläche, live mit dem Push.

Tests: die Reihenfolge in `fs-bereich-tabs.test.tsx` und
`PlanenScreen.test.tsx`, dazu ein Fall für die Regel; Mutationsprobe 1 von 1
bewacht (`gruppenbesuche-reiter-rechts`). Handbücher (Verkündiger, Planer) und
die sieben Bilder mit der Leiste neu, Maße unverändert.

## Aufgenommen am 31. Oktober 2026 (T156–T163)

### T156 · Mutationsprobe abgeschafft, Unit-Tests mit Gegenprobe stattdessen 🔧 ✅ umgesetzt (31. Oktober 2026)

Betreiber: „ich will den katalog abschaffen. versuch das durch unit tests zu
ersetzen. man kann ja auch das gegenteil testen, um eine große abdeckung zu
bekommen … aber ich will gern, dass die tests sehr schnell durchlaufen. diese
proben dauern mir viel zu lange." Vorher gemessen: Die Probe startete je
Eintrag den ganzen Testlauf (354 Dateien) mit 15 Workern und blockierte den
Rechner; 1666 Einträge hießen grob einen Tag. Ausbeute in den Protokollen und
Commits: 19 unbewachte Regeln in rund 1.700 Messungen — 17 beim Anlegen, 2 nach
Umbauten —, einmal echte Fehler (Tauschen, 29.10.).

**Entfernt:** `scripts/mutationsprobe.mjs` (12.700 Zeilen) und
`scripts/mutationsprobe.test.ts`, `npm run mutationsprobe`, die nur dort
gebrauchten `werkzeugPfad` und `auszug` (`gemeinsam.mjs`) samt
`werkzeug-pfad.test.ts`, die `MUTATIONSPROBE`-Weiche in `css-klassen.test.ts`.
Vor dem Löschen ein letzter Abgleich des Katalogs mit der Abdeckung: keine
Regel in Zeilen, die kein Test ausführt; bei 51 Regeln ein Zweig, den nie ein
Test nahm (meist Rückfallwerte wie `?? ''`).

**Stattdessen** Gegenproben im Test (beide Richtungen, dazu eine
Positivkontrolle der Voraussetzung) und die Abdeckung als Suchwerkzeug
(`npm run test:coverage`, `--coverage.all` gibt es in vitest 4 nicht mehr).
Neue Tests, nach ungerufenen Funktionen und offenen Zweigen ausgesucht — alles
Lücken in den Tests, der Code war richtig:

- **Glocke:** Abgelaufenes fiel heraus (T77), aber kein Test lud je Zeilen —
  Nachladen und volles Laden mit vergangenem, kommendem Platz und ohne Platz.
- **Einspringen:** `takeSubstitute` prüfte der Reducer nur mit einer Woche, die
  es nicht gibt — jetzt Platz mit Kennung, Zusage, Hinweis bei einer
  Überschneidung; `platzUebernehmen` mit Hinweis.
- **Ohne Datenbank** (Entwicklerseite): jeder der 47 Wege in `lib/data.ts`
  geht nicht hinaus und bricht nicht — vollständig, ein neuer Schreiber fehlt
  sonst in der Liste.
- **Schreiber ohne Test:** Anwesende (nur die genannten Zahlen), Vortragsplan
  (scheitert das Löschen, wird nicht geschrieben), Haushalt (erst er, dann die
  Personen), Push-Abo (eigen, fremd, Fehler), „Plan senden".
- **Functions:** `tauschen` (Abwesenheit am neuen Tag, eine zweite Anfrage
  zwischen Prüfen und Anlegen, kaputte Schlüssel, Netz), `anmelden` (gelöschte
  Person, Konto lässt sich nicht anlegen, Link gesendet aber nicht gespeichert,
  Absender ohne Weiterleitung), `trolley` (Wettläufe beim Dazukommen,
  Austragen und Entfernen, gelöschte Person) — jeweils auch OPTIONS und 500.
- **Daten:** Bearbeitung an einem Lied, Sprachvarianten beim Thema,
  Kreisaufseher-Woche ohne Bibelstudium und Wachtturm-Studium,
  Ersatzgesuche (nicht für die Reinigung, nicht abwesend, nicht außerhalb des
  Fensters), Ratgeber-Platz; der Hook `useTauschen` (offline, ohne Person,
  wann nachgeladen wird).

**Gemessen:** Abdeckung Zweige 90,30 % → 91,84 % (+175), Anweisungen 96,31 % →
97,40 %, Zeilen 98,35 % → 98,83 %, Funktionen 97,40 % → 97,86 %; 7410 Tests.
Die Suite: 117,5 s mit sieben Zeitüberschreitungen (5 s) → 99,4 s ohne einen
Ausfall. Dafür in `vite.config.ts` lokal halb so viele Worker wie Kerne
(`maxWorkers: '50%'`, mehr Worker bauten jsdom nur langsamer auf) und
„Niedriger als normal" für jeden Testlauf; `sichtbareTexte`
(`tests/deutsch-erkennen.ts`) geht den Baum einmal, statt je Knoten die
Ahnenreihe abzufragen — die Sprachproben der Auswertung 1,3 s → 0,9 s.

**Offen, nicht beauftragt:** schneller ginge es noch mit happy-dom statt jsdom
(der Aufbau ist der größte Posten: 315 von gut 700 s Rechenzeit) und mit einem
schnellen Teillauf ohne die Oberflächen-Tests (ohne `*.test.tsx`: 44,6 s). Die
Zweige der Sitzungen vom 31.10. (Review, Tausch-Fälle) tragen noch neue
Katalogeinträge: beim Zusammenführen `scripts/mutationsprobe.mjs` gelöscht
lassen. — Am selben Tag so geschehen (T157); happy-dom probiert eine eigene
Sitzung, auf Wunsch des Betreibers.

### T157 · Durchsicht vom 31. Oktober: Review seit dem 16.10., Handbücher, Tausch-Fälle der Probe 🏗 ✅ umgesetzt und ausgerollt (31. Oktober 2026)

Drei Sitzungen nebeneinander, angestoßen mit freien Tokens des Betreibers,
danach zusammengeführt (`5e0d3a5f`, `de8630b6`; der Konflikt war nur
`scripts/mutationsprobe.mjs`, gelöscht gelassen):

- **Review über alles seit dem 16.10.** (`/simplify`, `/code-review max`):
  Eine eigene, nicht mehr gültige Tausch-Anfrage blieb stehen, wenn der
  Planer den Platz des Gefragten umgeteilt hatte — unsichtbar, nicht
  zurückzuziehen, und jede neue Anfrage zum Platz scheiterte an
  „already-asked"; `anfragen` räumt sie jetzt weg. Das Formular der
  Anwesenden löschte nach einem Nachladen die Zahl des anderen Ordners
  (Werte jetzt im `key`). Am Desktop fehlte „Anwesend" in der Ansicht beider
  Tage. Aufgeräumt: eine Tagesrechnung für die Functions (`terminTag` in
  `_shared/planung.ts`), die Monate der Anwesenden einmal gerechnet. Auf
  Antwort des Betreibers („ja"): „weiß Bescheid" zählt im Saal, im Balken der
  Planungs-Karte und am Punkt der Plätze wie eine Zusage (`zusageMitBescheid`);
  „Ohne Zahl" zählt erst ab der ersten Zusammenkunft mit Zahl.
- **Handbücher gegen die App** (`44c21876`): 38 Befunde im Text behoben, die
  28 Bilder neu aufgenommen und pixelweise verglichen (27 gleich). Entschieden:
  Die Seite der Erinnerungen nennt die Tausch-Mitteilungen weiter nicht.
- **Tausch-Fälle der Mitgliedsrechte-Probe** (93)–(110): anfragen, ablehnen,
  zurückziehen, annehmen über zwei Wochen samt Zusagen, Tagebuch und
  „Getauscht", `direkt` ohne Konto samt `persoenlich_at`, und die Abweisungen
  (ohne Anmeldung, an der Function vorbei, fremder Platz, nicht gesendet,
  vorbei, Planer). An der Attrappe grün mit den echten Functions; **live fährt
  sie der Betreiber**.

Nach dem Zusammenführen fehlte der Probe ein Export, den das Review als
ungenutzt entfernt hatte (`tagDerZusammenkunft`, tsc TS2459) — wieder da
(`79d861bd`). Suite 7451/7451, tsc, Lint.

**Ausgerollt am 31.10.2026:** erst die Functions `tauschen` (v3) und
`substitute` (v47), heruntergeladen und Datei für Datei gleich HEAD (18 und
17 Dateien), OPTIONS 200, ohne Anmeldung 401; dann gepusht. Die übrigen
Functions brauchen nichts: `terminTag` ist neu in `_shared/planung.ts`, und
nur diese beiden rufen es auf.

### T158 · Mehr Abdeckung, Befund A1, happy-dom 🔧 ✅ umgesetzt (31. Oktober 2026)

Zwei Sitzungen nach T156, mit freien Tokens des Betreibers; nach `/simplify`
und `/code-review max` zusammengeführt (`51d6bbf0`, `4ae28423`, `5f7e4879`,
Review `8ede124d`):

- **Abdeckung** in zwei Teilen, nur Tests mit Gegenproben — Functions
  `send-plan`, `substitute`, `send-reminders`, `import-week`, `tauschen`,
  `trolley`, dazu Auswertung, Vortragsplan, Planung, Speichern, Laden,
  Reducer, Treffpunkte, Kandidaten, Helfer. Zweige 91,84 → 93,24 %. Die
  Sabotage von Hand lief als Wegwerf-Skript im Scratchpad, ohne Katalog.
- **Befund A1** (der einzige Fehler im Code): Nach einem zweiten Umbau galt
  eine später nachgeholte Sprachvariante wieder (`umbauMerken`), und ihre
  Titel legten sich über einen anderen Ablauf — nachgestellt etwa
  „Concluding Service Talk" in einer Woche ohne Kreisaufseher. Nur App.
- **happy-dom statt jsdom** für 125 Bildschirm-Proben (5 bleiben bei jsdom:
  echter Verlauf, Klick einer `label`); `tests/dom-umgebung.ts` gleicht an,
  wo die App nachfragt. Wörterbuch und Übersetzer je Sprache einmal gebaut.
  Suite rund 103 → 81 s (zusammen gemessen: 88,6 s für 7588 Tests). Nach dem
  Holen einmal `npm install` (neu: happy-dom).
- **Review:** ein Befund in den Tests (Melder und Konsolen-Spion in
  `afterEach`). Der Speicher von `makeTr` liegt in
  `_shared/i18n/translate.ts`; `send-plan` und `send-reminders` laden die
  Datei, verhalten sich aber gleich.

**Ausgerollt am 31.10.2026:** erst `send-plan` (v37) und `send-reminders`
(v63), damit sie wieder main entsprechen — heruntergeladen und Datei für
Datei gleich HEAD (15 und 16 Dateien); `send-plan` antwortet auf OPTIONS mit
200 und ohne Anmeldung mit 401, `send-reminders` beidem mit 401 (nur mit
`CRON_SECRET`, wie bisher). Dann gepusht.

### T159 · Ein Anmelde-Link gilt ein Jahr 🔧 ✅ umgesetzt und ausgerollt (31. Oktober 2026)

Frage des Betreibers beim Planen der Live-Tests: Wann braucht jemand, der sich
mit dem Zettel angemeldet hat, wieder einen? Die Sitzung liegt im Speicher des
Browsers und läuft nicht ab (live nachgesehen: keine der 12 Sitzungen mit
`not_after`). Hinaus fällt man durch Abmelden, gelöschte Browserdaten, ein
neues Gerät, die installierte App auf dem iPhone (eigener Speicher), ein Jahr
ohne Nutzung (T125) — und in Safari, das den Speicher einer Seite nach sieben
Tagen Safari-Nutzung ohne Besuch löscht (WebKit-Regel, für installierte Apps
nicht; nicht selbst gemessen). Mit dem Zettel meldet man sich dann wieder an,
aber nur 30 Tage lang.

Ein Kennwort zum selbst Wiederanmelden verworfen (31.10.2026): Ohne E-Mail
bräuchte es einen Anmeldenamen dazu, „Kennwort vergessen" ginge doch wieder
über den Admin, und selbst gewählte Kennwörter wären schwächer als der Code.
Der Code auf dem Zettel ist schon eines, ohne Namen. **Entscheid: „Code ein
Jahr gültig".**

- `LINK_TAGE` 30 → 365 (`_shared/anmeldung.ts`). Ein Jahr passt zur
  Aufbewahrung: Ein vergessener Zettel verfällt von selbst.
- Das Ablaufdatum steht jetzt **mit Jahr** da — auf dem Zettel, in E-Mail und
  Nachricht (`linkDatum`) und im Blatt „Link senden" (`tagMonatJahr`). Ohne
  stünde auf einem frischen Zettel der Tag von heute.
- „Ein neuer gilt wieder ein Jahr" in allen 12 Sprachen
  (`linkAbgelaufenHint`), Handbuch für Verkündiger („Heb den Zettel deshalb
  auf"), Kommentar in `schema.sql`, `neuaufbau-fahren.mjs`.
- Tests auf ein Jahr gezogen, die Datumsproben aufs Jahr geschärft, neu: das
  Datum im Blatt „Link senden" (Gegenprobe mit `tagMonat` rot). Suite
  7591/7591, tsc, Lint.

**Ausgerollt:** `anmelden` und `send-invite` (die beiden einzigen, die
`anmeldung.ts`/`anmelde-mail.ts` laden), heruntergeladen und Datei für Datei
gleich HEAD (11 Dateien); `send-invite` ohne Anmeldung 401, `anmelden` OPTIONS
200. Dann gepusht. **Nicht verlängert:** der eine schon ausgestellte Link
(Krumbach, bis 16.11.2026) — das Schreiben in die Datenbank hat der Auto-Modus
abgelehnt. Ein neuer Link gilt ein Jahr.

### T160 · Keine E-Mail-Adressen mehr — Links per Nachricht, Person für Person 🏗 ✅ umgesetzt (31. Oktober 2026)

Betreiber beim Planen der Live-Tests: Die Zettel „am Desktop einmalig für alle
versenden", per WhatsApp (ohne WhatsApp Business) — und „am liebsten würde ich
nämlich auch keine email speichern". Auf die Frage, ob dafür die Adressen
fallen und eine Nachrichtenliste unter „Links senden" kommt: **„Ja, umbauen".**
Mit T159 (ein Jahr Gültigkeit) ersetzt der Zettel die Selbsthilfe „Link
senden" auf der Anmeldeseite.

- **Keine Adresse mehr:** `persons.mail` fällt (Schema: erst
  `personen_mails()`, dann die Spalte), samt Feld in „Person anlegen" und
  „Person bearbeiten", Suche über die Adresse, `personen_mails` beim Laden.
  `persons` liest die Versammlung wieder ganz (`grant select on public.persons`);
  gesperrt war dort nur die Adresse (T154). `personenSchreiben` schreibt wieder
  in einem Upsert (der Umweg vom Mittag, `d7ebf57d`, ist fort).
- **Keine E-Mail mehr:** `send-invite` stellt nur noch aus (kein Resend, kein
  `senden`, kein `mailBereit`); `anmelden` kennt `aktion: 'mail'` nicht mehr
  (400). `_shared/anmelde-mail.ts`, `_shared/anmelde-texte.ts` und
  `scripts/anmelde-texte-erzeugen.mjs` sind gelöscht, `alsGesendet` ebenso;
  `gesendet_at` bleibt als Spalte, aber leer.
- **Anmeldeseite:** kein Adressfeld, kein „Link senden"; „Zettel scannen" ist
  der Hauptweg (am Desktop „Code eintippen"). Der Zettel nennt den Knopf
  „Code eintippen" statt der Überschrift „Ohne E-Mail-Adresse?".
- **„Links senden" (Personen › Ohne Link):** je Person eine Zeile mit
  „Kopieren" (am Handy auch „Teilen") — stellt genau ihren Link aus, kopiert
  ihren Text, danach steht „Kopiert"/„Geteilt" da. „Zettel drucken" nimmt nur,
  wessen Text noch nicht hinaus ist, und vermerkt sie. Die Liste bleibt, wie sie
  beim Öffnen war. Gemeinsamer Baustein mit dem Blatt einer Person:
  `useNachrichtWeitergeben`; der Text kommt aus `link-nachricht.ts`
  (`linkNachrichtTitel`/`linkNachrichtText`, aus E-Mail-Text und Schluss
  zusammengesetzt, Wort für Wort wie vorher).
- **Film „Erste Schritte":** statt der E-Mail eine Chat-Nachricht mit dem Link.
- **Texte in 12 Sprachen:** 22 Schlüssel fort, 3 umbenannt, 11 neu oder neu
  gefasst (`ohnePasswort`, `ohneLinkHint`, `zettelAnleitung`, `erinMailNur`,
  `ersteSchritteLinkTitel`, `linkUngueltig`, `linksNachrichtHint`,
  `markeKopiert`, `markeGeteilt`, `aufZetteln`, `zettelListeHint`).
- **Testdaten:** ohne Adressen; die Bündelwache erkennt die erfundenen Personen
  über die Wochen im selben Modul (`kennzeichen.ts` ohne Domain).
- **Mitgliedsrechte-Probe:** (86), (88), (89) entfallen (Nummern frei), (87)
  bleibt. `nws-export/build-personen-sql.mjs` schreibt weder `tel` noch `mail`.
- Handbücher (Anmelden, Personen, Link senden, Links senden), README; das Bild
  der Anmeldeseite neu, das der Person mit der Zeitleiste vom Mittag.

Bewusst geblieben: `members.email` (bei Link-Konten leer; die Kennwort-Konten
der Testversammlung tragen dort ihre Probe-Adresse) und `gesendet_at`.

**/simplify:** `send-invite` speichert alle Links eines Aufrufs in **einem**
Upsert (`linksAusstellen` in `_shared/anmelde-links.ts`; bis dahin je Person
nacheinander, wegen der Pause zwischen zwei E-Mails), der App-Teil schickt 100
statt 40 je Aufruf; ein veralteter Kommentar in `data.ts` fort.

**/code-review max** (Winkel nacheinander, 9 Befunde, 7 behoben):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | „Zettel drucken" vermerkte alle als „Auf einem Zettel", auch wenn nur ein Teil gedruckt wurde — `drucken` gibt jetzt die Gedruckten zurück |
| 2 | behoben | `send-invite` antwortete auf ein abgelehntes Schreiben mit 200 und leerem `links` — jetzt 500, die App meldet es |
| 3 | behoben | nach „Kopiert" kein zweites Kopieren — die Knöpfe bleiben, ein zweiter Tipp nimmt denselben Text |
| 4 | behoben | das Aufräumskript hatte sieben `updatePerson`-Patches in Tests geleert — wieder mit echten Feldern |
| 5 | Reihenfolge | eine alte App (`senden: true`) gegen die neue Function ersetzte Links still — ausgerollt wird deshalb: Push, Pages abwarten, dann Functions |
| 6 | behoben | Handbuch: „die Nachricht trägt denselben Code wie der Zettel" — jeder neue Link ersetzt den vorigen |
| 7 | behoben | `laeuft` hielt eine Id, gebraucht wird ja/nein |
| 8 | behoben | veraltete Kommentare (`mandanten-nachweis.mjs`, README, eine Probe) |
| 9 | übersprungen | die Testpersonen tragen kein Kennzeichen der Bündelwache mehr — ein natürliches gibt es nicht, Namen sind bewusst keins |

Gegenproben zu 1–3 rot. Suite 7526/7526, tsc, Lint.

**Ausgerollt am 31.10.2026:** erst gepusht (`9dae98de`, Pages live als
`shell-9dae98d`), dann `anmelden` (v14) und `send-invite` (v27) —
heruntergeladen und Datei für Datei gleich HEAD (7 Dateien); `send-invite` ohne
Anmeldung 401, `anmelden` OPTIONS 200, `aktion: 'mail'` 400, ein Code 404.
**Schema eingespielt vom Betreiber (31.10.2026):** Nachgesehen per
`db query` — `persons.mail` und `personen_mails()` gibt es nicht mehr;
`authenticated` liest `persons` ganz, `anon` nicht; `absences.reason` bleibt
gesperrt, `to_date` lesbar. Als Admin (Rolle `authenticated`, in einer
zurückgerollten Sitzung) liest die App 112 Personen, mit den Spalten der App
wie mit `*`, und 177 Abwesenheiten. Das ausgelieferte Bündel nennt weder
`personen_mails` noch `aktion: 'mail'`. Nebenbei: Live hat `persons` noch die
Spalte `dn` (seit T110 aus `schema.sql`, nie entfernt, leer) — nicht
angefasst.

### T161 · Auswertung: ein Jahr, kürzere Tabelle, Frühwarnung, Verlauf der Anwesenheit 🔧 ✅ umgesetzt (31. Oktober 2026)

„schau dir nochmal die auswertungen an – was wird aktuell angezeigt, was ist
sinn, was ist überflüssig, was ist unübersichtlich, was könnte man durch ein
diagramm besser darstellen, gibt es eine trendanalyse die sinn machen". Die
Bewertung lief mit den echten Daten von Krumbach (nur gelesen, nur Zahlen):
1353 Zuteilungen in 52 Wochen, 23 Hinweise, kein knapper Bereich, aber Ton
und Video alle 4,4 Wochen, Mikrofone alle 4,6; bei drei Monaten niemand zu oft
oder zu selten; die Tabelle „Wer bekommt was" 78 Zeilen für einen einzigen
einseitigen Befund. Vorgeschlagen waren acht Punkte; **gewählt: 1, 2, 3 und 5.**

- **(1) Ein Jahr, keine Wahl:** Der Umschalter 12/6/3 Monate ist fort,
  `auswerten` rechnet über `JAHR_WOCHEN` (52). `Auswertung.zeitraum` und
  `Auswertung.jahr` (die zweite Grundlage) sind gestrichen, die Anwesenheit
  zählt die letzten zwölf Monate. Texte: `awZeitraum` fort, `awKeineDaten`
  und `awAnwesenheitKeine` sagen „im letzten Jahr", die Fußnote verliert den
  Satz „Wartezeiten und Engpässe rechnen immer über das ganze Jahr".
- **(2) Die Tabelle zuerst mit Hinweis:** „Wer bekommt was" zeigt zuerst nur,
  wen ein Hinweis nennt (`personenMitHinweis`); „Alle" zeigt jeden. In
  Krumbach 18 statt 78 Zeilen, auf der Entwicklerseite 15 statt 100.
- **(3) Fast knapp:** unter den Engpässen die Frühwarnung — jeder öfter als
  alle sechs Wochen dran, aber nicht knapp (`istFastKnapp`,
  `FAST_KNAPP_UNTER`). Die Kachel nennt die Zahl nur, wenn es welche gibt.
- **(5) Verlauf der Anwesenheit:** statt der Balkenpaare je Art eine Linie,
  vom ersten Monat mit Zahl bis zum jüngsten (`anwesenheitVerlauf`); ein Monat
  ohne Zahl unterbricht sie. Runde Punkte unter der Woche, eckige am
  Wochenende, in ar/fa gespiegelt. Je Monat dazu **Davon per Video** in
  Prozent (`videoAnteil`, nur wenn jemand zugeschaltet war). `monatVor` liegt
  jetzt in `data/anwesenheit.ts`.
- Texte in 12 Sprachen: 6 neu (`awMitHinweis`, `awFastKnapp`,
  `awFastKnappZahl`, `awFastKnappText`, `awAnwesenheitVerlauf`,
  `awAnwesenheitVideo`), 3 geändert, 1 fort.
- Handbuch (Auswertung, Engpässe, Wer bekommt was, Anwesenheit), Bild
  `planer-auswertung` neu.

Nicht gewählt: Kennzahlen ersetzen (4), Stammdaten-Hinweise abtrennen (6),
Ballungen verdichten (7), Fairness im Verlauf (8). Vermerkt: Die Anwesenheit
wird nach einem Jahr gelöscht — ein Vergleich mit dem Vorjahr bräuchte eine
längere Frist.

Gegenproben: Lücke in der Linie überbrückt, Tabelle ohne Filter — beide rot.

**/simplify** (Winkel nacheinander): Die Legende der Anwesenheit steht in der
Karte des Verlaufs (dreimal `mitZahl.length > 0` weniger); ein `useMemo` um
die Personen mit Hinweis war ohne Nutzen. Verworfen: die doppelten RTL-Regeln
der Monatsnamen (nötig wegen der Spezifität), zwei Konstanten fürs Jahr
(Wochen und Monate), `istFastKnapp` als eigenes Prädikat statt einer Stufe.

**/code-review max** (Winkel nacheinander, 5 Befunde, 2 behoben):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | Lag der Höchstwert im ersten Monat auf einer glatten Zahl, ragte sein Punkt in die Zahl der obersten Linie — jetzt 10 % Luft (`LUFT`), aus 120 wird 140 |
| 2 | behoben | Nach „Alle", einer Person und Zurück stand die Tabelle wieder auf „Mit Hinweis" — die Wahl hält jetzt die Seite |
| 3 | verworfen | ein Durchschnitt von 0 legte den Punkt halb in die Monatszeile — kommt praktisch nicht vor |
| 4 | verworfen | „Mehr Personen freigeben" steht in beiden Karten, wenn es knappe und fast knappe gibt — jede Karte sagt, was zu tun ist |
| 5 | verworfen | bei elf Monaten ragt der erste Monatsname ein paar Pixel vor die Fläche — innerhalb der Karte |

Gegenproben zu 1 und 2 rot. Suite 7541/7541, tsc, Lint, Laufzeitprüfung am
Desktop (15 → 100 Zeilen, nach Zurück weiter „Alle") und am Handy in ar.

**Live seit 31.10.2026** mit dem Push von `4c74a57e` (Pages, `sw.js` →
`shell-4c74a57`). Datenbank und Functions unverändert.

### T162 · Weitere Pläne: Personen einplanen, Wochen und Monate auslassen 🔧 ✅ umgesetzt und ausgerollt (31. Oktober 2026)

„'weitere pläne' soll auch möglich sein einzelne personen einzuplanen und nicht
nur gruppen. und man soll auch wochen/monate auslassen können durch löschen —
so wie es auch bei der planung von gruppenbesuchen ist".

- **Person statt Gruppe:** Die Auswahl je Woche (bzw. Monat) zeigt unter den
  Gruppen alle Personen, nach Namen (`<optgroup>`, Werte `g:`/`p:`). Ein
  Eintrag hat eine Gruppe **oder** eine Person (`PlanEintrag.pid`, Spalte
  `plan_eintraege.person_id`, Prüfung `plan_eintraege_wer`). Wird die Person
  gelöscht, bleibt die Woche offen (`on delete set null`, im Reducer
  gespiegelt). Beim Ansehen steht ihr Name da, für sie selbst „Du bist dran"
  (`spannenDerPerson`) neben „Deine Gruppe ist dran"; der Bogen heißt die
  Spalte dann „Wer" und sagt „eine Gruppe oder eine Person".
- **Auslassen durch Löschen:** das ✕ je kommender Zeile, mit zwei Tipps wie
  jedes Löschen. Die Spanne bleibt als Eintrag (`aus`, Spalte
  `plan_eintraege.aus`) und steht beim Planen durchgestrichen als
  „Ausgelassen" da, mit **Wiederherstellen** (räumt den Eintrag, die Woche ist
  wieder offen). Ansehen und Druck zeigen sie nicht (`spannenImPlan`), die
  Vorschau zählt sie nicht mit.
- **Die Reihe** („Beginnen mit", `gruppenVerteilen`) geht an ausgelassenen
  Spannen und an Personen vorbei; „Beginnen mit" zeigt die Gruppe der ersten
  Spanne, durch die sie geht. Ein Wechsel des Takts nimmt Vergangenes samt
  Person und Auslassen ins neue Raster mit; ab jetzt zählt nur die Reihe.
- Eine Aktion für alles: `wpEintragSetzen` mit `belegung` (`{grp}`, `{pid}`,
  `{aus: true}` oder `null`).
- Die Auswahl ist so breit wie das Gewählte (`field-sizing: content`), sonst
  stand sie wegen der langen Namen in jeder Zeile unter der Woche; sie und ihr
  ✕ rücken gemeinsam um (`.wp-vorschau-wahl`).
- Texte in 12 Sprachen: 6 neu (`wpDuBistDran`, `wpWer`, `wpAusgelassen`,
  `wpWiederherstellen`, `druckPlanJeWocheWer`, `druckPlanJeMonatWer`), 2
  geändert (`wpVerteilenHint`, `wpVerteilenHintMonat`).
- Schema: `person_id` und `aus` (auch nachträglich per `add column if not
  exists`), Fremdschlüssel und Prüfung; das Aufräumen von „Familien reihum"
  lässt `person_id` nicht mehr fallen.
- Handbücher (Planer, Verkündiger, Druck). Die Bilder zeigen die Liste und die
  Ansicht mit Demodaten ohne Person oder Lücke — sie ändern sich nicht.

Gegenproben (9, alle rot): Reihe ohne Überspringen, nichts ausgelassen,
„Beginnen mit" ohne Überspringen, gelöschte Person bleibt, Person geht beim
Speichern bzw. „aus" beim Laden verloren, Person ersetzt die Gruppe nicht, „Du
bist dran" fehlt, Druckkopf bleibt „Gruppe". Suite 7565/7565 (vor dem Review), tsc, Lint,
Laufzeitprüfung auf `/demo.html` (375 px de, 320 px ar bei Stufe 1,45: kein
Überlauf; Reihe g1 · Person · ausgelassen · g2 · g3, „Verteilte Wochen: 11").

**/simplify** (Winkel nacheinander): Das ✕ ist der runde Knopf wie bei den
Abwesenheiten (`rund-knopf rund-knopf--feld`) statt eigener Maße; „wer ist
dran" beim Taktwechsel ohne den Umweg über die belegten Einträge (ausgelassene
haben nie eine Gruppe). Verworfen: eine gemeinsame Sortierung der Personen
(zehn Stellen, kein Helfer da), `eintraegeJeSpanne` doppelt je Zeichnen (≤ 60
Einträge).

**/code-review max** (Winkel nacheinander, 11 Befunde, 10 behoben):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | Auswahl und ✕ brachen nicht um: bei 320 px und Stufe 1,45 ragte „Wiederherstellen" 96 px aus der Karte, die Rückfrage 17 px, die Auswahl schrumpfte auf ihren Pfeil — jetzt `flex-wrap`, die Auswahl kürzt neben dem ✕; in allen 12 Sprachen nachgemessen |
| 2 | behoben | Taktwechsel Woche → Monat: Ein vergangener Monat mit lauter ausgelassenen Wochen wurde offen und stand wieder auf dem Bogen — jetzt ausgelassen (`monatAusWochen`) |
| 3 | behoben | Die Ladeattrappe lieferte `person_id`/`aus` auch ohne Abfrage — der Test prüft jetzt die Spaltenliste |
| 4 | behoben | Druck: „Christian Schneider" brach in der 120-px-Spalte „Wer" um, der Aufseher daneben blieb leer — mit Personen 170/170 px |
| 5 | behoben | Je Zeile 100 Personen neu gebaut, mit „Alle anzeigen" über ein Jahr gut 5000 Einträge je Zeichnen — jetzt einmal (`personenWahl`) |
| 6 | behoben | Jedes ✕ hieß nur „Entfernen" — jetzt „{Woche}: Entfernen" (`EntfernenKnopf` mit `label`) |
| 7 | behoben | Kein Test, dass vergangene Wochen kein ✕ und kein „Wiederherstellen" haben |
| 8 | behoben | Kein Test für den inneren Umbruch (Gegenprobe blieb grün) — Probe in `kein-wortbruch.test.ts` |
| 9 | behoben | Handbuch: „übernimmt etwa eine Familie" — gewählt wird eine Person |
| 10 | behoben | Schema-Test verbot `drop column if exists person_id` für jede Tabelle, nicht nur `plan_eintraege` |
| 11 | erledigt | Ohne `field-sizing` (etwa Firefox) ist die Auswahl so breit wie der längste Name und steht in jeder Zeile unter der Woche — bedienbar, nur höher; kein einfacher allgemeiner Ersatz. **6.11.2026:** Firefox 159 kann `field-sizing`, die Auswahl steht neben der Woche (Betreiber in seinem Firefox, dazu headless gemessen). Dabei fiel auf: Die Grenze `calc(100% - 54px)` maß an `.wp-vorschau-wahl`, die nur so breit ist wie Auswahl und ✕ — sie lag genau auf dem Namen, fiel in Firefox um 1/60 px zu schmal aus, und `text-overflow: ellipsis` machte aus „Erik Kühn" „Erik Kü…" (beim Betreiber „Gruppe…"). Jetzt misst sie an der Zeile (`100cqi`, `container-type` an `.wp-vorschau-zeile`). Firefox 159: von 109 Namen kürzte die alte Grenze je Schriftstufe 1 bis 14, die neue keinen; in 16 Läufen (320–1440 px, Stufe 1 und 1,45, de und ar) meldet die neue nie mehr als die alte, schmal kürzen beide dieselben langen Namen neben dem ✕. Chromium: alle Breiten wie vorher (113 Namen bei 1440 px; 320 px bei Stufe 1,45 auf Deutsch mit gespanntem ✕ und auf Arabisch). Werkzeug und Zahlen in `docs/analyse/firefox-werkzeug` |

Gegenproben zu 2–8 rot. Suite 7568/7568, tsc, Lint, Druck nachgemessen (die
Personenzeile 32 px hoch wie die übrigen).

**Schema eingespielt am 31.10.2026 um 21:14**, vor dem Push (nur der neue
Block per `db query -f`, vorher an PGlite zweimal hintereinander gefahren).
Nachgesehen: `person_id` und `aus` (`default false`, `not null`),
`plan_eintraege_person_fk` (`on delete set null (person_id)`) und
`plan_eintraege_wer` da; per anon-REST `select=…,person_id,aus` → `200 []`,
Gegenprobe mit erfundener Spalte → `400 42703`. Functions unverändert.

**Live seit 31.10.2026 21:18** mit dem Push von `85e2898f` (Pages grün,
`sw.js` → `shell-85e2898`).

### T163 · Holen warnt bei Unerwartetem im Arbeitsheft 🔧 ✅ umgesetzt und ausgerollt (31. Oktober 2026)

„was passiert eigentlich, wenn ich ein wochenprogramm importiere und dort etwas
drin ist, was unerwartet ist, weil es einen neuen programmtyp gibt" — Antwort
war: nichts. Der Parser riet still (ein Schülerplatz für einen neuen Punkt; ein
Punkt hinter der Bibellesung bekam ihre Plätze; ein Abschnitt mit fremder
Farbklasse fiel ganz weg), und nur eine völlig fremde Seite brach ab.
`heft-pruefen.mjs` sah das meiste, lief aber nur von Hand.

- **Ein Prüfmodul für beide** (`import-week/befunde.ts`): `heftBefunde` und
  `strukturBefunde` liefern Schlüssel mit Stelle — Zeitraum, Lied ohne Nummer,
  leerer Abschnitt, Nummernsprung (einmal je Sprung), unvollständiger Punkt,
  unbekannter Punkt (neue Form unter „Uns im Dienst verbessern", geprüft an der
  deutschen Fassung; ein vierter Schätze-Punkt), Bibellesung ohne Schriftstelle
  oder Quelle, Studium nicht der längste Punkt, andere Gliederung als Deutsch
  (Zielsprache und jede Variante). `heft-pruefen.mjs` nutzt dasselbe und
  schreibt es mit `befundAufDeutsch` aus; seine Proben stehen jetzt in
  `befunde.test.ts`.
- **Die Function** schickt `befunde` mit der Woche und schreibt sie deutsch ins
  Protokoll (`console.warn`). Ein Client ohne das Feld (alte Function) nimmt `[]`.
- **Das Blatt „Programm holen"** zeigt über der Woche den Kasten
  **„Unerwartetes im Arbeitsheft"**, je Stelle eine Zeile (`heft-befunde.ts`);
  Übernehmen bleibt möglich. Texte in 12 Sprachen: 12 neu (`heftBefundeTitel`,
  `heftBefundeText`, `heftPunkt`, `heftZeitraum`, `heftLied`, `heftLeer`,
  `heftNummern`, `heftUnvollstaendig`, `heftUnbekannt`, `heftBibellesung`,
  `heftStudium`, `heftGliederung`). Handbuch Planer, Abschnitt 8.
- **Die Bibellesung** ist jetzt der Schätze-Punkt mit Schriftstelle und Quelle
  (sonst wie bisher der letzte) — ein Punkt dahinter nimmt ihr nicht mehr die
  Plätze.
- **Gemessen an 320 echten Wochenseiten** (68 deutsche Wochen 11/2025–2/2027,
  die laufenden in 14 Sprachen): Der neue Parser liefert auf 319 dasselbe wie
  der alte; die eine Abweichung ist ein Fehler, den die Prüfungen fanden und
  der behoben ist — die chinesische Woche ab 4.1.2027 setzt das Schlusslied
  ohne Link, die Zeile hieß nur „结语". Ebenso gefunden: Der Rahmen „Gespräch
  mit einem Bibelschüler" fehlte in `SETTING_RE` (Woche ab 14.9.2026, Plätze
  stimmten über den Titel). Danach meldet keine der 320 Seiten etwas.

Gegenproben (22, alle rot): 15 an Parser, Prüfungen und Function, 7 am Client
(Kasten fehlt oder steht unter der Woche, Befunde verworfen, falscher Satz,
Abschnitt unübersetzt, Titel fehlt). Suite 7598/7598, tsc, Lint, Laufzeit auf
`/demo.html` mit dem echten Blatt (de dunkel; ar hell, 320 px, Stufe 1,45: kein
Überlauf), `heft-pruefen.mjs en` gegen jw.org: 18 Wochen, keine Auffälligkeiten.

**/simplify** (Winkel nacheinander): `heftBefunde` in eine Funktion je Prüfung
zerlegt (Lieder, Punkte, Schätze, Dienst, Studium); `formVon` aus `parse.ts`
statt einer Abschrift; `Geholt` ist der Erfolgsfall von `ImportResult` statt
eines eigenen Typs, das Blatt bekommt ihn ganz. Verworfen: nichts.

**/code-review max** (Winkel nacheinander, dazu eine Woche in 57 weiteren
Sprachen gemessen; 11 Befunde, 10 behoben):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | Birmanisch: Die Punktnummer „၃။" kannte `NUMMER` nicht — alle Nummern fehlten, und der Kasten käme jede Woche mit neun Zeilen. Dazu `။` als Satzende: Die Schülerteile hatten keinen Rahmen, „ဆွေးနွေးပါ။" stand samt Zeichen im Meta. Danach 57 Sprachen ohne Befund |
| 2 | behoben | Eine unbekannte Befund-Art (neue Function, altes Bündel) ließ das Blatt abstürzen — jetzt keine Zeile dafür, der Compiler verlangt weiter jede bekannte Art |
| 3 | behoben | Ein farbloser Hinweis mit Zahl in Klammern **nach** der Schlusszeile überschrieb sie samt Absatz darunter (Rückschritt gegenüber HEAD, per Probe) — ein Absatz ohne Link gilt nur noch als Schlusslied, solange es keine Schlusszeile gibt |
| 4 | behoben (1.11.) | Die Befunde leben nur im Blatt: Nach dem Übernehmen markiert nichts im Plan die geratenen Punkte — siehe Nachtrag unten |
| 5 | behoben | `wochen-importieren.mjs` warf die Befunde weg — jetzt „Unerwartetes im Arbeitsheft" je Woche, ohne Abbruch |
| 6 | behoben | Kastentitel in `--problem` auf `--problem-flaeche`: hell 4,43:1, unter AA — jetzt in Textfarbe; Fläche und Rand tragen den Alarm |
| 7 | behoben | Eine unlesbare Nummer hieß „davor fehlt womöglich ein Programmpunkt" — jetzt `unvollstaendig` mit `nummer`, Text „Nummer, Titel, Minuten oder Plätze fehlen." in 12 Sprachen |
| 8 | behoben | Befunde trugen die Überschrift der Versammlungssprache; zeigt das Blatt eine Sprachvariante, passte sie nicht zur Liste darunter — jetzt die Art (`kind`), die Überschrift kommt aus der gezeigten Woche (fehlt sie, steht die Zeile ohne Stelle, nie der Schlüssel) |
| 9 | behoben | Der Kasten erscheint nach dem Abruf — jetzt `role="alert"` |
| 10 | behoben | pl: „w programie" neben „periodyk „Życie i służba"" — jetzt dasselbe Wort |
| 11 | behoben | `ZIFFER` doppelt — `befunde.ts` nimmt die aus `parse.ts` |

Verworfen: Spion auf `console.warn` ohne Wiederherstellung (die Datei läuft für
sich), Varianten gegen Deutsch statt gegen die Primärsprache geprüft (der Kasten
warnt dann schon für die Primärsprache), ein zweiter Punkt mit Schriftstelle
hinter der Bibellesung (wird als unbekannter Punkt gemeldet).

Gegenproben zu 1–3, 5 und 7–9 rot (10). 320 Seiten wie vorher (319 gleich, die
chinesische Schlusszeile), 57 Sprachen ohne Befund. Suite 7606/7606, tsc, Lint,
Laufzeit auf `/demo.html` (hell: Titel dunkel, `role="alert"`, unbekannte Art
ohne Absturz).

**Ausgerollt am 31.10.2026 um 22:42**, vor dem Push: `import-week` v55
(`verify_jwt` wie `config.toml`). Rauchtest: OPTIONS → `200 ok` vom Handler,
POST mit dem öffentlichen Schlüssel → `401 unauthorized` aus dem Handler; die
17 deployten Dateien per `functions download` gleich dem Commit. Die übrigen
Functions sind unverändert (kein `_shared/` geändert).

**Live seit 31.10.2026 22:45** mit dem Push von `e0681b1c` (Pages grün,
`sw.js` → `shell-e0681b1`).

**Nachtrag 1.11.2026 — Review-Befund Nr. 4 („mach punkt 4"):** Die Befunde
kommen mit der Woche in die Datenbank, und der Plan zeigt sie, bis ein Planer
sie geprüft hat.

- **Kennung am Befund**: Betrifft ein Befund einen Punkt (`nummern`,
  `unvollstaendig`, `unbekannt`, `bibellesung`, `studium`), trägt er dessen
  `iid` — die der Woche, die hinausgeht, auch bei einer fremden Sprache. Nummer
  und Titel halten nicht: Verschiebt der Planer einen Punkt, bleiben die
  Nummern an ihrer Stelle (`swapKeepNums`), „Punkt 5" wäre danach ein anderer.
- **`Week.befunde`**: „Übernehmen" (beide Knöpfe) hängt sie an die Woche, nur
  wenn es welche gibt. Eine später nachgeholte Programmsprache bringt ihre
  Gliederung mit (`mergeWeekAlt` mit `befunde`) — nur die der neuen Sprachen,
  die übrigen Befunde der neu geparsten Woche tragen fremde Kennungen.
  `wochen-importieren.mjs` schreibt sie ebenso mit der Woche (statt sie nur
  auszugeben; `hinweise` entfällt).
- **Im Plan**: Der Kasten „Unerwartetes im Arbeitsheft" (jetzt
  `HeftBefunde.tsx`, im Blatt und im Plan derselbe) steht über der
  Zusammenkunft unter der Woche, ohne `role="alert"`; jeder betroffene Punkt
  trägt die Marke **Beim Holen geraten**. Die Zeilen nehmen Nummer und Titel aus
  der gezeigten Woche (`stellenIn`), sonst, was der Import sah. **Geprüft**
  (`heftBefundeGeprueft`, offline gesperrt) nimmt die Befunde von der Woche.
- Texte in 12 Sprachen: 4 neu (`heftBefundePlanText`, `heftBefundeMarkiert`,
  `heftGeprueft`, `heftGeraten`). Handbuch Planer, Abschnitt 8; README.

Gegenproben (27, alle rot): Kennung falsch oder leer (vier Arten),
Übernehmen ohne oder mit leerer Liste, Nachholen mit allen Befunden oder mit
der Versammlungssprache, `mergeWeekAlt` vergisst oder ersetzt,
`heftBefundeGeprueft` entfernt nichts, baut jede Woche neu, schreibt doppelt,
gilt offline als Ansehen; Kasten fehlt, steht am Wochenende, als Alarm im Plan,
ohne Alarm im Blatt; „Geprüft" ohne Wirkung; Marke fehlt oder an jedem Punkt;
Zeile mit Nummer oder Titel des Imports, unübersetzt; `geratenePunkte` zu
weit; Skript ohne oder mit leerer Liste. Laufzeit auf `/demo.html` (Befunde
über den echten Reducer, „Geprüft" per Mausklick): 375 px hell, 320 px ar
dunkel Stufe 1,45 ohne Überlauf, Kontrast Titel und Marke 11,7:1, Text 4,8:1.

**/simplify** (Winkel nacheinander): Punktsuche in `stellenIn` als ein
`find` statt zweier Schleifen; Namen in `befundZeile` (`imImport`, `jetzt`)
statt eines zweiten `b`; der Kasten liest die Sprache über `useAppSelector`
statt den ganzen Zustand. Verworfen: das Anhängen der Befunde in die Function
zu verlegen (`week.befunde` statt eines eigenen Felds) — der Abruf der
Varianten braucht seinen eigenen Filter ohnehin, und die laufende App liest
`befunde` neben der Woche.

**/code-review max** (Winkel nacheinander; 6 Befunde, 6 behoben):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | ru „Это приложение угадало при загрузке" las sich als „Diese App hat beim Laden geraten", uk ähnlich schief — jetzt „Die App hat das geraten" |
| 2 | behoben | Der Plan-Text versprach Marken auch ohne markierten Punkt (nachgeholte Sprache, nur Gliederung; Lied ohne Nummer; gelöschter Punkt) — jetzt eigener Satz `heftBefundeMarkiert`, nur wenn unten wirklich einer markiert ist |
| 3 | behoben | Der Punkt nach einem Nummernsprung trug „Beim Holen geraten", obwohl an ihm nichts geraten ist — Nummernsprünge stehen nur im Kasten |
| 4 | behoben | Im Plan folgte der Kastentitel als `h3` auf den Seitentitel (`h1`) — jetzt `ebene` wie in `ZusammenkunftAnsicht`: im Plan `h2`, im Blatt `h3` |
| 5 | behoben | „Geprüft" setzte `min-height: 44px` über die 48 px von `.knopf-leise` |
| 6 | behoben | Gefunden bei der Laufzeitprobe: Im Plan lud niemand die Sprachnamen (`useLangNames`) — die Gliederungs-Zeile hieß in jeder Oberfläche „Englisch". Jetzt lädt der Kasten sie selbst |

Verworfen: Kasten auch bei ausgefallener Zusammenkunft unter der Woche (die
Punkte stehen dort weiter und lassen sich bearbeiten; fällt der Ausfall weg,
gilt der Hinweis wieder), „Geprüft" ohne zweiten Tipp (die Vorgabe gilt
Löschen und Entfernen; hier wird ein Hinweis quittiert, keine Eingabe
gelöscht).

Gegenproben jetzt 34, alle rot (dazu: Marken-Satz immer oder nie, gelöschter
Punkt zählt als markiert, Nummernsprung mit Marke, Titelebene im Plan und im
Blatt vertauscht, Sprachnamen nicht geladen). Suite 7627/7627, tsc, Lint;
Laufzeit: `h2`, Satz und Marken je nach Befund, Knopf 48 px, „الإنكليزية" im
arabischen Plan.

**Ausgerollt am 1.11.2026 um 07:41**, vor dem Push: `import-week` v56
(`verify_jwt` wie `config.toml`). Rauchtest: OPTIONS → `200 ok`, POST mit dem
öffentlichen Schlüssel → `401 unauthorized` aus dem Handler; die 17 deployten
Dateien per `functions download` gleich der Arbeitskopie. **Live seit
1.11.2026 07:45** mit dem Push von `9f4c4e5f` (Pages grün, `sw.js` →
`shell-9f4c4e5`).

## Aufgenommen am 1. November 2026 (T164)

### T164 · Das Handbuch aus der App öffnen 🔧 ✅ umgesetzt und live (1. November 2026)

„kann man die doku von der app aus öffnen?" — Antwort war: nein. Die
Handbücher lagen nur im Repo, und die einzige Hilfe in der App war der Film
„Erste Schritte". Entschieden hat der Betreiber (alle vier Empfehlungen):
Verweise auf die GitHub-Ansicht, je Rolle, in jeder Sprache mit Hinweis, im
Profil.

- **Karte „Handbuch"** im Profil über „Erste Schritte" (`HandbuchKarte.tsx`):
  „Für Verkündiger" für alle, „Für Planer" für alle, die planen dürfen
  (`rechte.zuteilen` — Planer und Admin; Gruppenaufseher stehen im Handbuch
  für Verkündiger, Abschnitt 10). Die Verweise öffnen sich außerhalb der App
  (`_blank`, `noopener noreferrer`, `hreflang="de"`), in der Optik der
  Verwaltungszeilen.
- **Nur Deutsch**: Außerhalb des Deutschen sagt es der Titel selbst, je
  Sprache als ganzer Satzteil — „User guide (in German)", „Guide d’utilisation
  (en allemand)", „دليل الاستخدام (بالألمانية)".
- **Adressen an einer Stelle** (`src/profil/handbuch.ts`);
  `tests/handbuch-verweise.test.ts` prüft, dass die Dateien dort liegen und
  jede Rolle auf das Handbuch zeigt, das `docs/user-guide/README.md` ihr
  zuordnet.
- Texte in 12 Sprachen: 3 neu (`handbuch` samt Hinweis, `handbuchVerkuendiger`,
  `handbuchPlaner`, die Rollenwörter wie `rolleVerk`/`rollePlaner`). Handbuch
  für Verkündiger, Abschnitt 7, und Planer-Vorspann; das Profilbild höher
  aufgenommen (1200), es schnitt die Knöpfe schon vorher ab.

**/simplify** (Winkel nacheinander): die Handbuch-Schlüssel hinter den Block
„Erste Schritte" statt mitten hinein; `color`/`text-decoration` an
`.profil-verweis` statt einer eigenen Regel `a.profil-verweis`; die
Rollen-Probe in `handbuch-verweise.test.ts` mit einer Tabelle statt eines
zusammengesetzten Satzes.

**/code-review max** (Winkel nacheinander, dazu alle 12 Sprachen bei 320 px
und Stufe 1,45 gemessen; 4 Befunde, 4 behoben — Nr. 4 kam bei den
Gegenproben heraus):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | Der Hinweis setzte den Sprachnamen der App in Klammern — eine Listenform: „Guide d’utilisation (Allemand)", „Manuale (Tedesco)", „Manual (Germană)"; vor dem Nachladen kurz „(Deutsch)". Jetzt trägt jede Sprache ihren Titel samt Hinweis selbst („(en allemand)", „(in tedesco)", „(în germană)") |
| 2 | behoben | Die Zeichenzeile unter „Fortschritt" und „161 der 162" standen auf dem Stand von T162 — T163 und T164 fehlten. Jetzt 165 Zeichen für 164 Aufgaben, „163 der 164" |
| 3 | behoben | Die Karte war als einzige im Profil eine benannte Landmarke (`useId`, `aria-labelledby`) — jetzt wie die übrigen |
| 4 | behoben | In den Proben liefert `dict(code)` für die zehn nachgeladenen Sprachen den englischen Rückfall: Die Probe „Hinweis in jeder Sprache" prüfte nur Englisch (die Gegenprobe am arabischen Titel blieb grün), ebenso seit T163 „jede Art hat einen eigenen Satz — in jeder Sprache" in `heft-befunde.test.ts`. Beide laden jetzt alle Wörterbücher (`loadOverlay`); ein doppelter französischer Satz wird nun rot |

Verworfen: Hinweis „öffnet in neuem Fenster" (Empfehlung, kein Mangel; der
Pfeil steht wie bei den Verwaltungszeilen), Verweis offline gesperrt (der
Browser sagt es selbst, die App bleibt, wo sie war).

Gegenproben (13, alle rot, auf grünem Grundstand): Karte fehlt, unter „Erste
Schritte", Planer-Handbuch für alle oder nur für Admins, öffnet in der App,
ohne `rel`, englischer oder arabischer Titel ohne Hinweis, Hinweis auch im
Deutschen, Karte wieder als Landmarke, Verweise vertauscht, Pfad falsch,
Adresse ohne Repo; dazu ein doppelter französischer Befund-Satz (T163).
Suite 7636/7636, tsc, Lint. Laufzeit auf
`/demo.html`: de hell (Admin, beide Verweise), alle 12 Sprachen bei 320 px
und Stufe 1,45 ohne Überlauf (fr, ru, uk umbrechen auf zwei Zeilen), ar dunkel
als Verkündiger (ein Verweis, Pfeil gespiegelt).

**Live seit 1.11.2026 09:32** mit dem Push von `ae01f2a0` (Pages grün,
`sw.js` → `shell-ae01f2a`). Keine Function betroffen.

## Aufgenommen am 6. November 2026 (T165)

### T165 · Reste ohne Auftrag: der Paar-Konflikt je Platz, Proben, die ihre Sabotagen fangen 🔧 ✅ umgesetzt (6. November 2026)

„löse: Bekannte Reste, die niemand beauftragt hat" — drei Punkte aus der
Übersicht vom 6. November. Dazu die Mitgliedsrechte-Probe, die am selben Tag in
(9) kein Urteil fand.

- **Der Paar-Konflikt hängt am Platz** (`Conflict.platz` statt
  `Conflict.bereich`). Wer an einem Abend in zwei Schülerteilen Partner ist und
  nur zu einem der beiden Gesprächsführer nicht passt, stand an beiden Plätzen
  rot: Der Konflikt hing am Bereich `schulungPartner`. Jetzt trägt er den
  `task_key` des Platzes (`platzKey`), und Plan, Zuteilen-Blatt und der Balken
  der Planungs-Karte fragen mit dem Schlüssel ihres Platzes
  (`konflikte.von(slot, platz)`, `besetzung(…, imKonflikt(slot, platz))`).
  Probe in `konflikte.test.tsx`; mit dem alten Filter über den Bereich wird
  genau sie rot.
- **Die Zurück-Buchführung** (`useBackDismiss`): Fünf Sabotagen blieben am
  31. Oktober in der ganzen Suite grün. Jetzt fängt sie
  `zurueck-buchfuehrung.test.tsx`, jede rot: Aufräumen, während der eigene
  Rückschritt unterwegs ist (zwei `back()` zugleich träfen dasselbe Ziel);
  Aufräumen sofort statt in der Mikroaufgabe (Bildschirm und Unteransicht gehen
  dann in zwei Schritten statt in einem `go(-2)`); `austragen` ohne die
  vorgemerkten Einträge (ein `pushState` ohne Geste für ein Blatt, das schon zu
  ist); nach dem eigenen `popstate` nicht weiter aufräumen (ein Eintrag bleibt
  liegen); `oberste` ohne „schon getroffen" (zwei Drücke schließen zweimal
  dasselbe Blatt).
- **Die Tablet-Weiche im Programm**: `useMedia(TABLET_BREITE)` auf `true` blieb
  grün — es gab nur Proben ab dem Tablet. Neu „Am Handy" in
  `ProgrammScreen.test.tsx`: „Drucken" als Zeichen neben dem Termin, im
  Programm wie über den Treffpunkten.
- **Der Vergleich in `wochen-angleichen.mjs`**: Ein Vergleich, der die
  Reihenfolge der Schlüssel zählt, blieb grün — was die App nicht ändert, gibt
  sie als dasselbe Objekt zurück. Die Probe hält den Vergleich des Skripts jetzt
  direkt an eine Woche samt Treffpunkten in der Ordnung von `jsonb`.
- **Mitgliedsrechte-Probe (9)**: `take` wies mit `past` ab, bevor es nach dem
  Gesuch fragte — die Wochen der Testversammlung (angelegt am 12. Oktober)
  waren vorbei. (9) legt sich jetzt eine eigene Woche im Jahr 2099 an
  (`uebernahmeAnlage`, 25 Wochen nach `tag0`, an keinem Montag, den die Probe
  sonst belegt) und räumt sie danach weg, auch nach einem Fehler. Proben in
  `mitgliedsrechte-probe.test.ts` (an der Regel der Function selbst,
  `uebernahmeHindernis`) und in `schema-probe.test.ts` (die Woche ist am Ende
  fort); Gegenproben — die Woche auf einem Montag des Tauschens, der Schlüssel
  am Wochenende, die Woche bleibt liegen — alle rot. Zweiter Lauf gegen die
  Testversammlung: 0 von 47 verbotenen Versuchen durch, alle 41 Gegenproben
  durch, nichts ungemessen.

**/simplify** (Winkel nacheinander): Die Helfer der Zurück-Proben
(`beiRueckschritt`, `ausklingen`) standen in fünf Dateien — jetzt einmal in
`tests/verlauf.ts`; die leere Zusammenkunft der Probe dreimal — jetzt
`probeWoche`; „heute" in der Probe zu (9) wie in `substitute` (`heuteUtc`);
`fremdeSlots` trägt die Person bei beiden Arten; drei Kommentare sagten
Geschichte statt Geltendes. Verworfen: `platzKey({ art: 'programm', … })`
gegen `punktKey(…)` — gleichwertig, der zentrale Weg bleibt.

**/code-review max** (Winkel nacheinander; 3 Befunde, 3 behoben):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | „Zusagen der Woche" fragte den Konflikt ohne Platz — ein unpassender Partner stand dort nicht mehr unter „Zu klären" (`ZusagenAnsicht`, `zusagenDerWoche`). Jetzt mit dem Schlüssel aus `eachAssignedSlot`; Proben in `zusagen.test.ts` und `zusagen-ansicht.test.tsx` |
| 2 | behoben | Der Platz war beim Fragen nach dem Konflikt freiwillig — wer ihn vergaß, verlor platzgebundene Konflikte still (so entstand Nr. 1). Jetzt Pflicht (`KonfliktVon`); der Compiler fand vier Aufrufer, auch Hilfsdienst und Ratgeber |
| 3 | behoben | (9) löschte die Woche auch, wenn ihre Anlage scheiterte — stand dort eine fremde, wäre sie fort. Probe in `schema-probe.test.ts` |

Gegenproben rot: `zusagenDerWoche` ohne Schlüssel, `ZusagenAnsicht` ohne
Schlüssel, (9) löscht nach gescheiterter Anlage. Grün bleibt ein falscher
Schlüssel am Hilfsdienst: Heute trifft kein Konflikt nur einen
Hilfsdienst-Platz — gleichwertig. Laufzeit auf `/demo.html`: im Plan nur der
Platz bei Lena Hoffmann rot, in „Zusagen der Woche" derselbe unter „Zu klären",
der zweite unter „Warten auf Zusage"; Hilfsdienst-Konflikte weiter rot.

Suite 7955/7955, tsc, Lint (nur die bekannte Warnung in `Spur.tsx`).

## Aufgenommen am 6. November 2026 (T166)

### T166 · Anmeldung im Profil: Einmal-Code fürs nächste Gerät, Zugang erneuern 🔧 ✅ umgesetzt und ausgerollt (6. November 2026)

„im eigenen profil sollte es die möglichkeit geben sich den eigenen code
anzuzeigen und einen neuen zu generieren — oder spricht aus sicherheitsgründen
etwas dagegen?" Den bisherigen Code anzuzeigen geht nicht: Gespeichert ist nur
seine Prüfsumme, und ihn lesbar zu speichern hieße, wer die Tabelle liest,
meldet sich als jede Person an. Am 15. Oktober war „Code im Profil für ein
weiteres Gerät" schon einmal verworfen — damals trug jede Anmelde-Mail einen
neuen Code; seit T160 gibt es keine Mails mehr. Entschieden hat der Betreiber
(„Einmal-Code + Erneuern"):

- **Einmal-Code** (Karte „Anmeldung" im Profil, `AnmeldungKarte`): „Code
  anzeigen" holt über `anmelden` (`aktion: 'einmalcode'`) einen Code, der 15
  Minuten gilt (`EINMAL_MINUTEN`) und genau ein Gerät anmeldet — zum Eintippen
  und als QR-Code (`#code=`, dieselbe Form wie der Zettel). Eingetippt wird er
  auf der Anmeldeseite wie der Code vom Zettel; vorher zeigt sie, wem er
  gehört. Läuft er ab, verschwindet er. Der Zettel bleibt gültig.
- **Zugang erneuern** (zwei Tipps): sperrt Link, Zettel und einen offenen
  Einmal-Code und meldet alle übrigen Geräte ab (`logout?scope=others` mit der
  eigenen Sitzung); dieses bleibt angemeldet. Erst sperren, dann abmelden —
  andersherum könnte sich dazwischen noch ein Gerät mit dem alten Code
  anmelden. Ein schon ausgestelltes Zugangstoken läuft bis zu einer Stunde
  weiter. Einen neuen Zettel braucht es danach nicht; ein weiteres Gerät kommt
  mit dem Einmal-Code dazu.
- **Sicherheit:** Die Person kommt allein aus der Sitzung (`eigenePerson`),
  nie aus der Anfrage; ein Konto ohne Person bekommt 403. Der Code steht nur
  als SHA-256 in der neuen Tabelle `anmelde_einmalcodes` (eine Zeile je Person,
  ein neuer ersetzt den alten), an der kein Client ein Recht hat. Eingelöst wird
  durch Löschen mit Fristfilter — zwei Geräte mit demselben Code kommen nicht
  beide hinein, und einer, der zwischen Lesen und Einlösen abläuft, meldet
  niemanden an. Ein neuer Code ist nie einer, den schon ein Zettel trägt
  (`freierCode`). Jede Anmeldung damit meldet „Neue Anmeldung" wie jedes
  weitere Gerät; die Bremse gegen Raten gilt wie beim Zettel.
- **Mit dabei:** `codeAbgelaufen` nennt jetzt beide Wege (Profil eines
  angemeldeten Geräts, sonst die Ältesten); der QR-Baustein des Zettels
  (`lib/qr-bild.ts`, `bausteine/QrSvg.tsx`) dient beiden. Aufräumen nimmt
  abgelaufene Einmal-Codes am Montag mit; Zurücksetzen, Mandantennachweis
  (`keinZugriff`) und Aufbewahrungsprobe kennen die Tabelle. Texte in 12
  Sprachen, Matrix gegengelesen; Handbuch für Verkündiger (Abschnitte 1 und 7)
  und für Planer (Konto), Profilbild neu.

Proben: `_test/anmelden.test.ts` (19 neue Fälle) mit zehn Gegenproben, alle
rot; `AnmeldungKarte.test.tsx`, `lib/zugang.test.ts`. Laufzeit auf
`/demo.html`: Profil bei 920 px hell und bei 320 px, Stufe 1,45, Arabisch,
dunkel — kein Überlauf, QR-Code schwarz auf Weiß, Code von links nach rechts;
Zugang erneuern mit zwei echten Tipps.

**/simplify** (Winkel nacheinander): `zugang.ts` ruft die Function über
`anmeldenRufen` aus `anmelden.ts` statt einer eigenen Abschrift samt
Fehlerauswertung; die Karte lädt Code und QR-Baustein gleichzeitig und gibt den
Knopf auch nach einem Wurf wieder frei (`waehrenddessen`); Ticketnummern aus den
neuen Kommentaren; drei Kommentare sprachen noch von E-Mails. Verworfen: der
Schalter `linkVermerken` (klar genug), beide Suchen in `mitCode` gleichzeitig
(der Code vom Zettel ist der häufige Weg und fände dann eine Abfrage zu viel).

**/code-review max** (Winkel nacheinander; 5 Befunde, 5 behoben):

| Nr. | Status | Befund |
| --- | --- | --- |
| 1 | behoben | Entfernte der Admin ein Konto, gingen Mitgliedschaft und Link, ein offener Einmal-Code aber nicht — eingelöst legte er binnen 15 Minuten ein neues Konto mit den vorgemerkten Rechten an. Jetzt löscht ihn der Trigger `konto_mit_mitgliedschaft_loeschen` mit |
| 2 | behoben | Scheiterte das Einlösen an der Datenbank, hieß es „abgelaufen" (410) statt 500 — der Code galt aber weiter |
| 3 | behoben | Wann der Code im Profil verschwindet, hing an der Uhr des Geräts: Ging sie vor, verschwand er sofort. Jetzt `sichtbarMs` — höchstens `EINMAL_MINUTEN`, bei unsinniger Rechnung die volle Dauer |
| 4 | behoben | Das Manifest der Handbuchbilder nannte für das Profil noch die alte Höhe |
| 5 | behoben | Hier stand eine falsche Zahl neuer Fälle |

Gegenproben zu 1–3 rot; zum neuen Wurf-Fall der Karte ebenso. Suite
7993/7993, tsc, Lint, Build; die Karte nach dem Umbau noch einmal auf
`/demo.html` angeklickt.

**Ausgerollt am 6. November 2026:** das Delta aus `schema.sql` (Tabelle
`anmelde_einmalcodes`, der Trigger `konto_mit_mitgliedschaft_loeschen`, die
Aufräumfunktion) in einer Transaktion; danach gelesen: Tabelle da, RLS an,
keine Richtlinie, kein Recht für `anon`/`authenticated`, beide Funktionen mit
dem neuen Rumpf, die Aufräumregel zählt im Trockenlauf ohne Fehler. Dann die
Function `anmelden` (v17; per `functions download` alle 9 Dateien gleich dem
Arbeitsstand) — ohne Sitzung antworten `einmalcode` und `erneuern` 401, eine
unbekannte Aktion 400, ein unvollständiger Code 404. Mit Sitzung (Einmal-Code
holen und einlösen, `logout?scope=others`) braucht es ein angemeldetes Gerät —
am 7. November vom Betreiber abgehakt: „t166 ist erledigt".

**Live seit 6.11.2026 16:36** mit `76f6f273` (`sw.js` → `shell-76f6f27`). Der
Pages-Lauf zum Push hing zehn Minuten in „updating_pages" (Zeitüberschreitung
der Action), der erneut gestartete Job brach sofort ab („Deployment
cancelled" — dieselbe Kennung wie der abgebrochene); ein frisch angestoßener
Lauf (`gh workflow run deploy.yml --ref main`) ging durch.

## Aufgenommen am 7. November 2026 (T167)

### T167 · Laufzeit-Messung im Repo und in der CI 🔧 ✅ umgesetzt (7. November 2026)

Der Verify-Lauf vom 7. November über die ganze App lief mit Skripten aus dem
Scratchpad der Sitzung: jeder Zustand der Entwicklerseite in Chrome ohne
Fenster, gemessen auf Überbreite, Konsole und Fehlerkästen. Er fand zwei
Befunde, die 7994 grüne Tests nicht sahen (behoben in `ad7729d5`), und die
Bewertung der App am selben Tag nannte die fehlende Laufzeitprüfung als Lücke.
Jetzt liegt die Messung im Repo und läuft nach jedem Push:

- **`npm run laufzeit`** (`scripts/laufzeit-messung.mjs`) startet den
  Dev-Server selbst — ohne HMR und Dateiwächter, gemessen wird der Stand beim
  Start — und Chrome ohne Fenster über das DevTools-Protokoll
  (`scripts/chrome.mjs`, ohne neue Abhängigkeit). Je Lauf: Fenster setzen,
  laden, warten bis Sprache, Schriftstufe und App stehen und das Netz ruht,
  messen. Befunde: Abbruch, nicht bereit, Ausnahme, Fehlergrenze, kaum Text,
  Konsole, Log des Browsers, Seite breiter als das Fenster, Element über den
  Rand, von `body`/`#root` abgeschnitten, waagerechter Rollbereich,
  `undefined`/`NaN`/`{platzhalter}` im Text (`scripts/laufzeit-befunde.mjs`).
- **Sätze** (`scripts/laufzeit-auftraege.mjs`): 43 Zustände über alle
  Bildschirme, Reiter, Bereiche und drei Rollen. `kern` misst jeden bei 320 px
  mit Stufe 1,45 dunkel, bei 1440 px und auf Arabisch (129 Läufe, lokal 62 s);
  `voll` dazu alle Breiten, Stufe 1,45 bei 768 und 1440 px und die übrigen
  zehn Sprachen (533 Läufe, 205 s).
- **Gegenprobe vor jedem Satz:** eine Störung je Befundart. Übersieht die
  Messung eine, endet sie mit Exitcode 2 statt grün. Mit Befund 1.
- **Wie im Gerät:** jeder Tab in eigenem Browser-Kontext, der Speicher der
  Seite vor jedem Dokument geleert, Zeitzone Europe/Berlin, weniger Bewegung.
  Ab 768 px nimmt der Rollbalken Platz wie am Schreibtisch (die Messung von
  Hand blendete ihn aus), darunter Handy mit Pixeldichte 2 und Touch.
- **CI:** `.github/workflows/laufzeit.yml` fährt den Kernsatz nach jedem Push
  auf die App, neben dem Deploy statt davor — ein Befund leuchtet rot, hält
  aber keinen dringenden Fix auf. Den vollen Satz startet „Run workflow".
- `make-icons.mjs` findet Chrome über denselben Baustein.

Proben: `laufzeit-auftraege.test.ts` prüft gegen die App selbst, dass jeder
Bildschirm, Reiter, Bereich, jede Rolle und Sprache vorkommt und jeder
Schalter von `parseDebugHash` verstanden wird; `laufzeit-befunde.test.ts`
führt Messung, Bereitschaft und Störung aus ihrem Quelltext in happy-dom aus
und prüft die Befundregeln; `chrome.test.ts` die Fundorte je System und die
Startschalter. Gegenproben: ein vertippter Bereich, eine Konstante von außen
in der Messung und eine übergangene Variable `CHROME` machten sechs Proben rot.
Gegen die App: Ohne den Fix aus `ad7729d5` meldet der Lauf die 17 px wieder
(Exitcode 1).

Nicht gemessen: was über den Rand einer Karte ragt, aber im Fenster bleibt,
und was erst ein Tipp öffnet (Blätter, Dialoge).

## Aufgenommen am 7. November 2026 — Empfehlungen aus der Bewertung (T168–T173)

Am 7. November hat Claude Codequalität und Reife der App bewertet. Der Code
ist weit (strenge Typen, 8075 Tests, 99 % Zeilenabdeckung, Laufzeit-Messung
seit T167); die Lücken vor dem Echtbetrieb liegen im Betrieb. Betreiber: „setze
auch die anderen Empfehlungen um" — hier als Aufgaben, zum Bearbeiten in
eigenen Sitzungen.

**Reihenfolge:** T168 zuerst — ohne Sicherung kann jeder Fehler Daten kosten;
umgesetzt am 7. November, offen bleibt davon nur die Probe gegen ein echtes
Projekt.
T169 vor dem Neuaufbau zum Echtbetrieb, am 7. November ebenfalls umgesetzt;
T170 baut darauf auf und liefert das
Staging-Projekt, in das T168 zur Probe zurückspielt. T171 und T172 hängen an
nichts, berühren aber beide `src/app/` — nicht gleichzeitig im selben Checkout.
T173 baut auf der Laufzeit-Messung (T167) auf; ihre Fixes treffen CSS und
Markup — nicht gleichzeitig mit T172.

**Für alle sechs gilt:** Das Repo ist öffentlich — keine echten Namen,
Schlüssel und Passwörter nur als Namen. Was in die echte Datenbank schreibt,
sperrt der Auto-Modus („Modify Shared Resources"): vorher die Freigabe des
Betreibers holen, die Sitzung dafür auf „Default". Konten, Projekte und
Zahlungen legt der Betreiber an. Nach der Umsetzung `/simplify` und
`/code-review max` anbieten (bei reinen Skript-Änderungen nicht), vor dem Push
die drei CI-Schritte und `npm run laufzeit`.

### T168 · Sicherung der Datenbank, mit Rückspielprobe 🔧 ✅ umgesetzt (7. November 2026) — die Probe gegen ein echtes Projekt entfällt (kein Staging)

**Warum:** Supabase hält für das Projekt keine abrufbare Sicherung. Gemessen
am 7. November: `npx supabase backups list --remote=<ref>` liefert
`"backups": []` und `"pitr_enabled": false` (den Tarif im Dashboard unter
Billing nachsehen). Gesichert wird bisher nur von Hand vor einem Neuaufbau:
`live-sichern.mjs` in `nws-export/neuaufbau-werkzeug/`, außerhalb des Repos,
schreibt jede Tabelle aus `schema.sql`, gefiltert auf **eine** Versammlung, als
JSON — ohne Konten (`auth.users`), und zurückgespielt wurde daraus nur, was
allein in der App stand (`zurueckspielen.mjs`).

**Was zu tun ist:**
1. Den Weg wählen und begründen: `npx supabase db dump --remote=<ref>`
   (Schema und Daten, dazu `auth` — sonst sind nach dem Rückspielen alle Konten
   fort, und kein Anmeldelink passt mehr) oder die JSON-Sicherung, ins Repo
   geholt (`scripts/sicherung.mjs`), für alle Versammlungen, die Tabellen
   weiter aus `schema.sql` abgeleitet statt aufgezählt.
2. Die Ablage liegt **außerhalb des Repos und nie als Actions-Artefakt** — das
   Repo ist öffentlich, seine Artefakte kann jeder laden. Vorschlag: beim
   Betreiber, regelmäßig über die Windows-Aufgabenplanung, nur die letzten
   Stände behalten; die Aufbewahrung (T125) soll über die Sicherung nicht
   ausgehebelt werden.
3. Die **Rückspielprobe**: eine Sicherung in eine leere Datenbank zurückspielen
   (das Staging-Projekt aus T170, bis dahin lokal), Zeilen je Tabelle gegen die
   Quelle zählen, dann mit einem Testkonto anmelden und die
   Mitgliedsrechte-Probe fahren. Den Ablauf in die README (Abschnitt „Supabase
   einrichten").
4. `live-sichern.mjs` und `zurueckspielen.mjs` ins Repo holen oder ersetzen —
   Wissen, das nur außerhalb liegt, geht verloren.

**Entscheidet der Betreiber:** Takt (täglich oder wöchentlich), Ablageort,
Zahl der Stände, ob eine verschlüsselte Zweitkopie außer Haus, ob ein Tarif
mit Sicherung in Frage kommt.

**Wie man prüft:** Die Rückspielprobe ist einmal gelaufen (Zeilen je Tabelle
gleich, Anmelden geht, Mitgliedsrechte-Probe grün); die geplante Aufgabe hat
zweimal hintereinander eine Sicherung geschrieben; eine Probe verlangt jede
Tabelle aus `schema.sql` in der Sicherung (Gegenprobe: eine neue Tabelle, die
fehlt, macht sie rot).

#### Umgesetzt am 7. November 2026

**Der Weg: JSON über die REST-Schnittstelle** (`scripts/sicherung.mjs`). Nicht
`supabase db dump` — gemessen am 7. November bricht das auf diesem Rechner mit
`DockerRunError` ab: Die CLI führt `pg_dump` in einem Container aus, und weder
Docker noch Podman noch die PostgreSQL-Clienttools sind da. Beides zu
installieren war die Alternative; der Betreiber hat den JSON-Weg gewählt.

Vollständig ist er trotzdem, weil das Fehlende woanders steht — und das war die
eigentliche Frage der Aufgabe („sonst sind nach dem Rückspielen alle Konten
fort"):

* **Die Konten kommen mit.** `/auth/v1/admin/users` gibt sie heraus, und
  `admin/users` nimmt beim Anlegen eine `id` entgegen — so legt die App selbst
  ein Konto an (`_shared/konto-admin.ts`). Nach dem Zurückspielen passt deshalb
  jeder Anmelde-Link wieder. Ein Kennwort gibt es seit T160 ohnehin nicht.
* **Das Schema** liegt im Repo, die Zeitpläne daneben.
* **Nicht dabei sind die offenen Sitzungen** (`auth.sessions`): Wer angemeldet
  war, meldet sich mit seinem Link neu an. Die gelten ein Jahr.

**Die Tabellen sind abgeleitet, nicht aufgezählt** — mit ihrem
Primärschlüssel als Ordnung fürs seitenweise Lesen, beides aus `schema.sql`.
Ausgenommen ist eine, mit Begründung: `anmelde_fehlversuche` (IP-Adressen, die
die Function nach einer Stunde selbst abräumt — in einer Sicherung lägen sie
acht Wochen, länger als in der App). `scripts/sicherung.test.ts` verlangt jede
andere, und die Gegenprobe (eine Tabelle, die nur im Schema steht) macht sie
rot.

Beim Lesen des Schemas kam ein Fehler heraus, der schon im Muster steckte:
**`schema.sql` ist zu zwei Dritteln deutsche Prosa**, und darin kommen Kommas,
Klammern und das Wort „references" vor. Das erste Muster fand so den
Fremdschlüssel `absences.und` — geboren aus „…sonst mit, und die Planung…"
zwei Zeilen über `user_id uuid references auth.users`. Seitdem gehen die
Kommentare zuerst heraus (`ohneKommentare`), was auch die Klammerzählung
rettet.

**Die Ablage** (Betreiber entschieden): `C:\DATA\Claude\jw-sicherungen`,
außerhalb des Repos, nur lokal, keine Zweitkopie außer Haus. **Takt:
wöchentlich**, montags 7:30 über die Windows-Aufgabenplanung
(„Versammlung.app Sicherung" → `scripts/sicherung-aufgabe.cmd`, mit
`StartWhenAvailable`, damit ein versäumter Lauf nachgeholt wird). **Acht
Stände** — bei einem Lauf die Woche genau acht Wochen, so lange, wie die
Aufbewahrung (T125) die Daten selbst hält. Länger wäre ein Weg um sie herum.
Eine Sicherung wiegt 1,5 MB.

**Gemessen:**

| Was | Ergebnis |
| --- | --- |
| Sicherung gegen den Betrieb | 2575 Zeilen in 27 Tabellen, 7 Konten, 1554 KB |
| Geplante Aufgabe, zweimal hintereinander gestartet | beide `0`, zwei Stände, `lauf.log` geschrieben |
| Rückspielprobe in eine leere Postgres 16 (PGlite) | `schema.sql` ohne Fehler, **alle 27 Tabellen gleich**, 141 nachgetragene Verweise, 7 Konten |
| Gegenprobe der Zählung | eine Zeile mehr in `congregations` → die Zählung sieht es |
| Proben | `sicherung.test.ts` + `zurueckspielen.test.ts` (32), `schema-probe.test.ts` fährt beide Skripte mit |

**Der Ring im Schema** war der Kern des Zurückspielens: `persons.grp` zeigt auf
`groups`, `groups.overseer_id` zurück auf `persons`. Welche Tabelle man zuerst
schreibt, ein Verweis zeigt ins Leere. `zurueckspielen.mjs` schreibt deshalb
jede Spalte, deren Ziel später kommt, zunächst leer und trägt sie danach nach —
abgeleitet aus `schema.sql`, nicht aufgezählt; ein Fremdschlüssel, der sich
nicht aufschieben lässt (`not null`), bricht den Lauf ab, statt still etwas zu
verlieren.

**Ins Repo geholt** (Punkt 4 der Aufgabe): `live-sichern.mjs` ist durch
`scripts/sicherung.mjs` ersetzt — es sicherte nur **eine** Versammlung und
keine Konten. `zurueckspielen.mjs` aus `nws-export/neuaufbau-werkzeug` bleibt
dort, weil es etwas anderes tut (nach einem Neuaufbau nur nachspielen, was das
Zurücksetzen geleert hat); der Name im Repo meint das volle Zurückspielen in
eine leere Datenbank. Ein Hinweis in `nws-export/LIESMICH.md` sagt, welches
welches ist.

**Offen, weil es ein Staging-Projekt braucht (T170):** sich nach dem
Zurückspielen mit einem Testkonto **anmelden** und die **Mitgliedsrechte-Probe**
fahren. Beides geht nur gegen ein echtes Supabase-Projekt; es gibt bisher nur
das Produktivprojekt, und dorthin spielt niemand eine Sicherung zur Probe
zurück. Die lokale Probe deckt ab, was eine leere Datenbank zeigen kann: dass
jede Zeile hineingeht und jede wieder dasteht.

**Nicht gewählt:** ein Tarif mit Sicherung (Supabase Pro, täglich + PITR) —
kostet laufend, und das Zurückspielen übt man damit nicht.

#### Nachgetragen am 7. November 2026, abends — die Probe war zu nachsichtig

**Kein Staging-Projekt** (Betreiber: „dann brauchen wir kein staging"). Damit
entfällt der Rest oben: Anmelden und Mitgliedsrechte-Probe nach einem
Zurückspielen gingen nur gegen ein zweites, echtes Projekt.

Beim Abgleich der Produktion mit den Migrationen (T169, Umstieg) kam dafür ein
Fehler im Zurückspielen heraus, den die lokale Probe übersah:

* **Jede Sicherung trug `persons.dn`** — eine Spalte, die nur die Produktion
  noch hatte (seit T110 ungenutzt, in allen 144 Zeilen leer). `sicherung.mjs`
  liest mit `select=*`, also kam sie mit.
* **`zurueckspielen.mjs` wäre daran gescheitert:** Es schreibt über PostgREST
  in eine frisch aufgebaute Datenbank, und PostgREST nimmt keine Zeile mit
  unbekannter Spalte an — mitten im Lauf, die ersten Tabellen schon
  geschrieben. Gezeigt mit der Attrappe: `POST persons.dn: gibt es nicht`.
* **Die Rückspielprobe merkte es nicht:** `json_populate_recordset` übergeht
  eine unbekannte Spalte still. Sie bestand mit einer Sicherung, die das echte
  Skript nicht zurückspielen konnte.

Umgesetzt:

| Was | Wie |
| --- | --- |
| Zurückspielen | `fremdeSpalten`/`spaltenAbgleich`: Eine Spalte, die `schema.sql` nicht kennt, bleibt fort, wenn sie in jeder Zeile leer ist (und das Skript sagt es); trägt sie etwas, hält es an, **bevor** es das Ziel anfasst |
| Rückspielprobe | hält jeden Schlüssel vor dem Schreiben gegen den Katalog — so streng wie PostgREST. Sabotage: ohne das Weglassen bricht sie an `persons: dn gibt es im Ziel nicht` ab |
| `tabellenAusSchema` | kennt jetzt alle Spalten (`create table`, `add column`, `drop column`) und liest den Rumpf nach Einträgen statt nach Zeilen. Die neue Probe gegen den Katalog von Postgres fand dabei drei Fehler des alten Lesers: `references` und `and` aus mehrzeiligen Bedingungen galten als Spalten, `push_subscriptions.p256dh` fehlte (Ziffer im Namen) — beim Zurückspielen hätte jede gefüllte `p256dh` als fremd gegolten und den Lauf angehalten |
| Proben | `zurueckspielen.test.ts` (leere fremde Spalte geht durch ohne Befund der Attrappe, gefüllte hält an ohne einen Aufruf), `sicherung.test.ts` (Spalten = Katalog). Beide Lauf-Proben waren am alten Code rot |

Gefahren mit echten Ständen: die Sicherung nach der Umstellung (ohne `dn`) und
eine davor (mit `dn`, „persons.dn … bleibt fort") — beide Male alle Tabellen
gleich, 141 nachgetragene Verweise, 7 Konten.

### T169 · Versionierte Migrationen vorbereiten (E3) 🏗 ✅ umgesetzt (7. November 2026) — umgestellt am selben Abend, ohne Neuaufbau

**Warum:** E3 aus dem Gesamt-Review vom 2. November, beschlossen für den
Neuaufbau zum Echtbetrieb. Heute ist `supabase/schema.sql` die einzige Quelle;
eine Änderung spielt Claude als einzelnen Block ein (`npx supabase db query
--remote=<ref> --yes -f <delta>.sql`). Im Echtbetrieb geht kein Neuaufbau mehr
— er löschte, was nur in der App steht —, und ein vergessener Block fiele
niemandem auf.

**Was zu tun ist (jetzt, vor dem Neuaufbau):**
1. `supabase/migrations/` im Format der Supabase-CLI anlegen
   (`<zeitstempel>_<name>.sql`, eingespielt mit `npx supabase db push`, das
   sich merkt, was schon drin ist). Die erste Migration ist der Gesamtstand
   von `schema.sql` **ohne** die Einmal-Aufräumblöcke — heute die
   `drop … if exists` für `persons.tel` und `mail`, `plaene.vorlage`,
   `plan_eintraege.mahlzeit`, `vortraege_auswaerts` und die `oz_*`-Reste.
2. Eine Probe, die `schema.sql` und die Folge der Migrationen gegeneinander
   hält: beide in eine leere Postgres (PGlite, mit einem Vorspann für `auth`
   und die Rollen `anon`, `authenticated`, `service_role`), dann den Katalog
   vergleichen — Tabellen, Spalten, Typen, Constraints, Indizes, Funktionen,
   Trigger, Richtlinien, Rechte. Gegenprobe: eine Spalte nur in `schema.sql`
   macht sie rot.
3. Den Ablauf in die README: Jede Schemaänderung ist eine neue Migration plus
   der nachgezogene Gesamtstand, die Probe hält beide gleich.
4. Beim Neuaufbau selbst: die erste Migration als eingespielt eintragen
   (`npx supabase migration repair --status applied …`) und die Einmal-Blöcke
   aus `schema.sql` nehmen. E4 (`planner` → `admin`) kommt mit demselben
   Neuaufbau — Vorschlag: gleich in die erste Migration.

**Entscheidet der Betreiber:** den Termin des Neuaufbaus; ob E4 in die erste
Migration geht.

**Wie man prüft:** Probe grün, mit Gegenprobe rot; `npx supabase db push
--dry-run` gegen Staging (T170) nennt genau die erwarteten Migrationen.

#### Umgesetzt am 7. November 2026

`supabase/migrations/20261107120000_grundstand.sql` ist der Gesamtstand vom
7. November **ohne** die Einmal-Aufräumblöcke. Welche das sind, musste nicht
geraten werden: Der Autor hat sie selbst markiert — „Ein zweiter Lauf findet
nichts mehr; der Block kann fort, sobald er überall eingespielt ist." Sechs
Absätze tragen diesen Satz, und genau sie sind heraus:

| Absatz | Warum |
| --- | --- |
| `persons.tel` | entfernt am 25.10.2026 |
| `persons.mail` samt `personen_mails()` | entfernt am 31.10.2026 (T160) |
| `plaene.vorlage`, der alte Index, `plan_eintraege.mahlzeit` | Vorlage „Familien reihum", 4.10.2026 |
| `vortraege_auswaerts` samt drei `delete from` | Redner auswärts, aus der App genommen |
| die `oz_*`-Reste und `darf_zeugnis()` | Stand und Schicht, ersetzt durch die Trolleys |
| `invites` und `redeem_invite()` | Einladungscodes, ersetzt durch Anmelden per Link |

Geschnitten wurde **absatzweise** (schema.sql kennt keine zwei Leerzeilen
hintereinander, gemessen), und der Rest steht wörtlich da: Der Vergleich gegen
`schema.sql` zeigt 81 gelöschte und **0 hinzugefügte** Zeilen. Die
`drop … if exists` **vor** einem `create` bleiben — sie machen die Datei
wiederholbar und gehören zur Anweisung, nicht zur Geschichte.

**Die Probe** ist `supabase/migrationen.test.ts`: Sie spielt `schema.sql` und
die Folge der Migrationen in je eine leere Postgres 16 (PGlite, im Prozess) und
vergleicht acht Katalog-Abschnitte — Tabellen (samt RLS-Schalter und
Tabellenrechten), Spalten (Typ, `not null`, Vorgabe, Identität und
**Spaltenrechte** aus `pg_attribute.attacl`), Bedingungen, Indizes, Funktionen
(Parameter, Ergebnis, `security definer`, `search_path`, Rechte,
`md5(prosrc)`), Trigger, Richtlinien und Sequenzen. Gefragt wird `pg_catalog`,
nicht `information_schema`: Nur dort stehen die Spaltenrechte, auf denen der
Schutz der Abwesenheitsgründe und der Link-Prüfsummen beruht.

Gemessen am 7. November:

| Was | Ergebnis |
| --- | --- |
| Beide Wege eingespielt, acht Abschnitte verglichen | gleich; 2,6 s für drei Datenbanken |
| Gegenprobe im Test (Spalte, Richtlinie und Recht nur in `schema.sql`) | alle drei Abschnitte rot — gegen die Migrationen **und** gegen den Ausgangsstand |
| Gegenprobe von Hand (Spalte nur in der **Migration**) | „spalten sind gleich" rot, danach zurückgenommen |
| „Die Probe greift überhaupt" | > 25 Tabellen, > 200 Spalten, > 50 Richtlinien, > 5 Spalten mit eigenem Recht |
| Suite / Lint / Build | 8123 Tests grün (14 neue), Build sauber |

`@electric-sql/pglite` ist dafür **Entwicklungs-Abhängigkeit** geworden
(Betreiber: „Ja, als devDependency") — 23 MB, und die Probe läuft bei jedem
Push mit. Der Vorspann für `auth` und die drei Rollen steht jetzt einmal in
`scripts/pglite-postgres.mjs`; die Rückspielprobe aus T168 holt ihn von dort,
statt eine zweite Abschrift zu führen.

**E4 ist nicht in der ersten Migration** (Betreiber: „Nein, später"). Grund: Die
Probe hält `schema.sql` und die Migrationen gleich — E4 nur in der Migration
machte sie rot, E4 in beiden hieße, jetzt 135 Dateien samt Functions und der
laufenden Datenbank umzubenennen. E4 wird Migration 2, wann der Betreiber will.

**Nicht gegen den Betrieb gefahren:** `npx supabase db push --dry-run`. Die CLI
liest dafür die Migrations-Geschichte des Projekts und legt sie an, wenn es
keine gibt — ein Schreibzugriff auf die Produktionsdatenbank, den niemand
beauftragt hat. Dass das SQL gültig ist, zeigt die Probe besser: Postgres führt
es bei jedem Lauf aus. Der `--dry-run` gehört an das Staging-Projekt (T170).

**Was beim Neuaufbau zu tun bleibt** (in der README unter „Migrationen"):
Datenbank aus `schema.sql` aufbauen, die erste Migration als eingespielt
eintragen (`npx supabase migration repair --status applied 20261107120000
--remote=<ref>`), die Einmal-Blöcke aus `schema.sql` nehmen.

#### Umgestellt am 7. November 2026, abends — ohne Neuaufbau

Der Betreiber wollte die Produktion **jetzt** über Migrationen ausrollen, nicht
erst beim Neuaufbau („ja ausrollen"). Statt die Datenbank neu aus
`schema.sql` aufzubauen, wurde belegt, dass sie schon dem Stand der Migrationen
entspricht:

1. **Lesender Abgleich** (`db query --remote=… --read-only`): dieselben acht
   Katalog-Abschnitte wie in `migrationen.test.ts`, die Produktion gegen die
   Folge der Migrationen in PGlite. Gleich waren Tabellen (29), Bedingungen
   (151), Indizes (68), Funktionen (29, samt Rumpf-Prüfsumme), Trigger (9),
   Richtlinien (55) und Sequenzen. Anders nur `persons`: die Spalte `dn` (seit
   T110 aus `schema.sql` heraus, ohne Aufräumblock, deshalb geblieben; in
   allen 144 Zeilen leer) und zwölf Spaltenrechte aus T154, die neben dem
   Tabellenrecht aus T160 stehen geblieben waren.
2. **Nachgestellt, bevor es die Produktion traf:** Migrationen 1 und 2 plus
   genau diese beiden Reste in PGlite ergaben die 13 Abweichungen der
   Produktion; mit Migration 3 darauf null.
3. **Mit Freigabe des Betreibers, Sitzung auf „Default":**
   `migration repair --status applied 20261107120000 20261107134500`,
   `db push --dry-run` (nannte genau Migration 3), `db push` mit
   `20261107195500_persons-altlasten.sql` (`dn` fort, zwölf Spaltenrechte
   entzogen; in einer frischen Datenbank tut sie nichts).
4. **Danach:** derselbe Abgleich — null Abweichungen in allen acht
   Abschnitten; `migration list` zeigt drei von drei eingespielt; eine neue
   Sicherung ohne `dn` (T168, Nachtrag).

**Kein Datenbank-Passwort nötig:** Ohne `--password` meldet sich die CLI 3
über den Zugangstoken mit einer kurzlebigen Rolle an („Initialising login
role…") — so liefen `repair`, `list` und `push`.

**Die Einmal-Aufräumblöcke sind aus `schema.sql` heraus** (81 Zeilen, keine
dazu — dieselbe Zahl, um die die erste Migration kürzer war): In der
Produktion ist keines ihrer Objekte mehr da. Die Proben, die nur ihr
Vorhandensein verlangten, prüfen jetzt das Fehlen; neu ist die Wache „beim
Einspielen löscht `schema.sql` keine Daten — Aufräumen gehört in eine
Migration" (mit Gegenprobe). Der Kopf von `schema.sql` und die README sagen,
was jetzt gilt.

Offen aus E3/E4 bleibt nur **E4** (`planner` → `admin`) — als Migration, wann
der Betreiber will.

### T170 · Ausrollen über die CI (ohne Staging, entschieden am 7. November) 🏗 ✅ umgesetzt und abgenommen (7. November 2026)

**Warum:** Das Frontend geht mit jedem Push hinaus; Functions und Schema rollt
Claude von Hand aus, in der Reihenfolge Functions, Schema, Push. Dazwischen
klaffte schon eine Lücke — neues Frontend, alte Function. Proben gegen den
Betrieb laufen im Produktivprojekt, auch die Testversammlung liegt dort.

**Was zu tun ist:**
1. Der Betreiber legt ein zweites Supabase-Projekt an (Staging, Region wie
   Produktion: `eu-central-1`). Claude richtet es per Skript ein: Migrationen
   (T169), Functions, Secrets, Zeitpläne, Testversammlung
   (`testversammlung-anlegen.mjs`, nur erfundene Daten). Vorher nachsehen, ob
   Supabase ein Projekt ohne Nutzung pausiert und wie die CI damit umgeht.
2. Ein Workflow `ausrollen.yml`: Bei Änderungen unter `supabase/` rollt er
   zuerst Staging aus (`db push`, `functions deploy … --use-api`), fährt dort
   die Proben (Rauchtest der Functions, Mitgliedsrechte-Probe) und erst danach
   Produktion — über eine GitHub-Umgebung mit Freigabe durch den Betreiber.
   Das Frontend-Deploy wartet darauf (`needs`), damit kein neues Frontend gegen
   alte Functions läuft.
3. Secrets in GitHub (Zugangstoken, Datenbank-Passwörter, Projekt-Kennungen)
   legt der Betreiber an; der Workflow nennt nur ihre Namen.
4. README „Supabase einrichten" nachziehen: Ausgerollt wird danach nur noch
   über die CI.

**Abhängigkeit:** T169.

**Entscheidet der Betreiber:** das Staging-Projekt (Konto, Tarif); ob jede
Produktions-Ausrollung seine Freigabe braucht.

#### Vorentschieden am 7. November 2026 — gebaut wird, sobald das Projekt steht

Angefangen wurde T171 stattdessen: Ohne das zweite Projekt ließe sich hier
Skript und Workflow schreiben, aber **nichts davon fahren** — und bei einer
Ausroll-Strecke ist genau das der Teil, der zählt. Der Betreiber hat
„erst T171" gewählt; T170 kommt in einem Zug, wenn das Projekt da ist.

Drei Punkte sind damit schon geklärt:

* **Pausieren:** Supabase pausiert Projekte des **Free**-Tarifs nach etwa einer
  Woche ohne Datenbank-Aktivität (Supabase-FAQ, nachgesehen am 7. November;
  bezahlte Tarife nie). Aufwecken geht nur von Hand im Dashboard, nicht per
  CLI — ein Staging-Projekt, das nur bei Änderungen unter `supabase/`
  angefasst wird, schläft also meistens. Entschieden: **wachhalten per
  Zeitplan** — ein kleiner täglicher Workflow mit einer harmlosen Leseanfrage
  (laut Supabase genügen ein paar Anfragen am Tag). Kostet im öffentlichen
  Repo nichts.
* **Freigabe:** **keine.** Sind die Proben auf Staging grün, geht es
  automatisch nach Produktion — keine GitHub-Umgebung mit Pflicht-Review.
* **Der Tarif** bleibt damit offen; Pro wäre nur nötig, wenn das Wachhalten
  nicht reicht.

**Wie man prüft:** Eine harmlose Schemaänderung (ein Kommentar an einer
Spalte) geht über Staging nach Produktion; `functions list` beider Projekte
zeigt den Stand des Commits; eine absichtlich rote Probe auf Staging hält
Produktion und Frontend an.

#### Entschieden am 7. November 2026, abends — kein Staging

Betreiber: „dann brauchen wir kein staging" — und die CI soll die Produktion
**jetzt** ausrollen („ja ausrollen"), nicht erst beim Neuaufbau. Damit:

* **Die Produktion folgt seit dem Abend den Migrationen** (Umstieg unter T169):
  Verlauf eingetragen, Migration 3 eingespielt, Abgleich ohne Abweichung.
* **`ausrollen.yml` rollt direkt in die Produktion aus**, bei Änderungen unter
  `supabase/`: vorher die PGlite-Proben (Migrationen gegen `schema.sql`,
  Rechte), dann `db push` und `functions deploy … --use-api`, danach der
  lesende Abgleich gegen die Migrationen und der Rauchtest der Functions. Das
  Frontend-Deploy wartet darauf; eine rote Probe hält beides an.
* **Ein Secret genügt:** `SUPABASE_ACCESS_TOKEN`. Datenbank-Passwörter braucht
  die CLI 3 nicht (gemessen beim Umstieg).
* **Entfallen:** das zweite Projekt, der tägliche Wachhalter (nur für Staging
  gedacht) und der Rest von T168 (Anmelden und Mitgliedsrechte-Probe nach dem
  Zurückspielen — dafür ist die Rückspielprobe jetzt so streng wie PostgREST).

Das Secret hat der Betreiber am selben Abend angelegt (persönlicher
Zugangstoken ohne Ablaufdatum); gebaut und gefahren wurde die Strecke gleich
danach.

#### Umgesetzt am 7. November 2026, abends

**Die Strecke:** [`deploy.yml`](../../.github/workflows/deploy.yml) baut und
prüft wie bisher (Lint, `npm test` samt PGlite-Proben, Build), ruft dann
[`ausrollen.yml`](../../.github/workflows/ausrollen.yml) und veröffentlicht erst,
wenn das grün ist.

| Schritt | Was |
| --- | --- |
| Plan | `scripts/ausrollen-plan.mjs` misst am Commit des **letzten grünen** Deploys (GitHub-API), nicht am vorigen Push — eine Migration aus einem roten Lauf bleibt so nicht liegen. „Run workflow" rollt alles aus |
| Migrationen | `db push --yes`, das jede Migration nennt, bevor es sie einspielt — wenn sich unter `supabase/migrations/` etwas geändert hat |
| Functions | alle acht aus `config.toml`, `--use-api`, bei einem Fehlschlag ein zweiter Versuch — wenn sich Code unter `supabase/functions/` (ohne Proben) oder `config.toml` geändert hat |
| Prüfen | `scripts/ausrollen-pruefen.mjs`, lesend und auch lokal fahrbar: jede Migration im Verlauf; der Katalog der Produktion gleich der Folge der Migrationen in PGlite (dieselben Abschnitte wie `migrationen.test.ts`, aus `scripts/katalog.mjs`); jede Function aktiv, `verify_jwt` wie `config.toml` und, wenn ausgerollt, frischer als der Start des Laufs; der Rauchtest (`OPTIONS` vom Handler, POST mit dem öffentlichen Schlüssel → die Abweisung des Handlers) |

**Was die Strecke zusagt, hält `tests/ausrollen-workflow.test.ts` fest:** Das
Frontend wartet auf das Ausrollen; ausgerollt wird nur von `main` („Run
workflow" lässt sich auf jedem Zweig starten, dessen Stand ginge sonst
ungeprüft in die Produktion); ein neuer Push bricht ein laufendes Ausrollen
nicht ab (Sperre je Job, `cancel-in-progress: false`); der Zugangstoken steht
nur an den Schritten, die die CLI rufen, nie an `npm ci`; die CLI läuft in
fester Version (`supabase@3.0.0`).

**Abnahme**, gefahren auf `main`:

| Schritt | Lauf | Ergebnis |
| --- | --- | --- |
| Push ohne etwas zum Ausrollen (`514c97cf`) | 42415351509 | grün; Plan „Migrationen: nein · Functions: nein", Frontend hinaus |
| „Run workflow", alles (`514c97cf`) | 42415669403 | **rot an der Prüfung**, das Frontend blieb stehen (Ursache unten). Die Datenbank war schon auf Stand, die acht Functions waren ausgerollt |
| Push mit der Korrektur (`1e4632e6`) | 42416173539 | grün, nichts auszurollen |
| „Run workflow", alles (`1e4632e6`) | 42416505046 | grün: Datenbank auf Stand, acht Functions ausgerollt, vier von vier Prüfungen, die Functions „in diesem Lauf ausgerollt" |
| **Absichtlich rot:** Migration 4, ein Kommentar an `persons.fn`, ohne den Gesamtstand (`411be1bc`, mit `837be4ba`) | 42416981508 | Build rot an „kommentare sind gleich", Ausrollen und Veröffentlichen übersprungen. Danach live weiter `shell-1e4632e`, im Verlauf drei Migrationen, `persons.fn` ohne Kommentar |
| Derselbe Kommentar mit Gesamtstand (`431c2c02`) | 42417340631 | grün: Plan „Migrationen: ja · Functions: nein", `db push` spielt `20261107212000_kommentar-vorname.sql` ein, Verlauf vier von vier, Katalog gleich, acht Functions aktiv, Rauchtest. Danach live `shell-431c2c0`, `migration list` vier von vier, der Kommentar steht an `persons.fn` |
| Nachgefahren: Push mit geänderten Functions, nur Kopfkommentare (`7220ed1a`) | 42418374566 | grün: Plan „Migrationen: nein · Functions: ja, alle 8" — der Weg über den Push, bis dahin nur per „Run workflow" gefahren —, alle acht im ersten Versuch ausgerollt, vier von vier Prüfungen, „in diesem Lauf ausgerollt". Danach live `shell-7220ed1` |

Damit sind alle drei Prüfpunkte erfüllt: Die harmlose Schemaänderung ging
über die CI in die Produktion, die rote Probe hielt Datenbank und Frontend an,
und `functions list` zeigt die acht aktiv, mit `verify_jwt` wie `config.toml`,
ausgerollt im Lauf zu `1e4632e6` — seitdem hat sich unter
`supabase/functions/` und an `config.toml` nichts geändert. Hart belegt per
`functions download` aller acht: 130 Dateien, jede gleich dem Commit — nach
dem vierten Schritt gleich `431c2c02`, nach dem nachgefahrenen Push gleich
`7220ed1a` samt den neuen Kopfkommentaren.

**Gefunden beim ersten Lauf:** Die Supabase-CLI 3 antwortet je nach Umgebung in
anderer Form. In Claude Code läuft sie im Agentenmodus, und `db query` liefert
ein Objekt (`{boundary, rows, warning}`); in der CI ein nacktes Array. Das
Lesen begann bei der ersten `{` — mitten im Array — und brach ab. Jetzt ruft
jede Stelle die CLI mit `--agent no`, lokal und in der CI dieselbe Form, und
`ersterJsonWert` liest den ersten vollständigen JSON-Wert, ob Objekt oder Array
(Probe mit beiden Formen).

**Gefunden beim Bau:** Der Katalog-Vergleich kannte keine **Kommentare** —
ein Kommentar nur in der Migration wäre durch alle acht Abschnitte gerutscht,
und die rote Probe wäre grün gewesen. `scripts/katalog.mjs` vergleicht sie
jetzt als neunten Abschnitt (Tabellen, Spalten, Funktionen). Gegen die
Produktion gleicht der Vergleich an, was Postgres 17 anders schreibt als
PGlite (Postgres 16): das Tabellenrecht `MAINTAIN` (`m`), die Reihenfolge der
Einträge in einer ACL und die Spaltennummern nach einem `drop column`.

**Wenn es rot wird:** Das Frontend wartet. Was die CLI bis dahin eingespielt
hat, bleibt; der nächste Lauf misst wieder am letzten grünen Deploy und holt
nach. **Eine Spalte, die die App schreibt, fällt in einem zweiten Push nach dem
Code** — im selben Lauf fiele sie Minuten vor dem neuen Frontend, und jedes
Speichern scheiterte so lange. Beides steht in der README unter „Ausrollen
über die CI", ebenso die Handgriffe von früher, die jetzt auf die CI zeigen.

**Das Secret** `SUPABASE_ACCESS_TOKEN` hat kein Ablaufdatum; es gilt, bis der
Token im Supabase-Dashboard widerrufen wird. Danach scheitert der nächste Lauf
mit Änderungen unter `supabase/` an der Anmeldung. Erneuern: neuen Token
anlegen, das Secret überschreiben.

**Review** (`/simplify`, `/code-review max`, 8. November) über den Umstieg auf
Migrationen und T170 (`d55eb897`…`71aa0627`):

- **Ein älterer Lauf konnte einen neueren überholen.** Mit der Sperre über den
  ganzen Lauf war auch der Abbruch älterer Läufe fort: Zwei Läufe bauten
  nebeneinander, und wer später fertig wurde, rollte aus und veröffentlichte —
  auch der ältere über den neueren, samt Functions aus seinem alten Stand.
  Jetzt bricht ein neuer Push ein älteres Bauen ab (`deploy.yml`), ein
  laufendes Ausrollen weiterhin nicht.
- Die Abfrage, die die Produktion liest (`katalogAbfrage`, eine Anweisung mit
  JSON), lief in keiner Probe, und fünf der neun Schlüssel des Vergleichs
  riefen die Proben nie auf. Jetzt hält `katalog.test.ts` sie in PGlite gegen
  die Einzelabfragen, jeden Abschnitt mit Zeilen.
- `--functions-seit` ohne lesbaren Wert prüfte die Frische still nicht; jetzt
  bricht die Prüfung ab. Lokal nimmt sie die CLI-Version aus `ausrollen.yml`
  statt der neuesten von npm. `schema.test.ts` findet ein `delete from` auch
  ohne `public.`.
- Fort: der Trockenlauf vor `db push` (das nennt jede Migration selbst), die
  Ausgabe `basis`, die kein Schritt las, und die Ausnahme für Kommentare in
  `migrationen.test.ts` (seit dem Kommentar am Vornamen falsch). Probe und
  Skript beim Zurückspielen teilen sich die Auswertung (`spaltenAbgleich`).
- README: Der zweite Push einer Spalten-Entfernung kommt erst, wenn der erste
  veröffentlicht hat und die Geräte neu geladen haben; „Re-run failed jobs"
  nur am neuesten Lauf.

Geprüft und verworfen: Die Abhängigkeiten der CLI sind unter `npx` nicht
gesperrt (`jose`, `eciesjs`), laufen aber nie — der Starter der CLI 3 lädt nur
Node-Module und startet das fest gepinnte Programm, und keines der Pakete hat
Installationsskripte.

### T171 · Fehlermeldungen von den Geräten 🔧 ✅ umgesetzt und ausgerollt (7. November 2026)

**Warum:** Fehler bei den Nutzern sieht heute niemand. `ErrorBoundary` und
`NachladeGrenze` schreiben nur in die Konsole des Geräts, ein `error` oder
`unhandledrejection` außerhalb davon verpufft. Bekannt wird nur, was der
Betreiber selbst bemerkt.

**Was zu tun ist:**
1. Eine Tabelle für die Meldungen (Name frei, etwa `geraete_fehler`):
   Zeitpunkt, Stand der App (`__BUILD_ID__`), Bildschirm, Fehlerart und
   Meldung gekürzt, Stapel gekürzt und ohne Adressparameter, Browser grob
   (Familie, Version), Versammlung (für Rechte und Aufbewahrung). **Keine**
   Konto- oder Personen-Id und keine Eingaben — auch eine Meldung kann Daten
   tragen, deshalb kurz.
2. Abfangen: `error`, `unhandledrejection`, `ErrorBoundary`, `NachladeGrenze`.
   Gleiches nur einmal je Sitzung, höchstens einige Meldungen je Stunde —
   eine Schleife darf die Tabelle nicht fluten. Ohne Netz verwerfen.
3. Rechte: schreiben nur angemeldete Mitglieder in ihre Versammlung; lesen nur
   Admins oder nur der Betreiber per Skript. Vor der Anmeldung nichts melden,
   sonst stünde die Tabelle jedem offen.
4. Aufbewahrung acht Wochen (T125: eine Regel in `alte_daten_loeschen`, die
   Wache `tests/aufbewahrung.test.ts` verlangt sie).
5. Lesen: ein Skript (`scripts/geraete-fehler.mjs`, gruppiert nach Meldung und
   Stand) oder ein Abschnitt für Admins. Im Handbuch ein Satz, was gemeldet
   wird und was nicht.

**Entscheidet der Betreiber:** wer die Meldungen liest — er allein per Skript
oder die Admins in der App.

**Wie man prüft:** Ein ausgelöster Fehler ergibt genau eine Zeile ohne
Personendaten; derselbe zweimal eine; die Bremse greift; die
Mitgliedsrechte-Probe bekommt neue Fälle (eine fremde Versammlung liest und
schreibt nicht, ein Verkündiger liest nicht).

#### Umgesetzt am 7. November 2026

Die Tabelle heißt `geraete_fehler` und trägt: Zeitpunkt, Stand
(`__BUILD_ID__`), Bildschirm (`state.screen`), Art, Meldung und Stapel (beide
gekürzt, Längen in der Datenbank begrenzt), Browser-Familie samt Hauptversion,
Versammlung. **Keine Konto- oder Person-Id, keine Adresse, keine Eingaben.**

**Wer liest: der Betreiber per Skript** (`scripts/geraete-fehler.mjs`,
gruppiert nach Versammlung, Stand, Art und Meldung) — keine Oberfläche in der
App. Entschieden nach der eigenen Vorgabe des Betreibers, dass Administratives
in ein Skript gehört und nicht vor jeden Planer; ein Abschnitt für Admins
ließe sich nachrüsten.

**Vier Bremsen im Client** (`src/lib/fehler-melden.ts`): ohne Versammlung
nichts, Gleiches einmal je Sitzung, höchstens zehn je Stunde, ohne Netz
verwerfen. Dazu eine **fünfte in der Datenbank** — und die war nicht im
Auftrag: Die drei Zähler leben im Speicher des Tabs, und genau der ist weg,
wenn ein Fehler zum Neuladen führt und die Seite danach wieder scheitert. Ein
solcher Kreis schriebe endlos. Der Trigger `geraete_fehler_bremsen` nimmt
darum ab 30 Meldungen je Stunde und Versammlung nichts mehr an, **still**
(`return null`): Das Melden eines Fehlers darf nie selbst einen auslösen. Er
ist `security definer`, weil ein Verkündiger die Tabelle nicht lesen darf —
zählte er mit dessen Rechten, käme immer 0 heraus und die Bremse griffe nie.

**Abgefangen** wird an vier Stellen: `error`, `unhandledrejection` (beide in
`main.tsx`, von Anfang an eingehängt), `ErrorBoundary` und `NachladeGrenze`.
Den Kontext (Versammlung, Bildschirm) pflegt der Store über ein Modul, nicht
über React-Kontext: Die globalen Horcher stehen außerhalb des Baums, und genau
wenn etwas zu melden ist, ist der Baum womöglich nicht mehr da.

**Gemessen:**

| Was | Ergebnis |
| --- | --- |
| `supabase/geraete-fehler-rechte.test.ts` gegen eine echte Postgres (PGlite) | 12 Fälle grün: Mitglied meldet in die eigene Versammlung, niemand in eine fremde (42501), ohne Anmeldung nichts, Verkündiger liest nicht, fremder Admin liest nicht, niemand ändert oder löscht, die Bremse hält bei 30 je Versammlung, Länge und Art werden abgewiesen (23514) |
| `src/lib/fehler-melden.test.ts` | 19 Fälle grün: Kürzen, `#go=`-Deeplink fällt heraus, Zeile ohne Personenfeld, Bremsen, Browser-Erkennung (Edge nennt sich Chrome), Datenbank wirft → Melden bleibt still |
| Mitgliedsrechte-Probe | drei neue Fälle (115)–(117); fährt der Betreiber gegen den Betrieb |
| Mandanten-Nachweis | `geraete_fehler` in `RLS_TABELLEN` — die Wache verlangte es von selbst |
| Suite / Lint / Build / Laufzeit | 8155 Tests grün (34 neue), Build sauber, `npm run laufzeit` 129 Läufe ohne Befund |
| Ausgerollt | Delta in die Produktionsdatenbank; vorher 0 Tabelle/0 Richtlinien/0 Trigger/keine Frist, nachher 1/2/1/Frist drin. `md5(prosrc)` von `alte_daten_loeschen` und `geraete_fehler_bremse` live gleich wie in `schema.sql` (gegen PGlite verglichen) |

**Die Migration ist der erste echte Gebrauch von T169:** Die Änderung steht in
`schema.sql` **und** in `supabase/migrations/20261107134500_geraete-fehler.sql`
— wörtlich aus dem Schema ausgeschnitten, samt der ganzen
`alte_daten_loeschen` (eine Funktion lässt sich nicht teilweise ändern).
`migrationen.test.ts` hielt beide Wege gleich, ohne dass etwas nachzuhelfen
war.

**Drei Wachen schlugen von selbst an** und haben die Arbeit geführt:
`tests/aufbewahrung.test.ts` verlangte eine Frist, `mandanten-nachweis.test.ts`
den Eintrag in `RLS_TABELLEN`, `versammlung-zuruecksetzen.test.ts` eine
Entscheidung, was beim Zurücksetzen mit der Tabelle passiert (sie wird
geleert). Dazu `schema-probe.test.ts` einen Lauf für das neue Skript und die
Fallnummern im Kopf der Mitgliedsrechte-Probe — 114 war schon belegt, die
neuen sind (115)–(117).

**Im Handbuch** steht ein eigener Abschnitt („Wenn bei jemandem etwas
klemmt"): was gemeldet wird, was nicht, wer es sehen kann.

### T172 · Die größten Dateien nach Fachbereich aufteilen 🏗 ✅ umgesetzt (7. November 2026)

**Warum:** `src/lib/data.ts` (2235 Zeilen), `src/data/planning.ts` (2001) und
`src/app/reducer.ts` (1920) — dort trifft fast jede Änderung zusammen. Über
600 Zeilen haben 23 Dateien in `src` und den Functions (gezählt am
7. November, ohne Tests und Wörterbücher).

**Was zu tun ist:**
1. Erst die Schnitte vorschlagen und mit dem Betreiber abstimmen: je
   Fachbereich ein Modul — beim Laden und Schreiben etwa Wochen, Personen,
   Predigtdienst, Pläne, Konto; im Reducer je Bereich ein Teil, zusammengesetzt
   an einer Stelle; in der Planung Zuteilen, Automatik, offene Plätze,
   Konflikte. Abhängigkeiten zählen, keine Zyklen.
2. Verschieben und die Importe nachziehen — ohne Weiterreichen über die alte
   Datei: Zwei Wege zu einem Helfer sind zwei Gelegenheiten, ihn zu vergessen.
3. In den verschobenen Teilen die Kommentare auf das kürzen, was gilt (Regel
   vom 2. November). **Kein** Aufräum-Durchgang über das übrige Repo — den hat
   der Betreiber nicht gewählt.

**Wie man prüft:** Sichtbar ändert sich nichts — belegt mit einem Abbild
aller Ansichten vorher und nachher, byte-gleich (vorübergehende Probe, zweimal
vorher laufen lassen, dann umbauen). Dazu die Suite, die Abdeckung nicht
niedriger, `npm run laufzeit -- --satz voll` ohne Befund, die Bündelgröße
vorher und nachher. Nicht gleichzeitig mit T171 im selben Checkout.

#### Vorschlag vom 7. November 2026 — zur Abstimmung

Gemessen auf `608ca524` (nur gelesen): `data.ts` 2235, `planning.ts` 2001,
`reducer.ts` 1920 Zeilen. Keine der drei steckt heute in einem Zyklus, und der
Schnitt bleibt zyklenfrei. Die „23 Dateien über 600 Zeilen" zählen 7 CSS-Dateien
mit; TypeScript allein sind es 16.

| Datei | Wird zu | Module |
| --- | --- | --- |
| `src/lib/data.ts` | `src/lib/daten/` | `schreibweg` (Melder und Schreibschlangen — der ganze Modulzustand, je genau einmal), `laden` (~560 Z.), `wochen`, `personen`, `versammlung`, `predigtdienst`, `plaene` (Pläne und Einträge teilen eine Schlange), `zusagen`, `versand`, `mitteilungen`, `konto` |
| `src/data/planning.ts` | `src/data/planung/` | `vorsitz`, `zuteilen`, `waehler` (intern), `automatik`, `offen`, `s89`, `schluessel`, `aufgaben`, `konflikte` — `waehler` und `automatik` an der Naht, die der Code selbst beschreibt |
| `src/app/reducer.ts` | Teile in `src/app/aktionen/` | `sitzung`, `ansicht`, `personen`, `versammlung`, `programm`, `zuteilen`, `predigtdienst`, `plaene`, `zusagen`, `gemeinsam`, dazu `app/vorlegen.ts` |

**Der Reducer** bleibt die eine Verteilstelle (`reducer.ts`, ~400 Z., samt der
Ableitung der Aufgaben): ein `switch`, die Fallmarken je Teil gruppiert, jeder
Teil nimmt genau `Extract<AppAction, …>` — eine vergessene Aktion bleibt ein
Übersetzungsfehler. Zwei Rückgriffe werden aufgelöst: `setAnsicht` ruft den
Fall `navigate` direkt statt `reducer`, `vorzulegen` zieht nach `vorlegen.ts`.

**Umfang:** ~117 Dateien (39 App, 77 Tests, 1 Skript), ~119 → ~230
Import-Anweisungen, 17 → ~57 `vi.mock`, ~10 Quelltext-Proben, die einen Pfad
nennen. `supabase/` bleibt unberührt.

**Risiken und Gegenmittel:**
* Ein `vi.mock` auf einen Pfad, den es nicht mehr gibt, meldet nichts — eine
  Probe, die jeden `vi.mock`-Pfad auflöst. Sechs heute gemockte Namen gibt es
  schon nicht mehr (`renameConfirmationKeys` u. a.); sie fallen mit heraus.
* Vollständigkeitsproben über Listen (`data-ohne-datenbank`,
  `t120-schutzpfade`, `persist`) prüften nach dem Umzug still weniger — sie
  laufen per `import.meta.glob` über alle neuen Module.
* `scripts/wochenplanung-importieren.mjs` lädt `planning.ts` dynamisch; mit
  `checkJs: false` merkt das nur `schema-probe.test.ts`.

**Zur Entscheidung, mit Empfehlung:**
1. `punktKey`, `ratgeberKey`, `helferKey` direkt aus
   `_shared/aufgaben-schluessel.ts` statt über `planning.ts` (26 Dateien) —
   empfohlen, nach der Regel oben (kein Weiterreichen).
2. `waehler` und `automatik` getrennt (je ~410 Z.) statt eines Moduls (~815) —
   empfohlen.
3. Die Ordnernamen `src/lib/daten/`, `src/data/planung/`, `src/app/aktionen/`.
4. Alte Pfade in Kommentaren (38 Dateien) mitziehen — nur der Pfad, kein
   Aufräumen; sonst zeigen sie ins Leere.

Betreiber: „ja empfehlungen so umsetzen" — alle vier wie empfohlen.

#### Umgesetzt am 7. November 2026

In vier Schritten, je ein eigener Commit, jeder mit derselben Abnahme:

| Schritt | Commit | Ergebnis |
| --- | --- | --- |
| `planning.ts` (2001 Z.) → `src/data/planung/` | `71a8bc41` | 9 Module (73–448 Z.), 89 Importeure direkt umgestellt, die drei Schlüssel-Helfer in 26 Dateien direkt aus `_shared` |
| `data.ts` (2235 Z.) → `src/lib/daten/` | `33afb677` | 11 Module (60–608 Z.), der Modulzustand je genau einmal; `vi.mock` in 15 Dateien mit derselben Bedeutung aufgeteilt |
| `reducer.ts` (1908 Z.) → `src/app/aktionen/` | `a37d4e99` | 9 Teile (100–259 Z.) und `gemeinsam`; `reducer.ts` 410 Z. mit der einen Verteilstelle |
| Kommentare in den verschobenen Teilen | (dieser Commit) | 178 Kommentarblöcke mit Chronik → 10 Fehltreffer des Suchnetzes; über 20 falsche Kommentare berichtigt |

**Verschoben wurde per Skript** (TypeScript-Compiler-API), nicht abgetippt, und
jeder Schritt hat Anweisung für Anweisung und Kommentar für Kommentar gegen das
Original abgeglichen. Kein Weiterreichen: Die drei Dateien sind gelöscht
(`reducer.ts` bleibt als Verteilstelle), es gibt keine Sammeldateien, jeder
Importeur holt aus dem Modul, das ein Symbol definiert. Zyklenfrei, zur
Laufzeit und mit Typ-Importen.

**Neue Wächter:**
- `tests/vi-mock-pfade.test.ts` — jeder `vi.mock`-Pfad trifft eine Datei. Den
  prüft weder tsc noch vitest; ein Umzug nähme ihn sonst nicht mit, und der
  Test liefe gegen das echte Modul.
- `src/app/reducer-teile.test.ts` — jede Aktion in genau einem Teil, die
  Verteilstelle leitet genau dorthin (eine Aktion in zwei Teilen fängt tsc
  nicht).
- `aktionsArten()` in `quelltext-proben.ts` — eine Stelle für die Liste der
  Aktionen. Das Muster in `readonly.test.ts` verlangte `{ type:` auf einer
  Zeile und übersah das mehrzeilige `navigate`: Die Probe prüfte still eine
  Aktion weniger (Befund nebenbei, vor T172 schon so).
- Die Proben über „alle Schreibwege der Datenschicht" und über die Fälle des
  Reducers laufen per `import.meta.glob` über alle Module, mit Mindestzahl.

**Kommentare** (Regel vom 2. November): aus der Chronik wurde die geltende
Regel mit ihrem Grund, im Konjunktiv — „Mit `run()` käme nur ein
Schreibfehler, und der Aufrufer stünde trotzdem weiter als eingesprungen da"
statt „Bis zum 14.10.2026 stand hier `run()` …". Falsch waren unter anderem
Verweise auf „oben"/„unten" in der alten Datei, das Schlüsselformat `<wi>|…`
(längst `<montag>|…`), „`assignment_log` wird nie aufgeräumt" und vier
JSDoc-Blöcke, die nach dem Schnitt an fremden Deklarationen hingen. Dazu
nebenbei: „Befristet (T124)" an elf Stellen — die Ansicht ist seit dem
6. November unbefristet. Belegt, dass sich nur Kommentare änderten: jede Datei
ohne Kommentare gedruckt (TypeScript-Printer) und mit dem Stand davor
verglichen, 39 von 39 gleich.

**Gemessen:**

| Was | Ergebnis |
| --- | --- |
| Abbild aller 720 Ansichten und Blätter des vollen Satzes (HTML von `#root` und den Portalen, per CDP) | vorher zweimal untereinander byte-gleich; nach jedem der drei Umzüge byte-gleich mit vorher |
| Suite | vorher 8196, nachher 8211 grün (15 neu, zwei umbenannt, keiner verloren) |
| Abdeckung (Anweisungen / Zweige / Funktionen / Zeilen) | vorher 98,07 / 93,51 / 98,30 / 99,21 %, nachher 98,08 / 93,58 / 98,31 / 99,21 % — nirgends niedriger |
| Bündel | 692,38 → 695,17 kB, gzip 211,25 → 212,36 kB: Die Aktionsnamen stehen jetzt in der Verteilstelle und im Teil |
| `npm run laufzeit -- --satz voll --axe` | 720 Läufe in 357 s, kein Befund. Ein Lauf davor brach in 3 Läufen mit `net::ERR_NETWORK_CHANGED` ab: Die Netzwerkkonfiguration des Rechners wechselte mitten im Laden, auch zum Dev-Server auf 127.0.0.1 — kein Befund der App |
| Dateien über 600 Zeilen (TypeScript, ohne Tests und Wörterbücher) | 16 → 14: die drei großen sind fort, `AssignSheet.tsx` kam mit T173 von 575 auf 609. Die größten neuen Module: `laden.ts` 592, `automatik.ts` 449, `waehler.ts` 407, `reducer.ts` 405 |

### T173 · Barrierefreiheit und Sprachauszeichnung mit axe prüfen 🔧 ✅ umgesetzt (7. November 2026)

**Warum:** Der letzte axe-Lauf ist vom Juli (`7363736`, `3ad3874`: damals
0 Verstöße in allen acht Farbschemata über alle Bildschirme) — vor dem neuen
Design (T121), den Bildschirmen seither und den zwölf Sprachen samt RTL. axe
misst im gezeichneten Zustand, was Lint und Tests nicht sehen: Kontrast,
Namen von Knöpfen und Feldern, Rollen und Zustände (ARIA), die Folge der
Überschriften, gültige `lang`-Werte, Trefferflächen (WCAG 2.2 `target-size`).
Dazu die Sprache der Inhalte: Programmtexte von jw.org stehen in der
Versammlungssprache, die App in ihrer eigenen. Ein Vorleseprogramm spricht sie
nur richtig aus, wenn sie ihr `lang` tragen (WCAG 3.1.2). Die App setzt es an
24 Stellen (Programm, Abschnitte, Aufgabentitel) — geprüft über alle
Zustände wurde das nie.

**Was zu tun ist:**
1. `axe-core` als Entwicklungs-Abhängigkeit (nicht vom CDN — die CI soll an
   keinem fremden Server hängen) und in der Laufzeit-Messung ein Schalter
   `--axe`: nach der Messung `axe.run` im Dokument mit den Regeln für WCAG 2.2
   A und AA, jeder Verstoß ein Befund (Regel, Wirkung, Element) in Bericht und
   JSON. Die Gegenprobe der Messung bekommt eine Störung dazu (ein Knopf ohne
   Namen, Text mit zu wenig Kontrast) — erkennt axe sie nicht, ist der Lauf
   rot.
2. Die Sprache der Inhalte: Zustände mit einer Versammlungssprache, die von der
   App-Sprache abweicht (`c=` im Hash der Entwicklerseite), und eine Prüfung,
   dass jeder Programmtext das `lang` der Versammlungssprache trägt und jeder
   App-Text das der App-Sprache.
3. Den ersten vollen Lauf fahren (`--satz voll --axe`: beide Darstellungen,
   alle Breiten, Stufe 1,45, zwölf Sprachen), die Befunde nach Wirkung ordnen
   (`critical`, `serious` zuerst), echte Mängel beheben. Was bewusst bleibt,
   steht mit Begründung als Ausnahme je Regel und Stelle im Skript — kein
   pauschales Abschalten einer Regel.
4. Danach `--axe` in den Kernsatz der CI: Ein neuer Verstoß macht den Lauf rot.
5. Was axe nicht sieht, bleibt Handarbeit: Blätter und Dialoge (Fokus hinein,
   Escape, Fokus zurück; oder ein Klick-Schritt in der Messung, der sie öffnet
   und dann misst), die Bedienung mit der Tastatur, Vorlesen mit TalkBack oder
   VoiceOver an einem echten Gerät.

**Entscheidet der Betreiber:** welche Befunde als Ausnahme bleiben; ob die
Prüfung mit Vorleseprogramm am echten Gerät dazugehört.

**Wie man prüft:** Die Gegenprobe schlägt an; nach den Fixes läuft
`npm run laufzeit -- --satz voll --axe` ohne Befund außer den begründeten
Ausnahmen; die Probe zur Sprache meldet für einen Programmtext ohne `lang`
einen Befund (Gegenprobe).

#### Umgesetzt am 7. November 2026

**Die Sprachprüfung** läuft in jeder Messung, ohne Schalter: Jeder Buchstabe
außerhalb der lateinischen Schrift muss in einem Element stehen, dessen `lang`
dieselbe Schrift hat. Die Schrift einer Sprache kommt aus `Intl.Locale(…)
.maximize()`, nicht aus einer Liste von Hand. Lateinisch prüft sie nicht —
Namen und Orte der Testdaten stehen darin, ohne eine Sprache zu haben. Was
statt des Textes vorgelesen wird (`aria-label`, `title`, `alt`,
`placeholder`), zählt nur, wenn es **ganz** in einer anderen Schrift steht:
Ein Attribut lässt sich nicht teilweise auszeichnen, und einen Namen liest ein
Vorleseprogramm ohnehin in einer Stimme.

Damit sie beide Richtungen sieht — Oberfläche im `lang` des Programms und
Programm ohne sein `lang` —, tragen die Aufträge jetzt die Versammlungssprache
(`c=`): Der arabische Kernsatz läuft mit **russischer Versammlung**, zwei
Schriften, keine davon lateinisch. Der volle Satz hat dazu Deutsch mit
arabischer Versammlung (576 statt 533 Läufe). `laufzeit-auftraege.test.ts`
verlangt beides für jeden Zustand.

**axe** (`--axe`): `axe-core` 4.14 als Entwicklungs-Abhängigkeit (MPL-2.0,
selbst ohne Abhängigkeiten, über einen Monat alt), WCAG 2.2 A und AA samt axes
„best practice", nur Verstöße, im Bericht nach Wirkung geordnet. Zwei Dinge
musste die Messung dafür lernen:

* **axe sieht die Seite in voller Höhe.** Im Fenster von 900 px nannte axe
  alle sieben Trefferflächen-Befunde „teilweise verdeckt" — von der unteren
  Leiste am Fensterrand, über dem, was beim Rollen frei wird. In voller Höhe
  waren es null; was dann noch verdeckt ist, bliebe es auch beim Rollen.
  Kontrast prüft axe auch unterhalb des Fensters (gemessen: 118 Prüfungen auf
  einer Seite von 3106 px, gleich in beiden Höhen).
* **Die Gegenprobe braucht Innenabstand.** Die Glyphen von Manrope ragen 1 px
  über die Zeilenhöhe, und Text, der über seine Fläche ragt, nennt axe „nicht
  bestimmbar" statt eines Verstoßes. Die Störung für `color-contrast` hat
  deshalb Innenabstand, wie jeder Knopf der App.

Die Gegenprobe kennt jetzt 11 Arten: dazu `sprache` (kyrillischer Text unter
`lang="de"`) und mit axe `axe:critical` (Knopf ohne Namen) und `axe:serious`
(blasser Text). In der CI läuft der Kernsatz mit `--axe` (`laufzeit.yml`).

**Gefunden und behoben** — der erste volle Lauf hatte 44 Befunde in 287 von
576 Läufen:

| Was | Wo | Wie behoben |
| --- | --- | --- |
| Programmtext ohne sein `lang` | Wochenspanne und Bibellesen über Programm und Planen, Lieder (Programm, Planen, Programm-Blatt), Wochenspanne auf dem Start und in der Wochenübersicht, Titel und Termine der Aufgaben (Start, „Meine Aufgaben", Blatt beim Öffnen, Tauschen, freie Plätze, Ersatzgesuche, Zusagen, Zeitleiste einer Person) | `lang` der Programmsprache. Wo Oberfläche und Programm zu **einer** Zeichenkette verklebt waren („Morgen · вторник, 8 сентября"), stehen sie jetzt als Teile: `src/aufgaben/AufgabeText.tsx` mit `AufgabeText`, `AufgabeTermin`, `AufgabeWann` und `ZuteilungenText`. `aufgabeWann` und `zuteilungenText` als Zeichenketten sind fort |
| Sprachnamen ohne `lang` | Sprachauswahl bei der Anmeldung und im Profil („Русский", „العربية") | `lang` je Eintrag |
| Sichtbarer Text nicht im vorgelesenen Namen (WCAG 2.5.3) | Reiter der Zusammenkünfte (auf Englisch und Türkisch stand „meeting" zwischen Tag und Uhrzeit), Trolley-Termine (vorgelesen „sucht einen Partner", sichtbar „Partner gesucht"), Datumsfeld (vorgelesen nur „Tag" — das gewählte Datum nicht) | Vorgelesen wird, was dasteht; der Zusammenhang kommt von der Gruppe („Zusammenkünfte") oder einem nur vorgelesenen Vorsatz (`TrolleyVorsatz`: „Trolley 2,", mit dem `lang` der Versammlung). Das Datumsfeld über `aria-labelledby` („Tag 7. Sept. 2026"): Ohne das nahm Chrome in einer `<label>` deren Text und übergab das Datum — in Chrome gemessen. `versammlungTag`, `trolleyTerminLabel`, `trolleyUnd` und `trolleySuchtPartner` sind aus allen zwölf Sprachen entfernt |
| Kontrast 4.44:1 | Marke „4 mehr" in der Auswertung (`--problem` auf `--problem-flaeche`) | `--problem` hell #be3b2b → #b93929 (4.6:1), im Druck ebenso. `npm run contrast` rechnet jetzt auch `color-mix` und prüft das Paar — vorher blieb ungeprüft, was auf den getönten Flächen steht |
| Tabellenkopf ohne vorlesbaren Text | Matrix der Auswertung (Name nur als `aria-label`) | Name als Text im Kopf (`sr-only`) |

**Blätter, die die Messung nicht öffnet** — gefunden im Review
(`/code-review max`, 12 Befunde, alle behoben). Dort standen Programmtexte ohne
`lang`, zum Teil mit der Oberfläche verklebt: Absage-Blatt und „Plan senden"
(Punkt, Rolle und Termin in einer Zeichenkette), Programm- und
Programmpunkt-Blatt (Hinweissatz mit dem Abschnitt, Abschnitt, Minuten, Ende),
Kopf des Zuteilen-Blatts (Datum und Dauer), S-89, Bibellesen in „Woche
einrichten", „Programm holen" samt der Befunde des Hefts, die Wahl beim Drucken,
die Fußzeile „Ende ca." und die offenen Plätze der Besetzung. Nachgeprüft
einmalig in Chrome, mit der Sprachprüfung der Messung: zwölf Blätter und
Ansichten, arabische App mit russischer Versammlung, bei 1440 und 375 px —
ohne Befund; vor dem letzten Fix fand dieselbe Prüfung den Hinweissatz.
**Die Blätter in der Messung** (Betreiber: „ja", nach dem Review): zwölf
Blätter in jeder Fassung — sechs öffnet der Hash der Entwicklerseite
(`blatt=aufgabe|absage|tausch|s89|zuteilen|sprache`, `BLAETTER` in
`tests/testdaten/demo-start.ts`), sechs ein Klick, wo das Blatt seinen Zustand
im Baustein hält (Programm, Programmpunkt, Woche einrichten, Automatisch, Plan
senden, Drucken). Steht das Blatt danach nicht da, ist der Lauf nicht bereit.
Der erste Lauf fand zwei Bereiche, die bei 320 px und Stufe 1,45 waagerecht
rollten: das Blatt „Programm" („aus dem Arbeitsheft" neben dem Abschnitt, um
73 px) und das Zählwerk der Minuten im Programmpunkt (22 px) — beide brechen
jetzt um. **Grenze:** Die Liste in „Plan senden" erscheint erst ab höchstens acht
offenen Meldungen; die Demo-Woche hat keine oder über dreißig. Für ihr `lang`
steht eine Probe in `PlanSendenBlatt.test.tsx` (gegengeprüft: die Zeile wieder
verklebt → rot; dieselbe Sabotage sah die Messung nicht).

**Zwei Ausnahmen, vom Betreiber bestätigt** („ausnahmen können so bleiben";
`AXE_AUSNAHMEN` in `scripts/laufzeit-befunde.mjs`, je Regel und Stelle):

| Regel | Stelle | Grund |
| --- | --- | --- |
| `label-content-name-mismatch` | Tage der Trolleys (`.trolley-tagknopf`) | Sichtbar „Mo 7", vorgelesen „Montag, 7. September, mit Terminen". Mit der Abkürzung im Namen läse ein Vorleseprogramm den Tag doppelt; Sprachsteuerung trifft den Knopf über „Montag" oder „7" |
| `label-content-name-mismatch` | Profil in der schmalen Leiste (`.schmale-leiste-profil`) | Das Kürzel im Kreis („SK") steht für den Namen wie ein Bild; vorgelesen werden Name und „Profil" |

**Gemessen:**

| Was | Ergebnis |
| --- | --- |
| `npm run laufzeit -- --satz voll --axe` | 576 Läufe in 263 s, **kein Befund** (vorher 44 Befunde in 287 Läufen); nach den Fixes aus dem Review wieder ohne Befund (213 s) |
| `npm run laufzeit -- --axe` (Kernsatz, wie die CI) | 129 Läufe in 64 s, kein Befund; mit den Blättern 165 Läufe in 87 s |
| `npm run laufzeit -- --satz voll --axe` mit den Blättern | 720 Läufe in 373 s, kein Befund (nach den zwei Umbrüchen) |
| Gegenprobe gegen die App | `lang` am Lied entfernt → der Kernsatz meldet `span.prog-lied in lang="ar"` („Песня 1") |
| `npm run contrast` | vor dem Fix rot (4.43:1 für das neue Paar), danach grün; läuft jetzt als Probe in jeder Suite (`scripts/check-contrast.test.ts`, vorher nur von Hand) — mit dem alten Rot rot |
| Proben | `laufzeit-befunde.test.ts` (Sprachprüfung und axe aus ihrem Quelltext in happy-dom, Ausnahmen, Gegenprobe; Chinesisch, Japanisch und Koreanisch, deren Schrift `Intl` anders nennt als Unicode), `laufzeit-auftraege.test.ts` (Versammlungssprache, beide Richtungen in jedem Zustand), dazu die Proben der umgebauten Stellen |
| Suite / Lint / Build | 8196 Tests grün in 382 Dateien, Lint sauber (nur `Spur.tsx:112`), Build sauber |

**Nicht gemessen:** die Bedienung mit der Tastatur und was nur mit anderen Daten
erscheint (siehe „Plan senden"). Das Vorlesen mit TalkBack oder VoiceOver an
einem echten Gerät gehört nicht dazu (Betreiber: „echtes gerät als test nicht
nötig").

## Aufgenommen am 8. November 2026 (T174)

### T174 · Das Admin-Recht heißt `admin` (E4) 🏗 ✅ beide Schritte umgesetzt (8. November 2026)

**Warum:** In der Datenbank hieß das Admin-Recht `planner`, der Planer dagegen
`zuteiler`. Wer `planner` las, dachte an den Planer — bei jeder Änderung an den
Rechten eine Falle, und zum Livegang werden mehrere Admins und Planer
eingestellt. Entschieden im Gesamt-Review vom 2. November (E4), beauftragt am
8. November (Betreiber: „e4 machen").

| vorher | danach |
| --- | --- |
| `members.planner` | `members.admin` |
| `persons.planner_vorgemerkt` | `persons.admin_vorgemerkt` |
| `is_planner()` | `ist_admin()` |
| App: `planner`, `plannerVorgemerkt` | `admin`, `adminVorgemerkt` |

`zuteiler` und `darf_zuteilen()` bleiben, ebenso, was sachlich stimmt:
`reminder_log.kind = 'planner'` (die Meldung an die Planer), `notify_planners`
und `confirmations_delete_planner` (Admins und Planer), der Repo-Name.
`fsVisible` nahm ein `planner`, gemeint war „darf zuteilen": heißt jetzt
`zuteilen`.

**Schritt 1** (`supabase/migrations/20261108150000_admin-recht.sql`): die neuen
Spalten neben den alten, Werte übernommen, zwei Trigger halten beide gleich —
ältere App-Stände auf den Geräten und die Functions bis zu ihrem Ausrollen
schreiben die alten. Die 14 Richtlinien, die den Admin fragen, fragen
`ist_admin()`; `darf_zuteilen()` und `notify_planners` lesen `admin`;
`is_planner()` ist fort — gefragt haben sie nur die Richtlinien und
`abwesenheit_gruende()`, die jetzt `ist_admin()` fragt. Functions, App, Skripte
und Proben nutzen die neuen Namen (rund 140 Dateien). Die Momentaufnahme hat
Fassung 3; im Übergang wurde eine der Fassung 2 übernommen und umbenannt,
nicht verworfen — sonst hätte ein Gerät, das die neue Fassung zum ersten Mal
ohne Netz startet, nichts zu zeigen (mit Schritt 2 wieder heraus).

**Die Rückspielprobe** (`scripts/rueckspielprobe.mjs`) schrieb jede Tabelle
mit `select *`: Eine Spalte, die eine Migration angelegt hat, kam als NULL an
statt mit ihrem Standardwert, und jede Sicherung von vor E4 scheiterte
(`persons.admin_vorgemerkt`, gemessen an der Sicherung vom 8. November). Sie
schreibt jetzt nur die Spalten der Sicherung, wie PostgREST beim echten
Zurückspielen; die neue Probe `scripts/rueckspielprobe.test.ts` fährt das
Skript mit einer Sicherung von vor E4.

**Ausgerollt am 8. November** mit `f8b4e0bd` (Betreiber: „Ja, pushen"): CI
grün — Migration eingespielt, Verlauf mit allen fünf Migrationen, Katalog
gleich der Kette, acht Functions, Rauchtest; App `shell-f8b4e0b`, Laufzeit-Messung
in der CI grün. Vorher `/simplify` (vier alte Bezeichner, ein Kommentar) und
`/code-review max` (sechs Befunde, alle behoben — darunter die Rückspielprobe
unten und die Übernahme der Momentaufnahme).

**Die Migrationsprobe vergleicht nach Namen** (`katalogVergleich`, wie gegen
die Produktion): Bis hierher legte keine Migration eine Spalte an, und der
Vergleich der rohen Listen hielt auch die Stelle einer Spalte gleich. Eine
Migration hängt eine neue Spalte aber hinten an, und eine entfernte lässt eine
Lücke in der Zählung.

**Die Rechte-Wache** (`tests/rechte-nur-ueber-rechtevon.test.ts`): `admin`
heißt jetzt auch das abgeleitete Recht (`rechteVon(…).admin`). Die Wache
trennt beides; eine eigene Probe hält das fest.

**Schritt 2** (8. November, Betreiber: „mach weiter" — und nach Schritt 1
„ja ich bin weiter Admin"): `…160000_admin-recht-alte-spalten.sql` entfernt
die beiden Trigger samt Funktionen, dann `members.planner` und
`persons.planner_vorgemerkt`; `schema.sql` ohne den Übergang. Eine Sicherung
mit den alten Namen — alle bis zum 8. November, auch die aus dem Übergang mit
beiden — spielt `zurueckspielen.mjs` unter den neuen zurück (`UMBENANNT`,
`aufHeutigeSpalten` — bis zum 13. November `alteNamenUebernehmen`; die
Rückspielprobe ebenso): Sonst hielte es `planner`
für eine fremde, gefüllte Spalte und bräche ab, und mit ihr ginge das Recht
verloren. Gemessen an der Sicherung vom 8. November: alle Tabellen gleich.
Die Übergangsprobe prüft jetzt die ganze Kette — ein Bestand von vor E4
durch beide Migrationen, das Recht bleibt, die alten Namen sind fort. Die
Übernahme der Momentaufnahme Fassung 2 ist wieder heraus (alle Geräte haben
neu geladen). Die Suite fand dabei einen Rest, den Schritt 1 nicht umbenannt
hatte, weil der Trigger ihn auffing: `supabase/geraete-fehler-rechte.test.ts`
legte Konten mit `planner` an. Außerhalb des Repos liest
`nws-export/neuaufbau-werkzeug/startstand-setzen.mjs` jetzt `admin`.

**Ausgerollt am 8. November** mit `815a58b6` (Betreiber: „Ja, pushen"): CI
grün — Migration 6 eingespielt, Verlauf mit allen sechs Migrationen, Katalog
gleich der Kette, Functions aktiv, Rauchtest; App `shell-815a58b`,
Laufzeit-Messung in der CI grün.

Danach offen: die Mitgliedsrechte-Probe (fährt der Betreiber) — mit den
Testern melden sich zum ersten Mal andere an.

## Aufgenommen am 13. November 2026 — Durchsicht der ganzen App (T175–T184)

Am 13. November ging die ganze App noch einmal durch (Betreiber: „schau dir
die ganze app nochmal an … abläufe, die UI und alles andere"): gelesen, per
Laufzeit-Messung gemessen (720 Läufe ohne Befund) und im Browser durchgespielt.
Kein kritischer Fehler; acht Befunde (Nr. 1–8), acht Vorschläge zu Abläufen
(V1–V8) und fünf Ideen für Neues.

Beauftragt (Betreiber: „1-4, 6, 7 fixen. zusammenkunftszeiten sollten auch im
vorraus änderbar sein"): Nr. 1, 3, 4, 6 und 7 sind **T175–T179** und
umgesetzt. Nr. 2 ist herausgenommen („sollten wir zusammen klären") und steht
mit V1, V4, V8 und der Zahl am App-Symbol als **T180–T184** in der Liste.
Am selben Abend umgesetzt (Betreiber: „wir machen mit der umsetzung der todos
weiter"): T181, T182 und T184. Am 14. November entschieden: T183 bleibt ohne
Ansicht in der App (Betreiber: „nichts in der app"), und die Absagen aus einer
Abwesenheit gehen als **ein** Push je Planer hinaus („ein push je planer") —
umgesetzt am selben Tag. Am selben Tag besprochen und umgesetzt: T180 (die
offene App lädt bei der Rückkehr still nach, Betreiber: „Ja, so umsetzen"),
ausgerollt mit `757b7098`.

**Nicht beauftragt** und deshalb keine Aufgabe: Nr. 5 (wer beim Verkleinern
eines Dienstes am wegfallenden Platz stand, verliert die Aufgabe ohne Meldung
und bleibt in den Daten stehen), Nr. 8 (die Woche 28.12.–3.1. braucht bei
320 px drei Zeilen in der Überschrift), V2 (Automatik und „Plan senden" für
mehrere Wochen auf einmal), V3 (nach dem Zuteilen zum nächsten offenen Platz
springen), V5 (wird eine Zusammenkunft nach „Plan senden" verlegt oder abgesagt,
die Eingeteilten benachrichtigen), V6 (den Saal auf dem Start erklären), V7
(unter „Freie Plätze" „für …" vor den Namen), dazu die Ideen „Zuletzt geändert
von" je Woche, wiederkehrende Abwesenheit, Aufgaben als Kalenderdatei und
Verknüpfungen am App-Symbol.

**Stand:** T175–T179 sind umgesetzt und geprüft (alle Proben, Lint,
Typprüfung, Build, Laufzeit-Messung; im Browser auf der Entwicklerseite),
danach durch `/simplify` und `/code-review max` gegangen (zehn Befunde, acht
behoben, zwei entschieden — siehe T176 und T180) und am 13. November
committet (`114c485d`), **gepusht und ausgerollt** (Betreiber: „Ja, pushen").
Der Lauf der CI hat zwei Migrationen
(`20261113100000_tagebuch-umbenennen.sql`, `20261113110000_zeiten-ab.sql`) und
die Functions in die Produktion gebracht — geändert waren `substitute`,
`send-plan`, `send-reminders` und `tauschen`, dazu die geteilten Module
(`planung.ts`, `zuteilungen.ts`, `push.ts`), über die auch die übrigen neu
hinausgingen — und danach das Frontend (`shell-114c485`). Nachgemessen mit
`node scripts/ausrollen-pruefen.mjs`: alle 8 Migrationen eingespielt, der
Katalog gleicht der Folge der Migrationen, alle 8 Functions aktiv, der
Rauchtest besteht. Offen bleibt die eine Probe, die nur am echten Gerät geht
(T175).

**Stand T181, T182, T184:** umgesetzt und geprüft, danach durch `/simplify`
(sieben Funde eingebaut: die vorhandene Was-und-Wann-Zeile `AngebotText` statt
einer neuen, ein Helfer `mitFreienPlaetzen` für Freigeben samt Zusagen, zwei
überflüssige Optionen weg, die Zahl am Symbol liest Konten und Personen in
einem Zug, ohne VAPID-Schlüssel wird nicht gezählt) und `/code-review max`
(elf Funde, neun behoben — einer davon nach der Entscheidung des Betreibers am
14. November —, zwei begründet verworfen):

- **Behoben:** Die Functions zählten die Zahl am Symbol mit dem UTC-Tag des
  Servers, die App mit dem Kalendertag des Geräts — nach Mitternacht stand im
  Push eine Aufgabe von gestern mit. `send-plan` und `tauschen` zählen jetzt mit
  dem Tag des Planers bzw. des Geräts. Dazu: keine Zählung für Empfänger ohne
  Push-Abo; Treffpunkte nur neben einer Programmwoche, wie in der App; das
  Setzen der Zahl kann weder die Meldung noch die App zu Fall bringen; die
  Probe „Plan senden liest nur die Woche" sagt wieder, was gilt, und merkt,
  wenn ein Wochenfilter fehlt (die Attrappe führt eine Woche Archiv); ein
  gemeinsamer Hook `useKuenftigePlaetze` statt zweier Abschriften; der
  Abschnitt im Abwesenheits-Blatt heißt nach seiner Überschrift.
- **Verworfen:** Am selben Tag steht ein Platz der Zusammenkunft vor einem
  Treffpunkt, auch wenn dieser früher ist — die Liste kennt nur den Tag, und
  die Uhrzeit aus dem Anzeigetext zurückzulesen war schon zweimal der Fehler
  (T32, T33); „Meine Aufgaben" ordnet seit jeher so. Und: Plätze einer
  ausgefallenen Zusammenkunft werden nicht frei — sie ruhen, wie bei Absage
  und Erinnerung; das Handbuch sagt es.
- **Entschieden und behoben (Betreiber, 14. November: „ein push je planer"):**
  Sagte jemand mit der Abwesenheit mehrere Aufgaben ab, ging je Aufgabe ein
  Push an jeden Planer. Jetzt meldet die App alle in einem Aufruf
  (`declineTask` mit `ids`), und `substitute` schickt je Empfänger **einen**
  Push mit allen seinen Plätzen: vorn der Name, dann je Platz Termin und
  Aufgabe — gekürzt wird ein zu langer Rumpf hinten, der Name bleibt. Die
  Glocke führt weiter je Aufgabe eine Zeile, jede mit dem Sprung in ihre Woche.
  Wer nur von einem Platz erfährt (die Gruppe beim Treffpunkt), bekommt die
  Meldung für einen wie bisher. Ein Platz, der inzwischen nicht mehr der eigene
  ist, fällt für sich heraus (`abgewiesen` in der Antwort), und die App lädt
  nach; eine ältere App, die noch je Platz `taskKey` schickt, geht weiter.

Je Fix eine Probe und eine Sabotage dagegen — elf, alle rot; mit denen vom
Bauen sind es 45, für die Sammel-Absage 19 weitere, ebenfalls alle rot. Eine
Sabotage blieb dabei grün: Die Prüfung auf `clearAppBadge` im Service Worker
war neben dem `try` doppelt und ist weg.

Die Sammel-Absage ging danach (Betreiber: „Ja, beides") durch `/simplify`
(vier Funde eingebaut: die Regel „Hilfsdienst ohne Push" steht einmal
(`perPush`, die Prüfung je Platz liefert gleich die Meldung), die doppelte
Abo-Form in `substitute/index.ts` ist weg, im Reducer stehen Name und Nachricht
getrennt wie in der Function, und die Proben schalten den Versand über einen
Helfer ein) und `/code-review max`. **Behoben:** Offline nahm die
App nichts an, das Abwesenheits-Blatt meldete trotzdem „Abgesagt: N" und
überdeckte damit den Hinweis „Offline — Änderungen sind erst wieder online
möglich" — seit T181, im Review davor übersehen. Jetzt sagt es offline nur
das und bleibt offen. **Entschieden (Betreiber, 14. November):** Sagt jemand
mit der Abwesenheit mehrere Hilfsdienste ab, geht weiter je Dienst ein
„Ersatz gesucht" an alle Qualifizierten („bleibt so") — jedes Gesuch lässt
sich für sich übernehmen. Und eine lange Abwesenheit schreibt weiter je
Aufgabe eine Zeile in die Glocke jedes Planers („keine sammelzeile"), auch
wenn sie ab gut 50 dort alles andere verdrängen (`NOTIF_LIMIT`).

Am 14. November committet (`c330ddc2`), **gepusht und ausgerollt** (Betreiber:
„du kannst pushen"). Der Lauf der CI war grün: keine Migration, die Functions
— geändert waren `substitute`, `send-plan`, `send-reminders` und `tauschen`,
dazu `_shared/push.ts` und `_shared/app-zahl.ts` —, danach das Frontend
(`shell-c330ddc`); die Laufzeit-Messung der CI ebenso. Nachgemessen mit
`node scripts/ausrollen-pruefen.mjs`: alle 8 Migrationen eingespielt, der
Katalog gleicht der Folge der Migrationen, alle 8 Functions aktiv, der
Rauchtest besteht. Offen bleibt, was nur am echten Gerät geht: die Zahl am
App-Symbol (T184) und der Push einer Absage (T175), jetzt auch als
Sammelmeldung.

### T175 · Eine Absage erreicht die, die planen — per Push, und beim Treffpunkt auch die Gruppe 🔧 ✅ umgesetzt (13. November 2026)

**Befund (Nr. 1):** „Der Planer erfährt es sofort und gibt die Aufgabe jemand
anderem", sagt das Blatt beim Absagen. Geschrieben wurde aber nur eine Zeile
in die Glocke von Admin und Planern (`notify_planners`), ohne Push — erfahren
hat es, wer zufällig die App öffnete. Und wer als Gruppenaufseher den
Treffpunkt seiner Gruppe geplant hatte, bekam gar nichts.

**Umgesetzt:** Die Absage meldet jetzt die Edge Function `substitute` (Aufruf
`absage`, `supabase/functions/substitute/absage.ts`):

- **Wer es erfährt:** Admin und Planer; bei einem Gruppentreffpunkt dazu
  Aufseher und Gehilfe dieser Gruppe. Ihr Tipp auf die Mitteilung führt beim
  Treffpunkt ins Planen (`ZielLage.gruppe`).
- **Push** bei Programmpunkten, dem Ratgeber und Treffpunkten — mit Aufgabe,
  Termin, Name und der Nachricht an den Planer, in der Sprache des Geräts.
  Bei einem Hilfsdienst sucht die App selbst Ersatz, dort bleibt es bei der
  Zeile in der Glocke. Der Absagende bekommt nichts.
- **Wer melden darf:** nur, wer an dem Platz steht (geprüft an der Woche in
  der Datenbank), nicht für Vergangenes, nicht für eine ausgefallene
  Zusammenkunft. Die Nachricht ist auf 200 Zeichen begrenzt.
- Die App ruft sie aus `persist.ts` (`declineTask` → `absageMelden`); ihr
  eigenes Verteilen der Absage entfällt. `notify_planners` bleibt für Geräte
  mit altem Stand.

**Geprüft:** `supabase/functions/_test/substitute-absage.test.ts` (wer es
erfährt, auf welchem Weg, was nicht gehen darf; je Regel eine Sabotage),
dazu `persist.test.ts`, `data-save.test.ts`, `mitteilungen.test.ts`. Nicht im
Browser: Die Entwicklerseite hat keine Datenbank. **Am echten Gerät noch nicht
gesehen** — ausgerollt ist seit dem 13. November; einmal absagen und den Push
beim Planer ansehen.

### T176 · Zusammenkunftszeiten mit Stichtag — auch im Voraus 🏗 ✅ umgesetzt (13. November 2026)

**Befund (Nr. 3):** Wochentag und Uhrzeit einer Zusammenkunft galten sofort
und für jede Woche zugleich. Eine Änderung datierte auch die vergangenen
Wochen um (die Auswertung zählte sie am neuen Tag), und ein Wechsel zum
Jahresanfang ließ sich nicht vorbereiten. Das Blatt schrieb beim ersten Tipp.
Betreiber: „zusammenkunftszeiten sollten auch im vorraus änderbar sein".

**Umgesetzt:**

- **Modell:** Je Zusammenkunft eine Grundzeit und ihre Wechsel
  (`MeetingTime.spaeter`, je Wechsel der Montag der ersten Woche, Wochentag,
  Uhrzeit). In der Datenbank die neue Spalte `congregations.zeiten_ab`
  (jsonb); die vier bisherigen Spalten sind die Zeit vor dem ersten Wechsel.
  Der Stichtag ist die **Woche**, kein Kalendertag — das Programm kennt nur
  Wochen.
- **Eine Stelle fragt:** `zeitDerWoche` (`_shared/planung.ts`) — die App über
  `regelzeit`/`meetingOffset`/`meetingTime`, die Functions über
  `terminDerWoche` (Tag und Uhrzeit samt Abweichung der Woche in einem), die
  Wartungsskripte direkt. Erinnerungen, „Plan senden", Einspringen, Absagen
  und Tauschen rechnen damit je Woche; ebenso Countdown, Zeitleiste,
  Abwesenheiten, Druck, Auswertung und die Anwesenheit.
- **Blatt** (Einstellungen → „Unter der Woche" / „Am Wochenende"): Wochentag,
  Uhrzeit und „Gilt ab der Woche" (die laufende und die 51 danach). Erst
  „Übernehmen" trägt ein, „Abbrechen" verwirft. Die Wochen davor bleiben, wie
  sie sind — auch bei „ab dieser Woche". Darunter stehen die geplanten
  Änderungen, jede lässt sich streichen (mit Rückfrage).
- **Zeile der Einstellungen:** rechts, was in der laufenden Woche gilt;
  darunter der nächste Wechsel („ab Do., 7. Januar · 19:30").
- **Endzeiten** der schon geholten Wochen wandern je Woche mit; eine neu
  geholte Woche bekommt ihr Ende aus der Uhrzeit, die in ihr gilt.
- **Wache:** `tests/zeit-je-woche.test.ts` lässt niemanden die Grundzeit
  direkt lesen (`zeiten[tab].wd`) — so stand der Fehler an vier Stellen, als
  der Wechsel dazukam.

**Geprüft:** `src/data/zeit-wechsel.test.ts` (Rechenregeln, Spalten,
Endzeiten, Jahreswechsel), `EinstellungenScreen.test.tsx` (Blatt und Zeilen),
je Function eine Probe mit Wechsel samt Gegenprobe (sieben Stellen, jede mit
Sabotage rot), Laden und Speichern. Im Browser auf der Entwicklerseite:
eintragen, streichen, die Wirkung im Programm (diese Woche Sonntag 10:00,
nächste Samstag 18:00, das Ende wandert mit), 320 px bei Stufe 1,45 auf
Russisch, Desktop auf Arabisch.

**Nicht enthalten:** Wer schon benachrichtigt ist, erfährt die Änderung nicht
von selbst — alte Mitteilungen nennen weiter den alten Termin (das Blatt sagt
es). Das wäre V5. Und zurück in die Vergangenheit lässt sich kein Wechsel
eintragen: Fällt ein falsch eingetragener Tag erst in der Woche danach auf,
behält die vergangene Woche ihn (Review, Befund 2). **Entschieden am
13. November** (Betreiber: „nein, nicht vergangene woche anbieten"): Das Blatt
bietet nur die laufende und künftige Wochen an.

**Aus `/simplify` und dem Review vom selben Tag:** Tag und Uhrzeit einer Woche
holen die Functions an einer Stelle (`terminDerWoche`, vorher sieben
Abschriften aus drei Aufrufen). Eine Sicherung von vor dem 13. November kennt
die Spalte `zeiten_ab` nicht und meint „keine Wechsel":
`versammlung-auf-sicherung.mjs` hätte beim Zurücksetzen auf den Stand vor der
Beta die Grundzeit zurückgeholt und einen in der Beta eingetragenen Wechsel
stehen lassen — `aufHeutigeSpalten` in `zurueckspielen.mjs` gibt der alten
Sicherung jetzt die leere Liste mit (`SEITHER`), gegen PGlite gemessen samt
Gegenprobe.

### T177 · Eine umbenannte Person wird von „Plan senden" nicht noch einmal gemeldet 🔧 ✅ umgesetzt (13. November 2026)

**Befund (Nr. 4, per Probe belegt):** Das Versand-Tagebuch (`assignment_log`)
hängt an Platz und Name. Nach einer Umbenennung galten gesendete, noch
unbestätigte Plätze als ungesendet — das nächste „Plan senden" hätte sie ein
zweites Mal gemeldet (vorher 0, nachher 1 zu senden), und „weiß Bescheid" war
weg.

**Umgesetzt:** In der Datenbank zieht ein Trigger an `persons` das Tagebuch
nach (`tagebuch_umbenennen`, Migration `20261113100000`): Die Einträge der
Person — über ihre Id, ohne Id über den alten Namen — tragen danach den neuen
Namen. Doppelte eigene Einträge zu einem Platz fallen dabei zusammen (der
jüngste bleibt), und ein Eintrag, der dort schon unter dem neuen Namen stand,
weicht dem ihren. In der App wandern
`sentLog` und der Haken „persönlich Bescheid gegeben" im selben Schritt mit
(`tagebuchUmbenannt`), ohne Nachladen.

**Geprüft:** `supabase/tagebuch-umbenennen.test.ts` gegen PGlite (acht Fälle,
auch die Namensvetterin einer anderen Versammlung und Einträge ohne Id),
`src/app/umbenennen-tagebuch.test.ts`.

**Gilt ab dem Ausrollen:** Wer davor umbenannt wurde, steht im Tagebuch
weiter unter dem alten Namen.

### T178 · Ein Hilfsdienst lässt sich umbenennen ⚡ ✅ umgesetzt (13. November 2026)

**Befund (Nr. 6):** Einen Dienst umbenennen ging nur über Entfernen und neu
Anlegen — das kostete seine Plätze in allen Wochen und alle Freigaben, bei
Saal- und Zoom-Ordner auch das Recht, Anwesende einzutragen (es hängt an den
Schlüsseln `saal` und `zoom`).

**Umgesetzt:** Das Blatt des Dienstes hat ein Feld „Name". Übernommen wird
beim Schließen, wie bei den Gruppen — beide Blätter teilen sich das Feld
(`useNamensFeld`); ein leerer oder schon vergebener Name wird mit Hinweis
abgewiesen. Der Schlüssel bleibt — damit Plätze, Freigaben
und Rechte —, geschrieben wird nur die Spalte `name` (`renameService`). Die
Listen sortieren sich nach dem neuen Namen.

**Geprüft:** `HilfsdienstBlatt.test.tsx`, `reducer.test.ts`, `persist.test.ts`;
im Browser umbenannt und einen vergebenen Namen versucht.

### T179 · Eine Push-Meldung wird gekürzt, statt gar nicht anzukommen ⚡ ✅ umgesetzt (13. November 2026)

**Befund (Nr. 7, gerechnet):** Die Sammelmeldung „nicht erreichbar" an die
Planer zählt alle Namen auf. Über rund 4 KB lehnt der Push-Dienst ab — dann
käme gar nichts, und das droht ab etwa 40 Einträgen, also gerade zum Livegang
mit wenigen Konten.

**Umgesetzt:** `pushNutzlast` (`_shared/push.ts`) hält jede Meldung unter
3000 Bytes: gekürzt wird der Text am letzten „ · " und mit „ …" beendet;
Titel, Ziel und Kennung bleiben ganz. Die Glocke führt weiter die ganze Liste.

**Geprüft:** `_test/push.test.ts` (auch mehrbytige Schrift). Nicht gegen einen
echten Push-Dienst gemessen.

### T180 · Die offene App lädt nicht nach 🔧 ✅ umgesetzt (14. November 2026)

**Befund (Nr. 2):** Neu geladen wird nur beim Start, nach einem Push-Tipp,
beim Öffnen der Mitteilungen, nach „Plan senden" und bei einem
Schreibkonflikt (`store.tsx`). Wer die App im Hintergrund offen lässt, sieht
den alten Stand: neue Aufgaben, Zusagen, Abwesenheiten, auch die Zahl an der
Glocke. Einen Knopf „Aktualisieren" gibt es nicht.

**Warum offen:** Es berührt eine Entscheidung vom 25. September („Laden je
Konto einmal") — damals lud die App bei jedem Fokus sichtbar neu, weil
`auth-js` bei jedem Tab-Wechsel `SIGNED_IN` meldet. Sie trägt gegen das
sichtbare Neuladen; ein stilles, gedrosseltes Nachladen fehlt seither.
Betreiber am 13. November: „sollten wir zusammen klären" — und auf Nachfrage:
„ja erst besprechen". Umgesetzt wird nichts davon ohne dieses Gespräch.

**Zu klären:** wann nachgeladen wird (Rückkehr in die App, höchstens alle
paar Minuten; ein Knopf oder eine Geste; laufend über Realtime), was dabei
nicht geschehen darf (ein offenes Blatt schließen, Getipptes verwerfen, die
Ansicht springen lassen, einen Schreibkonflikt auslösen) und was mit dem
Stand geschieht, der noch auf dem Weg zur Datenbank ist.

**Dazu aus dem Review vom 13. November (Befund 3):** Ein veralteter Stand
schreibt auch. Die Zusammenkunftszeiten gehen als Ganzes hinaus (Grundzeit und
Wechsel beider Zusammenkünfte) — ändert ein Admin eine Zeit, dessen App seit
Tagen offen liegt, überschreibt er still den Wechsel, den ein anderer
inzwischen geplant hat. Für die Grundzeit galt das schon immer.

**Besprochen (14. November):** vier Wege — still nachladen bei der Rückkehr,
ein Knopf oder eine Geste, ein Live-Abgleich (Realtime), ein Takt im
Vordergrund. Empfohlen und vom Betreiber angenommen („Ja, so umsetzen"): der
erste. Der stille Ladeweg war schon da und im Einsatz (Push-Tipp, Glocke,
„Plan senden", Konflikt) und sichert fast alles: kein Startbild, eine selbst
gewählte Woche bleibt, das Blatt beim Öffnen kommt nicht noch einmal, ein
offener Platz meint dieselbe Woche, Wartendes geht vorher hinaus, und was
während des Ladens gespeichert wird, lädt die App noch einmal nach. Das eine
echte Risiko: Was **während** des Ladens getippt und noch nicht gespeichert
ist, verwirft das Einspielen mit Absicht (`wartendesVerwerfen`) — im Blatt für
Name oder Saal der Versammlung geht jeder Buchstabe sofort in den Zustand.
Befund 3 bleibt ohne eigenen Schutz: Mit dem Nachladen bei der Rückkehr träfe
er nur noch eine App, die die ganze Zeit im Vordergrund stand, bei einer
Änderung, die etwa einmal im Jahr vorkommt. Kein Knopf, kein Live-Abgleich
(rund zwei Dutzend Tabellen, und am Handy reißt die Verbindung im Hintergrund
ohnehin ab), kein Takt (mitten in der Arbeit ist ein Nachladen am
riskantesten).

**Umgesetzt** (`useNachladenBeiRueckkehr`, in `AppShell`): Wird die Seite
wieder sichtbar (am Handy aus einer anderen App, am Computer zurück in den
Tab) oder bekommt das Fenster den Fokus zurück, und begann das letzte Laden
vor mindestens fünf Minuten (`letztesLadenBegann` in `hydrate.ts` — der
Beginn, nicht der Erfolg: Ein laufendes Laden zählt mit, ein gescheitertes
wird nicht bei jedem Wechsel wiederholt), lädt die App still nach. Dieselbe
Frist und dieselbe Rücksicht wie die Prüfung auf eine neue Fassung
(`lib/version.ts`).

- Nicht, solange ein Blatt offen ist (`blattOffen` in `useBackDismiss.ts`:
  Sheet, Menü, Film) oder ein Feld zum Tippen den Fokus hat — dann holt sie es
  nach, sobald das Blatt zu ist (`nachDemSchliessen`) oder das Feld verlassen.
  Eine Unteransicht hält nichts auf: Ein Personen-Detail soll den frischen
  Stand zeigen.
- Nicht ohne Konto, nicht während die App noch lädt, nicht ohne Netz und nicht
  über dem letzten Stand (dort lädt `store.tsx`, sobald das Netz zurück ist).
- Scheitert es, sagt es nichts (`ohneHinweis`); die nächste Rückkehr versucht
  es wieder.
- Auf die Anmelde-Meldung von supabase-js hört es nicht — der Fehler vom
  25. September kommt so nicht wieder.
- Handbücher: Verkündiger unter „Wie du von einer Zuteilung erfährst" (das
  Blatt zum Bestätigen kommt erst beim nächsten Start), Planer unter „Planen".

**Geprüft:** `nachladen-bei-rueckkehr.test.tsx` (15 Fälle, mit dem echten
Verlauf von jsdom für das offene Blatt) und vier Fälle in `hydrate.test.ts`;
je Regel eine Sabotage, 18, alle rot. Suite, Typprüfung, Lint, Build und die
Laufzeit-Messung (Kernsatz mit axe) grün; im Browser auf der Entwicklerseite
die Rückkehr nachgestellt und ein Blatt geöffnet und geschlossen, ohne Fehler
— das Nachladen selbst zeigt sie nicht (kein Konto, keine Datenbank).

**Review** (Betreiber: „Ja, beides"): `/simplify` und `/code-review max`
fanden im Verhalten nichts. Die neuen Kommentare trugen Datum und Verlauf —
bereinigt; der zur Frist begründet sie jetzt selbst, statt eine Gleichheit mit
`lib/version.ts` zu behaupten, die nichts hält. Verworfen: Wer in den
Sekunden eines schon laufenden Nachladens tippt, verliert das Getippte —
dasselbe Fenster hat jedes stille Laden, und nicht einzuspielen wäre
schlimmer (die Stände der Wochen setzt schon das Lesen). Nicht bereinigt
(Betreiber: „nein nicht nötig"): 54 Zeilen mit Datum oder Verlauf aus
`114c485d` und `c330ddc2`.

**Ausgerollt** am 14. November (`757b7098`, Betreiber: „ja"): Der Lauf der CI
war grün — nur das Frontend (`shell-757b709`) —, die Laufzeit-Messung der CI
ebenso; `node scripts/ausrollen-pruefen.mjs` danach ohne Befund. Offen bleibt
der Blick am echten Gerät.

### T181 · Abwesenheit eintragen: die eigenen Aufgaben in der Zeit zeigen und die Absage anbieten 🔧 ✅ umgesetzt (13. November 2026)

**Vorschlag (V1; Betreiber: „klingt gut"):** Wer eine Abwesenheit einträgt,
liest heute nur „Bestehende Zuteilungen sehen die Planer als Konflikt" — der
Planer muss es selbst bemerken. Besser: gleich die eigenen Zuteilungen
zeigen, die in den Zeitraum fallen, und die Absage dort anbieten (ein Tipp je
Aufgabe oder alle zusammen). Seit T175 erfährt der Planer die Absage per Push.

**Entschieden (Betreiber, 13. November):** Trägt der Admin für jemand anderen
ein, bietet das Blatt an, die Plätze **freizugeben** („Plätze freigeben").
Hilfsdienste lösen bei der eigenen Absage „Ersatz gesucht" aus — es ist
dieselbe Absage wie im Absage-Blatt.

**Umgesetzt:** Unter Kalender und Grund steht **In dieser Zeit eingeteilt**:
die künftigen Aufgaben im gewählten Zeitraum, jede mit Schalter, alle
eingeschaltet (wer weg ist, kann sie nicht wahrnehmen). Mit dem Eintragen
sagt die eigene Person ab (`declineTask` mit allen Aufgaben in einem Zug —
wer plant, bekommt dafür **einen** Push, Betreiber am 14. November: „ein push
je planer"; die Mitteilungen dazu gelten als beantwortet — `useAlsBeantwortet`,
jetzt auch im Absage-Blatt);
für eine andere Person gibt der Admin frei (`plaetzeFreigeben`, wer davon
wusste, bekommt „Zuteilung zurückgezogen"). Schon Abgesagtes erscheint bei
der eigenen Person nicht noch einmal. Die Meldung danach nennt die Zahl
(„Abwesenheit eingetragen · Abgesagt: 2"). Sechs Texte in zwölf Sprachen.
`src/components/AbwesenheitBlatt.tsx`.

**Geprüft:** `abwesenheit-eintragen.test.tsx` (sechs neue Fälle, je Regel eine
Sabotage), im Browser auf der Entwicklerseite (eigene Person: drei Aufgaben,
eine ausgeschaltet, „Abgesagt: 2"; Admin für Simon: „Freigeben"; 320 px bei
Stufe 1,45 ohne Überstand).

### T182 · Wer etwas nicht mehr macht: seine künftigen Plätze werden frei 🏗 ✅ umgesetzt (13. November 2026)

**Vorschlag (V4), vom Betreiber erweitert:** „V4 ist wichtig, vor allem, was
passiert, wenn eine person einen bestimmten dienst oder aufgabe nicht mehr
macht, wie z.b. mikrodienst. dann sollten die nun ‚falsch' besetzten plätze
frei werden und müssen neu verplant werden."

Heute: Wird eine Person entfernt, bleiben ihre Zuteilungen als Text in den
Wochen stehen und sehen besetzt aus. Nimmt der Admin ihr einen Bereich (etwa
die Mikrofone), bleibt sie in den schon geplanten Wochen an diesen Plätzen
stehen — sichtbar erst als Konflikt beim Planen, wenn überhaupt.

**Gewünscht:** In beiden Fällen werden die **künftigen** Plätze frei, die
nicht mehr passen, und der Planer sieht, dass neu zu verplanen ist.
Vergangenes bleibt, wie es war.

**Zu klären beim Umsetzen:** ob vor dem Leeren gefragt wird („3 Plätze werden
frei") oder danach gemeldet; ob der Betroffene eine Mitteilung bekommt, wenn
der Plan schon gesendet war (heute meldet „Plan senden" den Entzug); was mit
Plätzen geschieht, die nur über den Namen geführt sind; und ob dasselbe für
Rolle und Geschlecht gilt (wer kein Ältester mehr ist, steht noch als
Vorsitzender da).

**Entschieden (Betreiber, 13. November):** „Vorher fragen, mit Wahl" — und
„passt nicht mehr" heißt: „Wie das Zuteilungsblatt" (Bereich, Rolle am
Redner-Platz, Geschlecht; der Vorsitz hängt am Bereich, nicht an der Rolle).

**Umgesetzt:** Schaltet der Admin einen Bereich ab (bei der Person oder in der
Liste eines Hilfsdienstes), ändert Rolle oder Geschlecht, und die Person
steht an künftigen Plätzen, die danach nicht mehr passen, fragt das Blatt
**Plätze freigeben?** mit der Liste: **Plätze freigeben** (Änderung und
Freigabe), **Stehen lassen** (nur die Änderung, etwa wenn jemand den Dezember
noch macht), **Abbrechen**. Wer etwas dazubekommt, verliert nichts — dann kommt
keine Frage. Beim **Entfernen** fragt dasselbe Blatt statt der zwei Tipps,
sobald künftige Plätze da sind.

- Die Regel steht einmal: `passtAufPlatz` (`data/planung/eignung.ts`), aus
  `kandidaten` herausgelöst — das Zuteilungsblatt filtert damit, und
  `nichtMehrPassend` (`data/freiwerden.ts`) fragt sie für jeden künftigen Platz.
- Künftig = nicht vorbei, tagesgenau wie unter „Meine Aufgaben"; ausgefallene
  Zusammenkünfte ruhen (`eachAssignedSlot`). Plätze nur mit Namen gehören der
  Person über den Namen, wie überall.
- Freigeben (`plaetzeFreigeben`) leert nur, was der Person noch gehört; der
  Redner-Platz geht zurück auf „Gastredner", wie „Entfernen" im Blatt. Die
  Zusagen der Plätze verfallen. Wer davon wusste, bekommt „Zuteilung
  zurückgezogen" (`entzogeneAller`) — **außer beim Entfernen**: `removePerson`
  steht seitdem in `OHNE_ENTZUG`, die Person geht samt Konto.
- Treffpunkt-Leitungen gehören dazu (Bereich `treffpunkt`), auch beim
  Gruppenbesuch-Plan wählt dieselbe Regel (`leitetTreffpunkte`).
- Acht Texte in zwölf Sprachen; Handbuch für Planer: „Wer etwas nicht mehr macht".

**Nicht umgesetzt:** Gruppenbesuche (der Besucher bleibt eingetragen, nur seine
Treffpunkt-Leitungen werden frei), vorgemerkte Vorträge aus dem Vortragsplan
(sie kommen aus der Datei des Planungsprogramms) und ein gelöster Haushalt
(`setFamily` — ein Paar, das danach nicht mehr passt, zeigt die Planung schon
heute als Konflikt).

**Geprüft:** `data/freiwerden.test.ts` (19 Fälle), `app/plaetze-freigeben.test.ts`,
zwei Fälle in `persist.test.ts` (Entzug beim Freigeben ja, beim Entfernen nein),
`personen/freiwerden-blatt.test.tsx`, ein Fall in `HilfsdienstBlatt.test.tsx` —
je Regel eine Sabotage, 17 insgesamt, alle rot. Im Browser: Simon, Mikrofone
aus → zwei Plätze, „Freigegebene Plätze: 2"; Entfernen → fünf Plätze samt
Treffpunkt; 320 px bei Stufe 1,45 auf Arabisch ohne Überstand.

### T183 · Betriebszustand für den Admin in der App 🔧 ✅ entschieden: nichts in der App (14. November 2026)

**Vorschlag (V8; Betreiber: „schauen wir uns mal an"):** Wann der letzte
Erinnerungslauf war und was er verschickt hat, Push-Fehler, die
Fehlermeldungen von den Geräten (T171), der Stand der Sicherung — das alles
ist heute nur per Skript oder Log sichtbar. Eine Karte für den Admin in den
Einstellungen könnte es zeigen.

**Erst ansehen:** was davon in der Datenbank steht und per RLS lesbar wäre
(`reminder_log`, `geraete_fehler` liest bisher nur das Skript mit dem
Dienstschlüssel), und was ein Admin damit anfangen kann.

**Angesehen (13. November):**

| Was | Wo es steht | Für den Admin lesbar? |
| --- | --- | --- |
| Fehlermeldungen der Geräte (T171) | `geraete_fehler` | **ja** — `geraete_fehler_select` lässt den Admin lesen; es fehlt nur die Ansicht |
| Letzter Erinnerungslauf | nirgends — `reminder_log` nennt nur, wer an welchem Tag erinnert wurde (RLS ohne Richtlinie, also für niemanden); ein Lauf ohne Fälliges hinterlässt nichts | nein |
| Push-Fehler | nirgends — `zustellen` zählt gesendet/abgelaufen/fehlgeschlagen, das steht nur im Protokoll der Function | nein |
| Wer Push hat | `push_subscriptions` — RLS: nur die eigenen | nein |
| Stand der Sicherung | nur auf dem Rechner des Betreibers (`scripts/sicherung.mjs`, Aufgabenplanung) | nein |

Was ein Admin damit anfangen kann: Handeln kann bei allen fünf nur der
Betreiber (Fehler beheben, Cron prüfen, Sicherung anstoßen). Der Admin sieht
höchstens, **dass** etwas nicht stimmt, und sagt es weiter.

**Vorschläge zur Wahl:**

1. **Nur die Fehlermeldungen** — eine Karte „Fehler der Geräte" in den
   Einstellungen (Anzahl der letzten 7 Tage, die letzten fünf mit Zeit,
   Bildschirm und Meldung). Ohne Änderung an Datenbank und Functions.
2. **Dazu eine Tabelle der Läufe** (`betrieb_laeufe`: Art, Zeit, Zahlen) —
   `send-reminders` trägt je Lauf ein (gesendet, abgelaufen, fehlgeschlagen),
   `sicherung.mjs` nach jeder Sicherung (Zeit, Größe); lesbar für den Admin.
   Eine Migration, zwei Schreibstellen, eine Karte.
3. **Nichts in der App** — der Betreiber liest weiter per Skript
   (`geraete-fehler.mjs`, `ausrollen-pruefen.mjs`) und Protokoll.

**Entschieden (Betreiber, 14. November): Vorschlag 3, „nichts in der app".**
An Datenbank, Functions und App ändert sich nichts; der Betriebszustand bleibt
Sache des Betreibers und seiner Skripte.

### T184 · Zahl am App-Symbol für offene Bestätigungen 🔧 ✅ umgesetzt (13. November 2026)

**Idee (Betreiber: „das finde ich auch gut"):** Am Symbol der installierten
App steht, wie viele Zuteilungen noch auf eine Antwort warten
(`navigator.setAppBadge`). Sie müsste auch stimmen, wenn die App zu ist — der
Service Worker setzt sie dann beim Push, die App beim Öffnen und nach jeder
Zusage.

**Vorher messen:** was Android (Chrome) und iOS (installierte Web-App) davon
anzeigen — iOS zeigt die Zahl nur mit erlaubten Mitteilungen, Android je nach
Startbildschirm nur einen Punkt. Hängt mit T180 zusammen: Eine Zahl, die erst
beim nächsten Start nachzieht, wäre schlechter als keine.

**Entschieden (Betreiber, 13. November):** „Ja, Zahl im Push" — sie soll auch
bei geschlossener App stimmen.

**Umgesetzt:**

- **Die App** setzt die Zahl beim Laden und nach jeder Antwort
  (`useAppSymbolZahl`, in `AppShell`): die eigenen Aufgaben mit Stand „offen"
  — dieselbe Menge wie „Meine Aufgaben". Ohne Anmeldung ist das Symbol leer.
- **Der Service Worker** setzt sie aus dem Push (`zahl` in der Nutzlast,
  `zahlSetzen` in `public/sw.js`); 0 leert, ohne Zahl bleibt sie, ein Browser
  ohne Badging API zeigt die Meldung trotzdem.
- **Der Server** zählt je Empfänger (`_shared/app-zahl.ts`): alle künftigen
  Wochen ab dem Montag dieser Woche, die Zusagen je Woche für sich, mit
  derselben Aufzählung wie „Plan senden" (`offeneDerWoche`). Wirft nie — ohne
  Zahl geht der Push trotzdem hinaus. Mit Zahl gehen hinaus: „Plan senden",
  der Entzug und „Jetzt erinnern" (`send-plan`), die täglichen Erinnerungen
  (`send-reminders`) und der Tausch (`tauschen`). Die übrigen Pushes (Ersatz
  gesucht, Absage an die Planer, Trolley, neue Anmeldung) ändern die Zahl des
  Empfängers nicht und tragen keine.

**Grenze:** Ist die App zu, folgt die Zahl nur den Pushes. Läuft eine Aufgabe
unbeantwortet ab oder teilt der Planer still um (ohne „Plan senden"), stimmt
sie erst mit dem nächsten Push oder Öffnen — meist spätestens mit der
täglichen Erinnerung.

**Geprüft:** `app-zahl-parity.test.ts` (App und Push zählen auf den
Demo-Wochen für jede Person gleich), `_test/app-zahl.test.ts`, Fälle in den
Proben von `send-plan`, `send-reminders` und `tauschen` (auch: Kalendertag des
Geräts statt UTC-Tag des Servers, keine Zählung ohne Push-Abo, nie das
Archiv), fünf Fälle für den Worker, fünf für die App — je Regel eine Sabotage,
alle rot. Gezählt wird mit dem Kalendertag des Geräts, wo die Function ihn
kennt („Plan senden", „Jetzt erinnern", der Tausch); der Entzug und der
tägliche Lauf zählen mit dem Tag des Servers. **Nicht geprüft:** am echten
Gerät (Android, iPhone) — das kann nur der Betreiber.

## Aufgenommen am 14. November 2026 — viertes Gesamt-Review und Übersetzungen

Am 14. November ging der Code seit dem letzten Gesamt-Review (`ad5e5464`,
2. November) noch einmal durch, nur lesend: T165–T184 samt der Sammel-Absage,
danach das Zusammenspiel mit T180. Kein kritischer, kein hoher Befund; vier
niedrige, alle behoben (Betreiber: „Ja, alle vier"), in `5ba7d865`:

1. **Eine Absage geht einmal hinaus.** `substitute` (Aufruf 'absage') meldete
   jeden Aufruf aufs Neue — gemessen drei Aufrufe, sechs Zeilen, sechs Pushes.
   Jetzt fragt `schonGemeldet`, ob zum Platz seit Beginn der jetzigen Absage
   (`absagen.created_at`, Migration `20261114100000_absage-seit.sql`) schon
   eine Meldung steht.
2. „Code anzeigen" und „Zugang erneuern" sperren sich per `aria-disabled`
   (`GesperrterKnopf`) — der Fokus fiel sonst an den Anfang der Seite.
3. Die Nachricht beim Absagen wird an einer Stelle zugeschnitten
   (`_shared/absage-nachricht.ts`), für das Echo in der eigenen Glocke wie für
   die Zeilen der anderen.
4. **Ein Ersatzgesuch endet mit seiner Absage**: Trigger `ersatzgesuch_beenden`
   (Migration `20261114110000_gesuch-beenden.sql`) — „Ersatz gesucht" blieb
   stehen, wenn der Planer einen abgesagten Hilfsdienst neu besetzte.

**Nr. 5 (T180 × T184), umgesetzt am selben Tag** (Betreiber: „mach 1 und 2"):
Ein Push erreichte die offene App nicht — der Worker zeigte die Meldung und
setzte die Zahl am App-Symbol, die App lud nicht nach, und lag das letzte
Laden keine fünf Minuten zurück, auch die Rückkehr nicht. Symbol und „Meine
Aufgaben" liefen dann auseinander (das Symbol sagte 3, die Liste 2; sagte man
zu, setzte die App 1). Jetzt meldet der Worker jeden Push den offenen Fenstern
(`fensternMelden` in `sw.js`), und kam einer seit dem letzten Laden, gilt die
Frist nicht (`useNachladenBeiRueckkehr`): Ist die App sichtbar, lädt sie
gleich, sonst bei der Rückkehr — nie unter einem offenen Blatt oder Feld. Kein
Live-Abgleich, kein Takt; die Entscheidung zu T180 bleibt. Beide Handbücher
sagen es.

**Übersetzungen** (`cabe866c`): alle 32 seit `ad5e5464` neuen oder geänderten
Schlüssel in allen zwölf Sprachen einzeln gelesen, dazu der Push-Titel der
Sammel-Absage — 408 Werte, zehn Befunde, alle behoben (Betreiber: „Ja,
einbauen"). Der größte: `zeitGiltAbHinweis` sagte in neun Sprachen „Datum",
wo das Blatt Tag und Uhrzeit einstellt. Bemerkt, nicht beauftragt: Italienisch
zeigt die Wochenspanne mit führender Null („09–15 novembre", so liefert es
`Intl.formatRange`), und Persisch mischt unter „Geplante Änderungen"
persische Ziffern im Datum mit lateinischen in der Uhrzeit.

**Review gesammelt** (Betreiber: „wenn alle untersessions fertig sind dann
mach ein review und verify"): `/code-review max` über alles noch nicht
Gepushte, sieben Befunde, keiner kritisch.

- **Behoben:** Ohne Vermerk — die Zusage der App ist noch unterwegs — zählte
  die Sperre jede Meldung der letzten zehn Minuten zum Platz, auch die des
  Vorgängers, der ihn eben noch hatte. Überholte der Aufruf die Zusage, ging
  die eigene Absage dann gar nicht hinaus. Jetzt zählt nur eine Meldung, die
  die Person nennt (Namen sind eindeutig). Die PGlite-Probe des Gesuch-Triggers
  schreibt die Titel aus `texte.ts`: Der Trigger vergleicht mit dem Wortlaut,
  und eine Änderung von `TITEL_GESUCHT` ohne ihn fiel sonst nicht auf. Der
  Kopf von `versammlung-auf-sicherung.mjs` nennt den neuen Trigger — er räumt
  beim Zurücksetzen ein verwaistes Gesuch aus der Sicherung wieder ab.
- **Ausgelassen:** die Abfrage nach `absagen` ins große `Promise.all` (ein
  Round-Trip, der Aufruf geht ohne Warten hinaus) und eine geteilte Liste für
  `in.(…)`-Filter (sie stünde in `_shared/rest.ts` und rollte damit alle
  Functions neu aus).
- **Umgesetzt am selben Tag** (Betreiber: „mach 1 und 2"): Ob gemeldet ist,
  las die Sperre an Zeilen in den Glocken ab — die kann jeder Planer löschen
  („Alle löschen"), und danach ging derselbe Push wieder hinaus. Jetzt steht
  es an der Absage selbst: `absagen.gemeldet_am` (Migration
  `20261114120000_absage-gemeldet.sql`), gesetzt von `substitute` gleich nach
  den Zeilen in den Glocken, geleert vom Trigger, wo eine neue Absage beginnt.
  Ohne Vermerk — Absagen von davor, ein gescheiterter Vermerk, eine Zusage,
  die noch unterwegs ist — fragt die Function wie bisher die Glocken. Eine
  Sicherung von davor trägt beim Zurückspielen `null` („unbekannt",
  `SEITHER`).

**Review der Umsetzung von Nr. 5 und `gemeldet_am`** (`/simplify`, dann
`/code-review max`, Winkel nacheinander; Betreiber: „ja"):

- **Behoben:** Datumsmarken in neuen Kommentaren und Probentiteln (neun
  Stellen); Vermerk und Pushes gehen jetzt gleichzeitig hinaus statt
  nacheinander. Der Kommentar an `alsGemeldetVermerken` versprach einen
  Rückfall auf die Glocken, den es nach einem Überholen nicht gibt. Zwei
  Lücken der Proben sind geschlossen: dass der Vermerk auch dann gilt, wenn
  sich nur die Glocken nicht lesen lassen, und dass der Vermerk die
  Versammlung im Filter trägt. Drei Sabotagen schlagen an.
- **Hingenommen, alle selten:**
  - Überholt der Aufruf die Zusage, fehlt der Vermerk auf Dauer, und ein
    weiterer Aufruf meldete noch einmal. Steht dabei vom selben Platz noch
    eine ältere, gemeldete Absage derselben Person, geht die neue gar nicht
    hinaus.
  - Zwei gleichzeitige Aufrufe melden beide. Die Wurzel wäre ein bedingtes
    PATCH (`gemeldet_am=is.null`).
  - Über die Glocken erkannte Absagen von vor dem Vermerk bekommen keinen.
  - Ein Push während eines laufenden Ladens startet ein zweites. Endet das
    ältere zuletzt, fehlt die Änderung bis zur nächsten Rückkehr nach der
    Frist. Auch ein Push während des ersten Ladens wird erst bei der Rückkehr
    nachgeholt.
  - Der Tipp auf einen Push lädt oft zweimal (Rückkehr und Push-Tipp). Das
    gab es schon, wenn das letzte Laden fünf Minuten zurücklag.
  - Scheitert das Laden nach einem Push, gilt der Push als erledigt.

**Ausgerollt** am 14. November (`f5e058a8`, Betreiber: „commit und push"),
zusammen mit `cabe866c` und `5ba7d865`: Der Lauf der CI war grün — die zwei
Migrationen (`20261114100000_absage-seit.sql`,
`20261114110000_gesuch-beenden.sql`), die Functions, das Frontend
(`shell-f5e058a`) —, die Laufzeit-Messung der CI ebenso. Nachgemessen mit
`node scripts/ausrollen-pruefen.mjs`: alle 10 Migrationen eingespielt, der
Katalog gleicht ihrer Folge, alle 8 Functions aktiv, der Rauchtest besteht.

**Nr. 5 und `gemeldet_am` ausgerollt** am 14. November (`bf5ce53f`,
Betreiber: „Ja, pushen"): Der Lauf der CI war grün — die Migration
`20261114120000_absage-gemeldet.sql`, die Functions, das Frontend
(`shell-bf5ce53`, `sw.js` mit `fensternMelden`) —, die Laufzeit-Messung der CI
ebenso. Nachgemessen mit `node scripts/ausrollen-pruefen.mjs`: alle 11
Migrationen eingespielt, der Katalog gleicht ihrer Folge, alle 8 Functions
aktiv, der Rauchtest besteht.

## Aufgenommen am 18. November 2026 — Impeccable-Audit und -Critique (T185–T201)

Am 18. November lief der Design-Skill Impeccable (pbakaus/impeccable 4.9.2,
nur lokal unter `.claude/`, nicht im Repo) über die App. Betreiber: „kannst du
für dieses projekt den impeccable skill aktivieren und das mal drüberlaufen
lassen". Es gab zwei Läufe: den **Audit** mit 17/20 (kein Verstoß gegen WCAG
AA, Befunde nur bei kleiner Schrift) und die **Critique** mit 27/40 (Nielsen,
zwei getrennte Prüfungen: Gestaltung und Detektor). Gemessen wurden 9
Bildschirme in 375, 1280 und 1920 px, dazu dunkel, ar/ru und Schriftstufe 1,45.
Die Hauptbefunde sind im Code nachgeprüft.

Beauftragt hat der Betreiber Befund für Befund, jeweils den vorgeschlagenen
Weg („wir gehen möglichst viel an. frag mich einzeln ab mit lösungsvorschlag").
Committen und pushen soll Claude selbst. V3 (nächster offener Platz) und V6
(den Saal erklären) vom 13. November sind damit doch beauftragt.

**Bewusst nicht:**
- eine untere Leiste am Handy (Befund 15, „so lassen")
- das federnde Easing des Startbilds (gewählt am 22. Oktober)
- der Streifen an Trolley-Terminen (Kalenderkonvention; der Detektor meldet ihn fälschlich)
- 44 statt 24 px

| T | Befund | Entscheidung |
| --- | --- | --- |
| T185 | „Übernehmen" (Freie Plätze) trägt mit einem Tipp ein und benachrichtigt sofort Ursprungsperson und Planer; ein Fehltipp lässt sich nur über „Ich kann nicht" zurücknehmen | Der Tipp öffnet ein kurzes Blatt: Dienst, Datum, „für Bernd Klein", Konflikt „An diesem Tag schon …", ein Knopf „Übernehmen" |
| T186 | „Alle bestätigen" sagt alle offenen Aufgaben zu, auch Oktober | Die Zahl in den Knopf: „Alle 5 bestätigen" |
| T187 | „Danke!" kommt vor der Antwort der Datenbank; der Speicherfehler steht nur 2,4 s als Toast, ohne Knopf; die Toast-Region wird erst mit dem Text eingehängt | Speicherfehler als stehendes Banner mit „Neu laden" (wie das Offline-Banner), Toast-Region fest im DOM, Toastdauer nach Textlänge (mindestens 4 s) |
| T188 | Der Saal auf der Aufgabenkarte des Verkündigers zeigt rote, graue und gestrichelte Punkte ohne Deutung; die Zahl steht nur im `aria-label` | Darunter sichtbar „20 von 23 Plätzen besetzt · dein Platz ist markiert"; Probleme anderer grau wie „wartet" |
| T189 | Freie Plätze: vier schwarze Vollbreite-Knöpfe, darunter Pillen; der Ausfallende steht ohne „für" da; alle Knöpfe heißen gleich | Beide Abschnitte mit Pille, „für {Name}", Knopfname mit Dienst und Datum |
| T190 | Am Desktop scrollt die Planen-Leiste weg, und nach jeder Zuteilung schließt sich die Kandidatenspalte | Leiste ab dem Tablet klebend; nach einer Zuteilung ist der nächste offene Platz derselben Zusammenkunft gewählt |
| T191 | 22 Stellen unter 12 px in sieben Einzelwerten (bis 9,5 px) | Zwei Stufen: Beschriftungen in Großbuchstaben mindestens 11 px, Text und Aktionen mindestens 12 px |
| T192 | Profil ab 1180 px: links 261 px, rechts 1141 px | Die Abwesenheiten in die linke Spalte |
| T193 | ar/fa: lateinisches Komma in der Anrede; „09:00–11:00" bricht am Strich um | Anrede als Vorlage je Sprache; Zeitspannen umbrechen nicht |
| T194 | Trolley-Termin: „verabredet, ohne Zusage" in Aufgaben, „hat euch beide eingetragen" in der Trolley-Ansicht, verschiedene Punkte | Überall „mit {Name}" bzw. „Partner gesucht", gleicher Punkt |
| T195 | Auswertung: „Was auffällt" und „Zu oft, zu selten" nennen dieselben Personen; „erwartet: 0" | Dopplung weg, „erwartet" → „üblich wären" |
| T196 | Einzelne Wörter allein in der letzten Zeile; zweizeilige Titel brechen schief | `text-wrap: pretty` für Absätze, `balance` für Titel |
| T197 | Im Programm hat jede eingeteilte Person einen schwarzen Punkt, „voll" heißt aber „zugesagt" | Punkt nur noch am eigenen Namen (Minze) |
| T198 | „Leeren" im Blatt „Automatisch zuteilen" sagt nicht, was | Der Knopf nennt den Umfang |
| T199 | „länger nicht dran" an 48 von 52 Kandidaten | Zusatz entfällt |
| T200 | „+ Partner" / „– Partner" als 11-px-Kürzel | „Partner hinzufügen" / „Partner entfernen" |
| T201 | Seitentitel „Zusammenkünfte", im Menü markiert „Planung" | Im Planen-Modus nennt der Titel den Modus („Zusammenkünfte planen" …) |

Umgesetzt wird in Paketen. Vor jedem Push laufen ein Review und ein Verify
(Betreiber: „mach vor dem push jedes paketes noch ein review und verify").

**Paket 1 ✅ umgesetzt (18. November 2026): T185, T186, T187 und T189.**
- **T185:** `UebernehmenBlatt`. Freie Plätze, das Blatt beim Öffnen und die
  Mitteilung öffnen es mit `openUebernehmen`. Erst der Knopf darin ruft
  `takeSubstitute` bzw. `platzUebernehmen` und erst dann gilt die Mitteilung
  als beantwortet. Ist das Angebot inzwischen vergeben, erscheint das Blatt
  nicht (`angebotZu`). Über dem Blatt beim Öffnen liegt es wie das
  Absage-Blatt.
- **T187:** Der Schreibfehler setzt `speicherFehler`. Das Banner
  (`role="alert"`) hat „Neu laden" und ✕. Ein Toast steht 4–8 s
  (`toastDauer`), die Live-Region steht immer im Dokument.
- **T189:** eine `AngebotZeile` für beide Abschnitte. „für {name}" steht als
  `gesuchFuer`, der Knopf hat `aria-describedby` auf die Zeile.
- **Neue Schlüssel in allen zwölf Sprachen:** `alleNBestaetigen` ersetzt
  `alleBestaetigen`.
- **Geprüft:**
  - Laufzeit-Messung kern mit axe: 168 Läufe, kein Befund.
  - Satz voll für Freie Plätze und das neue Blatt: 24 Läufe, kein Befund.
  - Bedienung im Pane: Blatt öffnen, übernehmen, Escape, offline gesperrt,
    gestapelt über dem Blatt beim Öffnen mit Fokus zurück, Arabisch.
  - Handbuch Verkündiger mit neuem Bild `verkuendiger-uebernehmen.png`.
- **Nicht im Pane prüfbar:** das Banner (die Entwicklerseite schreibt nicht)
  und „Übernehmen" aus der Glocke (keine Testmitteilung „Ersatz gesucht").
  Beides decken die Komponententests.

**Paket 2 ✅ umgesetzt (18. November 2026): T188, T194 und T197.**
- **T188:** `useSaal` zeigt die Probleme anderer als „wartet"; rot bleibt nur
  der eigene Platz.
- **T188:** `Saal` mit `sichtbar` steht als `figure` mit der Zahl darunter.
  Das Bild ist dann `aria-hidden`, damit die Zahl nicht zweimal vorgelesen
  wird.
- **T194:** „verabredet, ohne Zusage" (`trolleyOhneZusage`) ist aus allen
  zwölf Sprachen fort. In der Trolley-Ansicht steht derselbe Punkt wie unter
  „Meine Aufgaben".
- **T197:** Der Punkt im Programm hält bei den anderen nur die Spalte.
- **Geprüft:** Laufzeit-Messung kern mit axe, 168 Läufe, kein Befund. Neun
  Handbuchbilder sind neu aufgenommen.

**Paket 3 ✅ umgesetzt (18. November 2026): T190, T198, T199, T200 und T201.**
- **T190:** Die Wochenwahl beim Planen klebt ab dem Tablet (`is-klebend`): am
  Tablet unter der Kopfzeile (68 px), am Desktop oben.
- **T190:** In der Zuteilen-Spalte (`weiter`) wählt `naechsterOffenerPlatz`
  den nächsten offenen Platz derselben Zusammenkunft, in der Folge des Plans
  (`diensteDerSprache`), nur nach dem eben zugeteilten Platz. Im Blatt am Handy
  bleibt es beim Schließen.
- **T198:** Im Blatt „Automatisch zuteilen" sagt der Knopf, was er leert:
  „Leeren: Hilfsdienste · Dienstag" (`leerenUmfang`). Bei den Treffpunkten
  bleibt „Leeren" stehen; dort gibt es nur einen Bereich und keinen Umfang.
- **T199:** „länger nicht dran" ist fort, ebenso `zuletztLange`.
- **T200:** „Partner hinzufügen" / „Partner entfernen" in 12 px, in jeder
  Sprache mit dem S-89-Wort für den Partner.
- **T201:** Beim Planen heißt die Seite „Zusammenkünfte planen" (`planenTitel`),
  in den anderen Sprachen „Planung: …".
- **Geprüft:**
  - Laufzeit-Messung kern mit axe: 168 Läufe, kein Befund.
  - Satz voll für Planen, Automatisch und Zuteilen: 190 Läufe, kein Befund.
  - Klicks im Pane: Rundgangsordner → Saalordner → Zoom-Ordner, der Fokus
    jeweils in der Suche.
  - Klebend: am Tablet bei 68 px, am Desktop bei 0.
  - Fünf Handbuchbilder sind neu aufgenommen.

**Paket 4 ✅ umgesetzt (18. November 2026): T191, T192, T193, T195 und T196.**
Damit sind alle 17 Aufgaben aus Audit und Critique erledigt.
- **T191:** Nichts auf dem Bildschirm steht mehr unter 11 px. Mit 11 px stehen
  Beschriftungen, Abzeichen und Rasterköpfe, alles Übrige hat mindestens 12 px.
  Ausnahme ist die App-Zeichnung im Film „Erste Schritte"; sie ist eine
  Abbildung.
- **T192:** Im Profil stehen am Desktop links Darstellung und Abwesenheiten.
- **T193:** Die Anrede ist eine Vorlage `anrede` (ar/fa mit „،"), Zeitspannen
  stehen in einem Stück (`Zeitspanne`, `nowrap` + `unicode-bidi: isolate`).
- **T195:**
  - „Was auffällt" lässt ab dem Tablet „zu oft"/„zu selten" weg, weil
    „Zu oft, zu selten" daneben steht.
  - Bleibt nichts übrig, fällt der Abschnitt weg. Am Handy bleibt alles, wie
    es war.
  - „erwartet" heißt jetzt „üblich" (vier Schlüssel, zwölf Sprachen).
- **T196:** `p { text-wrap: pretty }`, `h1–h3 { text-wrap: balance }`.
- **Geprüft:** Laufzeit-Messung, Satz voll mit axe, 732 Läufe, kein Befund.
  Alle 29 Handbuchbilder sind neu aufgenommen.

## Aufgenommen am 19. November 2026 — Sicherheits-Review des ganzen Repos

Am 19. November ging der ganze Stand (`d0af2d15`) unter Sicherheitsblick durch
(Betreiber: „das ganze repo prüfen"), allein und nacheinander: `schema.sql` mit
allen Richtlinien, Rechten und Funktionen, die acht Edge Functions, der Service
Worker, die Anmeldung, die CI und die Skripte. Kein hoher Befund; einer mittel,
zwei niedrig, alle drei vorab in PGlite nachgestellt. Behoben sind Nr. 1 und 2
(Betreiber: „Ja, 1 und 2").

1. **Eine Treffpunkt-Woche bleibt, wo sie ist** (mittel). `fs_weeks_pruefen`
   verglich beim Gruppenaufseher nur die Treffpunkte (`data`) alt gegen neu;
   den Montag der Zeile prüfte niemand. Er konnte die Woche auf einen anderen
   Montag verschieben und an ihre Stelle eine leere legen — die Treffpunkte der
   anderen Gruppen und der Versammlung waren für diese Woche fort, an
   „nur-eigene-gruppe" vorbei. Der Trigger weist jetzt ein Ändern ab, das
   Montag oder Versammlung der Zeile wechselt (`woche-bleibt`, 42501; Migration
   `20261119100000_treffpunkt-woche-bleibt.sql`).
2. **An alle, die planen, meldet nur, wer selbst plant** (niedrig).
   `notify_planners` nahm von jedem Mitglied eine „Verhinderung" an und schrieb
   Titel, Rumpf und Aufgaben-Schlüssel ungeprüft in die Glocken von Admin und
   Planern — eine Absage im Namen eines anderen, ohne Absender. Die Funktion
   verlangt jetzt für jede Art `darf_zuteilen()` (`nur-wer-zuteilt`, 42501;
   Migration `20261119110000_meldung-nur-wer-plant.sql`). **Das nimmt die
   Entscheidung aus T175 zurück**, den Weg „für Geräte mit altem Stand" offen
   zu lassen: Eine App von vor dem 13. November meldet ihre Absage nicht mehr
   in die Glocke. Die App selbst schickt über die Funktion nur noch „Programm
   importiert", vom Admin oder Planer.
3. **Nicht beauftragt** (niedrig): Der Endpunkt eines Push-Abos ist frei
   wählbar (`push_subscriptions_own`), und `zustellen` ruft ihn ungeprüft auf —
   ein blinder HTTPS-Aufruf aus der Function an einen beliebigen Host. Abhilfe
   wäre eine Liste der bekannten Push-Dienste; fehlt dort einer, verliert
   dessen Browser still den Push.

**Nicht aus dem Repo entscheidbar:** ob sich ein angemeldetes Konto in Supabase
Auth selbst ein Kennwort setzen kann. Die Anmeldung mit Adresse und Kennwort
ist im Projekt an (so meldet sich die Mitgliedsrechte-Probe an); könnte ein
Konto sich eines geben, überstünde jemand mit einer gestohlenen Sitzung
„Zugang erneuern". Im Dashboard nachsehen.

**Geprüft:** `supabase/treffpunkt-woche-rechte.test.ts` und
`supabase/planer-meldung-rechte.test.ts` messen beide Regeln an einer echten
Postgres, als Rolle `authenticated` — am Stand davor sechs Fälle rot, die elf
Gegenproben grün. `migrationen.test.ts` hält die zwei Migrationen gegen
`schema.sql`. Die Mitgliedsrechte-Probe misst es live: (6) erwartet jetzt die
Abweisung, neu sind (118) (die Woche verschieben) und (119) (die Meldung des
Planers kommt an); (6b) und (61) sind frei. Gegen den Stand davor meldet sie
(6) und (118) als offen.

**Nach `/simplify` und `/code-review max`** (selber Tag, allein und
nacheinander): `alsKonto` und `fehlercode` stehen einmal in
`scripts/pglite-postgres.mjs` statt in fünf Proben; die Attrappe hält fest,
welches Konto ruft (`Aufruf.wer`), und die Tests zu (6), (118) und (119) prüfen
es. Zwei Lücken, die das Review dabei bemerkte, sind am selben Tag
geschlossen (Betreiber: „Do this task here"):

- **Die Mitgliedsrechte-Probe misst die Absage wieder — auf dem Weg der App.**
  (6) und (61) maßen den alten über `notify_planners`; die Function
  `substitute` (Aufruf 'absage') maß die Probe nie. Neu: (120) das Mitglied
  sagt einen eigenen Platz ab, und die Zeile steht beim Admin; (121) für einen
  fremden Platz weist die Function ab (`not-assigned`). Gemessen an einer
  eigenen Woche im Jahr 2099 und an einem Hilfsdienst — so geht kein Push
  hinaus. Die Tests fahren dafür die echte Function gegen die Attrappe.
- **Die Tests unmittelbar unter `supabase/` sind typgeprüft**
  (`tsconfig.scripts.json`). Sie standen in keinem `tsc`-Projekt; 17 Fehler in
  `migrationen.test.ts` und `schema.test.ts` sind behoben, der Katalog hat
  seinen Typ jetzt an der Quelle (`Katalog`, `Abschnitt` in
  `scripts/katalog.mjs`).

**Ausgerollt und live gemessen am 19. November 2026** (`218f5239`): Der Lauf der
CI spielte beide Migrationen ein, `scripts/ausrollen-pruefen.mjs` meldet die
Produktion auf dem Stand des Commits. Danach fuhr der Betreiber die
Mitgliedsrechte-Probe gegen die Testversammlung: 0 von 51 verbotenen Versuchen
kamen durch, alle 42 Gegenproben gingen durch, nichts blieb ungemessen — (6),
(118), (119), (120) und (121) zum ersten Mal gegen die echte Datenbank.

## Aufgenommen am 22. November 2026 — zwei Wünsche zum Start (T202, T203)

Beide am selben Tag umgesetzt:

- **T202 · Den Saal sieht nur, wer plant** (Betreiber: „auf der startseite
  nicht das app symbol mit dem planungsstand anzeigen - nur anzeigen bei
  planern"). Der Saal über der nächsten Aufgabe – 18 Plätze im Bild des Logos,
  wie weit der Abend besetzt ist – steht nur noch bei Admin und Planer
  (`rechteVon(…).zuteilen`, also auch in der Ansicht zum Testen). Gefragt wird
  in `useSaal`, damit die große Karte und das Blatt einer Aufgabe gleich
  entscheiden: Sonst stünde der Saal nach einem Tipp auf eine Zeile doch wieder
  vor dem Verkündiger. Der Film „Erste Schritte" zeichnet die Startseite eines
  Verkündigers nach und hat seinen Saal deshalb verloren, samt dem Füllen des
  eigenen Platzes beim Bestätigen; die Karte hat oben jetzt den Abstand der
  App. Im Handbuch steht der Saal nur noch für Planer (Abschnitt 1), beim
  Gruppenaufseher „ohne Saal".
- **T203 · Alle künftigen Aufgaben auf dem Start** (Betreiber: „mit einem
  klickcontrol alle zukünftigen aufgaben anzuzeigen wäre schön"). Unter der
  großen Karte stehen weiter erst drei Zeilen; gibt es mehr, klappt **Alle
  zeigen** alle auf, die noch kommen – Aufgaben und Trolley-Termine nach dem
  Tag –, **Weniger zeigen** wieder zu (`aria-expanded`). Die Beschriftung
  nimmt die Wörter der Auswertung (`awAlleZeigen`, `awWeniger`), die es in allen
  zwölf Sprachen gibt und die nicht nach Personen oder Dingen beugen („Pokaż
  wszystko", „Показать все"); neue Übersetzungen braucht es nicht.

**Geprüft:** Proben in `DashboardScreen.test.tsx` – ohne Saal der Verkündiger,
der Gruppenaufseher und der Admin in der Ansicht „Verkündiger"; mit Saal Planer
und Admin, die bisherigen Saal-Proben laufen jetzt als Planer –, dazu Auf- und
Zuklappen mit zehn Aufgaben, ein Tipp auf eine aufgeklappte Zeile, genau drei
Zeilen ohne Knopf, ein Trolley-Termin als vierte Zeile; in `overlays.test.tsx`
das Blatt. Von Hand sabotiert, jedes Mal rot: die Rechte-Frage gestrichen
(4 Proben), am echten Admin-Recht statt über `rechteVon` gefragt (die Probe der
Ansicht), nur eine Zeile mehr aufgeklappt (2 – mit fünf Aufgaben hatte die
Hauptprobe das nicht gemerkt, deshalb zehn). Typprüfung, oxlint (nur
`Spur.tsx:112`), die ganze Suite (415 Dateien, 8753 Proben) und der Build grün.
Laufzeit-Messung, voller Satz mit axe: 732 Läufe ohne Befund, gemessen in zwei
Hälften (354 und 378 Läufe) – am Stück brach der Lauf auf diesem Rechner
zweimal bei 666 von 732 ohne Meldung ab (Exitcode 127); Start, Druck und Blatt
für sich (94 Läufe) liefen ebenfalls ohne Befund.

**Nach `/simplify` und `/code-review max`** (selber Tag, allein und
nacheinander): `/simplify` – `useSaal` fragt das Recht als eigene erste Zeile,
`width: 100%` an `.start-mehr` war doppelt (die Karte ist eine Flex-Spalte),
die Proben der Zeilen nehmen gemeinsame Helfer. Nicht übernommen: `.start-mehr`
mit `.wp-alle` zusammenlegen (berührte die Weiteren Pläne und ein
Firefox-Messwerkzeug unter `docs/analyse`), die Schlüssel `awAlleZeigen` und
`awWeniger` umbenennen (zwölf Sprachen). `/code-review max` – drei Befunde,
zwei behoben: Neue Kommentare und Probentitel trugen Datum, „bis dahin" und
Ticketmarken (dabei die Chronik der berührten Kommentarblöcke gekürzt), und das
Planer-Handbuch versprach den Saal über jeder Aufgabe statt nur über einer in
einer Zusammenkunft. Danach Typprüfung, oxlint, die ganze Suite (8753 Proben)
und der Build grün, die Laufzeit-Messung für Start und Blatt (82 Läufe) ohne
Befund.

**Entschieden (Betreiber: „ja"): Im Saal steht eine fremde Absage wieder rot.**
Die Blässe aus T188 galt der Karte des Verkündigers; der sieht keinen Saal
mehr, und wer ihn sieht, plant und kann die Absage beheben. `useSaal` gibt die
Besetzung jetzt unverändert an das Bild; die Probe dazu prüft rot mit Absage
und nichts Rotes ohne sie (Sabotage mit der alten Blässe: rot). Im
Planer-Handbuch nennt die Legende des Saals jetzt auch **rot** und **weiß
Bescheid**; `planer-start` ist neu aufgenommen (ein roter Platz im Saal).
Geprüft nach `npm ci` im Hauptordner (Betreiber: „ja"; jetzt vite 8.3.8,
vitest 4.1.12 wie in der Sperrdatei): Typprüfung, oxlint, die ganze Suite
(8753 Proben) und der Build grün, die Laufzeit-Messung voll mit axe am Stück
über PowerShell 732 Läufe in 316 s ohne Befund.
Im Browser auf der Entwicklerseite: Verkündiger ohne Saal auf dem Start und im
Blatt, Planer mit; bei 375 px dunkel kein waagerechtes Rollen; der Film ohne
Saal, die Konsole leer. Neu aufgenommen: `verkuendiger-start`,
`verkuendiger-tausch`, `planer-start`. Committet als `127506d8`, ausgerollt am
selben Abend zusammen mit T204.

## Aufgenommen am 22. November 2026 — Kalender-Abo (T204)

**T204 · Die eigenen Aufgaben im Kalender des Handys** (Betreiber: „können wir
CalDAV einbinden"). CalDAV passt nicht: Es bräuchte die Zugangsdaten des
Kalenders auf dem Server, die Edge Functions nehmen `PROPFIND` und `REPORT`
nicht an, und Android kann es nur mit DAVx⁵. Stattdessen ein **Kalender-Abo**:
je Person ein geheimer Link auf eine iCalendar-Datei, den die Kalender-App
abonniert. Entschieden mit dem Betreiber, vier Fragen und ein Entwurf:

- **bauen** — nur lesend, Bestätigen und Absagen bleibt in der App;
- **erst nach „Plan senden"** (Versand-Tagebuch) oder nach der eigenen Zusage —
  vorher sortiert der Planer noch um;
- **ein Termin über die ganze Zusammenkunft** (105 Minuten, dieselbe Zahl, mit
  der die App das „Ende ca." des Programms rechnet, jetzt
  `ZUSAMMENKUNFT_MINUTEN` in `_shared/planung.ts`), ein Treffpunkt eine Stunde,
  ein Trolley-Termin mit seinen Zeiten;
- **nur die eigenen Aufgaben**, keine Namen anderer;
- Entwurf **„A · nur im Profil"**: eine Karte „Kalender" unter „Anmeldung", der
  Stand der Zusage in der Notiz des Termins (`STATUS:TENTATIVE`/`CONFIRMED`).

**Gebaut:** die Function `kalender` (`verify_jwt = false`): `GET ?t=<Link>`
liefert die Datei (RFC 5545: CRLF, gefaltet nach 75 Bytes, maskierter Text,
`VTIMEZONE` Europe/Berlin, feste `UID` je Platz, vier Wochen zurück),
übersetzt in die Sprache vom Ausstellen; `POST` mit Sitzung kennt `stand`,
`ausstellen` und `beenden`, die Person kommt aus der Mitgliedschaft. Die Tabelle
`kalender_abos` (Migration `20261122100000_kalender-abo`) hält je Person
höchstens ein Abo und vom Link nur die SHA-256-Prüfsumme; ohne RLS-Richtlinie,
nur die Function liest. Eingetragen in die handgepflegten Listen: Aufbewahrung
(ohne Frist), Fremdschlüssel-Spiegel, Mandanten-Nachweis, Zurücksetzen auf eine
Sicherung (bleibt) und Zurücksetzen der Versammlung (geleert). In der App die
Karte mit dem Blatt zum Abonnieren (`webcal://` für iPhone und Mac, Kopieren für
Google und Outlook, die Wege je Gerät, „Der Link gehört nur dir"), danach
„Abonniert" mit dem letzten Abruf des Kalenders, **Neuer Link** und **Abo
beenden** mit zwei Tipps; 19 Schlüssel in allen zwölf Sprachen. Vor dem
Ausstellen sieht die Karte nach, ob es schon ein Abo gibt — sonst sperrte ein
Tipp auf „Kalender abonnieren" den Link eines anderen Geräts ohne Rückfrage.

**Der Rauchtest nach dem Ausrollen hätte `kalender` rot gemeldet:** Er nahm
jede Function mit `verify_jwt = false` für eine, die ihr Geheimnis vor allem
anderen prüft (`send-reminders`: 401 schon bei `OPTIONS`). Jetzt nennt
`GEHEIMNIS_ZUERST` diese Functions beim Namen; `kalender` antwortet wie jede
Function mit Sitzungsprüfung (`OPTIONS` mit CORS, POST ohne Sitzung
`401 unauthorized`). Eine Probe hält fest, dass jede in `GEHEIMNIS_ZUERST` in
`config.toml` offen steht.

**Geprüft:** 23 Proben der Function (`_test/kalender.test.ts`: eigene Plätze
samt Namensvetter und ausgefallener Zusammenkunft, Zusage und Versand, Faltung
und Maskierung, unbekannter Link 404, Übersetzung, die Rechte des POST) und 14
der Karte (`KalenderKarte.test.tsx`). Gegenprobe der Karte per Skript, zwölf
eingebaute Fehler, jeder von genau der Probe gefangen, die ihm gilt. Im Browser
auf der Entwicklerseite: Karte und Blatt bei 904 px dunkel und bei 375 px hell
auf Persisch (gespiegelt, kein waagerechtes Rollen, die Konsole leer). README
(Abschnitt „Kalender-Abo"), Handbuch für Verkündiger (Abschnitt 7 und „Deine
Aufgaben im Kalender" in Abschnitt 8), ein Satz bei „Plan senden" im
Planer-Handbuch; `verkuendiger-profil` neu aufgenommen, 1700 px hoch.
Typprüfung, oxlint (nur `Spur.tsx:112`), die ganze Suite (417 Dateien, 8793
Proben) und der Build grün. Laufzeit-Messung, voller Satz mit axe über
PowerShell: 732 Läufe in 356 s ohne Befund, mit drei Tabs — mit vier brach die
Auswertung bei 320 px an `ERR_INSUFFICIENT_RESOURCES` ab (Chrome lud die Module
nicht mehr; die axe-Meldungen danach folgten nur daraus).

**Nach `/simplify` und `/code-review max`** (selber Tag, allein und
nacheinander): `/simplify` — das Sperren der Knöpfe stand fast gleich in den
Karten „Anmeldung" und „Kalender" und ist jetzt ein Hook
(`profil/useWaehrenddessen.ts`; „geht nicht" meldet die Arbeit mit `false`);
`.kalender-abo` war Wort für Wort die Regel von `.anmeldung-knopf`; der neue
Block in `_shared/planung.ts` hatte `STANDARD_ZEITEN` von ihrem Kommentar
getrennt; `pendingOfMeeting` nimmt die Dienste `readonly` (keine Kopie je
Zusammenkunft mehr); dazu kleinere Aufräumarbeiten in der Function und den
Proben. Nicht übernommen: die Zusagen über `zeilenJePraefix` lesen (je Abruf
rund 50 Anfragen statt zwei). `/code-review max` — drei Befunde, alle behoben:
**„Abo beenden" meldete Erfolg, auch wenn das Löschen scheiterte** (`rest.send`
schluckt HTTP-Fehler; jetzt `zeilenSchreiben` und 500), ein Netzfehler beim
Vermerk des Abrufs machte aus dem fertigen Kalender eine 500, und nach der
Rückkehr ins Netz verwarf die Karte den neuen Stand (jetzt ein Zähler der
Knöpfe statt „nur, solange unbekannt"). Jede Korrektur mit Probe, jeder
Rückbau per Skript rot. Danach Typprüfung, oxlint, die ganze Suite (417
Dateien, 8796 Proben) und der Build grün.

**Danach entschieden (Betreiber: „ja" zu beidem):** Die Notiz nennt jetzt auch
die Zusammenkunft und die Nummer des Programmpunkts, ohne Uhrzeit —
„Zusammenkunft unter der Woche · Punkt 4". Die Wörter sind die der App
(`tabMid`, `tabWe`, `heftPunkt`; für „Leben-und-Dienst-Zusammenkunft" gibt es
keinen eigenen Schlüssel), die Nummer in den Ziffern der Sprache (Persisch
„۴"). `pendingOfMeeting` reicht dafür `num` des Punkts weiter. Die Tabelle in
`kalender/texte.ts` erzeugte ein Skript aus den Overlays (das persische ZWNJ
roh); `kalender/texte.test.ts` vergleicht sie in allen zwölf Sprachen mit dem
Wörterbuch der App. Gegenprobe: Nummer nicht weitergereicht, Zusammenkunft
vergessen, Ziffern nicht übertragen, ZWNJ verloren — jedes Mal rot.

Und die **Mitgliedsrechte-Probe misst das Abo** gegen den Betrieb, Fälle
(122)–(126): ein Link, den sich das Mitglied ausstellt, liefert ohne Anmeldung
`text/calendar` (Gegenprobe — und zugleich die offene Frage nach der
Plattform); die Tabelle sieht das Mitglied nicht; ein erfundener Link bekommt
404; ein Abo, das das Mitglied selbst für die Person des Admins anlegt, kommt
nicht an (nachgesehen am Link, denn die Tabelle liest auch der Admin nicht);
nach „Abo beenden" bekommt der alte Link 404. Die Attrappe in
`schema-probe.test.ts` fährt dafür die echte Function `kalender`; sie kann
jetzt einen GET an eine Function samt Textantwort und den Filter `or=(…)`, den
die Function für Trolley-Schichten als Person oder Partner schickt — beim
Filtern wie beim Prüfen gegen `schema.sql`.

**Ausgerollt am 22. November 2026** mit `b37e1916` (Betreiber: „Ja, pushen"),
Lauf `45045031038` grün: Migration `20261122100000_kalender-abo` eingespielt
(16 von 16), der Katalog gleich der Folge der Migrationen, alle neun Functions
aktiv und frisch, `verify_jwt` wie `config.toml`, Rauchtest neun von neun —
`kalender` mit dem Handler-CORS und `401 unauthorized`. `sw.js` liefert
`shell-b37e191`. Von Hand, lesend: Abruf ohne Link und mit einem erfundenen
Link je `404 Not found` aus dem Handler (`text/plain`) — der zweite hat in
`kalender_abos` nachgesehen.

**Live bestätigt am selben Abend (Betreiber):** Die Mitgliedsrechte-Probe ist
grün — 0 von 55 verbotenen Versuchen kamen durch, alle 43 Gegenproben gingen
durch, nichts blieb ungemessen. Die Fälle zum Abo zum ersten Mal live: (122)
`200` mit `text/calendar; charset=utf-8` — die Plattform liefert den Kalender
unverändert aus, die Frage aus der Recherche ist damit beantwortet; (123) `403`,
(124) `404`, (125) `403`, (126) `404`. Und Google Kalender hat das Abo am PC per
URL angenommen.

**Offen:** am iPhone aus der installierten App abonnieren — ob „Im Kalender
öffnen" dort den Dialog zum Abonnieren bringt.

## Aufgenommen am 25. November 2026 — Kornblume statt Minze (T205)

Betreiber: „ich würde gern die farben ändern. dieser türkis ton gefällt mir
nicht so." Gezeigt wurden vier Akzentfarben auf dem bestehenden Graphit, jede in
Hell und Dunkel auf echten Ansichten der Entwicklerseite: Linde (Blattgrün),
Kornblume (Blau), Flieder (Violett) und Honig (Gold). Gewählt: **Kornblume**.
Graphit, das Rot der Probleme und die drei Abschnittsfarben des Arbeitshefts
bleiben; später ergänzt (Betreiber): „das icon muss natürlich auch angepasst
werden und auch die erste-schritte animation".

- **Die Werte** (`tokens.css`): als Fläche `#99b5fe` in beiden Darstellungen,
  als Text in Hell `#304aac`; die mittlere Stufe der Auswertung in Dunkel
  `#7589be`. Vier Werte je Darstellung und das Pult des Startbilds der
  installierten App — alle übrigen Stellen hängen an den Tokens, auch der Film
  „Erste Schritte".
- **Warum Blau trägt** (gemessen als Abstand in OKLab, auch mit nachgestellter
  Rot-Grün-Schwäche): Vom Rot der Probleme hebt es sich in beiden Fällen klar
  ab; die Minze und jedes Grün fielen bei Rot-Grün-Schwäche als Text in Hell
  fast mit dem Rot zusammen. Nachbar im Farbkreis ist das Petrol von
  Abschnitt 1; der Abstand ist größer als der der Minze dazu. Der Vorschlag in
  Gold lag auf der Farbe von Abschnitt 2.
- **Logo und Symbole:** das Pult in `logo.svg` und `logo-klein.svg`, daraus
  die vier App-Icons neu (`npm run icons`; das Badge der Push-Meldung ist eine
  Maske und bleibt).
- **Die SVG-Datei des Favicons ließ sich nicht als Bild laden.** Beide
  Logo-Dateien nannten im Kommentar die Tokens mit ihren zwei Bindestrichen,
  und die sind in einem XML-Kommentar verboten: Als Bild geladen blieb die
  Datei leer, ohne Fehlermeldung. Den App-Icons sah man es nicht an —
  `make-icons.mjs` bettet das SVG in HTML ein —, und `index.html` nennt daneben
  einen PNG-Ersatz; was im Tab stand, ist nicht gemessen. Der Kommentar steht
  jetzt ohne die Bindestriche da; `tests/logo-als-bild.test.ts` liest jede
  SVG-Datei in `public/` so streng wie der Browser.
- **Das neue Symbol kommt auf installierten Geräten an.** Chrome lädt ein
  App-Symbol nur neu, wenn sich seine Adresse im Manifest ändert (seit
  Chrome 144 vergleicht es nur noch das Feld `icons`). Die Dateien hießen seit
  Juli gleich — das erklärt, warum am 19. Oktober auf dem Handy des Betreibers
  noch das Symbol von vor zwei Wechseln stand. Im Manifest trägt jedes Symbol
  jetzt eine Kennung seines Inhalts (`icon-192.png?v=…`,
  `scripts/symbol-kennung.mjs`); `npm run icons` führt sie nach,
  `scripts/symbol-kennung.test.ts` hält sie mit den Dateien zusammen. Die
  Dateien selbst heißen wie bisher. Am iPhone wechselt das Symbol nur durch
  erneutes Hinzufügen zum Home-Bildschirm.
- **Druck:** In den drei Druck-Stilen steht der Akzent als Tinte, jetzt das
  dunkle Blau.
- **Wortlaut:** Die Kommentare nennen die Farbe nicht mehr beim Namen, sondern
  „Akzent" — ein Farbwechsel geht so nicht wieder durch 36 Dateien. Im
  Planer-Handbuch füllt sich der eigene Platz „in Blau", und in der Auswertung
  einer Person ist „Blau" eine Aufgabe.

**Geprüft:** `npm run contrast` — aller Text besteht in beiden Paletten. Die
App im neuen Stand gegen den gezeigten Vorschlag: 24 Ansichten (zwölf je
Darstellung, Handy und Desktop, darunter Planen, Zuteilen, Auswertung und
Profil) Pixel für Pixel gleich; die Gegenprobe mit dem alten Stand weicht ab.
Der Film „Erste Schritte" Szene für Szene in Hell und Dunkel angesehen, das
Pult dort gemessen (`rgb(153, 181, 254)`); der Wochenbogen gedruckt, sein
Akzent gemessen (`#304aac`). Die neue Probe zum Favicon war gegen den alten
Stand rot („malformed comment"), beide Dateien laden jetzt als Bild mit
512 × 512. Typprüfung, oxlint (nur `Spur.tsx:112`), die ganze Suite
(420 Dateien, 8823 Proben) und der Build grün. Laufzeit-Messung, voller Satz
mit axe: 732 Läufe in 326 s ohne Befund. Alle 29 Handbuch-Bilder neu
aufgenommen, die Maße wie vorher, geändert nur Grün zu Blau. Das Manifest des
gebauten Stands im echten Chrome: keine Beanstandung, jede Symbol-Adresse
liefert ihr PNG in der genannten Größe.

**Nach `/code-review max`** (Betreiber: „nur review ohne simplify"; die Winkel
nacheinander): sieben Befunde, sechs behoben. Der wichtige sind die
Symbol-Adressen ohne Kennung (oben). Dazu: Die README beschrieb das Logo noch
in Gold auf Petrol und das maskable-Icon auf Weiß — auf den Stand gebracht.
`npm run contrast` prüft jetzt auch den Text auf den Stufen der Auswertung und
auf der getönten Akzentfläche (fünf Paarungen; Gegenprobe mit einer zu dunklen
Stufe: rot). Die Probe zu den SVG-Dateien liest den Ordner statt zweier Namen.
Ein Kommentar berief sich auf eine Messung der alten Werte, und dieser Eintrag
sagte über das Favicon mehr, als gemessen war. Der Fokusring der
Eingabefelder hat in Hell rund 2,7 : 1 gegen die Karte (mit der Minze
2,5 : 1) — bewusst weich gestaltet; 3 : 1 bräuchte 65 bis 70 % statt 55 %
Deckung. **Entschieden am 26. November 2026** (Betreiber: „So lassen").

**Ausgerollt am 25. November 2026** mit `42507d5d`, Lauf `45711892198` grün
(build, ausrollen, deploy); an Datenbank und Functions änderte der Commit
nichts. `sw.js` liefert `shell-42507d5`. Das Manifest der Produktion nennt die
drei Symbole mit Kennung, Chrome beanstandet nichts, jede Adresse liefert ihr
PNG, und dessen Prüfsumme ist die Kennung; das Favicon lädt als Bild. Im
ausgelieferten CSS steht der Akzent `#99b5fe`, die Minze nirgends mehr. Der
Motion-Clip (T132) ist auf Wunsch des Betreibers ebenfalls auf Blau gestellt
(sieben Farbstellen in seinen Dokumenten, sonst unverändert).

**Offen:** ob das Symbol auf einem Handy mit installierter App von selbst
wechselt. Chrome frischt die App erst auf, wenn sie geschlossen ist, das Gerät
lädt und im WLAN hängt; `about://webapks` zeigt den Stand.

## Aufgenommen am 28. November 2026 — Bedienbarkeit für ältere Nutzer (T206–T219)

Betreiber: „schau nochmal über alle abläufe und UI elemente drüber, ob das
einfach bedienbar ist - auch für ältere menschen, die nicht so gut sind im
umgang mit technik". Durchgesehen wurden alle 56 Ansichten und Blätter am Handy
(375 px), 25 Abläufe eines Verkündigers mit echten Tipps, die größte
Schriftstufe bei 360 px, die dunkle Darstellung und alle deutschen Texte der
Oberfläche. Bewertet mit dem Blick „ältere, wenig technikgeübte Nutzer": 29 von
40 (Nielsen; die 27 vom 18. November galten dem allgemeinen Blick und sind
nicht vergleichbar). Sechzehn Befunde, einzeln entschieden („frag mich die
einzelnen befunden und offenen fragen einzeln ab"), dann: „Gleich alles
umsetzen".

**Bewusst nicht** (jeweils „So lassen"):
- die Schriftgröße schon auf der Anmeldeseite und im Film anbieten, eine
  größere Voreinstellung (Befund 3c)
- das Wort „Menü" am Menü-Knopf (4) — das Menü bleibt an der Seite, wie am
  11. Oktober entschieden
- die ganze Zeile als Tippfläche eines Schalters (5); die Schalter messen
  weiter 54 × 32 px
- „Grund (optional)" (aus 13)
- das Handbuch in der App (15) — es bleibt auf GitHub, wie am 1. November
  entschieden

| T | Befund | Entscheidung |
| --- | --- | --- |
| T206 | „Abwesenheit eintragen" sagt die Aufgaben im Zeitraum mit ab (die Schalter stehen an, T181). Am Handy lag die Liste unter dem sichtbaren Teil, und der Satz am Knopf sprach weiter von einem „Konflikt" | Die Schalter bleiben an. Die Liste steht gleich unter dem Kalender, vor dem Grund; über dem Knopf steht „Aufgaben, die du damit absagst: 2", und der Knopf heißt „Eintragen und 2 absagen" |
| T207 | In „Meine Aufgaben" hieß ein Haken-Symbol „noch bestätigen"; bestätigte Zeilen trugen nur einen dunkleren Punkt, die Zeilen auf dem Start gar keinen Stand | Wörter statt Symbole: der Knopf „Bestätigen", danach „Bestätigt" mit Haken oder „Verhindert"; auf dem Start „Zu bestätigen", „Bestätigt", „Verhindert" |
| T208 | Tag und Uhrzeit jeder Aufgabe standen in 13,5 px und grau | Die Terminzeilen wachsen auf 15 px und werden dunkler; die Erklärsätze bleiben |
| T209 | Die Schriftgröße stellte man über einen 16 px hohen Schieberegler ein; die beiden „A" daneben taten nichts | Fünf Knöpfe, jeder mit einem „A" in seiner Größe |
| T210 | „Weiter" beim Anmelden mit unvollständigem Code: blass, ein Tipp sagte nichts | Der Tipp sagt, was fehlt („Der Code hat 8 Zeichen – noch zu tippen: 4"), und stellt die Schreibmarke ins Feld |
| T211 | „Zettel scannen" ohne Kamera: Die Meldung rät zum Eintippen, darunter stand nur „Abbrechen" | Der Knopf „Code eintippen" unter der Meldung |
| T212 | „Dazukommen" bei den Trolleys trug mit einem Tipp ein und benachrichtigte den anderen | Der Tipp öffnet den Termin; erst der Knopf dort trägt ein (wie T185) |
| T213 | Eine Bestätigung ließ sich nicht zurücknehmen, auch nicht nach „Alle 5 bestätigen" | „Rückgängig" in der Meldung nach dem Bestätigen; sie steht dann zehn Sekunden |
| T214 | „Zugang erneuern" klang nach Pflege, sperrt aber Zettel und Link und meldet die übrigen Geräte ab | „Zettel und Link sperren", die Rückfrage „Wirklich sperren?" |
| T215 | Kalender-Abo: die Wege für Apple, Google und Outlook untereinander; am Android-Handy erfuhr man erst nach dem Ausstellen des Links, dass es einen Computer braucht | Je Gerät der eigene Weg, das Übrige hinter „Anderes Gerät"; am Android-Handy steht der Satz schon auf der Karte |
| T216 | „Alle löschen" stand rot umrandet neben dem Titel der Mitteilungen (T140) | Am Ende der Liste; die Rückfrage mit zwei Tipps bleibt |
| T217 | Wörter: „Push-Mitteilungen", „Offline … online", „Datenbank", „ERNEUT VERSUCHEN"; „Austragen" fragte mit „Wirklich entfernen?" nach; „Abbrechen" stand direkt unter „Absagen"; „S-89" ohne Erklärung | „Mitteilungen auf dieses Gerät", „Keine Verbindung – ändern geht erst wieder mit Internet", die Fehlerseite ohne „Datenbank" und mit „Erneut versuchen", „Wirklich austragen?", „Zurück", „Zettel (S-89)" |
| T218 | Trolley: „Eintragen" blieb blass, solange kein Partner gewählt war — ohne einen Satz dazu | „Wähle zuerst einen Partner." |
| T219 | Beim Planen: „Partner entfernen" 24 px hoch, „Drucken" 30, das Ortsfeld der Treffpunkte 23, Lied- und Themenfeld 34–36, „+ Hinzufügen" 32, „S-89 anzeigen" 36; Beschriftungen in 11 px; der Reiter „Woche einrichten" nur ein Zeichen | 44 px Tipphöhe, die Beschriftungen 12,5 px, der Reiter trägt sein Wort. Am 18. November hieß es noch „44 statt 24 px: bewusst nicht" — das gilt für diese Stellen nicht mehr, für die Schalter weiter |

**Umgesetzt am 28. November 2026.**

- **T206:** Was das Eintragen absagt (`betroffen`) und was bleibt, rechnet das
  Blatt einmal. „Bestehende Zuteilungen sehen die Planer als Konflikt" steht
  nur noch, wenn nichts abgesagt wird oder eine Aufgabe bleibt. Im Knopf steht
  die Zahl ohne Hauptwort — „2 Aufgaben" wäre bei 1 falsch (`KEIN_NOMEN` in
  `ui.test.ts`).
- **T207, T208:** `ZusageStand` zeigt den Stand als Wort. Die Zeile unter
  „Meine Aufgaben" (`AufgabenZeile`) hat oben Titel und Knopf, darunter über
  die ganze Breite den Termin — neben dem Wort-Knopf brach er am Handy in drei
  Zeilen. Die ganze Zeile öffnet die Aufgabe. `AufgabeWann` hält Tag und
  Uhrzeit zusammen: Passt nicht alles in eine Zeile, bricht sie nach dem
  Abstand („In 13 Tagen ·"). Die Klasse `.wann-zeile` (15 px, `--text2`) tragen
  auch die Angebote, die Trolley-Listen, das Blatt beim Öffnen und die
  Start-Zeilen.
- **T209:** Die Knöpfe stehen im Stil der `Wahl`. Das „A" jeder Stufe ist fest
  in px gesetzt, nicht mal `--fs`: Es zeigt, was der Tipp bringt.
- **T212:** `PartnerGesucht` öffnet das `TerminBlatt`; dort steht jetzt auch,
  wer davon erfährt.
- **T213:** Die Meldung trägt eine Handlung (`Toast.handlung`), die Aktion
  `zusageZurueck` löscht die eigene Zeile in `confirmations` — ohne Zeile ist
  eine Zusage offen. Das Löschen wartet, bis die Zusage davor geschrieben ist,
  und eine neue Zusage wartet auf das Löschen. Nur aus dem offenen Stand: Nach „Doch bestätigen" gibt es den Knopf nicht,
  denn zurück führte dort nur eine neue Absage. An der Datenbank ändert sich
  nichts; `supabase/zusage-zuruecknehmen.test.ts` misst gegen eine echte
  Postgres, dass ein Mitglied die eigene Zeile löscht und keine fremde.
- **T214:** Die Schlüssel heißen `zugangSperren…`; die Aktion der Function
  heißt weiter `erneuern`.
- **T215:** `lib/geraet.ts` liest die Art des Geräts aus der Kennung des
  Browsers (ein iPad meldet sich als Mac). Was sie nicht verrät, gilt als
  Rechner — dort stehen alle Wege.
- **T219:** Das Ortsfeld bleibt so flach wie eine Textzeile; Titel und Feld
  stehen in einem `label` (die Besuchs-Marke daneben), zusammen sind es 44 px. Die Karte „Woche
  einrichten" steht am Handy in einer eigenen Zeile über die ganze Breite
  (`@container`, 30em) — neben den Tagen brach im Russischen „вос-кре-сенье"
  in drei Zeilen.
- **Übersetzungen:** zwölf neue, vier umbenannte und neun geänderte Texte in
  allen elf Sprachen, mit den Wörtern der Nachbartexte; Zahlen als
  „Bezeichnung: n". „Es fehlen noch 1" wäre falsch gewesen — der Hinweis zum
  Code heißt deshalb „noch zu tippen: n".
- **Messung:** `laufzeit-auftraege.mjs` kennt zwei weitere Blätter: die
  Abwesenheit über einen Zeitraum mit Aufgaben und den Trolley-Termin.

**Geprüft:** Typprüfung, oxlint (nur `Spur.tsx:112`), die ganze Suite
(422 Dateien, 8874 Proben) und der Build grün. Je Regel eine Sabotage im
Quelltext, 40 insgesamt, alle von den neuen Proben gefangen.
Laufzeit-Messung, voller Satz mit axe: 756 Läufe in 369 s ohne Befund (ein
Lauf davor meldete `ERR_INSUFFICIENT_RESOURCES`, die Wiederholung nicht).
Im echten Chrome am Handyformat mit echten Tipps nachgefahren: Abwesenheit
14.–22. September (Fuß „Aufgaben, die du damit absagst: 2", Knopf „Eintragen
und 2 absagen"; eine behalten: 1, und der Konflikt-Satz steht wieder),
Bestätigen und „Rückgängig", die Schriftknöpfe (58 × 52 px), der Code-Hinweis,
der Scanner ohne Kamera, „Dazukommen" (keine Meldung vor dem Knopf im Blatt),
das Kalender-Blatt, Planen in Deutsch und Russisch. Der Anteil der Zeichen
unter 14 px in den Ansichten eines Verkündigers fiel von 41,7 auf 30,8 %; dort
bleiben unter 44 px nur die Schalter und die Zeile einer Mitteilung (42 px).
Handbücher: 22 Stellen bei den Verkündigern, fünf bei den Planern; elf Bilder
neu aufgenommen, die übrigen achtzehn sind Byte für Byte gleich.

**Nach `/simplify` und `/code-review max`:** Vereinfacht wurden die Wörter
des Abwesenheits-Blatts (je Art an einer Stelle), die Kette der Zusagen (ohne
die Ergebnisse aller früheren mitzutragen), die Meldung (ein Weg mit und ohne
Knopf), die Aufgaben-Zeile (`useAppDispatch`) und der Hinweis zum Takt im
Kalender-Blatt. Die Review fand sechs Befunde, alle behoben:
- Eine neue Zusage überholte ein laufendes „Rückgängig": Bestätigen,
  Rückgängig und gleich wieder bestätigen — bei langsamem Netz kam die neue
  Zusage vor dem Löschen an, und das Löschen nahm sie mit (hier „Bestätigt",
  in der Datenbank keine Zeile). Sie wartet jetzt auf das Löschen; ohne
  laufendes Zurücknehmen geht sie wie bisher sofort hinaus.
- Der Kopf des Aufgaben-Blatts stellte „Morgen ·" am Handy als schmale Spalte
  neben den Termin: `AufgabeWann` lieferte zwei Teile, und in einem
  Flex-Rahmen wird jeder ein eigenes Kind. Es gibt jetzt ein Element zurück.
- Im Treffpunkt-Kopf stand die Besuchs-Marke (ein `div`) im `label`; sie
  steht jetzt daneben, sichtbar ändert sich nichts.
- Dazu Kommentare, die noch den Regler, den Reiter ohne Wort und „Zugang
  erneuern" nannten, ein falscher Komponentenname und eine Probe, die
  `chain.then` ohne Aufräumen umbog.

Danach geprüft: Typprüfung, oxlint, die ganze Suite (422 Dateien, 8876
Proben) und der Build grün; die Sabotage am Warten der Zusage fängt die neue
Probe, 41 Sabotagen insgesamt. Der Kopf des Blatts im Browser nachgemessen
(375 px: „Morgen ·" in der ersten Zeile, der Termin geschlossen darunter, wie
auf der großen Karte), der Treffpunkt-Kopf ebenso (`label` 45 px hoch, das
Feld 169 × 23). Die vier Handbuch-Bilder vom Planen der Treffpunkte neu
aufgenommen: pixelgleich.
Die Laufzeit-Messung lief danach gemeinsam mit dem Nachtrag (T220–T224, unten).

**Nicht geprüft:** echte Geräte — die Kamera-Abfrage, die Kennung eines
Android-Handys und eines iPhones, „Rückgängig" gegen die Datenbank des
Betriebs (die Entwicklerseite schreibt nicht); die Reihenfolge von Zusage und
Zurücknehmen nur gegen eine Attrappe, nicht über ein echtes langsames Netz.

**Stand:** ausgerollt am 28. November 2026 mit `a939f352`, zusammen mit dem
Nachtrag T220–T224 (unten).

## Nachgetragen am 28. November 2026 — überladene Blätter (T220–T224)

Betreiber, mit einem Bild vom Handy (Blatt „Automatisch zuteilen", darin der
Knopf „Leeren: Hilfsdienste · Sonntag" in drei Zeilen): „eigentlich dachte ich
du findest sowas wie das hier. zum einem ist der 'Leeren' button unten zu viel
text, denn es ist dreizeilig und zum anderen sind das zu viele optionen für
einen dialog. muss man beim zuteilen unbedingt gleichzeitig vorher noch leeren
können - nein."

Die Durchsicht T206–T219 hatte das Blatt gemessen und nicht gemeldet: Sie
bewertete Schriftgröße, Trefferflächen und Kontrast, aber weder den Umbruch
eines Knopfs noch die Handlungen eines Blatts. Nachgeholt mit einem Kriecher
(`kriechen.mjs`, Arbeitskopie `rundgang/`), der in allen Ansichten der
Laufzeit-Messung jeden Knopf antippt und jedes Blatt misst, das aufgeht — je
Knopf die Zeilen seines Texts in Standard und Stufe 1,3, je Blatt die
Bedienelemente nach Art. Gemessen wurden 43 Ansichten und über hundert Blätter;
die Befunde einzeln entschieden.

**Bewusst nicht:**
- der Reiter „Gruppen- / besuche" im Predigtdienst (Befund 22): getrennt nach
  den Regeln der Sprache, das Zeichen darüber zeigt, wohin er führt
- „Einspringen" im Blatt beim Öffnen unter den Bestätigungen: vom Betreiber so
  verlangt (ein offenes Ersatzgesuch wird beim Öffnen vorgelegt wie eine
  Bestätigung) — kein Befund

| T | Befund | Entscheidung |
| --- | --- | --- |
| T220 | Im Blatt „Automatisch zuteilen" stand neben „Zuteilen" „Leeren: Hilfsdienste · Sonntag" — am Handy dreizeilig und eine zweite, zerstörende Handlung im selben Blatt; bei den Treffpunkten ebenso „Leeren" | Leeren entfällt in beiden Blättern. Nach dem automatischen Zuteilen steht zehn Sekunden „Rückgängig" in der Meldung: Es leert genau die eben besetzten Plätze, wo noch dieselbe Zuteilung steht. Einzelne Plätze über „Entfernen"; ein Leeren ganzer Wochen gibt es nicht mehr |
| T221 | „Person entfernen": „Plätze freigeben" neben „Stehen lassen" brach schon in der kleinsten Schrift auf zwei Zeilen, darunter „Abbrechen" | Untereinander, jeder Knopf über die ganze Breite |
| T222 | Treffpunkt-Leiter zuteilen: oben das Freitextfeld „Name" mit „Übernehmen" (für den Kreisaufseher), darunter „Name suchen" — wer suchen wollte, trug einen Freitext statt der Person ein | Suche und Liste zuerst („Wer übernimmt?"), der Freitext hinter dem Verweis „Jemand von außerhalb (z. B. Kreisaufseher)" unter der Liste |
| T223 | Auswertung am Handy: die Kacheln zu zweit, Titel in drei Zeilen („Treffpunkte, / Absagen, / Ballungen") | Am Handy eine Kachel je Zeile, ab dem Tablet das Raster |
| T224 | Abwesenheit: „Von" und „Bis" brachen um („Mo., / 14. September") | Der Monat kurz: „Mo., 14. Sept." |

**Umgesetzt am 28. November 2026.**

- **T220:** `data/planung/auto-zurueck.ts` merkt, was die Automatik gesetzt
  hat (`neuBesetztePlaetze`, `neuBesetzteTreffpunkte`: Schlüssel, Name,
  Person), und `autoZuruecknehmen` leert es, wo es noch so steht, samt den
  Zusagen dort. Die Aktion `autoZurueck` hängt an der Meldung
  (`mitRueckgaengig`, derselbe Helfer wie beim Zurücknehmen einer Zusage).
  Entfernt: die Aktionen `clearAssignments` und `fsClear` mit ihren
  Datenfunktionen und Proben, `entschaerfen` im Zwei-Tipp-Knopf, die Texte
  `leeren`, `leerenSicher`, `leerenUmfang`, `leerenAlles` und `toastGeleertN`
  in allen zwölf Sprachen. Der Fuß beider Blätter ist der übliche: „Zuteilen"
  breit, „Abbrechen" daneben.
- **T222:** Steht schon ein Freitext-Leiter da, ist das Feld gleich offen;
  nach dem Tipp auf den Verweis steht die Schreibmarke darin.
- **Übersetzungen:** `toastAutoZurueck` und `fsExternVerweis` in allen elf
  Sprachen, der Kreisaufseher mit dem Fachwort jeder Sprache.
- **Handbücher:** Planer §3 heißt „Automatisch zuteilen" (statt „… & leeren")
  und erklärt „Rückgängig"; dazu der Gastredner, die Treffpunkte, die
  abgeschaltete Gruppe, der Leiter von außerhalb und die Kacheln, bei den
  Verkündigern der Gruppenaufseher. In der Funktionsübersicht Nr. 43 (und die
  Datei von Nr. 42, die seit T121 anders heißt).

**Dazu, als Nachtrag zur Review von T213:** Die Meldung mit „Rückgängig" lag
bei offenem Blatt über seinem Fuß — im Blatt beim Öffnen zehn Sekunden über
„Später", und an dessen Stelle stand „Rückgängig". Bei offenem Blatt steht sie
jetzt oben (`shell.css`, `tests/meldung-bei-offenem-blatt.test.ts`). Und ein
Ersatzgesuch kurz nach „Rückgängig" wartet wie die Zusage auf das Löschen,
dessen Trigger die frischen Zeilen „Ersatz gesucht" sonst gleich wieder
abräumte.

**Geprüft:** Typprüfung, oxlint (nur `Spur.tsx:112`), die ganze Suite
(423 Dateien, 8884 Proben) und der Build grün; ein erster Lauf fand die
Container-Abfrage der Kacheln vor ihrer Grundregel (`bedingte-regeln-kaskade`),
die damit wirkungslos war. Je Regel eine Sabotage, 18 neue (59 insgesamt), alle
gefangen — eine erst, nachdem eine Probe dazukam (die Zusage am
zurückgenommenen Platz). Laufzeit-Messung, voller Satz mit axe: 756 Läufe in
474 s ohne Befund (ein Lauf davor meldete in drei Läufen des Blatts S-89
`ERR_INSUFFICIENT_RESOURCES` und Zeitüberschreitungen; allein gefahren waren
dieselben zwölf Läufe sauber). Im echten Chrome am Handyformat
nachgemessen: Die vier Knöpfe stehen in einer Zeile, auch bei Stufe 1,3;
„Rückgängig" nach „Automatisch" macht sechs, drei, wieder sechs offene Plätze
und meldet „Zurückgenommen · wieder offene Plätze: 3"; die Meldung steht bei
offenem Blatt bei 12–72 px, das Blatt beginnt bei 97 px. Das Handbuch-Bild der
Auswertung (Tablet) ist pixelgleich.

**Nicht geprüft:** „Rückgängig" gegen die Datenbank des Betriebs (die
Entwicklerseite schreibt nicht) und echte Geräte.

**Ausgerollt am 28. November 2026** mit `a939f352` (T206–T224 in einem
Commit), Lauf `46158046395` grün (build, ausrollen, deploy), die
Laufzeit-Messung der CI ebenso. An Datenbank und Functions änderte der Commit
nichts (Plan: „Migrationen: nein · Functions: nein"); `scripts/ausrollen-pruefen.mjs`
meldet vier von vier. `sw.js` liefert `shell-a939f35`. Im ausgelieferten Code
stehen die neuen Texte („Zurückgenommen · wieder offene Plätze", „Jemand von
außerhalb (z. B. Kreisaufseher)", „Zettel und Link sperren", „Mitteilungen auf
dieses Gerät"), die alten („Geleerte Zuteilungen", „Leeren: … · …", „Zugang
erneuern") nicht mehr; im CSS steht die Meldung bei offenem Blatt oben.
Gegenprobe kurz vor dem Ausrollen gegen `shell-6b3e8e8`: alles umgekehrt.

**Offen:** „Rückgängig" nach dem Bestätigen und nach „Automatisch" gegen die
Datenbank des Betriebs, und der Blick am echten Gerät.

## Aufgenommen am 30. November 2026 — Namen in eigener Farbe, Pfeil am Platz (T225)

Betreiber: „kannst du mir mal zeigen wie es aussehen würde, wenn man alle namen
in einer leicht anderen farbe sehen würde um das ganze hervorzuheben, damit es
nicht nach einer wand von text aussieht", dazu: „woran man erkennen kann, dass
man bei der planung auf einen namen klicken kann, um die zuteilung zu ändern -
das ist momenten nicht so ersichtlich". Gezeigt als Vergleichsseite mit echten
Ansichten der Entwicklerseite, je mit dem heutigen Stand daneben, Hell und
Dunkel, Handy und Desktop: für die Namen Schiefer und Kornblume, für die Plätze
„Feld mit Pfeil" und „Nur Pfeil". Gewählt: **Schiefer** und **Nur Pfeil**.

- **Die Namensfarbe** (`--name` in `tokens.css`): Hell `#314168`, Dunkel
  `#c5d1ec` — ein Graublau aus dem Ton des Akzents, in Hell dunkel, in Dunkel
  hell; 10,1 : 1 und 10,9 : 1 auf der Karte. Bewusst nicht der Akzent selbst: Blau steht in der
  App für Antippbares und für „du". Im Akzent sähen die Namen im Programm aus
  wie Verweise, und am Handy wäre „Du" nur noch fetter als die Namen daneben.
- **Wo:** Jeder Name, der sagt, wer etwas macht, steht in einem eigenen
  Element `Name` (`.name`), auch mitten im Satz (`SatzMitNamen`, `NamenSatz`):
  Programm und Hilfsdienste, Treffpunkte, Gruppenbesuche, Trolleys, Weitere
  Pläne, Meine Aufgaben, Freie Plätze, Tauschen, Anwesenheit; beim Planen die
  Plätze, „Zu klären", Zuteilen, Zusagen, Plan senden und Vortragsplan; in den
  Einstellungen „Wer plant" und Aufseher und Gehilfe der Gruppen. Ein eigenes
  Element statt einer Klasse am vorhandenen: So gewinnt die Farbe gegen die der
  Zeile (`.wp-liste-wer` steht in `--text2`). Der eigene Eintrag in den
  Weiteren Plänen hebt sich damit nur noch durch Fettdruck und den Punkt im
  Akzent ab; seine eigene Farbregel ist fort.
- **Nicht:** wo die Person selbst der Gegenstand ist (Personenliste, Person,
  Profil, die Auswahl beim Zuteilen, Auswertung); in Meldungen, Rückfragen und
  Beschriftungen für Vorleseprogramme; in Zeilen, die als Ganzes eine Farbe
  tragen — rot ein Problem (Gruppenbesuche), im Akzent „Simon Krüger fragt
  dich", blass Vergangenes (Weitere Pläne, Vortragsplan). Offene Plätze
  („— offen —", „Zuteilen") und „Du" bleiben, wie sie waren. Gedruckt sind
  Namen schwarz.
- **Der Pfeil am Platz:** Jeder Platz beim Planen trägt am Ende den Pfeil
  „weiter" (`Zeichen`) wie jede andere Zeile, die etwas öffnet (Personen,
  Aufgaben, Einstellungen); vorher sah er aus wie Text. Am Desktop wird die
  Zeile unter dem Zeiger leicht grau. Dafür ragt jeder Platz 10 px über seine
  Spalte hinaus und holt sie innen wieder ein — bisher tat das nur der
  gewählte.

**Geprüft:** `npm run contrast` mit drei neuen Paarungen (Namen auf Karte, Feld
und erhabener Fläche), alle bestanden. Die App gegen den gewählten Vorschlag,
noch vor dem Nachtrag unten: zehn Ansichten der Namen (Programm unter der
Woche, Wochenende, Treffpunkte, Desktop; Hell und Dunkel) bytegleich, acht
Ansichten des Planens ohne Abweichung über 24 je Kanal — darunter nur die
Kanten des Pfeils, SVG statt Maske; die Gegenprobe gegen den alten Stand
weicht in 40 553 Pixeln ab. Seit dem Nachtrag weicht das Planen dort gewollt
ab, wo der Name nicht mehr umbricht. Neue Probe `src/bausteine/name.test.tsx`:
die Bausteine, eine Person am Platz, ein Platz beim Planen in allen vier Lagen,
„mit wem" beim Trolley, und über ganze Ansichten — Programm in drei Reitern,
Planen, Zusagen, Plan senden, Meine Aufgaben, Freie Plätze, Trolleys,
Gruppenbesuche, Weitere Pläne und die Einstellungen —, dass jeder Name einer
Person in der Namensfarbe steht und kein offener Platz; fünfzehn Sabotagen im
Quelltext, alle rot. Typprüfung, oxlint (nur `Spur.tsx:112`), die ganze Suite
(424 Dateien, 8914 Proben) und der Build grün. Handbücher: je ein Satz, 16
Bilder neu, geändert nur Namen und Pfeile. Beim Vergleich der Bilder gegen HEAD
reicht die übliche Schwelle 40 hier nicht: `--text2` und Schiefer unterscheiden
sich je Kanal nur um bis zu 29.

**Nachentschieden am 1. Dezember 2026** (Betreiber, per Abfrage: „Name
einzeilig"): Mit dem Pfeil — er kostet 30 px — brach am Handy bei den
Hilfsdiensten „Ulrich | Lang" um, wie auf der Vergleichsseite. Jetzt nimmt sich
der Name zuerst seine ganze Breite (`flex: 1 0 auto`), und Rolle und Hinweis
rücken bei Platzmangel in die zweite Zeile, rechts. In der schmalen Spalte am
Desktop steht die Rolle damit meist unter dem Namen.

**Nach `/code-review max`** (Betreiber: „Nur /code-review max", ohne
/simplify; die Winkel nacheinander): acht Befunde, alle behoben, je einzeln
abgefragt. Der wichtige: `tests/kein-wortbruch.test.ts` schrieb für den Namen
beim Planen noch `flex: 1 1 0` fest und war seit dem Nachtrag rot — die Probe
prüft jetzt `1 0 auto`, ihr Zweck (die Rolle rückt unter den Namen, kein Bruch
mitten im Wort) bleibt. Dazu: Aufseher und Gehilfe der Gruppen in den
Einstellungen ebenfalls in der Namensfarbe, wie „Wer plant" daneben; die Probe
über alle Ansichten mit Namen statt nur Programm und Planen; die tote
Farbregel des eigenen Eintrags in den Weiteren Plänen fort; drei Stellen im
Wortlaut (ein Kommentar, die Farbe in Dunkel, der Satz zum Pfeil im
Planer-Handbuch).

**Ausgerollt am 1. Dezember 2026** mit `f1ceb896`, Lauf `46600925181` grün
(build, ausrollen, deploy), die Laufzeit-Messung der CI ebenso. An Datenbank
und Functions änderte der Commit nichts; `scripts/ausrollen-pruefen.mjs`
meldet vier von vier. `sw.js` liefert `shell-f1ceb89`. Im ausgelieferten CSS
steht `--name` in beiden Darstellungen (`#314168`, `#c5d1ec`) und `.name` nur
für den Bildschirm; die Farbregel des eigenen Eintrags der Weiteren Pläne ist
fort.

**Offen:** der Blick am echten Gerät.

## Aufgenommen am 1. Dezember 2026 — Die Auswertung neu denken (T226)

Betreiber: „die auswertung müssen wir nochmal komplett überdenken. so richtig
sinnvolle infos kann man da nicht raus ziehen. nimm das erstmal nur auf die
todo liste".

### T226 · Die Auswertung neu denken ✅ umgesetzt und ausgerollt (1. Dezember 2026)

**Entschieden am 1. Dezember 2026** (per Abfrage, nach „mach weiter"): Die
Auswertung geht von Fragen aus, auf die eine Handlung folgt — nicht mehr von
Kennzahlen, die vor allem zeigen, dass die Last gleich verteilt ist. Gewählt
sind alle vorgeschlagenen:

- **Wen haben wir übersehen?** — wer lange keine Aufgabe hatte, obwohl er sie
  haben könnte, mit Weg direkt zum Einplanen.
- **Wo brauchen wir mehr Leute?** — Bereiche auf wenigen Schultern, und wer
  dafür in Frage käme (freigeben, ausbilden).
- **Schulungsaufgaben im Blick** — je Schüler: wann zuletzt, welche Lektion,
  mit welchem Partner.
- **Wer braucht einen Anruf?** — wer oft absagt, Zuteilungen nicht bestätigt
  oder kein Konto hat.
- Dazu **Anwesenheit je Monat** als Zahlen (Zusammenkünfte, Durchschnitt,
  davon per Video), **Treffpunkte und Gruppenbesuche** (wer leitet wie oft,
  wann war jede Gruppe zuletzt besucht) und **Trolleys** (wie oft genutzt,
  welche Termine ohne Partner blieben).

**Für beide:** oben das Dringende fürs Planen, darunter der Überblick für Admin
und Älteste. **Die heutige Auswertung wird ersetzt** (Kennzahlen, „Zu oft, zu
selten", Person × Bereich, Wartezeiten, Ballungen); was beim Zuteilen schon
steht, fällt hier weg. Vor dem Entwurf: jede Frage mit den echten Daten messen,
nur gelesen, nur Zahlen.

**Gemessen am 1. Dezember 2026** an der Sicherung vom 30. November (lokal, der
Rechenweg der App, nur Zahlen; 52 Wochen, 103 Zusammenkünfte, 1400
Einteilungen). Die heutige Auswertung findet fast nichts — kein Bereich knapp,
niemand „nie dran", 18 Hinweise —, die neuen Fragen dagegen schon:

| Frage | Ergebnis |
| --- | --- |
| Übersehen | von 85 Personen mit Bereich 18 seit über acht Wochen ohne Aufgabe (15 bis zwölf, drei bis 26 Wochen), sieben davon auch ohne etwas Geplantes |
| Mehr Leute | Ton und Video: acht Personen, jeder alle 4,4 Wochen (12× im Jahr); Mikrofone alle 4,6; Eingang zehn Personen alle 6 Wochen; nach der heutigen Regel nichts knapp, zwei fast knapp |
| Schulungsaufgaben | 174 Schülerteile, alle mit Lektion; 57 Schüler, Median drei Teile; seit dem letzten Teil Median zehn Wochen, 20 über zwölf, sechs über 26; 19 hatten eine Lektion zweimal |
| Treffpunkte | 368, davon 248 ohne eingetragenen Leiter (die Gruppentreffpunkte); 15 Leiter, je Median neun, höchstens 16 |
| Gruppenbesuche, Anwesenheit, Trolleys, Absagen, Konten | noch ohne echte Daten: 0 Besuche, eine Zeile Anwesenheit, zwei Termine, fünf Absagen, vier Konten — der Entwurf muss leer und gefüllt funktionieren |

**Entwurf** als Seite „Neue Auswertung"
(https://claude.ai/artifact/KQMiPsbPamn5W5DYuNuVX7, privat): am Handy und am
Desktop, Hell/Dunkel, „Beispiel" und „Wie heute (Beta)"; Namen erfunden.

**Zum Entwurf entschieden am 1. Dezember 2026** (per Abfrage):

- **Übersehen** — Betreiber: „es sollte nicht pauschal alle typen von
  aufgaben/hilfsdiensten über einen kamm scheren. es sollte berücksichtigt
  werden, wie oft man dran kommen sollte bei der menge der aufgaben und
  verfügbaren leute und da sollte ein deutlicher unterschied bei der person zum
  rest sein. wenn eine person diese aufgabenart erst zugeteilt bekam, dann
  sollte er natürlich nicht auftauchen, weil er vorher nicht eingeteilt werden
  konnte. und abwesenheiten sollten nicht als unregelmäßigkeit gelten." Daraus
  die Regel im Entwurf: je Bereich für sich; der übliche Abstand sind die
  Personen mit dem Bereich geteilt durch die Plätze je Woche (`engpass`);
  genannt wird, wer mehr als doppelt so lange wartet (`LANGE_AB`), gezählt nur
  in Wochen, in denen er einteilbar war (abwesend, keine Zusammenkunft und fester
  Platz zählen nicht); wer schon eingeplant ist oder insgesamt über seiner
  Erwartung liegt, steht nicht da. Das ist die Regel von „wartet lange"
  (`wartezeiten`), nur ohne eigene Liste. **Neu im Bereich:** Die App merkt
  sich künftig den Tag, an dem eine Person einen Bereich bekommt, und zählt erst
  ab da. Die heutigen Bereiche haben keinen Tag; wer dort im ganzen Jahr nie dran
  war, steht deshalb getrennt unter „Noch nie dran — neu im Bereich, oder
  stimmt der Bereich nicht mehr?" (folgt auf „Bereich noch aktuell?").
- **Schulungsaufgaben:** zwei Listen, Schulungsaufgaben und Bibellesung, je
  nach den Wochen seit dem letzten Teil (abwesende nicht gezählt), mit letzter
  Lektion und Partner; eine Lektion zum zweiten Mal im Jahr ist markiert; wer neu
  ist und noch keinen Teil hatte, steht oben. Ein Tipp öffnet die Person mit allen
  Lektionen des Jahres.
- **Anruf:** nur zwei Gründe — eine Zuteilung der nächsten sieben Tage noch
  nicht bestätigt, drei oder mehr Absagen im Jahr. „Kein Konto" fällt weg.
- **Aufbau wie gezeichnet:** am Handy untereinander, am Desktop links „Jetzt zu
  tun", rechts der Überblick. Namen ohne Namensfarbe — in der Auswertung ist die
  Person der Gegenstand (Regel aus T225). Wegfallen soll im Entwurf auch
  „Bereich ergänzen?" (eingeteilt in einem Bereich, den die Person nicht hat).

**Nachgemessen am 1. Dezember 2026**, dieselbe Sicherung:

| Regel | Ergebnis |
| --- | --- |
| Acht Wochen ohne irgendeine Aufgabe (erster Entwurf) | 18 Personen |
| Je Bereich mehr als doppelt so lange gewartet, abwesende Wochen nicht gezählt | 2 Personen: je eine bei Bibellesung und Lesen |
| Hilfsdienste allein | niemand; die längste Wartezeit ist das 1,3-Fache des Üblichen |
| Im Jahr nie dran im eigenen Bereich (eigene Gruppe „Noch nie dran") | 6: dreimal Lesen, zweimal Schulungsaufgaben, einmal Partner |
| Je Bereich nicht halb so oft dran wie erwartet, ab dem ersten Mal | niemand — deshalb nicht im Entwurf |
| Schulungsaufgaben | 46 von 49 dran, 128 Teile, Median drei je Person; seit dem letzten Teil Median elf Wochen, 19 über zwölf, sechs über 26; zwölf mit einer Lektion zweimal |
| Bibellesung | 15 von 16 dran, 46 Teile; Median neun Wochen, fünf über zwölf, zwei über 26; sieben mit einer Lektion zweimal |

Falle für den Bau: Wer die Erwartung erst ab dem ersten Mal einer Person zählt,
muss die Plätze trotzdem durch alle Einteilbaren teilen. Mit nur den schon
Eingeteilten verteilten sich die frühen Plätze des Jahres auf zu wenige, und
fünf Personen standen fälschlich als „nicht halb so oft" da. Die Titel der
Schülerteile kommen wörtlich von jw.org („Gespräche beginnen", „Interesse
fördern", „Menschen zu Jüngern machen", „Unsere Glaubensansichten erklären"),
die Lektion steht in `meta` („4 Min. · th Lektion 11").

**Gebaut am 1. Dezember 2026** (Betreiber: „ja so bauen. nur die überschrift
„Wer braucht einen Anruf?" ändern in etwas weniger aggressives. z.b. „Wer sagt
oft ab?""). Die Karte heißt **„Zusagen im Blick"** — „Wer sagt oft ab?" träfe
nur einen ihrer zwei Gründe (meine Wahl, im Bericht genannt).

- **Der Tag je Bereich:** Spalte `persons.priv_seit` (Bereich → Tag), Migration
  `20261201100000_bereich-seit.sql` und `schema.sql`; `Person.privSeit`,
  `bereicheSeit` (helpers.ts), gesetzt in `updatePerson` (jeder Weg, der
  Bereiche schaltet). Skripte, die Personen anlegen, lassen ihn leer — „Tag
  unbekannt", wie bei allen Bereichen von davor.
- **Rechnung:** `src/data/auswertung.ts` — `wartezeiten` zählt ab dem Tag des
  Bereichs, wer nie dran war und keinen Tag hat, ist `nieDran` statt `lange`;
  `uebersehen`, `inFrage` (verwandter Bereich ab der Hälfte Überschneidung,
  Brüder, wo alle mit dem Bereich Brüder sind), `treffpunktLeiter`,
  `gruppenbesuchStand`; die Erwartung verteilt einen Platz nur auf die, die den
  Bereich da schon hatten. Fort: Kennzahlen, Matrix, „einseitig", Pflege,
  Ballungen, Absagen je Bereich, Hinweise, „Schnell wieder dran". Neu
  `src/data/schulung-auswertung.ts` (Listen, Lektion über `schulungspunkt` aus
  s89.ts, doppelte Lektion, Teile der Person) und `zusagenImBlick`
  (zusagen.ts). Trolleys: `trolleyRueckblick`, die vergangenen Termine lädt die
  Auswertung nach (`trolleyTermineLaden`) — **die letzten vier Wochen**, weil die
  Datenbank sie acht Wochen hält; ein Jahr hieße, die Aufbewahrung zu ändern.
- **Ansicht:** `src/auswertung/` neu (`Karte.tsx`, `JetztZuTun.tsx`,
  `Ueberblick.tsx`, `kontextBauen` in kontext.ts); die Person zeigt dazu ihre
  Schulungsaufgaben des Jahres. Die Anwesenheit steht als Tabelle (der Verlauf
  als Linie ist fort), „Ohne Zahl" und Drucken bleiben. Fort mit der Matrix:
  die Tokens `--stufe2`/`--stufe3` samt Kontrastpaaren.
- **Texte:** 55 neu, 96 fort, in allen zwölf Sprachen (fr das geschützte Leerzeichen als Escape, fa mit
  ZWNJ per Skript). Handbuch `planer.md` Abschnitt 4a neu, Bild
  `planer-auswertung.png` neu.
- **Geprüft:** ganze Suite grün (neu: `schulung-auswertung.test.ts`,
  `lib/zeilen.test.ts`, die Auswertung von Grund auf), `tsc -b`, oxlint (nur der
  bekannte Spur-Hinweis), `npm run contrast`, Laufzeit-Messung `--satz voll
  --axe --nur auswertung` 22 Läufe ohne Befund, im Pane eine Person mit
  Lektionen per echtem Klick. Die neue Rechnung trifft an der Sicherung vom
  30.11. die Messung: 2 übersehen, 6 noch nie dran, Schulungsaufgaben 46 von 49.
- **/simplify und Code-Review max** (Betreiber „Ja, beide"; alle Befunde per
  Abfrage „empfohlen"): Die Wartezeit rechnet eine Funktion für Bereiche und
  Schüler (`wartezeitSeit`), die Schülerlisten suchen einmal (`schuelerListen`),
  ohne Trolleys lädt die Karte nichts. Im Review gefunden und behoben: Der Tag
  eines Bereichs kam nur vom gleichnamigen Schalter — ein neuer Schüler mit nur
  „Schulung" stand sofort unter „Noch nie dran: Partner", ein alter mit neuem
  Schülervortrag als „neu dabei" (jetzt `qualifiziertSeit`); ein Bereich, der am
  selben Tag aus- und wieder eingeschaltet wird, behält seinen Tag
  (`bereicheWeg`); die Schülerliste zählt ab dem letzten Teil; vier tote Zeichen
  fort. Jede neue Probe wird ohne ihren Fix rot. Suite 8873 grün, Laufzeit-Messung
  ohne Befund.

**Ausgerollt am 1. Dezember 2026** mit `1af351c0` (Betreiber: „push"), Lauf
`46664109201` grün (build, ausrollen, deploy), die Laufzeit-Messung der CI
ebenso. Die CI spielte die Migration `20261201100000_bereich-seit` vor dem
Frontend ein; `scripts/ausrollen-pruefen.mjs` meldet vier von vier (alle 17
Migrationen, Katalog gleich, 9 Functions, Rauchtest). `sw.js` liefert
`shell-1af351c`. Im ausgelieferten Bündel stehen die neuen Fragen und
`priv_seit`; „Zu oft, zu selten" und „Einseitig" sind fort.

**Live bestätigt am selben Tag** (Betreiber: „mach die probe"): Die
Mitgliedsrechte-Probe ist grün — 0 von 55 verbotenen Versuchen kamen durch,
alle 43 Gegenproben gingen durch, nichts blieb ungemessen, alles mit dem
Kennzeichen des Laufs wieder entfernt.

**Nachtrag am selben Abend, nach dem Blick auf die echten Daten** (Betreiber:
„Wen haben wir übersehen?" stehe auf der gleichen Ebene wie die Namen, „Noch
nie dran · 6" sei grau und ohne Namen). Gemessen: die Frage 17 px/600, die
Namen 15,5 px/600; der Unterkopf stand zwischen Linien wie eine Zeile. Gezeigt
als Vergleich mit den Testdaten der Entwicklerseite (Heute, „Abschnitt",
„Eigene Karte"; hell und dunkel), per Abfrage gewählt: **Eigene Karte**. Die
Frage steht jetzt in 20 px/700; „Noch nie dran" und „Gruppenbesuche" sind je
eine eigene Karte, jede Karte hat genau eine Überschrift (`AwUnterkopf` fort).
Dazu steht der Winkel in Zeilen ohne Wert wieder in seiner Spalte (vorher
30 px weiter links). Den Titel „Treffpunkte" (`awTreffpunkteTitel`) tragen die
anderen Sprachen als erste Hälfte des bisherigen Titels („Field service
meetings"), nicht als Reiterwort („Meetings"). Handbuch 4a und Bild neu.
Nebenbei gemessen: Die beiden Spalten stehen erst ab etwa 1280 px
nebeneinander, Handbuch und Kommentar sagten „ab dem Tablet" — per Abfrage den
Text angepasst, nicht das Layout. Danach Code-Review medium (drei kleine
Befunde, alle per Abfrage „empfohlen"): Die Probe „eine Überschrift je Karte"
deckt jetzt auch Trolleys und die Ansicht einer Person; die Kommentare nennen
den Grund (zwei Spalten von mindestens 340 px), die gemessene Zahl steht nur
noch mit Datum dahinter; in der Person
bleibt die Karte „Schulungsaufgaben im Jahr" bei 17 px/600 (`h2.aw-karte-titel`).
Geprüft: Suite 8876 grün (drei Proben neu, jede neue und geänderte ohne ihren
Fix rot), `tsc -b`, oxlint, Laufzeit-Messung der Auswertung 22 Läufe ohne
Befund, im Pane Titel 20 px/700 und die Winkel bündig.

**Ausgerollt am selben Abend** mit `dc8ff28d` (Betreiber: „Committen und
pushen"), Lauf `46711308608` grün (build, ausrollen, deploy), die
Laufzeit-Messung der CI (`46711308707`) ebenso. Nur das Frontend, keine
Migration und keine Function; `scripts/ausrollen-pruefen.mjs` meldet vier von
vier. `sw.js` liefert `shell-dc8ff28`. Im ausgelieferten CSS stehen
`h2.aw-karte-titel` und der Winkel in seiner Spalte (`grid-column:3`),
`.aw-unterkopf` ist fort; dieselbe Probe fand am alten Stand `shell-7d4b81e`
das Gegenteil.

**Mit den echten Daten angesehen am selben Abend** (Betreiber: „sieht soweit
ok aus erst mal"): vorläufig abgenommen, weitere Wünsche sind möglich. Offen
ist bei T226 nichts mehr.

**Stand heute:** die Auswertung aus T126 (seit 16. Oktober nur für Admin und
Planer), seither umgebaut mit T138 (Worte statt Balken), T139 und T145
(Engpässe), T161 (ein Jahr fest, Matrix zuerst „Mit Hinweis", „Fast knapp",
Anwesenheit als Linie). Was dort entschieden oder verworfen wurde, steht bei
diesen Aufgaben.

**Was die Bewertung mit Echtdaten am 31. Oktober schon zeigte** (eine
Versammlung, zwölf Monate): alle Personen eingeteilt, niemand „nie dran", kein
Bereich knapp; einseitig eine von 68 Zeilen bei einer Matrix von rund 4000 px
Höhe am Desktop; die Zuteilungen je Monat folgen nur der Zahl der
Zusammenkünfte. Absagen werden erst seit dem 16. Oktober erfasst, und die
Anwesenheit war noch leer.

## Aufgenommen am 2. Dezember 2026 — Abläufe der Oberfläche (T227–T236)

Betreiber: „visualisiere dir die abläufe in der UI. macht das alles sinn, ist
was umständlich oder zu kompliziert oder widersprechen sind dinge." Durchgeklickt
auf `/demo.html` als Verkündiger (p9, p12), Gruppenaufseher (p1), Planer (p6)
und Admin, am Handy (375 px) und am Desktop (1280 px); jeder Befund im Code
gegengelesen. Schriftgrößen, Trefferflächen und Umbrüche blieben außen vor
(18. und 28. November). Die gemeinsame Wurzel der meisten Befunde: Die
Oberfläche trennt Zusammenkünfte und Predigtdienst, Zahlen und Senden rechneten
mit der ganzen Woche. Zehn Befunde, einzeln entschieden, jeweils der Vorschlag;
dann: „Gleich alles umsetzen".

| T | Befund | Entscheidung |
| --- | --- | --- |
| T227 | „Plan senden" verschickte in jedem Bereich die ganze Woche: In „Predigtdienst planen" (Woche 21.–27.9.) listete es die Bibellesung und einen Schülerteil, umgekehrt gingen die Treffpunkte mit. „Automatisch" daneben wirkt nur im Bereich. Wer die Treffpunkte fertig hatte, schickte einen halbfertigen Zusammenkunftsplan hinaus | Je Bereich senden: Predigtdienst nur Treffpunkte, Zusammenkünfte nur Programm und Hilfsdienste — wie der Gruppenaufseher schon heute nur seine Gruppe sendet. Die Function `send-plan` nimmt den Bereich mit |
| T228 | Dieselbe Woche an fünf Stellen mit Zahlen, die nicht zusammenpassen (14.–20.9.): Start „30/36" neben „Offen: 8" (der Chip zählte Treffpunkte mit); der Knopf „Zusagen 16/18" (nur Dienstag) führte auf eine Seite mit „24/27"; „Probleme: 3" gegen „Zu klären · 5"; „Zu senden" hieß anderswo „Senden · Neu"; unter der Spur noch einmal „Besetzung: 19/22" | Eine Zählweise: Wo eine Woche zusammengefasst ist, zählt die ganze Woche mit denselben Wörtern; „Offen" ist, was der Balken zeigt; in der Ansicht eines Tages steht der Tag dabei; die doppelte Besetzungszahl fällt weg |
| T229 | „Planung": Die Karte Zusammenkünfte zählte Probleme und „Zu senden" der Treffpunkte mit, die Karte Predigtdienst zeigte nie eine Zahl, auch nicht das Gruppenbesuch-Problem, das Start meldet; eine Woche unter „Zusammenkünfte · Wochen" konnte bei den Treffpunkten aufgehen (`zielReiter`) | Jeder Bereich zählt sich: Treffpunkt- und Gruppenbesuch-Zahlen beim Predigtdienst; eine Woche unter „Zusammenkünfte" öffnet immer bei den Zusammenkünften |
| T230 | Von Start kein Weg zurück nach Start: Wochenzeile → „Fertig" landete bei „Zusammenkünfte" (die Zurück-Taste auf Start); „Alle Wochen" → Zurück landete bei „Planung", das man nie gesehen hatte | Start als Herkunft merken (wie seit T144 Wahl und Wochen): „Fertig" und Zurück führen wieder auf Start |
| T231 | Das Blatt beim Öffnen hatte zwei Aufgaben: bestätigen und einspringen — bei Simon Krüger 20 Knöpfe, „Alle 5 bestätigen" erst unter der Einspringen-Liste; „Nein, danke" gab es nur dort | Die eigenen Aufgaben mit „Alle n bestätigen" gleich darunter; das Einspringen als eine Zeile zu „Freie Plätze", dort auch „Nein, danke". Ohne eigene offene Aufgaben bleibt das Blatt wie bisher (T69 trägt) |
| T232 | Am Handy hatten „Zusagen" und „Woche einrichten" zwei Kopfzeilen übereinander — drei Ausgänge, zwei Titel; „Woche einrichten" stand als Reiter neben den Tagen, öffnete aber eine Unterseite | Ein Kopf je Unterseite („← Woche einrichten", „← Zusagen"); „Woche einrichten" ist ein Knopf mit Pfeil, kein Reiter |
| T233 | Ein Stand, viele Wörter: nach „Absagen" der Toast „Abgesagt", die Karte „Verhindert", beim Planer „abgesagt"; am Platz „bestätigt"/„wartet auf Bestätigung", daneben „Zugesagt"/„Warten auf Zusage" | Überall „Bestätigt", „Wartet auf Bestätigung", „Abgesagt"; „Verhindert" und „Zugesagt" fallen weg. Der Name der Seite und des Schritts „Zusagen" bleibt. Zwölf Sprachen |
| T234 | „Du bist dran" aus Weiteren Plänen (Person statt Gruppe, T162) stand weder auf Start noch unter „Meine Aufgaben"; Trolley-Termine, auch ohne Zusage, stehen dort | Eine Zeile wie beim Trolley: Datum und Planname, kein Bestätigen; ein Tipp öffnet den Plan |
| T235 | Im Kopf beim Planen taten am Handy „✕" und „Fertig" dasselbe; „✕" klang nach Verwerfen | Nur „Fertig" |
| T236 | „Personen": eine Auswahl auf zwei Reihen — Kacheln „Angemeldet · Link gesendet · Ohne Link" und Chips „Alle · Noch nicht angemeldet · Abwesend"; „Noch nicht angemeldet" war die Summe zweier Kacheln | Eine Reihe: Alle · Angemeldet · Link gesendet · Ohne Link · Abwesend, je mit Zahl |

**Entscheidungen, die die Befunde berührten** (mitberichtet): Menü nach Themen
(3. Oktober) und die Wahl unter „Planung" (T135) tragen, Zahlen und Senden
folgen ihnen jetzt; T144 „Zurück dorthin, woher man kam" bekommt Start als
Herkunft; T69 (Ersatzgesuche beim Öffnen vorlegen) trägt im Ziel, die Form
ändert sich; T207 (Wörter statt Symbole) trägt, der Rest zieht nach; Weitere
Pläne bleiben Ankündigungen ohne Zusage (T120), nur die Anzeige kommt dazu.
Kein Befund: „Alle zeigen" auf Start (T203) neben „Meine Aufgaben"; „Tauschen"
an einem abgesagten Hilfsdienst; „Planen" auf dem Trolley-Reiter.

**Umgesetzt am 2. Dezember 2026**, am selben Tag ausgerollt (`afd8266d`; alle
Functions neu, keine Migration) und live geprüft — `ausrollen-pruefen` grün,
`sw.js` meldet `shell-afd8266`, die Laufzeit-Messung der CI grün:

- **T227:** `send-plan` nimmt `bereich` ('zusammenkuenfte' | 'predigtdienst',
  `imVersandBereich` in `_shared/aufgaben-schluessel.ts`); ohne `bereich` geht
  wie bisher die ganze Woche — so ruft ein Gerät, das die neue App noch nicht
  geladen hat. Zahl am Knopf, Liste, „Zuletzt gesendet" und der Aufruf zählen
  den Bereich (`versandBereichVon`); über dem Titel des Blatts steht er.
  **Braucht den Deploy der Function** (macht die CI mit dem Push).
- **T228, T229:** `wochenstand` zählt die Zusammenkünfte und, getrennt, die
  Treffpunkte; „Probleme" = Plätze unter „Zu klären" (`besetzung` mit den
  Konflikten, `machKonfliktVon` jetzt in `data/planung/konflikte.ts`) plus
  nicht besetzbar; „Offen" = der Balken. Start: Wochenzeilen nur für die
  Zusammenkünfte, eine Zeile „Treffpunkte"; „Planung": jede Karte ihr Bereich
  (`useBesuchsKonflikte`). Die Spur zählt überall die ganze Woche
  (`zahlenDerWoche`, „Zu senden: n", Zusagen ohne Plätze im Konflikt); die
  Besetzung im Plan trägt den Tag („Dienstag · Besetzung: 19/22").
  Woche 14.–20.9. der Entwicklerseite: Start, Wochen, Plan und Zusagen zeigen
  30/36 · Probleme 5 · Zu senden 2 · Zusagen 20/27, „Zu klären · 5",
  „Bestätigt · 20".
- **T230:** `planenVon: 'start'` und `wochenVon` (die Seite der Wochen merkt
  sich Start, solange man von ihr aus plant); `zuDenWochen(mitSpalte, 'start')`.
- **T231:** Blatt beim Öffnen: Gesuche als Zeile „Einspringen: n" → „Freie
  Plätze" (Sprungziel Einspringen), ohne eigene offene Aufgaben wie bisher;
  „Nein, danke" auch unter „Freie Plätze". Bei Simon Krüger 13 statt 20 Knöpfe.
- **T232, T235:** In „Woche einrichten" und den Zusagen trägt am Handy der
  Kopf der App Titel und Zurück (`UnteransichtKopf` mit `abTablet`);
  „Woche einrichten ›" ist ein Knopf mit Rand (`.woche-einrichten-knopf`); im
  Kopf des Planens nur „Fertig" — der Schlüssel `planenBeenden` ist fort.
- **T233:** „Abgesagt" überall gleich (Karte, Plan, Einblendung), „Wartet auf
  Bestätigung", „Bestätigt" (die Seite nimmt `bestaetigt`, `zusagenZugesagt`
  ist fort); in den Overlays angeglichen, wo Karte und Plan auseinanderlagen
  (fr, it, pl, ro, ru, uk, ar, fa; es, tr nur die Einblendung). Die Probe
  `stand-woerter.test.ts` hält es für jede App-Sprache fest — sie fand dabei
  noch „bestätigt" in sechs Sprachen ungleich.
- **T234:** `eigeneSpannen` (`data/weitere-plaene.ts`): Zeilen auf Start und
  der Abschnitt „Weitere Pläne" unter „Meine Aufgaben".
- **T236:** Eine Reihe Alle · Angemeldet · Link gesendet · Ohne Link · Abwesend
  · Filter, jeder Stand mit seinem Punkt; die Karte „Stand der Anmeldung" und
  die Auswahl `nichtAngemeldet` sind fort.

Geprüft: Suite 427 Dateien / 8939 Tests grün, `tsc -b`, oxlint (nur
Spur.tsx:112), jede neue Probe ohne ihren Fix rot; Laufzeit-Messung voll mit
axe 756 Läufe ohne Befund; im Pane am Handy nachgefahren (Start → Woche →
Zusagen → Woche einrichten → Plan senden → zurück nach Start, „Alle Wochen",
Treffpunkte-Zeile und ihr Senden, Blatt beim Öffnen, Personen). Handbücher
nachgezogen, sieben Bilder neu.

**Danach /simplify und /code-review max** (sequenziell, Betreiber: „ja und
dann push"). Vereinfacht: je eine Stelle für die Konfliktprüfung einer Woche
(`konfliktJeZusammenkunft`), den Wochentag einer Zusammenkunft
(`wochentagDer`), die leere Besetzung (`keineBesetzung`), die Chips, die
Zeilen unter „Meine Aufgaben" (`ZielZeile`) und die Herkunft der Wochen
(`wochenHerkunft`); die Bereiche als eine Liste mit Typprüfung
(`VERSAND_BEREICHE`, `istVersandBereich`); `zuletztGesendet` fragt immer
einen Bereich; im Kopf des Planens fällt die Hülle um den Titel weg. Review,
behoben: Die Zeile eines Weiteren Plans auf Start zeigte vorn den Anfang
ihrer Spanne wie einen Termin („Di., 1.12." vor „Dezember") — jetzt ohne Tag
in der Spalte; die Regel „Unteransicht des Plans" stand in AppShell und
PlanenScreen doppelt (jetzt `unteransichtDesPlans` in `planen-raster.ts`);
ein veralteter Kommentar. **Entschieden: so lassen** (Betreiber, 2.12.): Die
Treffpunkte-Zeile auf Start zählt vier Wochen, die Karte Predigtdienst unter
„Planung" alle geladenen — jede Fläche zählt, wohin sie führt, wie bei den
Zusammenkünften schon vorher; offline blendet Start „Zu senden" aus, die Spur
nennt die Zahl weiter — sie beschreibt den Stand der Woche, der Chip, was
gerade geht. Danach wieder grün: Suite
427 Dateien / 8939 Tests, `tsc -b`, oxlint, Laufzeit-Messung voll mit axe
756 Läufe ohne Befund.

## Aufgenommen am 20. Dezember 2026 — Auslastung je Woche (T237)

### T237 · Die Auslastung beim Zuteilen zeigt die Wochen selbst 🔧 ✅ umgesetzt und ausgerollt (20. Dezember 2026)

Betreiber: „wenn man plant, dann sieht man 5 punkte bei jeder person, die
anzeigt wie verplant man ist. welche wochen sind das - die davor oder danach
oder beides". Gezählt wurden die Aufgaben über das Fenster ±2 Wochen
(`LOAD_RADIUS`), gekappt bei fünf; gelesen wurden die Punkte als fünf Wochen.
Dann: „ich will keine texte hinzufügen, sondern es soll sich selbst erklären,
was es ist."

Drei Entwürfe als echte Ansichten der App: A · Punkte je Woche (Vorschlag),
B · Wochenkästchen (Grautöne, Ring wie „jetzt" in der Spur), C · Säulen. Für
die Aufnahmen taugte die Demo so nicht — mit den 16 Stammpersonen hatte jeder
fünf und mehr Aufgaben, mit allen hundert standen oben nur Leute ohne —,
deshalb 65 Personen und die Aufgaben von der Automatik neu verteilt. Gewählt:
**A** („A umsetzen").

**Umgesetzt:** Eine Spalte je Woche des Fensters, jede Aufgabe ein Punkt über
dem Strich ihrer Woche (höchstens vier, `LAST_STAPEL`); die geplante Woche in
der Mitte als Kapsel im Akzent mit blauem Strich, eine Woche, die es im
Bestand nicht gibt, mit gepunktetem Strich. `lastJeWoche` in
`data/auslastung.ts` zählt je Woche; sie und `lastFenster` kommen aus
derselben Wochenfolge (`fensterJeWoche`, je Liste einmal gesucht). Kein neuer
Text: „Aufgaben in 5 Wochen" über der Liste und der Satz für Vorleseprogramme
bleiben. Handbuch (Planer) und das Bild vom Zuteilen neu.

**Aus dem Review (`/code-review max`):** Die Punkte zählten schon immer alle
Aufgaben, „Automatisch" vergibt Programmpunkte aber nach den Programmpunkten
allein — nur Hilfsdienste und Gesprächsteile nach allen Aufgaben. Bei einer
Bibellesung stand so jemand mit drei Mikrofon-Diensten (drei Punkte) als
Vorschlag über jemandem mit einem Programmpunkt, und Handbuch und Kommentare
behaupteten das Gegenteil. Entschieden: „Punkte je nach Platz" — die Punkte
zählen, was die Automatik für diesen Platz zählt (`lastArt` in
`planung/waehler.ts`, die eine Regel für Wahl und Anzeige; `lastArtFuer` in
`planung/automatik.ts`). So gelassen: Die Striche der Wochen bleiben zart
(1,56 : 1 hell), Vorleseprogramme hören weiter nur die Summe. Danach wieder
grün: Suite 430 Dateien / 9033 Tests, `tsc -b`, oxlint, Laufzeit-Messung voll
mit axe 780 Läufe ohne Befund.

**Am selben Tag ausgerollt** (`1e6cb4da`; nur das Frontend, keine Migration,
keine Function) und live geprüft — die CI grün (Bauen, Ausrollen, Pages,
Laufzeit-Messung), `sw.js` meldet `shell-1e6cb4d`, das ausgelieferte CSS trägt
die Wochen (`zuteilen-last-woche`, vorher kein Treffer). Offen ist nur der
Blick am echten Gerät.

## Aufgenommen am 20. Dezember 2026 — Auslastung je Zusammenkunft (T238)

### T238 · Die Auslastung zeigt jede Zusammenkunft für sich 🔧 ✅ umgesetzt und ausgerollt (20. Dezember 2026)

Betreiber, nach dem Ausrollen von T237: „wir ändern die optik nochmal davon.
es soll jede zusammenkunft dargestellt werden und nicht in einer woche
zusammengefasst werden - das ist sonst verwirrend. es sollen 5 wochen gezeigt
werden - also 2 davor und 2 nach der aktuellen woche." Je Woche
zusammengefasst sah man nicht, ob eine Aufgabe am Dienstag oder am Sonntag
lag, und ein Punkt in der geplanten Woche konnte ebenso aus der anderen
Zusammenkunft stammen.

Drei Entwürfe als echte Ansichten der App, ohne neuen Text: A · Wochenkapseln
(je Woche eine Kapsel, darin zwei Punktspalten), B · Raster (Wochen als
Spalten, die beiden Zusammenkünfte als Zeilen, Augen wie beim Würfel; mein
Vorschlag), C · Spur (je Woche eine Strecke mit zwei Halten in der Bildsprache
der Spur). Gewählt: **C** („C · Spur umsetzen").

**Umgesetzt:** Je Woche des Fensters eine kurze Strecke mit zwei Halten, links
unter der Woche, rechts das Wochenende. Eine Aufgabe färbt ihren Halt, weitere
stapeln sich darüber (höchstens vier, `LAST_STAPEL`). Den Ring, mit dem die
Spur den laufenden Schritt zeigt, trägt der Halt der Zusammenkunft, deren
Platz gerade besetzt wird — ist er gefärbt, zählt dort schon eine Aufgabe,
beim jetzigen Inhaber auch dieser Platz selbst. Eine Woche, die es im Bestand
nicht gibt, ist eine gestrichelte Strecke ohne Halte, eine Zusammenkunft, die
ausfällt, ein leerer Ring. Gezählt wird je Zusammenkunft
(`lastJeZusammenkunft` in `data/auslastung.ts`, statt `lastJeWoche`), mit
denselben Zählern wie die Wahl: `partWorkload` und `helperWorkload` laufen
jetzt über `aufgabenIn`/`diensteIn` je Zusammenkunft. Zusammengezählt bleibt
es die Zahl, nach der „Automatisch" sortiert. Kein neuer Text; Handbuch
(Planer) und das Bild vom Zuteilen neu.

**Aus dem Review (`/simplify`, `/code-review max`):** Der Ring (Umriss 1,5 px
mit 1,5 px Abstand) reichte 3 px über seinen Punkt hinaus, der Stapel hat nur
2 px Abstand — wer in der zu besetzenden Zusammenkunft schon zwei Aufgaben
hatte, bei dem stieß er an den Punkt darüber; jetzt steht dort 2 px mehr Luft.
Der Satz zum Ring sagt genauer, was er zeigt: Bei Programmpunkten zählen
Hilfsdienste nicht, und beim jetzigen Inhaber färbt ihn dieser Platz selbst.
Der Kommentar an `--punkt-leer` nennt auch die Schraffur „abwesend" der
Auswertung. So gelassen: Im Kontrastmodus von Windows (forced colors)
verschwinden Punkte und Strecken — die App kennt diesen Modus nirgends.
Danach wieder grün: Suite 430 Dateien / 9036 Tests, `tsc -b`, oxlint,
Laufzeit-Messung voll mit axe 780 Läufe ohne Befund.

**Am selben Tag ausgerollt** (`2a457154`; nur das Frontend, keine Migration,
keine Function) und live geprüft — die CI grün (Bauen, Ausrollen, Pages,
Laufzeit-Messung), `sw.js` meldet `shell-2a45715`, das ausgelieferte CSS trägt
die Halte (`zuteilen-last-halt`, vorher kein Treffer) samt der Luft über dem
Ring. Offen ist nur der Blick am echten Gerät.

## Aufgenommen am 20. Dezember 2026 — Vorsitz als Einheit, größere Auslastung (T239, T240)

### T239 · Der Vorsitz zählt mit dem, was ihm folgt, als eine Aufgabe 🔧 ✅ umgesetzt und ausgerollt (20. Dezember 2026)

Betreiber, nach dem Ausrollen von T238: „vorsitz und das anfangsgebet sollen
nicht als 2 getrennte aufgaben zählen, sondern als einheit". Die Auswertung
zählte das schon so, die Auslastung beim Zuteilen und für „Automatisch" aber
jeden Platz einzeln: Ein Vorsitz trug zwei oder drei Aufgaben (Anfangsgebet,
am Wochenende das Lesen, Vortrag des Vorsitzenden), die Spur zeigte beim
Vorsitzenden mehrere Punkte, und die Automatik schonte ihn bei allem anderen.
Auf Nachfrage entschieden: „Alles, was ihm folgt" — wie in der Auswertung.

**Umgesetzt:** `aufgabenIn` in `data/auslastung.ts` zählt, was dem Vorsitz
folgt (`folgtDemVorsitzIn`), nicht eigens, solange der Vorsitzende es selbst
hat; hat ein anderer den Platz, ist es dessen Aufgabe. Daraus zählen
`partWorkload` (und damit `workloadOf`) und die Anzeige `lastJeZusammenkunft`
— Wahl und Spur bleiben dieselbe Zahl. Das Koppeln in der Automatik
(`anVorsitzKoppeln`) zählt nur noch als vergebener Platz, nicht als Last
(`mitzaehlen` ohne Person). Tests in `sonderplaetze.test.ts`: unter der Woche,
am Wochenende samt eigener Leitung des Studiums, ein anderer Beter, die
Rangfolge der Automatik — je mit Gegenprobe, die Regel von Hand in beide
Richtungen sabotiert. Handbuch (Planer) ergänzt.

Beim Blick ins Blatt aufgefallen und auf Nachfrage entschieden („Hinweis
weglassen"): Im Zuteilen-Blatt des Vorsitzes stand beim Vorsitzenden „An diesem
Tag schon: Gebet", und er rutschte zu denen, die schon dran sind. Jetzt nimmt
`assignmentsInMeeting` beim Vorsitz selbst aus, was ihm folgt
(`istAuswahlDerVorsitz` in `planung/vorsitz.ts`) — wie es umgekehrt beim
Gebet schon den Vorsitz ausnahm; auch bei dem, der das Gebet hat und
Vorsitzender würde. Wechselt der Vorsitz, bleibt das Gebet wie bisher beim
alten (nicht gewählt: „Gebet wandert mit").

### T240 · Die Auslastung ist größer 🔧 ✅ umgesetzt und ausgerollt (20. Dezember 2026)

Betreiber: „kann die grafik der auslastung etwas größer sein - es ist schon
schwer zu erkennen". Auf Nachfrage entschieden: gut 40 % größer, die leeren
Halte bleiben zart.

**Umgesetzt:** Punkte 7 statt 5 px, Strecke 2 statt 1,5 px, der Ring 2 px mit
3 px Luft darüber, der leere Ring des Ausfalls 1,5 px, die Striche einer
fehlenden Woche 3 px. Die Anzeige ist 115 statt 86 px breit und bleibt 41 px
hoch; die Maße hängen an `--last-punkt` und `--last-strecke`
(`planen.css`). Am Handy (375 px, Schriftstufe 1,45) ragt nichts über; im
schmalen Blatt am Desktop bricht eine lange Planer-Notiz eher um. Das Bild vom
Zuteilen im Handbuch neu.

**Geprüft (T239, T240):** Suite 430 Dateien grün — unter Last liefen einzelne
schwere Dateien in die Zeitgrenze, einzeln grün —, `tsc -b`, oxlint;
`/simplify` (die Auflösung der Auswahl in `vorsitz.ts` geteilt) und
`/code-review max` ohne Befund im Code, zwei Textstellen berichtigt. **Offen:**
die volle Laufzeit-Messung mit axe — Betreiber: „die laufzeit messung holen
wir morgen nach". ✅ **Am 21. Dezember nachgeholt**, in der CI (Lauf
`50734592808`, „Run workflow" mit dem Satz `voll` auf `d9ff17c3`, App-Code wie
`e4583df3`): 780 Läufe mit axe in 708 s, kein Befund.

**Am selben Tag ausgerollt** (`e4583df3`; nur das Frontend, keine Migration,
keine Function) und live geprüft — die CI grün (Bauen, Ausrollen, Pages,
Laufzeit-Messung im Kernsatz mit axe), `sw.js` meldet `shell-e4583df`, das
ausgelieferte CSS trägt die neuen Maße (`--last-punkt` 7 px, der Ring 2 px mit
3 px Luft). Offen ist nur noch der Blick am echten Gerät.

## Aufgenommen am 22. Dezember 2026 — Nachricht ohne Konto, Termine, Gedächtnismahl (T241–T243)

Auf die Frage „gibt es noch features die fehlen" lagen acht Vorschläge vor;
der Betreiber: „1-3 machen und vorschlag zeigen wie 4 aussehen könnte". Nr. 4
(Einschränkungen an der Person, die „Automatisch" versteht) kam am selben Tag
nach dem Entwurf dazu: T244.

### T241 · Die fertige Nachricht für Leute ohne Konto 🔧 ✅ umgesetzt und ausgerollt (22. Dezember 2026)

Unter „Noch nicht angemeldet" (Zusagen) gab es nur den Haken: Der Planer schrieb
jedem selbst, was er wann hat.

**Umgesetzt:** je Person ein Knopf — am Handy und Tablet **Teilen** (die Auswahl
des Geräts), am Computer **Kopieren** — mit allen Aufgaben der Woche in der
Sprache der Versammlung, bei Schulungsaufgaben mit Rahmen, Schulungspunkt,
Partner und Raum (`planen/zuteilungs-nachricht.ts`, `useNachrichtSchicken.ts`).
Danach steht dort „Nachricht geschickt" mit der Zeit, auch für die anderen
Planer: `assignment_log.nachricht_at`, geschrieben über
`nachricht_vermerken(p_task_keys, p_name)` — nur wer zuteilt, nur Zeilen ohne
Konto. **Der Haken bleibt offen, bis die Antwort da ist** (Betreiber: „Nein, erst
bei Antwort"). Das Blatt „Plan senden" führt nach dem Senden mit
„Nachrichten schicken" dorthin. Migration
`20261222100000_nachricht-ohne-konto.sql`.

### T242 · Termine vormerken 🔧 ✅ umgesetzt und ausgerollt (22. Dezember 2026)

Ein Anlass ließ sich erst eintragen, wenn seine Woche geholt war. Dachte dann
niemand daran, besetzte „Übernehmen und zuteilen" eine Kongresswoche wie jede
andere.

**Umgesetzt:** Karte **Termine vormerken** unter den Wochen (Kreisaufseher,
Kongress, Gedächtnismahl; Tag, Uhrzeit, Ort), Tabelle `anlaesse` (je Woche einer,
lesen alle, schreiben, wer zuteilt, ein Jahr aufbewahrt). Beim Anlegen einer Woche
setzt `neueWocheEinordnen` den Anlass auf demselben Weg wie „Woche einrichten"
(`data/vorgemerkte-anlaesse.ts`) — in der App wie in
`scripts/wochen-importieren.mjs`. Nennt das Arbeitsheft in dieser Woche etwas
anderes, gilt das Heft; beim Gedächtnismahl gilt sein Tag, Uhrzeit und Ort kommen
aus der Vormerkung. Der Start zeigt allen unter **Zum Vormerken**, was in den
nächsten Monaten ansteht. Gibt es die Woche, zählt sie, nicht die Vormerkung:
Sonst käme ein abgesagter Kongress wieder hervor. Migration
`20261222110000_vorgemerkte-termine.sql`.

Nebenbei am Datumswähler, der jetzt auch in diesem Blatt steht: Er öffnet am
ersten Monat, in dem sich etwas wählen lässt, und rückt beim Öffnen ganz ins Bild
— im Blatt endete er am Handy unter dem Rand.

### T243 · Das Gedächtnismahl lässt sich planen 🏗 ✅ umgesetzt und ausgerollt (22. Dezember 2026)

Frist: Montag, 22. März 2027. Bis dahin strich die App nur die verdrängte
Zusammenkunft; für den Abend selbst war niemand einzuteilen, und die Zahl der
Anwesenden hatte keinen Platz.

**Entschieden (Betreiber):** zwei Dankgebete (Brot, Wein) im Programm;
„Automatisch" lässt den Abend ganz aus; die Dienste sind eigene: „die dienste beim
gedächtnismal unterscheiden sich von den normalen zusammenkünften … es gibt kein
mikrodienst. und je nach ort wo es ist - das sollte auch angegeben werden können -
braucht man unterschiedliche ordner, wie türordner, garderobe usw."

**Umgesetzt:** Der Abend tritt **an die Stelle der Zusammenkunft, die er
verdrängt** (`mid` oder `we`), statt als dritte danebenzustehen
(`data/gedaechtnismahl.ts`). So laufen Aufgaben, Zusagen, „Plan senden",
Erinnerungen, Kalender-Abo, Druck und Anwesende wie bei jeder anderen, auch in den
Edge Functions. Was er verdrängt, liegt samt Zuteilungen in `memData` und kommt
zurück, wenn der Anlass geht; ein begonnener Abend ruht ebenso.

- **Programm:** Eröffnung (Lied, Vorsitz, Gebet), Gedächtnismahl (Ansprache, die
  beiden Gebete, Symbole herumreichen mit einstellbarer Zahl), Abschluss (Lied,
  Gebet). Die Begriffe sind an jw.org gemessen, in allen zwölf Sprachen an der
  Checkliste aus „Unser Königreichsdienst" 3/2015.
- **Dienste und Ort** legt der Planer unter „Woche einrichten" fest: Vorschläge
  zum Antippen oder frei geschrieben, je mit Platzzahl. Der Ort steht an jeder
  Aufgabe, in Nachricht, Erinnerung, Absage, Kalender und auf dem Aushang.
- **Symbole:** nur Brüder, Älteste und Dienstamtgehilfen zuerst (Königreichsdienst
  3/1989: möglichst sie).
- **Bewusst nicht:** kein „Ersatz gesucht", kein Tausch und keine freien Plätze
  für die Dienste dieses Abends — eine Absage geht an die Planer. Er zählt nicht
  in der Auswertung, und seine Anwesenden stehen für sich, nicht im
  Monatsdurchschnitt. Wer von den Symbolen nimmt, speichert die App nicht.
- **Wochen, die schon geholt sind** und bisher nur den Strich trugen, bekommen
  ihren Abend, sobald Tag, Uhrzeit oder Ort eingetragen wird.

### Review vor dem Commit (`/simplify`, `/code-review max`)

Der Abend steht dort, wo sonst eine Zusammenkunft steht. Die meisten Befunde
kamen von Stellen, die das nicht wussten:

- **Entzug:** Kaum stand der Tag des Gedächtnismahls da, galt jede gemeldete
  Aufgabe der verdrängten Zusammenkunft als weggenommen — jeder hätte „Zuteilung
  zurückgezogen" bekommen, und die Zusagen wären gelöscht. Sie ruht jetzt wie eine
  ausgefallene (`platzNochDa`), ebenso ein ruhender Abend.
- **Vorsitz:** `normalizeChairKeys` stellte ihn beim Laden auf den Bereich „unter
  der Woche" um, sobald der Abend auf einen Werktag fiel.
- **Konflikte:** Zwei Dienste oder ein Dienst neben einer Aufgabe galten an diesem
  Abend nicht als doppelt eingeteilt.
- **Beiseitegelegtes:** Neue Zeiten, die Zusätzliche Klasse, umbenannte Gruppen und
  gestrichene Dienste erreichten die verdrängte Zusammenkunft nicht. **Was durch
  alle Wochen geht, läuft deshalb über `auchBeiseite`** (`data/helpers.ts`).
- **Auswertung einer Person:** Der Abend stand als leeres Feld da und zählte als
  Fehlen; jetzt steht dort „ohne Zusammenkunft".
- **Zuteilen-Blatt:** Titel und Abschnitt eines Dienstes standen in der Sprache des
  Programms, „HILFSDIENSTE" in keiner übersetzt.
- Dazu Kleineres: Zurück aus „Termine vormerken" führte am Handy an den Wochen
  vorbei, „Nachricht geschickt" überlebte das Austragen, der Hinweis auf
  Unerwartetes im Arbeitsheft stand auch über dem Abend, der Ort schrieb je
  Tastenanschlag die ganze Woche.

**Am selben Tag ausgerollt** (`3f565987`; zwei Migrationen, alle neun Functions)
und live geprüft: die CI grün (Bauen, Ausrollen, Pages), `ausrollen-pruefen.mjs`
ohne Abweichung (20 Migrationen, Katalog, Functions, Rauchtest), `sw.js` meldet
`shell-3f56598`, das ausgelieferte Bündel trägt die neuen Texte. Die volle
Laufzeit-Messung in der CI (Lauf 51065179699): 840 Läufe mit axe in 494 s, kein
Befund. Die Mitgliedsrechte-Probe ist live grün — 0 von 60 verbotenen Versuchen
kamen durch, alle 49 Gegenproben gingen durch, zum ersten Mal auch (133)–(137):
Vorgemerkte Termine sehen alle, vormerken und „Nachricht geschickt" vermerken
dürfen nur Admin und Planer. Offen ist der Blick am echten Gerät, vor allem auf
die Teilen-Auswahl (T241).

## Aufgenommen am 22. Dezember 2026 — Einschränkungen, die „Automatisch" versteht (T244)

Nr. 4 der acht Vorschläge vom selben Tag. Der Entwurf zeigte vier Ansichten; der
Betreiber: „ja entwurf so umsetzen".

### T244 · Einschränkungen an der Person 🏗 ✅ umgesetzt und ausgerollt (22. Dezember 2026)

„Schichtdienst, nur in geraden Wochen" stand als Planer-Notiz da — freier Text,
den die Automatik nicht liest. Sie teilte ein, als stünde nichts da, und der
Planer richtete es hinterher von Hand.

**Entschieden (Betreiber):**
- **Kein „Höchstens alle n Wochen"**, das im Entwurf stand: „entferne das mit dem
  "höchstens alle" - durch die sortierung beim zuteilungsvorschlägen kann der
  planer selber entsprechend auswählen".
- **Die Treffpunkte halten sich an die Wochen**, nicht an Tag und „Nicht zusammen
  mit": Ein Treffpunkt hat seinen eigenen Tag und einen Leiter.

**Umgesetzt:**
- **Bei der Person** die Karte **Einschränkungen**: nur gerade oder ungerade
  Kalenderwochen, nur einer der beiden Tage, nie zusammen mit einer bestimmten
  anderen Person. Ein Paar gilt für beide und steht bei beiden. Ein Tipp gilt
  sofort (`personen/Einschraenkungen.tsx`).
- **„Automatisch" hält sich daran** (`data/einschraenkungen.ts`, gefragt vom
  Wähler der Zusammenkünfte, von den Treffpunkten und vom festen Studienleiter
  beim Holen). Kann niemand sonst, bleibt der Platz offen.
- **Danach das Blatt „Offen geblieben"** (`planen/AutoErgebnisBlatt.tsx`, statt
  des Hinweises auf die Planer-Notizen, die jetzt darin stehen): je Platz, wen es
  übergangen hat und warum, und „Zuteilen". Die Meldung „niemand Passendes frei"
  ist damit weg — sie sagte dasselbe ohne die Gründe.
- **Beim Zuteilen** steht der Grund in der Zeile, blass und weiter unten;
  zuteilen lässt sich die Person trotzdem. Was gegen jemanden an einem Platz
  spricht, rechnet für die Zeile wie für das Blatt danach eine Stelle
  (`planen/umstaende.ts`).
- **Datenbank:** `einschraenkungen` (je Person eine Zeile) und `nicht_zusammen`
  (je Paar eine, die kleinere Id zuerst). Lesen und schreiben nur Admin und
  Planer — auch nicht, wen es betrifft: Dass zwei nie zusammen eingeteilt werden,
  ist das Persönlichste im Bestand. Auf dem Gerät bleibt nichts davon liegen.
  Migration `20261222150000_einschraenkungen.sql`, in der Mitgliedsrechte-Probe
  die Fälle (138)–(143).

**Bewusst nicht:** Wer sich selbst für einen freien Platz meldet oder als Ersatz
einspringt, den hält eine Einschränkung nicht auf. Und auf die KW 53 folgt die
KW 1 — zwei ungerade Wochen nacheinander, zum ersten Mal beim Jahreswechsel
2026/27; das Handbuch sagt es. Die Auswertung kennt die Einschränkungen nicht
(seit T245 doch). Gemessen an einem Jahr Automatik mit 16 Leuten: Wer nur jede zweite Woche kann,
kam 10- bis 12-mal dran (erwartet 12) und galt an keinem der 27 Montage als
„übersehen".

### Review vor dem Commit (`/simplify`, `/code-review max`)

Geprüft wurden T244 und die Korrekturen, die am Vormittag nach dem Review von
T241–T243 entstanden waren. Das Zuteilen-Blatt sagt, was gegen jemanden spricht;
die Automatik entscheidet es beim Wählen. **Das sind zwei Rechnungen, und sie
gingen auseinander.** Gefunden hat es ein Vergleich an 4400 Plätzen mit
gewürfelten Einschränkungen und Abwesenheiten; er läuft jetzt als Probe mit
(`planen/blatt-und-automatik.test.ts`).

- **Fester Studienleiter ohne „Studium leiten":** War er eingeschränkt, hieß es
  „Dafür kommt niemand infrage", und das Zuteilen-Blatt war leer. Wer nach fester
  Regel auf einen Platz kommt, passt jetzt dorthin (`nachFesterRegel`) — auch der
  Vorsitzende an Anfangsgebet und Lesen.
- **„Nicht zusammen mit … ()":** Am Vorsitz und an den Plätzen, die ihm folgen,
  blieb die Klammer leer.
- **Ein eingeschränkter Vorsitzender** stand am Anfangsgebet als „Vorschlag" und
  zugleich blass da. Wer in der Zusammenkunft schon einen Platz hat, den hält
  nichts mehr ab.
- **Älter, dabei gefunden:** Bekam der feste Studienleiter oder der Vorsitzende
  einen Bereich dazu, fragte die App, ob sein Platz frei werden soll — gefragt
  wird nur noch, was die Änderung wirklich nimmt (geht der Vorsitz, geht mit, was
  ihm folgt). Beim Vorsitzenden stand sein
  eigenes Lesen als „An diesem Tag schon", und als „Vorschlag" auch ein
  Abwesender. Im Blatt „Automatisch" wanderte die Vorwahl nicht mit, wenn man auf
  „Ganze Woche" ging: „Zuteilen" blieb gesperrt, oder ein Bereich blieb still
  liegen.
- **Kleineres:** Zusagen eines gestrichenen Dienstes blieben stehen, wenn seine
  Zusammenkunft gerade für das Gedächtnismahl ruhte; „×2" stand auf Persisch in
  westlichen Ziffern; die Auswahl „+ Person" hieß für die Sprachsteuerung anders,
  als sie aussieht; drei Stellen im Handbuch.

**So gelassen:** Wer für einen Dienst eingeteilt war, den der Planer streicht,
während die Zusammenkunft ruht (Gedächtnismahl oder Ausfall), bekommt keine
Rücknahme. Was ruht, meldet nichts.

Am Endstand geprüft: alle 9331 Tests, Typen, Lint und Bau; die volle
Laufzeit-Messung mit axe, 864 Läufe ohne Befund; im Browser das Blatt „Offen
geblieben" bis zum letzten Platz, samt Zurück.

**Am selben Abend ausgerollt** (`f45b130b`; eine Migration, keine Function) und
live geprüft: die CI grün (Bauen, Ausrollen, Pages), `ausrollen-pruefen.mjs`
ohne Abweichung (21 Migrationen, Katalog, Functions, Rauchtest), `sw.js` meldet
`shell-f45b130`, das ausgelieferte Bündel trägt die neuen Texte. Die volle
Laufzeit-Messung in der CI (Lauf 51130745109): 864 Läufe mit axe in 843 s, kein
Befund. Die Mitgliedsrechte-Probe ist live grün — 0 von 64 verbotenen Versuchen
kamen durch, alle 51 Gegenproben gingen durch, zum ersten Mal auch (138)–(143):
Mitglied und Gruppenaufseher sehen keine Einschränkung, auch nicht die eigene;
ändern können sie nur, die planen. Offen ist der Blick am echten Gerät.

**Nachgebessert am 23. Dezember**, nach dem ersten Blick des Betreibers: „die
comboboxwerte sehen komisch aus. gedrungen."

- **Die Namen hinter „+ Person" klebten am Rand.** Chrome rückt die Einträge
  einer aufgeklappten Liste so weit ein wie den Text im Feld, und das
  durchsichtige Feld über dem Knopf hatte vorn keinen Abstand. Den gibt jetzt die
  app-weite Regel für `select` (18 px, wie in den anderen Blättern);
  `tests/auswahlfeld-chevron.test.ts` hält ihn fest. Nachgemessen am
  aufgeklappten Fenster im echten Chrome: hell, dunkel, arabisch und in der
  größten Schrift. Die anderen Listen sind Bildpunkt für Bildpunkt gleich
  geblieben.
- **Dabei gefunden: Eine Taste trug sofort jemanden ein.** Unter Windows wählen
  Chrome und Firefox schon auf dem geschlossenen Feld, mit Pfeil ab, Pfeil
  rechts, Ende, Bild ab und jedem Buchstaben. An „+ Person" kam so mit jedem
  Druck die nächste Person dazu, ebenso bei „Familie hinzufügen" — und ein Konto
  ohne Person hing gleich an der ersten. Alle drei sind jetzt dasselbe Feld
  (`personen/PersonWahl.tsx`): Die Taste öffnet die Liste, eingetragen wird mit
  Enter. Ein viertes, das wieder für sich gebaut ist, meldet
  `tests/auswahlfeld-sofort.test.ts`. In Chrome durchgespielt. In Firefox trägt
  keine Taste mehr etwas ein; dass die Liste dort aufgeht, ist nur im Quelltext
  nachgelesen, denn dafür braucht Firefox ein Fenster im Vordergrund.

## Aufgenommen am 22. Dezember 2026, abends — Ein Rhythmus statt gerade und ungerade (T245)

Nach dem Ausrollen von T244 der Betreiber: „außer geraden und ungeraden wochen
soll auch ein anderer rythmus definiert werden können. also z.b. alle 3 wochen
ab der woche vom 21.12.2026". Er wollte zuerst sehen, wie das aussehen könnte.

### T245 · Alle so viele Wochen, ab einer bestimmten 🔧 ✅ umgesetzt und ausgerollt (22. Dezember 2026)

**Entschieden (Betreiber):**
- „gerade und ungerade kann man ja dann streichen und nur rhythmus machen" —
  alle zwei Wochen ab der passenden ist dasselbe.
- Von zwei Entwürfen den **mit der Anfangswoche**, nicht den, in dem man die
  möglichen Wochen antippt. „Zwei von drei Wochen" lässt sich damit nicht
  einstellen.

**Umgesetzt:**
- **Im Blatt** eine Leiste mit − und +, von „Jede Woche" (keine Einschränkung)
  bis „Alle 8 Wochen". Darunter **Ab der Woche** und die nächsten beiden mit
  Datum: An ihnen sieht man, ob es stimmt (`personen/Einschraenkungen.tsx`).
- **Gezählt wird von der Anfangswoche an**, davor kommt die Person nicht dran
  (`wochePasst` in `data/einschraenkungen.ts`). Das läuft über den Jahreswechsel
  durch: Mit der Kalenderwoche fällt der Bruch zwischen KW 53 und KW 1 weg, den
  T244 im Handbuch erklären musste.
- **Beim Zuteilen** steht dabei, wann die Person wieder kann: „Nur alle 3
  Wochen, als Nächstes 11.–17. Januar". Eine Woche bricht mitten im Satz nicht
  mehr hinter ihrem Strich um (`bausteine/SatzMitWochen.tsx`).
- **Das Blatt bleibt beim Tippen stehen.** Es hängt am Handy unten; die Zeile
  „Ab der Woche" hätte die Leiste beim ersten + um 84 px nach oben geschoben, und
  der zweite Tipp wäre danebengegangen. Sie ist deshalb von Anfang an da, nur
  unsichtbar.
- **Datenbank:** `alle_wochen` und `ab_woche` (ein Montag), beide oder keines.
  Migration `20261222200000_wochen-rhythmus.sql`; sie rechnet um, was schon
  eingestellt ist. In der Produktion war das am 22. Dezember noch nichts.

### Review vor dem Commit (`/simplify`, `/code-review max`)

Der Rhythmus reicht weiter als die geraden und ungeraden Wochen davor. **Was T244
für „jede zweite Woche" gemessen hatte, galt für „alle vier Wochen" nicht mehr** —
der wichtigste Fund kam aus derselben Messung, neu gefahren.

- **„Wen haben wir übersehen?"** nannte, wer nur alle vier oder mehr Wochen kann,
  auch wenn er an jedem möglichen Termin eingeteilt war (16 Leute, ein Jahr
  Automatik: an 13 von 30 Montagen). Als Warten zählen jetzt nur die Wochen, in
  denen die Einschränkung ihn zuließ (`warZugelassen`), ebenso in den Listen der
  Schulungsaufgaben. Was „üblich" ist, bleibt für alle gleich viel.
- **Eine Anfangswoche, die vorbei ist,** stand ohne Jahr da: „21.–27. Dezember"
  las sich ein Jahr später wie der kommende.
- **Das Blatt rückte beim Tippen** noch um eine Zeile, wo die nächsten beiden
  Wochen mal in eine, mal in zwei Zeilen passen. Der Platz für zwei ist jetzt
  immer da.
- **Aus T244, dabei gefunden:** Bei 320 px und größter Schrift ließ sich die
  Seite einer Person ohne Einschränkung zur Seite schieben, und das Blatt öffnete
  sich 80 px unter dem Bildschirmrand — „Einschränkungen" und „Hinzufügen" passen
  dort nicht nebeneinander. Die Laufzeit-Messung kannte nur Personen mit
  Einschränkung; sie lädt jetzt auch eine ohne.
- **Kleineres:** Ein Komma konnte allein in die nächste Zeile rutschen. Blieb das
  Blatt über Sonntag Mitternacht offen, begann ein neuer Rhythmus mit der
  vergangenen Woche. Eine Probe suchte noch nach dem Wort „gerade".

**So gelassen:** Ohne Netz kennt die Auswertung die Einschränkungen nicht, denn
auf dem Gerät bleibt nichts davon liegen; das Handbuch sagt es.

Am Endstand geprüft: alle 9371 Tests, Typen, Lint und Bau; die Laufzeit-Messung
der betroffenen Ansichten mit axe, 354 Läufe ohne Befund; im Browser das Blatt in
zwölf Sprachen, am Handy und am breiten Bildschirm, dazu in Firefox; das Jahr
Automatik mit 8, 12 und 16 Leuten, niemand mit seltenem Rhythmus gilt mehr als
übersehen; die Umrechnung der Migration für jeden Tag von November 2026 bis März
2027.

**Am selben Abend ausgerollt** (`893fc6dc`; eine Migration, keine Function) und
live geprüft: die CI grün (Bauen, Ausrollen, Pages), `ausrollen-pruefen.mjs`
ohne Abweichung (22 Migrationen, Katalog, Functions, Rauchtest), `sw.js` meldet
`shell-893fc6d`, das ausgelieferte Bündel fragt nach den neuen Spalten.
Umzurechnen war nichts, denn eingestellt hatte noch niemand etwas. Die volle
Laufzeit-Messung in der CI (Lauf 51162910979): 888 Läufe mit axe in 853 s, kein
Befund. Die Mitgliedsrechte-Probe ist live grün — 0 von 64 verbotenen Versuchen
kamen durch, alle 51 Gegenproben gingen durch, (138)–(143) jetzt mit den neuen
Spalten. Offen ist der Blick am echten Gerät.

**Offen: die alte Spalte `wochen` löschen.** Sie ist leer und gilt nicht mehr.
Ein Gerät mit einem Stand der App von davor fragt beim Laden aber noch nach ihr
und käme ohne sie nicht hoch. Sie fällt mit einer eigenen Migration, wenn kein
Gerät mehr einen solchen Stand hat — mit dem nächsten Ausrollen danach. Diese
Migration rechnet zuerst noch einmal um (ein altes Gerät kann inzwischen
„Gerade" gespeichert haben) und legt danach `einschraenkungen_nicht_leer` neu an:
Postgres nimmt die Bedingung mit der Spalte still mit.

## Aufgenommen am 25. Dezember 2026 — Zuteilen: durchgehend sortiert (T246)

### T246 · Oben der Vorschlag, darunter der jeweils Nächstbeste 🔧 ✅ umgesetzt und ausgerollt (25. Dezember 2026)

Betreiber: „check mal die vorschläge beim zuteilen. es sollte so sein das die
möglichen zuteilungen sortiert sind. ganz oben der vorschlag und dann sortiert
wie gut die zuteilung passen würde. probier das mal durch an vielen beispielen".

**Durchprobiert** an 420 Listen in drei Versammlungsgrößen: Oben stand immer der
Vorschlag. Darunter
- standen alle, die „Automatisch" nicht nähme (an dem Tag schon dran,
  eingeschränkt, abwesend), alphabetisch, ebenso ganze Listen: Redner,
  Schlussgebet, Gebet ohne Vorsitz, Gedächtnismahl, Treffpunkte;
- sprang „zuletzt vor …" bei gleich vielen Punkten in fast jeder Liste („vor 4
  Wochen" über „vor 18"): Sortiert wurde nach der Wartezeit überhaupt, gezeigt
  die im Aufgabenbereich;
- fehlte der Grund bei Aufseher und Gehilfe der reinigenden Gruppe.

**Entschieden (Betreiber):**
- Bei gleich vielen Punkten zählt, was dasteht: **zuletzt in diesem Bereich**,
  dann die Wartezeit überhaupt. Gilt auch für „Automatisch".
- **Gespräche ausgenommen** — dort zählt zuerst, wer überhaupt am längsten
  wartet, und „zuletzt" meint jede Aufgabe. Die erste Fassung ohne Ausnahme
  beruhte auf einer falschen Aussage von mir („insgesamt gleich gerecht"), siehe
  Review.
- Der Grund „Reinigung: Gruppe 2" steht in der Zeile; bei Gesprächen (Älteste,
  Dienstamtgehilfen) keiner.
- Wer den Platz schon hat, steht nur oben in der Karte, nicht mehr in der Liste.

**Umgesetzt:**
- Ein Maß für alle (`Waehler.vergleich`, `platzRang`): Es ordnet jede Stufe und
  jeden Platz, auch wo die Automatik nicht wählt. Die Wartezeit wird einmal
  gemessen (`einteilungen`) — dieselbe Zahl sortiert und steht in der Zeile.
- **Wer in dieser Woche am anderen Tag schon dran ist, tritt zurück.** Ohne das
  hätte die neue Reihenfolge in einem Jahr mit 60 Personen 161-mal jemanden an
  beiden Tagen eingeteilt, so dreimal.
- **Treffpunkte** haben jetzt einen Vorschlag, dieselbe Ordnung wie
  „Automatisch" (`fsWaehler`), rechts die Zahl der Leitungen in zwölf Wochen und
  unter dem Namen, was sonst zählt. **Reinigung:** oben die Gruppe der Rotation.
- „als Nächstes in 3 Wochen", wenn jemand bald wieder dran ist und das näher
  liegt als das letzte Mal. Feste Regeln nennt die Zeile auch: Vorsitz, fester
  Studienleiter, danach sein Vertreter.
- Eine Probe liest an jedem Platz von acht Beständen, vor und nach
  „Automatisch", die Reihenfolge aus der Zeile ab
  (`planen/blatt-und-automatik.test.ts`).

**Gemessen** (ein simuliertes Jahr, vorher → nachher): „Wen haben wir
übersehen?" nennt bei 100 Personen im Schnitt 0,5 statt 1,3, bei 60 noch 0,2
statt 1. Schwestern in einer Versammlung mit 120 unverändert 5 Aufgaben. Der
Preis: Die längste Pause ganz ohne Aufgabe steigt bei 100 Personen von 7 auf 15
Wochen, bei 60 von 5 auf 9, und Älteste bekommen mehr (120 Personen: 35 statt 30
im Jahr), weil sie die meisten Bereiche haben.

### Review vor dem Commit (`/code-review max`)

- **Schwestern bekamen in großen Versammlungen ein Drittel weniger Aufgaben** (3,4
  statt 5, bis zu 21 Wochen Pause): Bei den Gesprächen rückten Brüder vor, die
  viel anderes haben und deshalb selten ein Gespräch. Meine Fairness-Messung
  verglich nur Leute mit gleichen Bereichen und sah es nicht; gefunden hat es die
  alte Messung aus `LOAD_RADIUS`, neu gefahren. Daraus die Ausnahme oben.
- **Wer denselben Dienst in drei Wochen schon hat,** wäre vorgeschlagen worden,
  ohne Hinweis. Gemessen wird wieder in beide Richtungen.
- Der Vertreter des Studienleiters stand irgendwo in der Mitte, obwohl die
  Automatik ihn als Nächsten nähme.
- Kleineres: Gruppennummern konnten umbrechen, die türkische Fassung von „als
  Nächstes" klang falsch, zwei Zahlen in Kommentaren stimmten nicht mehr.

Dass „Automatisch" bei einer Reinigung mit zwei Plätzen zweimal dieselbe Gruppe
eintrug (älter), ist mit T247 behoben.

**Am selben Tag ausgerollt** (`8e0fc0ad`; nur das Frontend, keine Migration,
keine Function) und live geprüft: die CI grün (Bauen, Ausrollen, Pages,
Laufzeit-Messung im Kernsatz mit 210 Läufen ohne Befund),
`ausrollen-pruefen.mjs` ohne Abweichung, `sw.js` meldet `shell-8e0fc0a`, das
ausgelieferte Bündel trägt den neuen Text und die Zahl der Leitungen, und in
echtem Chrome startet die Seite mit leerer Konsole. Offen: der Blick am echten
Gerät.

## Aufgenommen am 26. Dezember 2026 — Sechstes Gesamt-Review (T247)

### T247 · Das ganze Repo geprüft, die Befunde behoben 🏗 ✅ umgesetzt (26. Dezember 2026)

Betreiber: „mach ein review max über das ganze repo", danach „alle beheben - es
sei denn der aufwand steht nicht im verhältnis zum nutzen. wenn dinge eine
entscheidung brauchen dann fragen bitte".

112 Befunde: 9 schwer, 33 mittel, 70 niedrig. Behoben sind 111, einer bleibt auf
Wunsch des Betreibers, wie er ist. Zu den Fehlern im Code gehören Proben, die am
Stand davor rot waren; Texte, Handbücher und tote Schlüssel haben keine. Zwei
Befunde haben einen Rest (unten).

**Die neun schweren:**
1. Ließ sich das Anmelde-Token nicht erneuern (Aussetzer im Netz), fragte die App
   ohne Anmeldung, bekam 0 Zeilen ohne Fehler und meldete das Gerät dauerhaft ab.
   Jetzt hat der öffentliche Schlüssel an keiner Tabelle mehr ein Recht, und die
   App behandelt den Fall als Netzfehler.
2. Wer neu auf einen Platz kam, erbte die Zusage oder Absage des Vorgängers, wenn
   der Planer sie noch nicht geladen hatte.
3. „Übernehmen" bei einem Ersatzgesuch nahm dem inzwischen neu Eingeteilten den
   Platz weg.
4. Jedes Laden lief zweimal.
5. Das Blatt für die Anwesenden lag im Wochenstreifen: Wer darauf wischte,
   speicherte die Zahl in der falschen Woche.
6. „Zettel und Link sperren" ließ die Mitteilungen der anderen Geräte weiterlaufen.
7. `zurueckspielen.mjs` brach bei einer offenen Absage ab.
8. `versammlung-auf-sicherung.mjs` brach an der Sicherung vom 8. November ab — dem
   Weg zum Livegang.
9. `wochenplanung-importieren.mjs` trug eigene Redner als Gastredner ein.

**Entschieden (Betreiber), eine Frage nach der anderen:**
- Eine Zusammenkunft nur mit Zoom-Zahl **zählt weiter mit** („es könnte ja sein
  dass eine zusammenkunft ausschließlich über zoom stattfindet und umgekehrt
  auch") — der eine Befund, der so bleibt.
- **Aufgaben stehen bei den Leuten erst nach „Plan senden"**: in „Meine
  Aufgaben", im Blatt beim Öffnen und in der Zahl am App-Symbol. Im Programm
  steht der Name weiter sofort.
- **Fehlt der Vorsitzende,** lässt „Automatisch" Gebet und Lesen offen und nennt
  den Grund. Trägt man statt seiner einen anderen ein, bekommt der die offenen
  gleich mit. Besetzte wandern weiterhin nicht (T239).
- „Zettel und Link sperren" sperrt auch das Kalender-Abo.
- Ein Zettel, gescannt während jemand anderes angemeldet ist, fragt nach.
- In der Ansicht als andere Stufe gibt es kein „Plan senden".
- Ein Taktwechsel im Weiteren Plan fragt nach, wenn Personen herausfallen.
- Nach ✕ an einem Treffpunkt aus dem Grundplan steht „Rückgängig" da.
- „Zu klären" bei den Zusagen listet auch Absagen, ein Tipp führt hin.
- **Reinigung mit mehreren Plätzen** geht fortlaufend: 1 und 2, dann 3 und 4,
  dann von vorn. Weniger Gruppen als Plätze: Der Rest bleibt offen. (Offen seit
  T246.)
- Dienste und Gebete am Gedächtnismahl zählen nicht in die Auslastung.
- Das Zurücksetzen auf die Sicherung vom 8. November leert die vier Tabellen, die
  sie noch nicht kennt (Termine, Planer-Notizen, Einschränkungen, „nicht
  zusammen").

**Sicherheit:** Ein Gruppenaufseher konnte über „Plan senden" freien Text an jeden
schicken; Mitteilungen ließen sich im Nachhinein ändern; Kalender-Abo und
Anmelde-Link überlebten das Löschen des Kontos, und das Konto das Löschen der
Person. Alle vier sind zu, dazu Nr. 1 und 6 oben.

**Datenbank:** sieben Migrationen (`20261226130000` bis `20261226130600`).
`supabase/rechte-matrix.test.ts` misst jetzt für jede Tabelle, wer was darf; eine
neue Tabelle ohne Zeile dort färbt sie rot.

**Skripte:** Kein Import rät mehr seine Eingabedatei. Zurücksetzen und
Zurückspielen schreiben erst mit `--wirklich`.

**Beim Prüfen dazu gefunden und behoben:**
- Wer einspringt oder einen freien Platz nimmt, steht jetzt auch im
  Versand-Tagebuch. Ohne das wäre sein Dienst nach einer Verlegung aus „Meine
  Aufgaben" verschwunden.
- Beim Drucken misst der Browser die Papierbreite, und die App baute ab 768 px
  Fensterbreite auf die Handy-Fassung um. Wo der Druckdialog die Seite nicht
  anhält (Tablet), wäre statt des Bogens der Bildschirm aufs Papier gekommen.
- Arabisch und Persisch druckten seit Oktober ein Blatt, das links abgeschnitten
  war. Bemerkt erst, als die PDFs angesehen wurden: Die Zahl der Seiten stimmte.

**Reste:**
- Nach einem Schreibkonflikt nach einer Umbenennung heilen Name und Zusage; der
  Gruppenname in der Reinigung und die Uhrzeit eines einzelnen Treffpunkts nicht.
- Ändern zwei Planer im selben Augenblick dieselbe Regel im Grundplan, kann eine
  ausgesetzte Woche verloren gehen.

**Vor dem Ausrollen noch einmal geprüft** (Betreiber: „mach simplify und review
vor dem ausrollen"), mit zwei Entscheidungen davor:
- **Tauschen geht nur mit einem Platz, von dem sein Inhaber weiß.** Nach „Plan
  senden" neu besetzt und noch nicht gemeldet: nicht anfragbar. Gefragt wird je
  Platz und Person statt je Woche.
- Treffpunkt-Leiter ohne Konto bleiben bis zum Termin im Senden-Blatt stehen.

/simplify: zehn Vereinfachungen, darunter `_shared/tagebuch.ts` für alle
Functions, die einen Platz mitteilen oder danach fragen.

Das Review fand sechs Fehler, fünf sind behoben:
1. Ließ sich beim Laden nur das Versand-Tagebuch nicht lesen, verschwanden still
   alle noch offenen eigenen Aufgaben, auch offline. Jetzt gilt das Laden dann als
   gescheitert, und der bisherige Stand bleibt stehen.
2. Zwei schnelle Änderungen an derselben Woche, und das Speichern der ersten
   scheiterte am Netz: Der neue Inhaber erbte die Zusage des alten, und der erfuhr
   den Entzug nicht.
3. Trug eine Woche noch den alten Namen einer umbenannten Person, sah sie ihre
   Aufgabe nicht, und beim Planer blieb „nicht gesendet" stehen. Das Tagebuch
   erkennt jetzt überall zuerst die Person, dann den Namen — beim Lesen wie beim
   Austragen nach einem Entzug, einem Einspringen oder einem Tausch.
4. Das Ende der Zusammenkunft stimmte in der Dienstwoche nicht, wenn das
   Bibelstudium vorher gekürzt oder verlängert war (älter).
5. Nach einem Einspringen oder Tausch galt der frühere Inhaber bis zum nächsten
   Laden weiter als benachrichtigt.
6. Nicht behoben, weil es nichts anrichtet: Meldet sich ein Treffpunkt-Leiter erst
   nach dem Senden an, steht er beim Gruppenaufseher weiter unter „ohne
   App-Konto" — fremde Konten sieht der Aufseher nicht.

**Aufgefallen, nicht angefasst:**
- Beim Entfernen einer Zeile fällt der Fokus an drei weiteren Stellen aus der
  Liste (geplante Zeitwechsel, Programmsprachen, Dienste am Gedächtnismahl).
- Vor dem Ausrollen gespeicherte Verlegungen tragen noch das alte Ende; nimmt man
  sie zurück, verschiebt es sich. Dasselbe gilt für eine Dienstwoche mit gekürztem
  Bibelstudium. Betrifft nur die Beta.
- Teilt der Planer an einer abgesagten Zusammenkunft um und nimmt die Absage
  später zurück, erfährt der frühere Eingeteilte nicht, dass der Platz weg ist: An
  abgesagten Zusammenkünften ruhen die Zuteilungen, die App meldet dort nichts.
- Eine Vormerkung aus einem früheren Vortragsplan bleibt liegen, wenn die Woche
  später zur Sonderwoche wird.
- Eine Woche, die das Holen früher übersprungen hat und hinter der schon spätere
  geladen sind, kommt nicht von selbst nach.
- Die Exporte mit einer Zusätzlichen Klasse nennt der Import, liest sie aber
  nicht: Das Format ist unbekannt.

**Geprüft** (Stand nach dem zweiten Review): 9885 Tests in 452 Dateien grün,
Typen, Lint und Bau ohne Befund; die volle Laufzeit-Messung mit axe (900 Läufe,
zwölf Sprachen) ohne Befund; das Zuteilen, Senden und Zusagen in 360 zufälligen
Abläufen mit Netzausfällen gegen eine nachgebaute Datenbank; die neuen Abläufe im
Browser durchgeklickt; Woche, Monat (deutsch und arabisch),
Treffpunkte, S-89 und Anmelde-Zettel als A4-PDF angesehen. Direkt vor dem
Ausrollen in echtem Chrome: der Wechsel von der Live-Fassung auf den neuen Bau,
danach der Start ohne Netz.

**Am selben Tag ausgerollt** (`3800dea6`; sieben Migrationen, alle neun Functions,
das Frontend) und live geprüft: die CI grün (Bauen, Ausrollen, Pages,
Laufzeit-Messung im Kernsatz mit 210 Läufen ohne Befund),
`ausrollen-pruefen.mjs` ohne Abweichung, die ausgelieferten Dateien gleich dem Bau
am Commit, in echtem Chrome startet die Seite mit leerer Konsole. Die
Mitgliedsrechte-Probe ist grün: 0 von 64 verbotenen Versuchen kamen durch, alle 51
Gegenproben gingen. Ohne Anmeldung weist die Datenbank jede der 34 Tabellen ab.

**Nicht geprüft:** kein echtes Handy; die neuen Sätze liest noch kein
Muttersprachler.

**Offen (Betreiber):**
- „Plan senden" für die nächsten Wochen: Was nie gesendet und nicht beantwortet
  wurde, steht seit dem Ausrollen nicht mehr in „Meine Aufgaben".
- Die Wochenplanung für August bis Dezember einmal mit `--nur-leere` nachfahren —
  sie trägt die eigenen Redner noch als Gastredner.

## Was bewusst offen bleibt

| Punkt | Warum |
| --- | --- |
| ~~**S2/S3 praktisch nachweisen**~~ | ✅ **gemessen am 19., geschlossen am 23. August 2026** (migration-022). Siehe T89. |
| ~~**S10/S11/S13 praktisch nachweisen**~~ | ✅ **gemessen am 3. Oktober 2026** — `scripts/mitgliedsrechte-probe.mjs` gegen eine neu angelegte Testversammlung: 0 von 23 verbotenen Versuchen kamen durch, alle 12 Gegenproben gingen durch. Derselbe Lauf misst seither auch die Rechte aus T120 (Fälle 11–34), siehe T120. |
| ~~**D7 Mehrbenutzer-Konflikt**~~ | ✅ **abgehakt am 6. November 2026** (Betreiber): Der Nachweis im Code reicht — die Datenbank prüft beim Schreiben den Stand der Woche, seit dem 2. November samt der Zusagen in einem Aufruf (`woche_speichern`); siehe T39 |
| ~~**D4 echte Geräte**~~ | ✅ **abgehakt am 6. November 2026** (Betreiber): auf echten Geräten erfolgreich geprüft, siehe T121 |
| ~~**D5 fachliche Abnahme**~~ | ✅ **abgehakt am 6. November 2026** (Betreiber): abgenommen |

**Vom Betreiber am 23. August 2026 gestrichen**, nicht vergessen:

- **B4 Übersetzungswortlaut** — „das machen die Nutzer im Produktiveinsatz, das
  kann ich nicht verifizieren." Der Abgleich beträfe ohnehin nur das
  UI-Wörterbuch; die Programm-Inhalte kommen amtlich aus dem jw.org-Import. Und
  der Präzedenzfall T33 zeigt den Aufwand: 34 Sprachfassungen für ein einziges
  Wort, Ergebnis „gibt es nicht einheitlich". **Am 16. Oktober 2026 als T123
  wieder aufgenommen** — prüfen soll jetzt Claude, im Wörterbuch und in der
  Oberfläche.
- **B6 Design-Soll-Ist** — „wir sind schon weit weg vom Prototyp und brauchen da
  nichts mehr vergleichen." Der Handoff bleibt die Referenz für Tokens und
  Bauteile, nicht mehr für den Bildvergleich.

---

## Fortschritt

Stand 26. Dezember 2026 · ☑ erledigt · ⛔ geprüft, kein Mangel · ⚠ teilweise · ⏸ zurückgestellt · ☐ offen

Phase 0 ☑☑☑☑ · Phase 1 ☑☑☑ · Phase 2 ☑☑☑⛔ · Phase 3 ☑☑☑☑ ·
Phase 4 ☑☑☑☑☑☑☑☑ · Phase 5 ☑☑☑☑⛔ · Phase 6 ☑☑☑☑☑☑☑☑☑☑ · Phase 7 ☑☑☑☑☑☑☑☑☑ ·
Phase 8 ☑☑☑☑☑☑☑☑☑☑ · Phase 9 ☑☑☑☑ · Nachgetragen ☑☑☑☑☑☑ ·
15. August ☑☑☑☑☑☑ ☑☑☑☑☑☑☑☑☑ · 16. August ☑☑☑☑☑☑☑ ·
22./23. August ☑☑☑☑☑☑☑☑☑ · 28. August ☑ · 29. August ☑ · 30. August ☑☑ ·
31. August ☑ · 13. September ☑ · 17. September ☑ · 20. September ☑☑☑☑☑ ·
21. September ☑☑☑☑☑☑☑ · 25. September ☑☑ · 26. September ☑ · 3. Oktober ☑ ·
10. Oktober ☑ · 12. Oktober ☑ · 16. Oktober ☑☑☑☑ · 18. Oktober ☑☑☑☑☑ ·
21. Oktober ☑ · 24. Oktober ☑☑☑☑☑☑☑☑☑ · 25. Oktober ☑☑☑☑ ·
29. Oktober ☑☑☑☑☑☑☑☑☑ · 30. Oktober ☑ · 31. Oktober ☑☑☑☑☑☑☑☑ ·
1. November ☑ · 6. November ☑☑ · 7. November ☑☑☑☑☑☑☑ · 8. November ☑ ·
13. November ☑☑☑☑☑☑☑☑☑☑ · 18. November ☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑ · 22. November ☑☑☑ · 25. November ☑ ·
28. November ☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑☑ · 30. November ☑ · 1. Dezember ☑ · 2. Dezember ☑☑☑☑☑☑☑☑☑☑ ·
20. Dezember ☑☑☑☑ · 22. Dezember ☑☑☑☑☑ · 25. Dezember ☑ · 26. Dezember ☑

**Alle 247 Aufgaben sind abgearbeitet** — erledigt, entschieden oder mit
Begründung als „kein Mangel" zurückgewiesen: die 184 mit eigenem Kopf,
T185–T201 aus dem Impeccable-Audit vom 18. November, die nur als Tabelle
stehen (alle vier Pakete umgesetzt und ausgerollt), T202–T203 vom
22. November und T204 vom selben Tag, das Kalender-Abo — alle drei am Abend
ausgerollt (`b37e1916`); die Mitgliedsrechte-Probe ist live grün, Google nimmt
das Abo an — offen beim Abo nur der Blick am iPhone. Dazu **T205** vom
25. November, Kornblume statt Minze als Akzentfarbe: am selben Abend
ausgerollt (`42507d5d`); offen ist nur der Blick auf das Symbol eines Handys
mit installierter App. Dann **T206–T224** vom 28. November, die Bedienbarkeit
für ältere Nutzer samt dem Nachtrag zu überladenen Blättern: am selben Tag
ausgerollt (`a939f352`); offen ist nur „Rückgängig" gegen die Datenbank des
Betriebs und der Blick am echten Gerät. Danach **T225** vom 30. November:
Namen in eigener Farbe und der Pfeil am Platz beim Planen — am 1. Dezember
ausgerollt (`f1ceb896`); offen ist nur der Blick am echten Gerät. Zuletzt
**T227–T236** vom 2. Dezember: die Abläufe der Oberfläche — Senden je Bereich,
eine Zählweise für die Woche, jeder Bereich zählt sich, Zurück nach Start, das
Blatt beim Öffnen, ein Kopf je Unterseite, die Statuswörter in zwölf Sprachen,
„Du bist dran" in „Meine Aufgaben", nur „Fertig", die Personen in einer Reihe;
am selben Tag ausgerollt (`afd8266d`) und live geprüft; offen ist nur der
Blick am echten Gerät. Dann **T237** vom 20. Dezember: Die Auslastung beim
Zuteilen zeigt die Wochen selbst — eine Spalte je Woche, die geplante im
Akzent, jede Aufgabe ein Punkt über ihrer Woche, gezählt wie die Automatik
für den Platz; am selben Tag ausgerollt (`1e6cb4da`) und live geprüft, offen
ist nur der Blick am echten Gerät. Gleich danach **T238**: jede Zusammenkunft
für sich, je Woche eine Strecke mit zwei Halten wie in der Spur, die zu
besetzende Zusammenkunft mit dem Ring — ebenfalls am selben Tag ausgerollt
(`2a457154`) und live geprüft, offen ist nur der Blick am echten Gerät. Am
Abend **T239** (der Vorsitz zählt mit dem, was ihm folgt, als eine Aufgabe) und
**T240** (die Auslastung gut 40 % größer) — am selben Tag ausgerollt
(`e4583df3`) und live geprüft, die volle Laufzeit-Messung am 21. Dezember in
der CI ohne Befund nachgeholt; offen ist nur der Blick am echten Gerät.
Zuletzt **T241–T243** vom 22. Dezember: die fertige Nachricht für Leute ohne
Konto, Termine vormerken, das Gedächtnismahl planen — am selben Tag ausgerollt
(`3f565987`) und live geprüft, die volle Laufzeit-Messung ohne Befund, die
Mitgliedsrechte-Probe live grün; offen ist nur der Blick am echten Gerät, vor
allem auf die Teilen-Auswahl. Am selben Abend **T244**: Einschränkungen an
der Person, an die sich „Automatisch" hält, und danach das Blatt „Offen
geblieben" mit den Gründen — ausgerollt (`f45b130b`) und live geprüft, die
volle Laufzeit-Messung ohne Befund, die Mitgliedsrechte-Probe live grün; offen
ist nur der Blick am echten Gerät. Noch am selben Abend **T245**: statt gerader
und ungerader Wochen ein Rhythmus, „alle 3 Wochen ab der Woche vom 21.
Dezember" — nach dem Review (neun Funde behoben) ausgerollt (`893fc6dc`) und
live geprüft, die volle Laufzeit-Messung ohne Befund, die Mitgliedsrechte-Probe
live grün; offen ist der Blick am echten Gerät, und mit einer eigenen Migration
fällt noch die alte Spalte. **T246** vom 25. Dezember: Beim Zuteilen ist die ganze
Liste sortiert, oben der Vorschlag — am selben Tag ausgerollt (`8e0fc0ad`);
offen ist nur der Blick am echten Gerät. Zuletzt **T247** vom 26. Dezember: das
sechste Gesamt-Review mit 112 Befunden, alle behoben bis auf einen, den der
Betreiber so lässt, danach /simplify und ein zweites Review über die Änderungen —
am selben Tag ausgerollt (`3800dea6`) und live geprüft, die volle Laufzeit-Messung
ohne Befund, die Mitgliedsrechte-Probe live grün; offen sind beim Betreiber „Plan
senden" für die nächsten Wochen und die Wochenplanung noch einmal mit
`--nur-leere`, dazu der Blick am echten Gerät.
**T226** vom 1. Dezember: die Auswertung neu gedacht, sieben Fragen statt
Kennzahlen — am selben Tag ausgerollt (`1af351c0`), die Mitgliedsrechte-Probe
ist live grün; nach dem ersten Blick auf die echten Daten stehen „Noch nie dran"
und „Gruppenbesuche" als eigene Karten da, am selben Abend ausgerollt
(`dc8ff28d`) und mit den echten Daten vorläufig abgenommen.
Davor als letzte am 14. November
**T180**: Die offene App lädt bei der Rückkehr still nach (besprochen,
umgesetzt und am selben Tag ausgerollt, `757b7098`; offen ist nur der Blick am
echten Gerät). **T183** ist am selben Tag entschieden:
nichts in der App. **T181**, **T182** und **T184** vom 13. November sind samt
der Sammel-Absage (ein Push je Planer) am 14. November ausgerollt
(`c330ddc2`); offen ist dort nur der Blick auf die Zahl am App-Symbol am
echten Gerät. **T175–T179** sind ausgerollt
(`114c485d`); offen ist dort nur der Blick auf den Push einer Absage am echten
Gerät. Am
8. November
kam **T174** dazu (E4, umgesetzt und ausgerollt). Davor als letzte am
7. November abends **T170**:
Ausrollen über die CI, ohne Staging — ein Push auf `main` spielt neue
Migrationen und geänderte Functions vor dem Frontend in die Produktion ein und
prüft danach lesend; abgenommen mit einer absichtlich roten Probe, die
Datenbank und Frontend anhielt.
Am 7. November umgesetzt: **T172** (die drei größten Dateien nach
Fachbereich aufgeteilt — `src/data/planung/`, `src/lib/daten/`,
`src/app/aktionen/`; alle Ansichten byte-gleich), **T173** (Barrierefreiheit
und Sprachauszeichnung — Sprachprüfung
in jeder Laufzeit-Messung, axe mit `--axe` auch in der CI; 44 Befunde behoben,
zwei begründete Ausnahmen, vom Betreiber bestätigt), **T171**
(Fehlermeldungen von den Geräten — `geraete_fehler`, fünf Bremsen, Lesen per
Skript, ausgerollt) und **T168** (Sicherung mit
Rückspielprobe — wöchentlich über die Aufgabenplanung; die Rückspielprobe seit
dem Abend so streng wie PostgREST, nachdem sie `persons.dn` übersehen hatte;
Anmelden und Mitgliedsrechte-Probe nach einem Rückspielen entfallen ohne
Staging) und **T169** (`supabase/migrations/` mit dem Grundstand, dazu die
Probe, die ihn und `schema.sql` gleich hält; am Abend umgestellt — Verlauf
eingetragen, Migration 3 räumt zwei Reste in `persons`, die Einmal-Blöcke sind
aus `schema.sql` heraus).
Am 7. November kam außerdem **T167** dazu und ist umgesetzt (Laufzeit-Messung
im Repo und in der CI). Am 6. November **T121** (Neues Design):
Die Prüfung auf echten Geräten bestand (Betreiber), und die
Mitgliedsrechte-Probe nach „Alles Planen" lief grün; dazu **T166** (Anmeldung
im Profil), ausgerollt und am 7. November mit echter Sitzung abgehakt
(Betreiber). Was ohne Aufgabennummer aussteht, steht unter „Was offen ist und
warum".

Am 30. Oktober ausgerollt: **T152** (Anwesende), **T153** (Tauschen) und
**T154** (Adressen und Gründe) — nach `/simplify` und `/code-review max`
(`c83df1d7`): die Function `tauschen` (v1), `schema.sql` eingespielt und
nachgesehen (Tabellen, Funktionen, Trigger, Richtlinien, Spaltenrechte),
gleich danach gepusht. Offen beim Betreiber: die Mitgliedsrechte-Probe (Fälle
86–92) und ein Tausch in der Testversammlung.

Am 13. Oktober geschlossen: **T106** (alle auf einmal benachrichtigen — geht in
T121 Phase 8 auf), **T114** (entschieden: ein Konto je Versammlung, neue
Versammlungen legt der Betreiber per Skript an), **T122** (ausgerollt am
12. Oktober, live seit `0d575ae`).

Am 16. und 17. Oktober geschlossen: **T125** (Aufbewahrung), **T126**
(Auswertung, samt Absagen und dem Code-Review dazu, live seit `b7011053`) und
**T124** (Rechte zum Testen — befristet eingebaut, nach den Tests wieder
ausbauen; Liste in T124). Bis zum 17. Oktober fehlten T125 und T126 in der
Zeichenzeile.

> **Nachgezählt am 10. Oktober 2026.** Die Zeile oben führte seit dem
> 23. August zwei Zeichen zu wenig: „22./23. August" stand von Anfang an mit
> fünf Zeichen für sechs Aufgaben da (T89–T94), und T97 bekam nie eines. Die
> Zahl der abgearbeiteten Punkte stand seit dem 25. September um eins zu hoch,
> zuletzt „118 der 119" bei zwei offenen. Jetzt steht je Aufgabenkopf ein
> Zeichen, dazu eines für die Vorfrage zu T28 unter „Nachgetragen": 121 Zeichen
> für 120 Aufgaben. Nachzählen lässt es sich an den Köpfen:
> `grep -cE '^### T[0-9]+ ' docs/analyse/todo.md` zählt die Aufgaben,
> `grep -E '^### T[0-9]+ ' docs/analyse/todo.md | grep -vE '✅|⛔'` lässt die
> offenen übrig.

**Nachgesehen am 19. November 2026, abends:** Die Produktion steht auf dem
Stand von `origin/main` (`218f5239`, `shell-218f523`); Functions, Zeitpläne
und `disable_signup` wie unter „Was offen ist und warum" (Stand 19. November,
Schritt 4). Der Absatz darunter ist der Stand vom 6. November.

**Der Betrieb steht auf dem Stand von `main` (nachgesehen am 6. November
2026, mittags):** Das Frontend geht mit jedem Push hinaus; vor diesem Eintrag
lief `60cdfb3` (`sw.js` nannte `shell-60cdfb3`), der Kopf von `main`, die
letzten Pages-Läufe grün. Die acht Edge Functions tragen die Versionen des
Ausrollens vom 2. November abends (Gesamt-Review, `ad5e5464`): `anmelden` 15,
`import-week` 57, `send-invite` 28, `send-plan` 38, `send-reminders` 64,
`substitute` 48, `tauschen` 4 und `trolley` 9; seither hat kein Commit
`supabase/functions` berührt. Im Schema kamen zuletzt das Delta vom
2. November (`woche_speichern`, `treffpunkte_speichern`, `anmelde_versuch` und
weitere) und davor `abgelehnte_gesuche` (`e63e3a40`, 1. November) dazu. Die
Zeitpläne laufen: die Erinnerungen (täglich 08:00 UTC) zuletzt am 6. November,
das Aufräumen (montags 03:30 UTC) zuletzt am 2. November, beide ohne
Fehlschlag in den zehn Tagen davor. Auf GitHub steht nur `main`, ohne offene
PRs und Issues.

**Nachtrag am 6. November, nachmittags (T166):** `anmelden` läuft als v17 mit
dem Stand dieses Commits; die übrigen sieben stehen eine Version höher als
oben, ohne neuen Code — Supabase stellt nach einer Änderung der Secrets
(`RESEND_API_KEY` entfernt) jede Function neu bereit. Im Schema neu: die
Tabelle `anmelde_einmalcodes`, der Trigger `konto_mit_mitgliedschaft_loeschen`
und die Aufräumfunktion mit ihrer Regel.

**Nachgesehen am 7. November, morgens:** Live läuft `shell-8fec240`, der Kopf
von `main`; der letzte Pages-Lauf ist grün. Die Functions stehen wie im
Nachtrag: `anmelden` v17, die übrigen sieben mit dem Code vom 2. November —
was T166 in `_shared` ergänzt hat, nutzt nur `anmelden`. Die Erinnerungen liefen
zuletzt am 6. November, das Aufräumen am 2. November, kein Fehlschlag in zehn
Tagen; `disable_signup` steht weiter auf `true`.

**Beim Betreiber liegt außerhalb des Repos nichts mehr:** Registrieren ist
seit dem 6. November aus (`disable_signup: true`). Resend braucht es seit T160
nicht mehr: `RESEND_API_KEY` ist seit dem 6. November aus den Secrets,
`INVITE_FROM` war nie gesetzt.

**Stand vom 28. Oktober** (abends): Das Frontend geht mit jedem Push hinaus; vor jenem Eintrag
lief `f427e8f` (`sw.js` nannte `shell-f427e8f`), der Kopf von `main`, die
letzten Pages-Läufe grün. Die sieben Edge Functions tragen die Versionen ihrer
letzten Deploys: `substitute` 46 (25. Oktober, 08:17 Uhr, T142 mit Review),
`anmelden` 12 und `send-invite` 25 (25. Oktober, 00:01 Uhr, der Gruß mit dem
Nachnamen), `send-plan` 36, `send-reminders` 62 und `import-week` 54
(19. Oktober, 22:12 Uhr) und `trolley` 8 (16. Oktober). Seither hat sich im
Code der älteren nur `_shared/planung.ts` geändert (T131, T133, T142), und
zwar allein `folgtDemVorsitz` und `schlussgebetVorOrt` (dafür ist
`vortragDesVorsitzenden` fort) — keine Function ruft sie auf, nur der Client
(nachgesehen über alle Importe, auch die mittelbaren). Am laufenden Code
nachgemessen (`functions download`): In den vier Functions sind 62 Dateien
gleich `HEAD`, abweichend nur `_shared/planung.ts`, überall der Stand vom
16. Oktober. Ein Deploy ist dafür nicht nötig. Im Schema kam zuletzt das Entfernen von `persons.tel` dazu
(`9865981e`, am 25. Oktober nach dem Push eingespielt). Die Zeitpläne laufen:
die Erinnerungen (täglich 08:00 UTC) zuletzt am 28. Oktober, das Aufräumen aus
T125 (montags 03:30 UTC) zuletzt am 26. Oktober, beide ohne Fehlschlag in den
acht Tagen davor. Auf GitHub steht nur `main`, ohne offene PRs und Issues.

**Am 28. Oktober lag beim Betreiber, außerhalb des Repos:** Resend mit dem Secret
`INVITE_FROM` (am 28. Oktober weiter nicht gesetzt; `RESEND_API_KEY` steht)
und das Abschalten der Registrierung (`disable_signup` am 28. Oktober noch
`false`). Einen eigenen SMTP-Server braucht es nicht mehr: Ohne Kennwort und
Registrieren verschickt Supabase Auth selbst keine Mails (siehe „Was offen ist
und warum").

**Stand vom 21. Oktober** (`main` vom 21. Oktober, mittags): Vor jenem Eintrag
lief `bccfe06`. `send-plan` 36, `send-reminders` 62 und `import-week` 54
(19. Oktober, 22:12 Uhr, der Rest von T42 aus der Arbeitskopie, committet eine
Minute später als `35538531`), `substitute` 44, `trolley` 8, `anmelden` 11 und
`send-invite` 24 (16. Oktober, 15:46 Uhr). Danach hatte nur T131 (`7e5a09c3`)
Code der Functions geändert, `_shared/planung.ts` — ohne Folge. `zuteilen` ist
seit dem 15. Oktober gelöscht. Im Schema kam damals zuletzt das Aufräumen von
`auth.sessions` dazu (`c5979343`), davor `groups.ohne_reinigung` (T127).

**Stand vom 10. Oktober** (`main` vom 5. Oktober): Das Frontend ging mit jedem
Push hinaus; vor jenem Eintrag lief `02094be` (`sw.js` nannte `shell-02094be`), der Kopf von `main`. Die
sechs Edge Functions tragen die Versionen ihrer letzten Deploys: `send-plan`
23 (5. Oktober, 22:16 Uhr), `zuteilen` 2, `substitute` 35 und `send-reminders`
48 (5. Oktober, 16:53 Uhr), `import-week` 38 (4. Oktober, 15:00 Uhr),
`send-invite` 13 (2. Oktober, 11:08 Uhr). Seit `9fb67ca` hat kein Commit
`supabase/` berührt. `import-week` und `send-invite` weichen in
`_shared/rest.ts` und `_shared/zuteilungen.ts` von `main` ab, nutzen das
Geänderte aber nicht (nachgesehen am 5. Oktober, 17:20 Uhr) — ein Deploy ist
dafür nicht nötig. Auf GitHub steht nur `main`, ohne offene PRs. Die Deploys
und Schema-Schritte vom 3. bis 5. Oktober stehen bei T120 unter „ausrollen".
Davor liegt einer vom 2. Oktober, der in dieser Liste sonst nirgends steht:
`import-week` und `send-invite` prüfen seither selbst, wer fragt (`2368189`),
weil `verify_jwt` den öffentlichen Schlüssel durchlässt.

**Am 10. Oktober lag vor dem Ausrollen beim Betreiber, außerhalb des Repos:**
ein eigener SMTP-Server für die Anmelde-Mails (T114; ob einer eingetragen ist, zeigt nur
das Dashboard) und das Secret `INVITE_FROM` (T106; am 10. Oktober nachgesehen:
`RESEND_API_KEY` ist gesetzt, `INVITE_FROM` nicht).

Seit dem 26. September kam eine Aufgabe dazu: **T120**, die Pläne der
Versammlung (3. Oktober, fünf Phasen). Was danach folgte, steht dort als
Nachtrag: am 4. Oktober das Durchsehen durch den Betreiber (Redner auswärts
und „Familien reihum" wieder heraus, Löschen fragt nach, freie Plätze, die
Rechte-Stufe „Planer"), am 5. Oktober das Review über alles seit dem 3. und
die einzeln entschiedenen offenen Punkte.

**Am späten Abend des 26. September stand beim Betreiber nichts aus:**
✅ `import-week` ist erneut deployt (21:21 Uhr, Version 35), Datei für Datei
gleich dem Stand von `main` bis `a8ea233` — also mit `8b13548`, dem
Schlusspunkt hinter einer Ziffer. Nachgesehen mit `functions list`,
`functions download` und einem Rauchtest, der nur liest: OPTIONS mit dem `ok`
des Handlers; die französischen Wochen vom 21. September und 5. Oktober
bringen das Bibelstudium als „wcg chap. 9" bzw. „wcg chap. 11" ohne
Schlusspunkt, „Que diriez-vous ?" als `vortrag`-Platz und „Explique tes
croyances" (Démonstration) mit Schüler und Partner; die deutsche vom
28. September ist unverändert.

Seit dem 27. September weichen `_shared/zuteilungen.ts` und
`_shared/i18n/freitext.ts` oben **nur in Kommentaren** von `main` ab
(S-38-Verweis Absatz 26 → 27, die Ausgabe 8/26 hat einen Absatz eingeschoben;
ein Platzhalter statt eines echten Namens im Beispiel). Das betrifft
`import-week`, `send-plan`, `send-reminders` und `substitute` beim
Datei-für-Datei-Vergleich — ein Deploy ist dafür nicht nötig.

✅ Davor lief Version 34 (16:15 Uhr), Datei für Datei gleich dem Stand von
`main` bis `784aed8` (nachgesehen mit `functions download`). Sie trägt zwei
Änderungen am Parser: `41d0e05` gibt ukrainischen und anderen Schülerteilen
ihren Rahmen und nimmt den verirrten Punkt vor der Schriftstelle weg; mit
`e6388f7` liest der Import unter „Uns im Dienst verbessern" die Form eines
Punkts am Beschreiber der Zeitzeile: „Was würdest du sagen?" bekommt den Platz
eines Bruders statt eines Schülers, und „Unsere Glaubensansichten erklären" als
gespielte Szene Schüler und Partner statt einer Ansprache für Brüder
(S-38-X 8/26, Abs. 6, 9 und 11). Version 33 (15:14 Uhr) trug nur `e6388f7` —
nachgesehen mit `functions list`, `functions download` (alle 14 Dateien gleich
dem Stand von `f9eb2ea`) und einem Rauchtest: OPTIONS mit dem `ok` des
Handlers; die Woche vom 28. September kommt mit „Was würdest du sagen?" als
`vortrag`-Platz, die vom 5. Oktober mit der gespielten Szene als Schüler und
Partner. Schon importierte
Wochen frischt der Import nicht auf, sie kommen erst mit dem Neuaufbau neu.
`treffpunkte-importieren.mjs` (Commit `6a251db`, NWS-Treffpunkte als
Versammlungstreffpunkt) braucht keinen Deploy — es läuft lokal und braucht nur
den Stand von `main`. T119 braucht ebenso nichts: Es ändert nur ein Prüfskript
der CI.

**Am Nachmittag des 26. September stand beim Betreiber nichts mehr aus:** Die
Übersetzungs-Durchsicht (Commit `0819591`) brauchte vier Deploys, alle
erledigt: ✅ `send-plan`, `send-reminders`, `substitute` und `send-invite` sind
neu deployt (13:43–13:44 Uhr, Versionen 16, 42, 27 und 12). `send-plan` und
`send-reminders` bringen den Push-Rumpf mit der neu gemessenen
Programm-Übersetzung hinaus, `substitute` übersetzt ihn überhaupt erst jetzt je
Gerätesprache — vorher ging er in jeder Sprache deutsch hinaus —, `send-invite`
trägt die angeglichenen Einladungstexte. Rauchtest danach: `send-plan` und
`substitute` antworten auf OPTIONS mit dem `ok` des Handlers und ohne
Nutzer-Token mit `401 unauthorized` — `substitute` also samt dem neu
eingebundenen Übersetzer —, `send-reminders` ohne `CRON_SECRET` mit `401`,
`send-invite` mit `not-configured`, weil `INVITE_FROM` fehlt (T106).
`import-week` braucht keinen Deploy: Aus dem geteilten Code nutzt es nur die
Vergabe der Punkt-Kennungen. Die Commits danach (`6f8b8b5`, `395f95e`,
`c7b8d27`) ändern nur Texte der App; der Client ist über Pages mitgelaufen.

**Am Morgen des 26. September stand beim Betreiber nichts mehr aus:** Die
Durchsicht vom 25./26. September (Commit `71e4539`) brauchte drei Schritte, alle erledigt:
✅ die Spalte `fs_rules.aus` ist angelegt (Wochen, in denen eine
Grundplan-Regel ausgesetzt ist), ✅ `task_gehoert_mir` ist im SQL-Editor neu
eingespielt (eine bekannte Art in fremder Schreibweise wird abgewiesen),
✅ `import-week`, `send-plan`, `send-reminders` und `substitute` sind neu
deployt. Rauchtest danach: `import-week` mit `after: 2099-01-05` antwortet
`404` mit `ende: true` — das gibt es erst in der neuen Fassung, die alte
lieferte die letzte Woche erneut; `send-plan` und `substitute` antworten auf
OPTIONS mit dem `ok` des Handlers und ohne Nutzer-Token mit
`401 unauthorized`, `send-reminders` ohne `CRON_SECRET` mit `401`. Der Client
ist über Pages mitgelaufen.

**Am 25. September stand beim Betreiber nichts mehr aus:** ✅ `notify_planners`
und die verengte Richtlinie `notifications_insert` aus T117 sind im SQL-Editor
angelegt, ✅ `substitute` ist mit der Aktion `withdraw` aus T118 neu deployt.
Rauchtest danach: OPTIONS mit dem `ok` des Handlers, ohne Nutzer-Token
`401 unauthorized` aus dem Handler — das Modul ist samt Importen hochgekommen.

**Am 21. September stand beim Betreiber nichts mehr aus:** Alle fünf Edge Functions laufen seit
dem Abend des 21. September auf dem Stand des Repos — `send-invite` mit den
drei nachgezogenen Sprachen (T115), die übrigen vier mit dem geteilten
`planung.ts`. Nachgesehen mit `functions list`, `functions download` und einem
Rauchtest.

Am Abend des 21. September entschieden: **T105** ist mit dem Zeitraum fertig —
Hilfsdienste und Gruppenlisten druckt die App vorerst nicht —, **T106** ist
zurückgestellt, neu aufgenommen sind **T113** (Anmeldeseite) und **T114**
(Registrieren bei mehreren Versammlungen). **T113** ist am selben Abend
gebaut: Die Anmeldeseite sagt jetzt in 34 Sprachen, wofür die App da ist,
und nennt die Adresse für eine neue Versammlung. Beim Bauen fiel **T115** auf
und ist gleich mit geschlossen: Persisch, Hebräisch und Urdu luden noch unter
dem alten Namen ein, weil die Umbenennung vom Vortag nur die lateinische
Zeichenkette suchte und diese drei den Namen übersetzt hatten. Die Mail
braucht dafür noch einen Deploy.

Zum Schluss desselben Tages ein **Code-Review über die ganze Umbau-Woche**
(**T116**): zehn Befunde, alle behoben. Der schwerste hätte beim Produktivgang
zugeschlagen — das Reset-Skript versprach, den Treffpunkt-Grundplan zu
behalten, und eine Kaskade nahm ihm alle Gruppen-Treffpunkte weg.

Der **21. September** hat die vier kleinen Punkte des Vortags abgeräumt:
**T107** (der Name der Versammlung im Handy-Kopf statt der Wortmarke),
**T108** (eine Karte je Treffpunkt-Abschnitt, aus zwei Entwürfen gewählt),
**T109** (keine eigene Seite fürs Einspringen — der Push springt stattdessen
hin) und von **T105** den Monatsdruck. Beim Nachsehen von T108 fiel **T111**
an, das Zickzack in den dunklen Auswahlfeldern; beim Eintragen der Regeln aus
T109 fiel **T112** auf, und der ist am selben Tag geschlossen: alle 14
verrutschten Einträge nachgezogen, die Ankerprüfung fährt jetzt im normalen
Testlauf mit. Am selben Tag fiel auch **T110**, der größte der Reihe: Der
Anzeigename ist aus vierzehn Dateien, drei Edge Functions und 34
Wörterbüchern verschwunden, und Vor- und Nachname sind seither je Versammlung
eindeutig — am Feld gemeldet, beim Schreiben angehalten, von einem Index
erzwungen.

✅ **Der volle Durchgang der Mutationsprobe ist gelaufen** (21. September
2026, abends): **201 von 201 Regeln bewacht**, keine einzige ungewacht. 61
Minuten, je Regel ein vollständiger Testlauf. Vorher waren nur die 14
nachgezogenen und die 7 aus T110 gemessen — jetzt der ganze Katalog, samt der
Einträge, die seit T67 nie wieder angefasst worden sind.

Damit steht zum ersten Mal für **jede** verzeichnete Regel fest, dass ihr
Entfernen wirklich einen Test rot färbt. Das ist die Aussage, die die
Testzahl (5487) und die Abdeckung (95 %) beide nicht treffen: Sie sagen, dass
Code ausgeführt wird, nicht, dass jemand hinsieht.

> **Zur Ausgabe:** Der Lauf nennt je Regel **eine** Datei, die rot geworden
> ist — nicht zwingend die naheliegendste. Bei
> `kontakt-betreff-kodiert` stand dort `tests/kein-anzeigename.test.ts`;
> nachgestellt fallen in Wahrheit `src/login/kontakt.test.ts` (zwei Tests)
> und `src/login/login.test.tsx`. Die Bewachung stimmt also, der Fingerzeig
> ist nur ungenau. Wer einer gemeldeten Datei nachgeht und dort nichts
> Passendes findet, sucht deshalb besser mit dem Regel-Text weiter.

**Beim Betreiber, Stand 21. September abends:**

1. ✅ **Alle fünf Functions sind deployt** (21. September, 15:07 —
   `send-plan` v10, `send-reminders` v36, `substitute` v20, `send-invite` v9,
   `import-week` v27). Bis dahin lief der Stand von `cefd413` vom
   18. September (mit `functions download` gegen die Commits verglichen);
   jetzt sind der Sprung aus T109, die Adresse versammlung.app, der neue Name
   in den Einladungstexten, der gebündelte Varianten-Import und T110 live.
   **Vorher geprüft,** ob das Tor die ES256-Tokens des Projekts annimmt, denn
   `substitute` lief mit `verify_jwt=false` — vermutlich die Umgehung aus
   supabase/supabase#42244. `send-plan` mit echtem Nutzer-Token und
   ungültiger Aktion antwortete `400 bad-request` aus dem Handler: Das Tor
   lässt durch. `substitute` steht damit wieder auf `true` wie in
   `config.toml`. Rauchtest danach: alle fünf kommen hoch (OPTIONS vom
   Handler), ohne Nutzer-Token 401 aus dem Handler, `send-reminders` mit
   falschem Geheimnis 401, `send-invite` meldet `not-configured`.
2. **Neuaufbau erst zum echten Start** (entschieden am 21. September), dann
   kommt der Index aus T110 mit. `build-personen-sql.mjs` in `nws-export` ist
   schon nachgezogen: kein `dn` mehr, Gleichnamige behalten den Zähler aus
   NWS im Nachnamen („Paul Beispiel 2"), eine echte Dublette bricht mit Namen
   ab. Bis zum Neuaufbau heißen die beiden in der App gleich — einen davon
   dort umbenennen.
3. **Einladungs-Mail** (`INVITE_FROM`) ist mit T106 zurückgestellt.
4. ✅ **`send-invite` v10** (21. September, 17:12) — T115, die drei
   übersetzten Namen. Der Lauf um 15:07 hatte v9 gebracht, mit dem neuen
   Namen in 31 Sprachen; Persisch, Hebräisch und Urdu waren außen vor
   geblieben, weil sie ihn übersetzt hatten.
5. ✅ **Die übrigen vier neu deployt** (21. September, 18:26 —
   `import-week` v28, `send-plan` v11, `send-reminders` v37, `substitute`
   v21). Anlass war nicht ein Fehler, sondern der **gleiche Stand**:
   `_shared/planung.ts` hatte sich um 17:54 und 18:12 geändert (Härtung von
   `zeitenAus`, ein herausgezogener Export), und die vier binden es ein —
   `send-invite` als einzige nicht. Verhaltensneutral für einen wohlgeformten
   Datensatz; hinausgegangen ist es trotzdem, damit nicht wieder die Frage
   im Raum steht, welche Function welches `_shared` trägt. Genau daran hing
   der Ausfall vom 13./15. August.

   **Nachgesehen, nicht angenommen:** `functions list` zeigt alle fünf ACTIVE
   mit neuer Versionsnummer. Rauchtest danach — `import-week`, `send-plan`,
   `substitute` und `send-invite` beantworten OPTIONS mit dem `ok` **ihres
   eigenen Handlers** (200), `send-reminders` (verify_jwt=false) antwortet
   ohne Geheimnis mit einem schlichten `Unauthorized` als Text. Beides heißt:
   Das Modul ist samt seiner Importe hochgekommen. Wäre eine Function gar
   nicht gestartet, käme die Plattform-Meldung als JSON — die Unterscheidung
   stammt vom 8. August.

Was ohne Aufgabennummer aussteht, steht unter „Was bewusst offen bleibt".

Am 17. September fielen die letzten beiden der Analyse-Liste auf einen Streich,
weil sie zusammengehören. **T104** hat die Altlasten geräumt: zehn Lade-Migrationen, die
bei jeder Anmeldung liefen, samt der Mechanik, die ihr Ergebnis in die Datenbank
zurückschrieb — mitten in die Arbeit des Planers hinein. An ihrer Stelle steht
eine Zusicherung im Typ: Jeder Programmpunkt trägt seine Kennung vom Entstehen
an (`PartItem.iid` ist Pflichtfeld), also gibt es den Aufgaben-Schlüssel nur
noch in einer Form, und Einfügen, Löschen und Verschieben lassen die
Bestätigungen in Ruhe. Die 25 SQL-Migrationen sind gestrichen; `schema.sql` ist
die einzige Quelle der Datenbank. Und **T98** hat die Dokumentation
nachgezogen, die dieselbe Aufräumung zuletzt ohnehin berührt hätte: die
Sprachzahl, die Wegweiser, ein Handbuch-Abschnitt über einen Schalter, den es
seit T99 nicht mehr gibt, das Sprachverhalten in beiden Handbüchern und alle
17 Aufnahmen neu.

Am 13. September fiel **T103**: Eine
Predigtdienstgruppe ließ sich mit einem Tipp löschen, ihre Mitglieder standen
still ohne Gruppe da, und ihre Treffpunkte lebten unlöschbar weiter — jetzt mit
Rückfrage, die die Folgen nennt, und einer Warnung für alle ohne Gruppe. Am
selben Tag davor **T95**, der
Start-Bildschirm: am 23. August als Ideensammlung aufgenommen, am 2. September
gesammelt und geprüft, dann vom Betreiber als Bauauftrag gegeben — eine Spalte,
nach Rolle sortiert, mit einer Planungs-Karte über die kommenden Wochen.
Davor fiel **T99**: der Mitteilungs-Mechanismus, vom Betreiber am 29. August
im Ganzen zur Durchsicht gegeben und danach umgebaut — die Nachricht geht jetzt
an die eingeteilte Person statt an den Planer, auf dessen Knopfdruck. Und
**T100**, die Gegenprobe dazu am 30. August: Der Umbau erkannte einen Entzug am
Anzeigenamen und aus dem bloßen Wochen-Unterschied — davon meldete das
Berichtigen einer Schreibweise, das Abschalten der Zusätzlichen Klasse und jede
Kongress-Woche einen Verlust, den es nicht gab. Jetzt entscheidet die
Person-Id, und der Platz muss es noch geben. **T101** holte danach die beiden
Punkte nach, die dabei als „zu groß" beiseite lagen: Der Montag einer
Treffpunkt-Woche kommt jetzt aus der Woche statt aus ihrer Ordnungszahl (eine
Lücke im Bestand verschob sonst Schlüssel, Datum und Monatsregel um sieben
Tage), und die vierfach kopierte Präambel der Edge Functions liegt in
`_shared/` — sie war bereits auseinandergelaufen. **T102** hat am 31. August
den Rest jener Durchsicht abgeräumt: Entzüge gehen in einem Aufruf hinaus statt
einzeln, „Plan senden" liest nur noch seine Woche statt beider Tabellen ganz,
die Glocke lädt in zwei Stufen, und der Ort eines Treffpunkts steht auf beiden
Seiten im Termin. Eine Aufbewahrungsfrist für das Versand-Tagebuch hat der
Betreiber dabei ausdrücklich verworfen (seit T125 am 16. Oktober: ein Jahr mit
seiner Woche). Davor fielen die beiden
letzten: **T72** (Abwesenheiten als Zeitstrahl) hat der Betrieb beantwortet,
nachdem der NWS-Import sie überhaupt erst in die App gebracht hatte, und
**T89** ist am 23. August mit der Richtlinie `task_gehoert_mir` nicht nur
gemessen, sondern geschlossen. Am selben Tag hat der Betreiber **B4** und **B6** gestrichen
(siehe „Was bewusst offen bleibt"). **T78** ist am 19. August gemessen und
bestanden — mit einer zweiten Versammlung als Testbestand, in beide
Richtungen, Tabelle für Tabelle (siehe dort). Sie brachte zugleich **zwei
Mitgliedskonten derselben Versammlung** und damit **T89**: S2 und S3 sind am
selben Tag gemessen worden und **beide bestätigt** — die Lücke bei den
Bestätigungen ist keine Lesart mehr, sondern ein Befund mit Beleg. Offen
bleibt daraus D7. **T63** ist am
17. August fachlich geklärt und in beiden Teilen gebaut worden — eine
allgemeine Terminart für die Woche und der Treffpunkt-Leiter als Freitext.
**T88** ist am 17. August gehoben **und belegt** — der Lauf danach ist grün und
trägt keine Deprecation-Anmerkung mehr, die Seite steht auf dem neuen Commit;
**T79** ist mit der Entscheidung vom selben Tag („niemand freigegeben" bleibt)
in allen Teilen geschlossen. Am selben Tag ist der **Rest von T33**
gemessen worden — 34 Sprachfassungen desselben Kongressprogramms — und
**negativ ausgegangen**: ein durchgängiges Wort für „Schlusslied" gibt es
nicht. Das ist kein Ausweichen mehr, sondern ein Befund mit Beleg; er steht
dort samt Quelle, damit die Suche nicht ein drittes Mal beginnt.
**T67** — die Tests selbst geprüft — ist am 16. August dazugekommen: eine
[Mutationsprobe](../../scripts/mutationsprobe.mjs), die Regeln absichtlich
bricht und nachsieht, ob etwas rot wird. Sieben ungewachte Regeln gefunden und
geschlossen, darunter ein Test, der seine eigene Regel nicht prüfte. **T68**
(Datenmodell und Schlüssel) hat drei Fragen mit „trägt" beantwortet und eine
mit **T87**: Die Kennung eines Treffpunkts hing an der Wochennummer und hätte
ein Jahr nach dem Start jede Woche einen zugeteilten Leiter verschluckt.
**T73–T76** sind noch am 15. August erledigt worden;
**T79 bis T81** kamen beim Benutzen desselben Tages dazu (T80 als Nachwehe von
T76, T81 als Widerruf seiner Kürzungs-Mechanik) und sind erledigt.

Am **16. August** kamen **T69** (Einspringen beim Öffnen), die Freigabe-Liste
aus T79, **T82** (Reiter der nächsten Zusammenkunft), **T83** (Wortlaut),
**T84** (erledigtes Gesuch kam wieder) und **T85** („an diesem Tag schon" vor
dem Zusagen) hinzu — die letzten drei aus dem Benutzen heraus. Am selben Tag
erledigt: **T77** (Vergangenes verschwindet) und **T86** (die Glocke räumt sich
auf, migration-020 eingespielt), dazu **T70** — die dritte
Vollständigkeitsprobe, die zusammengesetzte Klassennamen aufspürt. **T66** — der
strukturelle Mangel, den T65 ans Licht gebracht hat — ist in drei Stufen
erledigt: eine Woche ist ihr Datum, nicht ihre Nummer. **T65** hat beim Messen
zwei weitere Fehler aufgedeckt und mitgenommen (siehe dort).
Der Testbestand ist von 727 auf 1514 gewachsen; jede Korrektur hat einen Test,
der ohne sie rot wird — bei jeder einzeln nachgewiesen, indem die Korrektur
zurückgenommen und der Testlauf wiederholt wurde.

> **Am 8. August 2026 erledigt, erste Runde:** T32, T33, T34 (F4/F7/F8), T35,
> T36, T40. Dabei zurückgewiesen: **F12** (Leser braucht keine Trennung nach
> Zusammenkunft). Neu aufgenommen: **T61**.
>
> **Am 8. August 2026 erledigt, zweite Runde — die verbliebenen acht:**
> **T61** (Einfügestelle am Leser-Slot), **T29** (eigener Redner umschaltbar),
> **T39** (Stand je Woche gegen Schreibkonflikte), **T30** (Sonderwochen als
> *eine* Abweichung), **T38** (Fremdschlüssel hält), **T37** (Bestätigung am
> Programmpunkt statt an seiner Position), **T42** (Sperrklinke für
> `noUncheckedIndexedAccess`, 18 von 23 Produktionsdateien sauber) und **T41**
> zur Hälfte (Kontexte getrennt, Felder gruppiert — Selektoren stehen aus).
>
> **Am 8. August 2026, dritte Runde:** die letzten fünf Produktionsdateien von
> **T42** — `translate.ts`, `meeting-edit.ts`, `planning.ts`, `persist.ts`,
> `reducer.ts`. Der Produktionscode hält die Regel jetzt vollständig ein; die
> Grundlinie fiel von 892 auf 731, und was übrig ist, steht ausnahmslos in
> Testdateien. Dabei drei Befunde: der **Wochentag** war in den Datumsregeln
> nie geprüft, die **Namenslisten der Sprachen** konnten Lücken haben, und
> **`assignSlot`** löste bei einem fehlenden Punkt ein Schreiben ohne Änderung
> aus.
>
> **Und der dritte Schritt von T41:** `useAppSelector` über
> `useSyncExternalStore`. Zuerst 11 Tests, die Renderzahlen messen — das Netz,
> dessen Fehlen der Grund für den Aufschub war —, dann `useT` umgestellt: zwei
> Felder statt des ganzen Zustands, und **44 Bausteine** hören auf, bei jeder
> fremden Aktion mitzurendern. Dabei aufgefallen: die Wochen-Vorschau muss den
> Speicher mit überschreiben, sonst zeigte ein Baustein zwei Wochen zugleich.
>
> Dabei aufgefallen und gleich mitgebaut: **T62** (Kreisaufseher-Woche —
> Dienstvortrag, verkürztes Wachtturm-Studium, Schlussvortrag). Neu
> aufgenommen und vom Betreiber zurückgestellt: **T63**.
>
> **Beim Nachziehen des Designs aufgefallen und ausgeschrieben: T64.** Der
> Kreisaufseher-Schalter steht im Panel einer Zusammenkunft, ändert aber beide.
> Daraus wurde die Regel — ein Bedienelement gehört auf die Ebene, die es
> verändert — und daraus der **Anlass der Woche** samt Termin, ein **vierter
> Reiter** als sein Ort, und drei kleine Korrekturen aus T62 (eigene Sektion für
> den Schlussvortrag, sein gemessener Titel, der Abstand am Schalter).

> **Am 15. August 2026, Bestands-Review:** kein Punkt aus dieser Liste, sondern
> eine eigene Runde über den gewachsenen Stand. Daraus entstanden: die Rolle
> **„keine"** für Personen ohne Verkündiger-Status (samt
> `migration-019`), Skripte zum
> **Zurücksetzen der Versammlung** und zum Einspielen der Wochenplanung, fünf
> Befunde aus dem Review selbst (`fb29d3f`), an ihre Person gebundene
> **Treffpunkt-Leitungen** — und die **Sprachhälften** durchgezogen: Rollen in
> der Sprache des Lesers, Titel in der der Versammlung.
>
> **Zwei Vollständigkeitsproben** sind dabei entstanden, beide von den Daten her
> gedacht statt von den Funktionen: `src/data/alle-plaetze.test.ts` fragt jeden
> Aufrufer nach allen vier Platzsorten (Hauptsaal, Zusätzliche Klasse, Ratgeber,
> Hilfsdienste), `src/i18n/aufgaben-label-quelle.test.ts` prüft am Quelltext,
> dass keine Anzeige die beiden Sprachhälften selbst zusammensetzt. (Eine
> **dritte** kam am 16. August dazu: `src/styles/klassennamen.test.ts`, T70 —
> kein Klassenname wird zusammengesetzt.) Beide haben
> beim Anlegen sofort einen echten, bis dahin unbekannten Fund geliefert — und
> genau darauf zielen sie: die häufigste Fehlerart hier ist die zentral
> richtiggestellte Regel mit dem vergessenen Aufrufer, im Review elfmal. Einzelne
> Regressionstests haben das nie verhindert, weil sie je Funktion geschrieben
> werden und die nächste Funktion niemandem einfällt.
>
> Testbestand nach dieser Runde: **1708** in 88 Dateien, grün (15.8., 19:34).

### Was offen ist und warum

**Stand 22. Dezember 2026, abends** (alle sieben Schritte gemessen, in der
Produktion nur gelesen):

| | Punkt | Was fehlt |
| --- | --- | --- |
| **Livegang** | den Tag nennt der Betreiber | Aus der Zeile „Livegang" vom 8. November ist nichts als erledigt vermerkt: eine Kopie der Sicherung vor der Beta außer Haus, das Zurücksetzen einmal an der Testversammlung üben, die NWS-Exporte ab Januar, Abwesenheiten und Vortragsplan, die Rollen, Einladen in Wellen, täglich sichern statt wöchentlich. **Dazu gemessen:** Am 17. und 18. Dezember sind in der App die Wochen vom 18. Januar bis zum 22. Februar geplant worden (103 Plätze) — das Zurücksetzen auf den Stand vor der Beta nähme sie mit. In den Wochen vom 4. und vom 11. Januar steht je eine Zuteilung |
| **Gerät** | am echten Gerät ansehen (Betreiber) | Zuerst die Teilen-Auswahl (T241) und das Kalender-Abo am iPhone (T204). Dazu die Einschränkungen samt „Offen geblieben" (T244, der Rhythmus T245), das Symbol der installierten App (T205), „Rückgängig" gegen die Datenbank des Betriebs (T206–T224), der Push einer Absage (T175), das Nachladen bei der Rückkehr (T180) und die Zahl am Symbol (T184) |

**Betrieb, gemessen vor dem Ausrollen von T244:** Auf GitHub steht nur `main`
(`a63685cc`), keine PR, kein Issue; live läuft `shell-a63685c`. Die
Erinnerungen (14 Läufe) und das Aufräumen (2) hatten in 14 Tagen keinen
Fehlschlag, die Sicherung lief zuletzt am 21. Dezember, von den Geräten kam
kein Fehler. Registrieren ist gesperrt, das Zertifikat gilt bis zum 17.
Februar, die Domain bis zum 20. September 2027. Die echte Versammlung hat 5
Konten und die Wochen bis zum 29. März 2027; „Plan senden" lief zuletzt am 30.
November.

**Am selben Abend erledigt:** `npm audit` meldete drei Befunde in Werkzeugen der
Entwicklung, keinen in der App. Behoben in `cd8b90eb`, jetzt 0: `ws` (über
happy-dom), `semver` (über coverage-v8) und `parse5` (über jsdom) samt
`entities` 9, das nur `parse5` braucht.

**Nachgesehen, was am 19. November offen blieb:** Eine „Erinnerung: Zuteilung
bestätigen" ging bis heute nicht hinaus, und das ist richtig so. Wer ein Konto
hatte, hatte geantwortet, bevor sie fällig war; die sechs Aufgaben ohne Antwort
gehören zu einem Konto, das erst danach entstand.

**Stand 19. November 2026, abends — Prüfung vor dem Livegang** (alle sieben
Schritte gemessen, nicht abgeschrieben):

1. **Köpfe:** 184, keiner offen. T185–T201 vom 18. November stehen als Tabelle
   ohne eigene Köpfe; alle vier Pakete sind umgesetzt und ausgerollt. Das
   Zählen über `### T` sieht sie nicht — die Tabelle mitlesen.
2. **Bewusst offen:** aus dem Sicherheits-Review Nr. 3 (nicht beauftragt) und
   der Blick ins Dashboard — beides jetzt in der Tabelle.
3. **Zweige:** Auf GitHub steht nur `main` (`218f5239`), keine PR, kein Issue.
   Der lokale `main` steht einen Doku-Commit davor (`0e60f100`, todo.md),
   nicht gepusht.
4. **Betrieb:** `ausrollen-pruefen.mjs` grün — 13 Migrationen eingespielt,
   Katalog gleich, 8 Functions aktiv, Rauchtest bestanden. Live läuft
   `shell-218f523`, der Stand von `origin/main`. Die Functions stehen seit dem
   14. November, 17:34 Uhr (`anmelden` v26, `import-week` v67, `send-invite`
   v38, `send-plan` v48, `send-reminders` v74, `substitute` v58, `tauschen`
   v14, `trolley` v19); seither hat kein Commit `supabase/functions` berührt.
   Die Erinnerungen liefen zuletzt am 19. November um 08:00 UTC, das Aufräumen
   am 16. November um 03:30 UTC, kein Fehlschlag in 14 Tagen.
   `disable_signup` steht auf `true`. Die echte Versammlung hat 62 Wochen, vom
   17. November 2025 bis zum 18. Januar 2027; jw.org führt Arbeitshefte bis
   März/April 2027. Gerätefehler in 14 Tagen: zweimal „Script error." (Safari
   27, 9. November, Mitteilungen, ohne Stapel — ein Skript fremder Herkunft,
   nicht zuzuordnen) und zwei Proben. Die Sicherung läuft wöchentlich, zuletzt
   am 16. November, grün.
5. **Nur im Memory:** nichts Offenes; ein veralteter Vermerk (der Tipp außerhalb
   beim Zwei-Tipp-Löschen sei „nicht gebaut" — er ist es) ist berichtigt.
6. **Sitzungen:** Im laufenden Profil keine weitere zu diesem Repo; die
   Protokolle vom 13. bis 19. November liegen auf diesem Rechner nicht vor.
7. **Commits seit der letzten Übersicht** (`114c485d`): „Offen:" steht nur in
   `c330ddc2` (Geräteproben, in der Tabelle) und in `f5e058a8` (Nr. 5 und
   `gemeldet_am` — beide in `bf5ce53f` umgesetzt). Am 14. November „bemerkt,
   nicht beauftragt": die italienischen Spannen mit führender Null (in der
   Prüfung behoben, `479a80e9`) und die Ziffern in Persisch (jetzt in der
   Tabelle).

Dazu die Werkzeuge des Livegangs, beide ohne Schreiben: Die **Sicherung vor
der Beta** spielt `rueckspielprobe.mjs` vollständig in das heutige Schema
zurück (alle Tabellen gleich, 5 Konten; die Gegenprobe misst). Der
**Trockenlauf** von `versammlung-auf-sicherung.mjs` gegen die echte
Versammlung rechnet durch und warnt erwartungsgemäß, dass die Sicherung von
einem älteren `schema.sql` stammt (geschrieben würden nur ihre Spalten).
Zurückzusetzen wäre bisher wenig: von den Wochen 1 zu löschen (die in der Beta
geholte vom 18. Januar), 2 einzufügen (die ältesten, die das Aufräumen
inzwischen nach einem Jahr entfernt hat — es nimmt sie am nächsten Montag
wieder) und 6 zu ändern; 40 Mitteilungen, 32 Zusagen und 5 Absagen zu
löschen, im Versand-Tagebuch 23 Zeilen zu löschen und 48 einzufügen. Konten:
1 wie in der Sicherung, 3 seither dazu.

Neu in der Tabelle: **Sicherheit 19.11.** und **Ziffern fa/ar**; Beta und
Livegang tragen den gemessenen Stand.

**In dieser Prüfung umgesetzt** (Zweig `claude/livegang-pruefung-8b2951`, nicht
gepusht):

- `479a80e9` — **Übersetzungen**: Die 306 Schlüssel, die sich seit T123
  geändert haben, sind in allen zwölf Sprachen gelesen; die übrigen sind seit
  T123 unverändert. Dazu Mechanik über alle 1011. 20 Werte in ar, fr, it, ro,
  ru und uk berichtigt (Genus, Mehrdeutiges, Grammatik, ein fehlendes
  Leerzeichen, ein Escape), die italienischen Spannen ohne führende Null. Weil
  sich Code unter `supabase/functions/` ändert (`_shared/i18n/translate.ts`
  exportiert jetzt `spanneOhneNull`), rollt die CI beim nächsten Push **alle
  acht** Functions neu aus (`ausrollen-plan.mjs`); ihr Verhalten bleibt
  gleich. Die Commit-Nachricht nennt fälschlich nur `send-plan` und
  `send-reminders`.
- `8bd9e316` — **Handbücher**: die Ansicht zum Testen unbefristet, bei Freie
  Plätze erst das Blatt, vier Chronik-Reste fort, Manifest und `blatt=` in der
  README. Alle 29 Bilder neu aufgenommen, alle pixelgleich mit dem Stand davor.
- `d1100b40` — **README** (Entwickler): Der Absatz „das Schema hat genau eine
  Quelle … die Datenbank wird neu aufgesetzt" war seit T169/T170 falsch; dazu
  der alte Import-Knopf, die Projektstruktur (neun Ordner fehlten, „login/
  simuliert") und das Fenster der Strichliste (±2, nicht ±3).
- `b2e706f2` — **Handbuch Planer**: Die Glocke hält Mitteilungen 30 Tage (der
  tägliche Erinnerungslauf räumt sie ab), nicht acht Wochen. Alle übrigen
  Zahlen im Handbuch stimmen mit den Konstanten im Code; alle 137 Links und
  Anker führen ans Ziel.
- `63b175f3` — **Sprach-Durchgang** (T123, von Hand, alle elf Sprachen, drei
  Ebenen, 88 Minuten): acht Sprachen ohne Befund; ru, uk, ar und fa meldeten
  nur Anmelde-Codes („KXZC SC2M") — seit „Code anzeigen" (T166) stehen sie in
  der Oberfläche. Der Detektor nimmt jetzt genau die Code-Form heraus, eine
  Wache hält fest, dass kein Text der App so aussieht. Danach lief der
  Durchgang für die vier Sprachen noch einmal (26 Minuten): ohne Befund.
- Ohne Befund: der Bedeutungswandel (62 seit T123 unveränderte Schlüssel an
  neuen Stellen), die Push-Texte aller sechs Functions (jede der elf Sprachen,
  gleich der Glocke), lateinische Satzzeichen in Arabisch und Persisch.
- Geprüft: Suite 8679 grün (zwei rote Proben in `vi-mock-pfade.test.ts` nur
  im Worktree, im Hauptcheckout grün), `tsc -b`, oxlint, Build, Laufzeit-Messung
  Satz voll mit axe (732 Läufe, kein Befund), Spannen auf Italienisch im Pane.
  `/simplify` und `/code-review max` folgten am 20. November (Nachtrag).
- Beobachtet: In der Beta gingen bisher nur drei Trolley-Erinnerungen hinaus.
  Die erste „Erinnerung: Zuteilung bestätigen" ist ab etwa 24. November fällig
  (erste Erinnerung 7 Tage vorher, der Dezember ist am 14. November gesendet) —
  dann im Erinnerungs-Tagebuch nachsehen, ob sie kam.

**Nachtrag vom 20. November 2026** (in der Produktion nur gelesen, nichts
geschrieben):

- **Sicherheit 19.11.:** Der Kennwort-Punkt ist an der Quelle von Supabase Auth
  bewertet, die Push-Dienste der Abos sind gemessen. Danach hat der Betreiber
  entschieden, und beides ist gebaut (`cb03290c`, `d07b32ce`), ebenso jede Zahl
  in der Schrift der Sprache (`1ec8a96d`) — Einzelheiten in der Tabelle.
- **Werkzeuge:** `npm audit` meldete 7 Befunde, alle in der Entwicklung, keinen
  in der App — behoben in `867ba561` (Zeile in der Tabelle).
- **Domain und Zertifikat:** `versammlung.app` ist bei IONOS registriert bis
  zum 20. September 2027 (RDAP der Registry). Das Zertifikat von Let's Encrypt
  gilt bis zum 17. Februar 2027; GitHub Pages erneuert es selbst. `http://`
  und `www.` leiten auf `https://versammlung.app/` um.
- **Die CI verlangt nichts, was die Prüfung nicht gefahren hätte:**
  `deploy.yml` fährt `npm run lint`, `npm test` und `npm run build`. Die zwei
  roten Proben, die nur im Worktree auftraten (`tests/vi-mock-pfade.test.ts`),
  sind seit `8ce779d8` auch dort grün: Die Probe sucht Pakete wie Node von der
  Wurzel aufwärts.
- **Beobachtet: Die volle Suite ist auf diesem Rechner langsam geworden.** Am
  20. November brauchte sie mit acht Workern 158 bis 227 s, am 31. Oktober
  107 s; mit vier Workern waren es 397 s. Dabei rissen
  schwere Proben die Frist von 5 s: der Katalog in PGlite, die Auswertung in
  fremden Sprachen, die Ansicht des Planers und der Film „Erste Schritte".
  Mit den alten Versionen der Werkzeuge geschah das unter denselben
  Bedingungen öfter (9 Ausfälle in 227 s). Allein laufen die vier Dateien grün
  (124 von 124). Die CI war zuletzt grün; reißt sie dort, ist die Frist dieser
  Proben die Stelle.
- **Review** (`/simplify`, dann `/code-review max`, Winkel nacheinander):
  `/simplify` vereinfachte vier Stellen (`4ed26d29`). Das Review fand vier
  Punkte, alle behoben. (1) Der Übersetzer schrieb auch die Ziffern von Daten
  um, die er gar nicht übersetzt: In Persisch stand ein Treffpunkt-Ort als
  „Hauptstraße ۱۲" da, in der App wie im Push. Jetzt bekommen nur, was er
  übersetzt, und eine bloße Zahl die Ziffern der Sprache; Text mit Buchstaben
  bleibt wie bei `fill`. (2) Fünf Stellen schrieben noch 0–9, alle in
  Ansichten, die der Durchgang über zwei Ebenen nicht erreicht: der Druck der
  Treffpunkte, die weiteren Termine einer Woche, „schon heute" beim Zuteilen
  eines Treffpunkts, „Links senden" und die Hinweise über der Personenliste.
  (3) Die Migration der Push-Dienste legt die Regel zuerst `not valid` an und
  räumt erst danach auf — vorher konnte ein Abo dazwischen hereinkommen und das
  Ausrollen scheitern lassen. (4) Die Anzeigesprache geht nach jeder Probe auf
  Deutsch zurück (`tests/anzeige-sprache.ts`). Nebenbei: Die Probe des
  verschluckten Namens traf die Buch-Regel nie, weil die Bibelbücher nicht
  geladen waren; jetzt lädt sie sie. Ohne Befund: Arabisch schreibt in Chromium
  0–9 wie in Node („Westlich lassen" stimmt), `kennwort_entfernen` darf in
  `auth.users` schreiben (der Lösch-Trigger der Mitglieder tut es längst), die
  leere Antwort der Funktion (204) nimmt `zeilenSchreiben` an.
- **Ausgerollt am 20. November** (Betreiber: „push"): `main` von `218f5239`
  auf `af71776e` vorgespult, samt dem Doku-Commit `0e60f100`, der bis dahin nur
  lokal lag. Vorher lesend gemessen: 3 Abos (2 Google, 1 Apple, die Migration
  löscht keins), Eigentümer der Migrationen `postgres` mit `UPDATE` auf
  `auth.users`, Verlauf bis `20261119110000`. Lauf 44714449702 grün (Bauen,
  zwei Migrationen, alle acht Functions, Pages), die Laufzeit-Messung der CI
  ebenso. Danach `ausrollen-pruefen.mjs` ohne Befund (15 Migrationen, Katalog
  gleich der Folge, 8 Functions, Rauchtest), live `shell-af71776`, die drei
  Abos stehen weiter. Die Mitgliedsrechte-Probe kennt die zwei neuen Regeln
  nicht; ihre Rechte hält der Katalog-Abgleich (gleich der Folge) und die
  PGlite-Proben — ein Lauf der Probe ist dafür nicht nötig.

**Nachtrag vom 13. November 2026** (keine neue Übersicht — Zweige, Sitzungen
und der Betrieb sind an diesem Tag nicht nachgemessen): 184 Köpfe, keiner
offen — T183 ist am 14. November entschieden (nichts in der App). Neu in der
Tabelle stehen nur noch die Proben am echten Gerät (T175, T180, T184).
T175–T179 sind seit dem 13. November ausgerollt (`114c485d`), T181, T182 und
T184 samt der Sammel-Absage seit dem 14. November (`c330ddc2`), T180 am selben
Tag (`757b7098`) — alle drei mit `ausrollen-pruefen.mjs` nachgemessen.

**Stand 8. November 2026, alles Offene an einer Stelle** (gemessen am Abend:
174 Köpfe, keiner offen — dazu kamen am Tag der Neuaufbau zum Echtbetrieb, die
Abwesenheiten aus NWS und T174 (E4), umgesetzt und ausgerollt; keine PR, kein
Issue, außer `main` kein Zweig; keine weitere Sitzung zu diesem Repo; seit dem
7. November ein „Offen:" in den Commit-Nachrichten — das Secret für T170, längst
angelegt). Neu in der Tabelle: was bisher nur im Memory stand — die
Vorbereitung der Beta und der Livegang (Bewertung der Reife vom selben Tag).

Am 7. November (gemessen am Morgen: 166 Köpfe, keiner offen — am Vormittag kam T167 dazu, umgesetzt, danach
T168–T173 aus der Bewertung; T168, T169 und T171 sind am Mittag und Nachmittag
umgesetzt — die Probe gegen ein echtes Projekt entfiel am Abend mit dem
Staging, der Umstieg auf die Migrationen kam am Abend ohne Neuaufbau; T173 und
T172 am Abend, ohne Rest; T170 am späten Abend, samt Abnahme;
keine PR, kein Issue, außer `main` kein Zweig, auch
lokal nicht; `sw.js` = HEAD (`shell-8258221`); die Functions, die Zeitpläne und
`disable_signup` wie unter „Nachgesehen am 7. November" bei „Fortschritt";
geholt sind die Wochen bis zum 11. Januar, jw.org hat Arbeitshefte bis
März/April 2027). Die drei Commits seit der Übersicht vom 6. November (T166,
die Doku dazu, T162 in Firefox) tragen kein „Offen:", und ihre Abschnitte
passen zur Tabelle. Die Sitzungen, in denen sie entstanden, liegen auf diesem
Rechner nicht mehr vor; ihre letzten Antworten sind nicht nachgelesen. Was
bleibt, braucht NWS-Exporte oder den Neuaufbau.

| | Punkt | Warum offen |
| --- | --- | --- |
| **T175** | Push der Absage am echten Gerät ansehen (Betreiber) | T175–T179 sind am 13. November ausgerollt (`114c485d`), die Sammel-Absage am 14. November (`c330ddc2`). Was bleibt: einmal absagen und den Push beim Planer ansehen, dazu einmal eine Abwesenheit mit zwei Aufgaben eintragen (ein Push für beide) — die Entwicklerseite hat keine Datenbank, und an echte Geräte geht nichts ohne den Betreiber. |
| **T180** | Nachladen bei der Rückkehr am echten Gerät ansehen (Betreiber) | Seit dem 14. November ausgerollt (`757b7098`): Die offene App lädt bei der Rückkehr still nach, frühestens fünf Minuten nach dem letzten Laden, nicht bei offenem Blatt oder Eingabefeld. App im Hintergrund lassen, nach über fünf Minuten zurück — was ein Planer inzwischen geändert hat, ist ohne Neustart da. Die Entwicklerseite zeigt es nicht (kein Konto, keine Datenbank). |
| **T184** | Zahl am App-Symbol am echten Gerät ansehen (Betreiber) | Seit dem 14. November ausgerollt (`c330ddc2`). Android (je nach Startbildschirm Zahl oder Punkt) und iPhone (nur mit erlaubten Mitteilungen) — die Entwicklerseite zeigt kein Symbol. |
| **Review 14.11., Nr. 5 und Absage-Sperre** | am echten Gerät ansehen (Betreiber) | Am 14. November umgesetzt und ausgerollt (`bf5ce53f`, Abschnitt vom 14. November): Ein Push hebt die Frist des Nachladens auf, und ob eine Absage gemeldet ist, steht an ihr (`absagen.gemeldet_am`). Am Gerät: App offen lassen, sich etwas zuteilen lassen — Liste und Zahl am Symbol stimmen gleich; eine Absage zweimal melden lassen — ein Push. |
| **Sicherheit 19.11.** | — | **erledigt am 20. November** (Betreiber: „Im Code schließen", „Liste einführen"). **Kennwort** (`cb03290c`): Ein Konto mit Sitzung kann sich bei Supabase Auth selbst ein Kennwort geben (Quelle `internal/api/user.go`), und „Zugang erneuern" ließ es stehen. „Secure password change" im Dashboard hätte wenig geholfen, denn über den Einmal-Code holt sich eine Sitzung jederzeit eine frische. Jetzt leert „Zugang erneuern" auch das Kennwort (`kennwort_entfernen`, nur die Dienstrolle), ohne dieses Gerät abzumelden. Alle 8 Konten haben eines: Auth vergibt beim Anlegen ein zufälliges. **Nr. 3** (`d07b32ce`, Testdaten `bebe153a`): Die Regel `push_subscriptions_dienst` lässt nur Google, Apple, Mozilla und Microsoft zu; nutzt ein Browser einen anderen Dienst, sagt es die App beim Einschalten (gemessen am 20. November: 3 Abos, 2 Google, 1 Apple). **Ausgerollt am 20. November** mit `af71776e` (Nachtrag vom 20. November): Die drei Abos stehen weiter, die Migration hat keins gelöscht. Nicht mehr offen |
| **Ziffern fa/ar** | — | **erledigt am 20. November** (`1ec8a96d`, Betreiber: „Alle Zahlen"): Jede Zahl der Oberfläche steht in den Ziffern der Sprache, wie das Datum aus `Intl` — Uhrzeiten, Zählungen, Besetzungen, Nummern. Im Durchgang über zwei Ebenen waren es in Persisch vorher 583 lateinische Stellen, danach keine (Wache in der Suite); fünf weitere in Ansichten, die er nicht erreicht, fand das Review am selben Tag (Nachtrag vom 20. November). Daten mit Buchstaben — ein Ort „Hauptstraße 12", ein eigener Dienstname — bleiben, wie sie eingegeben sind. **Arabisch** schreibt CLDR heute in 0–9, auch im Datum (gemessen am 28. August und am 20. November; die Angabe vom 14. November, Arabisch stünde arabisch-indisch, war falsch). Die App folgt `Intl`, und so bleibt es (Betreiber, 20. November: „Westlich lassen"): kein erzwungenes `ar-u-nu-arab`, das für alle arabischsprachigen Gegenden gälte, auch für den Maghreb, der westlich schreibt. Nicht mehr offen |
| **Werkzeuge** | — | **erledigt am 20. November** (`867ba561`): `npm audit` meldete 7 Befunde (4 hoch, 3 mittel), alle in Werkzeugen der Entwicklung — `vite` (über `launch-editor`, unter Windows), `vitest` samt `@vitest/mocker` und `@vitest/coverage-v8`, `nanoid`, `source-map-js`, `undici` —, keinen in der App. Jetzt 0: vite 8.1.4 → 8.3.8, vitest 4.1.10 → 4.1.12, 55 Pakete, alle aus der Entwicklung. Das Bündel ist 515 Bytes JS kleiner, CSS und Dateiliste gleich; `tsc -b`, oxlint und die Laufzeit-Messung (voll, axe, 732 Läufe) ohne Befund, die Suite grün bis auf Zeitlimits unter Last (siehe Nachtrag vom 20. November). Seit `af71776e` auf `main`; die CI baut mit vite 8.3.8. Nicht mehr offen |
| **Beta** | läuft seit dem 8. November | **Gemessen am 19. November:** Die echte Versammlung hat 4 Konten, alle 4 haben sich seit dem 8. angemeldet; Push haben 2 Konten (3 Geräte); „Plan senden" lief am 14. November (1813 Zeilen im Versand-Tagebuch seit dem 8.). Die Mitgliedsrechte-Probe lief zuletzt am 19. November grün (0 von 51, 42 von 42). Die Sicherung vor der Beta liegt (siehe Livegang). Nicht in der echten Versammlung ausprobieren — jede Änderung erreicht echte Geräte. Optional: die Wochen 3. August (Kongress) und 12. Oktober (Kreiskongress) in der App als Sonderwochen markieren — sonst zählt die Auswertung dort den festen WT-Leiter |
| **Livegang** | in ein bis zwei Monaten | **Zurück auf den Stand vor der Beta**, dann ein **letzter NWS-Import** nur für die Monate ab dem Livegang (Betreiber 8.11. abends: Die Tester probieren in der echten Versammlung aus, deshalb läuft die Datenbank nicht einfach weiter; geplant wird monatsweise, Altdaten zählen nur für Auswertung und Automatik, „es müssen ja nur die daten der zukunft vom livegang aus passen"). Die Sicherung dafür hat der Betreiber am 8.11. um 20:11 angelegt, im eigenen Ordner `jw-sicherungen\vor-der-beta` (die Wochenreihe löscht dort nichts): `sicherung-2026-11-08_201105.json`, 1527 KB, 2511 Zeilen in 28 Tabellen und 5 Konten. Die Rückspielprobe spielte jede Tabelle gleich zurück, und der Trockenlauf von `versammlung-auf-sicherung.mjs` gegen die echte Versammlung meldete gleich danach „nichts zu tun" — der erste Lauf des Werkzeugs gegen echte Daten; mit `--wirklich` lief es noch nie. Nach dem Livegang löschen (T125). **Offen: eine Kopie davon außer Haus** (Stick o. ä., Betreiber) — der Livegang hängt an dieser einen Datei, und jede spätere Wochensicherung enthält schon die Beta. **Das Werkzeug für den Weg zurück ist gebaut** (8.11. abends): `scripts/versammlung-auf-sicherung.mjs <sicherung> --cong <id> [--trocken]` setzt eine Versammlung auf die Sicherung zurück, ohne leere Datenbank; Mitgliedschaften, Push-Abos, Anmelde-Links, Einmal-Codes und Gerätefehler bleiben, ebenso jede Person mit Konto oder Link. Geprüft gegen PGlite mit einer ganzen nachgestellten Beta, acht Sabotagen je rot; ablesen in der README („Eine Versammlung auf eine Sicherung zurücksetzen"). **Offen: einmal an der Testversammlung üben** (Betreiber, schreibt in die Produktion): Sicherung nach `jw-sicherungen\uebung`, etwas ändern (Mitgliedsrechte-Probe, Name der Testversammlung im Dashboard), erst ohne, dann mit `--wirklich` (ohne rechnet es nur), danach die Mitgliedsrechte-Probe noch einmal grün, zuletzt den Übungsordner löschen. Während des Laufs benutzt niemand die App. Nach dem Review vom 8.11. abends hält es vor dem ersten Schreiben an, wenn eine Person mit Konto oder Link den Namen einer Person aus der Sicherung trägt, und verknüpft ein Konto wieder, dessen Person in der Beta gelöscht wurde. (`zurueckspielen.mjs` taugt dafür nicht: nur leere Datenbank, nie gegen ein echtes Projekt gelaufen.) Was der Betreiber während der Beta in der echten Versammlung ändert, geht beim Zurücksetzen verloren — notieren oder gleich in NWS. Danach **zuerst** „Person Abwesenheiten" einspielen (`abwesenheiten-importieren.mjs --abwesenheiten … --personen … --nws-gilt`; nach dem Zurücksetzen steht kein Eintrag der Tester mehr darin; was jemand in der App eingetragen hat, bleibt ohnehin — gelöscht nur mit `--auch-eingetragene`), **dann** die jw.org-Wochen der neuen Monate holen (gemessen am 19. November: bis 18. Januar) — mit jeder Woche kommt der feste Studienleiter hinein, und wer verreist ist, bliebe sonst stehen; Wochenübersicht und Leben-und-Dienst für Januar, Februar falls geplant, Dezember nur bei einem Livegang im Dezember; die Wochenplanung für August bis Dezember einmal mit `--nur-leere` (berichtigt die Rolle eigener Redner); Treffpunkte erst mit `--trocken` (ein NWS-Termin ohne passende Regel im Grundplan wird ein eigener Treffpunkt nur für diese Woche; was ein früherer Export-Lauf angelegt hat und NWS nicht mehr führt, entfernt der Import); den Vortragsplan neu einlesen (XML, Planung › Vortragsplan) — die Sicherung vor der Beta hat keinen; zuletzt `nur-in-der-app.mjs` (liest nur) und `abwesend-eingeteilt.mjs` für dieselben Monate, beide in `nws-export/neuaufbau-werkzeug`. **Sicherung** täglich statt wöchentlich und eine Kopie außer Haus — bisher liegt sie nur auf diesem Rechner. **Admins und Planer** einstellen (mehrere, Betreiber: „das wird dann alles final beim livegang eingestellt"; gemessen am 19. November: alle vier Konten sind Admin, keines nur Planer). **Einladen in Wellen**, nicht alle auf einmal |
| **Daten** | Zuteilungen ab dem 4. Januar; Vortragsplan | Beim Neuaufbau am 8. November kamen die Wochen bis zum 11. Januar neu von jw.org und die NWS-Zuteilungen bis zum 28. Dezember aus den Exporten vom selben Tag. Für den 4. und 11. Januar fehlen die Exporte — sobald NWS den Januar plant: Wochenübersicht und Programm der Leben-und-Dienst-Zusammenkunft für Januar, dann `wochenplanung-importieren.mjs` und `treffpunkte-importieren.mjs` (beide mit `--wochenuebersicht` und `--personen`, schreiben nur geänderte Wochen). Abwesenheiten aus dem Bericht „Person Abwesenheiten" mit `abwesenheiten-importieren.mjs --abwesenheiten … --personen … --nws-gilt` (am 8. November eingespielt). Den Vortragsplan liest der Betreiber zum Livegang ein, nach dem Zurücksetzen (XML, Planung › Vortragsplan): Das Zurücksetzen vom 8. November hat `vortraege` geleert, die Sicherung vor der Beta hat keinen, und was während der Beta eingelesen wird, nimmt das Zurücksetzen wieder mit |
| **Neuaufbau** | E4 aus dem Gesamt-Review | **Die Daten zum Echtbetrieb sind am 8. November neu aufgebaut** (unter der Tabelle). **E3 ist umgesetzt** (T169, am 7. November abends ohne Neuaufbau umgestellt): Die Produktion folgt den Migrationen, `schema.sql` ist der Gesamtstand ohne Einmal-Blöcke, der Neuaufbau lässt den Verlauf stehen. **E4 ist T174** (`planner` → `admin`): beide Schritte am 8. November umgesetzt und ausgerollt (`f8b4e0bd`, `815a58b6`); die Mitgliedsrechte-Probe lief danach grün (siehe Beta). Nicht mehr offen |
| **T168** | — | **erledigt am 7. November**; der Rest (Anmelden und Mitgliedsrechte-Probe nach einem Rückspielen) **entfällt**, weil es kein Staging-Projekt gibt (Betreiber, abends). Dafür hält die Rückspielprobe seit dem Abend jede Spalte gegen den Katalog, so streng wie PostgREST — sie hatte `persons.dn` übersehen, an dem das echte Zurückspielen gescheitert wäre. Nicht mehr offen |
| **T169** | — | **erledigt am 7. November**, umgestellt am Abend: lesender Abgleich der Produktion (acht Katalog-Abschnitte), Verlauf für die Migrationen 1 und 2 eingetragen, Migration 3 räumt `persons.dn` und zwölf alte Spaltenrechte, danach null Abweichungen; die Einmal-Blöcke sind aus `schema.sql` heraus. Nicht mehr offen |
| **T170** | — | **erledigt am 7. November**, ohne Staging (Betreiber): `ausrollen.yml` rollt bei jedem Push auf `main` neue Migrationen und geänderte Functions vor dem Frontend in die Produktion aus und prüft danach lesend — Verlauf, Katalog gegen die Kette, Functions, Rauchtest. Abgenommen mit vier Schritten, darunter einer absichtlich roten Probe, die Datenbank und Frontend anhielt. Das Secret `SUPABASE_ACCESS_TOKEN` hat kein Ablaufdatum. Nicht mehr offen |
| **T171** | — | **erledigt am 7. November** und ausgerollt: `geraete_fehler` mit fünf Bremsen, gelesen per `scripts/geraete-fehler.mjs` (keine Oberfläche in der App). Nicht mehr offen |
| **T172** | — | **erledigt am 7. November**: `planning.ts`, `data.ts` und `reducer.ts` nach Fachbereich aufgeteilt (`src/data/planung/`, `src/lib/daten/`, `src/app/aktionen/`), alle Ansichten byte-gleich, die Kommentare in den verschobenen Teilen auf das gekürzt, was gilt. Nicht mehr offen |
| **T173** | — | **erledigt am 7. November**: Sprachprüfung in jeder Laufzeit-Messung, axe mit `--axe` auch im Kernsatz der CI, 44 Befunde behoben, der volle Satz ohne Befund. Die zwei Ausnahmen bleiben, ein Test am echten Gerät ist nicht nötig (Betreiber). Nicht mehr offen |

**Neuaufbau zum Echtbetrieb, 8. November 2026** (Betreiber: „mach den
neuaufbau"). NWS lässt sich seit dem 20. Oktober nicht mehr entschlüsseln;
Quellen waren deshalb die NWS-Exporte vom 8. November (Wochenübersicht August
bis Dezember, Programm der Leben-und-Dienst-Zusammenkunft November und
Dezember, Personenliste vom 2. November) und für alles bis Oktober der Bestand
der App. Weichen beide voneinander ab, gilt NWS — in der App hatte der
Betreiber ausprobiert. Der Ablauf in Einzelschritten (`neuaufbau-fahren.mjs`
läse für die Abwesenheiten die alten entschlüsselten Daten):

1. Sicherung aller Versammlungen samt Konten (`scripts/sicherung.mjs`).
2. Personen-SQL aus der Personenliste (`build-personen-sql.mjs --personen-csv
   … --mit-schuelern`, byte-gleich mit dem vom 2. November), Zurücksetzen der
   echten Versammlung (`versammlung-zuruecksetzen.mjs`, erst `--trocken`); die
   Testversammlung blieb unberührt.
3. Aus der Sicherung zurück (`bis-oktober-zurueck.mjs` in
   `nws-export/neuaufbau-werkzeug`): 52 Wochen und 52 Treffpunkt-Wochen vor dem
   2. November und alle 177 Abwesenheiten — NWS exportiert keine. Gegen den
   entschlüsselten NWS-Stand vom 18. Oktober geprüft: alle Wochen und
   Treffpunkte schon auf seinem Stand.
4. Die Wochen 2. November bis 11. Januar von jw.org (`wochen-importieren.mjs`).
5. Die Zuteilungen August bis Dezember aus den Exporten: 19 Wochen geschrieben
   — bis Oktober vor allem Vortragsthemen und der Ablauf von „Unser Leben als
   Christ", ab November alles. Ausgelassen: die beiden Wochen, für die NWS kein
   Programm führt (Kongress 3. August, Kreiskongress 12. Oktober). Dazu die
   Treffpunkt-Leiter (10, alle im November). Drei Stellen im Format der neuen
   Exporte hat der Leser dafür gelernt (`34283d1b`). Danach Platz für Platz
   gegen eine nur aus NWS gefüllte Fassung derselben Wochen verglichen
   (`nur-in-der-app.mjs` in `nws-export/neuaufbau-werkzeug`): Der Import
   überschreibt nur, wo NWS einen Namen führt — über die zurückgespielten
   Wochen blieben so vier Plätze falsch stehen. Am 10. August stand dieselbe
   Person auf zwei Mikrofonen (der Export nennt die Mikrofone ohne Position),
   dazu ein Partner ohne Schüler; am 19. Oktober war ein Schüler zugleich sein
   eigener Partner, und am Wochenende stand eine Reinigung. Alle vier geleert.
   Seitdem steht in keiner der 59 Wochen mit NWS-Daten etwas, das NWS nicht
   führt — außer dem festen Leiter des Wachtturm-Studiums, den die App setzt.
   Offen bleibt das am Import selbst: Er übernimmt einen Schülerteil und eine
   Dienstliste nicht als Ganzes. Über frisch geholte Wochen (Januar) tritt es
   nicht auf.
6. Die beiden Testpersonen vom 1. November samt Konten gelöscht (Betreiber:
   „Löschen samt Konten"). Gruppenbesuche, der Plan „Winterdienst",
   Trolley-Termine, Push-Abos und Mitteilungen kamen nicht zurück (Betreiber:
   „ich brauche nichts davon").
7. Startstand bis 30. November (`startstand-setzen.mjs`): 1838 Plätze
   gesendet, 76 Zusagen, sonst „weiß Bescheid"; Gegenprobe mit den Funktionen
   der App 0 wartend, 0 Problem, 0 ungesendet. Der Dezember wartet auf „Plan
   senden".

Gegenprobe am Ende: derselbe Trockenlauf meldet 20 von 20 Wochen und alle
Treffpunkte auf dem Stand von NWS. Bestand: 112 Personen, 6 Gruppen, 63 Wochen
(3. November 2025 bis 11. Januar 2027), 177 Abwesenheiten, ein Konto.

**Nachtrag, am selben Abend: Abwesenheiten aus NWS.** NWS exportiert sie doch —
als Bericht „Person Abwesenheiten" (`November 2026 Person Abwesenheiten Alle
Gruppen - Alle.docx`; je Person ihre Zeiträume, alle, die ab dem Monat des
Berichts enden). `abwesenheiten-importieren.mjs` liest ihn jetzt
(`--abwesenheiten … --personen …`); mit `--nws-gilt` löscht es, was in diesem
Fenster nur in der App steht. 64 Zeiträume, je Person zusammengefasst 55, alle
zugeordnet: 31 standen schon da, 21 kamen dazu (seit dem 18. Oktober in NWS
geplant), eine ältere Fassung eines geänderten Zeitraums ging. Danach: 52
Abwesenheiten ab heute, gleich NWS. Mit den Funktionen der App geprüft: Ab dem
2. November ist niemand eingeteilt, der abwesend ist — auch kein fester
WT-Leiter und kein Treffpunkt-Leiter (Gegenprobe: eine künstlich eingeteilte
Abwesende fällt auf).

Am 7. November herausgenommen: **T166 mit echter Sitzung** — Betreiber: „t166
ist erledigt". Bis dahin stand in der Tabelle: am 6. November ausgerollt; mit
Sitzung live noch nicht ausprobiert: „Code anzeigen" und damit ein zweites
Gerät anmelden, „Zugang erneuern" (meldet die übrigen Geräte ab).

**Der Stand vom 6. November 2026** (gemessen: 165 Köpfe,
keiner offen — seit dem 28. Oktober kamen T146–T165 dazu, und T121 ist
abgeschlossen; keine PR, kein Issue, außer `main` kein Zweig, auch lokal nicht;
`sw.js` = HEAD (`shell-60cdfb3`, vor dem Push dieses Stands); die acht
Functions passen zu `main` — siehe „Der Betrieb steht auf dem Stand von `main`"
unter „Fortschritt"; in den Secrets kein `INVITE_FROM` und seit heute kein
`RESEND_API_KEY` mehr; `disable_signup` seit heute `true`; die Erinnerungen am
6. November und das Aufräumen am 2. November erfolgreich, kein Fehlschlag in
zehn Tagen; die neun Sitzungen zu diesem Repo seit dem 31. Oktober enden ohne
offene Frage). Dazugekommen, bis dahin nur in Commits, im Memory oder im
Abschnitt ihrer Aufgabe: die **Wochen ab dem 21. Dezember**, **E3 und E4** aus
dem Gesamt-Review vom 2. November und die **Auswahl ohne `field-sizing`**
(T162). Die 13 Commits seit dem 1. November, 09:32 Uhr, berührten todo.md
nicht. Danach mit dem Betreiber Punkt für Punkt durchgegangen; was dabei
herausfiel, steht darunter. Was blieb, brauchte NWS-Exporte, den Neuaufbau
oder einen Versuch mit echter Sitzung (T166).

Am 6. November herausgenommen, jeder Punkt einzeln mit dem Betreiber:

- **T162, Auswahl ohne `field-sizing`**: Firefox kann es inzwischen — der
  Betreiber hat „Weitere Pläne" in seinem Firefox angesehen, die Auswahl steht
  neben der Woche („sieht gut aus"). In seinem Bild stand eine Gruppe aber als
  „Gruppe…": Die Grenze der Auswahl lag genau auf dem Namen und fiel in
  Firefox 159 um 1/60 px zu schmal aus. Nachgestellt in Firefox 159 headless
  („Gruppe 5", „Erik Kü…"), behoben mit einer Grenze an der Zeile (`100cqi`) —
  Befund 11 im Abschnitt zu T162.

- **Registrieren aus**: Der Betreiber hat den Schalter „Allow new users to
  sign up" abgestellt (Authentication → Sign In / Providers → User Signups);
  um 13:50 Uhr meldete `/auth/v1/settings` `"disable_signup":true`. Konten legt
  die App über die Admin-Schnittstelle an (`anmelden`), die der Schalter nicht
  sperrt; kein Skript und keine Function nutzt den Weg über `/auth/v1/signup`.

- **T121** und mit ihm die Prüfung auf echten Geräten — Betreiber: erfolgreich
  geprüft. Damit auch die dunkle Bedienleiste, das Badge der Meldungen (T146),
  Zurück nach einem Push-Tipp und „Plan senden" an echte Empfänger.
- **Die Mitgliedsrechte-Probe**, samt den Fällen aus T152–T154 und dem
  Tauschen: gefahren am 6. November gegen die Testversammlung — 0 von 47
  verbotenen Versuchen kamen durch, alle 41 Gegenproben gingen durch, nichts
  blieb ungemessen. Im ersten Lauf urteilte (9) nicht (T165).
- **T124** bleibt — unbefristet (Betreiber).
- **Umzug weg von Supabase**: Es bleibt bei Supabase. Betreiber: Seit T160
  speichert die App weder Telefonnummern noch E-Mail-Adressen; was bleibt,
  steht auch am schwarzen Brett der Versammlung und ist damit öffentlich
  einsehbar.
- **`RESEND_API_KEY`** aus den Secrets entfernt (Claude, auf Wort des
  Betreibers); die App schickt seit T160 keine E-Mails.
- Abgehakt, so wie sie sind: die Übersetzungsfragen aus T123, die zwei
  Fachbegriffe aus T25, der Grund nach dem Abmelden ohne Versammlung, das alte
  Zugangstoken nach dem Entfernen, das Blatt nach einem langsamen Start und
  `sprache-fehlt` beim Wochen-Import. Unter „Was bewusst offen bleibt" ebenso
  D4, D5 und D7.
- **Die Reste ohne Auftrag** aus der Übersicht — der Paar-Konflikt, die
  Zurück-Buchführung, der Vergleich in `wochen-angleichen.mjs` — sind als
  T165 umgesetzt.

**Bis zum 6. November standen darüber hinaus in der Tabelle** (der Wortlaut
von damals, zum Nachlesen):

| | Punkt | Warum offen |
| --- | --- | --- |
| **T124** | Rechte zum Testen umschalten | eingebaut am 17. Oktober, befristet — nach den Tests wieder ausbauen (Liste in T124). Schreiben in der Ansicht bleibt erlaubt (bestätigt am 17. Oktober) |
| **Bewusst offen** | Der Grund nach dem Abmelden ohne Versammlung | Den Satz „Dein Konto gehört zu keiner Versammlung mehr" zeigt die Anmeldung nur, wenn das Laden die fehlende Mitgliedschaft findet — in der ersten Stunde nach dem Entfernen. Danach scheitert schon die Erneuerung des Tokens (das Konto ist gelöscht), supabase-js meldet `SIGNED_OUT` ohne Grund, und die Anmeldung steht ohne Satz da. Ihn auch dann zu zeigen, hieße erzwungenes und eigenes Abmelden zu unterscheiden — Betreiber am 21. Oktober: „wir müssen da keine komplexe logik einbauen" (Review vom 21. Oktober) |
| **Bewusst offen** | Altes Zugangstoken nach dem Entfernen | Ein schon ausgestelltes Token gilt bis zu seinem Ablauf (höchstens eine Stunde) und sieht ohne Mitgliedschaft nichts. Wird die Person in dieser Stunde neu eingeladen, gilt es für das neue Konto: Es trägt wieder ihre Person-Id (`anmelden`). Vermerkt am Trigger in `schema.sql` (Review vom 21. Oktober) |
| **Zurückgestellt** | Übersetzungsfragen aus T123 | Anrede und Genus im Arabischen, Rollenwort des Ratgebers (ru, uk, tr), persisch „تکلیف" gegen „وظیفه", russisch „учётная запись" gegen „аккаунт". Betreiber am 16. Oktober: „bleibt erst mal so" — wieder aufnehmen, wenn ein Muttersprachler prüft; Belege in [t123-uebersetzungen.md](t123-uebersetzungen.md) |
| **T121** | Neues Design | Umbau fertig, alle zehn Phasen live (siehe T121); offen die Prüfung auf echten Geräten. Was die ersten Phasen offen ließen, ist am 13. Oktober nachentschieden |
| **Betreiber** | Mitgliedsrechte-Probe nach „Alles Planen" | `node scripts/mitgliedsrechte-probe.mjs` — die Testversammlung `edac60cb` und `.env.probe` stehen noch; umgedreht sind (35), (38)–(40), (42), (50), (53), (55), (60), neu (80) und (81). Seit dem 19. Oktober auch (82)–(85): die Leseregel der Abwesenheiten vom 17. Oktober (`absences_select`: über acht Wochen zurück nur, wer zuteilt, und die eigene) — im Skript und an der Attrappe geprüft, live noch nicht gefahren. Seit dem 1. November auch (111)–(113): „Nein, danke" am Konto (`abgelehnte_gesuche`, `e63e3a40`) |
| **Gerät** | Dunkle Bedienleiste am Handy | wirkt erst mit der aktualisierten WebAPK (`about://webapks` → „Update", oder neu installieren) |
| **Gerät** | Badge der Meldungen | seit T146 (29. Oktober) eine eigene Maske, weiß auf durchsichtig (`npm run icons`; die Probe in `tests/service-worker.test.ts` lässt höchstens 40 % Deckung durch); am Android-Handy noch nicht angesehen |
| **Betreiber** | Umzug weg von Supabase | Am 25. Oktober erwogen: Supabase ist eine US-Firma, und die Daten zeigen die Religionszugehörigkeit (Art. 9 DSGVO). Empfohlen: die quelloffene Supabase-Software selbst auf einem Server in Deutschland. Betreiber: „Nicht jetzt, ich überlege noch." Fällt die Entscheidung dafür, legt der Betreiber Konto, Server und Vertrag an; Einrichten und Umziehen per Skript macht Claude |
| **Betreiber** | Nach T152–T154 messen | alle drei am 30. Oktober ausgerollt (Function `tauschen` v1, Schema, Push `c83df1d7`; seit dem 31.10. `tauschen` v3). Offen: die Mitgliedsrechte-Probe fahren — Fälle 87 und 90–92 (Gründe per REST gesperrt; 86, 88 und 89 maßen die Adressen und sind mit T160 entfallen) und seit dem 31. Oktober (93)–(110), die das Tauschen gegen die Testversammlung messen (T157); Function und `wochen_tauschen` liefen bis dahin nur gegen Attrappen |
| **Betrieb** | „Plan senden" an echte Empfänger | nie gemessen, ob Glocken-Zeile und Push ankommen. Seit dem 3. November gilt bis zum 30. November jeder Platz als gesendet und zugesagt (Startstand per `startstand-setzen.mjs`), der Dezember nicht; seither kam keine Zeile ins Versand-Tagebuch (1844 Zeilen, die jüngste vom 3. November, 08:02 Uhr — gemessen am 6. November). Das erste „Plan senden" für den Dezember ist die Gelegenheit |
| **Gerät** | Zurück nach einem Push-Tipp | die Brücke über `CloseWatcher` (`5e0c110`, 4. Oktober) ist im Produktions-Build nachgefahren, auf einem Android-Handy nicht. Auf Geräten geprüft wird nach dem Umbau (Entscheid vom 13. Oktober) |
| **Phase 5** | T25, zwei Fachbegriffe | „Gedächtnismahl-Ansprache" und „Symbole herumreichen" bleiben unübersetzt, bis die App ein Gedächtnismahl-Programm erzeugt |
| **Bewusst offen** | Das Blatt nach einem langsamen Start | Kommen die Daten erst nach dem Vorgriff (4 s), legt das Blatt beim Öffnen eine seither neue Zuteilung nicht vor (nach über einer Stunde ebenso seit `30a5a80d`). Betreiber am 19. Oktober: nur der eigene Hinweis — der Streifen sagt seitdem „Verbindung langsam" statt „Offline", solange die Daten noch kommen können; das Blatt bleibt so |
| **Bewusst offen** | `sprache-fehlt` beim Wochen-Import | zählt weiter als Ende des Kalenders. Strenger gäbe es im Alltag Fehlalarme; betroffen wäre nur eine anderssprachige Versammlung mit Geschichte (Review vom 18. Oktober, `42dff943`) |

Am 6. November aufgenommen und am selben Tag herausgenommen: das **Badge der
Meldungen** (bis dahin nur in `280673db`) und die **Lücken ohne Auftrag** —
siehe oben.

Am 29. Oktober herausgenommen: **der App-Name im Kopf der Schublade** — er
schrumpft jetzt, statt hinauszuragen (T151). Aufgenommen: **T152** und
**T153**, die beiden Entwürfe aus den Ideen des Tages (T146–T153); die
Entscheidung liegt beim Betreiber. Der Stand des Betriebs darüber ist der vom
28. Oktober, nicht neu gemessen.

**Der Stand vom 21. Oktober 2026** (gemessen: 131
Köpfe, offen nur noch T121; keine PR, kein Issue, außer `main` kein Zweig mehr,
auch lokal nicht — der Zweig `claude/reverent-mcnulty-649811` samt Worktree ist
fort; `sw.js` = HEAD (`shell-bccfe06`); die Functions seit dem 19. Oktober,
22:12 Uhr, unverändert: `send-plan` v36, `send-reminders` v62 und
`import-week` v54, die übrigen vier vom 16. Oktober; die Aufräumfunktion mit
`auth.sessions` in der Datenbank; Secrets ohne `INVITE_FROM`, `disable_signup`
noch `false`; die Erinnerungen am 21. Oktober und das Aufräumen am 19. Oktober
erfolgreich, kein Fehlschlag in sieben Tagen). Neu in der Tabelle: das **Konto
ohne Versammlung** — bis dahin nur als Frage am Ende einer Sitzung vom
19. Oktober. **Am 19. Oktober abends umgesetzt** (Betreiber: „wir
setzen so viele punkte wie möglich um"): T128 (`38f27002`), der Rest von T42
(`35538531`), die Fälle (82)–(85) der Mitgliedsrechte-Probe (`7c106850`), T131
(`7e5a09c3`), T130 (`535707c1`), `auth.sessions` nach einem Jahr
(`c5979343`) und „Verbindung langsam" beim Start (`2e5b6d10`) — jedes mit
`/simplify`, `/code-review max`, Mutationsprobe und Push. Davor am 18. Oktober
die Kachel der Absagen, T127, T129, die Auswertung nach der Jahresprobe und das
Review des Tages; am 19. das Ladebild beim Start, der Offline-Start nach über
einer Stunde, das Startbild und der Offline-Start in der ersten Stunde. Am
20. Oktober der **Rest aus T128** (die fünf Umbrüche vom 19. Oktober und was
die Nachmessung fand; siehe T128), nachmittags, was davon noch blieb
(Trolley-Listen, Füße der Blätter, „nie", Spur, Wochenspalte, Hinweise — dazu
sieben Stellen, die erst die Messung am Handy fand), und abends die Daten, die
direkt aus `Intl` kamen (gemessen: 180 Funde am Handy, 142 hinter einem Klick
— jetzt 0), danach die Kennzahlen der Auswertung, die wieder nebeneinander
stehen (`bccfe064`). Beschlossenes ist im Code nichts mehr offen; was aussteht,
braucht den Betreiber, ein Gerät oder eine Entscheidung.

Am 19. Oktober spät herausgenommen: **Phase 7** (T42, der Rest), **T131**
(der Leser folgt am Wochenende dem Vorsitz), **T130** (den Reiter
„Trolleys" sieht, wer mit dem Trolley gehen darf) und **`auth.sessions`
aufräumen** (nach einem Jahr ohne Nutzung, bei T125) — erledigt, siehe dort.
Aus **Langsames Netz beim Start** ist der eigene Hinweis gebaut („Verbindung
langsam · Stand von …", solange die Daten noch kommen können; scheitert das
Laden oder meldet das Gerät kein Netz, wieder „Offline"; bei großer Schrift
rückt „Neu laden" unter den Text). Das erneute Vorlegen des Blatts steht
jetzt unter „Bewusst offen".

Am 20. Oktober abends herausgenommen: **Rest aus T128** — mit den Daten aus
`Intl` ist nichts mehr offen (siehe T128, „Daten direkt aus `Intl` gebunden").

Am 21. Oktober aufgenommen: **Konto ohne Versammlung** — die dritte Frage aus
dem Review des Offline-Starts in der ersten Stunde (19. Oktober). Die beiden
anderen sind entschieden („Verbindung langsam", „Das Blatt nach einem langsamen
Start"); diese stand nur am Ende jener Sitzung. Danach dazugekommen und offen:
**T132** (ein Motion-Beispiel) — damit 132 Köpfe, offen T121 und T132. Die
Zeile „Motion-Clip ‚Plan senden'" der Tabelle ist darin aufgegangen.

Am 21. Oktober nachmittags herausgenommen: **Konto ohne Versammlung** —
erledigt. Findet das Laden keine Mitgliedschaft, meldet die App das Gerät ab,
und die Anmeldung sagt, warum (die Seite „Keine Versammlung" ist fort). Mit der
Mitgliedschaft geht das Konto (Trigger `members_konto_loeschen`, vor dem Push
eingespielt und an der Datenbank gemessen: als Admin über die Richtlinien
gelöscht → Konto weg; Konto zuerst gelöscht → kein Fehler; die eigene
Mitgliedschaft löscht die Richtlinie nicht). „Person löschen" nimmt ihr Konto
mit (Betreiber: „entscheide selber"; in der App, nicht per Fremdschlüssel — das
Zurücksetzen verknüpft die Konten nach dem Löschen der Personen neu), die Frage
davor sagt es; nur das eigene Konto bleibt, ohne Person. Was aus dem Review
blieb, steht oben unter „Bewusst offen". Am selben Tag (Betreiber): **am
Desktop stehen die Hilfsdienste je Tag** unter seinem Programm statt als eine
Tabelle beider Tage unter dem Wochenende. Danach (Betreiber): **neben dem
Gastredner steht seine Versammlung** statt des Worts „Gastredner", im Programm
und auf dem Wochenbogen; ohne eingetragene Versammlung bleibt das Wort. Dabei
behoben: Wählte der Planer am Redner-Platz eine Person oder entfernte er den
Gastredner, blieb dessen Versammlung am Platz stehen („Meine Aufgaben":
„Redner · <Versammlung>"), auch über „Leeren" hinweg. Im
Betrieb am 21. Oktober gezählt: eingetragen ist sie bei 1 von 55 Gastrednern,
kein Platz trug eine verwaiste. Der NWS-Import (`wochenplanung-importieren.mjs`)
liest sie (`a.d`), schreibt sie aber nicht in den Platz (`setSlotObj`).

Am 21. Oktober abends herausgenommen: **T132** — der Motion-Clip „Erste
Schritte für Verkündiger" ist fertig und vom Betreiber abgenommen (siehe
T132). Damit ist von den 132 Köpfen nur noch T121 offen.

Am 22. Oktober (Betreiber, nach dem Clip aus T132): **Im Startbild füllen sich
die Plätze** statt der Welle. Der Saal wird blass, dann füllt er sich Reihe für
Reihe vom Pult nach hinten, in jeder Reihe von der Mitte nach außen — erst nach
einer halben Sekunde, damit ein schneller Start ruhig bleibt. **„Lädt …" steht
nicht mehr im Startbild**, auch ohne Bewegung nicht; Vorleseprogramme hören es
weiter.

Am selben Tag (Betreiber: „bau den Clip in die App ein: als Hochformat-Fassung
fürs Handy, für neue Verkündiger als Karte auf Start und dauerhaft im
Profil"): **Erste Schritte in der App** — dieselben sechs Szenen wie der Clip
aus T132, im Hochformat und in der App gezeichnet statt als Video
(`src/erste-schritte/`). So spricht der Film alle zwölf App-Sprachen, auch von
rechts nach links, folgt Hell und Dunkel und braucht keinen Download; die Musik
des Clips fehlt. Die Karte „Erste Schritte" steht oben auf Start, bis der Film
einmal ganz gesehen oder die Karte weggeklickt ist (je Gerät); im Profil bleibt
er abrufbar. Ohne Bewegung (Einstellung des Geräts) blättert man Schritt für
Schritt. Am Desktop steht er als Fenster in der Mitte, quer liegen die Worte
neben dem Bild. Handbuch für Verkündiger und drei Bilder nachgezogen. Danach
(Betreiber: „das geht etwas zu schnell. bitte langsamer"): **Halte zum Lesen**
— nach den letzten Worten jeder Szene und vor einem Tipp bleibt das Bild
stehen, bemessen nach Untertiteln (20 Zeichen je Sekunde) für die längste der
zwölf Sprachen; die Bewegungen laufen wie im Clip. Knapp 50 statt 30 Sekunden.

Am 24. Oktober aufgenommen und am Abend herausgenommen: **T133–T140**, die
Punkte vom Testen — alle acht umgesetzt (siehe dort), danach `/simplify` und
`/code-review max` über alle acht (zwei Befunde behoben: „Zu klären" listete
das leere Schlussgebet am Wochenende, und ein langsames Nachladen brachte
gelöschte Mitteilungen zurück; zwei Randfälle bewusst gelassen, siehe Commit
`40a36f7a`). Die Function `substitute` ist als v45 ausgerollt (T133, das
Angebot), das Frontend mit `40a36f7a` gepusht.

Am selben Abend aufgenommen und beantwortet: **T141** — ein Konto kommt ganz
ohne E-Mail aus, schon heute (Zettel mit QR-Code und Code; siehe T141).

Am 25. Oktober aufgenommen und umgesetzt: **T142** — „Freie Plätze" bietet nur
noch Hilfsdienste an; Programmpunkte und den Ratgeber teilt der Planer zu. Am
selben Tag **T143** — Wochenbogen, Monat und Anmeldezettel druckten auf Letter
(zu viele Seiten), RTL mit leerer Seite; behoben — und **T144**: „Planung"
zeigt erst nur die Wahl, die Wochen haben eine eigene Seite, und Zurück führt
dorthin, woher man kam. Aufgenommen und am Abend umgesetzt: **T145** — die
Engpässe zeigen nur noch die knappen Bereiche, die Liste „Alle Bereiche" ist
fort.

Am 26. bis 28. Oktober (Betreiber, mit Bild vom Start am Handy: „wenn der name
zu zuteilung zu lang ist, sollte umgebrochen werden"): **Trennen in Text aus
Daten, im Menü und app-weit** — der Titel der großen Aufgabenkarte trennt, nach
dem Strich bleiben überall fünf Buchstaben, und im Menü rückt der Zähler unter
einen Namen, der neben ihm nicht ganz passt. Einzeln bei T128 („Nachtrag 26.
bis 28. Oktober"); bis zum 28. Oktober hatte keiner dieser Commits todo.md
berührt.

Am 19. Oktober in die Tabelle aufgenommen: `sprache-fehlt` und
`auth.sessions` (bis dahin nur in einer Commit-Nachricht, `42dff943`, und bei
T125; `auth.sessions` am selben Abend erledigt) und am Abend aus dem Review des
Offline-Starts in der ersten Stunde das langsame Netz beim Start (heute „Das
Blatt nach einem langsamen Start"). Am Abend wieder herausgenommen: **Rückkehr ins Netz nach dem
Offline-Start** (aus `30a5a80d`, am selben Tag aufgenommen) — die App lädt
seitdem nach, sobald das Gerät wieder Netz meldet (`online`) oder die
Erneuerung des Tokens gelingt, auch in der ersten Stunde. Was bleibt:
Scheitert dieses Nachladen auch nach den Wiederholungen von PostgREST (sieben
Sekunden), steht der letzte Stand bis zum nächsten Anstoß oder „Neu laden".

Am 18. Oktober nach der Messung vom Morgen dazugekommen und am selben Tag
geschlossen: **T127** (Gruppen aus der Reinigung nehmen; Spalte ausgerollt,
dann gepusht) — damit 127 Köpfe, offen weiter nur T121. Danach dazugekommen
und offen: **T128** (Umbruch mitten im Wort) — damit 128 Köpfe, offen T121 und
T128. Danach dazugekommen und am selben Tag geschlossen: **T129** (der feste
Leiter des Wachtturm-Studiums steht von selbst in der Woche) — damit 129 Köpfe,
offen weiter T121 und T128. Am Abend dazugekommen und offen: **T130** (den
Reiter „Trolleys" sieht nur, wer das Trolley-Recht hat) — damit 130 Köpfe,
offen T121, T128 und T130. Danach dazugekommen und offen: **T131** (am
Wochenende liest der Vorsitzende den Wachtturm) — damit 131 Köpfe, offen T121,
T128, T130 und T131.

Am 18. Oktober aus der Tabelle genommen: **Kachel und Liste der Absagen zählen
verschieden** — entschieden, die Kachel zählt jetzt wie die Liste nur die
Absagen mit Bereich (unter T126). Nr. 15 der `/simplify`-Liste geht mit dem Rest
von T42 (`typecheck:index`).

Am 13. Oktober aus der Tabelle genommen: T106 (geht in T121 Phase 8 auf), T114
(entschieden), T122 (ausgerollt) und **„Zusagen an die Person binden statt an
den Platz"** — vom Betreiber am 15. September vertagt, am 13. Oktober
gestrichen: Eine Zusage bleibt an Konto und Platz, und die App räumt sie ab,
sobald die Person am Platz wechselt (`changedSlotKeys`).

D7 (zwei Planer gleichzeitig), D4 (echte Geräte) und D5 (fachliche Abnahme)
stehen unter „Was bewusst offen bleibt". Darunter folgen die älteren Stände,
wie sie damals notiert wurden.

> ✅ **Beim Betreiber erledigt (29. August 2026)** — T99 ist damit vollständig
> in Betrieb:
>
> 1. **`migration-024` ist
>    eingespielt** → `assignment_log` steht, die Wiederholungssperre greift.
> 2. **`send-plan` ist deployt** → der Knopf „Plan senden" hat seine
>    Gegenstelle.
> 3. **`send-reminders` ist neu deployt** → die Erinnerung trägt jetzt den
>    `task_key` (Bestätigen direkt in der Glocke), die Sammelmeldung „nicht
>    erreichbar" geht auch als Glocken-Zeile hinaus, und der Rückfall für
>    `repeat` steht auf `false` wie im Client.
>
> ✅ **Zweiter Deploy erledigt (30. August 2026)** — nach T100/T101 gingen
> **alle fünf** Functions neu hinaus, nicht nur `send-plan`: Seit die Hülle in
> `_shared/rest.ts` liegt, binden sie alle dieselbe Datei ein. Damit ist auch
> der Entzug über die Person-Id scharf und das Tagebuch verträgt Dubletten.
>
> **Was jetzt noch aussteht, ist keine Technik, sondern der Betrieb:** eine
> Woche freigeben und nachsehen, ob die Nachricht wirklich ankommt.

> **Der Deploy ist erledigt** (7. August 2026): `substitute` und
> `send-reminders` laufen in der Fassung des Repos. Alles, was bis dahin nur
> geschrieben, aber nicht in Betrieb war — T9/T10/T24, T8/T12/T14 und die
> Treffpunkt-Erinnerungen aus T31 —, ist damit scharf.

| | Aufgabe | Warum offen |
| --- | --- | --- |
| **Phase 7** | T42 (Testdateien) | Der Produktionscode ist vollständig sauber. Die restlichen Meldungen stehen in Testdateien — dort ist ein `undefined` ein roter Test, kein Absturz beim Planer. Die Sperrklinke hält den Stand und lässt ihn nur fallen: 727 in 34 Dateien am 27.8., 661 in 32 nach T104, 636 in 32 am 10.10. |
| **Phase 6** | — | **T63** ist am 17. August geklärt und gebaut: eine allgemeine Terminart für die Woche, dazu der Treffpunkt-Leiter als Freitext. Die abweichenden Treffpunkt-Zeiten der Dienstwoche konnte die App schon. |
| **15. August** | ~~T72~~ | ✅ **erledigt am 23. August** — die Verwaltungs-Hälfte steht in der Zeitleiste des Personen-Details, die Planungs-Hälfte ist bewusst nicht gebaut (siehe T72). T67–T71 und T73–T81 sind erledigt. |
| **19. August** | — | **T78** ist gemessen und bestanden: zweite Versammlung als Testbestand angelegt, Trennung in beide Richtungen und über alle 14 Tabellen mit RLS geprüft — mit dem anon-Key, nicht mit der Service-Role. Darauf **T89**: S2 und S3 gemessen, beide bestätigt. Nebenbei entstand der Wächter `no-undef` im Lint. |
| **16. August** | — | T67, T68, T70, T71 und T82–T87 sind am selben Tag erledigt; migration-020 ist eingespielt, `substitute` und `send-reminders` sind deployt. **T88** kam beim Push desselben Tages dazu und ist am 17. August gehoben und belegt. |
| **17. August** | — | **T79** ist mit der Entscheidung des Betreibers geschlossen: Ein neu angelegter Hilfsdienst startet weiter mit „niemand freigegeben". Zu ändern war daran nichts. Ebenso der **Rest von T33**: die Wortlaute für „Schlusslied" sind an einer echten Parallelquelle gemessen — 26 Sprachen geben ihn her, 8 nicht, Französisch gar nicht. `SONG_WORD` bleibt. |

> ✅ **Beim Betreiber erledigt (15. August 2026)** — der Stand des Repos ist
> vollständig in Betrieb:
>
> 1. **`import-week`, `substitute` und `send-reminders` sind neu deployt**
>    (15:44 Uhr). Nachgesehen mit `functions list`: `updated_at` aller drei liegt
>    hinter `92b4a9e` (14:28 Uhr), dem letzten Commit, der `supabase/functions/`
>    anfasst. Damit ist scharf, was seit dem 8. August dort auflief: der
>    **Ratgeber der Zusätzlichen Klasse** in den Erinnerungen, die **Ausfälle in
>    der Ersatzsuche** (`a915a0c`), die an ihre Person gebundenen
>    **Treffpunkt-Leitungen** (`92b4a9e`) und die fünf Befunde aus `fb29d3f`.
> 2. **`migration-019` ist
>    eingespielt** → `persons.role` lässt „keine" zu. Damit nehmen das
>    Rücksetz- und das Wochenplanungs-Skript auch Personen ohne
>    Verkündiger-Status an; vorher hätte die Datenbank sie abgewiesen.
>
> **Dabei aufgefallen — eine Lücke im Eintrag vom 13. August.** Dort steht,
> `send-reminders` und `substitute` liefen „schon aus der Runde davor", also in
> der Fassung vom 8. August. Die las `weeks?select=position,data` — und
> migration-018 hat `position` am selben 13. August gelöscht. Der Hinweis stand
> im Kopf der Migration („müssen vor dieser Migration ebenfalls neu deployt
> sein"); die eingehaltene Reihenfolge galt aber nur dem Seiten-Deploy. In
> `send-reminders` hängt die Wochen-Abfrage ohne `catch` im `Promise.all` (nur
> `fs_weeks` fängt ab) — der Lauf bricht also als Ganzes ab. **Daraus folgt:**
> die Cron-Läufe vom 14. und 15. August (08:00 UTC) sind ausgefallen, und
> „Einspringen" war zwei Tage lang tot. Das ist geschlossen, nicht gemessen —
> belegt sind Code und Zeitstempel, die Function-Logs sind ungelesen.
> Nachzuholen ist nichts: der Lauf am 16. August greift wieder; verloren sind
> nur die Erinnerungen, deren Tag genau in die Lücke fiel.
>
> **Regel für den nächsten Deploy:** Ein Eintrag „X ist deployt, Y lief schon"
> muss belegen, dass Y seither unberührt ist. `git log <letzter Deploy>..HEAD --
> supabase/functions` beantwortet das in einer Zeile — und `functions list`
> zeigt hinterher, ob der Stand wirklich hochgekommen ist.

> ✅ **Beim Betreiber erledigt (13. August 2026)** — T64, T65 und T66 sind
> vollständig scharf:
>
> 1. **`migration-018` ist
>    eingespielt** → `position` ist aus `weeks` und `fs_weeks` gelöscht, die
>    verbliebenen Positions-`task_key` sind auf die Kennung gehoben. Damit gibt
>    es die Ordnungszahl als Identität nirgends mehr (T66).
> 2. **`import-week` ist neu deployt** → die Woche des Gedächtnismahls wird
>    erkannt und angelegt (T65). `send-reminders` und `substitute` liefen schon
>    aus der Runde davor.
>
> Reihenfolge eingehalten: erst der Seiten-Deploy (T66 Stufe 3), dann die
> Migration. Andersherum hätte der noch laufende Client `select position, data`
> geholt und gar nichts mehr bekommen.

> ✅ **Beim Betreiber erledigt (8. August 2026)** — damit ist alles aus dieser
> Runde scharf:
>
> 1. **`migration-016` ist
>    eingespielt** → `weeks.updated_at` samt Trigger steht, der Schutz gegen
>    Schreibkonflikte greift (T39).
> 2. **`send-reminders` und `substitute` sind neu deployt** → geteilte Regeln
>    (T40), Verlegung und Ausfall (T30), Schlüssel über die stabile Kennung
>    (T37).
>
> **Dabei nachgewiesen, was vorher offen war:** die Supabase-CLI bündelt
> `_shared/` mit. `send-reminders` antwortet ohne Secret mit einem schlichten
> `Unauthorized` (401) — das kommt aus dem Handler, der erst nach dem Laden des
> Moduls samt Import läuft. Die Plattform meldet dagegen JSON
> (`UNAUTHORIZED_NO_AUTH_HEADER`, so bei `substitute`). Am Antwortformat lässt
> sich also unterscheiden, ob eine Function überhaupt hochgekommen ist —
> nützlich bei jedem künftigen Deploy.
>
> **Und im Betrieb nachgestellt:** Speichern läuft durch. Das belegt zweierlei
> auf einmal — den geschützten Schreibweg aus T39 gegen die echte Datenbank,
> und dass der Ladepfad samt der T37-Migration (`migrateItemIds`) durchgelaufen
> ist; wäre sie gescheitert, hätte es gar nicht erst bis zum Speichern gereicht.
>
> Die **Farbschema-Namen** („Jasmin", „Matcha") bleiben in nicht-lateinischen
> Oberflächen lateinisch stehen — Eigennamen, wie Markennamen auch. Der Punkt
> aus T60 ist damit entschieden und geschlossen.

### Was zurückgewiesen wurde

| Befund | Ergebnis |
| --- | --- |
| **T1** (`MON` → `MONA`) | Absturz bestätigt, **Fix anders**: der Tausch hätte ihn nur auf die Langform verschoben → `datumsRegel(...)` schlägt in beiden Tabellen nach |
| **T11** (`config.toml`) | ⛔ kein Code-Mangel, nur die laufende Instanz war älter — am 7.8.2026 neu deployt |
| **T28** (`REF` für id/tl/vi/sw) | ⛔ kein Mangel, alle vier sind vollständig |
| **T50** (`--primary`/`--clear`) | ⛔ die Tokens gibt es nicht — es sind benutzte Klassennamen |
| **T51** (vier z-index-Ebenen) | umgesetzt mit **sieben**; vier hätten die Reihenfolge geändert |
| **T15** (Endzeit) | umgesetzt als feste 105 min statt Summe der Programmminuten — das Arbeitsheft führt Lieder und Gebete nicht auf |
| **T25** (Fragmente) | teilweise; zwei Gedächtnismahl-Fachbegriffe bleiben unübersetzt, als geschlossene Liste im Test festgehalten — die App erzeugt sie nicht. Die früher hier genannten 22 Titel waren erfundene Demo-Titel (13.8.2026) |
| **T33** (Beschriftung „Schlusslied") | ⛔ gemessen, kein Wort: das Kongressprogramm nennt Lied und Gebet zusammen — in 8 Sprachen ergäbe ein Schnitt bloß „Lied", auf Französisch steht gar kein Schlusswort. `SONG_WORD` unter der gemessenen Überschrift `ABSCHLUSS` bleibt |
