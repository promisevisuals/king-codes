create or replace function public.king_codes_inventory_set_owner() returns trigger language plpgsql security invoker set search_path=public as $$ begin if auth.uid() is null then raise exception 'Sign in first.'; end if; new.owner_id:=auth.uid(); return new; end; $$;
drop trigger if exists king_codes_inventory_owner_before_insert on public.king_codes_inventory_products;
create trigger king_codes_inventory_owner_before_insert before insert on public.king_codes_inventory_products for each row execute function public.king_codes_inventory_set_owner();
drop policy if exists "Premium owners manage inventory products" on public.king_codes_inventory_products;
create policy "Premium owners manage inventory products" on public.king_codes_inventory_products for all to authenticated
 using (owner_id=auth.uid() and ((auth.jwt()->'app_metadata'->>'role')='admin' or exists(select 1 from public.king_codes_subscriptions s where s.user_id=auth.uid() and s.plan in ('pro','business') and s.status='active' and coalesce(s.grace_until,s.expires_at)>now())))
 with check (owner_id=auth.uid() and ((auth.jwt()->'app_metadata'->>'role')='admin' or exists(select 1 from public.king_codes_subscriptions s where s.user_id=auth.uid() and s.plan in ('pro','business') and s.status='active' and coalesce(s.grace_until,s.expires_at)>now())));
drop policy if exists "Premium owners view inventory movements" on public.king_codes_inventory_movements;
create policy "Premium owners view inventory movements" on public.king_codes_inventory_movements for select to authenticated
 using (owner_id=auth.uid() and ((auth.jwt()->'app_metadata'->>'role')='admin' or exists(select 1 from public.king_codes_subscriptions s where s.user_id=auth.uid() and s.plan in ('pro','business') and s.status='active' and coalesce(s.grace_until,s.expires_at)>now())));
