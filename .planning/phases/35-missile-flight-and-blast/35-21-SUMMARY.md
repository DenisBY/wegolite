---
phase: 35-missile-flight-and-blast
plan: 21
subsystem: simulation
status: complete
tags: [missile, collision, laser, kill-credit, blast, tests]

requires:
  - phase: 35-missile-flight-and-blast (35-12)
    provides: missile-ends.test.ts, the ends that the missile's own tree decides
  - phase: 35-missile-flight-and-blast (35-13)
    provides: the open gates of a live missile and missile-gates.test.ts
  - phase: 35-missile-flight-and-blast (35-18, 35-19, 35-20)
    provides: the missile contact, the cause of a death by a missile, the event of a missile that is destroyed
provides:
  - "The outside table: 8 rows, a missile of the player and of an NPC ended by a laser, a hull before the first look, the planet and the sun, each without a blast and with its credited body"
  - "One full-world case per named gate, titled gate: laser, ident, collision, drift, ledger, kill, contacts"
affects: [35-16, 36, 38]

estimate:
  tokens: 60000
  tasks: 2
actuals:
  tokens: 8520
  tasks: 2
  commits: 2
plan_head_before: cc5cdee3866b0bf479897f11c5a199f10a2bc928
plan_head_after: b5139c027610191daf5f0394d5200b3457fcc830

tech-stack:
  added: []
  patterns:
    - "No blast is proven three ways in one row: step for step against a twin world without the missile, by the events, and against a third world in which the missile does detonate in that step"
    - "The body that gets the kill is read from the shipKilledOther that ships with a sleeping AI hear, through a recording registry"

key-files:
  created: []
  modified:
    - tests/sim/world/missile-gates.test.ts
    - .planning/todos/pending/2026-11-25-missiles-and-ecm.md

key-decisions:
  - "The hull row of the player's missile rams a parked NPC and that of an NPC's missile rams the player, so the table shows both ways a ram is credited"

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "A laser, a hull before the first look, the planet and the sun end a missile of either launcher without a blast; a ship 100 m away loses nothing, and would by a blast"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, the ends of a missile decided from outside, without a blast (D-02)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The kill is the shooter's, the rammed body's or nobody's, and never the main station's"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, the same table and should be nobody's kill when the missile rams the main station"
        status: pass
    human_judgment: false
  - id: D3
    description: "The launch evasion beside a turning launcher with an escort, and the homing after another missile's blast, end in the target"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, a missile that reaches its target with every gate open"
        status: pass
    human_judgment: false
  - id: D4
    description: "Each of the seven gates has a named full-world case"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, titles that begin with gate:"
        status: pass
    human_judgment: false
  - id: D5
    description: "Ordinary collisions have not moved"
    verification:
      - kind: other
        ref: "npm run test:acceptance:collisions, lines equal to Phase 34 round2/collisions.lines"
        status: pass
    human_judgment: false

duration: 77 min
completed: 2026-12-25
---

# Phase 35 Plan 21: The outside ends and the seven named gates Summary

**A missile that is shot down, rams a hull before its first look, or meets the planet or the sun ends without a blast, for the player's missiles and an NPC's alike, and the kill goes to the body Oolite credits.**

## Performance

- **Duration:** 77 min, much of it waiting for the test machine
- **Tasks:** 2 of 2
- **Files:** 2 modified, both outside `src/`

## Accomplishments

- The table over (launcher) x (end) has 8 rows and asserts its length. Each row runs three worlds: the missile's, a twin without it, and one in which the missile detonates in the same step. The ship 100 m from the end has the twin's energy in every step and loses more than 10 in the third world.
- Each row asserts who gets the kill. A shot missile is the shooter's; for the player it counts and pays 0. A ram is the rammed body's: an NPC hears `shipKilledOther`, the player's count goes up by one. The planet and the sun are nobody's. An extra case rams the main station from behind: no kill, no credit, no damage to the station.
- A missile launched 300 m from its target rams it in some of 20 worlds, detonates in the others, and never does both.
- A player without shields and with 1 energy dies by the ram alone: `{ damage: "scrape", missile: "other" }`.
- With every gate open, the launch evasion keeps its own point while the launcher turns and leads an escort, and a missile that another missile's blast has left with 2.73 of its 5 energy still turns, homes and detonates.
- Each of the seven gates of ROADMAP criterion 3 has a case whose title begins with `gate: ` and its name. `ident` and `collision` are cases of plan 35-13 with a new title; the other five are new.

The verdicts `dock` and `jump` of `35-PROBES.md` are both `confirmed`, so `src/sim/world/retire.ts`, its test and `tests/sim/world/missile-ends.test.ts` are unchanged. No source file changed.

## Task Commits

1. **Task 1: the ends decided from outside, for both launchers** - `c5463c81` (test)
2. **Task 2: the seven named gates, and the collisions run** - `b5139c02` (test)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>`: 7 test files | 0 | 233 tests passed |
| Task 1: typecheck; lint; all guards | 0 | clean; clean; 842 tests passed |
| Task 2 `<automated>`: 3 test files; lint; typecheck | 0 | 118 tests passed; clean; clean |
| Task 2: all guards | 0 | 842 tests passed |
| Full Vitest suite, `docker compose run --rm test` | 0 | 631 files and 20,981 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 348 passed; `exit=0 elapsed=736s snapshot=b5139c02` |
| Collisions run, `npm run test:acceptance:collisions` | 0 | 21 passed; `exit=0 elapsed=113s snapshot=b5139c02`; `diff -u` of the 21 normalised lines against Phase 34 `round2/collisions.lines` prints nothing |
| `git diff --stat $START -- tests/sim/world/missile-ends.test.ts src/sim/world/retire.ts tests/sim/world/retire.test.ts` | 0 | prints nothing |
| `git diff --stat $START -- src tests/golden tests/oracles` | 0 | prints nothing |

`$START` is `cc5cdee3866b0bf479897f11c5a199f10a2bc928`.

Acceptance criteria: 8 rows, asserted; `rg -c 'D-02'` gives 2; the seven gate names are found, 7 distinct; `MISSILE_FUSE_TICKS` stands on 1 line of the todo.

Not run: the 20-seed, traffic and ejection runs, because nothing under `src/` changed, and any browser test.

## TDD Gate Compliance

The plan is `type: execute` and adds tests for behaviour that earlier plans built, so the cases passed as soon as their scenes were right. There is no red commit. That the cases can fail was shown by mutants of the source, each taken back before the commit:

| Mutant | Caught by |
| --- | --- |
| A destroyed missile takes 1 energy from every ship within 436 m | all 8 rows and `gate: collision` |
| Every end reads as a detonation | all 8 rows, the station, the contact dud, D-09 and others |
| A ram credits nobody; a laser hit credits nobody | the player's hull row; the player's laser row |
| The evasion point lies below the missile; a missile counts as an escort of its launcher | the evasion case |
| A missile that is hurt forgets its target | the homing case |
| The death by an NPC's missile reads as the player's own | the D-09 case |
| A missile takes no laser; no scrape; no blast | `gate: laser`; `gate: collision`; `gate: ledger`, and the rows that use them |
| Contacts of ships only; no drift brake for a missile; a missile is no ident target | `gate: contacts`; `gate: drift`; `gate: ident` |
| The end at the pose after the move; the wreckage 20 m ahead of the end | `gate: kill` |

The two credit mutants are not seen by the laser and hull rows of an NPC's missile: there the kill is the player's, whom `creditedKiller` answers for before the mutated line. Those rows assert the player's count and reward.

## Decisions Made

- See `key-decisions`.

## Deviations from Plan

1. **The scenes of a ram stand in the lane of the missile, not dead ahead of the launcher.** A missile leaves about 27 m under the player's Cobra and 21 m under a Viper. A parked Python or the player straight ahead was never touched before the first look in 50 worlds, so the target stands that much lower. The distance of 300 m to the hull is the plan's.
2. **The contact dud reads the ram from the hit on the missile.** A blast record also names the missile as its source, so "a hit between the two" is true for both ends. Only a ram hits the missile itself.
3. **[Rule 1 - Bug, in the test of this plan] The search for a ram could run for ever.** It waited for the tick of the world, which stands still once the player is dead. With a mutant in which the missile survives the ram that kills the player, the run hung instead of failing. The search counts its own steps now. Commit `b5139c02`; the version in `c5463c81` passes but has this flaw.

## Issues Encountered

- `gate: kill` first failed because its target had 200 energy and died of the same blast, so its wreckage lay among the missile's. The target has 1,000 now.

## Known Stubs

None.

## Next Phase Readiness

- **35-16:** ROADMAP criteria 1 and 3 have their tests: `missile-ends.test.ts` for the ends the missile decides, `missile-gates.test.ts` for the others and the seven gates.
- **Later tests in which the player may die:** do not bound a loop by `player.tick`; it stops at the death.
- The missile todo stays open until Phase 38.

## Self-Check: PASSED

Both modified files exist, the two commits are ancestors of HEAD, and the checks above were run.
