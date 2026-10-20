# Flutter animation comparison — THROWAWAY

From the repository root:

```sh
prototypes/animation-comparison/flutter/run.sh
```

`run.sh --build` builds the native Linux release. Flutter stable **3.47.7** was
installed from official release metadata under
`/home/lykhoris/.cache/dekki-toolchains/flutter`. Set `FLUTTER_ROOT` or put Flutter
on PATH elsewhere. Linux runner requires GTK3 development files, CMake, Ninja,
pkg-config, and normally clang. This host lacked clang; external compiler-name
shims pointing to GCC successfully compiled the generated runner. This is
explicitly a build-host deviation, not a renderer modification.

The launcher defaults `DEKKI_ASSET_DIR` to `../shared/assets`; generate the shared
corpus first if missing. Supported environment: `DEKKI_COUNT`,
`DEKKI_AUTORUN=1`, `DEKKI_EXIT_AFTER` (seconds), `DEKKI_LOG_PATH` (JSONL).

Toolbar and shortcuts implement the shared CONTRACT. D Deal, S Stream, R Shuffle,
F Filter, Z Zoom, P/N Previous/Next, Escape Back, X Stress, 0 Reset, V Energetic.
The reduced-motion checkbox and platform `MediaQuery.disableAnimations` reduce
geometry motion. Performance disables hover shadows independently. Images are
local synthetic work; thumbnails and full images preserve work identity.

Example native smoke (auto exits):

```sh
DEKKI_AUTORUN=1 DEKKI_EXIT_AFTER=18 DEKKI_LOG_PATH=/tmp/flutter-smoke.jsonl prototypes/animation-comparison/flutter/run.sh
```

See EFFORT.md for custom machinery and RESULTS.md for honest parity/validation.

To reproduce this host's optional GCC fallback (prefer installing clang):

```sh
mkdir -p "$HOME/.cache/dekki-toolchains/compiler-shim"
ln -s /usr/bin/gcc "$HOME/.cache/dekki-toolchains/compiler-shim/clang"
ln -s /usr/bin/g++ "$HOME/.cache/dekki-toolchains/compiler-shim/clang++"
export PATH="$HOME/.cache/dekki-toolchains/compiler-shim:$PATH"
```

These symlinks affect the generated C++ runner only. They do not replace Flutter's
prebuilt engine. The launcher detects this specific host fallback; on another
machine use clang or supply the shim directory on PATH explicitly. First launch
may build; build before recording measurements. Run the shared `run.py` launcher
to inherit the desktop session environment when starting from a headless shell.
