---
phase: 35
fixed_at: 2026-12-25
review_path: .planning/phases/35-missile-flight-and-blast/35-REVIEW.md
iteration: 1
base: 63bbbcc4
last_code_commit: 15c2e456
findings_in_scope: 7
fixed: 6
skipped: 1
status: partial
---

# Phase 35: Code Review Fix Report

**Fixed at:** 2026-12-25
**Source:** `35-REVIEW.md` (WR-01 to WR-03, IN-01 to IN-04). The table "Not fixed" stays unfixed.
**Base:** 63bbbcc4. Oolite reference: the pinned checkout at 7437f22.

Each finding was checked in the source first. "Failed before" means that the new case ran against the old code and failed there.

## Summary

| ID | Verdict | Commit | Proof |
|---|---|---|---|
| WR-01 | fixed | a6a8672b | `blast-consumers.test.ts` "a launching player in the reach of a blast" (4 cases) and `missile-blast.oracle.test.ts` "should hit the player when launching: true": all 5 failed before |
| WR-02 | fixed | 551470ae | `missile-launch-ordinal.test.ts` "should count neither a hulk, a capsule, ...": failed before (launcher 102 instead of 108) |
| WR-03 | recorded, no change in behaviour | dd3ee213 | FIDELITY row E-466 with its excerpt; one new case in `blast-consumers.test.ts`, which passes on the old code and fails on a copy in which `hasAi` accepts a missile |
| IN-01 | fixed | 15c2e456 | none that failed before (no change in behaviour); `tests/sim` passes unchanged |
| IN-02 | fixed | 7e2d5deb | `event-router-ident.test.ts` and `event-router-comms.test.ts`, 2 cases each, one per missile: all 4 failed before |
| IN-03 | no change: both comments are already right | none | see below |
| IN-04 | fixed for the lines these fixes move | 7e2d5deb, 15c2e456 | each new line was read at its symbol |

## Fixed Issues

### WR-01: A launching player is not hurt by a missile's blast

**Checked:** `dealEnergyDamage` hurts every entity in range (`ShipEntity.m:7599-7647`), and the player's `takeEnergyDamage` refuses only a dead player and one in the escape sequence (`PlayerEntity.m:5607-5612`).
**Fix:** `blastCandidates` in `src/sim/combat/blast.ts` takes the player in `launching` as well as in `inFlight`. The push is unchanged (E-147).
**Test:** whole steps of the simulation, with the blast's reach over the player's pose of that tick. Shields and energy fall. The bank stops at 0 and the player does not die, as for a laser on a launching player (E-171). An NPC's missile gives its launcher an offence and the station's mark; the player's own missile gives none (D-04).

### WR-02: The test launch counts hulks and capsules among the ships

**Fix:** `src/sim/world/missile-launch-ordinal.ts` skips a hulk and an escape capsule. The import of `isEscapeCapsule` makes no cycle.
**Browser specs:** `missile.spec.ts`, `missile-stage.spec.ts` and `anarchy.spec.ts` count the ships of a fresh system, which has neither, but the test ring they spawn has one capsule (place 14). The ordinals after it therefore named the next ship: the specs stayed green with other launchers and targets than they describe. The narrow re-review found this; `tests/e2e/helpers/ring.ts` now turns a place on the ring into its ordinal.

### WR-03: A missile hit during its launch evasion answers nothing, and no row says so

**Recorded:** E-466 says what was read in Oolite, that it was not measured, and why Wegolite keeps its behaviour. The header of `behaviours-missile.ts` points at it. In practice only the edge of the blast of another launcher's missile leaves a missile alive: it has 5 energy, and the weakest laser takes 6.

### IN-01: A tick without a missile makes a few empty arrays

**Fix:** `takeMissileEnds` returns at once on an empty queue. `resolveShots` appends to the list that `resolveShotHits` has just built, as it did before this phase, and does not walk an empty list of ends. The header of `missile-ends.ts` describes this. The order of the records is the same.

### IN-02: An ident lock on a missile shows the raw key

**Fix:** `trafficContent` keeps the compiled names (`TrafficContent.missileNames`), and `identName` reads them after the ship catalogue. It takes the traffic content instead of the catalogue, so its four callers (the ident lock, the comms sender, the ships named in a comms text, the ship that blocks a jump) all have the names. No name is typed in `src/`.

### IN-04: Citations of source lines in `FIDELITY.md` and one guard comment have moved

Several of the citations in question were already off at the base, so a plain shift would have kept them wrong. Each one was set to its symbol:

| File | FIDELITY.md row: citation at the base to now |
|---|---|
| `src/app/session/event-router.ts` | 142: 1070 to 1074; 215: 1822 to 1842; 216: 1831 to 1851; 217: 1340 to 1349; 325: 1141 to 1145; 327: 1159 to 1164; 342: 1239 to 1234; 368: 975 to 979; 369: 969 to 973; 457: 1419 to 1415 |
| `src/app/session/traffic.ts` | 352: 710-716 to 892 |
| `src/sim/combat/step.ts` | 124: 1676 to 1745; 208: 1704 to 1777 |

The guard comment in `dead-mode-gates.test.ts` now cites `step.ts:1792-1793`. The citations above the edits did not move and were not corrected. Some of them point beside their symbol, for example `event-router.ts:331`, `:361`, `:473` and `:772`, and `step.ts:610` and `:651`.

**For plan 35-16:** the two `step.ts` entries in the map of `35-13-SUMMARY.md` (rows 124 and 208) are done and must not be applied again. The other entries still stand. The row that map calls 7464 is now line 7513.

## Skipped Issues

### IN-03: Two comments are out of date

Both were corrected during the phase, after the notes that the finding collects:
- `contactKinds` in `src/app/probe.ts` lists `missile` and says that its entry in `contacts` is `ship` (892804a3, plan 35-08). `HudContact` and `shipContactKind` agree.
- `standardShipAttackedWithMissile` in `src/sim/ai/priority/responses.ts` says that the event comes from the launch and that `fireECM` has no control before Phase 38 (788735b2, plan 35-09). `oolite-priorityai.js:5250-5291` and the poster in `missile-launch.ts` agree.

Three other comments in `responses.ts` (lines 394, 408 and 1045) explain a missing control with "no Phase 23 ship fires missiles". That is still true of NPC ships and was left alone; Phase 38 ends it.

## Verification

All checks ran in Docker on the test-machine: the ones per commit from the fixer's isolated worktree, the closing ones from the committed snapshot. 15c2e456 is the last code commit; the commit after it adds only this report.

| Check | Where | Result |
|---|---|---|
| Per commit: the targeted tests, `tests/guards`, `lint`, `typecheck` | test-machine, working tree before each commit | exit 0 each |
| Full Vitest suite (`run --rm test`) | test-machine, snapshot 15c2e456 | exit 0, 722 s: 21,046 passed, 184 skipped (632 files), then 348 passed (1 file) |
| `verify` | test-machine, snapshot 15c2e456 | exit 0, 987 s; its browser subset: 34 passed |
| `npm run test:e2e:prod` | test-machine, snapshot 15c2e456 | exit 0, 10 s: 4 passed |
| `missile`, `missile-stage` and `anarchy` specs on the `build:e2e` bundle (the last pattern also takes `population-anarchy`) | test-machine, snapshot 15c2e456 | exit 0, 286 s: 10 passed |
| `git diff 63bbbcc4..15c2e456` on `tests/golden`, `tests/fixtures`, `tests/oracles`, `tests/acceptance`, `tests/measure`, `src/content/generated` | worktree | empty |
| Hash literals in `src/**/*.ts` and `tests/**/*.ts`, 63bbbcc4 against 15c2e456 | worktree | the same |
| The excerpt of E-466 against the pinned Oolite source | worktree | the same, 20 lines |

Not run here: `test:oolite-src`, `verify-full` and the 20-seed, collisions and traffic runs, which plan 35-16 owns.

---

_Fixed: 2026-12-25_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
