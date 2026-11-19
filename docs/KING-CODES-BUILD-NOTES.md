# King Codes — build and security handoff

## Accepted baseline
- Repository: `beaconhillacademy123/king-codes`
- Production URL: https://king-codes.vercel.app
- Keep the fuller app source, including the logo upload/preview and logo-centred QR generation path. Do not replace it with the thinner starter.
- Dedicated Supabase project: `dbbwrdtzyzgdpwwzltqz` at `https://dbbwrdtzyzgdpwwzltqz.supabase.co`. This is separate from Beacon Hill Academy's project.

## Database source of truth
- `supabase/migrations/20261108170000_king_codes_initial_schema.sql` creates the ten King Codes tables and new-account defaults.
- `supabase/migrations/20261109090000_king_codes_tenant_isolation.sql` enables and forces RLS on all ten tables and applies owner/organisation policies.
- PIN attempts and billing configuration have no client policies; direct privileges are revoked from anon/authenticated. The trusted Edge Function uses service-role access.
- Apply migrations in timestamp order to the dedicated King Codes project only.

## No shared-project fallback
Set these in Vercel Production, Preview and Development:
- `VITE_SUPABASE_URL=https://dbbwrdtzyzgdpwwzltqz.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<anon key from King Codes project>`
- `VITE_KING_CODES_GATEWAY=https://dbbwrdtzyzgdpwwzltqz.supabase.co/functions/v1/king-codes-gateway`

The browser API must not contain a hard-coded Beacon Hill Academy fallback. Missing environment variables must produce a configuration error, never a connection to the school database.

## PIN gateway
- Source: `supabase/functions/king-codes-gateway/index.ts`; deployed version 2.
- Per-PIN random salt + PBKDF2-SHA256 (150,000 iterations).
- Failed attempts store a derived IP key, not the raw IP or PIN.
- Eight failed attempts for the same code/IP key in 15 minutes trigger a 15-minute lockout.
- Rate-limit logging/count errors fail closed.
- Bank details are hidden while payments are disabled.

## Payment safety
- `payment_enabled=false` is the required state.
- The server refuses subscription activation while payments are disabled.
- Do not enable payments or publish bank details until all outstanding isolation and PIN-lockout tests pass.

## Verification
Previously reported passed: two-account saved-code isolation (Account B could not read Account A's saved code).
Still outstanding: two-account organisation/employee/attendance/payment tests; live eight-wrong-PIN lockout test; signup trigger test; complete payment review test; full clean build/browser QA.
No Beacon Hill Academy user records or existing King Codes accounts were migrated to the separate project.

## Logo QR
The current fuller app source includes logo upload/preview and logo-centred QR generation. Verify QR scanning across different phone cameras and logo sizes before treating it as production-ready. Pro entitlement enforcement must also be checked.

## Release gate
Payments remain OFF until all outstanding security tests and deployment checks pass.
