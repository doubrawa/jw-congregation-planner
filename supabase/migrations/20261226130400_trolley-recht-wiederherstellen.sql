-- Das Trolley-Recht prüft die Datenbank nur bei einem angemeldeten Konto: Die
-- Function prüft es selbst, und eine Sicherung muss sich zurückspielen lassen.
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
