-- =====================================================================
-- Migration 38: a shared listening rhythm is read only by those allowed
-- to see it.
--
-- profiles.listening_rhythm (007) was meant to be read through
-- get_listening_rhythm(), which checks can_view(). But profiles_select
-- (001) lets any signed-in account read any profile row, every column
-- included, so asking the table directly skipped that check: someone with
-- a private crate could have theirs read by a stranger.
--
-- Row policies can't hide one column, so the table-wide select is swapped
-- for one that names every column except this one. Everything else on a
-- profile stays readable as before, and the owner's write (007's column
-- grant) is unchanged.
--
-- A column added to profiles after this one can't be read until its
-- migration grants select on it.
-- =====================================================================

do $$ begin
  if not exists (select 1 from private.schema_migrations where version = 37) then
    raise exception 'migration 037 must be applied before 038';
  end if;
end $$;

revoke select on public.profiles from anon, authenticated;

-- Named from the table itself, so a column this file didn't know about is
-- granted too. Nothing for anon: profiles_select never let it read a row.
do $$ declare cols text; begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles' and column_name <> 'listening_rhythm';
  execute format('grant select (%s) on public.profiles to authenticated', cols);
end $$;

insert into private.schema_migrations (version) values (38);
