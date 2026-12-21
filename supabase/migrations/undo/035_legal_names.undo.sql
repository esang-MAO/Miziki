-- =====================================================================
-- Undo for migration 35 (LC1, docs/64_CREDIT_LINKS.md). Never applied by
-- routine -- reverses 035_legal_names.sql by hand if it turns out to be a
-- bad migration. Redeploy the older mb-connections function first, or
-- its legal-name lookups will fail to save.
-- =====================================================================

drop function if exists public.legal_names(text[]);
drop table if exists public.mb_legal_names;

delete from private.schema_migrations where version = 35;
