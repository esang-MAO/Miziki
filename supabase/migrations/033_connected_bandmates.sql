-- =====================================================================
-- Migration 33: bandmates, featured artists and labelmates on the
-- Connected shelf (docs/20_CONNECTED.md)
--
-- artist_connections.role gains three values, so
-- artist_connections_role_check is dropped and re-added, named the same:
--   'bandmate'  -- someone this artist shared a band with
--   'featured'  -- someone credited alongside them on two or more tracks
--   'labelmate' -- another artist on the label on most of their albums
-- and new nullable columns carry what the shelf shows about each record:
--   shared      -- tracks the two artists are credited on together
--   on_tracks   -- how many of this record's tracks credit the page artist
--   label_name, label_rank, label_big, label_genre -- for a labelmate, the
--     label it came from: rank 0 is the smaller of up to two labels,
--     label_big marks one with more than 20 artists, where only artists in
--     label_genre (the page artist's main genre) are listed.
-- artist_connections() returns them, closest links first.
--
-- Every cached artist is marked stale, so the next signed-in open of an
-- artist page refetches it with the new relationships. The stale rows
-- keep showing until then.
--
-- Guarded on 023, not 032: this only changes the Connected tables, and
-- 024 to 032 don't touch them.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 23) then
    raise exception 'migration 023 must be applied before 033';
  end if;
end $$;

alter table public.artist_connections drop constraint artist_connections_role_check;
alter table public.artist_connections add constraint artist_connections_role_check
  check (role in ('member', 'band', 'collab', 'bandmate', 'featured', 'labelmate'));

alter table public.artist_connections
  add column shared      smallint check (shared is null or shared > 0),
  add column on_tracks   smallint check (on_tracks is null or on_tracks > 0),
  add column label_name  text check (label_name is null or char_length(label_name) between 1 and 300),
  add column label_rank  smallint check (label_rank is null or label_rank between 0 and 1),
  add column label_big   boolean,
  add column label_genre text check (label_genre is null or char_length(label_genre) between 1 and 100);

create or replace function public.artist_connections(p_name_norm text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select case
    when a.name_norm is null then jsonb_build_object('status', 'missing', 'artist', null, 'items', '[]'::jsonb)
    when a.mbid is null then jsonb_build_object(
      'status', case when a.fetched_at < now() - interval '30 days' then 'missing' else 'nomatch' end,
      'artist', null, 'items', '[]'::jsonb)
    else jsonb_build_object(
      'status', case when a.fetched_at < now() - interval '30 days' then 'stale' else 'fresh' end,
      'artist', jsonb_build_object('mbid', a.mbid, 'name', a.name, 'urls', a.urls),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'release_group_mbid', c.release_group_mbid, 'title', c.title, 'year', c.year,
                 'via_mbid', c.via_mbid, 'via_name', c.via_name, 'role', c.role, 'buy_url', c.buy_url,
                 'shared', c.shared, 'on_tracks', c.on_tracks,
                 'label_name', c.label_name, 'label_rank', c.label_rank,
                 'label_big', c.label_big, 'label_genre', c.label_genre)
               order by case c.role when 'member' then 0 when 'band' then 1 when 'collab' then 2
                                    when 'bandmate' then 3 when 'featured' then 4 else 5 end,
                        c.label_rank nulls first, c.shared desc nulls last,
                        c.via_name, c.year nulls last, c.title)
        from public.artist_connections c where c.artist_mbid = a.mbid), '[]'::jsonb))
  end
  from (select 1) one
  left join public.mb_artists a on a.name_norm = p_name_norm;
$$;

revoke all on function public.artist_connections(text) from public;
grant execute on function public.artist_connections(text) to anon, authenticated;

update public.mb_artists set fetched_at = now() - interval '31 days'
  where fetched_at >= now() - interval '30 days';

insert into private.schema_migrations (version) values (33);
