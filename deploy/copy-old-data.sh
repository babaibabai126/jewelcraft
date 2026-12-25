#!/usr/bin/env bash
# Copies customers, orders and photos from the old (Vercel) database into this server.
# The old database is only read.   sudo bash deploy/copy-old-data.sh 'postgresql://...'
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo." >&2; exit 1; }
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec .node/bin/node --env-file=/etc/sarkar-jwellery.env deploy/copy-old-data.js "${1:-}"
