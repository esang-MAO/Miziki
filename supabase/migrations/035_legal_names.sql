-- =====================================================================
-- Migration 35: credit links to stage names (docs/64_CREDIT_LINKS.md, LC1)
--
-- Credits on a record often carry a legal name ("Kendrick Duckworth")
-- where the library knows the artist by their stage name ("Kendrick
-- Lamar"). This caches, per credited name, the artist MusicBrainz lists
-- that name as the legal name of, so tapping the credit can open that
-- artist's page. The one writer is the mb-connections edge function
-- (service role); clients only read, through legal_names() below.
--
-- Public catalog data, the same as mb_artists (migration 023): no user_id
-- anywhere, readable signed in or out.
--
-- artist_mbid null = MusicBrainz was asked and had no single artist with
-- that legal name; the row still records fetched_at so the same miss
-- isn't asked again for 30 days.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 34) then
    raise exception 'migration 034 must be applied before 035';
  end if;
end $$;

create table public.mb_legal_names (
  name_norm   text primary key check (char_length(name_norm) between 1 and 200),
  artist_mbid uuid,
  artist_name text check (artist_name is null or char_length(artist_name) between 1 and 300),
  fetched_at  timestamptz not null default now()
);

alter table public.mb_legal_names enable row level security;
create policy mb_legal_names_select on public.mb_legal_names for select to anon, authenticated using (true);
revoke all on public.mb_legal_names from anon, authenticated;
grant select on public.mb_legal_names to anon, authenticated;

-- ---------------------------------------------------------------------
-- legal_names(p_names): what the cache knows about up to 50 credited
-- names (each the client's normKey(), which the edge function's
-- normName() matches), one entry per distinct name:
--   status 'missing' -- never looked up, or a miss older than 30 days
--   status 'nomatch' -- looked up, no single artist has that legal name
--   status 'fresh'   -- cached within the last 30 days
--   status 'stale'   -- cached, but older than 30 days (still returned)
-- ---------------------------------------------------------------------
create or replace function public.legal_names(p_names text[])
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name_norm', n.name_norm,
    'status', case
      when l.name_norm is null then 'missing'
      when l.artist_mbid is null then case when l.fetched_at < now() - interval '30 days' then 'missing' else 'nomatch' end
      when l.fetched_at < now() - interval '30 days' then 'stale'
      else 'fresh' end,
    'artist_name', l.artist_name) order by n.name_norm), '[]'::jsonb)
  from (select distinct x as name_norm from unnest((p_names)[1:50]) x where x is not null and x <> '') n
  left join public.mb_legal_names l on l.name_norm = n.name_norm;
$$;

revoke all on function public.legal_names(text[]) from public;
grant execute on function public.legal_names(text[]) to anon, authenticated;

insert into private.schema_migrations (version) values (35);
