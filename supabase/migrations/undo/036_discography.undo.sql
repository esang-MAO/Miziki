-- =====================================================================
-- Undo for migration 36 (MZF-1 PR 8, docs/70_MIZIKI_FORMAT.md). Never
-- applied by routine -- reverses 036_discography.sql by hand if it turns
-- out to be a bad migration. Redeploy the older mb-connections function
-- first, or its discography lookups will fail to save.
-- =====================================================================

drop function if exists public.artist_discography(text);
drop table if exists public.mb_discography;

delete from private.schema_migrations where version = 36;
