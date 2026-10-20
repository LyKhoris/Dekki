# Qt Quick animation comparison — PROTOTYPE

Requires Qt 6.8+ Quick/QuickControls2, CMake and C++17. Validated build with Qt
6.11.2. From repository root after shared corpus generation:

```sh
prototypes/animation-comparison/qt/run.sh
```

Native Qt Quick, no production dependency. `run.sh` makes a release build then
executes it. Environment contract: `DEKKI_ASSET_DIR`, `DEKKI_COUNT` (5000 default),
`DEKKI_AUTORUN=1`, `DEKKI_EXIT_AFTER` seconds, `DEKKI_LOG_PATH` JSONL destination.
Optional `DEKKI_REDUCED_MOTION=1`; launcher maps GNOME enable-animations=false.
Other desktops currently require the toggle/env override.

All contract buttons and D/S/R/F/Z/P/N/Esc/X/0/V shortcuts are available. Click
home cover or Open Deck; click any card for detail. Toolbar is intentionally a
comparison surface. Logs default to `/tmp/dekki-qt.jsonl` (overwritten each run).

Example functional smoke, graphical session required:

```sh
DEKKI_AUTORUN=1 DEKKI_EXIT_AFTER=35 DEKKI_LOG_PATH=/tmp/dekki-qt.jsonl prototypes/animation-comparison/qt/run.sh
```

See EFFORT.md and RESULTS.md before comparing results.
