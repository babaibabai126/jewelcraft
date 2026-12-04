# JewelCraft — Jewellery Job Work & Order Record Management System

A mobile-responsive web application to digitally manage jewellery job work: customer/party records,
jewellery orders (multiple items per order), design photographs, weights, delivery dates, payments
and printable job cards — replacing manual registers with a centralized, mobile-friendly system.

## ✨ Features

- **Admin login** — secure single-admin access (default: `admin` / `admin123`, changeable in Settings).
- **Customer / Party management** — name, address, phone, type (Customer / Dealer / Shopkeeper); full add / edit / delete + search.
- **Order management** — one order supports multiple jewellery items; each item has its own photograph, weight and design description.
- **Photographs** — capture directly from the phone camera or upload from device; images auto-compressed; replace / delete supported.
- **Order status** — Pending → In Progress → Ready → Delivered, with one-click updates and status filtering.
- **Payments** — total amount, advance payment, and **auto-calculated remaining balance**; outstanding / fully-paid filters.
- **Search** — by order ID, customer name or phone number.
- **Deliveries** — overdue, due-this-week, ready and upcoming, with quick "Mark Delivered".
- **Printable receipt / job card** — shop header, customer details, items table (with photo thumbnails), payment summary, notes, signature lines.
- **Reports** — revenue trend chart, status distribution, top customers, summary stats.
- **Data backup** — export / import JSON backup; clear-all-data reset.
- **Fully responsive** — phone, tablet and desktop; sidebar collapses to a drawer on mobile.

## 🚀 Deploy to Vercel

This is a single static file — no build step required.

1. Push this repository to GitHub.
2. Go to [vercel.com](https://vercel.com) → **Add New… → Project**.
3. Import the GitHub repository.
4. Vercel auto-detects it as a static site (Framework Preset: *Other*). Click **Deploy**.
5. Your app is live at `https://<your-project>.vercel.app`.

> The deployable is `index.html` at the repository root.

## 💾 Data storage

All records are stored in the browser's `localStorage`. The same browser keeps your data across
sessions. Use **Settings → Export Backup** to download a JSON backup, and **Import Backup** to move
records between devices/browsers.

## 🔐 First run

Open the site and sign in with `admin` / `admin123`. Sample data is pre-loaded so the dashboard
isn't empty — wipe it anytime from **Settings → Clear All Data**.

## 🛠 Tech

Single self-contained HTML file — inline CSS + vanilla JavaScript, no frameworks, no build step,
no backend. Fonts via Google Fonts (Poppins).
