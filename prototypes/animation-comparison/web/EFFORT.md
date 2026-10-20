# Implementation and iteration evidence

PROTOTYPE, not a production frontend. Implements the shared behavior in one React UI and two very thin native hosts.

Toolkit supplied: Motion springs (240 stiffness,24 damping, energetic18), interruption from current animated properties, hover/press gestures, AnimatePresence exits, property/opacity crossfade. Browser supplies image decode/cache and scroll surface. React supplies state identity.

Custom machinery: shortest-column masonry coordinates, visible+500px overscan virtualization, deterministic order/filter/stream; selected artwork overlay geometry; source slot hiding; asynchronous same-work detail load with stale-work guard; replay timers; JSONL loopback sink; environment/OS preference integration. This illustrates that Motion does not supply the whole artwork browser or virtualization.

The energetic revision changes Deal Y40→60, scale.90→.82, stagger30→45ms capped330→450; hover1.035/-6→1.05/-9; damping24→18. These are parameter changes over the initial recipe; no alternate renderer was needed. Zoom uses retained Motion node and changes its target to reverse without recreating it. Selecting a new work retains the overlay geometry node and uses keyed lateral child.

Friction: npm11 withheld Electron install script, Node26 extract-zip left partial install despite cached official archive. install-electron.py retries official installer then extracts its cached39 archive if required. First Electron X11 attempt failed authorization; explicit Wayland path works. Tauri compile required an RGBA icon even with bundling disabled; included tiny generated icon. WebKitGTK/GTK3 dev libs already available. Initial Vite /assets path collided with corpus URL namespace; moved corpus to /corpus.

Iteration caveat: source was built directly around the accepted brief; no independently timed initial-version vs change trial was conducted. Parameter-toggle existence alone cannot establish relative development ease. Agent familiarity/time are not scores.

Second-agent correction round: kept source artwork hidden until the returning overlay
retires (avoids a duplicate during reverse), removed all hover/cover geometry in
reduced motion, made geometry transitions snap, and limited Deal delay to each
card's entering animation so later reorders react immediately. Stress now selects
from the current visible state at its zoom step rather than a stale closure;
empty result navigation is guarded. These changes were followed by native release
replays in both hosts. This is a behavior review, not a timed developer trial.
