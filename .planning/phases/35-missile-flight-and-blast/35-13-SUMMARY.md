---
phase: 35-missile-flight-and-blast
plan: 13
subsystem: simulation
status: complete
tags: [missile, fuse, collision, ident, heat, docking, jump-blocker, proximity]

requires:
  - phase: 35-missile-flight-and-blast (35-02)
    provides: isCraftKind, the missile scene helper, the launch with spawnTick
  - phase: 35-missile-flight-and-blast (35-05)
    provides: missilesSpentBy, the ledger that hurts and ends a missile
  - phase: 35-missile-flight-and-blast (35-07)
    provides: hasOpenEnd, stepWithEnds, the order of the tick
  - phase: 35-missile-flight-and-blast (35-20)
    provides: the kill of a missile, its event and its push
provides:
  - "MISSILE_FUSE_TICKS (30) and canCollide(entity, tick), asked with the running step's tick by all six callers"
  - "A live missile as a body in the collision stage, the docking corridor, the ident system, the heat step, the docking capture and the jump blocker"
  - "resolveCollisions(..., spentMissiles): the missiles the step has already destroyed are no colliders"
  - "tests/sim/world/missile-gates.test.ts: 43 cases, one full-world case per gate"
affects: [35-14, 35-15, 35-16, 35-21, 36]

estimate:
  tokens: 115000
  tasks: 2
actuals:
  tokens: 16764
  tasks: 2
  commits: 3
plan_head_before: 1b630c73a0f669d3ac9b0ccf3e0339470bf95a70
plan_head_after: 9e5e954ace1036fccc6c1e5ecd37afba886855a9

tech-stack:
  added: []
  patterns:
    - "A set that only a missile needs is handed on as a function and asked at the first missile met, so a world without one makes no extra walk"
    - "A gate is proven at its edge: one it.each over 29 and 30 ticks per caller of canCollide"

key-files:
  created:
    - tests/sim/world/missile-gates.test.ts
  modified:
    - src/sim/world/entity.ts
    - src/sim/world/departure.ts
    - src/sim/world/retire.ts
    - src/sim/npc/proximity.ts
    - src/sim/combat/step.ts
    - src/sim/combat/collide.ts
    - src/sim/combat/ident.ts
    - src/sim/combat/stellar.ts
    - src/sim/combat/heat.ts
    - tests/sim/combat/blast-consumers.test.ts

key-decisions:
  - "The proximity pass counts a missile as a ship without a pilot (isCrewed), as Oolite does; until now every missile could hold a proximity alert"
  - "missilesSpentBy goes to resolveCollisions as a function, not as a finished set, so that a world without a missile makes no walk to find that out"

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "For its first 29 ticks a missile cannot hit, be hit, be locked, be taken in or raise a proximity alert; from the 30th it can"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, the six cases over EDGE and canCollide of a missile"
        status: pass
    human_judgment: false
  - id: D2
    description: "A live missile rams by the masses, without a blast, and not in the step in which it detonates or is destroyed"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, the hull of a missile"
        status: pass
    human_judgment: false
  - id: D3
    description: "The ident system, the heat, the station's slot and the jump treat a missile as Oolite does"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, the ident system, the heat, the station's slot, a ship that jumps"
        status: pass
    human_judgment: false
  - id: D4
    description: "A missile does not recharge, scoop, join a group, count in the repopulation's census or take an offence mark"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-gates.test.ts, what a missile is not"
        status: pass
    human_judgment: false
  - id: D5
    description: "Ordinary play does not move: no golden, twin hash, flight pin or frozen run changed"
    verification:
      - kind: other
        ref: "full Vitest suite; git diff $START -- tests/golden tests/oracles prints nothing; the 20-seed and collisions runs"
        status: pass
    human_judgment: false

duration: 64 min
completed: 2026-12-25
---

# Phase 35 Plan 13: The missile's fuse and its last eight gates Summary

**A missile is harmless and untouchable for exactly 30 ticks after its launch, and from then on hulls, the ident system, the sun, the station's slot and a jumping ship treat it as Oolite treats any ship.**

## Performance

- **Duration:** 64 min
- **Tasks:** 2 of 2
- **Files:** 1 created, 10 modified

## Accomplishments

- `canCollide(entity, tick)` holds the fuse of `ShipEntity.m:1870-1873`. All six callers pass `player.tick` of the running step, which is the tick `releaseMissiles` writes into `spawnTick`. A case at 29 and at 30 ticks proves it for each of them.
- Eight gates are open: both gates of `gatherColliders`, the corridor box, `isTargetableEntity`, `stepShipHeat` without the skim, `captureDockingShips` with `retireShip`, and `witchspaceBlocker`.
- A missile that the heat, laser, blast or end entries of the step have already destroyed is no collider. A missile that has asked for its end is not taken in by the station.
- The text of the tick order in `src/sim/world/missile-ends.ts` was already right (steps 4 and 9) and is unchanged.

## The sites of section 1.1 of the tables

| Site | Opened by | Test |
| --- | --- | --- |
| `step.ts` `resolveShotHits`, the laser's candidates | 35-20 | `missile-killed.test.ts`, a laser shoots a missile down; the edge of the fuse: `missile-gates.test.ts`, should stop the player's laser |
| `collide.ts` `gatherColliders`, the kind | 35-13 | should touch a parked hull; should ram a parked ship before its trigger |
| `collide.ts` `gatherColliders`, the mass | 35-13 | should ram a parked ship before its trigger, by the masses and without a blast |
| `collide.ts` the corridor box | 35-13 | should take the scrape of the slot's band, not a ram of the station |
| `ident.ts` `isTargetableEntity` | 35-13 | should be locked by the ident system; should keep the lock until the missile ends |
| `ledger.ts` stellar contact | 35-05 | `missile-killed.test.ts`, a missile meets a body |
| `ledger.ts` the target gate | 35-05 | `missile-ledger.test.ts`, applyLedger with a missile as the victim |
| `ledger.ts` hit heat | 35-05 | `missile-ledger.test.ts`, should warm it by the factor of its mass when it survives |
| `heat.ts` `stepShipHeat` | 35-13 | should warm it near the sun and skim no fuel; should end it overheated |
| `ledger.ts` heat record | 35-05 | `missile-ledger.test.ts`; in a full world should end it overheated |
| `drift.ts` `stepShipDrift` | 35-02 | `missile-launch.test.ts`, is past 700 m/s without any drift after 60 ticks |
| `debris.ts` `blastFrom` | 35-20 | `missile-killed.test.ts`, is pushed by the explosion of a ship beside it, by its own mass |
| `contacts.ts` `npcContacts` | 35-18 | `contacts.test.ts`, npcContacts missiles |
| `departure.ts` `captureDockingShips`, `retire.ts` `retireShip` | 35-13 | should be taken in by the station; should be taken in without an explosion and without a count |
| `departure.ts` `witchspaceBlocker` | 35-13 | should meet the jump with a missile (7.0 and 7.5 m; 10.0 and 10.2 m) |

Test names without a file are in `tests/sim/world/missile-gates.test.ts`.

## New comparisons on the kind of a body

The three searches of section 1 of `34-PHASE35-TABLES.md` now give 103, 37 and 15 lines (99, 21 and 15 when the tables were written). A line that is gone was a ship test that became `isCraftKind`. Lines the tables do not list:

| Site | Added by | Verdict | Reason |
| --- | --- | --- | --- |
| `collide.ts:535`, `gatherColliders` | 35-13 | own branch | Only a missile can be spent before the collisions of its step |
| `departure.ts:721`, `captureDockingShips` | 35-13 | own branch | Only a missile can have asked for its end |
| `entity.ts:447`, `canCollide` | 35-13 | own branch | The fuse (`ShipEntity.m:1870`) |
| `heat.ts:602`, the skim of `stepShipHeat` | 35-13 | no | A missile has no scoops |
| `proximity.ts:99`, `isCrewed` | 35-13 | own branch | A missile has no pilot (`ShipEntity.m:6116`); see Deviations, 1 |
| `entity.ts:461-470`, `isCraftKind` | 35-02 | yes | The shared answer itself |
| `ledger.ts:700-708`, `takesHit` | 35-05 | yes | A missile takes every kind of hit |
| `ledger.ts:715`, `liveMissile` | 35-05 | own branch | The missile of a `missileEnd` entry or of a blast |
| `ledger.ts:679`, `creditedKiller` | 35-05 | no | The row of the tables, rewritten: only a ship earns credit, the launcher and not the missile |
| `blast.ts:213-218`, `isBlastVictim` | 35-05 | yes | A blast reaches every ship in range but its own missile (`ShipEntity.m:7606-7643`) |
| `death.ts:80`, `playerDeathCause` | 35-19 | own branch | A ram by a missile names the missile's side |
| `kill-credit.ts:46`, `killVictimOf` | 35-05 | not reached | The line turns a wreck away; a missile passes it as a ship does |
| `kill.ts:208`, `killShip` | 35-20 | own branch | The end without a ship's explosion event |
| `missile-ends.ts:128`, `:140` | 35-07 | own branch | Only a missile asks for an end |
| `step.ts:264` (`src/sim/world/`) | 35-07 | own branch | The pose from before the move is kept for a missile only |
| `contacts.ts:92`, `npcContacts` | 35-18 | no | The line gives a field that only a ship's contact has |
| `escort.ts:83`, `refreshEscorts` | 35-02 | no | A missile's owner is its launcher, as an escort's is its mother |
| `missile-launch-ordinal.ts:50` | 35-08 | no | A test seam counts ships as launchers and targets |
| `hud-model.ts:160`, `draw.ts:501` | 35-18 | not a body kind | The kind of a contact and of a blip |
| `missile-launch-seam.ts:186` (`src/app/session/`) | 35-22 | not a body kind | It counts contacts for a test |

No site with the verdict "no" was changed.

## Task Commits

1. **Task 1: the fuse in every collision question** - `e49f1eab` (feat)
2. **Task 2: the remaining eight gates** - `4c3a2597` (feat)
3. **After the full suite: a staging of plan 35-10** - `9e5e954a` (test)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>`: 9 test files | 0 | 351 tests passed |
| Task 1: typecheck, first run | 2 | the new test wrote a read-only field; corrected before the commit |
| Task 1: `missile-gates`, `tests/sim/npc`, `tests/sim/combat`, `tests/sim/world` | 0 | 226 files, 8,542 tests passed, 2 skipped |
| Task 1: typecheck; lint; all guards | 0 | clean; clean; 840 tests passed |
| Task 2 `<automated>`: 11 test files; typecheck; lint | 0 | 456 tests passed; clean; clean |
| Task 2: all guards | 0 | 840 tests passed |
| Full Vitest suite, first run, `snapshot=4c3a2597` | 1 | 1 failed, 20,892 passed, 184 skipped; see Deviations, 5 |
| After the correction: `blast-consumers`, `missile-gates`; typecheck; lint; all guards | 0 | 85 passed; clean; clean; 840 passed |
| Full Vitest suite, second run, `snapshot=9e5e954a` | 0 | 629 files and 20,893 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 348 passed; `exit=0 elapsed=756s snapshot=9e5e954a` |
| 20-seed run, `npm run test:acceptance` | 0 | 21 passed; `exit=0 elapsed=109s snapshot=9e5e954a`; the normalised lines equal Phase 34 `round2/acceptance.lines` |
| Collisions run, `npm run test:acceptance:collisions` | 0 | 21 passed; `exit=0 elapsed=112s snapshot=9e5e954a`; the normalised lines equal Phase 34 `round2/collisions.lines` |
| `git diff $START -- tests/golden tests/oracles` | 0 | prints nothing |

`$START` is `1b630c73a0f669d3ac9b0ccf3e0339470bf95a70`.

Acceptance criteria, all met: no call of `canCollide` with one argument in `src/sim`; `MISSILE_FUSE_TICKS` twice in `entity.ts`; `isCraftKind(` 8 times in the five files; `missilesSpentBy(` once in `step.ts`; `hasOpenEnd(` once in `departure.ts`.

Not run here: the traffic run (about 35 minutes) and the ejection run (about 10 minutes), which AGENTS.md asks for after a change under `src/sim/world/**`. They are left to the phase gate. No browser test was run.

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit. The red was shown by the old sources and by mutants, after the code was written.

- Task 1: with the clause of the fuse switched off 4 of 12 cases failed, with `<=` in place of `<` 4 failed, and a later tick in the proximity pass, the laser and the stellar contact failed one each. Without the change to `isCrewed` one failed.
- Task 2: against the sources of Task 1, 15 of the 43 cases failed. The others hold what the closed gates already gave, so 24 mutants were run: each opened gate closed again, the spent set empty and full, the open end ignored, the tick of the hull, ident and capture gates too late and too early, a missile let into each of the five "no" sites, and the blast's side read after the ram. Every one is caught now.
- Two mutants were not caught at first. The skim case stood too high above the sun to skim at all; it now stands at 0.05 of the sun's radius. The launch through the launcher's own hull started inside the hull, where nothing touches; it now starts behind the hull and crosses it.

## Decisions Made

- See `key-decisions`.

## Deviations from Plan

1. **[Rule 1 - Bug] A missile could hold a proximity alert.** The tables say that `isCrewed` keeps a missile out one line after the station test, and Oolite agrees ("Ships without pilot (cargo, rocks, missiles, buoys etc) will not get alarmed", `ShipEntity.m:6116`). The code asked only `!ship.hulk`, and a missile is no hulk, so every missile near a heavy body got an alert. It never evaded, because `avoidCollision` returns for it, but `behaviourEvasiveAction` returns early on an alert, and the alert is hashed. `isCrewed` now answers no for a missile. File `src/sim/npc/proximity.ts`, commit `e49f1eab`, with a test.
2. **The spent missiles go to `resolveCollisions` as a function.** The plan asks for the set, computed only when the store holds a missile. To find out whether it does is itself a walk, so the collision stage asks the function at the first missile it meets.
3. **The twin of the "destroyed first" cases has its collisions switched off; it is not a twin without the missile.** The end of a missile pushes what is near it (35-20), here by 1.07 m/s, so a twin without the missile has another velocity for a reason that has nothing to do with a ram. The twin without collisions has the same push. The ship's position is also compared with the place it was parked at, which is what a twin without the missile would give.
4. The census case calls `repopulate` through the shared helper of the repopulation tests, with missiles that carry the role of a light pack's leader. In play a missile's role is `missile`, so a full step could not show the difference.
5. **[Rule 1 - Bug] A test of plan 35-10 staged its missile into the witchpoint buoy.** The case "a capsule, a pod, a buoy, another missile and a wreck each get their hit" in `tests/sim/combat/blast-consumers.test.ts` launched the detonating missile first. `placeMissile` steps the world 31 times for the second launch, so the first missile flew 194 m on, and the buoy stands 150 m ahead. While a missile had no hull it passed through; now it rams the buoy and is destroyed, and nothing detonated. The case launches the detonating missile last now; what it asserts is unchanged. The file is not in the plan's list. The targeted runs missed it: the last run over all of `tests/sim/combat` was before Task 2.

## Issues Encountered

- **Commit `4c3a2597` does not pass the full suite**, by the one case of Deviation 5; its own checks and the guards pass. `9e5e954a` corrects it. The commit was not amended, because the phase forbids rewriting history.
- **The ident message names a missile `missile`.** `identName` in `src/app/session/event-router.ts` looks a name up in the ship catalogue and in the static names. The missile records carry "Missile" and "ECM Hardened Missile", but neither table has them, so the raw key is printed (`ecm-proof-missile` for the hardened one). The gate is open since this plan, so a player can see it. The file is outside this plan's list and no later plan of the phase names it.

## FIDELITY.md citations that this plan moves, for plan 35-16

`FIDELITY.md` is not in this plan's list. Old line to new line:

| File | FIDELITY.md line: citation |
| --- | --- |
| `src/sim/world/departure.ts` | 330: 1114 to 1119; 331 (twice), 332, 333: 490 to 491; 334: 1316 to 1322; 335: 1612 to 1618 |
| `src/sim/npc/proximity.ts` | 99: 137 to 138; 100: 283 to 284; 440: 387 to 389 |
| `src/sim/combat/step.ts` | 124: 1676 to 1687; 208: 1704 to 1715 |
| `src/sim/combat/collide.ts` | 170: 1009 to 1035; 173: 632 to 649; 174 and 284: 823 to 849; 177, 283 and 7464: 901 to 927; 178: 948 to 974; 179: 462 to 473; 181: 825 to 851; 182: 985 to 1011; 183: 500 to 511; 184: 469 to 480; 185: 1070 to 1096; 285: 837 to 863; 287: 754 to 780 |
| `src/sim/combat/ident.ts` | 81: 171 to 173; 82: 297 to 300; 83: 310 to 313; 431: 394 to 397 |
| `src/sim/combat/heat.ts` | 66: 140 to 141; 263: 380 to 381; 408: 108 to 109; 411: 335 to 336; 418: 413 to 414; 420: 594 to 597 (the line itself changed to `isCraftKind`); 424: 83 to 84 |

The map comes from a line comparison of the two versions of each file. That the old citations were right was not checked.

## Known Stubs

None.

## Next Phase Readiness

- **35-12, 35-14, 35-21 and every later test with two missiles:** `placeMissile` steps the whole world 31 times, and a missile already placed flies on through these steps (194 m at 750 m/s) and now rams what stands in its way. Place the one that must stay last, or set the pose again only when its path is free. Plan 35-12 wrote its tests beside this plan with the gates still closed. Its 14 changed files were laid over this plan's tree for one run (no file is common to both) and taken away again: `tests/sim/world/missile*`, `ecm*`, `tests/sim/combat` and `missile-tree.test.ts` give 1,872 passed, exit 0. The full suite on the merged tree is still to run.
- **35-21:** the gates ident and collision have full-world cases in `missile-gates.test.ts`, which that plan extends.
- **35-15:** the ident message above is visible in a browser journey that locks a missile.
- **Phase 36:** the player's lock on a missile works by the line of sight and is reported lost at its end.


## Self-Check: PASSED

The new file exists, the three commits are ancestors of HEAD, and the checks above were run.
