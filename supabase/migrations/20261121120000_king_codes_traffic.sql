-- Simple visitor and sign-up counts for the admin page. Additive only.
-- One row per anonymous browser per day (Lagos time). The visitor id is a random
-- string the browser makes for itself; no IP, email or device details are kept.
create table if not exists public.king_codes_site_visits (
  day date not null,
  visitor text not null check (visitor ~ '^[A-Za-z0-9_-]{8,64}$'),
  views integer not null default 1,
  user_id uuid references auth.users(id) on delete set null,
  first_at timestamptz not null default now(),
  primary key (day, visitor)
);
create index if not exists king_codes_site_visits_user_idx on public.king_codes_site_visits (user_id) where user_id is not null;
alter table public.king_codes_site_visits enable row level security;
alter table public.king_codes_site_visits force row level security;
revoke all on public.king_codes_site_visits from anon, authenticated;

create or replace function public.king_codes_track_visit(p_visitor text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_visitor is null or p_visitor !~ '^[A-Za-z0-9_-]{8,64}$' then return; end if;
  insert into public.king_codes_site_visits (day, visitor, user_id)
  values ((now() at time zone 'Africa/Lagos')::date, p_visitor, (select auth.uid()))
  on conflict (day, visitor) do update
    set views = least(public.king_codes_site_visits.views + 1, 5000),
        user_id = coalesce(excluded.user_id, public.king_codes_site_visits.user_id);
end $$;
revoke all on function public.king_codes_track_visit(text) from public;
grant execute on function public.king_codes_track_visit(text) to anon, authenticated;

create or replace function public.king_codes_admin_traffic()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if not public.king_codes_is_admin() then raise exception 'Administrator access required.'; end if;
  return (
    with v as (select day, count(*) as visitors, sum(views) as views from public.king_codes_site_visits
               where day > today - 30 group by day),
    s as (select (u.created_at at time zone 'Africa/Lagos')::date as day, count(*) as signups
          from auth.users u where u.created_at > now() - interval '31 days' group by 1),
    days as (select (today - g)::date as day from generate_series(0, 13) g)
    select json_build_object(
      'visitors_today', coalesce((select visitors from v where day = today), 0),
      'visitors_7d', (select count(distinct visitor) from public.king_codes_site_visits where day > today - 7),
      'visitors_30d', (select count(distinct visitor) from public.king_codes_site_visits where day > today - 30),
      'views_today', coalesce((select views from v where day = today), 0),
      'views_7d', coalesce((select sum(views) from v where day > today - 7), 0),
      'views_30d', coalesce((select sum(views) from v), 0),
      'signups_today', coalesce((select signups from s where day = today), 0),
      'signups_7d', coalesce((select sum(signups) from s where day > today - 7), 0),
      'signups_30d', coalesce((select sum(signups) from s where day > today - 30), 0),
      'signups_total', (select count(*) from auth.users),
      'series', (select json_agg(json_build_object('day', d.day, 'visitors', coalesce(v.visitors, 0), 'views', coalesce(v.views, 0), 'signups', coalesce(s.signups, 0)) order by d.day)
                 from days d left join v on v.day = d.day left join s on s.day = d.day)
    )
  );
end $$;
revoke all on function public.king_codes_admin_traffic() from public, anon;
grant execute on function public.king_codes_admin_traffic() to authenticated;
