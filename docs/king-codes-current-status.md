# King Codes current status

Updated: 8 November 2026.

## Live infrastructure
- Production: https://king-codes.vercel.app
- GitHub: `beaconhillacademy123/king-codes`, default branch `main`.
- Dedicated Supabase project: `dbbwrdtzyzgdpwwzltqz`, separate from Beacon Hill Academy.
- Vercel production, preview and development variables point to the dedicated King Codes Supabase project and gateway. No old Beacon Hill fallback is allowed.
- App changes in commit `e76193fce40d3c5b507ca06534b18a1a03b22170` are live. Latest production deployment including the migration-source updates (`15e799f03a239ddf860ff68dbe9c289e33ead520`) is READY. Production route and protected-code route both returned HTTP 200.

## Database and security
- Ten application tables exist; RLS and FORCE RLS are enabled on all ten.
- Owner/organisation policies are defined in source control. PIN attempts and billing configuration are server-only with no client policies.
- Attendance report view uses `security_invoker=true` and SELECT-only access for authenticated users.
- The duplicate payment-request UPDATE trigger that reset approvals to pending has been removed. Payment validation remains on INSERT.
- Subscription gates now reject missing expiry dates and expired subscriptions.
- Missing foreign-key indexes have been added. Employee creation is serialized per organisation so concurrent requests cannot exceed the 50-active-staff cap.
- Supabase security advisor reports only two informational no-policy findings for the intentionally server-only PIN-attempt and billing-config tables. Performance advisor reports unused indexes while the new database is still empty; the foreign-key index findings are resolved.

## PIN and gateway
- Edge Function `king-codes-gateway` version 8 is ACTIVE. It supports email OTP signup, protected-code operations, billing/admin review, dynamic QR creation, destination updates, and public scan resolution.
- PINs use per-PIN salts and PBKDF2-SHA256 (150,000 iterations).
- Eight failed attempts per code/IP pair in a rolling 15-minute window are allowed; the next attempt is blocked. The database function serializes concurrent attempts with an advisory lock.
- The database lockout function was tested: attempts 1–8 passed and attempt 9 was blocked. Test rows were removed.
- The gateway trusts only the edge proxy IP header for rate-limit identity; it does not trust a client-provided X-Forwarded-For value.
- Successful protected-code unlocks are recorded in owner analytics.

## Dynamic QR and scan tracking
- `king_codes_dynamic_links` is deployed to the dedicated King Codes database with owner-only RLS and FORCE RLS.
- Dynamic links use opaque random slugs; public resolution increments scan counts atomically and enforces active status, expiry and maximum-scan limits.
- Dynamic QR creation and destination editing are Pro/Business-gated server-side. Scans are recorded in analytics events.
- Production UI includes create, expiry/max-scan options, link list, scan counts, destination editing and QR reload.
- End-to-end dynamic QR creation, scan, edit and expiry/limit checks remain to be tested with an eligible Pro/Business or administrator account.

## Plans and payments
- Pro: ₦2,500 monthly / ₦25,000 yearly.
- Business: ₦9,500 monthly / ₦95,000 yearly, up to 50 employees.
- Monthly term: 30 days; yearly term: 365 days; grace period: 3 days.
- `payment_enabled=false`; bank details are NULL. The live gateway hides bank details and refuses payment activation while disabled.
- No payment collection or transfers are open. Do not enable payments until the admin account, payment workflow and full end-to-end review have been verified.

## App and release
- Dynamic QR/scan-tracking release commit `0055d04a8e52f93299be3af1970aa61b4fde2b0b` is READY in production.
- Production app has logo-centred QR controls, PIN-protected QR, plan pricing, Business attendance, attendance reports/export, analytics, and admin payment review UI.
- Paid feature controls are gated in the app and the database enforces paid-plan requirements.
- Latest production build completed successfully. Build output contains a third-party TanStack module-level `use client` warning; it did not fail the build.
- Production runtime error scan for the last 30 minutes found no errors.
- Production HTML fetch returned HTTP 200.

## Remaining verification / required owner action
- The new King Codes project currently has zero Auth users. No account or administrator role has been migrated from Beacon Hill Academy. The owner must create the first account; administrator privileges must then be assigned securely to the confirmed owner account.
- Cross-account organisation/employee/attendance isolation, real protected-code HTTP flow, real browser QR scanning, and the complete admin payment-review workflow still require authenticated end-to-end testing.
- Signup email delivery and redirect configuration have not yet been confirmed.
- No old Beacon Hill Academy data or user accounts were migrated. Payments must remain OFF.
