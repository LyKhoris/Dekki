# Dekki

A native Linux app that indexes a Pixiv tag completely and presents it as a
**Deck**: borderless full-art cards in a masonry grid, ranked by bookmark count,
with the app's colour derived from the art on screen. Local-first; no server.

**Hardware floor: Intel UHD integrated graphics.** Performance is a first-class
constraint, not a follow-up — motion and theming degrade gracefully rather than
missing frame budget.

## Read before working

| Question | Source |
|---|---|
| *Why* is it built this way? | `DESIGN.md` — locked decisions, standing constraints, deferred-by-design list |
| *What* exactly is being built? | `.scratch/dekki-build/spec.md` — user stories, implementation and testing decisions |
| Where does work live? | GitHub issues on `LyKhoris/Dekki` — see `docs/agents/issue-tracker.md` |

`README.md` is the human-facing overview and restates this material; treat it as
a summary, not a source.

## Current state

**Animation/runtime comparison:** when resuming the stack review or working on
the comparison prototypes, first read
`docs/prototypes/animation-comparison/RESUME.md`, then its accepted `SPEC.md` and
`CONTRACT.md`. The owner reopened the runtime choice and approved independent
Qt Quick, Flutter, React/Motion (Electron/Tauri), and GPUI prototypes. Work lives
on `prototype/animation-comparison`; GitHub #18 and its children track execution.
The catalog is `docs/research/animation-reference-catalog-2026.md`. No replacement
stack is selected; production remains unchanged while prototypes are evaluated.

The historical v1 implementation uses **Qt 6 + QML**. `src/` contains the
headless core and Linux adapters, `qml/` the shell, and `tests/` the fake-transport
checks. Build with CMake; commands are in `README.md`.

The core crawls a tag through resumable date windows, past Pixiv's offset cap,
de-duplicates by `illust_id`, and persists ranked works in SQLite. Decks report
**Indexing**, **Complete**, or **Partial** honestly. Images flow through a
render-sized, LRU-capped disk cache (`ImageCache`) with palettes stored once per
work; the QML shell requests them through `image://dekki/<kind>/<id>`. The shell
now follows the art-first frame: floating Home cover tiles, full-bleed Deck view
with auto-hiding overlay chrome, dark-first colour, and an in-Deck R-18 filter.
Settled Decks catch up shallowly on open and on launch, new arrivals carry a NEW
badge, and cards stream into ranked order while indexing. Ambient colour is
blended from cached artwork palettes on a settle timer and degrades to an
accent-only fallback. The ticketed v1 scope is complete: virtualized masonry with
Custom order, zoom with pages and progressive full art, the Deal/lateral pass,
actions/Keep/⌘K, offline Deck downloads, settings/onboarding, and pinned
Flatpak/AppImage recipes. Known limits and waivers (no Intel UHD certification,
best-effort autocomplete counts, deferred full sort/filter set and Deck
rename/delete/cover override) are recorded in `docs/development/retro.md`. Test
and measurement evidence lives in `docs/development/validation.md`; issue state,
assignees, and blockers live only on GitHub.

## Starting work

Read `DESIGN.md`, `.scratch/dekki-build/spec.md`, `README.md`, and
`docs/development/validation.md`. Then query GitHub; never rely on a cached
issue list:

```sh
gh issue list --state open
gh issue view <n>
```

Take the lowest-numbered open, unassigned, `ready-for-agent` issue with no open
blockers. If it blocks other work, say so in the first update. Claim it with
`gh issue edit <n> --add-assignee @me`, work test-first, record evidence in
`docs/development/validation.md`, comment with the result, and close it.

The art-first shell issue is a cross-cutting frame and should be taken
immediately after the image pipeline (#4), before other UI tickets.

## Spikes

Both spikes measure one shared 5,000-image corpus, which is **generated, not
committed**. Run the generator before either spike:

```sh
python3 .scratch/dekki-build/gen_assets.py
```

Per-spike build and run commands are under "Building" in `README.md`.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in `LyKhoris/Dekki`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

**GitHub is the authoritative status.** A new session should run
`gh issue list --state open` and inspect each frontier issue's `blocked-by`
summary; the "Current state" section above is only a handoff snapshot and can
lag. Closed issues carry the validation comment. Open, unassigned issues with
`ready-for-agent`, no open blockers, and no assignee are the available frontier;
assignment is the claim.

### Triage labels

Five canonical triage roles as real GitHub labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.
