#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export DEKKI_ASSET_DIR="${DEKKI_ASSET_DIR:-$(realpath ../shared/assets)}"
flutter_sdk="${FLUTTER_ROOT:-${HOME}/.cache/dekki-toolchains/flutter}"
if command -v flutter >/dev/null 2>&1; then flutter_bin="$(command -v flutter)"; else flutter_bin="$flutter_sdk/bin/flutter"; fi
if [[ ! -x "$flutter_bin" ]]; then echo "Install Flutter stable or set FLUTTER_ROOT (see README.md)." >&2; exit 1; fi
# Flutter hardcodes clang names; the generated runner also compiled with GCC
# using these external host-local shims. Install clang on other hosts.
if ! command -v clang++ >/dev/null 2>&1 && [[ -x ${HOME}/.cache/dekki-toolchains/compiler-shim/clang++ ]]; then
  export PATH="${HOME}/.cache/dekki-toolchains/compiler-shim:$PATH"
fi
if [[ "${1:-}" == '--build' ]]; then "$flutter_bin" build linux --release; exit; fi
if [[ "${DEKKI_SKIP_BUILD:-0}" != 1 ]] && [[ ! -x build/linux/x64/release/bundle/dekki_flutter || lib/main.dart -nt build/linux/x64/release/bundle/dekki_flutter ]]; then "$flutter_bin" build linux --release; fi
exec build/linux/x64/release/bundle/dekki_flutter "$@"
