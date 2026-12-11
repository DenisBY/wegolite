---
phase: 26-repopulation-and-milestone-acceptance
plan: 10
subsystem: sim-world-population
status: complete
tags: [repopulation, planet-launch, pirates, aegis-raiders, escorts, fidelity, WORLD-19]

requires:
  - phase: 26-04
    provides: the escort diagnostic (0 of 16 engine escorts of planet-placed pack leaders survived), the stop rule's answer
  - phase: 26-08
    provides: planForGate, the repopulator's gate walk, RepopulatedSpawn, hasRoomFor
  - phase: 26-09
    provides: the station gates' plans, tests/helpers/repop-fire.ts
  - phase: 23.1-15
    provides: the pirate-aegis-raider trees
provides:
  - "repositionForLaunch(layout, maxSpeeds, rng): the launch poses of one _addShips or _addGroup call, the port of _repositionForLaunch"
  - "RepopulatedEntry: a repopulated group enters around a wormhole or in its launch poses from the planet"
  - "buildAegisRaiders, the pack route outbound, the fromPlanet option of the pirate builders"
  - "repopulate(..., flight): the flight table, for the top speed each ship drifts out at"
  - "No gate outcome unplaced any more: every ported gate launches or brings in its group"
affects: [26-12 (switches repop on), 26-13 (ceiling measurement), 26-16 (the comparison with Oolite), todo 2026-11-10 (ship-planet collision; FIDELITY E-401 is revisited then)]

actuals:
  tokens: 24200
  tasks: 2
  commits: 4
plan_head_before: d77cc23292dba8147056b524b62caba256fe0f35
plan_head_after: 90186f87943bccb9f528119e9953fc6168dca2d9

tech-stack:
  added: []
  patterns:
    - "A spawn that needs exact poses passes them per ship (RepopulatedEntry kind planet); every other spawn is unchanged"

key-files:
  created:
    - tests/sim/world/population/repop-planet.test.ts
  modified:
    - src/sim/world/population/repop-places.ts
    - src/sim/world/population/repopulate.ts
    - src/sim/world/population/repop-plans.ts
    - src/sim/world/population/pirates.ts
    - src/sim/world/population/spawn.ts
    - src/sim/world/population/table.ts
    - src/sim/world/step.ts
    - src/sim/events.ts
    - tests/helpers/repop-fire.ts
    - tests/sim/world/population/repop-places.test.ts
    - tests/sim/world/population/repopulate.test.ts
    - FIDELITY.md

key-decisions:
  - "A step that reaches the witchpoint itself takes Oolite's z axis instead of a zero vector (T-26-17); no system has that geometry"
  - "A planet-launched pack leader's escort capacity stays 0, because the plan's binding rule skips setUpEscorts; recorded in FIDELITY E-401"

patterns-established:
  - "Ships of one _addGroup call are repositioned as one list, a pack's ships one call each (ONE_CALL_BUILDERS in repopulate.ts)"

requirements-completed: [WORLD-19]

coverage:
  - id: D1
    description: "repositionForLaunch gives the script's pose in both branches, chained from the last ship to the first, 250 m over the surface, nose out, drifting at top speed, for any layout (T-26-17)"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-places.test.ts#repositionForLaunch"
        status: pass
    human_judgment: false
  - id: D2
    description: "Independent pirates launch from the planet, 1 to 6 strong, with their bounty alone, and think on that tick"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-planet.test.ts#repopulate's independent pirates"
        status: pass
    human_judgment: false
  - id: D3
    description: "The light, medium and heavy packs, local and outbound, launch from the planet, each ship by itself, with no pirate goods and no escorts, and need no room for them"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-planet.test.ts#repopulate's pirate packs from here"
        status: pass
    human_judgment: false
  - id: D4
    description: "The Aegis raiders launch 3 to 7 strong with their kit and tree, with no cap, and roll only in an anarchy below tech level 8"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-planet.test.ts#repopulate's Aegis raiders"
        status: pass
      - kind: integration
        ref: "wegolite-remote-run.sh on 90186f87: run --rm test (exit 0), npm run test:acceptance (21 of 21)"
        status: pass
    human_judgment: false

duration: 35 min (11:46Z to 12:21Z, remote gates included)
completed: 2026-12-11
---

# Phase 26 Plan 10: Pirates launched from the planet Summary

**The repopulator's pirates (independents, the six outgoing packs and the Aegis raiders) now launch from the main planet as Oolite's `_repositionForLaunch` places them: 250 m over the surface, nose out, drifting out at top speed.**

Nothing changes in play yet: no production caller passes `repop` until 26-12. For the same reason the frozen acceptance run does not exercise these launches; it only shows that nothing else moved.

## Accomplishments

- `repositionForLaunch` ports the script in Oolite's axes: both branches of the launch vector, the chain from the last ship to the first, the literal normalise of a position, and `rotationTo([0, 0, 1])` in floats with its antiparallel case.
- The script's calls are kept apart: a pack's leader and each assistant start from the same base vector, and the independents and the raiders are one chained list.
- `buildAegisRaiders` (3 to 7 ships); the pack route `outbound`; the planet's rules for the pirate builders (bounty alone for an independent, no pirate goods and no escorts for a pack). The room under the ceiling is asked without escorts.
- The code `unplaced` is gone from `RepopGateOutcome`, and the raiders' rate is no longer listed as a cut.
- FIDELITY E-399 (the launch), E-400 (the raiders) and E-401 (the escorts), all faithful.

## Stop Rule

26-04-SUMMARY counts 0 surviving escorts of 16 on planet-placed pack leaders, and its logs show them gone at the first census after the launch (0.57 and 0.58 s). No leader kept one, so Task 2 went ahead.

## Task Commits

1. **Task 1: independent pirates from the planet (tracer)**: `502379e3` (test), `82d03d9d` (feat)
2. **Task 2: the packs, the Aegis raiders and the rows**: `1bed4f09` (test), `90186f87` (feat)

## TDD Gate Compliance

| Task | RED commit | RED failure of the classified test | Classifier | GREEN commit |
| ---- | ---------- | ---------------------------------- | ---------- | ------------ |
| 1 | `502379e3` | the forced independent gate added 0 pirates where more than 0 were expected | RED_EVIDENCE_OK | `82d03d9d` |
| 2 | `1bed4f09` | the forced raider gate added 0 ships where at least 3 were expected | RED_EVIDENCE_OK | `90186f87` |

- The evidence runs were limited to the classified test with `-t`, because the classifier rejects Vitest's multi-line diffs of the other failures as malformed TAP.
- Not every other RED failure was an assertion: in Task 1 the `repositionForLaunch` tests failed because the function did not exist yet, and in Task 2 the escort test failed in its own seed search.
- Six Task 2 tests passed already in RED: the independents' numbers (2), the wormhole pack's escorts (1) and the raider rate (3). They pin behaviour that must hold, not new behaviour.
- Two checks were added with the Task 2 GREEN commit: the drift's speed after a real step, and the T-26-17 example below.

Tracer gate: Task 1's verify command passed again before Task 2 started.

Mutations, one at a time and each restored: 9 tried. 8 were caught at once (no flight table in `step.ts`, every builder one call, no builder one call, pirate goods kept, escorts kept, the chain reversed, the branch test `<=`, the antiparallel case replaced). The ninth, the zero-direction guard removed, survived, so an example test was added and now catches it.

## Verification

Local (Docker, this worktree):

| Command | Result |
| ------- | ------ |
| `vitest run tests/sim/world/population` | exit 0: 694 passed, 1 skipped (before a last one-line comment edit; the remote suite below covers the commit) |
| `lint`, `typecheck` on `90186f87` | exit 0, exit 0 |
| `vitest run tests/contract/fidelity.test.ts` with `OOLITE_SRC` at the pin 7437f22, on `90186f87` | exit 0: 24 passed, excerpts verbatim |

Remote (`wegolite-remote-run.sh`, each log ends in `exit=0` and `snapshot=90186f87`):

| Command | Result |
| ------- | ------ |
| `run --rm test` (full suite) | exit 0: 499 files passed, 1 skipped; 16729 tests passed, 174 skipped (520 s) |
| `run --rm test npm run test:acceptance` | exit 0: **21 of 21** (92 s) |

Acceptance greps: `export function repositionForLaunch` in repop-places.ts 1; `"pirateAegisRaiders",` in table.ts 0; `buildAegisRaiders` in pirates.ts 2; `Entity.m:825-828` in FIDELITY.md 1.

No golden, twin hash, frozen threshold or detector changed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The flight table reaches the repopulator**

- **Found during:** Task 1
- **Issue:** The drift is each ship's top speed, which the populator records do not carry.
- **Fix:** `repopulate` takes the flight table as a last, optional argument, and `stepWorld` passes `npc.flight`.
- **Files modified:** `src/sim/world/step.ts`, `tests/helpers/repop-fire.ts` (not in the plan's list)
- **Commits:** `502379e3`, `82d03d9d`

**2. [Rule 1 - Bug] The float orientation is normalised**

- **Found during:** Task 1
- **Issue:** `spawnEntity` refuses a quaternion whose squared norm is off by more than 1e-9, which a float one is, so the whole group would be refused.
- **Fix:** the float result is normalised, as Oolite's own setter does (`orientationChanged`, `Entity.m:697-701`).
- **Commit:** `82d03d9d`

**3. [Rule 2 - T-26-17] A geometry with no direction**

- **Found during:** Task 1
- **Issue:** The threat model asks for 250 m over the surface for any layout. `HPvector_normal` gives a zero vector when the point reached is the witchpoint itself, which would put the ship at the planet's centre.
- **Fix:** Oolite's z axis is used there. It needs the planet at the witchpoint, or a launch point that lands on it, so no real system is affected; E-399 records it.
- **Commits:** `82d03d9d`, test in `90186f87`

**4. Leftovers of the lifted cut**

- With the raiders' record gone, the cut kind `rate` had no user and was removed from `PopulatorCutKind`. E-203 no longer names the raiders as a cut.
- **Commit:** `90186f87`

The Wegolite lines of FIDELITY E-202, E-203, E-207, E-208, E-391, E-392 and E-393 were repointed. E-202, E-207 and E-208 were off before this plan too.

## Open Points for the Orchestrator

1. **Escort capacity of a planet-launched leader.** Oolite's leader keeps the capacity she had for the escorts the planet destroyed (`ShipEntity.m:1677`), so she could later take in stray escorts. Wegolite's stays 0, because the plan's binding rule skips `setUpEscorts`. It is a small difference inside a row marked faithful, and E-401 says so. Closing it would mean taking the escort draws, which the plan rules out.
2. **Fighters lost after a planet launch (for 26-16).** In the 26-04 diagnostic Oolite's planet-launched groups lost fighters within a minute (13 to 10, 7 to 6). The cause is not known. One untested idea is that fighters turn back into the planet, which Wegolite's would fly through. The comparison may therefore show more of these pirates in Wegolite.

## Issues Noticed, Not Fixed

FIDELITY E-204, E-209 and E-211 still point at stale Wegolite lines, as 26-09 noted. They stay inside their files, so the contract passes.

## Known Stubs

None from this plan.

## Changelog

No entry: nothing is visible to the player until 26-12.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer, vitest, javascript-testing-expert.

## Self-Check: PASSED

The created file exists; the four commits are on this branch; each remote log carries its exit code and the snapshot `90186f87`.
