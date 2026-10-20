# Evidence and parity — 2026-10-20

## Actual checks

- `npm run build`: optimized Vite frontend passes (430 modules, approximately329KB JS uncompressed). Motion's ignored `use client` directives produce harmless Vite warnings.
- `npm run tauri -- build --no-bundle`: optimized Rust native host passes. Tauri2.12.4 lock, WebKitGTK2.54.1, GTK3.24.52.
- `DISPLAY=:0 WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/1000 DEKKI_AUTORUN=1 DEKKI_EXIT_AFTER=18 DEKKI_LOG_PATH=/tmp/dekki-electron-smoke.jsonl ./run.sh electron`: native Wayland launch and full replay reached stress_end. Electron39/Chromium142.
- Equivalent `./run.sh tauri`: native GTK/WebKit launch and full replay reached stress_end.
- Raw functional logs in evidence/. Both recorded12 arrivals,4 zoom actions,2 backs, and stress_end. Approximately31 mounted cards after filter/shuffle out of4512 available works establishes bounded UI mounting, not memory certification.

These runs overlapped other compilation and each other. Compositor tiled/resized the windows differently (environment records1244x699 initial Electron,1280x1331 Tauri). Therefore NO comparative timing, performance winner or Intel UHD claim follows. requestAnimationFrame batches are application callback intervals only. User visual review remains pending.

## Implemented

Home cover→Deal; hover lift/scale/press and action fade; real virtualized5k masonry with true aspect capped400; stream12 works at750ms; deterministic shuffle/filter; spring visible-position changes; exit fade; selected same-work thumbnail overlay→full-image onload crossfade after180ms request delay; interrupted reverse/reopen; previous/next lateral pass; ambient palette crossfade; independent reduced motion/performance/energetic; full automated15s stress sequence; native hosts; logging.

## Deviations and review targets

- Ambient grid blends the first cached palette colour across visible works; detail uses selected work. It does not weight palettes by image area.
- Zoom animates geometry properties (left/top/width/height), not Motion's shared-layout projection; preserves aspect but should be profiled and reviewed for interruption feel.
- On lateral navigation the overlay may spring to the incoming aspect while artwork cross-slides; review compared to fixed frame alternatives.
- Shadows modest; no optional detail blur. Performance disables shadows/header blur only.
- Deal remounts currently overscanned cards; stagger applied only first viewport. Offscreen virtualization re-entry also fades/lifts.
- Fresh-process vs warm decode not separately measured. No presented-frame, input-latency, CPU/RSS/GPU measurements yet.
- Requested1280x800 outer host does not force matching client viewport under compositor tiling. Root parity harness must control actual dimensions.

A second agent audited the shared frontend against CONTRACT.md and corrected
returning-source duplication, reduced-motion geometry, stale replay selection and
Deal delay persisting into reorders. Source audit confirms stable ID keys, bounded
mounting, overlay outside the scroll surface and toolbar above the overlay. Native
replays after correction are retained in evidence/*-review.jsonl. This does not
replace hands-on visual review of interpolation/interruptions. Issue21 remains
open for integration and owner evaluation.

## Correction replay evidence

Both corrected release hosts ran sequentially with the same 5,000-item corpus,
`DEKKI_AUTORUN=1 DEKKI_EXIT_AFTER=18`, Wayland socket `wayland-0`, and
`XDG_RUNTIME_DIR=/run/user/1000`. Each reached stress_end with12 arrivals,
4 zooms,2 backs,4512 available works and no uncaught frontend failure in the
native console. Final mounted counts were33 Electron and31 Tauri. Electron's
initial client viewport was1244x699 and subsequently resized; Tauri's was1280x1331.
State logs record the scroll region separately. These are functional runs, still
subject to concurrent unrelated desktop/GPU work and unmatched viewport, so they
cannot establish comparative smoothness. GTK theme warnings were present; the
Electron exit SIGTERM is the requested18s timeout, not a crash.
