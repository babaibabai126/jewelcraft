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
- **Photographs → database storage** — capture from the phone camera or upload; images are auto-compressed and stored in the Postgres `photos` table via `/api/upload` (**no FTP server needed**) and served back from the site itself over HTTPS (`/api/photo`), so photos never break due to mixed content or missing SSL. An order is saved only after its photo uploads finish (or time out to a local copy), photos finishing late still attach to the saved order, and legacy local photos are migrated to the server automatically.
- **Order status** — Pending → In Progress → Ready → Delivered, with one-click updates and status filtering.
- **Payments (cash + gold)** — record multiple advance payments per order as **Cash** or **Gold**. Gold is entered as **bar or gram** quantity + **22K / 24K** purity; its cash value is auto-calculated from the rates in Settings. Remaining balance is auto-computed.
- **Gold received tracking** — the Payments menu shows total gold received (grams by purity + value), a "Gold Received" table column, and a Gold Received filter.
- **Search** — by order ID, customer name or phone number.
- **Deliveries** — overdue, due-this-week, ready and upcoming, with quick "Mark Delivered".
- **Printable receipt / job card** — shop header, customer details, items table (with photo thumbnails), payment summary (cash + gold breakdown), notes, signature lines.
- **Reports** — revenue trend chart, status distribution, top customers, summary stats.
- **Cross-device cloud sync (optional)** — customers, orders, payments & photos sync across all your phones via Postgres (Supabase/Neon). Orders saved on one phone appear on the others within ~20 seconds (background polling + immediate push — no reload needed). Offline-first: the app keeps working locally even when sync is off or unreachable.
- **Data backup** — export / import JSON backup; clear-all-data reset.
- **Fully responsive** — phone, tablet and desktop; sidebar collapses to a drawer on mobile.

## 🚀 Deploy to Vercel

The app is a static `index.html` plus three serverless functions: `/api/upload` (photo storage in
Postgres), `/api/photo` (serves those photos over HTTPS) and `/api/state` (cross-device data sync
via Postgres). No build step.

1. Push this repository to GitHub.
2. Go to [vercel.com](https://vercel.com) → **Add New… → Project** → import the repository.
3. Framework Preset: *Other* (auto-detected). Click **Deploy**.
4. Add the environment variables below (Cloud Sync + photo storage share `DATABASE_URL`) in **Project → Settings → Environment Variables**, then **Redeploy**.
5. Your app is live at `https://<your-project>.vercel.app`.

## 🔑 Environment variables

Set these in Vercel (Project → Settings → Environment Variables). They are read at runtime only —
none are committed to the repository. Both groups are optional: the app runs fully on localStorage
if either is missing (just without photos / cross-device sync).

### Photo storage (`/api/upload` + `/api/photo`) — automatic with `DATABASE_URL`

Photos are stored in the same Postgres database (a `photos` table, auto-created) and served from
the site itself at `/api/photo?n=<file>` (same-origin HTTPS, immutable cache). **No FTP server and
no extra env vars needed** — as soon as `DATABASE_URL` is set, photo storage is on. Uploads require
your login password (`X-Admin-Password`, the same `ADMIN_PASSWORD` as cloud sync).

Photos captured while the server is unreachable attach locally and are migrated to the server
automatically on the next successful sync. See **Settings → Photo Storage** for the live status.

<details><summary>Optional: FTP fallback instead of the database</summary>

Only used when `DATABASE_URL` is **not** set — e.g. on a purely local/FTP deployment:

| Variable | Value |
| --- | --- |
| `FTP_HOST` | `ftp.aarohantechsolutions.in` |
| `FTP_USER` | your FTP username |
| `FTP_PASS` | your FTP password |
| `FTP_PORT` | `21` |
| `FTP_UPLOAD_FOLDER` | `jewelcraft` (a **new** folder — auto-created; does **not** reuse `/nandan-roadlines`) |

</details>

### Cross-device cloud sync (`/api/state`) — recommended

This is what makes orders/photos entered on one phone appear on every other phone. It needs a free
Postgres database — [Supabase](https://supabase.com) or [Neon](https://neon.com) both work (~2 minutes):

1. Create a free project on Supabase (or Neon) and open its **Connect** / connection-string dialog.
2. Copy the **pooler** connection string — **NOT the direct one**. In Supabase: **Connect** button (project
   home, top bar) → *Connection string* → **Transaction pooler** (or **Session pooler**). It looks like
   `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres` — note the
   username is `postgres.<ref>` (includes the project ref) and the host starts with `aws-0-<region>.pooler`.
   ⚠️ **Do not use the direct string** `postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres`:
   that host is **IPv6-only** (no IPv4 DNS record), and Vercel's serverless functions only have IPv4
   egress — every query fails with `getaddrinfo ENOTFOUND`, so nothing syncs even though everything
   looks configured. (Neon's standard pooled string already works as-is.)
3. Set it as `DATABASE_URL` in Vercel env vars, then **Redeploy**.
4. Set `ADMIN_PASSWORD` to your login password (default `admin123`). The same value must match the
   password you log in with — if you change it in **Settings → Admin Access**, update `ADMIN_PASSWORD` too.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres` (pooler — required on Supabase; `:5432` for session mode) |
| `ADMIN_PASSWORD` | your login password (default `admin123`) |
| `DATABASE_SSL` | optional — set to `false` only if your provider rejects SSL |

The serverless function (`pg` / node-postgres) auto-creates a single `app_state` table (one JSON row)
plus a `photos` table. Open **Settings → Cloud Sync** to see the status ("connected" / "not set up" /
"error" — the error text explains exactly what to fix, e.g. the IPv6/pooler issue above) and tap
**Sync Now**.

> How it works: the app stays offline-first (localStorage). On login it pulls the shared state from
> Postgres and merges (newer record wins by timestamp; deletions propagate via tombstones), then
> polls in the background every 20 seconds and on tab focus while immediate pushes land every save.
> Photos are stored in the database's `photos` table and referenced by a small `/api/photo` URL,
> so they travel with the order data and never bloat localStorage.

## 💾 Data storage

Order/customer/payment records are stored in the browser's `localStorage` (offline-first). When
cloud sync is configured, the same records also sync to Postgres so every phone sees the same
data. Photographs are stored in the Postgres `photos` table (a small proxy URL is saved with the
order and served from the site over HTTPS). Use **Settings →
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
`api/upload.js` (`pg`, with `basic-ftp` as an optional fallback) for photo storage, `api/photo.js`
(`pg` / `basic-ftp`) to serve those images over same-origin HTTPS, and `api/state.js`
(`pg` / node-postgres) for cross-device data sync in Postgres (Supabase/Neon). No framework, no build
step. Fonts via Google Fonts (Poppins).
