# Walking skeleton validation (issue #2)

## Automated checks

```sh
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
ctest --test-dir build --output-on-failure
```

`core_test` drives the public headless interface with a fake transport and real,
temporary SQLite files. It checks bookmark ranking and persistence across a new
core instance, Unicode titles, canonical tag combinations, duplicate searches,
empty/malformed responses, rate limits, network failure, refresh-token rotation,
form encoding, wrong-origin callbacks, PKCE plumbing, and keyring failure.

`ui_test` runs the actual QML shell with fake transport/keyring adapters and local
images. It sends preedit and Japanese commit events to the search field, submits
the search, opens a card, navigates to another work, and returns to the library.
It is deliberately a **synthetic Qt input-method test**, not proof of real IBus
composition. No test needs a Pixiv account or writes to the user's index/keyring.

## Live smoke results (2026-10-19)

- Embedded Pixiv login: the account owner completed login in the app and searched a tag.
- Live search/persistence: one Deck and 30 linked works were saved in SQLite.
- Restart: the app was relaunched; its library restored the Deck and cover, and the header returned to **Pixiv connected** without another login. This exercises keyring-backed token refresh without inspecting token values.
- The initial desktop run left real IBus composition unverified; the Framework 13
  revalidation below records a passing single-tag IBus/Anthy composition test.
  Challenge-specific captcha/passkey behavior, the browser/code-paste fallback,
  and multi-tag UI entry still need manual confirmation. Intel UHD is unavailable
  on both machines; the proxy/software measurements above are not direct
  hardware-floor certification.

## Manual acceptance checks

Issue #2 remains open until these are performed and their results recorded:

1. Install Qt WebEngine (`sudo dnf install qt6-qtwebengine-devel` on Fedora),
   reconfigure and rebuild. The configure warning about embedded login must be
   gone. Run `./build/dekki`.
2. Choose **Log into Pixiv**. Confirm the real Pixiv page appears inside the app;
   log in using your account. Exercise any 2FA/captcha challenge presented. Test
   passkeys if the account uses them. Do not send credentials or callback codes
   to an agent or put them in screenshots/logs.
3. Search a known tag. Confirm a Deck opens with a first page of art, and hover
   counts descend in reading order (masonry places items in shortest columns).
   The header must say **First page**, never **Complete**.
4. Quit and restart. Confirm the saved Deck opens from the library, and the
   session restores without another login. Disconnect the network and confirm
   saved metadata remains browsable. Thumbnails depend on the current HTTP
   cache; durable offline-thumbnail guarantees are downstream work.
5. With a Japanese IBus engine active (Anthy on this machine), focus search,
   type romaji, convert kana to kanji with Space, then commit. Verify the first
   Enter commits composition without starting a search, and a subsequent Enter
   searches the committed Japanese tag. Repeat for a multi-tag combination.
6. Try **Trouble logging in?** and the browser/code-paste fallback using a newly
   started login. A rejected or expired code must leave saved Decks intact.
7. Record a changing-backdrop run on Intel UHD when available. The development
   machine has a Ryzen iGPU, not Intel UHD; neither its result nor a software
   run certifies the target hardware.

## Changing-backdrop probe

Generate the shared corpus first if necessary:

```sh
python3 .scratch/dekki-build/gen_assets.py
```

The probe uses the production shell and preview backdrop, 30 local artworks,
a temporary index, and fake credentials. It never contacts Pixiv or Secret
Service. It switches the selected artwork **four times per second**, and asks
for continuous rendering. The first two seconds are warmup. The blur layer uses
a 320-pixel-wide texture and asynchronously decoded previews. There are no
animations to queue; source changes can immediately replace the previous work.

Run on the low-end proxy, keeping the window visible:

```sh
QT_FORCE_STDERR_LOGGING=1 QSG_RHI_BACKEND=opengl DRI_PRIME=1 \
  ./build/visual_probe .scratch/dekki-build/assets 14 /tmp/dekki-backdrop.png
```

Software rendering, on an active Wayland display:

```sh
QT_FORCE_STDERR_LOGGING=1 QSG_RHI_BACKEND=opengl LIBGL_ALWAYS_SOFTWARE=1 \
  ./build/visual_probe .scratch/dekki-build/assets 14
```

If Wayland has no active output, an Xvfb run exercises the OpenGL effect path:

```sh
QT_FORCE_STDERR_LOGGING=1 QSG_RHI_BACKEND=opengl LIBGL_ALWAYS_SOFTWARE=1 \
  QT_QPA_PLATFORM=xcb xvfb-run -a -s '-screen 0 1400x900x24' \
  ./build/visual_probe .scratch/dekki-build/assets 14
```

Frame-swap intervals include presentation and event-loop scheduling; they are
not GPU execution timings. Occlusion, screen locking, and virtual-display vsync
change the results. A run with no rendered frames supplies no evidence.

Initial development measurements (2026-10-19):

| Run | Frames | Mean | p95 | p99 | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Wayland, `DRI_PRIME=1`, initial full-size blur texture | 2161 | 5.582 ms | 5.674 ms | 5.810 ms | 48.179 ms |
| Xvfb, llvmpipe, 320-pixel blur texture, Debug | 1796 | 6.841 ms | 7.136 ms | 8.686 ms | 31.116 ms |
| Xvfb, confirmed llvmpipe, 320-pixel blur texture, Release | 1214 | 6.806 ms | 7.107 ms | 8.702 ms | 9.485 ms |

The initial runs contain outliers above 16.67 ms; the final Release software
run stayed below that threshold for every sampled frame interval.
These are development probes, not a completed hardware-floor acceptance test.
The Wayland software attempt during a missing-output interval rendered no frames
and is excluded.

## Framework 13 revalidation (2026-10-19)

Fresh workstation, no build directory or assets copied. Hardware and session were
read from the machine, not inferred from the product name:

- Fedora Linux 44 Workstation, kernel 7.2.11.
- Framework Laptop 13 (AMD Ryzen AI 300 Series), board `FRANMGCP09`.
- AMD Ryzen AI 9 HX 370, 12 cores / 24 threads.
- AMD Radeon 890M (`1002:150e`, `radeonsi`, Mesa 26.2.4, OpenGL 4.6); one
  integrated GPU, so no `DRI_PRIME` selector was used.
- GNOME on Wayland (`wayland-0`).
- eDP-1 BOE NE135A1M-NY1, 2880x1920 at 120.000 Hz, VRR-capable, scale 2.0
  (logical 1440x960).
- Power: `tuned` profile `balanced-battery`, ACPI `platform_profile` `balanced`,
  AC offline, battery discharging. `powerprofilesctl` is not installed.

The missing development packages were `ninja-build`, `qt6-qtbase-devel`,
`qt6-qtdeclarative-devel`, and `qt6-qtwebengine-devel`; the machine already had
the Qt SQLite driver, Secret Service/gnome-keyring, IBus + Anthy, Noto CJK fonts,
and Python 3 + Pillow. Qt was 6.11.2. Release configure had no WebEngine warning.
Both CTest targets (`core`, `ui`) passed.

Live checks performed here:

- Embedded login used Google OAuth inside the app. Google's mobile 2FA approval
  completed without leaving the embedded browser. A captcha or passkey challenge
  was not presented.
- A live tag search created Deck `cat` with 30 works. Bookmark values descend
  from 1767, and the header reports **First page**, not Complete.
- Restarting the app restored the Deck and the Pixiv session without another
  login. The index file contains no credential material.
- Real IBus/Anthy composition passed for a single Japanese tag: entering romaji,
  converting with Space, and pressing Enter committed the composition without
  starting a search; a second Enter searched. The resulting Deck (`レゼ`) has 30
  works.
- The two-tag UI path is confirmed: `レゼ + チェンソーマン` produced Deck
  `チェンソーマン + レゼ` with 30 works. The core sorts the tags into canonical
  order. A second attempt, `cat + reze`, was submitted with a real Wayland
  Return keypress and correctly reported "No works found for these tags. No
  empty Deck was saved." The earlier failed attempt had left the combined text
  in the field without submitting it; the `+` syntax still needs discoverable UI.
- The **Trouble logging in?** fallback was exercised end to end with a
  deliberately invalid code: **Open Pixiv login** opened Pixiv's login page in
  the system browser (BrowserOS), the code was rejected, all Decks remained
  intact, and restarting restored the keyring session. A real expired callback
  code was not used: Pixiv's account chooser bounced back to `/login` behind
  reCAPTCHA, and the owner chose to skip that last case for #2.
- Observed while testing that path: a failed code submission clears the
  in-memory access token, so the header shows **Log in** until the next restart
  even though the refresh token remains and the Decks are untouched. This is
  non-destructive but worth tightening in #2 or a follow-up.

Performance runs used the committed probes, the default GPU, a visible window and
an awake display. Both used the 5,000-image corpus regenerated on this machine.

| Run | Frames | Mean | p50 | p95 | p99 | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Changing backdrop, 30 works, 30 s, battery | 3399 | 8.366 ms | 8.324 ms | 8.805 ms | 9.601 ms | 23.783 ms |
| 5,000-image scripted scroll, 30 s, battery | 3396 | 8.390 ms | 8.334 ms | 9.324 ms | 11.183 ms | 41.302 ms |

Renderer for both: `AMD Radeon 890M Graphics (radeonsi, strix1, ACO, DRM 3.64,
7.2.11-200.fc44.x86_64)`. The display budget is 8.33 ms at 120 Hz and 16.67 ms at
60 Hz; mean frame-swap intervals sat at the 120 Hz vsync interval, and p99 stayed
inside the 60 Hz budget. These are frame-swap intervals, not GPU execution times.

The plugged-in run was requested but skipped by the owner, so there is no AC
result on this workstation. The Radeon 890M is stronger than the Intel UHD
hardware floor; this is useful additional low-power evidence, not direct
hardware-floor certification. On 2026-10-19 the owner waived both direct Intel
UHD certification and the AC run for issue #2, and chose to skip the real
expired-callback case. Those three gaps are therefore explicit acceptance
waivers, not passing results.

With those waivers recorded, issue #2's walking-skeleton acceptance is complete:
login, ranked first-page Deck, persistence across restart, real IBus/Anthy
composition, two-tag Deck, and non-destructive fallback rejection have all been
exercised on this workstation.

## Crawler validation (2026-10-19)

`core_test` now covers the crawler through the public transport seam:

- **Past the offset cap:** a scripted tag with 5,000 works in the initial window
  splits into date windows and enumerates 5,600 unique works. Overlapping child
  pages are de-duplicated by `illust_id`; the test asserts the shared work count,
  not the sum of pages.
- **Known hole:** a page whose `next_url` skips an offset produces an explicit
  gap and the Deck finishes as **Partial**, never Complete.
- **Resume:** a crawl is destroyed after two saved pages, reopened against the
  same SQLite file, and `resume()` continues from the persisted `next_offset`
  rather than page zero.
- **Rate limit:** a 429 on a later page pauses the same window and retries it
  after the configured backoff without losing the already-saved page.
- **No per-work calls:** every request in the large-tag test is
  `/v1/search/illust`; no detail or AJAX endpoint is used, and bookmarks ride
  along with each listing.

Live resume check on the Framework 13: Deck `チェンソーマン + レゼ` was indexing
at 331 works with `next_offset=330`. The app was killed and restarted; it resumed
at the same window and reached 391 works (`next_offset=390`) without duplicating
the first 330. It later reached 601 works (`next_offset=600`). The app was then
stopped, leaving the Deck honestly **Indexing**; no completion is claimed for
that tag yet.

## Image pipeline validation (2026-10-19)

The grid no longer loads CDN URLs directly. QML requests
`image://dekki/<kind>/<workId>` and an asynchronous provider resolves the work to
its stored source, hands the fetch to `ImageCache` on the main thread, and decodes
at the requested render size. `core_test` drives the pipeline through the fake
transport with real temporary SQLite and image files:

- **One fetch per asset:** two simultaneous requests for the same thumbnail share
  one transport request; a later request is served from disk with no network
  call, including after the cache is closed and reopened.
- **Tiers are separate:** the stored grid source (`medium`) and full-resolution
  source (`large`) occupy different cache entries; avatars have their own tier
  and never produce a palette.
- **Palette once:** a solid red thumbnail yields a dominant red palette exactly
  once. Reopening the cache does not re-emit or re-decode it. The crawler test
  confirms `works` metadata carries `thumbnail`, `full`, and `avatar` URLs.
- **Palette storage:** `savePalette` writes a work's colours into the index,
  refuses to overwrite an existing palette, and the palette survives reopening
  the database.
- **LRU cap:** with a cap of exactly three files, inserting a fourth evicts the
  least-recently-used entry; touching an entry promotes it so the next arrival
  evicts a different one. `usedBytes()` never exceeds the configured cap.
- **Determinism:** palette extraction is stable across runs and ignores fully
  transparent pixels.

`ui_test` renders the real QML grid against locally generated image bytes. It
waits for the palette to reach the index and asserts that every image request
during grid rendering targets a `medium` CDN URL; no `_master1200` (large) URL is
fetched. The offscreen application smoke run starts and exits cleanly with the
provider registered. These checks use the fake transport; a live CDN fetch
depends on the owner's Pixiv session and was not performed by the agent.

## Art-first shell validation (2026-10-19)

`ui_test` asserts the structural contract, not just that the app runs:

- After search, the Deck `Flickable` is the full window size (width and height
  equal the window), so no reserved chrome area remains.
- The R-18 chip exists inside the Deck and `Controller.showR18` starts `false`.
- The existing keyboard paths still pass: IME commit + Enter searches, clicking
  a card opens the zoom, `→` moves works, `Esc` closes the zoom and returns Home.

`core_test` covers the SFW default: a two-work page containing one
`x_restrict=1`/`sanity_level=6` work stores both, but `works(deck)` returns only
the SFW work and `works(deck, true)` returns both with `r18` set.

Visual checks used the real shell through `visual_probe` with the generated
corpus on Xvfb + llvmpipe. Home renders one cover-art Deck tile centred in the
quiet surface, with the search field, wordmark and window controls floating
above it. Deck view shows art from edge to edge, with the header and chips as an
overlay that hides on scroll-down and returns on scroll-up or top-edge hover.
The empty state is centred and designed. Both schemes were checked:
`GTK_THEME=Adwaita:dark` produced the dark default (`#0c0c0c` base, light ink),
and the normal session produced light mode. No reserved sidebar or full-width
chrome bar appears in any view.

Known limits of this frame, left to their own tickets: the sort chip is a
placeholder until #6, actions are still hover/count only until #12, the overlay
hides on scroll direction rather than an idle timer, and the zoom still reads
the thumbnail tier until #10 adds the progressive full-resolution swap.

## Freshness validation (2026-10-19)

`core_test` covers the streaming and catch-up behaviour through the transport
seam:

- **Streaming:** a two-page crawl with a small pacing delay emits progress after
  the first page while the Deck is still indexing. Works are present before the
  crawl finishes, and the final list is ordered by bookmark count.
- **Shallow refresh:** after a completed Deck is viewed, a refresh queries with
  `start_date` equal to the newest stored `create_date`. It inserts one new
  work, updates the known work that also appears, continues to the next page
  while new IDs are found, and stops on the first page containing only known
  IDs. The recorded request offsets are `0` then `2`; no detail/AJAX endpoint is
  used.
- **New since last visit:** `markDeckViewed` records a strictly monotonic
  timestamp, so a work inserted immediately afterwards is counted. `newCount`
  reports 1, and the new work's `firstSeen` is later than `lastViewedAt`. A
  second catch-up makes one request, inserts nothing, and emits `new` = 0.
- **Launch catch-up:** two settled Decks are queued through `refreshAll`; each
  makes exactly one shallow request and both keep their stored works.

The shell binds the result: an open Deck reloads its works on every refresh,
`isNew` is derived per work from `firstSeen > lastViewedAt`, and the header shows
*"N new since your last visit"* with a small `NEW` badge on the cards. A
brand-new Deck has no previous visit, so it shows no badges.

## Ambient theming validation (2026-10-19)

The ambient never touches an image at render time. It reads the palettes already
stored by the image pipeline and blends them:

- **Core:** `blendPalettes` averages the i-th colour of every visible palette,
  so dominant colours dominate. `core_test` checks two palettes averaging to a
  known colour, a single palette passing through unchanged, and empty input
  returning nothing.
- **Which art:** Home uses the cover palettes of its Deck tiles; Deck view uses
  the palettes of the cards currently intersecting the viewport (found by
  binary search over the packed positions); the zoom uses the opened work's
  palette. Updates are scheduled by a single 250 ms settle timer, never on a
  frame, and colours crossfade over 1.4 s.
- **Compositing:** three gradient stops on a 128×128 `layer.textureSize`, at 30%
  opacity, with a radial vignette, above the true-neutral base. When there is no
  art the layer is invisible.
- **Accent fallback:** `DEKKI_AMBIENT=accent` / `off` / `full` overrides the
  mode. In `auto`, a `FrameAnimation` samples 120 frames; if the mean exceeds
  16.67 ms the gradient drops out and the art-derived colour remains as the
  focus accent. This is one-way for the session.
- **UI test:** after the three-work Deck renders, `ambientColors` is non-empty
  and `ambientMode` is `full`. Opening the blue work makes the ambient bluer
  than it is red; moving to the red work reverses that, proving the bloom
  follows the opened artwork.

Renderer probe on Xvfb + llvmpipe, 8 s each, with the probe changing artwork
four times per second:

| Run | Frames | Mean | p95 | p99 | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ambient full | 830 | 7.182 ms | 10.192 ms | 11.787 ms | 50.443 ms |
| Ambient off | 701 | 8.283 ms | 9.551 ms | 11.627 ms | 43.738 ms |
| Accent forced | 453 | 8.353 ms | 9.329 ms | 11.610 ms | 45.181 ms |

The full run was not slower than the off run; the differences are run-to-run
noise on software rendering, and all p99 values stayed inside the 60 Hz budget.
This is a pessimistic proxy, **not** Intel UHD certification (no Intel UHD
machine is available). Automatic degradation is implemented but was verified
only through the forced modes, not by deterministically overrunning the detector
in a test.
## Deck grid validation (2026-10-19)

The grid is windowed: the packed masonry positions are searched with a binary
search for the cards intersecting the viewport plus a 700 px overscan, and only
those delegate indices are instantiated. The model carries indices, so palette
or metadata updates refresh existing delegates in place instead of recreating
them (a rebuild during a drag was the only failure the first drag test found).

- **5,000 cards:** `ui_test` loads a 5,000-work Deck and asserts that fewer than
  100 `artworkCard*` items exist. It also checks the first card directly.
- **True aspect:** a regular 600×900 work keeps a 0.667 width/height ratio.
- **Ultra-tall:** a 100×1000 work is capped at 580 px tall and rendered 58 px
  wide, preserving its 0.1 ratio; it is never cropped and carries a small `↕`
  marker. Masonry still allocates the full column width for vertical flow.
- **Custom order:** `core_test` drops the oldest card in front of the top-ranked
  one, verifies the Deck flips to `custom`, the order survives reopening the
  index, and a later refresh appends the new work after the manual order rather
  than re-sorting it. `ui_test` performs a real pointer drag from the last card
  to the first and verifies the stored order.
- **Overlay chrome:** the Deck `Flickable` remains exactly the window size; the
  header and chips are overlays.

Frame-budget certification on Intel UHD is not available on this machine. The
5,000-card spike measured ≈8.39 ms mean frame-swap intervals on the Ryzen iGPU
and ≈5.6 ms in the original stack spike; this implementation additionally bounds
the live delegate count. Treat those as proxies, not target-hardware proof.

## Card zoom validation (2026-10-19)

The zoom is now a card-shaped frame that lifts from the clicked slot to the
centred almost-full-view rectangle, with the ambient bloom following the opened
work. `Esc` and click-outside reverse the same animation to the stored slot;
`→` / `←` / `l` / `h` change works and `↓` / `↑` / `j` / `k` change pages. The
frame stays fixed while works or pages change.

Automated evidence (Release build; `core_test` 24 cases and `ui_test` passing):

- **Tag metadata:** `core_test` drives a response containing
  `tags[].name` / `translated_name` and asserts both survive into the stored
  work JSON alongside `page_count`, without any schema change or extra request.
- **Page URL derivation:** `core_test` checks `_p0` → `_p1` / `_p12` for both the
  thumbnail and full URL forms, that page zero and pattern-less URLs are
  unchanged, and that an empty source stays empty.
- **Progressive tiers:** `ui_test` delays the full-resolution fixture response by
  1200 ms. Immediately after the click the thumbnail layer is `Ready` and the
  full layer is still loading; it then reaches `Ready` in the same fixed frame.
  The QML sources are `image://dekki/thumb/303` and
  `image://dekki/full/303` on the first page.
- **Pages in place:** the two-page work opens on `1 / 2`; `↓` changes both image
  sources to `_p1` and the indicator to `2 / 2` while the frame geometry is
  unchanged; `k` returns to page 0. The indicator is hidden for single-page
  works.
- **Works and return:** `→`, `h`, and `l` move the selection, resetting the page
  to zero. `Esc` sets the selection to `-1` immediately and the overlay hides
  only after the reverse animation has returned the frame to the slot; a click
  outside does the same, and a second `Esc` returns to the library.

Motion degrades to an instant change when `DEKKI_REDUCED_MOTION=1`/`true`/
`yes`/`on` or `DEKKI_MOTION=off`/`instant` is set, and automatically when the
existing ambient `FrameAnimation` probe has marked the hardware as weak. Qt
6.11 has no portable reduced-motion property in QML, so the environment
override is the explicit signal; the automatic path reuses the ambient
degradation flag.

Limitations: the reverse animation returns to the slot of the card that opened
the zoom even if `←`/`→` moved to another work first. Tag metadata only covers
newly crawled or refreshed works; existing databases keep their stored JSON
until the Deck next catches up. The transition was exercised under the offscreen
software backend, not measured on Intel UHD. Work navigation was an instant swap
in #10; #11 adds the lateral pass below.

## Motion validation (2026-10-19)

Motion is QML-only. The deal, the lateral pass, and live arrivals share the
existing `motionInstant` degradation path (`DEKKI_REDUCED_MOTION` /
`DEKKI_MOTION=off|instant`, or the ambient frame probe marking the hardware as
weak).

- **Deal:** entering a Deck arms a deal that starts once the packed arrangement
  exists. Only cards intersecting the first viewport get a stagger stage; cards
  in the overscan/off-screen window keep `dealPhase` = 1 and are simply present.
  A Complete Deck uses a longer, wider travel (820 ms, 30 px, 12% scale inset);
  Indexing/Partial uses 640 ms, 16 px, 5%. No 3D and no overshoot anywhere.
- **Interruption:** a user scroll (`contentY` moved away from the deal's base),
  `movementStarted`, a card click, a drag start, or a navigation/`Esc`/`Home`
  shortcut stops the animation and sets every card to its final phase at once.
- **Live arrivals:** while a Deck is open and settled, new work IDs observed
  through the controller's change signal get a quieter 520 ms settle plus an
  accent edge. The grid is never re-dealt; `dealActive` stays false.
- **Lateral pass:** `←`/`→` (and `h`/`l`) capture the outgoing work, swap the
  content immediately, and slide the outgoing art out/dim while the incoming
  art slides in with a 2.5% depth scale. Both transform inside the fixed
  `zoomFrame`; width, height, x, and y do not change.
- **Reduced motion / weak hardware:** the deal completes in the same frame, the
  zoom frame opens instantly with a 140 ms scrim/backdrop bloom, and lateral
  passes are instant.

Automated evidence (Release build; `core_test` 24 cases and `ui_test` 8 cases
pass under `QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software`):

- **Deal settles:** a 60-work Deck is opened with the deal stretched to 2500 ms
  through the test-only `dealDurationOverride`. While it runs, at least one
  overscan card below the viewport already has `dealPhase` = 1. After it
  finishes, every instantiated card has `dealPhase` = 1 and its `x`/`y` exactly
  equal its packed position.
- **Interruption:** with a 4000 ms deal, changing `contentY` (the same path a
  scroll uses) sets `dealActive` false, `dealInterrupted` true, and every
  instantiated card's `dealPhase` to 1.
- **Lateral pass:** with the pass stretched to 2500 ms, `→` changes `selected`
  immediately, `passActive` becomes true, and the frame rectangle is identical
  before, during, and after the pass. The title becomes the next work.
- **Live arrivals:** a second search for the same tag adds two works while the
  Deck stays open; `artworks` grows from 6 to 8, `dealActive` stays false, and
  `liveActive` turns on, proving a quiet settle rather than a re-deal.
- **Reduced motion:** a dedicated test sets `DEKKI_MOTION=off` before the
  controller is constructed. Opening the Deck leaves `dealActive` false with
  every card at phase 1 and full opacity; clicking a card opens the frame
  expanded, and `→` changes the work without a pass.

Limitations: this is software-rendered offscreen evidence, not an Intel UHD
frame measurement. The deal's timing is asserted through its final state and
interruption flags, not by sampling frames, so it is stable but does not prove
a specific frame cadence. Live arrivals are exercised through a repeated search
rather than a live Pixiv crawl. The Home cover-lift half of the design's deal
prose is still absent; only the Deck-side deal plays.

## Home library validation (2026-10-19)

The remaining library acceptance work — pinning and sorting — is exercised
through real temporary SQLite databases and the fake transport:

- **Legacy migration:** a database created with the pre-pin `decks` schema opens,
  keeps its Deck, reports it unpinned, and accepts a pin. The new `settings`
  table is created by the same open.
- **Pin persistence:** `core_test` creates three Decks, pins the oldest, and
  checks it moves ahead of newer Decks. Unpinning restores the Recent order, and
  a pin made before closing the core is still first after reopening the same
  database.
- **Sort modes:** the default is Recent (newest Deck first). Name sorts by the
  Deck name, Works sorts by linked-work count, and both keep pinned Decks first.
  The chosen mode is stored in SQLite and survives reopening the core rather than
  living in `QSettings`.
- **UI seam:** `ui_test` pins a Deck through the controller, confirms the tile
  model order puts it first, verifies the pinned tile's Unpin affordance is
  visible, clicks the Home sort control and observes its menu open, and checks
  the control's label follows a persisted preference change. The existing
  search, IME, open, ambient, navigation, and back/`Esc` checks still pass.

```sh
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 4
ctest --test-dir build --output-on-failure
```

Both CTest targets passed on Fedora 44 with Qt 6.11.2. The UI test ran under
`QT_QPA_PLATFORM=offscreen` and `QT_QUICK_BACKEND=software`, including with
`QT_FATAL_WARNINGS=1`, so no QML warnings were emitted.

The pin control is a small overlay button revealed on tile hover/focus and kept
visible while pinned. It exposes checked/unchecked accessibility state and an
Unpin name. Sorting uses a floating chip below the search field, not a chrome
bar; the menu is reachable with Tab, Enter/Space, and arrow keys. Pinned state
and sort mode are per-index-database settings, so test runs and worktrees stay
self-contained.

## #13 offline download validation (2026-10-19)

The offline half of #13 adds a per-Deck **Make available offline** action. It
walks the Deck's works sequentially through the existing `ImageCache` transport:
grid thumbnail first, then every full-resolution page, remaining thumbnail pages
and the artist avatar. One asset is in flight at a time, so a download does not
open a second fetch path or invite a CDN rate limit. The Deck remains usable
while it runs; the chip reports `downloading`, `paused` or `available offline`,
and a two-pixel progress line lives inside the existing overlay chrome.

Persistence and protection:

- `decks.downloaded` is a migrated SQLite column (`INTEGER NOT NULL DEFAULT 0`).
  A pre-existing index gains it without losing Decks, works, pins or sort state.
- `DeckCore::downloadedWorkIds()` returns the union of works in downloaded Decks;
  `Controller` unions that with `keptWorkIds()` (and with the in-progress
  download's work IDs) before calling `ImageCache::setProtectedWorkIds`.
  Protection is re-seeded in the `Controller` constructor and after Keep, Deck
  download, progress, finish and refresh changes.
- **Cap trade-off:** when Kept/downloaded art alone exceeds the cap, the cap is
  exceeded deliberately, matching the #15 Keep decision. LRU still evicts every
  unprotected row first.

Automated evidence (Release build, Qt 6.11.2, Fedora 44; UI tests under
`QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software`, also with
`QT_FATAL_WARNINGS=1`):

- `core_test::downloadedDecksPersistAndExposeTheirWorksForProtection` marks a
  Deck downloaded, checks the change signal and the three-work ID set, reopens
  the same index, confirms the flag and IDs survived, then removes the mark
  without touching the works. The legacy-schema test confirms a pre-download
  database migrates and accepts the flag.
- `ui_test::downloadedDeckBrowsesOfflineFromDisk` completes a three-work Deck,
  downloads it, and asserts every grid thumbnail is on disk. It then sets the
  cache cap to **1 byte** and confirms the downloaded thumbnails are all still
  present (`usedBytes() > capacityBytes()`), proving the pin beats LRU.
- The same test sets the fake transport to **network failure**, clears its image
  request log, closes and reopens the Deck, and asserts each grid `Image`
  reaches `Ready`, the zoom's full-resolution `Image` reaches `Ready`, and
  `imageRequests` stays empty. No successful network request is needed to browse
  a downloaded Deck; the index and already-cached art are enough.
- `ui_test::downloadedDeckProtectionIsReseededAtStartup` downloads a Deck, tears
  down the core/cache/controller, constructs a fresh process-equivalent set over
  the same files, shrinks the cap to 1 byte and confirms every downloaded
  thumbnail survived. This exercises persisted-state seeding at startup rather
  than protection held only in memory.
- `ui_test::deckDownloadPausesOnNetworkFailureAndResumes` lets one download
  request through, then drops the CDN. The download enters `paused` (not
  downloaded), emits one failure, keeps all five works in the index and leaves
  cached bytes on disk. Reconnecting and invoking download again resumes the
  same queue and finishes with `done == total == 5`.

Limitations: the sequential queue is driven by event-loop turns after each
completion, so it inherits the production image transport's own pacing but does
not add an independent rate limiter. Works that arrive after a Deck was marked
downloaded are protected but are not fetched automatically; the next download
pass (or normal viewing) caches them. The automated checks use the fake transport
and local image bytes, not a live Pixiv account or the live CDN.

## Scope of this build

Search starts a resumable date-window crawl. It walks past Pixiv's offset cap by
splitting windows, de-dupes by `illust_id`, records detected gaps as **Partial**,
and commits each window's `next_offset` before requesting the next page. A
Deck's stored works are shared by ID and joined to the Deck; searching the same
tag refreshes/merges without creating a duplicate. The header reports
**Indexing**, **Complete**, or **Partial** with the live work count. Thumbnails
and avatars are fetched at render size and cached under an LRU cap; palettes are
extracted once and stored with the work.

There is no multi-Deck crawl queue, autocomplete, Keep actions, same-artist
rail, or packaging yet. The zoom reads the full-resolution tier progressively,
walks pages in place, and passes laterally between works; opening a Deck deals
the first screenful in. Custom ordering and the hover/context actions remain in
the downstream tickets.

## Moving to another workstation / Framework 13

Do a fresh dependency check rather than copying this machine's build directory.
Identify the distribution and Qt version first. CMake checks the development
modules; a successful compile does not prove the runtime SQLite driver, Secret
Service, Japanese input engine, or Qt Wayland plugin is available.

```sh
cat /etc/os-release
cmake --version
c++ --version
command -v ninja secret-tool ibus
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure
```

Required: Qt 6.8+ Core/Network/Sql/Quick/QuickControls2, Qt Test for tests,
WebEngineQuick for embedded login, the Qt SQLite runtime driver, an active
Secret Service/keyring, and a Qt platform plugin for the desktop session.
Python 3 plus Pillow is needed to regenerate the benchmark corpus. CJK fonts
and a configured Japanese IME are needed for the real composition check.
Xvfb is optional and only useful for the separate software-rendering probe.
Use the workstation's package manager to resolve missing packages; do not assume
Fedora package names on another distribution. On Fedora, the extra WebEngine
package used here was `qt6-qtwebengine-devel`.

A new machine needs its own Pixiv login; the refresh token is deliberately not
in Git. The Deck index and generated assets are not transported by a push either.
Never copy token values into the handoff or a shell command.

The Framework 13 is useful additional low-power hardware, but identify its actual
CPU/GPU before describing it as a proxy. Do not force `DRI_PRIME=1` there: that
selector was specific to the original dual-GPU desktop. Start on the laptop's
default GPU, with the window visible and the display awake:

```sh
python3 .scratch/dekki-build/gen_assets.py
QT_FORCE_STDERR_LOGGING=1 QSG_RHI_BACKEND=opengl \
  ./build/visual_probe .scratch/dekki-build/assets 30
```

Record the printed renderer, resolution/scaling, refresh rate, power profile,
AC/battery state, and frame counts/percentiles/max. Run once plugged in and once
in the normal battery profile. Compare with the display's frame budget; 60 Hz
is 16.67 ms. Use the separate 5,000-image scrolling spike from `README.md` to
exercise grid virtualization: the walking skeleton's probe only loads 30 works.
Do not treat the 30-work backdrop result as a large-library scrolling result.

If source changes cause visible stalls, separate image decode/upload from effect
cost before changing the design. Keep any performance changes scoped to measured
problems, and preserve uncropped artwork and honest first-page/completeness state.

## Settings and session controls (#14, 2026-10-19)

Release configure/build and both CTest targets pass on the Framework 13 with
Qt 6.11.2. Tests first failed for missing logout/expiry and settings APIs, then
passed after implementation. Session tests cover keyring-token removal on logout,
non-destructive expiry and ignoring an older in-flight token response. Settings
persist cache capacity, effect override and default sort in a separate INI file;
invalid values are rejected. The QML interaction test opens Settings, checks all
four default sort orders on known dates/views, then exercises the existing
search/preview navigation. Test configuration is isolated in a temporary directory.

The first restore opens login automatically for an empty, unsigned-in library.
A per-data-directory process lock prevents duplicate application windows. Low
effects removes the existing blurred preview backdrop. Cache changes apply
immediately; no credentials are written to settings. Manual real-keyring logout,
visual desktop settings inspection, and distributable checks are separate from
these fake-vault/offscreen checks. New/old date and view sorts use listing metadata;
older stored records missing those fields retain deterministic ID tie-breaking
until refreshed. Additional sorts remain the grid ticket's scope.

## Parallel search, failure recovery, settings and packaging (#7, #13, #14)

The parallel branch was reconciled onto the authoritative shallow-freshness
implementation (`afcb40a`) and cached-palette theming (`24c72d6`). It retains
`refresh`, `refreshAll`, `deckRefreshed`, monotonic `firstSeen` timestamps and
SFW filtering. The earlier parallel #5 implementation was discarded rather
than adding a second freshness engine.

New transport-seam regression checks cover:

- Debounced autocomplete, tag-wide count ordering, stale-response suppression,
  rate-limit cooldown, persisted canonical recents and offline existing Decks.
- Foreground new-tag searches interrupt both startup crawl and shallow refresh,
  reject stale completions, then resume saved work and queued refreshes.
- Network loss, 5xx and 429 retry the same page; permanent HTTP errors stop.
  Refresh retries use the same policy. Expiry requests non-destructive login.
- Pause/logout clears both engines' bearer tokens and queue, preserves saved
  offsets and invalidates pending replies, retry timers and suggestions.
- Logout clears the fake vault, expiry retains its refresh token, and an older
  token exchange cannot recreate a session after expiry.

Critical QML checks cover keyboard completion of combined tags, search/preview
navigation, an offline restart with cached thumbnails and full art requiring
zero network calls, logout during indexing, expiry/cancel with the library
intact, SFW default, full-window grid dimensions, Settings and preference
persistence, and all four default sort orders. A new Deck has no prior visit
and therefore no NEW badge, matching the landed #5 behavior. Pointer tests
click exposed artwork below the overlay header. Settings and the Deck frame
were visually inspected using offscreen software snapshots at 1220 x 820.

A live, unauthenticated request to the production count endpoint for `cat`
returned HTTP 200, `error:false`, and `body.illustManga.total:35616` on
2026-10-19. These counts reflect public visibility; signed-in autocomplete and
account-specific content visibility have not been manually exercised.

**Offline limit:** indexed metadata and cached images remain available offline.
Never-fetched or LRU-evicted images require network. Whole-Deck download/pinning
is still absent; this is not proof that every image in an arbitrary fully
indexed Deck is present offline. #13 must retain that acceptance gap.

Packaging recipes and exact dependency locks are in `packaging/README.md`.
Flatpak uses the pinned KDE runtime/SDK and Qt WebEngine BaseApp, includes
`secret-tool`, and grants Secret Service access. The AppImage bundles Qt QML,
WebEngine resources/helpers, platform plugins and `secret-tool`; its Fedora 44
build ABI is explicit. Patchelf 0.19.2 avoids corrupting Fedora RELR relocations.
Flatpak staging stays on the project filesystem. Initial bundle checks isolated files but could still reach the owner's Secret
Service; they did not inspect or log secret values. Corrected checks use a
private D-Bus with no service activation directories, preventing access to the
owner's keyring. Interactive packaged login, real-keyring logout,
GPU performance and cross-distro AppImage ABI compatibility are not certified
by offscreen tests.

Final reconciled Release build and both CTest suites pass on Qt 6.11.2.
The Settings interaction also confirms that Low effects selects accent-only
ambient mode and that a changed cache limit applies immediately to ImageCache.
A final regression first observed three requests instead of two when a saved
Deck search opened its view; queuing the refresh before emitting `deckReady`
now avoids that duplicate request. Full suites pass after the fix. No hardware
frame-budget run was repeated for these changes.

Distribution evidence: both recipes built from `b3970b0`. The 95,571,232-byte
Flatpak and 243,902,968-byte AppImage each stayed alive for 12 seconds with
isolated data/config/cache. The Flatpak bundle's imported OSTree commit matched
the smoke-tested export. Its headless test used deployed network/session-bus
permissions and a test-only Chromium `--disable-gpu` flag; headless context and
absent system-bus warnings are expected. The AppImage test disabled host
AppImageLauncher integration. No release was published.

The subsequent merge of upstream grid virtualization/Custom order (`bb55051`)
was checked again with the full native Release suites, including 5,000-work
virtualization and pointer drag. Custom order takes precedence over the default
sort, including after preference/filter changes. The generated distribution
artifacts above predate subsequent upstream feature
merges; recipes build the current source when rerun.


Keyring-isolated reruns: the same AppImage and Flatpak exports each stayed alive
for 12 seconds on a private D-Bus without Secret Service or service activation.
Flatpak needed test-only `QTWEBENGINE_DISABLE_SANDBOX=1` because that private bus
also lacks the Flatpak child-process portal. Normal-sandbox launch passed on
the earlier deployed session bus, but that run did not isolate the keyring.
Neither override is shipped in package recipes. These checks establish startup,
not interactive login. Task-created AppImageLauncher integration, the test
Flatpak installation and its temporary remote were removed; app data and build
SDK/runtime installations were preserved.

After merging upstream progressive zoom (`7b7f959`) and its test-harness fix,
the Release build and both CTest suites pass again (7.54 s total). Suggestions,
Settings, Custom order and the progressive page reader coexist in the same
shell; only the upstream engine is used for each feature.

Final compatibility check after Home pinning/sorting (`b6eaa31`): both Release
CTest suites pass (9.67 s), including the combined Home and session-expiry path.

Final reconciliation with actions/Keep/palette, ambient, cache protection and
the reconciled reader (`13dda71`): both Release CTest suites pass again. The
standards/spec review was rerun; its findings drove three fixes: a new Deck now
takes the settings default sort while an open Deck keeps its own stored sort,
Low effects forces instant motion as well as accent-only ambient, and dead
Escape branches were removed. Autocomplete work counts remain best-effort: they
come from the public artwork-count endpoint and are filled asynchronously, so
offline/rate-limited sessions show "count unavailable"; the counts reflect
public visibility rather than the Deck's SFW filter. This is a recorded
limitation, not a claim of exact filtered totals.

Distribution artifacts were rebuilt from `13dda71` and then again from the final
tree (`3a90b21`, after #13 offline downloads and the #15 hardening fixes):
Flatpak 95,604,112 bytes and AppImage 243,943,928 bytes. Desktop and AppStream
metadata validate (only the optional developer-info notice). The final Flatpak
installed and stayed alive for 10 seconds headless; the final AppImage ran for
5.3 s with `DEKKI_SECONDS=4` and exited 0. These checks establish startup and
metadata, not interactive login or GPU rendering.
## Actions, Keep & ⌘K palette validation (2026-10-19)

Issue #12 adds the hover/right-click action row, the shared Keep flag with its
per-Deck filter, app-wide keyboard navigation, a `?` cheat sheet, and a ⌘K
palette that reaches Decks, tag search and the four work actions.

### Automated checks

```sh
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 4
ctest --test-dir build --output-on-failure
```

Result: `core` and `ui` both pass (`100% tests passed, 0 failed`).

**Core evidence.** `core_test::keptFlagIsSharedAcrossDecksAndFiltersEachDeck`
indexes two Decks whose pages share work `1`. Keeping `1` once marks it kept in
both Decks (`works(deck, false, true)` returns only that work in each), proves
the flag survives reopening the SQLite file in a new `DeckCore`, and shows that
unkeeping removes it from the filter while leaving both Deck links intact. The
schema migrates older walking-skeleton databases by adding `works.kept`
(`INTEGER NOT NULL DEFAULT 0`); no existing row is rewritten.

**UI evidence.** `ui_test::actionsKeepPaletteAndCheatSheet` drives the real QML
shell with the fake transport, in-process clipboard and local images:

- Hover state exposes `cardActions0` and all four named actions. The offscreen
  QPA platform does not synthesize compositor hover, so the test sets the same
  `hoveredCard` property the card's hover handler writes, then asserts the row
  is visible. This is a test seam, not a substitute for a manual hover check.
- Copy link puts `https://www.pixiv.net/artworks/303` on
  `QGuiApplication::clipboard()` without spawning a process.
- Right-click sets the context work and opens the four-item menu.
- Keep through the hovering star marks work `303`; the **Show kept** chip
  filters the Deck to exactly that work.
- `Ctrl+K` opens the palette, matching the Deck name and jumping into it; a
  `copy` query plus Down/Enter runs the current work's **Copy link** action, and
  a `newtag` query runs the existing tag search and opens the new Deck. The
  palette reports its activated kind (`copy`, then `search`) in the test.
- `?` shows the cheat sheet and `Esc` hides it; `G` / `g` move the keyboard
  focus to the last / first card and `Enter` opens it in the zoom.
- `ui_test::controllerFetchesFullArtAndSavesItAtomically` requests a download
  through `Controller`, verifies only the `_master1200` full tier is fetched,
  and saves it to a suffix-less path through `QSaveFile`; the resulting `.jpg`
  exists and is non-empty.

### Manual checks still worth doing

- Hover on real hardware (X11/Wayland) and a right-click menu near screen edges.
- A complete Download through the native `FileDialog`: choose a path and confirm
  the saved file opens. The automated suite already exercises the asynchronous
  full-tier fetch and the `QSaveFile` copy, but not the platform dialog.
- Real IBus composition in the palette field (`inputMethodComposing` guards
  Enter) and the `?` key on a JIS layout.
- Intel UHD remains unavailable; nothing here adds per-frame work, but this is
  not hardware-floor certification.

### Scope notes

Keep is shared per work and survives reopening the index. Deleting a Deck has no
UI in this build, so "Keep survives Deck deletion" is not exercised here; the
shared `works` row already holds the flag independently of `deck_works`. Custom
manual order and grid virtualization remain issue #6, and the zoom was not
rewritten.

# #15 cache protection validation

Cache eviction now consults the Keep set. `ImageCache` stores the owning
`work_id` on every metadata row (avatars use `0`, meaning no owner), and
`DeckCore::keptWorkIds()` supplies the protected set. `Controller` seeds it at
construction and refreshes it from the `DeckCore::keptChanged` signal, so
startup and every Keep toggle stay in sync. Existing cache databases are
upgraded in place with `ALTER TABLE entries ADD COLUMN work_id INTEGER NOT NULL
DEFAULT 0`; rows written before this change have no known owner, so they remain
evictable until a later request touches them with a work id.

**Cap-versus-Keep trade-off.** The LRU pass skips protected rows and keeps
walking to unprotected ones. If protected files alone exceed the byte cap, the
eviction loop runs out of eligible rows and the cache deliberately stays over
budget. Kept art is never purged to honour the cap; the owner can clear Keep or
delete the Deck to make the files evictable again. Unkeeping triggers an
immediate eviction pass, so the store returns under budget as soon as enough
unprotected rows exist.

**Core evidence.** `core_test::imageCacheNeverEvictsKeptWorks` caches two works
and an avatar, protects the oldest work, then shrinks the cap and inserts newer
images. It asserts the protected file survives while the unprotected
least-recently-used rows are evicted, that unkeeping it makes it the next
victim, and that a cap smaller than the protected file is exceeded rather than
purging it. `core_test::imageCacheMigratesMetadataWithoutWorkId` builds a
pre-`work_id` cache database, reopens it through `ImageCache`, confirms the
legacy row still counts toward usage, stores a new image, and verifies the
`work_id` column was added. The existing Keep test also checks
`DeckCore::keptWorkIds()` across a reopen and after unkeeping.

**Integration evidence.**
`ui_test::controllerKeepsKeptArtOutOfCacheEviction` indexes a Deck, caches three
thumbnails, keeps work `100` through `Controller::setKept`, shrinks the cap, and
inserts more art. The oldest Kept file survives; unkeeping through the
Controller makes it the next eviction. This exercises the Core → Controller →
ImageCache wiring without loading QML.

**Not covered here.** Deck deletion/purge UX (no UI in this build), explicit
"download this Deck", and settings packaging (#14) are untouched. Old cache rows
cannot be retroactively attributed to works until they are requested again.


# Animation/runtime comparison — 2026-10-20

Production implementation is unchanged. Independent native Qt Quick, Flutter,
React/Motion Electron, React/Motion Tauri and GPUI CE/motion prototypes use a
shared generated 5,000-work corpus. Each has completed release/native functional
stress; correction passes and precise parity exceptions are recorded in candidate
RESULTS files. Shared fixture validation, Python syntax and launcher shell syntax
checks pass. No production regression test claim follows from isolated prototypes.

See [integrated evidence](../prototypes/animation-comparison/EVIDENCE.md) and
[launch guide](../../prototypes/animation-comparison/README.md). The AMD host,
compositor-assigned unequal viewports and other active workloads prevent a fair
performance verdict. Owner feel review and Intel UHD certification remain pending;
no stack replacement is selected.
