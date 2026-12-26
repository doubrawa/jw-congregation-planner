-- Mit dem Konto enden auch Anmelde-Link und Kalender-Abo der Person.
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

-- Abos ohne Konto stammen von entfernten Konten: Ausstellen kann sie nur, wer
-- angemeldet ist, und beenden sonst niemand mehr.
delete from public.kalender_abos a
 where not exists (select 1 from public.members m where m.person_id = a.person_id);
