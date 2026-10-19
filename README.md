# Dekki

A native Linux app for browsing Pixiv tags as collectible card decks.

Search a tag, and Dekki indexes **every** matching artwork in the background —
sorting by bookmark count live as results stream in — and saves the result as a
**Deck**: a complete, always-current index of that tag you open and browse like a
collection of cards. Local-first. No server, ever.

*Name origin: Dekki — katakana pronunciation of "Deck," as in a deck of cards.*

## Status

**Design is settled end to end; the build has not started.**

The stack is **decided**: **Qt 6 + QML**, after a measured spike (issue #1,
closed). The spike cleared its frame budget with wide margin on the discrete GPU,
on the low-end iGPU, **and under software rendering** — so performance does not
discriminate between toolkits. Findings:
`.scratch/dekki-build/spike-findings.md`, spike code: `.scratch/dekki-build/spike-qml/`.

Nothing structural remains before the build starts: **issue #2** (the walking
skeleton) is the frontier, and every ticket downstream of it is
stack-independent.

## What it does

- **Tag search → a Deck.** Every search immediately becomes a Deck and starts
  indexing. Searching a tag that already has a Deck reopens and refreshes it.
- **Completeness, honestly proven.** Every matching artwork is indexed with no
  cap, via a date-bucket sweep with gap detection and de-duplication. A Deck
  reports `Provisional` → `Complete`, and reverts to `Indexing` if a hole is
  found later — it never claims completeness it can't prove.
- **Bookmark counts come free.** Pixiv's tag-search response includes
  `total_bookmarks`, so ranking never needs a second, ban-prone per-work pass.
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

- `DESIGN.md` — the working design log, and the source of truth for the *why*
  behind every decision.
- `.scratch/dekki-build/spec.md` — the build spec: the *what*, with user stories,
  implementation decisions, and testing decisions.
- `.scratch/dekki-build/issues/` — the 15 original build tickets, **migrated to
  GitHub issues #1–#15** (see `migrated-to-github.md`). Read-only archive: the
  GitHub issue is authoritative.
- `.scratch/dekki-build/spike-iced/`, `spike-qml/` — stack de-risking spikes, and
  `gen_assets.py` to regenerate the spike corpus.
- `docs/agents/` — workflow docs (issue tracker, triage labels, domain).
- `AGENTS.md` — instructions for agents working in this repo.

## Building

**There is no application build yet.** The design is settled, but no app source
tree, build system, or package exists. The only buildable code today lives in the
**stack spikes** under `.scratch/dekki-build/`, which are the ticket-01
de-risking prototypes (see `spike-findings.md`). This section covers those; it
will be rewritten when the real build lands.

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
for the plan. The stack spike (ticket 01) gates all implementation.

## License

Intended to be open source. No license file has been added yet.
