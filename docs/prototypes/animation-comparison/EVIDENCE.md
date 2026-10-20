# Animation comparison evidence

This is a feasibility comparison on `prototype/animation-comparison`, not a stack
decision. Read the [accepted brief](SPEC.md), [contract](CONTRACT.md), and each
candidate's RESULTS before interpreting a successful run.

## What is established

The common generator produces 5,000 deterministic thumbnail/detail pairs with
stable identity, varied aspect ratios, cached palettes and high-ranked reserved
arrivals. The native prototypes use that corpus rather than fetching Pixiv art.
The launcher and serial sampler are documented in the
[run guide](../../../prototypes/animation-comparison/README.md).

All five native hosts (Qt, Flutter, Electron, Tauri and GPUI) have completed native release stress replays.
They record all 12 arrivals and end with 4,512 available works while mounting
only a few dozen cards. Their logs also record zoom/reversal/reopen, lateral
browsing, filter and shuffle. Event names/counts differ: the web scene records a
zoom event during lateral navigation too. Counts alone cannot prove visual
continuity or equivalent workload.

Independent implementation and correction rounds found substantive coordination
work in every frontend. Examples include stable-ID masonry reconciliation,
preserving the returning source slot, initializing overlay geometry correctly,
retaining the current presentation during interruption, decode-aware full-image
fades and measuring actual visible artwork rather than overscan for colour.
These are useful effort findings; compressed source line counts and model wall
time are poor substitutes for them.

## Coverage and outstanding parity

“Implemented” below means source implementation plus the recorded native action
replay where available; it does not mean the owner has approved the feel.

| Area | Qt Quick | Flutter | React/Motion, both hosts | GPUI |
|---|---|---|---|---|
| Native release / full-corpus replay | Passed | Passed | Passed in each host | Passed |
| Virtualized true-aspect masonry / ranked arrivals | Implemented | Implemented | Implemented | Implemented |
| Hover / press / revealed actions | Implemented; modest underlay shadow | Implemented | Implemented | Implemented; custom controls |
| Same-art zoom / reverse / reopen | Spring Behaviors; corrected initial geometry | Physical spring / presentation handoff | Explicit geometry springs | Custom rectangle springs via CE motion |
| Progressive detail image | Async readiness fade | Decode-aware fade | onload fade | Request/fade approximation; inspect report |
| Reorder / filter exits | Stable-ID custom reconciliation | Custom masonry / retained exits | Custom masonry + Motion | Custom masonry / retained exits |
| Lateral browsing | Approximate outgoing geometry | See correction notes | Cross-slide; incoming aspect springs | See native/parity report |
| Palette transition | Visible-palette average | Visible-palette average | Visible-palette average | Custom blend |
| Energetic / reduced / performance | Independent switches | Independent switches | Independent switches | Independent switches |
| Optional detail artwork blur | Omitted | Omitted | Omitted | Omitted |

This matrix is a navigation aid. Exact exceptions belong in
[Qt RESULTS](../../../prototypes/animation-comparison/qt/RESULTS.md),
[Flutter RESULTS](../../../prototypes/animation-comparison/flutter/RESULTS.md),
[web RESULTS](../../../prototypes/animation-comparison/web/RESULTS.md), and
[GPUI RESULTS](../../../prototypes/animation-comparison/gpui/RESULTS.md).
Unmatched choreography must be corrected or explicitly excluded from a scored
comparison. In particular, interruption correctness and progressive-image
readiness cannot be inferred from action events.

## What the current runs cannot establish

The host has AMD RX 9070-family discrete graphics and Radeon 610M integrated
graphics, not Intel UHD. GPU selection has not been controlled across runtimes.
The compositor assigned different client sizes despite a shared 1280×800
request: examples include Qt1280×1335, Flutter window1280×1321 / scene1280×1267,
Electron initially1244×699 and Tauri1280×1331. Some sizes changed during a run.
Other desktop/GPU workloads were active and some smoke runs overlapped builds.

Accordingly, there is no defensible smoothness ranking yet. Toolkit callbacks
are not physical display frames. Flutter raster/build durations, Qt frameSwapped,
web requestAnimationFrame and GPUI update callbacks have different meanings.
Large callback intervals can include intentional idle time. Resource samples
include host/launcher children and are diagnostic observations, not a benchmark
winner score. No input-latency or compositor-presentation measurement is claimed.

One subsequent serial run with compilation skipped completed successfully in all
five hosts: 12 arrivals each and final 4,512 available works. Its committed
[state events and diagnostic summaries](../../../prototypes/animation-comparison/results/integration-20261020/README.md)
preserve the observations. Unequal viewports and active desktop conditions still
prevent a performance ranking. Separate Qt and GPUI screenshot checks confirmed
that native artwork rendered; they do not establish motion quality.

## Evaluation still required

1. Owner tries the same manual sequence in each native window and records feel.
2. Resolve or explicitly accept the listed core choreography differences.
3. Match actual content size, display scale, renderer/GPU, focus, effects and
   power state. Prebuild, then run candidates individually in rotated order.
4. Run normal, energetic, reduced, performance, idle, warm decoding and fresh
   process/decoding cases separately; preserve raw events and resource samples.
5. Repeat on Intel UHD before certifying the hardware floor.

The research catalog supports keeping these candidates in the experiment. It
does not predict the winner of Dekki's specific workload. Keep production Qt
unchanged until the resulting evidence justifies a decision in DESIGN.md.
