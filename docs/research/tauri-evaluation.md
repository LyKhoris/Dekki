# Switching Dekki to Tauri — evaluation

**Date:** 2026-10-19  
**Scope:** Tauri 2.x on Linux/Wayland as a replacement for Dekki's Qt 6 + QML
shell and C++ core. No code was changed.  
**Inputs read:** `DESIGN.md`, `docs/development/validation.md`,
`docs/design/ui-ux.md`, `README.md`, `src/` and `qml/` layout.  
**Evidence labels:** **[V]** verified against a primary source or a local
measurement, **[I]** inferred from verified facts, **[U]** uncertain / needs a
spike. Effort figures are **[E]** estimates, not measurements.

---

## Verdict first

**Do not migrate Dekki to Tauri in October 2026.** Tauri is a credible toolkit,
but on Linux it is built on exactly the subsystem Dekki's design is most
dependent on — WebKitGTK — and it removes the two things Qt currently gives
Dekki for free:

1. **True window vibrancy is not supported.** Tauri's own configuration
   reference marks `windowEffects` as **Linux: Unsupported** [4]. The
   `window-vibrancy` crate says the same: *"Linux: Unsupported, Blur and any
   vibrancy effects are controlled by the compositor"* [5]. Tauri's windowing
   maintainers have not implemented it; their stated position is that Linux
   blur belongs to the compositor and that supporting it would force users to
   install compositor extensions [6]. CSS `backdrop-filter` does **not** solve
   this: it only blurs DOM content behind an element, never the desktop behind
   the window [7].
2. **The measured cost goes up, not down.** On this machine, WebKitGTK 2.54.1
   (the engine Tauri uses) needed ≈425 MB PSS for a blank window and ≈527 MB
   with 5,000 DOM cards, versus ≈111 MB for the current Dekki Qt binary in an
   offscreen software run. A full-viewport `backdrop-filter` over scrolling
   content added ≈8.3 ms of main-thread work per frame under llvmpipe. Details
   in §4.

Tauri would improve Dekki only under a different product constraint: if the
"true backdrop blur/vibrancy" requirement were dropped in favour of opaque
in-page glass, and if a measured WebKitGTK spike proved 5,000 cards, IME,
Orca and packaging on the target hardware. None of those conditions is
established today.

---

## 1. Current Tauri/WRY architecture on Linux

### 1.1 The stack

Tauri is a Rust application framework that embeds the platform webview. On
Linux the chain is:

```
Tauri (Rust) → tauri-runtime-wry → WRY → WebKitGTK (GTK3, webkit2gtk-4.1)
                                  → TAO  → GTK3 window / event loop
```

Tauri's architecture page describes WRY as the abstraction that selects the
platform webview and TAO as the windowing layer [1]. WRY's README states that
Linux uses WebKitGTK and lists `webkit2gtk-4.1` as the dependency on Arch,
Debian/Ubuntu and Fedora [2]. Tauri's stable 2.x line is therefore a **GTK3 +
WebKitGTK 4.1 API** application, not GTK4.

That matters: the GTK4/WebKitGTK 6.0 port is still an open migration
(`wry` PR #1530, `tauri` issue #12562) and is not the shipped 2.x path [25][26].
Dekki would inherit GTK3's windowing and input path, including its Wayland
fractional-scaling and client-side-decoration behaviour, not GTK4's.

The rendering path inside WebKitGTK is multi-process. The UI process owns the
GTK widget; a separate **WebKitWebProcess** renders web content; a
**WebKitNetworkProcess** handles networking; a GPU process may be present.
Since WebKitGTK 2.41 the default accelerated path shares buffers between web
and UI processes as **DMABUF** via EGL/GBM; the older WPE/X11 paths are the
fallback when DMABUF is disabled [13]. Since WebKitGTK 2.54 the web-process
compositor uses **Skia** instead of TextureMapper, with damage-aware
compositing and batched painting [9][10]. That is a genuine improvement over
the WebKitGTK that produced most of the older Tauri performance complaints.

### 1.2 WebKitGTK version in October 2026

- **Current stable: WebKitGTK 2.54.1, released 2026-10-02** [11].
- 2.54.0, released 2026-09-16, switched the compositor to Skia, removed the
  Cairo 2D path, made threaded tile rendering the only path, and enabled
  damage-aware composition by default [9][10].
- 2.54.1 fixes, among other things, filter-surface alignment to the device
  pixel grid, filter rendering under transforms, and an input-method
  delete-surrounding bug in `contenteditable` [11].
- WebKitGTK 2.56 is expected in **spring 2027** [9].

WebKitGTK is not one version in the wild. Flatpak pins it via the runtime;
AppImage bundles it; distro packages vary. Tauri publishes a
webview-version table for this reason [28]. Any Dekki/Tauri performance or
correctness claim must name the WebKitGTK version.

### 1.3 Current Wayland / EGL / DMABUF / GPU bugs

These are the known failure modes Tauri documents or tracks:

| Issue | Status / evidence | Impact on Dekki |
|---|---|---|
| NVIDIA DMABUF renderer produces blank/white windows, flicker, resize crashes, `AcceleratedSurfaceDMABuf was unable to construct a complete framebuffer`, or `Gdk-Message: Error 71 (Protocol error) dispatching to Wayland display` | Tauri's Linux graphics guide documents the symptoms and workarounds: `__NV_DISABLE_EXPLICIT_SYNC=1`, then `WEBKIT_DISABLE_DMABUF_RENDERER=1`, then `WEBKIT_DISABLE_COMPOSITING_MODE=1` [3] | High if any target user is on NVIDIA; the fallback disables the fast path for everyone if shipped unconditionally |
| WebGL/canvas can silently fall back to a software rasterizer; WebKitGTK masks the renderer string as `Apple GPU`, so the app cannot detect it | Tauri's Linux graphics guide, "Silent failures: WebGL and canvas" [3] | Directly relevant to any shader/blur work; a canvas path may look correct but run at software speed |
| Window transparency is unreliable on some Linux/GPU combinations; WRY issue #1667 is **open**, labelled `status: upstream`; maintainer: "webkitgtk + nvidia = problematic" [15] | WRY #1667, opened 2026-02-09 [15] | Blocks any transparent/glass window design, including a "fake vibrancy" attempt |
| AppImage built with the 2.11 bundler bundles the build host's `libwayland-client`; on Mesa 25+ WebKit's web process aborts with `EGL_BAD_PARAMETER`, leaving a blank window | Fixed at source by Tauri PR #16062 (merged 2026-09-25, CLI/bundler 2.12) [16]; ecosystem was still bumping to 2.12 in October 2026 | A packaging trap, not a permanent defect — but it shows how coupled the Linux bundle is to Mesa/Wayland |
| Transparent windows + NVIDIA can crash (GBM / Error 71) or ghost/black-corner | Tauri issue #14924, reproduced with `transparent: true` [29] | Same class as above; avoid transparency |

**Assessment [I]:** the DMABUF path is materially better than it was in
2023–2024, and the 2.54 Skia compositor removes some historical excuses.
But the failure surface is still GPU/driver/compositor-shaped, and Dekki's
floor (Intel UHD) is exactly the class of hardware where WebKitGTK's
accelerated path has had the least public validation. No Intel UHD Tauri
measurement was found.

---

## 2. True backdrop blur / vibrancy on Linux

This is the decisive requirement. There are three different things called
"blur", and Tauri supports only two of them.

### 2.1 Desktop-behind-window vibrancy — **not available**

- Tauri's config reference: `WindowConfig.windowEffects` → **Linux:
  Unsupported** [4].
- `Window::set_effects` docs: **Linux: Unsupported** [4].
- `window-vibrancy` README: **Linux: Unsupported**; blur is controlled by the
  compositor [5].
- TAO issue #137: maintainer's position is that Linux blur belongs to the
  compositor and "I don't think we should support Linux for this, too much
  work and users can easily configure their compositor"; a later comment says
  the README note remains accurate "at least if we don't want to force users
  to install gnome extensions" [6].
- Tauri issue #2827: a maintainer states plainly that on Linux and Windows,
  `backdrop-filter` "only affects DOM elements, anything behind the window
  will not be blurred. The solution is to blur the window itself. It is not
  currently implemented" [7].

On KDE, a transparent window can be blurred by KWin if the window sets a blur
mask through KWin's protocol; Tauri exposes no such API. On GNOME there is no
client-controlled blur without an extension. So "true vibrancy" is
**compositor-dependent and not exposed** — exactly the moat `DESIGN.md`
attributes to Qt.

### 2.2 In-page backdrop blur — **works, with a cost**

CSS `backdrop-filter` is supported in WebKitGTK. The GTK/WPE port gained it in
2020 (WebKit bug 169988, RESOLVED FIXED, r264968) [8]. This blurs whatever the
page has already painted behind the element — artwork, cards, gradients — not
the desktop.

This is enough for most of Dekki's *visual* recipe:

- grid/home ambient = a palette-derived gradient (no blur needed);
- zoom bloom = a blurred copy of the opened artwork;
- glass chips/headers = `backdrop-filter` over the app's own art.

But it is not "vibrancy" in the sense of the app window revealing the desktop.

### 2.3 Is the blur cheap? Local measurement says no when it changes every frame

I measured the actual engine, not a Tauri wrapper. Method: WebKitGTK 2.54.1,
GTK3, Xvfb 1400×900, `LIBGL_ALWAYS_SOFTWARE=1` (Mesa llvmpipe), a 5,000-card
absolutely-positioned grid (two child nodes per card), programmatic 9 px/frame
scroll, 400 frames after warm-up. The probe measures both frame intervals and
main-thread work around `scrollBy` + forced layout.

| Mode | Cards | Mean frame interval | Main-thread work mean | Work p95 |
|---|---:|---:|---:|---:|
| Baseline | 50 | 33.65 ms | 0.09 ms | 1 ms |
| Baseline | 5,000 | 33.59 ms | 0.19 ms | 1 ms |
| Full-viewport `backdrop-filter: blur(40px)` | 5,000 | **47.81 ms** | **8.49 ms** | 10 ms |
| Cards with `box-shadow` | 5,000 | 37.84 ms | 0.13 ms | 1 ms |

**How to read this [V/I]:**

- Xvfb caps the baseline at ≈30 Hz (50 cards and 5,000 cards both sit at
  ≈33.6 ms), so **the absolute interval is not a 60 Hz claim**. The useful
  numbers are the deltas.
- 5,000 non-virtualized cards did **not** slow the main thread versus 50 cards
  (0.19 ms vs 0.09 ms). That is encouraging for a virtualized web grid — but
  it does not prove 60 fps, because raster/compositing happen off the measured
  thread and the display was capped.
- A full-viewport `backdrop-filter` over scrolling content **did** add ≈8.3 ms
  of main-thread work per frame and pushed the interval to ≈47.8 ms (≈21 fps)
  under llvmpipe. This is the "blur changes every frame" case. Dekki's design
  deliberately avoids it (ambient uses a 128×128 cached gradient; the zoom
  blurs one still artwork), so a disciplined Tauri port could avoid this cost
  by pre-blurring the artwork into an image and animating opacity, not by
  running `backdrop-filter` over the grid.
- The `box-shadow` result is noisy (p99 90 ms, max 1.55 s) but shows shadow
  rasterization is not free; Dekki's card material uses soft shadows.

**Conclusion:** Tauri can reproduce Dekki's *in-page* blur look if the blur is
static/pre-rendered. It cannot reproduce true window vibrancy. If the product
requirement is literal "true backdrop blur/vibrancy", Tauri fails on Linux
today.

---

## 3. WebGL / WebGPU / canvas / custom shaders

### 3.1 WebGL

WebKitGTK 2.40 (March 2023) switched WebGL to **ANGLE** and enabled **WebGL2**
[12]. WebGL2 is therefore available in Tauri on Linux. However:

- Tauri's own guide warns that WebGL2 context creation can succeed while the
  backend is a software rasterizer or a slow presentation path, and that
  WebKitGTK masks `WEBGL_debug_renderer_info` as `Apple GPU`, so the app cannot
  detect it [3]. A shader path can be silently slow in production.
- The ANGLE path goes through the same EGL/DMABUF stack described in §1.3.
- CSS filters and `backdrop-filter` are separate from WebGL; you cannot apply
  a custom GLSL pass to the whole UI scene graph. A shader only affects a
  `<canvas>` you draw into.

### 3.2 WebGPU

No WebKitGTK WebGPU enablement was found in the 2.54/2.56 material; WebKitGTK
2.54's graphics work is Skia/WebGL/WebXR, not WebGPU [9][10]. Tauri issue #6381
described WebGPU as unavailable through Tauri's webview flags [30]. Treat
WebGPU as **not available** on this target **[I/U]**.

### 3.3 What this means for Dekki

Dekki does not currently use custom shaders. Its ambient is a cached palette
gradient plus a low-resolution blur; its zoom bloom is a blurred still. Those
are reproducible with CSS filters, pre-blurred images, and opacity crossfades.
`QQEM`/custom shader passes are a *capability* Qt offers that Tauri does not
expose at the scene-graph level, but losing it costs Dekki little **today**
**[I]**.

The real shader-adjacent risk is different: if the port reaches for
`backdrop-filter` or a full-screen canvas to fake vibrancy, the measured cost
in §2.3 and the silent-software-WebGL risk in §3.1 both bite.

---

## 4. Performance and memory for a 5,000+ card virtualized grid

### 4.1 What Dekki has measured on Qt

From `docs/development/validation.md`:

- 5,000-image scripted scroll on a Ryzen iGPU: **8.390 ms mean**, p95 9.324 ms,
  p99 11.183 ms, max 41.302 ms (frame-swap intervals, 120 Hz display) [V,
  project evidence].
- Original stack spike: ≈**5.6 ms** mean on discrete GPU, low-end iGPU and
  llvmpipe; a full-window `MultiEffect` blur did not change it because
  `layer.enabled` caches the effect [V, project evidence].
- Grid virtualization keeps **fewer than 100 card delegates** for a 5,000-work
  Deck (`ui_test`) [V, project evidence].

So the Qt baseline is strong and already virtualized. The bar for Tauri is
"match ≈8 ms p99 on the target GPU while keeping memory flat."

### 4.2 What Tauri/WebKitGTK evidence exists

Historical Tauri evidence is bad but partly stale:

- Tauri issue #3988 ("Bad performance on linux") is the canonical thread.
  Reports include 3,000 DOM elements lagging/freezing on WebKitGTK while
  Firefox/Electron were fine (2022); "entries disappearing, lagging
  animations" with a virtualized list of a couple thousand elements on Fedora
  40 (2024); a port from Tauri to Electron because of Linux performance (2024);
  ~50% FPS drop in a React/Solid app on Linux vs a browser (2025); Three.js
  WebGL dropping to ~2 fps on Ubuntu/Arch while Windows/macOS were fine (2025)
  [14]. Tauri maintainers acknowledge the reports and say they want to replace
  or offer alternatives to WebKitGTK, but the stable Linux path remains
  WebKitGTK [14].
- WebKitGTK 2.54 is a real inflection point: Skia compositor, damage-aware
  composition, batched painting, GPU atlas for raster uploads, and async
  scrolling fixes. Igalia reports **≈36% MotionMark improvement** and ≈45% on
  the composition-focused variant on a Raspberry Pi 4, with the GPU less busy
  [9][27]. MotionMark animates nearly the whole viewport, so real-world
  damage-tracked content can benefit more [9].

**No public Tauri benchmark of a 5,000-card masonry grid on Intel UHD was
found.** That is the central evidence gap.

### 4.3 My engine-level probe

The probe in §2.3 is the closest local evidence: it is WebKitGTK 2.54.1, the
same engine Tauri embeds, with 5,000 cards. Results:

- 5,000 absolutely-positioned cards cost **0.19 ms** of main-thread
  scroll+layout work per frame under llvmpipe, versus 0.09 ms for 50 cards.
  This suggests a virtualized web masonry grid is feasible and that 5,000
  model items do not inherently melt WebKitGTK's layout.
- But baseline frame interval was capped at ≈33.6 ms by Xvfb, so this is **not**
  a 60 fps proof. It also used gradients, not 5,000 decoded JPEGs, and did not
  exercise image decode, texture upload, or WebKit's image cache.
- A realistic port must still test: 100–200 visible `<img>` cards at true
  aspect ratios, progressive full-res swap in the zoom, and scroll-settle
  palette updates. Those are where WebKitGTK's image decoding and layer
  management differ from Qt's `QQuickPixmap`/texture path **[I]**.

**Verdict on performance [I/U]:** plausible, not demonstrated. A Tauri port
must be benchmarked with the same generated 5,000-image corpus and the same
frame-interval methodology before any commitment. The Qt implementation already
meets the budget on the available hardware; Tauri starts from zero and carries
a documented history of Linux DOM/animation regressions.

### 4.4 Memory — the clearest regression

Local PSS measurements, same machine, same date, software rendering:

| Process set | PSS |
|---|---:|
| Minimal GTK3 window (Python/GTK, Xvfb, llvmpipe) | ≈42 MB |
| WebKitGTK blank page: UI process + WebKitWebProcess + WebKitNetworkProcess | ≈118 + 288 + 19 = **≈425 MB** |
| WebKitGTK with 5,000 absolutely-positioned cards | ≈122 + 386 + 19 = **≈527 MB** |
| Current Dekki Qt binary, offscreen + `QT_QUICK_BACKEND=software`, isolated dirs | **≈111 MB** |

Caveats: the WebKit UI process here is Python, not Rust; a Tauri shell would
likely be smaller (tens of MB, not 118 MB). The web process dominates and
would remain. llvmpipe inflates graphics memory; a real GPU may reduce it.
The 5,000-card run is deliberately **not virtualized**, so its +100 MB is an
upper bound on "if virtualization fails", not the expected steady state.

Even with those caveats, the blank-window comparison is directionally clear:
**a Tauri app carries a multi-process WebKit stack whose baseline is several
times the current single-process Qt app [V/I]**. For a "light by default,
old laptop" constraint, that is a regression, not a win.

---

## 5. CJK shaping, IME, AT-SPI accessibility

### 5.1 Shaping and fallback

WebKitGTK uses the same class of stack as Qt for complex text: HarfBuzz for
shaping, fontconfig for fallback, and system CJK fonts (Noto CJK on the
validation machine). Dekki already depends on system CJK fonts and a configured
IBus engine [V, `validation.md`]. I found no evidence of a CJK shaping
regression specific to WebKitGTK; this is likely **parity** **[I]**, but a
glyph-level comparison of the actual tag strings (`レゼ`, `チェンソーマン`) is
still required.

One caveat: WebKitGTK's font fallback is per-platform and can differ in which
CJK font wins. If Dekki's typography cares about a specific Japanese face, the
port must bundle or `@font-face` it, exactly as it bundles Inter today.

### 5.2 IME

- The old Tauri v1 IME bug (fcitx5, KDE/Wayland, Chinese input) was fixed in
  **WRY 0.29 / Tauri v2**; the issue is closed and a commenter confirms "IMEs
  work like a charm" on v2 [18].
- WebKitGTK 2.54.1 still fixed "text deleted by input method delete-surrounding
  in contenteditable" [11], which shows IME edge cases are still being actively
  fixed in October 2026. Dekki uses a plain text field, not `contenteditable`,
  so this specific bug likely does not apply **[I]**.
- Dekki's Qt build has a **real IBus/Anthy composition pass** on the Framework
  13: romaji → Space → kanji → Enter commits composition without searching;
  a second Enter searches [V, `validation.md`]. Tauri has no equivalent
  evidence for this app.

**Assessment:** Tauri v2 should support IBus/Anthy through GTK's IM context,
but this is **unverified for Dekki** and must be a gate in any spike. There is
no reason to believe it is fundamentally broken; there is also no evidence it
matches the current passing test.

### 5.3 Accessibility

WebKitGTK exposes web content through AT-SPI, and ARIA maps to accessible
roles/names. But there is a known gap:

- **WebKit bug 268154**: the accessible object with the `document-web` role
  should implement `AtspiText`; it does not. Status: **NEW**, reported
  2024-01-26, last modified 2024-03-01 [19]. Orca's generic web support relies
  on this; the effect is that top-level document text may not be readable until
  the user tabs into the document. The Orca meta-issue is GNOME GitLab #493
  [31].
- This is the same class of issue reported by other WebKitGTK/GTK desktop apps
  (e.g. Wails discussion #4535, which points at 268154) [31].

Qt Quick accessibility is not perfect either, and Dekki's current evidence is
limited to checked/unchecked state and accessible names in `ui_test`, not an
Orca session [V, `validation.md`]. But replacing a stack whose a11y behavior is
at least locally testable with one that has an **open upstream AT-SPI text
bug** is a risk, not an improvement. A Tauri port would need an Orca pass on
Home, Deck grid, zoom, and the ⌘K palette before it could claim parity.

---

## 6. Frameless chrome, drag regions, window controls, HiDPI

### 6.1 Frameless chrome and drag regions

Tauri supports `"decorations": false` and `data-tauri-drag-region`, with
`startDragging()` / `toggleMaximize()` APIs for custom titlebars [23]. That is
sufficient to draw Dekki's top-edge hover window controls in HTML/CSS.

Caveats:

- Tauri's own docs show a manual `mousedown` fallback because the attribute
  path has had edge cases (double-click maximize, text selection) [23].
- Wayland native resize/drag hit areas are a known pain point in Tauri apps;
  reports describe native resize-drag not working under Wayland and requiring
  workarounds **[U]**. I did not find a single canonical Tauri issue that
  covers every compositor, so this needs a GNOME/KDE Wayland test.
- Tauri 2.12's bundler fix stopped forcing `GDK_BACKEND=x11` in AppImages, so
  current packages can run natively on Wayland [16]. Older packages ran through
  XWayland, which changes drag/resize behavior.

Qt currently gets client-side chrome from the QML scene with `Qt::FramelessWindowHint`
and platform move/resize; it already ships and is tested. Tauri is capable but
not obviously better, and adds a JS/native boundary for every window action.

### 6.2 Window controls

All three controls (minimize/maximize/close) are one IPC call each. Drawing
them is easy. The risk is not capability but **hit-testing and hover reveal**:
Dekki hides controls until the pointer nears the top edge. In a webview, a
full-window transparent overlay that captures pointer events can steal clicks
from the grid; the implementation must carefully use `pointer-events: none`
and a small hover strip. This is solvable, but it is new code and a new class
of bug (event capture versus native hit-testing) **[I]**.

### 6.3 HiDPI / fractional scaling

- WebKitGTK 2.54.1 explicitly fixed "Align the filter surface with the device
  pixel grid" and filter rendering under transforms [11] — directly relevant to
  blurred/scaled artwork at 2× scale.
- GTK3 on Wayland handles fractional scaling through the compositor's viewport;
  WebKitGTK follows the GTK scale factor. This generally works, but GTK3's
  fractional-scaling path is older than GTK4's and than Qt 6's.
- Dekki's validation machine runs 2880×1920 at scale 2.0 [V, `validation.md`],
  which is integer scaling; the harder 1.25/1.5 cases are untested on both
  stacks.

**Assessment:** integer HiDPI is fine; fractional scaling and mixed-DPI
multi-monitor are **[U]** and must be tested. Qt 6 is the more mature choice
here.

---

## 7. Flatpak / AppImage, WebKitGTK runtime deps, bundle size, keyring

### 7.1 Runtime dependency

Tauri on Linux requires `webkit2gtk-4.1` (GTK3) plus GTK3, libsoup3, and the
usual GLib/GIO stack [2]. On this Fedora 44 machine, `webkit2gtk4.1` 2.54.1
reports an installed size of **100,280,571 bytes (~100 MB)** (local `rpm -q`
measurement) [V]. That is the floor for any self-contained bundle; Flatpak can
share it via the runtime.

### 7.2 Flatpak

Tauri publishes a Flathub guide using `org.gnome.Platform` / `org.gnome.Sdk`,
with `--socket=wayland`, `--socket=fallback-x11`, `--device=dri`,
`--share=ipc`, and Rust/Node SDK extensions [21]. WebKitGTK comes from the
GNOME runtime, so the app layer is small. Dekki's current Flatpak is
**95,604,112 bytes** [V, `validation.md`].

A Tauri Flatpak would be broadly comparable in app-layer size, but:

- It must add `--talk-name=org.freedesktop.secrets` (or equivalent) for the
  keyring, just as the Qt recipe includes `secret-tool` and Secret Service
  access [V, `packaging/README.md`].
- The runtime's WebKitGTK version, not the app's, determines rendering
  behavior. That is good for consistency and bad for "ship a fix now".
- The Flatpak runtime download is large regardless of toolkit; "Tauri is
  small" refers to the app binary, not the user's installed footprint.

### 7.3 AppImage

Tauri's AppImage guide says the bundle grows **from the 2–6 MB range to
70+ MB** because it bundles dependencies; it also warns to build on the oldest
base system you support (Ubuntu 22.04 / Debian 12) because of glibc and
WebKitGTK 4.1 availability [20]. Add GStreamer only if media playback is
needed (`bundleMediaFramework`, +15–35 MB) [20].

Dekki's current AppImage is **243,943,928 bytes** [V, `validation.md`] because
it bundles Qt WebEngine. A Tauri AppImage would likely be **smaller** — plausibly
100–180 MB with WebKitGTK and its dependencies **[E/I]** — but still not the
"2–6 MB Tauri app" figure. It would also inherit the AppImage/EGL trap fixed in
Tauri 2.12 [16]; pinning the CLI version and testing on Mesa 25+ is mandatory.

The honest packaging summary: **Tauri improves the AppImage size versus Qt
WebEngine, and is roughly neutral versus the Flatpak.** It does not make Dekki
"tiny", because WebKitGTK is the new heavy dependency. Tauri's size guide is
about stripping the Rust binary (LTO, `opt-level="s"`, `strip`, unused
commands); it does not remove the system webview dependency [24].

### 7.4 SQLite and keyring

- **SQLite:** Tauri has an official `tauri-plugin-sql` (SQLx-based) and Rust
  apps can use `rusqlite` directly. The schema, date-window crawler, ranking,
  and cache metadata are portable SQL/logic; the C++ access code is not.
  No architectural blocker.
- **Keyring:** Dekki currently shells out to `secret-tool` over stdin
  (`src/platform/keyring.cpp`), with a 30 s timeout and no secret in argv
  [V, source]. That is trivially portable to a Tauri command that spawns the
  same binary. Rust's `keyring` crate also offers a Secret Service store
  (`dbus-secret-service-keyring-store` / `zbus-secret-service-keyring-store`)
  [22]. A community `tauri-plugin-keyring` exists; it is not an official
  plugin, so I would use the crate directly or keep `secret-tool`.
- **Image cache:** Tauri's asset protocol or a custom URI scheme can serve
  files from the cache directory. The browser then decodes them. Dekki's
  current pipeline decodes at render size and controls memory explicitly
  (`ImageCache`, LRU, palette once per work) [V, `validation.md`]. In a webview
  you lose some control over decode size and image-cache memory; serving
  already-resized thumbnail files mitigates this, but browser decode caching
  and eviction are not the same as `QQuickPixmap` + explicit LRU **[I]**.

---

## 8. Migration cost from C++/QML

### 8.1 What exists

From the source tree:

| Area | Size | Qt coupling |
|---|---:|---|
| `src/core` (crawler, SQLite, session, cache, palette) | ~1,770 lines C++ | `QString`, `QJson*`, `QSqlDatabase`, `QNetworkAccessManager`, `QImage`, `QTimer` |
| `src/ui/controller.*` + settings + image provider | ~700 lines C++ | Qt Quick types, signals/slots, `QQuickImageProvider` |
| `qml/Main.qml` + `Login.qml` | ~2,062 lines QML | Qt Quick Controls, `MultiEffect`, `FrameAnimation`, `Flickable`, `TapHandler` |
| Tests | `core_test` 24 cases, `ui_test` 8 cases [V, `validation.md`] | Qt Test + offscreen QPA |

### 8.2 What is reusable

**Reusable as design/spec, not as code:**

- Product decisions, schema shape (works / decks / `deck_works` / `settings` /
  cache metadata), crawl DAG and gap detection, ranking, SFW/R-18 filtering,
  Keep/share semantics, LRU protection, palette-once policy, freshness rules.
- The test cases are excellent behavioral specs; they can be ported one-to-one.
- The SQL schema and migrations.
- The `secret-tool` keyring approach.
- The generated 5,000-image corpus and measurement methodology.

**Reusable as code only with a bridge:**

- The C++ core. It is not Qt-free: it uses `QSqlDatabase`, `QNetworkAccessManager`,
  `QImage`, `QString`, `QJson*`. To keep it, you would expose it through `cxx`
  or a sidecar process — and then you still ship Qt Core/Gui/Network/Sql,
  defeating most of the bundle/memory argument. **Not recommended** **[I]**.

**Must be rewritten:**

- All QML (2,062 lines) into HTML/CSS/TS (or a framework).
- The controller/model layer (558 lines) into Rust commands + frontend state.
- The image provider and palette/decode glue.
- Packaging recipes, CI, desktop/AppStream metadata wiring.
- The embedded login flow (Qt WebEngine → Tauri webview/window, with IPC
  isolation for the untrusted Pixiv page).

### 8.3 Effort estimate **[E]**

Assuming one experienced developer who knows both Qt and Rust/TS, and reusing
the existing specs and corpus:

| Stage | Estimate |
|---|---:|
| Spike: Tauri shell + 5,000-card virtual grid + login + IME + Orca + Flatpak/AppImage + Intel UHD/llvmpipe measurement | **2–3 weeks** |
| Core rewrite to Rust (SQLite, crawler, session/PKCE, cache, palette) with ported tests | **6–10 weeks** |
| Frontend rewrite (Home, Deck, zoom/pages, ambient, deal/lateral pass, ⌘K, settings, login) | **6–10 weeks** |
| Platform hardening (Wayland/drag/HiDPI, WebKit matrix, Flatpak/AppImage, a11y, IME) | **3–5 weeks** |
| **Total to parity** | **≈4–6 months** |

If the C++ core is kept behind FFI, subtract ~4–6 weeks from the core rewrite
but add bridge complexity and keep the Qt runtime dependency. I would not take
that trade.

The current app is ~4,760 lines of hand-written code plus tests. That is small
enough that a rewrite is not absurd; it is also small enough that the rewrite
would consume most of the remaining v1/v1.1 budget for **no user-visible
feature gain**.

### 8.4 New failure modes

1. **WebKitGTK becomes your renderer.** Distro/runtime version, DMABUF/EGL,
   NVIDIA quirks, and Mesa version now determine whether the app draws at all.
   Qt's scene graph had its own GPU issues, but you controlled the toolkit
   version and could pin Qt.
2. **True vibrancy is gone.** Any design that depends on the desktop showing
   through the window must be redesigned to opaque glass.
3. **Two-language, two-runtime app.** Rust core + JS/TS UI + IPC boundary adds
   serialization, permission/capability configuration, and a new class of
   "command not allowed" bugs. Tauri's capability system is a security asset,
   but it is also new surface.
4. **Web security surface.** The UI is a web page. A XSS in tag/artist/title
   rendering becomes a local IPC compromise unless CSP and capability scoping
   are airtight. QML had no equivalent HTML injection surface.
5. **Browser image/memory behavior.** You lose explicit render-size decode and
   texture control; browser caches are opaque.
6. **Motion on the main thread.** JS-driven springs and FLIP zooms can jank
   when the crawler or palette work lands on the same thread; Qt's QML
   animations run on the render thread for transforms. Careful use of CSS
   transforms/opacity and `will-change` is required.
7. **Accessibility regression risk.** Open WebKitGTK `document-web` AT-SPI
   text bug [19]; needs an Orca gate.
8. **Packaging traps.** AppImage/libwayland/EGL (fixed in 2.12 but ecosystem
   lag), glibc baseline, GStreamer licensing, Flatpak secrets permission.

---

## 9. Feature / risk table

Legend: **V** verified, **I** inferred, **U** uncertain. Risk is for Dekki's
stated requirements, not general Tauri quality.

| Requirement | Qt 6 + QML today | Tauri 2.12 + WebKitGTK | Risk | Verdict |
|---|---|---|---|---|
| Linux / Wayland | Ships; GNOME Wayland validated [V] | GTK3 + WebKitGTK 4.1; works, but DMABUF/EGL/NVIDIA issues documented [V][3] | **High** | Qt safer |
| Custom frameless chrome | QML frameless window, implemented [V] | `decorations: false` + drag region [V][23]; Wayland drag/resize edge cases [U] | Medium | Parity, more new code |
| True backdrop blur / vibrancy | Project premise: Qt exposes compositor blur [V, DESIGN] | **Linux unsupported** by Tauri effects, window-vibrancy, TAO [V][4][5][6] | **Critical** | **Tauri fails** |
| In-page glass / blur | `MultiEffect` cached, cheap [V] | CSS `backdrop-filter` works [V][8]; ≈8.5 ms/frame main-thread over scrolling grid on llvmpipe [V, probe] | Medium | Works if pre-rendered/static |
| Custom shaders (optional) | QQEM / Qt scene graph [V, DESIGN] | WebGL2 via ANGLE [V][12]; no scene-graph shader pass; WebGPU absent [I/U] | Low–Medium | Capability loss, low current impact |
| Spring / precise motion | QML animation + custom curves; validated deal/lateral pass [V] | CSS/WAAPI/JS springs; compositor transforms; main-thread jank risk [I] | Medium | Parity possible, unproven |
| CJK shaping / fallback | Real IBus/Anthy pass; Noto CJK [V] | HarfBuzz/fontconfig; likely parity [I]; no app-level test | Medium | Needs gate |
| IME composition | Real IBus/Anthy pass [V] | Fixed in Wry 0.29/Tauri v2 [V][18]; 2.54.1 still fixing IME edge cases [V][11] | Medium | Needs gate |
| Accessibility (AT-SPI/Orca) | Accessible names/states tested, not Orca [V] | WebKit AT-SPI, but `document-web` AtspiText bug open [V][19] | **High** | Qt safer |
| 5,000+ virtualized masonry | <100 delegates; 8.39 ms mean on iGPU [V] | Plausible; 5,000 cards cost 0.19 ms main-thread in probe, but 60 fps unproven; Tauri #3988 history [V][14] | **High** | Must benchmark |
| Intel UHD floor | Proxy/llvmpipe measured, no direct UHD certification [V, waived] | No public UHD evidence; llvmpipe baseline ≈425 MB / blur 8.5 ms [V, probe] | **High** | Unknown, likely worse |
| Memory footprint | ≈111 MB baseline offscreen [V, local] | ≈425 MB blank / ≈527 MB with 5,000 unvirtualized cards [V, local] | **High** | **Tauri regresses** |
| Flatpak | 95.6 MB app [V] | Official guide, GNOME runtime [V][21]; comparable app layer; secrets permission needed [I] | Low | Neutral |
| AppImage | 243.9 MB [V] | 70+ MB minimum, likely 100–180 MB with WebKit [V][20][I] | Low–Medium | Tauri smaller, still heavy |
| SQLite | Existing schema + code [V] | `tauri-plugin-sql`/rusqlite; schema portable, code rewrite [V] | Low | Neutral (rewrite) |
| Keyring | `secret-tool` subprocess [V] | Same `secret-tool` or `keyring` crate [V][22] | Low | Neutral |
| Image cache | Explicit render-size decode + LRU + palette-once [V] | Custom protocol + browser decode; less control [I] | Medium | Slight regression |
| Dark-only / local-first | Implemented [V] | CSS dark-first, local assets; no server needed [I] | Low | Parity |
| Embedded Pixiv login | Qt WebEngine, live login + 2FA passed [V] | Webview can host Pixiv; must isolate IPC; multiwebview child is X11-only [V][2] | Medium | Doable, security work |
| Bundle size / "light" identity | 111 MB RAM, 95–244 MB package [V] | Smaller binary, heavier runtime/memory [V/I] | **High** | Conflicts with floor |

---

## 10. Conditions where Tauri would make sense

Tauri is the right answer **if and only if** most of these become true:

1. **True desktop vibrancy is dropped from the product.** If "glass" means
   in-page translucent art surfaces over an opaque base, Tauri can do it. If it
   means the desktop visible through the window, it cannot on Linux today.
2. **A measured spike passes the hardware floor.** Same 5,000-image corpus,
   same frame-interval method, on Intel UHD or a documented proxy, with p99
   inside the 60 Hz budget and memory in the same class as Qt. My llvmpipe
   numbers say this is not a formality.
3. **IME and Orca pass on the actual machines.** Real IBus/Anthy composition
   and an Orca pass over Home/Deck/zoom/palette. The current Qt build has the
   former; the WebKit AT-SPI bug is a real risk for the latter.
4. **The team's bottleneck is UI iteration, not core correctness.** Tauri's
   web tooling is a genuine velocity win for a web-fluent team. Dekki's core is
   already correct and tested; rewriting it is pure cost.
5. **Cross-platform expansion matters.** Tauri's value proposition is much
   stronger on Windows/macOS (WebView2/WKWebView) than on Linux. If Dekki is
   going cross-platform, Tauri deserves a new evaluation. For a Linux-only,
   local-first app, its main advantage (shared system webview) is also its main
   weakness (you do not control the renderer).
6. **Or Tauri v3 + CEF/GTK4 is stable and measured.** Tauri 3.0 is in alpha
   (3.0.0-alpha.5, 2026-10-14) and now has a CEF runtime path [17]. CEF would
   give a consistent Chromium renderer (and likely WebGPU), at the cost of a
   Chromium-sized bundle and a new runtime matrix — essentially Electron's
   trade-off with a Rust shell. That is a different product decision, not a
   drop-in improvement.

If Dekki migrates anyway, the sane sequence is a **2–3 week spike**, not a
rewrite: Tauri shell + login + 100-card virtual grid + zoom + IME + Orca +
Flatpak/AppImage, measured with the existing corpus. Kill it if the grid or
vibrancy fails. Do not start with the core rewrite.

---

## 11. Evidence gaps and uncertainty

- **No direct Intel UHD Tauri measurement.** The Qt project already waived
  direct UHD certification; Tauri has even less. My probe is llvmpipe, a
  pessimistic CPU bound, not UHD.
- **Xvfb capped the frame interval at ≈30 Hz.** The 5,000-card baseline result
  proves main-thread layout is cheap, not that the app hits 60 fps.
- **The grid probe used gradients, not 5,000 decoded JPEGs.** Image decode and
  texture upload are the untested part.
- **Memory numbers use Python/GTK for the webview host.** A Rust Tauri host
  would reduce the UI-process share; the WebKitWebProcess share dominates and
  would remain.
- **No Tauri build was produced.** This is an engine-level and documentation
  evaluation, not a packaged Tauri app test. That is deliberate: the report's
  conclusion is that a spike is required before any rewrite, and the evidence
  already shows the vibrancy requirement failing.
- **WebKitGTK 2.54 is new (September 2026).** Some Tauri #3988 reports predate
  the Skia compositor and may be stale. I have credited the 2.54 improvements
  rather than repeating 2022–2024 anecdotes as current fact.
- **GTK4/WebKitGTK 6.0 migration is in flight.** If Tauri ships it, the
  windowing/fractional-scaling picture may improve; it does not change the
  vibrancy or memory conclusions.

---

## 12. Recommendation

**Stay on Qt 6 + QML.** The current stack already satisfies the hard
requirements that Tauri does not: true compositor-backed vibrancy, mature
fractional scaling, a virtualized 5,000-card grid with measured frame budgets,
and a single-process memory profile roughly one quarter of WebKitGTK's blank
baseline. The remaining Qt gaps (no masonry container, no built-in spring
primitive) are already paid for in ~250 lines of portable C++ and QML motion
code.

Re-open this evaluation only if one of these happens:

- the product explicitly drops true window vibrancy, **and**
- a Tauri spike passes the 5,000-card/Intel-UHD/IME/Orca gates, **and**
- Tauri 3 + GTK4 or CEF is stable enough to pin.

Until then, a Tauri migration would trade a measured, working Linux app for a
web runtime with a documented Linux graphics history, a larger memory
footprint, an open accessibility bug, and a 4–6 month rewrite — to gain UI
tooling and a smaller AppImage. That is the wrong trade for Dekki's
"light by default, performance is a first-class constraint" identity.

---

## References

All URLs accessed **2026-10-19**.

1. Tauri, *Architecture* — https://v2.tauri.app/concept/architecture/
2. Tauri/WRY, *README (Linux: WebKitGTK, webkit2gtk-4.1 dependencies)* —
   https://github.com/tauri-apps/wry
3. Tauri, *Linux Graphics Issues* (last updated 2026-06-15) —
   https://v2.tauri.app/develop/debug/linux-graphics/
4. Tauri, *Configuration reference* (`windowEffects`, `set_effects` —
   Linux: Unsupported) — https://v2.tauri.app/reference/config/
5. Tauri, *window-vibrancy README* (Linux: Unsupported) —
   https://github.com/tauri-apps/window-vibrancy
6. Tauri/TAO, *window vibrancy feature #137* —
   https://github.com/tauri-apps/tao/issues/137
7. Tauri, *Blurry and translucent background on a transparent window #2827* —
   https://github.com/tauri-apps/tauri/issues/2827
8. WebKit Bugzilla, *[GTK][WPE] Support for backdrop-filter, #169988
   (RESOLVED FIXED, r264968)* — https://bugs.webkit.org/show_bug.cgi?id=169988
9. WebKitGTK, *WebKitGTK 2.54 highlights* (2026-09-16) —
   https://webkitgtk.org/2026/09/16/webkitgtk-2.54-highlights.html
10. WebKitGTK, *WebKitGTK 2.54.0 released!* (2026-09-16) —
    https://webkitgtk.org/2026/09/16/webkitgtk2.54.0-released.html
11. WebKitGTK, *WebKitGTK 2.54.1 released!* (2026-10-02) —
    https://webkitgtk.org/2026/10/02/webkitgtk2.54.1-released.html
12. WebKitGTK, *WebKitGTK 2.40.0 released!* (ANGLE for WebGL, WebGL2) —
    https://webkitgtk.org/2023/03/17/webkitgtk2.40.0-released.html
13. Carlos Garcia Campos (Igalia), *WebKitGTK accelerated compositing
    rendering* (2023-04-03) —
    https://blogs.igalia.com/carlosgc/2023/04/03/webkitgtk-accelerated-compositing-rendering/
14. Tauri, *[bug] Bad performance on linux #3988* —
    https://github.com/tauri-apps/tauri/issues/3988
15. WRY, *Window transparency fails on Linux #1667* (open, upstream) —
    https://github.com/tauri-apps/wry/issues/1667
16. Tauri, *fix(bundler): update linuxdeploy and linuxdeploy-plugin-gtk
    #16062* (merged 2026-09-25) —
    https://github.com/tauri-apps/tauri/pull/16062
17. Tauri, *Releases* (2.12.4 and 3.0.0-alpha.5, 2026-10-14; CEF runtime
    alpha) — https://github.com/tauri-apps/tauri/releases
18. Tauri, *[bug] Input Method does not work properly #8264* (fixed in Wry
    0.29 / Tauri v2) — https://github.com/tauri-apps/tauri/issues/8264
19. WebKit Bugzilla, *AX: [GTK] The accessible object with the document-web
    role should implement AtspiText, #268154 (NEW)* —
    https://bugs.webkit.org/show_bug.cgi?id=268154
20. Tauri, *AppImage* — https://v2.tauri.app/distribute/appimage/
21. Tauri, *Flathub* — https://v2.tauri.app/distribute/flatpak/
22. *keyring crate 4.2.0 documentation* — https://docs.rs/keyring/latest/keyring/
23. Tauri, *Window Customization* —
    https://v2.tauri.app/learn/window-customization/
24. Tauri, *App Size* — https://v2.tauri.app/concept/size/
25. WRY, *fix(linux): Port to webkitgtk6 #1530* —
    https://github.com/tauri-apps/wry/pull/1530
26. Tauri, *Upgrade tauri-runtime to gtk4-rs #12562* —
    https://github.com/tauri-apps/tauri/issues/12562
27. WPE WebKit, *WPE WebKit 2.54* (MotionMark +36% on Raspberry Pi 4) —
    https://wpewebkit.org/blog/2026-09-16-wpewebkit-2.54.html
28. Tauri, *Webview Versions* —
    https://v2.tauri.app/reference/webview-versions/
29. Tauri, *[Bug] Linux/Nvidia: Crash (GBM/Error 71) or Visual Artifacts with
    Transparent Windows #14924* —
    https://github.com/tauri-apps/tauri/issues/14924
30. Tauri, *WebGPU support? #6381* —
    https://github.com/tauri-apps/tauri/issues/6381
31. GNOME GitLab, *Orca web/WebKit accessibility meta-issue #493* —
    https://gitlab.gnome.org/GNOME/orca/-/issues/493

### Local measurements (no URL)

- **WebKitGTK version:** `pkg-config --modversion webkit2gtk-4.1` → `2.54.1`;
  `rpm -q webkit2gtk4.1` → `2.54.1`, installed size 100,280,571 bytes.
- **Grid/blur probe:** `/tmp/opencode/webkit_grid_probe.py` (throwaway, not
  committed). WebKitGTK 2.54.1, GTK3, Xvfb 1400×900,
  `LIBGL_ALWAYS_SOFTWARE=1`, 5,000 absolutely-positioned cards, 400 frames,
  9 px/frame scroll, full-viewport `backdrop-filter: blur(40px)`.
- **Memory probe:** `/tmp/opencode/webkit_mem_probe.py` and the existing
  `build/dekki`, PSS from `/proc/<pid>/smaps_rollup`, same machine/date.
- **Dekki source sizes:** `wc -l src/core/* src/ui/* qml/*` (≈1,770 C++ core,
  ≈700 C++ UI/controller, ≈2,062 QML).
