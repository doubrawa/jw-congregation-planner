-- „Eingetragen von" wechselt nur mit einer neuen Zahl, nicht wenn beim Löschen
-- der Person ihre Spalte geleert wird.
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
