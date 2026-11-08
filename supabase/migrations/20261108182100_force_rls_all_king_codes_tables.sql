-- King Codes: enforce row-level security on every application table.
-- Owner/organisation policies are defined by the initial schema migration.
-- Billing config and PIN-attempt tables intentionally have no client policies;
-- only trusted server-side service-role operations may access them.

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'king_codes_profiles',
    'king_codes_subscriptions',
    'king_codes_codes',
    'king_codes_organisations',
    'king_codes_employees',
    'king_codes_attendance',
    'king_codes_payment_requests',
    'king_codes_pin_attempts',
    'king_codes_billing_config',
    'king_codes_analytics_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
  END LOOP;
END
$$;
