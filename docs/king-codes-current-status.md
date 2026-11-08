# King Codes implementation status

Updated: 8 November 2026

## Completed in this build pass
- Added Supabase Auth account creation, sign-in, sign-out, token refresh, and per-user saved-code storage to the frontend client.
- Added saved-code listing and reloading into the generator.
- Added business workspace creation, employee registration, and manual daily attendance recording.
- Added PIN-protected QR creation through a server-side Supabase Edge Function. The QR contains only a public lookup URL; the protected payload is returned only after server-side PIN verification.
- Added persistent PIN-attempt throttling (8 attempts per code/IP hash per 15 minutes).
- Added automatic free-profile and free-subscription records on new account creation, plus supporting indexes.
- Configured Vercel project environment variables for the Supabase project and deployed the `king-codes-gateway` Edge Function (version 2).
- All King Codes database tables remain separately namespaced; existing Beacon Hill Academy tables were not modified.

## Not yet complete / not verified
- The Vercel website frontend has not been redeployed with these latest source changes.
- Local dependency installation repeatedly timed out and left an incomplete `node_modules`; therefore TypeScript, production build, and browser QA could not be completed.
- Logo-centred QR generation, analytics, self-service subscription checkout, payment review/admin approval, and QR/kiosk employee check-in are not yet implemented end-to-end.
- Manual attendance currently records attendance through the signed-in organisation owner's session. Feature-phone SMS/USSD and NFC/RFID paths are not implemented.
- Account email-confirmation and password-reset flows have not been end-to-end tested.

## Security notes
- The Edge Function uses Supabase's server-side service-role secret internally; no service-role key is exposed to the browser.
- Public protected-code resolution requires a 4–8 digit PIN and applies a persistent attempt limit.
- King Codes data uses dedicated `king_codes_*` tables and owner/organisation-scoped RLS. No Beacon Hill Academy records were changed.
