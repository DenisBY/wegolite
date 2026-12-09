---
phase: 25-police-legal-status-bounty-and-rating
plan: 15
subsystem: sim/world/population, sim/ai/priority
tags: [police, bounty-hunters, switch-on, populator, priority-ai, soak]
status: complete
open_verdict: "soak: two frozen checks fail (class 4 outside the D-28 shape; a launched defence ship's launch pause flagged asleep); the consensus decides"
requires:
  - 25-10 (police and hunter trees)
  - 25-12 (patrol wingmen in two groups)
  - 25-14 (station defence launches)
provides:
  - populated police fly their police tree by primary role from the spawn
  - light bounty hunters fly the hunter tree from the spawn
  - station patrol and witchpoint wing take up to 16 escorts
  - a wingman's group read as its leader's escort group in the fight and launch readers
affects:
  - every populated world with police or light hunters (ordinary play)
  - POPULATED_AI_HASH (Node twin and browser row)
tech-stack:
  added: []
  patterns: [arms-off override run as hash-cause proof and RED evidence]
key-files:
  created:
    - tests/sim/world/population/law-spawn.test.ts
    - tests/sim/ai/priority/patrol-group-readers.test.ts
  modified:
    - src/sim/world/population/spawn.ts
    - src/sim/world/population/police.ts
    - src/sim/world/population/table.ts
    - src/sim/world/population/groups.ts
    - src/sim/ai/priority/configurations.ts
    - src/sim/ai/priority/conditions-combat.ts
    - tests/sim/world/population/spawn-ai.test.ts
    - tests/sim/world/population/groups.oracle.test.ts
    - tests/sim/world/population/plan.oracle.test.ts
    - tests/sim/ai/scenarios/law-patrol.scenario.test.ts
    - tests/sim/world/ai-cadence.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/app/session/traffic.test.ts
    - tests/e2e/traffic.spec.ts
    - FIDELITY.md
    - CHANGELOG.md
    - docs/PERFORMANCE.md
    - .planning/PROJECT.md
decisions:
  - "No leader-role write for interceptor patrols: every interceptor is already primary role police (Universe.m:3652-3655), so its leader has the role police"
  - "configurationAcquireCombatTarget and conditionAllEscortsInFlight read a wingman's group through shipGroupShipsOf (E-301 point 3, Rule 2)"
  - "The defence ship idling at N=1804 in the populated twin is faithful: the hook attacker 129 is CLASS_POLICE, and a police ship drops a police target on its next update (ShipEntity.m:2147-2150)"
  - "POPULATED_AI_HASH re-pinned ddf9b300 -> d12b7c97: the two new tree arms are the only cause"
requirements: [AI-04, AI-05]
metrics:
  duration: "about 6 h (most of it remote runs and the soak diagnosis)"
  completed: 2026-12-09
estimate:
  tokens: 130000
  tasks: 3
actuals:
  tokens: 52600
  tasks: 3
  commits: 6
plan_head_before: 96cea24bc52d8d097f9ae679cb849af2839c1a98
plan_head_after: fac0f6680874f85fb9cc8ee64684c73b72d5836b
---

# Phase 25 Plan 15: Police and light hunters switched on Summary

Every populated police ship now flies its police tree, and every light bounty hunter the hunter tree, from the spawn. The station patrol and the witchpoint wing take up to 16 escorts. A wingman's group is read as its leader's escort group in the two remaining readers. Node and the browser agree on the re-pinned populated twin, and verify and both acceptance runs pass on the remote. The soak stays inside the cap and the budget but fails two frozen checks; the consensus has to decide those (see "Open: the soak").

## Commits

| Task | Commit | Type | What |
| --- | --- | --- | --- |
| 1 (RED) | `cceb1f2a` | test | law-spawn, spawn-ai, groups oracle and populated police scenarios, failing |
| 1 (GREEN) | `a01f20ba` | feat | `POLICE_AI_FILE` and `HUNTER_AI_FILE` arms in `treeOfAiFile`; patrol and wing capacity 16; the `maxEscorts` cut removed |
| E-301 (RED) | `4ab61206` | test | `patrol-group-readers.test.ts`, failing |
| E-301 (GREEN) | `3aacc361` | fix | `shipGroupShipsOf` in `configurationAcquireCombatTarget` and `conditionAllEscortsInFlight`; E-301 amended |
| 2 | `a3cfb840` | test | anarchy scenarios, police cadence case, accuracy check, re-pins, E-331, traffic.test, prettier |
| 3 | `fac0f668` | docs | PERFORMANCE soak section, PROJECT.md row |

## The twin re-pin

| Constant | File | Old | New | Cause (measured) |
| --- | --- | --- | --- | --- |
| `POPULATED_AI_HASH` | `tests/app/session/tick-parity.test.ts` | `ddf9b300` | `d12b7c97` | With the two new arms switched off (container-only override of `spawn.ts`) all 32 tests of the file pass on the old pins. A world-text diff at N shows only the light hunters e108-e109 and the police e124-e128 flying (`ai:priority`, new positions) and group record `124,124,added` becoming `124,124,124/127/125/126,added`. |
| `POPULATED_AI_HASH` | `tests/e2e/traffic.spec.ts` | `ddf9b300` | `d12b7c97` | Follows the Node twin. The remote browser run gives the same hash (below). |

No AI-off hash, debris golden or other twin moved. `POPULATED_AI_PIN_TICK` 1804 and the first-shot tick 604 hold.

## Verification results

| Command | Commit | Result |
| --- | --- | --- |
| `docker compose run --rm test npx vitest run tests/sim/ai/scenarios tests/app/session tests/sim/world/threat.test.ts tests/sim/world/ai-cadence.test.ts` (local) | working tree = `a3cfb840` | `Test Files 41 passed (41)`, `Tests 1148 passed (1148)` |
| `docker compose run --rm lint` (local) | `a3cfb840` | `All matched files use Prettier code style!` |
| fidelity contract (local, Oolite archive 7437f22) | `a3cfb840` | `Tests 24 passed (24)` |
| remote `e2e ... combat.spec.ts traffic.spec.ts` | `a3cfb840` | `6 passed (2.3m)`, exit 0 |
| remote `verify` | `a3cfb840` | unit `483 passed, 1 skipped (484)` files, `16208 passed, 173 skipped`; e2e `28 passed (2.2m)`; exit 0 |
| remote `test npm run test:acceptance` | `a3cfb840` | `Tests 21 passed (21)`, exit 0 |
| remote `test npm run test:acceptance:collisions` | `a3cfb840` | `Tests 21 passed (21)`, exit 0 |
| remote `e2e ... anarchy.spec.ts population-anarchy.spec.ts` | `a3cfb840` | `2 passed (59.5s)`, exit 0 |
| remote soak `tests/measure/soak.measure.ts` | `a3cfb840` | `Tests 3 failed (3)`, exit 1: `d28OutsideShape` 1 in each run (see below) |
| remote soak variant, Arazaes `g0-s92` epoch 5, reading 1 | `a3cfb840` | `1 failed`, exit 1: wake check (see below) |
| remote soak control, arms off, reading 1 | `a3cfb840` | `1 passed`, exit 0 |

Acceptance greps: `rg -c "Police keep .ai: null. until Phase 25" FIDELITY.md` gives no match (0); `rg -c "Phase 25 populated soak" docs/PERFORMANCE.md` gives 1; `rg -c "plan 25-15" .planning/PROJECT.md` gives 1.

The police cadence case counted **211 police shots at 30, 60 and 144 Hz each** (status 64 at the end; the first `laserFired` of the run at tick 256). With the two arms off it fails with `expected 0 to be greater than 0`.

## Open: the soak

The cap rule and the budget are met: reading peaks 167 (rule at 200), p99 2.881 and 2.707 ms (budget 8.3). No AI fault, no dropped event, no repair, no non-finite value. Two frozen checks fail. Under the soak header both go to the standing test-decision consensus, which I did not run:

1. **Class 4 outside the D-28 shape** (`d28OutsideShape = 1` in reading 1, reading 2 and the listener). In the readings, sidewinder escort 124 of docking trader 121 dies at tick 408768. A remote trace shows its path: it forms up about 1.1 km from the station centre, then gets the pre-queue `BACK_OFF` answer (stage -4, `departure.ts` `stationAnswer`). That answer sends it away from the dock point, which is on the far side of the station from the escort. The escort therefore flies through the hull, from 1 092 m to 613 m from the centre, at 370 m/s. Station alert 1, no queue, no launch, no police or hunter near. In the listener, trader 101 dies on stage 7. The arms-off control passes, with 7 class-4 kills, all in shape. The new trees change the trajectories, not the docking stand-in that kills, which WORLD-13 replaces in v2.5.
2. **Wake check in the Arazaes reading.** Ship 287 is a defence Viper the station launched at tick 196815. It sits in the Phase 23 launch pause (`pausedAi`: `wakeTick` 0, `nextThinkTick` at `MAX_AI_TICK`, `launchEndTick` 197191) for 376 ticks, then gets a wake at 197205. The soak's check predates station launches (25-13, 25-14) and has no launch exemption. In the g0-s166 runs the station launched nothing, so nothing was flagged there.

## Carried items

- **Patrol wingmen readers (E-301 point 3): done** (Rule 2, `4ab61206` and `3aacc361`). Four behaviour tests: a wingman is not drawn into an outsider's fight but joins its leader's, and `conditionAllEscortsInFlight` judges a wingman by its leader's escort group. FIDELITY E-301 is amended.
- **Defence ship e130 idle at N=1804: not a fault, no change.** A per-tick trace shows e130 launched at 1632 with target 129 and losing it at 1633. Every reconsider (about every 76 ticks) sets 129 again, and the next update clears it again. Ship 129 is the hook's test attacker, a `CLASS_POLICE` Viper, and a police ship drops a police target on its next update (`ShipEntity.m:2147-2150`, `src/sim/world/lost-target.ts`). The station's own target (129) is unaffected because the station is not police. This is faithful; the twin's attacker class is what makes it visible.

## TDD Gate Compliance

| Gate | Evidence | Verdict |
| --- | --- | --- |
| Task 1 RED | `.gsd/tdd-evidence/25-15/red-task1b.json` (spawn-ai "police the police tree") | RED_EVIDENCE_OK |
| Task 1 GREEN | `a01f20ba`; population + law-patrol 539 passed, guards 586 passed | passed |
| E-301 RED | `.gsd/tdd-evidence/25-15/red-readers.json` | RED_EVIDENCE_OK |
| E-301 GREEN | `3aacc361`; priority, AI oracles and law-patrol, 1904 passed | passed |
| Task 2 RED | `.gsd/tdd-evidence/25-15/red-task2.json` (police cadence case with both arms off, a container-only override) | RED_EVIDENCE_OK |
| Task 2 GREEN | `a3cfb840` (test-only: it tests Task 1's code) | passed |

The first Task 1 record (`red-task1.json`) was INVALID_RED: a multi-line assertion message broke the TAP. It was replaced by `red-task1b`.

## Deviations from Plan

1. **[Rule 1 - plan premise] No leader-role write for interceptors.** The plan expected the interceptor patrol's leader to need the role `police`. `createPlannedShip` already maps the interceptor to primary role `police` (`Universe.m:3652-3655`), so the tests expect `police` roles and the `viper-interceptor` hull, and no write was added. Behaviour equals Oolite's.
2. **[Rule 2] E-301 readers** (carried item 1), in files outside the plan's list: `configurations.ts`, `conditions-combat.ts`, the new `patrol-group-readers.test.ts`.
3. **[Rule 1 - plan premise] The police accuracy check is not a regression test.** Populated ships have carried their setup accuracy since Phase 22: the spawn writes `initialAccuracy` and police draws fold to 0..5. The check passes with or without the switch-on, and its name and comment say so. The E-331 amendment therefore drops the police sentence and limits the lazy-draw gap to ships spawned without a setup draw (test-hook ships and launches without a populator draw). `src/sim/world/threat.ts` needed no change, and its citation `:162` still holds.
4. **Files outside the plan's list:** `tests/sim/world/population/plan.oracle.test.ts` (the removed `maxEscorts` cut), `tests/app/session/traffic.test.ts` (police and light hunters are no longer inert), `src/sim/ai/priority/configurations.ts`, `src/sim/ai/priority/conditions-combat.ts`, `tests/sim/ai/priority/patrol-group-readers.test.ts`.
5. **Not touched although listed:** `src/sim/world/population/kit.ts`, `src/sim/world/threat.ts`, `tests/sim/ai/scenarios/fight-twin.scenario.test.ts` and `tests/e2e/combat.spec.ts` had nothing to change. Both cadence cases of today still have their fights, and no other twin moved.
6. **Prettier** on two files committed earlier in this plan. The E-301 amendment widened a FIDELITY table column, so the whole table was re-padded; a whitespace-insensitive diff shows only the E-331 text.
7. **Extra reading system:** the census's most populated world with government 4 or more is Timabi (`g3-s239`, 132 ships), but the twin builds galaxy 0 only, so Arazaes (`g0-s92`, 131 ships, epoch 5) was used.

## Seed search (anarchy scenarios)

Riedquat (`g0-s46`), epochs 1 to 12, keeping the first light hunter pack and the pirate with the largest cargo and a bounty over 25:

- Epochs 6, 8 and 10 end in a hunter kill and a pod in a hunter's hold within two minutes. Epoch 10 is the soonest: kill at 2895, pod at 4079, no `killRewarded`. The test uses epoch 10.
- Epochs 1, 4 and 12 have no kill in 12 minutes.
- Epoch 2 has its kill only after about 6 minutes.
- Epoch 3 has no such pirate.

## Notes for later plans

- The station's launch churn against a light hunter (Arazaes) is worth a fidelity look. Hunter 189 attacked trader 123 (bounty 9, over half the corporate state's threshold of 14). The station queued police against the hunter up to its cap of 8. Each launched ship, after its launch pause, dropped its target and docked again, and five police Vipers died at the station mouth in shape. It is open whether Oolite's station defends an offender against a hunter in this way (the distress path, D-01).
- The soak's wake check needs a launch exemption, or the launch pause needs a wake, before any soak can pass in a world where the station launches. That is a frozen-detector change for the consensus or the owner.
- Update 2026-12-09 (quick task 261209-ode): done as a sanctioned soak header exemption (consensus 3:0, option A); the Arazaes reading rerun at `7afc8ab6` had no ship asleep (8 launched Vipers exempted for 376 ticks each, all released with a pending wake) and passed with exit 0.
- The pre-queue `BACK_OFF` through the hull belongs with WORLD-13 (v2.5).

## Known Stubs

None.

## Threat Flags

None. No new network, storage or input surface.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer`, `vitest`, `playwright-best-practices` (SKILL.md files under `.claude/skills/` and the global `vitest` skill).

## Self-Check: PASSED

The created files exist. Commits `cceb1f2a`, `a01f20ba`, `4ab61206`, `3aacc361`, `a3cfb840` and `fac0f668` are ancestors of HEAD.
