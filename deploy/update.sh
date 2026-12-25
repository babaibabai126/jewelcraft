#!/usr/bin/env bash
# Gets the newest version from GitHub and restarts the app.  sudo bash deploy/update.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo." >&2; exit 1; }
cd "$(dirname "${BASH_SOURCE[0]}")/.."
git pull --ff-only
PATH="$PWD/.node/bin:$PATH" npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent
chmod -R u=rwX,go=rX .
systemctl restart sarkar-jwellery
sleep 2
systemctl is-active --quiet sarkar-jwellery && echo "Updated and running." || { journalctl -u sarkar-jwellery -n 20 --no-pager; exit 1; }
