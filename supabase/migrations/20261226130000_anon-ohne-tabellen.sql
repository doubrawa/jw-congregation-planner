-- Ohne Anmeldung keine Tabelle: Fragt supabase-js mit dem öffentlichen Schlüssel,
-- weil sich das Token nicht erneuern ließ, soll das scheitern (42501) statt
-- „0 Zeilen" zu liefern.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
