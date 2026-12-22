---
phase: 29-planet-and-sun-contact
plan: 01
subsystem: simulation
tags: [combat, collision, stellar, death, game-over, fidelity]

requires:
  - phase: 20-player-death
    provides: the one killPlayer path, the death cause and the game-over overlay
  - phase: 27-seams
    provides: the damage kinds stellar and heat, and the tripwire that guards them
provides:
  - "stellarContacts, the contact pass that queues a stellar record for the player"
  - "the stellar branch of applyLedger, already able to destroy a ship, a pod or a plate"
  - "the culprit keys planet and sun, and the two game-over lines"
  - "the station's name on the game-over line with NPC traffic off"
affects: [29-02, 29-03, 30-cabin-heat]

actuals:
  tokens: 60674
  tasks: 2
  commits: 2
plan_head_before: edca0bd78d2463898b8d50d8cc618dc9f3deddee
plan_head_after: 1e8734c5dced1f0ac34670fd89e7ea7d89778a3e

tech-stack:
  added: []
  patterns:
    - "A pass only queues HitRecords; the ledger decides lethality and resolveShots keeps its one killPlayer call"

key-files:
  created:
    - src/sim/combat/stellar.ts
    - tests/sim/combat/stellar.test.ts
  modified:
    - src/sim/sim.ts
    - src/sim/combat/step.ts
    - src/sim/combat/ledger.ts
    - src/sim/combat/death.ts
    - src/sim/events.ts
    - src/app/probe.ts
    - src/ui/game-over.ts
    - src/app/session/event-router.ts
    - tests/sim/combat/ledger.test.ts
    - tests/ui/game-over.test.ts
    - tests/app/session/death-flow.test.ts
    - tests/guards/v25-seams-tripwire.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-11-28-game-over-station-name-traffic-off.md

key-decisions:
  - "Contact with the planet or the sun destroys a ship at once (Phase 29, D-07 to D-11): PROJECT.md row added, with the two buoys left out as the one divergence"

patterns-established:
  - "The cause line is a switch over DamageKind with no default, so a new kind without a text does not compile"

requirements-completed: [DEATH-03]

coverage:
  - id: D1
    description: "Touching the planet or the sun kills a player in flight on that tick, whatever the shields, with one death event and no hit, bounce or credit"
    requirement: DEATH-03
    verification:
      - kind: unit
        ref: "tests/sim/combat/stellar.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/ledger.test.ts#applyLedger stellar records"
        status: pass
    human_judgment: false
  - id: D2
    description: "The game-over screen reads Crashed into the planet or Flew into the sun"
    requirement: DEATH-03
    verification:
      - kind: integration
        ref: "tests/app/session/death-flow.test.ts#a contact with a body, from the sim step to the screen (DEATH-03)"
        status: pass
      - kind: unit
        ref: "tests/ui/game-over.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "With NPC traffic off a death against the main station names it, for all three kinds"
    requirement: DEATH-03
    verification:
      - kind: integration
        ref: "tests/app/session/death-flow.test.ts#the session's station is named without the compiled tables (Phase 29, D-04)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The tripwire guards only heat now, and names Phase 30"
    verification:
      - kind: unit
        ref: "tests/guards/v25-seams-tripwire.test.ts"
        status: pass
    human_judgment: false

duration: 46min
completed: 2026-12-16
status: complete
---

# Phase 29 Plan 01: Player contact with the planet or the sun Summary

**A player ship that overlaps the planet's or the sun's collision sphere is destroyed on that tick through the existing ledger and death path, and the game-over screen names the body, or the station with traffic off.**

## Performance

- **Duration:** 46 min (remote gates included)
- **Started:** 2026-12-16T11:04:33Z
- **Completed:** 2026-12-16T11:50:48Z
- **Tasks:** 2 of 2
- **Files:** 18 (2 created, 16 modified, one of them moved)

## Accomplishments

- `stellarContacts` (`src/sim/combat/stellar.ts`) applies Oolite's strict sphere test with the body's layout radius. `stepSim` calls it after the world step and before `resolveShots` (D-18), and not on the tick that holds `hyperspaceJumped` (D-17).
- One branch of `applyLedger`, before the amount check, empties the energy of the target. It drains no shield, posts no `shipHit`, makes no reaction and credits nobody. The player's record applies with no world, on an unstepped tick and with collisions off.
- The death cause carries `stellar` with `planet` or `sun`. The screen reads "Crashed into the planet" or "Flew into the sun".
- The cause line is now a switch over every damage kind. **Heat** reads "Destroyed" until Phase 30 gives it its own line; before this plan it would have read "Destroyed in a collision".
- With traffic off the station is named from the session's own spec, for the Coriolis, the Dodecahedron and the Icosahedron. The todo of 2026-11-28 is closed with the correction that the Coriolis was unnamed too.

## Task Commits

1. **Task 1 (tracer): contact with the planet or the sun destroys the player's ship** - `41c2375f` (feat)
2. **Task 2: name the station with traffic off, close the todo** - `1e8734c5` (fix)

The tests of each task were written and run before its code, but each task is one commit, as the plan asks.

- Task 1, tests only: 6 cases failed on assertions (2 ledger, 2 game-over, 2 death-flow). `stellar.test.ts` failed at import because the module did not exist, so its cases were not seen failing one by one; mutations 1 and 2 below show that two of them can fail.
- Task 2, tests only: the 3 station cases failed with "Destroyed in a collision"; the other 29 cases of the file passed.

## Verification

All runs are in Docker. The remote runs used the tree of `1e8734c5`, the last commit before this SUMMARY.

| Check | Result |
|-------|--------|
| Task 1 verify (tests, guards, fidelity contract, lint, typecheck), before the commit | exit 0, 878 passed, 1 skipped |
| Task 1 verify again after the commit (tracer gate) | exit 0, 878 passed, 1 skipped |
| Task 2 verify | exit 0, 846 passed, 1 skipped |
| `npm run test:oolite-src` at the pinned tree `7437f22a` | exit 0, 1620 passed |
| remote `verify` | exit 0 in 844 s: 17904 unit tests passed, 175 skipped; the second Vitest run 348 passed; 33 browser tests passed |
| remote `test` | exit 0 in 611 s: 17904 passed, 175 skipped |
| `git diff --name-only 0240c5c5 -- package.json package-lock.json tests/golden src/content/generated` | prints nothing |

**No hash, golden or twin pin moved.** `player-death-producer.test.ts` and `dead-mode-gates.test.ts` pass unedited.

### Guard mutations

Each ran once on a scratch copy mounted read-only over the file; the copies are deleted.

| Mutation | Result |
|----------|--------|
| 1. The pass also runs on the jump tick (`sim.ts`) | fails the jump case (D-17), planet and sun |
| 2. The pass runs after the collision stage (`step.ts`) | fails the push case (D-18), planet and sun |
| 3. A second `killPlayer(` call in `step.ts` | fails `player-death-producer.test.ts` |
| 4. A player mode comparison in `stellar.ts` | fails `dead-mode-gates.test.ts` |
| 5. A fifth damage kind in `events.ts` (extra check) | does not compile: TS2366 in `causeLine`, and the type check of the tripwire |

## Decisions Made

None beyond the plan. The PROJECT.md row "Contact with the planet or the sun destroys a ship at once (Phase 29, D-07 to D-11)" records D-07 to D-11, D-17 and D-18.

## Deviations from Plan

**1. [Rule 2 - Documentation] One more PROJECT.md row corrected**
- **Found during:** Task 1
- **Issue:** the row "The playerDestroyed payload carries the cause and never an entity id" said that `damage` is `laser` or `scrape` and the culprit a ship or a static. This plan makes that untrue.
- **Fix:** the row now names `stellar`, `planet` and `sun`.
- **Commit:** `41c2375f`

**2. [Rule 2 - Documentation] Line numbers of five FIDELITY rows follow their code**
- **Found during:** Task 1
- **Issue:** four rows of `src/ui/game-over.ts` (E-175 among them) and one of `src/sim/combat/death.ts` pointed at the right line before this change, and the new code moved it.
- **Fix:** the five cells point at the same code again.
- **Commit:** `41c2375f`

## Issues Encountered

Seen and left alone, because they predate this plan: several FIDELITY rows for `src/sim/combat/step.ts` and `src/sim/combat/ledger.ts` already pointed at unrelated lines (for example E-281, `ledger.ts:342`). The contract test does not check that a line still holds the code it names.

The collisions acceptance run that AGENTS.md asks for after a change under `src/sim/combat/**` was not run here: plan 29-03 runs all three acceptance runs once the NPC contact deaths of 29-02 are in.

## Known Stubs

None. The ledger branch already handles a ship, a pod and a plate, but the pass queues only the player's record until plan 29-02.

## User Setup Required

None.

## Next Phase Readiness

Plan 29-02 can extend `stellarContacts` to the entities of the store. The ledger's kind gate (`ship`, `cargo`) is its own and must grow with any later kind that can touch a body.

## Self-Check: PASSED

Both created files and the moved todo exist, and both commits are ancestors of HEAD.
