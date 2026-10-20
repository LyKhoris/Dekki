# Flutter evidence and remaining parity gaps

2026-10-20, Flutter stable3.47.7 Linux x64 RELEASE, GTK3 runner, Impeller
OpenGLESSDF (reported by engine). Official prebuilt Flutter engine; generated
runner compiled with GCC16.2 through clang-name symlinks. Host has AMD graphics;
this is not Intel UHD certification.

## Executed

```sh
python3 prototypes/animation-comparison/run.py flutter --count 5000 --autorun --seconds 18 --log /tmp/dekki-flutter-corrected-final.jsonl
```

Release build and native Wayland run exited0. JSONL records stress-start and
stress-finish; all12 streamed arrivals; two zooms and two reversals; next,
previous, filter and shuffle. Finished with4512 available works,31 mounted cards,
selected -1 and scroll0; maximum mounted count in action samples39. This checks
bounded mounting under the full corpus, not just a hardcoded visible card set.
Actual content window1280×1321, grid/detail scene1280×1267; compositor overrode
requested1280×800. Engine logged GTK theme colour/cursor warnings, no observed
Dart exception. Raw logs are host-local under the exact /tmp path above; retain
new runs via shared measurement output for durable raw evidence.

Analyzer completed with no issues. Final structured outcome is retained in
`smoke-summary.json`; a second corrected release stress also exited0.

## Implementation coverage

Home/open, responsive true-aspect masonry, hover/press/revealed actions, streamed
rank insertions, stable-ID reflow, filter exits, overlay zoom, same-work delayed
full art, lateral browsing, reverse/reopen, palette blend, energetic revision,
independent performance and reduced-motion controls are implemented. OS animation
reduction is read from MediaQuery. Core choreography has an automated native
smoke; pointer feel and all mode permutations await hands-on review.

Second pass corrected visible-only average palette colour; capped-tall source
artwork geometry; full-image fade begins after decoding; source destination after
lateral browsing; explicit content-window dimensions in logs. The correction
round freezes Deal participants to the visible screen; lateral layers travel
in opposite directions with independent aspect-preserving artwork rectangles;
different-work selection captures the current overlay rectangle and continues
from it. Endpoint remapping preserves geometry when reversing this handoff. Same-work zoom
reversal retains current spring position and velocity. The source slot is hidden
until reverse completes, and the controls remain outside the overlay.

## Deviations to resolve before scoring

- Optional blurred-art detail background is omitted.
- Flutter rebuild computes masonry rectangles for the full order on scroll and
  animation ticks; widgets remain virtualized. Optimize only after parity review,
  and account for this custom layout work when comparing ease/performance.
- Filter retention is350ms, exit opacity300ms. Reflow uses easeOutBack350ms rather
  than a physical spring; detail uses stiffness240/mass1/damping24 or18 directly.

## Timing limits

Logs distinguish Flutter build/raster/total-span durations from persistent frame
callback intervals. These are not compositor presentation times or measured
physical FPS. Callback intervals include idle gaps. No resource or comparative
smoothness conclusion follows from this smoke: viewport differs from the other
hosts and unrelated desktop/GPU workloads were active. Run candidates serially
at matched viewport, scaling and renderer conditions before interpreting timing.
Reduced motion, performance, energetic and clean idle/cold decoding still need
separate matched runs and owner visual evaluation.
