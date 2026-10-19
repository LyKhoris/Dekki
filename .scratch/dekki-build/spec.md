# Dekki — Build Spec

> Produced by `/to-spec` (synthesised from the design conversation + `DESIGN.md`).
> Tracker: **GitHub issues** on `LyKhoris/Dekki`. The 15 tickets derived from this
> spec are issues #1–#15; see `migrated-to-github.md`.

## Problem Statement

Someone who follows a Pixiv tag wants the **best** art in that tag — ranked by
bookmark count, across the tag's **whole history** — without babysitting a
rate-limited scraper and without trusting a partial first page. Existing tools
cap at the first few hundred results, need manual pagination, or get accounts
banned by hammering per-work endpoints. There is no calm, premium, local-first
way to say *"index this tag completely and show me everything, ranked"* and walk
away.

## Solution

A native Linux desktop app. Log into Pixiv once; search a tag (or tag
combination); Dekki creates a **Deck** and indexes **every** matching artwork in
the background at a rate-safe pace, **sorting by bookmark count live as results
stream in**. Decks are living and stay up to date. Art is presented as
**borderless full-art cards** in a masonry grid, ranked "popular of all time" by
default, with sorts and filters as a lens. The app's own colour is derived from
the art on screen. Local-first; no server, ever.

## User Stories

1. As a Dekki user, I want to log into Pixiv inside the app, so that I never hand my password to a third party.
2. As a Dekki user, I want my session to persist, so that I only log in once.
3. As a Dekki user, I want a visible fallback when embedded login fails, so that I am never locked out.
4. As a Dekki user, I want to type a tag and see live suggestions with work counts, so that I don't build a Deck for a tag that doesn't exist.
5. As a Dekki user, I want suggestions sorted by most works first, so that popular tags surface naturally.
6. As a Dekki user, I want recent searches and existing Decks in the suggestions, so that I can get back to what I was doing.
7. As a Dekki user, I want a zero-result tag reported plainly, so that I don't save an empty Deck.
8. As a Dekki user, I want a search to immediately become a Deck, so that I can walk away without a save step.
9. As a Dekki user, I want a tag combination to be its own Deck, so that `A` and `A + B` stay distinct.
10. As a Dekki user, I want every matching artwork indexed with no cap, so that I never miss the best work hiding on page 400.
11. As a Dekki user, I want bookmark counts collected with the index, so that ranking never needs a second, ban-prone pass.
12. As a Dekki user, I want cards to appear and re-sort live while indexing, so that watching it collect is satisfying.
13. As a Dekki user, I want to leave and come back, so that progress continues and survives a restart.
14. As a Dekki user, I want an honest Complete / Partial state, so that the Deck never claims completeness it can't prove.
15. As a Dekki user, I want each Deck to catch up on open and on launch, so that it stays current for almost no cost.
16. As a Dekki user, I want new arrivals marked, so that I can see what's new since last time.
17. As a Dekki user, I want a masonry grid of uncropped full-art cards at true aspect ratio, so that the art leads.
18. As a Dekki user, I want a decade-old laptop to stay smooth, so that "premium" doesn't mean "needs a new machine."
19. As a Dekki user, I want to sort by popular / newest / oldest / views / random / trending / hidden gems / custom, so that I can slice a tag many ways.
20. As a Dekki user, I want to filter by date, R-18, AI, type, min bookmarks, orientation, and multi-page, so that the lens is precise.
21. As a Dekki user, I want to drag cards into a custom order, so that a Deck can be arranged the way I want.
22. As a Dekki user, I want to click a card and have it zoom to the centre, so that inspecting art feels like picking up a card.
23. As a Dekki user, I want ←/→ between works and ↑/↓ between pages, plus hjkl, so that I can browse a whole Deck at full size.
24. As a Dekki user, I want multi-page manga readable in place, so that I don't bounce out to Pixiv.
25. As a Dekki user, I want the app's colour to come from the art on screen, so that it feels like my collection, not a theme.
26. As a Dekki user, I want the ambient to bloom to a single work when I zoom in, so that the moment lands.
27. As a Dekki user, I want the interface fast and dry and the cards physical, so that it feels precise, not sluggish.
28. As a Dekki user, I want a short card-deal when I open a Deck, so that opening it feels like opening a deck.
29. As a Dekki user, I want motion to be interruptible and to respect reduced-motion, so that it never holds me hostage.
30. As a Dekki user, I want to Keep a card, so that I can re-find it later.
31. As a Dekki user, I want hover actions and a right-click menu, so that Open on Pixiv / Keep / Download / Copy link are close to hand.
32. As a Dekki user, I want a ⌘K palette, so that I can jump anywhere without a mouse.
33. As a Dekki user, I want Decks browsable fully offline, so that my library works on a plane.
34. As a Dekki user, I want a cache cap I can set, so that Dekki never eats my home partition.
35. As a Dekki user, I want failures to pause work rather than destroy it, so that a throttling event costs me nothing.
36. As a Dekki user, I want Home to be my Decks as cover-art tiles, so that my library is the front door.
37. As a Dekki user, I want to rename, delete, pin, and choose a cover card, so that my library stays mine.

## Implementation Decisions

- **Stack:** Qt 6 + QML (6.8/6.12 LTS), **pending a measured spike against
  iced/libcosmic** (ticket 01). GNOME-nativeness is not a requirement.
- **Storage:** SQLite. **Shared work store** keyed by `illust_id`; Decks link via
  a join table carrying `first_seen` and `Custom` position. Palettes, crawl
  state, and view state live in the same DB.
- **Pixiv data:** `GET app-api.pixiv.net/v1/search/illust` — bookmark counts ride
  along with the listing (**zero per-work calls**). `offset` caps at 5000, so the
  crawler partitions by `start_date`/`end_date` into a **date-bucket DAG**,
  unions, **de-dupes by `illust_id`**, and **detects gaps**. Per-work web
  enrichment is **never** used. `sort=popular_desc` is premium and incomplete →
  sort client-side. Pacing ~1 req/s, single connection, backoff for minutes on
  429. R-18 governed by the account setting + the `filter` param.
- **Auth:** embedded Pixiv login webview; intercept the fixed-domain callback and
  exchange the code immediately (~30 s TTL). Refresh token → **system keyring**;
  access token in memory. Manual code-paste fallback.
- **Crawling:** **sequential** — one Deck at a time through a visible, pauseable,
  reorderable queue. Refresh is a shallow catch-up. "N new" = per-Deck
  `first_seen` later than `last_viewed_at`.
- **Cache:** CDN thumbnails at render size, artist avatars, and on-demand
  full-res, in an **on-disk ~2 GB LRU cache**. Full-res only for zoom/downloads.
- **Theming:** ambient colour derived from visible art — palettes computed once
  at first decode, blended on a throttle, crossfaded slowly, blurred artwork in
  the zoom / palette gradient in the grid and home, over a true-neutral base.
  Degrades to accent-only.
- **Motion:** precise/dry UI; restrained physical cards. No 3D. No card back —
  zoom, not flip.
- **Chrome:** custom client-side chrome; single window; Home is the navigation;
  ⌘K for jumps.

**Seams (highest first):** one **headless core** — crawler, storage, and Pixiv
client — behind a single **transport seam**, so the entire data engine is
testable with a fake transport and no network. The QML layer is tested only at a
few critical interaction seams.

## Testing Decisions

- Test **external behaviour only**, never implementation details.
- The **core** (crawler, storage, palette extraction) is the primary test
  surface, driven through the transport seam with recorded/faked Pixiv
  responses — including the incomplete-enumeration and 429 cases.
- The **QML UI** gets a small number of interaction tests at critical seams
  (search → Deck, open → deal, click → zoom), not broad coverage.
- Completeness is asserted by a **gap-detection test**: a fixture tag whose
  pages contain a known hole must be reported `Partial`, not `Complete`.

## Out of Scope

Novels · artist and series filters · a cross-deck Binder view · multi-window ·
rarity/grading/game mechanics · 3D animation · sound on by default · any
server-side component · themes other than dark/light.

## Further Notes

The stack decision (ticket 01) gates everything. Everything else in this spec is
stack-independent and can be built the moment that spike lands. `DESIGN.md` is
the source of truth for the *why* behind each decision; this spec is the *what*.
