-- =====================================================================
-- Undo for migration 39 (AP1, docs/82_ARTIST_PORTRAITS.md). Never applied
-- by routine -- reverses 039_artist_portraits.sql by hand if it turns out
-- to be a bad migration. Redeploy the older mb-connections function first,
-- or its photo lookups will fail to save.
-- =====================================================================

drop index if exists public.artist_connections_release_group_idx;
drop function if exists public.artist_portrait(text);
drop table if exists public.mb_portraits;

delete from private.schema_migrations where version = 39;
