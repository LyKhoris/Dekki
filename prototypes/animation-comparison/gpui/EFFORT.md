# GPUI implementation notes

The resumed implementation began with a four-line native baseline, then added
local manifest loading, deterministic ranking/filter/order, a custom shortest-column
masonry solver, visible-plus-500px overscan, keyboard/pointer controls, and the
shared timed stress scenario. Native GPUI div/img elements draw the scene.

Actual `gpui-ce-motion::MotionState` samples position, width, height and opacity.
Its analytic `Spring::new(240,24,1)` is the baseline and damping18 is energetic;
reduced motion uses the library's reduced-motion snap argument. ID-keyed states
preserve reorder targets. The zoom overlay has independent state and reverses
from current presentation, retaining spring velocity. Reopening the same work
retains that state. Full-size image request is delayed180ms.

Custom code is required for masonry/virtualization, shared-source geometry and
the stress runner. MotionState helps animate numeric dimensions but does not
provide a complete artwork zoom component. Dependency compilation, distribution
compatibility and GPUI event/render APIs are additional integration work.

Important omissions are enumerated in RESULTS.md; implementing these would be
another correction round, and effort should not be compared to completed scenes.
No estimated agent minutes or line count is presented as a framework benchmark.

The correction pass added retained outgoing filter cards (100ms), directional
previous/next outgoing and incoming artwork (280ms), visible palette blending,
and a same-work thumbnail underlay while requesting/fading the full image. The
full-image fade is time-based, not an image decode completion signal; a slow
request therefore can appear after that fade has elapsed. Performance removes
the modest hover shadow underlay; optional blur is omitted.

Build friction: the first release compiled the full native dependency graph.
The host lacked the XKB X11 development linker name but had its ABI library;
run.sh supplies a build-local compatibility link. Two initial Rust type/borrow
errors were fixed before the successful native launch. None of this is a measured
comparison of experienced developer implementation speed.
