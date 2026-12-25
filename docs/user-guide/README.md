# Benutzerdokumentation

Anwender‑Handbücher für Versammlung.app, getrennt nach Rolle:

- **[verkuendiger.md](verkuendiger.md)** – für alle Verkündiger (Programm ansehen,
  Aufgaben bestätigen, tauschen und übernehmen, Anwesende eintragen,
  Abwesenheiten, Profil).
- **[planer.md](planer.md)** – zusätzlich für Planer und Admins (Zuteilen,
  Senden, Auswertung, Personen, Gruppen, Einstellungen, Programm holen, Drucken).

Die Screenshots liegen in [`screenshots/`](screenshots/) und werden **automatisch**
erzeugt – nie von Hand.

---

## Screenshots neu erzeugen

Aufgenommen wird die **Entwicklerseite** `/demo.html`: die App mit den
erfundenen Daten aus `tests/testdaten/`, ohne Login und ohne Datenbank. Ihr Hash
versetzt sie direkt in den jeweiligen Zustand. Ihre Uhr steht auf **Montag,
7. September 2026, 9 Uhr** (`tests/testdaten/uhr.ts`) — die Bilder sehen also
gleich aus, egal an welchem Tag sie entstehen. Ablauf:

```bash
npm run dev                               # Dev-Server auf Port 5173 starten
bash docs/user-guide/capture-screenshots.sh
```

Das Skript fährt per **Chrome (headless)** jeden dokumentierten Zustand an und legt
die PNGs in `screenshots/` ab. Es ist die *einzige* Quelle der Screenshots –
dadurch bleiben Bilder und App immer konsistent. Die Trennwörterbücher kopiert
es aus dem Profil des installierten Chrome, damit lange Wörter getrennt werden
wie beim Nutzer. Mit Namen als Argumenten
(`… capture-screenshots.sh planer-person-detail`) entstehen nur diese Bilder neu.

### Hash der Entwicklerseite (siehe `tests/testdaten/demo-start.ts` → `parseDebugHash`)

`#s=<screen>&tab=<mid|we|fs|wp|zusagen|edit>&w=<1…>&fb=<treffpunkte|gruppenbesuche|trolleys|grundplan>&pl=<0|1|2>&p=<personId>&me=<personId>&t=<theme>&l=<lang>&c=<congLang>`

| Parameter | Bedeutung |
| --- | --- |
| `s`   | Bildschirm: `login`, `start`, `programm`, `aufgaben`, `freie`, `mitteilungen`, `planen`, `planung` (die Wahl, was man plant), `wochen` (die Wochen der Zusammenkünfte), `auswertung`, `personen`, `einstellungen`, `profil` |
| `tab` | Reiter in Programm/Planen: `mid` (unter der Woche), `we` (Wochenende), `fs` (Predigtdienst), `wp` (Weitere Pläne; Pläne bringt nur die Entwicklerseite mit), `zusagen` (die Zusagen der Woche; nur beim Planen), `edit` („Woche einrichten“; nur beim Planen) |
| `w`   | Die wievielte geladene Woche offen ist (`w=1` die erste); sonst die laufende. `w=4` ist die Woche mit dem Gedächtnismahl |
| `fb`  | Reiter im Predigtdienst: `treffpunkte`, `gruppenbesuche` (Besuche des Dienstaufsehers; nur die Entwicklerseite bringt welche mit), `trolleys` (Trolleys; nur beim Ansehen; die Entwicklerseite bringt drei Trolleys und sechs Termine mit), `grundplan` (nur beim Planen) |
| `pl`  | Rechte erzwingen: `0` = Verkündiger‑Ansicht, `1` = Admin, `2` = Planer (plant alles und pflegt die Personen wie der Admin; Einstellungen, Rechte und Konten nicht) |
| `p`   | **Ausgewählte** Person‑Id — auf der Personen‑Seite öffnet es deren Detail |
| `me`  | **Angemeldete** Person‑Id: wessen App das hier ist. Davon hängt ab, was persönlich ist — „Meine Aufgaben" und Einspringen (abgeleitet wie im Betrieb), der „DU"‑Chip, „Deine Einträge", und welche **Gruppentreffpunkte** überhaupt erscheinen (nur die der eigenen Gruppe) |
| `t`   | Darstellung: `hell`, `dunkel` oder `auto` |
| `fs`  | Schriftgröße‑Faktor (`0.9`, `1`, `1.15`, `1.3`, `1.45`) — für Layout‑Tests bei großer Schrift |
| `l` / `c` | App‑Sprache / Versammlungssprache |
| `shot` | `1` = Screenshot‑Modus: schaltet den Spaltenschatten ab, damit die Zentrier‑Lücke flach ist und randlos zugeschnitten werden kann |
| `stale` | Offline‑Stand vortäuschen: Zahl = Alter in Stunden (`stale=5`). Zeigt das Offline‑Banner und schaltet auf „nur lesen" — ohne echten Netzabbruch |
| `langsam` | `1` (mit `stale=`) = der Stand steht, weil die Daten bei bestehendem Netz auf sich warten lassen: Der Streifen sagt „Verbindung langsam" statt „Offline" |
| `vorlage` | `1` = das Blatt beim Öffnen vorlegen, wie nach dem Anmelden (braucht `me=`, sonst liegt nichts vor) |
| `blatt` | Ein Blatt, das sonst ein Tipp öffnet, gleich offen: `aufgabe`, `absage`, `tausch`, `s89`, `zuteilen`, `leiter` (ein Gruppentreffpunkt der offenen Woche), `sprache`, `uebernehmen`, `notizen` (nach „Automatisch“, alles besetzt: alle mit Planer-Notiz), `offen` (nach „Automatisch“, zwei Plätze offen geblieben, mit den Gründen; `BLAETTER` in `demo-start.ts`) |
| `konto` | `1` = die Seite tritt auf wie ein angemeldeter Admin, mit Konten und Anmelde‑Links: Erst dann zeigen die Personen den Stand der Anmeldung, die Konto‑Karte und „Links senden" |
| `ohnevers` | `1` (mit `s=login`) = die Anmeldung, wie sie nach dem Abmelden ohne Versammlung dasteht — mit dem Satz, warum |
| `uhr` | Die Uhr der Seite auf einen anderen Tag stellen, 9 Uhr (`uhr=2026-10-12`); sonst steht sie auf Montag, 7. September 2026. Für die **Auswertung**: Sie zeigt nur Vergangenes, und unter der gewöhnlichen Uhr liegt keine Testwoche zurück (siehe `tests/testdaten/uhr.ts`) |

Nach der Aufnahme schneidet **`trim.mjs`** (pngjs) jedes Bild seitlich auf den Inhalt
zu – es entfernt die einfarbige Zentrier‑Lücke links/rechts. Das Skript ruft es am
Ende automatisch auf; du musst nichts extra tun.

## Screenshot‑Manifest

| Datei | Hash | verwendet in |
| --- | --- | --- |
| `login.png` | `s=login` (Höhe 860) | verkuendiger |
| `programm-woche.png` | `s=programm&tab=mid` | (Reserve) |
| `programm-wochenende.png` | `s=programm&tab=we` | (Reserve) |
| `programm-treffpunkte.png` | `s=programm&tab=fs` | planer |
| `verkuendiger-start.png` | `s=start&pl=0&me=p9` (Höhe 1270) | verkuendiger |
| `verkuendiger-tausch.png` | `s=start&pl=0&me=p12` (Höhe 1200) | verkuendiger |
| `verkuendiger-aufgaben.png` | `s=aufgaben&pl=0&me=p9` | verkuendiger |
| `verkuendiger-freie-plaetze.png` | `s=freie&pl=0&me=p7` | verkuendiger |
| `verkuendiger-uebernehmen.png` | `s=freie&pl=0&me=p9&blatt=uebernehmen` | verkuendiger |
| `verkuendiger-profil.png` | `s=profil&pl=0&me=p9` (Höhe 1700) | verkuendiger |
| `verkuendiger-treffpunkte.png` | `s=programm&tab=fs&pl=0&me=p9` | verkuendiger |
| `verkuendiger-gruppenaufseher.png` | `s=planen&tab=fs&pl=0&me=p1` | verkuendiger |
| `verkuendiger-gruppenbesuche.png` | `s=programm&tab=fs&fb=gruppenbesuche&pl=0&me=p9` | verkuendiger |
| `verkuendiger-trolleys.png` | `s=programm&tab=fs&fb=trolleys&pl=0&me=p9` (Höhe 1500) | verkuendiger |
| `verkuendiger-weitere-plaene.png` | `s=programm&tab=wp&pl=0&me=p9` (Höhe 1400) | verkuendiger |
| `planer-start.png` | `s=start&me=p9` (Höhe 1300) | planer |
| `planer-aufgaben.png` | `s=aufgaben&me=p9` | (Reserve) |
| `planer-planung.png` | `s=planung&me=p6` | planer |
| `planer-wochen.png` | `s=wochen&me=p6` (Höhe 1300) | planer |
| `planer-planen-woche.png` | `s=planen&tab=mid` | planer |
| `planer-gedaechtnismahl-einrichten.png` | `s=planen&tab=edit&w=4&me=p6` (Höhe 1295) | planer |
| `planer-gedaechtnismahl.png` | `s=planen&tab=we&w=4&me=p6` (Höhe 1880) | planer |
| `planer-zuteilen-notiz.png` | `s=planen&tab=mid&me=p9&blatt=zuteilen` | planer |
| `planer-offen-geblieben.png` | `s=planen&tab=mid&blatt=offen` | planer |
| `planer-planen-treffpunkte.png` | `s=planen&tab=fs` | (Reserve) |
| `planer-plan-senden.png` | `s=planen&tab=fs` (Höhe 2100) | planer |
| `planer-gruppenbesuche.png` | `s=planen&tab=fs&fb=gruppenbesuche&me=p6` (Höhe 1500) | planer |
| `planer-weitere-plaene.png` | `s=planen&tab=wp&me=p6` | planer |
| `planer-auswertung.png` | `s=auswertung&me=p6&uhr=2026-10-12` (Höhe 1700) | planer |
| `planer-personen.png` | `s=personen` | planer |
| `planer-person-detail.png` | `s=personen&p=p1` (Höhe 3100) | planer |
| `planer-einstellungen.png` | `s=einstellungen` | planer |
| `offline-stand.png` | `s=programm&tab=mid&stale=5` | beide |

Alle Screenshots entstehen in der hellen Darstellung (`t=hell`) und im Screenshot‑Modus
(`shot=1`) und werden anschließend seitlich auf den Inhalt zugeschnitten:
App‑Screens → rund **880px** (Leiste und Seite wie am Tablet), der Login →
**372px** (Stand 26.10.2026; maßgeblich ist, was das Skript beim Zuschneiden
meldet). Das Fenster ist 920px breit, der Sichtbereich unter Windows etwas
schmaler. Wer mit einem
Chromium aufnimmt, für das `--window-size` den Sichtbereich meint (Linux,
`--headless=new`), setzt im Skript `W=900` und `H=931`; sonst kommen breitere
Bilder heraus als die abgelegten. Dort stehen auch `CHROME` und `WOERTERBUCH`
(der Ordner `hyphen-data` im Profil des Browsers) auf Windows-Pfaden. Über das dritte Feld im `SHOTS`‑Eintrag
(`${W}xH`) lässt sich die Höhe je Shot überschreiben (Login: 860).

---

## Aktuell halten (Pflege‑Mechanismus)

Damit Handbücher und App nicht auseinanderlaufen, gilt bei **jeder Änderung an
einem sichtbaren Feature** diese Reihenfolge:

1. **Text** im betroffenen Handbuch (`verkuendiger.md` / `planer.md`) anpassen.
2. **Screenshot‑Zustand** prüfen: Ist ein neuer Screen/Reiter dazugekommen, eine
   Zeile im `SHOTS`‑Array von `capture-screenshots.sh` ergänzen (und das
   Manifest oben aktualisieren). Reicht der Hash nicht aus, um den Zustand
   anzufahren, `parseDebugHash` in `tests/testdaten/demo-start.ts` um einen
   Parameter erweitern.
3. **Neu erzeugen:** Dev‑Server starten und `capture-screenshots.sh` ausführen –
   ohne Argumente aktualisiert das alle Bilder, mit Namen nur diese.
4. Änderungen committen (Handbücher + Screenshots gemeinsam).

So bleibt die Dokumentation ohne manuelles Abtippen der Screenshots aktuell.
