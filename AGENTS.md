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
closed). **Issue #2, the walking skeleton, is closed**: `src/` contains the
headless core and Linux adapters, `qml/` the shell, and `tests/` the fake-transport
checks. Build with CMake; commands are in `README.md`.

The core crawls a tag through resumable date windows, past Pixiv's offset cap,
de-duplicates by `illust_id`, and persists ranked works in SQLite. Decks report
**Indexing**, **Complete**, or **Partial** honestly. Issue #3, the crawler, is
closed. Validation is recorded in `docs/development/validation.md`. Direct Intel
UHD certification, an AC performance run, and a real expired-callback case were
explicitly waived by the owner to close #2. The shell is still a prototype;
downstream features and the final art-first UI are now unblocked. Issue #4
(image pipeline) is the next ticket in sequence.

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
