# King Codes backend implementation plan

This plan is specific to King Codes. It must be deployed to a new, dedicated Supabase project. Never point these tables or credentials at the Beacon Hill Academy Supabase project.

## Account model

- Individual accounts own their codes and personal plan.
- Business accounts are organisations. A user can belong to multiple organisations through an organisation-membership record.
- Organisation roles: owner, admin, supervisor, employee.
- All organisation-owned records are scoped by `organization_id`; all personal records are scoped by `owner_user_id`.

## Core data areas

| Area | Records | Access rule |
|---|---|---|
| Identity | profiles, organisations, memberships | Authenticated users see their own profile and memberships; organisation owners/admins manage their organisation |
| Plans | plans, subscriptions, payment submissions | Users see their own plan/payment status; only platform administrators approve payments and activate entitlements |
| Codes | code records, protected payloads | Owners manage their own codes; protected payloads are never publicly readable |
| Attendance | employees, attendance locations, attendance events | Organisation staff have role-scoped access; only authorised supervisors/admins can amend records |
| Audit | security and attendance audit events | Append-only; organisation admins can read their organisation's audit history |

## Protected QR/PIN flow

1. The QR contains only an opaque random code identifier and a public resolver URL.
2. The protected message and PIN verifier live in a private database record, not in the QR or browser bundle.
3. The resolver accepts a PIN over HTTPS and verifies it on the server using a modern password hash (Argon2id where supported; otherwise a vetted server-side password-hashing implementation).
4. On success, the server issues a short-lived, single-purpose access token. Failed attempts are rate-limited and audited.
5. PINs are never stored in plaintext, returned to the browser, or logged.

## Attendance flow

- QR: employee-specific badge QR is scanned at a registered organisation terminal.
- Basic-phone fallback: employee enters a short numeric staff code at a shared kiosk, or a supervisor records the check-in at the terminal. The employee's feature phone does not need a camera or internet browser.
- Every event records organisation, employee, event type, server timestamp, terminal/location, actor and source method.
- Corrections are append-only audit events; reports retain the original event and correction history.

## Payment activation

- Initial launch: user submits payment reference and evidence; status remains pending until a platform administrator verifies it.
- Premium entitlement is granted only by the server after approval; hiding or showing a button in the browser is not authorisation.
- No bank details or payment instructions are shown until the owner supplies and confirms the official receiving details.
- Paystack automation can be added later with server-side webhook signature verification.

## Security acceptance gates

- RLS enabled on every exposed table; policies tested as anon, authenticated owner, unrelated user, organisation employee, supervisor, organisation admin and platform admin.
- No service-role key, database password, PIN, or protected message secret in client-side code or `VITE_*` variables.
- Cross-organisation reads/writes denied by default.
- Attendance writes are idempotent for retry handling and retain a server-generated timestamp.
- Production deployment remains a preview until authentication, authorisation, payment approval and protected-code tests pass.
