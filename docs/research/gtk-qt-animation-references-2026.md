# Adjacent GTK and Qt application references — 2026-10-20

Small source audit outside desktop shells, to avoid mistaking shell animation for
proof of full gallery behavior. These are three substantive application references
and one narrow queue-motion reference. They do **not** all express the playful,
energetic aesthetic desired for Dekki. Current upstream source archives were
inspected; none of these applications was run or measured on Intel UHD here.

## References and implementation evidence

| App | Stack, license and Linux evidence | Actual motion / art implementation | What Dekki can learn |
|---|---|---|---|
| [Loupe](https://gitlab.gnome.org/GNOME/loupe), GNOME Image Viewer | Rust + GTK4/libadwaita; [GPL-3.0-or-later source header](https://gitlab.gnome.org/GNOME/loupe/-/blob/main/src/widgets/sliding_view.rs), [COPYING](https://gitlab.gnome.org/GNOME/loupe/-/blob/main/COPYING.md). [README](https://gitlab.gnome.org/GNOME/loupe/-/blob/main/README.md) identifies it as GNOME's default image viewer. | [Sliding view](https://gitlab.gnome.org/GNOME/loupe/-/blob/main/src/widgets/sliding_view.rs) actually constructs adw::SpringAnimation using damping ratio 1, mass 0.5, stiffness 500. Page transitions set current position, target and initial swipe velocity. Separate [zoom](https://gitlab.gnome.org/GNOME/loupe/-/blob/main/src/widgets/image/zoom.rs) and [rotation](https://gitlab.gnome.org/GNOME/loupe/-/blob/main/src/widgets/image/rotation.rs) use **TimedAnimation**, not physical spring zoom. [Controls](https://gitlab.gnome.org/GNOME/loupe/-/blob/main/src/widgets/image_window/controls.rs) interrupt competing reveal/hide animations. | High-value image interaction reference: cursor-anchored zoom, actual velocity-aware page springs, progressive/format-aware image loading. Its critically damped springs are smooth without bounce; library spring availability alone does not imply Dekki's intended personality. |
| [Amberol](https://gitlab.gnome.org/World/amberol), music | Rust + GTK4/libadwaita; [GPL-3.0-or-later waveform header](https://gitlab.gnome.org/World/amberol/-/blob/main/src/waveform_view.rs), with attribution to LGPL-derived code; [README](https://gitlab.gnome.org/World/amberol/-/blob/main/README.md) documents Flathub stable builds. | [cover_cache](https://gitlab.gnome.org/World/amberol/-/blob/main/src/audio/cover_cache.rs) caches texture and extracted palette; [utils](https://gitlab.gnome.org/World/amberol/-/blob/main/src/utils.rs) uses color_thief; [window](https://gitlab.gnome.org/World/amberol/-/blob/main/src/window.rs) applies palette-derived background CSS variables. [waveform_view](https://gitlab.gnome.org/World/amberol/-/blob/main/src/waveform_view.rs) uses GTK frame-clock ticks and easing to animate old waveform peaks down and new peaks up, with gtk-enable-animations bypass. [marquee](https://gitlab.gnome.org/World/amberol/-/blob/main/src/marquee.rs) is another real TimedAnimation component. | Strong art-derived colour and custom content-animation precedent. Palette cache and animation-setting handling matter more than imitating its restrained GNOME styling. Do not claim its colour change itself is physically spring-driven; that was not established. |
| [Elisa](https://invent.kde.org/multimedia/elisa), music | Qt Quick/QML + Kirigami/C++; inspected QML [LGPL-3.0-or-later header](https://invent.kde.org/multimedia/elisa/-/blob/master/src/qml/HeaderBar.qml). [README](https://invent.kde.org/multimedia/elisa/-/blob/master/README.md) links Flathub and KDE distribution. | [HeaderBar](https://invent.kde.org/multimedia/elisa/-/blob/master/src/qml/HeaderBar.qml) coordinates artwork StackView replacement, opacity and metadata transitions, completing an in-flight change before starting another. [ContentView](https://invent.kde.org/multimedia/elisa/-/blob/master/src/qml/ContentView.qml) defines navigation push/pop/replace animations. [MediaPlayListView](https://invent.kde.org/multimedia/elisa/-/blob/master/src/qml/MediaPlayListView.qml) has active mobile moveDisplaced YAnimator, **but desktop add/populate/remove/displaced blocks are commented out because of rendering-corruption bugs** (source links Qt and KDE bug reports). | Useful realistic QML media application, including evidence of regressions and selective animation disabling. Do not quote inactive transition blocks as shipped animation. No verified spring physics here; this is choreography and deployment experience, not a stronger playful-style reference than the user's anime examples. |
| [Kasts](https://invent.kde.org/multimedia/kasts), podcasts | Qt Quick/QML + Kirigami/C++; [QueuePage header](https://invent.kde.org/multimedia/kasts/-/blob/master/src/qml/QueuePage.qml) specifies GPL-2.0-only OR GPL-3.0-only OR LicenseRef-KDE-Accepted-GPL; [README](https://invent.kde.org/multimedia/kasts/-/blob/master/README.md) documents Linux and Flathub. | [QueuePage](https://invent.kde.org/multimedia/kasts/-/blob/master/src/qml/QueuePage.qml) uses active ListView moveDisplaced transition with YAnimator and InOutQuad. [Mobile FooterBar](https://invent.kde.org/multimedia/kasts/-/blob/master/src/qml/Mobile/FooterBar.qml) animates player contentY. | **Narrow supporting reference**, not evidence of an animation-filled expressive interface. Queue displacement and reusable delegates are relevant to ranked card movement, but a linear list is easier than masonry and this source proves neither huge-grid performance nor spring retargeting. |

## Not promoted to the animation-rich inventory

[Showtime](https://gitlab.gnome.org/GNOME/showtime) was inspected as another actual
GNOME media app. Its [window](https://gitlab.gnome.org/GNOME/showtime/-/blob/main/showtime/widgets/window.py)
uses Adw.TimedAnimation for overlay reveal/hide and other UI feedback. This is
valid application motion but insufficient evidence of the rich spring-based
personality requested, so it should not pad that list. [Elastic](https://apps.gnome.org/Elastic/)
is a spring-design tool; useful for tuning and understanding springs, not a
comparable consumer-app workload or evidence of a large animated gallery.

## Patterns and consequences

- **GTK/libadwaita has genuine application spring usage.** Loupe settles that
  capability question with source code, but it does not settle aesthetics or
  massive animated masonry. Reopening GTK on evidence is different from selecting
  GTK as the answer.
- **Art-derived styling and expressive movement are separate capabilities.**
  Amberol's cached palette and waveform morphing are direct reference patterns;
  nothing requires copying its visual language.
- **Motion methods coexist in one app.** Loupe uses physics for page swipes and
  timed movement for zoom/rotation; a demand for springs everywhere would discard
  useful implementation judgment. The experience, interruption behavior and frame
  budget matter more than a single animation API.
- **A real app also supplies counterevidence.** Elisa's disabled playlist effects
  demonstrate that finding animation code is not enough: inspect whether it is
  active and why other effects were turned off. Benchmark the same GPU/renderer
  and list mutation scenario Dekki will actually use.
- **Shell and application workloads remain distinct.** Layer-shell components,
  image decoders, virtualized galleries, ranked streaming updates and large
  zoomable textures create different constraints. The Quickshell/GTK findings
  broaden the credible ecosystem list without preselecting a winner.

No measured frame times, installed-build verification or hands-on aesthetic
ranking is claimed. Source links point at mutable upstream branches retrieved on
the date above.
