begin;
create table if not exists public.king_codes_dynamic_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{8,24}$'),
  label text not null default 'Dynamic QR',
  destination_url text not null check (destination_url ~* '^https?://'),
  scan_count integer not null default 0 check (scan_count >= 0),
  max_scans integer check (max_scans is null or max_scans > 0),
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists king_codes_dynamic_links_user_created_idx
  on public.king_codes_dynamic_links(user_id, created_at desc);
alter table public.king_codes_dynamic_links enable row level security;
alter table public.king_codes_dynamic_links force row level security;
drop policy if exists "kc dynamic links owner" on public.king_codes_dynamic_links;
create policy "kc dynamic links owner" on public.king_codes_dynamic_links
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.king_codes_dynamic_links to authenticated;
revoke all on public.king_codes_dynamic_links from anon;
create or replace function public.king_codes_resolve_dynamic_link(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_link public.king_codes_dynamic_links%rowtype;
begin
  update public.king_codes_dynamic_links
     set scan_count = scan_count + 1
   where slug = p_slug
     and active = true
     and (expires_at is null or expires_at > now())
     and (max_scans is null or scan_count < max_scans)
  returning * into v_link;
  if found then
    return jsonb_build_object('ok', true, 'destination_url', v_link.destination_url,
      'scan_count', v_link.scan_count, 'user_id', v_link.user_id, 'id', v_link.id);
  end if;
  select * into v_link from public.king_codes_dynamic_links where slug = p_slug;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if not v_link.active then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if v_link.expires_at is not null and v_link.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if v_link.max_scans is not null and v_link.scan_count >= v_link.max_scans then
    return jsonb_build_object('ok', false, 'reason', 'limit_reached');
  end if;
  return jsonb_build_object('ok', false, 'reason', 'unavailable');
end;
$$;
revoke all on function public.king_codes_resolve_dynamic_link(text) from public, anon, authenticated;
grant execute on function public.king_codes_resolve_dynamic_link(text) to service_role;
commit;