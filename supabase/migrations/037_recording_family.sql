-- =====================================================================
-- Migration 37: a song's family, for the credits page
-- (docs/71_THREADS.md, TH7)
--
-- Per song (artist + title), what MusicBrainz lists it as sampling or
-- covering, and what later sampled or covered it. The one writer is the
-- mb-connections edge function (service role), asked
-- { family: {artist, title} }; clients only read, through
-- recording_family() below.
--
-- Public catalog data, the same as mb_discography (migration 036): no
-- user_id anywhere, readable signed in or out.
--
-- recording_mbid null = MusicBrainz was asked and had no one recording by
-- that artist and title; the row still records fetched_at so the same miss
-- isn't asked again for 30 days.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 36) then
    raise exception 'migration 036 must be applied before 037';
  end if;
end $$;

create table public.mb_recording_family (
  song_key       text primary key check (char_length(song_key) between 3 and 401),
  recording_mbid uuid,
  items          jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  fetched_at     timestamptz not null default now()
);

alter table public.mb_recording_family enable row level security;
create policy mb_recording_family_select on public.mb_recording_family for select to anon, authenticated using (true);
revoke all on public.mb_recording_family from anon, authenticated;
grant select on public.mb_recording_family to anon, authenticated;

-- ---------------------------------------------------------------------
-- recording_family(p_song_key): what the cache knows about one song, keyed
-- normName(artist) || '|' || normName(title) (the client's normKey()):
--   status 'missing' -- never looked up, or a miss older than 30 days
--   status 'nomatch' -- looked up, no one recording matched
--   status 'fresh'   -- cached within the last 30 days
--   status 'stale'   -- cached, but older than 30 days (still returned)
-- items: [{rel: 'samples'|'sampled_by'|'cover_of'|'covered_by', title,
--          artist, year}]
-- ---------------------------------------------------------------------
create or replace function public.recording_family(p_song_key text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'status', case
      when f.song_key is null then 'missing'
      when f.recording_mbid is null then case when f.fetched_at < now() - interval '30 days' then 'missing' else 'nomatch' end
      when f.fetched_at < now() - interval '30 days' then 'stale'
      else 'fresh' end,
    'items', coalesce(f.items, '[]'::jsonb))
  from (select 1) one
  left join public.mb_recording_family f on f.song_key = p_song_key;
$$;

revoke all on function public.recording_family(text) from public;
grant execute on function public.recording_family(text) to anon, authenticated;

insert into private.schema_migrations (version) values (37);
