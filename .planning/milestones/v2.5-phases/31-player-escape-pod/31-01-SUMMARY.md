---
phase: 31-player-escape-pod
plan: 01
subsystem: session
tags: [save-controller, laser-shots, docking, render, cleanup]

requires:
  - phase: 29
    provides: "ExplosionLayer.clear() on the docked arm, the model for the shot layer"
provides:
  - "SaveControllerDeps without the unused syncEconomyProbe member (FOUND-22)"
  - "LaserShotLayer.clear(), called by the docked arm of createWorldLifecycleFlow"
affects: [31-06]

actuals:
  tokens: 5000
  tasks: 2
  commits: 2
plan_head_before: 1d4b84fc3c9f26648f59cb7f0dee6d4af57c9f60
plan_head_after: 9f1582ecdf33b4fa607504797ac484eec978e50a

tech-stack:
  added: []
  patterns: ["a render layer that expires by the flight clock gets a clear() called on the docked event"]

key-files:
  created: []
  modified:
    - src/app/session/save-controller.ts
    - src/app/game-session.ts
    - src/render/bodies/laser-shots.ts
    - src/app/session/event-router.ts
    - tests/render/laser-shots.test.ts
    - tests/app/session/event-router-wreck.test.ts
    - tests/app/dispose.test.ts
    - CHANGELOG.md

key-decisions:
  - "No scene double beyond dispose.test.ts and event-router-wreck.test.ts needed a shots layer: the other scene doubles never reach the docked arm"

requirements-completed: [FOUND-22]

coverage:
  - id: D1
    description: "SaveControllerDeps no longer declares syncEconomyProbe; the session and eight test doubles build the deps without it; the other three deps types keep the member"
    requirement: FOUND-22
    verification:
      - kind: integration
        ref: "docker compose run --rm typecheck (no excess property, no missing member)"
        status: pass
      - kind: unit
        ref: "tests/app/session/save-controller.test.ts, station-controller.test.ts, session-order.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A dock empties the laser shot layer at once; the next shot after the launch draws as before; buffers, geometry and material are the same objects"
    verification:
      - kind: unit
        ref: "tests/render/laser-shots.test.ts#createLaserShotLayer: clear"
        status: pass
      - kind: integration
        ref: "tests/app/session/event-router-wreck.test.ts#shows no laser shot of the last flight at the next launch, and draws the next flight's"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-18
status: complete
---

# Phase 31 Plan 01: Save-controller dead dep and laser shot clear Summary

**The save controller's unused economy-probe dependency is gone, and docking now empties the laser shot layer through a new `LaserShotLayer.clear()`, as it already does for explosions.**

## Performance

- **Tasks:** 2
- **Files modified:** 17 (8 source/test for Task 1, 6 source/test/changelog for Task 2, 2 todos moved)

## Accomplishments

- Removed `syncEconomyProbe` from `SaveControllerDeps`, from the `createSaveController` call in `game-session.ts` and from eight save-controller test doubles; the station controller, station flow and hyperspace controller keep theirs (typecheck and the session-order and station-controller tests prove no refresh moved).
- Added `LaserShotLayer.clear()` (live list emptied, ribbon hidden, nothing reallocated) and called it in the `docked` arm beside `explosions.clear()`.
- Both folded todos are in `.planning/todos/completed/`; CHANGELOG `Fixed` has the laser line.

## Task Commits

1. **Task 1: drop the unused SaveControllerDeps member (FOUND-22)** - `e93d4e6e` (refactor)
2. **Task 2: a dock empties the laser shot layer** - `9f1582ec` (fix)

## Files Created/Modified

- `src/app/session/save-controller.ts`, `src/app/game-session.ts` - the member removed
- `src/render/bodies/laser-shots.ts` - `clear()` on the interface and the layer
- `src/app/session/event-router.ts` - `ctx.core.scene?.shots.clear()` in the docked arm
- `tests/render/laser-shots.test.ts` - the two `clear` behaviours
- `tests/app/session/event-router-wreck.test.ts` - dock-and-relaunch over the real shot layer (the scene double there now carries `shots`)
- `tests/app/dispose.test.ts` - the typed `LaserShotLayer` double gains `clear`
- Task 1 doubles: `save-controller`, `death-flow`, `dock-fine`, `launch-guard-flow`, `legal-status-line`, `world-lifecycle` tests

Scene doubles edited for Task 2 (Task 2's SUMMARY duty): only `tests/app/dispose.test.ts` and `tests/app/session/event-router-wreck.test.ts`. The finder's other files (`start-session`, `tick-parity`, `death-twin`, `render-driver`, `death-flow`, `probe-publisher`, `traffic`, `session-order` tests) never reach the docked arm; the full `tests/app` run and typecheck are green without touching them.

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written. Two notes, neither a deviation:

- Acceptance line `rg -c 'clear\(\): void' laser-shots.ts` prints 2, not 1: the interface declaration and the layer's implementation (`clear(): void {`) both match. The intent (the method exists) holds.
- Guard mutation done: with the new `shots.clear()` call removed from the docked arm, the new case in `event-router-wreck.test.ts` fails (1 failed, 8 passed); restored afterwards.

## Verification

- `docker compose run --rm typecheck`, `lint`: exit 0 on both task commits.
- Task 1 Vitest set (8 files, 436 tests) and Task 2 set (`laser-shots`, `explosion-layer`, all of `tests/app`: 69 files, 1911 passed, 1 skipped): pass.
- Remote `wegolite-remote-run.sh run --rm verify` on snapshot `9f1582ec`: exit 0.
- Plan preservation gate (PLAN_START = `1d4b84fc`): exit 0; no change to `package.json`, lockfile, goldens, acceptance, generated content or `src/sim`. No hash moved.

## Issues Encountered

None.

## Known Stubs

None.

## Threat Flags

None.

## Next Phase Readiness

Plan 31-06's rescue docking reuses the same `docked` arm, which now clears both layers.

## Self-Check: PASSED

Files present, commits `e93d4e6e` and `9f1582ec` are ancestors of HEAD, both todos in `completed/`.
