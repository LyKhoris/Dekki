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
| Deck | Minimal edge controls | **Accepted:** Back upper left, Sort/Filters lower left; art fills the window. |
| Zoom | Framed print · Edge to edge | **Framed print** shown; under critique. |

### Home — accepted design

The intended Home surface is **art and nothing else**. This deliberately overrides the
earlier "library-first grid with a slim persistent search field" reading of
`DESIGN.md`.

- No wordmark, library label, Deck count, sort control, "New deck" control,
  status line, shortcut hints, theme toggle, connection status, or persistent
  window controls.
- No search field. `/` and the add card invoke New Deck; `⌘K` opens the command
  palette. The empty library uses the existing add card and first-Deck prompt,
  without adding chrome to populated Home.
- Decks sit in a single row, centred horizontally **and vertically**. The row is
  the only content.
- Deck tiles are rounded (16 px), softly shadowed, with a faint edge highlight
  and a 1–2 px hover lift.
- No work count, no completeness/status dot, no pinned marker, no metadata.
- The Deck name appears **centred on the cover only on hover**, over a soft
  dark veil. At rest, the tile is pure cover art.
- Window controls live at the upper right and spring in near that edge or on
  keyboard focus; they are absent at rest. This applies to every surface,
  including Deck, and reduced motion removes the travel.
- **Dark only.** The owner overrode the earlier light-mode requirement on
  2026-10-19. There is no theme toggle and no light scheme in the product.
- The background is a low-saturation wash blended from the visible Deck cover
  palettes. It is deliberately stronger than the first pass, so the Home reads
  as the colour of the library, not a flat neutral.
- The last card is the existing **add card**, not a Deck: a quiet static frame,
  plus and New Deck label. Its resting appearance and responsive/empty geometry
  are retained by [New Deck spec #82](https://github.com/LyKhoris/Dekki/issues/82).
- Clicking it, pressing `/`, or choosing New Deck in the palette expands that
  tile into the creation editor described below. `⌘K` remains the palette.

### New Deck — accepted #82 refinement

- One mostly opaque dark portrait card, approximately 360 CSS pixels wide,
  centered and constrained proportionally to both viewport dimensions. Its
  aspect comes from the actual Home tile, including responsive and empty variants.
- The tile travels to center in roughly one third of a second, without bounce,
  overshoot or flip. Home stays stationary, dim and inert, with the source slot
  reserved; there is no duplicate visible tile or extra background blur. Source
  entry from Deck/detail or an offscreen shelf brings Home's add tile into view first.
- Focus and ordinary typing are immediate, independent of travel. Selected
  removable AND chips sit above “Search tags…”, suggestions occupy a bounded
  scrolling middle region, and the compact public total/Create Deck area appears
  at the bottom only after selection. The card never grows with its contents.
- No visible heading, expanded plus, recent/existing-Deck rows, group headings,
  tutorial copy, preview artwork or temporary cover. Keep canonical suggestions,
  translations, truthful counts and concise actionable errors. Stored history
  and command-palette Deck navigation remain intact.
- Button and keyboard activation share eligibility: confirmed tags, no unresolved
  input, no current submission/composition, and no known-zero total. Unavailable
  counts are not zero. Enter confirms input before it can create a Deck.
- Escape, outside click and Close reverse toward the source slot, including
  interruptions and rapid reopen. Release isolation and restore source focus on
  return completion; unsubmitted drafts reopen blank. Generic dialogs retain
  their separate focus and motion behavior.
- Submission outlives dismissal, but dismissal immediately revokes that
  presentation's right to navigate, even during return. Only success while still
  open enters the returned Deck directly, without a return-to-shelf interlude.
  Older outcomes cannot alter a newer editor; background failure is non-blocking.
- Live system and explicit reduced motion omit translation/scale and safely
  settle active travel. Low effects remains separate. This restrained transition
  is a scoped exception to the expressive motion used elsewhere.

Rejected: the Shelf/Grid/Rows variants with a library header, tile metadata,
and persistent search. They were the first preview; the critique was "too much
UI all over the place". The empty space is now the point.

### Deck — accepted minimal controls

Owner-directed refinement, 2026-10-21:

- At rest, show artwork. Remove the floating header capsule, Deck title/count,
  indexing text, NEW badges, and persistent filter choices from the grid.
- Back lives at the upper left. Sort and one Filters trigger live at the lower
  left, with small choice popovers opening upward. Window controls live at the
  upper right. Settings lives at the bottom left of Home with a toothed gear icon, or is
  reached via the palette.
- Reveal each group near its edge, on keyboard focus, or (for Deck browsing
  controls) scroll-up. Tuck controls away while browsing/scrolling down.
- Groups spring in from their nearest edge with a small stagger and overshoot;
  reverse from the current state on interruption. Hidden controls do not consume
  pointer input. Reduced motion removes translation/scale.
- Home remains art-only at rest. A bottom-center Activity entry reveals on
  proximity/focus and opens per-Deck counts, new arrivals, indexing state,
  Pause/Resume and Retry. Re-login is offered when needed.
- Whole-Deck downloads and manual Refresh have no interface or palette entry.
  Freshness and temporary-failure recovery are automatic, with no opt-in mode.
  Individual artwork saving remains. Existing protected cache data is preserved.
- Failed indexing still surfaces an actionable error in the current view;
  routine background progress stays in Activity.
- Deck status uses just **Collecting**, **Paused**, and **Finished**, consistently
  on Home covers, in Activity and the Deck chip. Collecting blinks green gently; Finished is solid
  green; Paused is neutral and static. Queued, search-waiting, retrying and
  attention-required jobs share Paused, with their reason and recovery controls
  retained in Activity. Only complete, current, idle coverage is Finished.
  Reduced motion removes blinking without removing the text labels.
- Hovering a Home status marker expands it leftward to reveal its status text;
  leaving collapses it to the dot. Both states use equal 14 px top/right cover
  insets; expansion grows left/down while keeping the original hover point
  inside the chip.
  Keyboard focus on the Deck tile also reveals the label. This overlay does not
  move the covers or change the marker's shared color/blink treatment, and
  reduced motion makes the expansion immediate.
- Home Activity, Deck status, Sort and Filters share one edge-control geometry:
  42 px high, pill corners, 12 px text, 13 px horizontal padding and a 9 px
  content gap, with the same art-derived glass material. A compact Home marker
  expands into that same full pill. Keep Home Activity bottom-center
  and Deck status bottom-right; consistency does not move their entry points.
- Small controls across the app use pills for text/actions and circles for
  icon-only buttons, including Settings, Search, Activity, management, the command
  palette and artwork/viewer controls. Larger panels, dialogs and popovers keep
  rounded-rectangle corners. Artwork cards, cover thumbnails and their full-image
  hit surfaces retain their existing image geometry rather than becoming pills.
- Chrome primitives share `styles/tokens.css`: control heights/type, a spacing
  scale, text colors, field surfaces, border width, blur, focus treatment and
  container radii. A menu's outer radius is derived from half its row height plus
  the menu inset and border, so its pill rows fit the outside curve. Panels use
  that same container radius and common padding/header rhythm; smaller inset
  panels use the derived inner radius. Menus keep focus rings inside their rows.
  Sort rows have one shared height; the Custom drag hint lives in the footer
  instead of making that option taller than the rest.

### Zoom — pending critique

The Zoom retains its framed card and minimal scrim; framed vs edge-to-edge,
page affordances and exact motion tuning remain open to live critique.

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
- Deck: density and card material; exact spring feel remains under live critique.
- Zoom: framed vs edge-to-edge, scrim metadata, page affordance.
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

The rebuild uses Gallery-like gutters and a framed, uncropped detail
surface. The minimal edge-control refinement above supersedes the earlier
floating capsule and offline-action placement. Home names also reveal on keyboard focus. The empty library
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
  sort/filter sets and Deck management. Activity is visible and pauseable.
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

## Tag suggestion counts

Suggestions must retrieve actual per-tag illustration/manga artwork totals and
show them beside each tag, ordered top-to-bottom from most artwork to least.
Known zero is distinct from an unavailable count; genuinely unknown totals sort
after known totals with deterministic ties. Mobile autocomplete supplies names;
bounded illustration and manga summaries obtain public totals using Pixiv's
normal broader tag matching (two media requests for each of at most six tags,
without pagination). The exact-tag overview source is superseded; see
[matching observations](../development/pixiv-search.md). Names appear first while totals load, then the
counted list sorts by descending total; repeat queries use cached counts. Restricted
artwork and local Deck filters may differ from these public per-tag totals. Clearing/closing search invalidates
queued lookups. Matching correction evidence is tracked by #75, with the earlier
count work on #25. Count retrieval must be bounded, debounced,
cached/canceled or stale-ignored and share the API pacing policy, without crawling
suggested tags or substituting local indexed membership for Pixiv totals.

Settings polish uses one grid for the account and preference rows. Buttons,
selects and cache inputs share a 36 px height, border and control column; the
small switch shares their right edge. Section headings are quieter than setting
labels. The account uses plain Pixiv/Connected text without a decorative icon or
repeated readiness copy. Initial dialog focus avoids an ornamental ring around
Close; Tab still reaches the close control and the rest of the focus trap.

## Home Deck management (#55)

The owner approved this follow-up independently of #32's deferred release scope.
A Home tile's right-click context menu contains Rename, Pin/Unpin, Choose cover
and Delete. ContextMenu or Shift+F10 invokes the same menu on a focused tile;
there are no added persistent or hover-revealed management controls. Names still
reveal only on hover/focus. Dialogs and the paged artwork chooser stay on Home,
then return focus to the tile (or a neighbor/add tile after deletion).

Pinned Decks precede others, retaining last-visited order and ID ties within each
group. Cover overrides choose a member Work, with an automatic top-ranked option.
The Deck's R-18 filter still governs eligibility; a hidden override falls back
to the top-ranked eligible work without losing the saved choice.

Delete confirms removal of that Deck's index, jobs, order and visit history.
“Also remove cached art” starts unchecked. Purging removes only exclusive,
unprotected cache files; shared art, global Keeps, historical download protections
and legacy storage survive. Without purging, cached files remain under normal LRU.

## Owner refinement: original detail and Deck status

Opening artwork loads its original file through the known-artwork image stream,
with the thumbnail retained only as the progressive loading placeholder. Do not
use Pixiv's resized large preview as the final Detail image. Original files keep
the existing cache budget and bounded image-transfer queue.

Deck status lives at the bottom right as an edge control. Reveal on proximity,
keyboard focus and the browsing-controls scroll-up reveal; hide away from the
edge and during Detail. Clicking still opens Activity. Finished remains reachable
through the same control; routine status does not persist over the art. This
supersedes the previous top-center status placement.
