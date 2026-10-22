# Dekki — Design Decisions

> **Current direction, 2026-10-22:** Full UI/backend rebuild for Linux, Windows
> and macOS, with fresh storage and sign-in. Linux requires native Wayland. Electron + React + TypeScript +
> Motion/Vite is the UI direction. Expressive, energetic motion with committed
> choreography and springs/overshoot supersedes the former restrained/no-overshoot
> brief. The interface is dark-only, impartial and art-derived: chrome is smoked
> glass painted by the visible artworks, with no fixed accent. Deck status is a
> single top-centre chip with four words. The dark-only Home and the art-derived
> glass rules are recorded in `docs/design/ui-ux.md`.
> See [the desktop release specification](https://github.com/LyKhoris/Dekki/issues/32)
> for first-release scope and defaults; broader ideas below do not automatically
> become rebuild requirements.
> The fresh implementation is under src/; prior testing evidence
> has been removed and its results are withdrawn. Runtime release verification remains open.

---

## North Star

Dekki lets you log into Pixiv, search a tag, and walk away. It patiently indexes
**every single artwork** matching that tag, scores each one, and sorts them by
bookmark count live as they stream in. The result is saved as a **Deck** — a
complete, always-current index of that tag that you open and browse like a
collection of cards.

The **function** is a serious, fast tag-research tool. The **identity, motion,
and metaphor** are unapologetically anime card-collecting.

**Dekki is first and foremost good at sorting art by search constraints.** The
card-collecting layer is a **design direction** — how it looks and moves — never
a game layer bolted onto the tool. Anything that reads as "game mechanic" loses
to anything that reads as "better sorting."

---

## Standing Constraints

- **Local-first.** System usage, storage, and everything except the Pixiv
  requests themselves stay on the machine. No server, ever.
- **Light by default — design for a hardware floor.** Dekki must stay smooth on
  low-end / "potato" machines. Performance is a first-class constraint, not an
  afterthought. Baseline footprint (memory, disk, background work) should be
  modest enough for an old laptop.

---

## Locked Decisions

### Product identity

- **Hybrid:** curation tool function + card-collecting identity. Not a game, not
  a gallery. The deck *is* the product.
- **Premium** means *feel* — Raycast/Arc-grade motion, glass, and polish. Not a
  paywall.
- **Open source.** No server-side component ever. Scraping uses the user's own
  credentials.
- **Scale:** personal — the author, their friends, possibly public later.
  Optimize for that, not for multi-tenant SaaS.

### The Deck

- A **Deck is a living, complete, always-current index of a tag (or tag
  combination)** — not a frozen snapshot, not a manual folder.
- **Completeness is non-negotiable:** every matching artwork gets indexed, with
  no cap.
- Decks are **named** (auto-named after the tag, renameable) and carry an
  auto-chosen **cover card** (top-ranked).
- Searching a tag that already has a Deck **reopens and refreshes it** — it does
  not create a duplicate.
- Every search **immediately becomes a Deck** and starts indexing. There is no
  separate "peek/save" step.
- Each Deck has its own **set symbol** — every Deck is a card *set*.

### Search & filters

- **v1 is strictly tag-based** — no artist filter, no series filter, ever in v1.
- **Tags define Decks; they are never filters.** Narrowing by a tag always means
  a *new Deck*.
- **A Deck is defined by a tag combination (AND).** `初音ミク` and
  `初音ミク + 東方` are two different Decks, each with its own name, cover, and
  set symbol. **No limit on the number of tags** — a Deck is whatever AND-chain
  you searched.
- **A Deck's tag combination is fixed at creation.** To change tags, make a new
  Deck; deleting the old one is cheap because a mistyped tag is caught in
  seconds.
- **Tag entry:** live **autocomplete** against Pixiv, showing **each tag's
  artwork count** and **sorted by most works first**, combined with **recent
  searches** and **existing Decks**. Offline fallback: recents + existing Decks.
- **Zero-result tags are reported plainly** — no empty Deck is saved.
- **Novels are out of scope.** Image-centric only: illustrations and manga.
- Filters: **Date range · R-18 · AI-generated · Type · Min bookmarks ·
  Orientation · Multi-page.**
- **SFW by default.** R-18 content is opt-in; inclusion or exclusion is a filter
  *inside a Deck*, not a global app-wide mode.
- Sorts: **Popular (default) · Newest · Oldest · Views · Random · Trending ·
  Hidden Gems · Custom (manual order)**, with **secondary sort** support.
- **"Popular of all time" (bookmarks desc) is the default view.**
- **Each Deck remembers its last sort and filters.**
- Filter surface: a slim **sticky chip row** plus a **⌘K palette** reaching
  everything.
- Pixiv's rate limit is **per account**; bulk paging is the risk. The
  "search and walk away" workflow exists precisely to absorb that pacing.

### Indexing & freshness

- **Starting a search shows cards within ~1 second** — never a bare spinner.
- **Two-phase:** fast first pass yields a usable ranked view in seconds; a
  visible background sweep then walks the entire set to completion.
- A single top-centre **status chip** carries the four-word state; there is no
  Deck header. The work count lives in the grid and Activity, not in chrome.
- **Live provisional ranking is wanted** — cards re-sort in real time as new ones
  score. It's satisfying to watch. The rank list is labelled `Provisional` until
  complete so it never lies.
- Deck grid is **virtualized with infinite scroll** — no pagination ceremony.
- **Progress is committed to disk continuously.** Quitting/rebooting resumes
  from the last indexed page.
- **Freshness:** decks catch up when opened, and all decks quietly catch up on
  app launch. New arrivals get a subtle **NEW** marker; the *"N new since your
  last visit"* count is announced briefly in the status-chip slot on deck open,
  then yields to the status chip. **No nagging desktop notifications** — it
  would break the calm/premium feel. Manual Refresh always available. A
  continuous background daemon is *not* v1.

### Cards — grid face

- **Borderless / full-art format.** The artwork fills the **entire** card — no
  reserved frame section, no TCG-style art window.
- **Art-first, TCG feel second.** Cards take the artwork's **true aspect ratio**;
  never cropped.
- **No numeric ranking is displayed anywhere.** The Deck is *sorted* by bookmark
  count, but a rank number is never shown — there is no use for it.
- **Multi-page works** show their **first page plus a page-count badge**.
- **Ultra-tall works:** on-screen card height is capped and the whole work is
  rendered *smaller* — aspect preserved, never cropped — with a small "tall"
  marker.
- **Grid = masonry**, natural aspect. Not normalized rows.

- **At rest: pure art.** Nothing overlays the artwork.
- **On hover:** the bookmark count and a small **action row** fade in
  (Open on Pixiv · Keep · Download · Copy link).

### Card detail — zoom, not a back

- **No card back. No flip. A card has a single face.**
- Clicking a card **lifts it to the centre of the screen and zooms it to almost
  fill the view**, keeping its shape and its art.
- **Overlay text is deliberately minimal: title · artist name + avatar · tags.**
  Always visible (a bottom scrim) once expanded. No date, resolution, views,
  bookmark count, page count, or personal log.
- **Navigation inside the zoom:**
  - **← / → (h / l)** move between **different works**, walking the Deck in its
    current sort order — a full-screen browsing session, no return to the grid.
  - **↑ / ↓ (k / j)** move between **pages of the current work**.
  - **Vim binds (hjkl) supported.**
- **Same-artist rail** — a slim horizontal strip along the bottom of the zoom.
- **Actions** (Open on Pixiv · Keep · Download · Copy link) live in the
  **hover-reveal row** on the card and in the **right-click context menu**, and
  are reachable from the ⌘K palette.
- **Resolution tiers:** grid = low-res uncropped **thumbnail**; zoom = **full
  resolution**, loaded progressively (thumbnail first, then swap) so the
  transition never waits on the network; download = the **original** file.

> ⚠️ **Removed:** the card-back concept and the **3D flip animation** — with no
> back, **no 3D animation is needed anywhere**. The identity round's equivalent
> motion is **zoom-to-centre**, plus **card-like motion when moving between
> cards**.

### Input & keyboard

- **Keyboard-complete, app-wide.** hjkl + arrows everywhere, plus a real keymap
  (`g` / `G` to jump to ends, `/` to search, `Esc` to close, `Enter` to open,
  ⌘K palette). Every action reachable without a mouse.
- **`?` cheat-sheet overlay** so the binds are discoverable.
- Pointer model: **hover-reveal** is the primary affordance; **right-click** is
  the exhaustive menu.

### Rarity & grading — REMOVED

- **No rarity system. No grades. No tiers. No game mechanics.**
- Designed twice and **explicitly rejected both times** as a distraction:
  1. A multi-axis "anti-junk" rarity rubric (reach gate · confidence-weighted
     resonance · craft · longevity · era marker).
  2. A later "living grade" model (score · tier · peak · history, with
     hysteresis).
- Rationale: the TCG/collecting angle is a **design direction**, not a feature.
  Rarity added machinery without making Dekki better at its actual job —
  sorting art by search constraints.
- **Knock-on removals:** the rarity gem on the card face, the grading plate on
  the card back, any tier filter or "sort by rarity," grade-change markers, and
  the "chase-card / full-art exception" idea.
- The **set symbol** per Deck survives, but purely as deck identity — it encodes
  nothing.
- **Keep survives** as a *sorting/filtering* aid: a star action on each card
  plus a **"Show kept"** filter. No separate Binder view in v1.

> The underlying math (confidence-weighted bookmark ÷ view ratio) is **not
> wasted** — see the proposed **Hidden Gems** sort.

### Home

- Home is the **Deck library**.
- Presented as minimal cover-art tiles; names reveal on hover/focus and no
  metadata is shown at rest. The newer UI/UX brief supersedes the older
  deck-box metadata treatment.
- Tiles scale modestly with the window and stay in one centred row.
- A 6 px status dot appears on a tile only when that Deck is not Finished.
  Complete Decks stay pure cover art.
- There is no bottom-centre Activity pill. Activity opens from the Deck status
  chip or the command palette.
- **No user-created folders/categories in v1.** A flat, sortable, pinnable,
  searchable list is enough at personal scale.

### Deck management

> Implementation of this management UI is deferred to #55. Manual order already
> exists in the Deck grid; the rest is not part of the current polish pass.

- **Rename · delete · pin · override the cover card · manual order** — all yes.
- **Duplicate — no.** It would only re-index the same tag.
- **Manual order** is a **`Custom` sort mode**, stored per Deck. Dragging a card
  switches the Deck into `Custom` and drops it where you dropped it; new
  arrivals append at the end with a NEW marker; the zoom's ←/→ follows `Custom`
  while it's active.
- On delete: offer to purge cached art. **Keep marks survive independently** of
  their Deck.

### Offline & failure states

- **Local-first, concretely:** the indexed Deck — metadata, sort order, and
  **thumbnails** — is browsable **fully offline**. Full-res art is available
  offline once cached (viewed or downloaded). Indexing, refreshing, and Pixiv
  actions need network.
- **Cache is size-capped with LRU eviction**; an explicit **"download this
  Deck"** option exists for a complete local copy.
- **Downloaded Decks are pinned.** Their art is protected from LRU eviction
  exactly like `Keep`ed art, and the offline mark survives restarts. If Kept and
  downloaded art together exceed the cache cap, the cap is exceeded on purpose
  rather than purging an explicit download — the same trade-off as Kept art.
- **Rate-limited** → pause, back off, resume automatically.
- **Network lost mid-index** → pause, hold progress, resume.
- **Session expired** → a re-login dialog over the current surface, once per
  failure episode, with **Sign in** and **Browse offline**. If dismissed, a
  persistent bottom banner keeps **Sign in** until resolved. Indexed data is
  never lost. Routine indexing errors stay in the status chip, banner and
  Activity; they do not open a dialog.
- **Zero-result tag** → reported plainly, no empty Deck saved.
- **Guiding rule: a Deck's indexed data is sacred — failures pause work, they
  never destroy it.** (No up-front "this will take days" warning.)

### First run & settings

- **First run:** the login window, then an empty state that says plainly
  *"search a tag to build your first Deck."*
- **Settings (minimal):** cache size cap · performance override · re-login /
  log out · the `?` keybind cheat-sheet · default sort. **No theme options here**
  (identity round) and **no per-Deck settings**.

### Visual identity — IN PROGRESS

- **Impartial, minimal, art-derived.** No on-the-nose decoration, no
  skeuomorphism, no literal card-table felt, no mascots, no fixed brand accent.
  The interface itself contributes no colour identity; personality comes from
  motion and the artwork.
- **The app is themed by the artworks themselves.** A small palette is extracted
  once per artwork at index time and carried through smoked-glass surfaces —
  *not* a predefined brand palette. The Deck is anchored to its cover palette
  and modulated by the visible cards; Home blends the visible covers; the zoom
  follows the single work.
- **Glass is the chrome, not the canvas.** Status chips, edge controls,
  popovers, Activity/Settings panels, banners, the add tile and the sign-in
  card are smoked glass. The Deck grid and Home tiles remain pure art.
- **Smoked, not clear.** Glass keeps a dark tint floor so text stays legible over
  arbitrary art; artwork colour is mixed in at roughly 15–30%. A thin edge light
  and a faint grain sell the material. No white glassmorphism borders.
- **Blur budget.** `backdrop-filter` only on small surfaces and modal panels;
  paused while scrolling, disabled in low-effects mode. No full-screen live blur
  over the masonry. The large ambient stays a cached palette gradient.
- **Dark-only.** The accepted UI/UX brief supersedes the old light-theme idea.
- **Scope: everywhere, locally sourced.** Each screen's ambient derives from the
  art visible on *that* screen — Deck view → the artworks; Home → the visible
  Deck covers; the zoom → the single opened work (the boldest moment). Colour
  disappears only where there is no art at all.
- **Source:** reactive to the artworks **visible on screen**, blended slowly and
  subtly so it never flickers (performance design below).
- **Base:** a **true neutral** (no warm/cool tint). **Dark-only** —
  the system light preference does not add a second scheme. Never flat —
  depth comes from subtle elevation, hairlines, and typography. Empty states are
  **designed**, not blank.
- **Typography:** one **bundled neutral grotesque** (Inter-class) with tabular
  figures. No display face.
- **Window chrome:** **custom client-side chrome** — controls are smoked glass
  over the art, not a stock GNOME bar.
- **Home:** minimal, dark-only, centred cover tiles with an add-card entry;
  hover/focus reveals names and controls. A status dot appears only on Decks that
  are not Finished. No persistent search, metadata rail, or Activity pill. See
  `docs/design/ui-ux.md` for accepted detail.
- **Card physicality:** softly dimensional and restrained — soft shadow, subtle
  hover lift, faint edge highlight. No paper texture, no thickness, no fanned
  stacks.
- **Motion:** expressive and energetic, with springs/overshoot allowed. Deal,
  lift, zoom and lateral transitions preserve identity. Committed choreography
  plays its full arc; direct manipulation remains interruptible. No 3D, no
  cartoon squash on artwork.
- **Sound:** subtle card sounds (deal / settle / lift), **opt-in, off by
  default**.
- Settled in the 2026-10-22 UI/UX pass: the neutral base, Inter, smoked glass,
  custom chrome, Home scale, the deal, and the theming compositing recipe.
  Remaining: exact token values, icon set, and performance verification on
  Intel UHD.

> **Ambient theming — feasibility (answered):** viable *only* if we never
> process images at render time. Design: extract a small **three-swatch palette**
> **once per artwork** at index/thumbnail time (free — we already decode the
> thumbnail), cache it, then compute the ambient and glass tint as a
> **throttled blend of the cached palettes of the visible cards** (on
> scroll-settle / ~250 ms), crossfaded over ~1.5 s. Large surfaces use the
> cached palette gradient; small glass surfaces may additionally blur the art
> directly behind them. Actual cost remains an implementation concern. Degrades
> on weak hardware by lowering the update rate, sampling fewer cards, shrinking
> the layer, pausing blur while scrolling — or falling back to a static cover
> tint. Guardrail: **visible but clamped, never per-frame, never a disco**.

### Motion & the deal

- **The Deal (opening a Deck):** the cover tile lifts, the Deck view assembles,
  and the **first screenful deals into position**, staggered, ~600–900 ms. Cards
  below the fold are simply present. The ambient crossfades in underneath.
  - Plays on **every open, short**; a **richer moment when a Deck has just
    completed indexing.**
  - **Always interruptible** — any scroll / click / key snaps to the final state.
  - **Live indexing arrivals reuse the same motion, quieter:** deal into sorted
    position with a brief highlight.
- **The zoom:** the card leaves its slot, travels to centre, scales up, and the
  **ambient blooms to that single artwork's palette**; the scrim then fades in.
  Exit is the **exact reverse** back to its original slot. `Esc` / click-outside
  / back-gesture.
- **Card-to-card (←/→):** a **lateral pass** with a subtle depth offset — the
  outgoing card slides out and dims, the incoming slides in. The zoom frame
  stays fixed; cards move *through* it. Ambient follows each card.
- **Compositing recipe:** *one artwork on screen → blur the actual artwork; many
  artworks → a palette-derived gradient.* Zoom = blurred single work; grid and
  home = clean palette gradient blended from the visible cards. Always low
  opacity + a vignette over the true-neutral base.
- **Degradation:** automatic — respect OS reduced-motion and detect weak
  hardware; a settings override exists. Reduced motion: deal instant, bloom a
  short crossfade, passes become dissolves.
- **Principle: the artwork always arrives; only the flourish is negotiable.**
- **No 3D anywhere.**

### Shell

- **No sidebar.** Home *is* the navigation. Return home via a back control /
  `Esc` / `H`; jump anywhere via ⌘K. *(A sidebar is generic.)*
- **Deck view is full-bleed:** artwork fills the entire window. The header,
  sort/filter chips, and every other control are **overlay/auto-hide** — no
  reserved chrome area, ever. Showing the art takes priority over showing the
  interface.
- **Deck view chrome:** a slim sticky header (Deck name · tag combo · work count
  · completeness/progress) with a **sort + filter chip row** beneath. Both
  **float above the artwork grid and consume none of its space** — auto-hiding on
  scroll-down, revealing on scroll-up / hover.
- **Single window, one Deck at a time.** Multi-window is a later addition.
- **Custom client-side chrome** (see Visual identity).

### Authentication (UX shape only)

- **Embedded Pixiv login** inside a Dekki-styled native window rendering Pixiv's
  *real* login page. 2FA, captcha and passkey compatibility require actual
  verification; embedding Chromium is not proof they all work.
- Dekki silently watches navigation, catches the OAuth callback URL the instant
  it fires, and takes over. It never sees the password.
- **Fallback:** system browser login + paste the code (the `gallery-dl` pattern),
  hidden behind a "trouble logging in?" affordance.
- Research findings: Pixiv's `redirect_uri` is **fixed to Pixiv's own domain**,
  so the usual localhost-callback listener is impossible; **password login has
  been removed** from the app API; the captured `code` is valid for only **~30
  seconds**; access tokens last **1 hour**, refresh tokens months; rate limits
  are **per account** and *not* reset by refreshing.

---

## Backend — IN PROGRESS

### Pixiv data strategy (verified)

- **Tag search = `GET app-api.pixiv.net/v1/search/illust`.** Every work returns as
  a full object **including `total_bookmarks`** — bookmark counts arrive with the
  listing, so there are **zero per-work detail calls**. This is the single most
  important technical fact about Dekki.
- **Hard cap:** `offset` ≤ **5000** (~167 pages × 30 works) per query. Exceeding
  it is an *error*, not an empty cursor.
- **`start_date` / `end_date` are supported** → any tag can be split into
  **date buckets**, each walked independently and then unioned. This is how
  "every artwork" is achieved.
- **~10,000 works come free** via a `date_desc` sweep plus a `date_asc` sweep
  before real partitioning is needed.
- **No bulk ID→bookmark endpoint exists.** Counts must come from the same list
  call that produced the IDs. Per-work enrichment (`/ajax/illust/{id}`) is what
  gets accounts banned — **PixivUtil2 users were IP-banned after ~120–180
  works** — so it is **never** used.
- **Plan: a date-bucket DAG** — partition the tag's full date range into windows,
  walk each, **union + de-dupe by `illust_id`**, and **detect gaps** rather than
  trusting the cursor (gallery-dl is known to skip works at window edges).
- `sort=popular_desc` is premium-gated and **incomplete** → sort client-side from
  the full enumerated set.
- **Pacing:** ~1 req/s with jitter, **single connection, no parallelism**; 429s
  are per-IP; back off for minutes. Resumable at every step.
- **R-18:** governed by the account's own viewing setting plus the `filter` param.

### Stack

- **Delivery decided, 2026-10-21: packaged desktop app for a nontechnical audience.**
  One installation and app launcher include the UI and backend; starting or
  configuring a separate service is not a user task. A standalone browser UI/PWA
  is not part of the current target. Linux, Windows and macOS are all first-release targets.
- **Recommended UI stack: Electron + React + TypeScript + Motion, built with Vite.**
  This is the external-research recommendation, not a completed migration or a
  separate explicit owner selection of every implementation component. Keep
  desktop integration and durable work behind the UI boundary. Sources are in
  `docs/research/firsthand-animation-synthesis-2026.md`.
- **Current implementation: Electron/React/Motion with a TypeScript backend.**
  The utility process owns SQLite, indexing and image work. The full rebuild
  uses fresh data and credentials with no compatibility/import requirement.
  No Qt sidecar or production loopback service exists. Build/package availability
  and runtime verification are recorded separately on GitHub.
- **Local comparison retired, 2026-10-21.** The owner withdrew all local stack
  tests, frame timings and resource figures as unreliable decision evidence.
  Executable prototypes, benchmarks, rendering probes and generated assets were
  deleted. Previous testing Markdown was deleted; useful reference ideas were
  retained in the active UI/UX brief and the old in-tree references were removed.
- **Hardware floor: Intel UHD integrated graphics.** Keep image residency bounded
  and ambient effects inexpensive. External reports must identify hardware and
  distinguish user impressions from measurements; a testimony-based decision
  does not constitute certification of Dekki on that hardware.
- **Qt has a SpringAnimation primitive.** Earlier local notes claiming otherwise
  were incorrect. Variable-aspect masonry and stable identity during interrupted
  artwork zoom still require application design.
  [Qt SpringAnimation](https://doc.qt.io/qt-6/qml-qtquick-springanimation.html).
- **No new local stack benchmark campaign is planned.** Implementation choice is
  assessed from the external evidence and the owner's visual/tooling priorities.

### Schema & crawler

- **Shared work store.** Each artwork exists **once**, keyed by `illust_id`.
  Decks link to works through a **join table** carrying per-Deck state
  (`first_seen`, `Custom` position). One thumbnail, one palette, one bookmark
  count, one `Keep` — shared across every Deck the work appears in.
- **What "Complete" means:** walk date windows backwards until a window returns
  **zero works** (the tag's true earliest), verify **no gaps** between window
  boundaries, de-dupe by `illust_id`, *then* flip to `Complete`.
  - **Degrades honestly:** if gap detection later finds a hole, the Deck reverts
    to `Indexing` — it never claims completeness it can't prove.
  - **A floor, not a ceiling:** adding new works via refresh does not un-complete
    a Deck.
- **Crawling is sequential.** One Deck at a time, single connection, ~1 req/s,
  through a **visible, pauseable, reorderable queue**. Parallelism wouldn't go
  faster (the limit is per account/IP) and invites bans. Interleaving was
  rejected: no Deck would finish soon, and "come back to a finished Deck" is the
  point.
- **Refresh = a shallow catch-up.** Query with `start_date` = the newest work we
  hold, page forward until known IDs appear, insert. Seconds, not minutes.
  **"N new"** = works whose per-Deck `first_seen` is later than
  `last_viewed_at`.
- **Delete semantics:** deleting a Deck removes its links and purges works (and
  their images) **only if no other Deck references them**. **A `Keep`ed work is
  never purged.**
- **Two different stores on disk:**
  1. **The SQLite index** — work metadata, tags, palettes, crawl state, view
     state. Small, precious, **never LRU-evicted**; only purged with a Deck.
  2. **The on-disk image cache** — the **thumbnails** actually rendered in the
     grid, **artist avatars**, and any **full-res art** fetched for a zoom or a
     download. This is the **~2 GB LRU-governed** store.

---

## Deferred by Design

| Area | Status |
|---|---|
| **Binder / cross-deck collection view** | Parked — only a "Show kept" filter ships in v1. |
| **Multi-window** | Later addition (v1 is single-window). |

---

## Carried-Forward Notes

- **Completeness is achievable** on the low-risk app API via date-bucket
  partitioning, with bookmark counts riding along — but it must be built with
  **gap detection and de-duplication**, because existing tools are demonstrably
  unreliable at it.
- **Never** use per-work web enrichment — it is what bans accounts.
- **Thumbnail strategy (local-first):** the grid renders **uncropped thumbnails
  at low resolution**; full resolution only for the zoom and downloads.
- **No 3D animations anywhere.**
- **Novels excluded.**
- **No server, ever** — local-first.

---

## Open Questions

Desktop delivery is decided. Electron/React/TypeScript/Motion is the recommended
UI direction. Full rebuild and first-release Linux/Windows/macOS support are
decided. Backend dependencies, supported OS/CPU versions and installer/update
policy remain to be selected. No implementation migration has begun; local stack benchmarking
is retired.
