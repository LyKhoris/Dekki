# Dekki UI/UX

Status: **in progress — vision grilling.** This is the dedicated visual/UX
decision record for the polish milestone. `DESIGN.md` remains the source for
product decisions; this file records how those decisions become a concrete
interface. `docs/development/ui-polish-plan.md` holds the delivery plan.

## Sources

- `DESIGN.md` — north star, locked product and visual decisions, hardware floor.
- `.scratch/dekki-build/spec.md` — user stories and implementation decisions.
- `docs/development/retro.md` — the 2026-10-19 whole-build review.
- `docs/development/ui-polish-plan.md` — ticket graph and evidence rules.
- The throwaway preview in `prototype/` — real QML, generated corpus, no
  credentials. Run it with:

  ```sh
  cmake -S prototype -B build-prototype -G Ninja -DCMAKE_BUILD_TYPE=Release
  cmake --build build-prototype
  ./build-prototype/dekki-prototype
  ```

  `V` cycles variants, `L` toggles scheme, `H` / `D` / `Z` switch surfaces.
  Screenshot mode: `--surface deck --variant 0 --scheme light --no-switcher
  --screenshot out.png`.

## Preview set (current state, 2026-10-19)

| Surface | Variants | Current direction |
|---|---|---|
| Home | **Minimal** | Art only: a vertically centred row of rounded Deck tiles. No persistent chrome. |
| Deck | Gallery · Immersive · Salon | **Gallery** shown; under critique. |
| Zoom | Framed print · Edge to edge | **Framed print** shown; under critique. |

### Home — settled and implemented in the real shell

The minimal Home is now in `qml/Main.qml`; the prototype was only the preview.
The Home surface is **art and nothing else**. This deliberately overrides the
earlier "library-first grid with a slim persistent search field" reading of
`DESIGN.md`.

- No wordmark, library label, Deck count, sort control, "New deck" control,
  status line, shortcut hints, theme toggle, connection status, or persistent
  window controls.
- No search field. Search becomes an invoked surface (`⌘K` / `/`), not a
  persistent element. The exact first-run / empty-library affordance is still
  open because it must not add Home chrome in the normal case.
- Decks sit in a single row, centred horizontally **and vertically**. The row is
  the only content.
- Deck tiles are rounded (16 px), softly shadowed, with a faint edge highlight
  and a 1–2 px hover lift.
- No work count, no completeness/status dot, no pinned marker, no metadata.
- The Deck name appears **centred on the cover only on hover**, over a soft
  dark veil. At rest, the tile is pure cover art.
- Window controls are a global top-edge hover overlay: they fade in when the
  pointer is near the top, and are absent otherwise. This applies to every
  surface, including Deck.
- **Dark only.** The owner overrode the earlier light-mode requirement on
  2026-10-19. There is no theme toggle and no light scheme in the product.
- The background is a low-saturation wash blended from the visible Deck cover
  palettes. It is deliberately stronger than the first pass, so the Home reads
  as the colour of the library, not a flat neutral.
- The last card in the row is a **skeleton add card**, not a Deck. It has a
  quiet shimmer, a faint plus at rest, and a "New deck" label on hover.
  Clicking it opens the **add-Deck overlay**.
- The add-Deck overlay is the only search entry point: a search field over a
  dimmed Home, with existing Decks, recents, and Pixiv tag suggestions from the
  real controller. `⌘K` remains the command palette; `/` and the add card open
  this overlay; `Esc` closes it.
- Rounded tile shadows use a separate blurred rounded rectangle behind the
  tile, not a `MultiEffect` shadow on the clipped tile. The latter produced a
  square shadow silhouette that made the corners read as square.

Rejected: the Shelf/Grid/Rows variants with a library header, tile metadata,
and persistent search. They were the first preview; the critique was "too much
UI all over the place". The empty space is now the point.

### Deck / Zoom — pending critique

The Deck still uses the floating-capsule chrome and the Zoom still uses the
framed card; neither has been cut back yet. The same minimal rule may apply.
Open: whether Deck chrome is visible at rest or only on top-edge hover /
scroll-up; whether the offline action leaves the header; how much metadata the
Zoom scrim carries.

### Shared

- The interface is dark-first and now dark-only: near-black base, muted
  hairlines, artwork-derived colour. Light mode is not shipped.
- Icons are a small local stroke set (window controls are three glyphs now;
  the rest is pending). No typographic glyph soup.
- Ambient stays low-saturation and throttled; on the minimal Home it is the only
  colour outside the covers.

## Decisions

### Open

- Alt text for Home? No labels are visible; accessibility names still required.
- Deck: density, card material, chrome visibility, offline action placement.
- Zoom: framed vs edge-to-edge, scrim metadata, page affordance.
- What the empty library shows when there is no art to centre.
- How search is invoked and how a first Deck is started without persistent
  chrome.
- Motion budget: what changes vs what is preserved.
- Icon set beyond window controls.

## Non-negotiables from DESIGN.md

- Art first: no always-on labels or boxes over artwork; overlays on hover/focus.
- True-neutral base, dark first; the owner has since made v1 dark-only.
- Ambient from cached art; slow, low-saturation, never per-frame processing.
- Borderless full-art cards, true aspect ratio, never cropped; tall works capped.
- Custom client-side chrome, single window, no sidebar; Home is navigation.
- Motion precise and dry; restrained card weight; no bounce, no 3D.
- No rarity, grades, or game mechanics; Keep is a filter aid.
- Intel UHD is the floor; motion/material degrade gracefully.
- One bundled neutral grotesque (Inter), tabular figures.

## Stack reassessment (2026-10-19)

Three cited reports live in `docs/research/`:

- `tauri-evaluation.md`
- `gpui-evaluation.md`
- `qt-baseline-2026.md`

**Decision: stay on Qt 6 + QML for v1.** Tauri fails true Linux vibrancy,
roughly quadruples the memory baseline, and needs a 4–6 month rewrite. GPUI
has no webview (the embedded Pixiv login is lost), no upstream general blur,
and is still pre-1.0 with unpublished platform crates. The real risks are
implementation and evidence: the O(n) masonry pack, delegate churn,
per-card `clip`, the oversized `Main.qml`, and the missing Intel UHD
certification. Fix those rather than rewrite.

Re-open the Tauri question only if embedded login is dropped or a web/mobile
target appears. Re-open GPUI only with a published stable API, upstream blur,
a webview story, and UHD/IME/AT-SPI evidence.
