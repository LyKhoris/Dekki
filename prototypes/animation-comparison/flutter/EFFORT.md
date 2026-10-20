# Implementation effort and iteration

## Toolkit-supplied

Flutter SDK3.47.7; standard library only. `AnimatedPositioned` moves stable-keyed
visible cards; `AnimationController` + `SpringSimulation` drives overlay zoom;
an explicit `AnimationController` drives two lateral layers; `AnimatedOpacity` fades full art;
implicit animations handle ambient and hover. Spring uses mass1/stiffness240/
damping24 directly, energetic damping18. Image.file decodes asynchronously;
cache is bounded64MiB, thumbnail decode width440/full1600.

## Custom machinery

Custom shortest-column masonry computes4500–5000 rectangles, mounts viewport plus
400px overscan, and keeps stable IDs during sorting/filtering. No masonry package.
The detail is a rect-interpolated unclipped overlay, keeping the thumbnail source
slot hidden. Reversing the spring starts at current value AND velocity. Delayed
same-work full images crossfade. Timers implement streamed arrivals and the common
stress sequence. Buttons/keyboard remain usable during transitions. Filter exits
retain old geometry for300ms; rows outside overscan are intentionally unmounted.

## Friction

Official SDK install was large (~1.46GiB archive). Correct metadata URL is
https://storage.googleapis.com/flutter_infra_release/releases/releases_linux.json.
Host clang absence required the documented GCC-name shim. The application built
without third-party Dart packages. Initial compiler/analyzer feedback corrected
numeric literal parsing and a State.mounted name collision. No code-mirroring
unit tests were added; native execution is the relevant seam.

## Energetic iteration

The second parameter recipe increases deal displacement40→60, initial scale.9→.82,
stagger30→45ms/cap330→450ms, settle850→1000ms, hover lift6→9 and scale1.035→1.05,
zoom damping24→18. Parameters are grouped by mode at the relevant effect sites.
Velocity-preserving zoom reversal required explicit SpringSimulation ownership;
it is not supplied by a Hero route. Subsequent timing changes are small edits,
but coordinated source/destination geometry remains our responsibility.

Elapsed agent time/LOC are not comparative scores. All implementation and timings
need the root parity/correction round before a toolkit judgment.

## Review correction round

A second agent checked the implementation against CONTRACT and corrected average
visible palette selection, capped-tall source rectangles, decode-ready full-art
fades, reverse destination after lateral browsing, and window-size evidence.
These were application coordination responsibilities, not missing Flutter APIs.
Remaining differences are explicit in RESULTS; a native stress pass does not
prove that every intended scene has equal visual workload.

Correction round replaced AnimatedSwitcher with independently positioned lateral
layers, froze visible Deal participants, and added presentation-rectangle handoff
plus endpoint remapping for interrupted work changes. These require custom
coordination beyond the standard animation primitives.
