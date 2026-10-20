# GPUI apps and gpui-motion — fresh audit, 2026-10-20

Follow-up: the [expanded Rust audit](rust-animation-references-2026.md) verifies
additional Pawse/vleer behavior and identifies vleer Linux nightly delivery via
its own service. No GitHub latest release is not evidence of no Linux build.

Scope: source and distribution evidence for the reopened Dekki stack decision.
No rewrite-cost preference, application performance ranking or toolkit winner is
assumed. This supplements the earlier gpui-evaluation.md, whose stay-on-Qt verdict
was made for the previous restrained visual direction and is not binding.

## GPUI application inventory

Discovered through the upstream-maintained
[awesome-gpui](https://github.com/zed-industries/awesome-gpui), then checked against
app repositories, manifests and GitHub release assets. Approximate stars are
attention proxies observed on 2026-10-20, not performance or satisfaction scores.

| App | Relevance | Delivery / license | GPUI distribution found in current manifest |
|---|---|---|---|
| [Zed](https://github.com/zed-industries/zed) | Major production editor; strong framework/platform evidence, different workload from Dekki | Linux application; application GPL, GPUI crate Apache-2.0 | Upstream in its own workspace |
| [Sonora](https://github.com/sonorahq/sonora) | Music streaming, cover art, adaptive themes, custom motion; about 2.2k stars | GPL-3.0; [v0.43.0](https://github.com/sonorahq/sonora/releases/tag/v0.43.0) Linux x86_64/arm64 AppImage, Flatpak and binaries | Pinned sonorahq/gpui fork |
| [Hummingbird](https://github.com/hummingbird-player/hummingbird) | Local music library, album art, custom interface; about 616 stars | Apache-2.0; [0.3.0](https://github.com/hummingbird-player/hummingbird/releases/tag/0.3.0) Linux x86_64/arm64 AppImages; GitHub is a mirror | gpui-unofficial with its own shim patch |
| [Lumia](https://github.com/iFence/Lumia) | Direct image-viewing precedent; about 22 stars | MIT; [v0.2.3](https://github.com/iFence/Lumia/releases/tag/v0.2.3) Linux x64 tarball | gpui-kit 0.7 / gpui-pre family; README still describes an older git dependency arrangement |
| [Pawse](https://github.com/popovpsk/pawse) | Customizable music player; about 72 stars | MIT; [v0.9.2](https://github.com/popovpsk/pawse/releases/tag/v0.9.2) Linux AppImages and debs | gpui-pre =0.3.8, gpui-component =0.7.1 |
| [rox](https://github.com/zealsprince/rox) | Large local music library and composable panels; about 87 stars | AGPL-3.0; [v1.31.0](https://github.com/zealsprince/rox/releases/tag/v1.31.0) Linux Flatpak, AppImage, tarball, deb | gpui =0.2.2 and component =0.5.1, patched to generated vendor tree |
| [Zedis](https://github.com/vicanso/zedis) | Real data-heavy desktop GUI; about 2.2k stars; weak visual/workload match | Apache-2.0; [v0.14.0](https://github.com/vicanso/zedis/releases/tag/v0.14.0) Linux packages | gpui-kit 0.8.0 / gpui-pre 0.3.9, optional Fast integration |
| [vleer](https://github.com/vleerapp/vleer) | Music app and direct GPUI CE consumer; about 219 stars | AGPL-3.0; no GitHub latest release returned | Git-pinned gpui-ce; delivery not established in this audit |

Release existence does not establish that the current branch exactly matches
those releases. These apps were not installed or timed during this audit.
Pawse's 120+ fps wording is its own claim, not a measurement reproduced here.

## Concrete GPUI application patterns

**Sonora is the strongest new behavioral reference.** Its
[motion module](https://github.com/sonorahq/sonora/blob/716341a227e84ef1e99ea8d1cf387127b93353a8/crates/ui/src/motion.rs)
defines shared spring presets (lyrics scroll 170/23/1, row 210/22/1, responsive
360/38/1), motion pace, reduced-motion policy and saver rates of 90/60/30 Hz.
Its [lyrics view](https://github.com/sonorahq/sonora/blob/716341a227e84ef1e99ea8d1cf387127b93353a8/crates/views/src/chrome/aside.rs)
actually consumes the spring presets, including staggered row movement.

Its [artwork loader](https://github.com/sonorahq/sonora/blob/716341a227e84ef1e99ea8d1cf387127b93353a8/crates/ui/src/artwork.rs)
uses dedicated decode threads, bounded concurrent decodes and pending work,
render-size-related image decoding, and retained artwork palettes. This is
particularly relevant to Dekki's art-derived theming. It demonstrates explicit
resource engineering rather than a renderer eliminating those costs.

Hummingbird's [library navigation](https://github.com/hummingbird-player/hummingbird/blob/e15e8ba0ef6ff5445294030d373e3c8ccc7d780c/src/ui/library/nav_buttons.rs)
uses GPUI Animation for its forward-button reveal. The inspected source does not
establish spring-rich choreography comparable to the user's anime references.

Lumia has explicit
[byte-bounded tile caching](https://github.com/iFence/Lumia/blob/51c3c5a284771fa6dc96404c370a6b2896dec64e/crates/lumia-app/src/tile_cache.rs),
preview caching and preload cancellation. This is a useful image-pipeline
reference, not evidence for Dekki's masonry or shared-element transitions.

**No inspected app is established as a production gpui-motion consumer.**
GitHub code search for both published crate names in Cargo.toml returned no
matches, even though this repository itself contains those names. Therefore the
index is incomplete; it cannot prove zero adoption. The real app examples above
establish GPUI usage, not adoption or maturity of 1bye's animation library.

## gpui-motion source audit

Inspected [1bye/gpui-motion](https://github.com/1bye/gpui-motion) at
`fd9baf910ba0e88b06967bfb322d6be4b2d39723`.
GitHub reports creation on 2026-10-17, about 63 stars and releases through
2026-10-19. MIT OR Apache-2.0 according to Cargo.toml. The repository is very
new even though its performance log describes work before public extraction.

Two distinct native adapters matter:

- [gpui-ce-motion 0.4.0](https://github.com/1bye/gpui-motion/blob/fd9baf910ba0e88b06967bfb322d6be4b2d39723/Cargo.toml)
  targets published GPUI CE 0.2.2.
- [gpui-motion-kit 0.5.0](https://github.com/1bye/gpui-motion/blob/fd9baf910ba0e88b06967bfb322d6be4b2d39723/integrations/gpui-kit/README.md)
  targets exactly GPUI Kit 0.7.3 and its default gpui-pre backend. It explicitly
  excludes the alternative gpui-fast backend. Kit and CE native types cannot be
  mixed. Rust 1.95+ is required.

Verified implementation scope:

| Capability | What the implementation supplies | Dekki implication |
|---|---|---|
| Interruptible springs | Preserves position and velocity when targets change | Relevant to hover, reversals and rapidly interrupted navigation |
| Choreography | Per-property timing, delays, prepared keyframes, sequences, presence and stagger | Relevant to energetic Deck entrances and coordinated feedback |
| Keyed motion | Retained states and batched sampling; explicit cleanup | Stable artwork IDs and bounded retained state remain application responsibilities |
| Reordering | Measured spatial reorder, keyboard handling and edge scrolling | Useful basis for manual order; not a virtualized masonry implementation |
| Shared movement | Position/crossfade, anchors and root overlay across containers | Can help a card travel; does not automatically provide a full grid-to-detail zoom |
| Sizes | Animated numeric width/height via real layout | May reflow siblings/text; this is not GPU scaling of a subtree |
| SVG transforms | SVG scale/rotation support | Does not establish arbitrary image-card/subtree transform support |
| Reduced motion | Reads GPUI application flag; finishes/snaps relevant animation | OS preference synchronization must also be provided and checked in host integration |
| Idle behavior | Native adapters request frames while active; batches avoid redundant requests | Sensible mechanism, not a Linux power or frame-time measurement |

Source anchors:
[layout translation](https://github.com/1bye/gpui-motion/blob/fd9baf910ba0e88b06967bfb322d6be4b2d39723/src/layout_native.rs),
[shared layout](https://github.com/1bye/gpui-motion/blob/fd9baf910ba0e88b06967bfb322d6be4b2d39723/src/shared_layout.rs),
[native scheduling](https://github.com/1bye/gpui-motion/blob/fd9baf910ba0e88b06967bfb322d6be4b2d39723/src/native.rs),
[spatial documentation](https://github.com/1bye/gpui-motion/blob/fd9baf910ba0e88b06967bfb322d6be4b2d39723/README.md#spatial-reorder-and-edge-scrolling).

Its own [performance history](https://github.com/1bye/gpui-motion/blob/fd9baf910ba0e88b06967bfb322d6be4b2d39723/PERFORMANCE.md)
separates sampler CPU cost, native headless layout/construction and macOS Metal
smoke results. It explicitly excludes GPU/scanout from several measurements.
The Kit adapter states Linux/Windows application behavior has not been validated;
Linux API-doc compilation is not runtime validation. No Intel UHD or Dekki-like
5,000-image animated masonry evidence was found. This audit did not rerun its
tests or reproduce its benchmarks.

## Comparison implications

GPUI is a credible candidate with shipped media applications and image-viewing
precedents. gpui-motion addresses much more than easing and is worth a focused
prototype. Its age and integration gaps are evidence requirements, not reasons
to preserve Qt automatically.

The pronounced ecosystem pattern is dependency divergence: Sonora has a fork,
Hummingbird a shim, rox vendored patches, while others use GPUI Kit or snapshots.
Choosing GPUI is not yet one interchangeable dependency choice. A prototype must
name the exact family and versions, then validate card zoom, clipping, hitboxes,
CJK input, accessibility, image-resource limits and Linux packaging together.

For a fair motion comparison, implement the same interrupted card-to-detail
transition and live-reordering viewport in React/Motion, Flutter and the selected
GPUI family. Do not compare one toolkit's promotional video to another's generic
demo or count sampler throughput as rendered frames.
