-- =============================================================================
-- Vorgemerkte Termine der Versammlung (T242, 22. Dezember 2026)
-- =============================================================================
-- Besuch des Kreisaufsehers, Kongress und Gedächtnismahl stehen oft Monate
-- vorher fest, die Woche gibt es in der App erst mit ihrem Programm von jw.org.
-- Bis dahin steht der Termin hier: Alle sehen ihn auf dem Start, und beim
-- Anlegen der Woche wird er ihr Anlass. Lesen darf die Versammlung, schreiben,
-- wer zuteilt. Begründung an denselben Blöcken in `schema.sql`.
-- =============================================================================

create table if not exists public.anlaesse (
  id              text primary key check (id <> ''),
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  woche           date not null check (extract(isodow from woche) = 1),
  art             text not null check (art in ('co', 'mem', 'kongress')),
  von             date,
  bis             date,
  zeit            text not null default '' check (zeit ~ '^([0-2][0-9]:[0-5][0-9])?$'),
  ort             text not null default '' check (char_length(ort) <= 200),

  unique (congregation_id, woche),
  constraint anlaesse_in_der_woche check (von between woche and woche + 6),
  constraint anlaesse_ende_nach_anfang check (bis >= von)
);

alter table public.anlaesse enable row level security;

drop policy if exists anlaesse_select on public.anlaesse;
create policy anlaesse_select on public.anlaesse
  for select using (congregation_id = public.my_congregation_id());

drop policy if exists anlaesse_zuteilen on public.anlaesse;
create policy anlaesse_zuteilen on public.anlaesse
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

-- Das Aufräumen kennt die neue Tabelle: ein Jahr, wie die Wochen.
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
