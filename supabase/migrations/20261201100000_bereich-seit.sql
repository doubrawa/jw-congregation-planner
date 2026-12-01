-- =============================================================================
-- Seit wann eine Person ihre Bereiche hat (1. Dezember 2026, T226)
-- =============================================================================
-- Bereich → Tag (ISO). Die App setzt den Tag, wenn ein Bereich dazukommt; die
-- Auswertung zählt die Wartezeit erst ab da. Die Bereiche, die es schon gibt,
-- bekommen keinen Tag — wann sie dazukamen, weiß niemand. Begründung am selben
-- Block in `schema.sql`.
-- =============================================================================

alter table public.persons
  add column if not exists priv_seit jsonb not null default '{}'::jsonb;
