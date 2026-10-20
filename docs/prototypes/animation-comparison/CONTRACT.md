# Shared frontend contract — v1

Read SPEC.md first. This file fixes observable parity across independent native
frontends. Record a deviation instead of silently implementing a cheaper effect.

## Corpus

`DEKKI_ASSET_DIR` is an absolute directory with `manifest.json` and relative image
paths. Manifest is an object with `version:1`, `seed:20261020`, `items:[...]`.
Each item has integer `id` (0..4999), `width`, `height`, `bookmarks`; relative
`thumbnail` and `full` paths; `palette:["#rrggbb",...]`. Dimensions describe the
thumbnail's true aspect ratio. IDs and path identity are stable across hosts.
Generated art is synthetic, not Pixiv artwork. Full image is the same work at
higher pixel dimensions. All manifests are UTF-8 JSON.

Light mode uses 60 items. Normal/busy use 5,000 corpus entries: initially show
IDs 0..4499 ranked by bookmarks; reserve 4500..4999 for streamed arrivals. Bookmarks
are generated to insert arrivals among the visible top ranks. Streaming inserts
12 works, one each 750ms. Re-trigger starts the next unused block. Reset restores
the initial order. Reduced test counts may be used for smoke only and labelled.

## Presentation

Initial logical window: 1280x800. Base #111116; system sans; borderless uncropped
art, 12px gutters, approximately 220px card width (columns adapt to width).
Ultra-tall art caps at 400px with aspect preserved. Header/toolbar is a prototype
control surface, not the final app design. Card hover actions and a visible
scenario/status label make interactions discoverable. Virtualize visible plus
overscan cards; report mounted/rendered count if possible.

Start on a simple Deck cover/home state. Open Deck enters the grid. Ambient uses
the same cached palette values: grid blend of visible works, detail selected
work; crossfade around 1000ms. Small low-resolution artwork blur in detail is
optional until all candidates have matched core scenes; flag it separately.

## Common actions

Visible buttons: Open Deck, Deal, Stream, Shuffle, Filter, Zoom, Previous, Next,
Back, Stress, Reset. Separate controls: Energetic, Reduced motion, Performance.
Shortcuts: D deal; S stream; R shuffle; F filter; Z open first/selected; P/N
previous/next; Esc back; X stress; 0 reset; V energetic preset. Pointer clicking a
card opens that exact work. Buttons/keyboard must work during transitions.

Shuffle is a deterministic sort using `((id*1103515245 + 20261020) & 0x7fffffff)`
ascending. Filter toggles `id % 3 != 0`. Both are applied to current available
works. Keeping stable work IDs through reordered layouts is required.

## Motion recipe

- Deal: first visible screenful only, lower Y by 40px and scale from .90 with
  opacity 0; stagger 30ms per card capped at 330ms; aim to settle around 850ms.
- Hover: scale 1.035, lift 6px, modest shadow; press scale .98; independent action
  fade around 120ms. Reset when pointer exits or card unmounts.
- Arrivals/reorder/filter: visible position changes animate around 350ms with
  spring-like response; incoming cards fade/lift; outgoing retain until fade ends.
- Zoom: lift selected artwork into an unclipped overlay; centre and grow into a
  maximum 85% viewport rectangle preserving ratio; travel about 450ms with mild
  overshoot. Source slot stays stable. Reverse from current presentation, not a
  forced endpoint. Escape mid-flight, reopen and select another work are valid.
- Detail image: same-work thumbnail shown immediately; request full artwork
  asynchronously and crossfade when ready. Simulated full-image delay 180ms.
- Lateral pass: outgoing/incoming slide in the chosen direction with opacity
  changes over about 280ms; palette follows selected artwork. Detail browsing uses
  current filtered/sorted order.
- Energetic revision: Deal Y60/scale.82/stagger45ms cap450ms, settle near1000ms;
  hover scale1.05/lift9; greater spring overshoot, while input stays immediate.
- Reduced motion: geometry snaps; short fades up to100ms; no repeating decor.
- Performance: independently disable costly shadows/optional blur; use same
  geometry/identity semantics. Report any additional simplifications.

Physical spring reference: stiffness240/damping24/mass1, energetic damping18.
Map to toolkit units or use a tuned equivalent; document mapping. Visual/behavior
parity matters more than forcing incompatible APIs to accept identical numbers.

## Repeatable stress and evidence

Stress starts in the grid: deal; at1.2s start streaming; scroll down/up across
about three viewports through 8s; at8s open visible work; reverse after180ms;
reopen after160ms; next after450ms; previous after300ms; back after450ms; filter
then shuffle at500ms separation; finish at15s and idle. Prefer internal actions
for repeatability, while manual mouse/keyboard behavior remains supported.

Environment: `DEKKI_COUNT` defaults5000 (60 light); `DEKKI_AUTORUN=1` starts
Stress once ready; `DEKKI_EXIT_AFTER` optional seconds; `DEKKI_LOG_PATH` optional
JSONL destination. If a native launcher needs CLI equivalents, map these env vars.

Evidence should include host/toolkit/version, scenario and timestamps, viewport,
count, available/mounted items, selected work, action/state events, and accurately
named frame interval samples where obtainable. A toolkit may expose callbacks
rather than display presentation: label these `callback_interval_ms`, never
silently `fps`. Store final summaries separately from raw samples.

Each candidate supplies README.md, EFFORT.md, RESULTS.md. EFFORT records primitives,
custom code, dependencies, friction and iteration changes. RESULTS records exact
checks, feature parity/deviations and measurement limitations. Builds alone do
not pass runtime or user-review criteria.
