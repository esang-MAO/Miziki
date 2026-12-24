-- =====================================================================
-- Undo for migration 37 (TH7, docs/71_THREADS.md). Never applied by
-- routine -- reverses 037_recording_family.sql by hand if it turns out to
-- be a bad migration. Redeploy the older mb-connections function first,
-- or its family lookups will fail to save.
-- =====================================================================

drop function if exists public.recording_family(text);
drop table if exists public.mb_recording_family;

delete from private.schema_migrations where version = 37;
