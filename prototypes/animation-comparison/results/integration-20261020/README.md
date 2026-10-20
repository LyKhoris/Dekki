# Serial native functional/resource run

All five already-built release hosts ran individually, in this order, and exited
successfully without the runner's watchdog firing:

```sh
python3 prototypes/animation-comparison/measure.py qt flutter electron tauri gpui --count 5000 --seconds 20 --runs 1 --skip-build --output prototypes/animation-comparison/results/raw/integration-20261020
```

Each recorded 12 arrivals, a stress completion event and a final available count
of 4,512. `*-state.jsonl` preserves non-frame events; `*-summary.json` preserves
callback/resource summaries. Full frame samples, console output and sampled
process-tree resources remain in the ignored raw output directory on this host.
Web batch intervals were summarized from the existing raw batches after fixing
the shared parser; no timings were invented or converted into physical FPS.

This was one diagnostic repetition on an active AMD desktop with unequal
compositor-assigned viewports. GPU choice, other applications, power state,
occlusion and decoding caches were uncontrolled. The summaries are **not a
performance ranking**. GPUI records short callback sampling bursts; the other
toolkits expose different callback/engine measurements. Idle gaps remain in the
distributions. CPU/PSS/RSS are process-tree samples, not GPU memory or proof of
long-term cache bounds. Electron's console SIGTERM is its scheduled host timeout.

Qt and GPUI also received separate native screenshot checks confirming actual
artwork and grid rendering. Those checks occurred outside this serial run and
do not establish animation feel or interruption correctness. A subsequent GPUI
title-only change was release-built and checked with a short native launch.

Read the integrated [evidence](../../../../docs/prototypes/animation-comparison/EVIDENCE.md)
and candidate RESULTS before using these artifacts. Owner feel review, matched
effect/viewport/GPU repetitions and Intel UHD measurement remain pending.
