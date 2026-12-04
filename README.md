# JewelCraft — Jewellery Job Work & Order Record Management System

A mobile-responsive web application to digitally manage jewellery job work: customer/party records,
jewellery orders (multiple items per order), design photographs, weights, delivery dates, payments
(including **gold received as payment**) and printable job cards — replacing manual registers with a
centralized, mobile-friendly system.

## ✨ Features

- **Admin login (persistent)** — login is remembered in `localStorage` (no repeated logouts); default `admin` / `admin123`, changeable in Settings.
- **Back button works** — the browser/device Back button returns to the previous menu instead of logging you out (login persists).
- **Customer / Party management** — name, address, phone, type (Customer / Dealer / Shopkeeper); full add / edit / delete + search.
- **Order management** — one order supports multiple jewellery items; each item has its own photograph, weight and design description.
- **Photographs → FTP storage** — capture from the phone camera or upload; images are auto-compressed and uploaded to your FTP server via a serverless function (`/api/upload`) and served back from the site itself over HTTPS (`/api/photo`), so photos never break due to mixed content or missing SSL on the FTP host; a local fallback is used if the upload is unavailable.
- **Order status** — Pending → In Progress → Ready → Delivered, with one-click updates and status filtering.
- **Payments (cash + gold)** — record multiple advance payments per order as **Cash** or **Gold**. Gold is entered as **bar or gram** quantity + **22K / 24K** purity; its cash value is auto-calculated from the rates in Settings. Remaining balance is auto-computed.
- **Gold received tracking** — the Payments menu shows total gold received (grams by purity + value), a "Gold Received" table column, and a Gold Received filter.
- **Search** — by order ID, customer name or phone number.
- **Deliveries** — overdue, due-this-week, ready and upcoming, with quick "Mark Delivered".
- **Printable receipt / job card** — shop header, customer details, items table (with photo thumbnails), payment summary (cash + gold breakdown), notes, signature lines.
- **Reports** — revenue trend chart, status distribution, top customers, summary stats.
- **Cross-device cloud sync (optional)** — customers, orders, payments & photos sync across all your phones via Postgres (Supabase/Neon). Offline-first: the app keeps working locally even when sync is off or unreachable.
- **Data backup** — export / import JSON backup; clear-all-data reset.
- **Fully responsive** — phone, tablet and desktop; sidebar collapses to a drawer on mobile.

## 🚀 Deploy to Vercel

The app is a static `index.html` plus three serverless functions: `/api/upload` (FTP photo storage),
`/api/photo` (serves those photos over HTTPS) and `/api/state` (cross-device data sync via Postgres). No build step.

1. Push this repository to GitHub.
2. Go to [vercel.com](https://vercel.com) → **Add New… → Project** → import the repository.
3. Framework Preset: *Other* (auto-detected). Click **Deploy**.
4. Add the environment variables below (FTP **and** Cloud Sync) in **Project → Settings → Environment Variables**, then **Redeploy**.
5. Your app is live at `https://<your-project>.vercel.app`.

## 🔑 Environment variables

Set these in Vercel (Project → Settings → Environment Variables). They are read at runtime only —
none are committed to the repository. Both groups are optional: the app runs fully on localStorage
if either is missing (just without photos / cross-device sync).

### FTP photo storage (`/api/upload` + `/api/photo`)

| Variable | Value |
| --- | --- |
| `FTP_HOST` | `ftp.aarohantechsolutions.in` |
| `FTP_USER` | your FTP username |
| `FTP_PASS` | your FTP password |
| `FTP_PORT` | `21` |
| `FTP_UPLOAD_FOLDER` | `jewelcraft` (a **new** folder — auto-created; does **not** reuse `/nandan-roadlines`) |

Photos are uploaded to the FTP folder and served from the site itself at `/api/photo?n=<file>`
(same-origin HTTPS). **You do not need the FTP host to serve HTTP/SSL** — Vercel fetches the image
from FTP and streams it to the browser, so photos can't be blocked as mixed content. See
**Settings → Photo Storage** for the live status. If the FTP upload fails for any reason, the photo
is still attached locally, so capturing a photo never breaks.

### Cross-device cloud sync (`/api/state`) — recommended

This is what makes orders/photos entered on one phone appear on every other phone. It needs a free
Postgres database — [Supabase](https://supabase.com) or [Neon](https://neon.com) both work (~2 minutes):

1. Create a free project on Supabase (or Neon) and open its **Connect** / connection-string dialog.
2. Copy the **connection string**. Supabase direct: `postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres`. For serverless, prefer the **pooled** string (pgBouncer, port 6543) when your provider shows one — the direct string works too.
3. Set it as `DATABASE_URL` in Vercel env vars.
4. Set `ADMIN_PASSWORD` to your login password (default `admin123`). The same value must match the
   password you log in with — if you change it in **Settings → Admin Access**, update `ADMIN_PASSWORD` too.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres` (or pooled `:6543`) |
| `ADMIN_PASSWORD` | your login password (default `admin123`) |
| `DATABASE_SSL` | optional — set to `false` only if your provider rejects SSL |

The serverless function (`pg` / node-postgres) auto-creates a single `app_state` table (one JSON row).
Open **Settings → Cloud Sync** to see the status ("connected" / "not set up" / "error") and tap **Sync Now**.

> How it works: the app stays offline-first (localStorage). On login it pulls the shared state from
> Postgres and merges (newer record wins by timestamp; deletions propagate via tombstones). Every change
> is pushed back (debounced) with a merge so nothing from other devices is lost. Photos are stored as
> FTP URLs, so they travel with the order data automatically.

## 💾 Data storage

Order/customer/payment records are stored in the browser's `localStorage` (offline-first). When
cloud sync is configured, the same records also sync to Postgres so every phone sees the same
data. Photographs are stored on the FTP server (a small proxy URL is saved with the order and
served from the site over HTTPS). Use **Settings →
Export Backup** for a JSON backup and **Import Backup** to restore/move records.

> Sample/seed data is generated separately on each new device, so on first cross-device sync you may
> see both devices' sample orders. Clear it once per device from **Settings → Clear All Data** (the
> clear then propagates to all devices). Real orders you enter always sync cleanly.

## 📈 Gold rates

Set **24K rate (per gram)**, **22K rate (per gram)** and **Bar weight (grams per bar)** in
**Settings → Gold Rates**. Gold payment values and the Payments menu totals re-calculate
automatically whenever you change the rates.

## 🔐 First run

Open the site and sign in with `admin` / `admin123`. Sample data is pre-loaded so the dashboard
isn't empty — wipe it anytime from **Settings → Clear All Data**.

## 🛠 Tech

Static `index.html` (inline CSS + vanilla JavaScript) + three Vercel Node serverless functions:
`api/upload.js` (`basic-ftp`) for FTP image storage, `api/photo.js` (`basic-ftp`) to serve those
images over same-origin HTTPS, and `api/state.js`
(`pg` / node-postgres) for cross-device data sync in Postgres (Supabase/Neon). No framework, no build
step. Fonts via Google Fonts (Poppins).
