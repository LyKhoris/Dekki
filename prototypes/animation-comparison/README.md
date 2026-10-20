# Dekki animation comparison — PROTOTYPE

Five native launch targets explore four UI stacks. Production Dekki is unchanged.
The question is whether each stack makes Dekki's intended motion practical and
smooth, including interruption, live arrivals and a large artwork collection.
These are matching test scenes, not proposed final app designs.

## Launch

From the repository root, generate the shared synthetic artwork once (about
830 MB; Python 3 and Pillow required):

```sh
python3 prototypes/animation-comparison/run.py prepare
```

Then launch one candidate at a time:

```sh
python3 prototypes/animation-comparison/run.py qt
python3 prototypes/animation-comparison/run.py flutter
python3 prototypes/animation-comparison/run.py electron
python3 prototypes/animation-comparison/run.py tauri
python3 prototypes/animation-comparison/run.py gpui
```

Each command builds a release executable if needed and opens a desktop window.
First builds need toolchains and dependencies; see the candidate README:
[Qt](qt/README.md), [Flutter](flutter/README.md),
[Electron/Tauri](web/README.md), [GPUI](gpui/README.md).
The launcher imports display-session variables from the current user's systemd
environment when the shell lacks them. Run within a graphical Linux session.
Use `--count 60` for a light scene. Default is the 5,000-entry corpus, with 4,500
initial works and a reserve for arrivals. No Pixiv account or production data is
used. The web hosts use a temporary loopback asset server, not a hosted service.

## Try the same sequence

1. Click **Open Deck**, then **Deal**. Move over cards and press/release one.
2. Click **Stream** and scroll while new works enter ranked order.
3. Click a card. Press **Esc** partway through its enlargement, then **Z** to
   reopen it. Repeat quickly and try another card. Look for jumps, duplicated
   artwork, stretching and delayed input.
4. Use **Previous/Next**, then **Back**. Try **Filter** and **Shuffle**.
5. Enable **Energetic** and repeat. Separately try **Reduced motion** and
   **Performance**. These switches answer different questions.
6. Click **Reset**, then **Stress** for the scripted replay. Leave the window
   visible and unobscured. Close it before launching the next candidate.

Shortcuts: D deal, S stream, R shuffle, F filter, Z zoom, P/N previous/next,
Esc back, X stress, 0 reset, V energetic. The toolbar is a comparison control
surface; its stock appearance is not a proposed visual identity.

Record observations before looking at implementation notes. For each candidate,
write whether motion feels responsive, where it hitches, whether interruption
stays continuous, and which effect you prefer. A candidate with missing effects
has a lighter workload: consult its RESULTS before comparing smoothness.

## Repeatable logs and resource sampling

```sh
python3 prototypes/animation-comparison/run.py qt --autorun --seconds 20 --log /tmp/dekki-qt.jsonl
python3 prototypes/animation-comparison/measure.py qt flutter electron tauri gpui --count 5000 --seconds 20 --runs 3 --skip-build
```

The second command requires Python `psutil`. It runs candidates serially and
rotates their order between repetitions. Raw events, console output, sampled
process-tree CPU/RSS/PSS, host information and summaries go to the ignored
`results/raw/` directory. It does not control GPU selection, compositor sizing,
other applications, focus, power mode or cache state. Inspect those conditions
before interpreting the output. The `--skip-build` flag requires already-built binaries. Build all candidates first to keep compilation
out of a timing run. Restarting an app does not clear the OS disk cache.

Toolkit callbacks, Flutter build/raster timings and actual display presentation
are different measurements. No callback count here establishes physical FPS,
input latency or Intel UHD suitability. Compare matching actual content viewport,
scale, effects, GPU and workload; record video separately from clean timings.

## Evidence and decisions

Each candidate has `EFFORT.md` (supplied primitives, custom work, friction and
revision effort) and `RESULTS.md` (actual checks and known gaps). Shared review:
[comparison evidence](../../docs/prototypes/animation-comparison/EVIDENCE.md).
Accepted scope and exact choreography:
[SPEC](../../docs/prototypes/animation-comparison/SPEC.md),
[CONTRACT](../../docs/prototypes/animation-comparison/CONTRACT.md).
Research remains in the
[reference catalog](../../docs/research/animation-reference-catalog-2026.md).

No replacement runtime is selected. Hands-on owner review and Intel UHD
measurement remain separate from launch/build verification.
