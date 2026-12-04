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
- **Photographs → FTP storage** — capture from the phone camera or upload; images are auto-compressed and uploaded to your FTP server via a serverless function (`/api/upload`); a local fallback is used if the upload is unavailable.
- **Order status** — Pending → In Progress → Ready → Delivered, with one-click updates and status filtering.
- **Payments (cash + gold)** — record multiple advance payments per order as **Cash** or **Gold**. Gold is entered as **bar or gram** quantity + **22K / 24K** purity; its cash value is auto-calculated from the rates in Settings. Remaining balance is auto-computed.
- **Gold received tracking** — the Payments menu shows total gold received (grams by purity + value), a "Gold Received" table column, and a Gold Received filter.
- **Search** — by order ID, customer name or phone number.
- **Deliveries** — overdue, due-this-week, ready and upcoming, with quick "Mark Delivered".
- **Printable receipt / job card** — shop header, customer details, items table (with photo thumbnails), payment summary (cash + gold breakdown), notes, signature lines.
- **Reports** — revenue trend chart, status distribution, top customers, summary stats.
- **Data backup** — export / import JSON backup; clear-all-data reset.
- **Fully responsive** — phone, tablet and desktop; sidebar collapses to a drawer on mobile.

## 🚀 Deploy to Vercel

The app is a static `index.html` plus one serverless function (`/api/upload`) for FTP image storage.
No build step.

1. Push this repository to GitHub.
2. Go to [vercel.com](https://vercel.com) → **Add New… → Project** → import the repository.
3. Framework Preset: *Other* (auto-detected). Click **Deploy**.
4. Add the FTP environment variables (below) in **Project → Settings → Environment Variables**, then **Redeploy**.
5. Your app is live at `https://<your-project>.vercel.app`.

## 🔑 Required environment variables (for FTP photo storage)

Set these in Vercel (Project → Settings → Environment Variables). They are read by `/api/upload` at
runtime only — none are committed to the repository.

| Variable | Value |
| --- | --- |
| `FTP_HOST` | `ftp.aarohantechsolutions.in` |
| `FTP_USER` | your FTP username |
| `FTP_PASS` | your FTP password |
| `FTP_PORT` | `21` |
| `FTP_UPLOAD_FOLDER` | `jewelcraft` (a **new** folder — auto-created; does **not** reuse `/nandan-roadlines`) |
| `FILE_URL_PREFIX` | `https://uploads.aarohantechsolutions.in` |

Uploaded photos become accessible at `https://uploads.aarohantechsolutions.in/jewelcraft/<file>.jpg`.

> If the FTP upload fails for any reason, the app still attaches the photo locally (browser storage),
> so capturing a photo never breaks.

## 💾 Data storage

Order/customer/payment records are stored in the browser's `localStorage`. Photographs are stored
on the FTP server (a URL is saved in localStorage). Use **Settings → Export Backup** for a JSON
backup and **Import Backup** to move records between devices/browsers.

## 📈 Gold rates

Set **24K rate (per gram)**, **22K rate (per gram)** and **Bar weight (grams per bar)** in
**Settings → Gold Rates**. Gold payment values and the Payments menu totals re-calculate
automatically whenever you change the rates.

## 🔐 First run

Open the site and sign in with `admin` / `admin123`. Sample data is pre-loaded so the dashboard
isn't empty — wipe it anytime from **Settings → Clear All Data**.

## 🛠 Tech

Static `index.html` (inline CSS + vanilla JavaScript) + a single Vercel Node serverless function
(`api/upload.js`, using `basic-ftp`) for FTP image storage. No framework, no build step. Fonts via
Google Fonts (Poppins).
