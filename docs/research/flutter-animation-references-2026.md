# Flutter motion references beyond anime — 2026-10-20

This is a source audit and discovery list, not a hands-on aesthetic review or a
performance ranking. It expands the [shared inventory](anime-app-references-2026.md).
“Animation present” is a lower bar than “a good visual reference for Dekki.”
The strongest candidates for a later visual review are **Finamp, Spotube, PixEz,
Kazumi and AnymeX**. Gallery applications additionally contribute implementation
patterns even where their styling is quieter than Dekki's intended personality.

Evidence levels: **A** = inspected active feature code; **B** = upstream
feature/platform documentation; **C** = discovery lead. A does not imply that the
current branch code shipped in a particular release. All source paths below were
inspected in shallow upstream checkouts on the research date. GitHub repository
renames/redirects make old links unreliable as stack evidence.

## New FOSS application references

| App | Concrete motion evidence | Platform and license | Role / limitation |
|---|---|---|---|
| [Finamp](https://github.com/finamp-app/finamp) | **A:** [now-playing bar](https://github.com/finamp-app/finamp/blob/redesign/lib/components/now_playing_bar.dart) and [player screen](https://github.com/finamp-app/finamp/blob/redesign/lib/screens/player_screen.dart) share artwork via `Hero(tag: "player")`; player has coordinated slide transitions. | MPL-2.0; [README](https://github.com/finamp-app/finamp#readme) documents Linux downloads, desktop shortcuts and Linux dynamic theme changes over DBus; [releases](https://github.com/finamp-app/finamp/releases) discuss Linux ARM support. | Best new desktop precedent for small artwork becoming an immersive player and colour following content. Assess styling visually; source alone does not establish playful feel. |
| [Spotube](https://github.com/team-spotube/spotube) | **A:** [playbutton card](https://github.com/team-spotube/spotube/blob/master/lib/components/playbutton_view/playbutton_card.dart) uses `AnimatedScale` and `AnimatedOpacity`; [expandable search](https://github.com/team-spotube/spotube/blob/master/lib/components/expandable_search/expandable_search.dart) coordinates opacity/size; [heart button](https://github.com/team-spotube/spotube/blob/master/lib/components/heart_button/heart_button.dart) uses `AnimatedSwitcher`. | BSD-4-Clause root license; Linux distribution documented in [README](https://github.com/team-spotube/spotube#readme), including tarball and Flatpak. | Artwork cards and everyday micro-interactions, with real desktop delivery. Approximately 50k stars at initial API observation measures attention, not animation quality. |
| [Immich mobile](https://github.com/immich-app/immich) | **A:** [photo-view core](https://github.com/immich-app/immich/blob/main/mobile/lib/widgets/photo_view/src/core/photo_view_core.dart) animates scale, position and rotation, stops controllers on interaction, uses fling and Hero; [memory page](https://github.com/immich-app/immich/blob/main/mobile/lib/presentation/pages/memory.page.dart) provides another feature-specific motion lead. | AGPL-3.0; Flutter mobile UI. Linux server/web delivery does **not** establish a Linux Flutter desktop app. | Very close artwork interaction workload: interruption, zoom, gestures and memories. Visual/implementation reference, not desktop proof. |
| [Ente Photos](https://github.com/ente-io/ente) | **A:** [hero-image implementation](https://github.com/ente-io/ente/blob/main/mobile/apps/photos/lib/ui/viewer/file/hero_image.dart) defines image flight and a rectangle tween; [gallery zoom](https://github.com/ente-io/ente/blob/main/mobile/apps/photos/lib/ui/viewer/gallery/gallery_zoom_image.dart) consumes an animation for image geometry. | AGPL-3.0; these are Flutter **mobile** paths. Ente's Linux desktop offering must not be counted as the same Flutter interface. | Especially useful to inspect continuity between thumbnails and full images; quieter styling is not a prescription for Dekki. |
| [Linwood Butterfly](https://github.com/LinwoodDev/Butterfly) | **A:** [option button](https://github.com/LinwoodDev/Butterfly/blob/develop/app/lib/widgets/option_button.dart) combines an animation controller, curved animation and size transition; [home header](https://github.com/LinwoodDev/Butterfly/blob/develop/app/lib/views/home/header.dart) and canvas contain animation code. | AGPL-3.0; Linux downloads and cross-platform canvas app at [official site](https://butterfly.linwood.dev/). | Desktop canvas/input precedent. Secondary motion reference; not established here as highly animated or spring-rich. |
| [Saber](https://github.com/saber-notes/saber) | **A:** [left navbar](https://github.com/saber-notes/saber/blob/main/lib/components/navbar/left_navbar.dart) coordinates expansion with size and rotation transitions; canvas HUD and interactive canvas also use animation controllers. | GPL-3.0; [README](https://github.com/saber-notes/saber#readme) links Linux AppImage and Snap. | Useful for floating canvas controls and chrome motion. Secondary aesthetic fit. |
| [LocalSend](https://github.com/localsend/localsend) | **A:** [send tab](https://github.com/localsend/localsend/blob/main/app/lib/pages/tabs/send_tab.dart) uses Hero; [rotating widget](https://github.com/localsend/localsend/blob/main/app/lib/widget/rotating_widget.dart) implements controller-driven rotation. | Apache-2.0; [README](https://github.com/localsend/localsend#readme) lists Linux distribution formats. | Strong desktop integration precedent; restrained utility app, not automatically a personality reference. Approximately 95k stars at initial API observation is an adoption proxy only. |
| [AppFlowy](https://github.com/AppFlowy-IO/AppFlowy) | **A:** [popup menu](https://github.com/AppFlowy-IO/AppFlowy/blob/main/frontend/appflowy_flutter/lib/shared/popup_menu/appflowy_popup_menu.dart) contains coordinated fade/width/height timing; [animated chat list](https://github.com/AppFlowy-IO/AppFlowy/blob/main/frontend/appflowy_flutter/lib/plugins/ai_chat/presentation/animated_chat_list.dart) is a feature-motion lead. | AGPL-3.0; Flutter desktop + Rust core; [official repository](https://github.com/AppFlowy-IO/AppFlowy) contains Linux desktop distribution/build paths. | Demonstrates separation of Flutter UI from a native core. Office-product styling is a weak match for Dekki; retained as architecture precedent. |
| [Adiman](https://github.com/ChaosTheChaotic/Adiman) | **A:** [miniplayer](https://github.com/ChaosTheChaotic/Adiman/blob/master/lib/widgets/miniplayer.dart), [music player](https://github.com/ChaosTheChaotic/Adiman/blob/master/lib/screens/music_player_screen.dart) and icon buttons contain animated widgets/controllers. **B:** README explicitly advertises smooth animation and customization. | GPL-3.0; Flutter + Rust, Linux-only AppImages documented upstream. | Small emerging reference (about 13 stars in indexed result), inspired by Namida. Maintainer explicitly acknowledges inefficient code; no maturity/performance claim follows. |

## Two additional personality-focused references

These are stronger additions for the requested playful identity than the quieter
productivity references above. Their custom interactions were inspected at
Cashew revision `9cfbe50c16d95429891d44faf5f2c77a3abdb93b` and Flow revision
`a3b5ba7232ca0f49a8ff1c7b311057728aff2819`.

| App | Concrete feature choreography | Delivery / license | Why inspect it |
|---|---|---|---|
| **[Cashew](https://github.com/jameskokoska/Cashew)** | **A:** [transaction-entry page](https://github.com/jameskokoska/Cashew/blob/main/budget/lib/pages/addTransactionPage.dart) repeatedly uses coordinated expanding and size-switching sections; [pie-chart homepage](https://github.com/jameskokoska/Cashew/blob/main/budget/lib/pages/homePage/homePagePieChart.dart) animates navigation and category sizing; [animated numbers](https://github.com/jameskokoska/Cashew/blob/main/budget/lib/widgets/countNumber.dart) use eased numerical transitions and a battery-saver fallback. [Settings](https://github.com/jameskokoska/Cashew/blob/main/budget/lib/pages/settingsPage.dart) offer different app-animation levels. | GPL-3.0 root license; Android/iOS/web PWA documented in [README](https://github.com/jameskokoska/Cashew#readme). No verified Linux-native release in this audit. | Stronger everyday-motion reference: numbers, charts, selection, forms and expansion form a recurring vocabulary. Its explicit animation/performance settings are particularly relevant to Dekki. Do not transplant budgeting-app layout or assume desktop performance. |
| **[Flow](https://github.com/flow-mn/flow)** | **A:** [theme petal selector](https://github.com/flow-mn/flow/blob/develop/lib/widgets/theme_petal_selector.dart) draws a custom flower-shaped theme picker with controller-driven geometry, then a separate opacity phase; it is called by real theme-preferences and colour-scheme sheets. [New-transaction button](https://github.com/flow-mn/flow/blob/develop/lib/widgets/home/navbar/new_transaction_button.dart) combines animated rotation and contextual radial-menu actions. | GPL-3.0 root license; mobile beta downloads. [README](https://github.com/flow-mn/flow#readme) says Linux/macOS can be built and run, with desktop availability qualified in its footnote; no claim of verified shipped Linux package here. | Memorable bespoke colour-selection interaction rather than merely a default settings list. Useful proof that Flutter customization can supply a visual signature. The button calls its variable “bounce,” but inspected code uses eased rotation: do not call it a physical spring. |

[Habo](https://github.com/xpavle00/Habo) was also inspected (GPL-3.0,
Android/iOS), but this pass found mainly simpler progress animation rather than
stronger coordinated personality examples. It is not added merely to pad the
list. Fossify is primarily Android-native and is not a Flutter family to count.

## Existing anime/artwork references retained

See the [earlier audit](anime-app-references-2026.md) for verified licenses and
release artifacts: **Kazumi** has actual retargeted physical springs and reduced
animation handling; **PixEz** supplies the closest Pixiv/masonry workload;
**AnymeX** supplies elastic/bounce feature leads; **Unyo** supplies a bespoke anime
UI plus maintenance/performance counterevidence. These four plus the eleven above
give **15 Flutter references**, with the explicit distinction between primary
motion references and quieter implementation precedents. Do not inflate the
animation-focused shortlist by treating every row as equally expressive.

## Attractive leads excluded or reclassified after checking

- **[Namida](https://github.com/namidaco/namida)** has unusually relevant custom
  miniplayer motion, animated effects and now Linux installation documentation.
  Its [effects documentation](https://docs.namida.app/features/effects/) makes it
  an excellent *visual* lead. However, the current [LICENSE](https://github.com/namidaco/namida/blob/main/LICENSE)
  is an EULA with redistribution/derivative restrictions; its README explicitly
  disallows redistribution under another name without permission. **Do not count
  it as FOSS.** Publicly readable source and an attractive interface are not a
  free-software license. Its old MSOB7Y location was also stale.
- **[Harmony Music](https://github.com/anandnet/Harmony-Music)** has real animated
  play/pause, artwork Hero and sliding-player code, and Linux distribution.
  README says GPL-3.0 *with extra conditions*, including bans on closed app
  repositories and paid builds. This needs licensing clarification before it is
  counted as a clean FOSS precedent. It remains a visual/source lead.
- **[Keyviz](https://github.com/mulaRahul/keyviz)** is frequently discovered as a
  Flutter app, but current main is **Tauri + TypeScript/web**. It belongs in the
  web/Tauri category for the current-stack comparison, not this Flutter count.
- **[WeatherMaster](https://github.com/PranshulGG/WeatherMaster)** still appears in
  Flutter discovery results, but current main uses **Kotlin/Compose**. Reclassify
  rather than repeat stale stack claims.
- **Rive editor** is built with Flutter, but its editor is not an established
  FOSS application reference. The [open runtimes](https://github.com/rive-app/rive-flutter)
  are animation tooling, not evidence of a freely licensed editor. A Rive demo
  also does not establish a production Linux artwork browser.

## Patterns and implications for Dekki

1. **Media and photo apps are stronger matches than generic showcases.** Finamp's
   artwork continuity, Ente/Immich's image flights and PixEz's masonry are concrete
   pieces of Dekki's workload, while a decorative onboarding demo proves less.
2. **A distinct visual identity is app-owned.** Flutter's core animation
   controllers, implicit transitions and Hero are used directly; expressive
   interfaces do not require adopting the Material widget appearance. Conversely,
   using Flutter alone will not produce the personality requested.
3. **Gallery transitions involve image identity and gesture interruption.**
   Keeping the correct image during flight, coordinating source and destination,
   and cancelling/retargeting gesture motion matter beyond a spring equation.
4. **A Rust core can coexist with Flutter UI.** AppFlowy and Adiman demonstrate
   that UI selection need not force the crawler/database language. These are
   architectural examples, not evidence a bridge is free of complexity.
5. **Mobile performance is not Linux desktop evidence.** Immich and Ente's mobile
   galleries are valuable references, but their server/web/Electron products must
   not be used to manufacture desktop Flutter validation.
6. **Current-stack and licensing checks change the list.** Keyviz, WeatherMaster,
   Namida and Harmony show why stars, old posts and visible source need checking
   before a repository is called a current FOSS toolkit precedent.

## Linux frame-pacing issue worth testing explicitly

[Flutter issue #191245](https://github.com/flutter/flutter/issues/191245) was open
and labelled P2/team-linux/triaged-linux at this audit. The reporter's October 14
review describes remaining Linux presentation scheduling gaps, including a
fixed-60 Hz fallback and missing Linux embedder vsync callback on the source
revision checked. It also distinguishes produced frames from frames physically
presented. This is a **reported upstream issue, not our independent benchmark**
and does not prove all Flutter Linux apps stutter. It does mean a pile of smooth
Android videos cannot settle Dekki's Linux choice. Test real frame presentation,
scrolling plus concurrent springs, 60 Hz and higher refresh where relevant,
Wayland/X11, resizing and the Intel UHD hardware floor using the exact engine and
embedder proposed. Reduced motion is an accessibility choice, not proof that the
normal animation mode meets its goals.
