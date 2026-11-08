# King Codes — current build and security handoff

## Accepted source baseline
- Repository: `beaconhillacademy123/king-codes`
- Application source baseline: production deployment built from commit `9252cddb014145358a677adb474c8fd5725437b2` (`Improve logo preview and plan status display`).
- Production URL: https://king-codes.vercel.app
- Keep this fuller application baseline. Do not replace it with the thinner earlier package.
- Tenant-isolation migration changes are database-only source changes; they do not intentionally change the UI.

## Product features in this baseline
- Free QR and barcode creation, saved codes, logo upload/preview, PIN-protected code flow.
- Business organisations, employees and attendance entry/reporting.
- Admin payment request review screen.
- Pro and Business plan pricing is configured in the database.
- Payment activation remains disabled. Do not publish bank details, invite transfers, approve live payments, or represent subscriptions as purchasable until the security and deployment checklist below is complete.

## Database security — explicit tenant isolation
- Migration `supabase/migrations/20261108180000_harden_king_codes_access.sql` restricts table privileges, protects billing/PIN-attempt tables, makes the attendance report security-invoker, and revokes client execution of King Codes helper functions.
- Migration `supabase/migrations/20261109090000_king_codes_tenant_isolation.sql` explicitly enables row-level security on all ten King Codes tables before defining policies. Billing configuration and PIN-attempt tables remain server-only and receive no client policies.
- The tenant-isolation policies define:
  - Profiles and saved codes: `user_id = auth.uid()`.
  - Organisations: `owner_id = auth.uid()`.
  - Employees and attendance: organisation must belong to `auth.uid()`.
  - Payment requests and subscriptions: user-owned rows only; client cannot update subscriptions.
  - Analytics: owner-only; inserted code references must also belong to that owner.
  - UPDATE policies use both `USING` and `WITH CHECK`, preventing ownership reassignment.
- Explicit RLS enablement makes this migration enforceable on a fresh database, provided the preceding schema/table migrations have been applied.
- These policies were applied to the currently connected Supabase project on 2026-11-09. **That project is still shared with Beacon Hill Academy.** Do not mistake table prefixes or RLS for a separate Supabase project. A dedicated King Codes project is still required before launch.

## Cross-account isolation verification — 2026-11-09
A temporary test code row was inserted for Account A, then queried under two separate authenticated JWT subject claims:
- Account B read count: **0** (the other account's row was not visible).
- Account A read count: **1** (the owner could read its own row).
- The temporary fixture was deleted after the test.
This is a successful database-level RLS test for `king_codes_codes`. It is not a complete end-to-end browser test, and it does not by itself verify every business table or Edge Function.

## Still required before accepting money
1. Create and migrate a dedicated King Codes Supabase project; move Vercel environment variables and Edge Functions to it. Do not touch Beacon Hill tables.
2. Run two-account isolation tests for organisations, employees, attendance, analytics and payment requests, including cross-organisation insert/update attempts.
3. Verify the deployed PIN endpoint's eight-attempt lockout and rate-limit behavior against the actual deployed Edge Function source. Keep PIN-attempt storage server-only.
4. Verify admin approval and rejection with a non-admin account (must be denied) and the admin account (allowed); verify payment activation is still false.
5. Run a clean dependency install, full typecheck, tests and production build; inspect the resulting Vercel deployment and smoke-test the live application.
6. Keep payment instructions and bank-transfer submission disabled until all checks pass.

## Build/deployment status
- Vercel deployment for commit `9252cddb014145358a677adb474c8fd5725437b2` was confirmed `READY` on production.
- The later database-only migration commits must receive their own Vercel deployment check; do not infer that check from the earlier deployment.
- The earlier handoff statements claiming no authentication, no attendance persistence, or no admin review screen are stale and do not describe this fuller source baseline.
- Do not claim launch readiness until the dedicated database, PIN verification, complete cross-account tests, and full build checks are finished.
