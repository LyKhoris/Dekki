# Dekki

A local-first Pixiv artwork browser. Search an AND combination of tags to create
a persistent **Deck**, ranked by bookmark count and displayed as uncropped,
borderless artwork cards.

The fresh Electron + React + TypeScript + Motion implementation has a
utility-process backend, SQLite library, protected Pixiv login flow, resumable
date-window crawler, virtualized masonry, Keep/Custom order, progressive detail
and original-file saving. It uses fresh storage and sign-in.

[0.1.0-preview.2](docs/releases/0.1.0-preview.2.md) is the current unsigned early
preview. Native installation, recovery and performance verification remain open.

## Run from source

Requires Node 24+ and npm on a desktop OS.

```sh
npm ci
npm run dev
```

Production bundle and launch:

```sh
npm run build
npm start
```

Sign in to Pixiv from Home or Settings, then use the add card or `/` to search.
Settings reveals at Home’s lower left; Ctrl/Cmd+K opens the command palette and
`?` shows navigation shortcuts. Home’s bottom-center Activity entry provides
indexing progress, Pause/Resume and recovery. In a Deck, Back reveals at the
upper left, Sort/Filters at the lower left, and status at the lower right;
click status to open Activity. Controls also reveal on keyboard focus.
No separate backend service is required.

## Packages

`npm run package` builds the current OS's artifacts in `release/`.

- Linux x64: AppImage and Debian package; native Wayland is required.
- Windows x64: NSIS `.exe` installer.
- macOS arm64 and x64: architecture-specific DMGs containing the app.

All preview packages are unsigned; macOS packages are not notarized. Your OS may
warn or block installation or launch.

Dependency baselines: Windows 10+, macOS 13+, modern supported Linux
distributions; Linux CI builds on Ubuntu 24.04. See
[desktop development](docs/development/desktop.md) for exact commands, native
dependencies, storage, signing and uninstall behavior.

Historical native CI produced all four target packages. Separate Arch Linux
AppImage journeys observed sign-in, persisted Deck browsing, cached art and
session restoration; an isolated profile also exercised executable replacement
and removal/reinstallation. These observations concern earlier revisions, not
verification of every preview artifact. Debian installation/uninstall,
Windows/macOS installed runtime, OS-vault failure recovery, login challenges,
live date-boundary enumeration and Intel UHD performance remain unverified.
See [#31](https://github.com/LyKhoris/Dekki/issues/31) for dated evidence.

API-visible coverage is not a snapshot guarantee; saturated single-date windows
stay Partial. Suggestions combine mobile autocomplete names with public Pixiv
illustration-plus-manga overview totals, ordered by known totals descending.
Unknown totals are distinct from zero; restricted artwork may differ.

The image budget defaults to 2 GiB; cached art protected by Keep or existing
protection data may exceed it. Offline browsing means indexed metadata and
available cached images; ordinary cached images may be evicted. Whole-Deck
downloading is deferred and has no UI. Detail progressively loads the original
file after a thumbnail placeholder; Save original exports original bytes through
an OS save dialog. Updates use manual download/install replacements.

## Project

- [Design decisions](DESIGN.md)
- [UI/UX direction](docs/design/ui-ux.md)
- [Desktop release specification (GitHub #32)](https://github.com/LyKhoris/Dekki/issues/32)
- [Implementation and packaging](docs/development/desktop.md)
- [GitHub execution status](https://github.com/LyKhoris/Dekki/issues)

Previous implementation and comparison infrastructure are retired. Withdrawn
local comparisons are not evidence for this rebuild. The active implementation
does not import legacy data or credentials.

No project license has been selected yet. The bundled Inter font retains its
license in [fonts/OFL.txt](fonts/OFL.txt).
