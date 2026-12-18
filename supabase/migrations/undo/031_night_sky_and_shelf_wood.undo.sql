-- =====================================================================
-- Undo for migration 31 (PS10, docs/50_PROFILE_SIDES.md). Never applied
-- by routine -- reverses 031_night_sky_and_shelf_wood.sql by hand if it
-- turns out to be a bad migration.
--
-- Anyone who picked Night sky is moved back to Sundown (null, which the
-- app reads as Sundown) first, or the narrower check can't be re-added;
-- the shelf_wood column and its grant go with the column.
-- =====================================================================

update public.profiles set shelf_finish = null where shelf_finish = 'sky';

alter table public.profiles drop constraint profiles_shelf_finish_check;
alter table public.profiles add constraint profiles_shelf_finish_check
  check (shelf_finish in ('walnut', 'oak', 'teak', 'ash', 'black'));

revoke update (shelf_wood) on public.profiles from authenticated;
alter table public.profiles drop column shelf_wood;

delete from private.schema_migrations where version = 31;
