-- King Codes production hardening: payment review, tenant-safe views, PIN lockout.
DROP TRIGGER IF EXISTS king_codes_payment_request_guard ON public.king_codes_payment_requests;
ALTER VIEW public.king_codes_attendance_report SET (security_invoker = true);
REVOKE ALL ON public.king_codes_attendance_report FROM anon, authenticated;
GRANT SELECT ON public.king_codes_attendance_report TO authenticated;

CREATE INDEX IF NOT EXISTS king_codes_analytics_code_idx ON public.king_codes_analytics_events(code_id);
CREATE INDEX IF NOT EXISTS king_codes_organisations_owner_idx ON public.king_codes_organisations(owner_id);
CREATE INDEX IF NOT EXISTS king_codes_payment_requests_user_idx ON public.king_codes_payment_requests(user_id);

CREATE OR REPLACE FUNCTION public.king_codes_record_pin_attempt(p_code_id uuid,p_ip_hash text,p_succeeded boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE failed_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_code_id::text || ':' || p_ip_hash, 0));
  SELECT count(*) INTO failed_count FROM public.king_codes_pin_attempts
  WHERE code_id=p_code_id AND ip_hash=p_ip_hash AND succeeded=false
    AND attempted_at >= now()-interval '15 minutes';
  IF failed_count >= 8 THEN RETURN false; END IF;
  INSERT INTO public.king_codes_pin_attempts(code_id,ip_hash,succeeded) VALUES(p_code_id,p_ip_hash,p_succeeded);
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.king_codes_record_pin_attempt(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.king_codes_record_pin_attempt(uuid,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.king_codes_require_business_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sub public.king_codes_subscriptions%rowtype;
BEGIN
  IF coalesce(auth.jwt()->'app_metadata'->>'role','')='admin' THEN RETURN NEW; END IF;
  SELECT * INTO sub FROM public.king_codes_subscriptions WHERE user_id=NEW.owner_id;
  IF NOT FOUND OR sub.plan<>'business' OR sub.status<>'active'
     OR coalesce(sub.grace_until,sub.expires_at) IS NULL
     OR coalesce(sub.grace_until,sub.expires_at)<now()
  THEN RAISE EXCEPTION 'An active King Codes Business subscription is required for organisation workspaces.'; END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.king_codes_enforce_employee_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE owner_user uuid; sub public.king_codes_subscriptions%rowtype; current_count integer; is_admin boolean;
BEGIN
  SELECT owner_id INTO owner_user FROM public.king_codes_organisations WHERE id=NEW.organisation_id;
  SELECT coalesce(raw_app_meta_data->>'role','')='admin' INTO is_admin FROM auth.users WHERE id=owner_user;
  IF NOT coalesce(is_admin,false) THEN
    SELECT * INTO sub FROM public.king_codes_subscriptions WHERE user_id=owner_user;
    IF NOT FOUND OR sub.plan<>'business' OR sub.status<>'active'
       OR coalesce(sub.grace_until,sub.expires_at) IS NULL
       OR coalesce(sub.grace_until,sub.expires_at)<now()
    THEN RAISE EXCEPTION 'An active King Codes Business subscription is required to register employees.'; END IF;
  END IF;
  -- Serialize employee creation per organisation to enforce the 50-staff cap under concurrency.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.organisation_id::text, 2));
  SELECT count(*) INTO current_count FROM public.king_codes_employees WHERE organisation_id=NEW.organisation_id AND active=true;
  IF current_count>=50 THEN RAISE EXCEPTION 'The Business plan includes up to 50 active employees.'; END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.king_codes_require_paid_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sub public.king_codes_subscriptions%rowtype;
BEGIN
  IF coalesce(auth.jwt()->'app_metadata'->>'role','')='admin' THEN RETURN NEW; END IF;
  SELECT * INTO sub FROM public.king_codes_subscriptions WHERE user_id=NEW.user_id;
  IF NOT FOUND OR sub.status<>'active' OR sub.plan NOT IN ('pro','business')
     OR coalesce(sub.grace_until,sub.expires_at) IS NULL
     OR coalesce(sub.grace_until,sub.expires_at)<now()
  THEN RAISE EXCEPTION 'An active King Codes Pro or Business subscription is required for this feature.'; END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.king_codes_require_business_plan() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.king_codes_enforce_employee_limit() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.king_codes_require_paid_plan() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.king_codes_require_business_plan() TO service_role;
GRANT EXECUTE ON FUNCTION public.king_codes_enforce_employee_limit() TO service_role;
GRANT EXECUTE ON FUNCTION public.king_codes_require_paid_plan() TO service_role;

UPDATE public.king_codes_billing_config
SET payment_enabled=false,bank_name=NULL,account_name=NULL,account_number=NULL WHERE id=true;
