---
phase: 35-missile-flight-and-blast
plan: 10
subsystem: simulation
status: complete
tags: [missile, blast, offence, police, station, kill-credit, abandonment, fidelity]

requires:
  - phase: 35-missile-flight-and-blast (35-05)
    provides: missileBlastRecords, HitReaction.kind "blast" with the launcher as aggressor
  - phase: 35-missile-flight-and-blast (35-07)
    provides: stepWithEnds and the order of the tick
  - phase: 35-missile-flight-and-blast (35-19)
    provides: the cause of a death by a missile, "own" or "other"
provides:
  - "The reactions to a missile's blast in postCombatReactions, after the laser hits and near misses of the step, in ledger order"
  - "D-04 (the player's own blast on the player is no offence) and D-05 (an NPC does not answer its own blast)"
  - "tests/sim/combat/blast-consumers.test.ts: one full-world case per consumer of a blast"
  - "FIDELITY row E-464"
affects: [35-21, 36]

estimate:
  tokens: 90000
  tasks: 2
actuals:
  tokens: 78792
  tasks: 2
  commits: 3
plan_head_before: f2ff497ca8028390abf02ed09156dbce90b937f7
plan_head_after: c71cb6332f2899c71646112b6a2c99a2706994da

tech-stack:
  added: []
  patterns:
    - "A test that must see every AI event wraps the real registry in a recorder with vi.mock and importOriginal, so the real handlers still run"

key-files:
  created:
    - tests/sim/combat/blast-consumers.test.ts
  modified:
    - src/sim/combat/step.ts
    - tests/sim/combat/hit-reaction.test.ts
    - FIDELITY.md

key-decisions:
  - "D-05 holds for an escort too: in Oolite an escort's owner is its mother, so an escort in its own blast would turn on itself. Wegolite follows the owner decision, and row E-464 names the difference."

requirements-completed: [CBT-22]

coverage:
  - id: D1
    description: "The player's own blast on the player is no offence and keeps its damage; every other clean victim (a trader, a police ship, the main station) is an offence"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/combat/blast-consumers.test.ts, the offence of a blast"
        status: pass
    human_judgment: false
  - id: D2
    description: "An NPC in its own blast does not answer itself, is no offender and earns no credit; it may still abandon its ship"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/combat/blast-consumers.test.ts, an NPC's own blast on its launcher; an NPC that dies by its own blast; abandons by the roll of a laser hit"
        status: pass
    human_judgment: false
  - id: D3
    description: "Each consumer reads the right identity, missile or launcher"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/combat/blast-consumers.test.ts, each consumer of a blast"
        status: pass
    human_judgment: false
  - id: D4
    description: "With the launcher gone nobody is paid or credited, and only a clean pirate that fights a trader is marked"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/combat/blast-consumers.test.ts, a blast whose launcher is gone"
        status: pass
    human_judgment: false
  - id: D5
    description: "Reactions to laser hits and near misses are the same with and without blasts in the step"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/sim/combat/hit-reaction.test.ts, a blast as AI events"
        status: pass
    human_judgment: false

duration: about 2.5 h
completed: 2026-12-24
---

# Phase 35 Plan 10: Who hears of a blast Summary

**A missile's blast angers, marks and pays as a hit of its launcher, with two exceptions: the player's own blast on the player is no offence, and an NPC does not answer its own**

## Performance

- **Duration:** about 2.5 h, most of it waiting for the test machine
- **Completed:** 2026-12-24
- **Tasks:** 2
- **Files:** 4 (1 new)
- **`$START`:** `f2ff497ca8028390abf02ed09156dbce90b937f7`

## Accomplishments

- `postCombatReactions` merges the near misses with the laser hits alone, as before, and answers the blasts after them in ledger order. The hit counter of the abandonment runs on across both.
- `postHitReaction` has the three rules for a blast: D-04, D-05, and no `shipAttackedOther` to the launcher when the player is the victim.
- 42 full-world cases with the real handlers of the police and the station.
- FIDELITY row E-464.

## The seven consumers and their tests

All in `tests/sim/combat/blast-consumers.test.ts`, with the missile, the launcher and the victim at three places.

| Consumer | Test |
| --- | --- |
| Struck shield | `the struck shield is on the side of the missile` |
| `shipHit` | `the shipHit event names the missile as its source` |
| Cause of the player's death | `the cause of the player's death by a missile of $by is the $missile missile, by the launcher` (the player, an NPC, a launcher that is gone) |
| Kill and bounty | `the kill and the bounty go to the launcher` (the player, an NPC) |
| Offence and the station's mark | `the offence and the station's mark go to the launcher`; `%s is marked by the main station with 64, and with 96 for a second blast` |
| Anger of an NPC victim | `the anger (shipAttacked) and the shipAttackedOther of an NPC victim name the launcher` |
| `shipAttackedOther` of the player as victim | `the shipAttackedOther of the player as the victim is the missile's, and nobody hears it` |

## Task Commits

1. **Task 1: reactions to a blast** - `757dd4e1` (feat)
2. **Task 2: one test per consumer, row E-464** - `88f85d0c` (test)
3. **Task 2, two more cases: a police ship as victim, a launcher that kills itself** - `c71cb633` (test)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>`: 8 test files | 0 | 280 tests passed |
| Task 1: typecheck, first run | 2 | two unused imports and a missing field in the new test; corrected |
| Task 1: typecheck, second run | 0 | clean |
| Task 1: all guards with the fidelity contract (before that correction) | 0 | 827 passed, 1 skipped |
| Task 1: lint, two runs | 1 | first the two unused imports, then the formatting of the new test; see Issues |
| Task 2 `<automated>`: 4 test files; typecheck; lint | 0 | 82 passed, 1 skipped; clean; clean |
| Task 2: all guards | 0 | 804 tests passed |
| Two more cases: the test file with one guard; typecheck; all guards; lint | 0 | 55 tests passed; clean; clean; clean |
| Full Vitest suite, `run --rm test`, `snapshot=c71cb633` | 0 | 626 files and 20,718 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 348 tests passed; `exit=0 elapsed=736s` |
| Collisions run, `run --rm test npm run test:acceptance:collisions`, `snapshot=c71cb633` | 0 | 21 tests passed; `exit=0 elapsed=113s`; the normalised lines equal Phase 34 `round2/collisions.lines` (`diff -u` prints nothing) |

The skipped test is the verbatim mode of the fidelity contract, which needs `OOLITE_SRC`. The excerpt of E-464 was copied by script from the pinned Oolite tree.

Acceptance criteria, all met: `"blast"` 3 times in `step.ts`; one `### E-464` heading; `git diff $START -- tests/sim/combat/offence-broadcast.test.ts` prints nothing; the D-04 case has its control in the same scene.

Not run here: the 20-seed run, the traffic run and the ejection run. No browser test was run.

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit.

- Task 1: the cases were written first. Against the old `step.ts` 6 of the 45 cases failed: the order, D-04 (twice), the launcher that is told, D-05 (twice). The others hold the rules that the present path already kept.
- Task 1, five mutants, each caught: the order, D-04, the `shipAttackedOther`, D-05, the hit counter that starts anew.
- Task 2: the cases passed at once, because plans 35-05, 35-07 and 35-19 had built what they check. So seven mutants were run in `ledger.ts`, `blast.ts` and `kill-credit.ts`. Six were caught. The seventh, no salvo rule, was not, because the first blast had already killed the only victim; the salvo case now has a witness that outlives a blast, and the mutant is caught.

## Decisions Made

- D-05 is applied to every NPC, an escort included; see Deviations, 2.

## Deviations from Plan

1. **[Plan claim corrected] E-464 has one excerpt, not three.** `tests/contract/fidelity.test.ts` wants exactly one heading per excerpt id and one range per row, so three excerpts under E-464 would fail. The row carries `PlayerEntity.m:5641-5644`. The owner filter is already quoted as E-280 (`ShipEntity.m:11454-11473`), which the row names; the broadcast behind it is cited as `:11477-11478`.
2. **[Finding] Oolite's filter does not spare every NPC in its own blast.** It compares the victim's owner with the launcher. A ship owns itself (`ShipEntity.m:631`), but an escort's owner is its mother (`:1749`), so an escort in the blast of its own missile would turn on itself and be reported. This was read in the source, not measured. D-05 says that no NPC launcher reacts to itself, so Wegolite follows D-05, and the row names the difference.
3. The FIDELITY citations of `step.ts` that this plan moves were corrected in Task 1's commit, so that the map is right in both commits.
4. The equality of the abandonment is checked against a laser hit in a twin world with the same seed, ship and tick, over 16 seeds, and not by a computed roll.
5. Two cases beyond the plan's list: a police ship as the victim of the player's blast, and a launcher that dies by its own blast.

## Issues Encountered

- **Commit `757dd4e1` does not pass lint.** The new test file was not formatted: the command that committed did not wait for the result of lint. Its tests and typecheck pass. `88f85d0c` formats the file, and lint is clean from there on. The commit was not amended, because the phase forbids rewriting history.
- `tests/guards/dead-mode-gates.test.ts:126` cites `step.ts:1682-1683` in a comment. The line was already wrong at `$START` and is not touched here.

## Known Stubs

None.

## Next Phase Readiness

- **35-21:** a missile that a blast hurts keeps its target, behaviour, speed demand and nose for the next 60 steps, compared with a twin. That it still reaches its target is that plan's check.
- **Phase 36:** the player's first missile marks him for every clean ship in the blast but his own.

## Self-Check: PASSED

The new file exists, the three commits are ancestors of HEAD, and the checks above were run.
