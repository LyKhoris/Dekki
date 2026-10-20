# App stack inventory — anime, artwork and GPUI — 2026-10-20

> Expanded research: see the [51-product animation catalog](animation-reference-catalog-2026.md)
> for the consolidated list, category audits and cross-stack patterns. This file
> retains the initial discovery history.

This is a discovery and source-code audit, not a visual usability test or a
performance benchmark. The user identifies Seanime and Tatakai as positive UI
references and wants playful, energetic personality rather than generic Material
styling. Existing implementation cost must not decide the replacement stack.

## Strongest references

| App | Verified stack | Delivery and adoption evidence | Relevance |
|---|---|---|---|
| [Seanime](https://github.com/5rahim/seanime) | React + Motion; Go data engine; Electron Denshi desktop client | GPL-3.0; about 4.3k stars; [v3.10.4](https://github.com/5rahim/seanime/releases/tag/v3.10.4) Linux Denshi AppImage | Explicit user aesthetic reference; real spring motion in application features. |
| [Tatakai](https://github.com/Snozxyx/Tatakai) | React + Vite + Framer Motion + Electron | About 173 stars; [v6.2.2](https://github.com/Snozxyx/Tatakai/releases/tag/v6.2.2) Linux AppImage and deb | Explicit user aesthetic reference; animated navigation, shared layout and spring-driven components. Root LICENSE says MPL-2.0; package metadata inconsistently says MIT. |
| [Shiru](https://github.com/RockinChaos/Shiru) | Svelte + Electron | GPL-3.0-or-later; about 646 stars; [v6.9.1](https://github.com/RockinChaos/Shiru/releases/tag/v6.9.1) Linux AppImage, deb, Flatpak | Another bespoke desktop anime UI. Transform and overshooting easing evidence, not verified physical springs. |
| [Akuse](https://github.com/akuse-app/akuse) | React + Electron | GPL-3.0-or-later; about 1.1k stars; [1.10.1](https://github.com/akuse-app/akuse/releases/tag/1.10.1) Linux AppImage and deb | Desktop-focused anime app discovered through community redesign posts. Motion quality not independently evaluated. |
| [AnymeX](https://github.com/RyanYuuki/AnymeX) | Flutter | MIT; about 1.3k stars; [v3.1.8](https://github.com/RyanYuuki/AnymeX/releases/tag/v3.1.8) Linux AppImage, RPM, ZIP | Distinct anime-tracking UI; elastic/bounce animation code. Some animation helpers appeared unused, so helper presence cannot establish shipped behavior. |
| [Unyo](https://github.com/K3vinb5/unyo-app) | Flutter | BSD-3-Clause; about 666 stars; Linux installation documented | Explicitly inspired by Dantotsu and advertises animations. Maintainer acknowledges performance/maintenance problems and an ongoing rewrite; useful counterevidence against treating a toolkit as a guarantee. |
| [Kazumi](https://github.com/Predidit/Kazumi) | Flutter | GPL-3.0; about 38.3k stars; [2.3.9](https://github.com/Predidit/Kazumi/releases/tag/2.3.9) Linux amd64/arm64 packages, Linux labelled experimental | Strong released spring-animation implementation precedent. Its stock visual direction need not become Dekki's design. |
| [PixEz](https://github.com/Notsfsssf/pixez-flutter) | Flutter | GPL-3.0; about 13.1k stars; [0.9.112](https://github.com/Notsfsssf/pixez-flutter/releases/tag/0.9.112) includes Linux AppImage/tar.gz per GitHub release API | Closest subject/workload reference: Pixiv artwork browsing. Manifest includes waterfall_flow and cached_network_image. This establishes dependencies, not benchmarked masonry behavior. README platform table lags Linux release assets. |
| [Animeko](https://github.com/open-ani/animeko) | Kotlin / Compose Multiplatform | AGPL-3.0; about 21.1k stars; [v6.3.0](https://github.com/open-ani/animeko/releases/tag/v6.3.0) Linux x86_64 AppImage | Substantial alternative ecosystem omitted from the initial shortlist. Custom motion and suitability need further inspection. |

Stars are approximate GitHub API observations on the research date. They measure
attention, not Linux user count, satisfaction or rendering performance. Linux
release artifacts establish distribution, not that these apps were run here.
Current-branch source and release availability were checked separately unless a
release tag is explicitly included in the code link.

## Concrete motion evidence

- Seanime's [continue-watching header](https://github.com/5rahim/seanime/blob/main/seanime-web/src/app/%28main%29/_features/anime-library/_containers/continue-watching-header.tsx)
  uses spring entrance parameters damping 20 / stiffness 100, plus cover scale
  and skew. Its [tabs](https://github.com/5rahim/seanime/blob/main/seanime-web/src/components/ui/tabs/tabs.tsx)
  use spring transitions with stiffness 500 / damping 38.
- Tatakai's [DynamicIsland](https://github.com/Snozxyx/Tatakai/blob/main/src/components/layout/DynamicIsland.tsx)
  uses stiffness 420 / damping 34. [FeedTabs](https://github.com/Snozxyx/Tatakai/blob/main/src/components/community/feed/FeedTabs.tsx)
  uses shared layout animation with spring bounce 0.2. These are active feature
  components, stronger evidence than a dependency listed in a manifest.
- Shiru's [Miniplayer](https://github.com/RockinChaos/Shiru/blob/master/common/components/Miniplayer.svelte)
  uses transform/position transitions and overshooting cubic Bezier easing.
- Kazumi's [released bottom sheet](https://github.com/Predidit/Kazumi/blob/2.3.9/lib/bean/dialog/adaptive_bottom_sheet.dart)
  uses SpringSimulation, damping ratio 0.8, stiffness 380 and reduced-animation
  handling. Its [episode panel](https://github.com/Predidit/Kazumi/blob/main/lib/pages/video/episode_selection_panel.dart)
  retargets springs using current position and velocity; its
  [artwork card](https://github.com/Predidit/Kazumi/blob/main/lib/bean/card/bangumi_card.dart)
  uses Hero transitions.
- PixEz's [manifest](https://github.com/Notsfsssf/pixez-flutter/blob/master/pubspec.yaml)
  lists waterfall_flow, cached_network_image and animations. Inspect actual
  layout/transition call sites before adopting a package or its architecture.

## Community discovery

Searched r/animepiracy, r/animeapp and related indexed Reddit discussions, plus
GitHub names/descriptions/topics including anime, desktop, Pixiv, animations and
spring. Used Monid subreddit searches and Twitter searches as well as web search.

- [Seanime developer introduction](https://www.reddit.com/r/animepiracy/comments/1dby96p/)
  provides historical architecture context and positive reactions; do not use its
  2024 desktop-app status as current evidence.
- [Akuse redesign](https://www.reddit.com/r/animepiracy/comments/1dbk6bw/)
  announces the React rewrite. Other discussions contain both praise and
  objections; the community does not have a unanimous favorite.
- [Desktop-app comparison](https://www.reddit.com/r/animepiracy/comments/1x2uv67/hayase_seaanime_and_other_anime_apps_what/)
  mentions Seanime, Shiru and Hayase, with complaints about back navigation,
  right-click behavior and desktop versus TV compromises. These are individual
  reports, not verified defects or maintainer character assessments.
- [AnymeX/Dantotsu alternatives](https://www.reddit.com/r/animeapp/comments/1i99x6m/)
  and [UI comparisons](https://www.reddit.com/r/animeapp/comments/1s1ok5p/trying_out_these_apps_before_deciding/)
  broaden discovery; users distinguish visual appeal from responsiveness and
  source reliability.
- [Tatakai introduction](https://www.reddit.com/r/StreamingAnime/comments/1x6ef1n/tatakai/)
  and [desktop suggestions](https://www.reddit.com/r/animeapp/comments/1x2xw8f/suggest_desktop_streaming_app/)
  connect the user's example to current community discussion.
- Twitter search found [a Seanime showcase](https://x.com/Techjunkie_Aman/status/2099532714852675808)
  with roughly 598 likes at retrieval. This is discovery/promotion evidence only;
  its platform claims were checked against upstream rather than repeated.
  Other Twitter hits were largely unrelated uses of the words Seanime/Tatakai.

Four small Monid calls completed, total USD 0.0019. Raw responses remain in
/tmp/dekki-reddit-ui.json, /tmp/dekki-reddit-animeapp.json,
/tmp/dekki-twitter-ui.json and /tmp/dekki-twitter-seanime.json; these temporary
files are not repository artifacts.

## Other leads and exclusions

- Dantotsu/Saikou: distinctive Android reference family. Android-only UI does not
  establish Linux suitability. [Dartotsu](https://github.com/aayush2622/Dartotsu)
  is a Flutter rewrite with Linux release assets, but its custom Unabandon Public
  License needs review before calling it a FOSS technical precedent.
- [Moopa](https://github.com/Ani-Moopa/Moopa): GPL-3.0 React/Next.js/Framer Motion
  website; visual reference, not verified Linux desktop delivery.
- Miru names refer to several projects. miru-project/miru-app explicitly reports
  Linux unsupported; the older tristanphan app is out of order. ThaUnknown/miru
  returned HTTP 451 during research. Hayase current upstream could not be
  independently verified. Shiru is an inspectable alternative in that lineage.
- [Pansy](https://github.com/niuhuan/pansy): Flutter/Rust Pixiv client with Linux
  AppImage, but no detected standard license; investigate before FOSS attribution.
- AniCh has significant attention and Linux packages, but no detected standard
  license; repository visibility is insufficient to establish FOSS status.
- Reddit also surfaced AniStation, Th3-Anime, Anikura, Animo and numerous other
  apps/sites. Not promoted to technical precedents without verified source,
  licensing and relevant desktop delivery. Anikura and several others emphasize
  premium/streaming-site styling rather than the requested playful identity.

## Implications, not a stack decision

React + Motion inside Electron now has the strongest direct alignment with the
user's two preferred examples. Flutter has strong anime ecosystem examples and
a closer Pixiv/image-browsing precedent. Compose also has a substantial shipped
anime app. These deserve comparison without preserving Qt by default.

A generic Material look is not a requirement of Flutter or Compose; however,
choosing their default widgets would not meet the user's desired identity.
Similarly, selecting React does not itself supply personality.

Do not copy Seanime's server topology merely to obtain its UI. Dekki remains
local-first with no hosted server. Decide the renderer/UI separately from the
crawler, database and networking language. A local helper process is a separate
architectural question, not evidence for requiring a remote service.

No source here proves Intel UHD frame budgets, a large live-reordering masonry
grid, or comparative memory use. A runtime recommendation needs a visual review
of selected references and the agreed representative Dekki workload.


## GPUI apps added to the inventory

The [fresh GPUI and gpui-motion audit](gpui-motion-app-audit-2026.md) records
source revisions, release artifacts and limitations. GPUI applications are not
assumed to use gpui-motion.

| App | Evidence role | Verified status |
|---|---|---|
| [Zed](https://github.com/zed-industries/zed) | Production foundation | Linux editor; workload differs from artwork browsing |
| [Sonora](https://github.com/sonorahq/sonora) | Custom media UI, artwork-derived themes, physical motion | Linux releases; app-owned spring presets, reduced motion, performance policies; GPUI fork |
| [Hummingbird](https://github.com/hummingbird-player/hummingbird) | Local music library and artwork | Linux AppImages; GPUI animation call sites; unofficial shim |
| [Lumia](https://github.com/iFence/Lumia) | Image viewing and bounded image caches | Linux archive; GPUI Kit; small adoption so far |
| [Pawse](https://github.com/popovpsk/pawse) | Customizable music interface | Linux AppImage/deb; GPUI snapshots/component |
| [rox](https://github.com/zealsprince/rox) | Large local music libraries | Linux Flatpak/AppImage/deb; vendored GPUI patches |
| [Zedis](https://github.com/vicanso/zedis) | Data-heavy desktop integration | Linux releases; GPUI Kit; weak aesthetic match |
| [vleer](https://github.com/vleerapp/vleer) | GPUI CE music-app lead | Linux nightly AppImages advertised via its own service; see expanded Rust audit |

## Other toolkit references retained for comparison

These are implementation precedents, not selected aesthetic references or new
hands-on reviews. They keep the inventory from silently excluding alternatives.

| App | Stack | Evidence role |
|---|---|---|
| [PhotoQt](https://github.com/luspi/photoqt) | Qt/QML | Linux image viewer; image formats, thumbnail cache and desktop input |
| [Koko](https://invent.kde.org/graphics/koko) | Qt Quick/Kirigami | KDE image-gallery reference; further source audit needed |
| [Loupe](https://apps.gnome.org/Loupe/) | GTK4/libadwaita, Rust | GNOME image-viewing reference; async image handling and gestures |
| [Spacedrive](https://github.com/spacedriveapp/spacedrive) | Tauri/web UI, Rust | Local file/thumbnail workload; current delivery/maturity needs dedicated recheck |

This gives 21 named application references in the primary inventory tables,
plus the secondary leads above. This is a purposive sample, not a market survey;
raw app counts must not be treated as framework market share.

## Patterns across the inventory

| Observation | Evidence | Meaning for Dekki |
|---|---|---|
| The two user-selected interfaces share an animation ecosystem | Seanime and Tatakai use React + Motion/Framer Motion + Electron | Strong reference alignment for this candidate; does not settle the backend language |
| Flutter spans anime apps and direct Pixiv browsing | Kazumi, AnymeX, Unyo, PixEz | Strong transferable subject/workload examples; default Material styling need not be copied |
| GPUI now has multiple media apps | Sonora, Hummingbird, Lumia, Pawse, rox | It is no longer adequately represented by Zed alone |
| GPUI apps consume different distributions | Forks, shim, snapshots, Kit, vendored patches | Pick and test one compatible dependency family rather than treating every example as interchangeable |
| Motion is frequently an app-owned system | Sonora presets/policies; Kazumi spring interactions; Seanime/Tatakai feature choreography | The toolkit supplies mechanisms; identity depends on consistent, intentional use |
| Images require explicit resource engineering across stacks | PixEz cache/layout dependencies; Sonora decode queues/palettes; Lumia bounded tile caches | Decoding, texture sizes, caching and virtualization must be compared alongside animation primitives |
| Springs and shared zoom are distinct capabilities | gpui-motion preserves spring velocity but shared layout is position/crossfade without size projection | Test the complete card-to-detail transition, not just a bouncing rectangle |
| Linux support is app- and dependency-specific | Shipped assets versus unsupported Miru; experimental Kazumi; unvalidated gpui-motion adapters | Framework platform claims cannot substitute for the actual app path |

**Current research direction, not a selection:** compare React/Motion,
Flutter and GPUI as serious candidates. Keep Compose, Qt Quick, GTK and Tauri
visible in the inventory until their relevant advantages and gaps are evaluated.
No performance ranking or winner follows from the current evidence.
