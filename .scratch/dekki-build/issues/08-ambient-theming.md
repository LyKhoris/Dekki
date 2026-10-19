# 08: Ambient theming engine

**What to build:** the app's colour derived from the art on screen. Palettes blended on a **throttle** (scroll-settle / ~250 ms, never per frame), composited on a **low-resolution layer**, crossfaded over **1–3 s**; **blurred artwork** in single-work contexts, a **palette-derived gradient** where many works are visible; low opacity plus a **vignette** over a **true-neutral** base; automatic **degradation to accent-only** on weak hardware; nothing at all where there is no art.

**Blocked by:** 04, 05.

**Status:** ready-for-agent

- [ ] The ambient shifts toward the colour of the visible art, slowly and subtly
- [ ] No measurable frame-time cost from theming while scrolling on Intel UHD
- [ ] Falls back to accent-only when the performance budget is exceeded
- [ ] Runs at zero cost from cached palettes (no image processing at render time)
