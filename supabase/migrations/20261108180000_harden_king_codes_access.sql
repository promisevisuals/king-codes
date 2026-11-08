begin;

revoke all privileges on table
 public.king_codes_profiles,
 public.king_codes_codes,
 public.king_codes_payment_requests,
 public.king_codes_organisations,
 public.king_codes_employees,
 public.king_codes_attendance,
 public.king_codes_subscriptions,
 public.king_codes_pin_attempts,
 public.king_codes_billing_config,
 public.king_codes_analytics_events
from anon, authenticated;

grant select, insert, update, delete on
 public.king_codes_profiles,
 public.king_codes_codes,
 public.king_codes_organisations,
 public.king_codes_employees,
 public.king_codes_attendance
to authenticated;

grant select, insert on public.king_codes_payment_requests to authenticated;
grant select, insert on public.king_codes_analytics_events to authenticated;
grant select on public.king_codes_subscriptions to authenticated;

revoke all privileges on table public.king_codes_billing_config, public.king_codes_pin_attempts from anon, authenticated;
revoke all privileges on table public.king_codes_attendance_report from anon, authenticated;
alter view public.king_codes_attendance_report set (security_invoker = true);
grant select on public.king_codes_attendance_report to authenticated;

do $$
declare f record;
begin
 for f in
   select p.oid::regprocedure as signature
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname like 'king_codes_%'
 loop
   execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
 end loop;
end $$;

commit;
