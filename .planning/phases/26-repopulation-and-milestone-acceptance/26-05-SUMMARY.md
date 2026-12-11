---
phase: 26-repopulation-and-milestone-acceptance
plan: 05
subsystem: sim-world-population
status: complete
tags: [repopulator, rates, gates, caps, streams, oracle-replay, fidelity, D-03]

requires:
  - phase: 26-01
    provides: T1 thresholds (RATE_RELATIVE_TOLERANCE, ratesAgree, T1_EXCEPTIONS)
  - phase: 26-02
    provides: repopulator fixtures (35 systems x 10 rolls, 28 edges) and the gate contract in repop-schema.ts
  - phase: 22
    provides: entryRates arithmetic, streams.ts (POPULATION_TAG_CODES, populationDraws), forkSeed purpose "repop" (code 8)
provides:
  - repopulatorRates(facts) with REPOPULATOR_INCOMING_KEYS / REPOPULATOR_OUTGOING_KEYS and the RepopulatorRates type (incoming, outgoing, shuttle)
  - gateDraw(worldSeed, roll, gate, slot) and repopDraws(worldSeed, roll, gate), stateless forks under "repop"
  - REPOPULATOR_GATES (30 frozen gates), rollGate (one gate) and rollGates (the replayed loop), pure
affects: [26-08 (world step calls rollGate gate by gate with a live census), 26-09 (station launches and the sunskim draw), 26-10 (Aegis raiders builder)]

actuals:
  tokens: 26089
  tasks: 3
  commits: 6
plan_head_before: 58e1377ac057f2fb1f16adc8b4918526bc6ecdd2
plan_head_after: a1655916b785c790ba43b69153ace5d87f00f3e3

tech-stack:
  added: []
  patterns:
    - "One private hourly-rate pass (hourlyRates) shared by entryRates and repopulatorRates, each value snapshotted where the script reads it"
    - "Per-gate stateless stream: mix32(forkSeed(worldSeed, roll, \"repop\"), gate + 1), salt 0 for gate slots, population tag codes for builder draws"
    - "Oracle replay keyed by script line: a draw maps to a (gate, slot) only by a gate or sub-branch line, so builder draws never desynchronise it"

key-files:
  created:
    - src/sim/world/population/repop-streams.ts
    - src/sim/world/population/repop-table.ts
    - tests/sim/world/population/repop-rates.oracle.test.ts
    - tests/sim/world/population/repop-streams.test.ts
    - tests/sim/world/population/repop-gates.oracle.test.ts
  modified:
    - src/sim/world/population/plan.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "repopulatorRates returns a third field, shuttle (0.005 * techlevel, oolite-populator.js:1299), so rollGates reads every gate's chance from one RepopulatorRates value"
  - "The assassin rate replaces Math.random() + Math.random() by its mean 1 (deterministic); its gate is a cut, the replay checks the recorded rate structurally"
  - "D-03: no system in range gives an outgoing smuggler rate of 0 (FIDELITY E-387, Key Decisions row \"Isolated system's outgoing smugglers (D-03, Phase 26)\")"
  - "Repopulation draws are stateless forks by roll, gate and slot or tag under purpose repop (FIDELITY E-388; the stream sentence added to the Key Decisions row \"Initial population port (WORLD-08, Phase 22)\")"
  - "The shuttle gate is cut with its own FIDELITY row E-390, quoting PROJECT.md's existing deferral \"Scavengers and shuttles in the populator\"; the other cut gates reuse E-203"

patterns-established:
  - "Pinned literal stream vectors taken from the first implementation and never re-pinned to follow a change"

requirements-completed: [WORLD-19]

duration: 36min
completed: 2026-12-11
---

# Phase 26 Plan 05: The repopulator's rates, gates and streams Summary

**Oolite's `systemWillRepopulate` ported as pure decisions: the two rate tables for every frozen system (28 of 28 rates within 1e-12, D-03 for the isolated system), the 30 gates with their eleven caps and strict sub-branches replayed draw for draw against 350 recorded rolls and 28 edge cases, and stateless per-gate streams under the `repop` purpose.**

## Performance

- **Tasks:** 3 (Task 1 tracer, TDD; Tasks 2 and 3 TDD)
- **Files:** 5 created, 3 modified
- **Duration:** 36 min (03:58Z to 04:35Z)
- **Completed:** 2026-12-11

## Accomplishments

- `repopulatorRates(facts)` (`src/sim/world/population/plan.ts`) gives `$repopulatorFrequencyIncoming` (15 keys) and `$repopulatorFrequencyOutgoing` (14 keys) divided by 180, plus the shuttle's inline chance. The arithmetic is shared with `entryRates` through a private `hourlyRates` pass. That pass snapshots each value where the script reads it:
  - the outgoing pack rates and the `*Return` rates before the remote loop (Pitfall 1);
  - the incoming courier sum without the bottleneck factor (Pitfall 2);
  - the hunter light rate after the division by 3 and before the police fold, which feeds the isolated system's medium and heavy hunter rates.
- The rate replay matches Oolite on every frozen system. Lave has 28 compared rates and g7-s162 has 27. The D-03 pair (0 against the recorded +Infinity) and the structural assassin check are asserted.
- `gateDraw` and `repopDraws` (`src/sim/world/population/repop-streams.ts`) fork every draw from `forkSeed(worldSeed, roll, "repop")`, then by gate and slot or tag. They keep no state between rolls. Property tests show that the draws are in [0, 1), that they differ when any one argument changes, and that they never equal an initial-population stream of the same world. Literal vectors are pinned.
- `REPOPULATOR_GATES`, `rollGate` and `rollGates` (`src/sim/world/population/repop-table.ts`) decide each gate as the script does: a strict draw, then the cap (read only after the draw passed), then a strict sub-branch draw inside the cap. The 30 gates match the recorder's gate contract field for field. The replay decides the same gates, caps, sub-branches and launch places as Oolite in all 35 x 10 recorded rolls and all 28 edges. It also consumes exactly Oolite's gate draws, sub-branch draws and cap reads.
- FIDELITY rows E-386 to E-390 and two PROJECT.md Key Decisions changes: the new D-03 row, and a stream sentence amended into the initial population row.

## Task Commits

1. **Task 1: the rates (tracer)**: RED `0ebe6687` test, GREEN `33366704` feat
2. **Task 2: the streams**: RED `bbe7b90c` test, GREEN `8201daf6` feat
3. **Task 3: the gates**: RED `ca203a67` test, GREEN `a1655916` feat

## TDD Gate Compliance

| Task | RED commit | RED failure | GREEN commit |
| ---- | ---------- | ----------- | ------------ |
| 1 | `0ebe6687` | 6 of 8 failed with `TypeError: repopulatorRates is not a function`. The 2 that passed do not call `repopulatorRates`. The behaviour under test is missing, so no rate assertion was satisfied | `33366704` |
| 2 | `bbe7b90c` | The suite failed to load: `repop-streams.ts` does not exist | `8201daf6` |
| 3 | `ca203a67` | The suite failed to load: `repop-table.ts` does not exist | `a1655916` |

Mutation checks against the GREEN code (each reverted, the scratch copy compared byte for byte):

- Task 1:
  - outgoing pirateLightPacks taken after the remote loop: the replay fails (among others g0-s92, g1-s185, g1-s227);
  - incoming couriers taken with the bottleneck factor: the replay fails (among others g0-s7, g0-s29, g0-s4, g2-s49).
- Task 3:
  - the light pirate cap raised from 6 to 7: 3 tests fail;
  - the 0.83 sub-branch threshold set to 0.5: 4 tests fail;
  - the assassins' two-role cap summed as a single role: 2 tests fail.

Tracer gate: after the Task 1 GREEN commit the verify command ran again (106 of 106 passed) before Task 2 started.

## Verification

Local (Docker, this worktree):

| Command | Result |
| ------- | ------ |
| `docker compose run --rm test npx vitest run tests/sim/world/population/repop-rates.oracle.test.ts tests/sim/world/population/plan.oracle.test.ts` | 2 files, 106 tests passed |
| `docker compose run --rm test npx vitest run tests/sim/world/population/repop-streams.test.ts tests/sim/world/population` | 14 files, 550 passed, 1 skipped |
| FIDELITY contract with `OOLITE_SRC` (pin 7437f22) + `tests/sim/world/population` | 16 files, 586 passed, 1 skipped |
| `docker compose run --rm typecheck` | exit 0 |
| `docker compose run --rm lint` | exit 0 (eslint clean, Prettier clean) |

Remote (`wegolite-remote-run.sh`, committed HEAD `a1655916`):

| Command | Result |
| ------- | ------ |
| `run --rm test` (full Vitest suite) | exit 0: 493 files passed, 1 skipped (518 s) |
| `run --rm test npm run test:acceptance` (20-seed run) | exit 0: 21 of 21, 89 s |

Acceptance greps:

- `rg -c "export function repopulatorRates"` = 1;
- `rg -c -i "outgoing smuggler" FIDELITY.md` = 1;
- `rg -c "Isolated system's outgoing smugglers" .planning/PROJECT.md` = 1;
- `rg -c '"repop"' repop-streams.ts` = 3;
- `rg -c "REPOPULATOR_GATES" repop-table.ts` = 4;
- `rg -c "export function rollGate\("` = 1;
- no `for (const x in`.

`rollGate` is called from no world step code: `rg -n "repop|rollGate" src/sim/world/*.ts` finds only the existing clock and serialiser lines.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The tracer system has no fixture; Lave used instead**

- **Found during:** Task 1
- **Issue:** The plan's tracer system is galaxy 0 system 166. Plan 26-02 removed that fixture as not frozen, so it is not among the 35 system fixtures.
- **Fix:** The tracer test runs on Lave (g0-s7), a frozen fixture with 28 compared rates. Every frozen system is still replayed.
- **Files modified:** `tests/sim/world/population/repop-rates.oracle.test.ts`
- **Commit:** `0ebe6687`

**2. [Rule 2 - Missing functionality] `RepopulatorRates` carries the shuttle's chance**

- **Found during:** Task 3
- **Issue:** The plan's `repopulatorRates` returns two records, but the shuttle gate's chance `0.005 * techlevel` (`:1299`) is in neither table. `rollGates` takes only the rates, the census and the draws.
- **Fix:** A third field, `shuttle`, sits beside `incoming` and `outgoing`. The gate replay takes it from the system's facts.
- **Files modified:** `src/sim/world/population/plan.ts`
- **Commit:** `33366704`

**3. [Rule 2 - Missing functionality] No FIDELITY row covered the repopulator's shuttle cut**

- **Found during:** Task 3
- **Issue:** E-203 records the initial-population cuts: medium and heavy hunters, assassins, Thargoids. It says the shuttles are launched by the station in Phase 26, so no row covered the shuttle gate. The plan says "a gate with no row gets one".
- **Fix:** E-390 records the shuttle gate as decided but launching nothing. It quotes PROJECT.md's existing deferral "Scavengers and shuttles in the populator", so no new Key Decisions row was needed.
- **Files modified:** `FIDELITY.md`
- **Commit:** `a1655916`

**4. [Refactor] `entryRates`' arithmetic moved into a private `hourlyRates` pass**

- **Found during:** Task 1
- **Issue:** The plan asks to reuse `entryRates`' per-hour arithmetic. The repopulator needs values the initial populator does not: pre-loop snapshots, the incoming courier sum, `returnFound` and `hlightBase`.
- **Fix:** `hourlyRates(facts)` computes both sets, and `entryRates` keeps its `initial` code unchanged. `plan.oracle.test.ts` (98 tests, initial population) still passes. No initial-population draw or hash moved.
- **Files modified:** `src/sim/world/population/plan.ts`
- **Commit:** `33366704`

## Notes for later plans

- 26-08: call `rollGate(gate, rates, countRole, (g, s) => gateDraw(worldSeed, roll, g, s))` gate by gate, with the live census between gates. A `fired` outcome whose `status.kind` is `"cut"` spawns nothing.
- 26-09: the station's sunskim draw can take a further slot of the same gate stream (`gateDraw(worldSeed, roll, gate, 2)`). Slots 0 and 1 are the gate and sub-branch draws. Builder draws come from `repopDraws(worldSeed, roll, gate)`.
- CHANGELOG: no entry. Nothing user-visible changes until 26-08 wires the gates into the world step.

## Known Stubs

None. The cut gates are recorded cuts (E-203, E-390), not stubs.

## Threat Flags

None. No new network, storage or trust-boundary surface. T-26-11 (stream coupling) is mitigated: the `repop` purpose is apart from `pop` by property test.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (SKILL.md files), vitest and javascript-testing-expert (Skill tool).

## Self-Check: PASSED

- Files: the five created files exist.
- Commits: 0ebe6687, 33366704, bbe7b90c, 8201daf6, ca203a67 and a1655916 are all in `58e1377a..HEAD`.
