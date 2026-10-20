# Qt 6 + QML as Dekki's baseline — October 2026

**Scope:** the existing Qt 6 + QML implementation as the baseline against Tauri
and GPUI. This is a technology and risk assessment, not a rewrite proposal.
No code was modified.

**Evidence labels used throughout:**

| Label | Meaning |
|---|---|
| **[R]** | Verified from this repository (file/commit/test evidence). |
| **[C]** | Community or secondary report; useful but not authoritative. |
| **[I]** | Inference from the above. Not directly measured/documented. |

**Baseline commit:** `e9f8b7e` (2026-10-19). Note that the working tree also
contains uncommitted UI-polish changes; `qml/Main.qml` is **1,895 lines at
HEAD** and **2,046 lines in the working tree**. This matters because the brief
quotes 1,895 — that is the reviewed/committed baseline, not the current dirty
tree. [R]

---

## 0. Bottom line

**Qt is still the right stack for Dekki, but not for the reasons `DESIGN.md`
gives.** The decisive assets are the already-working **Qt WebEngine login**,
**real IBus/CJK composition**, a **working AT-SPI bridge** (even though the
app's own semantics are incomplete), mature Wayland behaviour, and a **proven
low-resolution `MultiEffect` blur**. Those are combination advantages, not a Qt
monopoly on blur.

Three claims in `DESIGN.md` should be corrected:

1. **"Qt is the only toolkit that exposes backdrop blur" is not true, and Dekki
   does not use compositor blur at all.** It self-renders a 320 px-wide blurred
   texture with `MultiEffect`. Tauri can blur in-page content with CSS (with
   caveats); GPUI has only KDE's `org_kde_kwin_blur` and no general content
   shader pass. The real differentiator is that Qt's version is already built
   and measured.
2. **"Qt has no built-in spring primitive" is false.** `SpringAnimation` is a
   standard Qt Quick type. Dekki does not use it because the motion spec
   deliberately forbids overshoot; that is a design choice, not a toolkit gap.
   Qt genuinely lacks a **masonry** container.
3. **"Performance does not discriminate between toolkits" is not supported by
   the evidence.** The measurements discriminate **Qt's implementation** from
   its frame budget. No Tauri or GPUI implementation of this app was measured,
   so the comparison is untested.

The real Qt problems here are **implementation and evidence** problems — a
2k-line `Main.qml`, an O(n) JavaScript masonry pack, no component extraction,
no design tokens, and no Intel UHD certification — not reasons to rewrite.
A Tauri/GPUI rewrite would discard the login/IME/blur work and would not, by
itself, fix the masonry layout cost or the missing hardware-floor evidence.

**Recommendation:** stay on Qt. Move to **Qt 6.12 LTS** when the Flatpak
runtime makes it available, extract components and tokens, make the masonry
layout incremental, and certify UHD with GPU-time measurements. Re-open the
Tauri question only if embedded login is dropped or a web/mobile target
appears.

---

## 1. What the baseline actually is

| Item | Current state | Evidence |
|---|---|---|
| Toolkit | Qt 6 + QML; CMake requires Qt 6.8; native build/tested on Qt 6.11.2 | [R] `CMakeLists.txt:5`, validation §Framework 13 |
| Shell | Two QML files: `qml/Main.qml` (1,895 at HEAD; 2,046 dirty) and `qml/Login.qml` (16) | [R] |
| C++ | ~2,900 lines of app code; core is `DeckCore` 961, `Controller` 558, `ImageCache` 261 | [R] `src/` |
| Tests | 1,506-line `core_test`, 1,265-line `ui_test`, plus probes | [R] `tests/` |
| Web login | Qt WebEngine; embedded login exercised live | [R] validation |
| Packaging | Flatpak on `org.kde.Platform//6.10`; AppImage on Fedora 44 with Qt 6.11.2 | [R] `packaging/README.md`, `fedora44.lock` |
| Artifacts | Flatpak ~95.6 MB; AppImage ~243.9 MB | [R] validation |
| Motion | Eased `NumberAnimation`, not springs; no 3D | [R] QML |
| Ambient | Cached palettes, 128×128 gradient layer, 250 ms settle, 1.4 s crossfade | [R] validation |
| Blur | 320 px-wide `Image` + `MultiEffect` (`blurMax: 48`, `autoPaddingEnabled: false`) | [R] `Main.qml` |
| Grid | Custom `Flickable` + binary-search window + `Repeater`; <100 delegates at 5,000 works | [R] `Main.qml`, validation |
| Target floor | Intel UHD-class iGPU; **not directly measured** | [R] explicit waiver in validation/retro |

**Packaging inconsistency worth naming:** the native/AppImage build is Qt
6.11.2, while the Flatpak is built against KDE Platform 6.10 (Qt 6.10.x). Any
6.12-only API cannot be used in the shipped Flatpak until the runtime is
bumped. [R]

---

## 2. Current Qt release line and changes since the build

### 2.1 Release calendar

Qt 6.12.0 was released **30 September 2026** and is an **LTS** release with a
five-year maintenance window. 6.11.0 shipped 23 March 2026; 6.11.2 (the version
this repo tests) shipped 18 August 2026; 6.11.3 was scheduled for 20 October
2026. 6.12.1 is scheduled for 12 November 2026. [S1][S2][S6][S23]

Qt's LTS policy has an open-source caveat: the **initial** patch releases are
available to open-source users, but "immediate access to LTS releases is
limited to commercial customers". For an LGPL app, the practical patch channel
is the distribution/Flatpak runtime, not Qt's binary installer. [S23]

### 2.2 Changes since 6.8 that matter to Dekki

| Version | Change | Impact on Dekki | Evidence |
|---|---|---|---|
| 6.9 | `RectangularShadow` added to Qt Quick Effects | Replaces the manual "blurred rounded rectangle behind the tile" workaround used on Home; cheaper and correctly rounded | [S10] |
| 6.9 | Scenegraph buffer pooling and lower per-item overhead with OpenGL | Helps the 5,000-card scene; no API change | [S10] |
| 6.10 | `QAccessibilityHints` / `QStyleHints::accessibility` (contrast first) | Groundwork for system accessibility preferences | [S11][S19] |
| 6.10 | `FlexboxLayout` (Technology Preview) | **Not** masonry; do not treat it as a grid solution | [S11] |
| 6.11 | QML `override` / `virtual` keywords and shadowing checks | Makes component extraction safer; explicit contracts | [S7] |
| 6.11 | `Flickable.positionViewAtChild()` / `flickToChild()` | Could simplify keyboard focus scrolling; current code manages `contentY` manually | [S7] |
| 6.11 | AT-SPI **Collection** interface; Orca browse mode | Materially better screen-reader traversal on Linux | [S7] |
| 6.11 | Wayland: server-side key repeat, prefers server-side decorations, session-management fixes | Fewer input/decorations edge cases; frameless chrome still client-side | [S7] |
| 6.11 | `RectangularShadow` per-corner radii | Useful for asymmetric card corners; not required | [S7] |
| 6.12 | `QAccessibleHints::motionPreference` from `org.freedesktop.appearance` / GNOME `enable-animations` | **Closes the retro's OS reduced-motion waiver** (C++ side; QML exposure must be wired) | [S3][S19] |
| 6.12 | AT-SPI bridge reports expanded/expandable state changes | Better menus/popups/cheat sheet semantics | [S3] |
| 6.12 | `QAccessibleViewportInterface` for `ListView` | **Does not help** Dekki's custom `Repeater` masonry | [S4] |
| 6.12 | Hover/cursor updates throttled to 100 ms by default (`QT_QUICK_FRAME_SYNCHRONOUS_HOVER_INTERVAL`) | Hover-reveal action rows can lag while cards animate under a stationary pointer; tune the env var if visible | [S4] |
| 6.12 | Missing required properties now abort component creation | Surfaces latent QML bugs; run the suite with `QT_FATAL_WARNINGS=1` | [S3] |
| 6.12 | JS→QString null/undefined and JS array→`QVariantList` coercion made consistent | Low risk; `Controller` already takes `QVariantList` | [S4] |
| 6.12 | `Color` QML singleton; `QtQuick.Controls.Native` | Convenience only; Dekki's shell is custom | [S3] |
| 6.12 | CMake 3.25 minimum | Repo currently declares 3.21; bump required before 6.12 | [S3][R] |

### 2.3 Lists, effects, and regressions

- **Qt Quick Effects is stable.** 6.12 lists "no noteworthy changes" for the
  module; 6.11 only added `RectangularShadow` corner radii. There is no
  deprecation of `MultiEffect` or `ShaderEffect`. [S3][S7]
- **6.11.2 fixed several Qt Quick list/accessibility bugs**, including
  `QTBUG-112349` (ListView `SnapOneItem` wrong index on resize),
  `QTBUG-46798` (destroying an item crashes ListView), `QTBUG-130116` (broken
  accessibility tree in certain lists), and `QTBUG-144701` (valid QML failing
  to load with a property-assignment error). The repo is already on 6.11.2. [S8]
- **Official known issues do not list a Linux/Qt Quick blocker** for 6.11 or
  6.12. The 6.12 page lists only an OPC UA issue and a HarmonyOS debugging
  issue; the 6.11 page lists only a TaskTree example-path issue. That is
  absence of a documented blocker, not proof of absence. [S5][S9]
- **Watch item, not a finding:** a community report against QtWebEngine 6.11 /
  Chromium 140 described flickering/black pages on Arch + Wayland
  (qutebrowser #8909). It was closed, and it concerns the login webview only,
  not the shell. Verify the embedded Pixiv login on 6.11.2/6.12 before
  shipping. [C][S36]

**No documented 6.11/6.12 Qt Quick performance regression was found.** 6.12
actually contains two relevant performance fixes: effectively invisible items
no longer dirty the scene, and hover/cursor work is throttled. The throttle is
also a behaviour change (see above). [S4]

---

## 3. Capability audit against `DESIGN.md`

| DESIGN dependency | Verified status in Qt 6.12 | Deprecated/changed? | Verdict |
|---|---|---|---|
| `MultiEffect` / layer blur | Works; blur/shadow are the heaviest effects; apply to small textures; prefer `blurMultiplier` over `blurMax`; don't animate the source | No; stable, successor to Qt 5 Graphical Effects | **Sound** |
| `ShaderEffect` / QQEM | Works; Qt 6 requires `.qsb` shader files, not inline GLSL; QQEM 6.12 generates combined effects | Inline GLSL is gone since Qt 6.0; `.qsb` is the contract | **Sound, but no custom shader is needed today** |
| Spring animation | `SpringAnimation` exists with spring/damping/mass/epsilon | Stable | **Claim in DESIGN is wrong; design doesn't need it** |
| Wayland | Mature client; 6.11/6.12 add key repeat, SSD preference, session management, dmabuf v4 | Legacy XCB native painting removed in 6.11 (unused here) | **Sound** |
| AT-SPI / accessibility | AT-SPI bridge; 6.11 Collection interface; 6.12 expanded-state + motion preference | No deprecation; improving | **Sound, but app-level gaps remain** |
| Virtualized views | `ListView`/`GridView` virtualize delegates; **no masonry**; `GridView` is a uniform cell grid | No change | **Inherent gap; already worked around** |
| CJK / IME | `TextInput.inputMethodComposing` / `preeditText`; 6.12 improves composition underline rendering | No deprecation | **Sound; real IBus/Anthy test passed** |
| Frameless chrome | `ApplicationWindow` + `startSystemMove()`; client-side chrome works | No change | **Sound** |
| SQLite/keyring/cache | Qt SQL + Secret Service adapter; proven by tests | No change | **Sound** |
| Flatpak/AppImage | Both recipes build and launch | Qt 6.12 needs runtime bump | **Sound but heavy** |

### 3.1 Blur: correct the caching story

`DESIGN.md` says the live full-window `MultiEffect` "changed nothing (5.57 ms)
because `layer.enabled` caches the effect." That is imprecise. [R]

- `layer.enabled` renders the **source subtree** into an offscreen texture and,
  with `layer.live: true` (the default), updates that texture when the item
  updates. A static backdrop therefore does not re-render the source texture
  every frame. [S18]
- It does **not** cache the blurred output. The `MultiEffect` fragment pass
  still runs whenever the window is redrawn. Qt's own docs warn that blur and
  shadow are the heaviest effects and that the effect should be applied to
  optimally sized elements. [S12]
- The 5.57 ms result therefore means "the blur fit within the frame on that
  GPU", not "the blur was free". That is still a good result, but it is not
  evidence that a full-window blur is free on Intel UHD.

Dekki's actual design is already the right one: the zoom backdrop is a 320 px
image blurred at low resolution, with `autoPaddingEnabled: false`; the ambient
layer is a 128×128 gradient, not a blur. [R] That is exactly the mitigation Qt
recommends. [S12] The 5.57 ms full-window test was a **spike probe**, not the
shipped path; the production shell never blurs the whole window.

### 3.2 ShaderEffect and QQEM

`ShaderEffect` is fully supported, but in Qt 6 it takes **file/qrc URLs to
`.qsb` packages**, not GLSL strings. The software backend does not render
effects at all. [S13] QQEM 6.12 remains the supported authoring tool and is
included in Qt Design Studio; it combines nodes into one shader for
performance. [S17] Dekki currently needs no custom shader: `MultiEffect`
covers the blur and shadow. That is a strength (no build-time shader pipeline)
and a limitation (no bespoke distortion/glass effect without adding one).

### 3.3 Spring

`SpringAnimation` is a standard QML type with `spring`, `damping`, `mass`, and
`epsilon`. [S14] Dekki's spec says "no bounce or overshoot", so the app uses
eased `NumberAnimation` instead. [R] The absence of springs in the code is a
design decision, not evidence that Qt lacks the primitive. GPUI also has
springs. [S33]

### 3.4 Wayland

Qt's Wayland client is mature and is the default on many systems. [S37] The
6.11/6.12 notes add server-side key repeat, a preference for server-side
decorations, `xx-session-management-v1`, and stable `linux-dmabuf-v1` v4. [S7]
[S3] Dekki's frameless chrome means it does not rely on server-side
decorations; the app calls `startSystemMove()` for its drag strip. [R]

**Important distinction:** Qt exposes Wayland *client* capability, not a
public compositor-blur protocol. There is no `org_kde_kwin_blur` equivalent in
Qt's public API. Dekki's blur is entirely self-rendered. [I — absence of a
public API]

### 3.5 AT-SPI and accessibility

Qt uses an AT-SPI bridge on Linux; 6.11 added the Collection interface (Orca
browse mode), and 6.12 added expanded/expandable state notifications.
Separately, 6.12 added the system motion preference through
`QAccessibilityHints`. [S7][S3][S19] QML exposes `Accessible.name`,
`description`, `role`, checked/focused state, and `announce()` since 6.8. [S20]

Dekki uses `Accessible.name` on cards, exposes pin state, and has keyboard
paths, but the retro correctly records the remaining gaps: no focus
trap/restore for zoom/login overlays, no deck-chrome tab order, no live
announcements, and no keyboard reordering for Custom order. [R] Those are
application gaps, not Qt gaps — but they are real and currently waived.

A subtle Qt-specific cost: because Dekki does **not** use `ListView`, it does
not get 6.12's `QAccessibleViewportInterface`, which tells screen readers the
visible range and total count. [S4] A custom `Repeater` masonry must expose
that itself if it is ever to be properly accessible.

### 3.6 Virtualized views and masonry

Qt has `ListView`, `GridView`, `TableView`, `TreeView`, and `PathView`.
`ListView` explicitly loads only the delegates needed to fill the view;
`GridView` lays items out in a uniform cell grid. [S15][S16] **There is no
masonry layout.** Dekki's masonry is ~17 lines of QML JavaScript that pack
each card into the shortest column. [R] That is much smaller than the "~250
lines of custom C++" quoted in `DESIGN.md`; the current implementation is not
a large C++ subsystem. The real cost is not the packing algorithm but the
**O(n) recomputation and delegate churn** around it (see §4.4).

### 3.7 CJK / IME

`TextInput` exposes `inputMethodComposing` and `preeditText`, explicitly so
event handlers can avoid interfering with composition. [S21] The Framework 13
run exercised real IBus/Anthy: romaji → Space conversion → Enter committed
without searching, then a second Enter searched. [R] 6.12 additionally renders
all `QTextCharFormat` underline styles, which improves composition
underlines. [S4] This is one of the strongest verified Qt advantages for this
app.

### 3.8 Packaging

Qt WebEngine is the dominant artifact cost: Flatpak ~95.6 MB, AppImage ~243.9
MB, both including WebEngine resources/helpers and `secret-tool`. [R] The
Flatpak runtime is pinned to KDE 6.10, so it currently cannot use 6.12 APIs.
[R] This is a solved problem with a real size/toolchain cost, not an open
technical risk.

---

## 4. Reading the validation numbers

### 4.1 What a frame-swap interval measures

The validation is explicit: these are **frame-swap intervals**, including
presentation and event-loop scheduling, not GPU execution times. [R] That
distinction is decisive:

- A run locked to a 120 Hz display with a mean of **8.33 ms** means "one frame
  per vsync". It does **not** mean "8.33 ms of GPU work". The app could have
  0.5 ms or 8.2 ms of headroom.
- A run at 180 Hz with a mean of **5.58 ms** is exactly the 180 Hz interval
  (1/180 = 5.56 ms). It proves the pipeline kept up; it says nothing about
  headroom.
- On Xvfb there is no vsync, so the ~6.8–8.4 ms mean is closer to a real
  throughput cost — but for **30 works**, not 5,000, and on llvmpipe.
- `p99` above the refresh interval suggests late frames if vsync-locked. Under
  VRR, the compositor may stretch the interval without dropping a frame, so
  p99 alone is ambiguous. Compositor frame-callback counts would settle it.

### 4.2 Budget arithmetic

| Refresh | Frame budget | What the run shows |
|---|---:|---|
| 180 Hz | 5.56 ms | 5.582 ms mean ≈ vsync lock; no headroom conclusion |
| 120 Hz | 8.33 ms | 8.366 / 8.390 ms mean ≈ vsync lock; p95/p99 exceed 8.33 ms |
| 60 Hz | 16.67 ms | p99 9.6–11.2 ms is comfortably inside |

The Framework 13 runs are **not frame-perfect at 120 Hz**: p95 8.805/9.324 ms
and p99 9.601/11.183 ms exceed the 8.33 ms interval. They are comfortably
inside a 60 Hz budget. The validation's own sentence — "mean sat at the 120 Hz
vsync interval, and p99 stayed inside the 60 Hz budget" — is accurate but
should not be read as "120 Hz-certified". [R]

### 4.3 What the numbers do and do not prove

**Proved:**

- The shell can present a 5,000-card scroll and a changing 30-work backdrop at
  120 Hz on a Radeon 890M without systemic collapse. [R]
- The software path can render the 30-work backdrop + 320 px blur at ~6.8 ms
  mean in Release, with every sampled interval below 16.67 ms. [R]
- The live blur did not add measurable time on the original test machine. [R]

**Not proved:**

- **Intel UHD performance.** No UHD machine was available; the owner explicitly
  waived certification. [R] The Radeon 890M is stronger than the floor.
- **5,000-card behavior on UHD.** The scroll run is on the 890M; the software
  run is 30 works. [R]
- **Ambient cost.** The "ambient full" run was *not slower* than "ambient off"
  on llvmpipe; that is noise, not proof that ambient is free. [R]
- **GPU time.** No RHI timestamp queries or external GPU profiler were used.
  [R]
- **87k-work Decks.** `DESIGN.md` uses `Complete · 87,213 works` as an example;
  the largest tested Deck is 5,000. [R]

`DESIGN.md`'s summary that mean was "≈5.6 ms ... on the discrete GPU, on the
low-end iGPU, and under software rendering (llvmpipe)" conflates runs. The
validation table shows 5.582 ms for Wayland/DRI_PRIME, 6.806–6.841 ms for
llvmpipe, and 8.366–8.390 ms on the Framework 13. [R] Use the table, not the
summary.

### 4.4 Intel UHD: what the floor actually is

Intel ARK for the common UHD 620-class laptop part lists:

- Graphics max dynamic frequency **1.15 GHz**;
- **OpenGL 4.4**;
- **37.5 GB/s** maximum memory bandwidth, shared with the CPU;
- up to 3 displays. [S35]

That is a modest, shared-bandwidth iGPU. The good news is that Dekki's blur is
small (320 px wide ≈ 57k pixels) and the ambient layer is 128×128. The cost
that scales is the **card composite**: ~100 delegates at ~250×350 logical
pixels is ~8.75 M pixels/frame, roughly 6× a 1440×960 window, before scaling.
At 60 Hz that is plausible on UHD; at 120 Hz it is not. It remains an inference
until measured. [I]

On Linux the practical default is the OpenGL RHI path, and the app's probe
forces `QSG_RHI_BACKEND=opengl` explicitly. [R][I] That is the safer choice on
UHD. GPUI, by contrast, requires Vulkan. [S34] UHD supports Vulkan through Mesa, but it adds
a driver dependency the Qt build does not have.

### 4.5 Qt 6.11/6.12 performance issues

- No Linux-specific Qt Quick performance regression is listed in the official
  6.11/6.12 known-issues pages. [S5][S9]
- 6.12 contains performance fixes (invisible items no longer dirty; hover
  throttling) and no Quick Effects changes. [S4]
- The 6.11.2 release note's Quick fixes are mostly list/accessibility
  correctness, not throughput. [S8]
- The WebEngine/Chromium 140 flicker report is a community watch item for the
  login webview, not a shell performance issue. [C][S36]

### 4.6 Implementation hot spots the numbers hide

These are more important than the toolkit choice:

1. **`pack()` is O(n) on every artwork change and every width change.** It
   allocates a JS object per work. At 5,000 that is fine; at 87k it is a
   multi-millisecond-to-tens-of-milliseconds main-thread stall on live
   arrivals. [R][I]
2. **`Repeater` + `visibleModel` array resets.** When the visible window
   changes, the model array is rebuilt and all instantiated delegates are
   destroyed/recreated. There is no delegate recycling. [R]
3. **`clip: true` on every card.** Qt's performance guide explicitly says
   "Never enable clipping on a delegate." [S22][R] The rounded card clips are
   rectangular scissor clips, not rounded clips, so they buy little.
4. **A `Loader` per card** adds an extra item and activation binding per
   delegate. [R]
5. **Full-deck scans on arrivals.** `noteArtworkChange()` builds `knownIds` and
   scans all works; `triggerLive()` scans again. [R] This is O(n) per page of
   arrivals.

None of these require a new toolkit. They require a layout/model refactor.

---

## 5. Inherent Qt weaknesses vs this implementation's

| Weakness | Inherent or implementation? | Evidence | Cost to fix | Priority |
|---|---|---|---|---|
| No masonry container | **Inherent** | Qt has ListView/GridView only | Already paid (~17 lines JS); incremental layout is the real work | Medium |
| 1,895/2,046-line `Main.qml` | **Implementation** | One file holds Home, Deck, Zoom, palette, settings, login | 2–3 days to extract; 0.5–1 day tokens [I] | **High** |
| No design-token system | **Inherent-ish** (StyleKit is Labs/Controls) | Hard-coded hex/durations throughout | 0.5–1 day for a `Theme` singleton [I] | **High** |
| O(n) masonry pack / delegate churn | **Implementation** | `pack()` + `Repeater` + full scans | 3–5 days for incremental/C++ model [I] | **High** |
| Weak QML tooling vs TS/Rust | **Inherent, improving** | `qmllint`/`qmlls` 6.12 add workspace, go-to-C++, new warnings | Ongoing; no rewrite fixes it | Medium |
| Accessibility gaps | **Mostly implementation** | Focus trap/restore waived; custom viewport not exposed | 2–3 days [I] | **High** |
| Heavy packaging | **Inherent to WebEngine** | 95.6 MB Flatpak / 243.9 MB AppImage | Runtime bump + size trimming | Medium |
| LTS patch access for OSS | **Inherent to Qt** | LTS patches commercial-first | Use distro/Flatpak patches | Medium |
| UHD unproven | **Evidence gap** | No UHD machine | 1 day + hardware [I] | **High** |
| Blur fill-rate | **Inherent to any self-rendered blur** | MultiEffect docs warn | Keep low-res; already done | Low |
| Shader pipeline complexity | **Inherent** | `.qsb` only; no inline GLSL | Only if custom effects needed | Low |

### 5.1 Cost of component extraction + design tokens

The retro already recommends extracting `ArtworkCard`, `ZoomOverlay`, and
`DeckChrome`. [R] A realistic extraction:

- `ArtworkCard` (card, hover row, drag, NEW/tall badges): ~200–250 lines.
- `ZoomOverlay` (frame, backdrop, pages, lateral pass, scrim): ~300–350 lines.
- `DeckChrome` (header, chips, progress, offline control): ~180–220 lines.
- `HomeTile` / add tile: ~100–140 lines.
- `CommandPalette`, `CheatSheet`, `Settings`, `LoginOverlay`: ~350–450 lines.
- `Theme` singleton (colors, radii, durations, type scale): ~80–120 lines.

Main.qml drops to roughly 700–900 lines. Estimate **2–4 days** including test
updates, not weeks. [I] Benefits: fewer merge conflicts (the retro names
`Main.qml` as the integration hotspot), testable units, `qmllint` per file,
and a place to put tokens.

Design tokens are currently literals: `#0c0c0c`, `#181818`, `#ededed`,
`#101010`, radii 8/12/16, durations 250/520/640/820/900/1400. [R] Moving them
to a `pragma Singleton` `Theme.qml` is mechanical and low-risk. 6.11's
`override`/`virtual` and required properties make component contracts safer.
[S7]

**What extraction does not fix:** the layout architecture. Do the masonry
refactor separately; otherwise a clean `ArtworkCard` still gets recreated on
every window shift.

### 5.2 QML tooling

QML tooling in 2026 is better than its reputation: `qmllint` and `qmlls` gained
workspace support, go-to-C++ definition, more warnings (shadowing, recursive
instantiation, filename-vs-qmldir), and a `qmlpreview` build target in 6.12.
[S3] It is still weaker than TypeScript/Rust for typed component contracts and
compile-time guarantees. That is an inherent cost, but the repo already gates
UI tests with `QT_FATAL_WARNINGS=1`. [R]

### 5.3 Accessibility

Qt provides the bridge; the app must provide the semantics. Dekki's specific
gaps are focus trap/restore, tab order, live announcements, and keyboard
reordering. [R] These are fixable in days, and 6.11/6.12 improve the
underlying AT-SPI behaviour. [S7][S3] A rewrite would not automatically fix
them; a web UI would get DOM semantics more cheaply, which is Tauri's one
genuine accessibility advantage.

### 5.4 Packaging

The Flatpak/AppImage recipes are a real asset: reproducible, pinned, and
already smoke-tested. [R] A Tauri rewrite would have to solve WebKitGTK
packaging, where the system webview is a runtime dependency and bundling it in
an AppImage is awkward. GPUI would produce a small binary but would need a
separate answer for the login webview. Qt's size is the price of keeping
WebEngine in-process; that price is already paid.

---

## 6. Stay vs Tauri vs GPUI

### 6.1 What is kept vs rewritten

| Asset | Stay on Qt | Tauri | GPUI |
|---|---|---|---|
| C++ core (`DeckCore`, crawler, SQLite, cache, palettes) | Kept | Rewrite in Rust, or FFI (still pulls Qt Core/Sql/Network) | Rewrite in Rust |
| QML shell (~2k lines) | Kept, refactored | Rewrite in HTML/CSS/TS | Rewrite in GPUI/Rust |
| Embedded Pixiv login | Kept (WebEngine) | Webview + navigation/cookie handling; WebAuthn/passkey behaviour needs verification | **Lost** unless CEF is embedded |
| IME/CJK | Kept, verified | WebKitGTK/IBus; unverified for this app | text-input-v3/XIM exists; app-level composition unverified |
| AT-SPI | Kept, partial | DOM semantics via WebKitGTK; likely good | AccessKit Unix; less proven |
| Blur/ambient | Kept | CSS `filter`/`backdrop-filter`; blur of in-page content only; performance unverified | KDE-only compositor blur; no general content shader |
| Masonry | Kept, needs refactor | Reimplement in CSS/JS | Reimplement manually |
| Packaging | Kept (heavy) | New WebKitGTK dependency/runtime problem | Small binary, no webview |
| Tests (2,771 lines) | Kept | Rewritten | Rewritten |

### 6.2 Tauri: current state

- Stable line is **2.12.4** (14 Oct 2026); a **3.0.0-alpha.5** exists (14 Oct
  2026). Do not build a product on the alpha. [S26]
- Linux requires **WebKitGTK 4.1** system libraries. [S24]
- Tauri's `windowEffects` config explicitly says **Linux: Unsupported**. [S25]
  That means no compositor blur/vibrancy on Linux.
- In-page CSS `backdrop-filter` can blur content *inside* the webview; the
  Tauri issue tracker confirms it does not blur behind the window on
  Linux/Windows. [C][S27] Dekki's blur is in-page (artwork behind an overlay),
  so CSS could
  substitute — but its GPU cost on Intel UHD under WebKitGTK is unmeasured.
- WebKitGTK has documented Linux graphics failure modes (DMABUF, NVIDIA,
  compositing), with workarounds that disable accelerated compositing. [S24]
  These are mostly NVIDIA, not Intel, but they show the backend's fragility.
- Tauri would be the right choice if Dekki needed a web UI, web/mobile reach,
  or a much smaller shell than WebEngine — **not** because it would make the
  current Linux app faster.

### 6.3 GPUI: current state

- **0.2.2**, explicitly pre-1.0 with "often breaking changes between
  versions"; Apache-2.0. [S28]
- Linux Wayland supports `wp_text_input_v3`; X11 has an XIM handler. [S32]
  So the old "no IME" objection is no longer strictly true, but app-level
  Japanese composition is unverified.
- Accessibility uses `accesskit_unix`. [S31]
- Window background appearance supports `Blurred`, but it is "not always
  supported"; the Wayland implementation binds `org_kde_kwin_blur`, i.e.
  **KDE-only**. [S29][S30] On GNOME there is no upstream blur.
- There is no public custom-shader/effect element comparable to
  `ShaderEffect`; GPUI's shaders are internal to its wgpu renderer. A bespoke
  blur would mean forking GPUI or pre-blurring images. [I, from API surface]
- No webview. Embedded Pixiv login would be lost or require CEF. [I]
- Zed requires a Vulkan-capable GPU. [S34] That is a harder floor than Qt's
  OpenGL path on old Intel drivers.

GPUI is a strong toolkit for a GPU-native editor. Dekki is a web-login art
browser with a blur-heavy shell; GPUI removes exactly the two things Dekki
depends on (webview, general blur) and adds a Vulkan requirement.

### 6.4 Rewrite cost (estimates, not measurements)

| Path | Work | Calendar (one experienced dev) | Risk |
|---|---|---|---|
| Stay + refactor | Extract components, tokens, incremental masonry, a11y, UHD measurement | ~2 weeks | Low |
| Tauri | Rust core + web UI + WebKitGTK packaging + login/IME validation | 6–10 weeks | Medium–high |
| GPUI | Rust core + GPUI shell + custom blur + login replacement/CEF | 8–14 weeks | High |

These are planning estimates with wide error bars. [I] The point is the order
of magnitude: the refactor is days, the rewrites are months, and the rewrites
do not address the top two measured risks (masonry scaling, UHD evidence).

---

## 7. Consolidated feature/risk table

| Capability | Qt baseline | Nature | Risk | Tauri | GPUI |
|---|---|---|---|---|---|
| Frameless custom chrome | Works | Inherent OK | Low | Works (transparent/decorations) | Works |
| In-app blurred backdrop | Works, measured | Inherent OK | Medium (fill rate) | CSS blur, unverified perf | **No general blur**; KDE-only |
| Ambient palette wash | Works | Implementation | Low | CSS gradients | Custom |
| 5,000-card masonry | Works (<100 delegates) | Implementation | Medium | CSS/JS | Manual |
| 87k-work Deck | Untested; O(n) pack | Implementation | **High** | Same class of problem | Same class of problem |
| Deal / lateral pass | Works | Implementation | Low | CSS/JS | GPUI animation |
| Spring physics | Available, unused | Inherent OK | None | CSS easing | GPUI spring |
| CJK/IME composition | **Verified with IBus/Anthy** | Inherent OK | Low | WebKitGTK, unverified | Protocol exists, app unverified |
| AT-SPI / screen reader | Partial; bridge improving | Mixed | Medium | DOM semantics likely better | AccessKit, less proven |
| Embedded Pixiv login | **Works (WebEngine)** | Inherent strong | Low | Webview; passkey path unverified | **Missing** |
| SQLite/keyring/image cache | Works | Implementation | Low | Rewrite/FFI | Rewrite/FFI |
| Flatpak/AppImage | Works, heavy | Inherent | Medium | WebKitGTK runtime problem | Small binary |
| Intel UHD 60 Hz | **Unproven** | Evidence gap | **High** | Unproven | Vulkan required |
| Tooling | qmllint/qmlls, improving | Inherent | Medium | TS/Rust stronger | Rust |
| LTS/security | 6.12 LTS; OSS patch caveat | Inherent | Medium | Crate ecosystem | Git/0.x |

---

## 8. Verdict

**Stay on Qt 6 + QML.** It is not merely defensible; it is the lowest-risk path
for *this* product. The app already has the hard parts working: embedded
WebEngine login, real Japanese IME composition, AT-SPI, a Wayland-native
frameless shell, a 5,000-card virtualized grid, a measured low-resolution
blur, and reproducible Flatpak/AppImage recipes.

But the baseline is **adequate, not certified**, and the design record
overstates several Qt advantages. The honest position is:

- Qt is right because of **WebEngine + IME + AT-SPI + mature Wayland + an
  already-working blur pipeline**, not because it is the only toolkit that can
  blur or animate.
- The biggest risks are **implementation and evidence**: O(n) masonry layout,
  a 2k-line QML file, missing tokens, accessibility gaps, and no UHD
  measurement. A rewrite would carry all of those into a new language.
- Tauri is the only credible alternative, and only if **embedded login is
  dropped** or a web/mobile target appears. GPUI is not credible for Dekki
  today because it lacks a webview and a general blur path.

### Recommended sequence

1. **Do not rewrite.** Freeze the stack decision for the current v1 scope.
2. **Adopt Qt 6.12 LTS when the distribution runtime allows it.** Bump CMake
   to 3.25, keep 6.11.2 as the fallback, and test the 6.12 behaviour changes:
   hover throttling, required-property errors, JS coercion.
3. **Close the reduced-motion waiver** using 6.12's `motionPreference` (C++ →
   QML flag), replacing the env-only path.
4. **Extract components and a `Theme` singleton** before the next UI-heavy
   ticket; the retro already identifies `Main.qml` as the merge hotspot.
5. **Refactor the masonry layout** to incremental packing and a C++ model (or
   a recycling custom view), and remove per-delegate `clip`. Test 20k–87k
   works, not just 5k.
6. **Certify Intel UHD at 60 Hz** with GPU timings (RHI timestamps or
   `intel_gpu_top`), counting dropped frames via compositor callbacks — not
   frame-swap intervals alone. Publish the result or keep the waiver explicit.
7. **Use `RectangularShadow`** to replace the manual blurred rounded-rectangle
   workaround on Home tiles.

### Conditions that change the answer

| Condition | Consequence |
|---|---|
| Embedded Pixiv login is dropped (browser/code-paste only) | Tauri becomes a serious candidate; its webview advantage disappears and its WebKitGTK risk becomes the main cost. Run a spike. |
| A web, mobile, or multi-platform target becomes a requirement | Tauri. Qt is desktop-first; GPUI is desktop-only. |
| The team standardises on Rust and will not maintain C++/QML | Tauri (not GPUI) if login can stay in a webview. Budget the rewrite honestly. |
| Qt LTS patch access or LGPL obligations become unacceptable | Tauri; GPUI if no webview is needed. |
| UHD 60 Hz fails after layout/blur optimisation | Do not assume a rewrite fixes it. Measure GPU time first; GPUI's Vulkan path may be worse, and it has no blur. |
| A bespoke shader/glass effect becomes a product requirement | Qt is still the best of the three (`ShaderEffect`/QQEM), contrary to the "no shader" premise for GPUI. |
| KDE-only blur is acceptable and the login is removed | GPUI could be evaluated, but the 0.x API and Vulkan floor remain. |

---

## 9. Uncertainty register

| Claim | Status |
|---|---|
| Qt 6.12 API availability in Flatpak | **Unknown**: runtime is KDE 6.10 today; 6.12 runtime timing not verified. |
| `motionPreference` reachable from QML without a C++ bridge | **Inferred**: `QStyleHints::accessibility` is C++-documented; the QML `StyleHints` wrapper's forwarding is not documented. |
| Intel UHD 60 Hz performance | **Unmeasured**; explicit waiver. |
| 87k-work layout cost | **Inferred** from O(n) `pack()`; only 5k tested. |
| Tauri CSS blur performance on UHD/WebKitGTK | **Unmeasured**. |
| Tauri passkey/WebAuthn in WebKitGTK | **Unverified**; Pixiv login uses OAuth/2FA. |
| GPUI Japanese IME end-to-end | **Unverified**; protocol support exists, app-level composition untested. |
| GPUI blur on GNOME | **Verified absent** in upstream (KDE-only protocol); a custom fork could add it. |
| Qt 6.12 hover throttle visible in Dekki | **Inferred**; depends on pointer/card animation overlap. |
| Rewrite cost estimates | **Planning estimates**, not measured. |

---

## 10. Sources

All URLs accessed **19 October 2026**.

| ID | Source |
|---|---|
| S1 | Qt Wiki, *Qt 6.12 Release* — https://wiki.qt.io/Qt_6.12_Release |
| S2 | Qt Blog, *Qt 6.12 LTS Released!* (30 Sep 2026) — https://www.qt.io/blog/qt-6.12-released |
| S3 | Qt 6.12 docs, *What's New in Qt 6.12* — https://doc.qt.io/qt-6/whatsnew612.html |
| S4 | Qt 6.12.0 release note — https://code.qt.io/cgit/qt/qtreleasenotes.git/plain/qt/6.12.0/release-note.md |
| S5 | Qt Wiki, *Qt 6.12 Known Issues* — https://wiki.qt.io/Qt_6.12_Known_Issues |
| S6 | Qt Wiki, *Qt 6.11 Release* — https://wiki.qt.io/Qt_6.11_Release |
| S7 | Qt 6.11 docs, *What's New in Qt 6.11* — https://doc.qt.io/qt-6/whatsnew611.html |
| S8 | Qt 6.11.2 release note — https://code.qt.io/cgit/qt/qtreleasenotes.git/plain/qt/6.11.2/release-note.md |
| S9 | Qt Wiki, *Qt 6.11 Known Issues* — https://wiki.qt.io/Qt_6.11_Known_Issues |
| S10 | Qt 6.9 docs, *What's New in Qt 6.9* — https://doc.qt.io/qt-6/whatsnew69.html |
| S11 | Qt 6.10 docs, *What's New in Qt 6.10* — https://doc.qt.io/qt-6/whatsnew610.html |
| S12 | Qt 6.12 docs, *MultiEffect QML Type* — https://doc.qt.io/qt-6/qml-qtquick-effects-multieffect.html |
| S13 | Qt 6.12 docs, *ShaderEffect QML Type* — https://doc.qt.io/qt-6/qml-qtquick-shadereffect.html |
| S14 | Qt 6.12 docs, *SpringAnimation QML Type* — https://doc.qt.io/qt-6/qml-qtquick-springanimation.html |
| S15 | Qt 6.12 docs, *ListView QML Type* — https://doc.qt.io/qt-6/qml-qtquick-listview.html |
| S16 | Qt 6.12 docs, *GridView QML Type* — https://doc.qt.io/qt-6/qml-qtquick-gridview.html |
| S17 | Qt 6.12 docs, *Qt Quick Effect Maker* — https://doc.qt.io/qt-6/qtquickeffectmaker-index.html |
| S18 | Qt 6.12 docs, *Item QML Type* (layer properties) — https://doc.qt.io/qt-6/qml-qtquick-item.html |
| S19 | Qt 6.12 docs, *QAccessibilityHints* — https://doc.qt.io/qt-6/qaccessibilityhints.html |
| S20 | Qt 6.12 docs, *Accessible QML Type* — https://doc.qt.io/qt-6/qml-qtquick-accessible.html |
| S21 | Qt 6.12 docs, *TextInput QML Type* — https://doc.qt.io/qt-6/qml-qtquick-textinput.html |
| S22 | Qt 6.12 docs, *Performance considerations and suggestions* — https://doc.qt.io/qt-6/qtquick-performance.html |
| S23 | Qt 6.12 docs, *Qt Releases* (LTS policy) — https://doc.qt.io/qt-6/qt-releases.html |
| S24 | Tauri v2 docs, *Prerequisites* and *Linux Graphics Issues* — https://v2.tauri.app/start/prerequisites/ , https://v2.tauri.app/develop/debug/linux-graphics/ |
| S25 | Tauri v2 config reference, `windowEffects` ("Linux: Unsupported") — https://v2.tauri.app/reference/config/ |
| S26 | Tauri releases (2.12.4 stable; 3.0.0-alpha.5) — https://github.com/tauri-apps/tauri/releases |
| S27 | Tauri issue #2827, backdrop-filter only affects DOM — https://github.com/tauri-apps/tauri/issues/2827 (community) |
| S28 | GPUI crate 0.2.2 / pre-1.0 notice — https://docs.rs/gpui/latest/gpui/ , https://crates.io/crates/gpui |
| S29 | Zed/GPUI Wayland window (`org_kde_kwin_blur`) — https://github.com/zed-industries/zed/blob/main/crates/gpui_linux/src/linux/wayland/window.rs |
| S30 | GPUI `WindowBackgroundAppearance` — https://github.com/zed-industries/zed/blob/main/crates/gpui/src/platform.rs |
| S31 | GPUI Linux `accesskit_unix` dependency — https://github.com/zed-industries/zed/blob/main/crates/gpui_linux/Cargo.toml |
| S32 | GPUI Wayland text-input-v3 client — https://github.com/zed-industries/zed/blob/main/crates/gpui_linux/src/linux/wayland/client.rs |
| S33 | GPUI spring animation API — https://github.com/zed-industries/zed/blob/main/crates/gpui/src/elements/animation.rs |
| S34 | Zed docs, *Linux* (Vulkan requirement) — https://zed.dev/docs/linux |
| S35 | Intel ARK, Core i7-8550U / UHD Graphics 620 — https://www.intel.com/content/www/us/en/products/sku/122589/intel-core-i78550u-processor-8m-cache-up-to-4-00-ghz/specifications.html |
| S36 | qutebrowser issue #8909, QtWebEngine 6.11 rendering (community) — https://github.com/qutebrowser/qutebrowser/issues/8909 |
| S37 | Qt 6.12 docs, *Wayland and Qt* — https://doc.qt.io/qt-6/wayland-and-qt.html |

Repository evidence: `DESIGN.md`, `README.md`, `docs/development/validation.md`,
`docs/development/retro.md`, `docs/design/ui-ux.md`, `CMakeLists.txt`,
`qml/Main.qml`, `src/`, `tests/`, `packaging/README.md`,
`packaging/appimage/fedora44.lock`.
