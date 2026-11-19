-- King Codes redesign (2026-11-19)
-- Adds: saved QR designs, public link pages, QR staff check-in (rotating code, late flag, check-out,
-- shared-device detection). Safe to re-run. Apply to the dedicated King Codes project only.

-- 1. Saved codes: design + content kind, and the new 'page' type --------------------------------
alter table public.king_codes_codes add column if not exists design jsonb;
alter table public.king_codes_codes add column if not exists content_kind text check (content_kind is null or char_length(content_kind) <= 32);
alter table public.king_codes_codes add column if not exists updated_at timestamptz not null default now();

-- Replace whichever code_type check constraint exists (production may differ from the repo).
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace ns on ns.oid = rel.relnamespace
    where ns.nspname = 'public' and rel.relname = 'king_codes_codes' and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%code_type%'
  loop
    execute format('alter table public.king_codes_codes drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.king_codes_codes
  add constraint king_codes_codes_code_type_check
  check (code_type in ('qr', 'barcode', 'protected', 'protected_barcode', 'page'));

-- Limit stored logo/design size so rows stay small (~200 KB).
alter table public.king_codes_codes drop constraint if exists king_codes_codes_design_size;
alter table public.king_codes_codes add constraint king_codes_codes_design_size check (design is null or pg_column_size(design) < 200000);

-- Pages are created and edited only through the gateway (owner check + Pro check there),
-- so client inserts/updates of 'page' rows are blocked like protected codes.
drop policy if exists "kc codes owner insert non protected" on public.king_codes_codes;
create policy "kc codes owner insert non protected" on public.king_codes_codes
  for insert to authenticated
  with check (user_id = (select auth.uid()) and code_type not in ('protected', 'protected_barcode', 'page'));

drop policy if exists "kc codes owner update non protected" on public.king_codes_codes;
create policy "kc codes owner update non protected" on public.king_codes_codes
  for update to authenticated
  using (user_id = (select auth.uid()) and code_type not in ('protected', 'protected_barcode', 'page'))
  with check (user_id = (select auth.uid()) and code_type not in ('protected', 'protected_barcode', 'page'));

-- 2. Organisations: check-in settings ---------------------------------------------------------------
alter table public.king_codes_organisations add column if not exists checkin_secret text not null default encode(extensions.gen_random_bytes(24), 'hex');
alter table public.king_codes_organisations add column if not exists work_start time not null default '09:00';
alter table public.king_codes_organisations add column if not exists late_grace_minutes integer not null default 15 check (late_grace_minutes between 0 and 240);
alter table public.king_codes_organisations add column if not exists timezone text not null default 'Africa/Lagos' check (char_length(timezone) <= 64);
alter table public.king_codes_organisations add column if not exists require_rotating boolean not null default true;

-- Owners may update name and check-in settings, but never set the secret directly
-- (the gateway rotates it with the service role).
revoke update on public.king_codes_organisations from authenticated;
grant update (name, work_start, late_grace_minutes, timezone, require_rotating) on public.king_codes_organisations to authenticated;

-- 3. Attendance: check-out, late flag, device fingerprint ------------------------------------------
alter table public.king_codes_attendance add column if not exists check_out timestamptz;
alter table public.king_codes_attendance add column if not exists is_late boolean not null default false;
alter table public.king_codes_attendance add column if not exists device_hash text check (device_hash is null or char_length(device_hash) <= 64);
create unique index if not exists king_codes_attendance_employee_day_uidx on public.king_codes_attendance(employee_id, attendance_day);
create index if not exists king_codes_attendance_device_idx on public.king_codes_attendance(organisation_id, attendance_day, device_hash) where device_hash is not null;

-- 4. Employee lookups by code during check-in (case-insensitive) ------------------------------------
create index if not exists king_codes_employees_org_code_ci_idx on public.king_codes_employees(organisation_id, upper(employee_code));

-- 5. Analytics: faster per-link lookups for the insights dashboard ----------------------------------
create index if not exists king_codes_analytics_dynamic_link_idx
  on public.king_codes_analytics_events ((metadata->>'dynamic_link_id'))
  where metadata ? 'dynamic_link_id';

-- 6. Dynamic links: owners may delete their own links (UI now offers it) ----------------------------
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'king_codes_dynamic_links' and policyname = 'kc dynamic links owner delete'
  ) then
    execute 'create policy "kc dynamic links owner delete" on public.king_codes_dynamic_links for delete to authenticated using (user_id = (select auth.uid()))';
  end if;
end $$;

-- 7. Message series (sequential QR): owners can list their own series in My codes ----------------
do $$
begin
  if to_regclass('public.king_codes_sequential_qrs') is not null then
    execute 'alter table public.king_codes_sequential_qrs enable row level security';
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'king_codes_sequential_qrs' and policyname = 'kc sequential owner select') then
      execute 'create policy "kc sequential owner select" on public.king_codes_sequential_qrs for select to authenticated using (user_id = (select auth.uid()))';
    end if;
    execute 'grant select on public.king_codes_sequential_qrs to authenticated';
  end if;
end $$;
