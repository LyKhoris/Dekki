# Resume the animation comparison

## Read first

1. SPEC.md — owner-approved scope and why.
2. CONTRACT.md — exact corpus/actions/motion recipe for every implementation.
3. GitHub parent and child issues — authoritative assignment/status; URLs will
   be added below after creation.
4. Each candidate README, EFFORT and RESULTS — commands and actual evidence.

## Authorization and constraints

The owner approved the head-to-head plan and explicitly requested subagents for
each implementation on 2026-10-20. Continue without re-asking routine permission.
No replacement runtime has been selected. Keep production untouched. Preserve
research and prototype work on `prototype/animation-comparison`.

Canonical research index: `docs/research/animation-reference-catalog-2026.md`.
Current goal is runnable comparison prototypes and honest evidence, not choosing
a winner from a build, automated screenshots or a callback FPS counter.

## Work ownership

Primary agent owns shared assets, launchers, orchestration, integration and docs.
Subagents own disjoint candidate directories under
`prototypes/animation-comparison/{qt,flutter,web,gpui}`. Web owns both Electron and
Tauri hosts. With three child execution slots, GPUI may start in the next wave.
Agents must not switch branches or edit each other's files.

## Completion criteria

All five native variants launch, all scenes have a parity report, user launch
commands are simple, sources/build locks are preserved, and actual smoke/perf
evidence is recorded. Any unavailable runtime/hardware/display is a specific
recorded gap, not a fabricated result. User visual selection and Intel UHD
certification remain pending until performed.

## Tracker

Parent: https://github.com/LyKhoris/Dekki/issues/18

- qt: https://github.com/LyKhoris/Dekki/issues/19
- flutter: https://github.com/LyKhoris/Dekki/issues/20
- web: https://github.com/LyKhoris/Dekki/issues/21
- gpui: https://github.com/LyKhoris/Dekki/issues/22
- Parity/integration: https://github.com/LyKhoris/Dekki/issues/23

Query GitHub for actual statuses. This document is not a second tracker.
