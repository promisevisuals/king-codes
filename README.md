# King Codes

QR codes, barcodes and QR staff check-in for Nigerian businesses. Priced in naira.

Live: https://kingcodes.promisevisuals.com

## What's inside

| Area | What it does |
| --- | --- |
| **Create** (`/app`) | 12 QR types (website, text, WhatsApp, Wi-Fi, contact card, bank transfer, event, call, SMS, email, location, link page, message series), barcodes (Code 128, EAN-13/8, UPC-A, Code 39, ITF-14), bulk CSV with ZIP download. |
| **Designer** | Colours, gradients, 5 patterns, 4 corner styles, logo, frames with call-to-action text, 7 tested presets. Every design is decoded in the browser before download ("scan check"). Export PNG, SVG, PDF, print, copy, share. |
| **Scan** (`/app/scan`) | Camera or photo. Smart actions for links, Wi-Fi passwords, bank account numbers, contacts. Protected barcodes open their unlock page automatically. |
| **My codes** (`/app/codes`) | Insights dashboard (scans per day, devices, cities, top links, CSV export), saved codes with their designs, dynamic links and message series. |
| **Business** (`/app/business`) | Staff list, rotating door-screen QR check-in, late flags, shared-phone flags, monthly reports with CSV, inventory barcodes with stock tracking. |
| **Public pages** | `/r/:slug` dynamic redirect (server-side, records device and city), `/s/:id` PIN unlock, `/b/:id` protected barcode unlock, `/p/:id` link page, `/q/:slug` message series, `/checkin/:org` staff check-in, `/kiosk/:org` door screen. |

## Stack

- TanStack Start (React 19) on Vercel, Tailwind CSS v4.
- Supabase (dedicated project `dbbwrdtzyzgdpwwzltqz`): Auth, Postgres with RLS on every table, Edge Function `king-codes-gateway` for anything that needs the service role.
- QR rendering is our own (`src/lib/qr/render.ts`) on top of `qrcode`'s matrix, so designs need no extra packages. Scanning uses the browser's BarcodeDetector with bundled `jsqr` as a fallback (works offline).

## Environment variables (Vercel)

```
VITE_SUPABASE_URL=https://dbbwrdtzyzgdpwwzltqz.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key of the King Codes project>
VITE_KING_CODES_GATEWAY=https://dbbwrdtzyzgdpwwzltqz.supabase.co/functions/v1/king-codes-gateway
```

Optional Edge Function secrets (defaults shown):

```
KING_CODES_SITE_URL=https://kingcodes.promisevisuals.com
KING_CODES_EMAIL_FROM=King Codes <no-reply@beaconhillacademy.com.ng>   # change to your own verified Resend domain
KING_CODES_ADMIN_EMAIL=uchepromiseok@gmail.com
RESEND_API_KEY=<required for signup codes and payment notifications>
```

## Development

```
npm install
npm run dev        # http://localhost:8080
npm run build
```

## Project layout

```
src/
  routes/            pages (file-based routing)
  components/        ui kit, brand, create screen pieces, designer
  lib/api/           Supabase + gateway clients (session refresh, typed calls)
  lib/qr/            renderer, design presets, content types, export (PNG/SVG/PDF)
  lib/scanner.ts     camera and image decoding
supabase/
  migrations/        database schema, in order
  functions/         king-codes-gateway Edge Function
public/              icons, manifest, service worker, social image
```
