-- =====================================================================
-- Migration 31: the Night sky room colour and the shelf wood
-- (PS10, docs/50_PROFILE_SIDES.md)
--
-- Two cosmetic choices friends see on your crate, published on the
-- profile row like 027_shelf_and_turntable.sql's shelf_finish/turntable:
--
--   1. shelf_finish gains a sixth id, 'sky' (Night sky). 027 wrote its
--      check inline, so Postgres named it profiles_shelf_finish_check;
--      it's dropped and re-added, named the same, with the six ids.
--   2. shelf_wood, new: the shelving's wood, 'maple', 'oak' or 'walnut'
--      (src/profile/shelf-wood.js's SHELF_WOODS). Nullable -- null reads
--      as oak, the default, in the app.
--
-- Nothing here touches existing rows: every saved shelf_finish is one of
-- the five ids, all still allowed, and shelf_wood starts null for all.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 30) then
    raise exception 'migration 030 must be applied before 031';
  end if;
end $$;

alter table public.profiles drop constraint profiles_shelf_finish_check;
alter table public.profiles add constraint profiles_shelf_finish_check
  check (shelf_finish in ('walnut', 'oak', 'teak', 'ash', 'black', 'sky'));

alter table public.profiles
  add column shelf_wood text constraint profiles_shelf_wood_check
    check (shelf_wood in ('maple', 'oak', 'walnut'));

-- the same additive column-level grant 027 used: profiles_update
-- (001_schema.sql, owner-only) still decides whose row; this lets that
-- UPDATE touch the new column.
grant update (shelf_wood) on public.profiles to authenticated;

insert into private.schema_migrations (version) values (31);
