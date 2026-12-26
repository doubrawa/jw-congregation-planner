# Versammlung.app

Web-App (Deutsch, Mobile-first + Desktop) zur Organisation der Zusammenkünfte
einer Versammlung: Wochenprogramme anzeigen, Aufgaben/Rollen zuteilen (mit
Qualifikations-, Abwesenheits- und Auslastungsprüfung inkl. Auto-Zuteilung),
Personenverwaltung, persönlicher Bereich (eigene Aufgaben/Abwesenheiten),
Mitteilungen und Einstellungen.

> **© 2026 Jürgen Doubrawa — alle Rechte vorbehalten, keine Lizenz zur Nachnutzung.**
> Dieses Repository ist öffentlich einsehbar, der Quellcode aber **nicht** unter
> einer Open-Source-Lizenz freigegeben: Kopieren, Weiterverwenden, Verändern oder
> Betreiben durch Dritte ist nicht gestattet. Erlaubt ist nur, was die
> Nutzungsbedingungen von GitHub für öffentliche Repositories vorsehen — ansehen
> und auf GitHub forken. „Öffentlich sichtbar" bedeutet nicht „frei nutzbar".
> Texte von jw.org und andere fremde Bestandteile gehören ihren Inhabern.
> Einzelheiten: [LICENSE](LICENSE).

> **Status: Alle Screens + v3-Funktionen gebaut.** Shell, Login, Programm,
> Planen (Zuteilungs-Sheet, Auto-Zuteilung, LAC-Bearbeitung), Aufgaben,
> Personen und Einstellungen sind gemäß [Design-Handoff](docs/design-handoff/README.md)
> umgesetzt. Dazu die **v3-Funktionen**: Kreisaufseher- und Gedächtnismahl-Woche,
> Bestätigungs-Flow (Zuteilungen bestätigen/verhindern), S-89-Formular,
> konfigurierbare Erinnerungen und **Mehrsprachigkeit** (Oberfläche in
> 12 Sprachen, separate Versammlungssprache für die Programm-Inhalte). Mit
> konfiguriertem **Supabase** (echtes Login + Postgres mit RLS) werden alle
> Versammlungsdaten geladen und zurückgeschrieben — inkl. abgeleiteter
> „Meine Aufgaben" und persistenter Bestätigungen. Erfundene Daten enthält die
> App nicht; die zeigt allein die Entwicklerseite im Dev-Server (siehe
> „Entwicklerseite").

## Stack

- **[Vite](https://vite.dev/)** (Build/Dev-Server) + **React 19** + **TypeScript**
- Styling mit **reinem CSS + CSS-Variablen** (Design-Tokens) — keine UI-Bibliothek,
  da das Design bespoke ist (siehe `src/styles/tokens.css`)
- Schriften: **Manrope**, für Rechts-nach-links **Vazirmatn** — im Bündel über
  `@fontsource` (OFL), siehe `src/styles/fonts.css`
- Linting: **oxlint** (`npm run lint`)

## Loslegen

```bash
npm install     # einmalig (bereits ausgeführt)
npm run dev      # Dev-Server (http://localhost:5173)
npm run build    # Production-Build nach dist/
npm run preview  # Build lokal ansehen (mit --base, sonst 404 auf alle Assets)
npm run lint     # oxlint
npm run icons    # App-Icons aus public/logo.svg neu erzeugen
```

## Offline-Verhalten (PWA)

Zwei Schichten, damit die installierte App im Saal ohne Netz benutzbar bleibt:

**1. App-Shell** — [`public/sw.js`](public/sw.js) cacht HTML, JS/CSS und Icons:

| Anfrage | Strategie |
| --- | --- |
| Seitenaufruf (`navigate`) | Netz zuerst, sonst gecachte `index.html` |
| `/assets/*` (Inhalts-Hash im Namen) | Cache zuerst (unveränderlich) |
| übrige eigene Dateien | Netz zuerst, Cache als Rückfall |
| Google Fonts | Cache zuerst |
| **Supabase** | **nicht abgefangen** — keine Datenantworten im Cache |

Im Dev-Server ist das Caching aus (Registrierung mit `?dev=1`), sonst würde es
Vites HMR abfangen; Push funktioniert trotzdem. `npm run preview` cacht wie
Produktion — nur damit ist Offline lokal testbar.

**2. Datenstand** — [`src/lib/snapshot.ts`](src/lib/snapshot.ts) legt nach jedem
erfolgreichen Laden die `HydratePayload` im localStorage ab (an die Benutzer-Id
gebunden, beim Abmelden und bei verlorener Mitgliedschaft gelöscht). Scheitert
das Laden, spielt [`hydrate.ts`](src/app/hydrate.ts) sie über dieselbe
`hydrate`-Aktion zurück und setzt `staleAt`.

Zwei Grenzen dabei, weil die Aufnahme im Klartext liegt und **die Sitzung
überlebt** — nach Ablauf des Tokens ist sie auf einem geteilten Gerät weiterhin
lesbar:

- **Sie verfällt nach 14 Tagen** und wird beim Lesen nicht nur verworfen,
  sondern gelöscht. Wer so lange ohne Netz war, dem nützt der alte Stand nicht.
- **Der Abwesenheitsgrund bleibt draußen** — der einzige Freitext, der
  Gesundheitsangaben tragen kann, und der einzige, den offline niemand braucht.
  Eine Telefonnummer führt die App seit dem 25.10.2026 nicht mehr, eine
  E-Mail-Adresse seit dem 31.10.2026.

Solange `staleAt` gesetzt ist, ist die App **nur lesend**:

- [`readonly.ts`](src/app/readonly.ts) führt eine Positivliste der reinen
  Ansichts-Aktionen; alles andere weist der Provider ab und zeigt einen Hinweis.
  Neue Aktionen gelten damit automatisch als Schreibzugriff (fail-safe).
- [`persist.ts`](src/app/persist.ts) bricht zusätzlich ab (zweite Absicherung).
- Ein Banner nennt den Zeitpunkt des Stands und bietet „Neu laden".

Bewusst **kein** Offline-Schreiben mit späterem Abgleich: zwei Planer, die offline
unabhängig planen, würden sich beim Verbinden gegenseitig überschreiben.

### Online: Stand je Woche statt „der Letzte gewinnt"

Dasselbe Risiko bestand online unverändert — dort schrieb `saveWeek` die
komplette Woche als Upsert, ohne Sperre und ohne Versionskennzeichen. Zwei
gleichzeitig planende Koordinatoren überschrieben sich vollständig und lautlos.

Jede Zeile in `weeks` trägt jetzt einen Stand (`updated_at`, gesetzt von einem
Trigger — nicht vom Client, sonst schriebe man sich daran vorbei):

1. Beim Laden merkt sich der Client den Stand je Woche.
2. Beim Speichern nennt er ihn als Bedingung. Trifft er noch zu, wird
   geschrieben und der neue Stand übernommen.
3. Trifft er nicht mehr zu, wurde **nichts** überschrieben. Der Client lädt
   still neu und sagt es dem Nutzer.

Schreibvorgänge derselben Woche laufen hintereinander, sonst kämpfte man gegen
sich selbst. Die Edge Function, die Wochen schreibt (`substitute`), folgt
derselben Regel (`supabase/functions/_shared/woche-schreiben.ts`).

Bis zum 5.10.2026 wurde vor Schritt 3 nachgesehen und, stand dort noch der
eigene Stand, **ohne** Bedingung geschrieben — gegen einen falschen
Konfliktalarm, für den es keinen bekannten Auslöser gab. Genau dieser Schritt
öffnete das Fenster, in dem eine fremde Änderung lautlos verloren ging.

Zum Nachstellen ohne Netzabbruch: `/demo.html#stale=<Stunden>` auf der
Entwicklerseite (siehe [docs/user-guide/README.md](docs/user-guide/README.md)).

## Logo & App-Icons

Quelle der App-Icons ist **[`public/logo.svg`](public/logo.svg)** (Vektor, `viewBox`
eng um das Motiv). Daneben steht **[`public/logo-klein.svg`](public/logo-klein.svg)**
für kleine Größen. Die PNGs werden aus `logo.svg` erzeugt — nie von Hand
bearbeiten:

```bash
npm run icons    # scripts/make-icons.mjs, rendert mit Chrome (headless)
```

| Datei | Größe | Zweck |
| --- | --- | --- |
| `logo.svg` | Vektor | Quelle der PNGs |
| `logo-klein.svg` | Vektor | SVG-Favicon, Quelle des Badges |
| `icon-192.png` | 192² | Manifest `any`, PNG-Favicon-Fallback, Push-Notification |
| `icon-512.png` | 512² | Manifest `any` |
| `icon-512-maskable.png` | 512² | Manifest `maskable` (Motiv in der Safe-Zone) |
| `apple-touch-icon.png` | 180² | iOS-Home-Bildschirm (kein SVG, keine Transparenz) |
| `badge-96.png` | 96² | Badge der Push-Meldung (Android-Statusleiste): nur Plätze und Pult aus `logo-klein.svg`, weiß auf durchsichtig — Android nimmt davon nur den Alphakanal |

Das Zeichen: drei Sitzreihen mit 4, 6 und 8 Plätzen um ein Rednerpult, von oben
gesehen, auf einer Kachel — flach. Die Farben sind die der dunklen Darstellung:
die Kachel wie die Karte, die Plätze in der Textfarbe, das Pult im Akzent
(`tests/logo-farben.test.ts` hält sie mit `tokens.css` gleich). In der App
zeichnet `bausteine/Logo.tsx` dieselbe Form ohne Kachel.
Klein verschwammen die 18 Plätze zu Streifen; dort steht deshalb die kleine
Fassung mit 3, 5 und 7 Plätzen und kräftigeren Punkten auf denselben Bögen
(Radien 112/176/240 um das Pult, 64 Einheiten Bogenabstand). Die Polsterung je Ziel steht als `share`
in `scripts/make-icons.mjs`. Das maskable-Icon ist randfüllend in der
Kachelfarbe, wie `background_color` im Manifest: Android zeigt es groß auf dem
Startbildschirm der installierten App, und auf derselben Farbe geht es dort
auf. Das iOS-Icon bekommt die Kachelfarbe als Fläche, die das Skript aus
`logo.svg` liest (iOS rundet selbst).
Gerendert wird mit Chrome, demselben Renderer wie in der App.

**Die Symbole im Manifest tragen eine Kennung ihres Inhalts**
(`icon-192.png?v=…`). Chrome lädt ein Symbol auf einem Gerät, auf dem die App
installiert ist, nur neu, wenn sich seine Adresse im Manifest ändert; unter
altem Namen bliebe ein neues Logo dort unsichtbar. `npm run icons` führt die
Kennungen nach, `scripts/symbol-kennung.test.ts` hält sie mit den Dateien
zusammen. Am iPhone wechselt das Symbol nur, wenn man die App neu zum
Home-Bildschirm hinzufügt.

**In den SVG-Dateien darf kein Kommentar zwei Bindestriche hintereinander
enthalten**, etwa den Namen eines CSS-Tokens: Als Bild liest der Browser sie
als XML und zeichnet sie dann nicht (`tests/logo-als-bild.test.ts`).

## Projektstruktur

```
src/
  app/              Shell (Sidebar/Bottom-Nav, Mitteilungen, Toast) + Context/Reducer
  components/       Geteilte UI-Muster (Wochen-Navigation, Tabs, Bereichs-Panels)
  data/
    types.ts        Datenmodell aus dem Handoff (Week, Person, Service, …)
    constants.ts    Labels (Rollen, Aufgabenbereiche) + Bereichsfarben-Zuordnung
    helpers.ts      Anzeigename, Initialen, Qualifikations- und Auslastungsprüfung
    planung/        Zuteilungslogik (zuteilen/entfernen, Auto-Zuteilung, offene Slots), je Fachbereich ein Modul
  i18n/
    ui.ts           UI-Wörterbücher (12 Sprachen) + Schlüssel-Maps
    translate.ts    Programm-Inhalts-Übersetzer (makeTr): S-38-Begriffe, Daten, Referenzen
    langs.ts        jw.org-Sprachliste (Versammlungssprache) + App-Sprachen
    useT.ts         Hook: t (UI), tu (App-Sprache), tp (Versammlungssprache)
  lib/
    supabase.ts     Supabase-Client (auf der Entwicklerseite keiner)
    daten/          Daten-Zugriff: Versammlungsdaten laden, Änderungen zurückschreiben, je Fachbereich ein Modul
  anwesenheit/      Anwesende eintragen, Verlauf und Bogen für den Bericht
  aufgaben/         Meine Aufgaben, Freie Plätze, Blatt beim Öffnen, Übernehmen
  auswertung/       Auswertung der Zuteilungen (T126; gerechnet in data/auswertung.ts)
  bausteine/        Bausteine des Designs (Saal, Spur, Punkt, Wahl, Logo …)
  dashboard/        Start mit der Planungs-Karte
  druck/            Druckbögen auf A4: Programm, Treffpunkte, Trolleys, Pläne, S-89
  einstellungen/    Einstellungen (Versammlung, Zusammenkünfte, Hilfsdienste, Gruppen, Trolleys, Erinnerungen)
  erste-schritte/   Film „Erste Schritte" (der Clip ist Code)
  login/            Anmelden per Link oder Code, Zettel scannen
  mitteilungen/     Glocke und Mitteilungen
  personen/         Personenliste + Detail (Stammdaten, Rolle, Aufgabenbereiche, Konto)
  profil/           Profil: Darstellung, Anmeldung, Handbuch, Ansicht zum Testen
  programm/         Zusammenkünfte und Predigtdienst ansehen, Drucken
  planen/           Planen (Zusammenkünfte, Treffpunkte, Gruppenbesuche, Weitere Pläne), Zuteilen, Holen, Plan senden
  tauschen/         Einen Hilfsdienst tauschen
  trolleys/         Trolley-Kalender und Eintragen
  styles/
    tokens.css      Alle Design-Tokens, hell + dunkel ([data-theme])
  App.tsx           Einstieg: AppProvider + AppShell
  index.css         Reset/Basis + Import der Tokens
  main.tsx          React-Einstieg
scripts/
  chrome.mjs        Chrome finden und per DevTools-Protokoll steuern (Messung, Icons)
  laufzeit-*.mjs    Laufzeit-Messung der Entwicklerseite (npm run laufzeit)
  make-icons.mjs    Erzeugt die App-Icons aus public/logo.svg (npm run icons)
  testdaten-grenze.mjs  Entwicklerseite /demo.html + Bündelwache gegen Testdaten
tests/
  testdaten/        Erfundene Daten für Tests und Entwicklerseite — nie für die App
docs/
  design-handoff/   Maßgebliche Design-Referenz (README, HTML-Prototypen, Screenshots)
  user-guide/       Benutzerhandbücher (Planer/Verkündiger) + Auto-Screenshots
supabase/
  schema.sql        DB-Schema als Gesamtstand (Tabellen + RLS + Funktionen)
  migrations/       Dasselbe als Folge von Änderungen — so erreicht es die Produktion
  functions/        Edge Functions (Deno); config.toml hält verify_jwt je Function
.github/workflows/
  deploy.yml        Bauen und prüfen, ausrollen, dann auf GitHub Pages veröffentlichen
  ausrollen.yml     Migrationen und Edge Functions in die Produktion, danach Prüfung
  laufzeit.yml      Laufzeit-Messung (Kernsatz) nach jedem Push, der die App berührt
```

## Entwicklerseite

`npm run dev`, dann **`http://localhost:5173/demo.html`**: die App mit den
erfundenen Daten aus `tests/testdaten/` (Versammlung „Musterstadt", rund hundert
Personen, vier Wochen) — ohne Login und ohne Datenbank, auch wenn `.env.local`
eine nennt. Der Hash springt einen Zustand direkt an
(`#s=planen&tab=fs&pl=0&me=p1`, alle Schalter in
`tests/testdaten/demo-start.ts`); daraus entstehen die Handbuch-Bilder.

Die Seite läuft dieselben Wege wie der Betrieb — einen Demo-Modus mit
eigenem Verhalten gibt es seit dem 2.10.2026 nicht mehr: „Meine Aufgaben"
werden aus den Wochen abgeleitet (für die Person aus `me=`), Konto-Funktionen
fehlen mangels Anmeldung. Damit das nicht vom Kalender abhängt, steht ihre Uhr
auf Montag, 7. September 2026, 9 Uhr (`tests/testdaten/uhr.ts`) — der ersten
Testwoche. Die Auswertung (T126) zeigt nur Vergangenes; für sie stellt
`uhr=2026-10-12` im Hash einen späteren Tag.

Die Seite gibt es nur im Dev-Server (`scripts/testdaten-grenze.mjs`), gebaut
wird allein `index.html`. **Die App selbst kennt keine Testdaten:** Eine neue
Versammlung ist leer und wird von Hand oder per NWS-Import gefüllt. Damit das so
bleibt, bricht jeder Build ab, in dem ein Modul aus `tests/testdaten/` steckt
oder eines ihrer Kennzeichen im Ergebnis steht — Platzhalter wie
„Demoaufgabe" in den erfundenen Wochen.
Bis zum 2.10.2026 lag die erfundene Personenliste trotz `import.meta.env.DEV`
im ausgelieferten Bündel.

## Laufzeit-Messung

`npm run laufzeit` lädt jeden Zustand der Entwicklerseite in Chrome ohne
Fenster — jeden Bildschirm, Reiter und Bereich, in allen drei Rollen — und
misst, was die Unit-Tests nicht sehen: Ragt etwas über den Fensterrand, rollt
ein Bereich waagerecht, meldet die Konsole einen Fehler, springt eine
Fehlergrenze an, steht `undefined` oder ein Platzhalter wie `{name}` auf dem
Bildschirm? Den Dev-Server startet das Skript selbst.

Dazu die **Sprache der Inhalte** (T173): Programmtexte stehen in der Sprache
der Versammlung, die Oberfläche in der des Lesers, und ein Vorleseprogramm
spricht jeden Text nach seinem `lang` (WCAG 3.1.2). Jeder Buchstabe außerhalb
der lateinischen Schrift muss deshalb in einem Element stehen, dessen `lang`
dieselbe Schrift hat. Lateinisch prüft die Messung nicht — Namen und Orte
stehen darin, ohne eine Sprache zu haben. Damit sie beide Richtungen sieht,
läuft der arabische Kernsatz mit einer russischen Versammlung (`c=ru`).

Gemessen werden auch die **Blätter**, die sonst erst ein Tipp öffnet (T173):
über den Hash der Entwicklerseite (`blatt=aufgabe|absage|tausch|s89|zuteilen|sprache`)
oder per Klick, wo das Blatt seinen Zustand im Baustein hält (Programm,
Programmpunkt, Woche einrichten, Automatisch, Plan senden, Drucken —
`BLATT_ZUSTAENDE` in `scripts/laufzeit-auftraege.mjs`). Steht das Blatt danach
nicht da, ist der Lauf nicht bereit — sonst mäße er still den Bildschirm
darunter.

| Satz | Was | Dauer mit axe (lokal) |
| --- | --- | --- |
| `kern` (Vorgabe) | jeder Zustand und jedes Blatt bei 320 px mit Stufe 1,45 dunkel, bei 1440 px und auf Arabisch mit russischer Versammlung | rund 1½ min |
| `voll` (`npm run laufzeit -- --satz voll`) | dazu alle Breiten von 320 bis 1440 px, Stufe 1,45 auch bei 768 und 1440 px, Arabisch mit deutscher, Deutsch mit arabischer Versammlung, die übrigen zehn Sprachen | rund 6 min |

`--axe` prüft jeden Lauf zusätzlich mit [axe](https://github.com/dequelabs/axe-core)
(aus `node_modules`) nach WCAG 2.2 A und AA samt axes „best practice":
Kontrast, Namen von Knöpfen und Feldern, Rollen, Überschriften,
Trefferflächen. axe sieht die Seite dafür in voller Höhe — am Rand eines kurzen
Fensters läge die untere Leiste über dem, was beim Rollen frei wird. Was
bewusst bleibt, steht mit Begründung als Ausnahme je Regel und Stelle in
`AXE_AUSNAHMEN` (`scripts/laufzeit-befunde.mjs`); eine Regel ganz abzuschalten
ist nicht vorgesehen.

Weitere Schalter: `--nur <Regex>` (etwa `--nur "s=personen"`), `--url
http://localhost:5173` (einen laufenden Dev-Server nutzen), `--parallel <n>`,
`--trennung` (mit den Trennwörterbüchern des installierten Chrome — ohne sie
misst die Messung den schwersten Fall, wie die CI), `--json <datei>`. Chrome
findet das Skript selbst, sonst die Umgebungsvariable `CHROME` setzen.

Vor jedem Satz läuft eine **Gegenprobe**: Sie stört eine Seite auf jede
gemessene Art — mit `--axe` auch mit einem Knopf ohne Namen und blassem Text.
Übersieht die Messung eine davon, endet sie mit Exitcode 2 — eine Messung, die
still kaputtgeht, sähe sonst aus wie eine App ohne Befund. Mit Befund ist der
Exitcode 1, ohne 0.

In GitHub Actions läuft der Kernsatz mit axe nach jedem Push, der die App
berührt (`.github/workflows/laufzeit.yml`) — neben dem Deploy, nicht davor. Den
vollen Satz startet man dort unter „Run workflow".

Nicht gemessen wird, was über den Rand einer Karte ragt, aber im Fenster
bleibt, was nur mit anderen Daten erscheint (die Liste in „Plan senden" ab
höchstens acht offenen Meldungen — dafür eine Probe in
`PlanSendenBlatt.test.tsx`) und die Bedienung mit der Tastatur.


## Design-Referenz

Maßgeblich ist der HTML-Prototyp
[`docs/design-handoff/design/Prototyp 2a v3.dc.html`](docs/design-handoff/design/).
Er ist **kein Produktionscode**, sondern eine High-Fidelity-Referenz für Aussehen
und Verhalten — pixelgenau nachbauen. Farben, Typografie, Abstände, Radien und
Interaktionen sind final gemeint. Alle exakten Werte stehen zusätzlich in
[`docs/design-handoff/README.md`](docs/design-handoff/README.md) (inkl. Token-Tabelle
und State-/Datenmodell).

Zum Anschauen: `.dc.html`-Datei mit dem `support.js` im selben Ordner im Browser
öffnen. `support.js` **nicht** portieren — es ist nur Laufzeit für die Prototypen.

## Theming

Hell/Dunkel über `data-theme` auf `<html>`. Ein Inline-Script in `index.html`
setzt das Attribut vor dem ersten Paint (gespeicherte Wahl in `localStorage`,
sonst Systempräferenz) — kein Flackern. In der App via
`document.documentElement.dataset.theme = 'light' | 'dark'` umschalten.

## Hosting & Kosten

Ziel: **möglichst kostengünstig.** Die Empfehlung ist zweistufig.

### Jetzt: statisches Frontend, kostenlos

Das Frontend ist eine reine Client-App und lässt sich **kostenlos** statisch
hosten. `deploy.yml` ist bereits für **GitHub Pages** eingerichtet — nach dem
ersten Push nur noch **Settings → Pages → Source: „GitHub Actions"** wählen.
Solange die App mit lokalem State / `localStorage` läuft, reicht das komplett.

- Die App läuft unter der eigenen Domain **`https://versammlung.app/`** (bei
  IONOS registriert, DNS zeigt auf GitHub Pages). Deshalb steht `base` in
  `vite.config.ts` auf `/`, und `public/CNAME` trägt die Domain in jeden Build.
  In **Settings → Pages → Custom domain** muss `versammlung.app` eingetragen
  und **Enforce HTTPS** gesetzt sein; `.app` ist HSTS-vorgeladen und
  funktioniert ausschließlich über HTTPS.
- DNS-Einträge bei IONOS für den nackten Namen: vier `A`-Records auf
  `185.199.108.153`–`185.199.111.153`, vier `AAAA`-Records auf
  `2606:50c0:8000::153`–`2606:50c0:8003::153`, dazu `CNAME www` →
  `doubrawa.github.io`. Der alte Pfad
  `https://doubrawa.github.io/jw-congregation-planner/` leitet auf die Domain
  weiter.
- **SPA-Hinweis:** Sobald clientseitiges Routing dazukommt, braucht GitHub Pages
  einen 404-Fallback (`public/404.html`), sonst geben tiefe URLs beim Reload 404.
- Alternative statische Hosts (auch kostenlos, mit angenehmeren SPA-Defaults):
  **Cloudflare Pages** oder **Netlify**.

### Später: Backend (sobald echte Daten geteilt werden müssen)

GitHub Pages kann **kein** Backend (nur statische Dateien). Für echtes Login,
gemeinsame Daten mehrerer Nutzer, Persistenz und Mitteilungs-Versand ist ein
Backend nötig. Kostengünstigste Optionen ohne eigenen Server:

- **Supabase (Empfehlung):** kostenlose Stufe bietet **Auth** (die App meldet
  ohne Kennwort an, mit einem Link — siehe unten), **Postgres**-DB und
  **Row-Level-Security**.
  RLS passt ideal zu „versammlungsintern geschützt" + Rollenmodell +
  Mandantenfähigkeit (mehrere Versammlungen). Frontend bleibt statisch (GitHub
  Pages/Cloudflare), spricht Supabase per JS-SDK an. Kostenlose Stufe pausiert
  inaktive Projekte — für regelmäßige Nutzung unkritisch.
- **Cloudflare (Pages + Workers + D1):** sehr großzügige kostenlose Stufe,
  Frontend + Backend + SQLite-DB aus einer Hand; Auth müsste man selbst
  bauen/einbinden (mehr Aufwand als Supabase).
- **Firebase (Firestore + Auth):** kostenlose Spark-Stufe; NoSQL-Datenmodell.

Für eine Versammlung (überschaubare Nutzer- und Datenmenge) bleiben alle
Varianten dauerhaft in der kostenlosen Stufe. **Datenschutz** beachten: Es geht
um personenbezogene Daten von Versammlungsmitgliedern — Zugriff strikt
authentifiziert und versammlungsintern begrenzen.

## Supabase einrichten (echtes Login)

Ohne Konfiguration hat die App keine Datenbank: Die Anmeldung wird nur
nachgestellt, und es gibt nichts zu sehen — erfundene Daten zeigt allein die
Entwicklerseite. Für echtes Login mit geschützten Daten:

1. Kostenloses Projekt auf [supabase.com](https://supabase.com) anlegen
   (Region z. B. Frankfurt — personenbezogene Daten in der EU).
2. Das Schema einspielen: `npx supabase db push --remote=<ref> --yes` spielt
   die Migrationen aus [`supabase/migrations/`](supabase/migrations) der Reihe
   nach ein und trägt sie im Verlauf des Projekts ein. Das ergibt dieselbe
   Datenbank wie [`supabase/schema.sql`](supabase/schema.sql) — die Probe hält
   beide gleich (Abschnitt „Migrationen"). Wer stattdessen `schema.sql` im
   **SQL-Editor** ausführt, trägt danach jede Migration als eingespielt ein
   (`npx supabase migration repair --status applied <zeitstempel …>
   --remote=<ref>`); sonst hält `db push` sie für neu und spielt sie ein
   zweites Mal ein.
3. Versammlung und ersten Admin mit `scripts/versammlung-anlegen.mjs` anlegen
   (siehe unten) — es gibt den Anmelde-Link des Admins aus. Konten legt niemand
   von Hand an: Sie entstehen, wenn jemand seinen Link zum ersten Mal öffnet.
   Unter **Authentication → Sign In / Providers** das Registrieren abschalten
   (**Allow new users to sign up** aus) — hereinkommen soll nur, wem der Admin
   einen Link gegeben hat.
4. **Project Settings → API**: `Project URL` und `anon public`-Key kopieren.
5. Lokal: Datei `.env.local` nach Vorlage von [`.env.example`](.env.example)
   anlegen — `npm run dev` nutzt dann echtes Login.
6. Deployment: dieselben Werte im GitHub-Repo als **Actions-Secrets**
   `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` hinterlegen
   (Settings → Secrets and variables → Actions); `deploy.yml` reicht sie an
   den Build durch. Fürs Ausrollen kommt `SUPABASE_ACCESS_TOKEN` dazu
   (Abschnitt „Ausrollen über die CI"), und in
   [`ausrollen.yml`](.github/workflows/ausrollen.yml) steht die eigene
   Projekt-Kennung (`PROJEKT`). Danach rollt „Run workflow" bei „Deploy to
   GitHub Pages" die Edge Functions aus.
7. **Authentication → URL Configuration** (wichtig für Mail-Links): **Site URL**
   auf die App-Adresse setzen (`https://versammlung.app/`) statt
   des Standardwerts `http://localhost:3000`, und unter **Redirect URLs** die
   App-Adressen erlauben (`https://versammlung.app/**` sowie für lokale
   Entwicklung `http://localhost:5173/**`). Sonst führen Links aus Mails von
   Supabase ins Leere (localhost:3000).
8. **E-Mails schickt die App keine** (seit dem 31.10.2026): Den Anmelde-Link
   gibt der Admin per Nachricht oder auf einem Zettel weiter. Ein Mail-Dienst
   (Resend, `INVITE_FROM`) wird nicht gebraucht.

Der `anon`-Key ist für den Browser gedacht und darf öffentlich sein — der
Schutz der Daten kommt aus den RLS-Policies (Mitglieder sehen nur die eigene
Versammlung, schreiben dürfen im Wesentlichen nur Planer). An den Tabellen
selbst hat `anon` kein Recht: Fragt ein Gerät ohne gültige Anmeldung, scheitert
die Abfrage (42501), statt leer zu antworten. Wer an welcher Tabelle was darf,
misst [`supabase/rechte-matrix.test.ts`](supabase/rechte-matrix.test.ts); eine
neue Tabelle braucht dort eine Zeile.

Eine Richtlinie wählt Zeilen, keine Spalten. Was innerhalb einer sichtbaren
Zeile nicht jeder lesen soll, sperren **Spaltenrechte** (`grant select (…)`):
die Prüfsummen der Anmelde-Links und seit dem 29.10.2026 der Grund einer
Abwesenheit. Ein `select=*` auf diese Tabellen scheitert deshalb, die App
nennt ihre Spalten ausdrücklich. Die Gründe kommen über `abwesenheit_gruende`
(der Admin alle, sonst die eigenen). (Vom 29. bis 31.10.2026 waren ebenso die
E-Mail-Adressen gesperrt; seitdem speichert die App keine mehr.) Eine neue Spalte in
`persons` oder `absences` gehört in die Freigabe — `tests/spaltenrechte.test.ts`
meldet, wenn sie fehlt.

### Neuaufbau: alle Daten neu einspielen

[`supabase/schema.sql`](supabase/schema.sql) ist mit `create table if not
exists` formuliert und lässt eine bestehende Tabelle deshalb in Ruhe — eine
geänderte Spaltendefinition erreicht eine laufende Datenbank also **nicht**.
Dafür gibt es die Migrationen (unten). Ein Neuaufbau baut das Schema frisch auf
und spielt die **Daten** neu ein, aus New World Scheduler und jw.org; was nur
in der App steht, ist danach fort — vorher sichern (unten). Den Verlauf der
Migrationen lässt er stehen, und weil `schema.sql` und die Migrationen dieselbe
Datenbank ergeben, stimmt der danach weiter:

1. [`supabase/neuaufbau.sql`](supabase/neuaufbau.sql) im SQL-Editor ausführen —
   **löscht alle Daten**, aber keine Konten (`auth.users` bleibt).
2. `supabase/schema.sql` ausführen.
3. Die Edge Functions stehen nach jedem Push ohnehin auf dem Stand von `main`
   (unten, „Ausrollen über die CI"); alle neu: „Run workflow" bei „Deploy to
   GitHub Pages".
Den ganzen Rest — Versammlung, Personen, Wochen, Zuteilungen, Abwesenheiten,
Treffpunkte — fährt **ein** Aufruf:

```powershell
node scripts/neuaufbau-fahren.mjs `
  --name "Musterstadt" --saal "Hauptstraße 12" `
  --mid "2 19:00" --we "0 10:00" `
  --vorname "Anna" --nachname "Beispiel" `
  --sql C:\DATA\Claude\nws-export\import-live-personen.sql `
  --personen "C:\DATA\Claude\nws-export\Personen.csv" `
  --abwesenheiten "C:\DATA\Claude\nws-export\November 2026 Person Abwesenheiten.docx" `
  --wochenuebersicht "C:\DATA\Claude\nws-export\November 2026 Wochenübersicht.docx" `
  --trocken
```

**Keine Eingabedatei wird geraten.** Personen-Datei, Exporte oder NWS-Ordner
stehen immer in der Zeile; die Dateinamen oben sind Beispiele. Ohne sie bricht
der Lauf vor Schritt 1 ab. Geschrieben wird erst ohne `--trocken`; dann gibt er
dem Zurücksetzen `--wirklich` mit. Die Exporte aus NWS sind
`--wochenuebersicht` (mehrere Monate durch Komma getrennt),
`--leben-und-dienst`, `--abwesenheiten` und `--personen`; wer die
entschlüsselten Tabellen hat, nennt stattdessen ihren Ordner mit `--daten`.

Er ruft die sechs Einzelskripte in der Reihenfolge auf, die die Daten verlangen,
und holt dabei **acht Wochenprogramme** von jw.org (`--wochen N` ändert das) —
in der App wäre das achtmal **Holen**. Zuerst mit `--trocken`;
steigt ein Schritt aus, nennt der Lauf die Nummer zum Fortsetzen
(`--ab-schritt N`), damit Schritt 1 nicht eine zweite Versammlung anlegt. Steht
eine zweite Versammlung daneben (die Testversammlung), gehört zum Fortsetzen
`--cong <id>` dazu — sonst weist jeder Schritt mit „Mehrere Versammlungen" ab.

**Mit einem Jahr Geschichte:** `--ab <Montag vor einem Jahr> --wochen 60` holt
die Wochen ab dort — das Jahr, die laufende Woche und sieben voraus — und die
Abwesenheiten, die seitdem endeten. Ohne beginnt die Auswertung leer, denn
Schritt 2 leert `weeks`. Die Zuteilungen kommen aus NWS, soweit es sie noch
hat (unter der Woche rund zehn Monate, Hilfsdienste rund fünf).

**Was NWS schon gelöscht hat**, haben seine automatischen Sicherungen noch
(18.10.2026): `scripts/nws-staende-vereinen.mjs` vereint den frischen Stand mit
den entschlüsselten Sicherungen, und `--daten <ordner>` reicht den vereinten
Ordner an die drei Schritte, die NWS lesen (3, 5 und 6); die Exporte gehen vor. Die Personen kommen
weiter aus dem frischen Stand. Am 18.10.2026 reichten so die Zuteilungen der
Zusammenkünfte vor das Jahr zurück, Hilfsdienste und Treffpunkte bis Mitte
November 2025, die Abwesenheiten bis März 2026.

Was er nacheinander tut — und was fehlte, wenn man einen Schritt ausließe:

| # | Schritt | Was fehlt sonst |
| --- | --- | --- |
| 1 | `scripts/versammlung-anlegen.mjs` | Versammlung, Planer-Person, Standard-Dienste, sein Anmelde-Link |
| 2 | `scripts/versammlung-zuruecksetzen.mjs --sql <personen.sql> --wirklich` | Personen, Gruppen, Haushalte |
| 3 | `scripts/abwesenheiten-importieren.mjs <Quelle> [--ab <Montag>]` | **die Abwesenheiten** — ohne sie plant die App gegen einen leeren Kalender |
| 4 | `scripts/wochen-importieren.mjs --anzahl 8 [--ab <Montag>]` | die Programme, mit dem festen Leiter des Wachtturm-Studiums |
| 5 | `scripts/wochenplanung-importieren.mjs <Quelle>` | Zuteilungen, Hilfsdienste, Reinigung |
| 6 | `scripts/treffpunkte-importieren.mjs <Quelle>` | die Leiter der Treffpunkte |

**Die Reihenfolge ist nicht frei:** Schritt 2 leert `weeks`, `absences` und
`fs_weeks` mit — die Wochen kommen deshalb danach, und die Zuteilungen brauchen
beides. Die Abwesenheiten stehen vor den Wochen (18.10.2026): Mit jeder Woche
kommt der feste Leiter des Wachtturm-Studiums hinein, und wo er fehlt, sein
Vertreter — das wissen erst die Abwesenheiten. Diese Liste stand bis zum
18. September 2026 unvollständig im README,
und genau deshalb lief ein Neuaufbau ohne die Abwesenheiten durch; seitdem hält
`neuaufbau-fahren.test.ts` die Reihenfolge fest, statt sie dem Gedächtnis zu
überlassen.

`versammlung-zuruecksetzen.mjs` verlangt seine Eingabe ausdrücklich (`--sql`)
und schreibt nur mit `--wirklich`; ohne sagt es, was es täte. Es behält, was nur
in der App steht und am Namen wiederzufinden ist: die Verknüpfung der Konten,
die Anmelde-Links, die Vormerkungen für Admin und Planer, seit wann jemand seine
Bereiche hat, die Gruppen ohne Reinigung und die Gruppen-Treffpunkte. Bricht ein
Lauf ab, holt derselbe Aufruf alles nach: Bis zum Ende liegt es in Dateien neben
dem SQL (`<sql>.<versammlung>.*`) — deshalb liegt das SQL außerhalb des Repos.

Jeder Schritt bleibt einzeln aufrufbar (jeweils mit `--trocken`), etwa um später
nur Wochen nachzuholen:

```powershell
node scripts/wochen-importieren.mjs --anzahl 4
```

Kommen Wochen und Abwesenheiten einzeln nach (etwa beim Livegang), gehören **die
Abwesenheiten vor das Holen**: Mit jeder Woche kommt der feste Leiter des
Wachtturm-Studiums hinein, und wer verreist ist, bliebe sonst dort stehen.
Danach die Zuteilungen und die Treffpunkte:

```powershell
node scripts/abwesenheiten-importieren.mjs --abwesenheiten "C:\DATA\Claude\nws-export\November 2026 Person Abwesenheiten.docx" --personen "C:\DATA\Claude\nws-export\Personen.csv" --trocken
```

```powershell
node scripts/wochenplanung-importieren.mjs --wochenuebersicht "C:\DATA\Claude\nws-export\November 2026 Wochenübersicht.docx" --personen "C:\DATA\Claude\nws-export\Personen.csv" --trocken
```

```powershell
node scripts/treffpunkte-importieren.mjs --wochenuebersicht "C:\DATA\Claude\nws-export\November 2026 Wochenübersicht.docx" --personen "C:\DATA\Claude\nws-export\Personen.csv" --trocken
```

Was die Importe nicht übernehmen, nennen sie: Eingeteilte über der Platzzahl
eines Dienstes („Platzzahl prüfen"), die Zusätzliche Klasse aus den Exporten und
Namen, die sich nicht eindeutig einer Person zuordnen lassen.

**Was bleibt:** sich mit dem Anmelde-Link aus Schritt 1 anmelden (er übersteht
Schritt 2; verloren: `node scripts/zugang-ausstellen.mjs --person "Vorname
Nachname"`), den übrigen ihre Links geben (in der App: Personen › Ohne Link ›
Links senden), und der **Grundplan der Treffpunkte**. Den schlägt `treffpunkte-importieren.mjs`
aus den NWS-Terminen nur vor — welche Regel dahintersteckt, ist eine
Entscheidung und keine Zeile in den Daten. Getroffen wird sie in den
Einstellungen (GRUNDPLAN TREFFPUNKTE) oder, wenn sie feststeht, damit:

```powershell
node scripts/treffpunkt-regeln-setzen.mjs --datei <regeln.json> --trocken
```

Die Datei ist eine Liste aus `wd` (0 = Sonntag), `time`, `place`, `monthly`
(0 = jede Woche, 1..4 = N-ter im Monat) und `grp` (`null` =
Versammlungstreffpunkt). Das Skript trägt die Regeln nicht nur ein, es **führt
sie mit den schon importierten Terminen zusammen**: Eine gleichartige Zeile geht
in der Regel auf und gibt ihren Leiter an sie ab, Einzeltermine ohne Regel
bleiben stehen. Ohne das stünde jeder importierte Treffpunkt danach doppelt da —
`regenFsWeeks` erzeugt die Regel-Treffpunkte und behält daneben jeden manuellen
Eintrag. Dass beide Rechnungen dasselbe ergeben, hält
`treffpunkt-regeln-setzen.test.ts` gegen `genFsWeek` aus der App fest.

**Zum Schluss nachsehen, ob der Bestand so dasteht, wie die App ihn lädt:**

```powershell
node scripts/wochen-angleichen.mjs --trocken
```

Die App gleicht beim Laden an (Zusätzliche Klasse, Treffpunkte nach dem
Grundplan), schreibt das aber nicht zurück. Weicht eine Woche davon ab, weist
der Trigger `fs_weeks_pruefen` den Gruppenaufseher dort ab — die App lädt nur
nach, bis Admin oder Planer die Woche einmal speichern. Meldet
das Skript abweichende Wochen, gleicht es sie ohne `--trocken` an (auf ihren
Stand, wie ein Admin). Ein zweiter Lauf muss „Nichts abweichend" melden.

**Erscheint eine neue Ausgabe des Arbeitshefts,** fährt dieses Skript sie gegen
den Parser — nur lesend, ohne Datenbank und ohne Schlüssel:

```powershell
node scripts/heft-pruefen.mjs en
```

Es holt die kommenden Wochen von jw.org (dieselbe Suche wie `import-week`,
`hefte.ts`), parst sie und meldet, was nach einer neuen Form der Seite aussieht:
Eröffnung oder Abschluss ohne Liednummer, kein Lied unter „Unser Leben als
Christ", Sprünge in den Nummern, Punkte ohne Nummer, Titel, Minuten oder Plätze, Punkte,
deren Art der Parser nicht kennt (unter „Uns im Dienst verbessern" eine neue
Form, unter „Schätze aus Gottes Wort" ein vierter Punkt), eine Bibellesung ohne
Schriftstelle oder Quelle, ein Studium, das nicht der längste Punkt ist — und je
genannter Sprache, ob sich ihre Fassung wie die deutsche gliedert. Ohne
Sprachcode prüft es nur Deutsch, `--alle` auch vergangene Wochen. Anlass: Ab
Januar 2027 wären alle Lieder ohne Nummer gekommen und der „Vortrag des
Vorsitzenden" als Schülerteil; aufgefallen ist das am 16.10.2026 nur, weil
jemand die nächste Ausgabe gelesen hat. Meldet es etwas: erst die Seite ansehen,
dann den Parser anpassen.

Dieselben Prüfungen (`import-week/befunde.ts`) laufen seit dem 31.10.2026 bei
jedem „Holen" in der App: Das Blatt „Programm holen" zeigt dann „Unerwartetes im
Arbeitsheft" mit den Stellen, und das Protokoll der Function nennt sie auf
Deutsch. Übernommen kommen sie mit der Woche in die Datenbank (`Week.befunde`,
seit dem 1.11.2026): Der Plan zeigt den Kasten über der Zusammenkunft unter der
Woche und markiert die betroffenen Punkte, bis ein Planer „Geprüft" wählt.
`wochen-importieren.mjs` schreibt sie ebenso mit der Woche und nennt sie je
Woche als „Unerwartetes im Arbeitsheft", bricht aber nicht ab — die Woche ist
da, nur einzelne Plätze sind geraten. Das Skript bleibt für den Blick voraus —
die App sieht eine neue Form erst, wenn jemand die Woche holt.

**Vorher ist nichts zu setzen.** Die Projekt-URL holen sich die Skripte aus
`.env.local` (`VITE_SUPABASE_URL`), und nach dem Secret-Schlüssel fragen sie,
wenn keiner dasteht — verdeckt, mit dem Link aufs Dashboard daneben. Wer nicht
bei jedem Lauf tippen will, hinterlegt ihn **einmal**:

```powershell
node scripts/schluessel-setzen.mjs
```

Das fragt verdeckt, **prüft den Schlüssel am Projekt** (ein versehentlich
eingefügter Publishable-Key fliegt damit sofort auf statt erst beim ersten
Schreibversuch) und legt ihn als `SUPABASE_SECRET_KEY` in `.env.local` ab —
gitignored wie der Rest der Datei, und die übrigen Zeilen bleiben unberührt.
Danach findet ihn jedes Wartungsskript von selbst.

**Eingefügt wird zeilenweise.** Die Abfrage liest über `readline`, nicht Taste
für Taste — ein eingefügter Schlüssel kommt als **eine Zeile** an, auch in
eingebetteten Terminals. Eine Zwischenfassung las am 18. September 2026
Einzeltasten im Rohmodus: Im Terminal-Panel der Claude-Desktop-App kam davon
nichts an, die Aufforderung stand da, und der Lauf hing, bis jemand den Prozess
abschoss. Verdeckt bleibt die Eingabe, soweit die Konsole es zulässt; schreibt
sie selbst mit, ist der Schlüssel im Rückblick zu sehen — lieber sichtbar als
gar nicht. Wer nichts eingeben mag, schreibt die Zeile
`SUPABASE_SECRET_KEY=sb_secret_…` von Hand in `.env.local` und startet das
Skript danach: Es findet den Schlüssel dort und prüft ihn nur noch.

**Wird der Befehl nicht selbst getippt, sondern eingespeist** — etwa über den
Knopf „Ausführen" im Terminal der Claude-Desktop-App —, kehrt die Shell sofort
zu ihrem Prompt zurück, und der Prozess wartet ohne Tastatur weiter: Die
Aufforderung steht da, nichts kommt an. Gemessen am 18. September 2026 im
selben Panel: derselbe Lauf, von Hand gestartet, empfing den eingefügten
Schlüssel vollständig. Für den eingespeisten Fall gibt es zwei Wege ohne
Eingabe — der erste braucht nur einen Klick:

```powershell
node scripts/schluessel-setzen.mjs --zwischenablage
```

Schlüssel im Dashboard kopieren, Befehl unverändert ausführen: Das Skript holt
ihn aus der Zwischenablage, schält Zeilenumbruch, Anführungszeichen und ein
vorangestelltes `SUPABASE_SECRET_KEY=` ab und gibt ihn nie aus. In der History
landet dabei nichts. Der zweite Weg ist `--key sb_secret_…` in der
Befehlszeile; der Schlüssel steht danach allerdings in der PowerShell-History
(`(Get-PSReadLineOption).HistorySavePath`).

Warum abgelegt und nicht gesetzt: Eine Umgebungsvariable lebt nur in dem
Fenster, in dem sie gesetzt wurde, und ein Aufruf **ohne Terminal** (Cron, ein
zweites Werkzeug, eine Sitzung, die jeden Befehl in einer frischen Shell
startet) kann nicht einmal gefragt werden — er bräche mit „kein Terminal zum
Fragen" ab. Eine gesetzte Umgebungsvariable schlägt weiterhin die Datei;
`--neu` fragt nach dem Rotieren erneut, `--trocken` zeigt nur, was geschähe.
Entfernen heißt: die Zeile aus `.env.local` löschen.

Dass jedes Skript denselben Weg geht, hält `schluessel-einheitlich.test.ts`
fest: Der Weg stand vorher nur in `rollen-nachtragen.mjs`, und die übrigen
brachen mit „Invalid API key" ab — fünfmal hintereinander in einem einzigen
Neuaufbau.

### Migrationen

Eine Schemaänderung erreicht die Produktion als **Migration** in
[`supabase/migrations/`](supabase/migrations) (Format der Supabase-CLI,
`<zeitstempel>_<name>.sql`), eingespielt mit `npx supabase db push` — die CLI
merkt sich im Projekt, was schon drin ist. Daneben bleibt
[`supabase/schema.sql`](supabase/schema.sql) der Gesamtstand: die Datei, die man
liest, um das Schema zu verstehen, und aus der eine frische Datenbank entsteht.

**Der Ablauf für jede Schemaänderung:**

1. Eine neue Datei in `supabase/migrations/` mit dem Zeitstempel voran — nur
   die Änderung, nicht der Gesamtstand. Eine eingespielte Migration wird nie
   wieder geändert.
2. Dieselbe Änderung in `supabase/schema.sql` nachziehen. Was nur eine
   bestehende Datenbank betrifft (Daten aufräumen, Spalten entfernen), steht
   allein in der Migration — `schema.test.ts` weist ein `delete from` im
   Gesamtstand ab.
3. `npm test` — [`supabase/migrationen.test.ts`](supabase/migrationen.test.ts)
   spielt **beide** Wege in je eine leere Postgres 16 (PGlite, im Prozess, kein
   Server) und vergleicht die Kataloge: Tabellen, Spalten samt Typ, Vorgabe und
   Spaltenrechten, Bedingungen, Indizes, Funktionen samt Rumpf-Prüfsumme,
   Trigger, Richtlinien, Sequenzen. Fehlt die Migration oder fehlt der
   Gesamtstand, ist die Probe rot.
4. Committen und pushen — ausgerollt wird über die CI (nächster Abschnitt).
   Von Hand nur, wenn sie nicht kann: `npx supabase db push --dry-run
   --remote=<ref>` nennt, was die CLI einspielen würde, `npx supabase db push
   --remote=<ref> --yes` spielt es ein. Ein Datenbank-Passwort braucht es
   nicht: Ohne `--password` meldet sich die CLI über den Zugangstoken mit einer
   kurzlebigen Rolle an („Initialising login role…").

Genau diese Doppelung hatte das Projekt am 17. September 2026 abgeschafft — eine
Kette von 25 Migrationen lief neben `schema.sql` her, und drei Tabellen fehlten
dort monatelang. Der Unterschied heute ist die Probe: Damals hat niemand die
beiden Wege gegeneinander gehalten.

**Umgestellt am 7. November 2026.** Die Produktion war aus `schema.sql`
gewachsen. Vor dem Umstieg wurde ihr Katalog lesend
(`npx supabase db query --remote=<ref> --read-only`) gegen die Folge der
Migrationen gehalten, über dieselben acht Abschnitte wie in der Probe. Gleich
waren alle bis auf zwei Reste in `persons`: die Spalte `dn` (in allen Zeilen
leer) und zwölf Spaltenrechte, die neben dem Tabellenrecht nichts mehr
bewirkten. Danach:

1. `npx supabase migration repair --status applied 20261107120000 20261107134500 --remote=<ref>`
   — die beiden ersten Migrationen als eingespielt eingetragen;
2. `20261107195500_persons-altlasten.sql` mit `db push` eingespielt — sie nimmt
   beide Reste fort und tut in einer frischen Datenbank nichts;
3. derselbe Abgleich noch einmal: in allen acht Abschnitten gleich.

Die erste Migration (`20261107120000_grundstand.sql`) ist der Gesamtstand vom
7. November ohne sechs Einmal-Aufräumblöcke (`persons.tel`, `persons.mail`,
`plaene.vorlage` samt altem Index und `plan_eintraege.mahlzeit`,
`vortraege_auswaerts`, die `oz_*`-Reste, die Einladungscodes). Seit der
Umstellung stehen sie auch nicht mehr in `schema.sql`: In der Produktion ist
keines der Objekte mehr da, die sie entfernten.

### Ausrollen über die CI

Datenbank und Edge Functions gehen mit dem Push hinaus wie das Frontend — und
**vor** ihm: [`deploy.yml`](.github/workflows/deploy.yml) baut und prüft
(`npm test`, darin die PGlite-Proben), ruft dann
[`ausrollen.yml`](.github/workflows/ausrollen.yml) und veröffentlicht erst,
wenn das grün ist. Ein neues Frontend gegen alte Functions oder ein altes
Schema gibt es so nicht mehr. Ein Staging-Projekt gibt es nicht (entschieden
am 7. November 2026): Geprobt wird vorher in PGlite, nachher lesend gegen die
Produktion.

| Schritt | Was | Wann |
| --- | --- | --- |
| Plan | `scripts/ausrollen-plan.mjs` | immer; gemessen am Commit des **letzten grünen Deploys**, nicht am vorigen Push — eine Änderung aus einem roten Lauf bleibt so nicht liegen |
| Migrationen | `db push` | etwas unter `supabase/migrations/` hat sich geändert |
| Functions | `functions deploy`, alle aus `config.toml` | Code unter `supabase/functions/` (ohne Proben) oder `config.toml` hat sich geändert |
| Prüfen | `scripts/ausrollen-pruefen.mjs` | nach jedem Ausrollen: jede Migration im Verlauf, der Katalog gleich der Folge der Migrationen, jede Function aktiv mit `verify_jwt` wie `config.toml` und frisch ausgerollt, der Rauchtest |

**Von Hand** („Run workflow" bei „Deploy to GitHub Pages") rollt die Strecke
alles aus — etwa nach einem Neuaufbau. Die Prüfung allein geht lesend auch
lokal (Zugangstoken vom `supabase login`, Adresse und öffentlicher Schlüssel
aus `.env.local`):

```powershell
node scripts/ausrollen-pruefen.mjs
```

**Wird es rot**, wartet das Frontend. Was die CLI bis dahin eingespielt hat,
bleibt; der nächste Lauf — ein neuer Push oder „Re-run failed jobs" am
neuesten Lauf — misst wieder am letzten grünen Deploy und holt nach, was
fehlt. Ein älterer Lauf, neu gestartet, brächte seinen alten Stand hinaus.

**Ein neuer Push bricht ein älteres Bauen ab**, nie ein laufendes Ausrollen:
Der neuere Lauf wartet, bis es fertig ist. So veröffentlicht nie ein älterer
Stand über einen neueren, und zwei schnelle Pushes gehen als einer hinaus.

**Hinzu vor dem Code, fort nach ihm.** Ein Lauf spielt die Datenbank vor
Functions und Frontend ein — eine neue Spalte steht also da, bevor ein Gerät
sie abfragt. Ein `drop` dagegen trifft alles, was noch damit arbeitet: Käme er
im selben Push wie der Code, der eine Spalte nicht mehr schreibt, fiele sie
Minuten vor dem neuen Frontend, und so lange scheiterte jedes Speichern
(PostgREST weist den unbekannten Schlüssel mit `PGRST204` ab). Darum zwei
Pushes: erst der Code ohne die Spalte, dann die Migration, die sie entfernt —
diese erst, wenn der erste Lauf veröffentlicht hat und die Geräte die neue
Fassung geladen haben. Ein Gerät holt sie, wenn es zur App zurückkehrt
(`src/lib/version.ts`); bis dahin schriebe es die Spalte weiter. Kommt der
zweite Push, solange der erste noch baut, gehen beide in einem Lauf hinaus —
genau das, was die zwei Pushes vermeiden sollen.

**Umbenennen ist beides.** Der erste Push legt die neue Spalte neben die alte,
übernimmt die Werte und hält beide per Trigger gleich; Functions und App
nutzen ab da den neuen Namen. Der zweite entfernt die alte Spalte samt
Trigger. So lief es beim Admin-Recht (`planner` → `admin`, E4):
`supabase/migrations/20261108150000_admin-recht.sql` und
`…160000_admin-recht-alte-spalten.sql`. Eine Sicherung, die noch die alten
Namen trägt, spielt `scripts/zurueckspielen.mjs` unter den neuen zurück
(`UMBENANNT`).

**Das Secret** `SUPABASE_ACCESS_TOKEN` ist ein persönlicher Zugangstoken
(supabase.com/dashboard/account/tokens), angelegt am 7. November 2026 ohne
Ablaufdatum: Er gilt, bis er dort widerrufen wird. Danach scheitert der
nächste Lauf mit Änderungen unter `supabase/` mit einem Anmeldefehler;
erneuern heißt: neuen Token anlegen, das Secret überschreiben. Er steht nur an
den Schritten, die die CLI rufen, nicht an `npm ci` (dessen
Installationsskripte die Umgebung sehen) — `tests/ausrollen-workflow.test.ts`
hält das fest, ebenso, dass ein neuer Push ein laufendes Ausrollen nicht
abbricht. Die CLI läuft in fester Version (`SUPABASE_CLI` in `ausrollen.yml`).

### Sicherung und Rückspielprobe

Supabase hält für dieses Projekt **keine abrufbare Sicherung** bereit: Der
Tarif kennt keine, `npx supabase backups list --remote=<ref>` gibt `"backups":
[]` und `"pitr_enabled": false` (gemessen am 7. November 2026). Gesichert wird
deshalb hier:

```powershell
node scripts/sicherung.mjs
```

Jede Tabelle aus `supabase/schema.sql`, alle Versammlungen, dazu die Konten aus
Supabase Auth — eine JSON-Datei nach `C:\DATA\Claude\jw-sicherungen`
(`--ziel <ordner>` oder `SICHERUNG_ZIEL` ändert das, `--trocken` zählt nur).
Es bleiben die letzten **acht Stände** (`--staende`); bei einem Lauf die Woche
sind das acht Wochen — so lange, wie die App ihre Daten selbst hält
([Aufbewahrung](#aufbewahrung-t125)), und keinen Tag länger.

Die Tabellen stehen im Skript **nicht aufgezählt**, sondern werden aus
`schema.sql` abgeleitet; eine neue ist von selbst dabei, und
`scripts/sicherung.test.ts` wird rot, wenn doch eine fehlt. Ausgenommen ist nur
`anmelde_fehlversuche` (IP-Adressen, die die Function nach einer Stunde selbst
abräumt) — mit Begründung im Skript, die die Probe mitliest.

**Warum JSON und nicht `supabase db dump`:** Der `pg_dump`-Abzug wäre
vollständiger, braucht aber Docker oder die PostgreSQL-Clienttools auf dem
Rechner, der sichert (ohne Docker bricht `db dump` mit `DockerRunError` ab).
Was dem JSON fehlt, steht woanders: das Schema in diesem Repo, die Zeitpläne
daneben, die Konten in der Sicherung selbst (mit ihrer Kennung — `admin/users`
nimmt `id`, deshalb passt nach dem Zurückspielen jeder Anmelde-Link wieder).
Nicht dabei sind allein die **offenen Sitzungen**: Wer angemeldet war, meldet
sich mit seinem Link neu an.

**Wo die Dateien liegen, und wo nicht.** In einer Sicherung stehen alle
personenbezogenen Daten der Versammlungen. Sie gehört deshalb nicht ins Repo
(es ist öffentlich — `sicherung.mjs` weigert sich, in den Projektordner zu
schreiben) und **nie als Artefakt in die CI**: Die Artefakte eines öffentlichen
Repos kann jeder herunterladen.

Wöchentlich fährt das die **Windows-Aufgabenplanung** (eingerichtet am
7. November 2026, montags 7:30, „Versammlung.app Sicherung"); sie ruft
`scripts/sicherung-aufgabe.cmd`, das ins Projekt wechselt (sonst fände
`zugangsdaten()` die `.env.local` nicht) und alles nach `lauf.log` im
Sicherungsordner schreibt. Neu eintragen oder ändern:

```powershell
Register-ScheduledTask -TaskName "Versammlung.app Sicherung" -Force -Action (New-ScheduledTaskAction -Execute "C:\DATA\Claude\jw-congregation-planner\scripts\sicherung-aufgabe.cmd") -Trigger (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At "07:30") -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable)
```

Entfernen: `Unregister-ScheduledTask -TaskName "Versammlung.app Sicherung"`.

#### Zurückspielen

```powershell
node scripts/zurueckspielen.mjs C:\DATA\Claude\jw-sicherungen\sicherung-….json --ziel-url https://<ref>.supabase.co
```

Erst die leere Datenbank aufbauen (`supabase/schema.sql`, bei Bedarf die
Zeitpläne daneben), dann dieses Skript: zuerst die Konten, dann die Tabellen in
der Reihenfolge von `schema.sql`. Es schreibt **nur in eine leere Datenbank**
und nur in ein Ziel, das ausdrücklich dasteht (`--ziel-url`; das Projekt aus
`.env.local` nimmt es allein mit `--hierher`). **Geschrieben wird erst mit
`--wirklich`**; ohne zählt es nur auf, was es täte. Was die Datenbank dabei
selbst anlegt oder ändert (die Zeilen in `absagen` zu offenen Absagen, die Ämter
beim Nachtragen der Gruppe), steht danach wie in der Sicherung. Am Ende zählt es jede Tabelle
gegen die Sicherung.

`persons.grp` zeigt auf `groups`, `groups.overseer_id` zurück auf `persons` —
welche Tabelle man zuerst schreibt, ein Verweis zeigt immer ins Leere. Das
Skript schreibt deshalb jede Spalte, deren Ziel später kommt, zunächst leer und
trägt sie danach nach; **welche das sind, leitet es aus `schema.sql` ab**, und
ein Fremdschlüssel, der sich nicht aufschieben lässt, bricht den Lauf ab, statt
etwas zu verlieren.

**Spalten, die `schema.sql` nicht kennt:** Gesichert wird mit `select=*`, und
PostgREST nimmt keine Zeile mit unbekannter Spalte an. Ist so eine Spalte in
jeder Zeile leer, lässt das Skript sie fort und sagt es; trägt sie irgendwo
etwas, hält es an, bevor es das Ziel anfasst. So tragen die Sicherungen bis zum
7. November 2026 `persons.dn` — leer, sie gehen zurück.

**Die Rückspielprobe** gehört zur Sicherung, nicht zur Kür:

```powershell
node scripts/rueckspielprobe.mjs C:\DATA\Claude\jw-sicherungen\sicherung-….json
```

Sie baut `schema.sql` in einer leeren Postgres 16 auf (PGlite, im Prozess, ohne
Server), spielt die Sicherung mit der Ordnungs-Logik des echten Skripts hinein
und zählt Tabelle für Tabelle — mit Gegenprobe, dass die Zählung überhaupt
misst. Jede Spalte hält sie vorher gegen den Katalog, so streng wie PostgREST:
Sonst ginge eine Sicherung durch, die das echte Skript nicht zurückspielen
kann. Gefahren am 7. November 2026 mit dem Stand nach der Umstellung und mit
einem davor (mit `dn`): beide Male alle Tabellen gleich, 141 nachgetragene
Verweise, 7 Konten.

Was sie **nicht** kann: sich anmelden und die Mitgliedsrechte-Probe fahren.
Dafür bräuchte es ein zweites, echtes Supabase-Projekt neben dem Betrieb, und
das gibt es nicht (entschieden am 7. November 2026).

#### Eine Versammlung auf eine Sicherung zurücksetzen

```powershell
node scripts/versammlung-auf-sicherung.mjs C:\DATA\Claude\jw-sicherungen\vor-der-beta\sicherung-….json --cong <id>
```

**Ohne `--wirklich` rechnet es nur** und nennt die Versammlung beim Namen;
geschrieben wird erst mit `--wirklich`. Während des Laufs benutzt niemand die
App — zum Livegang also, bevor die neuen Links hinausgehen.

Für den Livegang nach der Beta (Betreiber, 8. November 2026): Die Tester
probieren in der echten Versammlung aus, danach geht sie auf die Sicherung von
vorher zurück. Anders als `zurueckspielen.mjs` braucht das Skript **keine leere
Datenbank**, und es fasst nur die eine Versammlung an. **Die Konten bleiben**:
Mitgliedschaften, Push-Abos, Anmelde-Links, Einmal-Codes und Fehlermeldungen der
Geräte (`BLEIBEN`, je mit Grund). Alles andere aus `schema.sql` geht auf die
Sicherung zurück — Wochen, Personen, Treffpunkte, Abwesenheiten, Zusagen,
Glocken, Tausche. Kennt eine ältere Sicherung `anlaesse`, `planer_notizen`,
`einschraenkungen` oder `nicht_zusammen` noch nicht, werden diese Tabellen
**geleert**, und das Skript sagt es vorher; fehlt eine andere, hält es an. Eine Person, an der ein Konto oder Link hängt, bleibt, auch
wenn die Sicherung sie nicht kennt; trägt sie den Namen einer Person aus der
Sicherung, hält das Skript vor dem ersten Schreiben an und nennt sie. Ein
Konto, dessen Person in der Beta gelöscht wurde, bekommt sie zurück.

Abgeleitet wird wie beim Zurückspielen aus `schema.sql`: Reihenfolge, der Ring
`persons.grp ↔ groups`, Fremdschlüssel samt `on delete`. Gelöscht wird von
hinten nach vorn, geschrieben je Tabelle frisch gelesen (Kaskaden und Trigger
schreiben mit), am Ende jede Tabelle gegen die Sicherung gezählt. Ein zweiter
Lauf ändert nichts mehr. Ausgegeben werden nur Zahlen. Die Probe dazu
(`versammlung-auf-sicherung.test.ts`) fährt eine ganze Beta gegen PGlite:
gelöschtes Konto, gelöschte Person mit Konto, neuer Tester, neue Gruppe,
entzogenes Trolley-Recht, Tausch-Anfrage, dazu den Namenskonflikt.

**Erst an der Testversammlung üben** — Sicherung in einen eigenen Ordner, etwas
ändern (die Mitgliedsrechte-Probe fahren und im Supabase-Dashboard den Namen
der Testversammlung ändern), erst ohne, dann mit `--wirklich`, danach die
Mitgliedsrechte-Probe noch einmal (sie muss grün bleiben), zuletzt den
Übungsordner löschen. Die Kennung der Testversammlung steht in `.env.probe`
(`PROBE_VERSAMMLUNG`).

## Arbeitsheft-Import (Edge Function)

**Holen** (Planung › Zusammenkünfte, bei den Wochen) holt das Programm der
Leben-und-Dienst-Zusammenkunft aus dem Arbeitsheft auf jw.org.
Da der Browser jw.org **nicht** direkt abrufen kann (CORS), läuft der Abruf +
das Parsen serverseitig in einer **Supabase Edge Function**
([`supabase/functions/import-week/`](supabase/functions/import-week/)). Sie
ermittelt automatisch die nächste kommende Woche (Übersicht → Zeitraum → Woche),
lädt die Seite (ein Abruf je Seite, kurzer Cache, klarer User-Agent) und gibt
die Woche als `Week`-JSON zurück. Nur die Zusammenkunft **unter der Woche**
steht im Arbeitsheft; das **Wochenende** (Öffentlicher Vortrag +
Wachtturm-Studium) kommt als editierbare Vorlage. Der **Wachtturm-Studienartikel**
wird automatisch aus der Studienausgabe auf jw.org ergänzt — **in der
Versammlungssprache** (alle ~480 Sprachen): **Titel**, das **Lied vor dem
Studium** und das **Schlusslied**. Die Zuordnung läuft immer über den deutschen
Studienausgabe-Anker und das Startdatum der Woche; die lokalisierte Artikelseite
wird über den „Lesen in“-Umschalter geholt. Erkennung sprachunabhängig über
Struktur (Synopsis-Karten, `pub-sjj`-Liederbuchsymbol, `h1[data-pid]`). Fehlt die
Sprache oder ist der Volltext (bei erst in ~2 Monaten behandelten Artikeln in
kleineren Sprachen) noch nicht online, bleibt das jeweilige Feld editierbarer
Platzhalter. Der öffentliche Vortrag wird lokal vergeben und bleibt Platzhalter.

**Mehrsprachig (~480 Sprachen):** Die Woche wird in der eingestellten
**Versammlungssprache** geholt. Die Function ermittelt die Woche immer zuerst
auf Deutsch (verlässlicher Anker) und löst dann über den „Lesen in"-Umschalter
der jw.org-Seite (`otherAvailLangsChooser`, je Sprache ein `data-url`) die
lokalisierte URL auf. Der Client schickt den jw.org-Sprachcode aus
[`langs.ts`](src/i18n/langs.ts) (`CONG_TO_JW`, Name → Code); die
Versammlungssprache lässt sich frei aus der vollen jw.org-Liste wählen (die
App-Oberfläche deckt davon 12 Sprachen ab). Programm-Inhalte (Titel, Lieder,
Schriftstellen, Sektions-Überschriften, Rahmen) stehen dadurch **direkt in der
Zielsprache**; unsere eigenen Labels (ERÖFFNUNG/ABSCHLUSS, Rollen wie
Vorsitz/Gebet) bleiben app-sprachig.

Ausgerollt wird sie wie alle Functions über die CI (Abschnitt „Ausrollen über
die CI"), samt Rauchtest danach. Von Hand, mit der
[Supabase CLI](https://supabase.com/docs/guides/cli) nach `supabase login`:

```bash
npx supabase functions deploy import-week --remote=<project-ref> --use-api --yes
```

> **Nach einem Deploy prüfen, ob die Function überhaupt hochgekommen ist.**
> Ein Aufruf ohne Berechtigung antwortet immer mit 401 — aber **das Format
> verrät, wer geantwortet hat**:
>
> | Antwort | Wer | Bedeutung |
> | --- | --- | --- |
> | JSON, z. B. `{"code":"UNAUTHORIZED_NO_AUTH_HEADER"}` | Plattform | Die Anfrage kam nie beim Code an (JWT-Prüfung davor). |
> | Klartext, z. B. `Unauthorized` | die Function selbst | Das Modul ist **geladen** — samt aller Importe. |
>
> Das zweite ist der Nachweis, dass geteilter Code aus
> [`_shared/`](supabase/functions/_shared/) mitgebündelt wurde: der Handler
> läuft erst nach dem Laden des Moduls. Fehlte eine Datei im Bündel, käme ein
> Boot-Fehler statt einer sauberen Ablehnung. Dort liegen inzwischen vier
> Bausteine — [`planung.ts`](supabase/functions/_shared/planung.ts) (Termine
> und Beschriftungen), [`zuteilungen.ts`](supabase/functions/_shared/zuteilungen.ts)
> (welche Plätze offen sind), [`rest.ts`](supabase/functions/_shared/rest.ts)
> (CORS, Antwortform, PostgREST) und [`push.ts`](supabase/functions/_shared/push.ts)
> (Web-Push samt Aufräumen abgelaufener Abos). Die letzten beiden standen bis
> T101 in bis zu fünf Abschriften nebeneinander und waren dabei schon
> auseinandergelaufen.
>
> ```bash
> curl -i -X POST https://<project-ref>.supabase.co/functions/v1/send-reminders
> ```
>
> Unter Windows PowerShell `curl.exe` schreiben — `curl` ist dort ein Alias für
> `Invoke-WebRequest` und versteht die Optionen nicht.

Danach funktioniert **Holen** direkt (die App ruft die Function per
`functions.invoke` mit der Nutzer-Session auf). Die Function prüft selbst, wer
fragt: ein Mitglied einer Versammlung oder ein Wartungsskript mit
Secret-Schlüssel im `apikey`-Kopf. `verify_jwt` allein genügt dafür nicht — es
lässt auch den öffentlichen Publishable-Key durch (gemessen am 1.10.2026).
Der Parser ([`parse.ts`](supabase/functions/import-week/parse.ts)) ist
**sprachunabhängig**: Er keyt ausschließlich auf **Struktur** — Farbklassen
(teal/gold/maroon), Noten-Icon, 1./2./3.-Nummerierung, die „(Zahl …)"-Zeitklammer
und die **Position** (letzter Schätze-Punkt = Bibellesung, letzter
Unser-Leben-Punkt = VBS) — nicht auf deutschen/englischen Text; der sichtbare
Text wird wörtlich aus der Zielsprache übernommen. Fixture-Tests decken die
deutsche **und** eine erfundene Sprache ab. Ändert jw.org das Layout
grundlegend, muss der Parser angepasst werden. **Rechtehinweis:** Der Abruf dient der internen
Zusammenkunfts-Planung deiner Versammlung; es werden keine Inhalte öffentlich
weiterverbreitet. Beachte die Nutzungsbedingungen von jw.org.

**Stand:** Angemeldet wird ohne Kennwort (T121, Phase 8): mit einem Link per
Nachricht oder einem Zettel mit QR-Code und Code (Function `anmelden`); eine
bestehende Session überspringt den Login. Nach dem Login werden alle Versammlungsdaten geladen (Rolle/
Versammlung aus `members`), Änderungen sofort zurückgeschrieben; eine leere
Versammlung sagt, dass noch keine Wochen geladen sind; wer plant, füllt sie über
Personen und **Holen** (angelegt wird sie mit `scripts/versammlung-anlegen.mjs`;
Demo-Daten gibt es weder dort noch in der App). „Meine Aufgaben" entstehen aus den Zuteilungen der über
`members.person_id` verknüpften Person; Bestätigungen landen in
`confirmations`, Erinnerungen und Versammlungssprache in eigenen Spalten von
`congregations`. **Konten & Anmelde-Links laufen
personenzentriert im Personen-Screen:** Admin-Recht als feste Rolle im
Personen-Detail (gespiegelt in `members.admin`, vorgemerkt an der Person),
Konto-Karte mit „Link senden" (Link und Code als Nachricht über Teilen oder
Kopieren, ausgestellt von der Edge Function `send-invite`; oder ein Zettel mit
QR-Code) und „Links senden" in der Liste — je Person eine Zeile zum Kopieren,
dazu die Zettel für die übrigen. Das
Konto entsteht bei der ersten Anmeldung (Konto-Id = Person-Id, eine interne
Adresse unter `.invalid`, kein Kennwort), mit den vorgemerkten Rechten. Die
erste Versammlung samt erstem Admin legt `scripts/versammlung-anlegen.mjs` an;
den Notzugang stellt `scripts/zugang-ausstellen.mjs` aus.

**Das Schema steht an zwei Stellen, mit festen Rollen:**
[`supabase/schema.sql`](supabase/schema.sql) ist der Gesamtstand — die Datei
zum Lesen und für eine frische Datenbank —, die Produktion folgt den
Migrationen in [`supabase/migrations/`](supabase/migrations). Eine Änderung
kommt in beide; wie, steht unter „Migrationen" oben, und
`supabase/migrationen.test.ts` hält sie gleich. Die laufende Datenbank wird
dafür nie neu aufgesetzt.

### Auto-Zuteilung (Regeln)

„Automatisch zuteilen" im Planen füllt offene Slots nach festen Regeln: der
**Vorsitz betet zu Beginn** (Anfangsgebet wird an die Vorsitz-Person gekoppelt,
manuell änderbar); niemand bekommt **Hilfsdienst und Programmpunkt am selben
Tag**; die Verteilung bleibt über eine mitlaufende **Strichliste** ausgeglichen;
der **Wachtturm-Studium-Leiter** ist fest (Aufgabenbereich der Person), sein
**Vertreter** springt bei Abwesenheit ein; die **Einschränkungen** einer Person
(nur alle 2 bis 8 Wochen ab einer bestimmten, nur ein Tag, nie zusammen mit
einer anderen; T244 und T245, `src/data/einschraenkungen.ts`) hält sie ein;
nicht besetzbare Slots
(z. B. alle Qualifizierten abwesend) bleiben **offen**, und das Blatt danach
nennt je Platz den Grund; das **Gedächtnismahl** lässt sie aus, der Abend wird
von Hand geplant (T243). Die Strichliste zählt nur ein **gleitendes Fenster**
(2 Wochen davor + 2 danach, `LOAD_RADIUS` in `src/data/auslastung.ts` —
dieselben fünf Wochen, die das Zuteilen-Blatt zeigt), damit uralte
Einteilungen nicht ewig nachwirken; bei Gleichstand kommt zuerst, wer am
längsten nicht dran war. **Aufgaben** werden dabei unabhängig von den
Hilfsdiensten verteilt (bleiben regelmäßig), **Hilfsdienste** dagegen nach der
Gesamtlast — wer viele Aufgaben hat, bekommt weniger Hilfsdienste, aber nicht
umgekehrt. Die Regeln sind in
[`autoassign.sim.test.ts`](src/data/autoassign.sim.test.ts) über eine
100-Personen-Simulation abgesichert.

## Offene Punkte (aus dem Handoff)

1. Arbeitsheft-Import von jw.org: **umgesetzt** (Edge Function `import-week`,
   siehe oben) — nur die Zusammenkunft unter der Woche; Wochenende als Vorlage
2. Auth + Mandantenfähigkeit: **umgesetzt** (Supabase Auth + Schema/RLS +
   Daten-Persistenz + Mitglieder-Verwaltung mit Anmelde-Links, siehe oben)
3. Mitteilungs-Versand: **umgesetzt als Web-Push** — Edge Function
   `send-reminders` (Browser-Benachrichtigungen + Glocken-Mitteilungen) +
   Cron-Template (siehe unten); Konfiguration/Aktivierung pro Projekt nötig
4. Konfliktprüfungen: **umgesetzt** — beim Planen unter der Karte
   **Besetzung** (abwesend trotz Zuteilung, mehrfach in einer Zusammenkunft,
   **Hilfsdienst + Programmpunkt am selben Tag**, ein Paar, das nicht passt);
   mehrere Wochen hintereinander meldet die App bewusst nicht (T81)

## App-Sprachen (12)

Die App-Oberfläche gibt es in 12 Sprachen — Deutsch und 11 Übersetzungen: die
meistgesprochenen in Deutschland (Türkisch, Russisch, Arabisch, Polnisch,
Englisch, Rumänisch, Ukrainisch, Italienisch, Persisch), dazu Französisch und
Spanisch. Bis zum 15.10.2026 waren es 34; gekürzt, damit weniger zu übersetzen
ist. Umschaltbar
im Login und im Profil. DE ist die Basis; fehlt eine Übersetzung, greift
Englisch als Fallback. Datums-/Wochentagsnamen der Zusatz-Sprachen kommen über
`Intl` (keine handgepflegten Listen). Getrennt davon ist die
**Versammlungssprache** (Programm-Inhalte) frei aus der vollen jw.org-Liste
wählbar. Neue App-Sprache hinzufügen: Code in `Lang` ([types.ts](src/data/types.ts))
+ `APP_LANGS` ([langs.ts](src/i18n/langs.ts)) + Locale in
[locales.ts](supabase/functions/_shared/i18n/locales.ts) + Overlay in
[ui.ts](src/i18n/ui.ts) und optional `FRAG`/`EXTRA` in
[translate-data.ts](supabase/functions/_shared/i18n/translate-data.ts)
(Rollen/Dienste/Phrasen). Die Nachricht mit dem Anmelde-Link steht im Overlay
(`linkNachrichtTitel`, `linkNachrichtText`). E-Mails schickt die App seit dem
31.10.2026 keine mehr; die Abschrift für die Functions
(`_shared/anmelde-texte.ts`) ist mit ihnen entfallen.

Der Fragment-Übersetzer und die Locale-Tabelle liegen in
`supabase/functions/_shared/i18n/`, weil **beide Seiten** sie brauchen: der
Client beim Anzeigen, `send-reminders` beim Verschicken. `src/i18n/translate.ts`
reicht sie nur durch. Ausgehende Texte tragen ihre Sprache selbst — eine
verschickte Nachricht lässt sich beim Lesen nicht mehr übersetzen: die
Push-Erinnerung die des Geräts, die Nachricht mit dem Anmelde-Link und der
Zettel die der Versammlung (der Empfänger hat noch kein Konto und also auch
keine eingestellte Sprache).

## Mitteilungen: wer wann was erfährt

Vier Kanäle mit je eigener Aufgabe — sie sauber zu trennen ist der Kern von T99:

| Kanal | wofür |
| --- | --- |
| **Bestätigungsblatt** beim Öffnen der App | handeln: offene Zuteilungen bestätigen oder absagen |
| **Push** | „schau jetzt hin" — führt über `#go=` in die App |
| **Glocke** (Mitteilungen) | „das ist passiert", als Verlauf; lädt beim Öffnen still nach — erst nur die Zeilen, den ganzen Bestand nur, wenn eine neue dabei ist |
| **Planen-Screen** | „das ist der Stand" — Konflikte, offene Plätze, Engpässe, „…" |

Und drei Takte:

1. **Auf Knopfdruck — „Plan senden".** Der Planer arbeitet die Woche fertig und
   gibt sie frei ([`supabase/functions/send-plan/`](supabase/functions/send-plan/)).
   Jede eingeteilte Person bekommt **eine** Nachricht mit allen ihren Aufgaben
   dieser Woche. Verschickt wird nur, was noch nicht verschickt war — das
   Versand-Tagebuch `assignment_log` merkt sich Platz und Name. Das Panel zeigt dem Planer, wie viele noch nichts wissen,
   wann zuletzt etwas hinausging und wen er mangels App-Konto persönlich
   ansprechen muss. Für sie liegt unter „Zusagen" je Person die fertige Nachricht
   zum Teilen oder Kopieren (T241); wann sie hinausging, steht im Tagebuch
   (`nachricht_at`), „weiß Bescheid" erst mit der Antwort. Gelesen werden Bestätigungen und Tagebuch nur für **diese**
   Woche — die steht im Aufgaben-Schlüssel selbst, in zwei Formen
   (`<Montag>|…` und `fs|<Montag>|…`); beide Tabellen wachsen sonst ungebremst
   in jeden Knopfdruck hinein.
2. **Sofort.** Was eine Zusage bricht oder Eile hat: eine bestätigte Zuteilung
   wird zurückgezogen (`send-plan`, Aktion `entzug`), ein Hilfsdienst wird
   abgesagt und ein Ersatz gesucht, jemand springt ein — oder der Absagende
   kann doch, dann verschwindet das Gesuch wieder aus allen Glocken
   ([`substitute`](supabase/functions/substitute/)), eine Verhinderung wird an
   die Planer gemeldet. Ebenso das **Tauschen** (T153,
   [`tauschen`](supabase/functions/tauschen/)): die Anfrage an den Gefragten,
   seine Absage an den Fragenden, der Tausch an den Fragenden und die Planer —
   beide gelten danach als benachrichtigt (`assignment_log`). Mit jemandem ohne
   Konto tauscht der Fragende nach mündlicher Absprache gleich (Aktion
   `direkt`, 30.10.2026); Bescheid bekommen nur die Planer. Die
   **Trolley-Termine** ([`trolley`](supabase/functions/trolley/)) kennen keine
   Zusage: Wer eingetragen wird, wer einen Partner gesucht hat und wer allein
   zurückbleibt, erfährt es beim Eintragen, Dazukommen, Austragen oder
   Entfernen.

   Der Entzug wird an **einer** Stelle erkannt ([`persist.ts`](src/app/persist.ts),
   Vorher/Nachher-Vergleich der Woche) statt an jeder auslösenden Aktion — sonst
   fehlte irgendwann eine, und niemand merkte es. Alle Entzüge einer Änderung
   gehen in **einem** Aufruf hinaus und je Person als **eine** Nachricht: Eine
   Auto-Zuteilung fasst eine ganze Zusammenkunft an, `setAuxClass` und
   `fsRuleAdd` fassen alle 52 Wochen an. Damit das trägt, gelten zwei
   Regeln in [`plan-versand.ts`](src/data/plan-versand.ts): Wer **dieselbe
   Person** ist, entscheidet die Person-Id (am Anzeigenamen meldete das
   Berichtigen einer Schreibweise einen Entzug, und zwischen zwei Gleichnamigen
   umzuteilen meldete keinen), und den **Platz muss es noch geben** — fällt die
   Zusammenkunft aus oder ist die Zusätzliche Klasse abgeschaltet, ruhen die
   Zuteilungen, sie sind nicht verwaist.
3. **Täglich.** Die Erinnerungen an Unbestätigtes (siehe unten).

**Zuteilen selbst meldet nichts.** Bis T99 schrieb jeder Zuteilungsklick eine
Zeile „Zuteilung gesendet" in die Glocke der **Planer** — bei einer von Hand
geplanten Woche gut 35 Stück, für Klicks, die der Planer selbst getan hatte,
während die eingeteilte Person nichts erfuhr. Der Planer sieht den Stand seiner
Woche im Planen-Screen; die Nachricht geht an den, den sie angeht.

## Erinnerungs-Versand (Web-Push)

[`supabase/functions/send-reminders/`](supabase/functions/send-reminders/)
erinnert Mitglieder an noch **nicht bestätigte** Zuteilungen: per
**Web-Push-Benachrichtigung** (Ende-zu-Ende verschlüsselt, keine E-Mails, keine
Telefonnummern) und als Glocken-Mitteilung in der App. Läuft serverseitig mit
Service-Role und wird täglich per Cron ausgelöst
([`supabase/cron-reminders.sql`](supabase/cron-reminders.sql)).

Empfangen kann, wer im **Profil → Mitteilungen auf dieses Gerät** einschaltet (Abo je
Gerät in `push_subscriptions`).
Die App ist dafür eine PWA (`public/manifest.webmanifest` + `public/sw.js`);
auf dem iPhone gibt es Push erst, nachdem die App über Teilen → „Zum
Home-Bildschirm“ installiert wurde (iOS 16.4+).

Ablauf laut Einstellungen → ERINNERUNGEN (`settings.reminders`): erste
Erinnerung `first` Tage vorher, letzte `last` Tage vorher (jeweils Push +
Glocke), mit `repeat` zusätzlich täglich per Push an den Tagen **dazwischen**.
`repeat` ist **voreingestellt aus** (T99): Zwei Anstöße für eine Zuteilung
genügen, sieben Push-Nachrichten in Folge sind eine Zumutung — und wer dann
noch nicht reagiert hat, wird ohnehin den Planern gemeldet.
Nach `last` kommt nichts mehr — „letzte Erinnerung“ heißt letzte; wer auch am
Tag der Zusammenkunft erinnern will, setzt `last = 0`.
Bestätigt/verhindert beendet die Erinnerungen; Gastredner/Kreisaufseher und
Gruppen-Rotationen sind ausgenommen. Der Zusammenkunftstag wird aus
`meeting_times` gelesen („Di 19:00 · So 10:00“ → Di/So der Programmwoche).
Betrifft die Erinnerung genau **eine** Aufgabe, trägt die Glocken-Zeile deren
`task_key` — dann lässt sie sich an Ort und Stelle bestätigen.
Personen ohne verknüpftes App-Konto können nicht erinnert werden — steht ihre
letzte Erinnerung an, bekommen die Planer einen Sammel-Push **und** eine
Glocken-Zeile (ohne die zweite ging die Meldung an jedem Planer ohne Push-Abo
vorbei).

**Der Push-Text geht in der Sprache des Geräts hinaus** (`push_subscriptions.lang`),
Titel *und* Rumpf — er ist fertiger Text, sobald er das Gerät erreicht, und lässt
sich beim Lesen nicht mehr übersetzen. Die Glocken-Mitteilung dagegen bleibt
kanonisch deutsch: Sie wird beim Anzeigen übersetzt, also in der Sprache, die der
Empfänger *heute* eingestellt hat.

**Konfiguration (einmalig pro Projekt):**
- **Dry-Run ist Standard**: ohne Secret `SEND_PUSH=true` wird nichts versendet
  und nichts geschrieben — die Antwort enthält eine Vorschau.
- Secrets (`npx supabase secrets set NAME=wert --project-ref …`): `CRON_SECRET`,
  `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (Schlüsselpaar; der öffentliche steht
  zusätzlich als Konstante in [src/lib/push.ts](src/lib/push.ts)),
  `VAPID_SUBJECT` (mailto-URI), optional `APP_URL`.
- Ausgerollt über die CI wie alle Functions — `verify_jwt = false` steht in
  `supabase/config.toml`, kein Schalter beim Deploy. Dann `cron-reminders.sql`
  mit Projekt-Ref + `CRON_SECRET` im SQL-Editor ausführen.
- Test: `curl -H "Authorization: Bearer <CRON_SECRET>" https://<ref>.supabase.co/functions/v1/send-reminders`
  im Dry-Run prüfen, dann `SEND_PUSH=true` setzen.
- Das Zeitfenster nutzt `week.start` (ISO), das nur bei importierten Wochen
  gesetzt ist. Abgelaufene Push-Abos (404/410) räumt der Versand automatisch ab.

## Kalender-Abo

[`supabase/functions/kalender/`](supabase/functions/kalender/) liefert jeder
Person ihre eigenen Aufgaben als **Kalender zum Abonnieren** (iCalendar,
RFC 5545): ein geheimer Link je Person, den die Kalender-App des Handys abonniert
und von selbst neu holt. Nur lesend — bestätigen und absagen bleibt in der App.
Abonniert wird im **Profil → Kalender**. CalDAV passt nicht: Es bräuchte die
Zugangsdaten des Kalenders auf dem Server, die Functions nehmen seine Methoden
(`PROPFIND`, `REPORT`) nicht an, und Android kann es nur mit einer Zusatz-App.

**Was im Kalender steht:** jede eigene Aufgabe in Zusammenkunft und Treffpunkt,
sobald der Plan an die Person gesendet ist (Versand-Tagebuch) oder sie bestätigt
hat — als Termin über die ganze Zusammenkunft (105 Minuten), ein Treffpunkt eine
Stunde. Die Notiz nennt die Zusammenkunft und, wo er eine trägt, die Nummer des
Programmpunkts („Zusammenkunft unter der Woche · Punkt 4", in den Wörtern der
App), darunter, ob noch zu bestätigen ist (`STATUS:TENTATIVE`) oder bestätigt
(`CONFIRMED`). Trolley-Termine kennen keine Zusage; sie stehen da,
sobald jemand eingetragen ist, als Person oder Partner. Abgesagtes und
Ausgefallenes fehlt. Zurück reicht der Kalender vier Wochen; seine Sprache ist
die der App beim Ausstellen.

**Zwei Wege in die Function:**
- `GET …/functions/v1/kalender?t=<Link>` — die Kalender-App, ohne Anmeldung
  (`verify_jwt = false`). Gespeichert ist nur die SHA-256-Prüfsumme des Links
  (`kalender_abos.token_hash`); ein unbekannter Link bekommt `404`. Jeder Abruf
  setzt `abgerufen_at` — daran sieht die Person im Profil, ob ihr Abo trägt.
- `POST` mit der Sitzung des Kontos: `stand`, `ausstellen` (ein neuer Link
  sperrt den alten), `beenden`. Die Person kommt aus der Mitgliedschaft, nie aus
  dem Rumpf.

**Tabelle `kalender_abos`:** höchstens ein Abo je Person, ohne RLS-Richtlinie —
lesen und schreiben darf allein die Function. Das Abo geht mit der Person;
das Zurücksetzen einer Versammlung leert die Tabelle, danach abonniert jeder neu.
Gegen den Betrieb messen das die Fälle (122)–(126) der Mitgliedsrechte-Probe:
Ein ausgestellter Link liefert ohne Anmeldung `text/calendar`, die Tabelle
bleibt für Mitglieder unsichtbar und unbeschreibbar, ein erfundener oder
beendeter Link bekommt 404.

**Takt:** Der Kalender bittet um stündliches Nachsehen (`REFRESH-INTERVAL`,
`X-PUBLISHED-TTL`). Wie oft er wirklich nachsieht, bestimmt die Kalender-App;
Google holt abonnierte Kalender nur etwa einmal am Tag — das sagt auch das Blatt
beim Abonnieren.

## Aufbewahrung (T125)

„Wir wollen ja keine Daten sammeln, die wir nicht brauchen." Zwei Fristen,
beide ab dem Montag der laufenden Woche gezählt
([`src/data/aufbewahrung.ts`](src/data/aufbewahrung.ts)):

| Frist | Was |
| --- | --- |
| **ein Jahr** | die Wochen und was zu ihnen gehört: Programm samt Zuteilungen (`weeks`), Treffpunkte (`fs_weeks`), Zusagen, Absagen (`absagen`), Versand-Tagebuch, Gruppenbesuche, vorgemerkte Vorträge und Termine, Weitere Pläne samt Einträgen — die gerechte Verteilung fragt, wer am längsten wartet; dazu die Abwesenheiten (ab ihrem Ende), mit denen die Auswertung rechnet; und die Anmeldung eines Geräts (`auth.sessions`, IP-Adresse und Browserkennung), wenn sie ein Jahr nicht benutzt wurde — das Gerät braucht danach einen neuen Link |
| **acht Wochen** | Mitteilungen, Erinnerungs-Tagebuch, der Grund einer Abwesenheit (ab ihrem Ende; der Lauf leert `absences.reason`), Trolley-Termine, abgelaufene Anmelde-Links, Fehlermeldungen von den Geräten (`geraete_fehler`, siehe unten), das Protokoll von Supabase Auth (`auth.audit_log_entries`: E-Mail und IP-Adresse je Anmeldung) |
| **ein Tag** | Fehlversuche beim Anmelden (IP-Adressen) |

Abwesenheiten und Absagen bleiben seit dem 17.10.2026 ein Jahr, für die
Auswertung (T126): Wer weg war, von dem erwartet sie für diese Zeit nichts, und
die Absagen zählt sie je Bereich. Eine Absage hält der Trigger
`confirmations_absage` fest, sobald ein Platz als „verhindert" gemeldet wird. Sie
bleibt, auch wenn der Platz danach neu besetzt wird; nimmt der Absagende sie
zurück, geht sie wieder. Lesen dürfen sie nur Admin und Planer, schreiben nur
der Trigger. Ebenso die Abwesenheiten über die acht Wochen hinaus: Was länger
vorbei ist, liest nur, wer zuteilt (`absences_select`), jeder andere nur die
eigenen (Review 17.10.2026).

Stammdaten (Personen, Haushalte, Gruppen, Dienste, Konten, Grundplan,
Trolleys, Push- und Kalender-Abos) haben kein Alter.

Das Protokoll von Supabase Auth schreibt dieses Projekt gar nicht erst in die
Datenbank (Dashboard: Authentication → Audit Logs, „Write audit logs to the
database" aus; die Tabelle war am 16.10.2026 leer). Die Regel greift, falls
jemand den Schalter einschaltet. Mitteilungen löscht der Erinnerungslauf schon
nach 30 Tagen, sobald er wirklich sendet (`SEND_PUSH`, `pruneNotifications` in
`send-reminders`); die acht Wochen sind für sie die Obergrenze.

Dieselbe Grenze gilt an drei Stellen:

- **Laden:** Die App holt nichts Älteres (`loadCongregationData`).
- **Aufräumen:** `public.alte_daten_loeschen()` in
  [`supabase/schema.sql`](supabase/schema.sql), einmal die Woche per pg_cron
  ([`supabase/cron-aufraeumen.sql`](supabase/cron-aufraeumen.sql)): montags um
  03:30 UTC, gleich nachdem die Grenzen weitergerückt sind. Der Lauf bleibt in
  der Datenbank, ohne Function und ohne Secret; aufrufen darf ihn nur der
  Zeitplan.
- **Importe:** NWS und jw.org holen nichts, was älter ist (`aufbewahrtAb`,
  `nichtVorDerFrist` in `scripts/gemeinsam.mjs`).

[`tests/aufbewahrung.test.ts`](tests/aufbewahrung.test.ts) hält die Fristen in
App und SQL gleich und verlangt für jede Tabelle im Schema eine Regel oder einen
Grund, warum sie keine braucht.

## Fehlermeldungen von den Geräten (T171)

Fehler bei den Nutzern sah bis zum 7. November 2026 niemand: `ErrorBoundary` und
`NachladeGrenze` schrieben in die Konsole des Geräts, ein `error` oder
`unhandledrejection` außerhalb davon verpuffte. Seitdem meldet die App sie in die
Tabelle `geraete_fehler`:

```powershell
node scripts/geraete-fehler.mjs --tage 14 --stapel
```

Gruppiert nach Versammlung, Stand der App, Art und Meldung — derselbe Fehler auf
zwanzig Geräten ist ein Befund, nicht zwanzig, und der Stand sagt, ob er mit dem
letzten Ausrollen kam. In der App gibt es dafür **keine Oberfläche**:
Administratives gehört in ein Skript, nicht vor jeden Planer.

**Was in einer Zeile steht:** Zeitpunkt, Stand (`__BUILD_ID__`), Bildschirm
(`state.screen`), Art, Meldung und Stapel (beide gekürzt), Browser-Familie samt
Hauptversion, Versammlung. **Nicht** die Konto- oder Person-Id, **nicht** die
Adresse, **keine** Eingaben. Aus dem Stapel fallen die Adressparameter heraus —
in einem `#go=…` stünde eine Aufgaben-Id.

**Vier Bremsen** ([`src/lib/fehler-melden.ts`](src/lib/fehler-melden.ts)): ohne
Versammlung nichts (vor der Anmeldung stünde die Tabelle sonst jedem offen),
Gleiches einmal je Sitzung, höchstens zehn je Stunde, ohne Netz verwerfen. Die
ersten drei leben im Speicher des Tabs — führt ein Fehler zum Neuladen und
scheitert die Seite danach wieder, sind sie weg. Deshalb bremst zusätzlich die
Datenbank: Der Trigger `geraete_fehler_bremsen` nimmt ab 30 Meldungen je Stunde
und Versammlung nichts mehr an, **still** (`return null`), denn das Melden eines
Fehlers darf nie selbst einen auslösen.

**Rechte:** Schreiben darf jedes angemeldete Mitglied in die eigene Versammlung,
lesen nur der Admin — und der Betreiber per Skript. Ändern und Löschen darf
niemand (keine Richtlinie dafür); abgeräumt wird allein von
`alte_daten_loeschen` nach acht Wochen. Gemessen gegen eine echte Postgres:
[`supabase/geraete-fehler-rechte.test.ts`](supabase/geraete-fehler-rechte.test.ts)
(zwölf Fälle, läuft bei jedem Push), dazu die Fälle (115)–(117) der
Mitgliedsrechte-Probe gegen den Betrieb.

**Eingeschaltet am 16.10.2026:** erst das Schema, dann ohne Löschen
nachgesehen, was ginge (überall 0, ein alter Fehlversuch beim Anmelden), dann
`supabase/cron-aufraeumen.sql`. Der Probelauf geht jederzeit wieder:

```sql
select * from public.alte_daten_loeschen(true);  -- zählt nur
```

Gelöscht ist gelöscht: Was der Lauf entfernt, steht nur noch in den eigenen
Sicherungen (`scripts/sicherung.mjs`, die letzten acht Stände), solange diese
reichen.
