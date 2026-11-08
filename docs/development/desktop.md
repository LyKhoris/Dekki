# Desktop implementation

The release contract is [GitHub spec #32](https://github.com/LyKhoris/Dekki/issues/32).
Its execution sub-issues #24–#31 carry status, blocking relationships and build evidence.

## Development and packages

Use Node 24 LTS or a newer compatible Node and npm. Run `npm ci`, then
`npm run dev`. Linux requires native Wayland; the development/preview launcher
and packaged launchers pass `--ozone-platform=wayland` before Electron starts.
XWayland is not a supported fallback.
`npm run build` runs strict TypeScript checking and builds all
three entry points with electron-vite. Postinstall explicitly runs Electron's
installer before native dependency preparation: Electron 45's lazy binary
download is not triggered by electron-vite's path.txt lookup. `npm start` launches the production
bundle. There is no production HTTP listener; the Vite listener is development
tooling only.

`npm run package` builds the native host's configured artifacts.
`npm run package:dir` creates an unpacked application. Explicit native commands:

| Host | Command | Output |
|---|---|---|
| Linux x64 | `npm run package -- --linux --x64 --publish never` | AppImage and Debian package |
| Windows x64 | `npm run package -- --win --x64 --publish never` | NSIS installer |
| macOS arm64 | `npm run package -- --mac --arm64 --publish never` | App and DMG |
| macOS x64 | `npm run package -- --mac --x64 --publish never` | App and DMG |

The desktop workflow runs these on native OS/CPU runners and fails before
installation if Node's platform/architecture differs from the target. The macOS
arm64 job uses `macos-15`; x64 uses `macos-15-intel`, as listed in
[GitHub's runner table](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job).
Building on another OS/CPU would not establish runtime compatibility. The Checks
workflow runs command checks, strict TypeScript checking and the production build
on Linux for relevant main pushes and pull requests. Superseded checks are canceled.
Native package builds are explicit manual dispatches of Desktop packages; all four
targets still run their command checks before packaging. Consult GitHub for the
latest results. Linux checks alone do not certify Windows or macOS packages.

No workflow uploads installers to Actions artifact storage. A manual package run
without `upload_preview_assets` only verifies builds; its installers are discarded
with the runners. To retain installers for distribution, enable
`upload_preview_assets` to attach packages directly to the existing
`v<package version>` draft prerelease. Its target must be the
full SHA of the dispatched commit, and the package version must be a preview.
The upload fails for a published release, a different target or existing asset
names; it never creates, publishes or overwrites a release. The native jobs have
`contents: write` for this step, with `GH_TOKEN` supplied only to the upload step.
Package runs for the same ref are serialized rather than interrupted during asset
uploads. Checks have a 15-minute timeout and native package jobs a 30-minute timeout.
Dependency caches remain enabled for npm; they have a separate cache allowance and
do not hold installers. Historical Actions installer copies were removed after
the owner authorized cleanup; published Release assets and run logs are retained.

Electron 45 supports Windows 10+, macOS 13 Ventura+, and supported modern Linux
distributions, per its [platform README](https://github.com/electron/electron#platform-support).
The initial Linux build baseline in CI is Ubuntu 24.04 x64. These are dependency
baselines, not an observed Dekki runtime support matrix. On Linux retain Chromium's
sandbox and provide a working desktop Secret Service/KWallet; unprivileged user
namespaces or the distribution's supported sandbox installation are necessary.
No `--no-sandbox` launch recipe is supplied.

The existing approved backend command/query checks can be run with
`npm run check:commands` after `npm ci`. The script compiles the existing checks
into a temporary project-local directory, runs them using Electron in Node mode
so SQLite uses the correct ABI, and removes emitted files afterward. Native CI
runs these same checks before packaging. Fake external adapters exercise durable
behavior; this does not perform login or install/uninstall journeys.

### Installing, launching and replacing packages

Artifacts are written into `release/`. On a Linux Wayland desktop, use
`chmod +x release/Dekki-0.1.0-preview.2.AppImage`, then
`./release/Dekki-0.1.0-preview.2.AppImage`. A system without FUSE can extract with
`./release/Dekki-0.1.0-preview.2.AppImage --appimage-extract`, then launch
`./squashfs-root/AppRun`. For the distro-native package, install with
`sudo apt install ./release/dekki_0.1.0-preview.2_amd64.deb` on Debian/Ubuntu and launch
Dekki from the desktop menu. For an unpacked build, run
`./release/linux-unpacked/dekki`; direct launches also require native Wayland.
Use a normal desktop session with its credential service and Chromium sandbox
available. These commands do not certify a distro installation.

On Windows, run `Dekki Setup 0.1.0-preview.2.exe`, choose the installation location, and
launch Dekki from the Start menu. On macOS, open the architecture-matching DMG,
copy Dekki to Applications, and launch it there. Unsigned artifacts may encounter
OS trust restrictions; signing/notarization requires the owner's release identity.
No security-bypass recipe is part of delivery.

Quit Dekki before replacing an installed package. Keep the same application ID
`io.github.LyKhoris.Dekki.Rebuild` and data namespace `Dekki-Rebuild-v1` across
manual updates. Ordinary Windows uninstallation, Debian package removal, removal
of an AppImage, or dragging the macOS app to Trash leaves user-library/cache paths
in place. Explicit user/OS data cleanup is separate; do not remove these paths as
an update step. Consistent macOS signing identity is also necessary for reliable
Keychain access after updates. Actual replacement, vault and uninstall retention
still need native platform journeys; package configuration is source evidence.

## Dependencies and process boundaries

Exact versions are in package.json and package-lock.json. Electron, React, Motion,
Vite/electron-vite and TypeScript implement the settled UI stack.

- [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) provides synchronous
  transactions solely in the utility process. `postinstall` invokes
  electron-builder's native rebuild for the selected Electron ABI. Do not load
  this rebuilt binary using the host Node executable.
- [sharp](https://sharp.pixelplumbing.com/install/) uses its official Wasm backend
  on Linux to avoid the documented Electron/GLib native-library conflict
  (electron#46323). A version-checked, idempotent postinstall patch in
  `scripts/prepare-sharp.cjs` selects Wasm before native loading in both sharp
  entry points. Review that patch when upgrading sharp; unexpected versions
  fail installation rather than silently restoring the crashing native path.
  Windows/macOS retain native bindings. Keep optional dependencies enabled.
  Packaging unpacks sharp, @img and @emnapi assets, including Wasm and workers.
  Build each OS/CPU in its native CI job.
- [Electron utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process)
  runs the sole SQLite writer, sequential API client, crawler and image jobs.
  Native database/image work stays out of the renderer and host event loop.
- The sandboxed preload exposes only command/result and subscription operations.
  The host validates arguments and the sending top-level frame. The renderer
  cannot choose SQL, filesystem paths, network destinations or external URLs.
- Artwork uses a known-ID protocol. The host streams cache bytes separately
  from control messages. Thumbnail, full and original variants are
  renderer-addressable for known artwork only. Detail requests originals;
  explicit saving also obtains original bytes.
- OS credential protection uses asynchronous
  [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).
Linux v10/unknown ciphertext formats fail closed on both storage and restoration; asynchronous protection is
  probed independently of the legacy synchronous provider name. The host owns encrypted refresh
  token storage; the backend keeps access credentials in memory. No credentials
  reach the renderer or SQLite.

## Durable data and resources

The application namespace is `Dekki-Rebuild-v1` under the OS application-data
directory. The database is `library-v1.sqlite`, with versioned migrations and
WAL. The OS cache directory contains a separate artwork folder; on Linux this
respects XDG_CACHE_HOME. Legacy namespaces are never opened or removed. A
single-instance lock prevents competing database writers.

Migration 8 marks search coverage per Deck. Older exact-tag checkpoints are
replaced atomically by the lifecycle with a broader full-history sweep, retaining
memberships, curation and cache. Explicit pause/login/backoff policies survive;
subsequent launches resume the corrected checkpoint without repeating the reset.
See [Pixiv search matching](pixiv-search.md#existing-library-upgrade).

Deck query identity sorts and deduplicates exact Unicode tag strings without
case folding or Unicode normalization. Search input accepts multiword English
translations as one lookup phrase, using underscores for mobile autocomplete.
The Pixiv module owns the complete suggestion lifecycle behind the existing
`suggest` command and change events. One request identifier starts a query;
`text: null` cancels only that identifier. It publishes names before enriching
counts, suppresses superseded events and queued requests, and applies one 300 ms
backend debounce. Search subscribes to its current request and presents results;
it has no second debounce, counts request or blank-text invalidation protocol.
The shared request queue still applies account pacing/backoff. Names are cached
for one minute (32 queries), totals for fifteen minutes and unavailable totals
for one minute (256 tags); each settled query enriches at most six candidates.
Each candidate uses two bounded public search summaries (illustration and manga,
at most twelve HTTP requests per settled query), sharing account pacing. Samples
are discarded; no pagination runs for suggestions. Counts describe each tag,
not the selected AND combination or local filtered membership. Both media totals
must be valid; an unavailable total stays unknown rather than zero.

Suggestions retain Pixiv's original tag and show its English translation when
available. Selecting a suggestion adds the canonical original tag, not separate
words from its translation. Canonical tags sent to artwork search cannot contain
whitespace: Pixiv uses whitespace as an AND separator. New Decks use Pixiv's
partial tag matching (`partial_match_for_tags`), corresponding to the website's
normal `s_tag` search. Pixiv decides containing/related-tag membership; Dekki does
not apply its own tag substring filter. Initial requests, historical windows and
catch-up share the same transport. Suggestions use `s_tag` with illustrations
(`type=illust`, excluding animation) and manga separately. The old overview
endpoint ignores `s_mode` and reports exact-tag totals, so it cannot provide
these broader totals. Search explains that public totals can differ from account
visibility and local filters. See [search observations](pixiv-search.md) for
source evidence and limits. Metadata and memberships are shared
by string Pixiv IDs. Page metadata, membership and cursor commit together.
Keep is global. Custom positions are per Deck; new arrivals append. Entering a
Deck advances the previous-visit cutoff once; NEW compares membership first-seen
to that cutoff throughout the visit.

One API request at a time, initially at least one second apart (a policy, not a
verified account quota). Network failures retain per-window retry times; 429
backoff is also persisted at account scope and cannot be bypassed by a new Deck
or restart. Full server Retry-After hints are honored, including hints over an
hour. Authentication failures need login. Pause, logout and failed catch-up
preserve committed data. Launch/open queue a deduplicated shallow catch-up from
the latest known date with overlap, including while historical work remains.
Catch-up runs before the same Deck's historical windows, then the exact saved
historical offset resumes. Opening never clears an explicit pause, failure or
login requirement. There is no manual Refresh UI or automatic-freshness toggle.

Background collection selects one Deck and finishes its eligible windows before
moving to the next. Other Decks wait their turn, presented as Paused rather than
Collecting, with a queue explanation in Activity. New Deck foreground
work (autocomplete and its totals, confirmed-tag/AND counts, and the first search
page) temporarily holds background collection for the entire operation, including
debounce and the gaps between count requests. Foreground requests take the next
available paced slot, even if a background page was already waiting for that slot.
An already-sent request is allowed to finish; background pages commit safely and
resume at the saved offset after all current foreground work settles. Cancellation,
failure and supersession release their own holds, not a newer search's hold.
Explicit Pause, login recovery and persisted rate-limit deadlines are unchanged.
Waiting for search is transient snapshot metadata, never a persisted user pause.
The Activity summary counts only an actually running, non-yielded Deck as collecting.
The three visible states are Collecting (gently blinking green), Paused (neutral,
static) and Finished (solid green), shared by Home cover markers, Activity and
the Deck chip. Home shows Finished markers too; it has no separate status-color
or blink overrides. Queues, foreground waits, retry/backoff,
sign-in requirements and errors retain their backend states and recovery controls
but share the Paused label; Activity explains why and whether resumption is
automatic. Finished requires idle, Complete coverage and current freshness.
OS/app reduced motion disables blinking; the labels remain distinct.

Coverage (Indexing/Complete/Partial), job activity and freshness are independent.
Failed catch-up preserves prior coverage and reports stale freshness. Successful
catch-up records last-checked time without implying historical completion;
unresolved coverage remains Partial, including saturated catch-up windows.

Enumeration starts from 1970 and bisects saturated date ranges with overlap.
The API's advertised offset continuation is validated; offsets at/above 5000
trigger splitting rather than false exhaustion. Saturated single dates remain
unresolved and Partial. Logical windows include both dates; remote end_date is
padded by one day so an exclusive API end cannot silently exhaust a zero-width
daily request. An inclusive server may include extra boundary works; ID
membership deduplication prevents duplicates. This conservative overlap may mark
a busy daily window Partial earlier rather than claim unproven coverage.
Complete means required date windows were exhausted by
this strategy, not a transactionally consistent Pixiv snapshot. Account visibility,
API filtering, date-boundary semantics and changes during enumeration constrain
coverage. Current reference:
[gallery-dl search pagination](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/pixiv.py).
The focused authenticated date-boundary observation on 2026-11-07 returned
records for equal start/end days, and the two-day range included both days.
This supports retaining the conservative overlap; it does not prove exhaustive
historical parity. See [search observations](pixiv-search.md).

Image jobs persist independently of crawl checkpoints. Network transfers have
three concurrent slots; sharp uses one worker and a small native cache. Thumbnails
fit within 480×960, preserving aspect; the retained full display variant is bounded
to 2560×2560. Detail progressively loads the original file after a thumbnail
placeholder. Original transfers preserve bytes and have a 256 MiB source limit;
transformed images have compressed-source and input-pixel safety bounds. The save
action also obtains original bytes. Palettes are computed from cached thumbnails
once and stored with Works. Renderer artwork residency covers the visible grid and
overscan, not the entire Deck.

The evictable image budget defaults to 2 GiB. Global Keep and existing explicit
protection manifests exclude files from that budget; protected storage may exceed
it. Removing Keep reapplies the ordinary LRU budget. Cache keys are shared by
Work/page/variant across Decks. Metadata is never LRU-evicted. Whole-Deck download
controls remain removed; retained historical protection data is not discarded.
Offline browsing means metadata and available cached images, without promising
an entire Deck is cached.

Startup verifies cached source URLs, regular-file existence and size in batches
of at most 100 rows. Foreground image work waits for in-flight startup validation.
Eviction also uses 100-row keyset batches and serialized accounting, retaining a
cache record when a file cannot be removed. Missing/changed first-page thumbnails
regain durable retry jobs before fetching; failed network access cannot lose the
recovery job. Palette extraction completes on a cached-file retry when interrupted
after image persistence, and completed palettes avoid repeated decoding. Both
network/transform work and cached palette recovery share three processing slots;
at most 64 requests wait for a slot. Saturated demand reports a retryable busy
state rather than growing the queue without bound.

Cache-folder/disk permission failures preserve metadata and surface a plain
free-space/permissions recovery message, including failures from background work.
An image request retries after storage is corrected. Shutdown waits for pending
image jobs, startup verification and eviction accounting before closing SQLite.
Linux Wasm and existing native-platform limits described above still apply; these
bounds are source/command-check evidence, not Intel UHD performance certification.

Masonry keeps at most three metadata pages plus measured block heights. Queries
have revisions and stable ID tie-breakers; ranking refresh locates the visible
artwork anchor. Geometry estimates for unvisited blocks are refined as they are
browsed. The viewer follows the current filtered order, ignores superseded
navigation responses and keys progressive images by work/page.

### Library snapshot synchronization

Transport inspection for #71: preload commands use `ipcRenderer.invoke`; the
host correlates utility-process replies by request ID with a 180-second timeout.
The utility's asynchronous message handlers can overlap while commands await
network, image or vault work, so requests do not establish global command
completion order. A snapshot captures Decks, preferences, recents and session
synchronously in one utility-process turn. There is no observed response-order
defect behind this change.

Library change notifications are coalesced for 100 ms in the utility, then
forwarded by the host through the preload subscription. They are invalidations,
not snapshots or replayable acknowledgements. The in-memory revision advances
for many storage writes and coalesced changes, but session/recents can change
before that notification and the revision resets on process restart. It is not
a complete ordering token for accepted snapshots.

The renderer synchronization owner therefore accepts serialized snapshot reads
without rejecting equal revisions. Startup, retry and successful commands use
that same publication path; the operation contract remains the authority for
command refresh policy. Requests arriving during a read wait for a subsequent
read, so a command cannot be satisfied by a snapshot begun before it completed.
Background revision notifications coalesce for 750 ms without extending the
deadline on each event. A notification during a read still schedules a later
read. Presentation and browse reconciliation receive the same accepted snapshot;
the browse session retains ownership of pages, selection and identity anchors.
Read failures retain the accepted snapshot and report a separate retryable
library error. Retiring the subscription cancels timers and prevents pending
reads from publishing into the retired view; durable commands are not replayed.

Deck opening also belongs to this owner. It starts the existing browse session
immediately, then uses the declared `view` command's refresh to obtain the
completed visit's new-arrival count. The Home tile snapshot cannot supply that
announcement. A newer opening, Home navigation or connection retirement revokes
the earlier opening's presentation ownership without canceling its legitimate
durable visit work. Completion never opens a Deck again, and an announcement
requires that Deck still be active after reconciliation. Filters, deleted-Deck
handling, paging and selection remain with the browse session; App retains DOM
measurement and transition geometry. No transport revision ordering guarantee
beyond those above is assumed.

## Authorization protocol

Protocol identifiers and flow were rechecked against primary implementation
sources on 2026-10-21:
[gallery-dl authorization](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/oauth.py)
and [mobile API client](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/pixiv.py).
Those references establish the protocol. Separately, the owner completed live
authorization on Linux, and development/unpacked-package reopen restored the
session. Challenge-specific flows and other platforms remain unverified.

The host creates a fresh PKCE attempt and ephemeral login window with no preload.
It intercepts only the fixed HTTPS Pixiv callback, exchanges promptly, then
disposes of the login window. Browser/code paste uses the same verifier and an
attempt expiry; PKCE rejects codes from unrelated attempts. Embedded 2FA, captcha
and passkeys remain unverified. The manual fallback needs the browser Network
panel because Pixiv's redirect is not a localhost URL.

## Release policy and remaining evidence

Initial updates are manual download/install replacements. There is no updater
service. Ordinary uninstall retains the library; the Windows installer explicitly
preserves application data. Linux/macOS removal also leaves OS user-data paths.
Explicit data removal is a user operation.

Release signing/notarization needs owner-provided credentials and native release
jobs. Local Linux artifacts are unsigned. macOS Keychain identity across updates
also requires consistent signing. Do not describe unsigned builds as frictionless
consumer releases. Project license selection remains with the owner; Inter's OFL
is retained in the package.

Build/typecheck/package commands are implementation evidence. Historical native CI
run [39742087269](https://github.com/LyKhoris/Dekki/actions/runs/39742087269)
passed on Linux x64, Windows x64 and macOS arm64/x64 at `ff33918`; that is
package-production evidence for that commit, not for subsequent source changes.
The corrected matrix uses `macos-15-intel` for x64 and asserts the actual host
platform/CPU before dependency installation. Earlier `macos-15 --x64` jobs
cross-built and do not establish native-CPU compliance.

The #31 comments record an actual no-flag Linux AppImage launch at `47ccae3`,
restoring a protected session and persisted Deck with mounted thumbnails, native
Wayland and renderer DPR 1.5. These are historical observations, not a new journey
on this checkout. Native Windows/macOS installation, fresh-library and
launch/reopen/vault/update/uninstall journeys; Linux distro-package installation
and uninstall; and owner signing/notarization credentials remain outstanding.
No Intel UHD certification follows from these observations. Follow the release
spec’s validation policy; release delivery remains open until the applicable
external checks are accounted for.

## Live UI iteration

Viewer, Overlay and Deck management use `components/modalFocus.ts` for active-dialog precedence,
focus entry/containment, sibling isolation and trigger restoration. Descendant
dialogs take precedence over their parent; other dialogs follow activation order.
The owner remains active through Viewer's interruptible close motion, then releases
isolation as presence retires so the grid can focus its return card. Viewer
keeps Work/page keys and delegates its final grid return to BrowseSession.
Triggers are captured before child autofocus and restored after the removal
commit, unless another dialog has since taken ownership. Deck management supplies
its busy dismissal guard and surviving Home tile landing; the owner recovers
focus when cover choices disappear or become disabled. Its menu policy enters
menuitems, cycles vertically with Home/End support and dismisses on Tab, while
management dialogs retain normal forward/reverse Tab containment. Switching from
the menu to a dialog renews entry without restoring focus through the Home tile.

The focused renderer check is `node scripts/check-modal-focus.cjs 19347` from
Home. After opening a populated Deck, add `--viewer` to check that closing Detail
restores focus to the displayed Work and releases background isolation. Both
modes require a focused, visible native window and an existing real library;
they never sign in or seed storage.

New Deck's submission-lifetime journey uses an isolated Electron renderer and a
controlled `window.dekki` bridge instead of the production preload/backend:
`npm run build`, then
`node_modules/.bin/electron scripts/check-new-deck-lifetime.cjs` on a
sandbox-capable Wayland desktop. It requires no listener port, user profile,
login or network. Each run writes commands and a final capture beneath a unique
`/tmp/opencode/dekki-82-83-lifetime-*` directory. It checks open/dismissed/replaced
submission outcomes, retained failure state, rapid reopening and focus/navigation
ownership. This is controlled application/bridge evidence, not installed native,
live Pixiv, OS/IME/accessibility or visual-motion certification.

The portrait editor journey uses the same isolated application/bridge boundary:
after building, run `node_modules/.bin/electron scripts/check-new-deck.cjs all`.
It checks the blank editor, canonical selection, draft/zero/unknown eligibility,
controlled composition events, bounded overflow at ordinary/narrow/short sizes,
pending/error/retry behavior and generic Settings. Its unique
`/tmp/opencode/dekki-82-84-*` directory holds captures and public bridge commands;
it opens no listener and blocks network traffic. Optional `blank`, `draft`,
`zero`, `ime` and `layout` modes stop after that observation group. Composition
events do not establish native IME compatibility; offscreen software-rendered
captures do not establish native-platform, motion or hardware performance.

The focused shelf/editor motion journey uses that same built application and
controlled bridge: `node_modules/.bin/electron scripts/check-new-deck-motion.cjs`.
It observes source/center/return bounds and captures, immediate typing, stationary
isolated Home, click/slash/palette entry from Home/Deck/detail, offscreen sources,
rapid reversal/reopen, empty/responsive resize, live system/explicit reduced motion
and sign-in gating. Its unique `/tmp/opencode/dekki-82-85-motion-*` directory holds
screenshots, opening geometry and public bridge commands. All artwork in this
journey is a local controlled protocol response, not a real library or network
request. These are bounded renderer observations, not an installed native journey,
OS/IME/accessibility acceptance, compositor-smoothness or Intel UHD certification.

Keep `npm run dev` running during visual critique. CSS updates in place; the
exported App component is a React refresh boundary so renderer edits can preserve
the open view. Changes to main/preload/backend need an Electron restart.

For agent-driven window captures and renderer inspection, use
`npm run dev -- --remoteDebuggingPort 19347` with a free local port. The inspection
endpoint is development-only and must remain bound to loopback. Capture only the
local app renderer; avoid logging login forms, callback codes or credentials.
Inspect current logs/captures when acting on feedback; a running dev process does
not mean the agent continuously watches between messages.

Sign-in is a human step: PKCE authorization needs the owner at a real browser, so
stop and ask for it rather than attempting to drive the flow. Request the pause
explicitly in the turn that needs it; an unresolved sign-in blocks every later
runtime observation.

The desktop window is compositor-managed Wayland. Before capturing or timing UI,
wait for a focused, settled frame: the window must be focused and transition,
scroll and progressive-image activity must have stopped. Timed measurements taken
against an unfocused or mid-animation frame describe the compositor's timing, not
the app's.

Ambient color is absent until artwork supplies a palette. A small static tiled
grain image dithers artwork-derived gradients without per-frame noise generation.

Linux packages install a launcher beside the Electron binary. The launcher selects
native Wayland before Electron initializes; AppImage AppRun, desktop entries and
direct unpacked launches use it. The adjacent `.bin` remains the real executable
for Electron utility processes. This avoids depending on a relaunch helper inside
an AppImage mount that disappears when its original process exits.

## Deck management retention

Home management (#55) uses validated backend commands. Rename preserves tag
identity; pin and cover override persist through migration v7. Deleting a Deck
removes its memberships/windows and unneeded thumbnail jobs while retaining global
Work/page metadata and Keeps. Late crawl responses for removed windows are ignored.

Historical download manifests transfer to an independent exact-variant protection
manifest before their Deck is removed. Purge targets are committed atomically with
Deck deletion, processed in the cache ledger's serialized eviction lane, and
retried on startup after an interrupted or failed cleanup. Each target rechecks
membership, Keep and protection before removal. Keep and page-membership commits
share that removal lane: ownership established before removal prevents it, while
an ownership change arriving after an unlink starts waits for it to finish before
committing or reporting success. Network and image jobs never run inside those
synchronous ownership commits. Failed unlinks retain accounting
and report that the Deck was deleted but cache cleanup needs a permissions fix and
restart. Image requests are canceled for orphaned unprotected art, and unfinished
jobs cannot republish purged cache files after deletion.
