create table if not exists public.king_codes_inventory_products (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (char_length(trim(name)) between 1 and 120), sku text not null check (char_length(trim(sku)) between 1 and 64),
 barcode_value text not null check (char_length(trim(barcode_value)) between 1 and 80), quantity integer not null default 0 check (quantity >= 0),
 low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0), unit text not null default 'pcs' check (char_length(unit) <= 24),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id, sku), unique(owner_id, barcode_value)
);
create table if not exists public.king_codes_inventory_movements (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 product_id uuid not null references public.king_codes_inventory_products(id) on delete cascade,
 quantity_change integer not null check (quantity_change <> 0), reason text not null default 'Stock adjustment' check (char_length(reason) <= 160), created_at timestamptz not null default now()
);
alter table public.king_codes_inventory_products enable row level security;
alter table public.king_codes_inventory_products force row level security;
alter table public.king_codes_inventory_movements enable row level security;
alter table public.king_codes_inventory_movements force row level security;
drop policy if exists "Premium owners manage inventory products" on public.king_codes_inventory_products;
create policy "Premium owners manage inventory products" on public.king_codes_inventory_products for all to authenticated
 using (owner_id=auth.uid() and exists(select 1 from public.king_codes_subscriptions s where s.user_id=auth.uid() and s.plan in ('pro','business') and s.status='active' and coalesce(s.grace_until,s.expires_at)>now()))
 with check (owner_id=auth.uid() and exists(select 1 from public.king_codes_subscriptions s where s.user_id=auth.uid() and s.plan in ('pro','business') and s.status='active' and coalesce(s.grace_until,s.expires_at)>now()));
drop policy if exists "Premium owners view inventory movements" on public.king_codes_inventory_movements;
create policy "Premium owners view inventory movements" on public.king_codes_inventory_movements for select to authenticated
 using (owner_id=auth.uid() and exists(select 1 from public.king_codes_subscriptions s where s.user_id=auth.uid() and s.plan in ('pro','business') and s.status='active' and coalesce(s.grace_until,s.expires_at)>now()));
create or replace function public.king_codes_inventory_adjust_stock(p_product_id uuid,p_delta integer,p_reason text default 'Stock adjustment')
returns public.king_codes_inventory_products language plpgsql security definer set search_path=public as $$
declare v_owner uuid:=auth.uid(); v_product public.king_codes_inventory_products;
begin
 if v_owner is null then raise exception 'Sign in to adjust inventory.'; end if;
 if p_delta=0 or abs(p_delta)>1000000 then raise exception 'Enter a valid stock adjustment.'; end if;
 if not exists(select 1 from public.king_codes_subscriptions s where s.user_id=v_owner and s.plan in ('pro','business') and s.status='active' and coalesce(s.grace_until,s.expires_at)>now()) then raise exception 'Inventory management is a Pro feature.'; end if;
 select * into v_product from public.king_codes_inventory_products where id=p_product_id and owner_id=v_owner for update;
 if not found then raise exception 'Product not found.'; end if;
 if v_product.quantity+p_delta<0 then raise exception 'Stock cannot go below zero.'; end if;
 update public.king_codes_inventory_products set quantity=quantity+p_delta,updated_at=now() where id=p_product_id and owner_id=v_owner returning * into v_product;
 insert into public.king_codes_inventory_movements(owner_id,product_id,quantity_change,reason) values(v_owner,p_product_id,p_delta,left(coalesce(nullif(trim(p_reason),''),'Stock adjustment'),160));
 return v_product;
end; $$;
revoke all on function public.king_codes_inventory_adjust_stock(uuid,integer,text) from public;
grant execute on function public.king_codes_inventory_adjust_stock(uuid,integer,text) to authenticated;
create index if not exists king_codes_inventory_products_owner_updated_idx on public.king_codes_inventory_products(owner_id,updated_at desc);
create index if not exists king_codes_inventory_movements_product_created_idx on public.king_codes_inventory_movements(product_id,created_at desc);