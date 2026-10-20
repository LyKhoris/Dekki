#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export DEKKI_ASSET_DIR="${DEKKI_ASSET_DIR:-$(realpath ../shared/assets)}"
export DEKKI_HOST="${1:-electron}"
if [[ "${DEKKI_SKIP_BUILD:-}" != 1 ]]; then
[[ -d node_modules ]] || npm ci
if [[ "$DEKKI_HOST" == electron ]]; then python3 install-electron.py; fi
npm run build
if [[ "$DEKKI_HOST" == tauri ]]; then npm run tauri -- build --no-bundle; fi
fi
portfile=$(mktemp)
python3 server.py "$portfile" &
server=$!
trap 'kill "$server" 2>/dev/null || true; rm -f "$portfile"' EXIT
for i in {1..100}; do [[ -s "$portfile" ]] && break; sleep .05; done
export DEKKI_URL="http://127.0.0.1:$(cat "$portfile")/"
if [[ "$DEKKI_HOST" == tauri ]]; then command=(src-tauri/target/release/dekki-web-prototype); else command=(node_modules/.bin/electron electron.cjs); [[ -z "${WAYLAND_DISPLAY:-}" ]] || command+=(--ozone-platform=wayland); fi
if [[ -n "${DEKKI_EXIT_AFTER:-}" ]]; then timeout "${DEKKI_EXIT_AFTER}s" "${command[@]}" || [[ $? == 124 ]]; else "${command[@]}"; fi
