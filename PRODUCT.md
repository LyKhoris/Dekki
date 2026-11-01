# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The author and a small circle of friends who collect Pixiv artwork by tag. Dekki
is a **personal app**: it is not being grown, marketed or broadened beyond people
the author knows, although its repository is public on GitHub. The packaged
desktop install exists so those users never touch a terminal, configure a
service, or run a crawler by hand. No onboarding, support burden or multi-tenant
behaviour is designed for strangers.

They work at personal scale: a handful of Decks, each one a standing interest
they return to, on ordinary desktop hardware that includes old laptops with
Intel UHD integrated graphics.

## Product Purpose

Dekki turns an AND-combination of Pixiv tags into a **Deck**: a living, complete,
always-current index of every matching illustration or manga work, ranked by
bookmark count and browsed as uncropped full-art cards.

It exists because tag research on Pixiv is bounded by pagination limits, rate
limits and manual scrolling, so "show me the best work for this tag" is
practically unanswerable. Dekki answers it once, patiently, and keeps the answer
current: search a tag, walk away while it indexes, come back to a complete Deck.

Success for the first release means **complete, resumable Decks**: a Deck reaches
provable completeness, survives rate limits, network loss and quits without
losing indexed work, and stays fully browsable offline. Adoption and distribution
metrics are not success criteria.

## Positioning

Completeness is the claim a neighbouring Pixiv viewer cannot truthfully copy.
Dekki enumerates a tag's entire date range through partitioned date-window
queries, unions and de-duplicates by `illust_id`, detects gaps, and only then
calls the Deck complete — and because Pixiv's tag listing returns
`total_bookmarks` with every work, ranking costs zero extra requests.

The other half is presentation: the index is not a results table or a gallery
grid but a collection of borderless cards that keep each artwork's true aspect
ratio. That card-collecting identity is how Dekki looks and moves; it is never a
game layer, and it loses to anything that makes sorting art by search
constraints better.

## Operating Context

- Desktop application: one install, one window, no separate backend service, no
  server component, ever. The user signs in to Pixiv with their own account and
  all indexing runs locally.
- The core session is "search a tag combination, then walk away." Indexing is
  long-running and paced at roughly one request per second, so the user is
  routinely elsewhere while it works and returns to inspect progress.
- Indexing is sequential and single-connection by design: Pixiv's limit is per
  account and per IP, so parallelism would not finish sooner and invites bans.
- Browsing is expected to work offline against what is already indexed; only
  indexing, refreshing and Pixiv-side actions need the network.
- Decks are revisited, pinned, renamed, re-covered and deleted; the Deck library
  on Home is the navigation.
- The Pixiv account's own R-18 viewing setting governs what can be retrieved;
  R-18 inclusion is a per-Deck filter, never a global app mode.
- Keyboard operation is a first-class way to use the whole app, not an
  accessibility afterthought.
- Reference material and design discussion live in `docs/research/` and
  `docs/design/`; those are inputs, not product truth.

## Capabilities and Constraints

**Confirmed capabilities**

- Tag search with live autocomplete showing per-tag artwork counts, sorted by
  most works first, combined with recent searches and existing Decks; offline
  fallback is recents plus existing Decks.
- Every search immediately becomes a Deck and starts indexing; searching an
  existing tag combination reopens and refreshes that Deck instead of creating a
  duplicate. Zero-result tags are reported plainly and leave no empty Deck.
- A Deck is a fixed AND-combination of tags, created at creation time, with no
  limit on tag count. Tags define Decks and are never filters inside one.
- Completeness via date-window partitioning with gap detection and
  `illust_id` de-duplication, checked until a window returns zero works before
  the Deck flips to complete. If a gap is later found the Deck reverts to
  indexing rather than claiming completeness.
- Two-phase indexing: a fast first pass produces a usable ranked view within
  seconds, then a background sweep completes the set. Provisional ranking is
  visibly labelled as provisional and re-sorts live.
- Progress is committed to disk continuously and resumes from the last indexed
  page after a quit, crash, rate limit or network loss.
- Refresh is a shallow catch-up from the newest held work; new arrivals are
  marked and summarised as "N new since your last visit". There are no desktop
  notifications and no background daemon in v1.
- Sort modes include Popular (default, bookmarks descending), Newest, Oldest,
  Views, Random, Trending, Hidden Gems and Custom manual order, with secondary
  sort support; each Deck remembers its last sort and filters.
- Filters include date range, R-18, AI-generated, type, minimum bookmarks,
  orientation and multi-page. SFW is the default.
- Cards are borderless full-art at true aspect ratio, never cropped; multi-page
  works show their first page with a page-count badge; ultra-tall works render
  smaller rather than cropped. No rank number is ever displayed.
- Card detail is a zoom, not a card back or flip: click lifts the artwork to
  near-fullscreen, `←`/`→` (and `h`/`l`) walk works in current sort order,
  `↑`/`↓` (and `k`/`j`) walk pages, `Esc` closes.
- Keep is a sorting and filtering aid with a "Show kept" filter; keeps survive
  independently of their Deck. No Binder view in v1.
- A shared work store: each artwork exists once by `illust_id`, with one
  thumbnail, palette, bookmark count and Keep shared across every Deck.
- Two stores on disk: a small SQLite index that is never LRU-evicted, and an
  image cache governed by a size cap (2 GiB default) with LRU eviction.
  Kept and explicitly downloaded artwork is protected from eviction, even if
  that exceeds the cap. Deleting a Deck purges a work only when no other Deck
  references it and it is not kept.
- Cache is offline-first in practice: metadata, sort order and thumbnails are
  browsable offline; full-resolution art is available offline once cached.
- Deck management: rename, delete, pin, cover override and Custom order.
  Duplicate is deliberately absent.
- Embedded Pixiv sign-in in a Dekki-styled window that watches for the OAuth
  callback and never sees the password, with a system-browser/code fallback
  behind a "trouble logging in?" affordance.

**Constraints**

- Local-first: nothing except the Pixiv requests themselves leaves the machine.
- No server component, ever. Scraping uses the user's own credentials.
- Hardware floor is Intel UHD integrated graphics; memory, disk, image
  residency and ambient effects must stay modest enough for an old laptop.
- Pixiv's app API limits: tag listing caps `offset` at 5000 per query, which is
  why date partitioning exists; `sort=popular_desc` is premium-gated and
  incomplete, so ranking is computed locally.
- Per-work enrichment (`/ajax/illust/{id}`) is banned by policy: it is what gets
  accounts IP-banned. Bookmark counts must come from the listing that produced
  the IDs.
- The index is never sacrificed to a failure. Rate limits, network loss and
  expired sessions pause work and prompt re-login without destroying data.
- Novels are out of scope; illustrations and manga only.
- No rarity, grades, tiers or game mechanics. The per-Deck set symbol survives as
  identity only and encodes nothing.
- Single window, one Deck at a time. No sidebar; Home is navigation.
- v1 has no artist filter, no series filter, no user-created folders, and no
  multi-window.

**Deliberately undecided**

- Supported OS and CPU version floor beyond "Windows 10+, macOS 13+, modern
  supported Linux distributions".
- Installer, signing and update policy; current builds are unsigned development
  artifacts.
- Public availability and licensing (see Brand Commitments).
- Exhaustive filter, sort and Deck-management sets beyond those listed above;
  release scope is tracked in GitHub spec #32.

## Brand Commitments

- The product name is **Dekki**. The vocabulary is deliberate and load-bearing:
  **Deck**, **cover card**, **set symbol**, **deal**. Future work should keep it.
- Dekki is a **personal application**: built for the author and people they
  know, not a product to grow or market. Its repository is public on GitHub, but
  no license has been selected and no open-source, reuse or support commitment
  is made. Describe it plainly; do not present it as a community project or a
  supported public release.
- Bundled Inter is the only committed type asset, with its license in
  `fonts/OFL.txt`.
- Accepted visual direction lives in `DESIGN.md` and `docs/design/ui-ux.md`;
  this file does not restate or override it.

## Evidence on Hand

- A working Electron + React + TypeScript implementation under `src/`, with a
  utility-process backend for SQLite, indexing and image work. The shell builds;
  packaging scripts exist for Linux, Windows and macOS.
- `docs/research/` holds external, citable sources for the stack and animation
  direction.
- What does **not** exist and must not be fabricated: verified live Pixiv
  journeys, installed-runtime verification on any platform, OS keychain/vault
  behaviour observations, Intel UHD performance measurements, user counts,
  testimonials, benchmarks, or adoption data. Prior local tests, fixtures,
  benchmarks and reports were deleted at the owner's request and their results
  are withdrawn — they must not be cited as evidence.
- Release status is tracked in GitHub issues, not in this file or in README.

## Product Principles

1. **The Deck is the product.** Every search becomes a living, complete,
   always-current index. A frozen snapshot, a manual folder or a paginated
   results list is a different, weaker product.
2. **Sorting beats spectacle.** The card-collecting layer is presentation. Any
   idea that reads as a game mechanic loses to anything that makes sorting art
   by search constraints better.
3. **Indexed data is sacred.** Failures pause work; they never destroy it.
   Completeness is claimed only when it can be proven, and a Deck degrades
   honestly rather than lying about being complete.
4. **Local-first is structural, not a mode.** No server, no account on our side,
   no telemetry, no background daemon. Offline browsing of what is already
   indexed is normal operation.
5. **Earn the hardware floor.** On Intel UHD, effects degrade and the artwork
   still arrives. Performance is a product constraint, not a polish task.

## Accessibility & Inclusion

No external standard (such as WCAG 2.2 AA) has been committed to; that is an
open decision. Established product requirements:

- Keyboard-complete operation across the app, with a discoverable shortcut
  cheat-sheet.
- Focus trapping and restoration in every overlay, with visible focus.
- OS reduced-motion respected independently of any performance/low-effects mode.
- Art-only surfaces still carry accessible names; no visible label is required
  as the price of access.
- Errors are stated in plain language with an actionable next step.
