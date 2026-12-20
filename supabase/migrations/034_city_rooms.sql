-- =====================================================================
-- Migration 34: the city room colours (CR1, docs/60_CITY_ROOMS.md)
--
-- shelf_finish gains the twenty-four city room ids
-- (src/profile/city-rooms.js), the same way 032 added 'weather':
-- profiles_shelf_finish_check is dropped and re-added, named the same,
-- with every id.
--
-- Nothing reads this while the social side is switched off
-- (docs/52_SOCIAL_OFF.md): the app keeps room choices on the device. It
-- only has to be in place before the social side comes back, so a crate in
-- a city room can be published. Nothing here touches existing rows: every
-- saved shelf_finish is one of the seven ids, all still allowed.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 32) then
    raise exception 'migration 032 must be applied before 034';
  end if;
end $$;

alter table public.profiles drop constraint profiles_shelf_finish_check;
alter table public.profiles add constraint profiles_shelf_finish_check
  check (shelf_finish in (
    'walnut', 'oak', 'teak', 'ash', 'black', 'sky', 'weather', 'new-york',
    'los-angeles', 'washington', 'philadelphia', 'chicago', 'detroit',
    'atlanta', 'miami', 'new-orleans', 'houston', 'denver', 'phoenix',
    'san-francisco', 'seattle', 'mexico-city', 'sao-paulo', 'london',
    'lagos', 'kinshasa', 'cairo', 'johannesburg', 'mumbai', 'tokyo',
    'sydney'));

insert into private.schema_migrations (version) values (34);
