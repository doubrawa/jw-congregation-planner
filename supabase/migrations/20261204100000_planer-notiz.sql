-- =============================================================================
-- Planer-Notiz und Personen beim Planer (4. Dezember 2026)
-- =============================================================================
-- Die Planer-Notiz: ein freier Hinweis an einer Person, den das Zuteilen unter
-- ihrem Namen zeigt. Lesen und schreiben nur Admin und Planer — eine eigene
-- Tabelle, weil `persons` die ganze Versammlung liest.
--
-- Der Planer pflegt die Personen wie der Admin (Personen, Haushalte,
-- Abwesenheiten) und sieht dafür die Mitglieder. Beim Admin bleiben Rechte und
-- Konten: `persons_pruefen` weist das Vormerken eines Rechts und das Entfernen
-- einer Person mit Konto ab. Wer die Gruppe wechselt, verliert sein Amt in der
-- alten jetzt in der Datenbank (`aemter_beenden`) — die Gruppe ändert der
-- Planer nicht selbst. Begründung an denselben Blöcken in `schema.sql`.
-- =============================================================================

create table if not exists public.planer_notizen (
  person_id       uuid primary key,
  congregation_id uuid not null references public.congregations (id) on delete cascade,
  notiz           text not null check (btrim(notiz) <> '' and char_length(notiz) <= 500),

  constraint planer_notizen_person_fk foreign key (person_id, congregation_id)
    references public.persons (id, congregation_id) on delete cascade
);

create index if not exists planer_notizen_congregation_idx
  on public.planer_notizen (congregation_id);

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

drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select using (
    user_id = auth.uid()
    or (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  );

drop policy if exists persons_write on public.persons;
create policy persons_write on public.persons
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

drop policy if exists households_write on public.households;
create policy households_write on public.households
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());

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

alter table public.planer_notizen enable row level security;
revoke all on public.planer_notizen from anon;

drop policy if exists planer_notizen_zuteilen on public.planer_notizen;
create policy planer_notizen_zuteilen on public.planer_notizen
  for all
  using (congregation_id = public.my_congregation_id() and public.darf_zuteilen())
  with check (congregation_id = public.my_congregation_id() and public.darf_zuteilen());
