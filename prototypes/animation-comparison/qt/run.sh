#!/usr/bin/env bash
set -euo pipefail
candidate=$(cd -- "$(dirname -- "$0")" && pwd)
: "${DEKKI_ASSET_DIR:=$candidate/../shared/assets}"
export DEKKI_ASSET_DIR
# GNOME publishes enable-animations; other desktop settings need adapters.
if [[ -z "${DEKKI_REDUCED_MOTION:-}" ]] && command -v gsettings >/dev/null && [[ "$(gsettings get org.gnome.desktop.interface enable-animations 2>/dev/null || true)" == false ]]; then
 export DEKKI_REDUCED_MOTION=1
fi
if [[ "${DEKKI_SKIP_BUILD:-}" != 1 ]]; then
cmake -S "$candidate" -B "$candidate/build" -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$candidate/build" -j2 >/dev/null
fi
exec "$candidate/build/dekki-qt"
