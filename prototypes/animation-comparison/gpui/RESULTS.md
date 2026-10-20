# GPUI native evidence

2026-10-20, this Linux Wayland desktop, Rust1.98.1 release; GPUI CE0.2.2,
platform0.1.0, gpui-ce-motion0.4.0. Native images and divs; no browser replacement.

## Observed

Release build succeeded. Native 5,000-item stress ran to its scheduled18-second
exit with status0. `/tmp/dekki-gpui-verified.jsonl` records12 arrivals (4500→4512),
two zooms and two backs with the prescribed mid-flight reverse/reopen, next,
previous, filter, shuffle and stress-complete near15s. The viewport began
1280×800, then the desktop tiled it to1280×1368; final mounted35, maximum45.
There were250 sampled render-callback intervals. These are neither compositor
presentation times nor physical FPS. stderr has a driver warning:
`radv is not a conformant Vulkan implementation, testing use only.`

The final corrected source was rebuilt and completed the full18-second native
stress, exiting status0 at18.000s. Callback logs stopped near17s after replay
settled, and the independent exit timer still fired. Raw logs are
temporary machine-local evidence; the shared serial runner produces durable
ignored result artifacts for subsequent runs.

## Implemented and limitations

- Native home/grid, true-aspect capped-tall images, stable-ID masonry and
  viewport-plus500px overscan. Sorting still computes the entire model each
  render; mounted image nodes are bounded, layout work has not been optimized.
- Actual motion-library analytic springs animate card geometry and overlay
  dimensions, with240/24/1 baseline and240/18/1 energetic. Deal stagger and
  energetic preset, lift/hover action, arrival motion and reordering exist.
- Overlay reverses from current spring presentation; same-work reopen retains
  state. Selecting another work retains current overlay presentation and updates its
  source slot. Source artwork remains hidden through the return fade.
- Lateral pass retains outgoing thumbnail and slides/fades both artworks280ms.
  Source slot is updated to the selected work after lateral navigation.
- Progressive detail retains same-work thumbnail beneath asynchronously requested
  full art after180ms. Fade lasts100ms from the request schedule, **not decode
  completion**. A slow decode can therefore appear after the fade. No claim of
  decode-ready transition parity is made.
- Palette blends the first cached colour of visible works over approximately1s;
  it does not combine all palette swatches. Filter retains outgoing visible cards
  for100ms; optional detail blur is omitted.
- Reduced motion snaps geometry; Performance independently removes hover shadow
  underlay. Press scale.98 and independent120ms action fade are implemented; shadow is
  an inexpensive rectangular underlay rather than matched soft shadow. GNOME
  enable-animations is sampled at launch for the initial reduced-motion value;
  other desktops and runtime preference-change subscription remain gaps.
- Render callbacks stop after2seconds without interaction or active replay/stream.
  An independent executor timer handles scheduled process exit while idle.
  Scrolling positions currently share spring state with
  reordering, which can introduce spring lag during wheel scroll.

This is runnable feasibility evidence with disclosed parity gaps. It is not an
Intel UHD certification, clean timing comparison, or winner verdict. Native
pointer/keyboard feel and visual continuity still need owner/second-reviewer
hands-on inspection and further corrections before performance ranking.

The final correction pass limits Deal choreography to visible cards; overscan
mounting does not replay Deal. It retains current overlay spring presentation
when another work is selected, updates the return source after lateral navigation,
and adds press/action fade and idle scheduling. Motion-state maps can grow to the
visited corpus size, and GPUI image-cache residency has no prototype-specific
cap. These are implementation costs to correct before memory comparison.
