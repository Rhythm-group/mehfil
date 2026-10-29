#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
command -v cloudflared >/dev/null || { echo 'Install cloudflared from Cloudflare, then rerun npm run tunnel.'; exit 1; }
npm run build
python3 -m http.server 3000 --bind 127.0.0.1 --directory out &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT INT TERM
cloudflared tunnel --url http://127.0.0.1:3000 --no-autoupdate
