# Desktop shells and widget systems — 2026-10-20

This category matters because the user likes the fluid, expressive interfaces
seen in Hyprland/Quickshell rices. This is a source audit, not a hands-on review
or an Intel UHD benchmark. Shells and widget frameworks are labelled separately
from ordinary applications; multiple configurations of one framework are not
independent proof of its performance.

## What Quickshell uses

[Quickshell's own site](https://quickshell.org/) identifies **Qt Quick** as its UI
technology and **QML** as its configuration language. Quickshell adds desktop
integration, shell surfaces, services and live reloading. It is not a renderer
competing with Qt Quick. The [framework](https://github.com/quickshell-mirror/quickshell)
is LGPL-3.0 according to its README.

The UI mechanisms therefore transfer conceptually to a Qt Quick application:
property animation, transforms, states, transitions, custom drawing and shaders.
Dekki would not need Quickshell's desktop-shell services merely to use these
animation mechanisms. This is new evidence for Qt's expressive possibilities,
not an argument to preserve existing code for its own sake.

Hyprland contributes another layer. Its
[animation documentation](https://wiki.hypr.land/0.47.0/Configuring/Animations/)
distinguishes window, layer-surface, workspace and border animation. A rice video
can combine compositor motion, shell-internal motion and wallpaper animation.
Identify which owns the effect before attributing it to an application toolkit.
The linked documentation is versioned; use it for the ownership distinction,
not as a claim about the latest configuration syntax.

## Shell references

Stars below are approximate discovery proxies checked through GitHub's API on
2026-10-20. These projects have Linux installation paths, but were not installed
or benchmarked here.

| Project | Stack / licensing evidence | Verified motion and relevance |
|---|---|---|
| [Caelestia](https://github.com/caelestia-dots/shell) | Quickshell/Qt Quick, C++ plugins; GPL-3.0; about 13k stars | Morphing popups, animated geometry, color and shared expressive timing tokens. Strong reference for panels that physically grow from controls. |
| [end-4 / illogical-impulse](https://github.com/end-4/dots-hyprland) | Current widgets use Quickshell/Qt Quick; GPL-3.0; about 16.4k stars | Reusable animated revealers, coordinated animation configuration, error shakes and wallpaper-driven colors. Relevant to personality beyond generic widgets. |
| [DankMaterialShell](https://github.com/AvengeMedia/DankMaterialShell) | Quickshell/QML + Go; root MIT; about 8.5k stars | Shared physical spring integration, animated panels/artwork and wallpaper-derived themes. A motion implementation reference even though its Material styling is not Dekki's target. |
| [Ambxst](https://github.com/Axenide/Ambxst) | Quickshell/QML; AGPL-3.0; about 1.9k stars | Notch reveal combines scale overshoot and opacity with distinct easing curves. Direct reference for lively feedback. |
| [Persona Quickshell](https://github.com/Yujonpradhananga/Persona-Quickshell) | Quickshell/QML; README states MIT, no standalone license detected by GitHub; about 1.2k stars | Persona-inspired personality, layered shader animation and music visualization. Visual reference; asset rights are separate from the README's code-license statement. |
| [Noctalia, current main](https://github.com/noctalia-dev/noctalia) | Custom C++/Wayland/OpenGL ES engine, MIT; about 11.5k stars | Current source implements its own easing/animation manager. Do not attribute the current architecture to Quickshell. |
| [Ax-Shell, historical](https://github.com/Axenide/Ax-Shell) | Fabric/Python/GTK3; AGPL-3.0 | Actual Fabric consumer with sliding bar revealers and 500 ms dashboard transitions. Deprecated in favor of Ambxst; useful as historical GTK evidence rather than a current recommendation. |
| [HyprPanel](https://github.com/Jas-SinghFSU/HyprPanel) | TypeScript/JSX with Astal **GTK3**, MIT; about 2.2k stars | Source uses GTK Revealer transitions for popups. JSX is not evidence of React DOM, Electron or a web renderer. |

## Motion source anchors

- Caelestia's [BlobPopup](https://github.com/caelestia-dots/shell/blob/main/modules/nexus/common/BlobPopup.qml)
  animates margins, radius, dimensions and content opacity through QML states and
  transitions. Its [animation components](https://github.com/caelestia-dots/shell/tree/main/components)
  use common duration/easing tokens rather than setting every control ad hoc.
- end-4's [Revealer](https://github.com/end-4/dots-hyprland/blob/main/dots/.config/quickshell/ii/modules/common/widgets/Revealer.qml)
  animates reserved dimensions; [ErrorShakeAnimation](https://github.com/end-4/dots-hyprland/blob/main/dots/.config/quickshell/ii/modules/common/widgets/ErrorShakeAnimation.qml)
  coordinates a decaying sequence of offsets. Its
  [Appearance configuration](https://github.com/end-4/dots-hyprland/blob/main/dots/.config/quickshell/ii/modules/common/Appearance.qml)
  also samples wallpaper colors at small resolution.
- DMS delegates its SpringMotion to
  [dank-qml-common](https://github.com/AvengeMedia/dank-qml-common/blob/master/DCommon/Common/SpringMotion.qml).
  The inspected implementation tracks value, target and velocity; retargeting
  preserves velocity. It clamps/substeps frame time, stops when settled, and
  snaps when its effective reduced-motion policy is enabled. Its FrameAnimation
  driver runs only while needed. This is application/library-owned spring
  behavior atop Qt Quick, not evidence that Qt lacks a built-in spring primitive.
- DMS [animated album art](https://github.com/AvengeMedia/DankMaterialShell/blob/master/quickshell/Widgets/DAnimatedAlbumArt.qml)
  uses a muted video layer and opacity reveal, with static artwork underneath
  when media loading stalls or fails. This is useful progressive-content
  layering, but does not mean Dekki should continuously animate artwork.
- Ambxst's [NotchAnimationBehavior](https://github.com/Axenide/Ambxst/blob/main/modules/notch/NotchAnimationBehavior.qml)
  combines an OutBack scale animation with OutQuart opacity. An overshooting
  easing curve can feel springy without being a physical spring simulation.
- Persona's [WallpaperEngine](https://github.com/Yujonpradhananga/Persona-Quickshell/blob/main/Widgets/WallpaperEngine.qml)
  composes ripple, star and motion shaders with timed parameters and intermediate
  sources. This is evidence of creative freedom, not cheap rendering: multiple
  full-screen live passes must be measured on Dekki's hardware floor.
- Noctalia's [current README](https://github.com/noctalia-dev/noctalia/blob/main/README.md)
  explicitly states no Qt/GTK dependency; its
  [animation header](https://github.com/noctalia-dev/noctalia/blob/main/src/render/animation/animation.h)
  contains duration/easing-driven animation state including EaseOutBack.
- HyprPanel's [popup implementation](https://github.com/Jas-SinghFSU/HyprPanel/blob/master/src/components/menus/shared/popup/index.tsx)
  imports astal/gtk3 and uses a 200ms GTK Revealer. This establishes the popup
  mechanism; it is not proof of physical springs or shared-element card zoom.

## Independent verification and architecture changes

A second researcher checked the live raw sources for Caelestia's BlobPopup,
end-4's ErrorShakeAnimation, Ambxst's NotchAnimationBehavior, HyprPanel's popup,
and Fabric's circular-scale example. The cited paths resolve and support their
respective mechanism descriptions. Both DMS links correctly use **master**,
including `dank-qml-common/DCommon/Common/SpringMotion.qml`; they should not be
changed to `main` speculatively.

Noctalia requires an explicit **version distinction**. Its
[official v5 announcement](https://noctalia.dev/blog/announcing-noctalia-v5), dated
2026-04-24, describes a ground-up C++ rewrite from its earlier Qt stack. Its
[official legacy documentation](https://docs.noctalia.dev/noctalia-shell-legacy/)
preserves the Quickshell-based v4 reference. The current
[documentation home](https://docs.noctalia.dev/) says that legacy version no
longer receives updates. Old screenshots/videos and current source therefore
cannot automatically be used as evidence for the same renderer. The team's
performance motivation is an author explanation, not a controlled demonstration
that Qt Quick is unsuitable for Dekki.

Ax-Shell supplies a concrete historical Fabric consumer, rather than only a
widget-framework example. Its
[bar source](https://github.com/Axenide/Ax-Shell/blob/1a3551fb6d1d5354c99f31880a39f7c7149da78e/modules/bar.py)
uses left/right slide revealers, and its
[dashboard](https://github.com/Axenide/Ax-Shell/blob/1a3551fb6d1d5354c99f31880a39f7c7149da78e/modules/dashboard.py)
sets a slide-left-right transition lasting 500 ms. Its
[README](https://github.com/Axenide/Ax-Shell/blob/1a3551fb6d1d5354c99f31880a39f7c7149da78e/README.md)
now directs users to Ambxst. That creates an interesting same-author GTK-to-QML
lineage to study visually; it does not by itself establish why a renderer is
faster, or that all attractive GTK shells must migrate.

## Similar frameworks — do not count as shipped apps

| Framework | Underlying UI | Evidence and appropriate use |
|---|---|---|
| [Astal](https://github.com/Aylur/astal) + [AGS](https://github.com/Aylur/ags) | GTK with Vala/C service libraries and GJS-facing tooling | Current AGS is scaffolding for Astal+Gnim projects. Libraries/tooling, not an animated app by themselves. HyprPanel supplies a concrete consumer. |
| [Eww](https://github.com/elkowar/eww) | Rust implementation, GTK widgets, Yuck configuration and SCSS | MIT widget framework. Its implementation language does not make it a custom Rust GPU renderer. Actual animation depends on the widget/configuration. |
| [Fabric](https://github.com/Fabric-Development/fabric) | Python/GTK | AGPL-3.0 widget framework. Its [animated circular-scale example](https://github.com/Fabric-Development/fabric/blob/main/examples/animated-circular-scale-widget/config.py) describes tick-driven Bezier interpolation. Example only; execution was not validated. |
| [Quickshell](https://quickshell.org/) | Qt Quick/QML | Best-supported direct explanation for the requested rice references. Styling and motion remain owned by each shell configuration. |

## What transfers to Dekki

The strongest transferable ideas are a coherent motion vocabulary, geometry
morphing, independent opacity timing, continuity on interruption, image-derived
colors, retained content during transitions and animation loops that stop at
rest. These are closer to Dekki's desired identity than a standard image-viewer
toolbar or settings dialog.

Shells usually animate a small number of panels and controls. Dekki must also
virtualize a large image collection, coordinate live rank changes and move a
specific artwork into detail view. Neither a shell video nor a custom shader
demonstrates those workload properties. Quickshell evidence reopens Qt Quick's
aesthetic case without settling its performance or requiring its adoption.
