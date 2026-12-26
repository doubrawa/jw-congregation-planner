-- Löscht ein Admin eine Person, geht ihr Konto mit — auch eines, das seine App
-- noch nicht kennt.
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
