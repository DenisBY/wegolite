---
phase: 35-missile-flight-and-blast
plan: 01
subsystem: testing
tags: [oolite-reference, headless-probes, missile, fixtures, tolerances]

requires:
  - phase: 34 (snapshot v7, save v8 and content)
    provides: the goldens, fixtures and frozen harness files whose checksums are the phase's starting state
provides:
  - "round/phase-start.sha256: 492 checksums taken before any source change of Phase 35"
  - "35-PROBES.md: eight probes in headless Oolite 1.93.1-255 with predictions written first, and five verdicts, all confirmed"
  - "missile-flights.json (6 flights, 200 single steps) and missile-blast.json (30 victims of 18 detonations), numbers as logged"
  - "missile-fixtures.ts: the strict reader, the one axis change, and four tolerances committed before any port"
affects: [35-04, 35-05, 35-07, 35-09, 35-16, phase-36, phase-38]

estimate:
  tokens: 95000
  tasks: 3
actuals:
  tokens: 117011
  tasks: 3
  commits: 5
plan_head_before: d9877bea1e1e7eadcf88eabe16eae34794c82d4d
plan_head_after: 4b2384c2fcc4fc0bd1f9906ff914fa6c4062311a

tech-stack:
  added: []
  patterns:
    - "Recorded number strings as positional arrays, one frame per line; the order of the places stands in the file's `columns` and the reader refuses any other order"

key-files:
  created:
    - .planning/phases/35-missile-flight-and-blast/35-PROBES.md
    - .planning/phases/35-missile-flight-and-blast/round/phase-start.sha256
    - tests/fixtures/oolite-reference/missile-flights.json
    - tests/fixtures/oolite-reference/missile-blast.json
    - tests/helpers/missile-fixtures.ts
    - tests/helpers/missile-fixtures.test.ts
  modified:
    - .prettierignore

key-decisions:
  - "D-01 and D-02 stand as written: Oolite blasts when a homed-on target docks or jumps, and does not for a target beyond 32,000 m, the planet or the sun"
  - "The 200 single steps are steps 281 to 480 of cross5, because they hold the frame where the missile starts to lead its target"
  - "Roll and pitch rate, flight speed and accuracy leave the reader as Oolite holds them; only vectors change axes"

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "The checksums of the phase's starting state, committed first"
    verification:
      - kind: other
        ref: "sha256sum -c --quiet .planning/phases/35-missile-flight-and-blast/round/phase-start.sha256"
        status: pass
    human_judgment: false
  - id: D2
    description: "Five missile ends measured in headless Oolite, one verdict each"
    requirement: CBT-22
    verification:
      - kind: other
        ref: "Task 1 verify command of plan 35-01"
        status: pass
    human_judgment: false
  - id: D3
    description: "Launch rate and volley, lock loss and friendly fire measured for Phases 36 and 38"
    verification:
      - kind: other
        ref: "Task 2 verify command of plan 35-01"
        status: pass
    human_judgment: false
  - id: D4
    description: "Recorded flights and single steps readable in Wegolite's axes, tolerances committed before a tracker"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/helpers/missile-fixtures.test.ts#the recorded missile flights"
        status: pass
      - kind: unit
        ref: "tests/helpers/missile-fixtures.test.ts#the recorded single steps"
        status: pass
    human_judgment: false
  - id: D5
    description: "30 measured blast victims readable, compared decimals committed before the blast"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/helpers/missile-fixtures.test.ts#the recorded blasts"
        status: pass
    human_judgment: false

duration: 101min
completed: 2026-12-24
status: complete
---

# Phase 35 Plan 01: Probes, starting state and missile fixtures Summary

**Headless Oolite confirms all five missile ends of D-01 and D-02, and the recorded flights and blasts stand in the repository as strict number fixtures with their tolerances, before any port exists.**

`$START` = `d9877bea1e1e7eadcf88eabe16eae34794c82d4d`

## Performance

- **Duration:** about 101 min, a good part of it waiting for the shared lock of the test-machine
- **Tasks:** 3
- **Files:** 6 created, 1 modified

## Accomplishments

- **D-01 confirmed, 4 of 4 runs each:** a target that docks or jumps while the missile homes on it ends in a full blast.
- **D-02 confirmed:** no blast for a target beyond 32,000 m (4 of 4), the planet (3 of 3) and the sun (3 of 3). A control
  with a forced blast in the planet and the sun scene did damage a bystander, so the scenes can show one.
- **For Phase 38:** no launch at 75 % energy; at 50 % every ship keeps its last missile; at 25 % the rack empties.
- **For Phase 36:** a destroyed, removed, docked or jumped lock is dropped without "Target lost."; beyond 25,600 m the
  message comes.
- **For Phase 38:** a police ship forgives one clean victim, not one blast.
- Six flights, 200 single steps and 30 blast rows are committed with four tolerances. The replay tool, fed from the
  committed file alone, stays within 0.0024 m over a whole flight and 0.00004 m over one step; the blast formula is within
  0.0002 on all 30 rows, so no row is a dispute.

## Task Commits

1. **Task 1: starting state and the five ends**
   - `9674d55b` docs(35-01): record the starting state of the phase (first commit of the plan)
   - `c8319df9` docs(35-01): write the probe predictions before any run
   - `a436d50b` docs(35-01): record the five missile ends probed in headless Oolite
2. **Task 3: fixtures and tolerances** - `6c3fded8` test(35-01): commit the recorded missile flights and blasts with their tolerances
3. **Task 2: input for Phases 36 and 38** - `4b2384c2` docs(35-01): record launch rate, lock loss and friendly fire for later phases

## Verification

| Task | Command (`<automated>`) | Exit | Last line |
|---|---|---|---|
| 1 | five rows, five verdict lines, at least 490 checksums, `sha256sum -c --quiet` | 0 | `5` |
| 2 | `rg -c` for the rows `volley`, `lock`, `friendly`, then `rg -x '3'` | 0 | `3` |
| 3 | `test -f ... && npx vitest run tests/helpers/missile-fixtures.test.ts && lint && typecheck`, in the containers (the guard `private-addresses.test.ts` ran in the same Vitest call) | 0 | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.sim.json --noEmit`; Vitest: 29 passed |

Plan level: eight probe rows and five verdict lines; `git diff --name-only $START -- src` prints nothing;
`git diff --name-only $START -- tests/fixtures/oolite-reference` lists the two new files only; the file sizes are 356,237
and 6,231 bytes; the starting checksums still hold.

Full Vitest suite on the test-machine at `4b2384c2` (`run --rm test` through the wrapper): exit 0, 714 s.

## Decisions Made

- The window of the 200 single steps was chosen for content: at its middle the missile starts to lead the target, which a
  window at the start of the flight would not cover.
- The recorded target position on a tenth step is the sample that the step takes (the frame before), the same sample the
  helper derives, so the two compare directly.
- The reader checks the file's own list of places against its own, so a changed order fails instead of being read wrongly.

## Deviations from Plan

**1. [Order] Task 3 was committed before Task 2.** The probe runs of Task 2 waited for the test-machine; Task 3 depends on
nothing in them. Each task still has its own commit.

**2. [TDD] Task 3 is one commit, not a red and a green one.** The plan asks for a single commit and for a green suite at
every commit. The red state was seen locally first: against an empty helper 21 of 27 tests failed on their assertions.

**3. [Rule 1 - Bug in the probe] Two repeats of `m4`.** In `m4a` and `m4` escorts of the traders stood inside the blast
and used up the police ship's forgiveness, and a property called `watch` (very likely a built-in of every object in
Oolite's old script engine; renaming it cured the fault) let lock cases run to their time limit. `m4b` fixes both and is
the counted run. What the two earlier runs show all the same is marked as such in 35-PROBES.md.

**4. [Rule 1 - Bug in the probe] Two repeats of `m3`.** `m3a` ran at 6 frames per second without `-detailLevel 0` and let
old wormholes take later targets; in `m3b` one bystander at the sun was 562 m away, beyond the 436 m the plan allows.
Neither counts; `m3` does.

**5. [Coordinator] No `docker compose down`.** Every worktree shares the Compose project, so it would stop the main
checkout's app. It was never run here.

No golden, twin hash, flight pin or frozen run moved. Nothing that existed in the probe directory changed.

## Issues Encountered

None that is open.

## Next Phase Readiness

- **35-04:** `rollRate` and `pitchRate` come out with Oolite's sign; only vectors are converted. Each step carries its
  target sample, so a replay needs no order of its own. `drift` is derived in the reader.
- **35-05:** the row `stern5` has `victimPose: "after"` and already holds the moved victim; it needs no special case.
- **35-07, 35-09:** on a docked or jumped target Oolite runs the range event, the blast and the end in one frame, and
  `shipTargetLost` comes last, on a missile already destroyed. Beyond 32,000 m `shipTargetLost` comes at once and the plain
  end 0.7 to 1.1 s later, at the next think.
- **Phase 36:** a ship that leaves the 25,600 m on its own engine gives "Target lost." with an armed missile and silence with
  the ident system alone. An armed seeker locks what stands in the sights on the frame after a target docks.
- **Phase 38:** the hunter's forgiveness covers one clean victim. A second one in the same blast makes the player an offender.

## Known Stubs

None.

## Self-Check: PASSED

- FOUND: `.planning/phases/35-missile-flight-and-blast/35-PROBES.md`
- FOUND: `.planning/phases/35-missile-flight-and-blast/round/phase-start.sha256`
- FOUND: `tests/fixtures/oolite-reference/missile-flights.json`
- FOUND: `tests/fixtures/oolite-reference/missile-blast.json`
- FOUND: `tests/helpers/missile-fixtures.ts`
- FOUND: `tests/helpers/missile-fixtures.test.ts`
- FOUND: `9674d55b`
- FOUND: `c8319df9`
- FOUND: `a436d50b`
- FOUND: `6c3fded8`
- FOUND: `4b2384c2`
