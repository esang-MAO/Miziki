-- =====================================================================
-- Undo for migration 38. Never applied by routine: reverses
-- 038_listening_rhythm_private.sql by hand if it turns out to be a bad
-- migration. It also brings back the gap 038 closed: any signed-in account
-- can read any profile's listening_rhythm again.
-- =====================================================================

grant select on public.profiles to authenticated;

delete from private.schema_migrations where version = 38;
