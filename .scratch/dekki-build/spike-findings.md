# Ticket 01 — Stack spike findings

**Question:** can a toolkit virtualize a 5,000-card variable-aspect image masonry
grid, with an animated ambient layer, and hold frame budget on low-end graphics?

**Status:** Qt6/QML half **done**. iced/libcosmic half **not yet built**.

---

## Method

Both halves are meant to run the *identical* workload against the *identical*
corpus, so the comparison is fair.

- **Corpus:** 5,000 JPEGs (`gen_assets.py`), 31 MB, realistic aspect spread
  (60% portrait, 25% landscape, 10% square, 5% ultra-tall). Deterministic seed.
- **App shape:** window 1400×900, dark base; a **palette-derived ambient layer**
  behind the content; a **virtualized masonry grid** (a fixed pool of delegate
  slots re-bound as the viewport moves, so only ~40 items are ever live); images
  decoded **asynchronously at display size**; a **spring lift** on click; a
  frame-time probe; and a scripted per-frame scroll so every frame carries real
  scroll + layout + decode work.
- **Metrics:** mean / p50 / p95 / p99 / max frame time over ~14 s, plus live
  counters for decoded images and assigned slots.

**Hardware note:** the dev machine is *not* the target floor. It is an **RX 9070
XT** with a **Ryzen Raphael iGPU**. Intel UHD cannot be represented locally, so
it is bracketed: the **iGPU** is the low-end proxy and **llvmpipe** is a
pessimistic software bound.

---

## Results (Qt6/QML, OpenGL RHI, 5,000 items, per-frame scroll)

| Config | mean | p50 | p95 | p99 | max | decoded | errors |
|---|---|---|---|---|---|---|---|
| RX 9070 XT | 5.80 ms | 5.56 | 5.70 | 5.82 | 100.2 | 404 | 0 |
| Ryzen iGPU | 5.57 ms | 5.56 | 5.70 | 5.79 | 12.4 | 389 | 0 |
| **llvmpipe (software)** | 5.58 ms | 5.55 | 5.99 | 6.38 | 13.2 | 385 | 0 |

One-time startup costs: 5,000-item manifest load negligible; **palette extraction
223 ms for 5,000 images** (decode-at-1×1).

---

## Findings

1. **The workload is not GPU-bound.** Software rendering (llvmpipe) matches the
   discrete GPU: p50/p95/p99 are all ~5.6–6.4 ms, i.e. **vsync-locked at the
   display's 180 Hz**. The grid, the decode, and the ambient layer are simply not
   near the frame budget on any of the three configs.
2. **Images decode correctly and cheaply** — 385–404 decoded, **0 errors**, ~15–30
   images/s under scripted scroll, which matches the rate the scroll actually
   consumes them at. Decode is not a bottleneck at this card size.
3. **~40 live delegate slots** is sufficient to cover the viewport plus margin;
   virtualization works as designed.
4. **The research overstated QML's "free" masonry.** Qt has no masonry container;
   this spike needed **~250 lines of custom C++** (manifest, packing, slot
   recycling, colour extraction, model). So *"QML gives it to you"* is wrong for
   the grid specifically — that custom work is a real, portable cost.

## Confounds / caveats (important)

- **Window visibility throttles the measurement.** The compositor throttles an
  occluded window, so the dGPU run captured only 425 frames versus 2,173 for the
  others — the *frame counts* are unreliable, while the *percentiles* are not
  (they only include rendered frames). A real run needs the window unoccluded.
- **Blur was not tested.** The spike uses a solid tinted ambient layer. This is
  defensible: by design the **grid and home use a palette gradient**, and only
  the **zoom** uses a pre-blurred single image — neither needs a live
  backdrop-filter. But it means this spike does *not* prove the blur path in
  either toolkit.
- **CJK text input was not exercised** (no IME test).

## Risk test 1 — CJK / IME

| Test | Result |
|---|---|
| CJK rendering + shaping | **PASS** — `初音ミク タグ検索 — Hatsune Miku` renders correctly in a QML `TextInput` (verified by window self-capture) |
| CJK round-trip through Qt | **PASS** — the string is intact in the QML property |
| IME plumbing present | **PASS** — `libibusplatforminputcontextplugin.so` installed, `ibus-daemon` running, `anthy` (Japanese) engine available, `QT_IM_MODULE=ibus`, Noto CJK installed |
| End-to-end composition (romaji → hiragana → kanji commit) | **NOT VERIFIED** |

Why composition went untested: the GNOME portal **refuses to inject CJK literal text**
(*"cannot verify U+521D in keyboard layout group 1"*), `wtype`/`ydotool` are not
installed, and Wayland forbids a client raising itself so the spike window could
not be focused programmatically. This is an *environment* limitation, not a Qt
finding — and it is trivially verifiable by hand by typing into the app.

## Risk test 2 — blur

Full-window blurred artwork behind the live grid (`MultiEffect`, `blurMax: 64`):

| Config | mean | p50 | p95 | p99 | max |
|---|---|---|---|---|---|
| palette gradient (grid path) | 5.58 ms | 5.55 | 5.74 | 5.87 | 22.8 |
| **live blur** (zoom path) | 5.57 ms | 5.55 | 5.74 | 5.88 | 17.0 |
| live blur, iGPU | 5.57 ms | 5.56 | 5.75 | 5.89 | 16.9 |
| live blur, llvmpipe | 5.59 ms | 5.54 | 6.15 | 6.68 | 16.7 |

**Blur is free here** — identical to no blur, even in software. Reason: with
`layer.enabled`, the effect output is **cached into a texture** and only
re-blurs when the source changes. That matches our design exactly: the blurred
artwork appears on the **zoom**, where it is static until you move to another
work; the **grid** uses a palette gradient. Caveat: this does *not* measure a
blur that changes *every frame* — but nothing in the design requires that.

## Conclusion

Qt6/QML passes every axis we tested, with enormous margin, and **performance is
not the discriminating factor** — it never was, once the workload turned out to
be non-GPU-bound.

The honest cost picture is therefore:

- Qt has **no masonry container** — the grid needed ~250 lines of custom C++.
- Qt has **no spring animation primitive** in QML core (the spike used
  `SpringAnimation`, which is adequate).
- Qt **does** give us a real, cheap blur path, a mature image pipeline, a
  definitive answer on CJK rendering, and a first-class Wayland stack.

**Recommendation: accept Qt6/QML** and fold the two unverified items (IME
composition, per-frame-changing blur) into the walking-skeleton ticket as
acceptance criteria rather than blocking the stack decision on them.

