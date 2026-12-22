-- =============================================================================
-- Nachricht an Personen ohne Konto (T241, 22. Dezember 2026)
-- =============================================================================
-- In den Zusagen der Woche teilt oder kopiert der Planer für jemanden ohne
-- Konto eine fertige Nachricht. Wann, steht je Platz im Versand-Tagebuch — so
-- sehen es auch die anderen, die planen, und niemand schreibt zweimal. Der
-- Haken „weiß Bescheid" (`persoenlich_at`) bleibt davon unberührt: Er zählt wie
-- eine Zusage und kommt erst mit der Antwort. Begründung an denselben Blöcken
-- in `schema.sql`.
-- =============================================================================

alter table public.assignment_log
  add column if not exists nachricht_at timestamptz;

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
