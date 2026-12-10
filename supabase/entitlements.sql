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

revoke insert, update, delete, truncate on public.entitlements from anon, authenticated;
revoke select on public.entitlements from anon;
grant select on public.entitlements to authenticated;
grant select, insert, update, delete on public.entitlements to service_role;
