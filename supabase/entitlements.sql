-- Pro plan per user. Run in Supabase → SQL Editor.
-- Users can only READ their own row. Only the server (with the secret key) writes, after Stripe confirms a payment.

create table if not exists public.entitlements (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  plan       text not null default 'free',
  paid_until timestamptz
);

-- The last Stripe Checkout session recorded, so a payment Stripe re-sends isn't counted twice
alter table public.entitlements add column if not exists last_session_id text;

alter table public.entitlements enable row level security;

drop policy if exists "Users can read their own entitlement" on public.entitlements;
create policy "Users can read their own entitlement"
  on public.entitlements for select to authenticated
  using ((select auth.uid()) = user_id);

-- School emails that already used their free semester. Only a SHA-256 hash of the address is stored.
-- It stays after the account is deleted, so deleting and re-signing up doesn't give another free semester.
-- No policies: only the server (secret key) can read or write it.
create table if not exists public.edu_trials (
  email_hash text primary key,
  user_id    uuid references auth.users (id) on delete set null,
  claimed_at timestamptz not null default now()
);
alter table public.edu_trials enable row level security;
revoke all on public.edu_trials from anon, authenticated;
grant select, insert, delete on public.edu_trials to service_role;

revoke insert, update, delete, truncate on public.entitlements from anon, authenticated;
revoke select on public.entitlements from anon;
grant select on public.entitlements to authenticated;
grant select, insert, update, delete on public.entitlements to service_role;
