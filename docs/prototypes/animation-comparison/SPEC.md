# Dekki animation comparison — accepted brief

Accepted by the owner on 2026-10-20 after the head-to-head proposal. This is a
throwaway feasibility comparison, not a rewrite authorization or a stack choice.
Branch: `prototype/animation-comparison`. Start/resume here and in `RESUME.md`.

## Problem statement

The owner wants a playful, energetic, distinctive art app with extensive motion,
and wants to compare how readily candidate UI stacks deliver the same behavior
and how smoothly the complete experience runs. Historical model-only decisions,
existing-code preservation, generic widget appearance and framework popularity
must not decide the outcome.

## Decisions retained from the conversation

- The previous premium/subtle/dry/no-overshoot direction is superseded.
- Borderless full-art cards, true aspect ratio, virtualized masonry, live ranked
  arrivals, Deal, detail zoom/reverse, lateral passes and art-derived colour remain.
- Springs/overshoot are allowed; movement must remain interruptible.
- Local-first, no hosted service. Prototype indexing is fake; artwork is local.
- Intel UHD remains the hardware floor. OS reduced motion and a separate
  low-performance mode are required comparison dimensions. Neither substitutes
  for measuring normal animation mode on the intended hardware.
- All four directions are included: Qt Quick/QML; Flutter; React+Motion; GPUI
  with a named compatible animation layer. React gets Electron and Tauri hosts.
- No toolkit winner has been established. GTK, Compose and Slint remain research
  alternatives, outside this first implementation round.
- Seanime/Tatakai are user-selected positive references. Quickshell uses Qt
  Quick/QML; Caelestia/end-4/Ambxst are relevant expressive examples. GPUI media
  apps and Flutter artwork apps justify genuine comparison.

## User stories

1. As the owner, I can launch every candidate with one documented command.
2. I see the same corpus, layout density, controls and intended choreography.
3. I open a Deck and see its first screenful deal into position.
4. I hover/press cards and see tactile feedback and revealed actions.
5. I stream fake ranked arrivals and see existing cards rearrange.
6. I scroll a large Deck while images load and arrivals continue.
7. I open a card into detail, keeping the same artwork and aspect ratio.
8. I reverse/reopen during travel without snapping to an unrelated card.
9. I browse previous/next artwork with a lateral pass and palette change.
10. I see a thumbnail immediately, then the corresponding detail image.
11. I filter/reorder and see items enter/leave/move.
12. I can run a repeatable stress sequence and reset to identical state.
13. I can compare cached and fresh decoding separately.
14. I can enable reduced motion independently of performance mode.
15. I can change to an energetic variation in every candidate.
16. I can inspect feature gaps, custom code and development friction.
17. I can inspect accurately labelled timing/resource evidence and hardware.
18. I can personally judge feel without being asked to choose a framework from
    marketing, a screenshot or an FPS average.

## Scope and implementation decisions

Independent frontends use the same generated corpus and replay contract in
`CONTRACT.md`. The native implementation is idiomatic per toolkit; shared code
is data/scenario/launcher infrastructure, not a universal animation abstraction.
Use current release-capable runtimes and pin dependency locks. GPUI must name its
distribution and adapter versions. React uses one frontend in both desktop hosts.

All code is clearly marked PROTOTYPE under `prototypes/animation-comparison`.
Production `src/`, `qml/`, database, user cache and credentials are untouched.
Generated assets, build output and dependency caches are excluded from Git.

Each candidate owns a README, implementation/effort notes and an evidence report.
Every missing/approximated effect is explicitly listed. A build or source audit
is not runtime verification. An animation callback count is not physical FPS.

## Test and evaluation decisions

Validation crosses the highest practical seam: runnable UI + identical scenario
inputs and observable outcomes. Shared corpus/replay validation is deterministic.
Native app probes may expose state for smoke checks. Avoid unit tests that merely
mirror throwaway animation implementation; retain useful build/runtime commands.

Separate three judgments: feel, implementation/iteration effort, and measured
performance. Record toolkit-supplied primitives, dependencies, custom machinery,
failures and actual commands. LOC and agent time are secondary observations.

Run release variants individually, under matching viewport/display/scaling/GPU
conditions, with repeated runs and rotated order. Separate visible recordings
from clean timings. Measure light, 5,000-image, busy, interruption and idle cases.
Record cold process/cache/decoding conditions precisely; don't claim an OS disk
cache was flushed when only an app was restarted.

Frame intervals: median, p95, p99, max and long stalls; distinguish callback,
render/paint and compositor-presentation measurements. Record CPU, RSS and GPU
where available, plus input latency if genuinely measurable. Preserve raw data.
No aggregate winner score hiding a missing feature or unmatched visual workload.

Allow a second-agent parity/correctness review and a comparable correction round.
Only then compare performance. User hands-on review remains pending until done.

## Iteration task

Every frontend includes the same first revision: increase Deal energy and stagger,
and preserve continuity on interrupted zoom. The contract's energetic preset is
a repeatable target. Notes distinguish initial build from the change and record
workarounds; the presence of a toggle alone does not prove ease of implementation.

## Out of scope

Live Pixiv/auth, production crawler/database integration, packaging a replacement
Dekki, permanent UI design decisions, and claiming Intel UHD results without
Intel UHD hardware. Startup/build time may be reported but cannot stand in for
animation performance. Rendering only a small hardcoded card set is not parity
with virtualized 5,000-image browsing.

## Research pointers

Read `docs/research/animation-reference-catalog-2026.md` for the evidence map and
category reports. The prior approximately 5.6ms spike callback cadence did not
certify Intel UHD or equal toolkit performance. Flutter Linux pacing, GPUI native
adapter maturity and card-size projection are explicit questions, not verdicts.

Current host discovered for this run: AMD RX 9070-family discrete GPU and Radeon
610M integrated GPU; Qt Quick 6.11.2, Rust 1.98.1, Node 26.9.0 available; Flutter
not initially on PATH. Record actual execution environment per run.
