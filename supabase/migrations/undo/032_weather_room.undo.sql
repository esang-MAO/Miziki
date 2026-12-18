-- =====================================================================
-- Undo for migration 32 (WX1, docs/53_WEATHER.md). Never applied by
-- routine -- reverses 032_weather_room.sql by hand if it turns out to be a
-- bad migration.
--
-- Anyone who published the Weather room is moved back to Sundown (null,
-- which the app reads as Sundown) first, or the narrower check can't be
-- re-added.
-- =====================================================================

update public.profiles set shelf_finish = null where shelf_finish = 'weather';

alter table public.profiles drop constraint profiles_shelf_finish_check;
alter table public.profiles add constraint profiles_shelf_finish_check
  check (shelf_finish in ('walnut', 'oak', 'teak', 'ash', 'black', 'sky'));

delete from private.schema_migrations where version = 32;
