# Dekki desktop rebuild — implementation handoff

Updated 2026-10-21. **Release scope and completion contract.**
The fresh implementation now exists under src/. See desktop.md for build recipes
and implementation limits. GitHub rebuild issues #24–#31 remain authoritative
for execution status; packaged artifacts do not establish runtime parity.

## 1. Mission and settled decisions

Build an installed Pixiv artwork browser for people with minimal technical
knowledge. A tag search becomes a saved **Deck**: a living index of matching
illustrations/manga, ranked locally by bookmark count, presented as borderless
full-art cards. The interface is minimal, dark-only, energetic and themed by art.

Owner decisions:

- **Full UI and backend rebuild.** Do not retain a Qt backend, wrap the old app,
  port its architecture mechanically, or maintain a compatibility layer.
- **Linux, Windows and macOS are first-release targets.** Work on all three
  delivery paths from the first slice. Do not quietly reduce scope to Linux.
- **Electron + React + TypeScript + Motion, built with Vite.** Use TypeScript
  for the new backend as the implementation default; no separate language/toolchain
  is required. This default does not claim TypeScript is a benchmark winner.
- **Fresh data and login.** No import of old libraries, preferences, cache or
  credentials. Do not erase personal legacy data outside the repository.
- **Local-first.** No hosted backend, telemetry, browser/PWA edition, local HTTP
  server, independently installed companion, or user-managed background service.
- **Intel UHD is the hardware floor.** Bound work and image residency, provide
  reduced motion and low effects, and keep long work off interactive event loops.
- Previous comparison testing is retired; its results are withdrawn. Do not
  recreate its corpus, harnesses, benchmark suite or toolkit tournament.

## 2. Read order and precedence

1. `AGENTS.md`: repository workflow and issue claiming.
2. This handoff: implementation scope, defaults, sequence and completion criteria.
3. `docs/design/ui-ux.md`: accepted visual detail and aesthetic references.
4. `DESIGN.md`: broader product intent and longer-term ideas.
5. `docs/development/auth.md`: dated protocol/security reference, to reverify.
6. `docs/development/desktop.md`: current build recipes and implementation limits.

The owner's full-rebuild/all-platform decisions and the current UI/UX brief
supersede older Linux-only, light-theme, persistent-Home-search and dry/no-bounce
text. The release scope table below determines this build's feature set; broader
ideas in DESIGN do not silently expand it. Preserve deferred ideas in the design
record. Report a genuine remaining conflict rather than inventing owner approval.

## 3. Starting state and working procedure

The initial handoff started from design/research and reusable font/icon assets.
The fresh source, lockfile and native build definitions now exist. Old source and
temporary references were removed after useful ideas were captured in active docs.
Old tests, fixtures, validation logs and alternative-stack reports remain retired.

Before editing, inspect git status and available runtimes; preserve unrelated
changes. Query current GitHub issues, inspect blockers, and claim an applicable
ready issue under the repo workflow. Old completed Qt issues and the comparison
issue are history, not this rebuild's task list. If rebuild issues do not exist,
use this plan as the spec for new vertical slices with the dependencies in §9;
record the actual issue numbers on GitHub. Do not spend the session reopening
settled stack choices or proposing another planning/prototype round.

Proceed through implementation in usable slices. Choose routine implementation
and layout details using the defaults below, document substantive choices, and
continue independent work if a platform runner or signing account is unavailable.
Keep real blockers visible. A stub UI or a fake transport is not the finished app.

## 4. First-release scope

| Area | Required behavior |
|---|---|
| Installation | One normal launcher per OS; app owns backend lifecycle; no terminal/server setup |
| Login | Real Pixiv PKCE flow, protected refresh credentials, session restoration, logout/re-login and a discoverable login fallback |
| Home | Centered row of rounded Deck covers plus an add card; no persistent toolbar/search/metadata; names and controls reveal on hover or keyboard focus |
| Search | AND-combined tags, live suggestions, recents/existing Decks, offline local fallback, existing query reopens Deck, confirmed zero results do not save an empty Deck |
| Indexing | Resumable paced enumeration past the offset cap, deduplication, visible queue, pause/resume, retry/backoff and honest completeness |
| Freshness | Shallow catch-up on launch/open plus manual refresh; new-arrival markers/count; persisted last-viewed state |
| Browsing | Virtualized natural-aspect masonry, uncropped art, sensible tall-work cap, page-count badge, ranked arrivals and preserved browsing position |
| Sort/filter | Popular/bookmarks default, Newest, Oldest, Views, Custom order; SFW default, per-Deck R-18 opt-in, Show kept; persist each Deck's choices |
| Curation | Global Keep shared across Decks; drag and keyboard-accessible Custom reorder; new Custom arrivals append |
| Detail | Artwork-continuous zoom/reverse, progressive full art, previous/next works in current order, manga page navigation, minimal title/artist/tags |
| Actions | Open on Pixiv, Keep, copy link, save original via OS dialog; hover/focus actions, context menu and command palette |
| Keyboard | Arrows/hjkl, Enter, Escape, `/` search, `?` help, platform-standard Cmd/Ctrl+K palette; text entry retains normal typing behavior |
| Offline | Metadata remains usable offline; cached art displays; explicit Deck download has progress, cancellation, retry and an honest complete mark |
| Settings | Cache cap, performance override, reduced motion, default sort, session controls; no theme picker |
| Finish | Dark-only, Inter, artwork-derived color, minimal overlay chrome, responsive layouts, accessible names/focus and readable failures |

Deferred for this first rebuild: Random/Trending/Hidden Gems, secondary sorting,
date/AI/type/min-bookmark/orientation/multi-page filter set, same-artist rail,
Deck rename/delete/pin/cover override, sound, folders, cross-Deck Binder,
multi-window, novels, artist/series search, rarity/grading and 3D/flip animation.
These remain ideas where applicable; do not implement unexplained placeholder
controls for them. A fresh rebuild does not imply every historical idea ships.

Visual defaults for unresolved polish: use the accepted minimal Home; full-bleed
Deck with controls revealed near the top or on scroll-up; near-full-window zoom
preserving aspect ratio with a minimal metadata scrim. Empty Home shows the add
card and a plain first-Deck prompt. Keep window controls and all actions reachable
by keyboard, not pointer hover alone. Exact spacing and animation tuning can be
chosen during implementation within these constraints.

## 5. Application architecture and ownership

Use small interfaces hiding durable behavior; do not mirror every legacy method
through IPC. A sensible initial structure separates desktop main/preload,
renderer, backend worker, shared message types and OS adapters. Establish the
actual layout in slice 1; paths in this section are conceptual, not mandatory.

| Module | Owns | Interface constraints |
|---|---|---|
| Desktop host | Windows, lifecycle, IPC authorization, login window, vault, dialogs/clipboard/external links, artwork protocol | Main thread stays responsive; only known operations reach OS capabilities |
| Backend worker | SQLite, crawl queue, Pixiv client, image/download jobs, palette extraction and cache accounting | Sole database writer; bounded tasks, persisted checkpoints, clean shutdown |
| Renderer | React views, virtualized layout, motion, local interaction state | No tokens, SQL, unrestricted files, Node integration or arbitrary network proxy |
| Shared contract | Command/query/event shapes and validation | String IDs, request IDs, typed results/errors, bounded page sizes and revisioned events |

Use an Electron-managed worker/utility process for backend work; select the
supported mechanism when pinning Electron. Workers communicate through private
messages, not a listener. The host brokers vault operations without sending
refresh credentials to the renderer. Avoid duplicate job schedulers or stores.

Renderer queries are windowed with stable sort tie-breakers and a revision.
Handle changing ranks with identity-based anchors, cancellation and resnapshot
on stale revisions; do not reserialize the whole library per indexing update.
Subscribe/unsubscribe explicitly so reopening views does not duplicate listeners.
Backend failure becomes a recoverable UI state; never replay an unknown write
silently. Command retries need safe/idempotent semantics.

Select maintained SQLite and image-processing dependencies with packaged Electron
compatibility on all targets. Pin resolved versions and commit one lockfile.
Inspect official dependency documentation before selection; do not invent version
numbers or assume a host Node native module loads inside Electron. Prefer a
small dependency set; use OS/CPU-specific builds where native modules require it.
Record selections and native rebuild/packaging requirements with the scaffold.

## 6. Durable model and indexing contract

Create a new, versioned SQLite schema in a rebuild-specific application namespace.
Never open the legacy database by accident. Resolve paths through OS app-data
conventions, keep cache separate, and prevent concurrent writers through a
single-instance policy. Introduce schema migrations for future rebuilt versions.

Minimum concepts: Deck/query identity and last-viewed state; shared Works keyed
by Pixiv ID; per-page image metadata; Deck↔Work membership/first-seen/Custom
position; global Keep; crawl windows/cursors/checkpoints and queue; cached image
variants/palettes; download manifests; preferences/recents. Persistent IDs cross
JavaScript interfaces as strings. Transactions commit a page's rows, memberships
and checkpoint together. Secrets never belong in SQLite or preferences.

Normalize tag-query identity deterministically without changing tag meaning.
A second search for the same AND query reopens the existing Deck. Share Works
and cache entries across Decks while retaining per-Deck order and arrival state.

Crawl one Deck at a time with sequential paced API requests. Initial pacing
around one request/second is a conservative starting policy, not a verified API
quota. Honor retry hints, back off on throttling, pause for offline/auth failures,
and persist enough state to resume without losing or duplicating works.

Implement date-window partitioning with overlap and ID deduplication. Never treat
an offset-cap error as an exhausted page. Split saturated windows; if the smallest
supported time window remains saturated, retain Partial with a reason. Desc/asc
coverage may help but is not proof of exhaustive enumeration. An empty recent
window is not proof that no older works exist. Record coverage and unresolved
windows; do not claim a historical gap is closed merely because adjacent dates
were visited. Verify API pagination/date semantics against primary sources while
building; old code is a behavior reference, not protocol authority.

Separate completeness (Indexing/Complete/Partial) from job state
(queued/running/paused/backoff/needs-login/error). Complete means all required
windows exhausted without unresolved saturation/gaps under the implemented
coverage strategy; describe its limits, never claim an API snapshot guarantee.
A failed refresh preserves prior data and indicates stale/failed freshness.
Refreshes add deduplicated memberships and NEW state without destroying Custom
order. Define NEW from membership first-seen versus the Deck's previous visit;
clear it when that visit has been recorded consistently.

Autocomplete counts are best effort. Display unavailable counts honestly; do
not synthesize them or fan out into expensive full searches per keystroke.
Debounce/cancel superseded suggestions. Distinguish an empty successful search
from an auth, network or protocol failure.

## 7. Login, images and offline contract

Reverify Pixiv's currently usable authorization/search protocol through primary
sources during implementation. Use the dated authentication reference as a
starting point. Isolate real remote login in an ephemeral window without the
privileged application preload. Bind PKCE to the current attempt; intercept only
the exact accepted callback, exchange promptly and dispose of the login window.
Do not assume 2FA/captcha/passkeys work merely because Chromium is embedded.
Provide the documented browser/code-paste fallback if required, tied to the same
attempt; reject unrelated callbacks/codes without damaging the library.

Sandbox the renderer with context isolation and Node integration disabled;
validate IPC arguments and sender. Limit navigation/new windows, external links
and privileged protocols. Never disable web security or TLS checks. Keep access
tokens in privileged memory and refresh tokens in an OS-protected vault. On Linux,
detect unprotected/plaintext fallback and present an actionable failure rather
than silently persisting secrets. Logout clears the rebuilt session only and
preserves Decks. Do not log tokens, callback codes or PKCE verifiers.

Keep artwork requests separate from API authorization. Apply required image
headers in privileged code; never attach user access tokens to image requests.
Renderer artwork URLs resolve only known IDs/kinds/pages with validated sizes.
Do not expose arbitrary paths/URLs. Stream bytes independently of control events.
Bound network concurrency, prefetch, pixel dimensions, decoded images and GPU
layers. Ignore stale image responses when the viewer changes work/page.

Cache thumbnails at render sizes, request full art on demand, and extract/cache
palettes once per work. Start with a configurable 2 GiB evictable-image budget;
metadata is never evicted. Keep/download protection can exceed that budget and
must be explained in Settings. Explicitly downloaded Decks protect a manifest
of original page files and useful thumbnails. A download is complete only when
all promised files are present; missing/new files invalidate the complete badge.
Disk-full/permission/network failures preserve metadata and expose retry. Save
original exports separately through an OS save dialog, handling name collisions.

## 8. Motion and responsiveness

Use Motion for Deal, hover/press, ranked entry/reorder, zoom/reverse and lateral
passes. Preserve stable artwork identity and aspect ratio. Interrupt/reverse
from the current state; do not snap to another work or keep invisible overlays
blocking input. Virtualize offscreen cards without losing zoom's return anchor.
Live ranking must not jerk the user's scroll position or keyboard focus.

Animate only the first visible screen for Deal. Cache palettes, blend on settle
and use low-resolution ambient layers; avoid per-frame image processing and
whole-grid blur. Reduced motion removes travel while preserving immediate
navigation. Low effects is separate and simplifies ambient/material work.
Cancel or prioritize work when navigating rapidly. No generic benchmark campaign,
claimed FPS guarantee or Intel UHD certification is part of this handoff.

## 9. Build sequence and slice completion

Each slice delivers functioning UI + durable behavior, with platform concerns
addressed throughout. Packaging definitions alone are not proof of runtime parity.

| Slice | Deliverable and completion condition | Depends on |
|---|---|---|
| 1. Fresh installed shell | New toolchain/lockfile, isolated renderer and typed bridge, backend lifecycle, fresh data paths, empty Home/add overlay, preferences, clean exit; development artifact recipes and native OS build matrix for all three targets | None |
| 2. Real first Deck | Vault-backed login/restoration/logout, fallback UX, tag suggestions and recents, first persisted search page with cached art; reopen reads the same fresh library | 1 |
| 3. Complete/resume | Durable crawl queue/window partitioning/checkpoints, pause/resume/backoff, Partial reasons, restart recovery, refresh and NEW state exposed through UI | 2 |
| 4. Browse/curate | Virtualized masonry, all release sorts/filters, stable ranking/scroll, Keep and accessible Custom reorder persist and drive viewer order | 3 |
| 5. Detail/actions | Progressive zoom/pages, reversal, lateral navigation, keyboard/palette/context actions and real OS file-save/clipboard/link operations | 4 |
| 6. Offline/downloads | Bounded cache, protected complete manifests, cancel/retry/storage errors, offline reopen and truthful unavailable-image states | 4 |
| 7. Finish | Onboarding/settings, palette theming, energetic interruptible motion, reduced motion/low effects, focus/accessible names, responsive Home/Deck/Zoom | 5, 6 |
| 8. Deliver | Packaged real app on each target, installation/reopen/uninstall and vault behavior accounted for, signing/update policy recorded, docs accurate, reference folder removed | 7 |

Build/installability work begins in slice 1 and continues in every slice. Slices
5 and 6 are independent after 4. Demo fixtures can support development but must
be clearly isolated from production and cannot substitute for slice 2's real
Pixiv path. Do not recreate the old generated comparison corpus.

## 10. Platform and release defaults

Use initial artifact targets of Windows x64 installer, macOS arm64 and x64 app/
disk image, and Linux x64 AppImage plus a distro-native package where feasible.
These CPU/formats are implementation defaults, not separately approved product
promises; document supported OS minimums after checking the chosen Electron and
native dependencies. Add other architectures only through explicit scope changes.
All three operating systems remain required even if a runner is unavailable.

Create native-OS CI build jobs and package native dependencies for the correct
runtime/architecture; never call cross-compilation a runtime check. Ensure assets,
worker entry points and database/image modules work after packaging, not merely
in a development server. Keep runtime startup internal and shutdown checkpointed.

Use manual download/install updates initially; no auto-updater or hosted update
service is required. Sign/notarize using owner-provided release credentials when
available. Never commit secrets or fabricate signatures. Unavailable certificates,
accounts, OS runners or live login interaction are explicit external blockers:
finish code/recipes first, state exactly what remains, and do not call an unsigned
artifact a verified frictionless consumer release. Preserve user-created data on
ordinary uninstall unless the OS/user explicitly requests its removal.

## 11. Evidence and validation policy

The owner ended previous testing and removed its artifacts. This handoff does
not authorize reinstating those suites or starting a new comparison campaign.
Build/typecheck/package commands necessary to produce the implementation are
part of building; record actual commands/outcomes. For automated product tests
or live interactive verification, follow the user's current instructions; do not
infer approval for a new test campaign from this planning document.

When validation is requested, prioritize behavior through the backend command/
query interface with fake external adapters, plus a small set of installed-app
journeys. Acceptance scenarios to account for in the implementation include:
resume after restart; saturated date window remains Partial; shared-work dedup;
429/offline/auth recovery; Custom/Keep persistence; R-18 default; rapid interrupted
zoom; missing files in a downloaded Deck; vault unavailable; disk full; clean OS
save/cancel; fresh install and reopen on each OS. These are expected outcomes,
not a new suite being added now or claims of observed success.

Report separately: implemented, build/package produced, runtime behavior observed,
and unverified. External testimony does not prove this application's performance.
Never fill gaps with old benchmark figures or describe unavailable OS/hardware
checks as passed. Keep concise current evidence in GitHub issue comments rather
than creating another sprawling historical validation archive.

## 12. Reference disposal and final handoff

Consult old reference files by question, not as required reading for the entire
build. Rescue any unique idea into active docs, marking accepted versus optional.
Delete documents and source as they stop being useful. Before final completion,
remove temporary references once their useful ideas are rescued and their build
inputs are replaced. This disposal is now done; retain assets with their licenses.

Update README with real setup/build/package commands, supported OS/CPU matrix,
known limits and what exists. Keep AGENTS and the active scope aligned. Record
issue status on GitHub. Provide the user a runnable build when the environment
allows, exact startup instructions, completed slices and precise remaining
external blockers. A final report must not claim all-platform release completion
while required signing, native packaging or real behavior remains unverified.

## Suggested prompt for the next session

> Implement the full Dekki rebuild described in
> `docs/development/desktop-migration-plan.md`. Read AGENTS.md, use GitHub for
> execution status, and continue the remaining slices. The fresh UI/backend
> source is under src/. Retain Linux/Windows/macOS targets and follow the plan's
> validation policy. Make routine implementation choices and continue useful
> work through external blockers; report those accurately. Do not restart stack
> selection or comparison testing.
