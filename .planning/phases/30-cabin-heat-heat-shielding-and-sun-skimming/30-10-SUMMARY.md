---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 10
subsystem: sim-ai-priority
tags: [npc, ai, sun-skimming, courier, escorts, acceptance, oolite-comparison, recorder, determinism, fidelity]
status: complete

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: NPC heat and the skim step (plan 30-07), the couriers' insulation 6 (plan 30-08), the couriers' route to the sun (plan 30-09)
provides:
  - "the three acceptance runs and the comparison with headless Oolite at 88a5b7f6: all green, the courier rows agree again"
  - "recorded Oolite scenario trader/sun-skim (the courier flies to the sun, skims across it twice and jumps) and its replay in both frames"
  - "the recorder answers Vector3D.random() (fact system.randomVector) and ShipEntity heatInsulation"
  - "tests/sim/npc/sun-skim.scenario.test.ts: the burning escorts of the g0-s209 boa and the moray's run hashed in two step patterns (QUAL-16)"
  - "FIDELITY E-428 (faithful): the escorts of a courier burn at the sun, as in Oolite"
affects: [30-11]

requirements-completed: [AI-16, QUAL-16]

actuals:
  tokens: 28431 # chars/4 over the diff 88a5b7f6..7444177f (113,722 chars; the one-line fixture sun-skim.json is 51,176 of them)
  tasks: 2
  commits: 2

plan_head_before: 88a5b7f6cc8f6799a50dd0545adcea1aaa4552f0
plan_head_after: 7444177f
commits: 2

coverage:
  tests-added:
    - "tests/sim/npc/sun-skim.scenario.test.ts: 5 new cases (the step-pattern hash case; four cases on the escorted boa)"
    - "tests/sim/ai/priority/trees.replay.test.ts: trader/sun-skim under the trader-courier tree, and in Wegolite's mirrored frame"
    - "tests/sim/ai/priority/conditions-route.replay.test.ts: the recorded courier is not ready at the station and ready at each think within 1.15 radii"
    - "tests/sim/ai/priority/fake-view.test.ts: randomSpatial answers the recorded vector, and throws without one"
    - "tests/oracles/ai/ai.self.test.ts: trader/sun-skim is a required fixture"
  unreached-removed:
    - conditionReadyToSunskim, conditionSunskimPossible (conditions-route.replay)
    - configurationSetDestinationToSunskimEnd, configurationSetDestinationToSunskimStart (configurations.replay)

tech-stack:
  added: []
  patterns:
    - "a reflection turns the sign of a cross product: a vector crossed with a mirrored offset replays as minus the mirrored vector"
    - "a scenario run hashes the world every 120 steps, and the same run in frames of 1/30 s through the fixed-step accumulator must give the same hashes"

key-files:
  created:
    - tests/oracles/ai/fixtures/trader/sun-skim.json
  modified:
    - tools/ai-harness/ai-host.ts
    - tools/ai-harness/ai-record.ts
    - tests/oracles/ai/schema.ts
    - tests/oracles/ai/ai.self.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/pirate-replay.ts
    - tests/sim/ai/priority/fake-view.test.ts
    - tests/sim/ai/priority/trees.replay.test.ts
    - tests/sim/ai/priority/conditions-route.replay.test.ts
    - tests/sim/ai/priority/configurations.replay.test.ts
    - tests/sim/npc/sun-skim.scenario.test.ts
    - FIDELITY.md
    - .planning/todos/pending/2026-12-11-repop-comparison-courier-destinations.md

decisions:
  - "The escorted boa flies its whole way in from where the world puts it (3.2 sun radii), not moved to 1.35 radii: moved there, its escorts reach at most 240 degrees before the boa jumps and none burns (measured)"
  - "The escorted run removes every ship but the boa and its escorts before the first step; the group's outcome is the same with and without them (measured), and the run takes a quarter of the time"
  - "The step-pattern case reuses the moray run's own hashes and flies the run once more in frames, so the scenario file stays under 60 s"

metrics:
  duration: about 1 h 30 min
  completed: 2026-12-18
---

# Phase 30 Plan 10: The couriers' route to the sun, proved Summary

**The acceptance runs stay green with couriers skimming, the courier rows of the comparison with headless Oolite agree again, Oolite's own script replays a courier's whole skim through our port, and the g0-s209 boa's four escorts burn at 1.33 sun radii with nobody credited, as in Oolite (FIDELITY E-428).**

## Commits

| Task | Commit | What |
| ---- | ------ | ---- |
| 1 | 4f0d1bf7 | `docs(30-10)`: the comparison agrees again; the todo's sun half is settled, the todo stays pending for the rock hermit |
| 2 | 7444177f | `test(30-10)`: recorder, fixture, replay, scenario and FIDELITY E-428 |

No change under `src/`. No pin, golden, threshold, detector, measure file or frozen harness file moved.

## Task 1: the acceptance runs and the comparison

All four runs ran on the remote at snapshot 88a5b7f6 (this plan's base; this plan changes no game code, so it is the code the runs judge).

| Run | Command | Exit | Tests | Wrapper | Vitest |
| --- | ------- | ---- | ----- | ------- | ------ |
| 20-seed | `npm run test:acceptance` | 0 | 21 passed | 90 s | 87.47 s |
| collisions | `npm run test:acceptance:collisions` | 0 | 21 passed | 94 s | 92.56 s |
| traffic | `npm run test:acceptance:traffic` | 0 | 21 passed | 1,913 s | 1,910.59 s |
| comparison | `npx vitest run --config vitest.measure.config.ts tests/measure/oolite-comparison.measure.ts` | 0 | 72 passed | 2,128 s | 2,125.59 s |

Logs: `/tmp/wegolite-30/route/{acceptance,collisions,traffic,comparison}.log`, copies as `/tmp/wegolite-30/route/30-10-*.log`.

### Against 30-08's runs (normalised per COMMANDS.md)

- 20-seed and collisions: 21 lines each, `diff` exit 0 against 30-08's. Nothing moved.
- Traffic: 21 lines. 14 of the 20 seed lines differ, and only in `finalHash`; every violation count, floor and reading is equal, and the TOTALS line is unchanged. Unchanged seeds: g0-s18 epochs 1, 4, 6, 7, 10 and g0-s219 epoch 5.
  - Changed: g0-s18 epochs 2, 3, 5, 8, 9 (7cb85e58 to e47510e7, d100208d to 849c21f5, 61a0ff5c to ec3e1a7e, 7568893c to 63cae1f2, abe5695d to 5bc6c7cf) and g0-s219 epochs 1, 2, 3, 4, 6, 7, 8, 9, 10 (f0651485 to 9d0d3e3f, 17dac999 to ffbfc417, 78f98db9 to af3dd52d, 13575456 to 8ac49ffb, 25e449f2 to e666bde3, 2ca5c25a to e47ffb64, 514f1627 to 92319bb3, bbc9232f to 07a7a3f4, 48bb5ba5 to 730ccfd7).
  - Cause, measured for all 14: a scratch runner under `/tmp` ran `trafficTwin` for the 36,000 steps once on the 30-08 tree (`src` and `tests/helpers` of b0713c4b mounted over the checkout) and once at HEAD, and compared the final worlds and the per-entity hashes every 600 steps. Each run reproduced the recorded `finalHash`. Entity counts are equal in every seed. The only entities that differ are 1 or 2 `trader-courier` ships per seed (asp, Fer-de-Lance, adder, moray, Boa Mk II), from the first sample at 600 steps: their destination is the sun's centre at range 1.125 sun radii (191,136 m at g0-s18, 134,523 m at g0-s219) instead of the station, so their position, orientation, steer and AI state differ. That is plan 30-09's route to the sun. In g0-s219 epoch 8 one courier's AI stream position differs too. In g0-s219 epoch 7 the Boa Mk II's five escorts follow it and are warmer (about 66 degrees); none dies before the run ends at 300 s.
  - The 12 seeds 30-08 left unmeasured (g0-s18 epochs 1, 2, 3, 4, 5, 8, 9, 10 and g0-s219 epochs 7 to 10), measured the same way between 72a6ff36 and the 30-08 tree: each reproduced 30-08's recorded hashes, entity counts are equal, and the only differing fields are `ins:` (6 on the courier mothers, plan 30-08; 4.333333 on a station-launched `morayMED` sunskim trader at g0-s18 epochs 4 and 5, plan 30-08's `makeSunSkimmer`) and `tmp:` (63 to 95 degrees on ships that were fired at, plan 30-07's laser-hit heat). No position, energy, death or exit differs. 30-08's "very likely the same cause" is now measured.
  - Notes: `/tmp/wegolite-30/route/30-10-traffic-cause.txt`.

### The comparison with headless Oolite

Each verdict was compared with `26-COMPARISON.md`, table by table and class by class (306 rows). Exactly two changed, both from BREACH to agree:

| Row | Wegolite (station / planet / other) | Oolite | Verdict |
| --- | ----------------------------------- | ------ | ------- |
| T5 Qudira, censuses from 20 s pooled, trader-courier | n 262: 0.08 / 0.37 / 0.55 | n 299: 0.10 / 0.31 / 0.59 | agree (was BREACH) |
| T5 Teanrebi, censuses from 20 s pooled, trader-courier | n 233: 0.07 / 0.38 / 0.55 | n 292: 0.12 / 0.19 / 0.69 | agree (was BREACH) |

Both match the plan's expected numbers exactly. Every other verdict is unchanged (T1 37 agree; T2 and T4 within, the reading at 0 still has its Teanrebi pirate BREACH with the same numbers; T3 unchanged; T5: the two smuggler and light-freighter BREACHes and the Teanrebi medium-fighter BREACH at 300 s remain; T6 agree). The census at 300 s for couriers stays unjudged (fewer than 20 a side), but its "other" moved from 0.17 to 0.61 at Qudira and from 0 to 0.56 at Teanrebi. Some Teanrebi combat rows moved by a hundredth or two (pirate-light-fighter, pirate-medium-fighter, police, wingman, trader counts) without a verdict change; they were not measured further.

### The todo

`.planning/todos/pending/2026-12-11-repop-comparison-courier-destinations.md` has the new table with the date and "Phase 30", says the sun half is settled by plan 30-09, stays in pending for the rock hermit half (E-203), names the right files and no longer suggests a tripwire.

### Task 1 verify

- The plan's loop over the three logs plus `rg -q 'Phase 30'` on the todo: exit 0 (run before the commit, and as the tracer gate).
- `git diff --name-only 72a6ff36 -- tests/acceptance tests/measure`: prints nothing.

## Task 2: Oolite's recorded courier and the burning escorts

- The recorder's stub engine answers `Vector3D.random()` with the scenario's `system.randomVector` fact (a miss when it is absent or called with an argument), and a ship's `heatInsulation` (1 when absent). The schema gains `system.randomVector`.
- Scenario `trader/sun-skim` (recorded with the pinned 7437f22 tree, `inventory.missing` empty, 136 trace entries): a trader-courier with fuel 1.4, fuel scoops and insulation 6 at the station sets course for the sun's centre at range 90,000 (tick 61); moved within 1.15 radii it is ready, sets a course across the sun at range 0 and installs the scooping handlers (tick 3662); a scooped tenth sets no wake, reaching the range sets one (tick 3900), it skims again (tick 3973), the tenth that fills the tank decides again (tick 4100), and with a full tank it picks system 40 and enters witchspace (tick 4173). The cross products were checked by hand.
- Replay: `fakeView.randomSpatial` returns the recorded vector without a draw. In Wegolite's mirrored frame it is minus the mirrored vector, because a reflection turns the sign of a cross product (`replay.ts` `timelineView`, `pirate-replay.ts` `inWegoliteFrame`). The fixture replays under the trader-courier tree in Oolite's frame and in the mirrored frame with no divergence.
- `conditions-route.replay` and `configurations.replay` drop the four sun-skim functions from their unreached lists; the "all far from the sun" case now filters the new fixture out and a new case checks it.
- The scenario file: the moray's run is hashed every 120 steps and flown once more in frames of 1/30 s through the fixed-step accumulator; the hashes agree. The g0-s209 boa (insulation 6) and its four escorts (insulation 1) fly in from 3.2 radii; the escorts burn at 1.330 to 1.331 radii with killer `NO_ENTITY` and no `killRewarded`; the boa goes nearer than 1.15 radii, stays outside the sun, fills its tank to 70 and jumps. The file runs 13 tests in 50.9 s in the container.
- FIDELITY E-428 (`faithful`, `src/sim/world/population/traders.ts:332`, `Resources/Scripts/oolite-populator.js:1466-1476`, excerpt checked against the pinned tree with `OOLITE_SRC`): the loop over the escorts never runs because `_addShips` returns an array, the escorts keep 1 and burn; our measurement and Oolite's; nobody should "fix" it.

### Task 2 verify

- `docker compose run --rm test npx vitest run tests/sim/npc/sun-skim.scenario.test.ts tests/sim/ai/priority tests/oracles/ai tools/ai-harness tests/guards tests/contract/fidelity.test.ts` (with `OOLITE_SRC` mounted, so the recorder's byte-for-byte rerun and the excerpt check ran): exit 0, 89 files, 2,910 tests passed.
- `lint` exit 0 (after Prettier on FIDELITY.md and the scenario file), `typecheck` exit 0. The scenario file and the fidelity contract (24 passed with `OOLITE_SRC`) were rerun after the formatting.
- `tests/oracles/ai/fixtures/` since 72a6ff36: `manifest.json` (plan 30-09) and `trader/sun-skim.json` only. `rg -q '^### E-428 ' FIDELITY.md`: found. No change under `src/`.

## Plan-level verification

- Remote full `test` at 7444177f (holds every code, test and document change of this plan): exit 0, 551 files passed and 1 skipped, 18,469 tests passed and 176 skipped; then the second run 348 passed. Wrapper 624 s. Log `/tmp/wegolite-30/route/30-10-remote-test.log`.
- `git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance tests/measure src/content/generated`: prints nothing.
- The acceptance runs were not repeated: no 30-09 defect fix landed.

## Guard mutations (each proved once, scratch deleted)

1. **Task 1, frozen harness.** A scratch `thresholds.ts` with `STATION_SCRIPT_RANGE_M = 3_600` (instead of 3_500) in a temporary index (the worktree untouched): `git diff --name-only 72a6ff36 <that tree> -- tests/acceptance tests/measure` printed `tests/acceptance/thresholds.ts`.
2. **Task 2, the mirrored vector instead of minus the mirrored vector.** A scratch `replay.ts` mounted read-only: the mirrored-frame case fails (1 failed): `tick 3662 ship 1 sets: ["setDestination [638400000,285630000,-101615000]",...] != ["setDestination [-638400000,-285570000,99985000]",...]`. Before that case was added, this mutation passed the whole priority suite, because trader fixtures replay in Oolite's frame; the mirrored-frame case is what catches it.
3. **Task 2, swapped cross operands.** A scratch `src/sim/ai/priority/configurations.ts` mounted read-only: 7 failed in 3 files (trees.replay: the whole replay, the tree run, the mirrored frame and the module's own think; configurations.property: two SunskimEnd cases; configurations.replay: every recorded `configurationSetDestinationToSunskimEnd` eval).

## Deviations from Plan

1. **[Rule 1 - the plan's setup could not give the plan's own truth] The escorted boa is not moved to 1.35 radii.** Step 3 of Task 2 said to move all five ships together to 1.35 radii. Measured: moved there, the escorts heat from about 66 degrees to about 240 by the time the boa has filled its tank and jumps (about 18,200 steps), and none burns; the "burn all four" and "credit nobody" cases fail. Moved to 1.6 radii they burn at 1.15 radii, moved to 2.0 radii at 1.23 radii, both outside the 1.25 to 1.63 the research measured. Flown from where the world puts the group (3.2 radii, the research's natural flight, `30-RESEARCH.md` 8.3), they burn at 1.330 to 1.331 radii, which is what the research measured for this boa (1.33) and what Oolite gives (1.33). The scenario therefore flies the whole way. No assertion was changed or widened. Please confirm this reading of the plan.
2. **The other ships are removed for the escorted run** (`arrange` callback, before the first step). Measured with the group moved to 2.0 radii: the four deaths at 1.2347, 1.2355, 1.2312, 1.2280 radii and the boa's jump at step 46,232 are identical with and without the other ships; without them the run takes 10.5 s instead of 45 s. This keeps the file at 50.9 s, under the plan's 60 s.
3. **The step-pattern case sits in the moray's describe** and compares the main run's hashes with one more run in frames, instead of two fresh runs of 12,000 steps (the first version took 34 s on its own and pushed the file over 60 s).

## Known Stubs

None.

## Notes for later plans

- Plan 30-11: the courier comparison rows now agree; the todo stays pending only for the rock hermit (E-203). The traffic run's `finalHash` values at 88a5b7f6 are in `/tmp/wegolite-30/route/traffic.lines`; at the phase close they are the reference if anything moves again.
- The `trader/sun-skim` fixture is the first trader fixture with a `system.randomVector` fact; a later scenario that reaches `Vector3D.random()` needs its own, or the recorder records a miss.
- A test that replays a trader fixture in Wegolite's frame must pass `frame: "wegolite"`; the default for trader fixtures is Oolite's frame, which cannot see a mirror-sign mistake.
- The node_modules directory at the worktree root is an empty, root-owned mount point left by Compose; it is ignored by git.

## Self-Check: PASSED

- Found: `tests/oracles/ai/fixtures/trader/sun-skim.json`, this SUMMARY, `### E-428` in FIDELITY.md.
- Found in HEAD's history: 4f0d1bf7, 7444177f.
