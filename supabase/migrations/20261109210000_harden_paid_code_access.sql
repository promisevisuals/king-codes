-- Prevent direct client writes from bypassing paid-plan checks.
-- Protected codes/barcodes must be created only by the authenticated gateway.
-- Dynamic links must be created/updated only by the authenticated gateway.

begin;

drop policy if exists "kc codes owner" on public.king_codes_codes;
drop policy if exists "kc codes owner select" on public.king_codes_codes;
drop policy if exists "kc codes owner insert non protected" on public.king_codes_codes;
drop policy if exists "kc codes owner update non protected" on public.king_codes_codes;
drop policy if exists "kc codes owner delete" on public.king_codes_codes;

create policy "kc codes owner select"
  on public.king_codes_codes for select to authenticated
  using (user_id = (select auth.uid()));

create policy "kc codes owner insert non protected"
  on public.king_codes_codes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and code_type not in ('protected', 'protected_barcode')
  );

create policy "kc codes owner update non protected"
  on public.king_codes_codes for update to authenticated
  using (
    user_id = (select auth.uid())
    and code_type not in ('protected', 'protected_barcode')
  )
  with check (
    user_id = (select auth.uid())
    and code_type not in ('protected', 'protected_barcode')
  );

create policy "kc codes owner delete"
  on public.king_codes_codes for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "kc dynamic links owner" on public.king_codes_dynamic_links;
drop policy if exists "kc dynamic links owner select" on public.king_codes_dynamic_links;
drop policy if exists "kc dynamic links owner delete" on public.king_codes_dynamic_links;

create policy "kc dynamic links owner select"
  on public.king_codes_dynamic_links for select to authenticated
  using (user_id = (select auth.uid()));

create policy "kc dynamic links owner delete"
  on public.king_codes_dynamic_links for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.king_codes_codes from anon, public;
revoke all on public.king_codes_dynamic_links from anon, public;

revoke truncate, references, trigger on public.king_codes_codes from authenticated;
grant select, insert, update, delete on public.king_codes_codes to authenticated;

revoke insert, update, truncate, references, trigger on public.king_codes_dynamic_links from authenticated;
grant select, delete on public.king_codes_dynamic_links to authenticated;

commit;
