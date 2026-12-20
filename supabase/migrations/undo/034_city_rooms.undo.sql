-- =====================================================================
-- Undo for migration 34 (CR1, docs/60_CITY_ROOMS.md). Never applied by
-- routine -- reverses 034_city_rooms.sql by hand if it turns out to be a
-- bad migration.
--
-- Anyone who published a city room is moved back to Sundown (null, which
-- the app reads as Sundown) first, or the narrower check can't be re-added.
-- =====================================================================

update public.profiles set shelf_finish = null
  where shelf_finish not in ('walnut', 'oak', 'teak', 'ash', 'black', 'sky', 'weather');

alter table public.profiles drop constraint profiles_shelf_finish_check;
alter table public.profiles add constraint profiles_shelf_finish_check
  check (shelf_finish in ('walnut', 'oak', 'teak', 'ash', 'black', 'sky', 'weather'));

delete from private.schema_migrations where version = 34;
