#!/usr/bin/env bash
# Puts SARKAR JWELLERY WORKS live on an Ubuntu or Debian VPS, with HTTPS.
#
#   sudo git clone https://github.com/babaibabai126/jewelcraft /opt/sarkar-jwellery
#   sudo bash /opt/sarkar-jwellery/deploy/install.sh shop.example.com
#
# Safe to run again: it keeps the existing password, database and certificate.
# It only adds its own files, so other sites on the same VPS are left alone:
#   /etc/sarkar-jwellery.env                     settings and passwords
#   /etc/systemd/system/sarkar-jwellery.service  keeps the app running
#   /etc/nginx/sites-available/sarkar-jwellery   the website address
#   /etc/cron.d/sarkar-jwellery                  daily database backup
set -euo pipefail

NAME=sarkar-jwellery
DB=sarkar_jwellery
ENV_FILE=/etc/$NAME.env
SITE=/etc/nginx/sites-available/$NAME
BACKUPS=/var/backups/$NAME
NODE_VERSION=22.24.0
APP=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
stop() { printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }

# ---------- checks, before anything is changed ----------
[ "$(id -u)" = 0 ] || stop "run it with sudo."
command -v apt-get >/dev/null || stop "this script is for Ubuntu or Debian."
DOMAIN=${1:-}
DOMAIN=${DOMAIN#http://}; DOMAIN=${DOMAIN#https://}; DOMAIN=${DOMAIN%%/*}; DOMAIN=${DOMAIN,,}
[[ $DOMAIN =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || stop "give your domain, for example: sudo bash $0 shop.example.com"
case $APP in /root/*|/home/*) stop "the app must not be inside a home folder. Clone it to /opt/$NAME and run it from there." ;; esac
[ "${SKIP_WEB:-}" = 1 ] || [ ! -d /data/coolify ] || stop "this VPS runs Coolify. Add the app inside Coolify instead: see \"With Coolify\" in README.md. Nothing was changed."
if [ "${SKIP_WEB:-}" != 1 ]; then # SKIP_WEB=1: you connect the domain yourself, see README.md
  WEB=$(ss -Hltnp 'sport = :80 or sport = :443' | grep -o 'users:(("[^"]*' | cut -d'"' -f2 | sort -u | grep -v '^nginx$' || true)
  [ -z "$WEB" ] || stop "port 80/443 is already used by: $WEB. This script sets up nginx, which would clash with it. See \"Another web server\" in README.md."
fi

# ---------- packages ----------
PACKAGES="postgresql curl ca-certificates xz-utils cron"
[ "${SKIP_WEB:-}" = 1 ] || PACKAGES="$PACKAGES nginx certbot python3-certbot-nginx"
say "Installing the needed system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq $PACKAGES >/dev/null

# The app gets its own Node, so other Node apps on this VPS keep their version.
if [ "$("$APP/.node/bin/node" -v 2>/dev/null)" != "v$NODE_VERSION" ]; then
  say "Installing Node $NODE_VERSION for the app"
  case $(uname -m) in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) stop "unsupported processor: $(uname -m)" ;; esac
  TGZ=node-v$NODE_VERSION-linux-$ARCH.tar.xz
  TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/$TGZ" -o "$TMP/$TGZ"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" -o "$TMP/sums"
  (cd "$TMP" && grep " $TGZ\$" sums | sha256sum -c --quiet) || stop "the Node download is damaged. Run the script again."
  rm -rf "$APP/.node"; mkdir "$APP/.node"
  tar -xJf "$TMP/$TGZ" -C "$APP/.node" --strip-components=1 --no-same-owner
fi
say "Installing the app's packages"
(cd "$APP" && PATH="$APP/.node/bin:$PATH" npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent)
chmod -R u=rwX,go=rX "$APP"
id -u $NAME >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin $NAME

# ---------- settings ----------
systemctl enable --now postgresql >/dev/null 2>&1
if [ ! -f "$ENV_FILE" ]; then
  ADMIN_PASSWORD=${ADMIN_PASSWORD:-}
  while [ ${#ADMIN_PASSWORD} -lt 6 ]; do
    [ -t 0 ] || stop "set the login password first: sudo ADMIN_PASSWORD='...' bash $0 $DOMAIN"
    read -rsp "Choose the app's login password (6 or more characters, username is admin): " ADMIN_PASSWORD; echo
    read -rsp "Type it again: " AGAIN; echo
    [ "$ADMIN_PASSWORD" = "$AGAIN" ] || { echo "They don't match."; ADMIN_PASSWORD=; }
  done
  case $ADMIN_PASSWORD in *[\"\\\$\`]*) stop "please use a password without \" \\ \$ or \`" ;; esac
  PORT=3100; while ss -Hltn "sport = :$PORT" | grep -q .; do PORT=$((PORT + 1)); done
  DB_PASSWORD=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')

  say "Creating the database"
  cd /
  if [ -z "$(runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB'")" ]; then
    runuser -u postgres -- psql -qc "CREATE ROLE $DB LOGIN"
  fi
  runuser -u postgres -- psql -q <<<"ALTER ROLE $DB PASSWORD '$DB_PASSWORD'"
  if [ -z "$(runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'")" ]; then
    runuser -u postgres -- createdb -O $DB $DB
  fi
  DB_PORT=$(runuser -u postgres -- psql -tAc 'SHOW port')

  (umask 077; cat > "$ENV_FILE" <<EOF
PORT=$PORT
HOST=127.0.0.1
ADMIN_USERNAME=admin
ADMIN_PASSWORD="$ADMIN_PASSWORD"
DATABASE_URL=postgresql://$DB:$DB_PASSWORD@127.0.0.1:$DB_PORT/$DB
DATABASE_SSL=false
EOF
  )
fi
PORT=$(sed -n 's/^PORT=//p' "$ENV_FILE")

# ---------- keep it running ----------
say "Starting the app"
cat > /etc/systemd/system/$NAME.service <<EOF
[Unit]
Description=SARKAR JWELLERY WORKS
After=network.target postgresql.service

[Service]
User=$NAME
WorkingDirectory=$APP
EnvironmentFile=$ENV_FILE
ExecStart=$APP/.node/bin/node server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable $NAME >/dev/null 2>&1
systemctl restart $NAME
for _ in $(seq 20); do
  READY=$(curl -fs "http://127.0.0.1:$PORT/api/photo" || true)
  [[ $READY == *'"connected":true'* ]] && break
  sleep 0.5
done
[[ $READY == *'"connected":true'* ]] || { journalctl -u $NAME -n 20 --no-pager || true; stop "the app did not start or can't reach its database. The lines above say why."; }

# ---------- daily backup, kept for 14 days ----------
install -d -o postgres -g postgres -m 700 "$BACKUPS"
cat > /etc/cron.d/$NAME <<EOF
30 2 * * * postgres pg_dump -Fc $DB -f $BACKUPS/\$(date +\%F).dump && find $BACKUPS -name '*.dump' -mtime +14 -delete
EOF

if [ "${SKIP_WEB:-}" = 1 ]; then
  say "The app is running on http://127.0.0.1:$PORT"
  echo "Now point https://$DOMAIN to it in your web server. See \"Another web server\" in README.md."
  exit 0
fi

# ---------- website address ----------
say "Setting up https://$DOMAIN"
if ! grep -qs "server_name $DOMAIN;" "$SITE"; then # otherwise keep certbot's HTTPS lines
  cat > "$SITE" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    client_max_body_size 10m;

    gzip on;
    gzip_proxied any;
    gzip_min_length 1000;
    gzip_types text/css text/javascript application/json application/manifest+json image/svg+xml;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }
}
EOF
  # If www. leads to the same place, send it to the main address.
  IP4=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
  if [ -n "$IP4" ] && [ "$IP4" = "$(getent ahostsv4 "www.$DOMAIN" | awk 'NR==1{print $1}' || true)" ]; then
    cat >> "$SITE" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name www.$DOMAIN;
    return 301 https://$DOMAIN\$request_uri;
}
EOF
  fi
fi
if [ ! -f /proc/net/if_inet6 ]; then
  # Without IPv6, nginx can't start with its own welcome page switched on.
  sed -i '/listen \[::\]/d' "$SITE"
  [ ! -L /etc/nginx/sites-enabled/default ] || rm /etc/nginx/sites-enabled/default
fi
ln -sf "$SITE" /etc/nginx/sites-enabled/$NAME
nginx -t -q || stop "nginx refused the settings (see above). Your other sites are still running as before."
systemctl enable nginx >/dev/null 2>&1
systemctl reload-or-restart nginx
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow 'Nginx Full' >/dev/null; fi

# HTTPS needs the domain to point here already
NAMES=(-d "$DOMAIN")
if grep -q "server_name www.$DOMAIN;" "$SITE"; then NAMES+=(-d "www.$DOMAIN"); fi
if ! certbot --nginx "${NAMES[@]}" --expand --non-interactive --agree-tos --register-unsafely-without-email --redirect --keep-until-expiring; then
  IP=$(curl -4fs --max-time 5 https://api.ipify.org || hostname -I | cut -d' ' -f1)
  stop "the app is running, but HTTPS is not ready. Without it phones can't install the app.
  1. At your domain provider, add an A record:  $DOMAIN  ->  $IP
  2. Wait 10 to 30 minutes, then run this script again. Nothing you have set is lost."
fi

say "Done. Open https://$DOMAIN and sign in as admin."
echo "Update later:   sudo bash $APP/deploy/update.sh"
echo "Bring old data: sudo bash $APP/deploy/copy-old-data.sh 'OLD_DATABASE_URL'"
echo "Backups:        $BACKUPS"
