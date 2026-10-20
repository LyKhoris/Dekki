# Resume the animation comparison

## Read first

1. SPEC.md — owner-approved scope and why.
2. CONTRACT.md — exact corpus/actions/motion recipe for every implementation.
3. GitHub parent and child issues — authoritative assignment/status; URLs will
   be added below after creation.
4. Each candidate README, EFFORT and RESULTS — commands and actual evidence.
5. EVIDENCE.md — integrated coverage and limitations; launch guide at
   `prototypes/animation-comparison/README.md`.

## Authorization and constraints

The owner approved the head-to-head plan and explicitly requested subagents for
each implementation on 2026-10-20. Continue without re-asking routine permission.
No replacement runtime has been selected. Keep production untouched. Preserve
research and prototype work on `prototype/animation-comparison`.

Canonical research index: `docs/research/animation-reference-catalog-2026.md`.
Current goal is runnable comparison prototypes and honest evidence, not choosing
a winner from a build, automated screenshots or a callback FPS counter.

## Implementation handoff

All candidate source directories now exist, including real native GPUI CE with
its compatible motion adapter. Each host has completed a native full-corpus
stress run. Read current RESULTS for correction-round evidence and exceptions.
Shared assets are generated locally and excluded from Git. Build outputs are
also excluded; a fresh checkout must install the candidate toolchain and build.

`run.py prepare` generates the corpus; `run.py <candidate>` builds/launches.
`measure.py` runs serial resource/event collection; `--skip-build` uses existing
binaries. Raw measurements live under ignored `results/raw/`; committed state
evidence and summaries preserve relevant observations. Do not confuse local
callback timings with display FPS, or the AMD host with Intel UHD.

Next decision work is hands-on owner evaluation plus closing recorded parity
gaps and matching viewport/GPU/cache conditions before performance ranking.
Neither the research nor successful launch selects a replacement stack.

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
