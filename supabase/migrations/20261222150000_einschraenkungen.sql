-- =============================================================================
-- Einschränkungen für „Automatisch" (T244, 22. Dezember 2026)
-- =============================================================================
-- Woran sich das automatische Zuteilen bei einer Person hält: nur in geraden
-- oder ungeraden Kalenderwochen, nur an einem der beiden Tage, nie zusammen mit
-- einer bestimmten anderen Person. Lesen und schreiben nur Admin und Planer —
-- wie die Planer-Notiz, deshalb eigene Tabellen. Begründung an denselben
-- Blöcken in `schema.sql`.
-- =============================================================================

create table if not exists public.einschraenkungen (
  person_id       uuid primary key,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  wochen          text check (wochen in ('gerade', 'ungerade')),
  zusammenkunft   text check (zusammenkunft in ('mid', 'we')),

  constraint einschraenkungen_nicht_leer check (wochen is not null or zusammenkunft is not null),
  constraint einschraenkungen_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

create index if not exists einschraenkungen_congregation_idx
  on public.einschraenkungen (congregation_id);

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
