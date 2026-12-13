---
phase: 23-priority-ai-traders-and-pirates
plan: 28
subsystem: sim/combat (the collision stage's docking corridor) and sim/world (pods and plates)
tags: [world-09, d-01, d-04, docking, corridor, collision-stage, debris, todo-closed, fast-check]
requires:
  - phase: 23-02
    provides: the merged base (no direct consumer)
  - phase: 23-17
    provides: stepDepartures' 90 % capture of a ship holding docking instructions, dockingPortOf, the corridor tripwire's allow-list naming this plan
  - phase: 23-18
    provides: launchFromStation, the launch end on the AI, the launching flag the collision stage passes, LAUNCH_DELAY_TICKS
provides:
  - "src/sim/dock/corridor.ts: CorridorVisit, corridorVisit (box level), ShipCorridorVisit, shipDockingCorridor (ship level, with the band's world-space centring shift); corridorExempt and shipIsInDockingCorridor now derive from them"
  - "src/sim/combat/collide.ts: the corridor's side effects for NPC ships, pods and plates in the collision stage (band scrape on the one ledger, centring, pod and plate docking); resolveCollisions takes the step's dt (default DT)"
  - "src/sim/world/debris.ts: debrisCorridorBoxOf (the pod and plate corridor box) and dockDebrisPiece (Oolite's enterDock: for a pod or plate)"
  - "todo 2026-11-28-npc-docking-corridor-side-effects closed; tests/guards/npc-docking-corridor-tripwire.test.ts deleted"
affects: [23-19, 23-26, 23-30, 25]
actuals:
  tokens: 15800 # chars/4 over the realized diff (63,238 chars)
  tasks: 2
  commits: 3
plan_head_before: e200c79a5a975383047b3c7a8e6610496196aa8c
plan_head_after: 5b9974d9a221f56f2cb271af4aa74d9041bd908f
tech-stack:
  added: []
  patterns:
    - "A pure function answers which branch Oolite's corridor function leaves by, with its effects as data (a discriminated union); the collision stage applies them"
    - "A body removed mid-pass (a docked pod) takes no part in the rest of the pass: dead colliders are skipped in the sweep and in the contact calls"
key-files:
  created:
    - tests/sim/world/corridor-side-effects.test.ts
  modified:
    - src/sim/dock/corridor.ts
    - src/sim/combat/collide.ts
    - src/sim/combat/step.ts
    - src/sim/world/debris.ts
    - tests/sim/combat/collision-station.test.ts
    - CHANGELOG.md
    - .planning/todos/completed/2026-11-28-npc-docking-corridor-side-effects.md (moved from pending)
  deleted:
    - tests/guards/npc-docking-corridor-tripwire.test.ts
key-decisions:
  - "The corridor's side effects for NPC ships, pods and plates run in the collision stage at the exemption check of the station pair, as Oolite runs them inside the collision pass; the scrape record is queued then, before the tick's contact records"
  - "The pod and plate corridor box is a cube of the model's compiled collision radius as half-extent (the debris records carry no box); not Oolite's model box, a FIDELITY row owed at the gate"
  - "A pod or plate captured at 90 % docks through dockDebrisPiece: marked dead with no event, draw, debris or credit, and the station's launch block moves to now + 720 ticks (noteDockedShip: into noteDockingForShip:), as a docking ship's capture does"
  - "The ship pull-in stays stepDepartures' (plan 23-17); no second capture for ships"
  - "Oolite's corridor call for pairs in the proximity-warning range but not overlapping is not reproduced: every pose the C acts on has its nose past the mouth plane, inside the station's collision sphere, so the stage's overlap test reaches all of them"
patterns-established:
  - "CorridorVisit: collider | lane(capture) | launching | band(scraped, capture, deltas)"
requirements-completed: [WORLD-09]
coverage:
  - id: D1
    description: "An NPC ship in the band with its nose inside takes 5 x dt x flightSpeed from the station through the one ledger, nobody credited (a lethal scrape kills with killer NO_ENTITY), and is moved toward the port centre by Oolite's correction; at rest it is moved but not damaged; with its nose outside, neither"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/corridor-side-effects.test.ts#an NPC ship in the band (DockEntity.m:722-768)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A docking NPC entering cleanly on the axis takes no scrape and is still pulled in by stepDepartures"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/corridor-side-effects.test.ts#a docking NPC entering cleanly on the axis"
        status: pass
    human_judgment: false
  - id: D3
    description: "A launching ship is neither scraped nor moved in the band, and takes no band damage and is not pulled back in over its whole launch"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/corridor-side-effects.test.ts#a launching ship (D-04, DockEntity.m:696, :718-720)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Pods and plates: exempt in the lane, docked at 90 % inside and not before (removed, no shipDestroyed, no shipHit, no debris, launches held 6 s), still rammed by the station out of the lane, and total over arbitrary poses, speeds and model radii (fast-check)"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/corridor-side-effects.test.ts#$name in the docking lane"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/collision-station.test.ts#a pod in the lane is exempt (its corridor box, plan 23-28): it makes no narrow test"
        status: pass
    human_judgment: false
  - id: D5
    description: "No existing world moved: the Phase 14 and 17 replays, tick parity, the 22.2 collision goldens and the flight hash pins pass unchanged; the frozen 20-seed acceptance is 21 of 21"
    verification:
      - kind: unit
        ref: "docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/combat tests/sim/world/flight-hash-pins.test.ts"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance (snapshot 5b9974d9)"
        status: pass
    human_judgment: false
duration: about 75 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 28: The docking corridor's side effects for NPC ships, pods and plates Summary

**The collision stage now runs the rest of Oolite's `shipIsInDockingCorridor:` for every NPC body: an NPC ship in the 1.5x band takes the scrape `5 x dt x flightSpeed` from the station on the one ledger and is centred toward the port, a launching ship takes neither, and pods and plates get a corridor box, are exempt in the lane and dock at 90 % inside without a kill.**

## Performance

- **Duration:** about 75 min
- **Started:** 2026-12-02T11:05Z
- **Completed:** 2026-12-02T12:20Z
- **Tasks:** 2 of 2
- **Files:** 10 (1 created, 8 modified, 1 deleted)

## Accomplishments

- **The corridor as data** (`src/sim/dock/corridor.ts`). `corridorVisit(box, depth, ww, hh, launching)` returns the branch Oolite's function leaves by, in its order: `collider` (past the tunnel end, a straddle, outside the footprint, a non-finite box), `lane` with `capture` (`:695-716`), `launching` (`:718-720`, before the band), `band` with `scraped`, `capture` and the centring deltas (`:722-771`). `shipDockingCorridor` wraps it for one ship pose and turns the deltas into a world-space `shift` (`pos -= delta.y x vj + delta.x x vi`). `corridorExempt` and `shipIsInDockingCorridor` are now `kind !== "collider"` of these; the band's delta arithmetic moved into a shared `bandCorrection` used by `classifyCorridor` too (the player's path is unchanged).
- **NPC ships** (`src/sim/combat/collide.ts`). At the station pair's exemption check the stage applies the band: a `"scrape"` record (target the ship, source the station, amount `DOCK_SCRAPE_DAMAGE_FACTOR x dt x speed`, a copy of the station's position) and the centring through `addPosition`. The station is no store ship, so the ledger credits nobody. A launching ship leaves before the band. `resolveShots` passes the step's `dt`.
- **Pods and plates** (`src/sim/world/debris.ts`, `collide.ts`). `debrisCorridorBoxOf` gives the corridor a cube of the model's compiled radius; in the lane or band the piece is exempt, and when `capture` is reached `dockDebrisPiece` removes it (`enterDock:` mapped: dead, no event, no draw, no debris, no credit; the station's launch block moves to now + 720, `noteDockedShip:`). A docked piece takes no further part in the pass.
- **Closed:** the todo moved to `.planning/todos/completed/` with a resolution note naming plans 23-17, 23-18 and 23-28; the tripwire deleted in the same commit; CHANGELOG `[Unreleased]` Fixed line.

## Task Commits

1. **Task 1: NPC band scrape and centring, the launching exemption (tracer)** - `2727c661` (feat)
2. **Task 2: pods and plates in the lane, the tripwire and the todo** - `46185318` (test, RED), `5b9974d9` (feat, GREEN)

Tracer gate (Task 1): auto mode, `<verify>` re-run green before Task 2 (`corridor-side-effects`, `departure`, `launch`: 50 passed; `tests/oracles/npc`, tick parity, `tests/sim/combat`, the dock corridor tests and the flight hash pins: 49 files, 1398 passed).

## TDD Gate Compliance (Task 2)

- **RED** `46185318`: 6 of the 10 new pod and plate cases and the updated `collision-station` case failed on their planned assertions (the piece still live at 90 % inside, narrow tests where none were expected). Classifier on the target `collision-station.test.ts > ... > a pod in the lane is exempt (its corridor box, plan 23-28): it makes no narrow test` (TAP flat, run alone with `-t`): `RED_EVIDENCE_OK` (`target_test_failed`, `expected 1 to be +0`). A first record on `corridor-side-effects.test.ts > a cargo pod ... > should dock at 90 % inside and not before` was refused as `invalid_record` because the TAP adapter cannot parse the multi-line entity dump in its `actual`; the failure itself was the planned one (the pod still live). Semantic assessment: the target ran and failed on the planned assertion for the intended reason (no pod corridor box); no load, syntax or fixture fault.
- **GREEN** `5b9974d9`: both files 62 of 62; the Task 2 verify set (`tests/sim/world tests/sim/combat tests/guards`, the dock corridor tests, `tests/oracles/npc`, tick parity) 146 files, 4731 passed, 2 skipped.
- **REFACTOR:** none.

## Verification

- Local (Docker): `typecheck` and `lint` exit 0 (lint re-run after the last code change), targeted Vitest as above.
- Remote (`~/.claude/scripts/wegolite-remote-run.sh`, snapshot `5b9974d9` = the worktree HEAD after the last code commit):
  - QUAL-12, the frozen 20-seed acceptance (`run --rm test npm run test:acceptance`): **21 of 21** passed (89 s), `exit=0`.
  - Full unit suite (`run --rm test`): 405 files passed, 1 skipped; 13,275 tests passed, 83 skipped; `exit=0 elapsed=376s`.
- No hash, snapshot, golden or twin moved; no re-pin. `verify`/`verify-full` not run: the change is pure simulation (`src/sim/`) and its tests (AGENTS.md gate choice).

## Files Created/Modified

- `src/sim/dock/corridor.ts` - `CorridorVisit`, `corridorVisit`, `ShipCorridorVisit`, `shipDockingCorridor`, `bandCorrection`; header updated.
- `src/sim/combat/collide.ts` - the corridor side effects for NPC ships, pods and plates; dead colliders skipped; `dt` parameter.
- `src/sim/combat/step.ts` - passes `dt` to `resolveCollisions`.
- `src/sim/world/debris.ts` - `debrisCorridorBoxOf`, `dockDebrisPiece`.
- `tests/sim/world/corridor-side-effects.test.ts` - the scenarios and the property.
- `tests/sim/combat/collision-station.test.ts` - the pod-in-the-lane case now expects the exemption.
- `CHANGELOG.md`, the todo (moved, resolution note), the tripwire (deleted).

## Decisions Made

See `key-decisions`. No PROJECT.md row: the plan implements locked D-01 and D-04 and adds no new decision beyond the box choice, which is a FIDELITY matter (below).

## FIDELITY row owed (plan 23-19 owns FIDELITY.md in this wave; plan 23-26 at the gate)

1. **New row: the pod and plate corridor box.** Oolite reads the model's bounding box (`[ship boundingBox]`, `DockEntity.m:625`); Wegolite uses a cube of the compiled collision radius as half-extent (`debrisCorridorBoxOf`, `src/sim/world/debris.ts`), because `ships-debris.json` carries the radius only. The cube contains the model's box, so the lane and band tests are the C's on a slightly larger box, and the 90 % plane is reached a little earlier for a piece on the axis.
2. **Retire or rewrite** the rows "Pods and plates have no docking-corridor exemption (Phase 22.2, WORLD-21)" (E-221) and "NPC ships get no docking-corridor side effects (Phase 22.2, WORLD-21)" (E-222): both divergences are closed here. What remains, for a rewritten row: the docking-clearance message (player only), the band's `shipCollided` script events (RESEARCH A8), the warning-range calls for non-overlapping pairs (no pose the C acts on is outside the overlap), and the pull-in of a ship holding no docking instructions (the D-01 stand-in row already records it). The two rows' Wegolite cells (`collide.ts:685`, `:693`) now point at moved code.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `src/sim/dock/corridor.ts` and `src/sim/combat/step.ts` changed (not in `files_modified`)**
- **Found during:** Task 1
- **Issue:** `shipIsInDockingCorridor` returns only the boolean; the band's deltas and the capture flag live in `classifyCorridor`, which has the player's fixed aperture. The collision stage had no `dt`.
- **Fix:** `corridorVisit`/`shipDockingCorridor` expose the branch and effects with the per-ship aperture; the boolean functions derive from them. `resolveCollisions` takes `dt` (default `DT`), passed by `resolveShots`.
- **Commit:** `2727c661`

**2. [Rule 2 - Missing critical] The station's launch block on a pod or plate docking**
- **Found during:** Task 2 (reading `ShipEntity.m:11706-11718`)
- **Issue:** Oolite's `enterDock:` calls `noteDockedShip:` for any ship, pods included, which holds the station's launches 6 s (`StationEntity.m:1022-1038`, `DockEntity.m:525-532`).
- **Fix:** `dockDebrisPiece` moves `launchBlockedUntil` to now + 720, as the ship capture does (`LAUNCH_DELAY_TICKS` imported from `departure.ts`, read only).
- **Commit:** `5b9974d9`

**3. [Rule 1 - Bug] A body docked mid-pass**
- **Found during:** Task 2
- **Issue:** a pod removed at its station pair could still be in a later pair or in a contact found earlier in the sweep.
- **Fix:** dead colliders are skipped in the sweep and in the contact calls (only a docked piece is ever dead inside the pass, so no other world changes).
- **Commit:** `5b9974d9`

**4. [Plan wording] The box is a function, not a `DebrisModel` field**
- The plan says "give `DebrisModel` the pod and plate box". The content carries no box, so a `boundingBox` field would always be absent; `debrisCorridorBoxOf(entity, content)` derives the cube from the model's radius instead. A compiled box, if one is added, goes into that function.

**5. [Test update] `collision-station.test.ts` "a pod in the lane has no exemption"**
- The case pinned the divergence this plan closes; it now asserts the exemption (part of the RED commit).

---

**Total deviations:** 3 auto-fixed (1 blocking, 1 missing critical, 1 bug), 2 recorded adjustments. **Impact on plan:** plumbing and one Oolite call the plan left out; no new hashed field (the launch block field exists since plan 23-18), no hash or golden moved.

## Issues Encountered

- The worktree guard refuses multi-line or complex shell commands (heredocs, `sed` chains with `git`); edits went through the Edit tool.
- The local `playerInFlight` helper rolls the station by two launch steps; the band test sets `stationAngle = 0` so the hand-projected port box matches.

## Known Stubs

None.

## Threat Flags

None: no new trust boundary. T-23-56 (the scrape goes through the one ledger, credits nobody, a launching ship is exempt) and T-23-57 (removal only through the debris path, never `killShip`; no `shipDestroyed`, no debris, no credit) are asserted by `corridor-side-effects.test.ts`.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced, `.claude/skills/`, read in full); vitest and javascript-testing-expert (Skill tool, as the plan's actions name).

## Next Phase Readiness

Plan 23-30's scenarios dock and launch with the side effects live; plan 23-26 owes the FIDELITY rows above.

## Self-Check: PASSED

- Files found: tests/sim/world/corridor-side-effects.test.ts, .planning/todos/completed/2026-11-28-npc-docking-corridor-side-effects.md; tests/guards/npc-docking-corridor-tripwire.test.ts absent.
- Commits found on HEAD: 2727c661, 46185318, 5b9974d9 (3 commits from the base e200c79a before this SUMMARY).
