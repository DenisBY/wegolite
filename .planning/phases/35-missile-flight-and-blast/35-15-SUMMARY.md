---
phase: 35-missile-flight-and-blast
plan: 15
subsystem: testing
status: complete
tags: [missile, explosion, playwright, draw-calls, shader, fidelity]

requires:
  - phase: 35-missile-flight-and-blast
    provides: "launchTestMissile (35-08), stageTestBursts and missileCounts (35-22), the burst layer (35-03), the missile's tree, ends and fuse (35-09, 35-12, 35-13)"
provides:
  - "tests/e2e/missile.spec.ts: a missile's hull, blip and both ends in a real browser, and 26 pictures for the owner"
  - "Two readings of the full anarchy with four missiles in flight, within the draw-call budget"
  - "A minimum size on the screen for every sprite of the missile's burst (uMinHalfExtentPx)"
  - "FIDELITY row E-465"
affects: [35-16, 35-23]

estimate:
  tokens: 120000
  tasks: 3
actuals:
  tokens: 33913
  tasks: 3
  commits: 4
plan_head_before: cc5cdee3866b0bf479897f11c5a199f10a2bc928
plan_head_after: d77a779c1308558772445c6a6b876c854b248556

tech-stack:
  added: []
  patterns:
    - "A browser spec reads an effect from missileCounts(), never from a change of the draw calls"
    - "A minimum sprite size is applied in the vertex shader from the drawing buffer's height, as laser-shots.ts does"

key-files:
  created:
    - tests/e2e/missile.spec.ts
  modified:
    - src/render/bodies/missile-burst.ts
    - tests/render/missile-burst.test.ts
    - tests/e2e/anarchy.spec.ts
    - docs/PERFORMANCE.md
    - FIDELITY.md
    - .planning/todos/pending/2026-11-26-npc-variant-family-instancing.md
    - .planning/todos/pending/2026-11-16-ci-e2e-timeout-margins.md
    - .planning/todos/pending/2026-12-19-explosion-designs-for-later.md

key-decisions:
  - "The mockup's minimum sprite size (2.4 pixels) is back, in the vertex shader: without it the sparks blinked between neighbouring frames at 3,000 m."

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "A launched missile of each type has a hull of its own and one blip in a real browser; both kinds of end are told apart; four detonations stand at once; two missiles at one target give one detonation and one break-up"
    requirement: AI-06
    verification:
      - kind: e2e
        ref: "tests/e2e/missile.spec.ts, test-machine, d77a779c"
        status: pass
    human_judgment: false
  - id: D2
    description: "The full anarchy with four missiles in flight and both looks of the explosion stays within 80 draw calls"
    requirement: CBT-22
    verification:
      - kind: e2e
        ref: "tests/e2e/anarchy.spec.ts, test-machine, d77a779c"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every sprite of the burst is at least 2.4 pixels wide on the screen"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/render/missile-burst.test.ts, one shader material in the scene's depth"
        status: pass
    human_judgment: false
  - id: D4
    description: "The two looks of the explosion in the game, as the owner approved them in the mockup"
    requirement: CBT-22
    verification: []
    human_judgment: true
    rationale: "A look. The owner judges it at the end of the phase from the 26 pictures and in the game."

duration: 95 min
completed: 2026-12-25
---

# Phase 35 Plan 15: The missile in a real browser Summary

**A real browser draws a missile's hull, its blip and both ends of its flight; the full anarchy with four missiles in flight takes 45 of 80 draw calls; the explosion's divergence is on record as E-465.**

## Task Commits

1. **Task 1: the missile in a browser, and the minimum sprite size** - `5407c716` (test)
2. **Task 2: the anarchy with missiles in flight** - `817c6757` (test)
3. **Task 3: FIDELITY row E-465** - `46ac45e6` (docs)

After the first recorded run: `d77a779c` (test), a longer timeout for `missile.spec.ts` (Task 1).

## Remote browser runs

| Spec | Command | Commit | Counts | Exit | Last line |
|---|---|---|---|---|---|
| missile.spec.ts | `wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test missile.spec.ts --project=chromium --repeat-each=3"` | d77a779c | 21 passed, 0 failed | exit 0 | `21 passed (8.5m)`, then `exit=0 elapsed=511s snapshot=d77a779c` |
| anarchy.spec.ts | `wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test anarchy.spec.ts --project=chromium"` | d77a779c | 2 passed, 0 failed | exit 0 | `2 passed (1.3m)`, then `exit=0 elapsed=82s snapshot=d77a779c` |

**Times.** The longest single test of `missile.spec.ts` in the recorded run took 1.4 min (the pictures); the timeout is 600 s. An earlier run of the same tests at `5407c716` (21 passed, 8.9 min) took 1.7 min for it; alone it takes 1.1 min. The timeout therefore went from 600 s to 900 s in `d77a779c`: 102 s is 255 s on a CI runner (2.5 times slower, 28 %) and 450 s on the slowest one seen (4.4 times, 50 %). The anarchy test took 1.3 min, 343 s on the slowest runner, 57 % of its new 600 s. The machine was not idle: Playwright ran two tests side by side, and short checks of the plans beside this one ran in the same hour. No frame time was measured.

**The five call counts of the anarchy** (budget 80): full anarchy 42; after the kill 45; with ten pods 45; with four missiles in flight 44; with both looks as well 45. The largest triangle count is 96 805 of 250 000.

`git diff --stat d77a779c HEAD -- src tests/e2e/missile.spec.ts` prints nothing.

## The owner's pictures

26 pictures: each look at 500, 1,500 and 3,000 m, at 0.05, 0.30, 0.80 and 1.50 s, and a detonation behind and in front of a hull. They are attached to the report of the test "pictures of both looks for the owner". A copy lies on dev-host in the phase's probe directory, `oolite-probes/phase-35/35-15-pictures/` in the home directory, with two enlarged strips of neighbouring frames at 3,000 m (`sparks-3000m-without-minimum-size.png`, `sparks-3000m-with-minimum-size.png`). The look is not called approved here; the owner judges it at the end of the phase.

What I saw in them: the two looks differ at a glance at every distance. A detonation is a white flash and then a cloud wider than the ship in the way; a break-up is a small orange spot. At 3,000 m the break-up is about ten pixels wide at 1280x720, and after 0.8 s nothing of it is left to see against the bright planet. The hull hides the burst behind it.

## The minimum size of a sprite

The plan asked for a look at neighbouring frames at 3,000 m. A scratch spec (not committed) staged both looks against dark sky and took a picture every second tick. Without the floor the sparks, 3.4 m wide and thinner than a pixel there, went bright, dim and out from one picture to the next. With `uMinHalfExtentPx` 1.2, half the mockup's `MIN_SPRITE_PIXELS` of 2.4, every spark is in every picture and dims evenly. The large sprites, and everything at close range, look the same as before. This brings the port nearer to the approved mockup, which has the same floor.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The sparks blinked at a distance**
- **Found during:** Task 1, by the look that the plan asked for
- **Fix:** the plan's own fallback, `uMinHalfExtentPx`, with two tests; the module header names it
- **Files modified:** `src/render/bodies/missile-burst.ts`, `tests/render/missile-burst.test.ts`
- **Commit:** `5407c716`

### Differences from the plan's text

- **Two text counts are lower than the plan expects.** `rg -c launchTestMissile` in `missile.spec.ts` gives 2 (the plan: at least 3) and `missileCounts` gives 2 (at least 6). All launches go through one helper, `launch`, and all counts through one, `readFrame`; six of the seven tests go through them (the seventh is the positive control). No assertion compares draw calls and none reads a pixel.
- **`anarchy.spec.ts` in the command also matches `population-anarchy.spec.ts`,** so the row counts two tests. That is useful: the instancing todo's new trigger names both.
- **The fourth reading has fewer triangles than the third** (59 143 against 96 805), because the planet is behind the camera on the ring's other side. `docs/PERFORMANCE.md` says so. All of it in one view would be 48 calls.
- **The timeout of `anarchy.spec.ts` went from 480 s to 600 s,** under the plan's 60 % rule.

## Verification

All runs on the test machine.

| Check | Snapshot | Exit | Last line or counts |
|---|---|---|---|
| `verify` (lint, typecheck, content drift, unit tests with coverage, build, the browser smoke subset) | d77a779c | 0 | 631 test files passed, 1 skipped; 20 964 tests passed, 184 skipped; browser `34 passed (2.2m)`; `exit=0 elapsed=980s` |
| production smoke, `npm run test:e2e:prod` | d77a779c | 0 | `4 passed (8.1s)`, "the production bundle's test hook has no missile launch" among them |
| lint, typecheck | working tree of 46ac45e6 | 0, 0 | `All matched files use Prettier code style!` |
| `missile-burst.test.ts`, `missile-burst-tone.test.ts` and `tests/guards`, `v26-seams-tripwire.test.ts` among them (Task 1) | working tree of 5407c716 | 0 | 53 files, 900 tests passed |
| `missile-burst.test.ts`, `fidelity.test.ts` and `tests/guards` (Tasks 2 and 3) | working tree of 46ac45e6 | 0 | 53 files, 898 tests passed, 1 skipped (it needs `OOLITE_SRC`) |

Not run: `test:oolite-src`, which belongs to the phase close and checks the new excerpt against the pinned Oolite tree; the excerpt was copied from the checkout by script. No golden, twin hash or frozen run moved, and none was re-pinned. `DRAW_CALL_BUDGET` is unchanged (`git diff` of `budgets.ts` is empty).

## Known Stubs

None.

## Self-Check: PASSED

Files and commits checked: `tests/e2e/missile.spec.ts` and this file exist; `5407c716`, `817c6757`, `46ac45e6` and `d77a779c` are ancestors of HEAD.
