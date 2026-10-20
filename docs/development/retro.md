# Build retro and whole-build review — issue #15

Date: 2026-10-19
Range reviewed: `7de8b80..60f996d` plus the #15 hardening branch.
Review method: two independent axis reviews (Standards and Spec) over the
whole build, followed by a build-environment retro.

## Whole-build review

### Standards axis

Findings and disposition:

| Finding | Disposition |
|---|---|
| Audit evidence claimed no production/UI changes while carrying fixes and a stale base | Fixed in this branch (header, §4.4, §5.5). |
| A second `ImageNetworkFactory` 256 MB disk cache remained beside the single `ImageCache` | **Fixed** — removed; all art goes through `image://dekki`. |
| Zoom/login overlays had no focus trap or restore; Custom order was drag-only | Accepted as a known accessibility gap (waiver below). |
| `Controller` repeated the works/annotate/sort/reload sequence, and Keep/Show-kept omitted the sort step | **Fixed** — one `reloadArtworks()`; filters no longer drop Newest/Oldest/Views. |
| `savePage` and `handleRefreshPage` duplicate the work/link upsert | Accepted for v1; schema is shared and covered by tests. |
| QML rebuilds image source strings and hard-codes scrim colours | Accepted; cosmetic, no correctness impact. |
| Sort vocabulary is repeated as strings | Accepted; one validator now guards the core, settings still has its list. |
| Unused `ImageCache::Entry`; `deliver()` is a thin middle man | Entry removed; `deliver` left as the waiter fan-out seam. |
| UI tests have grown beyond the spec's "few seams" and use fixed waits | Accepted; the suite is the main regression net for the shell. |
| Ambient degradation threshold equalled a 60 Hz frame | **Fixed** — mean frame time must exceed 20 ms. |
| `Controller::m_downloads` is never pruned | Accepted; bounded in practice by the cache and app session. |

### Spec axis

| Finding | Disposition |
|---|---|
| Deck rename/delete/cover override, full sort set, date/AI/type/orientation/min-bookmark filters, secondary sort | **Deferred** by design/issue scope; no ticket implemented them. Recorded as remaining v1 work. |
| Sort chip was inert after per-Deck sort preservation | Accepted as a status chip; sorting is set at Deck creation or by dragging to Custom. |
| Multi-page works lacked a visible page-count badge | **Fixed** — quiet `Np` badge on grid cards. |
| OS reduced-motion was not read (only env overrides) | **Waived** — Qt 6.11 has no portable QML API; `DEKKI_MOTION` covers tests and packaging. |
| R-18 opt-in could never reveal works because crawl/refresh sent `filter=for_ios` | **Fixed** — requests use `for_android`; client-side SFW filtering remains the default. |
| Enter did not open a card (only set `selected`) | **Fixed** — Enter opens the focused card via packed geometry; covered by a UI test. |
| Interrupted older Decks stayed `indexing` forever | **Fixed** — opening an indexing Deck resumes that Deck (`resume(token, id)`). |
| Header showed the filtered count as the Deck total | **Fixed** — header shows the total and a `N shown` suffix when filters hide works. |
| A downloaded Deck stayed marked offline after refresh added works | **Fixed** — new arrivals clear the downloaded mark so the UI stops claiming a complete copy. |

## Retro — how the build went

### What worked

- **Isolated worktrees per ticket** made parallel agents possible without
  fighting over the checkout; integration was explicit rather than implicit.
- **Fake-transport and offscreen UI tests** caught real regressions cheaply:
  the delegate-under-pointer bug, the per-Deck sort regression, the dead
  Escape branches, and the R-18 filter contradiction.
- **Reviews late in the build still paid off** — the two-axis pass found
  correctness gaps that the per-ticket tests did not.
- **Package recipes are reproducible** and pinned; the Flatpak runtime commits
  and Fedora NEVRAs matched, and both formats launched headless.

### What hurt

- `qml/Main.qml` is the integration hotspot. Five tickets changed the same
  card/zoom/chrome region, producing large conflict resolutions and a
  test that clicked the hover action row instead of the art.
- **Stale evidence** accumulates quickly: the audit described a cache without
  Keep while Keep was already landing, and the package evidence predated
  several merges.
- **Late reviews** found avoidable bugs (Enter, sort drift, R-Filter) that
  earlier cross-ticket checks would have caught.
- **Packaging on a shared host** was killed twice by memory/time pressure; it
  needs a quiet host and an explicit time budget.
- Test harnesses drifted (duplicate declarations, missing image providers,
  fixed-wait assumptions).

### Actions

1. Extract stable QML components (`ArtworkCard`, `ZoomOverlay`, `DeckChrome`)
   before the next UI-heavy ticket so cards stop being a merge hotspot.
2. Run the two-axis review at the **midpoint** of a feature batch, not only at
   the end.
3. Keep one shared UI test harness helper; never hand-copy engine setup.
4. Treat benchmark/package evidence as dated artifacts: regenerate after the
   last merge and record the exact commit.
5. Add a `QT_FATAL_WARNINGS=1` CI gate for UI tests.
6. For interaction tests, click the art, not overlay chrome; assert geometry
   and names, not internal ids where possible.

## Remaining v1 gaps / waivers

- Deck rename, delete-with-purge, and cover override.
- Random / Trending / Hidden Gems / secondary sort; full filter set.
- OS-level reduced-motion integration.
- Focus trap/restore for overlays, deck-chrome tab order, live announcements,
  keyboard reordering of Custom order.
- Intel UHD frame-budget certification: **explicit hardware-floor waiver**,
  consistent with the earlier #2 waiver; llvmpipe proxies are recorded in
  `hardening-audit.md`.
