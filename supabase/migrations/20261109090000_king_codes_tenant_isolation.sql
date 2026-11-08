begin;

-- Explicitly enable RLS so a fresh database enforces the policies below.
-- PIN attempts and billing configuration remain server-only; no client
-- policies are created for either table.
alter table public.king_codes_profiles enable row level security;
alter table public.king_codes_codes enable row level security;
alter table public.king_codes_organisations enable row level security;
alter table public.king_codes_employees enable row level security;
alter table public.king_codes_attendance enable row level security;
alter table public.king_codes_payment_requests enable row level security;
alter table public.king_codes_subscriptions enable row level security;
alter table public.king_codes_analytics_events enable row level security;
alter table public.king_codes_billing_config enable row level security;
alter table public.king_codes_pin_attempts enable row level security;

-- FORCE RLS so the table owner is subject to the same policies.
alter table public.king_codes_profiles force row level security;
alter table public.king_codes_codes force row level security;
alter table public.king_codes_organisations force row level security;
alter table public.king_codes_employees force row level security;
alter table public.king_codes_attendance force row level security;
alter table public.king_codes_payment_requests force row level security;
alter table public.king_codes_subscriptions force row level security;
alter table public.king_codes_analytics_events force row level security;
alter table public.king_codes_billing_config force row level security;
alter table public.king_codes_pin_attempts force row level security;

-- PIN attempts and billing configuration are service-role-only.
revoke all on table public.king_codes_pin_attempts from anon, authenticated;
revoke all on table public.king_codes_billing_config from anon, authenticated;
grant all on table public.king_codes_pin_attempts to service_role;
grant all on table public.king_codes_billing_config to service_role;

-- Explicit tenant isolation for every user/business-owned King Codes table.
-- These policies are intentionally included in the repository migration so
-- the database security is reproducible from source control.

drop policy if exists "kc profile owner" on public.king_codes_profiles;
create policy "kc profile owner" on public.king_codes_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "kc codes owner" on public.king_codes_codes;
create policy "kc codes owner" on public.king_codes_codes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "kc organisations owner" on public.king_codes_organisations;
create policy "kc organisations owner" on public.king_codes_organisations
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "kc employees org owner" on public.king_codes_employees;
create policy "kc employees org owner" on public.king_codes_employees
  for all to authenticated
  using (exists (
    select 1 from public.king_codes_organisations o
    where o.id = organisation_id and o.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.king_codes_organisations o
    where o.id = organisation_id and o.owner_id = (select auth.uid())
  ));

drop policy if exists "kc attendance org owner" on public.king_codes_attendance;
create policy "kc attendance org owner" on public.king_codes_attendance
  for all to authenticated
  using (exists (
    select 1 from public.king_codes_organisations o
    where o.id = organisation_id and o.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.king_codes_organisations o
    where o.id = organisation_id and o.owner_id = (select auth.uid())
  ));

drop policy if exists "kc payments owner create" on public.king_codes_payment_requests;
create policy "kc payments owner create" on public.king_codes_payment_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "kc payments owner read" on public.king_codes_payment_requests;
create policy "kc payments owner read" on public.king_codes_payment_requests
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "kc subscriptions owner read" on public.king_codes_subscriptions;
create policy "kc subscriptions owner read" on public.king_codes_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "king_codes_analytics_owner_insert" on public.king_codes_analytics_events;
create policy "king_codes_analytics_owner_insert" on public.king_codes_analytics_events
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (code_id is null or exists (
      select 1 from public.king_codes_codes c
      where c.id = code_id and c.user_id = (select auth.uid())
    ))
  );

drop policy if exists "king_codes_analytics_owner_read" on public.king_codes_analytics_events;
create policy "king_codes_analytics_owner_read" on public.king_codes_analytics_events
  for select to authenticated
  using (owner_id = (select auth.uid()));

commit;
