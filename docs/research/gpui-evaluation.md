# GPUI evaluation for Dekki — October 2026

> **Review reopened 2026-10-20.** The user now prioritizes playful, energetic
> motion and explicitly welcomes a rewrite. The stay-on-Qt verdict below belongs
> to the previous decision context and is not binding. See the
> [fresh GPUI/app audit](gpui-motion-app-audit-2026.md) and
> [cross-stack inventory](anime-app-references-2026.md) for the current comparison.

**Question:** should Dekki move from Qt 6 + QML to GPUI (Zed's Rust GPU UI
framework)?

**Short answer: no, not now.** GPUI has improved materially since `DESIGN.md`
recorded its rejection, but the three reasons in `DESIGN.md` are still true: it
is pre-1.0, the current API is effectively git-only, and upstream still has no
backdrop blur or custom shader pass. Two additional blockers are specific to
Dekki: GPUI has **no embedded web view**, so the Pixiv login flow would regress
to the browser/code-paste fallback, and adopting the only GPUI stack that
currently provides in-window backdrop blur (`gpui-ce`, a community fork) means
depending on a second young fork. A rewrite would also discard a working
~5,000-line C++/QML implementation and its ~3,200-line test suite.

The verdict is **"stay on Qt for v1; re-evaluate on stated triggers"**, not
"GPUI is bad". GPUI is technically interesting for a greenfield, Rust-first,
art-only viewer. It is a poor trade for this codebase in October 2026.

**Method and evidence labels.** This report is based on primary sources:
the Zed repository at commit `c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f`
(2026-10-20 UTC), the `gpui-ce` fork at
`9a82fba4e5f1f9194a5489b7a417d164083dd67a` (2026-10-18), the
`1bye/gpui-motion` repository at `fd9baf910ba0e88b06967bfb322d6be4b2d39723`
(2026-10-19), crates.io metadata, GitHub issues/PRs, and Dekki's own documents.
Claims are tagged **[V]** verified in source/docs, **[I]** inferred from verified
facts, or **[E]** estimate. All URLs were accessed **2026-10-19** unless noted.
No 5,000-card GPUI application was benchmarked, no Intel UHD machine was
available, and no AT-SPI screen-reader or Flatpak session was exercised; those
gaps are called out where they matter. A Linux compile and release build of the
`gpui-ce` + `gpui-motion` stack was performed (result in §7.2 and §8.3).

---

## 1. Current GPUI status

### 1.1 Versioning and crate publication

| Fact | Evidence |
|---|---|
| The official `gpui` crate is at **0.2.2**, published **2025-10-22**. No newer official release exists as of 2026-10-19. | crates.io API `max_version: 0.2.2`, `updated_at: 2025-10-22T03:56:29Z` [1] |
| The repository's `main` has moved far beyond 0.2.2: it is split into `gpui`, `gpui_platform`, `gpui_linux`, `gpui_wgpu`, `gpui_apple`, `gpui_web`, etc. | workspace members [4]; `crates/gpui_linux`, `crates/gpui_platform` [6][21] |
| `gpui_platform`, `gpui_linux` and `gpui_wgpu` are **not published on crates.io**. `gpui_platform` inherits `publish = false` from the workspace; `gpui_linux` is `0.1.0` and absent from crates.io. | workspace `publish = false` [4]; crates.io 404 for `gpui_platform`, `gpui_linux`, `gpui_wgpu` [1] |
| The README tells new users to depend on `gpui` **and** `gpui_platform` with `version = "*"`, which only works against git or a community republish, not the published 0.2.2 API. | `crates/gpui/README.md` lines 8–20 [2] |

**Conclusion:** `DESIGN.md`'s "pre-1.0 / git-only" characterization is **still
accurate** for the current API. The official crate is a year stale; the platform
split that `main` now requires is intentionally unpublished. There are community
republishes that fill the gap, but they fragment the ecosystem:

- **`gpui-pre` 0.3.9** (2026-10-12), published by `huacnlee` (Longbridge),
  described as "snapshot of zed@93d7456"; 200,168 downloads. Companions
  `gpui-pre-linux`, `gpui-pre-platform` at 0.3.9 [22].
- **`gpui-ce` 0.2.2** (2026-08-28), "A community fork of Zed's GPU-accelerated
  UI framework", owner `philocalyst`; 17,385 downloads [23].
- **`gpui-kit` 0.8.0** (2026-10-19), Longbridge's one-dependency bundle of GPUI,
  Base, Component and assets; 131,421 downloads [27].

So "no one uses GPUI outside Zed" is no longer true, but most usage is through
**snapshots or forks**, not the official crate. That is a different risk, not
the absence of one.

### 1.2 License, maintainers, governance

- **License:** `gpui` declares **Apache-2.0** in its crate metadata and
  `Cargo.toml` [1][3]. The Zed application repository also carries GPL text
  (`LICENSE-GPL`), but the framework crate itself is Apache-2.0. Apache-2.0 is
  compatible with Dekki's intended open-source release.
- **Authors/maintainers:** `authors = ["Nathan Sobo <nathan@zed.dev>"]`;
  crates.io publisher is **Mikayla Maki**; development happens inside
  `zed-industries/zed`, driven by Zed Industries employees [3][1].
- **Governance:** there is no separate GPUI repository, RFC process, release
  cadence, or LTS. The README frames GPUI as "still in active development as we
  work on the Zed code editor" and warns of "breaking changes between versions"
  [2]. **Single-vendor risk is structural and unchanged.**

### 1.3 API stability

- Seven 0.2.x releases appeared between 2025-10-05 and 2025-10-22, then none
  [1]. Development continued in git: a platform-crate split, a switch to a
  `wgpu` renderer (`gpui_wgpu`) alongside the Apple Metal renderer, a new
  variable-height virtualized `list`, iOS support, hot reload, and more.
- The published 0.2.2 API and `main` are therefore **different products** for a
  consumer. This is the practical meaning of "git-only": you pin a commit or a
  third-party snapshot, then chase it.
- Community forks diverge further: `gpui-ce` says it is "mostly API compatible
  with upstream, but that is changing!" and has switched its default text layout
  to **parley** [24][26].

**Implication for Dekki:** a two-year app built on GPUI would either freeze on a
snapshot or absorb regular breaking changes. A solo/small team can do that, but
it is a standing tax, not a one-time migration cost.

### 1.4 Usage outside Zed

Verified users/derivatives:

- **Zed** itself (the primary consumer).
- **Longbridge's `gpui-kit` / GPUI Component** ecosystem, via `gpui-pre`
  snapshots (131k downloads) [27].
- **`gpui-ce`** community fork (1,382 stars, 150 forks, 100 contributors
  inherited from upstream history) [23][29].
- Small apps/libraries on crates.io; `gpui` has a few dozen reverse
  dependencies, but most pin 0.2.x and many are experimental [1].

This is a real, if young, ecosystem. It does not remove the single-vendor
upstream risk; it adds fork-choice risk.

### 1.5 The three `DESIGN.md` objections, re-checked

| `DESIGN.md` claim | October 2026 status | Verdict |
|---|---|---|
| "pre-1.0 / git-only" | Still 0.2.2; no official release since 2025-10-22; the `main` platform split is unpublished; current usage is git or a community snapshot | **Still true** |
| "single-vendor" | Developed inside Zed's monorepo by Zed Industries; no separate governance, cadence, or LTS | **Still true** |
| "no upstream backdrop blur or custom shader pass (the one blur it ships is KDE-only)" | Still no shader API; blur is `org_kde_kwin_blur` only; KDE dropped it in Plasma 6.7 and the `ext-background-effect` PR is closed unmerged | **Still true, and worse on KDE** |

Two qualifications belong in the record: **community republishes** (`gpui-pre`)
and **forks** (`gpui-ce`) now provide usable releases, and `gpui-ce` adds a real
GPU backdrop blur. Those are not upstream, and they do not change the three
objections; they change the mitigation options.

---

## 2. Linux backend

### 2.1 Windowing: Wayland and X11

GPUI ships both backends behind Cargo features (`wayland`, `x11`), both enabled
by default in `gpui` and `gpui_linux` [3][6]. The Linux backend includes:

| Capability | Status | Evidence |
|---|---|---|
| Wayland client | **Yes** | `crates/gpui_linux/src/linux/wayland/` [6] |
| X11 client | **Yes** | `crates/gpui_linux/src/linux/x11/` [6] |
| Fractional scaling (`wp_fractional_scale_v1`) | **Yes** | `wayland/client.rs` binds the manager, `window.rs` handles `PreferredScale` [12][11] |
| Multi-monitor | **API exists** (`App::displays()`, `WindowOptions::display_id`) | `gpui/src/app.rs:1591`, `platform.rs:2606` [10] |
| Client-side decorations / frameless | **Yes** (`WindowDecorations::Client`, `TitlebarOptions`, custom window buttons, `start_window_move`/`start_window_resize`) | `platform.rs:783`, `:2563`, `:2617` [10] |
| Transparent window | **Yes** (Wayland and X11) | `WindowBackgroundAppearance::Transparent`; X11 `update_transparency` [10][14] |
| File chooser | **Yes**, via XDG desktop portal (`ashpd`) | `gpui_linux/src/linux/platform.rs:765` [13] |
| Clipboard / drag-drop / notifications / open-URI | **Yes** | `gpui_linux` deps and modules [6] |
| System credentials | **Yes**, Secret Service via `oo7` | `platform.rs:1028–1098` [13] |

Zed itself uses client-side decorations by default on Linux; the
`ZED_WINDOW_DECORATIONS=server` escape hatch exists [30: #14165]. For Dekki's
custom frameless chrome, GPUI is a reasonable fit: draw the titlebar, call
`start_window_move` on drag, and paint the window buttons yourself.

### 2.2 Known Linux gaps

These are upstream issue reports, not proof that every user hits them, but they
show where polish is thin:

- **Fractional scaling:** a maximized window can leave a 1-device-pixel strip
  uncovered when the logical width is fractional (KWin 1.1×; also reported on
  GNOME Wayland) — #65164, closed as duplicate with the root cause identified
  [30].
- **Fractional scaling blur:** windows can render blurry on some compositors at
  fractional scale — #65032 [30].
- **Interactive resize:** a 1 px content shift when an element registers
  `on_next_frame` during resize — #56294, closed [30].
- **GNOME 50 / Wayland sluggishness:** multi-second stalls reported on AMD and
  Intel iGPUs, with `WAYLAND_DISPLAY=""` (XWayland) as a workaround — #53522,
  still open [30]. An Intel UHD 620 user is among the reporters.
- **Wayland keyboard panic:** modifiers arriving before keymap initialization
  can panic at startup — #64660, open [30].
- **IME on X11:** Chinese Fcitx5 input reported broken on X11 while working in
  other apps — #54959, open [30].
- **CSD polish:** an oversized/empty Linux titlebar in Zed — #41961, open;
  empty titlebar space with menus — #54044 [30].
- **Multi-monitor:** the display API exists, but a reported bug changes UI/font
  sizing when the primary display changes on a two-display setup — #38791,
  open [30]. This is likely app-level rather than a compositor bug, but it is
  another polish item to own.

**Assessment:** the backend is real and used daily by Zed on Linux, but its
quality bar is "editor on common desktops", not "pixel-perfect bespoke shell on
every compositor". Dekki's full-bleed, chrome-less design would exercise the
CSD and fractional-scale paths heavily.

### 2.3 GPU requirement — critical for the Intel UHD floor

- Zed's Linux documentation states it requires a **Vulkan-compatible GPU** [31].
- `gpui_wgpu` requests `wgpu::Backends::VULKAN | wgpu::Backends::GL`, and
  prefers Vulkan/Metal/DX12 over GL when ranking adapters [7].
- It uses `wgpu::Limits::downlevel_defaults()`, so it does not demand a modern
  GPU feature level, and dual-source blending is optional (subpixel AA is
  disabled without it) [7].
- However, there is an open crash on non-Vulkan/GL-only systems: "Too many
  vertex shader storage blocks", reproducible in Zed 1.8.2 (June 2026) — #50996
  [30]. A separate GLES path bug: `Shadow` is 72 bytes and fails on devices
  without `BUFFER_BINDINGS_NOT_16_BYTE_ALIGNED` — #65153 [30].

Intel UHD (Gen9/Gen9.5) on Mesa ANV generally exposes Vulkan 1.2/1.3, so it is
likely to work **[I]**, but this report found **no direct GPUI-on-UHD
certification**. The GL fallback is not a dependable escape hatch. This matters
because Dekki's hardware floor is exactly the class of GPU where Zed has open
performance reports (#53522, #14088).

---

## 3. Backdrop blur and vibrancy on Linux

### 3.1 What upstream GPUI actually implements

`WindowBackgroundAppearance` has `Transparent`, `Blurred`, `MicaBackdrop`,
`MicaAltBackdrop`; the Linux implementation of `Blurred` is **compositor blur**,
not a renderer effect [10].

On Wayland, GPUI binds the **KDE-specific** `org_kde_kwin_blur_manager` protocol
and, when the window background is `Blurred`, creates a blur object for the
whole surface:

```rust
// crates/gpui_linux/src/linux/wayland/window.rs:2322-2332
if let Some(ref blur_manager) = state.globals.blur_manager {
    if state.background_appearance == WindowBackgroundAppearance::Blurred {
        ...
        let blur = blur_manager.create(&state.surface, &state.globals.qh, ());
        ...
        blur.commit();
    } else {
        blur_manager.unset(&state.surface);
    }
}
```

Source: [11]. The manager is bound at `client.rs:306` [12].

There is **no blur region**: the whole window is blurred. There is no
`ext-background-effect-v1` support (the compositor-agnostic replacement), and
X11 only implements transparency, not blur [14]. A source search for
`background_effect`, `ext_background`, or `ext-background-effect` in
`crates/gpui_linux` and `crates/gpui` returns nothing [V, commit
`c4a82ab1`].

### 3.2 Is the DESIGN.md claim still true?

`DESIGN.md` says GPUI has "no upstream backdrop blur or custom shader pass (the
one blur it ships is KDE-only)". **Verified still true in October 2026**, with
two updates that make it slightly worse:

1. **KDE removed its blur protocol in Plasma 6.7** (June 2026), according to
   the upstream PR that proposed the replacement. The PR to switch to
   `ext-background-effect-v1` (#53746) was **closed unmerged** in August 2026
   [30]. Users report blur is now a no-op / transparent window on Plasma 6.7+
   (#49087 comments, Sept 2026) [30].
2. **GNOME never supported `org_kde_kwin_blur`.** Issue #27683 was closed
   "not planned" with the explanation that GNOME does not support the protocol
   [30]. GNOME/Mutter support for `ext-background-effect-v1` is claimed by
   commenters to be landing around GNOME 51, but that is a community claim; the
   primary fact is that **GPUI does not implement the protocol**.

So on a current GNOME or Plasma 6.7 desktop, upstream GPUI cannot blur the
desktop behind a Dekki window at all. On older Plasma it can, but only
whole-window and only if the compositor supports the KDE protocol.

### 3.3 Important distinction for Dekki's actual design

Dekki's ambient design does **not** need desktop vibrancy. `DESIGN.md` says:

> "one artwork on screen → blur the actual artwork; many artworks →
> a palette-derived gradient" … "never process images at render time".

That is an **in-window** blur of artwork, which is a different requirement from
compositor backdrop blur. It can be satisfied without a custom shader by
pre-blurring the artwork when the thumbnail/full image is decoded and cached,
then painting the blurred image at low opacity. This is exactly how the current
Qt implementation keeps the cost bounded (320 px blur texture, 128×128 gradient
layer) [validation.md].

**Therefore the missing upstream blur is a materials-parity gap, not necessarily
a design blocker [I].** The hard requirement it does violate is "true backdrop
blur/vibrancy" as stated in the brief, and the premium frosted-glass look on
arbitrary desktop content. If Dekki's shell is always full-bleed art, the loss
is smaller than it looks.

### 3.4 gpui-ce changes the picture — at a price

The `gpui-ce` fork implements a **real GPU backdrop filter** in the renderer:

- `Styled::backdrop_blur()` / `backdrop_filter()` and `Styled::filter()` exist
  [24][25].
- `Window::paint_backdrop_filter` emits a `BackdropFilter` scene primitive
  (`crates/gpui/src/window.rs:4575`).
- The wgpu renderer takes a backdrop snapshot and runs a separable Gaussian
  blur (`blur_downsample`, `blur`, `blur_composite`) with half-resolution
  downsampling and rounded-corner compositing
  (`crates/gpui_wgpu/src/wgpu_renderer/frame.rs:423-451`;
  `crates/gpui_render/src/shaders/filters.rs:88+`) [25].

This is compositor-independent, works on GNOME and Plasma, and would satisfy
both the artwork blur and frosted-surface look. It implements CSS
`backdrop-filter` semantics: it blurs **content already rendered in the
window**, not the desktop behind the window. **But** it is a feature of a
community fork, not upstream, and its GPU cost on an Intel UHD is unmeasured.
It is also not an arbitrary shader API — just a fixed Gaussian filter.

---

## 4. Custom shaders and effect API

**Upstream GPUI has no public custom-shader or custom-render-pass API on Linux.**
Verified by inspecting the renderer's scene model:

```rust
// crates/gpui/src/scene.rs:202-231
pub(crate) enum PrimitiveKind {
    Shadow, Quad, Path, Underline, MonochromeSprite,
    SubpixelSprite, PolychromeSprite, Surface,
}
pub enum Primitive { Shadow, Quad, Path, Underline, ... Surface }
```

[8]. The `canvas` element lets you paint existing primitives (quads, paths,
glyphs, images, SVGs), not run your own fragment shader [8]. The
`runtime_shaders` Cargo feature is **Apple-only** and controls whether Metal
shaders are compiled at runtime; it is not a user shader API:

```toml
# crates/gpui_platform/Cargo.toml:25
runtime_shaders = ["gpui_macos/runtime_shaders", "gpui_ios/runtime_shaders"]
```

[5]. There is no `Shader`, `ShaderId`, `register_shader`, or `paint_shader` in
`crates/gpui` or the Linux backend [V, source search].

**What you do get:**

- Solid colors and **two-stop linear gradients** (`BackgroundTag::LinearGradient`,
  `linear_gradient(angle, from, to)`) [9]. There is no radial gradient and no
  multi-stop gradient in the scene primitive.
- SDF box shadows with blur/spread (`paint_drop_shadows`, `paint_inset_shadows`)
  [8].
- Arbitrary painting via `canvas` using paths/quads/images [8].
- Image elements with object-fit, opacity, border radius, clipping.

**Consequences for Dekki:**

| Ambient need | Upstream GPUI | Workaround |
|---|---|---|
| Blur the opened artwork | No runtime blur | Pre-blur at decode time into a small cached texture; paint as image |
| Three-stop palette wash | Only 2-stop linear per primitive | Stack 2–3 gradient layers, or bake a small texture per palette |
| Radial vignette | No radial gradient | Pre-baked PNG, or layered translucent quads |
| Time-varying shader effect | No shader API | Not possible without forking the renderer |
| `gpui-ce` | Gaussian content/backdrop blur, no arbitrary shader | Closest available; still no QQEM-class shader authoring |

This is weaker than Qt's `MultiEffect` + `QQEM` shader pipeline. For Dekki's
specific "slow, low-saturation, throttled" ambient, a **baked-texture approach
is viable and arguably cheaper** than a live shader **[I]**. For anything that
needs a custom fragment shader, GPUI is not the stack.

---

## 5. Virtualization, performance, and memory for 5,000+ cards

### 5.1 What the framework provides

- **`uniform_list`**: lazy rendering for a list of **uniform-height** items; it
  measures the first item and lays out the rest in a line. Explicitly only works
  for uniform heights [15].
- **`list`**: a newer virtualized list for **differently sized** elements, backed
  by a `SumTree` of measured dimensions; clients must keep off-screen heights
  stable or call `splice`/`reset` [16]. This is a real improvement over the old
  uniform-only story.
- **No masonry/grid container.** A source search of `crates/gpui/src/elements`
  finds `list`, `uniform_list`, `div`, `grid_layout` example, but no masonry or
  multi-column packer [V]. Dekki's masonry still needs custom layout, as it did
  in Qt (`DESIGN.md` records ~250 lines of custom C++).

A plausible GPUI masonry is **N independent `list` columns** (or one custom
element) with precomputed heights from stored aspect ratios, sharing one scroll
offset. That is a few hundred lines, not a framework feature **[I]**.

### 5.2 Rendering model and cost

GPUI is hybrid immediate/retained: views rebuild element trees on `cx.notify()`;
only visible items should be constructed. Each visible element becomes a taffy
layout node and scene primitives, then a wgpu draw. There is no per-card GPU
retained node, so a 5,000-card Deck is fine **if** you only instantiate the
viewport plus overscan. That is the same strategy as Dekki's current Qt grid
(fewer than 100 delegates for 5,000 works) [validation.md].

**No primary benchmark exists for a 5,000-card GPUI masonry.** Zed's performance
evidence is an editor with virtualized text, not an image grid. The only
adjacent measured GPUI numbers found are from `gpui-motion`, and they measure
CPU sampling, not GPU frame time:

- 1,000 independent spring states: **0.34–0.36 ms/frame** CPU, ~1.5 KB per state;
  8 states: ~0.002–0.003 ms/frame [28].
- A 400-card native smoke test: median render interval 8.331 ms baseline vs
  8.332 ms with motion; construction overhead +0.023 ms/frame. Run on macOS,
  single run, not a guarantee [28].

Those numbers are encouraging for motion overhead but say nothing about
Intel UHD GPU fill rate, texture upload, or 5,000-card scroll.

### 5.3 Memory

- GPUI's image cache is **in-memory**; `RenderImage` holds decoded BGRA frames
  and the framework provides an `ImageCache` trait and a retain-all cache, but
  **no disk cache or byte-budget eviction** [20]. Dekki's ~2 GB LRU disk cache
  and palette storage remain application code.
- Widgets/views retain state in entities; a virtualized grid should not hold
  5,000 element trees.
- `gpui-motion` allocates ~1.5 KB per animated card; 40 visible cards ≈ 60 KB
  [28]. Negligible.

### 5.4 Hardware-floor evidence

- Zed's documented requirement is Vulkan [31].
- Open reports: sluggishness on GNOME 50/Wayland including an **Intel UHD 620**
  (#53522), and an older "Slow on Linux (Intel Integrated Graphics)" (#14088,
  closed) [30].
- No GPUI measurement on Intel UHD was found. The closest evidence is that Zed
  runs on Intel Iris Xe/UHD machines, with compositor-dependent stalls.

**Assessment:** performance is **plausibly adequate but unproven** at Dekki's
floor and workload. The current Qt implementation already meets its frame budget
on a Ryzen iGPU and llvmpipe (≈8.4 ms and ≈6.8 ms mean frame-swap intervals,
with <100 live delegates for 5,000 cards) [validation.md]. A migration would
trade measured compliance for an unmeasured stack. That is a regression in
evidence, even if the new stack might be faster in principle.

---

## 6. CJK shaping, IME, font features, accessibility

### 6.1 Text shaping and fallback

- Upstream GPUI uses **cosmic-text 0.19**, **swash**, and a Zed fork of
  **font-kit** (`zed-font-kit 0.14.1-zed`) with fontconfig on Linux
  [3][6][Cargo workspace].
- **Font fallback chains** are first-class: `FontFallbacks` is a list of family
  names applied per `Font`, and missing glyphs are reported through
  `MissingGlyphSink` [19].
- **CJK line breaking** is handled explicitly in the line wrapper: non-space
  scripts are treated as break candidates ("CJK may not be space separated")
  [19].
- **OpenType features** are configurable via `FontFeatures` (tag → value), so
  tabular figures for Inter are available [19].
- `gpui-ce` replaces cosmic-text with **parley/fontique** by default, which is a
  different shaper and fallback implementation [24][26].

**Assessment:** CJK shaping/fallback is plausible and used by Zed for Japanese/
Chinese UI; no CJK-specific rendering bug was found in the source review. But it
is **less proven than Qt's HarfBuzz + fontconfig path**, and a Flatpak must make
CJK fonts available (host font mounts or bundled Noto CJK) [I].

### 6.2 IME

- Wayland: **text-input-v3** (`zwp_text_input_manager_v3`) is implemented,
  including preedit/commit handling and cursor rectangle updates [12].
- X11: **XIM** with preedit callbacks [12].
- The common IME events map to `ImeInput::{InsertText, SetMarkedText, UnmarkText,
  DeleteText}` [11].

Known issues:

- **Active conversion segment is not visually distinguished** on Wayland: Zed
  underlines the whole preedit but does not highlight the segment being converted
  (#65302, open; a community patch was demonstrated on 2026-10-18, not merged)
  [30]. For Japanese input this is a visible quality regression versus Qt/IBus.
- IME can remain enabled without a focused text input (#63774, closed).
- Fcitx5 Chinese input fails on X11 in Zed (#54959, open).
- The GPUI `input.rs` example is 920 lines and is **example code**, not a
  reusable text-input widget; apps copy it, and a known IME selection bug in it
  was reported (#64389) [30].

**Assessment:** basic composition works; polish is below Qt. Dekki's search field
is the one place IME matters, so this is a real but bounded risk. The current Qt
app has already passed a real IBus/Anthy composition test [validation.md]; GPUI
would need equivalent revalidation.

### 6.3 Accessibility (AT-SPI)

- Both Linux backends create an **`accesskit_unix::Adapter`** and forward
  `TreeUpdate`s: Wayland `window.rs:2244`, X11 `window.rs:1998` [11].
- GPUI exposes AccessKit roles, labels, actions, focus, and text-selection state;
  the framework documents that nodes need stable IDs and explicit roles to be
  reported [17].
- Known gap: Zed's Windows screen-reader support is reported completely missing
  (#41138), which says little about Linux but shows accessibility is not equally
  mature on all platforms [30].

**Assessment:** AT-SPI exists and is wired, which is more than many custom GPU
toolkits offer. Quality depends on Dekki assigning roles/labels to every card,
tile, and overlay — work Qt's QML accessibility gives partly for free. The
current Dekki build already has a recorded accessibility waiver around focus
traps [retro.md], so this is not a new class of problem, but it is not a
free win either.

---

## 7. Flatpak, AppImage, binary size, keyring, SQLite

### 7.1 Flatpak

Zed ships an official Flathub package (`dev.zed.Zed`). Its manifest is a good
template for a GPUI app [32]:

- Runtime `org.freedesktop.Sdk` 26.08 (no Qt/KDE runtime).
- `--device=dri`, `--socket=wayland`, `--socket=fallback-x11`,
  `--share=network`, `--share=ipc`.
- `--talk-name=org.freedesktop.secrets` for Secret Service (keyring).
- No WebEngine/CEF base app.

A GPUI Dekki Flatpak would therefore be **substantially smaller and simpler than
the current Qt/WebEngine one** (current Flatpak: 95,604,112 bytes [validation.md]),
because it drops Qt, QML, and Chromium. The trade is that it also drops the
embedded login browser. Vulkan/Mesa come from the runtime; `--device=dri` is
required.

### 7.2 AppImage

Zed does **not** publish an official AppImage; its Linux artifacts are
`zed-linux-x86_64.tar.gz` (115,956,088 bytes) and distro packages [33]. A GPUI
AppImage is mechanically straightforward: bundle the Rust binary and any
non-system libraries, target a glibc baseline, rely on the host's Vulkan loader
and Mesa. It is not a framework feature; it is packaging work.

**Binary size — measured for the `gpui-ce` stack [V, local build]:** the
`motion` example from `gpui-motion` (a very small GPUI app, built with
`--features demo`, both Wayland and X11) produced a **36 MB unstripped** release
binary and **27 MB after `strip`**. It links dynamically only against libc,
libm, libgcc, libxcb, libxkbcommon and libxkbcommon-x11; Vulkan is loaded at
runtime. That is already smaller than the current 95.6 MB Flatpak and far
smaller than the 243.9 MB AppImage (mostly Qt WebEngine) [validation.md].
A Dekki-class GPUI AppImage is therefore plausibly **30–50 MB** before bundled
fonts/assets, and a Flatpak would be smaller still because Mesa comes from the
runtime. `[E]` for the final packaged number; `[V]` for the 27 MB stripped
example binary. (The binary size is from the fork stack used by `gpui-motion`;
upstream `gpui` + `gpui_wgpu` should be in the same range.)

### 7.3 Keyring

GPUI has a **built-in credential API** on Linux backed by `oo7` (Secret
Service):

```rust
// crates/gpui_linux/src/linux/platform.rs:1028-1098
fn write_credentials(&self, url, username, password) -> Task<Result<()>> {
    let keyring = oo7::Keyring::new().await?;
    keyring.unlock().await?;
    keyring.create_item(KEYRING_LABEL, &[("url", ...), ("username", ...)], password, true).await
}
```

[13]. It supports read/write/delete by URL. This maps well to Dekki's refresh
token storage and would remove the `secret-tool` subprocess used today. Flatpak
needs `--talk-name=org.freedesktop.secrets`, as Zed's manifest already does
[32].

### 7.4 SQLite

SQLite is **orthogonal to GPUI**. The framework has no database layer; Dekki
would use a normal Rust crate. `rusqlite` 0.40.2 (2026-08-08, ~130M downloads)
with the `bundled` feature compiles SQLite into the binary and avoids relying on
the host library [34]. The existing schema and SQL port directly; the C++ DAO
does not.

### 7.5 The web-view problem

Dekki's embedded Pixiv login depends on **Qt WebEngine** (Chromium). GPUI has
**no web-view element**: a source search of `crates/gpui` and the Linux backend
finds no `webview`, `webkit`, or `cef` integration [V, commit `c4a82ab1`].
`gpui_web` is a **WebAssembly target**, not an embedded browser [21].

That leaves three options:

1. **Use the existing browser/code-paste fallback** (`DESIGN.md` already defines
   it; issue #2 exercised it with an invalid code). This works but is a worse
   first-run experience and may break the "login inside a Dekki-styled window"
   promise.
2. **Embed CEF or WebKitGTK** beside GPUI, with its own process, packaging, and
   GPU/sandbox complexity. That is a large project and reintroduces much of the
   weight GPUI was meant to remove.
3. **Drop embedded login** and treat it as out of scope.

This is, in this evaluation, the single largest product regression from a GPUI
migration, larger than blur.

---

## 8. Migration cost from C++/QML

### 8.1 What exists today

| Area | Files / size | Reusable in GPUI? |
|---|---|---|
| Core (crawler, ranking, SQLite, session, image cache, palette) | ~1,800 LOC C++ | **Not directly** — `dekki_core` links `Qt6::Gui`, `Qt6::Network`, `Qt6::Sql` [CMakeLists] |
| Controller / settings / image provider | ~800 LOC C++ | No (Qt types, QObject signals) |
| QML shell | ~2,050 LOC | No (rewrite in Rust) |
| Tests | ~3,200 LOC C++ | No (rewrite against GPUI test harness) |
| Packaging | Flatpak/AppImage recipes | Partly (metadata, desktop file, icons) |

`CMakeLists.txt` confirms the "headless" core still depends on Qt Gui, Network,
and Sql. A `cxx` bridge would either drag Qt into the GPUI binary (defeating the
size win) or require splitting the core from Qt first. **"Reuse the core" is
therefore a refactor project, not a free lunch [V/I].**

### 8.2 Effort estimate [E]

Assumptions: one experienced Rust developer, existing product/design/tests as
the spec, no embedded web view, no Intel UHD certification until the end.
Estimates are ±50%.

| Workstream | Estimate |
|---|---|
| Port core to Rust (HTTP, SQLite schema, date-window crawler, ranking, refresh, palettes) | 6–10 weeks |
| Port image pipeline + disk LRU + async decode + prefetch | 3–5 weeks |
| GPUI shell: Home, Deck, zoom, chips, ⌘K, keymap, settings | 8–14 weeks |
| Masonry virtualization + drag/Custom order + 5,000-card tuning | 3–6 weeks |
| Motion/ambient (deal, zoom, lateral pass, palette blend) | 3–6 weeks (less with `gpui-motion`, but it targets a fork) |
| Login path (external browser + code paste) | 1–2 weeks; 8–16+ weeks if embedding CEF/WebKitGTK |
| Accessibility pass (roles, labels, focus traps) | 2–4 weeks |
| Packaging (Flatpak/AppImage), CI, test rewrite | 4–6 weeks |
| **Total, single developer** | **~7–12 months** |
| **Total, two developers in parallel** | **~4–7 months** |

The current build took multiple agents/tickets over a short period because the
scope was already settled; a rewrite still pays the full implementation cost
again, plus dual-maintenance during the transition. That is the real price of
switching, not the framework's license.

### 8.3 `gpui-motion` — what it is and whether it changes the motion gap

The follow-up source is **`1bye/gpui-motion`**. **Evidence rule:** the README's
design claims were checked against source where possible; its benchmark numbers
are author-run and are reported as such, not adopted as this report's evidence.
Verified facts:

- **It is not a GPUI upstream library.** The crate is named **`gpui-ce-motion`**
  and depends on **`gpui-ce =0.2.2`** plus `gpui_ce_platform =0.1.0`, the
  community fork — not `gpui`:
  `gpui = { package = "gpui-ce", version = "=0.2.2", default-features = false }`
  [28, `Cargo.toml:39`]. Its README says "native Rust motion for GPUI CE and
  GPUI Kit" and "Requires … registry `gpui-ce =0.2.2`" [28].
- **Version/date:** crate 0.4.0 (2026-10-19); repository created 2026-10-17,
  HEAD `fd9baf9` (2026-10-19 20:03 +0100), **21 commits**, **1 contributor**,
  62 stars, 1 fork [28][29].
- **License:** MIT OR Apache-2.0 [28].
- **Examples:** ten-scene `motion_lab` (connected/sequence/timeline/scroll/drag/
  reorder/transfer/paths/typography/collection), `motion_showcase` (sidebar,
  inbox, assets, downloads, palette, planner, automation), text/SVG/layout
  galleries, plus portable and native benchmarks [28]. The API is broad and
  documented; this is not a stub.
- **API:** declarative `Motion`/`MotionState`, springs and tweens, per-property
  timing, enter/exit presence, keyed `Motions`, timelines/stagger, variants,
  gestures, drag, scroll progress, reorder, layout-position animation,
  shared position/crossfade, style tracks (including blur/backdrop blur),
  text/number motion, SVG transforms, vector paths, and a reactive graph [28].
- **No-bounce requirement:** `Spring::visual(duration, bounce)` maps bounce to
  damping ratio `1 - bounce`; `bounce = 0` is critical damping, negative values
  are overdamped [28, `src/transition.rs:179-194`]. **But the default spring is
  stiffness 240, damping 26, mass 1 → ζ ≈ 0.839, about 0.8% overshoot**
  [28, `src/transition.rs:284-292`]. Dekki must explicitly choose `bounce(0)` or
  a stiffer damping; the default violates "no overshoot".
- **What it does not do:** `Frame::apply` sets **real layout** `width`/`height`
  and relative `left`/`top`, plus opacity — it is **not** a GPU transform or
  layout projection [28, `src/native.rs:34-61`]. The README explicitly says
  shared layout is "position/crossfade, not full shared-element size projection"
  and "arbitrary GPUI subtree transforms remain deferred" [28]. So the
  card-to-centre zoom is done by animating x/y/width/height, which reflows
  children every frame; hover lift is fine, but a smooth FLIP-style zoom needs
  careful structure (fixed-aspect wrapper + image child).
- **Maturity:** two days old at access time; four releases in two days; no
  Linux native CI (native tests run on macOS only; portable tests run on Ubuntu)
  [28]. The **portable** test suite passes locally (`cargo test --no-default-features`,
  2026-10-19), and a Linux `cargo check --features demo --example motion`
  succeeded in 34.69 s against the **published registry crates**, compiling
  `gpui-ce`, `gpui_ce_linux`, `gpui_ce_wgpu`, `accesskit_unix`, `oo7`, and the
  motion adapters [V, local run]. The release build also succeeded (see §7.2).
  Because this used `gpui-ce =0.2.2` from crates.io, it also proves the
  **published** fork contains the `filter`/`backdrop_filter` API that
  `gpui-motion` calls. That proves it builds and links on Linux; it does **not**
  prove runtime behavior, IME, or frame pacing on Wayland.
- **Dependency weight:** default features have **no dependencies**; the `gpui`
  feature pulls `gpui-ce`, `unicode-segmentation`, `svgtypes`; `demo` pulls the
  platform backends [28, `Cargo.toml`]. The heavy weight is GPUI itself: the
  upstream workspace pins Rust **1.98.1**, and `gpui` alone has ~80 workspace
  dependencies including wgpu, cosmic-text, taffy, accesskit and resvg [3][4].
- **API stability:** 0.x, four releases in two days (0.1 → 0.4), no deprecation
  policy; the README documents contracts carefully but the surface is still
  moving. Pin it exactly and isolate it behind an internal module.

**Does it fill Dekki's motion gap?** Partly:

| Dekki motion | `gpui-motion` support | Caveat |
|---|---|---|
| Deal: staggered first screenful | `Timeline` + `stagger`, or per-card `Motion` with delays | Works; interruption is per-`Motion` retarget, not a timeline cancel |
| Card lift on hover | `Target::y` + `StyleTarget` shadow | Fine; 1–2 px, no reflow concern |
| Zoom to centre | `Target` x/y/width/height | Real layout reflow each frame; no transform/FLIP; more expensive than Qt's transform |
| Lateral pass | x/y tween + opacity, fixed frame | Fine |
| Ambient bloom crossfade | `ColorState`/`StyleTarget` colors, or your own palette blend | Gradient still limited by GPUI primitives |
| No bounce/overshoot | `Spring::visual(_, 0.0)` | Must override the default |
| Reduced motion | `cx.reduce_motion()` honored, stops frame requests | Verified in source; good |

**Does it change the verdict?** No. It makes the motion workstream **cheaper and
less risky** than writing springs/timelines by hand, and it confirms upstream
GPUI already has springs (`with_spring`, `SpringAnimation`) [18], so motion was
never the strongest objection to GPUI. But it only works on **`gpui-ce`**, so
adopting it means adopting the fork that also supplies the missing blur. That
turns "use GPUI" into "use a two-day-old animation library on top of a
community fork of a pre-1.0 framework" — a stack with three independent
maintenance risks. For a v1 rewrite, that is not a de-risking move.

If Dekki were already committed to `gpui-ce`, `gpui-motion` would be a reasonable
prototype dependency, pinned exactly and wrapped behind a small internal motion
module so it can be replaced. It would not change the effort estimate by more
than a few weeks.

---

## 9. Feature and risk table

Status is for **upstream GPUI at commit `c4a82ab1`**, unless "CE" is noted.

| Dekki requirement | Upstream GPUI | `gpui-ce` | Risk | Verdict |
|---|---|---|---|---|
| Linux/Wayland + X11 | Yes, both | Yes (fork) | Medium — compositor bugs | Pass |
| Custom frameless chrome | Yes (CSD, titlebar, move/resize) | Yes | Medium — polish issues | Pass |
| True backdrop blur/vibrancy | **No** (KDE-only, now broken on Plasma 6.7; none on GNOME) | **Yes**, GPU Gaussian blur | Low technical, high novelty | **Fail upstream / pass CE** |
| Custom shader pass | **No** | No (fixed filters only) | — | **Fail** |
| Artwork blur via baked texture | Workable | Workable | Low | Pass (design-compatible) |
| Spring/precise motion | Yes (`with_spring`, `Animation`) | Yes | Low | Pass |
| No-bounce configurable | Yes (physical spring) | Yes (motion lib) | Low | Pass |
| CJK shaping/fallback | Yes (cosmic-text + fallback chains) | Yes (parley) | Medium — less proven | Pass with testing |
| IME composition | text-input-v3 + XIM | Same | Medium — preedit segment bug | Pass with caveat |
| AT-SPI accessibility | Yes (accesskit_unix) | Yes | Medium — labels are app work | Pass with work |
| 5,000-card masonry | No container; `list` + custom | Same | **High — unproven on UHD** | Conditional |
| Flatpak | Yes (Zed manifest pattern) | Yes | Low | Pass |
| AppImage | Manual packaging | Manual | Low–medium | Pass |
| SQLite | Orthogonal (`rusqlite`) | Same | Low | Pass |
| Keyring | Built-in (`oo7`) | Same | Low | Pass |
| Embedded web login | **None** | **None** | **Very high** | **Fail** |
| Local-first, no server | Framework has no server | Same | Low | Pass |
| Dark-only theming | App-level colors | App-level | Low | Pass |
| Binary size | Smaller than Qt/WebEngine | Same | Low | Pass |
| API stability | **Pre-1.0, git-only, breaking** | Fork, "changing" | **High** | **Fail** |
| Single-vendor | Zed Industries | Community fork | **High** | **Fail** |

---

## 10. Verdict and recommendation

### 10.1 Does GPUI improve or regress Dekki?

**It regresses the shipped product in October 2026**, on balance:

**Improvements**

- A single Rust codebase with stronger typing than 2,000 lines of QML; the
  current `Main.qml` is the acknowledged integration hotspot [retro.md].
- Direct GPU rendering and a real spring primitive; motion is more natural than
  Qt's `FrameAnimation`/`NumberAnimation` composition.
- Built-in Secret Service credentials and portal file chooser.
- Much smaller Flatpak/AppImage without Qt WebEngine, if the web view is dropped.
- Apache-2.0, local-first, no server.

**Regressions**

1. **Login:** loses the embedded Chromium login; the fallback is worse and the
   "Dekki-styled login" promise is broken unless CEF/WebKitGTK is embedded.
2. **Materials:** no upstream backdrop blur; the only real fix is a community
   fork. On GNOME/Plasma 6.7, upstream cannot blur at all.
3. **Custom shaders:** impossible without forking the renderer; the ambient
   recipe must be re-expressed as baked textures and layered gradients.
4. **Evidence:** the current Qt app is measured at Dekki's frame budget; GPUI's
   5,000-card masonry and Intel UHD behavior are unmeasured.
5. **Polish:** open fractional-scale, CSD, IME-segment, and GNOME-Wayland
   issues; Qt's text/IME/accessibility path is more mature.
6. **Cost:** a 7–11 month solo rewrite (estimate) that reimplements a working,
   tested app.
7. **Dependency risk:** git-only upstream; a fork needed for blur; a two-day-old
   motion library if that shortcut is taken.

The only scenario where GPUI is clearly better is a **greenfield, art-only
viewer with no embedded browser and no need for arbitrary shaders**. Dekki is
not that: it has a login flow, a bespoke ambient system, and a large existing
implementation.

### 10.2 Recommendation

**Keep Qt 6 + QML for v1.** Do not schedule a GPUI migration. Spend the effort
on the known Qt gaps instead: the masonry integration hotspot, the deferred
sort/filter set, Deck rename/delete/cover, and the accessibility waivers.

**Re-open the evaluation when all of these are true:**

1. GPUI publishes a **1.0 or a documented stable API** on crates.io, including
   the `gpui_platform`/`gpui_linux` split (or upstream adopts an equivalent).
2. Upstream implements **`ext-background-effect-v1`** (or ships its own
   in-window blur pass) and it works on GNOME and Plasma.
3. There is a credible **embedded web-view** story (upstream element, or a
   maintained CEF/WebKitGTK integration with Flatpak packaging).
4. Someone has published a **5,000-card virtualized masonry** on Intel UHD with
   frame-time evidence, not just a demo.
5. CJK IME preedit-segment rendering and AT-SPI labels are at parity with the
   current Qt build.

**A cheap way to keep the option alive:** a 2-week spike, not a migration.
Build only a read-only Deck view over the existing SQLite file (via a small Rust
binary or `rusqlite`) with 5,000 generated cards, pre-blurred artwork, and the
`gpui-ce` + `gpui-motion` stack on the UHD proxy. Measure scroll frame times,
memory, IME in the search field, and one real screen-reader pass. If that spike
misses the 60 Hz budget or the IME test, close the question for v1.

**On `gpui-motion` specifically:** it is a well-documented, tested, permissively
licensed prototype that proves GPUI's motion gap is closable. It is **not** a
reason to switch. If Dekki ever adopts `gpui-ce`, pin `gpui-ce-motion` exactly,
wrap it behind an internal `motion` module, set `bounce(0)` explicitly, and do
not rely on its default spring or on GPU blur cost being cheap — its own
performance notes exclude actual blur GPU cost and screen scanout [28].

---

## Sources

All accessed 2026-10-19. Repository links are pinned to the commit inspected.

1. crates.io `gpui` metadata — https://crates.io/api/v1/crates/gpui (and https://crates.io/crates/gpui)
2. GPUI README, pre-1.0 warning and `gpui_platform` usage — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/README.md
3. `gpui` Cargo.toml (version 0.2.2, Apache-2.0, features, deps) — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/Cargo.toml
4. Workspace Cargo.toml (members, `publish = false`) — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/Cargo.toml
5. `gpui_platform` Cargo.toml (`runtime_shaders` Apple-only) — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_platform/Cargo.toml
6. `gpui_linux` Cargo.toml and source tree — https://github.com/zed-industries/zed/tree/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_linux
7. `gpui_wgpu` adapter/backend selection and limits — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_wgpu/src/wgpu_context.rs
8. Scene primitives — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/scene.rs; paint API — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/window.rs
9. Background/gradient types — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/color.rs
10. Platform types: `WindowBackgroundAppearance`, `WindowDecorations`, `WindowOptions`, `DisplayId` — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/platform.rs
11. Wayland window: blur protocol, IME input, AccessKit adapter — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_linux/src/linux/wayland/window.rs
12. Wayland client (`org_kde_kwin_blur_manager`, `zwp_text_input_v3`) — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_linux/src/linux/wayland/client.rs; X11 client (XIM) — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_linux/src/linux/x11/client.rs
13. Linux platform: `oo7` credentials, portal file chooser — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_linux/src/linux/platform.rs
14. X11 window transparency (no blur) — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_linux/src/linux/x11/window.rs
15. `uniform_list` documentation — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/elements/uniform_list.rs
16. Variable-height virtualized `list` — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/elements/list.rs
17. Accessibility guide — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/_accessibility.rs
18. Animation API — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/elements/animation.rs; spring API — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/spring.rs
19. Text system: fallback chains, OpenType features, CJK line breaking — https://github.com/zed-industries/zed/tree/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/text_system
20. Image cache and `img` element — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui/src/elements/image_cache.rs
21. `gpui_platform` entry points and wasm target — https://github.com/zed-industries/zed/blob/c4a82ab1ab958aa43b0c0b15c0bad4fb77a7ca7f/crates/gpui_platform/src/gpui_platform.rs
22. `gpui-pre` snapshots — https://crates.io/crates/gpui-pre
23. `gpui-ce` fork metadata and owners — https://crates.io/crates/gpui-ce
24. GPUI Community Edition README — https://github.com/gpui-ce/gpui-ce/blob/9a82fba4e5f1f9194a5489b7a417d164083dd67a/README.md
25. `gpui-ce` backdrop filter implementation — https://github.com/gpui-ce/gpui-ce/blob/9a82fba4e5f1f9194a5489b7a417d164083dd67a/crates/gpui/src/window.rs (line 4575), `crates/gpui_wgpu/src/wgpu_renderer/frame.rs`, `crates/gpui_render/src/shaders/filters.rs`
26. `gpui-ce` CHANGELOG and parley text switch — https://github.com/gpui-ce/gpui-ce/blob/9a82fba4e5f1f9194a5489b7a417d164083dd67a/CHANGELOG.md
27. `gpui-kit` — https://crates.io/crates/gpui-kit
28. `gpui-motion` repository (README, Cargo.toml, source, benchmarks, CI) — https://github.com/1bye/gpui-motion/tree/fd9baf910ba0e88b06967bfb322d6be4b2d39723
29. `gpui-motion` repository metadata (created 2026-10-17, 21 commits, 1 contributor, 62 stars) — https://api.github.com/repos/1bye/gpui-motion
30. Zed issue/PR sources:
    - #27683, theme blur does not work on Linux/Wayland — https://github.com/zed-industries/zed/issues/27683
    - #53746, `ext-background-effect` PR, closed unmerged — https://github.com/zed-industries/zed/pull/53746
    - #49087, blur missing at cold start — https://github.com/zed-industries/zed/issues/49087
    - #50996, crash on non-Vulkan GPU — https://github.com/zed-industries/zed/issues/50996
    - #65153, GLES shadow buffer alignment — https://github.com/zed-industries/zed/issues/65153
    - #65302, IME preedit segment — https://github.com/zed-industries/zed/issues/65302
    - #41961, Linux titlebar height — https://github.com/zed-industries/zed/issues/41961
    - #53522, GNOME 50/Wayland sluggishness (UHD 620 report) — https://github.com/zed-industries/zed/issues/53522
    - #65032, fractional-scale blur — https://github.com/zed-industries/zed/issues/65032
    - #65164, 1 px strip at fractional scale — https://github.com/zed-industries/zed/issues/65164
    - #56294, resize shift with `on_next_frame` — https://github.com/zed-industries/zed/issues/56294
    - #14165, CSD default / server-decoration escape hatch — https://github.com/zed-industries/zed/issues/14165
    - #38791, font sizing on two displays — https://github.com/zed-industries/zed/issues/38791
    - #54044, empty titlebar space with menus — https://github.com/zed-industries/zed/issues/54044
    - #41138, Windows screen-reader gap — https://github.com/zed-industries/zed/issues/41138
31. Zed on Linux documentation (Vulkan requirement) — https://zed.dev/docs/linux
32. Flathub `dev.zed.Zed` manifest — https://github.com/flathub/dev.zed.Zed/blob/master/dev.zed.Zed.yaml
33. Zed v1.24.3 release assets (`zed-linux-x86_64.tar.gz` 115,956,088 bytes; no AppImage) — https://api.github.com/repos/zed-industries/zed/releases/tags/v1.24.3
34. `rusqlite` metadata — https://crates.io/crates/rusqlite
35. KWin commit removing the KDE blur protocol — https://invent.kde.org/plasma/kwin/-/commit/7f9e0aa1cd2c2ab4fea1097800893b6f780089eb

**Dekki-local sources:** `DESIGN.md`, `docs/development/validation.md`,
`docs/design/ui-ux.md`, `docs/development/retro.md`, `CMakeLists.txt`,
`src/`, `qml/` at the working tree used for this report.

---

## Appendix — verification performed

| Check | Result |
|---|---|
| Upstream source inspection at `c4a82ab1` | Blur is KDE-only; no filter/shader primitive; springs and `list` present |
| crates.io publication status | `gpui` 0.2.2 (2025-10-22); `gpui_platform`/`gpui_linux`/`gpui_wgpu` 404 |
| `gpui-ce` fork source | Real wgpu Gaussian backdrop filter present |
| `gpui-motion` portable tests (`cargo test --no-default-features`) | Passed locally, 2026-10-19 |
| `gpui-motion` Linux compile (`cargo check --features demo --example motion`) | Passed in 34.69 s, including `gpui-ce`, `gpui_ce_linux`, `gpui_ce_wgpu`, `accesskit_unix`, `oo7` |
| `gpui-motion` Linux release build (`cargo build --release --features demo --example motion`) | Passed in 1 m 44 s; binary 36 MB unstripped / 27 MB stripped |
| Runtime GPUI app on Wayland/Intel UHD | **Not performed** |
| Screen reader (AT-SPI) session | **Not performed** |
| Flatpak/AppImage build | **Not performed** |
| 5,000-card GPUI masonry benchmark | **Not performed** |
| GPUI embedded web view | **Not available** (source search) |
