# UI/UX polish milestone — plan

Status: **proposed, awaiting owner approval.**

This replaces the "Recommended approach" section of the 2026-10-19 handoff.
Read `DESIGN.md`, the build spec, `retro.md`, and `validation.md` first; this
document assumes their vocabulary and does not restate them.

## 1. Diagnosis

The shell is a functional prototype, not because individual widgets are ugly,
but because six layers are missing:

1. **No token layer.** Colours, type sizes, radii, spacing, and motion are
   literals scattered through `Main.qml`; light mode is a handful of inverted
   greys rather than a designed scheme.
2. **No material model.** Cards and Deck tiles have no shadow, edge highlight,
   or hover lift; chrome has no surface of its own. Art, controls, and
   background all sit on the same plane.
3. **No composition.** Home scatters three controls around a centred `Flow` in
   an otherwise empty field. Nothing establishes library → Deck hierarchy.
4. **No loading states.** A thumbnail with no pixels is a blank rectangle, which
   reads as broken. Home has an empty state but no loading state.
5. **No legibility contract for chrome.** Header text, window controls, and
   badges sit directly on arbitrary art with only a weak gradient.
6. **No interactive sort.** The sort chip is a read-only status pill for a
   control the design says should be a chip row.

The structural cause is also the merge hotspot: `qml/Main.qml` is ~1,900 lines
with four inline components. Retro action #1 is to extract stable components
before the next UI-heavy ticket. This milestone does that as a prefactor.

## 2. Skill route

Working from ask-matt's map:

- This is a **working directory**, and the visual questions cannot be settled in
  conversation. Take the main flow's **prototype detour** first.
- **`/prototype`** (UI branch) answers *what should this look like* with
  throwaway QML variants. QML, not HTML: real Inter rendering, real Qt effects,
  real art, and the same GPU path the product ships.
- **`/to-spec`** encodes the chosen direction, tokens, component interfaces, and
  testing seams.
- **`/to-tickets`** cuts tracer-bullet tickets with blocking edges.
- **`/implement`** per ticket, driving **`/tdd`** for each behaviour, then
  **`/code-review`** (Standards + Spec) before merge.
- **`/codebase-design`** supplies the vocabulary for the component extraction
  and the QML module seam.
- **`/writing-for-agents`** if we add a durable `ui-system.md` for the tokens
  and component contracts.

Deliberately **not** using:

- `/gnome-design` — Dekki has a custom identity.
- `/wayfinder` — the destination is visible; this is not a foggy effort.
- `/grilling` — `DESIGN.md` settles the product decisions. The open questions
  are visual and are cheaper to answer by looking at variants.

## 3. Phase 0 — the polish prototype

A throwaway target, `dekki-prototype`, built from a `prototype/ui-polish`
branch. It uses the generated 5,000-image corpus and fake transport only. No
credentials, no real library, no committed adult artwork.

It must show, switchable with `V` and independent of the scheme toggle (`L`):

- **Three structurally different Home compositions**, not three colourways:
  - **Shelf** — a centred, generously spaced shelf of large Deck tiles; the
    ambient wash does the spatial work.
  - **Library grid** — top-aligned responsive grid with a real header row,
    larger gutters, and a quiet "new Deck" affordance at the end.
  - **Deck rows** — a centred vertical list of wide deck-box rows (cover left,
    name/count/status right); denser, calmer, less gallery-like.
- **Three Deck compositions**:
  - **Gallery** — clear gutters, soft shadow, cards as objects on a neutral
    field.
  - **Immersive** — tight gutters, hairline edge, art dominates, chrome as a
    floating capsule.
  - **Salon** — wider asymmetric gutters, edge highlight, a stronger top rail.
- **Two zoom treatments**: a framed print on a bloomed field, and a nearly
  edge-to-edge frame with floating chrome.
- Both schemes, at 720, 1220, and 1440 wide.

The prototype also answers these specific questions:

- Do Deck tiles keep a uniform cover crop, or true aspect ratios?
- Do card shadows use a pre-rendered 9-slice asset, a cached `MultiEffect`, or
  hairline-only edges at rest? Measure all three on llvmpipe.
- Does Home need a visible library heading and sort row, or does the search
  carry enough hierarchy on its own?
- Are chrome and window controls a translucent capsule, a gradient scrim, or
  both?
- Is the ambient wash strong enough to justify the empty space, or should Home
  become denser?
- Should the sort chip become a menu, or stay a status label until the sort set
  is complete? **Recommendation: make the five existing sorts work now.**

**Exit criterion:** the owner names a winner (or a hybrid) per surface and the
verdict is recorded in the prototype issue. The prototype code stays on the
throwaway branch; main receives only the decision.

## 4. Design-system direction (starting hypotheses, not locked)

The prototype decides the final values. These are the defaults it should test.

### Tokens

A `Dekki.UI` QML module with a `Theme` singleton. Light and dark are designed
independently from the same roles, never one inverted into the other.

Roles: `base`, `surface`, `raised`, `sunken`, `ink`, `muted`, `faint`,
`hairline`, `edgeHighlight`, `scrim`, `accent` (ambient-derived with a neutral
fallback), plus status colours for Complete / Partial / Indexing.

Starting dark: base `#0B0B0C`, surface `#131315`, ink `#F2F2F3`, muted
`#9A9A9F`, hairline `rgba(255,255,255,0.08)`.
Starting light: base `#F5F5F5`, surface `#FFFFFF`, ink `#171718`, muted
`#5F5F64`, hairline `rgba(0,0,0,0.08)`.

Type ramp (Inter, tabular figures for all counts):

| Role | Size / line | Weight |
|---|---|---|
| Display | 30 / 36 | Semibold, tracking −0.02em |
| Title | 17 / 22 | Semibold |
| Heading | 15 / 20 | Medium |
| Body | 13 / 19 | Regular |
| Meta | 11 / 15 | Medium |
| Badge | 9 / 11 | Semibold, tracking +0.06em |

Spacing: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64.
Radii: 4 (badge) · 8 (control) · 12 (card, tile) · 16 (overlay).

Motion: fast 120 ms (hover), base 180 ms (chrome), lift 220 ms, zoom 260 ms.
Easing `OutCubic` / `InOutQuad`; no overshoot, no bounce, no 3D. Reduced motion
skips travel and keeps a short crossfade, as today.

### Material

- Card elevation 1 at rest: 1 px hairline + soft, low-opacity shadow.
- Hover: 2 px lift and one elevation step, no scale.
- **Shadow implementation:** a pre-rendered 9-slice `BorderImage` per scheme is
  the default. A cached `MultiEffect` is only acceptable if the prototype's
  llvmpipe measurement proves it is free. No live blur per card, ever.
- Chrome surface: translucent base + hairline + subtle gradient. No live
  backdrop blur outside the zoom's single-work bloom.

### Icons

No icon set exists. Adopt a small local Lucide subset (ISC) at 16/18 px,
1.5 px stroke: back, search, sort, pin, keep, download, copy, close, minimize,
maximize, chevron. Record the licence beside the font licence. This removes the
`− □ ×`, `★ ☆`, and `↕` glyph mix.

### Loading and empty states

- A shared `Skeleton` component: neutral block, hairline edge, and **one**
  animation driving all visible skeletons via a shared progress value. Static
  is acceptable if the shared pulse is not free.
- Thumbnail art fades over the skeleton; errors show a quiet icon + "Preview
  unavailable", never a blank rectangle.
- Home: loading (first library read), empty (no Decks), and message/error are
  three distinct states.
- Deck: indexing/empty, filtered-to-zero ("No works match" + clear filters),
  and offline/paused are distinct.

## 5. Ticket graph

Numbers are illustrative; GitHub assigns them. Edges are native GitHub
dependencies. The frontend is a **prefactor first**, then screen slices.

```
T1 prototype
  └─ T2 tokens + components + visual harness
       ├─ T3 Home recomposition
       ├─ T4 Deck card material
       │    └─ T5 Deck chrome + sort + filters
       └─ T6 Zoom + focus
            └─ T7 light mode + visual QA + perf evidence
```

### T1 — Prototype the polish direction

**Blocked by:** none.

Deliver the throwaway prototype described in §3. Acceptance: 3 Home + 3 Deck +
2 Zoom variants, both schemes, keyboard switcher, generated corpus, screenshots
saved for the owner; verdict recorded; no production QML changes beyond the
throwaway target.

### T2 — Design tokens, component extraction, visual harness

**Blocked by:** T1.

Introduce the `Dekki.UI` module: `Theme`, `QuietButton`, `Chip`, `StatusBadge`,
`WindowControls`, `Skeleton`, and extract `ArtworkCard`, `DeckTile`,
`DeckChrome`, `ZoomOverlay` from `Main.qml` with wide, data-only interfaces (no
controller access inside the components). Add `DEKKI_SCHEME` as a dev/test
override. Extend `visual_probe` into a scenario matrix (Home / Deck / Zoom ×
empty / loading / populated / filtered × light / dark × 720 / 1220 / 1440) that
saves PNGs.

Acceptance: existing suites green, `QT_FATAL_WARNINGS=1` clean, `Main.qml`
substantially smaller, no intended visual change beyond token codification,
screenshot matrix produced, component interfaces documented in
`docs/development/ui-system.md`.

### T3 — Home: library-first composition

**Blocked by:** T2.

Implement the minimal Home settled in `docs/design/ui-ux.md`: a vertically
centred row of large, rounded, softly shadowed Deck tiles with no persistent
chrome. No wordmark, library label, count, sort, search field, status line,
shortcut hints, theme toggle, or persistent window controls. The Deck name is
centred on the cover only on hover. Window controls live on the global top-edge
hover overlay. Search is invoked (⌘K / `/`), not persistent. Design the empty
and loading states without adding normal-case chrome.

Acceptance: 1, 3, and 12 Decks; 720 / 1220 / 1440; both schemes; centred
horizontally and vertically; hover-only centred title; keyboard focus ring;
window controls appear only near the top edge; empty and loading states use
art or a designed absence of art, not a toolbar.

### T4 — Deck cards: material, thumbnails, badges, actions

**Blocked by:** T2.

Implement the winning Deck composition. Card radius/gutter/shadow/lift, focus
ring, skeleton-to-art fade, error placeholder, the NEW / pages / tall badge
family, and the hover action row (bookmark count + Open on Pixiv · Keep ·
Download · Copy link). Preserve true aspect ratio, tall capping, drag-to-Custom,
and live-arrival highlight.

Acceptance: 30 and 5,000 works; skeleton visible before the first thumbnail;
keyboard-reachable actions; drag still switches to Custom; both schemes; no
cropped art; frame budget held.

### T5 — Deck chrome, sort, filters

**Blocked by:** T4.

Implement the winning chrome: back, title, tag combination, count/status/new
line, window controls on a guaranteed-contrast surface, and a top scrim that
holds on white and busy art. Replace the read-only sort pill with a menu for
the five supported sorts (Popular · Newest · Oldest · Views · Custom), persisted
per Deck. Restyle the filter chips and the offline download progress. Add the
filtered-to-zero state.

Acceptance: legible over white, black, and busy art in both schemes; chrome
auto-hides and returns on scroll/hover; sort changes order and survives
reopening; filter chips have a clear active state; empty-after-filter has a
clear-filter action.

### T6 — Zoom and focus

**Blocked by:** T2.

Implement the winning zoom treatment. Frame material and scrim typography
(title, artist + avatar, tags), page affordance when `pages > 1`, and the
existing lateral pass. Add the missing focus trap/restore: `Tab` stays inside
the overlay, `Esc`/click-outside restores focus to the originating card, and
keyboard work/page navigation keeps working.

Acceptance: open/close returns focus; hjkl and arrows unchanged; page indicator
appears only when useful; contrast holds; both schemes; reduced motion still
skips travel.

### T7 — Light mode, accessibility, visual QA, evidence

**Blocked by:** T3, T5, T6.

Full contrast audit (body ≥ 4.5:1, large ≥ 3:1, focus ≥ 3:1), a review of the
entire screenshot matrix on a real display in both schemes, reduced-motion
pass, and a performance run: 5,000-work scroll and Home on Xvfb + llvmpipe,
both schemes, ambient full and accent-only. Record numbers and screenshots in
`validation.md`; update the remaining-gaps list in `retro.md`.

Acceptance: matrix reviewed and signed off; no contrast failures; p99 frame
interval ≤ 16.67 ms on the software path; no regression worse than 10 % against
the pre-polish baseline; `QT_FATAL_WARNINGS=1`; generated corpus only in git.

## 6. Testing and evidence

- **Behaviour, not pixels.** `ui_test` keeps asserting external behaviour:
  skeleton visible until ready, filtered-to-zero state, sort order and
  persistence, focus restore/trap, chrome auto-hide, action-row reachability.
- **Sort persistence** also gets a `core_test` at the Deck store seam.
- **Token contrast** gets a deterministic test: load `Theme`, compute WCAG
  ratios for the used pairs (ink/base, muted/base, ink/surface, muted/surface,
  ink/scrim, focus/base) in both schemes.
- **Screenshots** are review artifacts, not brittle pixel diffs. The matrix is
  produced from the generated corpus; no real-library screenshots enter git.
- **Performance** uses `scroll_bench` and `visual_probe` on llvmpipe, compared
  against the pre-polish commit recorded in the ticket.

## 7. Non-goals

- Deck rename, delete-with-purge, cover override.
- Random / Trending / Hidden Gems, secondary sort, the full date/AI/type/
  orientation/min-bookmark filter set.
- OS-level reduced-motion integration (still waived).
- Intel UHD certification (hardware unavailable; software proxy remains).
- New themes; per-Deck settings; sidebar; multi-window; 3D; game mechanics.
- The release licence decision and `v0.1.0` / Flathub decisions. These stay with
  the owner and are not part of polish.

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Another blind rewrite of `Main.qml` | Prototype gate; T2 extraction before screen slices; sequential Deck tickets. |
| Merge hotspot returns | Data-only component interfaces; screen tickets land in separate files; one UI-heavy ticket per worktree. |
| Shadows/blur blow the iGPU budget | Pre-rendered 9-slice shadows; no per-card live blur; llvmpipe gate. |
| Skeleton shimmer becomes noise or cost | One shared animation; static skeleton allowed. |
| Light mode regresses to "dark inverted" | Independent scheme tokens; contrast test; full screenshot matrix. |
| Polish scope creeps into deferred features | §7 is explicit; sort is the only functional addition, limited to existing sorts. |
| Sensitive real library leaks into git | Generated corpus only; `visual_probe` uses the fake transport. |

## 9. Decisions for the owner

1. **Prototype first?** Recommended. The alternative is to start at T2 from the
   handoff's observations; that is faster but risks a second blind pass.
2. **Ticket granularity:** seven tickets, prefactor first, then screen slices.
3. **Sort:** make the five existing sorts interactive now, or keep the pill as a
   status label and defer the menu with the rest of the sort set?
4. **Icons:** adopt the Lucide subset, or keep typographic glyphs for v1?
5. **Release blockers:** licence choice and whether to tag `v0.1.0` after
   polish (separate from this milestone).
