-- =====================================================================
-- Migration 39: a photo for the artist page (docs/82_ARTIST_PORTRAITS.md,
-- AP1)
--
-- Per artist, where one free photo of them is on Wikimedia Commons, and
-- who to credit for it. MusicBrainz holds no photos itself: its artist
-- page points to one, or to the artist's Wikidata page, which does. The
-- one writer is the mb-connections edge function (service role), asked
-- { portrait: name }; clients only read, through artist_portrait() below.
-- The picture itself is never stored here. The function passes it through
-- when an artist page asks for it.
--
-- Public catalog data, the same as mb_discography (migration 036): no
-- user_id anywhere, readable signed in or out.
--
-- picture_url null = looked up, and there is no photo that can be shown
-- with its credit (or artist_mbid is null too: no single artist has that
-- name). The row still records fetched_at so the same miss isn't asked
-- again for 30 days.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 38) then
    raise exception 'migration 038 must be applied before 039';
  end if;
end $$;

create table public.mb_portraits (
  name_norm   text primary key check (char_length(name_norm) between 1 and 200),
  artist_mbid uuid,
  picture_url text check (picture_url is null or picture_url like 'https://upload.wikimedia.org/%'),
  page_url    text check (page_url is null or page_url like 'https://commons.wikimedia.org/%'),
  author      text check (author is null or char_length(author) between 1 and 200),
  licence     text check (licence is null or char_length(licence) between 1 and 100),
  fetched_at  timestamptz not null default now(),
  -- no photo without somewhere to credit it
  constraint mb_portraits_credited check (picture_url is null or (artist_mbid is not null and page_url is not null and licence is not null))
);
create index mb_portraits_artist_idx on public.mb_portraits (artist_mbid);

alter table public.mb_portraits enable row level security;
create policy mb_portraits_select on public.mb_portraits for select to anon, authenticated using (true);
revoke all on public.mb_portraits from anon, authenticated;
grant select on public.mb_portraits to anon, authenticated;

-- ---------------------------------------------------------------------
-- artist_portrait(p_name_norm): what the cache knows about one artist's
-- photo (the client's normKey(), which the edge function's normName()
-- matches):
--   status 'missing' -- never looked up, or a miss older than 30 days
--   status 'none'    -- looked up, no photo to show
--   status 'fresh'   -- cached within the last 30 days
--   status 'stale'   -- cached, but older than 30 days (still returned)
-- portrait: {mbid, page_url, author, licence}, or null
-- ---------------------------------------------------------------------
create or replace function public.artist_portrait(p_name_norm text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'status', case
      when p.name_norm is null then 'missing'
      when p.picture_url is null then case when p.fetched_at < now() - interval '30 days' then 'missing' else 'none' end
      when p.fetched_at < now() - interval '30 days' then 'stale'
      else 'fresh' end,
    'portrait', case when p.picture_url is null then null else jsonb_build_object(
      'mbid', p.artist_mbid, 'page_url', p.page_url, 'author', p.author, 'licence', p.licence) end)
  from (select 1) one
  left join public.mb_portraits p on p.name_norm = p_name_norm;
$$;

revoke all on function public.artist_portrait(text) from public;
grant execute on function public.artist_portrait(text) to anon, authenticated;

-- AP2: the function checks a record is on someone's Connected shelf before
-- it fetches its cover.
create index artist_connections_release_group_idx on public.artist_connections (release_group_mbid);

insert into private.schema_migrations (version) values (39);
