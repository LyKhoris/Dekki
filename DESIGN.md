# Dekki — Design Decisions

> Working design log for **Dekki**, a native Linux app for browsing Pixiv tags as
> collectible card decks.
>
> **Current review (2026-10-20):** the runtime stack and motion direction are
> reopened. Existing code and previous stack decisions are evidence, not constraints.
> A full rewrite is an encouraged option if supported by existing FOSS apps and
> a representative Dekki workload. No replacement stack has been selected.
>
> Name origin: *Dekki* — katakana pronunciation of "Deck," as in a deck of cards.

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
- **Playful and energetic.** Rich, responsive animation is central to the app
  identity. Subtlety and a restrained "premium" aesthetic are no longer the goal.
  Existing anime and manga FOSS apps are the primary references to investigate.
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
- Deck header carries a **provisional → complete** state and the total count
  (`Complete · 87,213 works`).
- **Live provisional ranking is wanted** — cards re-sort in real time as new ones
  score. It's satisfying to watch. The rank list is labelled `Provisional` until
  complete so it never lies.
- Deck grid is **virtualized with infinite scroll** — no pagination ceremony.
- **Progress is committed to disk continuously.** Quitting/rebooting resumes
  from the last indexed page.
- **Freshness:** decks catch up when opened, and all decks quietly catch up on
  app launch. New arrivals get a visible **NEW** ribbon and a *"N new since your
  last visit"* line. **No nagging desktop notifications** — freshness belongs in the app,
  where it can be reviewed without interruption. Manual Refresh always available. A continuous background
  daemon is *not* v1.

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
- Presented as **deck-box tiles** — the physical deck-box metaphor — each showing
  cover card, name, set symbol, work count, and a completeness dot.
- **No user-created folders/categories in v1.** A flat, sortable, pinnable,
  searchable list is enough at personal scale.

### Deck management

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
- **Session expired** → non-destructive re-login prompt; indexed data is never
  lost.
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

- **Distinctive personality, not generic Material UI.** Seanime and Tatakai are
  user-selected positive UI references. See the
  [animation reference catalog](docs/research/animation-reference-catalog-2026.md),
  including the [GPUI/motion audit](docs/research/gpui-motion-app-audit-2026.md).
- **Playful, energetic, and art-first.** The previous restrained aesthetic is
  superseded. Specific visual and motion references are being selected in the
  current design interview.
- **The app is themed by the artworks themselves.** Colour is extracted from the
  art on screen and carried through blurred / translucent surfaces — *not* a
  predefined brand palette.
- **The only predefined themes are dark and light mode.**
- **Scope: everywhere, locally sourced.** Each screen's ambient derives from the
  art visible on *that* screen — Deck view → the artworks; Home → the visible
  Deck covers; the zoom → the single opened work (the boldest moment). Colour
  disappears only where there is no art at all.
- **Source:** reactive to the artworks **visible on screen**, blended slowly and
  subtly so it never flickers (performance design below).
- **Base:** a **true neutral** (no warm/cool tint). **Dark mode comes first** —
  dark is the default, with light following the system when chosen. Never flat —
  depth comes from subtle elevation, hairlines, and typography. Empty states are
  **designed**, not blank.
- **Typography:** one **bundled neutral grotesque** (Inter-class) with tabular
  figures. No display face.
- **Window chrome:** **custom client-side chrome** — the header is part of the
  themed surface, not a stock GNOME bar.
- **Home:** a **library-first** grid of **cover-art-first Deck tiles**
  (cover · name · quiet work-count + completeness dot), **floating in the
  centre** of an otherwise quiet surface, with a slim persistent search field;
  ⌘K for power. Minimal chrome beyond the Decks themselves.
- **Card physicality:** dimensional and responsive — springy hover lift,
  clear press feedback and expressive movement, with artwork staying legible. No paper texture, no thickness, no fanned
  stacks.
- **Motion:** frequent, responsive, interruptible animation, with spring-driven
  movement and tasteful overshoot allowed. Deal, lift, zoom, and transitions
  should feel playful and energetic. Exact motion patterns remain under review.
- **Sound:** subtle card sounds (deal / settle / lift), **opt-in, off by
  default**.
- Pending (Identity rounds): the neutral base palette, typography, materials,
  window chrome, home layout, the deal, and the theming compositing recipe.

> **Ambient theming — feasibility (answered):** viable *only* if we never
> process images at render time. Design: extract a small dominant palette **once
> per artwork** at index/thumbnail time (free — we already decode the
> thumbnail), cache it, then compute the ambient as a **throttled blend of the
> cached palettes of the visible cards** (on scroll-settle / ~250 ms), composited
> on a **low-resolution blurred layer**, crossfaded over ~1–3 s. Its CPU/GPU cost must be measured with the chosen implementation. Degrades
> on weak hardware by lowering
> the update rate, sampling fewer cards, shrinking the layer — or disabling
> ambient and falling back to accent-only. Guardrail: keep art and controls readable and avoid flicker. Colour cadence
> and saturation are under review alongside the new energetic motion direction.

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
- **Reduced motion and performance:** respect the OS reduced-motion preference
  and provide an explicit low-performance mode. Intel UHD remains the hardware
  floor. Reduced motion: deal instant, bloom a short crossfade, passes become
  dissolves. Performance mode reduces costly effects; its exact policy remains
  under review. Reduced motion and low performance are separate concerns.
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
  *real* login page — so **2FA, reCAPTCHA, and passkeys all work**.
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

### Stack — reopened, evidence gathering

- **No stack is selected by this review yet.** Qt 6 + QML remains the current
  implementation and the historical issue #1 choice. A rewrite is explicitly
  welcome; existing implementation cost does not settle the new choice.
- **GNOME-nativeness is not a requirement.** Distinctive, playful personality and
  responsive animation matter more than matching a stock widget appearance.
- **Hardware floor: Intel UHD integrated graphics.** Reduced motion follows the
  OS preference; a separate low-performance mode reduces expensive work. Normal
  animation mode must also be evaluated on the target hardware.
- **Compare complete UI paths:** React + Motion with an identified desktop host;
  Flutter with its actual Linux embedder; GPUI with an identified compatible
  distribution and motion layer; Qt Quick/QML, including the expressive
  Quickshell ecosystem. Compose, GTK and Slint remain documented alternatives.
- **Evidence:** the [animation reference catalog](docs/research/animation-reference-catalog-2026.md)
  and category audits record source implementations, delivery, licensing and
  uncertainty. Existing apps establish feasibility and useful patterns, not a
  performance ranking for Dekki.
- **Quickshell uses Qt Quick/QML.** Its animated shells are relevant motion
  references. Compositor window/workspace effects must be distinguished from
  animation inside shell widgets or Dekki's own window.
- **Springs do not decide the stack alone.** Both
  [Qt Quick](https://doc.qt.io/qt-6/qml-qtquick-springanimation.html) and
  [libadwaita](https://gnome.pages.gitlab.gnome.org/libadwaita/doc/main/class.SpringAnimation.html)
  provide spring mechanisms. The earlier claim that either lacked one was wrong.
  Interruptible card travel, size changes, image identity, clipping and virtualized
  reordering need to work together.
- **Own-artwork blur is different from compositor backdrop blur.** The specified
  artwork/gradient recipe does not by itself justify excluding other toolkits
  based on compositor integration.
- **Historical spike limits:** the reported approximately 5.6 ms callback cadence
  on a 5,000-image corpus did not measure Intel UHD directly. Vsync-locked callback
  intervals do not prove equal toolkit performance, GPU headroom or physical
  presentation; software rendering is not a guaranteed pessimistic hardware
  bound. Preserve the raw findings in `.scratch/dekki-build/spike-findings.md`,
  but do not carry their broad conclusions into this decision untested.
- **Comparison workload:** first-screen Deal, live ranked insertion/reordering,
  scrolling while images arrive, card-to-detail zoom and rapid reversal,
  lateral detail navigation, and ambient color changes. Record the exact runtime,
  renderer, compositor, driver and hardware. No prototype in this review has yet
  established a winner for that workload.
  The accepted [comparison contract](docs/prototypes/animation-comparison/CONTRACT.md)
  now has [five native launch targets](prototypes/animation-comparison/README.md).
  [Recorded evidence](docs/prototypes/animation-comparison/EVIDENCE.md) separates
  runnable feasibility from visual approval and hardware-floor certification.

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

- Which existing anime/manga FOSS apps best demonstrate the intended motion?
- Which UI toolkit and renderer best support that direction on Linux and Intel UHD?
- Which indexing, networking, and storage implementation should accompany it?
- What representative prototype and measurements will validate the selection?

The historical runtime choice below is reopened; its claims require a fresh
source audit before they can support a new decision.
