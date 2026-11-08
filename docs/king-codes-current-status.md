# King Codes current status

Updated: 8 November 2026.

- Dedicated Supabase project: `dbbwrdtzyzgdpwwzltqz`, separate from Beacon Hill Academy.
- Browser client now requires the dedicated project environment variables. No hard-coded old-project fallback is allowed.
- Schema migration creates the ten application tables; tenant-isolation migration enables and forces RLS on all ten and creates owner/organisation policies.
- PIN attempts and billing configuration are server-only.
- Edge Function version 2 is deployed. PINs use per-PIN salts and PBKDF2-SHA256 (150,000 iterations); eight failed attempts in a rolling 15-minute window trigger a 15-minute lockout.
- Bank details are hidden and subscription activation is refused while `payment_enabled=false`.
- The fuller app source includes logo upload/preview and logo-centred QR generation.

Previously reported passed: two-account saved-code isolation.

Still not verified: organisation, employee, attendance and payment isolation across two accounts; live eight-failure lockout; fresh signup defaults; complete payment review; full production build/browser QA; logo QR camera-scan QA and Pro entitlement enforcement.

No old Beacon Hill Academy data or user accounts were migrated. Payments must remain OFF.
