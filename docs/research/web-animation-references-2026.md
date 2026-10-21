> **Historical research.** This earlier report is preserved for context. All local comparison results are withdrawn as decision evidence (2026-10-21). Use the new firsthand-animation synthesis and reports for the current externally sourced assessment. No further local benchmark campaign is planned.

# Web, React and Svelte application motion references — 2026-10-20

This expands beyond anime into music, file browsing, creative tools, photography,
finance and productivity. These are **ten additional FOSS applications with actual
animation call sites**, not ten claims of equally playful visual quality. Stronger
motion references are separated from useful workload references and ordinary
microinteraction examples. No app was benchmarked or run in this pass. No stack
winner follows from this inventory.

Method: inspect current upstream default-branch source archives, root licenses,
README/platform statements, application components (not just marketing pages or
package dependencies). GitHub and upstream files are primary evidence. Branch
links below move; observations describe the source retrieved on the date above.
Historical stack descriptions can be wrong: Nuclear currently uses Tauri, not
its old Electron implementation. A Linux support claim is not a hardware-floor
measurement or confirmation that these exact current-branch animations exist in
an older installed release.

## Priority references

| App / category | Verified stack and license | Concrete application motion evidence | Platform evidence / relevance |
|---|---|---|---|
| [Nuclear](https://github.com/nukeop/nuclear), music | Current React + Motion + Tauri/Rust; [AGPL-3.0](https://github.com/nukeop/nuclear/blob/master/LICENSE) | [RouteTransition](https://github.com/nukeop/nuclear/blob/master/packages/ui/src/components/RouteTransition.tsx) uses spring transitions and AnimatePresence popLayout. [ImageReveal](https://github.com/nukeop/nuclear/blob/master/packages/ui/src/components/ImageReveal/ImageReveal.tsx) animates artwork and loading-overlay removal and checks useReducedMotion. [PlayerWorkspaceSidebar](https://github.com/nukeop/nuclear/blob/master/packages/ui/src/components/PlayerWorkspace/PlayerWorkspaceSidebar.tsx) uses spring motion. | README explicitly lists Linux AppImage/deb/rpm/Flatpak and current Tauri architecture. Strongest outside-anime React reference here: artwork, player workspace, navigation, themes, image loading and reduced motion. |
| [Spacedrive](https://github.com/spacedriveapp/spacedrive), file/media browsing | React + Framer Motion, Tauri/Rust desktop source; [Apache-2.0](https://github.com/spacedriveapp/spacedrive/blob/main/LICENSE) | [Inspector Tabs](https://github.com/spacedriveapp/spacedrive/blob/main/packages/interface/src/components/Inspector/primitives/Tabs.tsx) uses shared layoutId activeTab and tooltip entrances; [QuickPreviewOverlay](https://github.com/spacedriveapp/spacedrive/blob/main/packages/interface/src/components/QuickPreview/QuickPreviewOverlay.tsx) uses AnimatePresence and fading; motion also occurs in job cards and path controls. | [Tauri manifest](https://github.com/spacedriveapp/spacedrive/blob/main/apps/tauri/package.json) verifies desktop architecture. Current README emphasizes a rewritten storage core and CLI; do not confuse Linux CLI assets with proof that this current GUI ships on Linux. Valuable file-preview and async-job precedent, with delivery caveat. |
| [Onlook](https://github.com/onlook-dev/onlook), visual web-design editor | React/Next.js + Motion; [Apache-2.0](https://github.com/onlook-dev/onlook/blob/main/LICENSE.md) | Actual editor [BottomBar](https://github.com/onlook-dev/onlook/blob/main/apps/web/client/src/app/project/%5Bid%5D/_components/bottom-bar/index.tsx) uses AnimatePresence and spring transition (stiffness 200/damping 25). [Project carousel](https://github.com/onlook-dev/onlook/blob/main/apps/web/client/src/app/projects/_components/carousel/index.tsx) has multiple presence-controlled navigation elements. Animated context pills and tree nodes are further application sites. | Current README describes browser DOM editing; this pass establishes the web editor, not current Linux desktop distribution. Floating editor chrome and object transitions are useful to Dekki; ignore unrelated marketing-hero animations as evidence. |
| [Actual Budget](https://github.com/actualbudget/actual), local-first finance | React + react-spring + use-gesture; [MIT](https://github.com/actualbudget/actual/blob/master/LICENSE.txt) | [MobileNavTabs](https://github.com/actualbudget/actual/blob/master/packages/desktop-client/src/components/mobile/MobileNavTabs.tsx) explicitly selects config.wobbly after a drag threshold, retargets springs and carries gesture velocity. [ActionableGridListItem](https://github.com/actualbudget/actual/blob/master/packages/desktop-client/src/components/mobile/ActionableGridListItem.tsx) is another gesture/spring site. | README documents web and local-only Windows/macOS/Linux apps. Strong evidence of gesture-driven spring mechanics outside anime, but these particular interactions are responsive/mobile layouts, not proof of desktop masonry behavior. |
| [Notesnook](https://github.com/streetwriters/notesnook), encrypted notes | React Native + Reanimated/gesture-handler on mobile; separate web/desktop React app; [GPL-3.0](https://github.com/streetwriters/notesnook/blob/master/LICENSE) | Mobile [FluidPanels](https://github.com/streetwriters/notesnook/blob/master/apps/mobile/app/components/fluid-panels/index.tsx) contains actual withSpring calls, animation cancellation/retargeting paths and gesture-velocity-driven movement between editor/list/drawer. | **Mobile implementation reference.** A cross-platform product having a Linux desktop app does not mean its React Native motion runs on Linux. Useful physical interaction design, not Linux renderer evidence. |

## Additional references: image workloads and smaller motion systems

| App / category | Verified stack and license | Concrete evidence | Scope and limitation |
|---|---|---|---|
| [Immich](https://github.com/immich-app/immich), photo library | Svelte web app; separate Flutter mobile app; [AGPL-3.0](https://github.com/immich-app/immich/blob/main/LICENSE) | Web [AssetViewer](https://github.com/immich-app/immich/blob/main/web/src/lib/components/asset-viewer/AssetViewer.svelte) uses 150 ms fly transitions for viewer overlays; [DetailPanel](https://github.com/immich-app/immich/blob/main/web/src/lib/components/asset-viewer/DetailPanel.svelte) uses slide; slideshow and video viewers use fly/fade. | Web/self-hosted, not native Linux desktop. Very relevant large-image browsing workload; the verified motion is restrained rather than a full playful spring system. Do not attribute Flutter mobile behavior to Svelte web. |
| [Ente Photos / Memories](https://github.com/ente-io/ente), photo stories | React web, Electron desktop, separate Flutter mobile; [AGPL-3.0](https://github.com/ente-io/ente/blob/main/LICENSE) | [MemoryViewer](https://github.com/ente-io/ente/blob/main/web/apps/memories/src/components/MemoryViewer.tsx) implements keyframe media-switch animation and 380 ms switch duration; photo storytelling and layered viewer controls provide image-centric motion patterns. | Root README lists Linux/macOS/Windows clients. **This inspected component is the web Memories experience**, not proof of identical Electron Photos behavior. It imports Material UI; useful media choreography evidence, not a recommendation to adopt Material styling. |
| [Cap](https://github.com/CapSoftware/Cap), screen recording/sharing | React/Next.js + Motion in web dashboard; **SolidStart + Tauri** desktop; [AGPL-3.0 with MIT capture-crate exceptions](https://github.com/CapSoftware/Cap/blob/main/LICENSE) | Dashboard [Navbar Items](https://github.com/CapSoftware/Cap/blob/main/apps/web/app/%28org%29/dashboard/_components/Navbar/Items.tsx) animates width and shared layoutId navlinks; dashboard includes animated icon components and selected-recording controls. | Current README says desktop macOS/Windows. This is a **web motion reference**, not React desktop or Linux precedent. Particularly useful example of why monorepo frameworks must be mapped to the correct application. |
| [Yaak](https://github.com/mountain-loop/yaak), desktop API client | React + Motion + Tauri/Rust; [MIT](https://github.com/mountain-loop/yaak/blob/main/LICENSE) | [Toast](https://github.com/mountain-loop/yaak/blob/main/apps/yaak-client/components/core/Toast.tsx) actually animates entrance/exit position and opacity using motion/react-m. Dialog, dropdown and workspace components also import Motion. | README explicitly documents Linux/macOS/Windows downloads. Good native-integration precedent; a toast is weak evidence for an animation-rich personality, so rank below Nuclear/Onlook for visual study. |
| [Khoj](https://github.com/khoj-ai/khoj), personal AI/research interface | React/Next.js + Framer Motion web frontend; Python backend; [AGPL-3.0](https://github.com/khoj-ai/khoj/blob/master/LICENSE) | [ChatHistory](https://github.com/khoj-ai/khoj/blob/master/src/interface/web/app/components/chatHistory/chatHistory.tsx) uses initial/animate/exit variants and 300 ms transitions on collapsible thought content; ChatSidebar is another motion site. | Web/self-hosted UI evidence. Lower-priority visual reference: proves real application state transitions, not comparable image-grid rendering or extensive spring choreography. |

## Patterns relevant to Dekki

1. **React motion is not tied to Electron.** Nuclear and Yaak use Tauri; Seanime
   and Tatakai use Electron. Compare DOM animation strategy and desktop host as
   separate decisions. Tauri on Linux and Electron do not imply identical web
   rendering engines or identical frame timing.
2. **Look for art handling as well as movement.** Nuclear's ImageReveal addresses
   image readiness, skeleton removal and reduced motion in a reusable component.
   Immich and Ente add relevant image workloads even though their verified motion
   is less playful. An impressive sidebar does not establish a performant gallery.
3. **Physics should follow interaction.** Actual preserves gesture velocity and
   chooses wobbly motion for a specific threshold; Notesnook retargets panels using
   drag state. This is stronger guidance than adding bounce to every transition.
4. **Shared-element APIs recur, but object identity is the important part.**
   Spacedrive tabs and Cap navigation use layoutId. Dekki would need stable work IDs
   and an explicit contract between virtualized card and detail view; these simple
   highlights do not prove the harder card-to-full-art transition is solved.
5. **App-level reuse matters.** Nuclear has named ImageReveal/RouteTransition
   components; Notesnook has FluidPanels. A consistent reusable system is a better
   pattern than independent ad hoc durations in each view.
6. **Reduced motion is visible in real application code.** Nuclear's checked
   ImageReveal is a useful reference. This does not establish full reduced-motion
   coverage throughout Nuclear, nor does reduced motion alone solve GPU pressure
   from blur, large images or too many live delegates.
7. **Delivery and renderer evidence need precise attribution.** Cap's React Motion
   dashboard is not its Solid desktop UI. Notesnook's Reanimated panels are mobile.
   Immich web is Svelte while mobile is Flutter. Avoid counting one attractive
   product three times as proof of every toolkit it contains.

## Counterexamples and exclusions

- [GitButler](https://github.com/gitbutlerapp/gitbutler) has real Svelte transition
  code and a Tauri desktop architecture, but its current [FSL-1.1-MIT license](https://github.com/gitbutlerapp/gitbutler/blob/master/LICENSE)
  has use restrictions before future conversion. Do not add current GitButler to
  the FOSS evidence count. Its older open-source releases are a distinct question.
- [AFFiNE](https://github.com/toeverything/AFFiNE) has a substantial custom
  Electron/React canvas app, but this pass did not establish a broad actual
  Framer/Motion application system. [Licensing](https://github.com/toeverything/AFFiNE/blob/canary/LICENSE)
  also differs by directory. Keep as a lower-confidence creative-workload lead,
  rather than inflating the verified animation list.
- [Moosync](https://github.com/Moosync/Moosync) is a FOSS music-app lead with Linux
  support and custom theming; this pass did not verify the requested animation
  mechanism. Do not promote its appearance into a motion-performance claim.
- Standard Notes, Logseq and Heyform were inspected as discovery leads; no strong
  matched application-motion evidence was established in this pass. Omit them
  from the ten verified entries instead of padding the list.

## Remaining evidence gaps

No Intel UHD frame-time, memory, decoder-upload or huge-grid measurements. No
hands-on ranking of visual quality. No evidence that arbitrary 5,000-card spring
reorders remain within frame budget. No evidence that a library's presence means
all its transitions interrupt cleanly. Next visual review should start with
Nuclear, Onlook and the user-selected Seanime/Tatakai, then image-heavy Immich and
Ente for loading/preview choreography. A Dekki comparison prototype must include
virtualized masonry, streamed rank changes, Deal/lateral pass, progressive art
and a fast open-close-open interruption sequence.
