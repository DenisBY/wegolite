---
phase: 25-police-legal-status-bounty-and-rating
plan: 08
subsystem: ui
tags: [law, fine, docking, home, comms, save]

requires:
  - phase: 25-police-legal-status-bounty-and-rating
    provides: "25-01: the comms root keys beyond the priority AI; 25-03: the player's fines mark and its clearing at a jump; 25-05: legalStatusLabel, and the launch that names a changed word"
provides:
  - "dockingFine(status, credits, government) in src/sim/law/fine.ts: the arithmetic of Oolite's getFined"
  - "The docked case charges a marked player directly after unloadHold(), before the render and the autosave"
  - "SessionCoreState.dockReport: the lines of the last docking, neither saved nor hashed"
  - "HomeModel.report and the home-report block above the docked Home grid"
  - "The text fined-@-credits in comms.json"
affects: [25-15, 25-16]

actuals:
  tokens: 14325
  tasks: 2
  commits: 4
plan_head_before: a1f9d577c6bdf144c9e024bee681aeccd1b13b23
plan_head_after: fa02da54f0680f13dc26dab6dadd5c6b1e6d1880

tech-stack:
  added: []
  patterns:
    - "A live region is written only when its text changed, because Home is rendered several times per docking"

key-files:
  created:
    - src/sim/law/fine.ts
    - tests/sim/law/fine.test.ts
    - tests/app/session/dock-fine.test.ts
  modified:
    - src/app/session/context.ts
    - src/app/session/event-router.ts
    - src/app/session/save-controller.ts
    - src/app/session/station-controller.ts
    - src/ui/station-model.ts
    - src/ui/docked.ts
    - index.html
    - src/content/schemas/comms.ts
    - src/content/generated/comms.json
    - src/content/generated/manifest.json
    - tools/oolite-ingest/convert/comms.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - NOTICE
    - ASSETS.md

key-decisions:
  - "The fine is reported in a block on docked Home (D-05; PROJECT.md, FIDELITY E-364)"
  - "A sentence after a fine paid in part (D-06; PROJECT.md, FIDELITY E-365)"

patterns-established:
  - "What a docking did to the player goes into ctx.core.dockReport, one paragraph per line; a launch and a Load empty it"

requirements-completed: []

coverage:
  - id: D1
    description: "The fine is 50 credits per point, double in governments 0, 1, 6 and 7; credits equal to the fine clear the status, one decicredit less leaves at least one point"
    requirement: LAW-02
    verification:
      - kind: unit
        ref: "tests/sim/law/fine.test.ts#dockingFine"
        status: pass
    human_judgment: false
  - id: D2
    description: "A marked player pays at a docking by hand or by computer, loses 24 hours, keeps the mark, and the docking save holds the paid state"
    requirement: LAW-02
    verification:
      - kind: integration
        ref: "tests/app/session/dock-fine.test.ts#the fine of a docking"
        status: pass
      - kind: unit
        ref: "tests/app/session-order.test.ts#docked with a pod and a fine due: the hold is unloaded, the fine charged, the station rendered, the autosave last (LAW-02)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The Home model holds one of Oolite's three sentences, and the second sentence when the money was short; it is empty after a launch, after a Load and for a new game"
    requirement: LAW-02
    verification:
      - kind: integration
        ref: "tests/app/session/dock-fine.test.ts#the report of a fine on docked Home (D-05, D-06)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The block stands above the Home grid, is readable at 1280 x 720 and is gone after the next launch"
    requirement: LAW-02
    verification: []
    human_judgment: true
    rationale: "No test fills the block in a page yet. The plan leaves the browser proof to 25-16, and the look needs a person."

duration: 56min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 08: The Fine of a Docking and Its Report on Home Summary

**A player marked for fines pays Oolite's `getFined` amount at docking, and docked Home shows Oolite's sentence, plus what was paid and which status is left when the money was short.**

## Performance

- **Duration:** about 56 min, with about 20 min of remote runs at the end
- **Started:** 2026-12-09T01:08Z
- **Completed:** 2026-12-09T02:04Z
- **Tasks:** 2
- **Commits:** 4 (measured from the plan's base), before this SUMMARY

`actuals.tokens` is the size of the diff without `FIDELITY.md`, divided by 4, as in 25-01, 25-03 and 25-05.

## Accomplishments

- `dockingFine` returns the fine, the part that was paid, the new credits and the new status, or undefined for a status of 0.
- The `docked` case charges it directly after `unloadHold()`. The status and the clock (+24 h) change only after the profile commit was accepted. The mark stays set (K3).
- `fined-@-credits` is compiled into `comms.json`. The router picks one of its three sentences with a UI-side random source and fills in the full fine.
- A part payment adds "You could pay only 100.0 ₢. Your legal status is still Offender." with the word after the payment.
- `ctx.core.dockReport` holds the lines. `launched` and a Load empty it. A new game starts with an empty one: a session starts once, and the game-over screen reloads the page.
- `setHome` writes one paragraph per line through `textContent` into a `role="status"` block and hides it when there is nothing to say.

## Task Commits

1. **Task 1 (tracer): the fine and the save**: `329c61fc` (failing tests), `689fd67f` (implementation, documents)
2. **Task 2: the report on Home**: `b125573b` (failing tests, and a report field that nothing fills), `fa02da54` (implementation, content, documents)

## Failing tests first

- Task 1: 20 of 104 cases failed in the first run, 3 of them only because of a fractional clock in my harness. After that fix 17 failed. The cases that expect no change passed at once and were not seen failing.
- Task 2: 15 of 504 cases failed in the first run. The launch case passed at once, so I made it check first that the report was there, and then it failed too: 11 cases in `dock-fine.test.ts` and 5 content and converter pins. The case for a new game and an unfined docking was not seen failing.
- The launch and Load cases first failed because no report existed. With the implementation in place I removed both resets for one run: exactly these two cases failed. The files were restored.
- The token property got another generator in `fa02da54`, because lint refused the first one (deviation 2). The new form was not run against the code without a report.
- Tracer gate: the four test files of Task 1 ran again on `689fd67f` (130 passed) before Task 2 changed a file.

## Checks

| Check | Where | Result |
| --- | --- | --- |
| Task 1: the fine tests, `session-order`, `hold-pods` and the guards (698 tests); typecheck; lint | local, Docker | pass |
| Task 1: FIDELITY contract against pin `7437f22` (24 tests) | local, Docker | pass |
| Task 2: contract with pin, compliance, guards, content, UI, app and converter tests, first run | local, Docker | **exit 1**: 1 of 2661 failed (deviation 3) |
| Task 2: contract with pin and compliance, after the fix (89 tests) | local, Docker | pass |
| Task 2: lint, first run | local, Docker | **exit 1**: 1 error (deviation 2) |
| Task 2: lint, after the fix | local, Docker | pass |
| Task 2: compliance, contract, `tests/app/session`, UI, content and converter tests on the final files (1804 passed, 1 skipped); typecheck; `assets:check` | local, Docker | pass |
| Full unit suite, `fa02da54` | remote | exit 0: 15,511 passed, 173 skipped |
| `verify`, `fa02da54` | remote | exit 0 (28 browser smoke tests) |

After the last local lint run only the line breaks in `NOTICE` changed; `verify` ran lint again on the commit. The smoke tests do not show the report block. `verify-full` was not run. No acceptance run was needed.

**Re-pins:** no twin hash and no debris golden moved. The content golden `tests/golden/content/comms.json` has the new text.

## FIDELITY rows

- **E-363** (new, faithful): the fine, `PlayerEntity.m:10455-10473`.
- **E-364** (new, divergence): the block instead of Oolite's report screen. It quotes the new Key Decision "The fine is reported in a block on docked Home (D-05, Phase 25)".
- **E-365** (new, divergence): the added sentence. It quotes the new Key Decision "A sentence after a fine paid in part (D-06, Phase 25)".
- Cited `src` lines in other rows were re-pointed where the code moved.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The key pattern of the comms schema allows `@`**
- **Found during:** Task 2
- **Issue:** `COMMS_KEY_PATTERN` in `src/content/schemas/comms.ts` did not accept `fined-@-credits`.
- **Fix:** The content pattern also accepts `@`, but not as the first character. The pattern of the sim (`src/sim/world/comms.ts`) is unchanged, so an NPC message still cannot name such a key.
- **Commit:** `fa02da54`

**2. [Rule 3 - Blocking] Lint refused the generator of the token property**
- **Found during:** Task 2
- **Issue:** The value of a fast-check stream has the type `any`. The commit `b125573b` has this one lint error.
- **Fix:** The property uses an array of draws.
- **Commit:** `fa02da54`

**3. [Rule 1 - Bug] The wording of E-365**
- **Found during:** Task 2
- **Issue:** The contract test wants a row to begin with "faithful" or "divergence:", and mine began with "divergence of text only:".
- **Fix:** It now begins "divergence: only the text differs."
- **Commit:** `fa02da54`

### Differences from the plan

- The plan asks to update the golden "through its own command". I found no such command, so I wrote the new entry by hand before the content was regenerated. `tests/content/ai-map.test.ts` compares the two files and passes.
- Files outside the plan's list:
  - `src/content/schemas/comms.ts`: deviation 1.
  - `src/content/generated/manifest.json`: regenerated with `comms.json`.
  - `tests/content/ai-map.test.ts`: the pinned description indexes are now 6 and 7.
  - `tests/ui/station-status.test.ts`: its `buildHomeModel` calls pass the new input.
  - `NOTICE` and `ASSETS.md`: the provenance and the hash of `comms.json`.
  - `src/sim/law/legal-status.ts`: one header comment names `fine.ts`.

## Issues Encountered

None open.

## Known Stubs

None. In ordinary play nothing sets the player's mark yet; by the plan the police do it from 25-15 on and the docking computer from 25-16 on.

## Next Phase Readiness

- 25-16 proves the block in the browser. Its selector is `[data-field="home-report"]`, with one `<p>` per line, and the block has the `hidden` attribute when it is empty.
- The fine reads `combat.markedForFines` when the `docked` event is dispatched. A roll in the sim must set the mark in the tick that posts the event, or earlier.
- `createStationFlow` takes an optional `commsRandom`, so a session test can choose the sentence. The app uses `Math.random`, so a browser spec must accept any of the three.
- The plan's human check is open until 25-16: the block above the grid, readable at 1280 x 720, gone after the next launch.
- E-363 to E-365 were the next free numbers on this branch. Plan 25-07 ran in parallel, so check for a clash at the merge. The text of E-365 also names E-363.
- LAW-02 is not marked complete: the charge is done, but nothing in play sets the mark before 25-15. I did not edit REQUIREMENTS.md, STATE.md or ROADMAP.md.

## Self-Check: PASSED

All three created files exist, all four commits are in the branch, no tracked file was deleted, and every count criterion of the two tasks was run and met.
