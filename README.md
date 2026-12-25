# SARKAR JWELLERY WORKS

Job work register for a jewellery workshop: customers, orders with photos and weights, cash and gold
received, deliveries, receipts and reports. It installs on phones like an app, works without
internet, and keeps all phones in sync through your own server.

## Put it live on a VPS

You need a VPS and a domain (a subdomain is fine). At your domain provider add an `A` record from
`shop.example.com` to the VPS's IP address. Then follow **one** of the two parts below.

### With Coolify

1. In your project choose **+ New → Public Repository**, paste
   `https://github.com/babaibabai126/jewelcraft` and check the repository.
2. Set **Build pack** to **Docker Compose** (file `/docker-compose.yaml`) and continue.
3. In **Environment Variables** set `ADMIN_PASSWORD`, the app's login password. Use letters and numbers.
4. In **Domains** give the `app` service `https://shop.example.com`. If `www.` also points to the VPS,
   add `https://www.shop.example.com` too; it leads to the main address. Leave the port empty (it is 80).
5. Press **Deploy**. The app, its database and a daily backup start together. The username is `admin`.

**Old records from Vercel:** before adding new orders, open the app's **Terminal**, choose the `app`
container and run this with the old `DATABASE_URL` (Vercel → Project → Settings → Environment Variables):

```bash
node deploy/copy-old-data.js 'postgresql://...'
```

It only reads the old database. If Vercel had no `DATABASE_URL`, the records are only on the phone: in
the old app use Settings → Export Backup, then in the new one Settings → Restore from a backup.

**New version:** press **Redeploy**. The records stay.

**Backups** are made every day in the `backups` volume and kept for 14 days. They are on the same VPS,
so also use Download backup in the app's Settings now and then (records, without photos). To restore one, open the Terminal of the
`backup` container (`ls /backups` lists them):

```bash
pg_restore --clean --if-exists -d sarkar_jwellery /backups/2026-12-25.dump
```

**Forgot the password?** In the same `backup` Terminal, this goes back to `ADMIN_PASSWORD`:

```bash
psql -c 'DELETE FROM app_auth'
```

Don't delete the app's volumes in Coolify: `db-data` holds all records and photos.

### Without Coolify

This is for an Ubuntu or Debian VPS with nothing else on port 80.

**1. Run these on the VPS**, with your own domain in the second line:

```bash
sudo git clone https://github.com/babaibabai126/jewelcraft /opt/sarkar-jwellery
```

```bash
sudo bash /opt/sarkar-jwellery/deploy/install.sh shop.example.com
```

It asks for the app's login password, then installs PostgreSQL, nginx, HTTPS and a daily backup.
The username is `admin`. If the domain is not ready yet it says so; run the same command again later.

HTTPS uses a free Let's Encrypt certificate, which renews by itself. Running the installer accepts
[Let's Encrypt's terms](https://letsencrypt.org/repository/).

**2. Bring the old records** (only if the app was used on Vercel). Do this before adding new orders.

- If Vercel had a `DATABASE_URL` (Project → Settings → Environment Variables), copy it and run:

  ```bash
  sudo bash /opt/sarkar-jwellery/deploy/copy-old-data.sh 'postgresql://...'
  ```

  It only reads the old database. Customers, orders and photos all come over.
- If it had none, the records are only on the phone. In the old app use Settings → Export Backup,
  then in the new one Settings → Restore from a backup.

Check the new site before you delete the Vercel project or its database.

**3. Later:**

| To | Run on the VPS |
| --- | --- |
| Get a new version | `sudo bash /opt/sarkar-jwellery/deploy/update.sh` |
| See if it is running | `systemctl status sarkar-jwellery` |
| Read its log | `journalctl -u sarkar-jwellery -n 50` |
| Change settings | edit `/etc/sarkar-jwellery.env`, then `systemctl restart sarkar-jwellery` |

Backups are made every night in `/var/backups/sarkar-jwellery` and kept for 14 days. They are on the
same VPS, so copy one elsewhere now and then. To restore one:

```bash
sudo systemctl stop sarkar-jwellery && sudo -u postgres pg_restore --clean --if-exists -d sarkar_jwellery /var/backups/sarkar-jwellery/2026-12-25.dump && sudo systemctl start sarkar-jwellery
```

**Forgot the password?** This goes back to the one in `/etc/sarkar-jwellery.env`:

```bash
sudo -u postgres psql sarkar_jwellery -c 'DELETE FROM app_auth' && sudo systemctl restart sarkar-jwellery
```

#### Another web server

If the VPS already runs Apache or a hosting panel on port 80, install without nginx:

```bash
sudo SKIP_WEB=1 bash /opt/sarkar-jwellery/deploy/install.sh shop.example.com
```

It prints the app's local address, such as `http://127.0.0.1:3100`. Make your panel or Apache send
the domain there, with HTTPS on. For Apache (`a2enmod proxy proxy_http headers`), inside the site's
HTTPS `VirtualHost`:

```apache
ProxyPass / http://127.0.0.1:3100/
ProxyPassReverse / http://127.0.0.1:3100/
RequestHeader set X-Real-IP "expr=%{REMOTE_ADDR}"
```

### Install it on the phones

Android: open the site, then More → Install app. iPhone: open it in Safari, tap Share, then Add to
Home Screen.

## Run it on your computer

Needs Node 22.9 or newer. PostgreSQL is optional; without it records stay in one browser.

```bash
cp .env.example .env
```

Set `ADMIN_PASSWORD` in `.env`, then:

```bash
npm install && npm start
```

## How it is built

| Part | What it does |
| --- | --- |
| `public/` | The app: plain HTML, CSS and JavaScript, no build step. `sw.js` makes it work offline, `gold3d.js` draws gold in 3D for the login page (`login3d.js`) and the dashboard (`home3d.js`) |
| `server.js` | Serves `public/` and the API |
| `api/` | `login`, `state` (shared records), `upload` and `photo` |
| `lib/common.js` | Database connection, password check |
| `Dockerfile`, `docker-compose.yaml` | For Coolify: app, database and daily backup |
| `deploy/` | Installer and updater for a VPS without Coolify, old-data copy |

- **Records** live on each phone (`localStorage`) and as one row in PostgreSQL. Phones merge with the
  server after each save and every 20 seconds: the newest change to a record wins, and deletions carry over.
- **Photos** are shrunk on the phone and stored in the database.
- **Login** starts as `ADMIN_PASSWORD`. Once changed in Settings it is kept in the database as a hash.
  Ten different wrong passwords from one address block that address for 15 minutes.
- **The name** is set in `APP_NAME` in `public/app.js`, in `public/index.html` and in
  `public/manifest.webmanifest`.
- After changing a font or icon, raise the number in `SHELL` in `public/sw.js`.

Fonts: Rozha One and Hind Siliguri by Indian Type Foundry, under the SIL Open Font License.
