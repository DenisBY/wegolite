---
phase: 23-priority-ai-traders-and-pirates
plan: 19
subsystem: sim/world (the D-02 jump and D-03 landing exits of the WORLD-09 stand-in) and sim/npc (the native LAND_ON_PLANET behaviour)
tags: [world-09, d-02, d-03, d-12, witchspace, wormhole, landing, stand-in, retire-ship, fast-check]
requires:
  - phase: 23-11
    provides: the per-think drain and the inline self-delivery (D-21) that delivers shipWitchspaceBlocked before exitSystem returns
  - phase: 23-14
    provides: WorldView.hyperspaceMotor and the ws slot ([entry, destination, wormhole])
  - phase: 23-17
    provides: departure.ts, stepDepartures, createShipControl's port parameter
  - phase: 23-18
    provides: stepDepartures(world, port, hooks) and the launch half
  - phase: 23-32
    provides: precedesInSortedEntities (the player's sortedEntities order)
  - phase: 23-35
    provides: setTarget's script-side clear that reads the held-wormhole marker
provides:
  - "src/sim/world/departure.ts: exitSystemFor(world, view, exit, id, destination, tick): boolean, enterWormholeFor, exitFactsOf, ExitFacts, nearSurfaceShips, WORMHOLE_BASE_MASS, WORMHOLE_SHRINK_RATE; stepDepartures(world, exit, port, hooks) with the followers' wormholes and the landings"
  - "ShipControl.exitSystem(id, destination?): boolean, notifyGroupOfWormhole(id) (no-op), enterWormhole(id)"
  - "createShipControl(world, id, tick, view?, port?, exit?)"
  - "the held virtual wormhole: heldWormhole / setHeldWormhole (HeldWormhole) in the engine side of the AI's timers tuple, widened from 3 to 9 entries"
  - "WorldView.wormhole(id): WormholeView | undefined (position, expiryTime, destination)"
  - "src/sim/npc/behaviours/land.ts: behaviourLandOnPlanet, nearSurfaceBody, isNearSurface, hasLanded, hasCutThrustToLand, MAX_LANDING_SPEED; BEHAVIOUR_ROUTES LAND_ON_PLANET; performLandOnPlanet's deferred entry"
  - "the approachingPlanetSurface producer (stepDepartures), LaunchEndHooks.nearSurface"
  - "resumePostProximityAlert clears the held-wormhole marker when it restores a ship target (R5-M2)"
  - "FIDELITY rows 'NPC witchspace exit (D-02)', 'NPC jump effects (D-12)', 'NPC landing (D-03)' (E-271..E-273); PROJECT.md Key Decisions rows for D-02, D-03 and D-12"
affects: [23-20, 23-28, 23-30, 23.1]
actuals:
  tokens: 43000 # chars/4 over the realized diff (about 171,000 chars)
  tasks: 3
  commits: 7
plan_head_before: e200c79a5a975383047b3c7a8e6610496196aa8c
plan_head_after: 889b177e
tech-stack:
  added: []
  patterns:
    - "A virtual entity held per follower: each follower keeps its own copy of the leader's wormhole in its AI's engine-side state, and every copy of one wormhole is extended together when a ship is sucked in"
    - "A stateless transition event: the near-surface state at the start of a tick is the one the previous tick left, read once per tick into a transient set (no stored flag, D-08)"
    - "ExitFacts threaded like DockingPort: the step's layout, player and NPC facts reach the control through invoke"
key-files:
  created:
    - src/sim/npc/behaviours/land.ts
    - tests/sim/world/jump-out.test.ts
    - tests/sim/npc/land.test.ts
  modified:
    - src/sim/world/departure.ts
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/step.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/drift.ts
    - src/sim/ai/priority/state.ts
    - src/sim/ai/priority/responses.ts
    - src/sim/npc/avoid.ts
    - src/sim/npc/dispatch.ts
    - src/sim/npc/enter.ts
    - FIDELITY.md
    - .planning/PROJECT.md
key-decisions:
  - "The held wormhole lives in the engine side of the AI's timers tuple (widened from 3 to 9: reference, destination, expiry_time in clock seconds, position), not in ws: ws is script-side (written by the JS handler) and D-24 has no key left; its reference is the id of the ship that opened it, which ws[2] holds after the follower's wormholeSuggested response"
  - "wormholeSuggested reads the hole's position from the new WorldView.wormhole(hole) instead of view.body(hole) (23-22's hand-off); the replay overlay supplies the fixture wormholes through the same member"
  - "Entry follows Oolite: a follower is sucked in when it touches its wormhole (the collision of manageCollisions), with no call; ShipControl.enterWormhole is the native remote enterWormhole: with suckInShip's reach-before-collapse check"
  - "The escorts and the group are wormholed in Oolite's order: the escorts first inside enterWormhole: when there are two or more, then the group (wormholeGroup), then a single escort (wormholeEscorts); a ship in both gets two suggestions, as in Oolite"
  - "The blocker search walks the station, the live buoys, the player unless docked and the live NPC ships in the player's sorted order; the found target is written by the blocked event's existing engine effect (setFoundTarget:blocker)"
  - "The landing check and approachingPlanetSurface run in stepDepartures after the final drain; the event goes to priority-built AIs only, so no Phase 14 or 17 world moves"
  - "The drift pass leaves a landing ship's drift unbraked once it has stopped (Oolite's thrust = 0.0); without it the 5 x thrust brake cancels the backing push and no ship ever lands"
patterns-established:
  - "Engine-side virtual state read through WorldView: a script reference (ws[2]) resolves through a view member that finds the live holder"
requirements-completed: [WORLD-09, AI-03]
coverage:
  - id: D1
    description: "An NPC jumps out through ShipControl.exitSystem with Oolite's checks in the C's order, the blocker in the player's sorted order delivered inline, the random destination from the combat stream, the fuel spent and the exit through retireShip(jumped) with no kill, debris or credit"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/jump-out.test.ts#exitSystem: the jump (D-02)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/jump-out.test.ts#exitSystemFor over arbitrary ships (totality)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts#exitSystem refuses what the stand-in cannot perform (plan 23-19, D-02)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Escorts and group members follow through a virtual wormhole: wormholeSuggested, the silent target clear and the held-wormhole marker (R3-M4), entry by touching before the collapse, the extension by each mass, the remote enterWormhole, the proximity resume (R5-M2), and the coexistence and no-retirement-without-a-wormhole properties"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/jump-out.test.ts#the followers' virtual wormhole (D-02)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/jump-out.test.ts#followers over arbitrary sequences (properties)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Landing on the planet: perform LAND_ON_PLANET's near-surface entry, the native behaviour, the removal through retireShip(landed) and the approachingPlanetSurface producer"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/npc/land.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/npc/steering.property.test.ts, tests/sim/npc/oracle-coverage.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "The records: three FIDELITY rows with verbatim excerpts and three PROJECT.md Key Decisions rows"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (with OOLITE_SRC at the pinned tree)"
        status: pass
    human_judgment: false
  - id: D5
    description: "QUAL-12 and no existing world moved: the frozen 20-seed acceptance 21/21 and the full suite on the remote"
    verification:
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm -T test npm run test:acceptance (snapshot 8a07bcd3, 21/21)"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm -T test (snapshot 889b177e)"
        status: pass
    human_judgment: false
duration: about 130 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 19: The jump and the landing exits of the WORLD-09 stand-in Summary

**An NPC jumps out wherever its AI decides through `ShipControl.exitSystem` (Oolite's checks in the C's order, the first blocker in the player's sorted order delivered inline, `10 x distance` of fuel, `retireShip(id, "jumped")`), its escorts and group follow through a virtual wormhole held in their AIs' engine-side state, and a ship lands on the planet through the native LAND_ON_PLANET behaviour and `retireShip(id, "landed")`.**

## Performance

- **Duration:** about 130 min
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 30 (3 created, 27 modified)

## Accomplishments

- **The jump (D-02).** `exitSystemFor` (`src/sim/world/departure.ts`) follows `performHyperSpaceExitReplace:toSystem:` (`ShipEntityAI.m:2392-2459`): no motor, false; already leaving, false; no other system within `fround(0.1f x fuel)` LY (clamped to 7, ascending ids as `nearbyDestinationsWithinRange:` lists them), false with no event; a blocker, `shipWitchspaceBlocked(a = blocker)` posted to the caller (delivered inline by plan 23-11, its engine effect writes the found target) and false; a destination not listed, false. An absent or -1 destination picks `floor(u x n)` from the actor's combat stream when there are several. On success `fuel -= 10 x dist` in float, truncated into the tenths, and the ship leaves through `retireShip(id, "jumped")`. The blocker search walks the station (its compiled mass), the live buoys (whole or hull), the player unless docked (`PLAYER_MASS_KG`) and the live NPC ships (`massFor`), ordered by `precedesInSortedEntities` from the player.
- **The control.** `ShipControl.exitSystem(id, destination?): boolean`, `notifyGroupOfWormhole(id)` (a no-op: the JS calls it only after a successful exit) and `enterWormhole(id)`. `createShipControl` takes the step's `ExitFacts` (layout, player position and mode, NPC facts), which `step.ts` threads through `thinkNow`, `invoke`, `drainAiEvents` and `deliverAiEvent` beside the docking port.
- **The followers (D-02).** The wormhole opens at the leader's position with `expiry = now + (200000 + leader mass) / 4000` s, capped one second before the far end opens (`WormholeEntity.m:146-183`). In `enterWormhole:`/`wormholeEntireGroup` order (escorts first when two or more, then the group, then a single escort), each live follower has its target cleared silently and its tracking curve restarted, its held-wormhole marker set to the collapse tick (`addTarget:whole`, R3-M4) and its own copy of the wormhole stored (`setHeldWormhole`), then gets `wormholeSuggested(a = leader id)`. `stepDepartures` drops a collapsed copy and sucks in a follower whose sphere touches the wormhole's (`0.5 x PI x witch_mass^(1/3)`, the mass read from the time left), extending every other copy by its mass (`suckInShip:`). `enterWormholeFor` is the native remote entry with the reach-before-collapse check.
- **The read side.** `WorldView.wormhole(id)` finds a live holder of the reference and returns the position, `expiryTime` and destination; `standard_wormholeSuggested` reads the position there (23-22's hand-off), so the follower's response stores the reference in `ws[2]` and flies into the hole.
- **The resume (R5-M2).** `resumePostProximityAlert` clears the marker of a priority-built AI when it restores a ship target, and keeps it when it restores none.
- **The landing (D-03).** `behaviourLandOnPlanet` (`src/sim/npc/behaviours/land.ts`, `ShipEntity.m:4966-5000`): desired speed 0, tail to the planet through `trackDestination(retreat)`, and once the squared confidence reaches `MAX_COS2` and the ship has stopped, `-max_thrust x dt` of drift along the nose while the drift is under 50 m/s. `perform("LAND_ON_PLANET")` is a deferred entry: near a stellar surface (the nearer of the planet and the sun by `SurfaceDistanceSqaredV`, then `(d2 - r2) < 250000 + 1000 r` in floats) the planet's centre becomes the destination, elsewhere IDLE. `stepDepartures` retires a landing ship once `distance + radius < planet radius` and posts `approachingPlanetSurface` (with the body) to a priority-built AI that is near a surface now and was not when the tick began (`nearSurfaceShips`, read at the start of `stepWorld`). The drift pass leaves a stopped landing ship's drift unbraked (`thrust = 0.0`).
- **Records.** FIDELITY rows "NPC witchspace exit (D-02)" (E-271, with the three proximity-resume cases citing `ShipEntity.m:5944-5945`), "NPC jump effects (D-12)" (E-272) and "NPC landing (D-03)" (E-273), all three divergences; PROJECT.md rows "NPC witchspace exit stand-in (Phase 23, D-02)", "NPC landing stand-in (Phase 23, D-03)" and "NPC jump effects deferred (Phase 23, D-12)". The excerpts are numbered E-271 to E-273, leaving E-266 to E-270 to the parallel plan 23-28.

## Task Commits

1. **Task 1: one trader jumps out (tracer)** - `6ca9057c` (feat)
2. **Task 2: followers through a virtual wormhole** - `316b862b` (test, RED), `207c7bc0` (feat, GREEN)
3. **Task 3: landing on the planet and the records** - `4aaccd3a` (test, RED), `8a07bcd3` (feat, GREEN)
4. Follow-ups: `07e0f3dd` (docs: the departure header and the FIDELITY anchor), `889b177e` (test: the follower properties wait past a collapse)

Tracer gate (Task 1): the tracer's `<verify>` (`jump-out.test.ts`, `control.test.ts`) and the departure-path guard were re-run green before Task 2 started.

## Mutations (acceptance criteria)

- **Blocker order (Task 1):** the search ordered by ascending id (`id < found` for `precedesInSortedEntities`) fails "should name the blocker nearer the player, deliver the event before the call returns and answer false". Restored.
- **Skipped marker (Task 2, R3-M4):** `exitSystemFor` not writing the marker fails 4 cases, among them "should deliver the target-less shipTargetLost inline when the follower's handler clears its target, then drop the marker (:5654)" (the clear posts nothing). Restored.
- **Marker without the target clear (Task 2, round-4 LOW):** the follower's target left in place fails the coexistence property "should never let a priority ship hold a ship target and an unexpired wormhole marker at once" (100 runs) and the R3-M4 case. Restored.
- **Resume keeps the marker (Task 2, R5-M2):** `resumePostProximityAlert` not clearing the marker on a restored ship target fails the coexistence property and "should give a follower that resumes from a collision avoidance its saved ship target and no marker". Restored.
- **Resume always clears (Task 2, R5-M2):** clearing the marker when no target is restored fails "should keep the marker of a follower whose resumed condition holds no target". Restored.
- **Collapse ignored (Task 2):** never dropping a collapsed copy fails the late-escort scenario and, once its waits reach past a collapse (`889b177e`), "should never retire a follower without a held, unexpired wormhole". Restored.

## TDD Gate Compliance

- **Task 2 RED** `316b862b`: 11 of 30 failed on their planned assertions, the target "should suggest the wormhole to each escort and hold it at the leader's position with Oolite's expiry" with `expected [] to include '102:wormholeSuggested(101)'`. Classifier: `RED_EVIDENCE_OK` (`target_test_failed`, TAP). Semantic assessment: the target ran and failed on its planned assertion, no wormhole was suggested; the two `enterWormhole` cases failed because the member did not exist yet (the think faulted), not the target. The two properties passed vacuously before the implementation (no marker was ever written); their mutations above show they bite.
- **Task 2 GREEN** `207c7bc0`: 30 of 30.
- **Task 3 RED** `4aaccd3a`: 8 of 10 failed on their planned assertions, the target "should land a ship 400 m above the surface within two minutes, with no kill, debris or credit" with `expected false to be true` (the ship never left). Classifier: `RED_EVIDENCE_OK` (`target_test_failed`, TAP). Semantic assessment: the target ran to its bound and failed on the planned assertion; the two control cases (partly inside, not landing) passed as they should.
- **Task 3 GREEN** `8a07bcd3`: 10 of 10.
- **REFACTOR:** none.

## Files Created/Modified

- `src/sim/world/departure.ts` - the exit, the blocker search, the followers' wormholes, the remote entry, the landing pass and the near-surface producer.
- `src/sim/world/control.ts`, `control-impl.ts` - `exitSystem`, `notifyGroupOfWormhole`, `enterWormhole`, the `exit` parameter.
- `src/sim/world/step.ts` - `ExitFacts` threaded to the control, `nearSurfaceShips` at the start of the tick, the new `stepDepartures` arguments.
- `src/sim/ai/priority/state.ts` - `timers` widened to 9, `HeldWormhole`, `heldWormhole`, `setHeldWormhole`.
- `src/sim/world/view.ts`, `view-impl.ts` - `WorldView.wormhole`, `WormholeView`.
- `src/sim/ai/priority/responses.ts` - `standard_wormholeSuggested` reads `view.wormhole`.
- `src/sim/npc/avoid.ts` - the R5-M2 marker clear.
- `src/sim/npc/behaviours/land.ts`, `dispatch.ts`, `enter.ts` - the landing behaviour, its route and its entry.
- `src/sim/world/drift.ts` - the unbraked landing drift.
- Tests: `tests/sim/world/jump-out.test.ts`, `tests/sim/npc/land.test.ts`, `tests/sim/world/control.test.ts`; the member pins and fakes in `tests/sim/world/view.test.ts`, `tests/sim/ai/flight-script.test.ts`, `tests/sim/ai/test-pilot.test.ts`, `tests/sim/ai/priority/{replay.ts,configurations.property.test.ts,helpers.property.test.ts,responses.replay.test.ts}`, `tests/sim/npc/oracle-runner.ts`; LAND_ON_PLANET moved into the swept and in-scope lists of `tests/sim/npc/steering.property.test.ts` and `tests/sim/npc/oracle-coverage.test.ts`.
- `FIDELITY.md`, `.planning/PROJECT.md` - the records (additive).

## Decisions Made

See `key-decisions`. No CHANGELOG entry: AI ships stay off in ordinary play until Phase 23.1's switch-on, so nothing is user-visible yet (as plan 23-18).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Signatures adapted to the code of plans 23-17 and 23-18**
- **Found during:** Task 1
- **Issue:** the plan's `exitSystemFor(world, layout, id, destination, tick)` cannot reach the motor, the fuel range or the system list (the view), the player (a blocker and the sorted order's origin) or the masses (the NPC facts); `stepDepartures` had no layout for the landing.
- **Fix:** `exitSystemFor(world, view, exit, id, destination, tick)` over a new `ExitFacts` (`exitFactsOf`), threaded by `step.ts` to `createShipControl`'s new sixth parameter; `stepDepartures(world, exit, port, hooks)` with `hooks.nearSurface`.
- **Commits:** `6ca9057c`, `207c7bc0`, `8a07bcd3`

**2. [Rule 3 - Blocking] The held wormhole is stored in `timers`, not in `ws`**
- **Found during:** Task 1
- **Issue:** the plan puts the wormhole (position, destination, expiry) in the follower's `ws` slot, but `ws` is script-side (gated on `isStarted`, written by the JS handler as a 3-entry tuple the replays pin) and D-24's 30 keys are used up.
- **Fix:** six engine-side entries appended to `timers` (now 9) with `heldWormhole`/`setHeldWormhole`; `ws[2]` holds the reference after the follower's own response; `WorldView.wormhole` resolves it (23-22's hand-off "or change that read"). No new key, no new world or entity field; the tuple prints 9 entries wherever a priority ship's timers are written, and no existing hash, golden or replay moved (local suites and the remote run).
- **Files:** `src/sim/ai/priority/state.ts`, `src/sim/world/view.ts`, `view-impl.ts`, `src/sim/ai/priority/responses.ts`, six test fakes
- **Commit:** `6ca9057c`

**3. [Rule 1 - Fidelity] `enterWormhole` and the entry follow Oolite**
- **Found during:** Task 2
- **Issue:** the plan reads "a follower that calls `enterWormhole` and reaches the wormhole's radius is retired", but in Oolite a ship enters by colliding with the wormhole whatever it called (`manageCollisions`, `ShipEntity.m:11010-11015`), and the native `enterWormhole:` sucks a ship in from where it is when it can reach the wormhole before it collapses (`WormholeEntity.m:259-277`); the JS binding is only for the player's wormhole and no reachable handler calls it.
- **Fix:** entry by touching in `stepDepartures`, and `ShipControl.enterWormhole` as the native remote entry; both tested.
- **Commit:** `207c7bc0`

**4. [Rule 3 - Blocking] The landing ship's drift (`src/sim/world/drift.ts`)**
- **Found during:** Task 3
- **Issue:** the drift pass brakes every ship's drift by `5 x thrust x dt` each tick, more than the landing behaviour's `thrust x dt` push, so no ship could ever back into the planet; Oolite sets `thrust = 0.0` (`:4991`), which skips its brake (`if (thrust)`, `:5816`).
- **Fix:** `hasCutThrustToLand` (LAND_ON_PLANET and stopped) gives the drift pass thrust 0; recorded in the landing FIDELITY row.
- **Commit:** `8a07bcd3`

**5. [Rule 3 - Blocking] PROJECT.md rows and a recorded divergence for the landing**
- **Found during:** Task 3 (the FIDELITY contract test)
- **Issue:** every divergence row must quote a PROJECT.md Key Decisions row, and a row's fidelity is exactly `faithful` or a `divergence:`; the plan's "faithful geometry" row names three small differences (the per-tick near-surface check, the thrust cut read from "stopped", the deferred entry).
- **Fix:** the landing row is a divergence; PROJECT.md rows for D-02, D-03 and D-12 (additive).
- **Commit:** `8a07bcd3`

**6. [Rule 1 - Bug] The steering coverage pins**
- **Found during:** Task 3 (local suite)
- **Issue:** `tests/sim/npc/oracle-coverage.test.ts` and `tests/sim/npc/steering.property.test.ts` pinned LAND_ON_PLANET as an idle-fallback id.
- **Fix:** LAND_ON_PLANET is in scope (routed to `behaviourLandOnPlanet`, `ShipEntity.m:2592-2594`) and swept by the totality property.
- **Commit:** `8a07bcd3`

---

**Total deviations:** 6 auto-fixed (4 blocking, 2 bugs or fidelity). **Impact on plan:** plumbing, one storage choice the plan left open in its hand-offs, and one Oolite line the plan's text left out; no new key, no new world or entity field, no hash or golden moved.

## Issues Encountered

- The escort leader's formation refresh rewrites an escort's destination each tick, which ended a test's collision avoidance before the leader jumped; the two R5-M2 cases use a group member that is no escort.
- The worktree guard refuses shell heredocs and some compound commands; files went through the Edit and Write tools.

## Verification

- Local (Docker): typecheck, lint (re-run after the last code change), `tests/contract/fidelity.test.ts` with `OOLITE_SRC` at `git archive 7437f22 src Resources` (24 of 24, the verbatim case ran), and the targeted sets: Task 1 `tests/sim/world tests/guards tests/sim/ai tests/oracles/npc tests/app/session/tick-parity.test.ts` (127 files, 4527 passed); Task 2 `tests/sim/world tests/sim/npc tests/oracles/npc tests/app/session/tick-parity.test.ts tests/guards tests/sim/ai` (162 files, 6090 passed); final `tests/guards tests/sim tests/oracles/npc tests/app/session/tick-parity.test.ts tests/contract/fidelity.test.ts` on the tree of `8a07bcd3` (241 files, 7575 passed, 3 skipped); on the final HEAD `889b177e`, `tests/guards` and the fidelity contract with `OOLITE_SRC` (40 files, 525 passed), lint and typecheck.
- Remote (`~/.claude/scripts/wegolite-remote-run.sh`, each snapshot checked against the worktree HEAD):
  - QUAL-12, the frozen 20-seed acceptance (`run --rm -T test npm run test:acceptance`), snapshot `8a07bcd3`: **21 of 21** passed (90 s), `exit=0`. The later commits change a comment, FIDELITY anchors and a test.
  - The full suite (`run --rm -T test`), snapshot `889b177e` (equal to the worktree HEAD): `exit=0 elapsed=372s` (with coverage; the wrapper output was cut to its tail, so the counts are not recorded).
- No existing hash, snapshot, golden or replay moved; no twin-hash re-pin.

## For later plans

- **23-20:** `behaviourEnterWitchspace` reads the held wormhole through `ctx.view.wormhole(ws[2])` (`position`, `expiryTime`); `undefined` means it has collapsed or every holder entered it, which is when the JS finds `wormhole.expiryTime < clock.adjustedSeconds`. `exitSystem` answers Oolite's boolean; `notifyGroupOfWormhole` is a no-op after it; `enterWormhole` exists for the `playerWillEnterWitchspace` handlers (cut in Wegolite).
- **23-28 / the orchestrator:** the existing FIDELITY rows of plans 23-17 and 23-18 point at `src/sim/world/departure.ts:454` and `:903` and name `:341` and `:595`; this plan's additions moved `dockingInstructionsFor` to `:476`, `launchFromStation` to `:1028`, `stationAnswer` to `:363` and `stepDepartures` to `:624` (before the header docs commit added 7 lines above the last two: check with `rg -n`). Those rows were left untouched so the shared file stays additive; the contract test only checks that a line exists.
- **23.1:** the witchspace-exit sim event (D-12, D-19) goes into `exitSystemFor` (and `suckIn` for followers).

## Known Stubs

None. `notifyGroupOfWormhole` writes nothing by design (the JS calls it only after a successful exit, when the followers already hold the wormhole).

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced, `.claude/skills/`); vitest and javascript-testing-expert (Skill tool).

## Next Phase Readiness

Plan 23-20 can port `behaviourEnterWitchspace`, `behaviourLandOnPlanet` (the JS one) and the docking behaviour on top of the three exits; plan 23-30 can build the scenarios.

## Self-Check: PASSED

- Files found: src/sim/npc/behaviours/land.ts, tests/sim/world/jump-out.test.ts, tests/sim/npc/land.test.ts.
- Commits found on HEAD (`git log e200c79a..HEAD`, 7 before this SUMMARY): 6ca9057c, 316b862b, 207c7bc0, 4aaccd3a, 8a07bcd3, 07e0f3dd, 889b177e.
- Acceptance criteria re-run: `exitSystem(` in control.ts (2), `LAND_ON_PLANET` in dispatch.ts (1), `23-19` in FIDELITY.md (3), the row-scoped `NPC witchspace exit (D-02).*5944-5945` (1), `setWormholeTargetUntil` in avoid.ts (3), the departure-path guard, typecheck.
