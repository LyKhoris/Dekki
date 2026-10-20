# Hardening audit — issue #15

> Audit/measurement plus the low-risk hardening fixes it uncovered. This
> document is the evidence pack for #15; the whole-build two-axis review and
> retro are recorded in `docs/development/retro.md`.

Date: 2026-10-19
Branch: `audit/15-hardening`, based on `main` at `60f996d`; fixes on top are
noted in §4.4 and §5.5.
Governing sources: `AGENTS.md`, `DESIGN.md` (Standing Constraints, hardware
floor, cache/offline, shell), `.scratch/dekki-build/spec.md`, `README.md`,
current `qml/Main.qml`, `src/core/deckcore.*`, `src/core/imagecache.*`,
`src/ui/controller.*`, `tests/visual_probe.cpp`, `tests/ui_test.cpp`.

## 1. What was added

| File | Purpose |
|---|---|
| `tests/scroll_bench.cpp` | Repeatable 5,000-work Deck scroll benchmark using the real `qrc:/qml/Main.qml` |
| `CMakeLists.txt` | `scroll_bench` target, built beside `visual_probe` (no CTest registration; it needs the generated corpus) |
| `docs/development/hardening-audit.md` | This report |

`scroll_bench` seeds **one Deck with 5,000 unique works** through the public
`DeckCore` transport seam (a single 5,000-row search page with no `next_url`),
maps each work to a distinct generated corpus JPEG as a local file URL, opens the
Deck, and drives the real `deckGrid` Flickable with a frame-rate-independent
triangle-wave scroll. It records frame-swap intervals exactly like
`visual_probe`: the first 2 s are warmup, then mean/p50/p95/p99/max. It reports
`VmRSS`/`VmHWM` from `/proc/self/status`, the index/cache bytes and file count,
the renderer, the effective configuration, and the number of live
`artworkCard*` delegates (it fails the run if none are seen or if more than 100
exist at once). It never contacts Pixiv, uses a temporary index/keyring, and
writes only to a temporary cache unless `DEKKI_BENCH_CACHE` is set.

### Build and run

```sh
python3 .scratch/dekki-build/gen_assets.py

cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 4

# Ambient full + motion on (required configuration)
QT_FORCE_STDERR_LOGGING=1 QT_QPA_PLATFORM=xcb LIBGL_ALWAYS_SOFTWARE=1 \
  QSG_RHI_BACKEND=opengl DEKKI_AMBIENT=full DEKKI_MOTION=on \
  xvfb-run -a -s '-screen 0 1400x900x24' \
  ./build/scroll_bench .scratch/dekki-build/assets 20

# Ambient off + motion on
#   ... DEKKI_AMBIENT=off DEKKI_MOTION=on
# Reduced motion
#   ... DEKKI_AMBIENT=full DEKKI_MOTION=off
# Warm-cache comparison (reuse a persistent cache between runs)
#   ... DEKKI_AMBIENT=off DEKKI_BENCH_CACHE=/tmp/opencode/dekki-bench-cache
```

Optional: `DEKKI_BENCH_PX_PER_SEC` overrides the default 2400 px/s scroll. The
window is the shell's own 1220×820 at DPR 1.0.

## 2. Environment

| Item | Value |
|---|---|
| Host | Fedora Linux 44 Workstation, kernel 7.x, AMD Ryzen AI 9 HX 370 (24 threads) |
| GPU | AMD Radeon 890M (integrated) — **not used for these runs** |
| Renderer | `llvmpipe (LLVM 22.1.8, 256 bits)` (OpenGL, `LIBGL_ALWAYS_SOFTWARE=1`) |
| Display | Xvfb `-screen 0 1400x900x24`; app window 1220×820, DPR 1.0 |
| Qt / compiler | Qt 6.11.2, GCC 16.2.1, Release, CMake 4.3.0 |
| Power | AC online; `platform_profile=balanced`; `tuned` profile `balanced` |
| Machine load | Two measurement batches were taken while another agent was compiling in a separate worktree; the final batch was run after load dropped and pinned with `taskset -c 8-15` |

**No Intel UHD machine was available.** These are software-rendering proxy
measurements, not hardware-floor certification. No live Wayland session run was
attempted, to avoid opening a window over the user's work.

## 3. 5,000-work scroll benchmark

Method: cold temporary index and cache, 20 s of scroll, 2 s warmup excluded,
forced continuous rendering (`window->update()` on every swap), 2400 px/s
triangle-wave sweep over the 471,481 px content height. "Cold" means the
thumbnail cache starts empty; "warm" reuses a populated cache and traverses the
same path.

### 3.1 Required configurations (cold cache, pinned, quiet batch)

| Run | Mean | p50 | p95 | p99 | Max | VmRSS |
|---|---:|---:|---:|---:|---:|---:|
| Ambient full + motion on #1 | 13.118 ms | 6.736 ms | 39.057 ms | 56.859 ms | 88.676 ms | 327,728 kB |
| Ambient full + motion on #2 | 18.832 ms | 11.645 ms | 54.954 ms | 73.531 ms | 96.097 ms | 316,680 kB |
| Ambient off + motion on #1 | 16.981 ms | 10.354 ms | 51.169 ms | 64.783 ms | 191.021 ms | 318,268 kB |
| Ambient off + motion on #2 | 17.081 ms | 10.463 ms | 50.843 ms | 64.017 ms | 109.536 ms | 312,232 kB |
| Ambient full + motion off #1 | 19.405 ms | 12.852 ms | 56.156 ms | 72.471 ms | 108.250 ms | 311,460 kB |
| Ambient full + motion off #2 | 18.356 ms | 11.731 ms | 53.960 ms | 78.126 ms | 125.622 ms | 311,216 kB |

A further ambient-full + motion-on run with peak-memory reporting gave mean
15.859 ms, p50 9.091, p95 45.662, p99 67.874, max 260.842, VmRSS 326,348 kB,
VmHWM 345,272 kB. Additional runs taken during the concurrent build ranged
more widely (ambient full 13.1–21.3 ms mean, ambient off 13.1–25.9 ms); that
spread is host contention, not a configuration effect.

**Reading:** on llvmpipe with a cold thumbnail cache, mean sits around the
60 Hz budget (16.67 ms) but p95 is roughly 2–3× it. Ambient full vs off and
motion on vs off cannot be separated: the ranges overlap. This is consistent
with the p95/max spikes being on-demand thumbnail decode/upload plus host load,
not the ambient gradient. Motion is not exercised during a steady scroll (the
deal is interrupted by the first movement), so `DEKKI_MOTION` is not expected to
change these numbers.

Final-main rerun (`60f996d`, ambient full/off, motion on, 20 s cold) while the
release packages were being rebuilt on the same host:

| Run | Mean | p50 | p95 | p99 | Max | VmRSS |
|---|---:|---:|---:|---:|---:|---:|
| Ambient full + motion on | 23.464 ms | 20.094 ms | 55.521 ms | 73.557 ms | 121.828 ms | 352,088 kB |
| Ambient off + motion on | 30.670 ms | 22.887 ms | 79.653 ms | 111.923 ms | 144.344 ms | 338,672 kB |

These are noisier and slower than the quiet batch above because the host was
shared with packaging and other builds; they are an upper bound, not a
regression signal. Delegates stayed 22–33 in both runs.

### 3.2 Warm-cache comparison (supplementary)

| Run | Mean | p50 | p95 | p99 | Max | VmRSS |
|---|---:|---:|---:|---:|---:|---:|
| Ambient off, cold, persistent cache #1 | 15.968 ms | 9.949 ms | 48.457 ms | 58.935 ms | 83.420 ms | 313,836 kB |
| Ambient off, **warm** #1 | 9.259 ms | 8.466 ms | 17.016 ms | 18.950 ms | 28.617 ms | 310,120 kB |
| Ambient off, **warm** #2 | 9.536 ms | 8.217 ms | 18.473 ms | 25.703 ms | 44.219 ms | 309,948 kB |
| Ambient off, **warm** #3 | 9.445 ms | 8.530 ms | 17.816 ms | 21.158 ms | 34.835 ms | 312,160 kB |

With thumbnails already on disk, the same 20 s scroll averages ~9.3–9.5 ms and
p95 ~17–20 ms, i.e. close to the 60 Hz budget even under llvmpipe. Cold-cache
spikes are the dominant cost; a prefetch/warm-up policy is the obvious lever.
One warm run reported VmRSS 197 MB after the allocator returned pages; RSS is
not a stable peak measure, hence VmHWM is reported by the binary.

### 3.3 Delegates, memory, disk

- **Delegates:** 22–33 live `artworkCard*` items across every run (min 22, max
  33), consistent with the windowed model plus 700 px overscan. The benchmark
  enforces `< 100` and exits non-zero otherwise; all recorded runs passed.
- **Deck size:** 5,000 works, 471,481 px content height, ~5 masonry columns.
- **Memory:** VmRSS 311–328 MB cold (VmHWM up to 345 MB); warm 197–312 MB.
  This is for the full 5,000-work Deck plus QML and the image cache. It is
  higher than the "modest footprint" ambition and should be watched, but no
  baseline Home-only measurement was taken in this audit.
- **Disk:** index ~2.22 MB (2,220,688 B) for 5,000 works once WAL settles; a
  cold run can report ~6.3 MB while the WAL is large. Cache after 20 s cold:
  2.48–2.60 MB in 569–599 files. The generated corpus is only 240 px wide, so
  these cache bytes are a **floor**, not a realistic Pixiv-thumbnail figure.

### 3.4 What this proves and what it does not

**Evidence:** the real shell renders a 5,000-work Deck, keeps delegates bounded,
and completes the scripted scroll without failure; warm-cache scrolling is
~9.4 ms mean on llvmpipe; the benchmark is repeatable and configuration-switched.

**Proxy only:** all numbers come from llvmpipe on a 24-thread laptop under
`Xvfb`. Frame-swap intervals include presentation and event-loop scheduling and
are not GPU execution times. They do not certify Intel UHD, a 60 Hz panel, or a
real compositor. The requirements in the benchmark are deterministic, but the
host was shared for part of the session.

**Not measured:** direct Intel UHD frame budget, live Wayland/compositor
behaviour, plugged-in vs battery, thermal state, and ambient full on a warm
cache (palette extraction is skipped for already-cached files, so the warm run
was measured with ambient off).

## 4. Cache-cap audit (`ImageCache`)

Files: `src/core/imagecache.h`, `src/core/imagecache.cpp`; tests:
`tests/core_test.cpp` (`imageCache*`, lines 702–836).

### 4.1 What is correct

- **Cap accounting and eviction.** `m_capacity` defaults to 2 GiB
  (`imagecache.h:61`). `setCapacityBytes` clamps negatives to 0 and evicts
  (`imagecache.cpp:91–94`). `evict` deletes the globally lowest `last_used` row
  and its file until `usedBytes() <= m_capacity` (`imagecache.cpp:175–193`).
  After a successful `store`, `usedBytes()` is at or below the cap. The
  dedicated test confirms LRU order, touch-promotion, and `usedBytes() <=
  capacityBytes()` (`core_test.cpp:749–795`).
- **Concurrent duplicate requests.** One in-flight download per cache key;
  additional callers join its waiter list and no second transport request is
  made (`imagecache.cpp:110–123`; `core_test.cpp:796–836`).
- **Atomic writes.** `QSaveFile` commit plus an insert-or-update row means a
  failed write does not leave a partial cache file at the destination
  (`imagecache.cpp:146–163`).
- **Tiers are separate.** Keys include the tier, so a thumbnail and a
  full-resolution page never alias (`imagecache.cpp:66–69`; test at
  `core_test.cpp:796–836`).

### 4.2 Findings

1. **There is no Keep/pin concept in the cache at all.** The `entries` schema is
   `key,path,bytes,tier,last_used,palette_done` (`imagecache.cpp:48–50`); no
   work id and no protected flag are persisted. `store()` receives `workId` but
   only forwards it to palette extraction (`imagecache.cpp:146–168`). `evict()`
   therefore cannot distinguish a Kept work and **will evict it**. This is the
   central #15 cache gap.
2. **No Keep in the index either (on this branch).** `works` has
   `id,bookmarks,metadata,created,palette` and `deck_works` has
   `deck_id,work_id,first_seen,position` (`deckcore.cpp:84–89`); there is no
   `keep` column and no Keep API. #12 is adding Keep UI/behaviour; #15 must
   connect it to eviction.
3. **Stale rows inflate the cap.** `cachedPath` checks `QFileInfo::exists` and
   returns empty for a missing file (`imagecache.cpp:73–82`), but it never
   deletes the row. `usedBytes()` sums the row's recorded `bytes`
   (`imagecache.cpp:84–89`), so externally deleted files still count against
   the cap until an eviction pass happens to select them. There is no
   open-time prune or reconciliation.
4. **Cap is not enforced at startup.** `evict()` runs only from `store()` and
   `setCapacityBytes()`. `main.cpp` constructs `ImageCache` with the default
   2 GiB and never calls `setCapacityBytes` (`main.cpp:47–50`); the controller
   setter exists (`controller.cpp:140–144`) but no settings UI calls it. A cache
   left over the cap (cap reduced while the app was off, previous crash, or a
   changed setting) stays over the cap until the next write or an explicit
   setter call.
5. **Transient overshoot by one item.** `store()` writes the new file and row
   before calling `evict()`, so `usedBytes()` can briefly exceed the cap by one
   asset. Steady state is correct. If one asset is larger than the whole cap,
   eviction removes everything including the just-stored file and the caller
   receives an empty path — the cap is honoured, but the request silently
   fails. No test covers zero, negative, or sub-one-file caps.
6. **"Decodable" is header-only.** `decodable()` asks `QImageReader::canRead()`
   (`imagecache.cpp:26–32`), which generally reads the header, not the whole
   image. A truncated or corrupt payload that passes `canRead()` can be
   committed to the cache; palette extraction may then fail and leave
   `palette_done=0`. A full decode (or a length/format check) before commit
   would close this.
7. **In-flight requests overwrite `workId`.** `request()` writes
   `download.workId = workId` on every caller before the early return
   (`imagecache.cpp:119–123`). If two different works share the same image
   source, only the last requester's `workId` is used for `paletteReady`;
   the other work never gets a palette. Pixiv's per-work `medium` URLs make
   this unlikely in production, but it is a real aliasing edge.
8. **Palettes are never recovered if the index is lost.** `ensurePalette` is
   skipped when `palette_done=1` (`imagecache.cpp:195–201`). If the cache
   survives but the index (palette store) does not, cached thumbnails never
   emit a palette again. Not a cap bug, but relevant to "offline library"
   hardening.

### 4.3 What #15 must still add

To satisfy "cache cap is never exceeded; eviction never removes a pinned or
`Keep`ed asset":

1. Persist `work_id` in `entries` and, when Keep lands, a protected flag (or a
   `protected_works` table). Mark/unmark the thumbnail and full-res entries for
   a work when Keep is toggled; Keep must outlive Deck deletion.
2. Make `evict()` select `WHERE protected=0 ORDER BY last_used ASC`, and decide
   the over-cap policy when protected bytes alone exceed the cap. The two
   acceptance clauses conflict in that case; recommend counting protected bytes
   toward the cap and refusing/pausing new caching while over, or reserving a
   Keep budget explicitly.
3. Prune/reconcile rows for missing files at open (and before `usedBytes()` is
   trusted), and run one eviction pass when the cache is constructed or when
   the capacity setting is loaded.
4. Validate the payload fully before committing (decode, not just `canRead`),
   and define behaviour for a single asset larger than the cap.
5. Add tests for: zero and negative cap; cap smaller than one file; stale row;
   protected/LRU interaction; Keep survives Deck deletion; truncated payload;
   duplicate requests for the same source with different work ids.
6. Wire the existing capacity property to a user setting (the design's
   "cache size cap" setting is still absent) and report over-cap/protected
   state to the UI.

### 4.4 Post-audit resolution (final main)

The cache findings 1–2 above are **resolved** by the landed work:

- `entries.work_id` and `setProtectedWorkIds()` landed with #15 (`f9eee8b`);
  `evict()` skips protected rows and continues with unprotected LRU rows.
- Protection is the union of **Kept** works (`works.kept`, #12) and
  **downloaded Deck** works (`decks.downloaded`, #13), re-seeded at startup and
  on every Keep/download change.
- When protected files alone exceed the cap, the cap is deliberately exceeded;
  explicit Keep/download wins over LRU. Tests cover Kept survival, un-keep,
  migration, and the 1-byte-cap case.
- The cache-cap setting (#14) now calls `setCapacityBytes` live.

Remaining hardening opportunities, not blockers: stale-row pruning and a
startup reconciliation/eviction pass; full-payload decode before commit;
explicit zero/sub-one-file cap tests; duplicate-source requests with different
work ids; palette recovery when the index is lost.

## 5. Accessibility and keyboard audit

Only `qml/Main.qml` was inspected (plus `qml/Login.qml`). The audit itself made
no UI changes; the fixes it prompted are listed in §5.5. Line numbers are from
the pre-fix audit base.

### 5.1 Controls

| Control | Where | Accessible name/role | Keyboard | Shortcut / focus notes |
|---|---|---|---|---|
| Search field | 399–416 | `Accessible.name: "Pixiv tags"`; TextField role | Tab, Enter submits | `/` focuses (258–261), returns Home first; IME composition guarded |
| Home sort chip | 418–430 | name + description; AbstractButton (Button) | `focusPolicy: Qt.StrongFocus`, Enter/Space opens menu | No shortcut; role does not advertise a popup |
| Home sort menu/items | 431–485 | names, `checkable`/`checked`; Menu/MenuItem | Menu arrow keys/Enter | Reachable after the chip |
| Log in / Re-login | 497–501 | name; Button | Tab, Enter/Space | No shortcut |
| Window buttons (Home) | 251–256, 502 | names (Minimize/Maximize/Close); Button | Tab, Enter/Space | No in-app shortcut; OS window keys still work |
| Empty-state CTA | 530–535 | text-derived name; Button | Tab, Enter/Space | No explicit name needed |
| Deck tile | 559–637 | name includes name/count/status/pinned; AbstractButton | Tab, Enter/Space opens Deck | No arrow-key movement or shortcut |
| Pin button | 587–618 | name/description, checkable/checked; Button | Tab after tile | **Can disappear while focused** — see gap 1 |
| Back to library | 1044–1047 | name; Button | Tab, Enter/Space | `Esc` / `H` also return Home |
| Deck window buttons | 1066 | names; Button | Tab, Enter/Space | Created after the grid in focus order |
| Sort chip (Deck) | 1070–1075 | name; AbstractButton | Not operable | **Inert placeholder** — no `onClicked` |
| R-18 chip | 1076–1083 | state-dependent name; AbstractButton | Tab (default policy), Enter/Space | State not exposed as a toggle; no shortcut |
| Artwork card | 882–1001 | name = title/artist/bookmarks; AbstractButton | Tab, Enter/Space zooms | No spatial navigation; overscan cards are in the tab chain |
| Drag reorder | 916–936 | n/a | **Pointer only** | No keyboard reorder |
| Zoom close | 1204–1208 | name; Button | Tab, Enter/Space | `Esc` works |
| Zoom window buttons | 1209 | names; Button | Tab, Enter/Space | |
| Zoom previous/next | 1210–1220 | names; Button | Tab, Enter/Space | `←`/`→`, `h`/`l` (269–272) |
| Zoom page up/down | via shortcuts | n/a | `↑`/`↓`, `k`/`j` (273–276) | No on-screen page buttons |
| Click-outside zoom | 1116 | n/a | `Esc` | Pointer convenience only |
| Login overlay buttons | 1294–1295, 1314, 1322 | text-derived names; Button | Tab, Enter/Space | `Esc` cancels login (262–267) |
| Login code field | 1315–1321 | `Accessible.name: "Pixiv login code"`; TextField | Tab, Enter submits | Password echo mode |

Global shortcuts: `/` (258), `Esc` (262), `H` (268), arrows and `h/j/k/l`
(269–276). Missing and belonging to #12: `g`/`G`, `?`, `⌘K`; `Enter` already
works natively on a focused Button. No shortcut exists for sort, R-18, pin,
login, or the window buttons.

### 5.2 Concrete gaps

1. **The pin button can vanish when it receives focus.**
   `Main.qml:593` makes the button visible only when the *tile* is hovered,
   the *tile* has visual focus, or the Deck is pinned. When Tab moves from the
   tile to `pinButton`, the tile loses focus and the pin disappears (unless it
   was already pinned). Fix: include `pinButton.activeFocus` (or keep the
   button visible/enabled and animate opacity) so the focus chain is stable.
2. **R-18 is not exposed as a toggle.** `r18Chip` (`1076–1083`) changes
   `appController.showR18` and its name, but it does not set `checkable: true`
   or `Accessible.checkable`/`Accessible.checked`, and it does not set
   `focusPolicy` explicitly. Screen readers see a plain button whose name
   happens to change. Add toggle semantics and a shortcut.
3. **The Deck sort chip is a fake control.** `sortChip` (`1070–1075`) is a
   `Chip`/`AbstractButton` with `checked: true` but no `onClicked`; it looks
   and announces like a button and does nothing. This is the sort-menu UI left
   over from #6, not #12. Either wire it to a menu or make it a non-focusable
   `Text` until it works.
4. **No modal focus trap for the zoom or login overlay.** The zoom
   (`1090–1282`) and `loginOverlay` (`1284–1326`) are siblings drawn above the
   grid/Home, but the background cards, search field, and Home controls remain
   enabled and in the tab chain. Opening a card does not move focus into the
   zoom; closing it does not restore focus to the originating card. The login
   overlay has the same problem. Use a `FocusScope` plus explicit focus
   hand-off/restore (or disable the covered layer while an overlay is open).
5. **Deck chrome comes after the grid in focus order.** The `grid` is created
   at `794`, `deckChrome` (Back, window buttons, sort, R-18) at `1012`, so Tab
   traverses all instantiated cards before reaching Back/sort/R-18. Set an
   explicit focus chain or move the chrome earlier. Related: overscan cards are
   focusable but `QQuickFlickable` does not scroll a newly focused item into
   view, so Tab can focus a card outside the viewport with no visual feedback.
6. **No spatial grid navigation.** Outside the zoom, cards are a flat tab
   sequence; arrow keys do nothing in the grid. The design promises
   keyboard-complete `hjkl`/arrows app-wide. #12 owns `g`/`G`, `/`, `?`, and
   the palette, but arrow-key focus movement inside the grid also needs an
   owner.
7. **Status and errors are not announced.** The Deck count/status
   (`1055–1063`), "N new" (`1059–1063`), and the message/error `Text`
   (`505–512`) have no live-region or announcement path, so screen-reader users
   miss indexing completion, refresh results, and failures.
8. **Card names omit meaningful state.** `Accessible.name` at `911` includes
   title, artist, and bookmarks but not page count, NEW, or the tall marker.
   The tall badge (`977`) puts `Accessible.name` on a non-focusable `Rectangle`,
   which is unlikely to be exposed. Add the extra state to the card name.
9. **Keyboard reorder is absent.** The `DragHandler` (`916–936`) is the only
   way to change Custom order. If keyboard-complete is a hard #15 box, this
   needs a focus-and-modifier alternative or an explicit waiver.
10. **Window move/resize is pointer-only.** The drag strips (`334–339`,
    `1005–1010`, `1031–1035`) and edge `MouseArea`s (`1329–1341`) have no
    in-app keyboard path. OS-level move/resize still exists; note it rather
    than treating it as a blocker.

### 5.5 Fixes applied after the audit

- The Deck pin control stays visible while `pinButton.activeFocus`, so tabbing
  to it no longer hides it.
- The R-18 and Show-kept chips expose `Accessible.checkable` / `checked`.
- The per-Deck sort chip is now a non-interactive `StatusChip` (StaticText
  role), so it no longer announces as an inert button.
- Card accessible names include page count, NEW state and the ultra-tall
  marker.
- Grid keyboard navigation, `g`/`G`, `?`, `⌘K`, actions and the action row
  landed with #12 and close the earlier "not implemented" gaps.
- Still open / waived: focus trapping and restore for the zoom and login
  overlays, deck-chrome tab order and offscreen focus handling, live-region
  announcements for status/errors, and keyboard reordering of Custom order.

## 6. What remains for #15

Mapped to the issue's acceptance boxes:

- [x] **Key flows keyboard-reachable and properly labelled** — major controls
  have names; `/`, `Esc`, `H`, arrows/hjkl, `g`/`G`, `?`, `⌘K`, zoom pages and
  actions are reachable. Pin focus, chip semantics, the inert sort chip and
  card state names were fixed (§5.5). Remaining gaps are recorded as known
  limitations/waivers (overlay focus trapping/restore, chrome tab order,
  announcements, keyboard reorder).
- [ ] **Frame budget on Intel UHD** — no Intel UHD hardware is available.
  llvmpipe proxies: quiet cold-cache mean 13–19 ms / p95 39–56 ms; warm
  mean ~9.4 ms / p95 ~17–20 ms; final shared-host rerun 23–31 ms mean. Treat
  this as an explicit hardware-floor waiver, consistent with the earlier #2
  waiver, not as certification.
- [x] **Cache cap never exceeded; eviction never removes a pinned/Kept asset** —
  protected-work eviction, Keep + downloaded-Deck union, startup re-seed,
  live cap setting and tests are in (§4.4). Protected bytes may exceed the cap
  by design.
- [x] **Standards + spec review of the build** — whole-build review recorded in `docs/development/retro.md`.
- [x] **Retro run and findings recorded** — see `docs/development/retro.md`.

## 7. Evidence classification

| Claim | Status |
|---|---|
| 5,000 works render; delegates stay 22–33 | **Measured** (instrumented run) |
| Warm-cache llvmpipe scroll ~9.4 ms mean / ~18 ms p95 | **Measured proxy** (software, Xvfb) |
| Cold-cache scroll p95 39–56 ms | **Measured proxy**; host contention widened the range |
| Ambient full vs off, motion on vs off | **Inconclusive** — ranges overlap; no configuration effect separable |
| RSS 311–328 MB cold / 197–312 MB warm | **Measured** at end of run; allocator/reclaim varies; VmHWM up to 345 MB |
| Index ~2.2 MB for 5,000 works | **Measured** after WAL settles; transient WAL can exceed it |
| Cache ~2.5 MB / ~590 files after 20 s | **Measured** on the 240 px generated corpus; a floor for real thumbnails |
| Cache evicts Kept assets today | **Resolved** — `work_id` + protected sets, Keep/download union; see §4.4 |
| Stale rows inflate `usedBytes` | **Code inspection** — `cachedPath` checks the file, `usedBytes` does not |
| Intel UHD frame budget | **Not measured** — no hardware; explicit gap |
| Accessibility gaps | **Code inspection** with file/line references; not screen-reader tested |

## 8. Limitations

- No Intel UHD, no live Wayland/compositor run, no screen reader, no real Pixiv
  thumbnails, no thermal/power sweep.
- The benchmark uses a generated 240 px corpus; real CDN thumbnails are larger,
  so disk and decode costs are understated.
- The benchmark's 2 s warmup and cold temp cache mean it measures first-visit
  thumbnail work deliberately. The warm-cache rows are the steady-state proxy.
- The host was shared with another agent's build for part of the session; the
  final batch was pinned and taken when load was low, but a few outlier frames
  remain.
- The production app does not force a repaint every frame; the benchmark does,
  matching `visual_probe`, so these are frame-swap intervals under continuous
  rendering, not idle UI cost.
- `DEKKI_MOTION=off` and `DEKKI_AMBIENT=off` only change the shell path; they do
  not change the data model or cache.
