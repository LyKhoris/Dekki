# Dekki

A native Linux app for browsing Pixiv tags as collectible card decks.

Search a tag, and Dekki indexes **every** matching artwork in the background —
sorting by bookmark count live as results stream in — and saves the result as a
**Deck**: a complete, always-current index of that tag you open and browse like a
collection of cards. Local-first. No server, ever.

*Name origin: Dekki — katakana pronunciation of "Deck," as in a deck of cards.*

## Status

The runtime choice is reopened for Dekki's playful, energetic motion direction.
Five isolated native comparison targets are available in the
[animation comparison guide](prototypes/animation-comparison/README.md).
No replacement stack is selected; the implementation described below remains Qt.

**The Qt 6 + QML walking skeleton is complete (issue #2, closed).**

The app has a search field, an art-first masonry view, a saved Deck library, and
SQLite persistence. Its headless core is tested with fake Pixiv responses. Login
uses PKCE and the system keyring; embedded login requires Qt WebEngine.

This build crawls a tag through resumable **date windows**, past Pixiv's
5,000-offset cap, de-duplicating by `illust_id` and reporting **Indexing**,
**Complete**, or **Partial** honestly. Images flow through a disk-backed
pipeline: grid-sized thumbnails and artist avatars are cached under an LRU cap,
palettes are extracted once at first decode and stored in the index, and
full-resolution art is requested only for the zoom. The shell follows the
art-first frame: Home is floating cover-art Deck tiles, Deck view is full-bleed
with auto-hiding overlay chrome, dark is the default on a dark-preference
desktop, and R-18 work is hidden behind a per-Deck filter. The app's ambient
colour now comes from the cached palettes of the art on screen, blended on a
settle timer and crossfaded slowly over the neutral base, with an accent-only
fallback. The ticketed v1 scope is complete: the Deck grid, zoom/pages, deal and
lateral pass, actions/Keep and ⌘K palette, offline Deck downloads, settings and
pinned Flatpak/AppImage recipes. Known limits and waivers are recorded in
`docs/development/retro.md`. Embedded login (including a Google 2FA
approval), live search, keyring-backed session restoration, real IBus/Anthy
composition, a two-tag Deck, and non-destructive fallback rejection have passed
manual checks. Direct Intel UHD certification, a plugged-in performance run, and
a real expired-callback case were explicitly waived by the owner to close #2.

The stack was decided in issue #1. Spike findings:
`.scratch/dekki-build/spike-findings.md`.

## What it does

- **Tag search → a Deck.** Every search immediately becomes a Deck and starts
  indexing. Searching a tag that already has a Deck reopens and refreshes it.
- **Completeness, honestly proven.** Every matching artwork is indexed with no
  cap, via a date-bucket sweep with gap detection and de-duplication. A Deck
  reports `Provisional` → `Complete`, and reverts to `Indexing` if a hole is
  found later — it never claims completeness it can't prove.
- **Bookmark counts come free.** Pixiv's tag-search response includes
  `total_bookmarks`, so ranking never needs a second, ban-prone per-work pass.
- **Live and current.** Cards stream into their ranked positions as pages land.
  Opening a Deck or launching the app quietly catches up each settled Deck with
  a shallow `start_date` query; arrivals carry a `NEW` badge and the header
  reports *"N new since your last visit"*.
- **Cards, not a gallery.** Borderless full-art cards at true aspect ratio in a
  masonry grid. Clicking a card lifts it to the centre and zooms it — no card
  back, no flip, no 3D.
- **The app is themed by the art.** Ambient colour is derived from the artworks
  on screen, blended slowly over a true-neutral base. Dark and light are the only
  predefined themes.
- **Keyboard-complete.** `hjkl` / arrows everywhere, a `?` cheat-sheet, and a
  ⌘K palette. Every action is reachable without a mouse.
- **Offline-first library.** Indexed metadata, sort order, and thumbnails are
  browsable fully offline; full-res art is available once cached.
- **Failure-safe.** Rate limits and dropped networks pause work and hold
  progress — they never destroy a Deck.

**Not in scope:** novels, artist/series filters, a cross-deck Binder view,
multi-window, rarity/grading/game mechanics, 3D animation, any server-side
component.

## Stack

| Concern | Choice |
|---|---|
| UI | **Qt 6 + QML** (6.8/6.12 LTS) — decided in issue #1 |
| Storage | SQLite — shared work store keyed by `illust_id`, Decks linked via a join table |
| Pixiv data | `GET app-api.pixiv.net/v1/search/illust`, date-bucket crawl, ~1 req/s |
| Auth | Embedded Pixiv login; refresh token in the system keyring |
| Images | On-disk ~2 GB LRU cache (thumbnails, avatars, on-demand full-res) |

The hard constraint throughout is the **hardware floor: Intel UHD integrated
graphics**. Performance is a first-class requirement, not an afterthought —
ambient theming and motion degrade gracefully on weak hardware.

## Repository layout

- `src/`, `qml/` — headless core, Linux adapters, and QML shell.
- `tests/` — fake-transport core/UI tests and a manual rendering probe.
- `DESIGN.md` — the working design log, and the source of truth for the *why*
  behind every decision.
- `.scratch/dekki-build/spec.md` — the build spec: the *what*, with user stories,
  implementation decisions, and testing decisions.
- `.scratch/dekki-build/migrated-to-github.md` — the historical map from the 15
  original local tickets to GitHub issues #1–#15. The local ticket files were
  removed after migration; GitHub is authoritative.
- `.scratch/dekki-build/spike-iced/`, `spike-qml/` — stack de-risking spikes, and
  `gen_assets.py` to regenerate the spike corpus.
- `docs/agents/` — workflow docs (issue tracker, triage labels, domain).
- `AGENTS.md` — instructions for agents working in this repo.

## Building

### Application

Requires a C++20 compiler, CMake 3.21+, Qt 6.8+ (`Quick`, `QuickControls2`,
`Network`, `Sql`, and `WebEngineQuick`), the Qt SQLite driver, and `secret-tool`
with a running Secret Service (GNOME Keyring or equivalent).

On Fedora, the extra embedded-browser dependency is:

```sh
sudo dnf install qt6-qtwebengine-devel
```

Build and run:

```sh
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
./build/dekki
```

Without WebEngine the build warns and provides browser/code-paste login only.
Re-run CMake after installing WebEngine to enable embedded login. The browser
fallback explains how to capture Pixiv's short-lived callback code.

Open **Settings** (Ctrl+,) to persist the cache limit, choose low effects,
change the default sort, re-login or log out. `?` shows keyboard shortcuts;
Ctrl+R refreshes the current Deck. Settings contain preferences only; refresh
tokens stay in the system keyring. First run opens login automatically, while
existing Decks remain browsable when signed out.

Flatpak and AppImage build recipes, pinned dependencies and portability limits
are documented in [packaging/README.md](packaging/README.md).

The index lives under Qt's application data directory (normally
`~/.local/share/Dekki/dekki/index.sqlite`). Cached thumbnails and avatars live
under the cache directory in `art/`, governed by a 2 GiB LRU budget by default
and configurable from the controller/settings. Palettes are stored with their
works in the index. Refresh tokens go only into the system keyring. The login
webview uses an off-the-record profile.

Run the tests (no account or network needed):

```sh
ctest --test-dir build --output-on-failure
```

The UI test uses Qt's offscreen software backend. To build only the headless
core and its tests, configure with `-DDEKKI_BUILD_APP=OFF`. See
[`docs/development/validation.md`](docs/development/validation.md) for manual
acceptance checks and the changing-backdrop probe.

### Stack spikes

### Prerequisites

- **Qt 6.5+** with the `Quick` and `Gui` components (the QML spike).
- **CMake 3.21+** and a **C++20** compiler.
- **Python 3** with **Pillow** — to generate the shared spike corpus.
- **Rust** (edition 2024) — for the iced half of the spike.

### 1. Generate the image corpus

Both spikes run against the identical 5,000-image corpus. It is generated, not
committed (`.scratch/dekki-build/assets/` is gitignored):

```sh
python3 .scratch/dekki-build/gen_assets.py
```

This writes `assets/img_0000.jpg … img_4999.jpg` plus `assets/manifest.csv` into
`.scratch/dekki-build/assets/`. The seed is fixed, so the corpus is reproducible.

### 2. Qt 6 + QML spike

```sh
cd .scratch/dekki-build/spike-qml
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build
./build/spike_qml ../assets ../assets/manifest.csv ./Main.qml
```

The binary takes three arguments: the assets directory, the `manifest.csv`, and
the `Main.qml` path. Run it from the spike directory so the relative paths
resolve. The window renders a 5,000-card virtualized masonry grid with a
palette-derived ambient layer and a frame-time probe.

### 3. iced + libcosmic spike

```sh
cd .scratch/dekki-build/spike-iced
cargo run
```

**Note:** this half is still a stub (`fn main` prints `Hello, world!`). Per
`spike-findings.md`, the Qt6/QML half passes its frame-budget test with a large
margin, so the open question is iced's *engineering cost* — which this spike has
not yet answered.

## Contributing

Issues and specs live as **GitHub issues** in [`LyKhoris/Dekki`](https://github.com/LyKhoris/Dekki),
managed with the `gh` CLI. New tickets go to GitHub issues, not `.scratch/`.

Triage uses five canonical roles as real GitHub labels: `needs-triage`,
`needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See
[`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md) and
[`docs/agents/triage-labels.md`](docs/agents/triage-labels.md) for the
conventions.

Before picking up work, read `DESIGN.md` for the intent and `.scratch/dekki-build/spec.md`
for the plan. Issue #2 gates the downstream implementation tickets.

## License

Intended to be open source. No license file has been added yet.
