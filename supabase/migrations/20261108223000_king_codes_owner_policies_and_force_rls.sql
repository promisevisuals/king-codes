-- King Codes tenant isolation migration.
-- Apply after the base King Codes schema migration.

ALTER TABLE public.king_codes_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_pin_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_billing_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_analytics_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.king_codes_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_codes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_organisations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_employees FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_attendance FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_payment_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_pin_attempts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_billing_config FORCE ROW LEVEL SECURITY;
ALTER TABLE public.king_codes_analytics_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kc profile owner" ON public.king_codes_profiles;
CREATE POLICY "kc profile owner" ON public.king_codes_profiles FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "kc subscriptions owner read" ON public.king_codes_subscriptions;
CREATE POLICY "kc subscriptions owner read" ON public.king_codes_subscriptions FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "kc codes owner" ON public.king_codes_codes;
CREATE POLICY "kc codes owner" ON public.king_codes_codes FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "kc organisations owner" ON public.king_codes_organisations;
CREATE POLICY "kc organisations owner" ON public.king_codes_organisations FOR ALL TO authenticated
USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "kc employees org owner" ON public.king_codes_employees;
CREATE POLICY "kc employees org owner" ON public.king_codes_employees FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.king_codes_organisations o WHERE o.id = king_codes_employees.organisation_id AND o.owner_id = (SELECT auth.uid())))
WITH CHECK (EXISTS (SELECT 1 FROM public.king_codes_organisations o WHERE o.id = king_codes_employees.organisation_id AND o.owner_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "kc attendance org owner" ON public.king_codes_attendance;
CREATE POLICY "kc attendance org owner" ON public.king_codes_attendance FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.king_codes_organisations o WHERE o.id = king_codes_attendance.organisation_id AND o.owner_id = (SELECT auth.uid())))
WITH CHECK (EXISTS (SELECT 1 FROM public.king_codes_organisations o WHERE o.id = king_codes_attendance.organisation_id AND o.owner_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "kc payments owner create" ON public.king_codes_payment_requests;
CREATE POLICY "kc payments owner create" ON public.king_codes_payment_requests FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "kc payments owner read" ON public.king_codes_payment_requests;
CREATE POLICY "kc payments owner read" ON public.king_codes_payment_requests FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "king_codes_analytics_owner_insert" ON public.king_codes_analytics_events;
CREATE POLICY "king_codes_analytics_owner_insert" ON public.king_codes_analytics_events FOR INSERT TO authenticated
WITH CHECK (owner_id = (SELECT auth.uid()) AND (code_id IS NULL OR EXISTS (SELECT 1 FROM public.king_codes_codes c WHERE c.id = king_codes_analytics_events.code_id AND c.user_id = (SELECT auth.uid()))));
DROP POLICY IF EXISTS "king_codes_analytics_owner_read" ON public.king_codes_analytics_events;
CREATE POLICY "king_codes_analytics_owner_read" ON public.king_codes_analytics_events FOR SELECT TO authenticated
USING (owner_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.king_codes_pin_attempts FROM anon, authenticated;
REVOKE ALL ON TABLE public.king_codes_billing_config FROM anon, authenticated;
GRANT ALL ON TABLE public.king_codes_pin_attempts TO service_role;
GRANT ALL ON TABLE public.king_codes_billing_config TO service_role;
