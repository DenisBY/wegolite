---
phase: 24-loot-scooping-and-jettison
plan: 03
subsystem: sim
tags: [hyperspace, jump-blockage, debris, ship-field, fidelity, content-build]

requires:
  - phase: 24-01
    provides: "CHANGELOG order (save v6 entry)"
  - phase: 24-02
    provides: "FIDELITY.md order (E-346..E-352)"
provides:
  - "createShipField(world, masses, debris): blocks and blockingShip weigh pods, plates and wrecks by debrisMassOf, ships by the NPC mass list"
  - "the NPC exit (departure.ts witchspaceBlocker) weighs debris the same way"
  - "ships-static-hulls.json names the five wreck keys \"Wreckage\" (STATIC_NAME_KEYS)"
  - "FIDELITY D-08 row faithful (E-22 blockage half closed), PROJECT.md amendment, CHANGELOG entry, D-08 todo completed"
affects: [24-07, 24-08, 24-10, 24-14]

actuals:
  tokens: 35800
  tasks: 2
  commits: 4
plan_head_before: 1c11e645448b777f9ac09ae3c580c5f02b26890c
plan_head_after: 183d56c7

tech-stack:
  added: []
  patterns:
    - "blockageMassOf(entity, masses, debris): one place decides an entity's jump-blockage mass by kind (cargo/wreckage from the debris models, else the NPC mass list)"

key-files:
  created: []
  modified:
    - src/sim/world/ship-field.ts
    - src/sim/sim.ts
    - src/sim/world/departure.ts
    - tools/oolite-ingest/convert/static-hulls.ts
    - src/content/generated/ships-static-hulls.json
    - src/content/generated/manifest.json
    - tests/sim/world/ship-field.test.ts
    - tests/sim/world/jump-out.test.ts
    - tests/app/session/hyperspace-controller.test.ts
    - tests/content/ships-static-hulls.test.ts
    - tools/oolite-ingest/convert/static-hulls.test.ts
    - tests/app/session/start-session.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-11-20-divergence-d08-pods-plates-block-jump.md

key-decisions:
  - "The NPC exit (witchspaceBlocker) is ported too: Oolite's checkShipsInVicinityForWitchJumpExit is the same class-free loop for both, and leaving it would have kept an unrecorded divergence once the FIDELITY row turned faithful"
  - "Only kinds cargo and wreckage read the debris models; every other kind keeps the NPC mass list, so ship, missile and station behaviour is unchanged"
  - "The wreck names are a naming source only (a wreck is CLASS_NO_DRAW, never an ident target), recorded in the converter comment"

patterns-established:
  - "createShipField takes the debris content as a required third argument; callers without debris pass undefined explicitly"

requirements-completed: [CBT-11]

coverage:
  - id: D1
    description: "A pod within 9.967 m (plate 5.229 m, wreck sqrt(0.1 x scaled mass)) aborts a completing jump and the refusal names it; the nearest blocker of any kind is named, ties by lower id"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/world/ship-field.test.ts#ship field: a pod blocks a completing jump (D-06) / pods, plates and wrecks at Oolite's radius (D-06, D-06a)"
        status: pass
      - kind: unit
        ref: "tests/app/session/hyperspace-controller.test.ts#names a pod 5 m away by its compiled name, Cargo container (D-06) / names a wreck 10 m away by its compiled name, Wreckage (D-06a)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pods, plates and wrecks never mass-lock"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/world/ship-field.test.ts#should never set the mass lock for a pod, a plate or a wreck at any distance"
        status: pass
    human_judgment: false
  - id: D3
    description: "An NPC's exit is blocked by a pod within its radius"
    verification:
      - kind: unit
        ref: "tests/sim/world/jump-out.test.ts#should be blocked by a pod within its blockage radius, and not without the debris content (D-06)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Compiled wreck names and no content drift; FIDELITY row verbatim at the pin"
    verification:
      - kind: unit
        ref: "tests/content/ships-static-hulls.test.ts, tools/oolite-ingest/convert/static-hulls.test.ts, assets:check (no differences)"
        status: pass
      - kind: unit
        ref: "OOLITE_SRC=/oolite tests/contract/fidelity.test.ts (24 passed)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 03: Debris Jump Blockage Summary

**Pods, plates and wrecks now block a completing witchspace jump by Oolite's class-free `0.1 x mass > d^2` rule (weighed by `debrisMassOf`), for the player and for an NPC's exit, and the refusal names the nearest blocker ("Cargo container", "Metal fragment", "Wreckage"); mass lock is unchanged.**

## Performance

- **Duration:** about 25 min
- **Completed:** 2026-12-07
- **Tasks:** 2 (tracer + TDD)
- **Files modified:** 21

## Accomplishments

- `createShipField(world, masses, debris)`: `blocks` and `blockingShip` weigh a `cargo` or `wreckage` entity by `debrisMassOf` and every other kind by the NPC mass list; the early returns fire only when neither source exists (R2-9). Selection stays `precedesInSortedEntities` (nearest, ties by lower id), so a pod and a ship are compared on one ordering (review concern 9). `stepSim` passes `options.combat.debris`.
- The NPC exit's `witchspaceBlocker` (`src/sim/world/departure.ts`) weighs pods, plates and wrecks the same way (ShipEntity.m:12517-12531).
- `STATIC_NAME_KEYS` gains the five wreck keys; the compiled name is Oolite's "Wreckage" (shipdata.plist:4241 via `like_ship`).
- Records in the behaviour commit: the FIDELITY D-08 row rewritten as faithful (E-22, the blockage half closed by 24-03), one line after the 18-20 evidence note, a PROJECT.md amendment on the "Buoys block a completing jump" row, a CHANGELOG `Changed` entry, the todo moved to completed with a Resolution section.

## Task Commits

1. **Task 1 (tracer): a pod near the player blocks a completing jump and is named** - `5e41a7f2` (feat)
2. **Task 2 RED: boundaries, ordering, mass lock, wreck names** - `66c5054e` (test)
3. **Task 2 GREEN: compile the wreck names** - `96013097` (feat)
4. **Task 2 follow-up: the session's static-name pin** - `183d56c7` (test)

## TDD Gate Compliance

- RED `66c5054e`: four failures, the ten-name pins in both static-hull tests and the "Wreckage" refusal (the names were not compiled). The boundary, ordering and mass-lock cases passed at RED because Task 1 (the tracer) had already landed the blockage; they pin it.
- GREEN `96013097`: all 135 cases in the four files pass; `assets:check` reports no differences.

## Verification

- Local, Docker: the targeted files (ship-field, hyperspace-controller, jump-out, compass-beacon, buoy-clearance, debris, traffic-variants, world-lifecycle, ships-static-hulls, static-hulls converter, station-install, event-router-ident, ships-static-hulls-retry, `tests/guards`, `tests/contract`) pass; typecheck and lint clean; FIDELITY verbatim check against the pinned 7437f22 tree passes (24 cases).
- Remote full suite (`wegolite-remote-run.sh run --rm test`): at `96013097` 1 failed of 14,419 (the start-session static-name pin, fixed in `183d56c7`); at `183d56c7` 442 files passed, 1 skipped; 14,332 tests passed, 87 skipped, 0 failed (exit 0, 472 s).
- 20-seed NPC acceptance run: not run here; the orchestrator's brief for this dispatch assigns it to the post-merge gate (the plan asked the executor to run it; the dispatch brief overrides).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] The NPC exit blockage ported too**
- **Found during:** Task 1
- **Issue:** `witchspaceBlocker` in `src/sim/world/departure.ts` skipped every non-ship entity, citing "the D-08 divergence of the ship field". Turning the FIDELITY row faithful while leaving it would have been a silent divergence (Oolite's NPC exit runs the same class-free loop).
- **Fix:** debris entities weighed by `debrisMassOf` from `exit.npc.debris`; a jump-out test with a pod at 5 m (blocked with the debris content, free without).
- **Files modified:** src/sim/world/departure.ts, tests/sim/world/jump-out.test.ts
- **Committed in:** 5e41a7f2

**2. [Rule 3 - Blocking] Every `createShipField` test caller passes the new argument**
- **Found during:** Task 1
- **Issue:** the required third parameter broke compilation of seven test files outside the plan's list.
- **Fix:** `undefined` passed explicitly (compass-beacon, buoy-clearance, debris, traffic-variants, world-lifecycle, hyperspace-controller, ship-field tests). The old D-08 pin ("a pod 5 m and a plate 3 m away neither block nor mass-lock") is rewritten to the D-06 behaviour (both block, the nearer plate is named, neither mass-locks).
- **Committed in:** 5e41a7f2

**3. [Rule 2 - Stale record] PROJECT.md amendment**
- **Found during:** Task 1
- **Issue:** the Key Decisions row "Buoys block a completing jump (Phase 18, D-09)" still stated "D-08: pods and plates never block".
- **Fix:** an "Amended in plan 24-03" sentence on that row.
- **Committed in:** 5e41a7f2

**4. [Rule 3 - Blocking] The converter test's pinned name list**
- **Found during:** Task 2
- **Issue:** `tools/oolite-ingest/convert/static-hulls.test.ts` pins `STATIC_NAME_KEYS` too (not listed in the plan).
- **Fix:** updated to ten names in the RED commit.
- **Committed in:** 66c5054e

**5. [Rule 3 - Blocking] The session's static-name pin**
- **Found during:** Task 2, the remote full suite at `96013097` (1 failed of 14,419: `tests/app/session/start-session.test.ts`, the `loadSessionContent` case pins the five names).
- **Fix:** the pin lists the ten names.
- **Committed in:** 183d56c7

**6. [Note] `tests/golden/content/ships-static-hulls.json` unchanged**
- The golden digests only the hulls (key, depth, nodes, leaves, radii), not the names, so the regenerated file leaves it as it was; no re-pin.

**7. [Note] The wreck refusal test sets `maxEnergy: 20_000`**
- A test wreck spawned with no energy burns out while it cools (`wreckHeatDrain`) before the countdown completes; Oolite's wreck has `max_energy = 20000` (shipdata.plist:4236).

**Total deviations:** 5 auto-fixed (2 Rule 2, 3 Rule 3) and 2 notes. **Impact:** the NPC exit port keeps the fidelity record honest; the rest is mechanical.

## Issues Encountered

None beyond the deviations above.

## Known Stubs

None.

## Threat Flags

None: no new trust boundary; the blockage loop stays bounded by `MAX_ENTITIES` (T-24-06). `debrisMassOf` allocates a small candidate list per debris entity, only on the tick a countdown completes.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md
- .claude/skills/javascript-testing-expert/SKILL.md
- vitest (global skill, loaded through the Skill tool)

## Next Phase Readiness

Pods released by jettison (24-08/24-10) and scooping (24-07, 24-14) block a jump with no further work, as long as the step carries `combat.debris`.

---
*Phase: 24-loot-scooping-and-jettison*
*Completed: 2026-12-07*

## Self-Check: PASSED

- Commits 5e41a7f2, 66c5054e, 96013097, 183d56c7 are on this branch; 4 commits since 1c11e645.
- Acceptance: `debrisMassOf` in ship-field.ts (5), `createShipField(...debris` in sim.ts (1), the old D-08 phrase and the old early-return guard gone (0, 0), the todo in completed, `"Wreckage"` in ships-static-hulls.json, `assets:check` no differences.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit 144215d7 (`npm run test:acceptance`): 21/21 passed (20 epochs + totals),
exit 0, 87 s. Totals: stationArrivals 40, interceptArrivals 40, fleeArrivals 40, avoidCollisionEntries 23,
attackTicksNearPlayer 61662, stuckWindowsEvaluated 175, frozenWindowsEvaluated 293.
