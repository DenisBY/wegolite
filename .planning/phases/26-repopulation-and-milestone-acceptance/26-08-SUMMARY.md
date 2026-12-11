---
phase: 26-repopulation-and-milestone-acceptance
plan: 08
subsystem: sim-world-population
status: complete
tags: [repopulation, witchpoint-arrivals, pirate-packs, entity-ceiling, D-01, fidelity, WORLD-19]

requires:
  - phase: 26-05
    provides: the 30 gates, their rates and caps, the stateless gate draws
  - phase: 26-06
    provides: the repopulation clock, its call site in the world step and the repopulated event
  - phase: 26-07
    provides: the traffic and patrol kinds of the station queue, which the ceiling counts
provides:
  - "repopulate(world, facts, layout, tick, events): each fire settles the 30 gates in script order against a live census and reports one outcome per gate whose draw passed"
  - "planForGate(facts, worldSeed, roll, gate): the group of a ported incoming gate, rebuilt from those four arguments alone"
  - "hasRoomFor and queuedShipCount (repop-room.ts) and REPOPULATION_ENTITY_LIMIT (152, provisional): the D-01 ceiling"
  - "wormholePosition and witchspaceExitRotation (repop-places.ts)"
  - "PopulateOptions.repopulated (stream, centre) in spawn.ts; buildPiratePack's route (local, remote, returning)"
affects: [26-09 (station launches), 26-10 (planet launches), 26-11 (patrols), 26-12 (switches repop on), 26-13 (measures the limit), 26-18 (jump effects)]

actuals:
  tokens: 39600
  tasks: 3
  commits: 6
plan_head_before: 319e07956b0a482e58403209f8fa71eccf40474c
plan_head_after: bbae6f77dc4dc567378c25d6e252b6068498f73f

tech-stack:
  added: []
  patterns:
    - "A repopulated group is planned as one GroupPlan and spawned through spawnPlannedGroups with its own stream source and centre, so the initial population's streams do not move"
    - "One room check per group, before any spawn; a group enters whole or not at all"

key-files:
  created:
    - src/sim/world/population/repop-places.ts
    - src/sim/world/population/repop-plans.ts
    - src/sim/world/population/repop-room.ts
    - tests/sim/world/population/repopulate.test.ts
    - tests/sim/world/population/repop-places.test.ts
  modified:
    - src/sim/world/population/repopulate.ts
    - src/sim/world/population/repop-streams.ts
    - src/sim/world/population/repop-table.ts
    - src/sim/world/population/spawn.ts
    - src/sim/world/population/pirates.ts
    - src/sim/world/population/groups.ts
    - src/sim/world/population/kit.ts
    - src/sim/world/limits.ts
    - src/sim/world/step.ts
    - src/sim/events.ts
    - tests/sim/world/population/repop-clock.test.ts
    - tests/sim/world/population/spawn-ai.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "Repopulation ceiling (D-01, Phase 26): live entities plus queued traffic and patrols plus the group stay within REPOPULATION_ENTITY_LIMIT (152, provisional until 26-13); nothing is removed (PROJECT.md, FIDELITY E-394)"
  - "A group the world's own bounds refuse (group records, ids) is reported ceiling-skipped too"
  - "An arrival near the witchpoint takes Oolite's witchspace exit pose: heading for the planet at 50 m/s (FIDELITY E-393); the initial population is unchanged"

patterns-established:
  - "planForGate returns undefined for a gate whose place is not ported yet; repopulate reports it unplaced"

requirements-completed: [WORLD-19]

coverage:
  - id: D1
    description: "On a fire, each ported incoming gate that passes adds its group 2 to 5 km from the witchpoint with Oolite's composition, thinking on the same tick"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repopulate.test.ts#repopulate's incoming gates"
        status: pass
      - kind: unit
        ref: "tests/sim/world/population/repopulate.test.ts#should bring a trader group in 2 to 5 km from the witchpoint on the first fire, thinking on that tick"
        status: pass
      - kind: unit
        ref: "tests/sim/world/population/repop-places.test.ts#wormholePosition"
        status: pass
    human_judgment: false
  - id: D2
    description: "Gates settle in script order against a live census: of two gates sharing a cap at cap - 1 only the first creates, and each gate whose draw passed has exactly one outcome"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repopulate.test.ts#repopulate's role caps"
        status: pass
      - kind: unit
        ref: "tests/sim/world/population/repopulate.test.ts#should list every gate once, in script order, when all of them fire"
        status: pass
    human_judgment: false
  - id: D3
    description: "The D-01 ceiling: exactly the limit is created, one more is skipped, nothing is removed (T-26-12)"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repopulate.test.ts#repopulate's entity ceiling (D-01)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The initial population keeps its streams, placement and hashes; no golden or twin hash moved (T-26-14)"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repopulate.test.ts#should draw the group from streams the initial population of that seed never uses"
        status: pass
      - kind: integration
        ref: "wegolite-remote-run.sh run --rm test (301225dc) and run --rm test npm run test:acceptance (bbae6f77, 21 of 21)"
        status: pass
    human_judgment: false

duration: about 47 min (09:36Z to 10:23Z, remote gates included)
completed: 2026-12-11
---

# Phase 26 Plan 08: Repopulation arrivals and the entity ceiling Summary

**Each repopulation fire now settles Oolite's 30 gates in order and brings every ported incoming group (freighters, couriers, smugglers, remote and returning pirate packs) in at the wormhole position, under the script's role caps and the D-01 entity ceiling of 152.**

Nothing changes in play yet: no production caller passes `repop` until 26-12.

## Performance

- **Started:** 2026-12-11T09:36Z (the base commit; the exact start was not recorded)
- **Completed:** 2026-12-11T10:23Z (the last remote gate)
- **Tasks:** 3 (two TDD)
- **Files:** 5 created, 14 modified

## Accomplishments

- `repopulate` walks the gates in script order. Each takes its draw, then its cap against the ships live at that moment, then its group. A ship an earlier gate of the same fire added counts for a later one. The event lists each gate that passed with one outcome.
- `planForGate` builds the group of every ported incoming gate. A returning pack's leader has this system as home, a system of at least government + 1 as destination and the fuel `_setReturnFuel` leaves.
- Groups enter at `wormholePosition`, from their own stateless streams. Ships near the witchpoint face the planet and move at 50 m/s, as Oolite's do.
- `hasRoomFor` is the D-01 check, taken once per group before any spawn. A refused group is `ceiling-skipped`; nothing is removed.
- FIDELITY E-392 and E-393 (faithful) and E-394 (the ceiling's divergence); a new Key Decisions row and the Phase 22 row's amendment.

## Task Commits

1. **Task 1: one freighter group arrives (tracer)**: `8b6b87b4` (test), `900108f6` (feat)
2. **Task 2: every incoming gate, the caps, the ceiling**: `8dbb8fd6` (test), `7e8e1a6f` (feat)
3. **Task 3: the FIDELITY and Key Decisions rows**: `301225dc` (docs)
4. **Added after the remote coverage report**: `bbae6f77` (test), the couriers' two branches

## TDD Gate Compliance

| Task | RED commit | RED failure | Classifier | GREEN commit |
| ---- | ---------- | ----------- | ---------- | ------------ |
| 1 | `8b6b87b4` | the fire created nothing: `expected [] to deeply equal [{gate: 0, outcome: 'created'}]` | RED_EVIDENCE_OK | `900108f6` |
| 2 | `8dbb8fd6` | 26 of 55 failed on their assertions: gates 1 to 8 `unplaced` instead of `created`, no returning packs, no ceiling | RED_EVIDENCE_OK | `7e8e1a6f` |

Tracer gate: after the Task 1 GREEN commit its verify command passed again (610 passed, 1 skipped; typecheck 0) before Task 2 started.

Not strict TDD:

- `repop-places.test.ts` (5 tests) was green at once in the Task 2 RED commit, because it characterises Task 1's code. A mutation showed that its axis property bites (below).
- One Task 2 RED expectation was wrong and was corrected with the GREEN commit. With every gate firing, gate 21 (the outgoing heavy packs) is `cap-skipped`, not `unplaced`, because the two incoming heavy gates have just filled its cap of 2. That is the plan's precedence.
- `bbae6f77` is a test of code that was already there.

Mutations applied together after Task 2 (then restored); 6 tests failed:

| Mutation | Caught by |
| -------- | --------- |
| no mirror of the wormhole point near the axis | `should never lie near the axis on the side away from the planet` |
| the ceiling does not count queued patrols | `should never take live ships and queued traffic and patrols over the limit, nor skip a group that fits` |
| the census always answers 0 | three `repopulate's role caps` tests and `should list every gate once…` |

## Verification

Local (Docker, this worktree):

| Command | Result |
| ------- | ------ |
| `vitest run tests/sim/world/population tests/guards` (Task 2) | exit 0: 61 files, 1240 passed, 1 skipped |
| `vitest run tests/contract/fidelity.test.ts` with `OOLITE_SRC` | exit 0: 24 passed, excerpts verbatim against pin 7437f22 |
| `vitest run tests/sim/world/population/repopulate.test.ts` (`bbae6f77`) | exit 0: 56 passed |
| `lint` (full, the tree of `301225dc`) | exit 0 |
| `typecheck` | exit 0, on `301225dc` and on `bbae6f77` |

`bbae6f77` changes one test file. It got ESLint on that file and Prettier on its directory (both clean), not a second full lint.

Remote (`wegolite-remote-run.sh`):

| Command | Commit | Result |
| ------- | ------ | ------ |
| `run --rm test` (full suite) | `301225dc` | exit 0: 496 files passed, 1 skipped; 16664 tests passed, 174 skipped (514 s) |
| `run --rm test npm run test:acceptance` | `bbae6f77` | exit 0: **21 of 21** (92 s) |

The full suite was not repeated for `bbae6f77`.

Acceptance greps: `export function planForGate` 1; `setReturnFuel(` in pirates.ts 1; `REPOPULATION_ENTITY_LIMIT` in src 6 in 3 files; `export function hasRoomFor` 1; `Repopulation ceiling (D-01, Phase 26)` in PROJECT.md 1; `oolite-populator.js:2348` in FIDELITY.md 2.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `repopulate` needs the layout**

- **Found during:** Task 1
- **Issue:** The spawn needs the system layout, which the clock's call did not pass.
- **Fix:** A `layout` parameter; `step.ts` passes it, and `repop-clock.test.ts` passes it and uses zero rates.
- **Files modified:** `src/sim/world/step.ts`, `tests/sim/world/population/repop-clock.test.ts` (not in the plan's list)
- **Commit:** `900108f6`

**2. [Rule 3 - Blocking] Two helpers beside the gates**

- **Found during:** Task 1
- **Fix:** `repopStream` (one tag's stream of a gate) in `repop-streams.ts` and `builderOfGate` in `repop-table.ts`, so that the plan and the roll share one branch rule.
- **Commit:** `900108f6`

**3. [Rule 2 - Fidelity] The pose out of witchspace**

- **Found during:** Task 1
- **Issue:** Oolite turns a ship added within a scanner range of the witchpoint towards the planet at 50 m/s (`Universe.m:2668-2686`, `ShipEntity.m:11800-11814`). The plan did not mention it; a random pose would have been a silent divergence.
- **Fix:** Ported for repopulated groups only, with FIDELITY E-393.
- **Commits:** `900108f6`, `301225dc`

**4. [Rule 3 - Blocking] `buildPiratePack` takes a route**

- **Found during:** Task 2
- **Issue:** A returning pack is a third wrapper, which the `remote: boolean` parameter could not name.
- **Fix:** `route: "local" | "remote" | "returning"`. The callers in `groups.ts` and `spawn-ai.test.ts` changed mechanically; the docs in `kit.ts` and the outcome doc in `events.ts` were brought up to date.
- **Commit:** `7e8e1a6f`

### Readings of the plan

- **The buoy cone.** The plan says "on the planet side". The script mirrors a point on the side away from the planet (Oolite's z below 0 is Wegolite's z above 0). The script is followed.
- **A capped gate's sub-branch draw.** The plan asks that it takes none. The draws are stateless, so this cannot be seen from outside; 26-05's gate tests cover it.
- **FIDELITY E-391.** Its line reference for `repopulate` moved from 89 to 186.

## Open Items

- **Pre-existing, not changed:** the initial population's interceptor wing at the witchpoint still starts at a random orientation and speed 0, where Oolite gives it the witchspace exit pose. Porting it would move twin hashes, which this plan may not do. It has no todo yet.
- `src/sim/world/view.ts:236` and `src/sim/ai/priority/helpers.ts:33` say that `STATUS_EXITING_WITCHSPACE` is never answered yet. That stays true (E-392): Oolite clears it inside the same call.

## Notes for later plans

- **26-09, 26-10:** extend `planForGate` (it returns undefined for a gate whose place is not `wormhole`) and replace `unplaced` in `repopulate.ts`, its header and its tests. `planForGate` depends on the facts, world seed, roll and gate alone, so a queued member can be rebuilt at its launch.
- **26-09, 26-11:** ask `hasRoomFor` before queuing. It already counts the queued traffic and patrol entries.
- **26-13:** the measured ceiling is one constant, `REPOPULATION_ENTITY_LIMIT`. `ceiling-skipped` also covers a refusal by the store's group records or ids, so a soak that counts starvation counts both.

## Known Stubs

None. `unplaced` for station and planet gates is planned interim behaviour, asserted by tests; 26-09 and 26-10 replace it.

## Threat Flags

None beyond T-26-12 and T-26-14, both mitigated and tested.

## CHANGELOG

No entry: nothing user-visible changes until 26-12 passes `repop`.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (SKILL.md files), vitest and javascript-testing-expert (Skill tool).

## Self-Check: PASSED

- Files: the 5 created files exist.
- Commits: `8b6b87b4`, `900108f6`, `8dbb8fd6`, `7e8e1a6f`, `301225dc` and `bbae6f77` are in `319e0795..HEAD` (6 commits).
