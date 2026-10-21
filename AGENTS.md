# Dekki

A local-first Pixiv artwork browser: complete tag indexes become Decks of
borderless full-art cards, ranked by bookmark count. Hardware floor: Intel UHD.

## Read before working

- `DESIGN.md`: product intent, constraints and deferred scope.
- `docs/design/ui-ux.md`: accepted visual direction and unresolved UI choices.
- [GitHub release spec #32](https://github.com/LyKhoris/Dekki/issues/32): release scope, architecture,
  completion criteria and validation policy; read with `gh issue view 32`.
- `README.md`: human-facing overview, not an authoritative status tracker.

## Rebuild state

The fresh Electron + React + TypeScript + Motion/Vite application is implemented
under src/. A TypeScript utility process owns SQLite, indexing and image jobs.
Linux, Windows and macOS remain first-release targets. For development/native
packaging and implementation limits read docs/development/desktop.md.

The shell build is available; live Pixiv journeys and native platform release
verification remain open on GitHub. Continue the release spec’s execution slices
from their current tickets. Treat build/package production separately from runtime evidence.
Fresh storage never imports or deletes legacy user data.

Previous tests, fixtures, benchmarks and testing reports were deleted at the
owner's request. Local comparison results are withdrawn. Use external sources in
`docs/research/` for the stack rationale. No new stack comparison campaign is
requested; future product validation scope is described in the rebuild plan.

## Starting implementation work

Query GitHub rather than relying on cached issue lists:

```sh
gh issue list --state open
gh issue view <n>
```

GitHub is authoritative for status, assignees and blockers. Take the
lowest-numbered open, unassigned `ready-for-agent` issue without open blockers,
and claim it with `gh issue edit <n> --add-assignee @me`. Work within its agreed
scope and record results in the issue. For the desktop rebuild, select from
spec #32’s execution sub-issues; the spec itself is not an implementation ticket.
Legacy closed tickets are history.

## Workflow references

- `docs/agents/issue-tracker.md`: GitHub issue/spec operations.
- `docs/agents/triage-labels.md`: configured triage roles.
- `docs/agents/domain.md`: single-context domain docs; root `GLOSSARY.md` and
  `docs/adr/` are created lazily when needed.
