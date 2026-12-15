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
  tokens: 60522 # chars/4 of the diff (242090 chars)
  tasks: 2 # Task 3 is built and committed, and stopped at its budget reading
  commits: 6
plan_head_before: fb0c4b73f672566aa26bbdbf02800ab189400f2a
plan_head_after: 0c00faf8d811f53d4fe7d9da1f1987cf691d379b

tech-stack:
  added: []
  patterns:
    - "A costly replay runs once per system in a timed beforeAll; its cases read the stored result"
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

key-decisions:
  - "The shimmer's generator belongs to the sun and is seeded as Oolite seeds it; the values after each wrap go on from it, not from Oolite's shared generator"
  - "The hue offset is drawn once per sun, which is what Oolite shows on arrival by jump"
  - "The vertex arrays stay on the CPU, as in Oolite, so the game and the Node replay share one implementation"

requirements-completed: []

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
        ref: "tests/render/sun-close.oolite.test.ts#rules T2, T3 and T7, the band replay (local container only)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The replay runs within REPLAY_BUDGET_SECONDS alone and REPLAY_BUDGET_LOADED_SECONDS loaded, on the remote with coverage on"
    requirement: WORLD-29
    verification:
      - kind: other
        ref: "remote alone run of tests/render/sun-close.oolite.test.ts at 0c00faf8"
        status: fail
    human_judgment: true
    rationale: "Over the alone budget. The budget, the counts and the way it is read belong to rule T2 and need model consensus."

duration: 50min
completed: 2026-12-15
status: halted
---

# Phase 28 Plan 05: Oolite's corona shimmer Summary

**Halted at the replay's runtime budget. The shimmer and the hue offset are ported and match all 13 captured band profiles with no bin outside its bound. With coverage on, the replay takes longer than the 100 s that rule T2 allows it alone on the remote.**

## The stop

Rule T2 reads both budgets under Vitest with coverage on. The alone run at `0c00faf8` did not finish:

- It was cut off after 166 s of container time. **The cut came from my own 170 s `timeout` around the command**, not from a test timeout.
- The 308 cases before the replay had finished, 9.6 s in total. The Lave hook had not printed its line.
- Lave's hook had therefore run for about 140 s, allowing some 15 s for start-up. The budget is 100 s for all three systems and their cases.

There is no total for the alone run, only this lower bound. I did not repeat it, because rule T2 allows a repeat only for a run with no sign of an overrun. I did not take the loaded reading or run the remote `verify`, for the same reason.

### Cause: V8 coverage

I ran the same file in the local container with and without `--coverage`. These are diagnostic times, not budget readings. All 347 cases passed both times; the coverage run exited 1 only on the per-glob thresholds, as a one-file run does.

| Seconds | Local, no coverage | Local, coverage | Remote, tsx (no Vitest, no coverage) |
| --- | --- | --- | --- |
| Lave hook | 51.72 | 338.71 | 18.99 |
| Oresri hook | 16.80 | 95.07 | 5.18 |
| Isence hook | 13.21 | 81.65 | 4.83 |
| Total | 81.73 | 515.43 | 29.00 |
| T2, T3, T7, gate and pooled cases | not summed | 0.26 (39 cases) | - |

- Coverage makes the replay 6.3 times slower. The coverage `include` list does not help: neither the helper nor `src/render` is in it, and the replay is slowed all the same.
- The replay itself is fast. Its tsx time on the remote is 29.00 s, against 55.49 s for 28-01's benchmark of the same form and 81.47 s for the plain form.
- 28-01's benchmark used tsx, so the budgets were set without a measurement under coverage.
- If the remote slows down as the local machine does, the alone total would be about 260 s. This is an estimate.

### What the consensus has to decide

I changed no count, budget or rule. The options I can see:

1. Read the budgets, and run the replay, without coverage. The replay covers no file of the coverage `include` list except the small RANROT port. `npm test` is `vitest run --coverage`, so this needs a separate test project or script.
2. Keep coverage and raise both budgets. The default suite would then carry minutes of replay.
3. Try to make the helper cheaper under coverage. I have not measured how much that could give; it would have to gain at least 2.6 times on the estimate above.

**Do not merge this branch before that decision**: `npm test` would already run the slow replay.

## Accomplishments

- `createCoronaShimmer` ports Oolite's two noise sets, stage, wrap and speed, on a RANROT generator seeded from the system's `random_seed` as Oolite seeds it.
- The outer corona (rings 2 and 3) takes one hue offset per sun, at most 4.1 degrees, none on a grey sun.
- The sun updates on the flasher clock: it stops while paused, and uploads only when the stage or the distance changed.
- The replay casts rule E8's rays at the arrays the game draws, for 16 members, two sessions and every captured frame.

## Replay against the captures (local container)

Scale k: Lave 0.9998, Oresri 0.9976, Isence 1.0011, pooled **0.9989**. No bin exceeded its bound: Lave 0 of 636 tests (6 allowed), Oresri 0 of 1173 (11), Isence 0 of 267 (2).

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
- Trace form: `✓ precomputed trace form equals the plain Moller-Trumbore form`, 3063 ms locally and 4823 ms in the cut-off remote run. 1282662 rays gave the same triangles, and the values differ by at most 2.84e-14. Both passes call `coronaTriangleTerms` at `tests/helpers/sun-close.ts:912` and `traceCoronaRay` at `:915`.

## The 7 R fit on the drawn time mean

| System | k, no offset (gated) | RMS | Sun's own offset (degrees) | k, own offset (report) | RMS |
| --- | --- | --- | --- | --- | --- |
| Lave | 1.0495 | 1.337 | 0.1765 | 1.0495 | 1.337 |
| Oresri | 1.0753 | 1.109 | 1.4603 | 1.0737 | 1.024 |
| Isence | 0.9391 | 1.789 | 1.8136 | 0.9380 | 1.843 |
| Biramabi | 0.9533 | 1.501 | 2.1211 | 0.9545 | 1.393 |

Pooled without offset: k 1.0017. Alone in the local container the four gated cases took 1404, 1119, 1104 and 1048 ms, and the Lave pin 1134 ms, against a 60 s timeout. They were not timed on the remote.

## Scratch timing and memory (remote, tsx, at `0c00faf8`)

- Total 29.00 s: pass 1 16.24, pass 2 12.73, fits 0.029. Largest pose, `lave-3R-axis`: 1.66 and 1.30 s.
- Memory tripwire, bytes against 268435456: Lave 380256, Oresri 271872, Isence 224304.
- Heap change after pass 1 and after pass 2, in MB (a report): Lave +25.0 and +99.0, Oresri -22.8 and -2.1, Isence -121.2 and -69.5.
- The first timeouts, 900 s per hook and 500 s per case, are still in place and have not been checked against a loaded reading.
- The scratch directory is gone on both machines.

## Task Commits

1. **Task 1: the shimmer (tracer)** - `77bf9110` (feat)
2. **Task 2: the hue offset and the time-mean fit** - `c08476bf` (test, RED), `b67eb193` (feat, GREEN)
3. **Task 3: the replay and the records, stopped at the budget** - `98f65955` (test, helper), `b06e8090` (test, cases), `0c00faf8` (docs)

**Plan metadata:** the commit that adds this file.

## TDD

- Task 1 RED: 35 failed, 136 passed. GREEN: 171 passed, and again after the commit (tracer gate).
- Task 2 RED: 18 failed, 49 passed; the target case read a hue of 45.959 instead of 49.959 (`RED_EVIDENCE_OK`). GREEN: 506 passed.
- Task 3's replay cases passed on their first run, since the port already existed. I did not plant faults to show they can fail.

## Verification

| Check | Result |
| --- | --- |
| Local `sun-close.oolite.test.ts` | 347 passed |
| Local `fidelity.test.ts` with the pinned Oolite tree | 24 passed, excerpts verbatim |
| Local lint and typecheck at `0c00faf8` | exit 0 |
| `rule-guard.sh "$PLAN_BASE"` at `0c00faf8` | exit 0 |
| Task 3's text checks | all as expected |
| Remote alone reading | **over budget, see above** |
| Remote loaded reading | not run |
| Remote `verify` | not run |

Nothing changed in `src/sim`, `src/content`, the pinned rule files or the package files, so the NPC acceptance runs were not rerun.

## FIDELITY rows

- **E-408**, new: stage and wrap (`OOSunEntity.m:293-302`), a divergence: the refreshed values are another sequence.
- **E-409**, new: speed (`:141-147`), faithful.
- **E-410**, new: hue offset (`:110-118`), a divergence: one draw per sun.
- **E-230**: the noise is no longer at its mean; fit values and two stale line references (E-230, E-406) updated.

## Deviations from Plan

- **The alone run was cut by my own 170 s limit.** It should have run in the background until it ended; the reading is a lower bound because of that.
- **`billboardBasis` comment:** its FIDELITY reference now names E-406, as the orchestrator asked.
- **`clamp01` moved** from `sun.ts` to `sun-corona.ts`, which both use. `sun-corona.ts` imports only the `Ranrot` type; `sun.ts` creates the generator.
- **Existing `sun.test.ts` cases** were adapted from constant noise to the shimmer. The fit's constants are unchanged.
- **RED evidence:** the first report was refused for its format; the target case was rerun alone.
- **One-colour cells** skip the median selection in `cellMedianLevels`, because equal levels have one median. The property test compares the function with the per-ray levels.
- **Advisor:** no advisor tool exists in this session.
- **WORLD-29** is not ticked, and no `WINDOWS.md` entry was added, because the plan is open and resumes.

## Known Stubs

None.

## To resume

1. Apply the consensus decision. A change to the rule is the orchestrator's own `fix(28-01)` commit.
2. Take the alone and the loaded reading, the loaded one with the event log.
3. Check every timeout against the loaded reading.
4. Time the 7 R cases on the remote, then run the remote `verify` at the last commit.
5. Run the rule guard again and update this file.

## Self-Check: PASSED

All modified files exist, and the six commits are ancestors of HEAD. The check covers these claims only; the plan is halted, not complete.
