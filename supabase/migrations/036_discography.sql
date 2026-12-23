-- =====================================================================
-- Migration 36: an artist's discography, for the record format
-- (docs/70_MIZIKI_FORMAT.md, MZF-1 PR 8)
--
-- Per artist, their own albums, singles and EPs from MusicBrainz, each
-- with its first release date: the record format uses it to tell a new
-- edition of an album exactly (rule 7) and to put the singles you own in
-- release order (rule 6). The one writer is the mb-connections edge
-- function (service role), asked { discography: name }; clients only
-- read, through artist_discography() below.
--
-- Public catalog data, the same as mb_artists (migration 023): no user_id
-- anywhere, readable signed in or out.
--
-- artist_mbid null = MusicBrainz was asked and had no single artist by
-- that name; the row still records fetched_at so the same miss isn't
-- asked again for 30 days.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 35) then
    raise exception 'migration 035 must be applied before 036';
  end if;
end $$;

create table public.mb_discography (
  name_norm   text primary key check (char_length(name_norm) between 1 and 200),
  artist_mbid uuid,
  items       jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  fetched_at  timestamptz not null default now()
);

alter table public.mb_discography enable row level security;
create policy mb_discography_select on public.mb_discography for select to anon, authenticated using (true);
revoke all on public.mb_discography from anon, authenticated;
grant select on public.mb_discography to anon, authenticated;

-- ---------------------------------------------------------------------
-- artist_discography(p_name_norm): what the cache knows about one artist
-- (the client's normKey(), which the edge function's normName() matches):
--   status 'missing' -- never looked up, or a miss older than 30 days
--   status 'nomatch' -- looked up, no single artist has that name
--   status 'fresh'   -- cached within the last 30 days
--   status 'stale'   -- cached, but older than 30 days (still returned)
-- items: [{title, title_norm, type: 'album'|'single'|'ep', date}]
-- ---------------------------------------------------------------------
create or replace function public.artist_discography(p_name_norm text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'status', case
      when d.name_norm is null then 'missing'
      when d.artist_mbid is null then case when d.fetched_at < now() - interval '30 days' then 'missing' else 'nomatch' end
      when d.fetched_at < now() - interval '30 days' then 'stale'
      else 'fresh' end,
    'items', coalesce(d.items, '[]'::jsonb))
  from (select 1) one
  left join public.mb_discography d on d.name_norm = p_name_norm;
$$;

revoke all on function public.artist_discography(text) from public;
grant execute on function public.artist_discography(text) to anon, authenticated;

insert into private.schema_migrations (version) values (36);
