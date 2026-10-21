# Dekki UI/UX

Status: accepted ideas and open choices for the full cross-platform rebuild.
Product decisions live in `DESIGN.md`; release scope and delivery are defined by
[GitHub spec #32](https://github.com/LyKhoris/Dekki/issues/32).

## Sources and precedence

`DESIGN.md` holds product intent; the GitHub release spec holds delivery scope.
This file retains accepted interface ideas, not implementation or test evidence.
Old preview commands and Qt-specific techniques have been retired.

## Visual directions retained from the earlier design discussion

| Surface | Variants | Current direction |
|---|---|---|
| Home | **Minimal** | Art only: a vertically centred row of rounded Deck tiles. No persistent chrome. |
| Deck | Gallery · Immersive · Salon | **Gallery** shown; under critique. |
| Zoom | Framed print · Edge to edge | **Framed print** shown; under critique. |

### Home — accepted design

The intended Home surface is **art and nothing else**. This deliberately overrides the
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
- Motion is expressive and energetic; springs and overshoot are allowed.
  Transitions remain interruptible and preserve artwork identity. No 3D.
- No rarity, grades, or game mechanics; Keep is a filter aid.
- Intel UHD is the floor; motion/material degrade gracefully.
- One bundled neutral grotesque (Inter), tabular figures.

## Motion and inspiration

- Deal the first visible screen into place; avoid animating every offscreen item.
- Preserve artwork identity/aspect ratio through zoom, reverse and rapid reopen.
- Use a lateral pass for neighboring works, with progressive image replacement
  and a palette transition tied to the displayed artwork.
- Animate live ranking/reordering without losing focus or the user's place.
- Respect OS reduced motion independently of a low-effects/performance mode.
- Owner-selected references: [Seanime](https://github.com/5rahim/seanime) and
  [Tatakai](https://github.com/Snozxyx/Tatakai). Expressive shell references include
  [Quickshell](https://quickshell.org/) and [Caelestia](https://github.com/caelestia-dots/shell);
  these are aesthetic references, not backend or framework requirements.

## Optional design ideas

Clear loading/empty/error states, legible overlays over arbitrary artwork,
consistent spacing/type/color roles and a small coherent icon set are useful
starting points. Exact token values and material treatments remain design work.
Focus trapping/restoration and keyboard access must accompany overlays.

The selected Electron/React/Motion direction is documented in the rebuild plan.
External testimony informs that choice; no old local test result is evidence.

## Implementation choices and retained optional ideas

The initial rebuild uses Gallery-like gutters and a framed, uncropped detail
surface. The release spec’s overlay-on-hover/scroll-up rule resolves the older chrome
visibility question. Home names also reveal on keyboard focus. The empty library
uses the add card and first-Deck prompt; normal Home retains no metadata rail.

Useful ideas rescued from the retired polish/reference documents:

- Accepted: legible scrims over arbitrary art; shared motion vocabulary; content
  readiness independent of choreography; stable identity through interruption;
  bounded decode work; idle decoration kept small; focus trapping/restoration.
- Accepted: static placeholders are appropriate when effects are reduced; image
  failures should offer retry. Sorting remains functional, never a status-only chip.
- Optional polish: centralize the current type/spacing/material roles further,
  use a small licensed icon family if the custom stroke set grows, and refine
  empty/loading distinctions without adding normal Home chrome.
- Deferred by release scope: avatars/same-artist rail, queue reordering, expanded
  sort/filter sets and Deck management. The queue is visible and pauseable.
- Superseded: light theme, Qt material implementation recipes, dry/no-overshoot
  timing limits, library headers and alternative Home layouts.
- Retired: generated comparison corpus, parity/stress replay, toolkit tournament,
  screenshot/performance matrices and numerical comparison gates.

The source-only stack research remains under docs/research. Visual references
include [Seanime](https://github.com/5rahim/seanime),
[Tatakai](https://github.com/Snozxyx/Tatakai),
[Caelestia](https://github.com/caelestia-dots/shell) and
[Quickshell](https://quickshell.org/); these supply inspiration, not runtime
evidence for Dekki.

## Settings refinement

Settings retain the neutral floating panel and bundled Inter. Section names use
sentence case, and each setting keeps its description beneath its label. Selects
and numeric inputs share one right-aligned control column; the cache unit sits
inside its input group. Reduced motion uses a keyboard-accessible switch.

The account row has one primary sign-in action while disconnected; Sign out
appears only after connection. Both Home and Settings open the Pixiv flow
directly. Browser/code fallback stays behind the troubleshooting affordance.
Remote login failures return to a plain-language retry dialog.

Layout reference:
[Linear preferences](https://linear.app/docs/account-preferences), consulted for
paired label/description rows and control alignment, without adopting its theme
controls or sidebar.
