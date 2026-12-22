---
phase: 28-close-range-sun
plan: 01
subsystem: testing
tags: [oolite-reference, headless-oolite, sun, corona, star-glare, comparison-rule, fixture, rule-guard, remote-run]

requires:
  - phase: 22.3-scene-colour
    provides: "the headless-Oolite container, the steps grammar and the scene-colour probe pattern this plan's probe and steps files follow"
provides:
  - "tests/fixtures/oolite-reference/sun-close.json: 18 poses (13 band, 4 glare, 1 background) of Lave, Oresri and Isence, two fresh sessions per system, 572 counted frames, numbers only"
  - "tools/oolite-reference/sun-close/reading.ts: the reader and the frozen SUN_CLOSE_RULE (50 keys) with E8, T1 to T7 and A1 to A3"
  - "tools/oolite-reference/sun-close/read-captures.ts: the CLI that turns capture directories into the fixture"
  - "tools/oolite-reference/sun-close/rule-guard.sh: the one rule guard plans 28-02 to 28-07 run"
  - "tests/render/sun-close.oolite.test.ts: the shape test that pins the fixture's rule block to SUN_CLOSE_RULE"
  - "PLAN_BASE and RULE_BASE for the phase's rule checks"
affects: [28-02, 28-03, 28-04, 28-05, 28-06, 28-07, phase-28-verification]

actuals:
  tokens: 63490 # chars/4 of the hand-written diff (253962 chars); the generated fixture's diff adds 837538 (3350152 chars), 901028 in all
  tasks: 3
  commits: 25
plan_head_before: 39907fbffcfd714f4aa845691f66ad4879d3474a
plan_head_after: cf6a3427e29067dc77808f612295eb967b714bb8

tech-stack:
  added: []
  patterns:
    - "Rule before prediction: the comparison rule is frozen in code, fixture and test in one pin commit before any Wegolite prediction exists; later changes go through recorded fix(28-01) commits the guard checks"
    - "Captures stay outside the repository; only numbers enter the fixture"

key-files:
  created:
    - tools/oolite-reference/steps/sun-close-lave.steps
    - tools/oolite-reference/steps/sun-close-oresri.steps
    - tools/oolite-reference/steps/sun-close-isence.steps
    - tools/oolite-reference/sun-close/reading.ts
    - tools/oolite-reference/sun-close/reading.test.ts
    - tools/oolite-reference/sun-close/read-captures.ts
    - tools/oolite-reference/sun-close/rule-guard.sh
    - tests/fixtures/oolite-reference/sun-close.json
    - tests/render/sun-close.oolite.test.ts
  modified:
    - tools/oolite-reference/entrypoint.sh
    - tools/oolite-reference/README.md

key-decisions:
  - "Replay cost: the per-frame precomputed trace form is part of rule T2; the three levers are pinned at their floors (WEGOLITE_RADIAL_SAMPLES 2, WEGOLITE_AZIMUTH_STEP_DEGREES 1.5, MIN_SEEDS 16); REPLAY_BUDGET_SECONDS 100 and REPLAY_BUDGET_LOADED_SECONDS 180 (budget consensus, 2026-12-15)"
  - "D-04: the artefact audit found no Oolite artefact in any of the 13 band poses; the six candidates on oresri-2p1R-off40a are a smooth disc edge"
  - "The rule guard carries an SPDX header through a recorded rule change (cf6a3427), not an exemption in the compliance test"

patterns-established:
  - "rule-guard.sh <base>: every change to reading.ts, the fixture or the guard after RULE_BASE is an orchestrator fix(28-01) commit listed under '## Rule changes' in this file"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "Oolite's close-range sun is captured for Lave, Oresri and Isence at 2 to 4 sun radii, on and off the view axis, in two fresh sessions per system, and stored as numbers in sun-close.json"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts (273 tests)"
        status: pass
      - kind: unit
        ref: "tools/oolite-reference/sun-close/reading.test.ts (121 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The comparison rule (E8, T1 to T7, A1 to A3) is pinned in reading.ts, in the fixture's rule block and in the shape test before any Wegolite prediction exists"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts#SUN_CLOSE_RULE holds the budget consensus values"
        status: pass
      - kind: other
        ref: "the plan's Phase-gate rule check with RULE_BASE=1cbe46ecfb3eb722f95c83ded83585afbe456d09, run at 0ceef61e after this file was committed: exit 0"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every band pose carries an artefact verdict (D-04); none is an artefact"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts (artefactAudit schema and verdicts)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The rule guard and the phase-gate rule check behave as the plan's 28 numbered cases list"
    verification:
      - kind: other
        ref: "28 scratch-repository cases, run by the executor on the pinned text and by the orchestrator on the headered text: 28 of 28 as listed"
        status: pass
    human_judgment: false

status: complete
---

# Phase 28 Plan 01: Close-range sun reference captures and comparison rule Summary

**Headless-Oolite captures of the close-range sun for three systems, read into a numbers-only fixture, with the comparison rule frozen in code, fixture and test before any Wegolite prediction exists; no Oolite artefact found (D-04).**

## Performance

- **Duration:** about 8 h wall clock, about 5 h of it waiting for model consensus (the replay budget, then the guard's licence header)
- **Started:** 2026-12-15T06:09:36Z
- **Completed:** 2026-12-15T14:10Z (approx.)
- **Tasks:** 3
- **Files modified:** 11 outside `.planning/` (9 created, 2 modified); no file under `src/`; `package.json` and `package-lock.json` unchanged

## Rule bases

| Name | Full sha | Meaning |
| --- | --- | --- |
| `PLAN_BASE` | `39907fbffcfd714f4aa845691f66ad4879d3474a` | the parent of Task 1's first commit (the resume note's value) |
| `RULE_BASE` | `1cbe46ecfb3eb722f95c83ded83585afbe456d09` | the one commit with the subject `feat(28-01): pin the close-range sun comparison rule` |

`RULE_BASE` is written here as a literal. It is not HEAD and it does not move with the rule change below.

## Accomplishments

- Six capture sessions on the remote test machine (two fresh Oolite starts per system) gave 18 poses and 572 counted frames. Only numbers went into `sun-close.json`; no PNG, probe, script or Oolite log is tracked.
- The reader (`reading.ts`) and the CLI (`read-captures.ts`) recover the disc edge, the band bins, the background and the glare windows, and they check each pose's coverage and star glare.
- `SUN_CLOSE_RULE` (50 keys) is frozen in code, copied into the fixture's rule block and held equal by the shape test. The pin is one commit, `RULE_BASE`.
- The replay's cost was timed on a stand-in workload before the pin. It did not fit the 60 s budget at the lever floors, which stopped the task; the budget consensus resumed it.
- The artefact audit (D-04) gives every band pose the verdict `none`. **No "D-04 ARTEFACT FOUND".**
- `rule-guard.sh` is tracked, executable and equal to the plan's block; the 28 numbered cases behave as listed.

## Captures

- Sessions: Lave 1 and 2, Oresri 1 and 2, Isence 1 and 2. All six ended with `exit=0` and `tool_tree=clean`, at `git_sha=a9aa2067`, image id `sha256:f8233836d1301792bc123d40d1a164ce7449f4366fec05a07a0a552076fdc094`.
- Durations: 837 s for each Lave session, 253 s for each Oresri session, 192 s and 193 s for Isence.
- Rejected shots: 4, two per session at `oresri-1p5R-side80`, where the shots came 4.2 s apart; 14 frames per session remain there (the minimum is 12).
- Largest difference between the measured and the analytic disc edge: 0.37 px.
- Glare windows (whole window, both sessions equal, SD 0): level 112 at 1.1 R, 72 at 1.2 R, 35 at 1.3 R and 8 at 1.4 R.
- Game rate 0.99999 to 1.00004; largest frame delta 0.175 s.
- **No pose was renamed.** The 18 names are the plan's table.
- The Lave session 1 run was repeated once (`-try1` superseded by `-try2`); the fixture uses the second.

## Star glare check

`starGlareCheck` for every band pose and `lave-away-200`:

| Pose | Eye distance (R) | alpha | Glare HDR | Undithered levels | Verdict |
| --- | --- | --- | --- | --- | --- |
| `lave-2R-off25a` | 2.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-2R-off25b` | 2.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-3R-axis` | 3.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-3R-off20a` | 3.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-3R-off25b` | 3.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-4R-axis` | 4.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-4R-off20a` | 4.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-4R-off25b` | 4.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `lave-away-200` | 2.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `oresri-1p5R-side80` | 1.5 | 1.4410e-3 | (0.11528, 0.10565, 0.07412) | (66.09, 61.16, 50.42) | lit |
| `oresri-2p1R-off40a` | 2.1 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `oresri-3R-off20a` | 3.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `isence-2R-off25a` | 2.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |
| `isence-3R-off20a` | 3.0 | 0 | (0, 0, 0) | (0, 0, 0) | none |

The values equal the plan's planning check. No pose stopped.

## Background B and SE_B

Per channel (r, g, b), in levels. No channel lies near 1, so step 5's stop did not fire.

| Pose | B | SE_B | Source | Branch |
| --- | --- | --- | --- | --- |
| `lave-2R-off25a` | (0.542969, 0.542969, 0.546875) | (0.045073, 0.045073, 0.041438) | bins | black, black, black |
| `lave-2R-off25b` | (0.523438, 0.513672, 0.515625) | (0.067115, 0.056337, 0.071938) | bins | black, black, black |
| `lave-3R-axis` | (0.529948, 0.509115, 0.519531) | (0.025839, 0.020016, 0.039496) | bins | black, black, black |
| `lave-3R-off20a` | (0.576172, 0.568359, 0.571615) | (0.050629, 0.047468, 0.053908) | bins | black, black, black |
| `lave-3R-off25b` | (0.552951, 0.544705, 0.554254) | (0.057134, 0.038848, 0.053157) | bins | black, black, black |
| `lave-4R-axis` | (0.553385, 0.545573, 0.548828) | (0.031859, 0.033648, 0.025772) | bins | black, black, black |
| `lave-4R-off20a` | (0.620443, 0.608399, 0.613932) | (0.043136, 0.041732, 0.060461) | bins | black, black, black |
| `lave-4R-off25b` | (0.53125, 0.518924, 0.525174) | (0.049097, 0.050192, 0.050845) | bins | black, black, black |
| `lave-glare-110` | (0.78125, 0.6875, 0.75) | (0.07526, 0.089147, 0.083099) | `lave-away-200` | black, black, black |
| `lave-glare-120` | (0.78125, 0.6875, 0.75) | (0.07526, 0.089147, 0.083099) | `lave-away-200` | black, black, black |
| `lave-glare-130` | (0.78125, 0.6875, 0.75) | (0.07526, 0.089147, 0.083099) | `lave-away-200` | black, black, black |
| `lave-glare-140` | (0.78125, 0.6875, 0.75) | (0.07526, 0.089147, 0.083099) | `lave-away-200` | black, black, black |
| `lave-away-200` | (0.78125, 0.6875, 0.75) | (0.07526, 0.089147, 0.083099) | window | black, black, black |
| `oresri-1p5R-side80` | (66.991071, 62, 51) | (0.008929, 0, 0) | bins | lit, lit, lit |
| `oresri-2p1R-off40a` | (0.537109, 0.53125, 0.535157) | (0.050409, 0.089075, 0.089075) | bins | black, black, black |
| `oresri-3R-off20a` | (0.53125, 0.515625, 0.515625) | (0.049498, 0.050014, 0.050014) | bins | black, black, black |
| `isence-2R-off25a` | (0.527344, 0.523438, 0.53125) | (0.046529, 0.037822, 0.036275) | bins | black, black, black |
| `isence-3R-off20a` | (0.53125, 0.519531, 0.526042) | (0.063276, 0.04201, 0.040153) | bins | black, black, black |

## Amplitude gate and E8's dropped bins

- `amplitudeGate` holds two pose-channels, both of `isence-2R-off25a`: red, S_O 1.17746 over 58 bins, and green, S_O 1.211306 over 58 bins. The gate keeps 58 of 60 bins on each; the list is not empty, so its stop did not fire.
- E8's geometric drops remove 32 bins over the 13 band poses at the pinned floors (7 at the defaults):

| Pose | Dropped bins |
| --- | --- |
| `lave-2R-off25a` | 3 |
| `lave-2R-off25b` | 3 |
| `lave-3R-axis` | 1 |
| `lave-3R-off20a` | 3 |
| `lave-3R-off25b` | 3 |
| `lave-4R-axis` | 1 |
| `lave-4R-off20a` | 3 |
| `lave-4R-off25b` | 3 |
| `oresri-1p5R-side80` | 1 |
| `oresri-2p1R-off40a` | 2 |
| `oresri-3R-off20a` | 3 |
| `isence-2R-off25a` | 3 |
| `isence-3R-off20a` | 3 |

## Artefact audit (D-04)

- All 13 band poses have the verdict `none`.
- Twelve poses have no candidate. `oresri-2p1R-off40a` has six azimuthal candidates, all in bin 126, sectors 17 and 18 (second differences 54.4 to 67.9 against a threshold of 10).
- Shots 01, 08 and 16 of both Oresri sessions were viewed whole and enlarged at that place. The disc edge there is smooth: columns 821, 818, 816, 814, 813, 813, 813, 813, 815, 816, 818, 821 over rows 250 to 470, with an outside level of about (146, 138, 119). The candidates are the bright disc edge crossing a sector boundary, not a seam, a step or a missing texel.
- **Result: no D-04 artefact.** Nothing is reported to the owner.

## Replay cost benchmark

From 28-REVIEWS.md, "Benchmark record" (Round 9 Consensus Summary); the benchmark was not rerun. Full product: 13 band poses, 24307 counted cells, both passes, the three per-system fits and the pooled fit. Seconds, tsx on the remote, stand-in corona, against the 60 s budget then in force.

| Snapshot | Radial / az step / seeds | Rays | Pass-1 trace | Node medians | Pass-2 trace | Pass-2 median | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `8c90b39b` | 4 / 1 / 32 | 1292704 | 124.92 | 161.00 | 121.20 | 58.57 | 466.43 |
| `62084cc0` | 2 / 1 / 32 | 646326 | 61.39 | 85.33 | 60.07 | 31.46 | 238.78 |
| `387a8219` | 2 / 1.5 / 32 | 430989 | 40.42 | 57.98 | 40.08 | 21.58 | 160.53 |
| `76e83147` | 2 / 1.5 / 16 | 430989 | 20.77 | 29.65 | 19.94 | 10.82 | 81.47 |
| `76e83147`, precomputed trace form (informational, one run) | 2 / 1.5 / 16 | 430989 | 7.65 | 29.02 | 7.58 | 10.95 | 55.49 |

- Ray set-up, E4 and the fits took under 0.3 s together.
- Memory tripwire, retained bytes, the same at every snapshot: Lave 301728, Oresri 184800, Isence 143760, against 268435456.
- All three levers fired, each as its own commit: `WEGOLITE_RADIAL_SAMPLES` 4 to 2, `WEGOLITE_AZIMUTH_STEP_DEGREES` 1 to 1.5, `MIN_SEEDS` 32 to 16.
- At the floors the total was 81.47 s, over 60 s. That was the pre-pin stop.
- The scratch benchmark directory `/tmp/sun-close-bench` is gone on both machines.

## Budget consensus

28-REVIEWS.md, "Budget Consensus (2026-12-15, 28-01 Task 3 pre-pin stop)", resumed Task 3:

- The per-frame precomputed trace form is part of rule T2.
- The three levers are pinned at their floors.
- `REPLAY_BUDGET_SECONDS` is 100 (the replay alone) and `REPLAY_BUDGET_LOADED_SECONDS` is 180 (in the remote full run).
- The test timeouts are hang detectors: at least five times the loaded reading and at least the alone budget.
- The replay stays in the default suite.
- Evidence correction: at the floors E8 drops 32 bins over the 13 band poses, against 7 at the defaults. My stop report said 25; 32 is right. The T7 amplitude gate keeps 58 of 60 bins (`isence-2R-off25a` red and green).

## Pinned values

- `K_NODES` [0.8, 1.0, 1.2].
- E8: 2 radial samples times 15 / 1.5 azimuth steps, 20 rays per cell.
- `MIN_SEEDS` 16.
- `WEGOLITE_RADIAL_SAMPLES` 2, `WEGOLITE_AZIMUTH_STEP_DEGREES` 1.5, `REPLAY_BUDGET_SECONDS` 100, `REPLAY_BUDGET_LOADED_SECONDS` 180.
- The whole rule is the `SUN_CLOSE_RULE` object in `reading.ts` and the README's "### The comparison rule".

## Rule-guard cases

All 28 cases gave the listed result (P passes, F fails):

| Cases | Result |
| --- | --- |
| 1 | P |
| 2 to 6 | F |
| 7 | P |
| 8 to 10 | F |
| 11 | P |
| 12 | F |
| 13, 14 | P |
| 15 to 18 | F |
| 19 | P |
| 20 to 22 | F |
| 23, 24 | P |
| 25 to 28 | F |

I ran them twice on the pinned text (before the pre-pin stop and again against the committed guard). The orchestrator reran them on the headered text of `cf6a3427`: 28 of 28 as listed.

## Verification

- Targeted, in Docker, at the pin content: `reading.test.ts` 121 tests and `sun-close.oolite.test.ts` 273 tests, 394 passed; the guards `tools-determinism`, `harness-isolation` and `oracle-independence`, 22 passed; `docker compose run --rm typecheck` exit 0; `docker compose run --rm lint` exit 0.
- The five-value case, from `docker compose run --rm test npx vitest run tests/render/sun-close.oolite.test.ts --reporter=verbose` (1 file, 273 tests passed):

  ```
   ✓  unit  tests/render/sun-close.oolite.test.ts > the close-range sun fixture's source > SUN_CLOSE_RULE holds the budget consensus values 0ms
  ```

- Task 3's acceptance lines at the pin: constant count 29; the five consensus values exit 0; case title count 1; 9 exported functions; no `K_INTERPOLATION_TOLERANCE_LEVELS`; the pre-pin ancestry check exit 0 (budget commit `faafe877a6a1ecebfe0037aae9806ac97b762e32`, pin `1cbe46ecfb3eb722f95c83ded83585afbe456d09`); the helper commit lies before the pin; `e8DroppedBinCount` 13; `amplitudeGate` 1; verdict lines 13; README heading 1; no `src` diff; package files unchanged; the scratch benchmark gone on both machines; schema fields exit 0.
- Remote full Vitest suite (`wegolite-remote-run.sh run --rm test`):

| Snapshot | Result | Duration |
| --- | --- | --- |
| `76e83147` (lever floors) | 534 files passed, 1 skipped; 17837 tests passed, 175 skipped | 607 s |
| `1cbe46ec` (the pin) | 1 test failed (the SPDX header of the guard, see "Rule changes"); 17926 passed, 175 skipped | 604 s |
| `cf6a3427` (the pin plus the header) | exit 0; 534 files passed, 1 skipped; 17927 tests passed, 175 skipped | 573 s (wrapper 578 s) |

- In the last run, under the full suite's load, `reading.test.ts` took 13.3 s and `sun-close.oolite.test.ts` 9.5 s. Neither holds a replay yet; 28-05 takes the first budget readings.
- The NPC acceptance runs were not rerun: nothing under `src/` changed.

## Task Commits

1. **Task 1: one pose end to end** - `1907efd2` (feat)
2. **Task 2: every pose, two sessions per system** - `a9aa2067` (feat: steps, coverage and star-glare checks), `ee286dcf` (feat: the full capture and fixture)
3. **Task 3: cost check, pin and audit** - `8c90b39b` (feat: shared E8 ray geometry and k fit), `62084cc0`, `387a8219`, `76e83147` (feat: the three levers), `faafe877` (feat: the budgets from the consensus), `1cbe46ec` (feat: the pin, `RULE_BASE`)

`git rev-list --count 39907fbf..cf6a3427` = 25: these 9 executor commits, the orchestrator's `cf6a3427` (see "Rule changes"), 2 merges of main (`191cbd13`, `dc2c1c00`) and the 13 docs commits of main those merges brought. No executor commit touches `.planning/`.

**Plan metadata:** the SUMMARY commit follows this file (docs: complete plan).

## Files Created/Modified

- `tools/oolite-reference/entrypoint.sh` - the shot step's report line gains `at=<UTC time>`
- `tools/oolite-reference/steps/sun-close-{lave,oresri,isence}.steps` - the pose tables as steps
- `tools/oolite-reference/sun-close/reading.ts` - the reader, `SUN_CLOSE_RULE` and the rule's helpers
- `tools/oolite-reference/sun-close/reading.test.ts` - 121 tests of the reader
- `tools/oolite-reference/sun-close/read-captures.ts` - the CLI, with `--audit <file>`
- `tools/oolite-reference/sun-close/rule-guard.sh` - the rule guard (mode 100755)
- `tests/fixtures/oolite-reference/sun-close.json` - the numbers: source, rule, poses, amplitudeGate, artefactAudit
- `tests/render/sun-close.oolite.test.ts` - the shape test, 273 tests
- `tools/oolite-reference/README.md` - the shot grammar, the shipped steps files and the section "Close-range sun measurement (Phase 28)" with "The comparison rule"

## Decisions Made

- The budget consensus's values, as listed above. They are the consensus's decision, not mine.
- The audit's verdict on `oresri-2p1R-off40a`: a smooth disc edge, so `none`.
- B and SE_B are computed from the rounded bin values the fixture stores, so the shape test can recompute them from the fixture alone.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The image was rebuilt uncached once**
- **Found during:** Task 1
- **Issue:** the container on the remote still held the old `entrypoint.sh`, so shots carried no `at=` time.
- **Fix:** one uncached rebuild of the reference image; the recorded image id is the rebuilt one.
- **Commit:** `1907efd2`

**2. [Rule 2 - Missing check] A bloom check per session**
- **Found during:** Task 1
- **Issue:** bloom changes every level and nothing proved it was off in a session.
- **Fix:** the probe logs `BLOOM-CHECK` and `ORIENT` lines; the steps wait on them and the CLI records `bloomCheck` per session.
- **Commit:** `1907efd2`

**3. [Rule 1 - Bug] B and SE_B from rounded bin values**
- **Found during:** Task 3
- **Issue:** SE_B computed from unrounded values could not be recomputed from the fixture (for example `lave-3R-off25b` red: 0.038294 in Task 2's fixture, 0.057134 from the stored values).
- **Fix:** the CLI computes both from the stored, rounded values; the shape test recomputes them.
- **Commit:** `1cbe46ec`

### Other deviations

- **Commit trailer:** `Co-Authored-By: Claude Fable 5.2`, the model that ran this plan, not the Opus 5.5 of the executor brief (the session's attribution instruction applies). The orchestrator's `cf6a3427` carries its own trailer.
- **One extra commit:** `a9aa2067` holds Task 2's steps and checks before the capture, so the remote sessions ran from a committed, clean tool tree.
- **Run command:** the capture directory is mounted at its own path, not at `/captures`.
- **Glare poses:** displacement azimuth 90 degrees.
- **PNG reader:** a greyscale fallback, because the grab writes greyscale PNGs for some frames whose channels are equal.
- **Fixture numbers:** JSON numbers, not strings.
- **CLI:** an `--audit <file>` option carries the viewed-shot notes into `artefactAudit`.
- **Channel names:** `r`, `g`, `b`.
- **Case title:** `SUN_CLOSE_RULE holds the budget consensus values` does not start with "should"; the plan fixes the title.
- **Advisor:** the global instruction to consult an advisor model could not be followed; no advisor tool exists in this session.
- **Commit count:** 25 includes main's merged docs commits and the orchestrator's fix, as broken down above.
- **Rule change on this branch:** see "Rule changes"; the plan's exception note covers it.

## Issues Encountered

- **Pre-pin stop on the replay budget.** 81.47 s at the lever floors against 60 s. Reported with the numbers; the budget consensus amended the plan; Task 3 resumed after a merge of main (`191cbd13`), never a rebase.
- **The compliance test at the pin.** `tests/compliance.test.ts` "puts the S-6 SPDX header on every source file" failed for `rule-guard.sh` in the remote run at `1cbe46ec`. Before pinning I had run the guards under `tests/guards/` but not this test. The guard is a pinned file, so I stopped and reported; see "Rule changes".
- **Stop report figure.** My pre-pin stop report gave 25 dropped bins; the right figure is 32.

## Known Stubs

None.

## Threat Flags

None. The plan adds no network endpoint, auth path or schema at a trust boundary. No capture, probe or Oolite log is tracked.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plans 28-02 to 28-07 run `tools/oolite-reference/sun-close/rule-guard.sh "$PLAN_BASE"` with their own base; 28-07 runs the plan's "Phase-gate rule check" with `RULE_BASE=1cbe46ecfb3eb722f95c83ded83585afbe456d09`.
- The six capture run directories under `/tmp/oolite-sun-close-*` are on a tmpfs and do not survive a reboot. "Repeat the runs" in the README rebuilds them.
- 28-05 takes the first replay budget readings under Vitest; the tsx times above only size the first timeouts.
- STATE.md and ROADMAP.md are left to the orchestrator.

## Rule changes

This heading was added on the orchestrator's instruction. Two entries; the orchestrator wrote the second after this plan closed.

**1. `cf6a3427e29067dc77808f612295eb967b714bb8`** - `fix(28-01): add the licence header to the rule guard`

- **What changed:** three comment lines after the shebang of `tools/oolite-reference/sun-close/rule-guard.sh`: `# SPDX-License-Identifier: GPL-2.0-or-later`, `# Copyright (c) 2026 Wegolite contributors` and `#`. No command changed. `reading.ts` and the fixture are untouched.
- **Reason:** `tests/compliance.test.ts` requires the SPDX header in the first three lines of every source file, and the pinned guard had none, so the default suite failed at the pin.
- **Consensus reference:** 28-REVIEWS.md, "Guard Licence Header Vote (2026-12-15, after the pin)": Opus, Codex and DeepSeek, 3 of 3 approve. The plan's guard block carries the same three lines (main `f0d248c8`).
- **Applied by:** the orchestrator, not the executor.
- **Where it landed:** on 28-01's unmerged branch, on top of a merge of main (`dc2c1c00`), not directly on main as the executor brief says for rule changes. Reason: with the fix on main after the merge, main's suite would be red on the commits between the merge and the fix. The guard and the phase-gate check read the history and accept either place (the plan's "Guard licence header" note).
- **Cases:** the orchestrator reran the 28 guard cases on the headered text: 28 of 28 as listed.
- `RULE_BASE` stays `1cbe46ecfb3eb722f95c83ded83585afbe456d09`.

**2. `dfaeafabf38ce3502beb50f2aa7ad4bbc4b29f33`** - `fix(28-01): read the replay budgets without coverage` (2026-12-15, on main): the doc comment of `reading.ts` says both replay budgets are read without coverage, as the second stage of `npm test` runs the replay. No constant and no fixture value changes. **Reason:** V8 coverage slows the replay about six times, so 28-05's alone reading passed the 100 s stop line; without coverage it is 41.50 s. **Consensus:** 28-REVIEWS.md, "Replay Coverage Vote (2026-12-15, 28-05 budget stop)", 3 of 3 for the option.

## Self-Check: PASSED

Run at `0ceef61e`, the commit that added this file:

- All 11 plan files and this SUMMARY exist.
- Every commit named above is an ancestor of HEAD; `git rev-list --count 39907fbf..cf6a3427` is 25.
- The plan's "Phase-gate rule check" with `RULE_BASE=1cbe46ecfb3eb722f95c83ded83585afbe456d09`: exit 0.
- The acceptance line that diffs the guard file against the plan's "Rule guard script" block (with `bash -n` and mode 100755): exit 0.
- `tools/oolite-reference/sun-close/rule-guard.sh "$RULE_BASE"`: exit 0.
- No change under `src/`, to `package.json`, `package-lock.json`, STATE.md or ROADMAP.md since `PLAN_BASE`; no deletion.
