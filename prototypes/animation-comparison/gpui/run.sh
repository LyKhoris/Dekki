#!/usr/bin/env bash
set -euo pipefail
candidate=$(cd -- "$(dirname -- "$0")" && pwd)
export DEKKI_ASSET_DIR="${DEKKI_ASSET_DIR:-$candidate/../shared/assets}"
if command -v gsettings >/dev/null 2>&1 && [[ "$(gsettings get org.gnome.desktop.interface enable-animations 2>/dev/null || true)" == false ]]; then
  export DEKKI_SYSTEM_REDUCED=1
fi
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$candidate/build}"
# Some minimal hosts ship the ABI library but omit the development linker name.
# Keep that compatibility link inside ignored build output, never in /usr.
link_flags=()
if [[ ! -e /usr/lib64/libxkbcommon-x11.so && -e /usr/lib64/libxkbcommon-x11.so.0 ]]; then
  mkdir -p "$CARGO_TARGET_DIR/native-link"
  ln -sf /usr/lib64/libxkbcommon-x11.so.0 "$CARGO_TARGET_DIR/native-link/libxkbcommon-x11.so"
  link_flags=(-L "native=$CARGO_TARGET_DIR/native-link")
fi
if [[ "${DEKKI_SKIP_BUILD:-0}" != 1 ]]; then
  cargo rustc --release --manifest-path "$candidate/Cargo.toml" -j 3 -- "${link_flags[@]}"
fi
exec "$CARGO_TARGET_DIR/release/dekki-gpui-comparison"
