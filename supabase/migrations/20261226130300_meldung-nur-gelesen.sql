-- An den eigenen Mitteilungen ändert ein Konto nur `read`.
revoke update on public.notifications from anon, authenticated;
grant update (read) on public.notifications to authenticated;
