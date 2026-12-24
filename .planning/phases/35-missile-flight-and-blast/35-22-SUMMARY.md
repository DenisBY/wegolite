---
phase: 35-missile-flight-and-blast
plan: 22
subsystem: testing
status: complete
tags: [missile, explosion, test-hook, build-define, shader, playwright]

requires:
  - phase: 35-missile-flight-and-blast
    provides: "addMissileBurst, loadMissileBurst and missileBurstCounts (35-03), the seam and its define (35-08), the missile contact kind (35-18), the drain in resolveShots (35-07)"
provides:
  - "stageTestBursts(look, offsets) on the ?test=1 hook of the test bundles: up to eight real bursts before the player"
  - "missileCounts() on the same hook: live missiles, drawn hulls of each type, live bursts of each look"
  - "NpcLayer.drawnCount(specKey)"
  - "The first compile of the burst's shader by a browser inside the game, as a repeatable spec"
affects: [35-15, 35-23]

estimate:
  tokens: 95000
  tasks: 2
actuals:
  tokens: 12219
  tasks: 2
  commits: 3
plan_head_before: f2ff497ca8028390abf02ed09156dbce90b937f7
plan_head_after: cc0a0d57d135045a57744d9d7dc2282bdd9a36d9

tech-stack:
  added: []
  patterns:
    - "A browser spec proves a shader by a console without errors and by a draw call that ends with the effect"

key-files:
  created:
    - tests/e2e/missile-stage.spec.ts
  modified:
    - src/app/session/missile-launch-seam.ts
    - src/app/session/probe-publisher.ts
    - src/app/probe.ts
    - src/render/bodies/npc-ships.ts
    - tests/render/npc-ships.test.ts
    - tests/app/session/missile-launch-seam.test.ts
    - tests/app/session/probe-publisher.test.ts
    - tests/app/probe-shape-compare.test.ts
    - tests/fixtures/probe-shape.json
    - tests/app/dispose.test.ts
    - tests/guards/missile-launch-seam.test.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/e2e-prod/production-smoke.spec.ts

key-decisions:
  - "missileCounts needs a world and a scene but no flight, and taints nothing: it only reads, like worldHash."

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "A browser test stages up to eight real bursts of either look at places in the ship's axes, all or none"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/app/session/missile-launch-seam.test.ts, stageBurstsForTest"
        status: pass
      - kind: e2e
        ref: "tests/e2e/missile-stage.spec.ts, test-machine, cc0a0d57"
        status: pass
    human_judgment: false
  - id: D2
    description: "A browser test reads the live missiles, the drawn hulls of each type and the live bursts of each look"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/app/session/missile-launch-seam.test.ts, countMissilesForTest; tests/render/npc-ships.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Both looks compile and draw in a real browser without a console error"
    requirement: CBT-22
    verification:
      - kind: e2e
        ref: "tests/e2e/missile-stage.spec.ts, test-machine, cc0a0d57"
        status: pass
    human_judgment: false
  - id: D4
    description: "The production bundle has none of the three members"
    requirement: CBT-22
    verification:
      - kind: e2e
        ref: "tests/e2e-prod/production-smoke.spec.ts, test-machine, cc0a0d57"
        status: pass
      - kind: unit
        ref: "tests/guards/missile-launch-seam.test.ts"
        status: pass
    human_judgment: false

duration: 1h 46min
completed: 2026-12-25
---

# Phase 35 Plan 22: Staged bursts and counts Summary

## Remote browser runs

| spec | command | commit | counts | exit status | last line |
| --- | --- | --- | --- | --- | --- |
| missile-stage.spec.ts | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test missile-stage.spec.ts --project=chromium --repeat-each=3"` | cc0a0d57 | 3 passed, 0 failed | exit 0 | `exit=0 elapsed=66s snapshot=cc0a0d57` |
| production-smoke.spec.ts | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run test:e2e:prod"` | cc0a0d57 | 4 passed, 0 failed | exit 0 | `exit=0 elapsed=10s snapshot=cc0a0d57` |

**A browser test can stage real Fireball bursts and count missiles, hulls and bursts, and a real browser has compiled and drawn both looks without an error**

## Performance

- **Duration:** 1h 46min, much of it waiting for the test machine's queue
- **Started:** 2026-12-24T21:37:52Z
- **Tasks:** 2
- **Files:** 14 (1 new)
- **`$START`:** `f2ff497ca8028390abf02ed09156dbce90b937f7`

## Accomplishments

- `stageTestBursts("detonation", [[0, 0, 600]])` draws a burst 600 m along the player's nose through `addMissileBurst` of the scene. All arguments are checked first, so one bad place stages nothing. An empty list only requests the textures.
- `missileCounts()` answers `{ live, standardHulls, hardenedHulls, detonations, breakups }`, or null without a world or a scene.
- Neither member changes the world's hash, and no id crosses the hook.
- The burst's shader needed no fix, so `missile-burst.ts` and its test have no diff.

## Task Commits

1. **Task 1: staged bursts and counts on the test hook** - `372675a6` (feat)
2. **Task 2: the guard, the production check and the first compiled shader** - `1a29dd21` (test), `cc0a0d57` (test, the spec's time bound)

## Verification

All commands ran on test-machine.

| Check | Tree | Exit | Last result |
| --- | --- | --- | --- |
| Task 1's test files and all of `tests/guards` | before `372675a6` | 0 | 57 files, 1,130 tests passed |
| Task 1 typecheck, lint | `372675a6` | 0 | typecheck silent; "All matched files use Prettier code style!" |
| `tests/guards`, `missile-burst.test.ts`, `explosion-layer.test.ts` | `cc0a0d57` | 0 | 53 files, 941 tests passed |
| Task 2 lint, typecheck | `cc0a0d57` | 0 | "All matched files use Prettier code style!"; typecheck silent |
| `verify` | snapshot `1a29dd21` | 0 | unit 20,737 passed, 184 skipped; browser 34 passed, `probe-shape.spec.ts` among them; `exit=0 elapsed=975s` |

- The plan's `<automated>` chains were run in parts, not as one command.
- After the first Task 1 run, `probe.ts` changed one type (`MissileBurstLook` imported, not restated). Typecheck and lint ran again on it, and the later runs cover the rest.
- **`verify` was not repeated at `cc0a0d57`.** That commit changes only `missile-stage.spec.ts`, which `verify` lints and typechecks but does not run; both ran again.

Acceptance criteria: the `rg` counts are 2 (`drawnCount`), 4 (fixture), 2 (production smoke) and 7 (`missileCounts` in the spec); the id search in the seam prints nothing; the seam test compares the whole argument list of `addMissileBurst` for a turned player. `git diff f2ff497c HEAD` is empty for `tests/golden`, `tests/oracles`, `tests/acceptance` and `tests/measure`.

**The checks can fail.**

- An undeclared name put into the fragment shader by hand made the browser spec fail with `THREE.WebGLProgram: Shader Error` and the shader's log.
- `missileCounts` registered in `probe.ts` without the define made the guard fail with file and line.
- Both edits were undone.

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit.

- **Task 1 RED:** against stubs that return false or zeros, 26 tests failed on their assertions. I read the report but did not run it through `check tdd-red-evidence`.
- **Task 2:** guard and spec were written after the code they check; the two broken trees above show that they can fail.

## Deviations from Plan

**1. [Rule 3 - Blocking] A file outside the plan's list: `tests/guards/dead-mode-gates.test.ts`**
- **Issue:** it pins every comparison with a flight mode, and `stageTestBursts` adds one ("only in flight").
- **Fix:** 7 became 8, with a review note, as in plan 35-08. It is a review list, not a golden (D-10).
- **Commit:** `372675a6`

**2. The guard's row for `resolveShots` allows `shorten` only.** Plan 35-08 had allowed `read` too, but plan 35-07 only empties the queue there, and a required row must find each of its operations.

**3. One rule more in the guard.** A function of the seam may be named only by the seam and by `probe-publisher.ts`. The import rule alone would miss a second caller that gets the function another way.

**4. The spec also compares draw calls.** The counts say that a burst is live, not that its mesh was rendered. The frame with the bursts must cost more calls than the frame after them.

**5. The time bound was corrected.** `1a29dd21` had 960 s, from 126 s measured while the test machine was busy. The queued run took 34 s, so the bound is now 300 s: 28 % at CI's median ratio of 2.5, 50 % at its slowest of 4.4.

## Issues Encountered

None open.

## Known Stubs

None.

## Next Phase Readiness

- **35-15, 35-23.** Step or draw a frame before reading `missileCounts()`: `live` is of now, the other four are of the last frame.
- Offsets are `[right, up, ahead]` in metres, at most 10,000 each, at most eight per call. The layer holds eight bursts in all, so a ninth live one replaces the oldest.
- A refused call warns with the launch's text, which the console guard of the browser specs reports.
- The positive control for `MISSILE_LAUNCH_SEAM_INVALID` in the test bundle is still to come in plan 35-15.

## Self-Check: PASSED
