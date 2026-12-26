-- =============================================================================
-- Versammlung.app — Datenbankschema (v1)
-- =============================================================================
-- Ausführen im Supabase SQL-Editor für eine frische Datenbank (idempotent
-- formuliert). Eine laufende folgt den Migrationen.
--
-- **Diese Datei ist der Gesamtstand des Schemas.** Jede Änderung kommt hier
-- hinein **und** als Migration nach `supabase/migrations/`. Eine laufende
-- Datenbank erreicht sie nur über die Migration (`npx supabase db push`):
-- `create table if not exists` lässt eine bestehende Tabelle in Ruhe, eine
-- geänderte Definition hier käme dort nie an. Was allein eine bestehende
-- Datenbank betrifft — Daten aufräumen, Spalten entfernen —, steht deshalb nur
-- in der Migration.
--
-- Zwei Quellen für dieselbe Sache laufen auseinander: Neben dieser Datei stand
-- bis zum 17. September 2026 schon einmal eine Kette von 25 Migrationen, und
-- fs_rules, fs_weeks und reminder_log fehlten hier monatelang. Gemerkt hat es
-- niemand, weil niemand die beiden Wege gegeneinander gehalten hat.
--
-- **Genau das tut `migrationen.test.ts`:** Sie spielt diese Datei und die
-- Folge der Migrationen in je eine leere Postgres und vergleicht die Kataloge
-- — Tabellen, Spalten, Bedingungen, Indizes, Funktionen, Trigger, Richtlinien,
-- Rechte. Nur deshalb darf die Doppelung existieren. Wer hier etwas ändert und
-- keine Migration dazu schreibt, bekommt eine rote Probe, nicht einen stillen
-- Unterschied.
--
-- **Neuaufbau:** `neuaufbau.sql` daneben räumt alle Tabellen und Funktionen ab
-- (ohne eigene Liste, damit sie nicht veralten kann), danach diese Datei
-- ausführen. Das löscht, was nur in der App steht. Die Konten in `auth.users`
-- und der Verlauf der Migrationen bleiben — die Mitgliedschaft der Konten
-- nicht, siehe „Erste Einrichtung" am Ende. Mehr in der README unter
-- „Migrationen".
--
-- Grundidee (siehe README "Hosting"):
--   * Mandantenfähig über `congregations` — jede Zeile jeder Tabelle gehört
--     zu genau einer Versammlung.
--   * `members` verknüpft Auth-Benutzer (auth.users) mit ihrer Versammlung
--     und zwei Rechten: `admin` — der **Admin**, der alles darf, auch
--     Einstellungen, Rechte und Konten (`ist_admin()`) — und `zuteiler` — der
--     **Planer**, der alles plant und die Personen pflegt wie der Admin, nur
--     Einstellungen, Rechte und Konten nicht (`darf_zuteilen()`).
--   * Row-Level-Security überall: Mitglieder lesen nur ihre Versammlung,
--     schreiben dürfen (bis auf eigene Abwesenheiten, eigene Zusagen und
--     Gelesen-Status) nur Admin und Planer, Einstellungen nur der Admin.
--     Damit sind die personenbezogenen Daten versammlungsintern geschützt —
--     der anon-Key im Frontend genügt.
--   * Wochenprogramme liegen als JSONB vor (Struktur = Week aus
--     src/data/types.ts): einfach zu laden/speichern, keine Normalisierung
--     nötig, solange eine Versammlung ihre eigenen Wochen pflegt.
--
-- **Jeder Verweis auf eine Person, Gruppe oder einen Haushalt trägt die
-- Versammlung mit** — die Fremdschlüssel sind zusammengesetzt und zeigen auf
-- `(id, congregation_id)`. Deshalb steht auf `persons`, `groups` und
-- `households` neben dem Primärschlüssel ein `unique (id, congregation_id)`:
-- kein Versehen, sondern das Ziel dieser Fremdschlüssel. Ohne sie konnte eine
-- Zeile der Versammlung A auf eine Person der Versammlung B zeigen — RLS
-- verhindert das Lesen, nicht das Schreiben.
--
-- `on delete set null (spalte)` nennt ausdrücklich die Spalte, die genullt
-- wird. Ohne diese Liste nullte PostgreSQL **alle** Spalten des
-- Fremdschlüssels, also auch `congregation_id` — die `not null` ist, womit
-- jedes Löschen einer Person fehlschlüge. Die Schreibweise gibt es seit
-- PostgreSQL 15.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

create table if not exists public.congregations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,                      -- "Musterstadt"
  hall          text not null default '',           -- "Hauptstraße 12"

  -- Regeltermin der beiden Zusammenkünfte: Wochentag als Zahl (0 = Sonntag …
  -- 6 = Samstag, dieselbe Zählung wie `FsRule.wd` und `Date#getDay()`) und die
  -- Uhrzeit als `time`.
  --
  -- Hier stand bis zum 17. September 2026 **eine Spalte** `meeting_times text`
  -- mit dem Anzeigetext „Di 19:00 · So 10:00", und aus der lasen drei
  -- verschiedene reguläre Ausdrücke Tag und Uhrzeit zurück — der erste Treffer
  -- war die Zusammenkunft unter der Woche, der zweite das Wochenende. Daran
  -- hängt alles, was ein Datum hat: Erinnerungen, Countdown, „Meine Aufgaben",
  -- das S-89-Formular. Die Muster kannten dabei nur die deutschen Kürzel
  -- (Mo|Di|…|So) in einer App mit 34 Bediensprachen, und ein unpassender Text
  -- fiel stumm auf Montag/Samstag zurück. Genau diese Rückleserei hat
  -- `src/data/types.ts` an drei Stellen als Fehlerursache vermerkt (T32 die
  -- Minuten, T33 das Lied, T30 der Termin einer Woche) — nur an der eigenen
  -- Regelzeit stand sie weiter.
  mid_wd        smallint not null default 2 check (mid_wd between 0 and 6),
  mid_time      time not null default '19:00',
  we_wd         smallint not null default 0 check (we_wd between 0 and 6),
  we_time       time not null default '10:00',

  -- Wechsel der Regelzeit (13.11.2026): `[{ "ab": "2027-01-04", "tab": "mid",
  -- "wd": 4, "time": "19:00" }]`. Ab der Woche mit diesem Montag gilt für die
  -- Zusammenkunft (`mid`/`we`) die neue Zeit, bis zum nächsten Wechsel; die
  -- vier Spalten darüber sind die Grundzeit davor. Ohne das galt eine Zeit für
  -- jede Woche zugleich: Ein Wechsel zum Jahresanfang ließ sich nicht
  -- vorbereiten, und jede Änderung datierte die vergangenen Wochen um.
  --
  -- Eine Liste in einer Spalte statt einer Tabelle: Gelesen wird sie immer
  -- ganz und immer zusammen mit der Grundzeit (`zeitenAus` in
  -- `_shared/planung.ts`, die App wie die Functions), und sie hat in Jahren
  -- eine Handvoll Einträge. Den Inhalt prüft, wer liest — ein Eintrag, der
  -- sich nicht lesen lässt, zählt nicht.
  zeiten_ab     jsonb not null default '[]'::jsonb check (jsonb_typeof(zeiten_ab) = 'array'),

  -- Erinnerungen (Einstellungen → ERINNERUNGEN). Eigene Spalten statt eines
  -- JSONB-Beutels: die Grenzen sind damit zugesagt, nicht nur im Eingabefeld
  -- geprüft. `first` = Tage vorher, `last` = letzte Erinnerung (0 = am Tag).
  reminder_first  smallint not null default 7 check (reminder_first between 1 and 21),
  reminder_last   smallint not null default 1 check (reminder_last between 0 and 7),
  reminder_repeat boolean not null default false,

  -- Versammlungssprache und weitere Programmsprachen als **jw.org-Sprachcode**
  -- ("de", "en", "cmn-hant"), nicht als Anzeigename.
  --
  -- Bis zum 17. September 2026 stand hier der **deutsche** Name („Deutsch",
  -- „Arabisch (Ägypten)") — ein Eintrag aus einer Tabelle von 482 Namen, die
  -- aus dem „LESEN IN"-Umschalter der deutschen Wochenseite stammt. Der Import
  -- schlug ihn darin nach (`CONG_TO_JW[congLang] ?? 'de'`): Wird einer dieser
  -- Namen je berichtigt, holt die betroffene Versammlung ab dann wortlos das
  -- **deutsche** Arbeitsheft. Ein Name ist keine Kennung.
  cong_lang     text not null default 'de' check (cong_lang <> ''),
  prog_langs    text[] not null default '{}',

  -- Zusätzliche Klasse eingerichtet (jw.org S-38, Absatz 27).
  aux_class     boolean not null default false,

  created_at    timestamptz not null default now()
);

-- Haushalt (Familie). Personen desselben Haushalts gelten als Angehörige —
-- daran hängt die Gesprächspartner-Regel im Schülerteil.
--
-- Die Zeile trägt nichts als ihre Kennung, und das ist der Punkt: `persons.fam`
-- war eine frei vergebene UUID in einer `text`-Spalte **ohne Gegenstelle**.
-- Ein Tippfehler ergab einen stillen Ein-Personen-Haushalt, und ausräumen
-- konnte das niemand, weil es nichts gab, worauf man hätte zeigen können.
create table if not exists public.households (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  created_at      timestamptz not null default now(),
  unique (id, congregation_id)                      -- Ziel des Verweises aus persons
);

create index if not exists households_congregation_idx
  on public.households (congregation_id);

create table if not exists public.persons (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  -- Vor- und Nachname. Zusammen eindeutig je Versammlung — siehe den Index
  -- `persons_name_eindeutig` unter dieser Tabelle. Bis T110 stand daneben ein
  -- Feld `dn` für einen abweichenden Anzeigenamen; es ist entfallen, weil es
  -- nur nötig war, solange zwei Personen gleich heißen konnten.
  fn              text not null default '',
  ln              text not null default '',
  role            text not null default 'verkuendiger'
                  check (role in ('aeltester', 'dienstamtgehilfe', 'verkuendiger', 'keine')),
  female          boolean not null default false,   -- Schwester (Partner-Zuordnung, Brüder-Bereiche)
  -- Qualifications: feste Programm-Bereiche (vorsitzMid/vorsitzWe/vortrag/gebet/
  -- bibellesung/leser/schulung/schulungPartner/studium/treffpunkt + wtLeiter/
  -- wtVertreter) plus je Hilfsdienst ein dynamischer Schlüssel `svc:<key>`.
  priv            jsonb not null default '{}'::jsonb,

  -- **Vormerkung** des Admin-Rechts, nicht das Recht selbst: Bei der ersten
  -- Anmeldung übernimmt die Function `anmelden` sie in `members.admin`
  -- (T121, Phase 8), damit jemand das Recht gleich hat. Wirksam ist allein
  -- `members.admin` — daran hängt `ist_admin()`.
  --
  -- Vormerkung und Recht hießen bis zum 17. September 2026 gleich, und dieser
  -- eine Name für zwei verschiedene Tatsachen war der ganze Fehler: Der
  -- Personen-Neuaufbau aus New World Scheduler schreibt die Vormerkung nicht
  -- mit, also stand sie bei allen auf `false` — und der Personen-Bildschirm
  -- zeigte dem Betreiber „Admin: aus", während er Admin war.
  admin_vorgemerkt boolean not null default false,
  -- Dasselbe für das Planer-Recht (4.10.2026): bei der ersten Anmeldung in
  -- `members.zuteiler`.
  zuteiler_vorgemerkt boolean not null default false,

  -- Haushalt; null = keiner. Wird beim Löschen des Haushalts genullt.
  fam             uuid,
  created_at      timestamptz not null default now(),

  unique (id, congregation_id),                     -- Ziel der Verweise auf eine Person
  constraint persons_fam_fk foreign key (fam, congregation_id)
    references public.households (id, congregation_id) on delete set null (fam)
);

-- Nachträglich (4.10.2026), wie `members.zuteiler`.
alter table public.persons
  add column if not exists zuteiler_vorgemerkt boolean not null default false;

create index if not exists persons_congregation_idx
  on public.persons (congregation_id);
create index if not exists persons_fam_idx
  on public.persons (fam) where fam is not null;

-- Vor- und Nachname sind je Versammlung EINDEUTIG (T110).
--
-- Warum in der Datenbank und nicht nur in der App: Der Name steht in jeder
-- Zuteilung neben der Person-Id, und an jedem Platz OHNE Id (Hilfsdienste,
-- Freitext, Import, `mein_anzeigename()` weiter unten) ordnet er allein zu.
-- Zwei Gleichnamige teilten sich dort still ihre Aufgaben. Die Prüfung in der
-- App ist die freundliche Auskunft am Feld; sie hält aber weder einen zweiten
-- Planer auf, der zeitgleich tippt, noch einen offenen alten Tab, noch die
-- Wartungsskripte. Der Index hält alle drei.
--
-- Verglichen wird der ANGEZEIGTE Name, wie ihn `namensSchluessel()` in der App
-- rechnet: Vor- und Nachname mit einem Leerzeichen verbunden, mehrfache
-- Leerzeichen zusammengezogen, ohne Rand, klein geschrieben. Akzente bleiben
-- unterschieden — Müller und Muller dürfen zwei Menschen sein.
--
-- Namenlose bleiben draußen: Eine frisch angelegte Person hat noch keinen
-- Namen, und zwei davon nebeneinander sind keine Dublette.
create unique index if not exists persons_name_eindeutig
  on public.persons (congregation_id, lower(btrim(regexp_replace(fn || ' ' || ln, '\s+', ' ', 'g'))))
  where btrim(fn || ' ' || ln) <> '';

-- Dasselbe in der Datenbank selbst — zu sehen im Dashboard und mit `\d+`.
comment on column public.persons.fn is
  'Vorname. Vor- und Nachname sind je Versammlung eindeutig (persons_name_eindeutig); bei gleichem Namen unterscheidet ein Zusatz am Vornamen.';

create table if not exists public.services (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  key             text not null,                    -- 'ton', 'mik', … / 'svc-<uuid>'
  name            text not null,
  count           integer not null default 1 check (count between 1 and 6),
  groups          boolean not null default false,   -- Gruppen-Rotation (Reinigung)
  position        integer not null default 0,       -- Anzeigereihenfolge
  unique (congregation_id, key)
);

-- Predigtdienstgruppen (Aufseher/Gehilfe je Gruppe). Nach persons definiert,
-- da overseer_id/assistant_id darauf verweisen; persons.grp (unten) schließt
-- den Kreis per nachträglichem alter.
create table if not exists public.groups (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  name            text not null,                    -- z. B. "Gruppe 1"
  overseer_id     uuid,
  assistant_id    uuid,
  position        integer not null default 0,       -- Anzeigereihenfolge
  -- Aus der Reinigung genommen: Die Rotation überspringt die Gruppe
  -- (18.10.2026). Jede Gruppe reinigt, bis sie herausgenommen wird.
  ohne_reinigung  boolean not null default false,
  created_at      timestamptz not null default now(),

  unique (id, congregation_id),                     -- Ziel der Verweise auf eine Gruppe
  constraint groups_overseer_fk foreign key (overseer_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (overseer_id),
  constraint groups_assistant_fk foreign key (assistant_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (assistant_id)
);

-- Nachträglich (18.10.2026) — eine schon angelegte Tabelle bekommt die Spalte
-- hier; jede bestehende Gruppe reinigt damit weiter.
alter table public.groups
  add column if not exists ohne_reinigung boolean not null default false;

create index if not exists groups_congregation_idx
  on public.groups (congregation_id);

-- Gruppenzuordnung der Person (nachträglich, da groups erst hier existiert).
-- `drop constraint if exists` davor, damit ein erneuter Lauf dieselbe
-- Bedingung nicht ein zweites Mal anzulegen versucht.
alter table public.persons
  add column if not exists grp uuid;
alter table public.persons
  drop constraint if exists persons_grp_fk;
alter table public.persons
  add constraint persons_grp_fk foreign key (grp, congregation_id)
    references public.groups (id, congregation_id) on delete set null (grp);

-- Trägt das Nullen beim Löschen einer Gruppe; ohne ihn liest PostgreSQL dafür
-- die ganze Personentabelle.
create index if not exists persons_grp_idx
  on public.persons (grp) where grp is not null;

-- Seit wann eine Person ihre Bereiche hat (T226, 1.12.2026): Bereich → Tag
-- (ISO). Die App setzt den Tag, wenn ein Bereich dazukommt; wer ihn erst neu
-- hat, konnte vorher nicht eingeteilt werden, und die Auswertung zählt seine
-- Wartezeit erst ab da. Die Bereiche von davor haben keinen Tag.
alter table public.persons
  add column if not exists priv_seit jsonb not null default '{}'::jsonb;

create table if not exists public.members (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  -- Verknüpfte Person; null = Konto ohne Person.
  --
  -- Dies war die **einzige** Beziehung auf eine Person ohne Fremdschlüssel, und
  -- entsprechend räumte die App sie von Hand (`saveMemberRow({…, personId:
  -- null})` beim Löschen einer Person). Wer eine Person per Skript löschte,
  -- hinterließ eine Zeile, deren `my_person_id()` ins Leere zeigt.
  person_id       uuid,
  -- „Admin": darf alles (`ist_admin()`). Hieß bis E4 (8.11.2026) `planner` —
  -- und der Planer heißt `zuteiler`: Wer `planner` las, dachte an den Planer.
  admin           boolean not null default false,
  -- „Planer": plant alles und pflegt die Personen wie der Admin —
  -- Einstellungen, Rechte und Konten nicht. Ein Admin hat das Recht ohnehin;
  -- gefragt wird es über `darf_zuteilen()`.
  zuteiler        boolean not null default false,
  email           text not null default '',         -- Anzeige im Mitglieder-Panel
  created_at      timestamptz not null default now(),

  constraint members_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (person_id)
);

-- Nachträglich (4.10.2026) — eine schon angelegte Tabelle bekommt die Spalte hier.
alter table public.members
  add column if not exists zuteiler boolean not null default false;

create index if not exists members_congregation_idx
  on public.members (congregation_id);

-- **Ohne Versammlung kein Konto** (21.10.2026): Geht die Mitgliedschaft, geht
-- das Konto mit. Ohne Versammlung ist die App nicht zu nutzen (Betreiber), und
-- ein Konto hat höchstens eine (`user_id` ist der Schlüssel). Damit enden seine
-- Sitzungen auf allen Geräten. Ein schon ausgestelltes Zugangstoken gilt bis zu
-- seinem Ablauf (höchstens eine Stunde) und sieht ohne Mitgliedschaft nichts —
-- es sei denn, die Person wird in dieser Stunde neu eingeladen: Das neue Konto
-- trägt wieder ihre Person-Id. Was nur dem Konto gehört — Zusagen, Glocke,
-- Push-Abos, Erinnerungs-Tagebuch — geht per Kaskade mit. Abwesenheiten und das
-- Zuteilungs-Tagebuch behalten ihre Zeile ohne Konto (`on delete set null`),
-- die Absagen hängen an der Person.
--
-- Bis dahin blieb das Konto stehen. Bekam die Person später einen neuen Link,
-- war es wieder dasselbe (Konto-Id = Person-Id, Function `anmelden`) — und mit
-- ihm jede alte Sitzung, auch die eines verlorenen Handys, samt Push-Abo. Ein
-- neuer Link legt jetzt ein frisches Konto an.
--
-- Eine Mitgliedschaft löschen der Admin in der App (ein Konto entfernen, seit
-- dem 21.10.2026 auch mit seiner Person, `person_nimmt_konto_mit`) und das
-- Löschen einer ganzen Versammlung (Kaskade). Nicht betroffen:
-- `neuaufbau.sql` (ein `drop table` löst keinen Trigger aus) und das
-- Zurücksetzen, das die Mitgliedschaften behält. Löscht Supabase das Konto
-- selbst, nimmt die Kaskade die Mitgliedschaft mit, und dieser Trigger läuft
-- ebenso. Security definer, weil nur der Eigentümer in `auth.users` löschen
-- darf.
--
-- Mit dem Konto endet auch, was ohne Anmeldung auf die Person zeigt: Link und
-- Zettel legten sonst ein neues Konto an (mit den vorgemerkten Rechten), und
-- der Kalender auf dem verlorenen Gerät bekäme weiter Aufgaben und Anschrift.
create or replace function public.konto_mit_mitgliedschaft_loeschen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Offene Wege zurück in die App und den Kalender: Einmal-Code, Link und
  -- Zettel, Kalender-Abo. Eingelöst legte ein Code oder Link ein neues Konto
  -- an — mit den vorgemerkten Rechten der Person.
  delete from public.anmelde_einmalcodes where person_id = old.person_id;
  delete from public.anmelde_links where person_id = old.person_id;
  delete from public.kalender_abos where person_id = old.person_id;
  delete from auth.users where id = old.user_id;
  return old;
end;
$$;

revoke all on function public.konto_mit_mitgliedschaft_loeschen() from public;
revoke all on function public.konto_mit_mitgliedschaft_loeschen() from anon, authenticated;

drop trigger if exists members_konto_loeschen on public.members;
create trigger members_konto_loeschen
  after delete on public.members
  for each row execute function public.konto_mit_mitgliedschaft_loeschen();

create table if not exists public.weeks (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  -- Kennung der Woche (T66): ihr Montag. Keine Ordnungszahl -- die stand hier
  -- einmal als `position` daneben und war zugleich Kennung, mit allem, was
  -- daran hing (`task_key`, Platzhalter, jede Einfuegung in der Mitte). Immer
  -- Montag, weil jw.org die Programmwoche selbst so definiert ("2.-8. Maerz
  -- 2026"). Sortiert wird danach — und die Bedingung sagt es zu, statt es zu
  -- hoffen: ein Schluessel, der auf einen Dienstag faellt, findet nie wieder
  -- seine Woche.
  start           date not null check (extract(isodow from start) = 1),
  data            jsonb not null,                   -- Week-Objekt aus src/data/types.ts
  -- Stand der Zeile. Wer schreibt, nennt den Stand, auf dem seine Fassung
  -- beruht (siehe saveWeek); trifft er nicht mehr zu, war ein anderer Planer
  -- schneller und der Schreibvorgang findet keine Zeile. Gesetzt wird er vom
  -- Trigger, nicht vom Client — sonst schriebe man sich daran vorbei.
  updated_at      timestamptz not null default now(),
  -- Legt zugleich den Index an, über den jede Wochen-Abfrage läuft
  -- (`congregation_id` + Sortierung nach `start`). Ein zweiter Index auf
  -- denselben beiden Spalten stand hier und trug nichts bei.
  unique (congregation_id, start)
);

-- Setzt `updated_at` bei jedem Update. Allgemein gehalten, damit dieselbe
-- Funktion später weitere Tabellen bedienen kann.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists weeks_touch_updated_at on public.weeks;
create trigger weeks_touch_updated_at
  before update on public.weeks
  for each row execute function public.touch_updated_at();

create table if not exists public.absences (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  -- Ersteller; NULL = importiert, z. B. aus New World Scheduler.
  -- Die Abwesenheit hängt fachlich an `person_id`, nicht am Konto: Die meisten
  -- Verkündiger haben gar keines. Deshalb `set null` statt `cascade` — ein
  -- gelöschtes Konto nahm die Abwesenheit der Person sonst mit, und die
  -- Planung teilte den Verreisten wieder ein.
  user_id         uuid references auth.users (id) on delete set null,
  person_id       uuid,
  from_date       date not null,
  to_date         date not null,
  reason          text not null default '',
  created_at      timestamptz not null default now(),

  -- Ein Zeitraum, dessen Ende vor seinem Anfang liegt, sperrt niemanden und
  -- bedeutet nichts. Der NWS-Import prüft das seit jeher selbst („verdreht") —
  -- weil die Datenbank es zuließ.
  constraint absences_zeitraum check (to_date >= from_date),
  constraint absences_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (person_id)
);

create index if not exists absences_congregation_idx
  on public.absences (congregation_id);
create index if not exists absences_person_idx
  on public.absences (person_id) where person_id is not null;

create table if not exists public.notifications (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade, -- Empfänger
  type            text not null default 'zuteilung'
                  check (type in ('zuteilung', 'erinnerung', 'gesendet', 'import', 'verhindert', 'anmeldung')),
  title           text not null,
  body            text not null default '',
  read            boolean not null default false,
  -- Aufgabe, um die es geht: derselbe stabile Slot-Pfad wie in
  -- `confirmations`. Damit lässt sich eine erledigte Mitteilung wiederfinden
  -- („Ersatz gesucht", nachdem jemand eingesprungen ist) und eine abgelaufene
  -- erkennen. NULL bei Mitteilungen ohne Aufgabenbezug (Import, Einladung).
  task_key        text,
  created_at      timestamptz not null default now()
);

-- Die Arten der Glocke, mit „Neue Anmeldung" (Function `anmelden`) — eine schon
-- angelegte Tabelle bekommt die erweiterte Prüfung hier.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in ('zuteilung', 'erinnerung', 'gesendet', 'import', 'verhindert', 'anmeldung'));

create index if not exists notifications_task_key_idx
  on public.notifications (congregation_id, task_key);

-- Die Glocke: die jüngsten 50 Zeilen des angemeldeten Kontos. Die einzige
-- Abfrage dieser Tabelle, die wächst — und sie hatte als einzige keinen Index.
create index if not exists notifications_feed_idx
  on public.notifications (congregation_id, user_id, created_at desc);

-- Aufgaben-Bestätigungen: task_key = stabiler Schlüssel einer Zuteilung
-- (gebaut in supabase/functions/_shared/aufgaben-schluessel.ts). Jedes Mitglied
-- schreibt seinen eigenen Status; „offen“ = keine Zeile vorhanden.
create table if not exists public.confirmations (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  task_key        text not null,                    -- "2026-09-07|mid|part|a1b2c3d4|0"
  status          text not null check (status in ('bestätigt', 'verhindert')),
  created_at      timestamptz not null default now(),
  unique (congregation_id, task_key, user_id)
);

-- Absagen (T126, Betreiber 17.10.2026: „ja"): In `confirmations` steht eine
-- Absage nur, bis der Platz neu besetzt ist — dann räumt die App seine Zeilen
-- ab (`confirmations_delete_planner`). Für die Auswertung („Absagen je
-- Bereich") bleibt sie hier ein Jahr stehen, wie die Woche, zu der sie gehört.
-- Nur wer, welcher Platz, welche Woche — keine Nachricht, kein Konto.
-- Geschrieben allein vom Trigger an `confirmations` (`absage_vermerken`).
create table if not exists public.absagen (
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  person_id       uuid not null,
  task_key        text not null,
  woche           date not null,
  -- Seit wann die jetzige Absage gilt (`absage_vermerken`).
  created_at      timestamptz not null default now(),
  -- Wann die Function `substitute` (Aufruf 'absage') sie denen gemeldet hat,
  -- die planen — NULL: noch nicht, oder unbekannt (älter als die Spalte). Daran
  -- erkennt sie eine schon gemeldete Absage, auch wenn die Zeilen in den
  -- Glocken längst gelöscht sind. Eine neue Absage beginnt ungemeldet.
  gemeldet_am     timestamptz,
  primary key (congregation_id, task_key, person_id),
  -- Geht die Person, gehen ihre Absagen mit: Gezählt werden sie für sie.
  constraint absagen_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

-- Web-Push-Abos: je Gerät, auf dem ein Mitglied Benachrichtigungen aktiviert
-- hat. send-reminders (Service-Role) verschickt darüber Erinnerungen.
create table if not exists public.push_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  endpoint        text not null unique,
  p256dh          text not null,
  auth            text not null,
  -- App-Sprache dieses Geräts: Push-Text entsteht beim Versand und kann später
  -- nicht mehr übersetzt werden. null = Deutsch.
  lang            text,
  created_at      timestamptz not null default now(),

  -- **Nur die bekannten Push-Dienste.** Die Functions rufen jeden eingetragenen
  -- Endpoint auf (`zustellen`, `_shared/push.ts`); frei wählbar wäre er ein
  -- blinder Aufruf aus der Function an einen beliebigen Host. Google (Chrome,
  -- Android), Apple (Safari), Mozilla (Firefox), Microsoft (Edge unter
  -- Windows). Fehlt ein Dienst, sagt es die App beim Einschalten
  -- (`toastPushDienstUnbekannt`), statt still keinen Push zu bekommen. Nach
  -- dem Host muss ein `/` stehen: Ein Dienstname als Vorsilbe eines fremden
  -- Hosts, als Benutzername oder mit Port trifft nicht.
  constraint push_subscriptions_dienst check (
    endpoint ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
  )
);

create index if not exists push_subscriptions_congregation_idx
  on public.push_subscriptions (congregation_id);

-- Treffpunkte für den Predigtdienst: der Grundplan (fs_rules — eine Zeile je
-- Regel) und die daraus pro Woche materialisierten Treffpunkte samt Leitern
-- (fs_weeks, als JSONB wie die Wochen).
--
-- Der Grundplan war bis zum 17. September 2026 ein JSONB-Blob je Versammlung.
-- Er ist aber das Gegenteil eines Blobs: lauter gleichförmige Zeilen, von denen
-- jede auf eine Gruppe zeigt. Weil dieser Verweis im JSON steckte, musste die
-- App beim Löschen einer Gruppe selbst darin aufräumen (`fsGruppeEntfernen`) —
-- eine Handarbeit, die ein Fremdschlüssel erledigt.
--
-- Daneben stand eine Spalte `base` (Montag der Woche 0). Sie wurde bei jedem
-- Speichern mitgeschrieben und **nie gelesen**: Der Client leitete die Basis
-- aus den Wochen selbst ab, ausdrücklich „unabhängig von der gespeicherten
-- Basis". Sie ist weg — und seit dem 25.9.2026 auch die Basis im Client:
-- Jede Treffpunkt-Woche hängt an `weeks.start` der Woche daneben.
create table if not exists public.fs_rules (
  -- **`text`, nicht `uuid`** — und das ist kein Versehen: Die Kennung vergibt
  -- der Client (`r<uuid>`, siehe `fsRuleAdd` im Reducer), das führende `r`
  -- hält sie im Aufgaben-Schlüssel (`fs|<montag>|<instanzId>`) lesbar. Eine
  -- `uuid`-Spalte wiese jede einzelne Regel ab, und weil die Schreibschicht
  -- fire-and-forget arbeitet, bliebe davon nur ein Fehler-Toast.
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  -- Gruppentreffpunkt; null = Versammlungstreffpunkt (alle).
  grp             uuid,
  wd              smallint not null check (wd between 0 and 6),  -- 0 = Sonntag
  time            time not null,
  place           text not null default '',
  monthly         smallint not null default 0 check (monthly between 0 and 4), -- 0 = jede Woche
  skip_cong       boolean not null default false,   -- entfällt, wenn am selben Tag ein Versammlungstreffpunkt ist
  -- Montage, in denen die Regel ausgesetzt ist: Der Planer hat ihren Treffpunkt
  -- dort entfernt. In `fs_weeks` allein hielt das nicht — die App baut die
  -- Wochen beim Laden aus den Regeln neu.
  aus             date[] not null default '{}',
  created_at      timestamptz not null default now(),

  constraint fs_rules_grp_fk foreign key (grp, congregation_id)
    references public.groups (id, congregation_id) on delete cascade
);

create index if not exists fs_rules_congregation_idx
  on public.fs_rules (congregation_id);

create table if not exists public.fs_weeks (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  start           date not null check (extract(isodow from start) = 1), -- wie weeks.start (T66)
  data            jsonb not null,                   -- FsInstance[]
  -- Wie bei `weeks`: diese Bedingung ist zugleich der Index für beide
  -- Abfragewege (nach Versammlung, sortiert nach Kennung).
  unique (congregation_id, start)
);

-- Stand der Treffpunkt-Woche (15.10.2026) — derselbe Schutz wie
-- `weeks.updated_at` (T39): Wer schreibt, nennt den Stand, auf dem seine
-- Fassung beruht (`saveFsWeek`). Die Treffpunkte einer Woche sind **eine**
-- Liste; ohne Stand schrieb, wer mit einem älteren Stand schrieb, die
-- Änderung eines anderen an derselben Woche still zurück. Gesetzt vom
-- Trigger, nicht vom Client.
alter table public.fs_weeks
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists fs_weeks_touch_updated_at on public.fs_weeks;
create trigger fs_weeks_touch_updated_at
  before update on public.fs_weeks
  for each row execute function public.touch_updated_at();

-- Besuche des Dienstaufsehers bei den Predigtdienstgruppen (T120, Phase 2).
-- Gemessen am Buch „Organisiert, Jehovas Willen zu tun", Kap. 5 Abs. 36: je
-- Monat an einem Wochenende eine andere Gruppe; dabei leitet er die
-- Zusammenkünfte für den Predigtdienst. In der App wird der Besucher deshalb
-- Leiter der Treffpunkte der Gruppe (`fs_weeks`) — Zusage und Erinnerung laufen
-- darüber, nicht über diese Tabelle.
--
-- Eine Zeile je Besuch, kein Blob: So wie beim Grundplan (`fs_rules`) sind
-- Gruppe und Besucher Fremdschlüssel, und zwei Planer überschreiben sich nicht
-- gegenseitig. Die Woche ist ein Montag wie `weeks.start`, darf aber in der
-- Zukunft liegen, die noch nicht importiert ist — dann ist der Besuch
-- vorgemerkt und wird mit dem Import eingetragen.
create table if not exists public.gruppenbesuche (
  -- `text` wie bei `fs_rules`: Die Kennung vergibt der Client (`b<uuid>`).
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  woche           date not null check (extract(isodow from woche) = 1),
  grp             uuid not null,
  -- Der Besucher; null, wenn seine Person gelöscht wurde. Der Besuch bleibt
  -- dann stehen, und der Planer setzt einen anderen ein.
  person_id       uuid,
  created_at      timestamptz not null default now(),

  -- Dieselbe Gruppe nur einmal je Woche — zugleich der Index fürs Laden.
  unique (congregation_id, woche, grp),
  constraint gruppenbesuche_grp_fk foreign key (grp, congregation_id)
    references public.groups (id, congregation_id) on delete cascade,
  constraint gruppenbesuche_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (person_id)
);

-- Vorgemerkte öffentliche Vorträge aus dem Vortragsplan (T122). Der
-- Vortragskoordinator plant in einem eigenen Programm Monate voraus; die Woche
-- gibt es in der App erst mit ihrem Programm von jw.org. Bis dahin steht der
-- Vortrag hier und wird beim Anlegen der Woche eingetragen
-- (`neueWocheEinordnen`) — danach gehört er der Woche, und der nächste Import
-- räumt die Zeile ab.
--
-- **Von auswärtigen Rednern nur Name und Versammlung** (Vorgabe des
-- Betreibers, 12.10.2026): keine Telefonnummer, keine E-Mail. Die bleiben im
-- Planungsprogramm; die App liest dessen Datei auf dem Gerät und schickt nur
-- diese Spalten.
create table if not exists public.vortraege (
  -- `text` wie bei `gruppenbesuche`: Die Kennung vergibt der Client (`v<uuid>`).
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  woche           date not null check (extract(isodow from woche) = 1),
  redner          text not null check (redner <> ''),
  -- Heimatversammlung des Gastredners; leer beim eigenen Redner.
  versammlung     text not null default '',
  eigener         boolean not null default false,
  -- Der eigene Redner, wenn er über den Namen eindeutig zu finden war; null,
  -- wenn nicht oder wenn seine Person gelöscht wurde — dann zählt der Name.
  person_id       uuid,
  thema           text not null default '',
  lied            text not null default '' check (lied ~ '^[0-9]{0,3}$'),

  -- Ein Vortrag je Woche — zugleich der Index fürs Laden.
  unique (congregation_id, woche),
  constraint vortraege_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (person_id)
);

-- Vorgemerkte Termine der Versammlung (T242, 22.12.2026): Besuch des
-- Kreisaufsehers, Kongress, Gedächtnismahl. Sie stehen oft Monate vorher fest,
-- die Woche gibt es in der App erst mit ihrem Programm von jw.org. Bis dahin
-- steht der Termin hier: Alle sehen ihn auf dem Start, und beim Anlegen der
-- Woche wird er ihr Anlass (`neueWocheEinordnen`) — sonst besetzte „Übernehmen
-- und zuteilen" eine Kongresswoche wie jede andere. Danach gehört er der Woche;
-- die Zeile bleibt liegen und zählt nicht mehr (`kommendeAnlaesse`).
create table if not exists public.anlaesse (
  -- `text` wie bei `vortraege`: Die Kennung vergibt der Client (`a<uuid>`).
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  woche           date not null check (extract(isodow from woche) = 1),
  art             text not null check (art in ('co', 'mem', 'kongress')),
  -- Der Termin in dieser Woche. Der Besuch des Kreisaufsehers gilt der ganzen
  -- Woche und hat keinen.
  von             date,
  bis             date,
  zeit            text not null default '' check (zeit ~ '^([0-2][0-9]:[0-5][0-9])?$'),
  ort             text not null default '' check (char_length(ort) <= 200),

  -- Ein Anlass je Woche, wie an der Woche selbst — zugleich der Index fürs Laden.
  unique (congregation_id, woche),
  constraint anlaesse_in_der_woche check (von between woche and woche + 6),
  constraint anlaesse_ende_nach_anfang check (bis >= von)
);

-- Die Anwesenden einer Zusammenkunft (T152, 29.10.2026): im Saal gezählt und
-- per Video zugeschaltet. Eintragen dürfen, wer in dieser Zusammenkunft
-- Saalordner oder Zoom-Ordner ist, und wer zuteilt (`darf_anwesenheit`).
-- `null` heißt: noch nicht eingetragen — eine Zeile entsteht mit der ersten
-- Zahl. Wer zuletzt eingetragen hat, setzt der Trigger
-- (`anwesenheit_vermerken`), nicht der Client.
create table if not exists public.anwesenheit (
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  woche           date not null check (extract(isodow from woche) = 1),
  zusammenkunft   text not null check (zusammenkunft in ('mid', 'we')),
  saal            integer check (saal between 0 and 9999),
  video           integer check (video between 0 and 9999),
  person_id       uuid,
  updated_at      timestamptz not null default now(),

  -- Eine Zeile je Zusammenkunft — zugleich der Index fürs Laden.
  primary key (congregation_id, woche, zusammenkunft),
  constraint anwesenheit_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (person_id)
);

-- Tauschen statt absagen (T153, 29.10.2026): Wer einen Hilfsdienst hat, fragt
-- jemanden, der denselben Dienst an einem anderen Tag hat, ob sie tauschen.
-- Eine Zeile je **offener** Anfrage: Mit der Antwort — tauschen, ablehnen,
-- zurückziehen — ist sie weg. Geschrieben wird sie nur von der Edge Function
-- `tauschen`, die jede Regel prüft und beide Plätze auf einmal umschreibt.
--
-- `gibt_ab` und `nimmt` sind Aufgaben-Schlüssel (`helferKey`): der Platz, den
-- der Fragende abgibt, und der, den er dafür übernimmt. Je abgegebenem Platz
-- eine Anfrage — wer jemand anderen fragen will, zieht die erste zurück. `bis`
-- ist der frühere der beiden Tage; danach gibt es nichts mehr zu tauschen.
create table if not exists public.tausch_anfragen (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  -- Das Konto des Fragenden: Ihm gilt nach dem Tausch die Zusage des neuen Platzes.
  von_user        uuid not null references auth.users (id) on delete cascade,
  von_person      uuid not null,
  an_person       uuid not null,
  gibt_ab         text not null check (gibt_ab <> ''),
  nimmt           text not null check (nimmt <> '' and nimmt <> gibt_ab),
  bis             date not null,
  created_at      timestamptz not null default now(),

  unique (congregation_id, gibt_ab),
  -- Geht eine der beiden Personen, geht die Anfrage mit: Sie hat dann niemanden mehr.
  constraint tausch_anfragen_von_fk foreign key (von_person, congregation_id)
    references public.persons (id, congregation_id) on delete cascade,
  constraint tausch_anfragen_an_fk foreign key (an_person, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

-- „Nein, danke" auf ein Ersatzgesuch (1.11.2026): Das Blatt beim Öffnen der
-- App legt das Gesuch danach nicht mehr vor — auf jedem Gerät des Kontos. Für
-- ein paar Stunden stand die Antwort nur im Speicher des Geräts, und am Tablet
-- fragte das Blatt, was am Handy schon beantwortet war.
--
-- Eine Zeile je Konto, Platz (`task_key`, ein Hilfsdienst) und Absagendem:
-- Vergibt der Planer den Platz neu und sagt auch der Neue ab, ist das ein
-- neues Gesuch. Lesen und schreiben darf nur das Konto selbst — die Antwort
-- ändert für niemanden sonst etwas, gesucht wird weiter.
create table if not exists public.abgelehnte_gesuche (
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  task_key        text not null check (task_key <> ''),
  abgesagt_von    text not null,
  created_at      timestamptz not null default now(),
  primary key (congregation_id, user_id, task_key, abgesagt_von)
);

-- Trolleys (T121, Phase 7 — seit 14.10.2026; davor Stand und Schicht, siehe
-- „Entfernt" unten). „Man steht mit dem Trolley ja nur 15 Minuten an einem
-- Platz … was man eigentlich braucht, ist ein Terminplan, wo man sich
-- verabreden kann" (der Betreiber, 11.10.2026). Die Versammlung legt ihre
-- **Trolleys** an, mit dem Ort, an dem man sie abholt; wer das Trolley-Recht
-- hat (`persons.priv.zeugnis`), trägt sich ein — frei von 6 bis 22 Uhr in
-- halben Stunden, mit Partner oder allein mit „Partner gesucht". Niemand
-- plant, niemand sagt zu.
create table if not exists public.trolleys (
  -- `text` wie bei `fs_rules`: Die Kennung vergibt der Client (`t<uuid>`).
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  name            text not null check (btrim(name) <> ''),
  -- Wo man ihn abholt („Depot", „Königreichssaal").
  ort             text not null default '',
  -- Freiwillig, etwa „Schlüssel im Fach neben der Bühne".
  hinweis         text not null default '',
  created_at      timestamptz not null default now(),

  unique (id, congregation_id)                      -- Ziel der Verweise der Termine
);

create index if not exists trolleys_congregation_idx
  on public.trolleys (congregation_id);

-- Ein **Termin**: ein Trolley, ein Tag, eine Zeit — und eine oder zwei
-- Personen. Geschrieben wird er nur von der Edge Function `trolley`
-- (Eintragen, Dazukommen, Austragen): Sie prüft das Recht und sagt dem
-- Partner Bescheid. Ein Mitglied liest nur (Richtlinien unten).
create table if not exists public.trolley_termine (
  -- Die Kennung vergibt der Client (`r<uuid>`).
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  trolley_id      text not null,
  datum           date not null,
  -- Frei von 6 bis 22 Uhr in halben Stunden (`TROLLEY_ZEITEN` in
  -- `_shared/trolley.ts`), das Ende nach dem Anfang.
  von             time not null,
  bis             time not null,
  -- Wer eingetragen hat — oder geblieben ist, als der andere ging.
  person_id       uuid not null,
  -- Der Partner; leer heißt „Partner gesucht".
  partner_id      uuid,
  -- Die Person hat beide eingetragen („Jonas hat euch beide eingetragen") —
  -- nicht, wenn der Partner von selbst dazukam. Gilt nur mit Partner.
  gemeinsam       boolean not null default false,
  created_at      timestamptz not null default now(),

  constraint trolley_termine_zeit check (
    von >= time '06:00' and bis <= time '22:00' and von < bis
    and extract(minute from von) in (0, 30) and extract(minute from bis) in (0, 30)
    and extract(second from von) = 0 and extract(second from bis) = 0
  ),
  constraint trolley_termine_zwei check (partner_id is distinct from person_id),
  constraint trolley_termine_trolley_fk foreign key (trolley_id, congregation_id)
    references public.trolleys (id, congregation_id) on delete cascade,
  -- Geht die Person, geht ihr Termin mit.
  constraint trolley_termine_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade,
  -- Geht der Partner, sucht der andere wieder einen.
  constraint trolley_termine_partner_fk foreign key (partner_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (partner_id)
);

create index if not exists trolley_termine_congregation_idx
  on public.trolley_termine (congregation_id, datum);

-- Weitere Pläne (T120, Phase 5): Ankündigungen ohne Zuteilung — niemand
-- bestätigt etwas, niemand wird erinnert. Ein Plan ist ein Königreichssaal-
-- Plan: je Woche (oder je Monat, `takt`) eine Predigtdienstgruppe. Gemessen am Buch „Organisiert,
-- Jehovas Willen zu tun", Kap. 11 Abs. 10: „Im Allgemeinen wechseln sich die
-- Predigtdienstgruppen mit der Saalreinigung ab"; ein Ältester oder
-- Dienstamtgehilfe stellt dafür einen Plan auf.
-- Ein Plan beginnt als Entwurf; erst veröffentlicht sieht ihn die Versammlung.
create table if not exists public.plaene (
  -- `text` wie bei `fs_rules`: Die Kennung vergibt der Client (`p<uuid>`).
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  name            text not null default '',        -- die Worte des Planers, unübersetzt
  von             date not null,
  bis             date not null,
  entwurf         boolean not null default true,
  -- Wie oft die Gruppe wechselt: je Woche oder je Kalendermonat (4.10.2026).
  takt            text not null default 'woche' check (takt in ('woche', 'monat')),
  created_at      timestamptz not null default now(),

  check (bis >= von),
  unique (id, congregation_id)                     -- Ziel des Verweises aus plan_eintraege
);

-- Nachträglich (4.10.2026) — eine schon angelegte Tabelle bekommt ihn hier;
-- jeder bestehende Plan wechselt damit weiter wöchentlich.
alter table public.plaene
  add column if not exists takt text not null default 'woche' check (takt in ('woche', 'monat'));

create index if not exists plaene_congregation_idx
  on public.plaene (congregation_id, bis);

-- Ein Eintrag je Woche oder je Monat, nach dem Takt des Plans: die Gruppe
-- oder eine Person, `datum` ist der Montag bzw. der Monatserste. `aus`: Die
-- Spanne ist ausgelassen und gehört nicht mehr zum Plan. Fremdschlüssel und
-- Prüfung der Person stehen unter dem Aufräumen darunter.
create table if not exists public.plan_eintraege (
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  plan_id         text not null,
  datum           date not null,
  grp             uuid,
  person_id       uuid,
  aus             boolean not null default false,
  created_at      timestamptz not null default now(),

  constraint plan_eintraege_plan_fk foreign key (plan_id, congregation_id)
    references public.plaene (id, congregation_id) on delete cascade,
  constraint plan_eintraege_grp_fk foreign key (grp, congregation_id)
    references public.groups (id, congregation_id) on delete set null (grp)
);

-- Ein Platz je Woche — zugleich der Index fürs Laden.
create unique index if not exists plan_eintraege_woche
  on public.plan_eintraege (plan_id, datum);

-- Personen und Auslassen (31.10.2026, Betreiber: „einzelne Personen einzuplanen
-- und nicht nur Gruppen … Wochen/Monate auslassen können durch Löschen"). Eine
-- schon angelegte Tabelle bekommt die Spalten hier.
alter table public.plan_eintraege add column if not exists person_id uuid;
alter table public.plan_eintraege add column if not exists aus boolean not null default false;
-- Die Person; null, wenn sie gelöscht wurde — die Woche bleibt dann, offen,
-- wie bei einer gelöschten Gruppe.
alter table public.plan_eintraege drop constraint if exists plan_eintraege_person_fk;
alter table public.plan_eintraege
  add constraint plan_eintraege_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (person_id);
-- Eine Gruppe oder eine Person, nicht beide; ausgelassen keins von beiden.
alter table public.plan_eintraege drop constraint if exists plan_eintraege_wer;
alter table public.plan_eintraege
  add constraint plan_eintraege_wer check (
    (grp is null or person_id is null) and (not aus or (grp is null and person_id is null))
  );

-- Versand-Tagebuch der Erinnerungen: send-reminders trägt ein, wem es an
-- welchem Tag welche Art geschickt hat, und überspringt beim zweiten Lauf am
-- selben Tag die schon Erledigten — sonst käme dieselbe Push doppelt an.
--   kind: 'self'    persönliche Erinnerung an die eingeteilte Person
--         'planner' Sammelmeldung „nicht erreichbar" an die Planer
create table if not exists public.reminder_log (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  kind            text not null check (kind in ('self', 'planner', 'trolley')),
  sent_on         date not null default current_date,
  created_at      timestamptz not null default now(),
  unique (user_id, kind, sent_on)
);

-- Seit T121 (14.10.2026) auch die Erinnerung am Vortag eines Trolley-Termins
-- (`trolley`) — eine schon angelegte Tabelle bekommt die erweiterte Prüfung hier.
alter table public.reminder_log drop constraint if exists reminder_log_kind_check;
alter table public.reminder_log
  add constraint reminder_log_kind_check check (kind in ('self', 'planner', 'trolley'));

create index if not exists reminder_log_sent_on_idx
  on public.reminder_log (sent_on);

-- Versand-Tagebuch der Zuteilungen: `send-plan` trägt ein, welcher Platz mit
-- welchem Namen schon gemeldet wurde. „Plan senden" verschickt daraufhin nur,
-- was fehlt — ohne das schickte ein zweiter Druck nach einer kleinen
-- Nachbesserung allen dieselbe Nachricht erneut. Der Name statt der Person-Id
-- als Schlüssel, weil auch Plätze ohne `pid` vorkommen (Reinigungsgruppen, von
-- Hand eingetragener Text); teilt der Planer um, ist der Name ein anderer und
-- die neue Person erfährt es.
create table if not exists public.assignment_log (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  task_key        text not null,
  name            text not null,
  person_id       uuid,
  user_id         uuid references auth.users (id) on delete set null,
  sent_at         timestamptz not null default now(),
  -- Ein eigener Index auf (congregation_id, task_key) stand hier einmal und
  -- trug nichts bei: Diese Bedingung legt schon einen über
  -- (congregation_id, task_key, name) an, und Postgres nutzt dessen führende
  -- Spalten für dieselben Abfragen. Beide Leser filtern ohnehin nur nach
  -- `congregation_id`.
  unique (congregation_id, task_key, name),
  constraint assignment_log_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete set null (person_id)
);

-- Wer kein Konto hat, steht ohne `user_id` im Tagebuch: Erreicht hat ihn keine
-- Nachricht. Der Planer sagt es ihm selbst und hakt es in den Zusagen der
-- Woche ab (T121, Phase 5g) — wann, steht hier (`persoenlich_bescheid` unten).
alter table public.assignment_log
  add column if not exists persoenlich_at timestamptz;

-- Wann der Planer ihm die fertige Nachricht geteilt oder kopiert hat (T241) —
-- damit niemand zweimal schreibt, auch kein anderer Planer
-- (`nachricht_vermerken` unten). Der Haken darüber kommt erst mit der Antwort:
-- Er zählt wie eine Zusage.
alter table public.assignment_log
  add column if not exists nachricht_at timestamptz;

-- Das Tagebuch folgt einer Umbenennung (13.11.2026). Sein Schlüssel ist Platz
-- UND Name — „Plan senden", die Erinnerungen, der Haken „persönlich Bescheid
-- gesagt" und die App fragen alle so. Wurde jemand umbenannt, stand er danach
-- unter dem alten Namen im Tagebuch: Jeder seiner gemeldeten, noch
-- unbestätigten Plätze galt wieder als ungemeldet, und das nächste „Plan
-- senden" schickte ihm dieselbe Nachricht noch einmal. Die Woche zieht den
-- neuen Namen mit (`renameInWeeks` in der App); das Tagebuch schreibt kein
-- Konto, also zieht es hier nach — für jeden Weg, der eine Person umbenennt,
-- auch für die Wartungsskripte.
--
-- Zeilen ohne Person, die den alten Namen tragen, gehören ihr: Namen sind je
-- Versammlung eindeutig (`persons_name_eindeutig`), und jeder Leser ordnet sie
-- über den Namen zu. Vor dem Umbenennen fällt weg, was sonst an der
-- Eindeutigkeit (Platz, Name) scheiterte — eine zweite eigene Zeile zum selben
-- Platz (die jüngste bleibt) und die Zeile eines früheren Namensvetters, der an
-- diesem Platz schon unter dem neuen Namen stand.
create or replace function public.tagebuch_umbenennen()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  alt text := btrim(old.fn || ' ' || old.ln);
  neu text := btrim(new.fn || ' ' || new.ln);
begin
  if neu = alt or neu = '' or alt = '' then
    return new;
  end if;
  delete from public.assignment_log weg
   using public.assignment_log bleibt
   where weg.congregation_id = new.congregation_id
     and (weg.person_id = new.id or (weg.person_id is null and weg.name = alt))
     and bleibt.congregation_id = weg.congregation_id
     and bleibt.task_key = weg.task_key
     and (bleibt.person_id = new.id or (bleibt.person_id is null and bleibt.name = alt))
     and (bleibt.sent_at, bleibt.id) > (weg.sent_at, weg.id);
  delete from public.assignment_log weg
   using public.assignment_log eigene
   where weg.congregation_id = new.congregation_id
     and weg.name = neu
     and weg.person_id is distinct from new.id
     and eigene.congregation_id = weg.congregation_id
     and eigene.task_key = weg.task_key
     and (eigene.person_id = new.id or (eigene.person_id is null and eigene.name = alt));
  update public.assignment_log
     set name = neu, person_id = new.id
   where congregation_id = new.congregation_id
     and (person_id = new.id or (person_id is null and name = alt));
  return new;
end;
$$;

revoke all on function public.tagebuch_umbenennen() from public;
revoke all on function public.tagebuch_umbenennen() from anon, authenticated;

drop trigger if exists persons_tagebuch_umbenennen on public.persons;
create trigger persons_tagebuch_umbenennen
  after update of fn, ln on public.persons
  for each row execute function public.tagebuch_umbenennen();

-- Anmelde-Links (T121, Phase 8): Ein Kennwort gibt es nicht mehr. Wer in die
-- App soll, bekommt vom Admin einen Link — per Nachricht oder auf einem Zettel mit
-- QR-Code und einem Code zum Eintippen (`send-invite` stellt aus, `anmelden`
-- löst ein). **Eine Zeile je Person**: Ein neuer Link ersetzt den alten sofort.
-- Er gilt mehrfach (Handy und Tablet), bis `gueltig_bis` (ein Jahr, bis zum
-- 31.10.2026 waren es 30 Tage — `LINK_TAGE`).
--
-- Token und Code stehen nur als SHA-256 da (`_shared/anmeldung.ts`), und auch
-- die sieht kein Client: Die Spalten sind für die App gesperrt (unten). Die
-- 40 Bit des Codes hielten einem Angriff auf die Prüfsumme nicht lange stand.
--
-- Das Konto selbst entsteht erst bei der ersten Anmeldung — „angemeldet" heißt
-- weiter: Es gibt eine `members`-Zeile.
create table if not exists public.anmelde_links (
  person_id       uuid primary key,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  token_hash      text not null unique,
  code_hash       text not null unique,
  gueltig_bis     timestamptz not null,
  erstellt_at     timestamptz not null default now(),
  -- Zuletzt per E-Mail verschickt. Die App schickt keine Mails mehr; die Spalte
  -- bleibt leer, die Ansicht des Admins zeigt dann `erstellt_at`.
  gesendet_at     timestamptz,
  -- Zuletzt zum Anmelden benutzt.
  benutzt_at      timestamptz,

  constraint anmelde_links_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

create index if not exists anmelde_links_congregation_idx
  on public.anmelde_links (congregation_id);

-- Einmal-Codes fürs nächste Gerät: im Profil eines angemeldeten Kontos
-- erzeugt (`anmelden`, `aktion: 'einmalcode'`), kurz gültig und nur einmal
-- einzulösen — wer ihn über die Schulter sieht, hat danach nichts in der Hand.
-- Eine Zeile je Person: Ein neuer ersetzt den alten. Wie bei `anmelde_links`
-- steht der Code nur als SHA-256 da, und kein Client darf die Tabelle lesen
-- oder schreiben (unten).
create table if not exists public.anmelde_einmalcodes (
  person_id       uuid primary key,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  code_hash       text not null unique,
  gueltig_bis     timestamptz not null,

  constraint anmelde_einmalcodes_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

-- Das Kalender-Abo: je Person ein geheimer Link, den die Kalender-App
-- abonniert (Function `kalender`). Wie bei `anmelde_links` steht der Link nur
-- als SHA-256 da; ein neuer ersetzt den alten, und kein Client darf die Tabelle
-- lesen oder schreiben (unten) — den Stand des eigenen Abos fragt die App über
-- die Function. `sprache` ist die der App beim Ausstellen: In ihr stehen die
-- Texte im Kalender. `abgerufen_at` setzt jeder Abruf — daran sieht das
-- Profil, ob das Abo trägt.
create table if not exists public.kalender_abos (
  person_id       uuid primary key,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  token_hash      text not null unique,
  sprache         text not null default 'de' check (sprache ~ '^[a-z]{2}$'),
  erstellt_at     timestamptz not null default now(),
  abgerufen_at    timestamptz,

  constraint kalender_abos_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

create index if not exists kalender_abos_congregation_idx
  on public.kalender_abos (congregation_id);

-- Die Planer-Notiz: ein freier Hinweis an einer Person, den das Zuteilen unter
-- ihrem Namen zeigt („Fährt nur mit dem Bus"). Lesen und schreiben dürfen nur
-- Admin und Planer (unten) — die Person selbst und die übrige Versammlung
-- nicht. Deshalb eine eigene Tabelle statt einer Spalte an `persons`: Die liest
-- die ganze Versammlung, und eine Richtlinie wählt Zeilen, keine Spalten. Eine
-- leere Notiz ist keine Zeile.
create table if not exists public.planer_notizen (
  person_id       uuid primary key,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  notiz           text not null check (btrim(notiz) <> '' and char_length(notiz) <= 500),

  constraint planer_notizen_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

create index if not exists planer_notizen_congregation_idx
  on public.planer_notizen (congregation_id);

-- Einschränkungen: woran sich „Automatisch" bei einer Person hält — nur alle so
-- viele Wochen (`alle_wochen`, gezählt ab der Woche mit dem Montag `ab_woche`),
-- nur unter der Woche oder nur am Wochenende. Leer heißt ohne Grenze, und eine
-- Zeile ganz ohne gibt es nicht. Wer von Hand zuteilt, darf trotzdem: Hier steht
-- eine Regel für die Automatik, kein Verbot. Eigene Tabelle aus demselben Grund
-- wie die Planer-Notiz: Warum jemand nur jede dritte Woche kann, geht die
-- Versammlung nichts an.
--
-- `wochen` (gerade oder ungerade) gilt nicht mehr; die Migration
-- `wochen-rhythmus` hat umgerechnet, was darin stand. Stände der App von davor
-- fragen beim Laden noch nach der Spalte und kämen ohne sie nicht hoch — sie
-- fällt erst, wenn kein Gerät mehr einen solchen Stand hat. Mit ihr fällt still
-- auch `einschraenkungen_nicht_leer`: Die Bedingung gehört danach neu angelegt.
create table if not exists public.einschraenkungen (
  person_id       uuid primary key,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  wochen          text check (wochen in ('gerade', 'ungerade')),
  zusammenkunft   text check (zusammenkunft in ('mid', 'we')),
  alle_wochen     smallint check (alle_wochen between 2 and 52),
  ab_woche        date check (extract(isodow from ab_woche) = 1),

  constraint einschraenkungen_nicht_leer check (alle_wochen is not null or zusammenkunft is not null or wochen is not null),
  constraint einschraenkungen_rhythmus check ((alle_wochen is null) = (ab_woche is null)),
  constraint einschraenkungen_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

create index if not exists einschraenkungen_congregation_idx
  on public.einschraenkungen (congregation_id);

-- Zwei Personen, von denen „Automatisch" in einer Zusammenkunft höchstens eine
-- einteilt — Eltern, von denen einer bei den Kindern bleibt. Die Regel
-- gilt für beide und steht einmal da, die kleinere Kennung zuerst: Zweimal
-- gespeichert (A mit B, B mit A), bliebe beim Entfernen die andere Hälfte
-- stehen. Geht eine der beiden Personen, geht das Paar mit ihr.
create table if not exists public.nicht_zusammen (
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  person_a        uuid not null,
  person_b        uuid not null,

  primary key (person_a, person_b),
  constraint nicht_zusammen_geordnet check (person_a < person_b),
  constraint nicht_zusammen_a_fk foreign key (person_a, congregation_id)
    references public.persons (id, congregation_id) on delete cascade,
  constraint nicht_zusammen_b_fk foreign key (person_b, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

create index if not exists nicht_zusammen_congregation_idx
  on public.nicht_zusammen (congregation_id);
create index if not exists nicht_zusammen_b_idx
  on public.nicht_zusammen (person_b);

-- Fehlgeschlagene Anmeldeversuche mit einem Code — die Bremse gegen Raten
-- (`anmelden`): je Absender und insgesamt eine Grenze je Stunde. Nur die
-- Function liest und schreibt; ältere Zeilen räumt sie selbst ab.
create table if not exists public.anmelde_fehlversuche (
  id  bigint generated always as identity primary key,
  ip  text not null,
  at  timestamptz not null default now()
);

create index if not exists anmelde_fehlversuche_at_idx
  on public.anmelde_fehlversuche (at);

-- **Ein Versuch, ein Schritt**: zählen und eintragen unter einer Sperre. Erst
-- lesen und danach eintragen ließe gleichzeitig geschickte Codes alle an der
-- Zählung vorbei, bevor einer stand. So bucht jeder Versuch seine Zeile vorab;
-- war der Code richtig, nimmt die Function sie wieder heraus. Zurück kommt die
-- Kennung der Zeile, oder nichts, wenn die Grenze erreicht ist (je Absender
-- oder insgesamt).
create or replace function public.anmelde_versuch(p_ip text, p_je_absender integer, p_gesamt integer)
returns table (id bigint)
language plpgsql
set search_path = public
as $$
declare
  seit constant timestamptz := now() - interval '1 hour';
begin
  perform pg_advisory_xact_lock(hashtextextended('anmelde_versuch', 0));
  if (select count(*) from public.anmelde_fehlversuche f where f.ip = p_ip and f.at >= seit) >= p_je_absender
     or (select count(*) from public.anmelde_fehlversuche f where f.at >= seit) >= p_gesamt then
    return;
  end if;
  -- Was älter als ein Tag ist, zählt nirgends mehr.
  delete from public.anmelde_fehlversuche f where f.at < now() - interval '1 day';
  return query insert into public.anmelde_fehlversuche (ip) values (p_ip) returning anmelde_fehlversuche.id;
end $$;

revoke all on function public.anmelde_versuch(text, integer, integer) from public;
revoke all on function public.anmelde_versuch(text, integer, integer) from anon, authenticated;
grant execute on function public.anmelde_versuch(text, integer, integer) to service_role;

-- **„Zugang erneuern" nimmt auch ein Kennwort weg.** Ein Konto mit Sitzung kann
-- sich bei Supabase Auth selbst ein Kennwort geben (`PUT /auth/v1/user`), und
-- die Anmeldung mit Adresse und Kennwort ist im Projekt an — die
-- Mitgliedsrechte-Probe meldet sich so an. Wer eine Sitzung gestohlen hat, käme
-- mit einem so gesetzten Kennwort auch nach dem Erneuern wieder hinein. Die
-- Function `anmelden` ruft das hier beim Sperren mit auf, neben Link und
-- Einmal-Code. Über die Admin-Schnittstelle von Auth ginge es nicht schonend:
-- Ein neues Kennwort meldet dort jedes Gerät ab, auch das, das gerade erneuert.
-- Leer heißt für Auth „kein Kennwort"; die Anmeldung per Link braucht keins.
create or replace function public.kennwort_entfernen(konto uuid)
returns void
language sql security definer
set search_path = public
as $$
  update auth.users set encrypted_password = '' where id = konto;
$$;

revoke all on function public.kennwort_entfernen(uuid) from public;
revoke all on function public.kennwort_entfernen(uuid) from anon, authenticated;
grant execute on function public.kennwort_entfernen(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Fehlermeldungen von den Geräten (T171)
-- ---------------------------------------------------------------------------
-- Fehler bei den Nutzern sah bis zum 7.11.2026 niemand: `ErrorBoundary` und
-- `NachladeGrenze` schrieben in die Konsole des Geräts, ein `error` oder
-- `unhandledrejection` außerhalb davon verpuffte. Bekannt wurde nur, was der
-- Betreiber selbst bemerkte.
--
-- **Was hier NICHT steht:** keine Konto-Id, keine Person-Id, keine Eingaben.
-- Eine Meldung ist bloß eine Zeichenkette — und auch die kann tragen, was
-- jemand getippt hat, deshalb ist sie gekürzt und die Länge in der Datenbank
-- begrenzt. Die Versammlung steht dabei, weil Rechte und Aufbewahrung an ihr
-- hängen; wer gemeldet hat, bleibt offen. Für die Suche genügt der Stand der
-- App und der Bildschirm.
create table if not exists public.geraete_fehler (
  id              uuid primary key default gen_random_uuid(),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  at              timestamptz not null default now(),
  -- `__BUILD_ID__` — ohne den Stand ist eine Meldung nicht zuzuordnen.
  stand           text not null default '' check (length(stand) <= 40),
  -- Der Screen (`state.screen`), nicht die Adresse: Die trägt Kennungen.
  bildschirm      text not null default '' check (length(bildschirm) <= 40),
  art             text not null check (art in ('fehler', 'versprechen', 'grenze', 'nachladen')),
  meldung         text not null check (length(meldung) <= 300),
  -- Gekürzt und ohne Adressparameter: In einem `#go=…` stünde eine Aufgaben-Id.
  stapel          text not null default '' check (length(stapel) <= 1200),
  -- Familie und Hauptversion, nicht die ganze Browserkennung — die ist ein
  -- Fingerabdruck und sagt über den Fehler nichts mehr aus.
  browser         text not null default '' check (length(browser) <= 60)
);

create index if not exists geraete_fehler_at_idx
  on public.geraete_fehler (congregation_id, at desc);

-- **Die Bremse, die einen Neuladen-Kreis übersteht.**
--
-- Die App meldet Gleiches nur einmal je Sitzung und höchstens einige Male je
-- Stunde (`src/lib/fehler-melden.ts`). Beides steht im Speicher des Tabs —
-- und genau der ist weg, wenn ein Fehler zum Neuladen führt und die Seite
-- danach wieder scheitert. Ein solcher Kreis schriebe ohne diese Bremse
-- endlos.
--
-- `security definer`, und das ist hier nicht Bequemlichkeit: Ein Verkündiger
-- darf diese Tabelle nicht lesen (Richtlinie unten). Zählte der Trigger mit
-- seinen Rechten, käme immer 0 heraus und die Bremse griffe nie.
--
-- Abgewiesen wird **still** (`return null` überspringt die Zeile): Das Melden
-- eines Fehlers darf nie selbst einen Fehler auslösen — die App stünde sonst
-- im Kreis, den sie gerade melden wollte.
create or replace function public.geraete_fehler_bremse()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  n integer;
begin
  select count(*) into n
    from public.geraete_fehler
   where congregation_id = new.congregation_id
     and at >= now() - interval '1 hour';
  if n >= 30 then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists geraete_fehler_bremsen on public.geraete_fehler;
create trigger geraete_fehler_bremsen
  before insert on public.geraete_fehler
  for each row execute function public.geraete_fehler_bremse();

-- ---------------------------------------------------------------------------
-- RLS-Hilfsfunktionen (security definer, um Rekursion über members zu vermeiden)
-- ---------------------------------------------------------------------------

create or replace function public.my_congregation_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select congregation_id from public.members where user_id = auth.uid()
$$;

-- Ist der aktuelle Nutzer Admin (`members.admin`)? Bis E4 (8.11.2026) hieß die
-- Funktion `is_planner()`.
create or replace function public.ist_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(
    (select admin from public.members where user_id = auth.uid()),
    false
  )
$$;

-- Eigene Person des angemeldeten Kontos (members.person_id) — oder NULL, wenn
-- das Konto noch keiner Person zugeordnet ist. Grundlage dafür, dass jemand
-- seine eigenen Daten auch dann pflegen darf, wenn ein Import sie angelegt hat
-- (absences ohne user_id).
create or replace function public.my_person_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select person_id from public.members where user_id = auth.uid()
$$;

-- Darf der aktuelle Nutzer planen — als Admin (`members.admin`) oder als
-- Planer (`members.zuteiler`)? Der Planer plant alles wie der Admin: Wochen,
-- Treffpunkte samt Grundplan, Gruppenbesuche, Weitere Pläne („ein planer plant
-- ja schließlich die woche"), und er pflegt die Personen. Einstellungen,
-- Rechte und Konten bleiben beim Admin (`ist_admin()`, `persons_pruefen`).
create or replace function public.darf_zuteilen()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(
    (select admin or zuteiler from public.members where user_id = auth.uid()),
    false
  )
$$;

-- Die Gruppen, die der aktuelle Nutzer als Aufseher oder Gehilfe leitet —
-- leer, wenn keine. Damit beschränkt die Datenbank selbst auf die eigene
-- Gruppe; bis zum 4.10.2026 tat das nur die App.
create or replace function public.eigene_gruppen()
returns uuid[]
language sql stable security definer
set search_path = public
as $$
  select coalesce(array_agg(g.id), '{}')
  from public.groups g
  join public.members m on m.congregation_id = g.congregation_id
  where m.user_id = auth.uid()
    and m.person_id is not null
    and (g.overseer_id = m.person_id or g.assistant_id = m.person_id)
$$;

-- Ist der aktuelle Nutzer Aufseher oder Gehilfe irgendeiner Predigtdienstgruppe?
-- Sie dürfen die Treffpunkte ihrer Gruppe pflegen, ohne Admin zu sein; welche
-- Gruppe, sagt `eigene_gruppen()`.
create or replace function public.is_group_overseer()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.groups g
    join public.members m on m.congregation_id = g.congregation_id
    where m.user_id = auth.uid()
      and m.person_id is not null
      and (g.overseer_id = m.person_id or g.assistant_id = m.person_id)
  )
$$;

-- Sieht die eigene Person diesen Plan (Weitere Pläne, T120 Phase 5)? Admin und
-- Planer alles — auch den Entwurf, denn sie planen ihn —, sonst die ganze
-- Versammlung, was veröffentlicht ist. Bis zum 4.10.2026 stand hier dazu „Familien reihum": nur,
-- wer selbst oder mit seinem Haushalt als Gastgeber darin stand.
--
-- `security definer`, weil die Prüfung `plaene` liest — dieselbe Tabelle,
-- deren Richtlinie sie ist (`plaene_select`). Eine Richtlinie, die ihre eigene
-- Tabelle abfragt, liefe in die Rekursion.
create or replace function public.plan_sichtbar(plan text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.darf_zuteilen() or exists (
    select 1
      from public.plaene p
     where p.id = plan
       and p.congregation_id = public.my_congregation_id()
       and not p.entwurf
  )
$$;

-- ---------------------------------------------------------------------------
-- Personen: was der Planer an ihnen nicht ändern darf
-- ---------------------------------------------------------------------------
-- Personen pflegen Admin und Planer (`persons_write`). Beim Admin bleiben die
-- Rechte und die Konten: Eine Richtlinie sieht nur „Zeile geändert", deshalb
-- vergleicht dieser Trigger alt und neu.
--
--  - **Rechte vormerken** (`admin_vorgemerkt`, `zuteiler_vorgemerkt`) nur der
--    Admin. Die Function `anmelden` übernimmt die Vormerkung bei der ersten
--    Anmeldung ins Konto — ein Planer, der sie setzte, machte einen anderen
--    (oder über eine neue Person sich selbst) zum Admin.
--  - **Eine Person mit Konto entfernen** nur der Admin. Mit ihr ginge sonst ein
--    Konto, das der Planer weder sieht noch verwaltet, ohne Person weiter in
--    die Versammlung — oder das des Admins verlöre seine Person.
--
-- Ohne angemeldeten Nutzer (Wartungsskripte mit dem Dienstschlüssel) prüft er
-- nichts. `security definer`, weil er `members` liest.
create or replace function public.persons_pruefen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  alt public.persons;
begin
  if auth.uid() is null or public.ist_admin() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    -- Ein Upsert kommt als INSERT an: verglichen wird mit der bestehenden
    -- Zeile, sonst prallte ein unverändert mitgeschicktes Recht ab.
    select * into alt from public.persons p where p.id = new.id;
    if (new.admin_vorgemerkt and not coalesce(alt.admin_vorgemerkt, false))
       or (new.zuteiler_vorgemerkt and not coalesce(alt.zuteiler_vorgemerkt, false)) then
      raise exception 'rechte-beim-admin' using errcode = '42501';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.admin_vorgemerkt is distinct from old.admin_vorgemerkt
       or new.zuteiler_vorgemerkt is distinct from old.zuteiler_vorgemerkt then
      raise exception 'rechte-beim-admin' using errcode = '42501';
    end if;
  elsif exists (select 1 from public.members m where m.person_id = old.id) then
    raise exception 'konto-beim-admin' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

revoke all on function public.persons_pruefen() from public;
revoke all on function public.persons_pruefen() from anon, authenticated;

drop trigger if exists persons_pruefen on public.persons;
create trigger persons_pruefen
  before insert or update or delete on public.persons
  for each row execute function public.persons_pruefen();

-- **Mit der Person geht ihr Konto** — auch eines, das der Löschende noch nicht
-- kennt: Löst jemand seinen Link ein, während beim Admin der alte Stand offen
-- ist, bliebe sonst ein Konto ohne Person mit seinen Rechten stehen. Das
-- eigene Konto bleibt (`members_delete`), damit auch der letzte Admin.
--
-- Nur wenn ein Admin angemeldet ist: Der Planer löscht keine Person mit Konto
-- (`persons_pruefen`), und die Wartungsskripte ersetzen Personen mit dem
-- Dienstschlüssel und verknüpfen die Konten danach neu. `before`, weil der
-- Fremdschlüssel `members.person_id` nach dem Löschen schon geleert hat.
create or replace function public.person_nimmt_konto_mit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.ist_admin() then
    delete from public.members m
     where m.person_id = old.id and m.congregation_id = old.congregation_id and m.user_id <> auth.uid();
  end if;
  return old;
end $$;

revoke all on function public.person_nimmt_konto_mit() from public;
revoke all on function public.person_nimmt_konto_mit() from anon, authenticated;

drop trigger if exists persons_konto_mitnehmen on public.persons;
create trigger persons_konto_mitnehmen
  before delete on public.persons
  for each row execute function public.person_nimmt_konto_mit();

-- **Wer die Gruppe wechselt, ist in der alten weder Aufseher noch Gehilfe** —
-- er gehört ihr nicht mehr an, und man leitet keine Gruppe, in der man nicht
-- ist. In der Gruppe, der er jetzt angehört, bleiben seine Ämter. Dasselbe
-- rechnet die App (`aemterBeenden`) für ihre Anzeige; geschrieben wird es
-- hier, weil die Gruppen nur der Admin ändert, die Person aber auch der
-- Planer. `security definer` aus demselben Grund.
create or replace function public.aemter_beenden()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.groups g
     set overseer_id  = case when g.overseer_id  = new.id then null else g.overseer_id  end,
         assistant_id = case when g.assistant_id = new.id then null else g.assistant_id end
   where g.congregation_id = new.congregation_id
     and g.id is distinct from new.grp
     and (g.overseer_id = new.id or g.assistant_id = new.id);
  return null;
end $$;

revoke all on function public.aemter_beenden() from public;
revoke all on function public.aemter_beenden() from anon, authenticated;

drop trigger if exists persons_aemter_beenden on public.persons;
create trigger persons_aemter_beenden
  after update of grp on public.persons
  for each row when (old.grp is distinct from new.grp)
  execute function public.aemter_beenden();

-- ---------------------------------------------------------------------------
-- Treffpunkte: wer was an einer Woche ändern darf (4.10.2026, 15.10.2026)
-- ---------------------------------------------------------------------------
-- Die Treffpunkte einer Woche liegen als **eine** Liste in `fs_weeks.data`.
-- Schreiben dürfen Admin, Planer und Gruppenaufseher (Richtlinie unten) — aber
-- nicht dasselbe:
--
--  - Admin und Planer alles (der Planer seit dem 15.10.2026; bis dahin nur den
--    Leiter);
--  - der Gruppenaufseher (oder Gehilfe) die Treffpunkte **seiner** Gruppe
--    ganz: Zeit, Ort, hinzufügen, entfernen, Leiter.
--
-- Eine Richtlinie sieht nur „Zeile geändert"; deshalb vergleicht dieser
-- Trigger alt und neu. Bis zum 4.10.2026 beschränkte allein die App den
-- Gruppenaufseher auf seine Gruppe — die Datenbank ließ jede zu.

-- Die Treffpunkte, die nicht zu den eigenen Gruppen gehören (Versammlungs-
-- treffpunkte eingeschlossen), nach Kennung geordnet.
--
-- Die Person-Id des Leiters (`lpid`) zählt hier nicht: Die App bindet beim
-- Laden Leiternamen an ihre Person (`fsLeiterBinden`) und schreibt diese
-- Bindung mit, sobald sie eine Woche speichert — sonst scheiterte jede Änderung
-- eines Aufsehers an einer Woche, in der irgendwo ein Leiter noch ohne Id
-- steht. Welche Änderung der Id erlaubt ist, prüft `fs_fremde_bindung_ok`.
drop function if exists public.fs_fremde(jsonb, uuid[], boolean);
create or replace function public.fs_fremde(insts jsonb, eigene uuid[])
returns jsonb
language sql immutable
set search_path = public
as $$
  select coalesce(jsonb_agg(e.i - 'lpid' order by e.i ->> 'id'), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(insts) = 'array' then insts else '[]'::jsonb end) as e(i)
  where e.i ->> 'grp' is null or not ((e.i ->> 'grp') = any (eigene::text[]))
$$;

-- **An fremden Treffpunkten nur die Bindung „leer → Id"** — und nur an die
-- Person, die so heißt wie der Leiter (`fsLeiterBinden`). Jede andere Änderung
-- der Id ist eine Umbesetzung: Über `lpid` entscheidet `task_gehoert_mir`, wem
-- die Leitung gehört. Ohne diese Prüfung setzte ein Gruppenaufseher an einem
-- fremden Treffpunkt die eigene Id ein — der Name bliebe, und die Zusage dazu
-- gälte als seine.
create or replace function public.fs_fremde_bindung_ok(vorher jsonb, nachher jsonb, eigene uuid[], cong uuid)
returns boolean
language sql stable
set search_path = public
as $$
  select not exists (
    select 1
      from jsonb_array_elements(case when jsonb_typeof(vorher) = 'array' then vorher else '[]'::jsonb end) as a(i)
      join jsonb_array_elements(case when jsonb_typeof(nachher) = 'array' then nachher else '[]'::jsonb end) as b(i)
        on b.i ->> 'id' = a.i ->> 'id'
     where (a.i ->> 'grp' is null or not ((a.i ->> 'grp') = any (eigene::text[])))
       and (b.i ->> 'lpid') is distinct from (a.i ->> 'lpid')
       and not (
         a.i ->> 'lpid' is null
         and exists (
           select 1 from public.persons p
            where p.congregation_id = cong
              and p.id::text = b.i ->> 'lpid'
              and btrim(p.fn || ' ' || p.ln) = b.i ->> 'leader'
         )
       )
  )
$$;

-- Ohne angemeldeten Nutzer schreibt die Service-Role (Edge Function,
-- Wartungsskript) — die prüft selbst. Admin und Planer dürfen alles. Ein
-- Upsert kommt als INSERT an, auch wenn die Woche schon besteht; verglichen
-- wird dann mit der bestehenden.
--
-- **Die Woche bleibt, wo sie ist.** Verglichen wird die Zeile mit sich selbst,
-- und das trägt nur, solange sie dieselbe Woche bleibt. Verschöbe der
-- Gruppenaufseher sie auf einen anderen Montag, wäre an keinem fremden
-- Treffpunkt etwas „geändert" — und an ihre Stelle legte er eine neue Zeile, in
-- der die Treffpunkte der anderen fehlen. Montag und Versammlung der Zeile
-- wechselt deshalb nur, wer alles darf.
create or replace function public.fs_weeks_pruefen()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  vorher jsonb;
  eigene uuid[];
begin
  if auth.uid() is null or public.darf_zuteilen() then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.start <> old.start or new.congregation_id <> old.congregation_id then
      raise exception 'woche-bleibt' using errcode = '42501';
    end if;
    vorher := old.data;
  else
    select f.data into vorher
      from public.fs_weeks f
     where f.congregation_id = new.congregation_id and f.start = new.start;
  end if;
  eigene := public.eigene_gruppen();
  if public.fs_fremde(coalesce(vorher, '[]'::jsonb), eigene)
       is distinct from public.fs_fremde(new.data, eigene)
     or not public.fs_fremde_bindung_ok(coalesce(vorher, '[]'::jsonb), new.data, eigene, new.congregation_id) then
    raise exception 'nur-eigene-gruppe' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists fs_weeks_pruefen on public.fs_weeks;
create trigger fs_weeks_pruefen
  before insert or update on public.fs_weeks
  for each row execute function public.fs_weeks_pruefen();

-- Gruppenbesuche plant der Planer seit dem 15.10.2026 ganz, wie der Admin
-- (`gruppenbesuche_write`). Bis dahin wechselte er nur den Besucher, und ein
-- Trigger wies jede andere Änderung ab — beide sind fort.
drop trigger if exists gruppenbesuche_pruefen on public.gruppenbesuche;
drop function if exists public.gruppenbesuche_pruefen();

-- **Ein Trolley-Termin hält, was die App verspricht** (T121, Phase 7): Der
-- Trolley ist zu der Zeit frei, niemand steht zur selben Zeit zweimal
-- irgendwo, und mit dem Trolley geht nur, wer das Recht dazu hat. Die Function
-- `trolley` prüft dasselbe vorher (`_shared/trolley.ts`) und nennt den Grund;
-- hier steht es ein zweites Mal, weil zwei, die gleichzeitig dieselbe Zeit
-- wollen, beide an ihrer Prüfung vorbeikämen.
--
-- **Das Recht prüft die Datenbank nur bei einem angemeldeten Konto.** Mit dem
-- Dienstschlüssel schreiben die Function, die es selbst prüft, und die
-- Wartungsskripte: Eine Sicherung enthält Termine von Personen, die das Recht
-- inzwischen nicht mehr haben, und muss sich zurückspielen lassen.
--
-- Die Sperre ist der Kern — eine je Versammlung und Tag, nicht je Trolley:
-- Mit ihr wartet der Zweite, sieht danach den Ersten und wird abgewiesen, ob
-- er denselben Trolley will oder dieselbe Person an einem anderen einträgt.
-- Eine Sperre auf der Zeile des Trolleys ordnete nur das Erste; zwei, die
-- Simon zugleich an zwei Trolleys eintragen, kämen beide durch.
--
-- **Geändert wird nur, wer dabei ist.** Austragen lässt den anderen stehen,
-- Dazukommen setzt den Partner, und ein gelöschter Partner wird leer
-- (Fremdschlüssel). Trolley, Tag und Zeit bleiben; wer anders will, trägt
-- sich aus und neu ein. Geprüft wird beim Ändern deshalb nur, wer neu
-- dazukommt — ein Austragen darf nie daran scheitern, dass dem Bleibenden
-- inzwischen das Recht fehlt.
create or replace function public.trolley_termin_pruefen()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  neu uuid[];
begin
  if tg_op = 'INSERT' then
    neu := array_remove(array[new.person_id, new.partner_id], null);
  else
    if new.trolley_id <> old.trolley_id or new.datum <> old.datum
       or new.von <> old.von or new.bis <> old.bis then
      raise exception 'trolley_unveraenderlich' using errcode = 'check_violation';
    end if;
    -- Neu ist, wer vorher nicht dabei war — beim Dazukommen der Partner.
    neu := array_remove(array[
      case when new.person_id in (old.person_id, old.partner_id) then null else new.person_id end,
      case when new.partner_id in (old.person_id, old.partner_id) then null else new.partner_id end
    ], null);
    if cardinality(neu) = 0 then
      return new;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('trolley|' || new.congregation_id || '|' || new.datum, 0));

  if tg_op = 'INSERT' and exists (
    select 1 from public.trolley_termine t
     where t.trolley_id = new.trolley_id and t.congregation_id = new.congregation_id
       and t.datum = new.datum and t.von < new.bis and new.von < t.bis
  ) then
    raise exception 'trolley_belegt' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.trolley_termine t
     where t.congregation_id = new.congregation_id and t.id <> new.id
       and t.datum = new.datum and t.von < new.bis and new.von < t.bis
       and (t.person_id = any (neu) or t.partner_id = any (neu))
  ) then
    raise exception 'trolley_doppelt' using errcode = 'check_violation';
  end if;
  if auth.uid() is not null and exists (
    select 1 from unnest(neu) as wer
     where not exists (
       select 1 from public.persons p
        where p.id = wer and p.congregation_id = new.congregation_id
          and coalesce((p.priv ->> 'zeugnis')::boolean, false)
     )
  ) then
    raise exception 'trolley_ohne_recht' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

drop trigger if exists trolley_termine_pruefen on public.trolley_termine;
create trigger trolley_termine_pruefen
  before insert or update on public.trolley_termine
  for each row execute function public.trolley_termin_pruefen();

-- Name der eigenen Person — wie `displayName()` in der App: Vor- und Nachname.
-- Gebraucht für Plätze, die nur einen Namen tragen und keine Person-Id: Ein
-- Import ordnet einen mehrdeutigen Namen bewusst keiner Person zu, und von
-- Hand eingetragener Text hat gar keine.
--
-- **Seit T110 ist dieser Rückfall eindeutig.** Solange zwei Personen gleich
-- heißen konnten, war genau er die Lücke in der Bestätigungs-Richtlinie: Wer
-- „Paul Beispiel" hieß, durfte die namenlosen Plätze des anderen Paul Beispiel
-- bestätigen. `persons_name_eindeutig` schließt sie.
create or replace function public.mein_anzeigename()
returns text
language sql stable security definer
set search_path = public
as $$
  select btrim(p.fn || ' ' || p.ln)
    from public.persons p
   where p.id = public.my_person_id()
$$;

-- Gehört die Aufgabe hinter diesem Schlüssel der angemeldeten Person?
-- Die Zuteilung steht im JSONB der Woche; der `task_key` trägt den Weg dorthin
-- — Wochen-Kennung, Zusammenkunft, Platz. Nachgeschlagen wird die
-- Speicherform, nicht die Fachregel.
--
-- SCHLÜSSELFORMEN (src/data/planung/schluessel.ts, src/data/fs.ts)
--   <woche>|<mid|we>|part|<iid>|<ni>          Programmpunkt, stabile Kennung
--   <woche>|<mid|we>|aux|…                    dasselbe in der Zusätzlichen Klasse
--   <woche>|<mid|we>|ratgeber                 Ratgeber der Zusätzlichen Klasse
--   <woche>|<mid|we>|helper|<dienst>|<pos>    Hilfsdienst
--   fs|<montag>|<instanzId>                   Treffpunkt-Leitung
--
-- `va|<montag>|<vortragId>` (Vortrag auswärts) gab es vom 3. bis 4.10.2026; die
-- Form ist mit dem Plan gegangen und seither eine unbekannte. Ebenso
-- `oz|<montag>|<eintragId>` (Stand und Schicht, vom 3. bis 14.10.2026): Mit den
-- Trolleys (T121) gibt es keine Zusage mehr, die ihm gehören könnte.
--
-- **Unbekannte Formen bleiben erlaubt.** Eine zu strenge Richtlinie bricht das
-- Bestätigen fast lautlos (der Client schreibt fire-and-forget); eine erfundene
-- Form trifft dagegen keinen Platz und bleibt wirkungslos.
--
-- **Eine bekannte Art in fremder Schreibweise nicht.** „…|helper|mik|0.0" oder
-- „…|helper|mik|01" ist keine erfundene Form, sondern ein bekannter Platz in
-- Verkleidung: Durchgelassen, stünde neben der Zusage zu „…|1" eine zweite zu
-- „…|01", die jeder Vergleich der Schlüssel für einen anderen Platz hält. Die
-- Platznummer steht deshalb hier wie in `schluesselTeile`, wie die App sie
-- schreibt: eine Zahl ohne führende Null.
create or replace function public.task_gehoert_mir(schluessel text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  teile     text[] := string_to_array(coalesce(schluessel, ''), '|');
  n         integer := coalesce(array_length(teile, 1), 0);
  cong      uuid    := public.my_congregation_id();
  meine     uuid    := public.my_person_id();
  zk        jsonb;
  slot      jsonb;
  art       text;
  feld      text;
begin
  if cong is null then return false; end if;

  -- Treffpunkt-Leitung.
  if n = 3 and teile[1] = 'fs' then
    if meine is null then return false; end if;
    -- `to_char` statt `start::text`: die Textform eines `date` hängt an der
    -- Einstellung `DateStyle`. Steht sie einmal nicht auf ISO, verglichen wir
    -- „07.09.2026" mit „2026-09-07" — und niemand dürfte mehr bestätigen.
    select e into slot
      from public.fs_weeks w, jsonb_array_elements(w.data) e
     where w.congregation_id = cong
       and to_char(w.start, 'YYYY-MM-DD') = teile[2]
       and e->>'id' = teile[3];
    if slot is null then return false; end if;
    -- Ein Freitext-Leiter (Kreisaufseher) gehört niemandem hier (T63).
    if coalesce(slot->>'lext', 'false') = 'true' then return false; end if;
    return slot->>'lpid' = meine::text
        or (slot->>'lpid' is null and slot->>'leader' = public.mein_anzeigename());
  end if;

  -- Alles Übrige hängt an einer Zusammenkunft. Was nicht so aussieht, ist keine
  -- der bekannten Formen — siehe Kopf.
  if n < 3 or teile[2] not in ('mid', 'we') then return true; end if;
  if meine is null then return false; end if;

  select w.data -> teile[2] into zk
    from public.weeks w
   where w.congregation_id = cong and to_char(w.start, 'YYYY-MM-DD') = teile[1];
  if zk is null then return false; end if;

  art := teile[3];
  feld := case when art = 'aux' then 'aux' else 'names' end;

  if art = 'ratgeber' and n = 3 then
    slot := zk -> 'auxRatgeber';

  elsif art = 'helper' and n = 5 and teile[5] ~ '^(0|[1-9][0-9]*)$' then
    slot := zk -> 'helpers' -> teile[4] -> teile[5]::integer;

  elsif art in ('part', 'aux') and n = 5 and teile[5] ~ '^(0|[1-9][0-9]*)$' then
    -- Stabile Kennung: der Punkt wird gesucht, nicht seine Position.
    select e -> feld -> teile[5]::integer into slot
      from jsonb_array_elements(zk -> 'sections') s,
           jsonb_array_elements(s -> 'items') e
     where e->>'iid' = teile[4];

  elsif art in ('ratgeber', 'helper', 'part', 'aux') then
    return false; -- bekannte Art, fremde Schreibweise — siehe Kopf

  else
    return true; -- keine der bekannten Formen
  end if;

  if slot is null then return false; end if;

  -- Ein Platz ist ein Objekt `{ name, pid? }` — in jeder der vier Platzsorten.
  -- Hier stand ein zweiter Zweig für Hilfsdienst-Plätze als reine Zeichenkette;
  -- diese Form gab es im Altbestand und schreibt der Client seit der
  -- Altlasten-Räumung (T104) nirgends mehr.
  return slot->>'pid' = meine::text
      or (slot->>'pid' is null and slot->>'name' = public.mein_anzeigename());
end $$;

-- Darf der angemeldete Nutzer die Anwesenden dieser Zusammenkunft eintragen
-- (T152)? Wer zuteilt, immer; sonst, wer in ihr als Saalordner (`saal`) oder
-- Zoom-Ordner (`zoom`) eingeteilt ist — dieselben Dienste wie
-- `ANWESENHEIT_DIENSTE` in src/data/anwesenheit.ts (`anwesenheit.test.ts` hält
-- beide gleich). Ein Platz gehört der Person über ihre Id, beim Altbestand über
-- den Namen — wie in `task_gehoert_mir`.
create or replace function public.darf_anwesenheit(p_woche date, p_zusammenkunft text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  helfer jsonb;
  meine  uuid := public.my_person_id();
begin
  if public.darf_zuteilen() then return true; end if;
  if meine is null or p_zusammenkunft not in ('mid', 'we') then return false; end if;
  select w.data -> p_zusammenkunft -> 'helpers' into helfer
    from public.weeks w
   where w.congregation_id = public.my_congregation_id() and w.start = p_woche;
  if helfer is null or jsonb_typeof(helfer) <> 'object' then return false; end if;
  return exists (
    select 1
      from unnest(array['saal', 'zoom']) as dienst,
           jsonb_array_elements(case when jsonb_typeof(helfer -> dienst) = 'array' then helfer -> dienst else '[]'::jsonb end) as platz
     where platz->>'pid' = meine::text
        or (platz->>'pid' is null and platz->>'name' = public.mein_anzeigename())
  );
end $$;

-- Wer zuletzt eingetragen hat und wann — von der Datenbank gesetzt, damit kein
-- Client einen anderen Namen daruntersetzt. Ohne angemeldeten Nutzer (Skripte)
-- bleibt, was mitkam. Eingetragen ist eine neue Zeile oder eine geänderte Zahl:
-- Wird nur die Person geleert, weil sie gelöscht wurde (`on delete set null`),
-- steht danach nicht der Löschende darunter.
create or replace function public.anwesenheit_vermerken()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.saal is not distinct from old.saal and new.video is not distinct from old.video then
      -- Ohne neue Zahl bleibt der Vermerk; leeren darf ihn nur, wer die Person löscht.
      if auth.uid() is not null and new.person_id is not null then
        new.person_id := old.person_id;
        new.updated_at := old.updated_at;
      end if;
      return new;
    end if;
  end if;
  if auth.uid() is not null then
    new.person_id := public.my_person_id();
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists anwesenheit_vermerken on public.anwesenheit;
create trigger anwesenheit_vermerken
  before insert or update on public.anwesenheit
  for each row execute function public.anwesenheit_vermerken();

-- ---------------------------------------------------------------------------
-- Row-Level-Security
-- ---------------------------------------------------------------------------

alter table public.congregations enable row level security;
alter table public.households    enable row level security;
alter table public.members       enable row level security;
alter table public.persons       enable row level security;
alter table public.services      enable row level security;
alter table public.groups        enable row level security;
alter table public.weeks         enable row level security;
alter table public.absences      enable row level security;
alter table public.notifications enable row level security;
alter table public.confirmations enable row level security;

-- Versammlung: Mitglieder lesen ihre eigene; ändern nur der Admin
-- (`ist_admin()`).
drop policy if exists congregations_select on public.congregations;
create policy congregations_select on public.congregations
  for select using (id = public.my_congregation_id());

drop policy if exists congregations_update on public.congregations;
create policy congregations_update on public.congregations
  for update using (id = public.my_congregation_id() and public.ist_admin());

-- Mitglieder: eigene Zeile lesen; Admin und Planer sehen alle ihrer
-- Versammlung — der Planer, weil er Personen pflegt und wissen muss, wer ein
-- Konto hat (eine Person mit Konto entfernt nur der Admin, `persons_pruefen`).
-- Verwalten (Rechte, entfernen) bleibt beim Admin; sich selbst entfernen ist
-- gesperrt.
drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select using (
    user_id = auth.uid()
    or (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  );

drop policy if exists members_update on public.members;
create policy members_update on public.members
  for update
  using (congregation_id = public.my_congregation_id() and public.ist_admin())
  with check (congregation_id = public.my_congregation_id() and public.ist_admin());

drop policy if exists members_delete on public.members;
create policy members_delete on public.members
  for delete using (
    congregation_id = public.my_congregation_id()
    and public.ist_admin()
    and user_id <> auth.uid()
  );

-- Personen / Haushalte / Dienste / Gruppen: Die Versammlung liest. Personen
-- und Haushalte schreiben Admin und Planer — was davon beim Admin bleibt
-- (Rechte, Personen mit Konto), prüft `persons_pruefen`. Dienste und Gruppen
-- schreibt der Admin, die Wochen Admin und Planer (`weeks_write` unten).
drop policy if exists persons_select on public.persons;
create policy persons_select on public.persons
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists persons_write on public.persons;
create policy persons_write on public.persons
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Haushalte trägt niemand für sich ein: Sie entstehen und vergehen mit der
-- Zuordnung im Personen-Detail, und die machen Admin und Planer.
drop policy if exists households_select on public.households;
create policy households_select on public.households
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists households_write on public.households;
create policy households_write on public.households
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

drop policy if exists services_select on public.services;
create policy services_select on public.services
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists services_write on public.services;
create policy services_write on public.services
  for all
  using (congregation_id = public.my_congregation_id() and public.ist_admin())
  with check (congregation_id = public.my_congregation_id() and public.ist_admin());

drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists groups_write on public.groups;
create policy groups_write on public.groups
  for all
  using (congregation_id = public.my_congregation_id() and public.ist_admin())
  with check (congregation_id = public.my_congregation_id() and public.ist_admin());

drop policy if exists weeks_select on public.weeks;
create policy weeks_select on public.weeks
  for select using (congregation_id = public.my_congregation_id());

-- Wochen schreiben Admin und Planer — holen, einrichten, zuteilen (seit dem
-- 15.10.2026; bis dahin schrieb der Planer über die Edge Function `zuteilen`,
-- die nur Zuteilungen durchließ).
drop policy if exists weeks_write on public.weeks;
create policy weeks_write on public.weeks
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Abwesenheiten: Die Versammlung liest, was ansteht und was höchstens acht
-- Wochen vorbei ist (`SONST_WOCHEN`, gezählt vom Montag der laufenden Woche wie
-- in `alte_daten_loeschen`). Weiter zurück — bis zu einem Jahr, für die
-- Auswertung (T126) — lesen nur Admin und Planer, und jeder seine eigenen
-- (Betreiber nach dem Review am 17.10.2026: „Nur Admin und Planer"; bis dahin
-- lud jedes Konto das ganze Jahr). Schreiben: der Betroffene (auch bei
-- importierten Einträgen ohne Ersteller), Admin und Planer — sie pflegen die
-- Personen, und mit einer Person gehen ihre Abwesenheiten.
--
-- Entscheidend ist die **Person**, nicht der Ersteller: Wer nur
-- die eigene `user_id` einträgt, kann damit keine fremde `person_id` daneben
-- setzen. Der Zweig über die eigene Zeile bleibt für Konten ohne verknüpfte
-- Person — deren Einträge tragen gar keine. Das `using` ist bewusst breiter als
-- das `with check`, damit Altbestand mit fremder Person noch löschbar ist.
drop policy if exists absences_select on public.absences;
create policy absences_select on public.absences
  for select using (
    congregation_id = public.my_congregation_id()
    and (
      to_date >= date_trunc('week', current_date)::date - 7 * 8
      or public.darf_zuteilen()
      or user_id = auth.uid()
      or (person_id is not null and person_id = public.my_person_id())
    )
  );

drop policy if exists absences_write on public.absences;
create policy absences_write on public.absences
  for all
  using (
    congregation_id = public.my_congregation_id()
    and (
      user_id = auth.uid()
      or (person_id is not null and person_id = public.my_person_id())
      or public.darf_zuteilen()
    )
  )
  with check (
    congregation_id = public.my_congregation_id()
    and (
      (user_id = auth.uid() and (person_id is null or person_id = public.my_person_id()))
      or (person_id is not null and person_id = public.my_person_id())
      or public.darf_zuteilen()
    )
  );

-- **Was nicht jeder lesen soll** (Sicherheits-Review 29.10.2026): die Gründe
-- der Abwesenheiten. Die Zeilen liest die ganze Versammlung — die Planung
-- braucht die Zeiträume —, aber eine Richtlinie wählt Zeilen, keine Spalten:
-- Über die REST-Schnittstelle las jedes Mitglied jeden Grund („Krankenhaus"),
-- obwohl die App ihn nur dem Admin zeigt und dem, dem er gehört.
--
-- Deshalb Spaltenrechte wie bei `anmelde_links`: Die übrigen Spalten bleiben
-- lesbar, `select=*` scheitert. Den Grund liefert die Funktion darunter, und
-- zwar genau dem, dem die App ihn zeigt. Angelegt und gelöscht wird wie von
-- der App (`absences_write`), ohne `RETURNING`. **Geändert wird eine
-- Abwesenheit nie** — niemand hat das Recht: Sonst hängte ein Planer eine
-- fremde Zeile an sein Konto und läse ihren Grund.
--
-- Eine neue Spalte gehört in die Liste, sonst liest sie niemand, und die App
-- lädt nicht mehr: `tests/spaltenrechte.test.ts` hält Liste, Tabelle und App
-- beisammen.
--
-- `persons` war vom 29. bis 31.10.2026 ebenso gesperrt, wegen der
-- E-Mail-Adresse. Seit die Spalte fort ist, liest die Versammlung die Tabelle
-- wieder ganz: Dort gibt es nichts mehr, was sie nicht sehen dürfte.
revoke select on public.persons from anon;
grant select on public.persons to authenticated;

revoke select on public.absences from anon, authenticated;
grant select (id, congregation_id, user_id, person_id, from_date, to_date, created_at)
  on public.absences to authenticated;
revoke update on public.absences from authenticated;

-- Die Gründe — dem Admin alle, sonst die eigenen: wem die Abwesenheit gehört
-- oder wer sie eingetragen hat, wie im `using` von `absences_write`. Der Planer
-- braucht für die Planung nur den Zeitraum.
create or replace function public.abwesenheit_gruende()
returns table (id uuid, reason text)
language sql stable security definer
set search_path = public
as $$
  select a.id, a.reason
    from public.absences a
   where a.congregation_id = public.my_congregation_id()
     and a.reason <> ''
     and (
       public.ist_admin()
       or a.user_id = auth.uid()
       or (a.person_id is not null and a.person_id = public.my_person_id())
     )
$$;

revoke all on function public.abwesenheit_gruende() from public, anon;
grant execute on function public.abwesenheit_gruende() to authenticated;

-- Mitteilungen sind personalisiert (je Empfänger eine Zeile): jeder sieht/ändert/
-- löscht nur die eigenen. Unmittelbar schreibt nur der Admin — und die App
-- nie: Was sie meldet (ein geholtes Programm), geht über `notify_planners`
-- weiter unten an alle, die planen; eine Absage meldet die Function
-- `substitute`. Ein Konto ohne Admin-Recht schreibt keine fremde Glocke —
-- auch der Planer nicht, der die Konten seiner Versammlung sieht
-- (members_select).
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select using (
    congregation_id = public.my_congregation_id()
    and user_id = auth.uid()
  );

drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
  for insert with check (
    congregation_id = public.my_congregation_id()
    and public.ist_admin()
  );

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update using (
    congregation_id = public.my_congregation_id()
    and user_id = auth.uid()
  );

-- An einer Mitteilung ändert ihr Empfänger nur, ob er sie gelesen hat. Titel,
-- Platz und Zeitpunkt entscheiden mit, ob eine Absage schon gemeldet ist.
revoke update on public.notifications from anon, authenticated;
grant update (read) on public.notifications to authenticated;

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete using (
    congregation_id = public.my_congregation_id()
    and user_id = auth.uid()
  );

-- Bestätigungen: Versammlung liest (Planer braucht den Überblick); jedes
-- Mitglied schreibt nur seine eigenen Zeilen — und nur zu Aufgaben, die ihm
-- auch gehören. Ohne den zweiten Teil konnte ein Mitglied eine
-- **fremde** Aufgabe als bestätigt oder verhindert markieren: Der Planer sah
-- es so, die Erinnerung verstummte, beim Hilfsdienst lief die Ersatzsuche an.
drop policy if exists confirmations_select on public.confirmations;
create policy confirmations_select on public.confirmations
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists confirmations_write on public.confirmations;
create policy confirmations_write on public.confirmations
  for all
  using (congregation_id = public.my_congregation_id() and user_id = auth.uid())
  with check (
    congregation_id = public.my_congregation_id()
    and user_id = auth.uid()
    and public.task_gehoert_mir(task_key)
  );

-- Beim Neu-Zuteilen den Status eines Platzes abräumen (alle Nutzer-Zeilen):
-- Admin und Planer überall, Gruppenaufseher bei den Treffpunkten — bei
-- **allen**, nicht nur denen seiner Gruppe (Stand 15.10.2026). Welche Gruppe
-- ein Schlüssel `fs|<Montag>|<Treffpunkt>` meint, steht nur in `fs_weeks`;
-- eine Regel, die dort nachsieht und zu streng greift, ließe beim Umbesetzen
-- die Zusage des alten Leiters stehen — der neue gälte still als bestätigt.
-- Die App löscht nur Zusagen der Treffpunkte, die der Aufseher selbst ändert.
drop policy if exists confirmations_delete_planner on public.confirmations;
create policy confirmations_delete_planner on public.confirmations
  for delete using (
    congregation_id = public.my_congregation_id()
    and (
      public.darf_zuteilen()
      or (public.is_group_overseer() and task_key like 'fs|%')
    )
  );

-- Push-Abos: jedes Mitglied verwaltet nur seine eigenen Geräte.
alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and congregation_id = public.my_congregation_id());

-- Treffpunkte: Versammlung liest. Den Grundplan pflegen Admin und Planer ganz
-- und der Gruppenaufseher für **seine** Gruppe; die Versammlungstreffpunkte
-- (`grp` null) nur Admin und Planer.
alter table public.fs_rules enable row level security;
alter table public.fs_weeks enable row level security;

drop policy if exists fs_rules_select on public.fs_rules;
create policy fs_rules_select on public.fs_rules
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists fs_rules_write on public.fs_rules;
create policy fs_rules_write on public.fs_rules
  for all
  using (congregation_id = public.my_congregation_id() and (public.darf_zuteilen() or grp = any (public.eigene_gruppen())))
  with check (congregation_id = public.my_congregation_id() and (public.darf_zuteilen() or grp = any (public.eigene_gruppen())));

drop policy if exists fs_weeks_select on public.fs_weeks;
create policy fs_weeks_select on public.fs_weeks
  for select using (congregation_id = public.my_congregation_id());

-- Die Wochen schreiben Admin, Planer und Gruppenaufseher — was jeder darin
-- ändern darf, prüft `fs_weeks_pruefen`. Eine ganze Woche löschen Admin und
-- Planer.
drop policy if exists fs_weeks_write on public.fs_weeks;
create policy fs_weeks_write on public.fs_weeks
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

drop policy if exists fs_weeks_einfuegen on public.fs_weeks;
create policy fs_weeks_einfuegen on public.fs_weeks
  for insert
  with check (congregation_id = public.my_congregation_id() and (public.darf_zuteilen() or public.is_group_overseer()));

drop policy if exists fs_weeks_aendern on public.fs_weeks;
create policy fs_weeks_aendern on public.fs_weeks
  for update
  using (congregation_id = public.my_congregation_id() and (public.darf_zuteilen() or public.is_group_overseer()))
  with check (congregation_id = public.my_congregation_id() and (public.darf_zuteilen() or public.is_group_overseer()));

-- Gruppenbesuche: Die ganze Versammlung liest (die Gruppe soll wissen, wann
-- der Dienstaufseher kommt — der Gruppenaufseher kündigt es an, od Kap. 5
-- Abs. 41). Schreiben Admin und Planer: Anders als die Treffpunkte plant der
-- Gruppenaufseher die Besuche nicht. Bis zum 15.10.2026 wechselte der Planer
-- nur den Besucher (Richtlinien `gruppenbesuche_besucher…`, fort).
alter table public.gruppenbesuche enable row level security;

drop policy if exists gruppenbesuche_select on public.gruppenbesuche;
create policy gruppenbesuche_select on public.gruppenbesuche
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists gruppenbesuche_write on public.gruppenbesuche;
create policy gruppenbesuche_write on public.gruppenbesuche
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

drop policy if exists gruppenbesuche_besucher on public.gruppenbesuche;
drop policy if exists gruppenbesuche_besucher_upsert on public.gruppenbesuche;

-- Vorgemerkte Vorträge (T122): Lesen und schreiben darf, wer zuteilt — Admin
-- und Planer; den Vortragsplan übernimmt der Planer (Entscheidung des
-- Betreibers, 12.10.2026). Die Versammlung sieht einen Vortrag, sobald er in
-- seiner Woche steht; vorher braucht ihn niemand, und von auswärtigen Rednern
-- liegt so wenig wie möglich offen.
alter table public.vortraege enable row level security;

drop policy if exists vortraege_zuteilen on public.vortraege;
create policy vortraege_zuteilen on public.vortraege
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Vorgemerkte Termine (T242): Die ganze Versammlung liest — vorgemerkt werden
-- sie ja für sie. Eintragen und zurücknehmen darf, wer zuteilt, wie den Anlass
-- an der Woche selbst.
alter table public.anlaesse enable row level security;

drop policy if exists anlaesse_select on public.anlaesse;
create policy anlaesse_select on public.anlaesse
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists anlaesse_zuteilen on public.anlaesse;
create policy anlaesse_zuteilen on public.anlaesse
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Planer-Notizen: lesen und schreiben nur Admin und Planer. Eine zweite Regel
-- (etwa ein Lesen für die eigene Person) legte offen, was die Planer über
-- jemanden notieren.
alter table public.planer_notizen enable row level security;
revoke all on public.planer_notizen from anon;

drop policy if exists planer_notizen_zuteilen on public.planer_notizen;
create policy planer_notizen_zuteilen on public.planer_notizen
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Einschränkungen und getrennte Paare: ebenso nur Admin und Planer, je eine
-- Regel und keine zweite.
alter table public.einschraenkungen enable row level security;
revoke all on public.einschraenkungen from anon;

drop policy if exists einschraenkungen_zuteilen on public.einschraenkungen;
create policy einschraenkungen_zuteilen on public.einschraenkungen
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

alter table public.nicht_zusammen enable row level security;
revoke all on public.nicht_zusammen from anon;

drop policy if exists nicht_zusammen_zuteilen on public.nicht_zusammen;
create policy nicht_zusammen_zuteilen on public.nicht_zusammen
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Anwesende (T152): Die Versammlung liest — im Programm steht die Zahl nach der
-- Zusammenkunft. Eintragen und ändern dürfen Saalordner und Zoom-Ordner dieser
-- Zusammenkunft und wer zuteilt, und das erst ab ihrer Woche: Für eine Woche,
-- die noch kommt, gibt es nichts zu zählen. Löschen dürfen nur Admin und Planer.
alter table public.anwesenheit enable row level security;

drop policy if exists anwesenheit_select on public.anwesenheit;
create policy anwesenheit_select on public.anwesenheit
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists anwesenheit_insert on public.anwesenheit;
create policy anwesenheit_insert on public.anwesenheit
  for insert with check (
    congregation_id = public.my_congregation_id()
    and woche <= current_date
    and public.darf_anwesenheit(woche, zusammenkunft)
  );

drop policy if exists anwesenheit_update on public.anwesenheit;
create policy anwesenheit_update on public.anwesenheit
  for update
  using (congregation_id = public.my_congregation_id() and public.darf_anwesenheit(woche, zusammenkunft))
  with check (
    congregation_id = public.my_congregation_id()
    and woche <= current_date
    and public.darf_anwesenheit(woche, zusammenkunft)
  );

drop policy if exists anwesenheit_delete on public.anwesenheit;
create policy anwesenheit_delete on public.anwesenheit
  for delete using (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Tausch-Anfragen (T153): Lesen dürfen die beiden, um die es geht — der
-- Fragende (über sein Konto oder seine Person) und der Gefragte. Sonst
-- niemand, auch der Planer nicht: Er erfährt den Tausch, wenn er geschehen
-- ist. **Geschrieben wird nur über die Edge Function `tauschen`** (Dienstrolle),
-- deshalb gibt es für die Versammlung kein Schreibrecht und keine Richtlinie dafür.
alter table public.tausch_anfragen enable row level security;

revoke all on public.tausch_anfragen from anon, authenticated;
grant select on public.tausch_anfragen to authenticated;

drop policy if exists tausch_anfragen_select on public.tausch_anfragen;
create policy tausch_anfragen_select on public.tausch_anfragen
  for select using (
    congregation_id = public.my_congregation_id()
    and (
      von_user = auth.uid()
      or von_person = public.my_person_id()
      or an_person = public.my_person_id()
    )
  );

-- „Nein, danke" auf ein Ersatzgesuch (1.11.2026): Jedes Konto liest, schreibt
-- und löscht nur seine eigenen Zeilen, auch der Planer keine fremden. Ändern
-- gibt es nicht. Löschen braucht die App nicht — das Aufräumen nimmt die
-- Zeilen nach ihrer Woche —, wohl aber die Mitgliedsrechte-Probe, die ihre
-- Proben wieder wegräumt.
alter table public.abgelehnte_gesuche enable row level security;

revoke all on public.abgelehnte_gesuche from anon, authenticated;
grant select, insert, delete on public.abgelehnte_gesuche to authenticated;

drop policy if exists abgelehnte_gesuche_select on public.abgelehnte_gesuche;
create policy abgelehnte_gesuche_select on public.abgelehnte_gesuche
  for select using (congregation_id = public.my_congregation_id() and user_id = auth.uid());

drop policy if exists abgelehnte_gesuche_insert on public.abgelehnte_gesuche;
create policy abgelehnte_gesuche_insert on public.abgelehnte_gesuche
  for insert with check (congregation_id = public.my_congregation_id() and user_id = auth.uid());

drop policy if exists abgelehnte_gesuche_delete on public.abgelehnte_gesuche;
create policy abgelehnte_gesuche_delete on public.abgelehnte_gesuche
  for delete using (congregation_id = public.my_congregation_id() and user_id = auth.uid());

-- Die Glocken-Zeile „Tausch angefragt" geht mit ihrer Anfrage (Review
-- 30.10.2026) — gleich, wer die Anfrage löscht: die Function nach einer
-- Antwort, das Aufräumen am Montag nach ihrem Tag oder eine Person, die geht
-- (`on delete cascade`). Die Zeile trägt die Kennung der Anfrage
-- (`tausch|<id>`), keinen Platz: Die App erkennt an ihr nicht, wann sie vorbei
-- ist, und ohne den Trigger stünde eine unbeantwortete acht Wochen in der Glocke.
create or replace function public.tausch_glocke_loeschen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.notifications
   where congregation_id = old.congregation_id and task_key = 'tausch|' || old.id;
  return old;
end $$;

revoke all on function public.tausch_glocke_loeschen() from public;
revoke all on function public.tausch_glocke_loeschen() from anon, authenticated;

drop trigger if exists tausch_anfragen_glocke on public.tausch_anfragen;
create trigger tausch_anfragen_glocke
  after delete on public.tausch_anfragen
  for each row execute function public.tausch_glocke_loeschen();

-- **Zwei Wochen auf einmal schreiben** (T153): Liegen die beiden getauschten
-- Plätze in verschiedenen Wochen, ändert die Function `tauschen` beide — und
-- zwar ganz oder gar nicht. Jede nur, solange sie auf dem gelesenen Stand ist
-- (`updated_at`, wie `wocheSchreiben`); trifft eine nicht, bricht die ganze
-- Anweisung ab, und keine ist geändert. Zwei einzelne Schreibvorgänge ließen
-- sonst einen Platz getauscht und den anderen nicht, wenn dazwischen ein
-- Planer die zweite Woche speichert.
--
-- Nur für die Dienstrolle: Ein Mitglied schreibt Wochen nie selbst.
create or replace function public.wochen_tauschen(
  p_congregation uuid,
  p_woche_a date, p_stand_a timestamptz, p_data_a jsonb,
  p_woche_b date, p_stand_b timestamptz, p_data_b jsonb
)
returns table (woche date, stand timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_woche_a = p_woche_b then
    raise exception 'wochen_tauschen: zwei verschiedene Wochen erwartet' using errcode = '22023';
  end if;
  update public.weeks w set data = p_data_a
   where w.congregation_id = p_congregation and w.start = p_woche_a and w.updated_at = p_stand_a;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'wochen_tauschen: Stand verfehlt' using errcode = '40001'; end if;
  update public.weeks w set data = p_data_b
   where w.congregation_id = p_congregation and w.start = p_woche_b and w.updated_at = p_stand_b;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'wochen_tauschen: Stand verfehlt' using errcode = '40001'; end if;
  return query
    select w.start, w.updated_at from public.weeks w
     where w.congregation_id = p_congregation and w.start in (p_woche_a, p_woche_b);
end $$;

revoke all on function public.wochen_tauschen(uuid, date, timestamptz, jsonb, date, timestamptz, jsonb) from public;
revoke all on function public.wochen_tauschen(uuid, date, timestamptz, jsonb, date, timestamptz, jsonb) from anon, authenticated;
-- Ausdrücklich, nicht über die Vorgaben des Projekts: Sie ist die erste
-- Funktion, die eine Edge Function über `rpc/` ruft.
grant execute on function public.wochen_tauschen(uuid, date, timestamptz, jsonb, date, timestamptz, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Eine Woche schreiben — und mit ihr die Zusagen, die damit verfallen
-- ---------------------------------------------------------------------------
-- Wechselt ein Platz den Inhaber, gilt die Zusage des Alten nicht mehr. Ginge
-- ihr Löschen als zweiter Aufruf verloren (App geschlossen, Netz weg), erbte der
-- Neue die Zusage: Er stünde grün da, bekäme keine Erinnerung, und „Plan
-- senden" überginge ihn. Deshalb geht beides in einer Transaktion. Welche
-- Zusagen verfallen, rechnet die App (`changedSlotKeys`, `fsVerwaisteZusagen`)
-- — eine zweite Fassung dieser Regel hier liefe auseinander.
--
-- Mit dem Stand (T39): Ohne `p_stand` wird die Woche angelegt;
-- sonst wird nur geschrieben, solange sie noch auf diesem Stand ist. Trifft er
-- nicht, kommt nichts zurück und nichts ist geändert, auch keine Zusage.
--
-- Mit den Rechten des Aufrufers, kein security definer: Was RLS an Wochen und
-- Zusagen erlaubt (`weeks_write`, `fs_weeks_aendern`, `fs_weeks_pruefen`,
-- `confirmations_delete_planner`), gilt hier genauso. Die Wartungsskripte rufen
-- sie mit dem Dienstschlüssel.
create or replace function public.woche_speichern(
  p_cong uuid, p_start date, p_stand timestamptz, p_data jsonb, p_verfallen text[] default '{}'
)
returns table (stand timestamptz)
language plpgsql
set search_path = public
as $$
declare
  neu timestamptz;
begin
  if p_stand is null then
    insert into public.weeks as w (congregation_id, start, data) values (p_cong, p_start, p_data)
    returning w.updated_at into neu;
  else
    update public.weeks w set data = p_data
     where w.congregation_id = p_cong and w.start = p_start and w.updated_at = p_stand
    returning w.updated_at into neu;
    if neu is null then
      return;
    end if;
  end if;
  delete from public.confirmations c
   where c.congregation_id = p_cong and c.task_key = any (coalesce(p_verfallen, '{}'));
  return query select neu;
end $$;

revoke all on function public.woche_speichern(uuid, date, timestamptz, jsonb, text[]) from public;
revoke all on function public.woche_speichern(uuid, date, timestamptz, jsonb, text[]) from anon;
grant execute on function public.woche_speichern(uuid, date, timestamptz, jsonb, text[]) to authenticated, service_role;

-- Dasselbe für die Treffpunkte einer Woche (`fs_weeks`).
create or replace function public.treffpunkte_speichern(
  p_cong uuid, p_start date, p_stand timestamptz, p_data jsonb, p_verfallen text[] default '{}'
)
returns table (stand timestamptz)
language plpgsql
set search_path = public
as $$
declare
  neu timestamptz;
begin
  if p_stand is null then
    insert into public.fs_weeks as f (congregation_id, start, data) values (p_cong, p_start, p_data)
    returning f.updated_at into neu;
  else
    update public.fs_weeks f set data = p_data
     where f.congregation_id = p_cong and f.start = p_start and f.updated_at = p_stand
    returning f.updated_at into neu;
    if neu is null then
      return;
    end if;
  end if;
  delete from public.confirmations c
   where c.congregation_id = p_cong and c.task_key = any (coalesce(p_verfallen, '{}'));
  return query select neu;
end $$;

revoke all on function public.treffpunkte_speichern(uuid, date, timestamptz, jsonb, text[]) from public;
revoke all on function public.treffpunkte_speichern(uuid, date, timestamptz, jsonb, text[]) from anon;
grant execute on function public.treffpunkte_speichern(uuid, date, timestamptz, jsonb, text[]) to authenticated, service_role;

-- Trolleys (T121, Phase 7): Die Trolleys pflegt der Admin; Trolleys und
-- Termine sieht die ganze Versammlung — so sehen alle, wann einer unterwegs
-- ist. **Termine schreibt kein Mitglied selbst**: Eintragen, Dazukommen und
-- Austragen gehen über die Edge Function `trolley`, die das Recht prüft und
-- dem Partner Bescheid sagt. Eine Richtlinie zum Schreiben gibt es deshalb
-- nicht; die Function arbeitet mit der Dienstrolle.
alter table public.trolleys enable row level security;
alter table public.trolley_termine enable row level security;

drop policy if exists trolleys_select on public.trolleys;
create policy trolleys_select on public.trolleys
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists trolleys_write on public.trolleys;
create policy trolleys_write on public.trolleys
  for all
  using (congregation_id = public.my_congregation_id() and public.ist_admin())
  with check (congregation_id = public.my_congregation_id() and public.ist_admin());

drop policy if exists trolley_termine_select on public.trolley_termine;
create policy trolley_termine_select on public.trolley_termine
  for select using (congregation_id = public.my_congregation_id());

-- Anmelde-Links (T121, Phase 8): Der Admin sieht, wer einen hat und bis wann er
-- gilt, und zieht ihn zurück (ein Konto entfernen nimmt den Link mit).
-- Ausgestellt wird nur über `send-invite`, eingelöst über `anmelden` — beide mit
-- der Dienstrolle. **Die Prüfsummen bleiben unsichtbar**: Spaltenrechte statt
-- einer Ansicht, damit `select=*` scheitert, statt sie doch zu zeigen.
alter table public.anmelde_links enable row level security;
alter table public.anmelde_einmalcodes enable row level security;
alter table public.anmelde_fehlversuche enable row level security;

revoke all on public.anmelde_links from anon, authenticated;
-- Einmal-Codes: nur die Function — kein Recht, keine Richtlinie.
revoke all on public.anmelde_einmalcodes from anon, authenticated;
revoke all on public.anmelde_fehlversuche from anon, authenticated;
grant select (person_id, congregation_id, gueltig_bis, erstellt_at, gesendet_at, benutzt_at)
  on public.anmelde_links to authenticated;
grant delete on public.anmelde_links to authenticated;

drop policy if exists anmelde_links_select on public.anmelde_links;
create policy anmelde_links_select on public.anmelde_links
  for select using (congregation_id = public.my_congregation_id() and public.ist_admin());

drop policy if exists anmelde_links_delete on public.anmelde_links;
create policy anmelde_links_delete on public.anmelde_links
  for delete using (congregation_id = public.my_congregation_id() and public.ist_admin());

-- Kalender-Abos: nur die Function `kalender` — kein Recht, keine Richtlinie.
alter table public.kalender_abos enable row level security;
revoke all on public.kalender_abos from anon, authenticated;

-- Weitere Pläne: Plan und Gruppen darin pflegen Admin und Planer (der Planer
-- den Plan selbst seit dem 15.10.2026; bis dahin verteilte er nur die Gruppen).
-- Sehen darf ein Mitglied, was `plan_sichtbar` freigibt — einen Entwurf nie.
alter table public.plaene enable row level security;
alter table public.plan_eintraege enable row level security;

drop policy if exists plaene_select on public.plaene;
create policy plaene_select on public.plaene
  for select using (congregation_id = public.my_congregation_id() and public.plan_sichtbar(id));

drop policy if exists plaene_write on public.plaene;
create policy plaene_write on public.plaene
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

drop policy if exists plan_eintraege_select on public.plan_eintraege;
create policy plan_eintraege_select on public.plan_eintraege
  for select using (congregation_id = public.my_congregation_id() and public.plan_sichtbar(plan_id));

drop policy if exists plan_eintraege_write on public.plan_eintraege;
create policy plan_eintraege_write on public.plan_eintraege
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Versand-Tagebuch: bewusst ohne Policy. RLS ohne Policy sperrt alles; die
-- Edge Function arbeitet mit der Service-Role und umgeht RLS.
alter table public.reminder_log enable row level security;

-- Zuteilungs-Tagebuch: die Versammlung darf **lesen** — der Planen-Screen zeigt
-- an jedem Platz, wann die Nachricht hinausging. Geschrieben wird nur von
-- `send-plan` mit der Service-Role: ein Client, der sich selbst als
-- „informiert" einträgt, könnte damit sonst Nachrichten unterdrücken.
alter table public.assignment_log enable row level security;

drop policy if exists assignment_log_select on public.assignment_log;
create policy assignment_log_select on public.assignment_log
  for select using (congregation_id = public.my_congregation_id());

-- Absagen (T126): lesen nur Admin und Planer — für die Auswertung, die nur
-- sie sehen. Geschrieben wird allein vom Trigger an `confirmations`; ohne
-- Richtlinie zum Schreiben kann kein Konto eine Absage anlegen, ändern oder
-- löschen.
alter table public.absagen enable row level security;

drop policy if exists absagen_select on public.absagen;
create policy absagen_select on public.absagen
  for select using (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Fehlermeldungen von den Geräten (T171): **schreiben darf jedes angemeldete
-- Mitglied** in die eigene Versammlung — gemeldet wird ja gerade dann, wenn es
-- bei ihm klemmt. Vor der Anmeldung geht nichts: `my_congregation_id()` ist
-- dann null, und `congregation_id = null` ist NULL, was `with check` abweist.
-- Stünde die Tabelle auch ohne Anmeldung offen, könnte sie jeder füllen.
--
-- **Lesen nur der Admin** — und der Betreiber per Skript
-- (`scripts/geraete-fehler.mjs`, mit dem Dienstschlüssel an jeder Richtlinie
-- vorbei). Ein Verkündiger hat hier nichts zu suchen: In einer Meldung kann
-- stehen, woran ein anderer gerade gearbeitet hat.
--
-- **Kein Ändern, kein Löschen** — ohne Richtlinie dafür kann kein Konto eine
-- Meldung verstellen oder verschwinden lassen. Abgeräumt wird allein von
-- `alte_daten_loeschen` (acht Wochen, `security definer`).
alter table public.geraete_fehler enable row level security;

drop policy if exists geraete_fehler_insert on public.geraete_fehler;
create policy geraete_fehler_insert on public.geraete_fehler
  for insert with check (congregation_id = public.my_congregation_id());

drop policy if exists geraete_fehler_select on public.geraete_fehler;
create policy geraete_fehler_select on public.geraete_fehler
  for select using (congregation_id = public.my_congregation_id() and public.ist_admin());

-- ---------------------------------------------------------------------------
-- Mitteilung an alle, die planen — je Admin und Planer der eigenen
-- Versammlung eine Zeile mit eigenem Gelesen-/Lösch-Status.
--
-- Security definer, weil die **Empfänger** die Datenbank bestimmt und nur
-- der Admin unmittelbar in fremde Glocken schreibt (`notifications_insert`):
-- Der Planer sieht die Konten zwar (members_select), schreiben könnte er
-- ihnen nichts.
--
-- **Nur wer plant, meldet** (Admin und Planer, `darf_zuteilen()`) — so sagt die
-- App allen, dass ein Programm geholt ist. Titel, Rumpf und Schlüssel schreibt
-- die Funktion in fremde Glocken, wie der Aufrufer sie mitgibt, ohne Absender.
-- Dürfte das jedes Mitglied, stünde dort eine Absage im Namen eines anderen.
-- Eine Absage meldet deshalb die Function `substitute` (Aufruf 'absage'): Sie
-- prüft, dass der Platz dem Absagenden gehört, und baut den Text selbst. Die
-- Art prüft zusätzlich die check-Bedingung der Tabelle.
--
-- `task`: der Schlüssel der Aufgabe, um die es geht. Ein Tipp auf die Zeile
-- führt in ihre Woche. Er ist nur ein Wegweiser — er gibt kein Recht —, darum
-- genügt es, ihn zu kürzen. Mit Vorgabe, damit Aufrufe ohne ihn weiter passen;
-- stünde eine Fassung mit drei Parametern daneben, wäre ein solcher Aufruf
-- mehrdeutig.
-- ---------------------------------------------------------------------------

drop function if exists public.notify_planners(text, text, text);

create or replace function public.notify_planners(kind text, subject text, message text, task text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.darf_zuteilen() then
    raise exception 'nur-wer-zuteilt' using errcode = '42501';
  end if;
  insert into public.notifications (congregation_id, user_id, type, title, body, task_key)
  select m.congregation_id, m.user_id, kind, subject, message, nullif(left(task, 300), '')
    from public.members m
   where m.congregation_id = public.my_congregation_id()
     and (m.admin or m.zuteiler);
end;
$$;

revoke all on function public.notify_planners(text, text, text, text) from public;
revoke all on function public.notify_planners(text, text, text, text) from anon;
grant execute on function public.notify_planners(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Persönlich Bescheid gegeben (T121, Phase 5g): In den Zusagen der Woche hakt
-- ab, wer zuteilt, dass er jemandem ohne Konto selbst Bescheid gesagt hat — und
-- nimmt den Haken auch wieder weg. Nur an Zeilen ohne Konto und nur in der
-- eigenen Versammlung. Eine Zeile entsteht hier nicht: Das Tagebuch schreibt
-- weiter nur `send-plan` (siehe `assignment_log_select`), sonst könnte sich ein
-- Client selbst als „informiert" eintragen und Nachrichten unterdrücken.
-- ---------------------------------------------------------------------------

create or replace function public.persoenlich_bescheid(p_task_key text, p_name text, p_ja boolean)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.darf_zuteilen() then
    raise exception 'nur-wer-zuteilt' using errcode = '42501';
  end if;
  update public.assignment_log
     set persoenlich_at = case when p_ja then now() else null end
   where congregation_id = public.my_congregation_id()
     and task_key = p_task_key
     and name = p_name
     and user_id is null;
end;
$$;

revoke all on function public.persoenlich_bescheid(text, text, boolean) from public;
revoke all on function public.persoenlich_bescheid(text, text, boolean) from anon;
grant execute on function public.persoenlich_bescheid(text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Nachricht an jemanden ohne Konto (T241): Der Planer teilt oder kopiert in den
-- Zusagen der Woche einen Text mit allen Aufgaben dieser Person; hier steht
-- danach an jeder davon, wann. Dieselben Grenzen wie beim Haken darüber: nur wer
-- zuteilt, nur Zeilen ohne Konto der eigenen Versammlung, und keine entsteht.
-- ---------------------------------------------------------------------------

create or replace function public.nachricht_vermerken(p_task_keys text[], p_name text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.darf_zuteilen() then
    raise exception 'nur-wer-zuteilt' using errcode = '42501';
  end if;
  update public.assignment_log
     set nachricht_at = now()
   where congregation_id = public.my_congregation_id()
     and task_key = any (p_task_keys)
     and name = p_name
     and user_id is null;
end;
$$;

revoke all on function public.nachricht_vermerken(text[], text) from public;
revoke all on function public.nachricht_vermerken(text[], text) from anon;
grant execute on function public.nachricht_vermerken(text[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- Aufräumen (T125, 16.10.2026): „wir wollen ja keine daten sammeln, die wir
-- nicht brauchen" (Betreiber). Was älter ist als seine Frist, wird gelöscht —
-- einmal die Woche, montags, per pg_cron (`supabase/cron-aufraeumen.sql`), für
-- alle Versammlungen.
--
-- Zwei Fristen, beide ab dem Montag der laufenden Woche, wie beim Laden in der
-- App (`src/data/aufbewahrung.ts`; `tests/aufbewahrung.test.ts` hält beide
-- Seiten gleich und verlangt für jede Tabelle eine Regel oder einen Grund):
--   - ein Jahr (52 Wochen) für die Wochen und was zu ihnen gehört — die
--     gerechte Verteilung fragt, wer am längsten wartet, und manche haben nur
--     alle paar Monate eine Zuteilung —, dazu seit dem 17.10.2026 die Absagen
--     und die Abwesenheiten (ab ihrem Ende): Mit beiden rechnet die Auswertung
--     über das ganze Jahr (T126). Der Grund einer Abwesenheit geht nach acht
--     Wochen, der Zeitraum bleibt;
--   - acht Wochen für alles andere.
-- Die Fehlversuche beim Anmelden (IP-Adressen) gehen nach einem Tag: Sie
-- bremsen nur das Raten der letzten Stunde. `anmelden` räumt sie bei jedem
-- neuen Fehlversuch selbst ab, der Lauf hier nimmt den Rest. Das Protokoll von
-- Supabase Auth (`auth.audit_log_entries`, je Anmeldung E-Mail und IP-Adresse)
-- geht nach acht Wochen — die einzige Regel für eine Tabelle, die nicht hier
-- steht (Betreiber, 16.10.2026).
--
-- Zusagen und Versand-Tagebuch tragen ihre Woche im Schlüssel
-- (`<montag>|…` oder `fs|<montag>|…`, `_shared/aufgaben-schluessel.ts`); eine
-- unbekannte Form fällt auf das Datum ihrer Zeile zurück. Verglichen wird als
-- Text (ISO-Datum), damit ein verbogener Schlüssel den Lauf nicht abbricht.
--
-- `alte_daten_loeschen(true)` zählt nur, was ginge, und löscht nichts. Aufrufen
-- darf sie nur der Zeitplan: kein Recht für anon oder authenticated, auch nicht
-- über die REST-Schnittstelle.
-- ---------------------------------------------------------------------------

create or replace function public.woche_im_schluessel(task_key text)
returns text
language sql immutable
as $$
  select substring(task_key from '^(?:fs\|)?(\d{4}-\d{2}-\d{2})\|')
$$;

revoke all on function public.woche_im_schluessel(text) from public;
revoke all on function public.woche_im_schluessel(text) from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Absagen vermerken (T126, 17.10.2026)
-- ---------------------------------------------------------------------------
-- Wird ein Platz als „verhindert" gemeldet, steht die Absage in `absagen` —
-- und bleibt dort, auch wenn der Platz danach neu besetzt wird und seine Zeile
-- in `confirmations` verschwindet (auf ein Löschen reagiert der Trigger
-- nicht). Nimmt jemand die Absage zurück („doch bestätigen"), ist es keine:
-- Sie geht wieder. Ohne Person am Konto gibt es niemanden, für den sie zählt.
--
-- Hier, nicht in der App: Jeder Weg, der eine Absage schreibt — der Client,
-- eine Function —, vermerkt sie damit. Security definer, weil kein Konto in
-- `absagen` schreiben darf.
--
-- `created_at` ist, **seit wann die jetzige Absage gilt** (14.11.2026): Daran
-- erkennt die Function `substitute` (Aufruf 'absage'), ob sie diese Absage
-- schon gemeldet hat — ein zweiter Aufruf schickte allen, die planen, sonst
-- denselben Push noch einmal. Eine neue Absage setzt die Zeit neu, auch wenn
-- die Zeile noch von einer früheren steht (der Platz war dazwischen bei einem
-- anderen und ist wieder bei ihr); dieselbe Absage noch einmal geschrieben —
-- von der App und einer älteren App zugleich — lässt sie stehen. Mit der Zeit
-- geht der Vermerk der Function (`gemeldet_am`): Die neue Absage ist noch
-- niemandem gemeldet.
create or replace function public.absage_vermerken()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  person uuid;
  woche  text := public.woche_im_schluessel(new.task_key);
begin
  select m.person_id into person
    from public.members m
   where m.user_id = new.user_id and m.congregation_id = new.congregation_id;
  if person is null or woche is null then
    return new;
  end if;
  if new.status = 'verhindert' then
    insert into public.absagen (congregation_id, person_id, task_key, woche)
    values (new.congregation_id, person, new.task_key, woche::date)
    on conflict (congregation_id, task_key, person_id) do update
      set created_at = now(), gemeldet_am = null
      where not (tg_op = 'UPDATE' and old.status = 'verhindert');
  elsif tg_op = 'UPDATE' and old.status = 'verhindert' then
    delete from public.absagen
     where congregation_id = new.congregation_id and task_key = new.task_key and person_id = person;
  end if;
  return new;
end;
$$;

revoke all on function public.absage_vermerken() from public;
revoke all on function public.absage_vermerken() from anon, authenticated;

drop trigger if exists confirmations_absage on public.confirmations;
create trigger confirmations_absage
  after insert or update of status on public.confirmations
  for each row execute function public.absage_vermerken();

-- Was beim Einführen schon abgesagt war, gleich mitnehmen — wiederholbar.
insert into public.absagen (congregation_id, person_id, task_key, woche)
select c.congregation_id, m.person_id, c.task_key, public.woche_im_schluessel(c.task_key)::date
  from public.confirmations c
  join public.members m on m.user_id = c.user_id and m.congregation_id = c.congregation_id
 where c.status = 'verhindert'
   and m.person_id is not null
   and public.woche_im_schluessel(c.task_key) is not null
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Ein Ersatzgesuch endet mit seiner Absage (14.11.2026)
-- ---------------------------------------------------------------------------
-- „Ersatz gesucht" (Function `substitute`, Aufruf 'seek') steht in der Glocke
-- aller, die den Hilfsdienst übernehmen dürften — gemeint ist, solange die
-- Absage steht. Geht sie, ist das Gesuch erledigt: Jemand ist eingesprungen,
-- der Planer hat den Platz neu besetzt oder freigegeben, der Absagende hat doch
-- bestätigt, der Dienst oder das Konto ist fort. Die App bietet dann nichts
-- mehr an (`handlungZu`), die Zeile blieb aber stehen, und wer darauf tippte,
-- fand nichts. Aufgeräumt hatten nur das Einspringen und „Doch bestätigen" in
-- der Function; das Umbesetzen durch den Planer nicht.
--
-- Die Regel: **Ein Gesuch steht, solange zu seinem Platz eine Absage steht.**
-- Gefragt wird nach jeder Zusage, die geht oder ihren Stand wechselt — steht
-- danach keine Absage mehr, gehen die Zeilen. Hier, an der Absage selbst, für
-- jeden Weg, auf dem sie geht. Security definer, weil die Zeilen in fremden
-- Glocken stehen.
create or replace function public.ersatzgesuch_beenden()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
      from public.confirmations c
     where c.congregation_id = old.congregation_id
       and c.task_key = old.task_key
       and c.status = 'verhindert'
  ) then
    delete from public.notifications n
     where n.congregation_id = old.congregation_id
       and n.task_key = old.task_key
       and n.title = 'Ersatz gesucht';
  end if;
  return null;
end;
$$;

revoke all on function public.ersatzgesuch_beenden() from public;
revoke all on function public.ersatzgesuch_beenden() from anon, authenticated;

drop trigger if exists confirmations_gesuch on public.confirmations;
create trigger confirmations_gesuch
  after delete or update of status on public.confirmations
  for each row execute function public.ersatzgesuch_beenden();

create or replace function public.alte_daten_loeschen(trocken boolean default false)
returns table (tabelle text, zeilen bigint)
language plpgsql security definer
set search_path = public
as $$
declare
  montag constant date := date_trunc('week', current_date)::date;
  ein_jahr constant timestamptz := (montag - 7 * 52)::timestamptz;
  acht_wochen constant timestamptz := (montag - 7 * 8)::timestamptz;
  regel record;
  n bigint;
begin
  for regel in
    select r.name, r.bedingung, r.grenze
      from (values
        -- Die Wochen und was zu ihnen gehört: ein Jahr.
        ('weeks', 'start < $1', ein_jahr),
        ('fs_weeks', 'start < $1', ein_jahr),
        ('confirmations', 'coalesce(woche_im_schluessel(task_key), to_char(created_at, ''YYYY-MM-DD'')) < to_char($1, ''YYYY-MM-DD'')', ein_jahr),
        ('assignment_log', 'coalesce(woche_im_schluessel(task_key), to_char(sent_at, ''YYYY-MM-DD'')) < to_char($1, ''YYYY-MM-DD'')', ein_jahr),
        ('gruppenbesuche', 'woche < $1', ein_jahr),
        ('vortraege', 'woche < $1', ein_jahr),
        ('anlaesse', 'woche < $1', ein_jahr),
        ('anwesenheit', 'woche < $1', ein_jahr),
        -- Eine Tausch-Anfrage, deren früherer Tag vorbei ist, beantwortet
        -- niemand mehr (T153). Die App zeigt sie ab dem Tag danach nicht mehr.
        ('tausch_anfragen', 'bis < $1', montag::timestamptz),
        -- Ein „Nein, danke" auf ein Gesuch, dessen Woche vorbei ist, fragt
        -- niemand mehr ab — die App legt Vergangenes ohnehin nicht vor.
        ('abgelehnte_gesuche', 'coalesce(woche_im_schluessel(task_key), to_char(created_at, ''YYYY-MM-DD'')) < to_char($1, ''YYYY-MM-DD'')', montag::timestamptz),
        ('plaene', 'bis < $1', ein_jahr),
        ('plan_eintraege', 'datum < $1', ein_jahr),
        ('absagen', 'woche < $1', ein_jahr),
        -- Abwesenheiten ein Jahr ab ihrem Ende — die Auswertung rechnet mit ihnen
        -- (T126, 17.10.2026). Ihr Grund geht nach acht Wochen (unten).
        ('absences', 'to_date < $1', ein_jahr),
        -- Alles andere: acht Wochen.
        ('notifications', 'created_at < $1', acht_wochen),
        -- Fehlermeldungen von den Geräten (T171): Ein Fehler, den acht Wochen
        -- niemand angesehen hat, wird nicht mehr gesucht.
        ('geraete_fehler', 'at < $1', acht_wochen),
        ('reminder_log', 'sent_on < $1', acht_wochen),
        ('trolley_termine', 'datum < $1', acht_wochen),
        ('anmelde_links', 'gueltig_bis < $1', acht_wochen),
        -- Ein Einmal-Code, der nicht eingelöst wurde: sobald er abgelaufen ist.
        ('anmelde_einmalcodes', 'gueltig_bis < $1', now()),
        -- Die Bremse gegen Raten: ein Tag.
        ('anmelde_fehlversuche', 'at < $1', now() - interval '1 day'),
        -- Das Protokoll von Supabase Auth: acht Wochen.
        ('auth.audit_log_entries', 'created_at < $1', acht_wochen),
        -- Die Anmeldung eines Geräts mit IP-Adresse und Browserkennung: ein
        -- Jahr ohne Nutzung (19.10.2026). Ohne Höchstdauer räumt Supabase sie
        -- nie ab; `updated_at` rückt bei jeder Erneuerung des Tokens nach
        -- (gemessen). Das Gerät braucht danach einen neuen Link.
        ('auth.sessions', 'updated_at < $1', ein_jahr)
      ) as r(name, bedingung, grenze)
  loop
    -- Ohne Schema heißt `public` (search_path); `regclass` schreibt den Namen
    -- so, dass er genau diese Tabelle trifft.
    begin
      if trocken then
        execute format('select count(*) from %s where %s', regel.name::regclass, regel.bedingung) into n using regel.grenze;
      else
        execute format('delete from %s where %s', regel.name::regclass, regel.bedingung) using regel.grenze;
        get diagnostics n = row_count;
      end if;
    exception when insufficient_privilege then
      -- Die Tabellen von Supabase gehören nicht uns. Entzieht Supabase das
      -- Recht daran, räumen die übrigen Regeln trotzdem; `zeilen` bleibt leer.
      raise warning 'alte_daten_loeschen: kein Recht an %', regel.name;
      n := null;
    end;
    tabelle := regel.name;
    zeilen := n;
    return next;
  end loop;

  -- Der Grund einer Abwesenheit: acht Wochen ab ihrem Ende. Den Zeitraum
  -- braucht die Auswertung ein Jahr, den Grund niemand so lange (17.10.2026).
  if trocken then
    select count(*) into n from public.absences where to_date < acht_wochen and reason <> '';
  else
    update public.absences set reason = '' where to_date < acht_wochen and reason <> '';
    get diagnostics n = row_count;
  end if;
  tabelle := 'absences.reason';
  zeilen := n;
  return next;
end;
$$;

revoke all on function public.alte_daten_loeschen(boolean) from public;
revoke all on function public.alte_daten_loeschen(boolean) from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ohne Anmeldung keine Tabelle
-- ---------------------------------------------------------------------------
-- Vor der Anmeldung liest und schreibt die App nichts an den Tabellen (Anmelden
-- und Kalender laufen über Functions mit der Dienstrolle). Lässt sich ein
-- abgelaufenes Token nicht erneuern, fragt supabase-js aber still mit dem
-- öffentlichen Schlüssel weiter. Mit Recht und Richtlinie käme dann „0 Zeilen"
-- ohne Fehler — die App hielte das für „keine Mitgliedschaft" und ein Löschen
-- für gelungen. Ohne Recht scheitert es mit 42501. Die Vorgabe gilt für jede
-- Tabelle, die die Rolle dieses Laufs noch anlegt.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- ---------------------------------------------------------------------------
-- Erste Einrichtung
-- ---------------------------------------------------------------------------
-- Eine neue Versammlung legt `scripts/versammlung-anlegen.mjs` an: die
-- Versammlung, ihre Standard-Dienste, die Person ihres ersten Admins (mit
-- vorgemerktem Admin-Recht) und dessen Anmelde-Link. SQL braucht es dafür
-- nicht.
--
-- Ein Kennwort und ein Registrieren gibt es nicht (seit 15.10.2026). Jedes
-- weitere Mitglied bekommt seinen Link vom Admin in der App — per Nachricht oder
-- auf einem Zettel (`send-invite`); das Konto entsteht bei der ersten Anmeldung
-- (`anmelden`), die Rechte kommen aus der Vormerkung an der Person. Bis zum
-- 16.10.2026 stand hier noch der Weg über Dashboard-Konto und Einladungscode.
-- =============================================================================
