# Redesign release notes (November 2026)

## Already applied to Supabase (19 Nov 2026)

- Migration `king_codes_redesign` (file `supabase/migrations/20261119090000_king_codes_redesign.sql`): saved designs, `page` code type, check-in settings on organisations, check-out / late / device columns on attendance, indexes, owner read access to message series. It also fixes a live bug: the database rejected protected barcodes (`protected_barcode` was missing from the code type check).
- Edge Function `king-codes-gateway` version 20. Superset of version 19 (all existing actions unchanged) plus: link pages, staff check-in, check-in key reset, scan metadata (device, city), preview-bot handling for dynamic links, message series for Business plans too, and settings from secrets instead of hard-coded URLs.

## Fixed bugs

- Business-card QR removed every "n" and "r" from names and used literal `\n` instead of line breaks, so phones couldn't read it.
- Bulk CSV sample was one line (literal `\n`).
- Email validation regex was wrong.
- Protected barcodes needed a 36-character ID typed by hand; they now open `/b/<id>` and the Scan tab does it automatically.
- QR decoder was loaded from a CDN at runtime; it's now bundled, so scanning works offline.
- Sessions only refreshed after a failed request; they now refresh before expiry, once, shared by all requests, and sync across tabs.

## Removed

Grok sandbox scaffolding: Better Auth, PGlite, Kysely, pg, preview bridge, multiplayer, Grok PWA middleware and scripts, and about 25 unused packages.

## To do on your side

1. **Send email from your own domain.** Verify a domain in Resend and set `KING_CODES_EMAIL_FROM` (signup emails currently come from beaconhillacademy.com.ng).
2. **Turn on leaked-password protection** in Supabase → Authentication → Policies (security advisor warning).
3. **Payments are switched on** in the live billing config, with bank details showing. The earlier release gate said to keep them off until the outstanding security tests pass. Check that this is intended.
4. Test on a real phone: create a dynamic QR, a link page, a message series, and a staff check-in with the door screen.
