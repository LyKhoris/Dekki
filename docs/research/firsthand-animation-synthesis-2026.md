# Animation stack choice from external firsthand evidence

> **Current direction, 2026-10-21:** Desktop delivery is confirmed for a nontechnical audience; a standalone browser UI/PWA is outside the current target. Electron/React/TypeScript/Motion remains the recommended new UI. The owner selected a full UI/backend rebuild with fresh storage, targeting Linux, Windows and macOS in the first release; the old Qt/QML implementation has been retired and removed after rescuing useful ideas into active docs. Standalone browser/PWA delivery was not adopted. See `DESIGN.md` → Stack for the decision record.

Researched 2026-10-21. This synthesis covers five desktop hosts; redundant
alternative-stack reports were removed during rebuild cleanup. The owner
requested an end to local stack testing and withdrew all local results as
unreliable decision evidence. None of those results, memory figures or callback
timings are used here. No tests or new prototypes were run for this research.

## Recommendation for the intended app

**For a fresh UI implementation prioritizing expressive motion and fast visual
iteration, my recommendation is Electron + React + Motion. Qt Quick remains a
strong native alternative, and Flutter is also credible.** This is a judgment
about tooling and the closest shipped-app evidence, not a claim that Electron
has the fastest renderer or the lowest memory cost.

The decisive evidence is closer to the desired product than generic framework
popularity: Kando's creator explains why web styling and development speed won
for an animated Linux app; Seanime and Tatakai demonstrate adoption in the media
interfaces the owner likes; and Motion's layout/shared-element/exit APIs match
our transitions. These observations support an authoring/iteration advantage.
They do not measure how many days each stack would take for Dekki.
[Kando creator discussion](https://github.com/orgs/kando-menu/discussions/58),
[Seanime changelog](https://github.com/5rahim/seanime/blob/main/CHANGELOG.md),
[Tatakai manifest](https://github.com/Snozxyx/Tatakai/blob/main/package.json),
[Motion layout API](https://motion.dev/docs/react-layout-animations).

A full rebuild has been authorized; this report records the external rationale,
not implementation status.
Existing code preservation is not the reason for the visual-tooling assessment
above. If the owner prioritizes a native Qt scene graph and QML workflow,
Quickshell/Caelestia and developer accounts provide ample evidence that the visual
ambition is possible there too. There is no evidence that a native framework
must look restrained or stock. [Caelestia source](https://github.com/caelestia-dots/shell),
[Daino Notes developer account](https://rubymamistvalove.com/block-editor).

## Evidence by stack

| Stack | Ease of implementing this vision | Actual people and apps | Low-powered-PC evidence and limits |
|---|---|---|---|
| **Electron + React/Motion** | Best-supported authoring fit for springy shared-artwork transitions, animated reordering and rapid CSS styling. Virtualization and image policy remain application work. | Kando creator **Simon Schneegans** reports animation comparable to Qt in his experiments and values CSS/contributor/development advantages. **Seanime** now ships Electron Denshi; **Snozxyx/Tatakai** declares Electron, React and Framer Motion. | **Code: Terraform** developer reports improvements on **Intel UHD 620** after WebKitGTK→Electron. Graphics optimizations shipped simultaneously, so it is evidence of viability, not an isolated engine comparison. |
| **Qt Quick/QML** | Mature declarative animation and native scene-graph primitives. It has springs; variable-aspect masonry and shared-artwork lifecycle still need design. | **Ruby Mamistvalove / Daino Notes** documents a capable virtualized app plus Qt bugs. **outfoxxed / Quickshell** describes real tooling/image pitfalls. **Caelestia** demonstrates the relevant aesthetic. | **khedimyoucef / Caelestia** reports smooth Intel UHD behavior after compositor-setting changes. Daino's older dual-core Intel results are macOS text-editor evidence, not Linux image throughput. |
| **Flutter** | Strong physics and shared-element foundations, coherent visual tooling, and a dedicated masonry package. Attractive for motion-oriented authoring. | **Shawn Blais / Flokk** reports a positive Linux build/performance experience; it was a commissioned showcase. **alexmercerind / Harmonoid** documents Linux memory/cover-art/CPU work in a shipped media app. | Current **Ubuntu App Center** users describe renderer improvements and remaining theme-sensitive scrolling. No strong positive, hardware-specific Intel UHD art-grid result was found. A hybrid-GPU FlClash failure illustrates deployment variability. |
| **GPUI** | Powerful native primitives, with greater dependence on distribution, component layer and owned UI machinery. CE now has springs/transitions; upstream and CE must be distinguished. | **Nathan Sobo / Antonio Scandurra / Zed** document frame-scheduling work; **wybxc** reports bare-framework friction improved by components. **Lumia, Sonora and Hummingbird** establish image/media applicability. | **nathabonfim59 / Zed** praises responsiveness on **Intel UHD CML GT2**. Other users report problems involving software-adapter selection and low-power Intel at 4K. Editor responsiveness does not establish large-art-grid behavior. |
| **Tauri + React/Motion** | Same frontend animation tooling as Electron, with a separate Rust integration surface. Linux rendering predictability is the weaker part of the evidence. | **CodeWithInferno / Lokus** reports pleasant iteration plus Rust/JS/Linux friction. **Simon Schneegans / Kando** identifies Linux rendering as a blocker. **blaknite12 / Perihelion** describes moving to Electron. | **akza07 / Kanri** reports poor Linux behavior on an eighth-generation i5 with integrated graphics. This is historical and not proof that current Tauri always performs badly. Windows Tauri praise concerns a different webview engine. |

The selected-stack [Electron/Tauri report](web-firsthand-animation-2026.md)
retains detailed comments, dates, hardware and counterevidence. Primary links
for the compact alternative-stack rationale remain below.

## The strongest decision-relevant accounts

**Animated Linux UI and development effort:** Schneegans investigated several
native/web choices for Kando and values the web development surface, while
acknowledging its resource tradeoff. This is more relevant than assuming any
Electron app behaves like Slack, and more candid than a library showcase. Kando
is still a pie menu rather than a large image library.
[Creator's account](https://github.com/orgs/kando-menu/discussions/58),
[later maintainer discussion](https://github.com/kando-menu/kando/issues/410).

**Specific modest Intel hardware:** Code: Terraform's official developer post
reports busy-scene performance on UHD 620 improving from 31 to 55 FPS after
switching Linux rendering from WebKitGTK to Electron. Other graphics work was
part of the same update. This is a creator-run application observation with
clear hardware and a plausible comparison; it does not transfer those numbers
to Dekki or isolate the host change.
[Developer announcement](https://steamcommunity.com/games/868160/announcements/detail/690897394695406346),
[Valve primary news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=868160&count=15&maxlength=0).

**Qt and the requested visual direction:** Caelestia's UHD report includes both
stuttering and a reportedly successful compositor-setting workaround. It
supports viable elaborate QML motion and identifies a Linux integration
variable; the reported rate is a user's claim, not an independently verified
display measurement. QML's appearance is determined by what we author.
[Hardware-specific report](https://github.com/caelestia-dots/shell/issues/1270).

**Flutter is a real visual option:** Blais's Flokk account covers desktop layout
animation and positive Linux experience, while Harmonoid supplies a maintained
artwork/media app with documented Linux optimization work. Commissioned showcase
claims and shipped-app maintenance reports deserve different weights.
[Flokk creator report](https://blog.gskinner.com/archives/2020/09/flokk-how-we-built-a-desktop-app-using-flutter.html),
[Harmonoid creator release](https://github.com/harmonoid/harmonoid/releases/tag/v0.3.9).

**GPUI is not automatically a finished animation toolkit:** A positive UHD Zed
account is valuable, but Zed's own authors also document synchronization defects
despite fast rendering measurements. CE/component/motion projects add useful
abstractions with distinct maturity and limits. Zed's success cannot be assigned
wholesale to a particular CE animation adapter.
[UHD user comment](https://github.com/zed-industries/zed/issues/28449#issuecomment-2918266213),
[founders' investigation](https://zed.dev/blog/120fps),
[CE source](https://github.com/gpui-ce/gpui-ce).

## Corrections to the earlier framing

- The local memory ranking and earlier recommendation derived from it are
  withdrawn. They provide no evidence for this recommendation.
- Qt **does** provide `SpringAnimation`. Prior notes claiming no spring
  primitive were incorrect. [Official API](https://doc.qt.io/qt-6/qml-qtquick-springanimation.html).
- Seanime is not evidence that current Tauri is the right host: its changelog
  identifies Electron Denshi replacing the Tauri desktop client. That entry
  alone does not establish the author's reason for migrating.
  [Project changelog](https://github.com/5rahim/seanime/blob/main/CHANGELOG.md).
- GPUI upstream, CE, component libraries and motion adapters are different
  projects. Attribute capabilities and deployment testimony to the project
  actually used. [Upstream](https://gpui.rs/), [CE](https://github.com/gpui-ce/gpui-ce).
- Relevant external UHD/old-PC experience exists. We do not need another
  generic local stack tournament to establish that capable options exist.

## What we can decide without more tests

There is enough outside evidence to choose a capable authoring stack and start
designing the intended app. Electron/React/Motion is my preferred visual-workflow
choice; Qt/QML is a strong alternative; Flutter is credible; GPUI is a deliberate
higher-ownership Rust choice; Tauri has the least persuasive Linux animation
case among the researched options.

No source set supplies an exact cross-stack ranking for Dekki's complete
workload. Firsthand reports can justify a decision without pretending they are
universal measurements. The remaining uncertainty is accepted as part of that
decision, rather than a request to restart the deleted benchmark campaign.
