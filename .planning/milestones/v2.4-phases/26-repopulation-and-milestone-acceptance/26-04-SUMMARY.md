---
phase: 26-repopulation-and-milestone-acceptance
plan: 04
subsystem: testing
tags: [oolite-reference, comparison, repopulation, samples, headless, vitest]

requires:
  - phase: 26-repopulation-and-milestone-acceptance
    provides: "26-01: the frozen comparison thresholds (tests/measure/oolite-comparison-thresholds.ts: COMPARISON_SYSTEMS, MIN_RUNS_PER_SYSTEM, T_END_SECONDS, countedRole)"
  - phase: 22-population
    provides: "the census probe and the Qudira and Teanrebi scenarios of the Oolite reference container"
provides:
  - "tests/measure/oolite-repop-samples.ts: OOLITE_REPOP_SAMPLES, the Oolite side of T1 to T6 from 60 headless runs (20 composition runs each for Qudira and Teanrebi, 20 arrivals at the Qudira witchpoint)"
  - "tests/measure/oolite-repop-samples.test.ts: the count check of the frozen samples"
  - "tools/oolite-reference/README.md section 'Repopulation comparison (Phase 26)': 25 script digests, the probe's description, commands, results, the planet-escort diagnostic"
  - "tools/oolite-reference/steps/repop-anarchy.steps, repop-quiet.steps, repop-arrival.steps"
affects: [26-10, 26-16]

actuals:
  tokens: 43000
  tasks: 2
  commits: 3

plan_head_before: 58e1377ac057f2fb1f16adc8b4918526bc6ecdd2
plan_head_after: b26504de8ddff81b98608f67e774e4bd1a18c2aa

tech-stack:
  added: []
  patterns:
    - "The reference side of a comparison is recorded before the project's own side exists, as a frozen module of derived numbers with its provenance in the header"
    - "Every headless Oolite run holds the remote wrapper's lock (flock /tmp/wegolite-remote-run.lock)"

key-files:
  created:
    - tests/measure/oolite-repop-samples.ts
    - tests/measure/oolite-repop-samples.test.ts
    - tools/oolite-reference/steps/repop-anarchy.steps
    - tools/oolite-reference/steps/repop-quiet.steps
    - tools/oolite-reference/steps/repop-arrival.steps
  modified:
    - tools/oolite-reference/README.md

key-decisions:
  - "The behaviour buckets (T5) leave out the census at 0: it is taken before any AI has run, when every destination is still the origin, so every ship reads boundForWitchpoint"
  - "The open reading questions (police and wingman as one class or two, non-ship entities among the counted classes) are recorded for 26-16 and not settled here, because the thresholds are frozen and the data has been seen"
  - "The census's answer on planet-placed pack escorts was vacuous (none of the four leaders had escorts to lose), so a separate diagnostic run tested the engine rule"

patterns-established:
  - "A failed reference run is rerun under a new number and named in the provenance header, never dropped"

requirements-completed: [QUAL-13]

coverage:
  - id: D1
    description: "Every Oolite script the comparison reads is hashed in the image and equals the checkout at 7437f22 (25 of 25 pairs)"
    requirement: "QUAL-13"
    verification:
      - kind: manual_procedural
        ref: "tools/oolite-reference/README.md#Mandatory first check: the scripts"
        status: pass
    human_judgment: false
  - id: D2
    description: "At least 20 composition runs for Qudira and Teanrebi, each with censuses at 0 and 300 s, and 20 Qudira arrivals for T6, recorded as frozen data"
    requirement: "QUAL-13"
    verification:
      - kind: unit
        ref: "tests/measure/oolite-repop-samples.test.ts#the Oolite repopulation samples"
        status: pass
    human_judgment: false
  - id: D3
    description: "The engine escorts of a pack placed at the planet are destroyed, the outcome 26-10 ports (diagnostic of two Oolite runs)"
    requirement: "QUAL-13"
    verification:
      - kind: manual_procedural
        ref: "tools/oolite-reference/README.md#Planet-placed packs: the planet destroys the engine escorts"
        status: pass
    human_judgment: false

duration: 450min
completed: 2026-12-11
status: complete
---

# Phase 26 Plan 04: The Oolite Side of the Repopulation Comparison Summary

**60 headless Oolite 1.93.1 runs (20 each for Qudira, Teanrebi and the Qudira arrivals), with the scripts hashed first, reduced to a frozen per-run data module for T1 to T6. T6 was measured: 3 of 20 arrivals were attacked within 120 s.**

## Performance

- **Duration:** about 7 h 30 min, mostly waiting on the remote Oolite runs
- **Started:** 2026-12-11T03:50Z
- **Completed:** 2026-12-11T11:20Z
- **Tasks:** 2
- **Files:** 5 created, 1 modified

## Accomplishments

- All 25 script digests inside the image equal the checkout at 7437f22 (populator, priority AI and every role AI).
- The spike's gate held before the batch: 30 of 30 builders wrapped, about one `systemWillRepopulate` call per 20 game seconds, every rate a number, no build logged before the first call, no duplicate (builder, place) pair within a call, and the planet, wormhole and station places all seen. The tracer was rerun end to end (anarchy 4, exit 0) before Task 2.
- A1: no time acceleration. 300 game seconds took 300.0 to 301.9 wall seconds.
- 60 good samples, no derivation problem. The rates are identical in every run of a system, except the outgoing assassin rate, which Oolite draws per start-up (a named T1 exception).
- The count test keeps checking the frozen data in the unit project.

## Results

Mean counts per run by class (the README table has the standard deviations):

| Class | Qudira at 0 | Qudira at 300 | Teanrebi at 0 | Teanrebi at 300 |
|-------|-------------|---------------|---------------|-----------------|
| trader | 5.8 | 5.4 | 17.0 | 17.1 |
| pirate | 27.3 | 29.9 | 4.8 | 5.3 |
| pirate-light-fighter | 12.5 | 12.9 | 2.8 | 3.0 |
| pirate-medium-fighter | 7.1 | 7.3 | 1.5 | 1.6 |
| escort | 11.8 | 12.6 | 0.9 | 1.1 |
| hunter (by leader) | 1.9 | 1.8 | 6.7 | 6.7 |
| police | 0 | 0 | 27.9 | 10.3 |
| wingman | 0 | 0 | 0 | 18.4 |

- Gate firings over 299 calls per system: Qudira freighter 28, independent pirates 14, light pirate 5, every other gate at most 3. Teanrebi freighter 37, police 8, independent pirates 6, the cut medium hunter gates 12, every other gate at most 3.
- T6: 3 of 20 arrivals attacked, at 31.1, 32.2 and 56.7 s (two `pirate`, one `pirate-medium-freighter`).

## Findings for Later Plans

**For 26-10 (planet-placed packs):**

- The expected outcome holds: no surviving engine escort. The composition runs alone do not show it, because their four planet pack leaders (all `_addLightPirateLocal`) already had no escort when the builder returned. The diagnostic does: ten leaders over two runs, 16 engine escorts on seven of the leaders, all gone at the first reading 0.57 s later; no leader died in 60 s.
- Unexplained: the packs' own group fighters thinned out over the same 60 s (13 to 10 in one group, 7 to 6 in another).

**For 26-16 (the comparison), open questions the frozen thresholds do not answer:**

- `wingman`: Oolite's police AI renames police escorts (`oolite-policeAI.js:58`, `oolite-priorityai.js:4779-4783`). Wegolite also assigns the role (`src/sim/world/population/spawn.ts:181`). Whether `police` and `wingman` are one class or two needs a decision; T2, T4 and T5 for Teanrebi depend on it.
- The counted classes contain entities that are not ships (`cargopod`, `EQ_MISSILE`, `EQ_HARDENED_MISSILE`, `escape-capsule`, `oolite-wreckage-chunk`), which the frozen exclusions do not name.

**For 26-16, limits of the samples:**

- A ship that appears and is gone inside one 20 s census interval is not in `added`.
- A T6 arrival is a launch followed by a move to a witchpoint exit point, not a hyperspace jump. The player keeps its launch speed, does nothing, and has its energy refilled every 0.25 s. The launch moves the ship clock on by about 600 s, so the arrival runs' censuses are unusable and only the attack result was taken.

## Task Commits

1. **Task 1: Spike, scripts hashed and the builder wrapping proven** - `b979e794` (test)
2. **Task 2: Twenty runs per system, the arrivals and the derived numbers** - `efa38e62` (test)
3. **Task 2 follow-up: README wording on police and wingman** - `b26504de` (docs)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The arrival probe wrote to a read-only property**
- **Found during:** Task 2, arrival run 1 (`TypeError: ps.speed is read-only`)
- **Fix:** the line was removed from the probe (outside the repository). It ran only in arrival mode. The shared script was refreshed for the composition runs too, so anarchy 1 to 4 used a copy that differs only in that line, which they never execute.
- **Commit:** none (the probe is never committed)

**2. [Rule 1 - Accuracy] A README sentence settled a question that belongs to 26-16**
- **Found during:** review after the Task 2 commit. It said a comparison must count `police` and `wingman` together, a choice made after seeing the data.
- **Fix:** reworded to leave the decision to 26-16.
- **Commit:** `b26504de`

### Other differences from the plan

- **Digests:** the checkout side was hashed from its clean working tree at 7437f22, not through `git show 7437f22:<path>`, because the worktree guard refuses git commands aimed at another repository. The README says so.
- **Extra diagnostic:** two Oolite runs beyond the plan (`/home/opencode/oolite-probes/repopulation-escort`), because the census could not answer the planet-escort question.
- **Census check:** the test requires censuses at 0 and 300 s of the composition runs only. An arrival run ends at 120 s and carries only its attack result.

## Issues Encountered

- **Eight failed runs, all rerun under new numbers.** Seven (anarchy 11, 14, 20; arrival 8, 12, 14, 20) landed one menu row short on "Strict Mode", which disables expansion packs, so the probe never loaded; the screenshots of all seven confirm it. The eighth is arrival 1, above.

## Test Evidence

- Local (Docker), at the text of `b26504de`: `docker compose run --rm lint` exit 0; `docker compose run --rm typecheck` exit 0; `docker compose run --rm test npx vitest run tests/measure/oolite-repop-samples.test.ts` exit 0, 3 tests.
- Remote full suite (`wegolite-remote-run.sh run --rm test`): exit 0, 491 files passed and 1 skipped, 16,518 tests passed and 174 skipped, at snapshot `efa38e62`. The later commit `b26504de` changes only the README.
- No `src/` change, so no 20-seed acceptance rerun. No Wegolite repopulation run was made.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 26-16 reads the Oolite side from `OOLITE_REPOP_SAMPLES`; QUAL-13 is met in full only when that comparison has run.
- The raw logs (`/tmp/oolite-repop-*`) and the probes (`/home/opencode/oolite-probes/`) are outside the repository. The logs are in `/tmp` and do not survive a reboot.

---
*Phase: 26-repopulation-and-milestone-acceptance*
*Completed: 2026-12-11*

## Self-Check: PASSED

- All six files exist; `b979e794`, `efa38e62` and `b26504de` are ancestors of HEAD.
- Acceptance criteria of both tasks re-run: PASS (README section 1; `OOLITE_REPOP_SAMPLES` 1, `MIN_RUNS_PER_SYSTEM` 6, populator digest 1; git status clean; no 26-04 commit touches the thresholds module).
