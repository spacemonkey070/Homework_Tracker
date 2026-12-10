-- HW Tracker account storage. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- One row per user per data set ('homework', 'classes', 'hwSettings'), holding the same JSON
-- the pages already keep in the browser.

create table if not exists public.user_data (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key        text not null check (key in ('homework', 'classes', 'hwSettings')),
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key),
  constraint user_data_size check (pg_column_size(value) < 2000000) -- about 2 MB per data set
);

-- The server's clock sets updated_at, so a wrong device clock can't confuse sync
create or replace function public.user_data_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists user_data_touch on public.user_data;
create trigger user_data_touch
  before insert or update on public.user_data
  for each row execute function public.user_data_touch();

-- Row Level Security: each signed-in user can only see and change their own rows
alter table public.user_data enable row level security;

drop policy if exists "Users read own data" on public.user_data;
create policy "Users read own data" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add own data" on public.user_data;
create policy "Users add own data" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users change own data" on public.user_data;
create policy "Users change own data" on public.user_data
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own data" on public.user_data;
create policy "Users delete own data" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- "Grant API access to new tables automatically" is off, so open this one table to signed-in users only
revoke all on public.user_data from anon;
grant select, insert, update, delete on public.user_data to authenticated;
