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

The design is settled end to end. **Qt 6 + QML is decided** (issue #1,
closed). **Issue #2, the walking skeleton, is in progress**: `src/` contains the
headless core and Linux adapters, `qml/` the shell, and `tests/` the fake-transport
checks. Build with CMake; commands are in `README.md`.

The skeleton fetches one page, ranks it by bookmarks, and persists a Deck in
SQLite. It does not claim a complete index. Live login and real IBus/Anthy
composition, a two-tag Deck, and the browser-login fallback with an invalid code
are recorded in `docs/development/validation.md`; Intel UHD hardware-floor
validation and a real expired fallback callback remain before #2 closes.
Everything downstream remains gated by #2.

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

### Triage labels

Five canonical triage roles as real GitHub labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.
