-- =====================================================================
-- Undo for migration 33 (docs/20_CONNECTED.md). Never applied by routine
-- -- reverses 033_connected_bandmates.sql by hand if it turns out to be a
-- bad migration.
--
-- Bandmate, featured and labelmate rows are deleted first, or the
-- narrower role check can't be re-added. The cached artists are marked
-- stale again so the older edge function refills them. Redeploy the
-- older mb-connections function before running this, or it will write
-- rows the old table no longer takes.
-- =====================================================================

delete from public.artist_connections where role in ('bandmate', 'featured', 'labelmate');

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
                 'via_mbid', c.via_mbid, 'via_name', c.via_name, 'role', c.role, 'buy_url', c.buy_url)
               order by case c.role when 'member' then 0 when 'band' then 1 else 2 end,
                        c.via_name, c.year nulls last, c.title)
        from public.artist_connections c where c.artist_mbid = a.mbid), '[]'::jsonb))
  end
  from (select 1) one
  left join public.mb_artists a on a.name_norm = p_name_norm;
$$;

revoke all on function public.artist_connections(text) from public;
grant execute on function public.artist_connections(text) to anon, authenticated;

alter table public.artist_connections
  drop column shared, drop column on_tracks, drop column label_name,
  drop column label_rank, drop column label_big, drop column label_genre;

alter table public.artist_connections drop constraint artist_connections_role_check;
alter table public.artist_connections add constraint artist_connections_role_check
  check (role in ('member', 'band', 'collab'));

update public.mb_artists set fetched_at = now() - interval '31 days'
  where fetched_at >= now() - interval '30 days';

delete from private.schema_migrations where version = 33;
