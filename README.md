# Dekki

A local-first Pixiv artwork browser. Search an AND combination of tags to create
a persistent **Deck**, ranked by bookmark count and displayed as uncropped,
borderless artwork cards.

The fresh Electron + React + TypeScript + Motion implementation has a
utility-process backend, SQLite library, protected Pixiv login flow, resumable
date-window crawler, virtualized masonry, Keep/Custom order, progressive detail
and original-file downloads. It uses fresh storage and sign-in.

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

Open Settings from the top edge or Ctrl/Cmd+K, sign in to Pixiv, then use the add
card or `/` to search. `?` shows navigation shortcuts. The command palette also
provides the indexing/download queue. No separate backend service is required.

## Packages

`npm run package` builds the current OS's artifacts in `release/`.

| Target | Format | Current evidence |
|---|---|---|
| Linux x64 | AppImage, Debian package | Produced locally; desktop journeys unverified |
| Windows x64 | NSIS installer | Produced by native CI; installed runtime unverified |
| macOS arm64 and x64 | App and DMG | Produced by native CI; installed runtime/signing unverified |

Dependency baselines: Windows 10+, macOS 13+, modern supported Linux
distributions; Linux CI builds on Ubuntu 24.04. See
[desktop development](docs/development/desktop.md) for exact commands, native
dependencies, storage, signing and uninstall behavior.

This is an unsigned development build, not a verified all-platform release.
Live Pixiv sign-in/challenges, date-boundary enumeration, installation/reopen,
OS vault behavior and Intel UHD performance have not been observed. API-visible
coverage is not a snapshot guarantee; saturated single-date windows stay Partial.
Autocomplete counts are displayed only when the API supplies them.

The image budget defaults to 2 GiB; kept/downloaded images may exceed it.
Metadata remains offline; cached previews may be evicted. Finish an explicit
Deck download for protected original pages and thumbnails. Detail uses a bounded
display variant; Save original obtains the original bytes.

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
