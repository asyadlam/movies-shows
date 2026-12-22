-- Movies & Shows Tracker — Milestone 3 schema (Supabase / Postgres).
--
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again: tables/indexes use IF NOT EXISTS, policies and the
-- trigger are dropped and recreated.
--
-- Design:
--  * Every title belongs to one user (user_id -> auth.users). Seasons belong to a title.
--  * Row-level security is ON for both tables. Only the `authenticated` role has
--    policies, and each one is scoped to the signed-in user's own rows, so a
--    signed-out visitor (anon) gets zero rows, not an error page.
--  * RLS policies only FILTER rows; they do not grant access to a table. Tables created
--    by SQL (unlike the Table Editor) get no privileges for API roles, so this file
--    grants select/insert/update/delete to `authenticated` only, revokes the extra
--    default privileges (truncate, references, trigger) and grants nothing to `anon`.
--    Without the grants every API call fails with "permission denied for table ...".
--  * updated_at is kept fresh by a trigger (not by app code).
--  * The browser only ever uses the anon key. There is no service-role key anywhere.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.titles (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  external_source text not null check (external_source in ('tmdb', 'tvmaze', 'manual')),
  external_id     text,
  title           text not null,
  kind            text not null check (kind in ('movie', 'tv')),
  year            int,
  poster_url      text,
  poster_source   text,
  genres          text[] not null default '{}',
  summary         text,
  status          text not null check (status in ('watched', 'watching', 'want-to-watch')),
  verdict         text check (verdict in ('favorite', 'liked', 'didnt-like')),
  rating          int check (rating between 1 and 5),
  notes           text,
  date_watched    date,
  next_up         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.seasons (
  id               uuid primary key default gen_random_uuid(),
  title_id         uuid not null references public.titles (id) on delete cascade,
  season_number    int not null,
  episodes_total   int,
  episodes_watched int not null default 0,
  watched          boolean not null default false,
  verdict          text check (verdict in ('favorite', 'liked', 'didnt-like')),
  note             text,
  unique (title_id, season_number)
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index if not exists titles_user_id_idx on public.titles (user_id);
create index if not exists seasons_title_id_idx on public.seasons (title_id);

-- The same search result (source + external id) can never be added twice per user.
-- Manual titles have no external id and are not covered by this index.
create unique index if not exists titles_user_source_external_uniq
  on public.titles (user_id, external_source, external_id)
  where external_id is not null;

-- ---------------------------------------------------------------------------
-- updated_at: trigger (chosen over setting it in app code, so every update
-- path — app, SQL editor, future scripts — keeps it fresh)
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists titles_set_updated_at on public.titles;
create trigger titles_set_updated_at
  before update on public.titles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Table privileges (RLS below then limits which rows each user can touch)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.titles  to authenticated;
grant select, insert, update, delete on public.seasons to authenticated;

revoke truncate, references, trigger on public.titles  from authenticated;
revoke truncate, references, trigger on public.seasons from authenticated;
revoke all on public.titles  from anon;
revoke all on public.seasons from anon;

-- ---------------------------------------------------------------------------
-- Row-level security. No policy targets `anon`, so signed-out visitors see nothing.
-- ---------------------------------------------------------------------------

alter table public.titles  enable row level security;
alter table public.seasons enable row level security;

-- titles -------------------------------------------------------------------

drop policy if exists "titles_select_own" on public.titles;
create policy "titles_select_own" on public.titles
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "titles_insert_own" on public.titles;
create policy "titles_insert_own" on public.titles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "titles_update_own" on public.titles;
create policy "titles_update_own" on public.titles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);  -- a row can't be handed to another user

drop policy if exists "titles_delete_own" on public.titles;
create policy "titles_delete_own" on public.titles
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- seasons: allowed only when the parent title belongs to the signed-in user ---

drop policy if exists "seasons_select_own" on public.seasons;
create policy "seasons_select_own" on public.seasons
  for select to authenticated
  using (exists (
    select 1 from public.titles t
    where t.id = seasons.title_id and t.user_id = (select auth.uid())
  ));

drop policy if exists "seasons_insert_own" on public.seasons;
create policy "seasons_insert_own" on public.seasons
  for insert to authenticated
  with check (exists (
    select 1 from public.titles t
    where t.id = seasons.title_id and t.user_id = (select auth.uid())
  ));

drop policy if exists "seasons_update_own" on public.seasons;
create policy "seasons_update_own" on public.seasons
  for update to authenticated
  using (exists (
    select 1 from public.titles t
    where t.id = seasons.title_id and t.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.titles t
    where t.id = seasons.title_id and t.user_id = (select auth.uid())
  ));

drop policy if exists "seasons_delete_own" on public.seasons;
create policy "seasons_delete_own" on public.seasons
  for delete to authenticated
  using (exists (
    select 1 from public.titles t
    where t.id = seasons.title_id and t.user_id = (select auth.uid())
  ));
