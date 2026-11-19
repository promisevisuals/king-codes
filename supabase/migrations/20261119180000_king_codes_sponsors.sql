-- Sponsored placements for King Codes: paid cards shown to free-plan users and on the landing page.
create or replace function public.king_codes_is_admin()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin', false);
$$;
grant execute on function public.king_codes_is_admin() to anon, authenticated;

create table if not exists public.king_codes_sponsors (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 80),
  body text check (char_length(body) <= 200),
  cta text not null default 'Learn more' check (char_length(cta) between 2 and 30),
  image_url text check (image_url is null or image_url ~ '^https://'),
  link_url text not null check (link_url ~ '^https?://'),
  active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default now() + interval '7 days',
  impressions integer not null default 0,
  clicks integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists king_codes_sponsors_live_idx on public.king_codes_sponsors (ends_at) where active;

create table if not exists public.king_codes_ad_settings (
  id boolean primary key default true check (id),
  sponsor_weekly_ngn integer not null default 5000 check (sponsor_weekly_ngn between 0 and 10000000),
  ads_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.king_codes_ad_settings (id) values (true) on conflict do nothing;

create table if not exists public.king_codes_sponsor_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact text not null check (char_length(contact) between 5 and 120),
  link_url text not null check (char_length(link_url) between 4 and 300),
  message text check (char_length(message) <= 1000),
  weeks integer not null default 1 check (weeks between 1 and 52),
  amount integer not null check (amount between 100 and 100000000),
  payment_reference text not null check (char_length(payment_reference) between 3 and 120),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

alter table public.king_codes_sponsors enable row level security;
alter table public.king_codes_ad_settings enable row level security;
alter table public.king_codes_sponsor_requests enable row level security;
alter table public.king_codes_sponsors force row level security;
alter table public.king_codes_ad_settings force row level security;
alter table public.king_codes_sponsor_requests force row level security;
revoke all on public.king_codes_sponsors, public.king_codes_ad_settings, public.king_codes_sponsor_requests from anon, authenticated;

grant select on public.king_codes_sponsors to anon, authenticated;
grant insert, update, delete on public.king_codes_sponsors to authenticated;
create policy "live sponsors are public" on public.king_codes_sponsors for select to anon, authenticated
  using ((active and starts_at <= now() and ends_at > now()) or (select public.king_codes_is_admin()));
create policy "admins manage sponsors" on public.king_codes_sponsors for insert to authenticated with check ((select public.king_codes_is_admin()));
create policy "admins update sponsors" on public.king_codes_sponsors for update to authenticated
  using ((select public.king_codes_is_admin())) with check ((select public.king_codes_is_admin()));
create policy "admins delete sponsors" on public.king_codes_sponsors for delete to authenticated using ((select public.king_codes_is_admin()));

grant select on public.king_codes_ad_settings to anon, authenticated;
grant update on public.king_codes_ad_settings to authenticated;
create policy "ad settings are public" on public.king_codes_ad_settings for select to anon, authenticated using (true);
create policy "admins edit ad settings" on public.king_codes_ad_settings for update to authenticated
  using ((select public.king_codes_is_admin())) with check ((select public.king_codes_is_admin()));

grant insert on public.king_codes_sponsor_requests to anon, authenticated;
grant select, update on public.king_codes_sponsor_requests to authenticated;
create policy "anyone can request a placement" on public.king_codes_sponsor_requests for insert to anon, authenticated
  with check (status = 'pending' and (user_id is null or user_id = (select auth.uid())));
create policy "admins and owners read requests" on public.king_codes_sponsor_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.king_codes_is_admin()));
create policy "admins review requests" on public.king_codes_sponsor_requests for update to authenticated
  using ((select public.king_codes_is_admin())) with check ((select public.king_codes_is_admin()));

-- Counts views and clicks without letting the public edit sponsor rows.
create or replace function public.king_codes_track_sponsor(p_id uuid, p_click boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.king_codes_sponsors
    set impressions = impressions + case when p_click then 0 else 1 end,
        clicks = clicks + case when p_click then 1 else 0 end
  where id = p_id and active and starts_at <= now() and ends_at > now();
end $$;
revoke all on function public.king_codes_track_sponsor(uuid, boolean) from public;
grant execute on function public.king_codes_track_sponsor(uuid, boolean) to anon, authenticated;
