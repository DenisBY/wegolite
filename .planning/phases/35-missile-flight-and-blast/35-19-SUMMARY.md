---
phase: 35-missile-flight-and-blast
plan: 19
subsystem: simulation
status: complete
tags: [missile, death-cause, game-over, probe, fidelity]

requires:
  - phase: 35-missile-flight-and-blast (35-05)
    provides: BlastHitRecord with responsible, the type of PlayerDeathCause.missile, the damage kind blast
provides:
  - "playerDeathCause sets missile own or other for a blast and for a scrape by a live missile, with no culprit"
  - "DEATH_BY_MISSILE and DEATH_BY_OWN_MISSILE (src/ui/game-over.ts)"
  - "WegoliteDeathProbe.cause.missile"
  - "FIDELITY row E-175 with the two missile lines"
affects: [35-10, 35-21]

estimate:
  tokens: 55000
  tasks: 2
actuals:
  tokens: 18792
  tasks: 2
  commits: 2
plan_head_before: a5f4dbfc8c0050f08a2bcb9157c0ee1fe2c9a69c
plan_head_after: 88a928f8d4350cc6d1415795a5feb4282ac49c88

tech-stack:
  added: []
  patterns:
    - "A death by a missile carries a two-value side instead of a culprit key"

key-files:
  created: []
  modified:
    - src/sim/combat/death.ts
    - src/ui/game-over.ts
    - src/app/probe.ts
    - src/app/session/probe-publisher.ts
    - tests/sim/combat/death.test.ts
    - tests/ui/game-over.test.ts
    - tests/app/session/probe-publisher.test.ts
    - FIDELITY.md

key-decisions:
  - "A scrape by a live missile whose owner is not the player, nobody included, reads as another's missile."

requirements-completed: [CBT-22]

coverage:
  - id: D1
    description: "The cause of a death by a missile says own or other, for a blast and for a scrape, and names no culprit"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/sim/combat/death.test.ts, a death by a missile names its side (D-09)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The game-over screen reads the two lines of D-09"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/ui/game-over.test.ts, says whose missile killed the player"
        status: pass
    human_judgment: false
  - id: D3
    description: "The probe copies the side and adds no further key"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/app/session/probe-publisher.test.ts, the death key"
        status: pass
    human_judgment: false

duration: 46min
completed: 2026-12-24
---

# Phase 35 Plan 19: The two lines of a death by a missile Summary

**A player killed by a missile now reads `Destroyed by a missile` or `Destroyed by your own missile`, and the probe carries the same two-value field**

## Performance

- **Duration:** about 46 min, most of it the test machine
- **Started:** 2026-12-24T19:22:09Z
- **Completed:** 2026-12-24T20:08:00Z
- **Tasks:** 2
- **Files modified:** 8
- **`$START`:** `a5f4dbfc8c0050f08a2bcb9157c0ee1fe2c9a69c`
- **`actuals.tokens`** is chars/4 of the whole `git diff $START`. Without `FIDELITY.md`, whose table rows are very wide, it is 3,668.

## Accomplishments

- `playerDeathCause` decides a blast from `responsible` alone, with no lookup of the missile, and a scrape by a live missile from that missile's `ownerId`. Both leave `culprit` out, so no type name, launcher or id reaches the screen or the probe.
- `causeLine` answers a cause with `missile` before its switch; a `blast` cause without the field still reads `Destroyed`.
- `probe.death.cause` copies `missile` by name beside `culprit`.

## Task Commits

1. **Task 1: from the lethal record to the line on the screen** - `8acf945a` (feat)
2. **Task 2: the probe's copy and the row of the game-over view** - `88a928f8` (feat)

## Verification

All checks ran on test-machine. The targeted ones used the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 command: 7 Vitest files | 0 | 7 files, 184 tests passed |
| Task 1: typecheck, lint | 0 | typecheck clean; "All matched files use Prettier code style!" |
| Task 1: `tests/guards` before the commit | 0 | 50 files, 753 tests passed |
| Task 2 command: 4 Vitest files | 0 | 4 files, 162 tests passed, 1 skipped |
| Task 2: lint, typecheck | 0 | "All matched files use Prettier code style!"; typecheck clean |
| Task 2: `tests/guards` before the commit | 0 | 50 files, 753 tests passed |
| `verify`, `snapshot 88a928f8` | 0 | 620 files and 20,531 tests passed, 1 file and 184 tests skipped; the separate run 1 file, 348 tests passed; browser smoke 34 passed; `exit=0 elapsed=988s snapshot=88a928f8` |
| `git diff $START -- tests/golden tests/oracles tests/fixtures` | 0 | prints nothing |

The one test skipped in the Task 2 command is the verbatim mode of the fidelity contract, which needs `OOLITE_SRC`. The Oolite side of E-175 did not change.

Acceptance criteria:

- `rg -c '"Destroyed by (a|your own) missile"' src/ui/game-over.ts` prints 2.
- The death test covers own and other blast, own and other scrape, a launcher that is gone, and a missile already lethal in the same `applyLedger` call.
- `rg -c 'Destroyed by your own missile' FIDELITY.md` prints 1.
- `git diff $START -- FIDELITY.md` changes the row E-175 alone.

## TDD Gate Compliance

The plan is `type: execute` with two `tdd="true"` tasks and wants every commit green, so test and code share a commit and there is no separate red commit. In both tasks the tests ran before the source was touched.

- **Task 1 RED:** 8 failed, 71 passed: the 7 cause cases that expect `missile` and the screen case. `RED_EVIDENCE_OK` for the target "says whose missile killed the player" (expected `Destroyed by a missile`, got `Destroyed`). The first record, taken over both files, was refused as `invalid_record` ("Malformed TAP"): Vitest's TAP reporter prints object diffs on unindented lines. It was recorded again over the screen test file alone.
- **Task 2 RED:** 2 failed, 81 passed. `RED_EVIDENCE_OK` (JUnit) for "publishes the own side of a missile's death" (expected the cause with `missile: own`, got it without the field).

## Decisions Made

- An owner of `NO_ENTITY` on a scraping missile reads as `"other"`.

## Deviations from Plan

None in the code: the plan was carried out as written.

**Left open on purpose: two line numbers in other FIDELITY rows.** The acceptance criterion allows a change to E-175 alone, so these two were not touched, although this plan moved the code they cite:

- "Game over reloads the page instead of loading the last save": `src/ui/game-over.ts:218` should now be `:224`.
- "No equipment is removed at death (D-01)": `src/sim/combat/death.ts:91` should now be `:117`.

The fidelity contract only checks that the line exists, so it stays green. Two further rows that cite `game-over.ts` (`:182`, `:233`) pointed at blank lines before this plan and were left alone. E-175 itself pointed at a comment line; it now cites the declaration of `buildGameOverLines`.

## Issues Encountered

- A stray `cat > /dev/null` in one of my own commands blocked it for about 18 minutes before the tests started. I killed that one process, which was mine, and the run went on.
- `vitest --reporter=junit` without `--outputFile` wrote a root-owned `.vitest/junit` into the quick wrapper's remote copy of this worktree, and the next sync failed with `Permission denied`. I removed that directory through a container. With `--outputFile=/dev/stdout` it does not happen.
- Prettier rewrote one test file through the local `lint` container, as the brief allows for a command that rewrites files.

## Known Stubs

None.

## Next Phase Readiness

- **35-21 (death by contact):** the scrape's cause needs the missile to be live in the store when `applyLedger` runs. If the collision stage marked it dead before the ledger, the death would read `Destroyed in a collision`.
- The comment on `PlayerDeathCause.missile` in `src/sim/events.ts` still holds and was not touched, as plan 35-20 owns that file.

## Self-Check: PASSED

The changed source files exist, both task commits are ancestors of HEAD, and the checks above were run.
