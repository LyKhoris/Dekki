# Qt evidence — provisional functional result

Release CMake build succeeds with Qt6.11.2/GCC16.2. Native Wayland GUI auto-run
smoke launched using DISPLAY=:0, WAYLAND_DISPLAY=wayland-0,
XDG_RUNTIME_DIR=/run/user/1000. Host is not Intel UHD. Other agents were compiling,
so these runs are functional smoke, not comparative performance results.

Exact command (repository root):

```sh
DISPLAY=:0 WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/1000 DEKKI_COUNT=5000 DEKKI_AUTORUN=1 DEKKI_EXIT_AFTER=35 DEKKI_LOG_PATH=/tmp/dekki-qt-final.jsonl prototypes/animation-comparison/qt/run.sh
```

Final smoke logged all12 arrivals (4512 available), zoom/back/reopen, next/previous, filter/shuffle and stress_end with35 mounted delegates. stderr was empty. Raw callback intervals and state events are JSONL. `frameSwapped` callbacks are
not compositor presentation or physical FPS; no FPS claim. No CPU/GPU/RSS or
input latency measurements yet. Requested1280x800; this tiling compositor initially
assigned1280x1335. Log viewport captures actual dimensions. Root must enforce
matching dimensions before comparison. Observed ~40 mounted delegates with
4500+ available items, not5000 mounted images.

## Parity and remaining gaps

Implemented: home, deal, hover/press/action reveal, stream, deterministic shuffle,
filter, stable-ID visible position movement, outgoing fade, virtualized image
views, thumbnail/full transition, zoom/reverse, previous/next lateral pass,
palette crossfade, independent performance/reduced/energetic modes, stress/reset,
all required shortcuts and environmental launcher mapping.

Approximations/unfinished parity:
- Shadow is a simple underlay; optional artwork blur omitted.
- Lateral outgoing artwork uses thumbnail; outgoing geometry does not preserve
  interrupted spring size exactly.
- Reduced motion maps GNOME setting only at launch; no universal portal listener.
- Stress now uses wall-clock threshold crossings (16ms timer); main-thread stalls
  can still delay or coalesce delivery. Inspect action timestamps.
- Qt source-size/cache handling bounds decoded delegate images, but toolkit cache
  is not an explicitly configured global byte-budget LRU.

User visual review and serialized performance runs remain pending. Build/runtime launch does not close the comparison issue.

## Integration correction pass

`python3 prototypes/animation-comparison/run.py qt --count 5000 --autorun --seconds 18 --log /tmp/dekki-qt-reviewed.jsonl` exited0 with empty stderr, all12 arrivals, two zoom/two back, next/previous and stress_end at4512 available/35mounted. This pass corrected visible palette averaging, arrival lift, source visibility through return travel, and control stacking. The launcher now accepts fractional exit seconds. Actual viewport1280x1335. A subsequent height-change virtualization refresh is included in the final build check. Raw local runs are retained under the shared ignored results/raw directory; committed integration state events preserve observable actions.

## Second-agent correctness review

Source audit found and corrected hidden-overlay initialization on first zoom,
Reset leaving replay timers active, hover/press scaling in reduced motion, and
Next/Previous staying hidden if used during return travel. Pending opens are
cancelled by a generation guard. The source slot remains hidden until the return
overlay fades out. The opening/return interpolation still needs owner visual
review; native action logs alone do not prove animation continuity.

Final corrected release smoke: `python3 prototypes/animation-comparison/run.py qt
--count 5000 --autorun --seconds 20 --log /tmp/dekki-qt-second-review.jsonl`
exited0 with empty console,12 arrivals,2 zoom/2 back, next/previous,
filter/shuffle and stress_end at4512 available/35 mounted. Actual window1280x1335.
Committed `evidence/second-review-state.jsonl` retains environment/action state;
raw callback samples remain local. This validates replay completion after the
fixes, with no claim about physical presentation or matched-toolkit performance.
