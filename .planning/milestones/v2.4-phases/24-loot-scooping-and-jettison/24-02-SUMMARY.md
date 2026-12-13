---
phase: 24-loot-scooping-and-jettison
plan: 02
subsystem: ui
tags: [f5, status-panel, template, css, fidelity, guard]

requires:
  - phase: 19
    provides: "the two-page F5 model (buildStatusModel) and the damaged-equipment rows E-165, E-169"
provides:
  - "src/ui/status-panel.ts: createStatusPanel(doc) -> { root, render(model), setPage(page) }, the one F5 renderer; it builds the two page buttons and owns their aria-pressed"
  - "index.html: <template id=\"status-panel\">, the only F5 markup; the station's status panel is an empty mount"
  - "F5 CSS scoped to the component root class .status-panel, which carries color #33ff66 and font 18px/1.7 monospace"
  - "tests/guards/status-panel-single-source.test.ts: one markup source, one renderer, page buttons built once"
  - "FIDELITY E-346 to E-352 and the PROJECT.md Key Decisions row for D-07a"
affects: [24-09]

actuals:
  tokens: 18856
  tasks: 3
  commits: 3
plan_head_before: a7808c152d6992b2dbd861e0116a96dc887cbcbb
plan_head_after: 89624aba4ee6dd45d74404973508f28335db625b

tech-stack:
  added: []
  patterns:
    - "A shared UI component cloned from one inert <template> and filled by one renderer; each mount appends the clone (station-footer.ts pattern, now for F5)"
    - "Generic #docked rules stop at a component with :not(.status-panel *); where the raised specificity would beat a later #docked .class rule, :where(:not(...)) keeps it unchanged"

key-files:
  created:
    - src/ui/status-panel.ts
    - tests/guards/status-panel-single-source.test.ts
  modified:
    - index.html
    - src/ui/station.ts
    - src/ui/station-nav.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "The docked button rules use :where(:not(.status-panel *)), not a bare :not(): a bare :not() lifts #docked button from (1,0,1) to (1,1,1) and it would then beat #docked .home-btn-refuel and #docked .home-btn-launch (1,1,0), restyling the Home buttons"
  - "A PROJECT.md Key Decisions row for D-07a was added: the FIDELITY contract test requires every divergence to quote one, and none existed"

patterns-established:
  - "createStatusPanel(doc): the only F5 renderer; a later mount (24-09's flight overlay) calls it and appends root, never copies the markup"

requirements-completed: [CBT-11]

coverage:
  - id: D1
    description: "The docked F5 renders through the shared component cloned from the one template, with unchanged nodes, page buttons and computed styles"
    requirement: CBT-11
    verification:
      - kind: e2e
        ref: "tests/e2e/station-fkeys.spec.ts, tests/e2e/station-tabs.spec.ts, tests/e2e/station.spec.ts (remote, chromium, 42 passed, no spec edit)"
        status: pass
      - kind: automated_ui
        ref: "scratch /tmp/f5-styles-2402/zz-f5-styles.spec.ts on the remote: 21 nodes x 29 computed properties, before (a7808c15) and after (112f8bfb) equal"
        status: pass
      - kind: unit
        ref: "tests/ui/station-status.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "One F5 markup source and one renderer are enforced mechanically"
    verification:
      - kind: unit
        ref: "tests/guards/status-panel-single-source.test.ts (8 cases, synthetic failing inputs per trigger)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Seven D-07a FIDELITY rows with verbatim excerpts at the pin"
    verification:
      - kind: unit
        ref: "OOLITE_SRC=/oolite tests/contract/fidelity.test.ts (24 passed, verbatim case included)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 02: The shared F5 status-panel component Summary

**The docked F5 status and manifest now renders from one `<template id="status-panel">` through one renderer, `createStatusPanel` in `src/ui/status-panel.ts`, with its CSS, its type and its two page buttons owned by the `.status-panel` root, and no measured change to the docked screen; seven D-07a FIDELITY rows (E-346 to E-352) record the F5 differences from Oolite.**

## Performance

- **Duration:** about 25 min
- **Started:** 2026-12-07T11:40Z
- **Completed:** 2026-12-07T12:10Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments

- `src/ui/status-panel.ts` exports `createStatusPanel(doc)`, which clones the template and returns `{ root, render(model), setPage(page) }`. `render` is the old `renderStatus` body unchanged in behaviour, plus `setPage(model.page)`; every model string goes in through `textContent` (T-24-05). The component builds the two page buttons from `STATUS_SUBTABS` with the station nav's old markup (`type="button"`, `tabIndex = -1`, `data-station-subtab`, label, `aria-pressed`) and sets `aria-pressed` wherever it shows a page.
- `index.html`: the whole F5 markup moved into the template under a `.status-panel` root; `[data-station-panel="status"]` is an empty mount. `src/ui/station.ts` creates the panel once, appends its root to the mount and calls `render`. `src/ui/station-nav.ts` lost the button build, `subButtons`, the `aria-pressed` sync and the `STATUS_SUBTABS` import; it keeps the mousedown guard and the click delegation, with the host resolved inside the docked mount (`[data-station-panel="status"] [data-station-subnav="status"]`).
- CSS: the nine F5 rules start at `.status-panel`; `#docked .station-equipment` is retired and merged into `.status-panel .station-status-equipment .station-equipment` (`margin: 0; padding-left: 1.2rem`); `.status-panel` carries `color: #33ff66` and `font: 18px/1.7 monospace`; `#docked h2/dl/dt/dd` take `:not(.status-panel *)` and their declarations are copied as `.status-panel` rules; `#docked button` and its hover/focus rule take `:where(:not(.status-panel *))`; the four `#docked .station-subnav button` selectors are split out of their `#chart`/`#save-load` groups with `:not(.status-panel *)`; four `.status-panel .station-subnav button` rules (base, hover, focus-visible, pressed) reproduce the old docked cascade. No rule starts with `#docked .status-panel`.
- `tests/guards/status-panel-single-source.test.ts`: fails on a second element carrying `data-status-fields`, `data-status-equipment` or `data-manifest-rows`, on one outside the template, on a `src/**/*.ts` file other than the renderer that selects them, and on one that assigns `dataset.stationSubtab` or sets `data-station-subtab`; each trigger has a synthetic failing input.
- FIDELITY E-346 to E-352 (ids assigned: E-346 heading and identity, E-347 labels without colons, E-348 equipment beside the fields and unpaged, E-349 status and manifest as two pages with a subnav, E-350 one-column cargo, E-351 no ANA next hop, E-352 no in-flight or red-alert background), each with a verbatim excerpt at 7437f22 and the PROJECT.md D-07a quote. E-165, E-169, the footer-hint row and the tab-strip row are untouched.

## Computed styles, before and after (Task 1)

Measured by a scratch Playwright spec (`/tmp/f5-styles-2402/zz-f5-styles.spec.ts`, never committed) run on the remote in the `e2e` container (Chromium, 1280x720): a new game, F5 page 1, a hover on the unpressed button, F5 page 2 with no cargo, then 1 t of Food bought on F8 and the manifest read again. 29 properties per node (font size, family, weight, line height, colour, background, all four margins and paddings, border widths, styles and colours, display, column count, grid columns, gap, opacity, letter spacing, list style, cursor, outline style). Before: snapshot `a7808c15` (base). After: snapshot `112f8bfb` (Task 1). **All 21 nodes are equal on all 29 properties (0 differences).**

| Node | font-size / family / weight | line-height | color | background | margin | padding | border (top, bottom colour) | display | grid columns | opacity | equal |
|---|---|---|---|---|---|---|---|---|---|---|---|
| heading h2 | 24px / monospace / 700 | 40.8px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 16px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 1 | yes |
| page text p | 18px / monospace / 400 | 30.6px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 18px 0px 18px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 1 | yes |
| subnav | 15px / monospace / 400 | 21px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 12px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | flex | none | 1 | yes |
| columns (page 1 block) | 18px / monospace / 400 | 26.1px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 16px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | grid | 312px 856px | 1 | yes |
| fields dl | 18px / monospace / 400 | 26.1px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | grid | 153px 135px | 1 | yes |
| field dt | 18px / monospace / 400 | 26.1px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 0.7 | yes |
| field dd | 18px / monospace / 400 | 26.1px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 1 | yes |
| equipment h3 | 18px / monospace / 400 | 26.1px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 1.6px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 0.7 | yes |
| equipment ul | 18px / monospace / 400 | 26.1px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 19.2px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 1 | yes |
| equipment li | 18px / monospace / 400 | 26.1px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | list-item | none | 1 | yes |
| page button pressed (page 1) | 15px / monospace / 700 | 21px | rgb(51, 255, 102) | rgb(10, 42, 18) | 0px 0px 0px 0px | 3.2px 9.6px 3.2px 9.6px | 1px solid rgb(51, 255, 102), 3px rgb(51, 255, 102) | block | none | 1 | yes |
| page button other (page 1) | 15px / monospace / 400 | 21px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 3.2px 9.6px 3.2px 9.6px | 1px solid rgb(47, 138, 71), 3px rgb(47, 138, 71) | block | none | 1 | yes |
| page button other, hovered | 15px / monospace / 400 | 21px | rgb(51, 255, 102) | rgb(10, 42, 18) | 0px 0px 0px 0px | 3.2px 9.6px 3.2px 9.6px | 1px solid rgb(51, 255, 102), 3px rgb(51, 255, 102) | block | none | 1 | yes |
| page 2 block | 18px / monospace / 400 | 30.6px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 16px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 1 | yes |
| manifest header | 18px / monospace / 400 | 30.6px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 8px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | flex | none | 1 | yes |
| manifest ul | 18px / monospace / 400 | 30.6px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 19.2px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 1 | yes |
| empty-manifest line (no cargo) | 18px / monospace / 400 | 30.6px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | block | none | 1 | yes |
| page button pressed (page 2) | 15px / monospace / 700 | 21px | rgb(51, 255, 102) | rgb(10, 42, 18) | 0px 0px 0px 0px | 3.2px 9.6px 3.2px 9.6px | 1px solid rgb(51, 255, 102), 3px rgb(51, 255, 102) | block | none | 1 | yes |
| page button other (page 2) | 15px / monospace / 400 | 21px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 3.2px 9.6px 3.2px 9.6px | 1px solid rgb(47, 138, 71), 3px rgb(47, 138, 71) | block | none | 1 | yes |
| manifest row (1 t Food) | 18px / monospace / 400 | 30.6px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | list-item | none | 1 | yes |
| empty-manifest line (with cargo) | 18px / monospace / 400 | 30.6px | rgb(51, 255, 102) | rgba(0, 0, 0, 0) | 0px 0px 0px 0px | 0px 0px 0px 0px | 0px none rgb(51, 255, 102), 0px rgb(51, 255, 102) | none | none | 1 | yes |

The `:focus-visible` state of the page buttons was not read (no keyboard focus reaches a `tabindex="-1"` button); its rule is a copy of the docked subnav rule, and the old `#docked button:focus-visible` declarations were all overridden by it.

## Task Commits

1. **Task 1: The docked F5 page 1 renders through the shared component cloned from one template** - `112f8bfb` (feat)
2. **Task 2: Single-source guard and the station specs as the no-visible-change net** - `e0f1ed1b` (test)
3. **Task 3: Seven FIDELITY rows for the unrecorded F5 differences (D-07a)** - `89624aba` (docs)

## Files Created/Modified

- `src/ui/status-panel.ts` - the F5 component: clone, render, setPage, page buttons
- `index.html` - the status-panel template, the empty docked mount, the `.status-panel` CSS and the re-scoped `#docked` rules
- `src/ui/station.ts` - mounts the component; `renderStatus`, its node lookups and `appendField` removed
- `src/ui/station-nav.ts` - keeps only the docked page buttons' click and mousedown wiring
- `tests/guards/status-panel-single-source.test.ts` - the single-source guard
- `FIDELITY.md` - E-346 to E-352 with excerpts
- `.planning/PROJECT.md` - the D-07a Key Decisions row

## Verification

- Local (Docker): `tests/ui/station-status.test.ts` 25 passed; `tests/guards/status-panel-single-source.test.ts` 8 passed; `OOLITE_SRC=/oolite tests/contract/fidelity.test.ts` 24 passed; typecheck clean; lint (eslint and prettier) clean.
- Remote (Chromium, snapshot `e0f1ed1b`): `station-fkeys.spec.ts`, `station-tabs.spec.ts` and `station.spec.ts` 42 passed, no spec edited (`git diff --stat` on the three specs is empty).
- Remote `verify` on `89624aba`: exit 0 in 699 s; unit suite 443 files passed (1 skipped), 14,278 tests passed (87 skipped); e2e smoke 28 passed.

## Self-Check: PASSED

- Files present: `src/ui/status-panel.ts`, `tests/guards/status-panel-single-source.test.ts`, this SUMMARY.
- Commits on this branch: `112f8bfb`, `e0f1ed1b`, `89624aba`; no file deleted by them.
- Every Task 1, 2 and 3 acceptance gate was run and passed (Task 1: 16 gates, among them `id="status-panel"` 1, `#docked (\.station-status|...)` 0, `.status-panel` rules 19, the four `:not` gates 1 each, `#docked \.station-equipment` 0, root type 2, `STATUS_SUBTABS` 3 in the panel and 0 in the nav, docked button 3, subnav split 4, component subnav 4; Task 3: `D-07a` 7 lines, `E-346` 2).

## Decisions Made

- `:where(:not(.status-panel *))` on the three `#docked button` selectors instead of a bare `:not()`: measured by listing every selector in the specificity band (1,0,1) to (1,1,1); a bare `:not()` would raise `#docked button` to (1,1,1) and `#docked button:hover` to (1,2,1), which beat `#docked .home-btn-refuel` (1,1,0) and `#docked .home-btn-launch:hover` (1,2,0) and would restyle the Home buttons. `:where()` adds no specificity, so the docked cascade outside the component is exactly as before. The `#docked h2/dl/dt/dd` rules keep the bare `:not()` the plan gates on: no `#docked .class` rule targets an h2, dl, dt or dd (`.home-sys-name` is (0,1,0) and already lost to `#docked h2`), and `#docked [data-station-panel="market"] h2` (1,1,1) still comes later and wins. The four split-out `#docked .station-subnav button` rules use the bare `:not()` too: the only `.station-subnav` in `#docked` is now inside the component, so they match nothing and their specificity cannot matter (the bare form also keeps them on one line under Prettier, which the line-based gate needs).
- The D-07a PROJECT.md row (see deviation 1).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added a PROJECT.md Key Decisions row for D-07a**
- **Found during:** Task 3
- **Issue:** `tests/contract/fidelity.test.ts` requires every divergence row to quote a PROJECT.md Key Decisions text; D-07a was recorded only in 24-CONTEXT.md, so seven divergence rows could not pass the contract test.
- **Fix:** One Key Decisions row, "Keep F5's Wegolite layout and record each difference from Oolite's status and manifest screens (owner decision 2026-12-06, Phase 24, D-07a)", appended after the last row; each of E-346 to E-352 quotes it. AGENTS.md asks for significant decisions there, and the project-wide fidelity row says a significant divergence gets its own Key Decisions row.
- **Files modified:** `.planning/PROJECT.md`
- **Verification:** the fidelity contract test, 24 passed against the pinned tree
- **Committed in:** `89624aba`

**2. [Rule 1 - Bug] `:where()` around the docked button `:not()`**
- **Found during:** Task 1
- **Issue:** the plan's literal `#docked button:not(.status-panel *)` raises the selector's specificity and would override the Home screen's refuel and launch button rules (see Decisions Made).
- **Fix:** `#docked button:where(:not(.status-panel *))`, `#docked button:hover:where(:not(.status-panel *))`, `#docked button:focus-visible:where(:not(.status-panel *))`; the plan's gate (`#docked button[^,{]*:not\(\.status-panel \*\)`, EXPECT>=3) matches all three.
- **Files modified:** `index.html`
- **Verification:** the gate (3); the 42 station specs; the before/after styles of the F5 nodes
- **Committed in:** `112f8bfb`

**3. [Rule 3 - Blocking] FIDELITY Oolite cells cite engine source, not plists**
- **Found during:** Task 3
- **Issue:** the contract test admits only `src/Core/...`, `Resources/Scripts/*.js` and shader cells, so the plan's `descriptions.plist` lines cannot be a row's Oolite cell.
- **Fix:** each row cites the engine lines that read the plist key (for example `PlayerEntity.m:7073-7080` for the colon labels, `PlayerEntity.m:7034-7042` for `status-hyperspace-system-multi`) and names the plist line in the Fidelity text. Line numbers at the pin differ slightly from the plan's: the title and centred ship name are `PlayerEntity.m:7068-7071` (plan: 7066-7068), the manifest's two columns `PlayerEntityContracts.m:1068-1079` (plan: 1060-1075, which is the header).
- **Files modified:** `FIDELITY.md`
- **Committed in:** `89624aba`

---

**Total deviations:** 3 auto-fixed (1 bug, 2 blocking).
**Impact on plan:** none on scope; all three keep the plan's intent and its gates.

## Issues Encountered

- Prettier wraps a CSS selector longer than 80 columns over several lines, which a line-based `rg` gate cannot match; the two long split-out subnav selectors were shortened (bare `:not()`, see Decisions Made) so each stays on one line.
- FIDELITY ids: E-346 to E-352 were the next free ids at this worktree's base (E-344 reserved). Another plan of this wave that also numbers "from the next free id" would collide at merge; the orchestrator should check the ids after merging.

## Known Stubs

None.

## Threat Flags

None. The component writes every model string with `textContent` (T-24-05); no new input crosses a boundary.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 24-09 can mount the in-flight F5 with `createStatusPanel(document)`, append `root` to its overlay and call `render`; the component's CSS and type need no `#docked` ancestor. The page buttons are built by the component; wiring their clicks in flight is 24-09's.
- `station-nav.ts` resolves its host inside `[data-station-panel="status"]`, so a second mount does not capture the docked wiring.

## Skills read

- `.claude/skills/typescript-best-practices/SKILL.md`
- `.claude/skills/principle-type-system-discipline/SKILL.md`
- `.claude/skills/principle-boundary-discipline/SKILL.md`
- `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`
- `.claude/skills/render-skills-pointer/SKILL.md`
- `.claude/skills/playwright-best-practices/SKILL.md` (read after the scratch style probe had run; no repository spec was written or edited, the station specs ran unchanged, and the probe already followed its rules: web-first waits on the probe, no screenshots per D-08)

---
*Phase: 24-loot-scooping-and-jettison*
*Completed: 2026-12-07*
