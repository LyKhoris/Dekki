# Implementation effort

## Supplied primitives

Qt Quick supplies async image loading, aspect preservation, source-size decoding,
Flickable scrolling, animation Behaviors, SpringAnimation, opacity/color easing,
input/shortcuts, native desktop window, and controls. No third-party animation
package. CMake resolves system Qt; tested 6.11.2, minimum6.8.

## Custom coordination

JS computes masonry for all available works, but creates only viewport+500px
overscan delegates. An ID-keyed object map preserves delegates across reorder;
removed cards fade before deferred destruction. This is custom infrastructure,
not an off-the-shelf virtualized animated masonry widget. Grid slot image is
hidden while selected artwork inhabits an unclipped overlay. Overlay geometry
Behaviors retain their current spring presentation when reversing direction.
Progressive image request waits180ms, then async full image crossfades when ready.
Lateral pass keeps a separate outgoing thumbnail and slides incoming/outgoing.
Ambient averages the first shared palette colour of actual visible works, excluding overscan.

Springs: Qt spring4/damping.32 (energetic.22), tuned approximate mapping rather
than physical stiffness240/damping24. Reorder uses350ms OutBack geometry easing.

## Iteration

Initial normal Deal40/.90/30ms was implemented first. Energetic revision adds
60/.82/45ms, increases settle to1000ms and overshoot, and raises hover lift/scale.
Changing those parameters was local. Interruption required preserving geometry
bindings: imperative x/y assignments broke their binding and were removed.
Stable-ID reconciliation replaced array Repeater recreation to retain animation.
A second review corrected return-overlay source visibility, added arrival lift, kept controls above the overlay, refreshed virtualization on height changes, and changed stress to wall-clock threshold crossings. These are real coordination costs; toggle existence alone does not establish ease.

## Friction and limits

QML parser rejects semicolons after inline child objects; corrected build errors.
Native scene builds quickly with system Qt. No huge toolkit download. Basic
shadow is a translucent underlay rather than matched soft blur. Explicit
coordinators remain necessary for robust shared-artwork motion. See RESULTS for
remaining parity gaps. This comparison is throwaway, no production abstractions
or implementation-mirroring tests were introduced.

A separate agent reviewed transition correctness. First/open-after-idle zoom now
sets the hidden overlay to its source with Behaviors disabled, then starts travel
on the next event-loop turn; reversing/reopening a visible overlay retains its
current geometry. A generation guard cancels a pending open after Back/Reset.
Reset cancels replay/stream/decode timers and clears selected/outgoing work.
Previous/Next reactivates detail during a return and guards an empty layout.
Reduced motion removes hover/press scaling as well as lift. These coordination
changes are additional custom work beyond declaring a SpringAnimation.
