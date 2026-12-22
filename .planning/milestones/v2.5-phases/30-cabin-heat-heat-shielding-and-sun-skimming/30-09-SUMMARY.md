---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 09
subsystem: sim-ai-priority
tags: [npc, ai, sun-skimming, fuel-scoop, courier, re-pin, fidelity, reachability]
status: complete

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: the NPC heat and skim step with its scooped tenths (plan 30-07), the couriers' insulation 6 (plan 30-08)
provides:
  - "WorldView.heatInsulation(id) (1 for a gone id) and WorldView.randomSpatial(random) (one draw seeds a short-lived generator; randomSpatialFrom in view-impl.ts)"
  - "conditionSunskimPossible, conditionReadyToSunskim, configurationSetDestinationToSunskimStart and End, behaviourSunskim and the two scooping responses as Oolite has them"
  - "the combat step posts one shipScoopedFuel per tenth a ship with an AI skims (postScoopedFuel in src/sim/combat/step.ts)"
  - "FIDELITY E-321 faithful, new E-427 (the course across the sun: a divergence in the generator only); PROJECT.md row 'NPC ships fly to the sun for fuel (Phase 30, D-05, D-06)'"
  - "tests/sim/npc/sun-skim.scenario.test.ts: the moray courier of g0-s17, epoch 1, from its first decision to its jump"
affects: [30-10, 30-11]

actuals:
  tokens: 159812 # chars/4 over the whole diff 4457e2c3..3274b5bc (639,248 chars); FIDELITY.md's padded table rows are 528,328 of them, the rest is about 27,700
  tasks: 2
  commits: 3

plan_head_before: 4457e2c3b939b589db5242a6a2b669f6ee265b3c
plan_head_after: 3274b5bc
commits: 3

tech-stack:
  added: []
  patterns:
    - "an engine random draw (Vector3D.random()) is a view member that takes one draw of the ship's own AI stream and seeds a short-lived generator, as locationFromCode does"
    - "an AI event the combat step owes a handler is posted right after the state it reports is written, so the handler reads the new state"

key-files:
  created:
    - tests/sim/npc/sun-skim.scenario.test.ts
  modified:
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/ai/priority/conditions-route.ts
    - src/sim/ai/priority/configurations.ts
    - src/sim/ai/priority/behaviours.ts
    - src/sim/ai/priority/responses.ts
    - src/sim/combat/step.ts
    - tools/ai-harness/ai-reach.ts
    - tools/ai-harness/ai-reach.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/oracles/ai/schema.ts
    - tests/guards/ai-reachability.test.ts
    - tests/sim/combat/npc-heat.test.ts
    - tests/sim/world/view.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/conditions-route.replay.test.ts
    - tests/sim/ai/priority/configurations.property.test.ts
    - tests/sim/ai/priority/configurations.replay.test.ts
    - tests/sim/ai/priority/behaviours.replay.test.ts
    - tests/sim/ai/priority/responses.property.test.ts
    - tests/sim/ai/priority/responses.replay.test.ts
    - tests/sim/ai/priority/helpers.property.test.ts
    - tests/sim/ai/priority/trees.replay.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/npc/oracle-runner.ts
    - tests/app/session/tick-parity.test.ts
    - tests/app/session/repop-session.test.ts
    - tests/app/session/flight-start-parity.test.ts
    - tests/e2e/traffic.spec.ts
    - tests/e2e/repopulation.spec.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "NPC ships fly to the sun for fuel (Phase 30, D-05, D-06): the sun-skim branches of the priority AI are ported for every tree with no narrowing; the population gives them couriers; the cut E-321 is closed"
  - "Vector3D.random() in configurationSetDestinationToSunskimEnd is the view member randomSpatial: one draw of the ship's own AI stream seeds a short-lived generator (FIDELITY E-427, a divergence in the generator only)"
  - "Five pins re-pinned in Task 1 for the one cause (couriers set course for the sun); the kill twins and every other pin hold; Task 2 moves no pin"

requirements-completed: []

duration: 61min
completed: 2026-12-18
---

# Phase 30 Plan 09: Couriers Skim the Sun Summary

**A courier short of fuel now does what Oolite's priority AI does: it flies to the sun, skims it to a full tank, then jumps. The AI reads the ship's heat insulation and the engine's random vector through two new world-view members, and the combat step posts one `shipScoopedFuel` per tenth. FIDELITY E-321 is closed.**

## Performance

- **Duration:** about 61 min of commits (base 03:21, last task commit 04:22, local time), plus the remote runs
- **Completed:** 2026-12-18
- **Tasks:** 2 of 2 (Task 1 has a pre-step commit for the view members)
- **Files modified:** 35 (one created)

## Accomplishments

- `WorldView.heatInsulation` and `WorldView.randomSpatial` (`c3d09003`). Every fake view gives `heatInsulation: 1`. Fake views that must never draw a vector throw from `randomSpatial`.
- Task 1 (`881c7471`) ports `conditionSunskimPossible` (`:1998-2006`) and `configurationSetDestinationToSunskimStart` (`:4662-4671`), so a courier short of fuel sets course for the sun's centre at 1.125 sun radii. Five pins moved for this one cause. Each was measured field by field (table below).
- Task 2 (`3274b5bc`) ports the rest of the skim: `conditionReadyToSunskim` (`:1957-1960`); `configurationSetDestinationToSunskimEnd` (`:4648-4659`, one draw through `randomSpatial`); `behaviourSunskim`; and the two scooping responses (`:6166-6178`), so `RESPONSE_CUTS` loses its two rows. The combat step's `postScoopedFuel` posts one `shipScoopedFuel` per tenth, after the tenth is written. The reachability record no longer has a SUNSKIM cut, `shipScoopedFuel` names `src/sim/combat/step.ts` as its producer, and no manifest row names E-321. No pin moved.
- The scenario follows the moray of g0-s17 (epoch 1, fuel 14 tenths, insulation 6) all the way:
  - after 5 s, its destination is the sun's centre at 1.125 R;
  - moved to 1.35 R on its own line, it comes nearer than 1.15 R;
  - it fills its tank to 70 and jumps 3,934 steps (32.8 s) after it entered the skim zone;
  - it comes no nearer than 1.123 R and gets no hotter than 79 degrees;
  - no ship without the insulation for it heads for the sun, and no other ship's tank changes.

## Task Commits

1. **Pre-step: the view members.** `c3d09003` (feat): give the AI's world view heatInsulation and randomSpatial
2. **Task 1: the flight to the sun (tracer).** `881c7471` (feat): couriers short of fuel set course for the sun
3. **Task 2: the skim, the event and the cut closed (tdd).** `3274b5bc` (feat): couriers skim the sun to a full tank and jump

The three commits follow one another, with no other game code between them, so all three can be reverted together. The Task 1 commit message says that until Task 2, a courier that arrives at 1.125 R waits there, and that the two commits are never reverted or released apart.

## Pins moved (Task 1 only; standing v2.5 approval with the Phase 30 extension)

Cause at every pin: a courier short of fuel now sets course for the sun. The method: dump every `hashWorld` input text, once with the new code and once with the HEAD versions of `conditions-route.ts` and `configurations.ts` mounted over it (that run gives every old value back), then diff the texts field by field. Line counts are equal everywhere. Only courier mother ships (`role:"trader-courier"`, `ins:6`) differ, in `p`, `q`, `steer`, `nav` and one `__cache` slot. `nav` is the sun's centre at 1.125 sun radii (95,005.232391 m or 134,523.435402 m) instead of the station at 15 km. The `__cache` slot is `friendlyStationExists`, which only the station branch sets; for `e112` its cached position differs as well. No other line moves.

| Pin | Old | New | Ships that differ | Node = browser |
|---|---|---|---|---|
| `POPULATED_AI_HASH` (`tick-parity.test.ts`, copy in `traffic.spec.ts`) | a14d03ec | 885ccf0a | e106 adder, e107 Fer-de-Lance (fuel 34) | yes, remote e2e 5 passed at 881c7471 and 3274b5bc |
| `REPOP_HASH` (`repop-session.test.ts`, copy in `repopulation.spec.ts`) | 0ec035a1 | f4955389 | e112 moray (fuel 14) | yes, same runs |
| `PLAIN_HASH` (`repop-session.test.ts`) | 6f092112 | a63361a4 | e112 moray (fuel 14) | Node only |
| `FROZEN_DEATH_RAM` world hash after 240 ticks (`flight-start-parity.test.ts`) | e770c38a | 3fc856d8 | e104, e105 adders (fuel 26) | Node only |
| `FROZEN_ONISQU` world hash after 240 ticks (`flight-start-parity.test.ts`) | e4d3e45b | 88677759 | e105 Fer-de-Lance (fuel 42) | Node only |

The kill twins `HASH_60_AFTER_KILL` and `DAMAGE_HASH_60_AFTER_KILL` did not move, and neither did any other pin, golden or fixture. The start records of the frozen flight-start runs did not move either. REPOP and PLAIN match the values that RESEARCH predicted.

## Verification

- Pre-step: typecheck 0; the targeted test run passed 91 files and 3,379 tests; lint 0.
- Task 1 verify (the plan's `<automated>` list plus lint and typecheck), local: 146 files and 4,778 tests passed, 3 skipped; lint 0 after Prettier fixed the whitespace of two test files; typecheck 0.
- Task 2 verify, local: 196 files and 5,983 tests passed, 3 skipped; lint 0; typecheck 0.
- `tests/contract/fidelity.test.ts` with `OOLITE_SRC` (the pinned tree 7437f22): 24 of 24 passed. The E-427 excerpt matches the source verbatim.
- Remote e2e (`traffic.spec.ts`, `repopulation.spec.ts`), exit 0 with 5 passed both times: at 881c7471 (Task 1) and at 3274b5bc (Task 2).
- Remote full `test` at 3274b5bc: exit 0 in 621 s. Unit: 551 files passed and 1 skipped; 18,453 tests passed and 175 skipped. Second project: 348 of 348 passed. This commit holds all of the plan's code, test and document changes.
- Acceptance checks:
  - `rg -q '"fidelity": "E-321"' manifest.json` exits 1 (the count was 6 after Task 1);
  - `rg -q 'sun-skimming is out of reach' responses.ts` exits 1;
  - the E-427 heading exists;
  - `rg -q 'NPC ships fly to the sun for fuel' .planning/PROJECT.md` exits 0;
  - `git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` is empty.

## Guard mutations (each in a scratch copy under /tmp, mounted read-only; the scratch is deleted)

- **Task 1:** insulation `>=` instead of `>` in the speed arm of `conditionSunskimPossible`. Result: `conditions-route.replay.test.ts` fails 1 of 53 ("should say no to insulation of exactly 1000 / top speed, and yes just above it").
- **Task 2:** the `postAiEvent(... "shipScoopedFuel")` line of `step.ts` removed. Result: 3 files fail.
  - The reachability guard reports "events.shipScoopedFuel: the manifest names src/sim/combat/step.ts but nothing produces it".
  - The courier jumps after 5,693 steps instead of the pinned 3,934 (47.4 s against 32.8 s).
  - The combat test of one event per tenth fails.

## Decisions Made

- The view members, the destinations and the pins follow the three reviewer answers given in the brief:
  - one draw of the ship's own stream seeds a short-lived generator;
  - the five pins are re-pinned under plan 30-08's conditions, and the Node-only pins have their whole `hashWorld` input diffed;
  - no tree is narrowed.
- `configurationSetDestinationToSunskimEnd` checks that the sun and the ship both have a body before it draws. Without either, it writes nothing and draws nothing. Oolite draws first, but its script never runs for a ship that is gone.
- `scooping_shipScoopedFuel` compares the tank in tenths with 70. Oolite compares `fuel * 0.1 == 7`, and for 70 tenths that is exactly 7.0 in doubles, so the two agree.

## Deviations from Plan

### Auto-fixed Issues

1. **[Rule 3, blocking] `tests/oracles/ai/schema.ts` gains an optional `heatInsulation` ship fact** (pre-step, `c3d09003`). `replay.ts`'s `fakeView` answers `heatInsulation` from the recorded ship, and the schema has to admit the field. The file was not in the plan's list.
2. **[Rule 2, missing test] `tests/sim/combat/npc-heat.test.ts` gains two `shipScoopedFuel` cases** (Task 2). They show one event per tenth and that the tank is read after the write (67, 68, 69, 70). They also show that a ship without an AI, or without scoops, gets no event. The scenario cannot see the AI queue, so these cases test the event line in `step.ts` directly. The file was not in the plan's list.
3. **[Rule 1, wrong place] The "never skims" sentence was in E-321's row, not E-396's.** The plan said E-396 should lose its sentence that such a trader never skims, but E-396's row and excerpt have no such sentence. The sentence was in E-321's row, which now says that a station-launched sunskim trader has the insulation but starts with a full tank, so it has no need to skim.
4. **[Rule 1] The FIDELITY row of the NPC heat step (row 414) pointed at the `stepShipHeat` call.** The remap script placed it on the line above, so I set it by hand to `step.ts:770`.
5. **The scenario reads the tank on the step before the jump.** The jump spends the route's fuel (`departure.ts:1429`, Oolite's `fuel -= 10 * dist`), so the courier's tank after the jump is 14, not 70. This is a scenario detail, not a code change.
6. **`trees.replay.test.ts` cases gain the generated fields `insulation` and `spatial`** (pre-step), so the view they build answers the two new members.

## Known Stubs

None.

## Threat Flags

None. No new network, storage or input surface. T-30-23 is covered by the properties of both destinations in `configurations.property.test.ts`. T-30-24 is covered by the one-draw tests and the unchanged kill twins. T-30-29 is covered by the pin table above.

## Next Phase Readiness

- Plan 30-10 starts with the three acceptance runs (20-seed, collisions, traffic). They are not part of this plan. A red run has one possible cause: this plan's three commits, which are reverted together.
- Plan 30-10 can record committed fixtures that reach `conditionSunskimPossible`, `conditionReadyToSunskim` and both destinations. Their `UNREACHED` reasons in `conditions-route.replay.test.ts` and `configurations.replay.test.ts` name plan 30-10, so a fixture that reaches them fails the sweep until it is replayed.
- The `ai-reach.ts` tool keeps the committed statuses on a rerun, so cut-to-port changes in the manifest are made by hand. Both reruns of this plan were byte-identical to the hand edit.

## Self-Check: PASSED

The created and key files exist. The commits c3d09003, 881c7471 and 3274b5bc are ancestors of HEAD, and `git rev-list --count 4457e2c3..3274b5bc` is 3.
