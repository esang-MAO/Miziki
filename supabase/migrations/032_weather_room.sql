-- =====================================================================
-- Migration 32: the Weather room colour (WX1, docs/53_WEATHER.md)
--
-- shelf_finish gains a seventh id, 'weather' (Weather), the same way 031
-- added 'sky': profiles_shelf_finish_check is dropped and re-added, named
-- the same, with the seven ids.
--
-- Nothing reads this while the social side is switched off
-- (docs/52_SOCIAL_OFF.md): the app keeps room choices on the device. It
-- only has to be in place before the social side comes back, so a crate in
-- the Weather room can be published. Nothing here touches existing rows:
-- every saved shelf_finish is one of the six ids, all still allowed.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 31) then
    raise exception 'migration 031 must be applied before 032';
  end if;
end $$;

alter table public.profiles drop constraint profiles_shelf_finish_check;
alter table public.profiles add constraint profiles_shelf_finish_check
  check (shelf_finish in ('walnut', 'oak', 'teak', 'ash', 'black', 'sky', 'weather'));

insert into private.schema_migrations (version) values (32);
