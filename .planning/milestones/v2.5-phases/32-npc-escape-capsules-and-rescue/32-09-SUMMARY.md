---
phase: 32-npc-escape-capsules-and-rescue
plan: 09
subsystem: sim/ai priority responses, sim/world step, drift and ship control
tags: [escape-capsule, hulk, self-destruct, police, defense-ship, drift, fidelity]

requires:
  - phase: 32-07
    provides: "abandonShip (hulk, IDLE, CLASS_CARGO, desired speed 0, escorts released) and the inline shipLaunchedEscapePod delivery while the ship still has its AI"
  - phase: 27-03
    provides: "Entity.hulk and Entity.selfDestructTick in the snapshot, the decoder and the sanitizer"
provides:
  - "ShipControl.startSelfDestruct(id): writes selfDestructTick = tick + 1200 once, only for a live hulk without one"
  - "standardShipLaunchedEscapePod calls it under the selfDestructAbandonedShip tree flag (police, defense-ship); E-320 ported, SET_BUT_CUT_FLAGS is { patrolStation: E-328 }"
  - "stepSelfDestructs in stepWorld after the debris step: killShip with NO_ENTITY as killer and debris from the hull octrees (NpcStepFacts.octrees)"
  - "hulkThrust(thrust) = min(thrust x 0.5, 5) in drift.ts; a hulk is steered on IDLE with that thrust (WeakMap-cached stats per flight row) and brakes its drift with it; a hulk runs no refreshEscorts"
  - "the reach manifest records the escape-pod response and the explode engine call as port"
affects: [32-10 police capsule scan (E-368), 32-14 switch-on of combat.ejection, traffic acceptance once hulks exist in play]

actuals:
  tokens: 142500 # chars/4 over the realized diff: code, tests, manifest and planning 62,227 chars (15,557); FIDELITY.md 507,900 chars (126,975), whose padded rows are rewritten whole for line-number moves
  tasks: 3
  commits: 4 # measured before the SUMMARY commit: git rev-list --count plan_head_before..HEAD

plan_head_before: 6cef87800868f0af9243b1f98dde6717014df3b2
plan_head_after: d54e07add9bdd0fb8e572582e7ff6b5db82cb3d6

tech-stack:
  added: []
  patterns:
    - "An AI timer that the world acts on is an absolute tick on the entity, written once through ShipControl and read by its own pass in stepWorld"
    - "A derived per-kind stats variant is cached per shared table row in a WeakMap, so the steer loop allocates nothing per tick"

key-files:
  created:
    - tests/sim/world/self-destruct.test.ts
    - tests/sim/world/hulk-motion.test.ts
  modified:
    - src/sim/ai/priority/responses.ts
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/step.ts
    - src/sim/world/drift.ts
    - src/sim/npc/stats.ts
    - src/sim/sim.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/guards/ai-reachability.test.ts
    - tests/sim/ai/priority/responses.property.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/world/control.test.ts
    - FIDELITY.md
    - .planning/ROADMAP.md
    - .planning/REQUIREMENTS.md

key-decisions:
  - "The self-destruct pass runs right after stepDebris, where a burnt-out wreck explodes, and before the queued dumps and the thinks: Oolite's timer fires between two updates"
  - "The pass gets the hull octrees through a new optional NpcStepFacts.octrees (from options.combat.hulls), so the wreckage spawns over the hull as in every other ship kill"
  - "A hulk's flight stats are a per-row copy with the hulk thrust, cached in a WeakMap keyed by the shared flight-table row (no per-tick allocation)"
  - "SC1 and AI-10 now say: an abandoned police ship or police-class defender destroys its own hull 10 s after ejecting, as in Oolite; other hulks drift until destroyed (D-02, in the Task 1 commit)"

patterns-established:
  - "A hulk is steered although it has no AI; every AI-only branch of steerEntity (docking facts, fire requests, escort refresh) stays off for it"

requirements-completed: []

coverage:
  - id: D1
    description: "An abandoned police ship (police tree) or station defender (defense-ship tree) after its first reconsideration gets selfDestructTick = abandonment tick + 1200, is alive at T+1199 and destroyed at T+1200 with killer NO_ENTITY, wreckage or cargo released, no comms, no kill credit and the kill tally unchanged"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/world/self-destruct.test.ts#an abandoned police or defence hull (D-01)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The timer is written once (a second delivery 5 s later keeps it); a ship abandoning while launching or in the handlerless interval after its launch gets none; a trader hulk gets none and lives on; a police ship next to a trader hulk never targets it"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/world/self-destruct.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "A hulk coasts on IDLE at its hulk thrust: from 200 m/s with record thrust 32 at 25 m/s², stopped at tick 960 and moving at 959, along its nose, roll and pitch to 0; thrust 6 at 15 m/s²; drift braked at 25 m/s²; no stream draws; an inert non-hulk is not steered; no formation point written for a follower or capsule that names it as owner"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/world/hulk-motion.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Saved 5 s into the timer and loaded, the hull explodes at its own absolute tick, the world hash equal across the round trip; the decoder refuses a tick on a non-hulk; the sanitizer unsets one written past it"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/world/self-destruct.test.ts#the self-destruct timer across a save and a load"
        status: pass
    human_judgment: false
  - id: D5
    description: "E-320 is ported: the reach manifest, the reach guard, SET_BUT_CUT_FLAGS and the FIDELITY row say so; no golden or hash moved"
    requirement: AI-13
    verification:
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts, tools/ai-harness, tests/oracles/ai, tests/contract, tests/golden (OOLITE_SRC at pin 7437f22)"
        status: pass
    human_judgment: false
  - id: D6
    description: "No regression: the remote full suite and the three acceptance runs"
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test (snapshot d54e07ad): 590 files, 19,449 passed, 184 skipped; sun-close-replay 348 passed"
        status: pass
      - kind: other
        ref: "npm run test:acceptance; test:acceptance:collisions; test:acceptance:traffic (snapshot d54e07ad)"
        status: pass
    human_judgment: false

duration: 131min
completed: 2026-12-21
status: complete
---

# Phase 32 Plan 09: The self-destruct of abandoned police hulls and the hulk's coast Summary

**An abandoned police ship or station defender now starts Oolite's 10 s timer from its escape-pod response and is destroyed with no killer, debris and no credit when the absolute tick comes, across saves too; every hulk coasts on IDLE to a stop at its halved thrust (at most 5) instead of freezing, and leads no escorts.**

## Performance

- **Duration:** 131 min (about 55 min of it the remote suite and the three acceptance runs, plus waits for the shared remote lock)
- **Started:** 2026-12-20T21:51Z
- **Completed:** 2026-12-21T00:02Z
- **Tasks:** 3
- **Files modified:** 20 (2 created)

## Accomplishments

- `ShipControl.startSelfDestruct` (`src/sim/world/control.ts`, `control-impl.ts`): Oolite's `__oolite_self_destruct` guard and `new Timer(..., 10)` (`oolite-priorityai.js:5579-5589`) as a once-written absolute tick, `tick + 10 x TICKS_PER_SECOND`, only for a live hulk.
- `standardShipLaunchedEscapePod` keeps the template-less `oolite_eject` call and starts the timer under `treeFlag(ctx, "selfDestructAbandonedShip")`. The response runs only when the handler set is active, so a launching ship and one in the handlerless interval after its launch get no timer, as in Oolite (the JS AI starts at the launch end, `ShipEntity.m:2355-2362`).
- `stepSelfDestructs` (`src/sim/world/step.ts`) after `stepDebris`: `killShip(world, id, NO_ENTITY, events, debris)`, Oolite's `explode` (`OOJSShip.m:3123-3125`: energy 1, then 500000000 damage from nil), with the blast context and the hull octrees.
- `hulkThrust` (`src/sim/world/drift.ts`) from `ShipEntity.m:11601-11603`. The steer gate lets a hulk through; `steerEntity` hands `steerShip` the hulk stats, so `behaviour_idle:` and the thrust ramp do the coast; `stepShipDrift` brakes a hulk's drift with the hulk thrust; a hulk skips `refreshEscorts`.
- E-320 ported: `SET_BUT_CUT_FLAGS` keeps only `patrolStation` (E-328); the reach tool lists the response and `explode` in `NOW_PORTED`; the regenerated manifest marks both `port`; the reach guard maps `explode` to `ctx.ctl.startSelfDestruct(`; the FIDELITY row is `faithful`. ROADMAP SC1 and REQUIREMENTS AI-10 reworded in the same commit (D-02).

## Task Commits

1. **Task 1: the self-destruct timer and pass (tracer)** - `b3a01049` (feat)
2. **Task 2 RED: failing tests for the hulk's coast** - `8073b095` (test)
3. **Task 2 GREEN: the hulk coasts at its reduced thrust, no escort refresh** - `a4cdfe4c` (feat)
4. **Task 3: the timer across a save and a load, the step's documentation** - `d54e07ad` (test)

## Verification

1. Task verify commands (local Docker). Task 1: `self-destruct.test.ts` and `responses.property.test.ts`, `tests/sim/ai/priority`, `tools/ai-harness/ai-reach.test.ts`, `tests/oracles/ai`, `tests/contract`, `tests/golden`, `tests/guards` and the changed fakes' files, with `OOLITE_SRC` at the pinned tree: 104 files, 3,139 passed and one failure (the reach guard's cut floor, deviation 2), then the guard file alone 29/29 after the fix; the plan's whole Task 1 command (with all of `tests/sim/ai` and `tests/sim/world`) did not finish within my local 600 s limit and is covered by the remote suite. Task 2: `hulk-motion.test.ts tests/sim/world tests/sim/npc tests/golden tests/guards`: 202 files passed. Task 3: `self-destruct.test.ts snapshot-codec.test.ts sanitize.test.ts`: 3 files passed. Typecheck exit 0 after each task. Lint: the full `eslint . && prettier --check .` passed ESLint after Task 1 (prettier then flagged only the new test, formatted); after Tasks 2 and 3, ESLint and prettier on every changed file exit 0.
2. Guard mutations, each run and each failing as the plan says: `selfDestructAbandonedShip` removed from the `defense-ship` constants (the defender case fails, the police case passes); the timer written at the hand-off in `abandonShip` for both flagged trees instead of by the response (the launching and the handlerless-interval cases fail); the hulk exemption removed from the steer gate (the two coast cases and the no-draw case fail); `refreshEscorts` run for a hulk (the non-capsule follower case fails); the pass reading `tick - spawnTick` (the save-and-load case fails).
3. Remote, snapshot `d54e07ad`: `run --rm test` exit 0, 590 files (1 skipped), 19,449 tests passed, 184 skipped; `sun-close-replay` 348 passed; 669 s.
4. Acceptance on the remote, snapshot `d54e07ad`, one after the other: `npm run test:acceptance` exit 0, 21 tests, 94 s; `npm run test:acceptance:collisions` exit 0, 21 tests, 97 s; `npm run test:acceptance:traffic` exit 0, 21 tests, 20 seeds, 1,961 s, violations R1 to R8 and `player` 0 in every seed. No hulk exists in these runs yet (`combat.ejection` is off until plan 32-14).
5. Preservation gate with `PLAN_START=6cef8780`: no change under `package.json`, `package-lock.json`, `tests/golden`, `tests/acceptance`, `src/app`, `src/sim/law`, `src/sim/combat/kill-credit.ts`, `src/sim/ai/priority/conditions-law.ts`. No golden or twin hash moved, so no re-pin.
6. Acceptance greps: `selfDestructAbandonedShip` no longer in `SET_BUT_CUT_FLAGS`; the old SC1/AI-10 phrase 0 times; `startSelfDestruct` 5 times in `control.ts`, `control-impl.ts` and `responses.ts`; `ESCAPE_PODS` gone from `ai-reach.ts`; the manifest prints `port port`; the Task 1 commit lists `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md` and the manifest; `defense-ship` 2, `readSlot(` 2, `isStarted(` 1, `defense_ship` 1 in `self-destruct.test.ts`; `export function hulkThrust` 1 in `drift.ts`; `.hulk` 3 and `selfDestructTick` 3 in `step.ts`.

## Findings for plan 32-10 (E-368, not changed here)

`conditionScannerContainsEscapePods` (`src/sim/ai/priority/conditions-law.ts:65-67`) still returns `false` with a doc comment that says "no ship leaves an escape capsule (FIDELITY E-368, AI-10)", and the E-368 row (`FIDELITY.md:349`) gives as its reason "no ship leaves a capsule in v2.4 (E-195, E-320)". Both reasons are now stale: plan 32-07 made capsules real behind `combat.ejection`, and E-320 is ported by this plan. The result for the base game is still Oolite's: Oolite answers false before its scan when the ship cannot scoop cargo (`oolite-priorityai.js:2179-2182`, `conditionCanScoopCargo`), and the Viper, Viper Interceptor and Viper Pursuit have no fuel scoops and no hold, so no draw is made. Plan 32-10 should rest the row and the comment on that scoop check (or port the scan behind `conditionCanScoopCargo`), not on "no capsule exists". Neither `conditions-law.ts` nor E-368 was changed here (the preservation gate covers `conditions-law.ts`).

## Decisions Made

- The self-destruct pass sits right after `stepDebris` and before `stepNpcDumps` and the thinks: Oolite's timer fires between two updates, so the hull has moved this tick and explodes before any think sees it.
- The hulk stats are cached per shared flight-table row in a `WeakMap` (the plan offered "cache per spec key or compute inline"); a table built per session gets its own entries and old rows are collected with it.
- No CHANGELOG entry: nothing sets `combat.ejection` in play until plan 32-14, so no ship becomes a hulk yet and the player sees no change (the same call plan 32-07 made).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] The self-destruct pass needs the hull octrees**
- **Found during:** Task 1
- **Issue:** `killShip`'s debris context takes the hull octrees to place wreckage over the hull; the world step had no way to reach them, so a self-destructed hull would have shed its wreckage at its centre only.
- **Fix:** `NpcStepFacts.octrees?` (`src/sim/npc/stats.ts`), filled by `npcStepFactsFor` from `options.combat.hulls` (`src/sim/sim.ts`); `selfDestructContext` adds them to the blast context. Absent, the pass behaves as before.
- **Files modified:** src/sim/npc/stats.ts, src/sim/sim.ts, src/sim/world/step.ts
- **Commit:** b3a01049
- **Review:** this was not reviewed by the reviewer models; it adds no divergence from Oolite (Oolite's explosion spawns its wreckage over the hull too).

**2. [Rule 1 - Bug] The reach guard's cut-count floor**
- **Found during:** Task 1 verify
- **Issue:** `tests/guards/ai-reachability.test.ts` asserted more than 20 recorded cuts; porting the response and its `explode` call leaves 19, so the guard failed on the intended change.
- **Fix:** the floor is now `> 15`, with a comment that it only keeps the check from running over nothing.
- **Files modified:** tests/guards/ai-reachability.test.ts
- **Commit:** b3a01049

**3. [Rule 1 - Test fix] The coast test's straight-line assumption**
- **Found during:** Task 2 GREEN
- **Issue:** the first coast case staged the hulk with roll and pitch and then expected the whole path to lie on the initial nose; the decaying pitch turns the nose for a few ticks, so the path bends by about 5 m over 800 m, which is Oolite's motion, not a defect.
- **Fix:** the case checks each tick's move against the nose the hulk ends that tick with (`moveForward:` uses the orientation after the attitude step) and sums the travel along it.
- **Files modified:** tests/sim/world/hulk-motion.test.ts
- **Commit:** a4cdfe4c

### FIDELITY

- E-320 changed from a recorded cut to `faithful` (Task 1). The 32-07 row (E-448) now says the hulk coasts at `hulkThrust` instead of "until plan 32-09 ... drifts" (Task 2). The line references into the changed files were moved with the code. No new divergence row: everything in this plan follows Oolite. These FIDELITY edits were not reviewed by the reviewer models.

## Issues Encountered

- The first broad Task 1 verify run locally (`tests/sim/ai` with `tests/sim/world` and the rest) hit the 600 s `timeout` I set; it was split, and the remote full suite covers the whole set.
- One local `lint` run failed with ESLint's ENOENT on `tools/oolite-ingest/__purity_math_probe.ts`: a purity guard of a still-running, timed-out local test container wrote and removed that probe in the bind mount while ESLint walked the tree. The rerun passed ESLint; prettier then flagged only the new test, which was formatted.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

- Plan 32-10: see the E-368 findings above.
- Plan 32-14: once `combat.ejection` is set in play, police and defender hulks will explode 10 s after ejecting and every hulk will coast; the acceptance runs should be rerun then, since hulks will exist in them for the first time.
- The pinned Oolite tree used for the manifest regeneration and `OOLITE_SRC` runs is unpacked at `/tmp/oolite-7437f22` (shared with other agents; left in place).

## Self-Check: PASSED

The two created test files and this SUMMARY exist; commits b3a01049, 8073b095, a4cdfe4c and d54e07ad are ancestors of HEAD.

Skills read: typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (the agent_skills list), and vitest (loaded for the test tasks).
