---
phase: 28-close-range-sun
plan: 05
subsystem: rendering
tags: [sun, corona, shimmer, ranrot, hue-offset, replay, fidelity, oolite-capture, budget]

requires:
  - phase: 28-close-range-sun (plan 28-03)
    provides: "createSun as one mesh drawn from writeCoronaArrays, and the Key Decisions row of the close-range sun"
  - phase: 28-close-range-sun (plan 28-01)
    provides: "the sun-close fixture, SUN_CLOSE_RULE, the shared readers of reading.ts and rule-guard.sh"
provides:
  - "createCoronaShimmer, CoronaShimmer, coronaRanrotSeed, CORONA_MAX_TICK_SECONDS, CORONA_HUE_OFFSET_FACTOR in sun-corona.ts"
  - "sunOuterCoronaColour and coronaProfile with a hue offset; the sun's update on the flasher clock"
  - "predictBandProfile, traceCoronaRay, coronaTriangleTerms, advanceShimmer, cellMedianLevels, coronaArraysTimeMeanProfile in tests/helpers/sun-close.ts"
  - "the band replay of rules T2, T3, T5 and T7"
  - "FIDELITY E-408, E-409, E-410"
affects: [28-06, 28-07, phase-28-verification]

actuals:
  tokens: 62703 # chars/4 of this plan's own diff, main's commits and the planning files left out (250811 chars)
  tasks: 3
  commits: 21 # git rev-list --count; 8 are this plan's, 2 are merges of main, 11 came from main with them
plan_head_before: fb0c4b73f672566aa26bbdbf02800ab189400f2a
plan_head_after: d71b4188fdb11641e4dad3a1c99372d27ff1be1e

tech-stack:
  added: []
  patterns:
    - "A costly replay runs once per system in a timed beforeAll; its cases read the stored result"
    - "A suite too slow under V8 coverage gets a Vitest project of its own and a second, uncovered stage of npm test"
    - "Ray-independent Moller-Trumbore terms are computed once per frame and pinned to the plain form"

key-files:
  created: []
  modified:
    - src/render/bodies/sun-corona.ts
    - src/render/bodies/sun.ts
    - src/render/sync.ts
    - tests/render/sun-corona.test.ts
    - tests/render/sun.test.ts
    - tests/render/sync.test.ts
    - tests/helpers/sun-close.ts
    - tests/render/sun-close.oolite.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - vitest.config.ts
    - package.json
    - tests/contract/container-contract.test.ts
    - README.md

key-decisions:
  - "The replay runs without coverage in a second stage of npm test; both budgets stay (model consensus, 28-REVIEWS.md \"Replay Coverage Vote\")"
  - "The shimmer's generator belongs to the sun and is seeded as Oolite seeds it; the values after each wrap go on from it, not from Oolite's shared generator"
  - "The hue offset is drawn once per sun, which is what Oolite shows on arrival by jump"
  - "The vertex arrays stay on the CPU, as in Oolite, so the game and the Node replay share one implementation"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "The corona shimmers by Oolite's stage, wrap, speed and seed, on the flasher clock, and uploads only on change"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-corona.test.ts; tests/render/sun.test.ts; tests/render/sync.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The outer corona carries one hue offset per sun; the 7 R fit holds on the drawn time mean with its constants unchanged"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun.test.ts#corona band fit against the capture (gated, decision D2)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Rules T2, T3 and T7: the shimmering corona matches all 13 captured band profiles"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts#rules T2, T3 and T7, the band replay (remote, both readings)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The replay runs within REPLAY_BUDGET_SECONDS alone and REPLAY_BUDGET_LOADED_SECONDS loaded, on the remote, without coverage"
    requirement: WORLD-29
    verification:
      - kind: other
        ref: "remote runs at d71b4188: 39.76 s alone, 39.87 s in the full two-stage run"
        status: pass
    human_judgment: false
  - id: D5
    description: "npm test runs the covered suite and then the replay, and neither stage can be dropped unseen"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/contract/container-contract.test.ts#runs the close-range sun replay in a Vitest project of its own, and nothing else there; #maps each service to its documented npm script"
        status: pass
    human_judgment: false

duration: 90min
completed: 2026-12-15
status: complete
---

# Phase 28 Plan 05: Oolite's corona shimmer Summary

**The corona shimmers as Oolite's does, with Oolite's hue offset on its outer rings. It matches all 13 captured band profiles with no bin outside its bound. The replay takes 39.8 s on the remote, against budgets of 100 s alone and 180 s in the full run.**

## Budget readings (remote, `d71b4188`, without coverage)

| Seconds | Alone | Full two-stage run | Hook timeout | Share used |
| --- | --- | --- | --- | --- |
| `replay-hook oolite Lave` | 25.29 | 25.29 | 900 | 2.8 % |
| `replay-hook oolite Oresri` | 7.98 | 8.04 | 900 | 0.9 % |
| `replay-hook oolite Isence` | 6.41 | 6.46 | 900 | 0.7 % |
| 36 cases that read replay output | 0.080 | 0.079 | 500 each | under 0.1 % |
| **Total** | **39.76** | **39.87** | | |
| Budget | 100 | 180 | | |

- In the full run the T2/T3 cases took 1 to 5 ms, the exceedance counts 4 to 11 ms and the pooled fit 22 ms. The T7, `K_PER_SYSTEM`, gate-bin and gate-count cases took at most 1 ms. Every case ran; none is unmeasured.
- The first timeouts already satisfy the rule (at least 5 times the loaded reading and at least 100 s), so none changed and neither reading was repeated. They came from the scratch times: 900 s is above 5 x 18.99, 5.18 and 4.83 s.
- The `memberDraws` cases took 0 ms on the default 15 s.
- The loaded reading starts after the covered suite has ended, so it is not read under parallel load. It shows that the stage runs in the real chain.
- No CI run of this branch exists, so there are no CI `replay-hook` lines yet.

### Evidence for the full run

The full run exited 0 after 616 s. Stage 1: 534 files and 17854 tests passed, 1 file and 175 tests skipped, and every coverage threshold held unchanged. Stage 2: 347 tests passed.

`docker ps --filter label=com.docker.compose.project=wegolite` listed no container before the run and none after it. The `docker events` log held exactly one start, the run's own `test` container (labels shortened):

```text
2026-12-15T18:51:24.543075611+01:00 container start 7716ae01ddd1... (com.docker.compose.oneoff=True, com.docker.compose.project=wegolite, com.docker.compose.service=test, image=wegolite-ci, name=wegolite-test-run-fbe0226f66f1, wegolite-remote-run=1797357081-538524)
```

## History: the budget stop and its resolution

The first alone run, at `0c00faf8` with coverage on as rule T2 then said, passed the 100 s budget, and the plan stopped there. My own 170 s `timeout` cut the run after 166 s of container time, with Lave's hook still running after about 140 s, so that run has no total.

The cause was V8 coverage, which slows every script of a worker whatever `coverage.include` names. Local diagnostic times of the same file:

| Seconds | No coverage | Coverage |
| --- | --- | --- |
| Lave hook | 51.72 | 338.71 |
| Oresri hook | 16.80 | 95.07 |
| Isence hook | 13.21 | 81.65 |
| Total | 81.73 | 515.43 |

28-01's benchmark had used tsx, so the budgets were set without a measurement under coverage. The models voted 3 of 3 for a second Vitest stage without coverage, with both budgets unchanged (28-REVIEWS.md, "Replay Coverage Vote (2026-12-15, 28-05 budget stop)"). The rule change is the orchestrator's `dfaeafab`.

Task 3 step 0 carried it out in `917efe04`:

- `vitest.config.ts`: the project `sun-close-replay` holds only the replay file, which leaves `unit`.
- `package.json`: `scripts.test` runs the covered suite, then the replay. Nothing else in the file changed.
- `tests/contract/container-contract.test.ts`: pins the script, the project's `include`, `unit`'s `exclude` and the absence of `passWithNoTests`. It failed before the change (2 cases), and again with either stage dropped from the script (1 case each).
- `README.md` and the header of `tests/render/sun-close.oolite.test.ts`: say that the replay runs without coverage.

## Accomplishments

- `createCoronaShimmer` ports Oolite's two noise sets, stage, wrap and speed, on a RANROT generator seeded from the system's `random_seed` as Oolite seeds it.
- The outer corona (rings 2 and 3) takes one hue offset per sun, at most 4.1 degrees, none on a grey sun.
- The sun updates on the flasher clock: it stops while paused, and uploads only when the stage or the distance changed.
- The replay casts rule E8's rays at the arrays the game draws, for 16 members, two sessions and every captured frame.

## Replay against the captures

The remote runs give the same numbers as the local container. Scale k: Lave 0.9998, Oresri 0.9976, Isence 1.0011, pooled **0.9989**. No bin exceeded its bound: Lave 0 of 636 tests (6 allowed), Oresri 0 of 1173 (11), Isence 0 of 267 (2).

| Pose | Bins | Dropped bins | Empty cells | Largest residual / bound | RMS | Q red | Q green | Q blue |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `lave-2R-off25a` | 44 | 3 | 6 | 0.320 | 0.185 | 1.081 | 1.144 | 1.252 |
| `lave-2R-off25b` | 46 | 3 | 3 | 0.333 | 0.150 | 1.078 | 1.052 | 1.051 |
| `lave-3R-axis` | 24 | 1 | 4 | 0.333 | 0.137 | 0.948 | 0.983 | 0.978 |
| `lave-3R-off20a` | 24 | 3 | 6 | 0.368 | 0.214 | 1.178 | 1.022 | 1.163 |
| `lave-3R-off25b` | 24 | 3 | 3 | 0.321 | 0.193 | 1.040 | 1.149 | 1.111 |
| `lave-4R-axis` | 17 | 1 | 4 | 0.333 | 0.154 | 1.213 | 1.095 | 1.221 |
| `lave-4R-off20a` | 16 | 3 | 6 | 0.330 | 0.198 | 1.082 | 1.035 | 1.087 |
| `lave-4R-off25b` | 17 | 3 | 3 | 0.310 | 0.177 | 1.132 | 1.146 | 1.166 |
| `oresri-1p5R-side80` (T3) | 229 | 1 | 2 | 0.480 | 0.160 | 1.082 | 1.040 | 1.050 |
| `oresri-2p1R-off40a` | 105 | 2 | 4 | 0.281 | 0.216 | 1.186 | 1.149 | 1.187 |
| `oresri-3R-off20a` | 57 | 3 | 6 | 0.306 | 0.218 | 0.895 | 1.049 | 0.869 |
| `isence-2R-off25a` | 58 | 3 | 6 | 0.259 | 0.128 | 0.916 | 0.930 | 0.939 |
| `isence-3R-off20a` | 31 | 3 | 6 | 0.331 | 0.201 | 1.169 | 1.255 | 1.183 |

- Every T7 verdict is `pass`. Only `isence-2R-off25a` red and green are gated, and both kept their 58 bins (2 of 2).
- Both T5 counts are 0 in every pose. Every dropped-bin count equals the fixture's `e8DroppedBinCount`.
- Largest interpolated-against-exact bin value at the fitted k (a record): Lave 7.41e-4, Oresri 1.03e-2, Isence 4.41e-3 levels.
- Trace form: `✓ precomputed trace form equals the plain Moller-Trumbore form`, 1538 ms alone and 1526 ms in the full run on the remote (timeout 120 s). 1282662 rays gave the same triangles, and the values differ by at most 2.84e-14. Both passes call `coronaTriangleTerms` at `tests/helpers/sun-close.ts:912` and `traceCoronaRay` at `:915`.

## The 7 R fit on the drawn time mean

| System | k, no offset (gated) | RMS | Sun's own offset (degrees) | k, own offset (report) | RMS |
| --- | --- | --- | --- | --- | --- |
| Lave | 1.0495 | 1.337 | 0.1765 | 1.0495 | 1.337 |
| Oresri | 1.0753 | 1.109 | 1.4603 | 1.0737 | 1.024 |
| Isence | 0.9391 | 1.789 | 1.8136 | 0.9380 | 1.843 |
| Biramabi | 0.9533 | 1.501 | 2.1211 | 0.9545 | 1.393 |

Pooled without offset: k 1.0017. Times in ms, against a 60 s timeout:

| Case | Local, alone | Remote, alone | Remote, full run with coverage |
| --- | --- | --- | --- |
| Lave fit | 1404 | 534 | 5382 |
| Oresri fit | 1119 | 432 | 5142 |
| Isence fit | 1104 | 426 | 4919 |
| Biramabi fit | 1048 | 408 | 4777 |
| Lave pin (offset-0 frames) | 1134 | 464 | 4266 |

The slowest uses 9 % of its timeout, under the 60 % rule, so the timeout stays.

## Scratch timing and memory (remote, tsx, at `0c00faf8`)

- Total 29.00 s: pass 1 16.24, pass 2 12.73, fits 0.029. 28-01's benchmark took 55.49 s in this trace form and 81.47 s in the plain one.
- Per system: Lave 18.99, Oresri 5.18, Isence 4.83 s. Largest pose, `lave-3R-axis`: 1.66 and 1.30 s.
- Memory tripwire, bytes against 268435456: Lave 380256, Oresri 271872, Isence 224304.
- Heap change after pass 1 and after pass 2, in MB (a report): Lave +25.0 and +99.0, Oresri -22.8 and -2.1, Isence -121.2 and -69.5.
- The scratch directory is gone on both machines.

## Task Commits

1. **Task 1: the shimmer (tracer)** - `77bf9110` (feat)
2. **Task 2: the hue offset and the time-mean fit** - `c08476bf` (test, RED), `b67eb193` (feat, GREEN)
3. **Task 3: the replay and the records** - `98f65955` (test, helper), `b06e8090` (test, cases), `0c00faf8` (docs), `956cd926` (docs, the halted summary), `917efe04` (test, the second stage)

Main was merged twice, in `35f18ccb` and `d71b4188`, without conflicts.

**Plan metadata:** the commit that adds this file.

## TDD

- Task 1 RED: 35 failed, 136 passed. GREEN: 171 passed, and again after the commit (tracer gate).
- Task 2 RED: 18 failed, 49 passed; the target case read a hue of 45.959 instead of 49.959 (`RED_EVIDENCE_OK`). GREEN: 506 passed.
- Task 3's replay cases passed on their first run, since the port already existed. I did not plant faults to show they can fail.

## Verification

| Check | Result |
| --- | --- |
| Local Task 3 verify command (replay, FIDELITY and container contracts) | 400 passed, 1 skipped (the verbatim case, see next row) |
| Local `fidelity.test.ts` with the pinned Oolite tree, at the tree of `0c00faf8` | 24 passed, excerpts verbatim |
| Local lint and typecheck at `d71b4188` | exit 0 and exit 0 |
| Remote alone and full-run readings at `d71b4188` | exit 0 and exit 0, within both budgets |
| Remote `verify` at `d71b4188` | exit 0, 865 s; 534 + 1 test files with 17854 + 347 tests passed in the two stages (1 file, 175 tests skipped), replay hooks 25.97, 8.21 and 6.52 s; 33 browser tests passed |
| `rule-guard.sh "$PLAN_BASE"` at `d71b4188` | exit 0 |
| Task 3's text checks | all as expected |

Nothing changed in `src/sim`, `src/content`, or `package-lock.json`, and this plan's own commits leave the pinned rule files alone, so the NPC acceptance runs were not rerun.

## FIDELITY rows

- **E-408**, new: stage and wrap (`OOSunEntity.m:293-302`), a divergence: the refreshed values are another sequence.
- **E-409**, new: speed (`:141-147`), faithful.
- **E-410**, new: hue offset (`:110-118`), a divergence: one draw per sun.
- **E-230**: the noise is no longer at its mean; fit values and two stale line references (E-230, E-406) updated.

## Deviations from Plan

- **The budget stop** and the second test stage, see "History". The first alone run should have run in the background until it ended; my own 170 s limit left it without a total.
- **`billboardBasis` comment:** its FIDELITY reference now names E-406, as the orchestrator asked.
- **`clamp01` moved** from `sun.ts` to `sun-corona.ts`, which both use. `sun-corona.ts` imports only the `Ranrot` type; `sun.ts` creates the generator.
- **Existing `sun.test.ts` cases** were adapted from constant noise to the shimmer. The fit's constants are unchanged.
- **RED evidence:** the first report was refused for its format; the target case was rerun alone.
- **One-colour cells** skip the median selection in `cellMedianLevels`, because equal levels have one median. The property test compares the function with the per-ray levels.
- **Advisor:** no advisor tool exists in this session.
- **WORLD-29** is not ticked. Plans 28-06 and 28-07 also declare it and are not done.

## Known Stubs

None.

## Next Phase Readiness

28-06 can add its candidate's blocks to the replay: the stored results are keyed by variant and system, and `predictBandProfile` takes the system, the pose and the rule. `startReplaySession` builds the production shimmer, so a candidate needs a way to pass its own.

## Self-Check: PASSED

All modified files exist, and every commit named above is an ancestor of HEAD.
