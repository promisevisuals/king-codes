# King Codes — build handoff

## What changed in this first build pass
- Rebranded the existing generator UI and document metadata to **King Codes**.
- Updated the app favicon to a clean abstract QR/crown mark; no baby-face artwork is used in the interface.
- Preserved the existing free QR/barcode generation, local draft, download, share, print and install guidance.
- Added a Pro/Business feature preview with locked-feature messaging and a clear notice that payments and account activation are not connected in this preview.

## Important: not production-connected yet
This source snapshot does not yet have a dedicated King Codes backend, authentication, payment verification, or staff attendance persistence. The premium panel is a UI preview only. Do not collect payments or promise premium activation from this build yet.

## Access and integration findings
- GitHub connection lists five accessible repositories, but **no `kingqr` / King Codes repository**. There is therefore no confirmed source repository to commit this work into.
- Vercel has a project named `kingqr` and the connector can inspect it. It currently has **zero environment variables**, and the project details do not establish a connected source repository.
- The only connected Supabase project is named `Beacon Hill Academy` and contains live school admissions, student, result, payment and attendance records. **It must not be reused for King Codes.**
- A separate Supabase project is required for King Codes. The only Supabase organization currently visible is `Beacon Hill Academy` (Free plan). Project creation requires the user's confirmation of the target organization and any quoted cost.

## Recommended production architecture
- Supabase Auth for individual and organisation accounts.
- Dedicated King Codes Supabase project with RLS on every exposed table.
- Server-side PIN verification and short-lived access tokens; never put protected message contents or PINs in a publicly readable QR payload.
- Payment requests table + admin-only approval workflow initially; Paystack verification can follow.
- Organisation-scoped employee, shift, location, attendance event and audit tables.
- Dynamic QR check-in for phone users; printed staff ID QR/barcodes scanned at a reception computer for basic-phone users.

## Visual identity
The generated brand mockups are concepts only, not production artwork. Current app uses a simple vector favicon as a temporary mark. Confirm the final logo direction before creating a full icon set, splash screen, social assets or PWA icons.

## Verification status
- TypeScript/JSX syntax transpilation: passed for the edited route files.
- Existing script tests: 189 passed, 8 failed. All 8 failures are in the starter PWA metadata injection tests (`scripts/grok-pwa-plugin.test.mjs`); they assert that dynamic page titles override the baked app title. I did not modify the protected platform plugin to silence these failures.
- TypeScript/JSX syntax transpilation: passed for the edited route files.
- Full typecheck/build: not completed because dependency installation timed out; required local packages (`vite`, `@types/node`, etc.) were not available.
- Production deployment: not performed.

## Build continuation (2026-11-08)
- Confirmed the supplied workspace is the source for the King Codes starter and that the existing `kingqr` Vercel project is accessible.
- Confirmed the existing Vercel project has SSO protection enabled for deployment URLs except custom domains; do not treat the deployment URL as publicly accessible without checking that access path.
- Confirmed the only visible Supabase organisation is Beacon Hill Academy and a new project quote is $0/month at the time checked. Supabase requires the user to explicitly select the organisation before project creation. No project was created.
- Added `docs/king-codes-backend-plan.md` to define the separate account, subscription, code-security, business attendance and payment-approval architecture before database implementation.
- Local dependency installation timed out, so a full typecheck/build has not yet been verified. Do not claim production readiness.
