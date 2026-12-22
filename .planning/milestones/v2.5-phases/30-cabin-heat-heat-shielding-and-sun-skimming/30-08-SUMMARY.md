---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 08
subsystem: sim-world-population
tags: [npc, heat, insulation, courier, sun-skimmer, population, re-pin, acceptance, fidelity]
status: complete

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: the NPC temperature step that reads an entity's heatInsulation (plan 30-07), the PROJECT.md row "NPC ships heat, burn and skim at the sun (Phase 30, D-09, D-12)"
provides:
  - "sunSkimmerInsulation(current, maxFlightSpeed) in src/sim/world/population/kit.ts: makeSunSkimmer's float 1000 / speed + 1, raise-only, capped at MAX_HEAT_INSULATION; a speed that is not finite or not above 0 writes nothing"
  - "recordHasRole(record, role) in kit.ts: role-set membership whatever the weight (OORoleSet hasRole)"
  - "ShipDraft.heatInsulation and PlannedPopShip's heatInsulation (absent = the pristine 1); finishShips hands it on; PopulationRecord.maxFlightSpeed"
  - "addCourier writes 6 on the mother; launchTradeShip's sun-skimmer gets the helper's value; an arriving trader with a sunskim-trader hull within scanner range of the witchpoint gets it a quarter of the time (ARRIVING_SUNSKIMMER_SHARE, the group's sunskim stream, spawn time)"
  - "FIDELITY E-424 (faithful) and E-426 (divergence: the escort and station inheritance rules are unreachable, recorded with no code), E-203 and E-396 amended; PROJECT.md row extended"
affects: [30-09, 30-10, 30-11]

actuals:
  tokens: 93000
  tasks: 2
  commits: 2

plan_head_before: 71062157a193cc661151b11807309848f6547f16
plan_head_after: b0713c4b (task commit; this SUMMARY commit follows it)
commits: 2

tech-stack:
  added: []
  patterns:
    - "a pinned hash moved by a new entity field is measured by dumping every hashWorld text with the new code and with the base files mounted over it, and diffing the texts field by field"
    - "a population draw that Oolite makes at arrival lives in its own per-group stream, so no other draw of the plan moves"

key-files:
  created:
    - tests/sim/world/population/insulation.test.ts
  modified:
    - src/sim/world/population/kit.ts
    - src/sim/world/population/traders.ts
    - src/sim/world/population/spawn.ts
    - src/sim/world/population/groups.ts
    - src/sim/world/population/table.ts
    - src/sim/world/population/streams.ts
    - src/app/session/traffic.ts
    - src/sim/world/entity.ts
    - src/content/schemas/ship-npc.ts
    - tests/helpers/population-fixtures.ts
    - tests/sim/world/population/plan.oracle.test.ts
    - tests/sim/world/population/traders.oracle.test.ts
    - tests/sim/world/population/groups.oracle.test.ts
    - tests/sim/world/population/kit.test.ts
    - tests/sim/world/population/spawn.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/app/session/repop-session.test.ts
    - tests/app/session/flight-start-parity.test.ts
    - tests/e2e/combat.spec.ts
    - tests/e2e/traffic.spec.ts
    - tests/e2e/repopulation.spec.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "The sun-skimmer value is computed as C does it: a float speed, a float quotient, a float sum (4.3333330154418945 at 300 m/s, not 4.333333492279053)"
  - "The arriving trader's sun-skimmer draw uses the existing sunskim stream at spawn time; an arriving plan never drew from it, so no other draw moves"
  - "The escort and station inheritance of insulation is recorded as unreachable (E-426, D-12) with no code"

requirements-completed: [AI-16, QUAL-16]

metrics:
  duration: 211 min
  completed: 2026-12-18
---

# Phase 30 Plan 08: Courier and sun-skimmer heat insulation Summary

**Couriers now carry Oolite's insulation 6 on the mother ship, and station-launched or arriving sun-skimmers carry makeSunSkimmer's float `1000 / top speed + 1` (4.3333330 for every sunskim hull at 300 m/s). Nine pins moved for the couriers' `;ins:6.000000` alone, measured field by field. The three acceptance runs pass on the remote and cover plans 30-01 to 30-08.**

## Performance

- Started 2026-12-18T00:48:29Z, finished about 2026-12-18T02:20Z (211 min, most of it remote runs: verify 854 s, test 620 s, traffic 1,914 s, plus the cause measurement).
- Tasks: 2 of 2. Commits: `b0713c4b` (Task 1), plus this SUMMARY commit. Task 2 changes no tracked file; its results are recorded here.

## What was built

- `kit.ts`: `sunSkimmerInsulation(current, maxFlightSpeed)` ports `Universe.m:8062-8071`. It raises and never lowers, caps at `MAX_HEAT_INSULATION`, and returns `current` for a speed that is 0, negative, NaN or infinite (T-30-19). `recordHasRole` is `OORoleSet hasRole`: membership whatever the weight.
- `traders.ts`: `addCourier` writes `COURIER_HEAT_INSULATION = 6` on the mother only (`oolite-populator.js:1467`; its loop over the escorts is dead code there, because `t` is an array). `launchTradeShip`'s sun-skimmer (the existing `SUNSKIMMER_SHARE` 0.1 draw) gets the helper's value. A fallback courier that the station makes a sun-skimmer keeps 6, because the rule only raises.
- `spawn.ts`: an arriving ship with role `trader`, a hull with the `sunskim-trader` role, within scanner range of the witchpoint, and `rngNext(sunskim) < 0.25` gets the value (`Universe.m:2676-2690`). The draw comes from the group's own `sunskim` stream, which an arriving plan never used. `PlannedShipSpawn` and `plannedShipInit` hand the value to the entity.
- `groups.ts`: `ShipDraft.heatInsulation`, `PlannedPopShip`, `PopulationRecord.maxFlightSpeed` (mapped in `src/app/session/traffic.ts` and the test fixture). `table.ts`: the cut record of the courier write is gone.
- Docs: `entity.ts`, `ship-npc.ts`, `streams.ts`, the `stationLaunchSpawn` doc.
- FIDELITY: new E-424 (faithful, `kit.ts:552`, `Universe.m:8062-8071`) and E-426 (divergence quoting "NPC ships heat, burn and skim at the sun (Phase 30, D-09, D-12)": the inheritance by escorts (`ShipEntity.m:1759-1760`) and by station launches (`StationEntity.m:1356`, `:1453`) can never fire, because no Wegolite station or escort leader carries a value other than its pristine 1 when it hands it on). E-203 drops the cut sentence; E-396 names the raise. Seven line cells moved with the edits (kit.ts 341 to 343, table.ts 242 to 237, traders.ts 127 to 131 and 261 to 265, spawn.ts 488 to 499 and 680 to 700, streams.ts 73 to 75), each checked to point at the same text.
- PROJECT.md: the row "NPC ships heat, burn and skim at the sun (Phase 30, D-09, D-12)" gains the plan 30-08 sentences; its status reads "Phase 30 plans 30-07, 30-08".

## Re-pinned hashes (one cause, measured)

Measurement: a scratch copy of `serialize.ts` dumped every `hashWorld` text. tick-parity, repop-session and flight-start-parity ran once with the new code and once with the base `kit.ts`, `traders.ts` and `spawn.ts` (71062157) mounted over it. The base run passed all 47 tests (every old value comes back). The new run failed exactly the nine pins below (10 failed assertions, 37 passed). In every pinned world, the only difference in the hashed text is `;ins:6.000000` on the courier mothers (role `trader-courier`): e106 and e107 for the tick-parity pins, e112 for REPOP and PLAIN, e104 and e105 for the four flight-start hashes. The line counts are equal and no other field differs. No sun-skimmer appears in any pinned world. In the four frozen flight-start records, only `worldHash` differs.

| Pin | File(s) | Old | New | Browser copy |
|-----|---------|-----|-----|--------------|
| POPULATED_AI_HASH | tick-parity.test.ts, traffic.spec.ts | bef7e8f0 | a14d03ec | yes, equal (traffic.spec.ts:485 passed on the remote) |
| HASH_60_AFTER_KILL / TWIN_HASH_60_AFTER_KILL | tick-parity.test.ts, combat.spec.ts | e7cbdb18 | de08d4f8 | yes, equal (combat.spec.ts:335 passed) |
| DAMAGE_HASH_60_AFTER_KILL / TWIN_DAMAGE_HASH_60_AFTER_KILL | tick-parity.test.ts, combat.spec.ts | 5574ee2d | 364cc94d | yes, equal (combat.spec.ts:640 passed) |
| REPOP_HASH | repop-session.test.ts, repopulation.spec.ts | 647b38b4 | 0ec035a1 | yes, equal (repopulation.spec.ts:117 passed) |
| PLAIN_HASH | repop-session.test.ts | c38eece1 | 6f092112 | Node only (marked in the file) |
| death ram start worldHash | flight-start-parity.test.ts | 30e2f8a7 | b48004ad | Node only (comment block in the file) |
| death ram after 240 worldHash | flight-start-parity.test.ts | 3b0ae2aa | e770c38a | Node only |
| Onisqu start worldHash | flight-start-parity.test.ts | 1a6bfe3c | 67a13a9c | Node only |
| Onisqu after 240 worldHash | flight-start-parity.test.ts | ed6561f3 | e4d3e45b | Node only |

No other pin, golden or fixture moved: the full suite passes on the remote, and `git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` prints nothing.

## Task 1 verification

| Check | Where | Result |
|-------|-------|--------|
| RED: `insulation.test.ts` before the code | local | exit 1, 10 failed, 4 passed (the 4 negative cases) |
| The plan's verify command (population, content, tick-parity, repop-session, flight-start-parity, traffic-variants, golden, guards, fidelity contract) | local, on the tree committed as `b0713c4b` | exit 0, 88 files, 1,732 passed, 2 skipped |
| lint / typecheck | local | exit 0 / exit 0 |
| FIDELITY contract with `OOLITE_SRC` (checkout at 7437f22a5) | local | 24 passed, the excerpt check ran |
| combat.spec.ts, traffic.spec.ts, repopulation.spec.ts (`e2e`, after `build:e2e`) | remote, `b0713c4b` | exit 0, 7 passed, 157 s |
| `verify` | remote, `b0713c4b` | exit 0, 851 s (unit 550 files, 18,424 passed, 175 skipped; the 348-test file; e2e smoke 33 passed) |
| `test` (full suite) | remote, `b0713c4b` | exit 0, 618 s, 550 files passed, 1 skipped; 18,424 tests passed, 175 skipped; the second project 348 passed |

The tracer gate re-ran nothing extra: no file changed between the local verify and the commit, and the remote runs are on the committed tree.

## Acceptance runs (QUAL-16, Task 2)

These runs cover plans 30-01 to 30-08: the player's heat (30-01 to 30-06), the NPC heat (30-07) and the insulation (30-08). They ran through the wrapper's test service, one at a time, with `set -o pipefail`, on the remote at `b0713c4b`. Logs: `/tmp/wegolite-30/acceptance.log`, `collisions.log` and `traffic.log` (copies of the `30-08-*.log` files). The plan's verify loop exits 0.

| Run | Command | Exit | Tests | Wrapper elapsed | Vitest duration |
|-----|---------|------|-------|-----------------|-----------------|
| 20-seed | `npm run test:acceptance` | 0 | 21 passed | 90 s | 88.56 s |
| collisions | `npm run test:acceptance:collisions` | 0 | 21 passed | 94 s | 92.71 s |
| traffic | `npm run test:acceptance:traffic` | 0 | 21 passed | 1,912 s | 1,910.11 s |

Comparison with Phase 27 `round2/*.lines` after the COMMANDS.md normalisation (these lines are no pin):

- `acceptance.lines`: 21 lines, `diff` exit 0. No seed differs.
- `collisions.lines`: 21 lines, `diff` exit 0. No seed differs.
- `traffic.lines`: 21 lines. 18 of the 20 seed lines differ, and only in `finalHash`, except one line that also differs in `peakLive`. The two unchanged seeds are g0-s18 epochs 6 and 7. The TOTALS line is unchanged. Every violation count, floor and reading is equal to round 2 except that one `peakLive`.
  - Changed: g0-s219 epochs 1 to 10 (b3bcccda to f0651485, cae21c54 to 17dac999, 133b10ef to 78f98db9, 458d7169 to 13575456, 951078c7 to 2bfd88ab, 80b74081 to 25e449f2, 097a5ce5 to 2ca5c25a, 407f4dff to 514f1627, b3622c4b to bbc9232f, 26abce6f to 48bb5ba5), and g0-s18 epochs 1, 2, 3, 4, 5, 8, 9 and 10 (aead4658 to 57f16afd, 5f3de0ed to 7cb85e58, 95398046 to d100208d, 55d1bbff to e6ea07be, 504fd9a5 to 61a0ff5c, 8991e758 to 7568893c, b4bc9487 to abe5695d, 776026fc to 6adf8091).
  - g0-s219 epoch 6 also has `peakLive` 117 to 116. This change is not from Phase 30. Plan 29-03 recorded the same 116 and the hash d1fec58e. The scratch measurement below reproduced d1fec58e at 72a6ff36, which is before Phase 30. Against 29-03's `traffic.lines`, only `finalHash` differs on the same 18 seeds.
  - Cause, measured for 6 of the 18 changed seeds (g0-s219 epochs 1 to 6). The method: a scratch runner under `/tmp` called `runTrafficSeed` with the hashed world text dumped. It ran once at HEAD and once with `src` and `tests/helpers` of 72a6ff36 mounted over it (the tree before plan 30-07). In each final world, the line count is equal and the only differing fields are of two kinds. One is `;ins:6.000000` on the courier mothers (plan 30-08); every seed has 1 to 3 of them. The other is `;tmp:` (63 to 100 degrees) on ships that were fired at: one hunter in epoch 1, five pirates in epoch 2, three hunters in epoch 4. That is plan 30-07's laser-hit heat. No position, velocity, energy, death or exit differs, and no sun-skimmer appears. The other 12 changed seeds were not measured, because the scratch runs were stopped for time. Their lines change only `finalHash`, so it is very likely the same cause, but it is not measured. Notes: `/tmp/wegolite-30/30-08-traffic-cause.txt`, `/tmp/wegolite-30/30-08-traffic-vs-round2.txt`.
  - As the research expected, no seed ends differently because of heat: no count, floor or reading moved.
- `git diff --name-only 72a6ff36 -- tests/acceptance` prints nothing.

## Guard mutations (each proved once, scratch deleted)

1. **Task 1, insulation formula.** A scratch `kit.ts` that returns the literal `4.3333330154418945` instead of computing it was mounted read-only over `src/sim/world/population/kit.ts`. `insulation.test.ts`: 1 failed ("should derive the value from the hull's top speed: 5 for a made-up hull of 250 m/s"), 13 passed. The mutation is caught.
2. **Task 2, frozen harness.** A scratch `thresholds.ts` with `STATION_SCRIPT_RANGE_M = 3_600` (instead of 3_500) was written into a temporary index (the worktree was untouched). `git diff --name-only 72a6ff36 <that tree> -- tests/acceptance` printed `tests/acceptance/thresholds.ts`. The same file mounted over the tree made `tests/guards/frozen-harness.test.ts` fail "should find tests/acceptance/thresholds.ts unchanged" (1 failed, 43 passed).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `maxFlightSpeed` in two test files outside the plan's list**
- **Found during:** Task 1 typecheck
- **Issue:** `PopulationRecord` gained a required `maxFlightSpeed`. The `arbitraryRecord` literals in `tests/sim/world/population/kit.test.ts` and `spawn.test.ts` failed typecheck.
- **Fix:** one `maxFlightSpeed: number` line in each (same as `groups.oracle.test.ts`, which is in the plan).
- **Commit:** b0713c4b

**2. [Rule 1 - Docs] Two comments that the change made wrong**
- `groups.ts`'s header no longer lists heat insulation among the cut paths. The doc of `stationLaunchSpawn` in `spawn.ts` now says that the station hands on its own 1 (E-426). Both files are in the plan; these comments were not named in it.
- **Commit:** b0713c4b

### Not changed

- `CHANGELOG.md` was not touched: it is not in the plan's file list, and the change is not visible to the player until NPC heat matters near suns (plans 30-09 to 30-11). The phase close may add one line for Phase 30's NPC heat.

## Known Stubs

None. `heatInsulation` on the population record is still read by nobody (unchanged; the entity's value is what the heat step reads), as `entity.ts` documents.

## Notes for later plans

- 30-09 (the route) will move POPULATED_AI_HASH, REPOP_HASH, PLAIN_HASH and the two after-240 flight-start hashes again. The research values were 0795783f, f4955389 and a63361a4; check them against this plan's new values before re-pinning.
- The FIDELITY line cells that cite `kit.ts`, `traders.ts` and `spawn.ts` must be remapped after every edit of those files (E-424 cites `kit.ts:552`, E-426 cites `traders.ts:332`).
- `sunSkimmerInsulation` and `recordHasRole` are exported from `kit.ts`.
- The worktree has an empty, root-owned, git-ignored `node_modules/` directory. It is the mount point that Compose creates for the named volume, and it cannot be removed while a container uses it (`rmdir` in a container: "Device or resource busy"). It is harmless.

## Self-Check: PASSED

- FOUND: `tests/sim/world/population/insulation.test.ts`; `### E-424` and `### E-426` in FIDELITY.md; the cut record string is gone from `table.ts`; REPOP_HASH 647b38b4 is in neither file.
- FOUND: commit `b0713c4b` is an ancestor of HEAD.
- FOUND: `/tmp/wegolite-30/{acceptance,collisions,traffic}.log`; the Task 2 verify loop exits 0.
