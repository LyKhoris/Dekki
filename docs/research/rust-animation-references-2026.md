# Rust UI: animated media apps and adjacent ecosystems

Research date: 2026-10-20. Supplement to
[the earlier GPUI audit](gpui-motion-app-audit-2026.md), expanding beyond anime.
Source inspection, not a hands-on visual ranking or benchmark. A project being
open source, animated, or distributed for Linux does not establish Intel UHD
frame times. Repository documentation is treated as an author's claim unless
matched to source. No stack winner is selected here.

## Applications worth studying

| App | Stack / license | Verified motion or art behavior | Linux evidence and strength of reference |
|---|---|---|---|
| [Sonora](https://github.com/sonorahq/sonora) | Rust, forked GPUI; GPL-3.0 | Shared spring presets, spring-driven lyrics, staggered row movement, motion pace, reduced-motion and 90/60/30 Hz saver rates; artwork palettes and adaptive themes | Linux release packages verified in previous audit. Strong behavioral match: art-derived environment plus deliberate motion policy. Not evidence of a complete animated masonry implementation. |
| [Pawse](https://github.com/popovpsk/pawse) | Rust, GPUI snapshots + gpui-component; MIT | Cover slides, animated queue panels and lyrics scroll using quintic easing; artwork-driven theme tint fades; lyrics blur | Linux AppImage/deb distribution verified previously. Newly inspected behavior makes it a stronger reference than the earlier inventory suggested. Easing-based choreography is not automatically spring motion. |
| [vleer](https://github.com/vleerapp/vleer) | Rust, GPUI CE; AGPL-3.0 | Custom smooth scrolling and keyed row-shift animation, animated lyrics, playing bars at a deliberately lower refresh rate | README supplies Linux ARM64/x64 nightly AppImages and AUR installation. This corrects the earlier audit's uncertainty: delivery is advertised through its own API, not GitHub Releases. Artifact execution not tested. |
| [Hummingbird](https://github.com/hummingbird-player/hummingbird) | Rust, GPUI family plus shim; Apache-2.0 | Source-verified animated navigation reveal; custom artwork-oriented music library | Linux AppImages verified previously. Stronger as library/platform precedent than energetic-motion reference; do not present every attractive GPUI music app as spring-rich. |
| [Lumia](https://github.com/iFence/Lumia) | Rust, GPUI Kit; MIT | Image viewing, tile/preview caching, cancellation; previous audit verified byte-bounded cache | Linux tarball verified previously. Direct image-workload reference, **not** an established animation-filled app. Keep it in a separate technical-reference category. |
| [Melodia](https://github.com/KenanSalar/Melodia) | Rust + Slint; AGPL-3.0-or-later | Animated page/tab entry, coordinated expanding detail region, queue sheet, press-scale overshoot, visualizer and animated play controls; artwork palette transitions and virtualized album-cover grid | README documents Linux X11/Wayland x86_64/aarch64 AppImage/deb/rpm/tarball and Windows delivery. New primary-source discovery worth visual review. Broad motion scope; its generic theme choices do not need to be copied. |
| [Furinar](https://github.com/LokKol17/furinar) | Rust + Slint; BSD-3-Clause in manifest/license | Source verifies hover/background/border/color and shadow transitions (110–140 ms); artwork-oriented player | Linux build and packaging instructions documented. A smaller microinteraction reference, **not** established as choreography-rich. Project license still contains a placeholder author string, worth checking before reusing code. |
| [Slix Player](https://github.com/cetra3/slix-player) | Rust + Slint; AGPL-3.0 | Source verifies animated waveform and loading opacity through `animation-tick()` | README labels it alpha, links releases and documents Linux dependencies. Useful continuous-animation reference, weaker product-maturity and choreography evidence. |

The first five repeat previously discovered apps intentionally: this table
separates newly verified behavior from merely counting another name. Melodia,
Furinar and Slix Player expand the implementation options. The inventory should
not count Lumia or Hummingbird as equivalent motion showcases to Sonora.

## Concrete source evidence

### Pawse: animated environment around album art

Inspected `005bc99700e274bdbc667c85784b03c8e7c275f9`.

- [Cover mode](https://github.com/popovpsk/pawse/blob/005bc99700e274bdbc667c85784b03c8e7c275f9/crates/pawse/src/cover_mode_view.rs) uses `Animation::new(COVER_SLIDE).with_easing(ease_out_quint())`.
- [Main view](https://github.com/popovpsk/pawse/blob/005bc99700e274bdbc667c85784b03c8e7c275f9/crates/pawse/src/main_view.rs) animates queue panels with the same easing family.
- [Lyrics](https://github.com/popovpsk/pawse/blob/005bc99700e274bdbc667c85784b03c8e7c275f9/crates/pawse/src/lyrics_view.rs) animates list movement.
- [Cover skin](https://github.com/popovpsk/pawse/blob/005bc99700e274bdbc667c85784b03c8e7c275f9/crates/pawse/src/cover_skin/mod.rs) derives tinted theme colors, prepares fade frames in background work, and stops an obsolete fade when the live theme changes.

**Dekki pattern:** theme changes and artwork transitions form one authored
experience. This is application code and lifecycle management, not a benefit
that appears just by picking GPUI.

### vleer: explicit control of frame work

Inspected `47d8f6484a9180d302adfd6d173c6ef843874812`.

- [Scroller](https://github.com/vleerapp/vleer/blob/47d8f6484a9180d302adfd6d173c6ef843874812/src/ui/components/scroller.rs) stores displayed and target positions by key. Its exponential approach uses elapsed time, caps long frame gaps, stops at a rest threshold, and avoids redundant frame scheduling.
- [Song table](https://github.com/vleerapp/vleer/blob/47d8f6484a9180d302adfd6d173c6ef843874812/src/ui/components/song_table.rs) runs the playing indicator at 15 fps and stops its loop when no longer needed.
- [Lyrics](https://github.com/vleerapp/vleer/blob/47d8f6484a9180d302adfd6d173c6ef843874812/src/ui/layout/lyrics.rs) requests animation frames for lyric movement.
- [Delivery instructions](https://github.com/vleerapp/vleer/blob/47d8f6484a9180d302adfd6d173c6ef843874812/README.md) link Linux nightly AppImages.

**Dekki pattern:** decorative activity need not share the refresh rate of direct
manipulation. Stable keys, bounded state, rest detection and active-only frame
requests matter whichever renderer we choose. The inspected exponential easing
is not a velocity-preserving physical spring.

### Melodia: a useful Slint counterexample

Inspected `065275c4a0ab4367bf96cde23104c497e6900cb3`.

- [View transition component](https://github.com/KenanSalar/Melodia/blob/065275c4a0ab4367bf96cde23104c497e6900cb3/crates/melodia-ui/ui/components/view-transition.slint) centralizes directional 32 px entry and opacity easing, and suppresses duplicate nested movement.
- [Library view](https://github.com/KenanSalar/Melodia/blob/065275c4a0ab4367bf96cde23104c497e6900cb3/crates/melodia-ui/ui/views/my-library-view.slint) coordinates detail-band growth and nested view movement.
- [Queue sheet](https://github.com/KenanSalar/Melodia/blob/065275c4a0ab4367bf96cde23104c497e6900cb3/crates/melodia-ui/ui/views/queue-sheet.slint) drives backdrop opacity and translation from a single animated scalar; it deliberately avoids separately easing derived values.
- [Now-playing bar](https://github.com/KenanSalar/Melodia/blob/065275c4a0ab4367bf96cde23104c497e6900cb3/crates/melodia-ui/ui/layout/now-playing-bar.slint) has press-scale overshoot with `cubic-bezier(0.34, 1.56, 0.64, 1)`.
- [Theme](https://github.com/KenanSalar/Melodia/blob/065275c4a0ab4367bf96cde23104c497e6900cb3/crates/melodia-ui/ui/theme.slint) centralizes durations and disables per-control palette animation while the whole palette is already being interpolated.

Important limit: its `ViewTransition` explicitly implements **entry only**;
conditional removal destroys the outgoing view. It is not evidence that Slint
automatically offers Motion-style exit presence or shared-element transitions.
Overshooting cubic-bezier curves are also not equivalent to interruptible
springs that preserve velocity.

### Smaller Slint references

[Furinar theme controls](https://github.com/LokKol17/furinar/blob/cf6cb011938e2e7d985201fc12d9be929c3a5fbe/ui/theme.slint)
verify color, border and shadow animation. [Slix waveform](https://github.com/cetra3/slix-player/blob/6d8052e3948cfa5789400e38e78ef2ae6b6f9626/ui/waveform.slint)
verifies continuous tick-driven visual animation. Their performance wording is
not independently reproduced here.

## Iced / COSMIC and egui: adjacent directions, separately counted

[Cosmic Time](https://github.com/pop-os/cosmic-time) is an MIT animation toolkit
built for COSMIC/Iced. Its README describes keyframe chains, a timeline,
custom-widget support and a goal of no heap allocations in the render loop.
These are toolkit capabilities/goals, not another shipped animated app.

[Iced Animations](https://github.com/bradysimon/iced_anim) is MIT and explicitly
supports both transitions and `Animated::spring(..., Motion::BOUNCY)`. It
establishes available spring mechanisms; it does not establish a large set of
polished artwork-heavy Linux adopters. The inspected inventory did not justify
promoting Iced above the media references purely on motion evidence.

[COSMIC Panel](https://github.com/pop-os/cosmic-panel) is GPL-3.0-only and a real
Linux shell component. Its source tracks hide/show transition progress, but
this pass did not establish choreography comparable to the strongest references.
[COSMIC Files](https://github.com/pop-os/cosmic-files), also GPL-3.0-only, is a
real data/image application precedent, not verified here as a motion showcase.
These should be tracked as desktop-integration evidence instead of padded into
an animation-rich-app count.

No sufficiently comparable egui application with independently verified rich
motion was established in this pass. This is an evidence gap in this search,
not a claim that egui cannot animate. Avoid replacing that gap with animation
library demos or generated promotional descriptions.

## Patterns for the wider comparison

1. **Art-heavy music apps are strong non-anime references.** They combine cover
   grids, large detail artwork, palette extraction, theme fades and navigation.
   Their workload is closer to Dekki than a code editor, although uniform square
   covers still do not prove variable-height masonry behavior.
2. **Shared motion policy beats isolated animations.** Sonora centralizes spring
   settings and performance policy; Melodia centralizes durations and coordinates
   nested movement. Pawse reuses easing across panels, covers and lyrics.
3. **Animation lifetime is product engineering.** Removed views, stale theme
   changes, duplicate child movement, idle indicators and keyed state need
   explicit handling. A library's feature list does not validate those cases.
4. **Separate physical springs, overshooting easing, continuous visualization
   and simple fades in the inventory.** Counting them all as “animations” hides
   the particular strengths Dekki needs.
5. **GPUI's strongest evidence remains bespoke media apps, not gpui-motion
   adoption.** This pass found additional app-owned animation mechanisms, without
   establishing a production consumer of 1bye/gpui-motion.
6. **No inspected reference certifies the hardware floor.** Public memory or FPS
   slogans cannot substitute for measuring simultaneous scrolling, image decode,
   ranked insertion, interrupted card zoom and ambient color on Intel UHD.
