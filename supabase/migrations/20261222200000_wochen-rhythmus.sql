-- =============================================================================
-- Ein Rhythmus statt gerade und ungerade (T245, 22. Dezember 2026)
-- =============================================================================
-- „Alle 3 Wochen ab der Woche vom 21.12." ließ sich nicht einstellen: Eine
-- Einschränkung kannte nur gerade und ungerade Kalenderwochen. Jetzt sagt sie,
-- alle wie viele Wochen und ab welcher — zwei Wochen decken beides ab.
--
-- `wochen` bleibt vorerst stehen: Stände der App von davor fragen beim Laden
-- noch danach. Begründung am selben Block in `schema.sql`.
-- =============================================================================

alter table public.einschraenkungen
  add column if not exists alle_wochen smallint check (alle_wochen between 2 and 52),
  add column if not exists ab_woche    date check (extract(isodow from ab_woche) = 1);

alter table public.einschraenkungen drop constraint if exists einschraenkungen_nicht_leer;
alter table public.einschraenkungen
  add constraint einschraenkungen_nicht_leer check (alle_wochen is not null or zusammenkunft is not null or wochen is not null);

alter table public.einschraenkungen drop constraint if exists einschraenkungen_rhythmus;
alter table public.einschraenkungen
  add constraint einschraenkungen_rhythmus check ((alle_wochen is null) = (ab_woche is null));

-- Was schon eingestellt ist, wird „alle 2 Wochen", gezählt ab der nächsten
-- Woche, die passt. Nach der KW 53 kommt die KW 1 — deshalb drei Wochen weit
-- suchen und nicht einfach eine weiter gehen.
update public.einschraenkungen
   set alle_wochen = 2,
       ab_woche = (
         select min(montag)::date
           from generate_series(date_trunc('week', current_date), date_trunc('week', current_date) + interval '2 weeks', interval '1 week') as montag
          where extract(week from montag)::int % 2 = case wochen when 'gerade' then 0 else 1 end
       ),
       wochen = null
 where wochen is not null;
