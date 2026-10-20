# Animation reference catalog and patterns

Research date: 2026-10-20. This is the navigation page for the expanded research,
covering anime, music, photography, finance, creative tools and desktop shells.
No toolkit is selected. Existing Dekki implementation cost is not used to rank
the candidates. The current design asks for energetic, playful, interruptible
motion, full-art masonry, card-to-detail zoom, ranked arrivals and art-derived
colour on Intel UHD.

The catalog deliberately separates **motion references**, **image/workload
references**, and **integration references**. An app with a toast animation is
not equivalent to a rich motion system. A mobile implementation is not Linux
evidence. Source inspection establishes mechanisms, not visual quality, user
satisfaction, physical frame presentation or hardware-floor performance.

## Detailed evidence by research direction

- [Flutter apps](flutter-animation-references-2026.md): feature source, license,
  platform distinctions, expressive additions and Linux pacing caveat.
- [React, Svelte and web-hosted apps](web-animation-references-2026.md): actual
  animation calls, desktop host distinctions and application-specific patterns.
- [GPUI and adjacent Rust UI apps](rust-animation-references-2026.md): richer
  source inspection plus Slint and Iced/COSMIC alternatives.
- [GPUI and gpui-motion audit](gpui-motion-app-audit-2026.md): dependency families,
  shared-layout limits, maturity and benchmark scope.
- [Quickshell and similar shells](shell-animation-references-2026.md): Qt/QML,
  GTK alternatives, compositor ownership and version changes.
- [GTK/Qt adjacent apps](gtk-qt-animation-references-2026.md): actual spring,
  image-motion and palette behavior, including disabled-feature counterevidence.
- [Original anime/artwork inventory](anime-app-references-2026.md): initial
  sources, community discovery and release checks retained for traceability.

Different agents researched Flutter, web motion and Rust UI. A separate follow-up
independently checked the shell research; another examined adjacent GTK/Qt apps.
The primary agent reconciled duplicates and conflicting classifications.

## Flutter — 15 products

| Reference | What to study | Platform relevance |
|---|---|---|
| [Kazumi](https://github.com/Predidit/Kazumi) | Physical springs, interrupted interactions, artwork Hero transitions | Linux packages; upstream labels Linux experimental |
| [AnymeX](https://github.com/RyanYuuki/AnymeX) | Bespoke anime UI; elastic/bounce feature leads | Linux packages; some animation helpers not established as used |
| [Unyo](https://github.com/K3vinb5/unyo-app) | Dantotsu-inspired interface and maintenance counterevidence | Linux app; ongoing rewrite acknowledges performance/maintainability issues |
| [PixEz](https://github.com/Notsfsssf/pixez-flutter) | Direct Pixiv browsing, image cache and waterfall-grid dependencies | Current Linux release assets; closest subject/workload reference |
| [Finamp](https://github.com/finamp-app/finamp) | Artwork continuity into player, coordinated player movement and dynamic themes | Linux delivery; strong visual-review candidate |
| [Spotube](https://github.com/team-spotube/spotube) | Hover scaling, artwork controls, expandable search and action feedback | Linux app; stronger microinteraction than full shared-layout evidence |
| [Cashew](https://github.com/jameskokoska/Cashew) | Coordinated expanding forms, numbers/charts, animation levels and saver policy | Mobile/web; not verified native Linux |
| [Flow](https://github.com/flow-mn/flow) | Custom flower/petal theme selection and radial interaction | Mobile; Linux buildability claimed, packaged delivery not verified |
| [Immich](https://github.com/immich-app/immich) | Gesture interruption, photo flights, animated scale/position/rotation | Flutter mobile; separate Svelte web product |
| [Ente Photos](https://github.com/ente-io/ente) | Thumbnail-to-image flight and gallery zoom | Flutter mobile; separate React/Electron interfaces |
| [Adiman](https://github.com/ChaosTheChaotic/Adiman) | Animated miniplayer/music interface, Flutter with Rust core | Small Linux-only app; upstream admits inefficient code |
| [Linwood Butterfly](https://github.com/LinwoodDev/Butterfly) | Canvas chrome, animated controls | Linux; secondary implementation reference |
| [Saber](https://github.com/saber-notes/saber) | Expanding/rotating navigation and canvas controls | Linux; secondary implementation reference |
| [LocalSend](https://github.com/localsend/localsend) | Hero/rotation mechanisms and desktop integration | Linux; restrained utility, not a primary personality reference |
| [AppFlowy](https://github.com/AppFlowy-IO/AppFlowy) | Coordinated popup sizing/fades and Flutter/Rust architecture | Linux; architecture reference rather than playful-motion target |

## React, Svelte and related web UI — 11 additional products

Immich and Ente are listed once as products above. Their Svelte and React web
interfaces are additional implementations audited in the web report, not extra
applications or proof that the mobile motion runs on Linux.

| Reference | Actual relevant UI path | What to study |
|---|---|---|
| [Seanime](https://github.com/5rahim/seanime) | React + Motion, Electron Denshi; Go engine | User-selected personality reference; springs, artwork and navigation; Linux |
| [Tatakai](https://github.com/Snozxyx/Tatakai) | React + Framer Motion, Electron | User-selected reference; shared-layout navigation and spring-driven controls; Linux |
| [Shiru](https://github.com/RockinChaos/Shiru) | Svelte, Electron | Animated cards and miniplayer movement/overshoot; Linux |
| [Akuse](https://github.com/akuse-app/akuse) | React, Electron | Anime desktop redesign; source of motion not characterized deeply; Linux |
| [Nuclear](https://github.com/nukeop/nuclear) | Current React + Motion, Tauri/Rust | Spring route/sidebar transitions and image readiness/reveal; Linux support documented |
| [Onlook](https://github.com/onlook-dev/onlook) | Current React/Next.js + Motion web editor | Spring-driven floating editor toolbar and project navigation; web reference |
| [Actual Budget](https://github.com/actualbudget/actual) | React + react-spring/use-gesture | Gesture velocity, retargeting and deliberately wobbly responsive navigation; specific code is mobile-layout UI |
| [Notesnook](https://github.com/streetwriters/notesnook) | React Native/Reanimated mobile panels | Substantial gesture/spring panel system; not its separate Linux desktop renderer |
| [Cap](https://github.com/CapSoftware/Cap) | React/Motion web dashboard; separate Solid/Tauri desktop | Shared-layout and animated dashboard controls; not Linux desktop evidence |
| [Yaak](https://github.com/mountain-loop/yaak) | React + Motion, Tauri/Rust | Linux integration and smaller motion components; not a primary rich-motion showcase |
| [Khoj](https://github.com/khoj-ai/khoj) | React/Next.js + Framer Motion web UI | State/presence transitions; secondary implementation reference |

## GPUI — eight products; Slint — three; Compose — one

| Reference | Stack | What to study |
|---|---|---|
| [Sonora](https://github.com/sonorahq/sonora) | GPUI fork | Shared spring policy, animated lyrics, art-derived environment and bounded decode work; Linux |
| [Pawse](https://github.com/popovpsk/pawse) | GPUI snapshots/component | Cover slides, queue/lyrics movement and theme-tint fades; Linux |
| [vleer](https://github.com/vleerapp/vleer) | GPUI CE | Smooth scrolling, keyed row movement and low-rate decoration; upstream advertises Linux nightly AppImages through its own service |
| [Hummingbird](https://github.com/hummingbird-player/hummingbird) | GPUI/unofficial shim | Artwork library and navigation reveal; Linux; not established as spring-rich |
| [Lumia](https://github.com/iFence/Lumia) | GPUI Kit | Image resources, tile/preview caching and cancellation; Linux; workload reference |
| [rox](https://github.com/zealsprince/rox) | Vendored GPUI/component | Large local-library UI and dependency-maintenance example; Linux |
| [Zedis](https://github.com/vicanso/zedis) | GPUI Kit | Real data-heavy desktop integration; Linux; weak aesthetic match |
| [Zed](https://github.com/zed-industries/zed) | Upstream GPUI | Production renderer/platform foundation; editor workload differs |
| [Melodia](https://github.com/KenanSalar/Melodia) | Rust + Slint | Coordinated navigation, expanding detail, art palettes, virtualized covers and press overshoot; Linux distribution documented |
| [Furinar](https://github.com/LokKol17/furinar) | Rust + Slint | Smaller hover/color/shadow transitions; Linux build instructions; secondary reference |
| [Slix Player](https://github.com/cetra3/slix-player) | Rust + Slint | Waveform/loading animation; alpha; secondary continuous-animation reference |
| [Animeko](https://github.com/open-ani/animeko) | Kotlin/Compose Multiplatform | Substantial Linux anime application; deeper motion audit still needed |

GPUI apps do not imply adoption of **1bye/gpui-motion**. That library and GPUI
Kit's motion primitives are mechanisms/tools and are not counted as applications.
GPUI forks, snapshots and native types must be matched explicitly.

## Linux shells — eight configurations/products

| Reference | Stack | What to study |
|---|---|---|
| [Caelestia](https://github.com/caelestia-dots/shell) | Quickshell/Qt Quick + plugins | Morphing geometry, expressive timing, color and control-to-popup continuity |
| [end-4 / illogical-impulse](https://github.com/end-4/dots-hyprland) | Current Quickshell/Qt Quick | Reusable revealers, feedback shakes and artwork-derived color |
| [DankMaterialShell](https://github.com/AvengeMedia/DankMaterialShell) | Quickshell/QML + Go | Shared spring integration, interruption, reduced motion and progressive artwork layers |
| [Ambxst](https://github.com/Axenide/Ambxst) | Quickshell/QML | Overshooting notch scale and independent opacity timing |
| [Persona Quickshell](https://github.com/Yujonpradhananga/Persona-Quickshell) | Quickshell/QML | Memorable art direction and layered shader motion; README states MIT, asset rights separately unverified |
| [Noctalia](https://github.com/noctalia-dev/noctalia) | Current custom C++/Wayland/OpenGL ES; historical v4 Quickshell | Version-sensitive shell reference; own easing/animation manager |
| [HyprPanel](https://github.com/Jas-SinghFSU/HyprPanel) | Astal/GTK3 + TypeScript/JSX | Animated popup revealers; JSX does not mean React DOM |
| [Ax-Shell](https://github.com/Axenide/Ax-Shell) | Historical Fabric/Python/GTK3 | Sliding dashboard/revealers; predecessor to Ambxst, now deprecated |

Quickshell itself, AGS/Astal, Eww and Fabric are listed as frameworks in the
shell report, not extra apps. Shell configurations are also not equivalent to
independent large application codebases.

## Additional Qt/GTK image and media references

| Reference | Stack | Role |
|---|---|---|
| [PhotoQt](https://github.com/luspi/photoqt) | Qt/QML | Linux image-viewing and thumbnail/input precedent; secondary motion audit |
| [Koko](https://invent.kde.org/graphics/koko) | Qt Quick/Kirigami | Image-gallery precedent; deeper motion audit needed |
| [Loupe](https://apps.gnome.org/Loupe/) | GTK4/libadwaita/Rust | Image navigation/zoom; distinguish spring-driven sliding from timed zoom |
| [Amberol](https://gitlab.gnome.org/World/amberol) | GTK4/libadwaita/Rust | Artwork colors and animated waveform; not an anime-style choreography reference |
| [Elisa](https://invent.kde.org/multimedia/elisa) | Qt Quick/Kirigami | Artwork/header and playlist transitions; disabled desktop animation paths are counterevidence to inspect, not toolkit-wide conclusions |

This is **51 unique application/shell product entries**. Count is for navigation,
not a quality score or a claim that all 51 are energetic animation showcases.
Immich and Ente each contribute two different implementation paths but count once.
The license/source/platform limits in category reports qualify each entry.

## Strongest visual-review candidates

Start with Seanime and Tatakai, already approved as aesthetic references. Add
Nuclear, Finamp, Cashew, Flow, Caelestia, end-4, Ambxst, Sonora, Pawse and Melodia
to inspect specific motion styles. PixEz, Immich, Ente and Loupe contribute
image-flight, zoom, gesture and loading patterns rather than a mandate to copy
their styling. Persona Quickshell is a separate high-personality visual lead
with asset-rights caveats; do not treat a game-derived theme as reusable art.

This remains a **source-informed review shortlist**. No side-by-side hands-on
visual ranking or exact hardware comparison has yet been performed.

## Patterns that matter for Dekki

| Pattern | Concrete references | Consequence for the design |
|---|---|---|
| Music players are close non-anime analogues | Finamp, Nuclear, Sonora, Pawse, Melodia | Cover grid, immersive detail and palette-driven environment occur together; square album covers still do not prove masonry |
| The expressive shell ecosystem strongly uses Qt Quick | Caelestia, end-4, DMS, Ambxst | Qt's aesthetic case must be evaluated using these references, not dismissed or defended using stock desktop controls |
| React motion is independent of desktop host | Electron Seanime/Tatakai versus Tauri Nuclear/Yaak | Decide animation/UI approach and Linux host/engine separately |
| Flutter can be bespoke | Flow's custom petal geometry, Cashew's expansion vocabulary, Finamp's art continuity | Rejecting generic Material styling does not by itself exclude Flutter |
| GPUI now has real media precedents but divergent foundations | Sonora fork, Hummingbird shim, rox patches, Kit/snapshot apps | Choose a concrete compatible family and account for maintenance; don't combine arbitrary examples as one stack |
| A motion vocabulary is shared across the app | Sonora presets, Melodia central timings, end-4 appearance configuration, Nuclear reusable transitions | Define reusable movement/feedback/entrance rules instead of tuning every widget independently |
| Interrupted motion needs explicit semantics | Kazumi springs, Actual gesture velocity, gpui-motion retained state, image-viewer cancellation | Test open-close-open, changing targets and navigating before images finish loading |
| Springiness has multiple implementations | Physical springs versus Ambxst/Melodia overshooting curves versus ordinary fades | Compare the desired feel and interruption behavior, not the presence of a library named spring |
| Shared zoom requires more than position interpolation | Flutter image flights, image-viewer geometry, gpui-motion's size-projection limits | Validate identity, size, clipping, texture handoff and reverse travel as one transition |
| Content loading is part of animation | Nuclear ImageReveal, DMS static-under-video, Sonora decode/palette pipeline | Cards arrive immediately with stable placeholders/thumbnails; content readiness must not restart choreography |
| Active-only work and explicit degradation recur | vleer rest thresholds, DMS spring stopping, Cashew animation levels, Sonora saver policy | Stop decorative loops at rest and bound image work; reduced motion remains separate from performance mode |
| Platform and version attribution changes conclusions | Ente/Immich mobile vs web, current Nuclear, current Noctalia, historical Keyviz | Record exact app path, version and host; old Reddit videos cannot establish the current implementation |

## Evidence that should change the next comparison

- Flutter has an open upstream [Linux frame-pacing tracking issue](https://github.com/flutter/flutter/issues/191245).
  Its reporter describes scheduler/presentation gaps on a checked revision.
  This is neither a benchmark here nor evidence every Flutter app stutters;
  it makes actual Linux presentation a required comparison dimension.
- gpui-motion is young, and its adapters/benchmarks do not establish Linux Intel
  UHD presentation. Its shared position/crossfade support is not automatic
  whole-subtree size projection.
- Qt/GTK app source can contain disabled animation paths or custom workarounds.
  Existing product use establishes possibility, not a guarantee of correct
  transitions under every renderer/version.
- Shader-rich rices can demonstrate personality while doing expensive
  continuously animated full-screen work. A beautiful video does not establish
  a suitable idle or battery budget.

## Next comparison, still without selecting a stack

Use the same artwork and interaction script: first-screen Deal, scrolling while
thumbnails decode, visible live reordering, card-to-detail and immediate reverse,
lateral browsing and palette crossfade. Start with React/Motion, Flutter, a
specific GPUI family and Qt Quick, because the expanded references give each a
real reason to be considered. Preserve Slint, Compose and GTK evidence rather
than eliminating them with inaccurate capability claims.

Measure image memory/upload costs and actual presentation where available, not
just animation sampler throughput or a vsync-locked callback counter. Decide the
crawler, database and networking language separately where sensible. No app
count or GitHub star total settles the architecture.
